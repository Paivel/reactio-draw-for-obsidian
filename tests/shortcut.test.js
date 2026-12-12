// shortcutLetter() of src/main.js (or a given main.js): Latin letter as printed, else the key's US place.
const fs = require('fs');
const src = fs.readFileSync(process.argv[2] || require('path').join(__dirname, '..', 'src', 'main.js'), 'utf8');
const fn = new Function(`${/function shortcutLetter\(input\) \{[\s\S]*?\n\}/.exec(src)[0]}; return shortcutLetter;`)();
const cases = [
  [{ key: 's', code: 'KeyS' }, 's', 'US layout S'],
  [{ key: 'S', code: 'KeyS' }, 's', 'Caps/Shift S'],
  [{ key: 'ы', code: 'KeyS' }, 's', 'Russian layout, key S -> s by place'],
  [{ key: 'ц', code: 'KeyW' }, 'w', 'Russian layout, key W -> w by place'],
  [{ key: 'z', code: 'KeyW' }, 'z', 'AZERTY: the key printed Z (US W place) is Z, not W'],
  [{ key: 'w', code: 'KeyZ' }, 'w', 'AZERTY: the key printed W (US Z place) is W'],
  [{ key: 'z', code: 'KeyY' }, 'z', 'QWERTZ: printed Z'],
  [{ key: 'ς', code: 'KeyW' }, 'w', 'Greek layout -> place'],
  [{ key: 'Escape', code: 'Escape' }, 'escape', 'non-letter keys unchanged'],
  [{ key: '1', code: 'Digit1' }, '1', 'digits unchanged'],
  [{}, '', 'empty input'],
];
let ok = 0;
for (const [input, want, name] of cases) { const got = fn(input); const pass = got === want; ok += pass; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  — got ${got}`}`); }
console.log(`\n${ok}/${cases.length} passed`); process.exit(ok === cases.length ? 0 : 1);
