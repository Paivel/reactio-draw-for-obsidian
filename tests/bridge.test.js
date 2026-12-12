// Headless check of the Reactio Draw embedding API as the Obsidian wrapper uses it.
// Usage: node tests/bridge.test.js [reactio.html] [outDir] [cdxml files...]   (needs Playwright with Chromium:
//   NODE_PATH="$(npm root -g)" node tests/bridge.test.js)   Defaults: reactio/reactio.html, a temp folder, the example *.cdxml
// For each cdxml: set (Reactio JSON from the <!--rd:--> comment, else the CDXML text), zoom fit, export cdxml/json/svg/smiles,
// list, selection, markSaved; the saved file keeps the Reactio record and differs from the opened one at most in where
// labels sit; then addSmiles + smilesFromName on a blank sheet. Writes <outDir>/<name>.cdxml as the wrapper saves it.
const http = require('http'); const fs = require('fs'); const path = require('path');
const { chromium } = require('playwright');
const os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const args = process.argv.slice(2);
const HTML = args[0] || path.join(__dirname, '..', 'reactio', 'reactio.html');
const OUT = args[1] || fs.mkdtempSync(path.join(os.tmpdir(), 'reactio-bridge-'));
// the example reactions: fixtures/vault/ of the source repository, or tests/fixtures/ of the plugin's own repository
const FX = [path.join(ROOT, 'fixtures', 'vault'), path.join(__dirname, 'fixtures')].find((d) => fs.existsSync(path.join(d, 'IM_1.cdxml')));
const FILES = args.length > 2 ? args.slice(2) : ['IM_00', 'IM_1', 'IM_2'].map((n) => path.join(FX, `${n}.cdxml`));
fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info && !ok ? `  — ${info}` : ''}`); };
const withReactioData = (cdxml, json) => String(cdxml).replace(/<!--rd:[A-Za-z0-9+/=]+-->/g, '').replace(/<\/CDXML>\s*$/, `<!--rd:${Buffer.from(String(json), 'utf8').toString('base64')}--></CDXML>\n`);
const reactioDataOf = (t) => { const m = String(t).match(/<!--rd:([A-Za-z0-9+/=]+)-->/); return m ? Buffer.from(m[1], 'base64').toString('utf8') : null; };

(async () => {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/reactio.html')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); fs.createReadStream(HTML).pipe(res); return; }
    res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><html><body style="margin:0"></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(origin + '/host');
  // host side: the same protocol as src/bridge.js
  await page.evaluate((src) => {
    window.__events = []; window.__wait = new Map(); window.__n = 0; window.__ready = false;
    const f = document.createElement('iframe'); f.style.cssText = 'width:1300px;height:850px;border:0'; f.src = src; document.body.appendChild(f); window.__f = f;
    window.addEventListener('message', (e) => {
      const d = e.data; if (!d || d.reactio !== 1 || e.source !== f.contentWindow) return;
      if (d.event) { window.__events.push(d.event); if (d.event === 'ready') window.__ready = true; return; }
      const p = window.__wait.get(d.id); if (p) { window.__wait.delete(d.id); d.ok ? p.res(d.result) : p.rej(new Error(d.error)); }
    });
    window.rd = (op, args = {}) => new Promise((res, rej) => { const id = `o${++window.__n}`; window.__wait.set(id, { res, rej }); f.contentWindow.postMessage({ reactio: 1, id, op, args }, '*'); setTimeout(() => { if (window.__wait.has(id)) { window.__wait.delete(id); rej(new Error('timeout ' + op)); } }, 60000); });
  }, `${origin}/reactio.html?embed&origin=${encodeURIComponent(origin)}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  check('ready event', true);
  const ver = await page.evaluate(() => rd('version').catch((e) => ({ error: e.message })));
  console.log('version:', JSON.stringify(ver));
  for (const file of FILES) {
    const name = path.basename(file, '.cdxml'); const text = fs.readFileSync(file, 'utf8'); const json = reactioDataOf(text);
    const r = await page.evaluate(async ([text, json]) => {
      const out = {};
      try {
        window.__events.length = 0;
        await rd('set', json ? { text: json, format: 'json' } : { text });
        await rd('zoom', { fit: true });
        out.cdxml = (await rd('export', { format: 'cdxml' })).cdxml;
        out.json = (await rd('export', { format: 'json' })).json;
        out.svg = (await rd('export', { format: 'svg' })).svg;
        out.smiles = (await rd('export', { format: 'smiles' })).smiles;
        out.list = await rd('list');
        out.selection = await rd('selection');
        await rd('markSaved');
        out.saved = await rd('saved');
      } catch (e) { out.error = e.message; }
      return out;
    }, [text, json]);
    check(`${name}: set/export/list/selection/markSaved answer`, !r.error && /<CDXML/.test(r.cdxml || '') && (r.json || '').length > 100 && /<svg/.test(r.svg || '') && Array.isArray(r.list), r.error);
    check(`${name}: saved after markSaved`, r.saved && r.saved.saved === true, JSON.stringify(r.saved));
    fs.writeFileSync(path.join(OUT, `${name}.cdxml`), withReactioData(r.cdxml || '', r.json || ''));
    const plain = (t) => String(t).replace(/<!--rd:[A-Za-z0-9+/=]+-->/g, '');
    // Reactio Draw 1.15 writes where a label sits as ChemDraw does (NH with the H above: LabelAlignment Above; HO2C
    // right-justified), so a file saved by an older version may change there on its first save; nothing else may change
    const layoutFree = (t) => plain(t).replace(/ BoundingBox="[^"]*"/g, '')
      .replace(/<t ([^>]*)>/g, (m, a) => `<t ${a.replace(/\b(p|LabelJustification|Justification|LabelAlignment|LineStarts)="[^"]*"\s*/g, '').trim()}>`);
    const saved = withReactioData(r.cdxml || '', r.json || '');
    // the record without the view (zoom) and with numbers to 0.1 pt (an arrow measured against this browser's fonts may
    // end a few hundredths further)
    const record = (t) => { try { const o = JSON.parse(t); delete o.zoom; if (o.state) delete o.state.zoom; return JSON.stringify(o, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)); } catch (e) { return `unreadable: ${e.message}`; } };
    check(`${name}: the Reactio record (structures, table, conditions) is saved unchanged`, !json || record(r.json || '') === record(json), `${(r.json || '').length} vs ${(json || '').length} characters`);
    check(`${name}: saved CDXML equals the file opened, apart from where labels sit (${plain(saved) === plain(text) ? 'identical' : 'label places written'})`, layoutFree(saved) === layoutFree(text));
    fs.writeFileSync(path.join(OUT, `${name}.smiles.txt`), `${r.smiles}\n${JSON.stringify(r.list)}\n`);
  }
  const extra = await page.evaluate(async () => {
    const out = {};
    try {
      await rd('set', { text: '', format: 'smiles' }).catch(() => rd('clear'));
      window.__events.length = 0;
      out.name = await rd('smilesFromName', { name: 'THF' });
      await rd('addSmiles', { smiles: 'C1CCOC1' });
      await new Promise((r) => setTimeout(r, 500));
      out.change = window.__events.includes('change');
      out.list = await rd('list');
      out.saved = await rd('saved');
    } catch (e) { out.error = e.message; }
    return out;
  });
  check('smilesFromName THF', extra.name && /C1CCOC1|C1CCCO1|O1CCCC1/.test(extra.name.smiles || ''), JSON.stringify(extra.name || extra.error));
  check('addSmiles draws it, change event, unsaved', extra.list && extra.list.length >= 1 && extra.change && extra.saved && extra.saved.saved === false, JSON.stringify(extra));
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
