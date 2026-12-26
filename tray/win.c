// [INPUT]: depends on tray.h; user32, shell32; icon resource 1, put into the program by icon/embed.ps1
// [OUTPUT]: provides tray.h for Windows
// [POS]: a hidden window with its own thread, which owns the icon in the notification area. ui's window belongs to ui.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
//
// setup.iss finds the window by its class and closes it before it replaces or removes the program.
#include "tray.h"

#include <windows.h>
#include <shellapi.h>
#include <string.h>
#include <windowsx.h>

#define CLASS_NAME L"HemopodTray"
// The class name ui gives its windows.
#define UI_CLASS L"BloodUiWindowClass"
#define ICON_ID 1u
#define NAME_CAP 80
#define LABEL_CAP 96
#define ITEM_CAP 64
#define ORDER_CAP 32
#define CLAIM_WAIT_MS 5000
// How long a sign-out waits for this program to end by itself. Windows allows 5 s.
#define END_WAIT_MS 4000

enum { MSG_ICON = WM_APP + 1, MSG_SHOW, MSG_OPEN, MSG_TIP, MSG_SAY, MSG_END };

typedef struct { wchar_t label[LABEL_CAP]; uint32_t inner, look, order; uint64_t key; } Item;
typedef struct { uint32_t order; uint64_t key; } Order;
typedef struct { wchar_t title[64], text[256]; uint64_t key; } Note;

// The window thread writes and the tray thread reads these, or the other way round, under g_lock.
static SRWLOCK g_lock = SRWLOCK_INIT;
static Item g_items[ITEM_CAP];
static uint32_t g_count;
static wchar_t g_tip[128];
static Order g_orders[ORDER_CAP];
static uint32_t g_order_count;

// Items between begin and end. Window thread only.
static Item g_draft[ITEM_CAP];
static uint32_t g_draft_count;
static wchar_t g_draft_tip[128];

static HANDLE g_ordered; // an order came in
static HANDLE g_started; // the hidden window exists, or never will
static HANDLE g_ended;   // the program is about to end
static HANDLE g_thread;
static HWND g_window;
static volatile LONG g_shown;

// Tray thread only.
static UINT g_taskbar_created;
static HICON g_icon, g_large;
static bool g_wanted, g_tracking;
static uint64_t g_note_key;

// ----------------------------------------------------------------------------
// Text and orders
// ----------------------------------------------------------------------------

// Cuts at a whole character, and says so with an ellipsis.
static void widen(const uint8_t *text, size_t len, wchar_t *out, int cap) {
    wchar_t all[1024];
    int n = len == 0 ? 0 : MultiByteToWideChar(CP_UTF8, 0, (const char *)text, len > 1000 ? 1000 : (int)len, all, 1024);
    if (n >= cap) {
        n = cap - 2;
        if (n > 0 && IS_HIGH_SURROGATE(all[n - 1])) n--;
        all[n++] = 0x2026;
    }
    memcpy(out, all, (size_t)n * sizeof(wchar_t));
    out[n] = 0;
}

static void push(uint32_t order, uint64_t key) {
    AcquireSRWLockExclusive(&g_lock);
    if (g_order_count < ORDER_CAP) g_orders[g_order_count++] = (Order){ order, key };
    ReleaseSRWLockExclusive(&g_lock);
    SetEvent(g_ordered);
}

// ----------------------------------------------------------------------------
// Icon
// ----------------------------------------------------------------------------

static NOTIFYICONDATAW icon_data(void) {
    return (NOTIFYICONDATAW){ .cbSize = sizeof(NOTIFYICONDATAW), .hWnd = g_window, .uID = ICON_ID };
}

static HICON load_icon(int metric, UINT dpi) {
    int side = GetSystemMetricsForDpi(metric, dpi);
    HICON icon = (HICON)LoadImageW(GetModuleHandleW(NULL), MAKEINTRESOURCEW(1), IMAGE_ICON, side, side, 0);
    return icon ? icon : LoadIconW(NULL, IDI_APPLICATION);
}

// Adds the icon, or renews its image and tip. The taskbar may have another scale than this hidden window.
static void refresh_icon(bool image) {
    if (!g_wanted) return;
    NOTIFYICONDATAW d = icon_data();
    d.uFlags = NIF_MESSAGE | NIF_TIP | NIF_SHOWTIP;
    d.uCallbackMessage = MSG_ICON;
    HICON old = NULL, old_large = NULL;
    if (image || !g_icon) {
        HWND bar = FindWindowW(L"Shell_TrayWnd", NULL);
        UINT dpi = bar ? GetDpiForWindow(bar) : GetDpiForSystem();
        old = g_icon;
        old_large = g_large;
        g_icon = load_icon(SM_CXSMICON, dpi);
        g_large = load_icon(SM_CXICON, dpi);
        d.uFlags |= NIF_ICON;
    }
    d.hIcon = g_icon;
    AcquireSRWLockShared(&g_lock);
    memcpy(d.szTip, g_tip, sizeof d.szTip);
    ReleaseSRWLockShared(&g_lock);
    if (!Shell_NotifyIconW(NIM_MODIFY, &d)) {
        d.uFlags |= NIF_ICON;
        // The taskbar may be busy at sign-in. The timer tries again.
        BOOL ok = Shell_NotifyIconW(NIM_ADD, &d);
        if (ok) {
            d.uVersion = NOTIFYICON_VERSION_4;
            (void)Shell_NotifyIconW(NIM_SETVERSION, &d);
            KillTimer(g_window, 1);
        } else {
            SetTimer(g_window, 1, 2000, NULL);
        }
        InterlockedExchange(&g_shown, ok ? 1 : 0);
    }
    if (old) DestroyIcon(old);
    if (old_large) DestroyIcon(old_large);
}

static void remove_icon(void) {
    g_wanted = false;
    NOTIFYICONDATAW d = icon_data();
    (void)Shell_NotifyIconW(NIM_DELETE, &d);
    InterlockedExchange(&g_shown, 0);
}

static void say(const Note *note) {
    if (!g_shown) return;
    NOTIFYICONDATAW d = icon_data();
    d.uFlags = NIF_INFO;
    d.dwInfoFlags = NIIF_USER | NIIF_LARGE_ICON | NIIF_RESPECT_QUIET_TIME;
    d.hBalloonIcon = g_large;
    memcpy(d.szInfoTitle, note->title, sizeof d.szInfoTitle);
    memcpy(d.szInfo, note->text, sizeof d.szInfo);
    g_note_key = note->key;
    (void)Shell_NotifyIconW(NIM_MODIFY, &d);
}

// ----------------------------------------------------------------------------
// Menu
// ----------------------------------------------------------------------------

// A container name may hold no "&", but a project may: Windows would underline the next letter.
static void escape(const wchar_t *in, wchar_t *out) {
    while (*in) {
        if (*in == L'&') *out++ = L'&';
        *out++ = *in++;
    }
    *out = 0;
}

static void open_menu(int x, int y) {
    if (g_tracking) return;
    static Item items[ITEM_CAP];
    AcquireSRWLockShared(&g_lock);
    uint32_t count = g_count;
    memcpy(items, g_items, sizeof(Item) * count);
    ReleaseSRWLockShared(&g_lock);

    HMENU menu = CreatePopupMenu(), sub = NULL;
    for (uint32_t i = 0; i < count; i++) {
        const Item *it = &items[i];
        wchar_t label[LABEL_CAP * 2];
        escape(it->label, label);
        if (it->look == LOOK_LINE) { AppendMenuW(menu, MF_SEPARATOR, 0, NULL); continue; }
        UINT flags = MF_STRING | (it->look == LOOK_GREY ? MF_GRAYED : 0u) | (it->look == LOOK_CHECKED ? MF_CHECKED : 0u);
        if (!it->inner && i + 1 < count && items[i + 1].inner) {
            sub = CreatePopupMenu();
            AppendMenuW(menu, flags | MF_POPUP, (UINT_PTR)sub, label);
            continue;
        }
        AppendMenuW(it->inner && sub ? sub : menu, flags, i + 1, label);
        if (it->look == LOOK_MAIN) SetMenuDefaultItem(menu, i + 1, FALSE);
    }
    // Without this a click elsewhere does not close the menu.
    SetForegroundWindow(g_window);
    g_tracking = true;
    UINT side = GetSystemMetrics(SM_MENUDROPALIGNMENT) ? TPM_RIGHTALIGN : TPM_LEFTALIGN;
    UINT chosen = (UINT)TrackPopupMenuEx(menu, side | TPM_BOTTOMALIGN | TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON, x, y, g_window, NULL);
    g_tracking = false;
    DestroyMenu(menu);
    if (chosen > 0 && chosen <= count) push(items[chosen - 1].order, items[chosen - 1].key);
}

// ----------------------------------------------------------------------------
// Hidden window
// ----------------------------------------------------------------------------

static LRESULT CALLBACK on_message(HWND window, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == g_taskbar_created && msg != 0) {
        // Explorer started again and has forgotten every icon.
        refresh_icon(true);
        return 0;
    }
    switch (msg) {
        case MSG_ICON:
            switch (LOWORD(lp)) {
                case NIN_SELECT:
                case NIN_KEYSELECT:
                    // Windows lets only the program that has the foreground pass it to a new window.
                    SetForegroundWindow(window);
                    push(ORDER_SHOW, 0);
                    break;
                case WM_CONTEXTMENU: open_menu(GET_X_LPARAM(wp), GET_Y_LPARAM(wp)); break;
                case NIN_BALLOONUSERCLICK:
                    SetForegroundWindow(window);
                    push(g_note_key ? ORDER_BOX : ORDER_SHOW, g_note_key);
                    break;
            }
            return 0;
        case MSG_SHOW: push(ORDER_SHOW, 0); return 0;
        case MSG_OPEN: g_wanted = true; refresh_icon(true); return 0;
        case MSG_TIP: refresh_icon(false); return 0;
        case MSG_SAY: say((Note *)lp); HeapFree(GetProcessHeap(), 0, (void *)lp); return 0;
        case WM_TIMER: refresh_icon(true); return 0;
        case WM_DPICHANGED:
        case WM_DISPLAYCHANGE: refresh_icon(true); return 0;
        // setup.exe, taskkill and the like ask nicely. The window thread ends the program.
        case WM_CLOSE: push(ORDER_QUIT, 0); return 0;
        case WM_QUERYENDSESSION: return TRUE;
        case WM_ENDSESSION:
            if (wp) {
                push(ORDER_QUIT, 0);
                remove_icon();
                // Windows ends the process as soon as this returns.
                WaitForSingleObject(g_ended, END_WAIT_MS);
            }
            return 0;
        case MSG_END: remove_icon(); DestroyWindow(window); return 0;
        case WM_DESTROY: PostQuitMessage(0); return 0;
    }
    return DefWindowProcW(window, msg, wp, lp);
}

static DWORD WINAPI serve(void *name) {
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    WNDCLASSW c = { .lpfnWndProc = on_message, .hInstance = GetModuleHandleW(NULL), .lpszClassName = CLASS_NAME };
    RegisterClassW(&c);
    g_taskbar_created = RegisterWindowMessageW(L"TaskbarCreated");
    // Not a message-only window: those get neither TaskbarCreated nor the end of the session.
    g_window = CreateWindowExW(WS_EX_TOOLWINDOW, CLASS_NAME, name, WS_POPUP, 0, 0, 0, 0, NULL, NULL, c.hInstance, NULL);
    SetEvent(g_started);
    if (!g_window) return 1;
    MSG m;
    while (GetMessageW(&m, NULL, 0, 0) > 0) {
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    return 0;
}

// ----------------------------------------------------------------------------
// tray.h
// ----------------------------------------------------------------------------

int32_t hemopod_tray_claim(const uint8_t *name, size_t len) {
    static wchar_t title[NAME_CAP];
    widen(name, len, title, NAME_CAP);
    wchar_t mutex_name[NAME_CAP + 16] = L"Local\\";
    lstrcatW(mutex_name, title);
    HANDLE mutex = CreateMutexW(NULL, TRUE, mutex_name);
    if (mutex && GetLastError() == ERROR_ALREADY_EXISTS) {
        for (DWORD waited = 0;; waited += 100) {
            HWND other = FindWindowW(CLASS_NAME, title);
            if (other) {
                DWORD pid = 0;
                GetWindowThreadProcessId(other, &pid);
                AllowSetForegroundWindow(pid);
                PostMessageW(other, MSG_SHOW, 0, 0);
                return 0;
            }
            // The other one is starting or ending. When it has ended, the mutex is free.
            DWORD got = WaitForSingleObject(mutex, 100);
            if (got == WAIT_OBJECT_0 || got == WAIT_ABANDONED) break;
            if (waited >= CLAIM_WAIT_MS) return 0;
        }
    }
    // The mutex stays taken until the process ends.
    g_ordered = CreateEventW(NULL, FALSE, FALSE, NULL);
    g_started = CreateEventW(NULL, TRUE, FALSE, NULL);
    g_ended = CreateEventW(NULL, TRUE, FALSE, NULL);
    g_thread = CreateThread(NULL, 0, serve, title, 0, NULL);
    if (g_thread) WaitForSingleObject(g_started, INFINITE);
    return 1;
}

void hemopod_tray_open(void) { if (g_window) PostMessageW(g_window, MSG_OPEN, 0, 0); }
int32_t hemopod_tray_ready(void) { return g_shown != 0; }

void hemopod_tray_menu_begin(const uint8_t *tip, size_t len) {
    g_draft_count = 0;
    widen(tip, len, g_draft_tip, 128);
}

void hemopod_tray_menu_item(const uint8_t *label, size_t len, uint32_t inner, uint32_t look, uint32_t order, uint64_t key) {
    if (g_draft_count == ITEM_CAP) return;
    Item *it = &g_draft[g_draft_count++];
    *it = (Item){ .inner = inner, .look = look, .order = order, .key = key };
    widen(label, len, it->label, LABEL_CAP);
}

void hemopod_tray_menu_end(void) {
    AcquireSRWLockExclusive(&g_lock);
    bool other_tip = lstrcmpW(g_tip, g_draft_tip) != 0;
    memcpy(g_items, g_draft, sizeof(Item) * g_draft_count);
    memcpy(g_tip, g_draft_tip, sizeof g_tip);
    g_count = g_draft_count;
    ReleaseSRWLockExclusive(&g_lock);
    if (other_tip && g_window) PostMessageW(g_window, MSG_TIP, 0, 0);
}

void hemopod_tray_say(const uint8_t *title, size_t title_len, const uint8_t *text, size_t text_len, uint64_t key) {
    Note *note = g_window ? HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, sizeof(Note)) : NULL;
    if (!note) return;
    widen(title, title_len, note->title, 64);
    widen(text, text_len, note->text, 256);
    note->key = key;
    if (!PostMessageW(g_window, MSG_SAY, 0, (LPARAM)note)) HeapFree(GetProcessHeap(), 0, note);
}

uint32_t hemopod_tray_next(uint64_t *key) {
    Order first = { ORDER_NOTHING, 0 };
    AcquireSRWLockExclusive(&g_lock);
    if (g_order_count > 0) {
        first = g_orders[0];
        memmove(g_orders, g_orders + 1, sizeof(Order) * --g_order_count);
    }
    ReleaseSRWLockExclusive(&g_lock);
    *key = first.key;
    return first.order;
}

void hemopod_tray_wait(uint32_t ms) { if (g_ordered) WaitForSingleObject(g_ordered, ms); else Sleep(ms); }

static BOOL CALLBACK raise(HWND window, LPARAM unused) {
    (void)unused;
    wchar_t name[64];
    DWORD pid = 0;
    GetWindowThreadProcessId(window, &pid);
    if (pid != GetCurrentProcessId() || !IsWindowVisible(window) || !GetClassNameW(window, name, 64) || lstrcmpW(name, UI_CLASS) != 0) return TRUE;
    if (IsIconic(window)) ShowWindow(window, SW_RESTORE);
    SetForegroundWindow(window);
    return FALSE;
}

void hemopod_tray_front(uint32_t shown) {
    if (shown) { EnumWindows(raise, 0); return; }
    // What only the window needed goes back to Windows at once, not when memory gets short.
    SetProcessWorkingSetSize(GetCurrentProcess(), (SIZE_T)-1, (SIZE_T)-1);
}

void hemopod_tray_close(void) {
    if (!g_thread) return;
    SetEvent(g_ended);
    if (g_window) PostMessageW(g_window, MSG_END, 0, 0);
    // Explorer may hang. Its icon then goes away when the pointer passes over it.
    WaitForSingleObject(g_thread, 2000);
    g_window = NULL;
}
