// The bundle loads with a mocked 'obsidian' module whose classes are native classes, as in Obsidian 1.15: the plugin
// class constructs, onload registers the Reactio view, and the view keeps Obsidian's own lifecycle methods (Obsidian
// 1.15 calls view.load() without arguments when it opens a view; a method of the same name broke the tab in 0.10.0).
const Module = require('module'); const path = require('path'); const load0 = Module._load;
const any = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : any()), apply: () => any(), construct: () => any() });
class Component { load() { this.loaded = true; if (this.onload) this.onload(); } unload() {} register() {} registerEvent() {} registerDomEvent() {} registerInterval(i) { return i; } addChild(c) { return c; } }
class Plugin extends Component { constructor(app, manifest) { super(); this.app = app; this.manifest = manifest; }
  addCommand() {} addSettingTab() {} addRibbonIcon() { return any(); } registerView(type, f) { (this.views = this.views || {})[type] = f; } registerExtensions() {} registerMarkdownPostProcessor() {} loadData() { return Promise.resolve({}); } saveData() { return Promise.resolve(); } }
class ItemView extends Component { constructor(leaf) { super(); this.leaf = leaf; this.app = leaf.app; this.containerEl = any(); this.contentEl = any(); } }
const named = { Plugin, Component, ItemView, Modal: class { constructor(app) { this.app = app; } }, PluginSettingTab: class {}, FuzzySuggestModal: class {}, SuggestModal: class {}, Notice: class {}, Setting: class {}, TFile: class {}, TFolder: class {}, Platform: { isDesktopApp: true, isMacOS: false }, normalizePath: (p) => p };
Module._load = function (r, ...a) { if (r === 'obsidian') return new Proxy(named, { get: (t, k) => (k in t ? t[k] : class {}) }); return load0.call(this, r, ...a); };
const P = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'main.js'));
const C = P.default || P;
let ok = 0; let n = 0;
const check = (name, c, info = '') => { n++; if (c) ok++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : ' — ' + info}`); };
check('main.js loads, plugin class with onload', typeof C === 'function' && typeof C.prototype.onload === 'function');
(async () => {
  const app = any();
  const plugin = new C(app, { id: 'reactio-draw', dir: '.obsidian/plugins/reactio-draw', version: '0' });
  check('the plugin constructs on native Obsidian classes', plugin instanceof Plugin);
  try { await plugin.onload(); } catch (e) { /* onload talks to the app; only registerView matters here */ }
  const factory = plugin.views && Object.values(plugin.views)[0];
  check('onload registers the Reactio view', typeof factory === 'function');
  if (factory) {
    const view = factory({ app });
    const Proto = Object.getPrototypeOf(view);
    const clash = ['load', 'unload', 'register', 'registerEvent', 'registerDomEvent', 'registerInterval', 'addChild', 'removeChild', 'open', 'close'].filter((m) => Object.prototype.hasOwnProperty.call(Proto, m));
    check('the view keeps Obsidian\'s lifecycle methods (no own load/unload/register…)', clash.length === 0, clash.join(', '));
    let err = null; try { await view.load(); } catch (e) { err = e; }
    check('view.load() without arguments, as Obsidian 1.15 calls it, does not throw', !err, err && err.message);
  }
  console.log(`\n${ok}/${n} passed`); process.exit(ok === n ? 0 : 1);
})();
