// [INPUT]: depends on tray.h; AppKit, UserNotifications; POSIX flock and SIGUSR1
// [OUTPUT]: provides tray.h for macOS
// [POS]: the icon in the menu bar, its menu and notifications. One instance per engine by a lock file; the window thread pumps AppKit events while no window is open.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
#include "tray.h"

#import <AppKit/AppKit.h>
#import <UserNotifications/UserNotifications.h>

#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <time.h>
#include <unistd.h>

#define NAME_CAP 80
#define ITEM_CAP 64
#define ORDER_CAP 32

typedef struct { uint32_t order; uint64_t key; } Order;

// The window thread and the notification callbacks write, the window thread takes. Under g_lock.
static pthread_mutex_t g_lock = PTHREAD_MUTEX_INITIALIZER;
static Order g_orders[ORDER_CAP];
static uint32_t g_order_count;

// Set by SIGUSR1 when another Hemopod asks this one to show itself.
static volatile sig_atomic_t g_poked;

static void on_poke(int sig) {
    (void)sig;
    g_poked = 1;
}

static void push_order(uint32_t order, uint64_t key) {
    pthread_mutex_lock(&g_lock);
    if (g_order_count < ORDER_CAP) g_orders[g_order_count++] = (Order){ order, key };
    pthread_mutex_unlock(&g_lock);
}

static bool has_orders(void) {
    pthread_mutex_lock(&g_lock);
    bool any = g_order_count > 0 || g_poked != 0;
    pthread_mutex_unlock(&g_lock);
    return any;
}

static NSString *utf8(const uint8_t *bytes, size_t len) {
    if (!bytes || len == 0) return @"";
    NSString *text = [[NSString alloc] initWithBytes:bytes length:len encoding:NSUTF8StringEncoding];
    return text ? text : @"";
}

static void doze(uint32_t ms) {
    struct timespec ts = { (time_t)(ms / 1000), (long)(ms % 1000) * 1000000L };
    (void)nanosleep(&ts, NULL);
}

// ----------------------------------------------------------------------------
// Menu and notification callbacks
// ----------------------------------------------------------------------------

@interface HemoItem : NSMenuItem
@property (nonatomic, assign) uint32_t order_code;
@property (nonatomic, assign) uint64_t order_key;
@end
@implementation HemoItem
@end

@interface HemoEntry : NSObject
@property (nonatomic, copy) NSString *label;
@property (nonatomic, assign) uint32_t inner;
@property (nonatomic, assign) uint32_t look;
@property (nonatomic, assign) uint32_t order_code;
@property (nonatomic, assign) uint64_t order_key;
@end
@implementation HemoEntry
@end

@interface HemoBridge : NSObject <UNUserNotificationCenterDelegate>
- (void)chosen:(HemoItem *)sender;
@end
@implementation HemoBridge
- (void)chosen:(HemoItem *)sender {
    if (sender.order_code == ORDER_NOTHING) return;
    push_order(sender.order_code, sender.order_key);
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
    (void)center;
    (void)notification;
    completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList);
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
 didReceiveNotificationResponse:(UNNotificationResponse *)response
          withCompletionHandler:(void (^)(void))completionHandler {
    (void)center;
    NSNumber *number = response.notification.request.content.userInfo[@"key"];
    uint64_t key = number ? number.unsignedLongLongValue : 0;
    push_order(key != 0 ? ORDER_BOX : ORDER_SHOW, key);
    completionHandler();
}
@end

// Window thread only.
static HemoBridge *g_bridge;
static NSStatusItem *g_status;
static NSMenu *g_menu;
static NSString *g_tip;
static NSMutableArray<HemoEntry *> *g_draft;
static NSString *g_draft_tip;
static UNUserNotificationCenter *g_center;
static uint64_t g_note_seq;
static int g_lock_fd = -1;

// ----------------------------------------------------------------------------
// tray.h
// ----------------------------------------------------------------------------

int32_t hemopod_tray_claim(const uint8_t *name, size_t len) {
    char key[NAME_CAP + 1];
    size_t n = len < NAME_CAP ? len : NAME_CAP;
    if (name && n > 0) memcpy(key, name, n);
    key[n] = 0;

    // The handler goes in before the pid is written: another launch may signal us at once.
    struct sigaction sa;
    memset(&sa, 0, sizeof sa);
    sa.sa_handler = on_poke;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = SA_RESTART;
    (void)sigaction(SIGUSR1, &sa, NULL);

    char path[256];
    snprintf(path, sizeof path, "/tmp/hemopod-%u-%s.lock", (unsigned)getuid(), key);
    int fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (fd >= 0) {
        if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
            char text[32] = {0};
            ssize_t got = pread(fd, text, sizeof text - 1, 0);
            close(fd);
            if (got > 0) {
                pid_t pid = (pid_t)strtol(text, NULL, 10);
                if (pid > 0 && pid != getpid()) (void)kill(pid, SIGUSR1);
            }
            return 0;
        }
        (void)ftruncate(fd, 0);
        char text[32];
        int plen = snprintf(text, sizeof text, "%d\n", (int)getpid());
        if (plen > 0) (void)pwrite(fd, text, (size_t)plen, 0);
        g_lock_fd = fd;
    }

    @autoreleasepool {
        g_bridge = [[HemoBridge alloc] init];
        // Without a bundle there is no notification identity; the menu still works.
        if ([NSBundle mainBundle].bundleIdentifier != nil) {
            g_center = [UNUserNotificationCenter currentNotificationCenter];
            g_center.delegate = g_bridge;
            [g_center requestAuthorizationWithOptions:UNAuthorizationOptionAlert
                                    completionHandler:^(BOOL granted, NSError *error) {
                (void)granted;
                (void)error;
            }];
        }
    }
    return 1;
}

void hemopod_tray_open(void) {
    if (g_status || NSApp == nil) return;
    @autoreleasepool {
        g_status = [[NSStatusBar systemStatusBar] statusItemWithLength:NSSquareStatusItemLength];
        NSButton *button = g_status.button;
        NSImage *image = [NSImage imageWithSystemSymbolName:@"drop.fill" accessibilityDescription:@"Hemopod"];
        if (image) {
            [image setTemplate:YES];
            button.image = image;
        } else {
            button.title = @"Hemopod";
        }
        if (g_tip) button.toolTip = g_tip;
        if (g_menu) g_status.menu = g_menu;
    }
}

int32_t hemopod_tray_ready(void) { return g_status != nil ? 1 : 0; }

void hemopod_tray_menu_begin(const uint8_t *tip, size_t len) {
    g_draft = [NSMutableArray array];
    g_draft_tip = utf8(tip, len);
}

void hemopod_tray_menu_item(const uint8_t *label, size_t len, uint32_t inner, uint32_t look, uint32_t order, uint64_t key) {
    if (!g_draft || g_draft.count >= ITEM_CAP) return;
    HemoEntry *entry = [[HemoEntry alloc] init];
    entry.label = utf8(label, len);
    entry.inner = inner;
    entry.look = look;
    entry.order_code = order;
    entry.order_key = key;
    [g_draft addObject:entry];
}

void hemopod_tray_menu_end(void) {
    if (!g_draft) return;
    @autoreleasepool {
        NSArray<HemoEntry *> *entries = g_draft;
        g_draft = nil;
        NSMenu *menu = [[NSMenu alloc] initWithTitle:@""];
        menu.autoenablesItems = NO;
        NSMenu *sub = nil;
        for (NSUInteger i = 0; i < entries.count; i++) {
            HemoEntry *entry = entries[i];
            if (entry.look == LOOK_LINE) {
                [menu addItem:[NSMenuItem separatorItem]];
                continue;
            }
            BOOL has_sub = !entry.inner && i + 1 < entries.count && entries[i + 1].inner;
            if (has_sub) {
                sub = [[NSMenu alloc] initWithTitle:entry.label];
                sub.autoenablesItems = NO;
                NSMenuItem *head = [[NSMenuItem alloc] initWithTitle:entry.label action:NULL keyEquivalent:@""];
                head.submenu = sub;
                head.enabled = entry.look != LOOK_GREY;
                if (entry.look == LOOK_CHECKED) head.state = NSControlStateValueOn;
                [menu addItem:head];
                continue;
            }
            HemoItem *item = [[HemoItem alloc] initWithTitle:entry.label action:NULL keyEquivalent:@""];
            item.order_code = entry.order_code;
            item.order_key = entry.order_key;
            item.enabled = entry.look != LOOK_GREY;
            if (entry.look == LOOK_CHECKED) item.state = NSControlStateValueOn;
            if (entry.order_code != ORDER_NOTHING) {
                item.target = g_bridge;
                item.action = @selector(chosen:);
            }
            [(entry.inner && sub ? sub : menu) addItem:item];
        }
        g_menu = menu;
        g_tip = g_draft_tip ? g_draft_tip : @"";
        g_draft_tip = nil;
        if (g_status) {
            g_status.menu = menu;
            g_status.button.toolTip = g_tip;
        }
    }
}

void hemopod_tray_say(const uint8_t *title, size_t title_len, const uint8_t *text, size_t text_len, uint64_t key) {
    if (!g_status || !g_center) return;
    @autoreleasepool {
        UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
        content.title = utf8(title, title_len);
        content.body = utf8(text, text_len);
        if (key != 0) content.userInfo = @{ @"key": @(key) };
        NSString *ident = [NSString stringWithFormat:@"hemopod-%llu", (unsigned long long)g_note_seq++];
        UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:ident content:content trigger:nil];
        [g_center addNotificationRequest:request withCompletionHandler:^(NSError *error) {
            (void)error;
        }];
    }
}

uint32_t hemopod_tray_next(uint64_t *key) {
    Order first = { ORDER_NOTHING, 0 };
    pthread_mutex_lock(&g_lock);
    if (g_order_count > 0) {
        first = g_orders[0];
        memmove(g_orders, g_orders + 1, sizeof(Order) * --g_order_count);
    }
    pthread_mutex_unlock(&g_lock);
    if (first.order == ORDER_NOTHING && g_poked) {
        g_poked = 0;
        first = (Order){ ORDER_SHOW, 0 };
    }
    *key = first.key;
    return first.order;
}

void hemopod_tray_wait(uint32_t ms) {
    if (![NSThread isMainThread] || NSApp == nil) {
        doze(ms);
        return;
    }
    @autoreleasepool {
        NSDate *until = [NSDate dateWithTimeIntervalSinceNow:(double)ms / 1000.0];
        for (uint32_t i = 0; i < 64; i++) {
            NSEvent *event = [NSApp nextEventMatchingMask:NSEventMaskAny
                                                untilDate:(i == 0 ? until : [NSDate distantPast])
                                                   inMode:NSDefaultRunLoopMode
                                                  dequeue:YES];
            if (!event) break;
            // Wakeup sentinels of ui: the caller checks its channels on the next pass.
            if (event.type == NSEventTypeApplicationDefined) break;
            [NSApp sendEvent:event];
            if (has_orders()) break;
        }
    }
}

void hemopod_tray_front(uint32_t shown) {
    if (![NSThread isMainThread] || NSApp == nil) return;
    @autoreleasepool {
        if (!shown) {
            // With the window gone only the menu bar icon remains; a Dock icon could reopen nothing.
            [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
            return;
        }
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        for (NSWindow *window in NSApp.windows) {
            if ([window isMiniaturized]) [window deminiaturize:nil];
        }
        [NSApp activateIgnoringOtherApps:YES];
    }
}

void hemopod_tray_close(void) {
    @autoreleasepool {
        if (g_status) {
            g_status.menu = nil;
            [[NSStatusBar systemStatusBar] removeStatusItem:g_status];
            g_status = nil;
        }
        if (g_center) {
            g_center.delegate = nil;
            g_center = nil;
        }
        if (g_lock_fd >= 0) {
            close(g_lock_fd);
            g_lock_fd = -1;
        }
    }
}
