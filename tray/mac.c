// [INPUT]: depends on tray.h
// [OUTPUT]: provides tray.h for macOS, without an icon
// [POS]: hemopod has no menu bar item yet. hemopod_tray_ready answers 0, so a closed window ends the program there.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
#include "tray.h"

int32_t hemopod_tray_claim(const uint8_t *name, size_t len) { (void)name; (void)len; return 1; }
void hemopod_tray_open(void) {}
int32_t hemopod_tray_ready(void) { return 0; }
void hemopod_tray_menu_begin(const uint8_t *tip, size_t len) { (void)tip; (void)len; }
void hemopod_tray_menu_item(const uint8_t *label, size_t len, uint32_t inner, uint32_t look, uint32_t order, uint64_t key) {
    (void)label; (void)len; (void)inner; (void)look; (void)order; (void)key;
}
void hemopod_tray_menu_end(void) {}
void hemopod_tray_say(const uint8_t *title, size_t title_len, const uint8_t *text, size_t text_len, uint64_t key) {
    (void)title; (void)title_len; (void)text; (void)text_len; (void)key;
}
uint32_t hemopod_tray_next(uint64_t *key) { *key = 0; return ORDER_NOTHING; }
void hemopod_tray_wait(uint32_t ms) { (void)ms; }
void hemopod_tray_front(uint32_t shown) { (void)shown; }
void hemopod_tray_close(void) {}
