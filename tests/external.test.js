// reactio-draw 0.8.0: "Open reaction files in" — Reactio tab (as before) or the system's default program.
// Usage: node tests/external.test.js [src/main.js or main.js]
const Module = require('module');
const notices = []; const opened = []; let openResult = '';
class TFile { constructor(path, mtime = 0) { this.path = path; this.name = path.split('/').pop(); this.extension = this.name.split('.').pop(); this.basename = this.name.replace(/\.[^.]+$/, ''); this.stat = { mtime }; } }
const load0 = Module._load;
Module._load = function (r, ...a) {
  if (r === 'obsidian') {
    return new Proxy({ TFile, normalizePath: (p) => p.replace(/\/+/g, '/'), Notice: class { constructor(m) { notices.push(String(m)); } }, Plugin: class { constructor(app, manifest) { this.app = app; this.manifest = manifest; } } },
      { get: (t, k) => (k in t ? t[k] : class {}) });
  }
  if (r === 'electron') return { shell: { openPath: async (p) => { opened.push(p); return openResult; } } };
  return load0.call(this, r, ...a);
};
const Plugin = require(process.argv[2] ? require('path').resolve(process.argv[2]) : require('path').join(__dirname, '..', 'src', 'main.js'));

function makeApp(files) {
  const map = new Map(files.map((f) => [f.path, f]));
  const texts = new Map();
  const app = {
    vault: {
      getAbstractFileByPath: (p) => map.get(p) || (p === 'Files' ? { path: 'Files', children: [] } : null),
      create: async (p, text) => { const f = new TFile(p, Date.now()); map.set(p, f); texts.set(p, text); return f; },
      createFolder: async () => {},
      process: async (f, fn) => { texts.set(f.path, fn(texts.get(f.path) || '')); },
      read: async (f) => texts.get(f.path) || '',
      adapter: { getFullPath: (p) => `/vault/${p}` },
    },
    workspace: { getLeavesOfType: () => [] },
  };
  return { app, map, texts };
}
function makePlugin(files, mode) {
  const env = makeApp(files);
  const p = new Plugin(env.app, { dir: '.obsidian/plugins/reactio-draw' });
  p.settings = { reactionFolder: 'Files', placeholder: 'Click to draw the reaction.svg', reactionEditor: mode };
  p.viewOpened = 0; p.openView = async () => { p.viewOpened++; return { bridge: { whenReady: async () => {}, call: async () => ({ json: '{}', cdxml: '<CDXML/>' }) }, loadFile: async () => {} }; };
  p.showOpen = () => null;
  return { p, ...env };
}
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info && !ok ? `  — ${info}` : ''}`); };

(async () => {
  // 1. default program, nothing drawn yet: blank A_7.cdxml created, the note's .cdx link turned into .cdxml, opened outside
  {
    const note = new TFile('Journal/IM_7 test.md');
    const { p, map, texts } = makePlugin([note], 'external');
    texts.set(note.path, 'Table\n![[Click to draw the reaction.svg]]\n\n![[IM_7.cdx]]\n');
    opened.length = 0; notices.length = 0;
    await p.openReaction({ note, code: 'IM_7' });
    const t = texts.get('Files/IM_7.cdxml') || '';
    check('external: blank Files/IM_7.cdxml created (CDXML with a page, no Reactio record)', map.has('Files/IM_7.cdxml') && /<CDXML[\s\S]*<page id="1000"\/><\/CDXML>/.test(t) && !/<!--rd:/.test(t), t.slice(0, 80));
    check('external: the note links IM_7.cdxml', texts.get(note.path).includes('![[IM_7.cdxml]]') && !texts.get(note.path).includes('![[IM_7.cdx]]'));
    check('external: opened in the default program, no Reactio tab', opened[0] === '/vault/Files/IM_7.cdxml' && p.viewOpened === 0, JSON.stringify(opened));
  }
  // 2. a ChemDraw file exists: it is opened as it is
  {
    const note = new TFile('Journal/IM_8 x.md'); const cdx = new TFile('Files/IM_8.cdx', 5);
    const { p, map } = makePlugin([note, cdx], 'external');
    opened.length = 0;
    await p.openReaction({ note, code: 'IM_8' });
    check('external: existing IM_8.cdx opened, nothing created', opened[0] === '/vault/Files/IM_8.cdx' && !map.has('Files/IM_8.cdxml'), JSON.stringify(opened));
  }
  // 3. both exist: the newer one
  {
    const note = new TFile('Journal/IM_9 x.md');
    const { p } = makePlugin([note, new TFile('Files/IM_9.cdx', 5), new TFile('Files/IM_9.cdxml', 9)], 'external');
    opened.length = 0;
    await p.openReaction({ note, code: 'IM_9' });
    check('external: of .cdx and .cdxml the newer one opens', opened[0] === '/vault/Files/IM_9.cdxml', JSON.stringify(opened));
  }
  // 4. no program for .cdxml: a notice says what to do
  {
    const note = new TFile('Journal/IM_10 x.md');
    const { p } = makePlugin([note, new TFile('Files/IM_10.cdxml', 1)], 'external');
    notices.length = 0; openResult = 'No application is associated';
    await p.openReaction({ note, code: 'IM_10' });
    openResult = '';
    check('external: no program -> notice', notices.some((n) => /could not be opened \(No application is associated\)\. Choose a program for \.cdxml files/.test(n)), JSON.stringify(notices));
  }
  // 5. Reactio tab mode: as before (tab opened; a ChemDraw file only gives the reminder)
  {
    const note = new TFile('Journal/IM_11 x.md');
    const { p, map } = makePlugin([note], 'reactio');
    opened.length = 0;
    await p.openReaction({ note, code: 'IM_11' });
    check('reactio: a Reactio tab opens, nothing opened outside', p.viewOpened === 1 && opened.length === 0 && map.has('Files/IM_11.cdxml'));
    const { p: p2 } = makePlugin([note, new TFile('Files/IM_11.cdx', 1)], 'reactio');
    notices.length = 0;
    await p2.openReaction({ note, code: 'IM_11' });
    check('reactio: existing .cdx -> reminder only, as before', p2.viewOpened === 0 && notices.some((n) => /drawn in ChemDraw/.test(n)));
  }
  // 6. a click on the scheme picture: external mode takes the scheme of a ChemDraw file too; Reactio mode only its own files
  {
    const note = new TFile('Journal/IM_12 my note.md'); const cdx = new TFile('Files/IM_12.cdx', 3);
    const img = { getAttribute: () => '', closest: (sel) => (sel === 'img' ? img : { getAttribute: () => 'IM_12 scheme.svg' }) };
    const leaf = { view: { file: note, containerEl: { contains: () => true } } };
    const ext = makePlugin([note, cdx], 'external'); ext.app.workspace.getLeavesOfType = () => [leaf];
    const t1 = ext.p.reactionTarget(img);
    check('external: click on "IM_12 scheme.svg" -> IM_12.cdx', t1 && t1.existing === cdx && t1.code === 'IM_12', JSON.stringify(t1 && t1.existing));
    const rea = makePlugin([note, cdx], 'reactio'); rea.app.workspace.getLeavesOfType = () => [leaf];
    check('reactio: the scheme of a ChemDraw file is left to Obsidian (as before)', rea.p.reactionTarget(img) === null);
    const ph = { getAttribute: () => '', closest: (sel) => (sel === 'img' ? ph : { getAttribute: () => 'Click to draw the reaction.svg' }) };
    check('external: placeholder click recognised', JSON.stringify(ext.p.reactionTarget(ph)) === JSON.stringify({ note, code: 'IM_12' }));
  }
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
