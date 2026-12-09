// Builds the standalone page and the Obsidian plugin; with --app also the Mac app. Run: node build.mjs --app
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const src = dirname(fileURLToPath(import.meta.url)), out = join(src, '..');
const read = f => readFileSync(join(src, f), 'utf8');
const core = read('core.js'), css = read('style.css');

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vault Galaxy</title>
<style>html,body{margin:0;height:100%;background:#000}body{position:relative}
${css}</style></head><body>
<script>${core}</script>
<script>
// The Mac app sets window.VAULT before this runs; opened on its own, the page asks for a folder instead.
var v = window.VAULT;
var galaxy = VaultGalaxy.mount(document.body, { vaultName: v && v.name, owner: v && v.owner, obsidian: v && v.obsidian, allowImport: !v, emptyMessage: v && v.error,
  // only the Mac app can copy files in, move them to the Trash and hand over pictures, so only it gets these
  onAdd: v && function () { location.href = 'vaultgalaxy://add'; },
  onRemove: v && function (path) { location.href = 'vaultgalaxy://remove?path=' + encodeURIComponent(path); },
  fileUrl: v && function (path, width) { return 'vgfile:///' + path.split('/').map(encodeURIComponent).join('/') + (width ? '?w=' + width : ''); } });
if (v) { galaxy.setData(v.files); if (v.added && v.added.length) galaxy.reveal(v.added); if (v.note) galaxy.toast(v.note); }
</script></body></html>
`;
writeFileSync(join(out, 'Vault Galaxy.html'), page);

const plugin = join(out, 'obsidian-plugin');
mkdirSync(plugin, { recursive: true });
writeFileSync(join(plugin, 'main.js'), core + read('plugin.js'));
writeFileSync(join(plugin, 'styles.css'), css);
writeFileSync(join(plugin, 'manifest.json'), JSON.stringify({
  id: 'vault-galaxy', name: 'Vault Galaxy', version: '1.0.0', minAppVersion: '1.4.0',
  description: 'Your notes as stars around a black hole, with a home dashboard.', author: 'Vault Galaxy contributors', isDesktopOnly: true,
}, null, 2) + '\n');

if (process.argv.includes('--app')) {
  const app = join(out, 'Vault Galaxy.app', 'Contents');
  mkdirSync(join(app, 'MacOS'), { recursive: true });
  mkdirSync(join(app, 'Resources'), { recursive: true });
  writeFileSync(join(app, 'Resources', 'index.html'), page);
  copyFileSync(join(src, 'icon.icns'), join(app, 'Resources', 'AppIcon.icns')); // drawn by icon.swift
  writeFileSync(join(app, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Vault Galaxy</string>
  <key>CFBundleDisplayName</key><string>Vault Galaxy</string>
  <key>CFBundleIdentifier</key><string>local.vault-galaxy</string>
  <key>CFBundleExecutable</key><string>Vault Galaxy</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSDocumentsFolderUsageDescription</key><string>Vault Galaxy reads your notes to draw them as a map and saves copies of the files you add next to them. It never changes your notes and sends nothing anywhere.</string>
  <key>NSDesktopFolderUsageDescription</key><string>Vault Galaxy copies the files you chose to add to your map. It sends nothing anywhere.</string>
  <key>NSDownloadsFolderUsageDescription</key><string>Vault Galaxy copies the files you chose to add to your map. It sends nothing anywhere.</string>
</dict></plist>
`);
  // One app for both kinds of Mac, back to macOS 12: without -target it would only start on the macOS it was built on.
  // The module cache goes to the temp folder so the build also works where the default cache is read-only.
  const exe = join(app, 'MacOS', 'Vault Galaxy');
  const slices = ['arm64', 'x86_64'].map(arch => {
    const slice = join(tmpdir(), 'vault-galaxy-' + arch);
    execFileSync('swiftc', ['-O', '-target', arch + '-apple-macos12.0', '-module-cache-path', join(tmpdir(), 'vault-galaxy-swift-cache'), join(src, 'main.swift'), '-o', slice], { stdio: 'inherit' });
    return slice;
  });
  execFileSync('lipo', ['-create', ...slices, '-output', exe], { stdio: 'inherit' });
  // the app checks its own path rules before it is handed over: nothing outside the mapped folder may be served or removed
  execFileSync(exe, ['--selftest'], { stdio: 'inherit' });
  // signed last and without an identity ("-"), so a downloaded copy is whole in the eyes of macOS
  execFileSync('codesign', ['--force', '--sign', '-', join(out, 'Vault Galaxy.app')], { stdio: 'inherit' });
}
console.log('built');
