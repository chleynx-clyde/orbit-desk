// orbit-helper — Orbit 的 macOS 原生小助手
// 子命令：
//   ocr <imagePath> [langs]          使用 Vision 识别图片文字，输出 JSON
//   frontmost                        输出当前前台应用 {pid,bundleId,name,path}
//   activate <pid>                   激活指定进程的应用
//   paste                            模拟 ⌘V（需要“辅助功能”权限）
//   trusted [--prompt]               检查辅助功能权限
//   clipwatch                        常驻：剪贴板变化时输出一行 JSON
//   appinfo <iconSize>               从 stdin 读取 "appPath\ticonOut" 行，输出应用名称/图标
import AppKit
import ApplicationServices
import Foundation
import Vision

setvbuf(stdout, nil, _IOLBF, 0)

func emit(_ obj: Any) {
  if let data = try? JSONSerialization.data(withJSONObject: obj, options: []),
    var s = String(data: data, encoding: .utf8)
  {
    s += "\n"
    FileHandle.standardOutput.write(s.data(using: .utf8)!)
  }
}

func fail(_ msg: String) -> Never {
  emit(["error": msg])
  exit(1)
}

func pngData(_ image: NSImage, size: Int) -> Data? {
  guard
    let rep = NSBitmapImageRep(
      bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
      samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
      bytesPerRow: 0, bitsPerPixel: 0)
  else { return nil }
  rep.size = NSSize(width: size, height: size)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSGraphicsContext.current?.imageInterpolation = .high
  image.draw(
    in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy,
    fraction: 1.0)
  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])
}

let args = CommandLine.arguments
guard args.count >= 2 else {
  fail("usage: orbit-helper <ocr|frontmost|activate|paste|trusted|clipwatch|appinfo>")
}

switch args[1] {
case "ocr":
  guard args.count >= 3 else { fail("missing image path") }
  let url = URL(fileURLWithPath: args[2])
  var langs = ["zh-Hans", "zh-Hant", "en-US", "ja-JP", "ko-KR"]
  if args.count >= 4 { langs = args[3].split(separator: ",").map(String.init) }
  guard let img = NSImage(contentsOf: url),
    let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil)
  else { fail("无法读取图片") }
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.usesLanguageCorrection = true
  if let supported = try? req.supportedRecognitionLanguages() {
    let filtered = langs.filter { supported.contains($0) }
    req.recognitionLanguages = filtered.isEmpty ? ["en-US"] : filtered
  }
  let handler = VNImageRequestHandler(cgImage: cg, options: [:])
  do { try handler.perform([req]) } catch { fail("识别失败: \(error.localizedDescription)") }
  var lines: [[String: Any]] = []
  for o in req.results ?? [] {
    guard let top = o.topCandidates(1).first else { continue }
    let b = o.boundingBox
    lines.append([
      "text": top.string,
      "confidence": Double(top.confidence),
      "x": Double(b.origin.x),
      "y": Double(1 - b.origin.y - b.size.height),
      "w": Double(b.size.width),
      "h": Double(b.size.height),
    ])
  }
  let text = lines.compactMap { $0["text"] as? String }.joined(separator: "\n")
  emit(["text": text, "lines": lines, "width": cg.width, "height": cg.height])

case "frontmost":
  if let app = NSWorkspace.shared.frontmostApplication {
    emit([
      "pid": Int(app.processIdentifier),
      "bundleId": app.bundleIdentifier ?? "",
      "name": app.localizedName ?? "",
      "path": app.bundleURL?.path ?? "",
    ])
  } else {
    emit([:])
  }

case "activate":
  guard args.count >= 3, let pid = Int32(args[2]),
    let app = NSRunningApplication(processIdentifier: pid)
  else { fail("无效的 pid") }
  var ok = false
  // 1) 辅助功能 API（最可靠，需授权）
  if AXIsProcessTrusted() {
    let el = AXUIElementCreateApplication(pid)
    ok = AXUIElementSetAttributeValue(el, kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success
  }
  // 2) NSRunningApplication
  if !ok {
    ok = app.activate(options: [.activateAllWindows])
  }
  usleep(60_000)
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  emit(["ok": ok, "front": Int(front ?? -1), "matched": front == pid])

case "paste":
  let src = CGEventSource(stateID: .combinedSessionState)
  let vKey: CGKeyCode = 9
  let down = CGEvent(keyboardEventSource: src, virtualKey: vKey, keyDown: true)
  down?.flags = .maskCommand
  let up = CGEvent(keyboardEventSource: src, virtualKey: vKey, keyDown: false)
  up?.flags = .maskCommand
  down?.post(tap: .cghidEventTap)
  up?.post(tap: .cghidEventTap)
  emit(["ok": true, "trusted": AXIsProcessTrusted()])

case "trusted":
  let prompt = args.contains("--prompt")
  let key = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
  let opts = [key: prompt] as CFDictionary
  emit(["trusted": AXIsProcessTrustedWithOptions(opts)])

case "selection":
  // 读取前台应用中选中的文本：优先辅助功能 API，失败则模拟 ⌘C 并恢复剪贴板
  guard AXIsProcessTrusted() else { emit(["text": "", "via": "none", "trusted": false]); exit(0) }
  let sys = AXUIElementCreateSystemWide()
  var focused: CFTypeRef?
  if AXUIElementCopyAttributeValue(sys, kAXFocusedUIElementAttribute as CFString, &focused) == .success, let el = focused {
    var sel: CFTypeRef?
    if AXUIElementCopyAttributeValue(el as! AXUIElement, kAXSelectedTextAttribute as CFString, &sel) == .success,
      let s = sel as? String, !s.isEmpty
    {
      emit(["text": s, "via": "ax", "trusted": true])
      exit(0)
    }
  }
  let pb = NSPasteboard.general
  let saved: [[(NSPasteboard.PasteboardType, Data)]] = (pb.pasteboardItems ?? []).map { item in
    item.types.compactMap { t in item.data(forType: t).map { (t, $0) } }
  }
  let before = pb.changeCount
  let src = CGEventSource(stateID: .combinedSessionState)
  let cKey: CGKeyCode = 8
  let cDown = CGEvent(keyboardEventSource: src, virtualKey: cKey, keyDown: true)
  cDown?.flags = .maskCommand
  let cUp = CGEvent(keyboardEventSource: src, virtualKey: cKey, keyDown: false)
  cUp?.flags = .maskCommand
  cDown?.post(tap: .cghidEventTap)
  cUp?.post(tap: .cghidEventTap)
  var waited = 0
  while pb.changeCount == before && waited < 450 {
    usleep(15_000)
    waited += 15
  }
  var text = ""
  if pb.changeCount != before {
    text = pb.string(forType: .string) ?? ""
    // 恢复原剪贴板内容
    pb.clearContents()
    let items: [NSPasteboardItem] = saved.map { pairs in
      let it = NSPasteboardItem()
      for (t, d) in pairs { it.setData(d, forType: t) }
      return it
    }
    if !items.isEmpty { pb.writeObjects(items) }
  }
  emit(["text": text, "via": "copy", "trusted": true])

case "clipwatch":
  let pb = NSPasteboard.general
  var last = pb.changeCount
  emit(["ready": true, "changeCount": last])
  let timer = Timer(timeInterval: 0.3, repeats: true) { _ in
    let c = pb.changeCount
    if c != last {
      last = c
      let types = (pb.types ?? []).map { $0.rawValue }
      let app = NSWorkspace.shared.frontmostApplication
      var files: [String] = []
      if types.contains("public.file-url") {
        let urls = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]
        files = (urls ?? []).map { $0.path }
      }
      emit([
        "changeCount": c,
        "types": types,
        "files": files,
        "app": app?.localizedName ?? "",
        "bundleId": app?.bundleIdentifier ?? "",
      ])
    }
  }
  RunLoop.main.add(timer, forMode: .common)
  // 父进程退出（stdin 关闭）时结束
  DispatchQueue.global().async {
    while readLine() != nil {}
    exit(0)
  }
  RunLoop.main.run()

case "appinfo":
  let size = args.count >= 3 ? (Int(args[2]) ?? 128) : 128
  let fm = FileManager.default
  while let line = readLine() {
    let parts = line.components(separatedBy: "\t")
    let path = parts[0]
    if path.isEmpty { continue }
    var name = fm.displayName(atPath: path)
    if name.hasSuffix(".app") { name = String(name.dropLast(4)) }
    let bundle = Bundle(path: path)
    let bundleId = bundle?.bundleIdentifier ?? ""
    var iconWritten = false
    if parts.count >= 2, parts[1] != "-" {
      let icon = NSWorkspace.shared.icon(forFile: path)
      if let data = pngData(icon, size: size) {
        iconWritten = (try? data.write(to: URL(fileURLWithPath: parts[1]))) != nil
      }
    }
    let englishName =
      (bundle?.infoDictionary?["CFBundleName"] as? String)
      ?? URL(fileURLWithPath: path).deletingPathExtension().lastPathComponent
    emit([
      "path": path, "name": name, "englishName": englishName, "bundleId": bundleId,
      "icon": iconWritten,
    ])
  }

default:
  fail("unknown command \(args[1])")
}
