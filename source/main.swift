// Vault Galaxy for Mac: a window around index.html that feeds it the notes of one folder.
import Cocoa
import WebKit
import PDFKit
import ImageIO
import UniformTypeIdentifiers

let defaults = UserDefaults.standard
let skippedFolders: Set<String> = ["node_modules", "site-packages", "venv", "dist", "build"]
// Files the user adds are copied here, inside the mapped folder. Every file in it is shown, not only notes.
let addedFolder = "Added files"
// Pictures anywhere in the mapped folder are pages too, and the page may ask for their contents.
let pictureKinds: Set<String> = ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff", "avif"]

// The file at `rel` inside `root`, or nil when that path leads out of it (through ".." or a link).
// Everything the page asks for by path goes through here: it only ever names files, it never reaches them itself.
func inside(_ root: URL, _ rel: String) -> URL? {
    let home = root.resolvingSymlinksInPath().path
    let file = root.appendingPathComponent(String(rel.drop(while: { $0 == "/" }))).standardizedFileURL.resolvingSymlinksInPath()
    return file.path.hasPrefix(home + "/") ? file : nil
}

// Run by build.mjs after compiling: "Vault Galaxy" --selftest
if CommandLine.arguments.contains("--selftest") {
    // $TMPDIR first: where builds run in a sandbox, it names the one temp folder that can be written
    let fm = FileManager.default, temp = ProcessInfo.processInfo.environment["TMPDIR"] ?? NSTemporaryDirectory()
    let root = URL(fileURLWithPath: temp).appendingPathComponent("vg-selftest-\(getpid())")
    try! fm.createDirectory(at: root.appendingPathComponent("a"), withIntermediateDirectories: true)
    try! fm.createSymbolicLink(at: root.appendingPathComponent("out"), withDestinationURL: URL(fileURLWithPath: "/usr"))
    precondition(inside(root, "a/b.png") != nil && inside(root, "/a/b.png") != nil, "a path inside the folder is allowed")
    precondition(inside(root, "") == nil && inside(root, "../x") == nil && inside(root, "a/../../x") == nil, "a path that climbs out is refused")
    precondition(inside(root, "out/bin") == nil, "a link that leads out is refused")
    try? fm.removeItem(at: root)
    print("app selftest ok")
    exit(0)
}

// The text of an added file: plain text of any kind, PDF, Word and RTF. Anything else becomes a star with a name only.
// shortcut: PDFs and Word files are read again on every reload; cache their text if reloads get slow.
func readable(_ url: URL, size: Int) -> String {
    let kind = url.pathExtension.lowercased()
    var text = ""
    if size > 50_000_000 { return "" }
    if kind == "pdf" {
        text = PDFDocument(url: url)?.string ?? ""
    } else if ["rtf", "doc", "docx", "odt"].contains(kind) {
        text = (try? NSAttributedString(url: url, options: [:], documentAttributes: nil))?.string ?? ""
    } else if size < 1_000_000, let data = try? Data(contentsOf: url), !data.contains(0), let plain = String(data: data, encoding: .utf8) {
        text = plain
    }
    return String(text.prefix(300_000))
}

func scan(_ folder: URL, added: [String] = [], note: String = "") -> String {
    var files: [[String: Any]] = []
    let keys: [URLResourceKey] = [.contentModificationDateKey, .isDirectoryKey, .fileSizeKey]
    let base = folder.standardizedFileURL.path
    if let walker = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles]) {
        for case let url as URL in walker {
            let values = try? url.resourceValues(forKeys: Set(keys))
            if values?.isDirectory == true {
                if skippedFolders.contains(url.lastPathComponent) { walker.skipDescendants() }
                continue
            }
            // big folders stay responsive: at most 5000 pages, no note over 1 MB
            // shortcut: pictures count toward the 5000; give them their own limit if a folder of attachments ever crowds out notes
            guard files.count < 5000 else { break }
            let path = url.standardizedFileURL.path, size = values?.fileSize ?? 0, kind = url.pathExtension.lowercased()
            let rel = path.hasPrefix(base + "/") ? String(path.dropFirst(base.count + 1)) : url.lastPathComponent
            var entry: [String: Any] = ["path": rel, "mtime": (values?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000]
            if ["md", "markdown"].contains(kind) {
                guard size < 1_000_000, let note = try? String(contentsOf: url, encoding: .utf8) else { continue }
                entry["text"] = note
            } else if pictureKinds.contains(kind) {
                entry["pic"] = true
            } else if rel.hasPrefix(addedFolder + "/") || kind == "txt" {
                // plain-text notes count wherever they are; other kinds only once they were added
                entry["text"] = readable(url, size: size)
            } else {
                continue
            }
            // only the copies in "Added files" can be removed from inside the app
            if rel.hasPrefix(addedFolder + "/") { entry["removable"] = true }
            files.append(entry)
        }
    }
    var payload: [String: Any] = [
        "name": folder.lastPathComponent,
        "owner": NSFullUserName().split(separator: " ").first.map(String.init) ?? "",
        "obsidian": FileManager.default.fileExists(atPath: folder.appendingPathComponent(".obsidian").path),
        "files": files,
        "added": added,
        "note": note,
    ]
    if files.isEmpty {
        payload["error"] = "Nothing to map in “\(folder.lastPathComponent)” yet. Add files with + Add files, or pick another folder with File > Open Folder. If macOS asked for access to this folder, allow it, then press ⌘R."
    }
    let data = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8)
    return String(decoding: data, as: UTF8.self)
}

// Files dropped on the window are added to the map. Left alone, the web view would leave the map and show the dropped file.
final class DropWebView: WKWebView {
    var onDrop: (([URL]) -> Void)?

    private func files(_ drag: NSDraggingInfo) -> [URL] {
        (drag.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation { files(sender).isEmpty ? [] : .copy }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation { files(sender).isEmpty ? [] : .copy }
    override func draggingExited(_ sender: NSDraggingInfo?) {}
    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool { true }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = files(sender)
        if urls.isEmpty { return false }
        // after the drop has ended: copying can take a moment and may put up an alert
        DispatchQueue.main.async { self.onDrop?(urls) }
        return true
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKURLSchemeHandler {
    var window: NSWindow!
    var web: DropWebView!
    // nil only until the first launch has asked which folder to map; the choice is remembered
    var folder: URL! = defaults.string(forKey: "folder").map { URL(fileURLWithPath: $0) }

    func applicationDidFinishLaunching(_ note: Notification) {
        NSApp.activate(ignoringOtherApps: true)
        // no folder is built in, and without one there is nothing to show
        if folder == nil, !chooseFolder() { return NSApp.terminate(nil) }
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(self, forURLScheme: "vgfile")
        NSWindow.allowsAutomaticWindowTabbing = false
        web = DropWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.onDrop = { [weak self] urls in self?.add(urls) }
        // No white flash before the page is drawn. macOS does not promise this setting, so it is only used while it
        // exists: if an update drops it the app still opens, instead of stopping here.
        if web.responds(to: NSSelectorFromString("_setDrawsBackground:")) { web.setValue(false, forKey: "drawsBackground") }
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 860),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = .black
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("VaultGalaxyMain")
        window.makeKeyAndOrderFront(nil)
        buildMenu()
        load()
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc func reload() { load() }

    // `added` names the files that were just copied in, so the page can fly to them; `note` is a line for it to show
    func load(added: [String] = [], note: String = "") {
        window.title = "Vault Galaxy · " + folder.lastPathComponent
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(WKUserScript(source: "window.VAULT = " + scan(folder, added: added, note: note) + ";", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let page = Bundle.main.url(forResource: "index", withExtension: "html")!
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }

    // True when a folder was picked: it becomes the mapped folder and is remembered.
    func chooseFolder() -> Bool {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true // starting from nothing: make an empty folder here, then add files to it
        panel.prompt = "Map This Folder"
        panel.message = "Choose the folder to map: an Obsidian vault, or any folder of notes and pictures. Nothing leaves this Mac."
        panel.directoryURL = folder
        guard panel.runModal() == .OK, let url = panel.url else { return false }
        folder = url
        defaults.set(url.path, forKey: "folder")
        return true
    }

    @objc func openFolder() { if chooseFolder() { load() } }

    @objc func addFiles() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = true
        panel.prompt = "Add to Map"
        panel.message = "Choose files or folders. Copies go into “\(addedFolder)” inside \(folder.lastPathComponent)."
        if panel.runModal() == .OK { add(panel.urls) }
    }

    // Copies the chosen files into "Added files" inside the mapped folder, so they stay on the map and Obsidian sees them too.
    func add(_ urls: [URL]) {
        let fm = FileManager.default, dest = folder.appendingPathComponent(addedFolder), home = folder.resolvingSymlinksInPath().path
        var jobs: [(from: URL, to: String)] = [], problems: [String] = [], taken = Set<String>(), bytes = 0
        for url in urls {
            let path = url.resolvingSymlinksInPath().path
            var isFolder: ObjCBool = false
            guard fm.fileExists(atPath: path, isDirectory: &isFolder) else { continue }
            // the mapped folder itself, something already in it, or a folder that contains it: a copy would repeat it or never end
            if path == home || path.hasPrefix(home + "/") || home.hasPrefix(path + "/") {
                problems.append("\(url.lastPathComponent): already part of \(folder.lastPathComponent)")
                continue
            }
            // never write over something added earlier: a second "notes.pdf" becomes "notes 2.pdf"
            var name = url.lastPathComponent, n = 2
            while taken.contains(name) || fm.fileExists(atPath: dest.appendingPathComponent(name).path) {
                let stem = url.deletingPathExtension().lastPathComponent, kind = url.pathExtension
                name = kind.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(kind)"
                n += 1
            }
            taken.insert(name)
            if !isFolder.boolValue {
                jobs.append((url, name))
                bytes += (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
                continue
            }
            // a folder brings its own files: hidden files (where secret keys tend to live) and dependency folders stay behind
            let keys: [URLResourceKey] = [.isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey]
            guard let walker = fm.enumerator(at: url, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles]) else { continue }
            for case let item as URL in walker {
                let values = try? item.resourceValues(forKeys: Set(keys))
                if values?.isDirectory == true {
                    if skippedFolders.contains(item.lastPathComponent) { walker.skipDescendants() }
                    continue
                }
                if values?.isSymbolicLink == true { continue }
                jobs.append((item, name + "/" + item.pathComponents.dropFirst(url.pathComponents.count).joined(separator: "/")))
                bytes += values?.fileSize ?? 0
            }
        }
        // copying is the slow, disk-filling part, so one add has a ceiling
        if jobs.count > 2000 || bytes > 1_000_000_000 {
            let size = ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file)
            alert("That is too much to add at once", "\(jobs.count) files, \(size). Vault Galaxy copies what you add into the map's folder, so one add is limited to 2,000 files and 1 GB. Add a smaller folder, or just the files you want from inside it.")
            return
        }
        var added: [String] = []
        for job in jobs {
            let target = dest.appendingPathComponent(job.to)
            do {
                try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                try fm.copyItem(at: job.from, to: target)
                added.append(addedFolder + "/" + job.to)
            } catch {
                problems.append("\(job.from.lastPathComponent): \(error.localizedDescription)")
            }
        }
        if !problems.isEmpty {
            alert("Some things were not added", problems.prefix(10).joined(separator: "\n") + (problems.count > 10 ? "\n… and \(problems.count - 10) more" : ""))
        }
        if !added.isEmpty { load(added: added) }
    }

    // Takes a file the user added off the map by moving its copy to the Trash. Only "Added files" can be touched: notes never are.
    func remove(_ rel: String) {
        let fm = FileManager.default, added = folder.appendingPathComponent(addedFolder)
        guard rel.hasPrefix(addedFolder + "/"), let file = inside(added, String(rel.dropFirst(addedFolder.count + 1))), fm.fileExists(atPath: file.path) else {
            return alert("That could not be removed", "Only files in “\(addedFolder)” can be removed from here.")
        }
        do { try fm.trashItem(at: file, resultingItemURL: nil) } catch { return alert("That could not be removed", error.localizedDescription) }
        // folders this leaves empty go too, up to and including "Added files", so removing everything leaves nothing behind
        let top = folder.resolvingSymlinksInPath().path
        var dir = file.deletingLastPathComponent()
        while dir.path.hasPrefix(top + "/"), (try? fm.contentsOfDirectory(atPath: dir.path))?.isEmpty == true {
            try? fm.removeItem(at: dir)
            dir.deleteLastPathComponent()
        }
        load(note: "\(file.lastPathComponent) was moved to the Trash.")
    }

    // vgfile:// is how the page gets pictures: only picture files inside the mapped folder are ever handed over.
    // shortcut: read on the main thread, fine for screenshots and a few dozen photos; move to a queue if many large photos make the window sluggish.
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let file = inside(folder, url.path), pictureKinds.contains(file.pathExtension.lowercased()) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        var data: Data?, mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        if let width = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "w" })?.value.flatMap({ Int($0) }) {
            // a small copy for the map and the hover preview, so big photos do not fill memory
            let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                            kCGImageSourceThumbnailMaxPixelSize: min(max(width, 16), 1024)]
            if let source = CGImageSourceCreateWithURL(file as CFURL, nil), let small = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) {
                data = NSBitmapImageRep(cgImage: small).representation(using: .png, properties: [:])
                mime = "image/png"
            }
        } else {
            data = try? Data(contentsOf: file)
        }
        guard let data else { return task.didFailWithError(URLError(.cannotDecodeContentData)) }
        task.didReceive(URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: nil))
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    func alert(_ title: String, _ text: String) {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = text
        box.runModal()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if let url, url.scheme == "obsidian" {
            // "Open in Obsidian" links leave the web view and go to Obsidian itself
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
        } else if let url, url.scheme == "vaultgalaxy" {
            // the page's "Add files" and "Remove from map" buttons; they act once this navigation has been turned down
            decisionHandler(.cancel)
            let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "path" })?.value
            DispatchQueue.main.async {
                if url.host == "add" { self.addFiles() } else if url.host == "remove", let path { self.remove(path) }
            }
        } else {
            decisionHandler(.allow)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func buildMenu() {
        let main = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            main.addItem(item)
            let sub = NSMenu(title: title)
            item.submenu = sub
            return sub
        }
        let appMenu = menu("Vault Galaxy")
        appMenu.addItem(withTitle: "Hide Vault Galaxy", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit Vault Galaxy", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let fileMenu = menu("File")
        fileMenu.addItem(withTitle: "Open Folder…", action: #selector(openFolder), keyEquivalent: "o").target = self
        fileMenu.addItem(withTitle: "Add Files…", action: #selector(addFiles), keyEquivalent: "A").target = self
        fileMenu.addItem(withTitle: "Reload Notes", action: #selector(reload), keyEquivalent: "r").target = self
        // without an Edit menu, copy and paste do nothing in the search box
        let editMenu = menu("Edit")
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        menu("View").addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.control, .command]
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
