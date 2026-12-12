// The one change this plugin makes to Reactio Draw's web page (reactio/reactio.html, MPL-2.0).
// Reactio Draw keeps three libraries in the page as inert text and starts each on first use by putting its text into a
// new <script> element: OpenChemLib (3D shapes, names), Octet Draw's namer and its condensed-formula reader. The
// Obsidian community directory refuses plugins whose code creates script elements at runtime, so in the plugin the
// three libraries are ordinary <script> elements of the page: they start with the page (about 0.1 s more when a
// drawing tab opens) and the functions that used to start them only pick them up. Nothing else changes; the
// libraries' text stays readable for the 3D workers and the reagent tables that read it.
// update-reactio.mjs applies this to every new Reactio Draw version; it stops if the page has changed so much that a
// step no longer applies.

const NOTE = '<!-- Changed for the Obsidian plugin reactio-draw: OpenChemLib, Octet Draw\'s namer and its condensed-formula reader are ordinary scripts that start with the page, instead of being started on first use through script elements made at runtime (see reactio-page-patch.mjs of the plugin). -->';
const LIBS = ['octetNamerLib', 'octetCondensedLib', 'oclLib'];
const STARTER = /\n[ \t]*const sc = document\.createElement\('script'\);\n[ \t]*sc\.textContent = src\.textContent;\n[ \t]*document\.head\.appendChild\(sc\);/g;

/** The page with the three libraries as ordinary scripts and no script elements made at runtime */
export function withoutRuntimeScripts(page) {
  let out = page;
  for (const id of LIBS) {
    const inert = `<script type="text/plain" id="${id}">`;
    const n = out.split(inert).length - 1;
    if (n !== 1) {
      if (out.includes(`<script id="${id}">`)) continue; // already patched
      throw new Error(`reactio-page-patch: ${inert} found ${n} times (expected once)`);
    }
    out = out.replace(inert, `<script id="${id}">`);
  }
  const starters = out.match(STARTER) || [];
  if (starters.length !== 0 && starters.length !== 3) throw new Error(`reactio-page-patch: ${starters.length} script starters found (expected 3)`);
  out = out.replace(STARTER, '');
  if (/createElement\(\s*['"`]script['"`]\s*\)/.test(out)) throw new Error('reactio-page-patch: the page still creates a script element');
  // a note that this copy is changed (MPL-2.0), after the page's own licence comment
  const lic = out.indexOf('-->');
  if (!out.includes(NOTE)) out = lic < 0 ? `${NOTE}\n${out}` : `${out.slice(0, lic + 3)}\n${NOTE}${out.slice(lic + 3)}`;
  return out;
}
