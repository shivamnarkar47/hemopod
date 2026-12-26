// [INPUT]: depends on icon/large.svg and icon/small.svg; AppKit as the renderer
// [OUTPUT]: provides an .iconset folder with the ten images iconutil wants
// [POS]: run by bundle.sh: swift mac/icon.swift ICON_DIR OUT.iconset
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import AppKit

let drawings = URL(fileURLWithPath: CommandLine.arguments[1])
let out = URL(fileURLWithPath: CommandLine.arguments[2])

func load(_ name: String) -> NSImage {
    guard let image = NSImage(contentsOf: drawings.appendingPathComponent(name)), image.isValid else {
        fatalError("cannot read \(name)")
    }
    return image
}
let large = load("large.svg")
let small = load("small.svg")

// The drawing fills 240 of its 256 units. Apple's icon grid fills 824 of 1024.
let scale = 824.0 / 1024.0 * 256.0 / 240.0

for points in [16, 32, 128, 256, 512] {
    for density in [1, 2] {
        let pixels = points * density
        let bitmap = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
            hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let side = Double(pixels) * scale
        let inset = (Double(pixels) - side) / 2
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        NSGraphicsContext.current!.imageInterpolation = .high
        // The same limit as in icon/make.ps1: the simple drawing below 40 px.
        (pixels < 40 ? small : large).draw(in: NSRect(x: inset, y: inset, width: side, height: side))
        NSGraphicsContext.restoreGraphicsState()
        let name = "icon_\(points)x\(points)\(density == 2 ? "@2x" : "").png"
        try bitmap.representation(using: .png, properties: [:])!.write(to: out.appendingPathComponent(name))
    }
}
