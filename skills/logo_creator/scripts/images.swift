import AppKit
// images sheet <klasör> <adet> <çıktı.png>     kontrol sayfası: büyük + 32px halleri
// images tile  <girdi.png> <çıktı.jpg>         karoyu bulup kırpar, 512px
// images icon  <girdi.png> <çıktı.png>         1024px macOS ikonu: 824px karo, şeffaf kenar
// images ico   <girdi.png> <çıktı.ico>         Windows ikonu (16-256), karo kenara kadar dolu
let a = CommandLine.arguments
func load(_ p: String) -> NSBitmapImageRep? { (try? Data(contentsOf: URL(fileURLWithPath: p))).flatMap { NSBitmapImageRep(data: $0) } }
func canvas(_ w: Int, _ h: Int) -> (NSBitmapImageRep, CGContext) {
  let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  let g = NSGraphicsContext(bitmapImageRep: r)!; g.cgContext.interpolationQuality = .high
  NSGraphicsContext.current = g; return (r, g.cgContext) }
func save(_ r: NSBitmapImageRep, _ p: String) {
  NSGraphicsContext.current?.flushGraphics()
  let jpg = p.hasSuffix(".jpg")
  try! r.representation(using: jpg ? .jpeg : .png, properties: jpg ? [.compressionFactor: 0.9] : [:])!.write(to: URL(fileURLWithPath: p)) }

// Karonun kenarı: orta bölgedeki satır/sütunlarda dıştan içe ilk belirgin renk sıçraması.
func findTile(_ s: NSBitmapImageRep, _ name: String) -> CGRect {
  let w = s.pixelsWide, h = s.pixelsHigh
  func px(_ x: Int, _ y: Int) -> [Double] { let c = s.colorAt(x: x, y: y)!.usingColorSpace(.deviceRGB)!; return [c.redComponent, c.greenComponent, c.blueComponent].map(Double.init) }
  func far(_ p: [Double], _ q: [Double]) -> Bool { zip(p, q).map { abs($0 - $1) }.reduce(0, +) > 0.13 }
  func edge(_ n: Int, _ at: (Int) -> [Double]) -> Int { for i in 6..<(n / 3) where far(at(i), at(i - 6)) && far(at(i + 4), at(0)) { return i }; return -1 }
  func med(_ v: [Int]) -> Int { v.sorted()[v.count / 2] }
  let f = [0.4, 0.45, 0.5, 0.55, 0.6], ys = f.map { Int($0 * Double(h)) }, xs = f.map { Int($0 * Double(w)) }
  let l = med(ys.map { y in edge(w) { px($0, y) } }), r = med(ys.map { y in edge(w) { px(w - 1 - $0, y) } })
  let t = med(xs.map { x in edge(h) { px(x, $0) } }), b = med(xs.map { x in edge(h) { px(x, h - 1 - $0) } })
  if min(l, r, t, b) < 0 { print("UYARI \(name): karo kenarı bulunamadı, görselin tamamı kullanıldı; gözle kontrol et"); return CGRect(x: 0, y: 0, width: w, height: h) }
  let k = 3 // kenardaki yumuşatma pikselleri dışarıda kalsın
  let q = CGRect(x: l + k, y: t + k, width: w - l - r - 2 * k, height: h - t - b - 2 * k)
  if abs(q.width / q.height - 1) > 0.03 { print("UYARI \(name): karo kare değil (\(Int(q.width))x\(Int(q.height))); gözle kontrol et") }
  return q }

// Köşelerde kalan zemini karonun kendi rengiyle doldurarak çizer.
func drawTile(_ s: NSBitmapImageRep, _ c: CGContext, _ box: CGRect, _ name: String) {
  let q = findTile(s, name), cg = s.cgImage!.cropping(to: q)!
  c.setFillColor(s.colorAt(x: Int(q.minX + q.width * 0.02), y: Int(q.midY))!.cgColor); c.fill(box)
  c.saveGState(); let rad = box.width * 0.27
  c.addPath(CGPath(roundedRect: box, cornerWidth: rad, cornerHeight: rad, transform: nil)); c.clip()
  c.draw(cg, in: box); c.restoreGState() }

func iconImage(_ s: NSBitmapImageRep, _ pad: CGFloat, _ name: String) -> NSBitmapImageRep {
  let (r, c) = canvas(1024, 1024), box = CGRect(x: pad, y: pad, width: 1024 - 2 * pad, height: 1024 - 2 * pad), rad = box.width * 0.2245
  c.addPath(CGPath(roundedRect: box, cornerWidth: rad, cornerHeight: rad, transform: nil)); c.clip()
  drawTile(s, c, box, name); NSGraphicsContext.current?.flushGraphics(); return r }

// 256 PNG, küçükler 32-bit BMP: eski Windows araçları küçük boyda PNG okumayabiliyor.
func ico(_ big: NSBitmapImageRep, _ path: String) {
  func le(_ v: Int, _ n: Int) -> [UInt8] { (0..<n).map { UInt8((v >> (8 * $0)) & 255) } }
  let sizes = [16, 24, 32, 48, 64, 128, 256]; var blobs: [Data] = []
  for z in sizes {
    let (r, c) = canvas(z, z); c.draw(big.cgImage!, in: CGRect(x: 0, y: 0, width: z, height: z)); NSGraphicsContext.current?.flushGraphics()
    if z == 256 { blobs.append(r.representation(using: .png, properties: [:])!); continue }
    var d = Data(le(40, 4) + le(z, 4) + le(z * 2, 4) + le(1, 2) + le(32, 2) + [UInt8](repeating: 0, count: 24))
    for y in (0..<z).reversed() { for x in 0..<z { let q = r.colorAt(x: x, y: y)!
      d.append(contentsOf: [q.blueComponent, q.greenComponent, q.redComponent, q.alphaComponent].map { UInt8(max(0, min(255, ($0 * 255).rounded()))) }) } }
    d.append(Data(count: (z + 31) / 32 * 4 * z)); blobs.append(d) }
  var out = Data(le(0, 2) + le(1, 2) + le(sizes.count, 2)), off = 6 + 16 * sizes.count
  for (z, b) in zip(sizes, blobs) { out.append(contentsOf: [UInt8(z % 256), UInt8(z % 256), 0, 0] + le(1, 2) + le(32, 2) + le(b.count, 4) + le(off, 4)); off += b.count }
  blobs.forEach { out.append($0) }; try! out.write(to: URL(fileURLWithPath: path)) }

switch a.count > 1 ? a[1] : "" {
case "sheet":
  let n = Int(a[3])!, cols = 3, rows = (n + 2) / 3, W = 1200, H = rows * 400 + 60
  let (r, _) = canvas(W, H); NSColor.gray.setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
  for i in 0..<n { guard let im = NSImage(contentsOfFile: a[2] + String(format: "/%02d.png", i + 1)) else { print("EKSİK \(i + 1)"); continue }
    im.draw(in: NSRect(x: (i % cols) * 400 + 5, y: H - (i / cols + 1) * 400 + 5, width: 390, height: 390))
    im.draw(in: NSRect(x: 20 + i * min(100, (W - 60) / n), y: 14, width: 32, height: 32)) }
  save(r, a[4])
case "tile":
  guard let s = load(a[2]) else { print("OKUNAMADI \(a[2])"); exit(1) }
  let (r, c) = canvas(512, 512); drawTile(s, c, CGRect(x: 0, y: 0, width: 512, height: 512), a[2]); save(r, a[3])
case "icon", "ico":
  guard let s = load(a[2]) else { print("OKUNAMADI \(a[2])"); exit(1) }
  if a[1] == "icon" { save(iconImage(s, 100, a[2]), a[3]) } else { ico(iconImage(s, 24, a[2]), a[3]) }
default: print("kullanım: images sheet|tile|icon|ico ..."); exit(2) }
