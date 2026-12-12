'use strict';
// Reactio Draw in Obsidian — a drawing tab for search queries and for your own schemes: a scheme is put into a note as
// a .rdraw file (an SVG picture with the drawing inside). Obsidian does not take it for an image, so it is not zoomed
// on click: this plugin draws the picture in the note, and a click opens it in Reactio Draw. Not for reaction notes: their ChemDraw files keep
// opening outside Obsidian, in ChemDraw or in the Reactio Draw app. Reactio Draw itself
// (reactio/reactio.html, MPL-2.0) is loaded unchanged in an iframe and driven through its embedding API.

const { Plugin, Component, ItemView, Notice, Modal, Setting, PluginSettingTab, FuzzySuggestModal, TFile, MarkdownView, normalizePath } = require('obsidian');
const { ReactioBridge, withReactioData, reactioDataOf, svgWithReactioData, svgReactioData } = require('./bridge.js');
const { ensurePage, pagePath } = require('./page.js');

const VIEW_TYPE = 'reactio-draw';
const DEFAULTS = {
  drawingsFolder: 'Drawings',
  imageFolder: 'Files',
  reactionFolder: 'Files',                              // A_122.cdxml of reaction notes (CDX Scheme Image watches it)
  placeholder: 'Click to draw the reaction.svg',        // picture under "Table" in the template: a click starts a drawing
  reactionEditor: 'reactio',                            // reaction files open in: 'reactio' (a Reactio tab) or 'external' (the system's program)
  collapseSidebars: true,
  cliPath: '',                                         // reactio command line of the installed app (names); empty = found automatically
};
const NOTE_CODE_RE = /^([A-Za-z]+_\d+)(?=$|[\s_.-])/;    // "A_122 text text" -> A_122
const SCHEME_EXT = 'rdraw';
const DOC_EXT = 'reactio'; // Reactio Draw's own document (JSON), as the apps save it
const OPEN_EXT = [SCHEME_EXT, DOC_EXT, 'cdxml', 'mol', 'rxn', 'sdf', 'smi'];

/** True while a frame still shows its empty start page (Obsidian's origin, so readable); the Reactio page is not readable */
function isEmptyFrame(frame) {
  try { const d = frame.contentDocument; return Boolean(d) && d.URL === 'about:blank'; } catch { return false; }
}

/** The letter of a shortcut key as Reactio Draw 1.7.1 reads it: the Latin letter printed on the key (AZERTY, QWERTZ),
 *  and for keyboards whose letters are not Latin (Russian, Greek…) the key's place on a US keyboard (KeyS -> 's'). */
function shortcutLetter(input) {
  const key = String((input && input.key) || '').toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  const m = /^Key([A-Z])$/.exec(String((input && input.code) || ''));
  return m ? m[1].toLowerCase() : key;
}
// A blank sheet as Reactio Draw 1.7.1 exports it (ACS document settings, Arial): the new A_122.cdxml when it is drawn
// in another program ("Open reaction files in: default program"), so ChemDraw or the Reactio Draw app opens it.
const BLANK_CDXML = "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n<!DOCTYPE CDXML SYSTEM \"http://www.cambridgesoft.com/xml/cdxml.dtd\"><CDXML BondLength=\"14.4\" LabelFont=\"3\" LabelSize=\"10\" CaptionFont=\"3\" CaptionSize=\"10\" LineWidth=\"0.60\" BoldWidth=\"2.00\" HashSpacing=\"2.5\" MarginWidth=\"1.6\" BondSpacing=\"18\"><colortable><color r=\"1\" g=\"1\" b=\"1\"/><color r=\"0\" g=\"0\" b=\"0\"/><color r=\"1\" g=\"0\" b=\"0\"/><color r=\"1\" g=\"1\" b=\"0\"/><color r=\"0\" g=\"1\" b=\"0\"/><color r=\"0\" g=\"1\" b=\"1\"/><color r=\"0\" g=\"0\" b=\"1\"/><color r=\"1\" g=\"0\" b=\"1\"/></colortable><fonttable><font id=\"3\" charset=\"iso-8859-1\" name=\"Arial\"/></fonttable><page id=\"1000\"/></CDXML>\n";
const cleanFolder = (f) => String(f || '').replace(/^\/+|\/+$/g, '');
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim();

module.exports = class ReactioDrawPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.app.workspace.onLayoutReady(() => this.scanReactioFiles());
    this.registerView(VIEW_TYPE, (leaf) => new ReactioView(leaf, this));
    this.addRibbonIcon('pencil', 'Reactio Draw', () => this.openView());
    this.addCommand({ id: 'open', name: 'Open a new drawing', callback: () => this.openView() });
    this.addCommand({ id: 'open-file', name: 'Open a drawing file…', callback: async () => { const v = await this.openView(); v.openFile(); } });
    this.addCommand({ id: 'search', name: 'Search the reaction journal with the current drawing', checkCallback: (checking) => {
      const v = this.activeView(); if (!v) return false; if (!checking) v.search(); return true; } });
    this.addSettingTab(new ReactioSettings(this.app, this));
    // the note a picture goes into: the last Markdown editor that had focus
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
      if (leaf && leaf.view instanceof MarkdownView) this.lastNote = leaf.view;
      // side panels hidden only while a Reactio tab is the active one: back to a note (after Ctrl/Cmd+S, or just
      // switching tabs) brings them back; back to the drawing hides them again
      if (leaf && leaf.view instanceof ReactioView) this.viewOpened();
      else if (leaf && leaf.view && leaf.getRoot && leaf.getRoot() === this.app.workspace.rootSplit) this.restorePanels();
    }));
    // a scheme in a note: ![[x.rdraw]] is drawn by this plugin (picture; click → Reactio Draw)
    this.registerSchemeEmbeds();
    // reaction notes: the placeholder picture under "Table" and the scheme picture made from A_122.cdxml open Reactio
    this.registerDomEvent(document, 'mousedown', (e) => { if (this.reactionTarget(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
    this.registerDomEvent(document, 'click', (e) => {
      const t = this.reactionTarget(e.target); if (!t) return;
      e.preventDefault(); e.stopPropagation(); this.openReaction(t);
    }, true);
    this.watchCloseKey();
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (!(file instanceof TFile) || ![SCHEME_EXT, DOC_EXT, 'cdxml'].includes(file.extension)) return;
      menu.addItem((i) => i.setTitle('Edit in Reactio Draw').setIcon('pencil').onClick(() => this.editFile(file)));
    }));
  }

  /** Embeds of .rdraw files: Obsidian's embed registry when present (Live Preview and Reading view), else a
   *  post-processor for Reading view */
  registerSchemeEmbeds() {
    const reg = this.app.embedRegistry;
    if (reg && typeof reg.registerExtension === 'function') {
      reg.registerExtension(SCHEME_EXT, (ctx, file) => new SchemeEmbed(this, ctx.containerEl, file));
      this.register(() => { try { reg.unregisterExtension(SCHEME_EXT); } catch { /* already gone */ } });
      return;
    }
    this.registerMarkdownPostProcessor((el, ctx) => {
      el.querySelectorAll(`.internal-embed[src$=".${SCHEME_EXT}"], .internal-embed[src*=".${SCHEME_EXT}|"]`).forEach((embed) => {
        const link = (embed.getAttribute('src') || '').split('|')[0];
        const f = this.app.metadataCache.getFirstLinkpathDest(link, ctx.sourcePath);
        if (!(f instanceof TFile)) return;
        const c = new SchemeEmbed(this, embed, f); ctx.addChild(c); c.loadFile();
      });
    });
  }

  // ------------------------------------------------------------ reaction notes
  /** { note, code, existing } when the click is on the placeholder or on the scheme picture of a Reactio reaction file */
  reactionTarget(target) {
    const img = target && target.closest && target.closest('img');
    if (!img) return null;
    const embed = img.closest('.internal-embed, .image-embed');
    const link = ((embed && embed.getAttribute('src')) || img.getAttribute('alt') || '').split('|')[0].split('#')[0].split('/').pop();
    if (!link) return null;
    const leaf = this.app.workspace.getLeavesOfType('markdown').find((l) => l.view && l.view.containerEl && l.view.containerEl.contains(img));
    const note = leaf && leaf.view.file;
    if (!note) return null;
    const m = note.basename.match(NOTE_CODE_RE);
    if (!m) return null;
    const code = m[1];
    // the placeholder by its name, whatever the picture format (notes made from an older template link the .png)
    const bare = (x) => String(x || '').replace(/\.(png|svg|jpe?g|webp)$/i, '').trim().toLowerCase();
    if (bare(link) === bare(this.settings.placeholder)) return { note, code };
    // "A_122 scheme.svg/png" drawn by CDX Scheme Image from A_122.cdxml: only if that file was made in Reactio
    const sm = link.match(/^(.+?) scheme\.(svg|png)$/i);
    if (!sm || sm[1] !== code) return null;
    if (this.settings.reactionEditor === 'external') { const rf = this.reactionFile(code); return rf ? { note, code, existing: rf } : null; }
    const f = this.app.vault.getAbstractFileByPath(this.reactionPath(code));
    return f instanceof TFile && this.reactioFiles && this.reactioFiles.has(f.path) ? { note, code, existing: f } : (f instanceof TFile ? (this.checkReactioFile(f), null) : null);
  }

  reactionPath(code) { const d = cleanFolder(this.settings.reactionFolder); return normalizePath(`${d ? `${d}/` : ''}${code}.cdxml`); }

  /** CDXML files that carry a Reactio document (read once in the background, so the next click opens them) */
  async checkReactioFile(f) {
    this.reactioFiles = this.reactioFiles || new Set();
    try { if (reactioDataOf(await this.app.vault.read(f))) this.reactioFiles.add(f.path); } catch { /* unreadable */ }
  }

  async scanReactioFiles() {
    this.reactioFiles = this.reactioFiles || new Set();
    const d = cleanFolder(this.settings.reactionFolder);
    for (const f of this.app.vault.getFiles()) if (f.extension === 'cdxml' && (!d || f.path.startsWith(`${d}/`))) await this.checkReactioFile(f);
  }

  /** Placeholder click: A_122.cdxml is created (empty) and opened; scheme click: the existing file is opened. Saved on close. */
  async openReaction({ note, code }) {
    if (this.settings.reactionEditor === 'external') return this.openReactionOutside({ note, code });
    const path = this.reactionPath(code);
    const cdx = this.app.vault.getAbstractFileByPath(path.replace(/\.cdxml$/, '.cdx'));
    if (cdx instanceof TFile) { new Notice(`Reactio Draw: ${cdx.name} exists — this reaction is drawn in ChemDraw. Open it from the note's link.`); return; }
    let f = this.app.vault.getAbstractFileByPath(path);
    if (this.showOpen(path)) return;                     // already open in a Reactio tab: that tab comes to the front
    const v = await this.openView();
    if (!(f instanceof TFile)) {
      await this.ensureFolder(this.settings.reactionFolder);
      await v.bridge.whenReady();
      const json = (await v.bridge.call('export', { format: 'json' })).json;
      const cdxml = (await v.bridge.call('export', { format: 'cdxml' })).cdxml;
      f = await this.app.vault.create(path, withReactioData(cdxml, json));
      new Notice(`Reactio Draw: ${path} created for ${note.basename}. Draw the reaction and the table; closing the tab saves it.`);
      await this.linkToCdxml(note, f);
    }
    (this.reactioFiles = this.reactioFiles || new Set()).add(f.path);
    await v.loadFile(f);
    v.autosave = true;
  }

  /** "Default program" mode: the reaction file opens in the program the system uses for it (ChemDraw, the Reactio Draw
   *  app…); a missing A_122.cdxml is created blank first. CDX Scheme Image redraws the note when that program saves it. */
  async openReactionOutside({ note, code }) {
    let f = this.reactionFile(code);
    if (!f) {
      const path = this.reactionPath(code);
      await this.ensureFolder(this.settings.reactionFolder);
      f = await this.app.vault.create(path, BLANK_CDXML);
      await this.linkToCdxml(note, f);
      new Notice(`Reactio Draw: ${path} created for ${note.basename}. Draw the reaction and the table in the program that opens and save; CDX Scheme Image puts the scheme into the note.`);
    }
    const err = await this.openOutside(f);
    if (err) new Notice(`Reactio Draw: ${f.name} could not be opened (${err}). Choose a program for .${f.extension} files in your system, for example ChemDraw or the Reactio Draw app.`, 10000);
  }

  /** The reaction file of a note: A_122.cdx or A_122.cdxml in the reaction folder (the newer one if both exist) */
  reactionFile(code) {
    const path = this.reactionPath(code);
    const found = [path.replace(/\.cdxml$/, '.cdx'), path].map((p) => this.app.vault.getAbstractFileByPath(p)).filter((x) => x instanceof TFile);
    found.sort((a, b) => ((b.stat && b.stat.mtime) || 0) - ((a.stat && a.stat.mtime) || 0));
    return found[0] || null;
  }

  /** Opens a vault file in the system's default program; '' when it worked, else the reason */
  async openOutside(f) {
    try {
      const shell = require('electron').shell;
      if (shell && typeof shell.openPath === 'function') return (await shell.openPath(this.app.vault.adapter.getFullPath(f.path))) || '';
      if (typeof this.app.openWithDefaultApp === 'function') { await this.app.openWithDefaultApp(f.path); return ''; }
      return 'no way to start other programs here';
    } catch (e) { return (e && e.message) || String(e); }
  }

  /** The templates link the ChemDraw file (![[A_122.cdx]]); once A_122.cdxml is made here, the note links that one */
  async linkToCdxml(note, f) {
    if (!(note instanceof TFile) || !this.app.vault.process) return;
    const stem = f.basename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(\\[\\[(?:[^\\]|]*/)?${stem})\\.cdx(?=[\\]|#])`, 'g');
    try { await this.app.vault.process(note, (t) => t.replace(re, '$1.cdxml')); } catch (e) { console.warn('[Reactio Draw] link not updated', e); }
  }

  // ------------------------------------------------------------ names (through the installed Reactio Draw app)
  /** The reactio command line of the installed app: the setting, else the usual install places */
  cli() {
    const fs = require('fs'); const path = require('path'); const os = require('os');
    const set = String(this.settings.cliPath || '').trim();
    const cands = set ? [set] : process.platform === 'win32'
      ? [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Reactio Draw', 'reactio.exe'), 'C:\\Program Files\\Reactio Draw\\reactio.exe']
      : process.platform === 'darwin'
        ? ['/Applications/Reactio Draw.app/Contents/MacOS/reactio', path.join(os.homedir(), 'Applications/Reactio Draw.app/Contents/MacOS/reactio'), '/usr/local/bin/reactio']
        : [path.join(os.homedir(), '.local/bin/reactio')];
    return cands.find((c) => { try { return c && fs.statSync(c).isFile(); } catch { return false; } }) || null;
  }

  /** Runs one command of the app's local API without a window: reactio op <command> <json> */
  runCli(op, args) {
    const exe = this.cli();
    if (!exe) return Promise.reject(new Error('the Reactio Draw app was not found (Settings → Reactio Draw → Reactio Draw app)'));
    const { execFile } = require('child_process');
    return new Promise((resolve, reject) => {
      execFile(exe, ['op', op, JSON.stringify(args), '--json'], { timeout: 90000, windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
        const out = String(stdout || '').trim();
        const j = parseCliJson(out);
        if (j && j.ok === false) return reject(new Error(j.error || 'failed'));
        if (j) return resolve(j.result !== undefined ? j.result : j);
        if (err) return reject(new Error(String(stderr || err.message).trim().split('\n').pop()));
        resolve(out);
      });
    });
  }

  // ------------------------------------------------------------ sidebars and Ctrl/Cmd+W
  /** A Reactio tab opened: if the side panels are not hidden yet, remember which were open and close them. Counted
   *  from the tabs that really exist (not a counter), so a tab restored at start or closed in an unusual way cannot
   *  leave the panels stuck. */
  viewOpened() {
    if (!this.settings.collapseSidebars || this.sidebars) return;
    const ws = this.app.workspace;
    this.sidebars = { left: !!(ws.leftSplit && !ws.leftSplit.collapsed), right: !!(ws.rightSplit && !ws.rightSplit.collapsed) };
    if (this.sidebars.left) ws.leftSplit.collapse();
    if (this.sidebars.right) ws.rightSplit.collapse();
  }

  /** A Reactio tab closed: when no Reactio tab is left (or none is active), the panels that were open come back */
  viewClosed(closing) {
    window.setTimeout(() => {
      const active = this.app.workspace.getActiveViewOfType(ReactioView);
      if (active && active !== closing) return;
      this.restorePanels();
    }, 50);
  }

  restorePanels() {
    if (!this.sidebars) return;
    const ws = this.app.workspace;
    if (this.sidebars.left && ws.leftSplit && ws.leftSplit.collapsed) ws.leftSplit.expand();
    if (this.sidebars.right && ws.rightSplit && ws.rightSplit.collapsed) ws.rightSplit.expand();
    this.sidebars = null;
  }

  /** Ctrl/Cmd+W and Ctrl/Cmd+S while drawing: the keys go to the drawing frame, which Obsidian does not see; Electron
   *  reports them for the whole window (before-input-event), so the Reactio tab can be saved and closed as usual */
  watchCloseKey() {
    let wc = null;
    try { const r = require('@electron/remote'); wc = r.getCurrentWebContents(); } catch {
      try { const el = require('electron'); wc = el.remote && el.remote.getCurrentWebContents(); } catch { wc = null; }
    }
    if (!wc || typeof wc.on !== 'function') return;
    const handler = (event, input) => {
      const key = shortcutLetter(input);
      if (input.type !== 'keyDown' || !['w', 's'].includes(key) || !(input.control || input.meta) || input.shift || input.alt) return;
      const v = this.app.workspace.getActiveViewOfType(ReactioView);
      if (!v) return;
      if (key === 's') {
        event.preventDefault();
        // through @electron/remote preventDefault arrives too late, so Reactio Draw also sees Ctrl/Cmd+S and opens its own
        // "Save as which format?" box; Escape closes that box (its Cancel) — Reactio Draw itself is not changed
        if (document.activeElement === v.frame && typeof wc.sendInputEvent === 'function') {
          window.setTimeout(() => { try { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); } catch { /* not available */ } }, 150);
        }
        // Ctrl/Cmd+S = save and close, like Ctrl/Cmd+W (a new drawing asks for a name; cancelled = stays open)
        v.saveDrawing(false).then(() => { if (!v.dirty && v.path) window.setTimeout(() => v.leaf.detach(), 250); });
        return;
      }
      if (document.activeElement !== v.frame) return;   // focus elsewhere: Obsidian's own Ctrl+W works
      event.preventDefault();
      v.leaf.detach();
    };
    wc.on('before-input-event', handler);
    this.register(() => { try { wc.removeListener('before-input-event', handler); } catch { /* gone */ } });
  }

  /** The Reactio tab that already shows this file, brought to the front (one tab per file) */
  showOpen(path, except) {
    const open = this.app.workspace.getLeavesOfType(VIEW_TYPE).find((l) => l.view && l.view !== except && l.view.path === path);
    if (!open) return null;
    this.app.workspace.setActiveLeaf ? this.app.workspace.setActiveLeaf(open, { focus: true }) : this.app.workspace.revealLeaf(open);
    this.app.workspace.revealLeaf(open);
    return open.view;
  }

  /** Opens a drawing for editing; a tab that already shows it is brought to the front */
  async editFile(file) {
    const open = this.showOpen(file.path);
    if (open) return open;
    const v = await this.openView();
    await v.loadFile(file);
    if (file.extension === SCHEME_EXT || file.extension === DOC_EXT || (this.reactioFiles && this.reactioFiles.has(file.path))) v.autosave = true;
    return v;
  }

  // drawing tabs stay where the user put them (Obsidian's guidelines: no detaching of leaves on unload)
  onunload() { /* nothing to undo: everything is registered */ }
  async save() { await this.saveData(this.settings); }

  activeView() { const v = this.app.workspace.getActiveViewOfType(ReactioView); return v || null; }

  async openView() {
    const leaf = this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
    return leaf.view;
  }

  /** Reactio Draw's page in the plugin folder, put there from main.js once per session if needed (src/page.js) */
  preparePage() {
    if (!this.pageReady) {
      this.pageReady = ensurePage(this.app.vault.adapter, this.manifest.dir).catch((e) => {
        this.pageReady = null;
        new Notice(`Reactio Draw: could not write its page into the plugin folder (${e.message})`);
        throw e;
      });
    }
    return this.pageReady;
  }

  pageUrl() {
    const file = normalizePath(pagePath(this.manifest.dir));
    const url = this.app.vault.adapter.getResourcePath(file);
    const origin = encodeURIComponent(window.location.origin);
    return `${url}${url.includes('?') ? '&' : '?'}embed&origin=${origin}`;
  }

  async ensureFolder(folder) {
    const f = cleanFolder(folder);
    if (f && !this.app.vault.getAbstractFileByPath(f)) await this.app.vault.createFolder(f);
    return f;
  }

  async writeText(path, text) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) await this.app.vault.modify(f, text); else await this.app.vault.create(path, text);
  }
};

class ReactioView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.path = null; this.dirty = false; }
  getViewType() { return VIEW_TYPE; }
  getIcon() { return 'pencil'; }
  getDisplayText() { const n = this.path ? this.path.split('/').pop().replace(/\.[^.]+$/, '') : 'New drawing'; return `${this.dirty ? '● ' : ''}${n}`; }

  async onOpen() {
    const el = this.contentEl; el.empty(); el.addClass('reactio-draw-view'); // layout in styles.css
    try { await this.plugin.preparePage(); } catch { el.createEl('p', { text: 'Reactio Draw could not be started: its page is missing from the plugin folder.' }); return; }
    // The frame starts empty (about:blank, which takes Obsidian's origin) and is pointed at the page once it is in the
    // window: Obsidian refuses a frame created straight on the page's app:// address in installers with Electron 28
    // (installers 1.5.12 and 1.6.3 among those tested), but lets an empty frame of its own go there.
    const frame = el.createEl('iframe', { cls: 'reactio-draw-frame', attr: { allow: 'clipboard-read; clipboard-write' } });
    this.frame = frame;
    // the page's own load event, not the empty start page's: commands wait for it (see ReactioBridge.whenReady)
    const loaded = new Promise((r) => {
      const onLoad = () => { if (isEmptyFrame(frame)) return; frame.removeEventListener('load', onLoad); r(); };
      frame.addEventListener('load', onLoad); window.setTimeout(r, 30000);
    });
    const start = () => {
      if (this.frame !== frame) return;
      if (frame.isConnected) frame.src = this.plugin.pageUrl(); else this.startTimer = window.setTimeout(start, 100);
    };
    start();
    this.bridge = new ReactioBridge(window, () => this.frame && this.frame.contentWindow, {
      loaded,
      onEvent: (ev) => { if (ev === 'change' && !this.loading) { this.setDirty(true); this.snapshotSoon(); } },
    });
    this.plugin.viewOpened();
    this.addAction('image-plus', 'Insert the drawing into the last note (an editable picture)', () => this.insertPicture());
    this.addAction('folder-open', 'Open a drawing file', () => this.openFile());
    this.addAction('file-down', 'Save as CDXML (ChemDraw) in the drawings folder', () => this.saveDrawing(true));
    this.addAction('save', 'Save (the picture in the note, or the drawing file)', () => this.saveDrawing(false));
    this.addAction('search', 'Search the reaction journal with this drawing', () => this.search());
    this.addAction('case-sensitive', 'Structure from a name', () => this.structureFromName());
    this.addAction('tag', 'Name the selected structure (IUPAC)', () => this.nameSelection());
  }

  /** A copy of the drawing kept in memory after each change, so closing the tab can save even if the frame is gone */
  snapshotSoon() {
    window.clearTimeout(this.snapTimer);
    this.snapTimer = window.setTimeout(() => this.takeSnapshot().catch(() => {}), 400);
  }

  async takeSnapshot() {
    const json = (await this.bridge.call('export', { format: 'json' })).json;
    const kind = this.path && this.path.endsWith(`.${SCHEME_EXT}`) ? 'svg' : 'cdxml';
    const pic = (await this.bridge.call('export', { format: kind }))[kind];
    this.snapshot = { json, kind, pic };
    return this.snapshot;
  }

  /** Closing the tab (Ctrl/Cmd+W, ×) saves a drawing opened from a note without asking */
  async onClose() {
    window.clearTimeout(this.snapTimer); window.clearTimeout(this.startTimer);
    try {
      if (this.dirty && this.autosave && this.path) {
        let snap = null;
        try { snap = await Promise.race([this.takeSnapshot(), new Promise((r) => window.setTimeout(() => r(null), 1500))]); } catch { snap = null; }
        snap = snap || this.snapshot;
        if (snap) {
          await this.plugin.writeText(this.path, snap.kind === 'svg' ? svgWithReactioData(snap.pic, snap.json) : withReactioData(snap.pic, snap.json));
          new Notice(`Reactio Draw: saved ${this.path}`);
        } else new Notice(`Reactio Draw: ${this.path} could not be saved.`);
      } else if (this.dirty) new Notice('Reactio Draw: the drawing was closed without saving.');
    } finally {
      if (this.bridge) this.bridge.dispose();
      this.plugin.viewClosed(this);
    }
  }

  setDirty(v) { this.dirty = v; this.leaf.updateHeader && this.leaf.updateHeader(); if (this.titleEl) this.titleEl.setText(this.getDisplayText()); }

  async smiles() {
    const r = await this.bridge.call('export', { format: 'smiles' });
    return String(r && r.smiles || '').trim();
  }

  async search() {
    const rss = this.app.plugins && this.app.plugins.getPlugin && this.app.plugins.getPlugin('reaction-structure-search');
    if (!rss || typeof rss.openSearch !== 'function') { new Notice('Reactio Draw: the Reaction Structure Search plugin (1.7 or later) is not enabled.'); return; }
    let q;
    try { q = await this.smiles(); } catch (e) { new Notice(`Reactio Draw: ${e.message}`); return; }
    if (!q) { new Notice('Reactio Draw: the drawing is empty.'); return; }
    rss.openSearch({ label: this.path || 'Reactio Draw drawing', getSmiles: async () => this.smiles() });
  }

  /**
   * Save: a scheme (.rdraw) is rewritten in place and every note showing it updates; a Reactio Draw document (.reactio)
   * is rewritten in place; a CDXML drawing in the
   * drawings folder is overwritten; anything else (a new drawing, a reaction file opened as a query) is saved as a new
   * CDXML in the drawings folder. Files outside the drawings folder are never overwritten, except scheme pictures.
   */
  async saveDrawing(saveAs) {
    const folder = cleanFolder(this.plugin.settings.drawingsFolder);
    let path = this.path;
    const svg = !saveAs && path && path.endsWith(`.${SCHEME_EXT}`);
    const doc = !saveAs && path && path.endsWith(`.${DOC_EXT}`); // a Reactio Draw document is rewritten in place
    const inFolder = path && path.endsWith('.cdxml') && (this.autosave || !folder || path.startsWith(`${folder}/`));
    if (!svg && !doc && (saveAs || !inFolder)) {
      const base = path ? path.split('/').pop().replace(/\.[^.]+$/, '') : '';
      const name = await askName(this.app, 'Save drawing as CDXML', base || 'Drawing');
      if (!name) return;
      await this.plugin.ensureFolder(folder);
      path = normalizePath(`${folder ? `${folder}/` : ''}${name}.cdxml`);
      if (this.app.vault.getAbstractFileByPath(path) && !(await confirm(this.app, `${path} exists. Replace it?`))) return;
    }
    try {
      const json = (await this.bridge.call('export', { format: 'json' })).json;
      if (doc) {
        await this.plugin.writeText(path, json);
      } else if (svg) {
        const pic = (await this.bridge.call('export', { format: 'svg' })).svg;
        await this.plugin.writeText(path, svgWithReactioData(pic, json));
      } else {
        const cdxml = (await this.bridge.call('export', { format: 'cdxml' })).cdxml;
        await this.plugin.writeText(path, withReactioData(cdxml, json));
        this.path = path;
      }
      this.setDirty(false);
      await this.bridge.call('markSaved', {}).catch(() => {});
      new Notice(`Reactio Draw: saved ${path}`);
    } catch (e) { new Notice(`Reactio Draw: not saved — ${e.message}`); }
  }

  openFile() {
    if (this.dirty) new Notice('Reactio Draw: the current drawing has unsaved changes; it is replaced only if you pick a file.');
    new DrawingSuggest(this.app, this.plugin, (file) => this.loadFile(file)).open();
  }

  // not load(): that name is Obsidian's Component.load(), which Obsidian 1.15 calls (without a file) when it opens the view
  async loadFile(file) {
    // the file is already open in another Reactio tab: go there; this tab closes if it holds nothing of its own
    if (this.plugin.showOpen(file.path, this)) {
      if (!this.path && !this.dirty) this.leaf.detach();
      return;
    }
    try {
      const text = await this.app.vault.read(file);
      const json = file.extension === 'cdxml' ? reactioDataOf(text) : file.extension === SCHEME_EXT ? svgReactioData(text) : file.extension === DOC_EXT ? text : null;
      if (file.extension === SCHEME_EXT && !json) throw new Error('this scheme has no Reactio Draw drawing in it');
      this.loading = true;
      await this.bridge.call('set', json ? { text: json, format: 'json' } : { text });
      await this.bridge.call('zoom', { fit: true }).catch(() => {});
      this.path = file.path; this.setDirty(false); this.autosave = false; this.snapshot = null;
    } catch (e) { new Notice(`Reactio Draw: cannot open ${file.path} — ${e.message}`); }
    finally { window.setTimeout(() => { this.loading = false; }, 300); }
  }

  /** IUPAC name of the selected structure (or of the only one on the sheet) through the installed app */
  async nameSelection() {
    let smiles = '';
    try {
      const sel = await this.bridge.call('selection', {});
      smiles = sel && sel.smiles || '';
      if (!smiles) { const all = await this.bridge.call('list', {}); if (all && all.length === 1) smiles = all[0].smiles || ''; }
    } catch { /* none */ }
    if (!smiles) { new Notice('Reactio Draw: select a structure first.'); return; }
    const parts = smiles.split('.').filter(Boolean);
    const n = new Notice('Reactio Draw: naming…', 0);
    try {
      const rows = [];
      for (const smi of parts) {
        try { const r = await this.plugin.runCli('name', { smiles: smi }); rows.push({ smiles: smi, name: r && r.name || null, ok: r && r.checkedByOpsin, error: r && r.error }); }
        catch (e) { rows.push({ smiles: smi, name: null, error: e.message }); }
      }
      n.hide();
      new NameModal(this.app, this.plugin, rows).open();
    } catch (e) { n.hide(); new Notice(`Reactio Draw: ${e.message}`); }
  }

  /** A structure drawn from its name: Reactio Draw's page reads common and systematic names and CAS numbers itself
   *  (1.15: OPSIN and a dictionary inside the page); the installed app is asked only for a name the page does not read */
  async structureFromName() {
    const name = await askText(this.app, 'Structure from a name', 'Name (e.g. 2-acetyloxybenzoic acid)');
    if (!name) return;
    let smiles = '';
    try { const r = await this.bridge.call('smilesFromName', { name }); smiles = r && r.smiles; } catch { /* not a common name */ }
    if (!smiles) {
      const n = new Notice('Reactio Draw: reading the name…', 0);
      try { const r = await this.plugin.runCli('smilesFromName', { name }); smiles = r && r.smiles; }
      catch (e) { n.hide(); new Notice(`Reactio Draw: no structure for “${name}” — ${e.message}`); return; }
      n.hide();
    }
    if (!smiles) { new Notice(`Reactio Draw: no structure for “${name}”.`); return; }
    try { await this.bridge.call('addSmiles', { smiles }); } catch (e) { new Notice(`Reactio Draw: ${e.message}`); }
  }

  /** The drawing as a scheme file (.rdraw: SVG picture + drawing), saved in the picture folder and linked at the cursor
   *  of the last note that had focus; from then on Save rewrites that file and the picture in the note updates */
  async insertPicture() {
    const note = this.plugin.lastNote;
    if (!note || !note.file || !note.editor) { new Notice('Reactio Draw: click into a note first, then insert the drawing.'); return; }
    try {
      const folder = await this.plugin.ensureFolder(this.plugin.settings.imageFolder);
      const base = safeName(`${note.file.basename} scheme`) || 'scheme';
      let name = `${base}.${SCHEME_EXT}`; let i = 2;
      while (this.app.vault.getAbstractFileByPath(folder ? `${folder}/${name}` : name)) name = `${base}-${i++}.${SCHEME_EXT}`;
      const path = folder ? `${folder}/${name}` : name;
      const json = (await this.bridge.call('export', { format: 'json' })).json;
      const pic = (await this.bridge.call('export', { format: 'svg' })).svg;
      await this.app.vault.create(path, svgWithReactioData(pic, json));
      note.editor.replaceSelection(`![[${name}]]`);
      this.path = path; this.setDirty(false); this.autosave = true;
      new Notice(`Reactio Draw: ${name} inserted into ${note.file.basename}. Click it to edit.`);
    } catch (e) { new Notice(`Reactio Draw: not inserted — ${e.message}`); }
  }
}

/** ![[x.rdraw|300]] in a note: the picture from the file (not an Obsidian image, so no zoom); click → Reactio Draw */
class SchemeEmbed extends Component {
  constructor(plugin, containerEl, file) { super(); this.plugin = plugin; this.containerEl = containerEl; this.file = file; }
  onload() {
    this.registerEvent(this.plugin.app.vault.on('modify', (f) => { if (f.path === this.file.path) this.loadFile(); }));
  }
  onunload() { if (this.url) URL.revokeObjectURL(this.url); }
  async loadFile() {
    const el = this.containerEl;
    let text = '';
    try { text = await this.plugin.app.vault.read(this.file); } catch { /* missing */ }
    el.empty(); el.addClass('reactio-scheme-embed');
    el.removeClass('file-embed'); el.removeClass('mod-generic');
    if (!/<svg\b/.test(text)) { el.createSpan({ text: `${this.file.name}: not a Reactio Draw scheme`, cls: 'reactio-scheme-error' }); return; }
    if (this.url) URL.revokeObjectURL(this.url);
    // the SVG shown as a picture inside our own element: scripts in it never run, and Obsidian's image handling
    // (zoom, image context menu) does not apply
    this.url = URL.createObjectURL(new Blob([text.replace(/<metadata id="reactio-draw">[^<]*<\/metadata>/, '')], { type: 'image/svg+xml' }));
    const img = el.createEl('img', { attr: { src: this.url, alt: this.file.basename, draggable: 'false' }, cls: 'reactio-scheme-picture' });
    const w = parseInt(el.getAttribute('width') || '', 10);
    if (w > 0) img.style.width = `${w}px`; else img.addClass('reactio-scheme-fit');
    el.setAttr('title', 'Click to edit in Reactio Draw');
    const open = (e) => { e.preventDefault(); e.stopPropagation(); this.plugin.editFile(this.file); };
    img.addEventListener('click', open);
    img.addEventListener('mousedown', (e) => e.stopPropagation()); // Live Preview: do not jump into the link text
  }
}

class DrawingSuggest extends FuzzySuggestModal {
  constructor(app, plugin, pick) { super(app); this.plugin = plugin; this.pick = pick; this.setPlaceholder('Drawing file (scheme .rdraw, Reactio Draw document .reactio, .cdxml, .mol, .rxn, .sdf, .smi)'); }
  getItems() {
    const folder = cleanFolder(this.plugin.settings.drawingsFolder);
    const files = this.app.vault.getFiles().filter((f) => OPEN_EXT.includes(f.extension.toLowerCase()));
    // drawings first, then the rest of the vault (a reaction file can be opened as a query; it is never overwritten)
    return files.sort((a, b) => (folder && b.path.startsWith(`${folder}/`)) - (folder && a.path.startsWith(`${folder}/`)) || b.stat.mtime - a.stat.mtime);
  }
  getItemText(f) { return f.path; }
  onChooseItem(f) { this.pick(f); }
}

/** Text of the app's answer: JSON (with --json), possibly after other lines */
function parseCliJson(out) {
  for (const start of [out.indexOf('{'), out.indexOf('[')].filter((i) => i >= 0).sort((a, b) => a - b)) {
    try { return JSON.parse(out.slice(start)); } catch { /* try the next */ }
  }
  return null;
}

class NameModal extends Modal {
  constructor(app, plugin, rows) { super(app); this.plugin = plugin; this.rows = rows; }
  onOpen() {
    this.titleEl.setText('IUPAC name');
    for (const r of this.rows) {
      const box = this.contentEl.createDiv({ cls: 'reactio-name-row' });
      if (!r.name) { box.createEl('p', { text: `${r.smiles}: no name${r.error ? ` (${r.error})` : ''}` }); continue; }
      box.createEl('p', { text: r.name, cls: 'reactio-name' });
      box.createEl('p', { cls: 'setting-item-description', text: r.ok === true ? '✓ read back by OPSIN as the same structure' : r.ok === false ? '⚠ OPSIN reads this name as a different structure — check it' : 'not checked by OPSIN' });
      new Setting(box)
        .addButton((b) => b.setButtonText('Copy').onClick(() => { navigator.clipboard.writeText(r.name); new Notice('Name copied'); }))
        .addButton((b) => b.setButtonText('Insert into the note').onClick(() => {
          const note = this.plugin.lastNote; if (!note || !note.editor) { new Notice('Click into a note first.'); return; }
          note.editor.replaceSelection(r.name); this.close();
        }));
    }
  }
  onClose() { this.contentEl.empty(); }
}

function askText(app, title, placeholder) {
  return new Promise((resolve) => {
    const m = new Modal(app); let v = ''; let done = false;
    m.titleEl.setText(title);
    new Setting(m.contentEl).addText((t) => { t.setPlaceholder(placeholder).onChange((x) => { v = x; }); t.inputEl.addClass('reactio-wide-input'); t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; m.close(); } }); window.setTimeout(() => t.inputEl.focus(), 0); });
    new Setting(m.contentEl).addButton((b) => b.setButtonText('Draw').setCta().onClick(() => { done = true; m.close(); })).addButton((b) => b.setButtonText('Cancel').onClick(() => m.close()));
    m.onClose = () => resolve(done && v.trim() ? v.trim() : null);
    m.open();
  });
}

function askName(app, title, value) {
  return new Promise((resolve) => {
    const m = new Modal(app); let v = value; let done = false;
    m.titleEl.setText(title);
    new Setting(m.contentEl).setName('Name').addText((t) => { t.setValue(value).onChange((x) => { v = x; }); t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; m.close(); } }); window.setTimeout(() => t.inputEl.select(), 0); });
    new Setting(m.contentEl).addButton((b) => b.setButtonText('Save').setCta().onClick(() => { done = true; m.close(); })).addButton((b) => b.setButtonText('Cancel').onClick(() => m.close()));
    m.onClose = () => resolve(done ? safeName(v) : null);
    m.open();
  });
}

function confirm(app, text) {
  return new Promise((resolve) => {
    const m = new Modal(app); let ok = false;
    m.contentEl.createEl('p', { text });
    new Setting(m.contentEl).addButton((b) => b.setButtonText('Replace').setWarning().onClick(() => { ok = true; m.close(); })).addButton((b) => b.setButtonText('Cancel').onClick(() => m.close()));
    m.onClose = () => resolve(ok);
    m.open();
  });
}

class ReactioSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const el = this.containerEl; el.empty(); const s = this.plugin.settings;
    el.createEl('p', { cls: 'setting-item-description', text: 'A drawing tab for structure and reaction search queries and for your own schemes. The ChemDraw files of reaction notes are not opened here: they keep opening in ChemDraw or in the Reactio Draw app, as before. Reaction notes: click the placeholder picture under “Table” to draw the reaction with its table (saved as A_122.cdxml, which ChemDraw also opens); click the scheme picture later to edit it. A drawing opened from a note is saved when you close its tab (Ctrl/Cmd+W or ×); a new drawing is saved only with Save. A scheme goes into a note as a .rdraw file (a picture with the drawing inside); Obsidian shows the picture, and a click on it opens the drawing here; Save updates the picture. Drawings can also be saved as CDXML that ChemDraw opens and Reactio Draw reads back in full.' });
    new Setting(el).setName('Drawings folder').setDesc('Where Save puts drawings. Reaction Structure Search does not search this folder.')
      .addText((t) => t.setValue(s.drawingsFolder).onChange(async (v) => { s.drawingsFolder = v.trim(); await this.plugin.save(); }));
    new Setting(el).setName('Reaction folder').setDesc('Where a click on the placeholder picture of a reaction note creates A_122.cdxml (CDX Scheme Image draws the scheme from it under “Table”).')
      .addText((t) => t.setValue(s.reactionFolder).onChange(async (v) => { s.reactionFolder = v.trim(); await this.plugin.save(); }));
    new Setting(el).setName('Open reaction files in').setDesc('What a click on the placeholder picture or on the reaction scheme of a reaction note does. Reactio Draw tab: A_122.cdxml is drawn here, in Obsidian. Default program: A_122.cdxml (made blank if missing) or an existing A_122.cdx opens in the program your system uses for these files, such as ChemDraw or the Reactio Draw app; when you save it there, CDX Scheme Image puts the scheme into the note.')
      .addDropdown((d) => d.addOption('reactio', 'Reactio Draw tab in Obsidian').addOption('external', 'Default program outside Obsidian').setValue(s.reactionEditor === 'external' ? 'external' : 'reactio').onChange(async (v) => { s.reactionEditor = v; await this.plugin.save(); }));
    new Setting(el).setName('Placeholder picture').setDesc('The picture under “Table” in the note template; a click on it starts the drawing of the reaction.')
      .addText((t) => t.setValue(s.placeholder).onChange(async (v) => { s.placeholder = v.trim(); await this.plugin.save(); }));
    new Setting(el).setName('Hide side panels while drawing').setDesc('Closes the open side panels when a Reactio tab opens and opens the same ones again when the last Reactio tab closes.')
      .addToggle((t) => t.setValue(s.collapseSidebars).onChange(async (v) => { s.collapseSidebars = v; await this.plugin.save(); }));
    const found = this.plugin.cli();
    new Setting(el).setName('Reactio Draw app (for names)')
      .setDesc(`IUPAC names of drawn structures come from the installed Reactio Draw app (its command line reactio, with Python and openclatura). Structures from names (common and systematic names, CAS numbers) work without it. Leave empty to find it in the usual place. ${found ? `Found: ${found}` : 'Not found: Name the selected structure is not available.'}`)
      .addText((t) => t.setPlaceholder(process.platform === 'win32' ? '…\\Reactio Draw\\reactio.exe' : '/Applications/Reactio Draw.app/Contents/MacOS/reactio').setValue(s.cliPath).onChange(async (v) => { s.cliPath = v.trim(); await this.plugin.save(); }));
    new Setting(el).setName('Picture folder').setDesc('Where “Insert the drawing into the note” saves the scheme (.rdraw: a picture with the drawing inside; click it in the note to edit).')
      .addText((t) => t.setValue(s.imageFolder).onChange(async (v) => { s.imageFolder = v.trim(); await this.plugin.save(); }));
  }
}
