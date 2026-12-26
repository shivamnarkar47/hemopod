// [INPUT]: depends on nothing
// [OUTPUT]: provides the C interface of the tray icon, and the numbers both sides share
// [POS]: between tray.blood and win.c or mac.m, which implement it for their system
// [PROTOCOL]: Update this header on change, then check AGENTS.md
#ifndef HEMOPOD_TRAY_H
#define HEMOPOD_TRAY_H
#include <stddef.h>
#include <stdint.h>

// Orders. Those from ORDER_FIRST_OTHER on mean something to tray.blood only, and come back as they went in.
enum { ORDER_NOTHING = 0, ORDER_SHOW = 1, ORDER_BOX = 2, ORDER_QUIT = 3, ORDER_FIRST_OTHER = 4 };

// Look of a menu item.
enum { LOOK_PLAIN = 0, LOOK_GREY = 1, LOOK_CHECKED = 2, LOOK_LINE = 3, LOOK_MAIN = 4 };

// All text is UTF-8 without a final NUL. Every function is for the window thread.

// Makes this process the one Hemopod called `name`. Returns 0 when there is one already, which then comes to the front.
int32_t hemopod_tray_claim(const uint8_t *name, size_t len);
// Shows the icon. Calling it again does nothing.
void hemopod_tray_open(void);
// 1 while the icon is there, so that the user can get back to a closed window.
int32_t hemopod_tray_ready(void);

// A new menu: begin, every item from top to bottom, end.
void hemopod_tray_menu_begin(const uint8_t *tip, size_t len);
void hemopod_tray_menu_item(const uint8_t *label, size_t len, uint32_t inner, uint32_t look, uint32_t order, uint64_t key);
void hemopod_tray_menu_end(void);

// Shows a notification. A click on it gives ORDER_BOX with `key`, or ORDER_SHOW when `key` is 0.
void hemopod_tray_say(const uint8_t *title, size_t title_len, const uint8_t *text, size_t text_len, uint64_t key);

// Takes the oldest order out, or returns ORDER_NOTHING.
uint32_t hemopod_tray_next(uint64_t *key);
// Waits up to `ms` for an order. Only while ui has no window: on macOS it also serves the events of the app.
void hemopod_tray_wait(uint32_t ms);

// 1: the window is there and should come to the front. 0: it is gone.
void hemopod_tray_front(uint32_t shown);
// Takes the icon away.
void hemopod_tray_close(void);
#endif
