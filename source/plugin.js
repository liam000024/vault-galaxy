
/* Obsidian wrapper: shows the galaxy in a tab and feeds it the vault's notes. build.mjs puts core.js above this. */
const { Plugin, ItemView, debounce } = require('obsidian');
const VIEW = 'vault-galaxy';

class GalaxyView extends ItemView {
  getViewType() { return VIEW; }
  getDisplayText() { return 'Vault Galaxy'; }
  getIcon() { return 'orbit'; }

  async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass('vg-host');
    this.galaxy = window.VaultGalaxy.mount(this.contentEl, {
      vaultName: this.app.vault.getName(), embedded: true,
      // always a new tab, so the map stays open behind the note
      onOpen: path => this.app.workspace.openLinkText(path, '', 'tab'),
    });
    const refresh = debounce(() => this.refresh(), 1500, true);
    this.registerEvent(this.app.metadataCache.on('resolved', refresh));
    this.registerEvent(this.app.vault.on('delete', refresh));
    this.registerEvent(this.app.vault.on('rename', refresh));
    await this.refresh();
  }

  async refresh() {
    const files = await Promise.all(this.app.vault.getMarkdownFiles().map(async f => (
      { path: f.path, mtime: f.stat.mtime, text: await this.app.vault.cachedRead(f) })));
    if (this.galaxy) this.galaxy.setData(files);
  }

  async onClose() {
    if (this.galaxy) this.galaxy.destroy();
    this.galaxy = null;
  }
}

module.exports = class VaultGalaxyPlugin extends Plugin {
  async onload() {
    this.registerView(VIEW, leaf => new GalaxyView(leaf));
    this.addRibbonIcon('orbit', 'Open Vault Galaxy', () => this.open());
    this.addCommand({ id: 'open', name: 'Open galaxy map', callback: () => this.open() });
  }

  async open() {
    const leaf = this.app.workspace.getLeavesOfType(VIEW)[0] || this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW, active: true });
    this.app.workspace.revealLeaf(leaf);
  }
};
