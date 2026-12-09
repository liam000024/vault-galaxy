// Draws the Vault Galaxy app icon. Usage: icon <out.png> [pixels]. icon.icns was made from it: one PNG per size
// of an .iconset folder (16 to 1024 px), then `iconutil -c icns`.
import CoreGraphics
import Foundation
import ImageIO

let S: CGFloat = 1024 // everything below is drawn on a 1024 grid and scaled to the size asked for
let px = CommandLine.arguments.count > 2 ? CGFloat(Double(CommandLine.arguments[2]) ?? 1024) : S
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: Int(px), height: Int(px), bitsPerComponent: 8, bytesPerRow: 0, space: space,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
func rgba(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: space, components: [r / 255, g / 255, b / 255, a])!
}
func gradient(_ stops: [(CGFloat, CGColor)]) -> CGGradient {
    CGGradient(colorsSpace: space, colors: stops.map { $0.1 } as CFArray, locations: stops.map { $0.0 })!
}
func circle(_ c: CGPoint, _ r: CGFloat) -> CGRect { CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2) }

ctx.scaleBy(x: px / S, y: px / S)

// the rounded square every Mac icon sits in
let body = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 185, cornerHeight: 185, transform: nil)
ctx.addPath(body)
ctx.clip()
let c = CGPoint(x: 512, y: 530)
ctx.drawRadialGradient(gradient([(0, rgba(28, 21, 32)), (1, rgba(0, 0, 0))]), startCenter: c, startRadius: 0, endCenter: c, endRadius: 600,
                       options: [.drawsAfterEndLocation])

var seed: UInt64 = 42
func rnd() -> CGFloat {
    seed = seed &* 6364136223846793005 &+ 1442695040888963407
    return CGFloat((seed >> 33) % 100000) / 100000
}
for _ in 0..<170 {
    let p = CGPoint(x: 100 + rnd() * 824, y: 100 + rnd() * 824), r = 0.7 + rnd() * rnd() * 3.2
    ctx.setFillColor(rgba(255, 248, 235, 0.25 + rnd() * 0.7))
    ctx.fillEllipse(in: circle(p, r))
}
ctx.drawRadialGradient(gradient([(0, rgba(242, 150, 70, 0.55)), (0.5, rgba(224, 119, 46, 0.18)), (1, rgba(224, 119, 46, 0))]),
                       startCenter: c, startRadius: 0, endCenter: c, endRadius: 430, options: [])

let R: CGFloat = 150     // radius of the hole's shadow
let tilt: CGFloat = 0.21 // how flat the disk looks from this angle
let disk = gradient([(0, rgba(255, 246, 224)), (0.22, rgba(255, 214, 140, 0.97)), (0.6, rgba(240, 138, 53, 0.75)), (1, rgba(194, 65, 12, 0))])
func halfDisk(near: Bool) {
    ctx.saveGState()
    // the near half of the disk is the lower half of the picture
    ctx.clip(to: CGRect(x: 0, y: near ? 0 : c.y, width: S, height: near ? c.y : S - c.y))
    ctx.translateBy(x: c.x, y: c.y)
    ctx.scaleBy(x: 1, y: tilt)
    ctx.drawRadialGradient(disk, startCenter: .zero, startRadius: R * 1.12, endCenter: .zero, endRadius: 420, options: [])
    ctx.restoreGState()
}
halfDisk(near: false)
// light bent over the top and under the bottom of the hole
ctx.drawRadialGradient(gradient([(0, rgba(255, 244, 220, 0.95)), (0.35, rgba(246, 170, 85, 0.55)), (1, rgba(224, 119, 46, 0))]),
                       startCenter: c, startRadius: R, endCenter: c, endRadius: R * 1.75, options: [])
ctx.setFillColor(rgba(0, 0, 0))
ctx.fillEllipse(in: circle(c, R))
ctx.setStrokeColor(rgba(255, 246, 228))
ctx.setLineWidth(5)
ctx.setShadow(offset: .zero, blur: 22 * px / S, color: rgba(255, 190, 110)) // a shadow's blur ignores the scale above
ctx.strokeEllipse(in: circle(c, R + 2))
ctx.setShadow(offset: .zero, blur: 0, color: nil)
halfDisk(near: true)

// a faint edge so the icon keeps its shape on a dark Dock
ctx.resetClip()
ctx.addPath(body)
ctx.setStrokeColor(rgba(255, 255, 255, 0.10))
ctx.setLineWidth(3)
ctx.strokePath()

let out = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "icon.png")
let dest = CGImageDestinationCreateWithURL(out as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
guard CGImageDestinationFinalize(dest) else { fatalError("could not write \(out.path)") }
