// reactio-draw 0.9.0: Reactio Draw's web page built into main.js (the community directory installs only main.js,
// manifest.json and styles.css) and written into the plugin folder when it is missing or differs.
// Usage: node tests/page.test.js
const fs = require('fs'); const os = require('os'); const path = require('path'); const Module = require('module');
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info && !ok ? `  — ${info}` : ''}`); };
const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'reactio', 'reactio.html'), 'utf8');

/** In-memory vault adapter with the calls src/page.js uses, counting writes */
function memAdapter(files = {}) {
  const f = new Map(Object.entries(files)); const dirs = new Set(); const log = [];
  return {
    f, dirs, log,
    exists: async (p) => f.has(p) || dirs.has(p),
    read: async (p) => { if (!f.has(p)) throw new Error('ENOENT'); return f.get(p); },
    write: async (p, t) => { log.push(['write', p]); f.set(p, t); },
    mkdir: async (p) => { log.push(['mkdir', p]); dirs.add(p); },
  };
}

(async () => {
  const DIR = '.obsidian/plugins/reactio-draw'; const FILE = `${DIR}/reactio/reactio.html`;
  const { ensurePage, PAGE, pagePath } = require('../src/page.js');
  check('source tree: no page built in (PAGE null) -> nothing written, "source"', PAGE === null && await ensurePage(memAdapter(), DIR) === 'source');
  check('pagePath is reactio/reactio.html in the plugin folder', pagePath(DIR) === FILE);

  // a fresh install from the directory: no reactio/ folder
  let a = memAdapter();
  check('fresh install: folder made, page written', await ensurePage(a, DIR, 'PAGE-1') === 'written' && a.f.get(FILE) === 'PAGE-1' && a.log[0][0] === 'mkdir' && a.log[0][1] === `${DIR}/reactio`);
  a.log.length = 0;
  check('same page already there: kept, nothing written', await ensurePage(a, DIR, 'PAGE-1') === 'kept' && a.log.length === 0);
  check('a new plugin version (another page): the file is replaced', await ensurePage(a, DIR, 'PAGE-2') === 'written' && a.f.get(FILE) === 'PAGE-2' && !a.log.some((x) => x[0] === 'mkdir'));
  a = memAdapter({ [FILE]: 'edited by hand' }); a.dirs.add(`${DIR}/reactio`);
  check('a changed or damaged page is written again (the vault copy with reactio/ and its licences stays)', await ensurePage(a, DIR, 'PAGE-1') === 'written' && a.f.get(FILE) === 'PAGE-1');
  a = memAdapter({ [FILE]: 'x' }); a.read = async () => { throw new Error('EACCES'); };
  check('an unreadable page is written again', await ensurePage(a, DIR, 'PAGE-1') === 'written');

  // the plugin's one change to Reactio Draw's page: no script elements made at runtime (the community directory refuses them)
  check('the page makes no script elements at runtime', !/createElement\(\s*['"`]script['"`]\s*\)/.test(HTML));
  check('OpenChemLib, the namer and the condensed-formula reader are ordinary scripts of the page', ['octetNamerLib', 'octetCondensedLib', 'oclLib'].every((id) => HTML.includes(`<script id="${id}">`)));
  const { withoutRuntimeScripts } = await import('../reactio-page-patch.mjs');
  check('the patch is applied and applying it again changes nothing', withoutRuntimeScripts(HTML) === HTML);
  // the built main.js: the page inside it is reactio/reactio.html byte for byte
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reactio-page-'));
  const harness = path.join(tmp, 'harness.js');
  fs.writeFileSync(harness, `${fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8')}\nmodule.exports.__require = __require;\n`);
  const load0 = Module._load;
  Module._load = function (r, ...x) { if (r === 'obsidian') return new Proxy({ normalizePath: (p) => p }, { get: (t, k) => (k in t ? t[k] : class {}) }); return load0.call(this, r, ...x); };
  const built = require(harness).__require('reactio-draw/src/page.js');
  Module._load = load0;
  check('main.js carries the page: equal to reactio/reactio.html', built.PAGE === HTML, `${built.PAGE && built.PAGE.length} vs ${HTML.length}`);
  a = memAdapter();
  check('main.js on a fresh install writes exactly reactio/reactio.html', await built.ensurePage(a, DIR) === 'written' && a.f.get(FILE) === HTML);
  a = memAdapter({ [FILE]: HTML });
  check('main.js in the vault (page shipped next to it): kept, nothing written', await built.ensurePage(a, DIR) === 'kept' && a.log.length === 0);
  fs.rmSync(tmp, { recursive: true, force: true });

  // the plugin: the page is prepared once per session, before the first drawing tab shows its frame
  {
    const notices = [];
    const load1 = Module._load;
    Module._load = function (r, ...x) {
      if (r === 'obsidian') return new Proxy({ normalizePath: (p) => p, Notice: class { constructor(m) { notices.push(String(m)); } },
        Plugin: class { constructor(app, manifest) { this.app = app; this.manifest = manifest; } } }, { get: (t, k) => (k in t ? t[k] : class {}) });
      return load1.call(this, r, ...x);
    };
    delete require.cache[require.resolve('../src/main.js')]; delete require.cache[require.resolve('../src/page.js')];
    const Plugin = require('../src/main.js');
    Module._load = load1;
    const ad = memAdapter(); let calls = 0; const exists0 = ad.exists; ad.exists = async (q) => { calls++; return exists0(q); };
    const plugin = new Plugin({ vault: { adapter: ad } }, { dir: DIR });
    check('plugin.preparePage(): the source tree has no page built in -> "source"', await plugin.preparePage() === 'source');
    await plugin.preparePage();
    check('plugin.preparePage() runs once per session (the result is kept)', calls === 0 && plugin.pageReady && ad.log.length === 0);
  }

  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
