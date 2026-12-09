# Vault Galaxy

Your notes as stars around a black hole. Point it at an Obsidian vault, or any folder of notes and pictures, and fly through it.

It is free, it runs on your own computer, and nothing is uploaded. There is no account.

![A folder of notes shown as clusters of stars around a black hole](screenshot.jpg)

## Download

| | Download | |
|---|---|---|
| **Mac app** | [Vault-Galaxy-mac.zip](../../releases/latest/download/Vault-Galaxy-mac.zip) | macOS 12 or later. Does the most. |
| **Any computer** | [Vault-Galaxy.html](../../releases/latest/download/Vault-Galaxy.html) | One file that opens in your browser. |
| **Obsidian plugin** | [vault-galaxy-obsidian-plugin.zip](../../releases/latest/download/vault-galaxy-obsidian-plugin.zip) | The map in a tab inside Obsidian. Experimental. |

### Mac app

1. Unzip it and open **Vault Galaxy**.
2. macOS refuses the first time, because the app is not signed with a paid Apple developer certificate. Open System Settings > Privacy & Security, scroll down and click **Open Anyway**. On macOS 14 or earlier, right-click the app and choose Open instead.
3. Choose the folder to map: an Obsidian vault or any other folder. Notes (`.md`, `.txt`) and pictures in it become stars.

File > Open Folder (⌘O) switches to another folder, and ⌘R reads the folder again. If macOS asks whether the app may read a folder such as Documents, choose Allow.

### Any computer

Open `Vault-Galaxy.html` in a browser and drop a notes folder on it. It also takes the `conversations.json` from a ChatGPT or Claude export and turns each chat into a star. Pictures, adding files and removing them need the Mac app.

### Obsidian plugin

1. In Obsidian, open Settings > Community plugins and turn on community plugins.
2. Click the folder icon next to "Installed plugins" and move the unzipped `vault-galaxy` folder into the folder that opens.
3. Click the reload icon, switch on Vault Galaxy, then click the orbit icon in the left ribbon.

The plugin is experimental. If it misbehaves in your vault, please open an issue.

## Adding your own files (Mac app)

Notes and pictures in the folder show up by themselves. Anything else you add:

- Drag files or folders onto the window, click **+ Add files** at the top right, or use File > Add Files (⇧⌘A).
- They are copied into `Added files` inside the mapped folder, so they stay on the map and show up in Obsidian too. Your originals are not touched.
- Any file works. Text, PDF, Word and RTF files show their text; pictures show themselves; videos and other files become a star with a name.
- A folder brings its own files only: hidden files and dependency folders are left out. One add is limited to 2,000 files and 1 GB.
- To take something off the map, open it and click **Remove from map**. Its copy goes to the Trash, so it can be put back. Only things you added have this button: your notes are never removed.

Starting with no notes at all? Make an empty folder, choose it, and drag your files in.

## What you can do

- Drag to turn, scroll to zoom, click a group name to fly to it, click a star to read the page.
- **Home** (or click the black hole): page, idea and link counts, 30 days of activity, biggest groups, most connected pages.
- **Search**: press `/`, type, press Enter to fly to the first match. Type `#tag` to draw a tag as a constellation.
- **Pages**: the full list. **Tour**: a guided flight. **☾**: screensaver (it also starts by itself after 5 idle minutes).
- **⚙**: themes, disk colours, your name, screensaver timing.
- **Pictures** (Mac app): every picture in the folder is a star. Zoom in and it shows itself above its star; point at it for a bigger preview, click it to open it.
- **Command deck**: a typed start-up readout once per launch, live readouts in the bottom corners (range, heading, sector, what the pointer is locked on), a turning ring on the open page, light running along the links, and star streaks while the camera flies. View > Enter Full Screen (⌃⌘F) gives it the whole screen.

"Pages" are notes, pictures and anything you added. "Ideas" are the headings inside notes. A line between two stars means one page mentions the other. Groups are the folders your notes are in.

## Privacy

Vault Galaxy reads the folder you choose and draws it. It makes no network requests, and it never changes your notes: the only files it writes or removes are the copies in `Added files`.

## Build it yourself

The code is in `source/`. `core.js` and `style.css` are the map, `main.swift` is the Mac app around it, and `plugin.js` is the Obsidian wrapper.

```bash
cd source
node selftest.mjs      # checks the note-reading logic
node build.mjs --app   # builds the page, the plugin and the Mac app
```

The Mac app needs Node and Xcode's command line tools. Without `--app`, only the page and the plugin are built, and Node alone is enough. The app build also checks that the app can only hand over or remove files inside the mapped folder.

## Licence

MIT: free to use, change and share. See [LICENSE](LICENSE).
