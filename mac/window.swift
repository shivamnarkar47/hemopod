// [INPUT]: depends on the window list of macOS, which needs no permission for sizes and owners
// [OUTPUT]: provides exit 0 and the size once process PID has a window on screen; exit 1 after 20 s
// [POS]: run by smoke.sh: swift mac/window.swift PID
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import CoreGraphics
import Foundation

let pid = Int(CommandLine.arguments[1])!
let end = Date().addingTimeInterval(20)
while Date() < end {
    let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
    for window in all where window[kCGWindowOwnerPID as String] as? Int == pid {
        let bounds = window[kCGWindowBounds as String] as? [String: Double] ?? [:]
        let width = bounds["Width"] ?? 0, height = bounds["Height"] ?? 0
        if width > 300 && height > 200 {
            print("window on screen: \(Int(width)) x \(Int(height))")
            exit(0)
        }
    }
    usleep(200_000)
}
print("no window after 20 s")
exit(1)
