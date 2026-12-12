// src/bridge.js without a browser: the Reactio document kept in a CDXML comment and in an SVG <metadata>, read back;
// the message protocol of ReactioBridge with a fake frame (answers, errors, events, messages from other windows ignored).
// Usage: node tests/bridge-data.test.js
const fs = require('fs'); const path = require('path');
// the bridge uses window.setTimeout / window.clearTimeout (pop-out windows); Node's timers stand in for them
global.window = global.window || { setTimeout, clearTimeout };
const { ReactioBridge, withReactioData, reactioDataOf, svgWithReactioData, svgReactioData } = require('../src/bridge.js');
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info && !ok ? `  — ${info}` : ''}`); };

(async () => {
  const doc = JSON.stringify({ rd: 1, state: { mol: { atoms: [{ id: 1, el: 'N', label: 'Ts' }] }, note: 'ü → ±' } });
  // CDXML
  // the example reaction IM_1: in the source repository under fixtures/, in the plugin's own repository under tests/fixtures/
  const fxPath = [path.join(__dirname, '..', '..', 'fixtures', 'vault', 'IM_1.cdxml'), path.join(__dirname, 'fixtures', 'IM_1.cdxml')].find((p) => fs.existsSync(p));
  const fx = fs.readFileSync(fxPath, 'utf8');
  const stored = reactioDataOf(fx);
  check('fixture IM_1.cdxml carries a Reactio document', !!stored && JSON.parse(stored).rd === 1);
  const c2 = withReactioData(fx, doc);
  check('CDXML: the document replaces the old comment (one comment, before </CDXML>)', (c2.match(/<!--rd:/g) || []).length === 1 && /<!--rd:[A-Za-z0-9+/=]+--><\/CDXML>\n$/.test(c2));
  check('CDXML: read back unchanged (UTF-8 kept)', reactioDataOf(c2) === doc);
  check('CDXML: the rest of the file unchanged', c2.replace(/<!--rd:[A-Za-z0-9+/=]+-->/, '') === fx.replace(/<!--rd:[A-Za-z0-9+/=]+-->/, '').replace(/\s*$/, '\n'));
  check('CDXML without a comment -> null; broken base64/JSON -> null', reactioDataOf('<CDXML></CDXML>') === null && reactioDataOf('<CDXML><!--rd:AAAA--></CDXML>') === null);
  // SVG (.rdraw)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0"/></svg>';
  const s2 = svgWithReactioData(svg, doc);
  check('SVG: <metadata id="reactio-draw"> right after <svg …>', /^<svg [^>]*><metadata id="reactio-draw">[A-Za-z0-9+/=]+<\/metadata><path/.test(s2));
  check('SVG: read back unchanged', svgReactioData(s2) === doc);
  const s3 = svgWithReactioData(s2, JSON.stringify({ rd: 1, v: 2 }));
  check('SVG: saved again -> one metadata block, the new document', (s3.match(/<metadata id="reactio-draw">/g) || []).length === 1 && JSON.parse(svgReactioData(s3)).v === 2);
  check('SVG without metadata -> null', svgReactioData(svg) === null);

  // protocol
  const listeners = []; const sent = [];
  const host = { addEventListener: (t, f) => listeners.push(f), removeEventListener: (t, f) => listeners.splice(listeners.indexOf(f), 1) };
  const frameWin = { postMessage: (m) => sent.push(m) }; const other = { postMessage: () => {} };
  const events = [];
  const b = new ReactioBridge(host, () => frameWin, { onEvent: (e) => events.push(e), timeout: 200 });
  const deliver = (data, source = frameWin) => listeners.forEach((f) => f({ data, source }));
  const p1 = b.call('export', { format: 'smiles' });
  check('calls wait for the ready event', sent.length === 0);
  deliver({ reactio: 1, event: 'ready' }, other);
  await new Promise((r) => setTimeout(r, 10));
  check('a ready event from another window is ignored', sent.length === 0 && events.length === 0);
  deliver({ reactio: 1, event: 'ready' });
  await new Promise((r) => setTimeout(r, 10));
  check('after ready the command is sent as {reactio:1,id,op,args}', sent.length === 1 && sent[0].reactio === 1 && sent[0].op === 'export' && sent[0].args.format === 'smiles' && !!sent[0].id && events.includes('ready'));
  deliver({ reactio: 1, id: sent[0].id, ok: true, result: { smiles: 'CC' } }, other);
  deliver({ reactio: 1, id: sent[0].id, ok: true, result: { smiles: 'CCO' } });
  check('the answer of the frame resolves the call (a forged answer from another window ignored)', (await p1).smiles === 'CCO');
  const p2 = b.call('set', { text: 'x' }); await new Promise((r) => setTimeout(r, 5));
  deliver({ reactio: 1, id: sent[1].id, ok: false, error: 'bad text' });
  check('an error answer rejects the call', await p2.then(() => false, (e) => e.message === 'bad text'));
  const p3 = b.call('list');
  check('no answer -> rejected after the timeout', await p3.then(() => false, (e) => /did not answer \(list\)/.test(e.message)));
  deliver({ reactio: 1, event: 'change' });
  check('change events reach onEvent', events.includes('change'));
  const p4 = b.call('zoom', { fit: true }); await new Promise((r) => setTimeout(r, 5));
  b.dispose();
  check('dispose rejects waiting calls and removes the listener', await p4.then(() => false, (e) => /closed/.test(e.message)) && listeners.length === 0);

  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
