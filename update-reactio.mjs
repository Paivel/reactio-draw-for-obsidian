// Puts a new Reactio Draw web version into the plugin and builds it.
// Usage: node update-reactio.mjs <ReactioDraw-Web.zip | folder | index.html> [new plugin version, e.g. 0.10.1]
//   1. copies the page (index.html, or "Reactio Draw.html" of ReactioDraw-Web.zip) -> reactio/reactio.html, and
//      LICENSE*, THIRD-PARTY-NOTICES*, LICENSES/ found next to it
//   2. with a version: manifest.json, versions.json and a CHANGELOG.md entry
//   3. node build.mjs (the page is built into main.js) and the tests that need no browser
// Then: check the CHANGELOG entry, commit, tag the version and push (the release workflow builds and publishes).
// No dependencies (Node 18+); works on Windows, macOS and Linux.
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, basename, relative, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { withoutRuntimeScripts } from './reactio-page-patch.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [input, version] = process.argv.slice(2);
if (!input) { console.error('usage: node update-reactio.mjs <ReactioDraw-Web.zip | folder | index.html> [version]'); process.exit(2); }
if (version && !/^\d+\.\d+\.\d+$/.test(version)) { console.error(`version must be x.y.z, got "${version}"`); process.exit(2); }

/** Files of a zip archive: Map(name -> Buffer) (stored and deflated entries) */
function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip archive');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('broken zip directory');
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42); const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    if (method === 0) files.set(name, Buffer.from(data));
    else if (method === 8) files.set(name, inflateRawSync(data));
    else throw new Error(`${name}: compression method ${method} not supported`);
  }
  return files;
}
/** Files of a folder: Map(relative path with / -> Buffer) */
function readFolder(dir) {
  const files = new Map();
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) walk(f); else files.set(relative(dir, f).split(sep).join('/'), readFileSync(f)); } };
  walk(dir);
  return files;
}

let files;
if (statSync(input).isDirectory()) files = readFolder(input);
else if (/\.zip$/i.test(input)) files = readZip(readFileSync(input));
else files = new Map([[basename(input), readFileSync(input)]]);

// HTML files of the input, nearest to the top first
const depth = (n) => n.split('/').length;
const htmls = [...files.keys()].filter((n) => /\.html?$/i.test(n) && !n.split('/').some((s) => s.startsWith('__MACOSX'))).sort((a, b) => depth(a) - depth(b));
// the page: index.html of the repository, "Reactio Draw.html" of ReactioDraw-Web.zip, reactio.html, or the only .html
const pageName = htmls.find((n) => /(^|\/)index\.html?$/i.test(n)) || htmls.find((n) => /(^|\/)reactio[ _-]?draw\.html?$/i.test(n))
  || htmls.find((n) => /(^|\/)reactio\.html?$/i.test(n)) || (htmls.length === 1 ? htmls[0] : null);
if (!pageName) { console.error(`no Reactio Draw page (index.html, Reactio Draw.html) found in ${input} (HTML files: ${htmls.join(', ') || 'none'})`); process.exit(1); }
// the plugin's one change to the page (reactio-page-patch.mjs): no script elements made at runtime
const page = withoutRuntimeScripts(files.get(pageName).toString('utf8'));
if (!/<(html|head|meta|title|script)[\s>]/i.test(page) || !/Reactio Draw/.test(page)) { console.error(`${pageName} does not look like Reactio Draw's web page`); process.exit(1); }
const base = pageName.includes('/') ? pageName.slice(0, pageName.lastIndexOf('/') + 1) : '';

const out = join(here, 'reactio');
mkdirSync(out, { recursive: true });
const old = existsSync(join(out, 'reactio.html')) ? readFileSync(join(out, 'reactio.html'), 'utf8') : '';
writeFileSync(join(out, 'reactio.html'), page);
const copied = [];
const licences = [...files.keys()].filter((n) => n.startsWith(base) && /^(LICENSE[^/]*|COPYING[^/]*|THIRD-PARTY-NOTICES[^/]*|NOTICE[^/]*|LICENSES\/.+)$/i.test(n.slice(base.length)));
if (licences.some((n) => /^LICENSES\//i.test(n.slice(base.length)))) rmSync(join(out, 'LICENSES'), { recursive: true, force: true });
for (const n of licences) {
  // the repository's LICENSE (no extension) is kept as reactio/LICENSE.txt, the name the release zip uses
  const rel = /^LICENSE$/i.test(n.slice(base.length)) ? 'LICENSE.txt' : n.slice(base.length); const target = join(out, ...rel.split('/'));
  mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, files.get(n)); copied.push(rel);
}
const reactioVersion = (page.match(/\bRD_VERSION\s*=\s*['"](\d+\.\d+(?:\.\d+)?)['"]/) || [])[1] || ''; // const RD_VERSION = '1.7.1'
console.log(`reactio/reactio.html <- ${pageName} (${page.length} characters${old === page ? ', unchanged' : ''})${reactioVersion ? `, Reactio Draw ${reactioVersion}` : ''}`);
console.log(copied.length ? `licences: ${copied.join(', ')}` : 'licences: none found next to the page — check reactio/LICENSE.txt by hand');

if (version) {
  const mf = join(here, 'manifest.json'); const m = JSON.parse(readFileSync(mf, 'utf8'));
  const prev = m.version; m.version = version; writeFileSync(mf, `${JSON.stringify(m, null, 2)}\n`);
  const vf = join(here, 'versions.json');
  if (existsSync(vf)) { const v = JSON.parse(readFileSync(vf, 'utf8')); v[version] = m.minAppVersion; writeFileSync(vf, `${JSON.stringify(v, null, 2)}\n`); }
  const cf = join(here, 'CHANGELOG.md'); const c = existsSync(cf) ? readFileSync(cf, 'utf8') : '# Changelog\n';
  const d = new Date(); const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const entry = `## ${version} — ${today}\n- Reactio Draw ${reactioVersion || '(new version)'}: the web version is updated (reactio/reactio.html); the wrapper is unchanged.\n\n`;
  writeFileSync(cf, c.replace(/^(# Changelog\s*\n\n?)/, `$1${entry}`));
  console.log(`manifest.json ${prev} -> ${version}; CHANGELOG.md entry added (check the text)`);
}

execFileSync(process.execPath, [join(here, 'build.mjs')], { cwd: here, stdio: 'inherit' });
for (const t of ['load.test.js', 'page.test.js', 'bridge-data.test.js', 'shortcut.test.js']) {
  const f = join(here, 'tests', t);
  if (!existsSync(f)) continue;
  try { execFileSync(process.execPath, [f], { cwd: here, stdio: 'pipe' }); console.log(`ok    tests/${t}`); }
  catch (e) { console.error(`FAIL  tests/${t}\n${String(e.stdout || '')}`); process.exitCode = 1; }
}
console.log('With Playwright installed, also run: node tests/bridge.test.js (Reactio Draw in a real browser)');
