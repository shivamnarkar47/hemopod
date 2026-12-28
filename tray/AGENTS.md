module: tray/
level: L2
parent: ../AGENTS.md
members:
  tray.h: C interface of the icon, used by ../tray.blood; the numbers of orders and menu looks
  win.c: Windows; hidden window with its own thread, icon and notifications of the notification area, one instance by mutex
  mac.m: macOS; menu bar icon, menu and notifications with AppKit and UserNotifications, one instance per engine by a lock file
protocol: Update this header on change, then check AGENTS.md
