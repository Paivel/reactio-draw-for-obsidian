# Changelog

## 0.12.1 — 2026-12-12
Prepared for the Obsidian community directory, which does not accept code that creates script elements at runtime.
- **Reactio Draw 1.17 with one change** (`reactio-page-patch.mjs`, also applied by `update-reactio.mjs` to later versions, and noted at the top of the page): OpenChemLib, Octet Draw's namer and its condensed-formula reader are ordinary scripts that start with the page, instead of being started on first use through new script elements. A drawing tab opens about 0.1 s later; drawing, names, condensed formulas, properties and 3D shapes work as before (the same answers from the page's API before and after the change).
- The wrapper: the window's timers (pop-out windows), errors that are deliberately ignored are caught without an unused variable.
- Checked: bridge test 16/16 in Chromium, page test, load and shortcut tests.

## 0.12.0 — 2026-12-12
- **Reactio Draw 1.17** (tag v1.17, commit 9c1252f; `reactio/reactio.html` = `Reactio Draw.html` of the release's `ReactioDraw-Web.zip`; licence texts unchanged); the wrapper is unchanged. New since 1.16 for drawing in Obsidian: η bonds to metals drawn by hand or from the right-click menu (η2 alkenes, η3 allyl, η4 dienes, η5 Cp, η6 arenes), dative bonds and arrows to metals, μ-halide and agostic bonds without charge marks, any text taking a bond becomes a label atom, the generic metal M; the style box reads *Custom* for a selection changed by hand, and a font size changes letters, not bonds (1.17); *Export as → Figure for LaTeX*; Clean Up keeps chairs, Newman, Fischer and Haworth projections as drawn (1.16.3); a Cp ring drawn with a circle keeps its five H in CDX/CDXML.
- Checked: bridge test 16/16 in Chromium; in Obsidian 1.15.1 on Linux the tab opens Reactio Draw 1.17.0, keeps stereo (`C[C@@H](C(O)=O)N`), opens `Files/IM_1.cdxml` and writes the page from `main.js`; all 25 plugins load without errors.

## 0.11.0 — 2026-12-05
- **Reactio Draw 1.16** (tag v1.16, commit 7605f36; `reactio/reactio.html` = `Reactio Draw.html` of the release's `ReactioDraw-Web.zip`); the wrapper is unchanged. New since 1.15.5 for drawing in Obsidian: a **Turn label round** button and a right-click menu on group labels (OtBu ↔ tBuO, bond at the left end, right end or middle); labels left of their atom turned round part by part (CO2R → RO2C, B(OH)2 → (HO)2B); a double click on an atom writes on it with every drawing tool; CDX and CDXML files keep their look (lone pairs, carbene carbons, element lists, H2O/OH, raised letters, Fe(CO)4, rings dashed both ways); onium labels (PPh3, NMe3) read with their charge (1.15.11); reagent tables: structures dragged into cells, cells/rows/columns copied, footnotes written in place, the table of a selected reaction keeps far reagents (1.15.9–1.15.10); marks of conditions on the arrow (catalyst cycle, lamp, LED) and Cyrillic letters kept in PDF, CDX and CDXML (1.15.8); a quicker copy of big sheets.
- New third-party part inside the page: Liberation fonts 2.1.5 (cut and renamed Reactio PDF Sans/Serif/Mono, for letters the standard PDF fonts lack), SIL Open Font License 1.1 — `reactio/LICENSES/OFL-Liberation.txt` and a row in `reactio/THIRD-PARTY-NOTICES.md`. Other licence texts unchanged.
- Checked: bridge test 16/16 in Chromium (IM_00, IM_1, IM_2 saved with the same Reactio record and CDXML as before, apart from label places); in Obsidian 1.15.1 on Linux the tab opens Reactio Draw 1.16, keeps stereo (`C[C@@H](C(O)=O)N`), opens `Files/IM_1.cdxml` and writes the page from `main.js`; all 25 plugins load without errors.

## 0.10.3 — 2026-11-30
- **Reactio Draw 1.15.5** (web version, `reactio/reactio.html` = `Reactio Draw.html` of the release's `ReactioDraw-Web.zip`; licence texts unchanged); the wrapper is unchanged. New for drawing in Obsidian since 1.15.2: a ChemDraw file whose reagents stand well apart from the arrow opens with its full reactant grid (1.15.5); a text is edited in place at its own size and width, and *Properties* tells whether a structure is chiral, achiral or meso (1.15.4); a compound changed in the reaction table loses a density that no longer fits (1.15.4). Desktop-app and add-in changes of 1.15.3–1.15.4 do not concern the plugin.
- Checked: bridge test 16/16 in Chromium (IM_00, IM_1, IM_2 saved with the same Reactio record and CDXML as before, apart from label places); in Obsidian 1.15.1 with installers 1.15.1 (Electron 43) and 1.5.12 (Electron 28) the tab opens, keeps stereo (`C[C@@H](C(O)=O)N`) and opens `Files/IM_1.cdxml`. `update-reactio.mjs` keeps the repository's `LICENSE` as `reactio/LICENSE.txt`.

## 0.10.2 — 2026-11-14
- **Fix: the Reactio Draw tab stayed empty with Obsidian installers that use Electron 28** (installers 1.5.12 and 1.6.3 among those tested, whatever the app version; the page's request ended in `ERR_BLOCKED_BY_CLIENT`). Obsidian refuses a frame created straight on an `app://` file address there, but lets an empty frame of its own go to it. The frame now starts empty and is pointed at the page once it is in the window; commands wait for the page's own load event, not the empty page's.
- Checked in real Obsidian on Linux: installer 1.5.12 (Electron 28) with app 1.5.12 and with app 1.15.1, installers 1.6.3, 1.6.7 and 1.8.10 (Electron 28, 30, 34) with app 1.15.1, and Obsidian 1.15.1 (Electron 43): the tab opens, a drawing keeps its stereo in SMILES, and `IM_1.cdxml` opens with its stereo. Before the fix the tab stayed empty with the two Electron 28 installers.

## 0.10.1 — 2026-11-13
- **Fix: the Reactio Draw tab did not open in Obsidian 1.15** (*View failed to load … reading 'path'*). The view had a method `load(file)`; Obsidian 1.15 calls a view's own `load()` (from Obsidian's Component) without arguments when it opens it. The method is now `loadFile(file)`. The load test now builds the view on native Obsidian classes and calls `load()` as Obsidian 1.15 does.
- **Fix: stereo kept in SMILES and InChI of a drawing opened from a note.** Reactio Draw reports *ready* before the end of its page has been read, where OpenChemLib sits; a drawing set at once then lost its stereo for the session (*Stereo (wedges, @, E/Z) is left out of the SMILES and InChI*). Commands now also wait for the page's load event.
- Checked in Obsidian 1.15.1 on Linux: the tab opens, `IM_1.cdxml` opens with its tables, and its SMILES keeps `@`/`@@`.

## 0.10.0 — 2026-11-13
- **Reactio Draw 1.15.2** (tag v1.15.2, commit 5eeaf67; `reactio/reactio.html` is `Reactio Draw.html` of `ReactioDraw-Web.zip`, identical to `index.html` of the tag). `main.js` grows to about 13 MB. New since 1.7.1, among others: names → structures read in the page itself (OPSIN compiled to JavaScript, Octet Draw's name tables, a Wikidata dictionary with CAS numbers, ChEBI drawings of natural products), the CAS number in Properties, pKa estimates, animations between two drawings, cyclohexane boats and twist-boats, metal complexes drawn and laid out as chemists draw them, labels placed as ChemDraw places them (NH with the H above, HO2C right-justified).
- **Reactio Draw's licence is now the Mozilla Public License 2.0** (from Reactio Draw 1.15; up to 1.14.1 it was AGPL-3.0-or-later). The MPL-2.0 covers Reactio Draw's own files only, so this plugin's `main.js` is no longer AGPL as a whole: the wrapper is MIT (`LICENSE`, formerly `LICENSE-MIT`), the page inside it MPL-2.0 (`reactio/LICENSE.txt`). New licence files of Reactio Draw's components: Octet Draw (Apache-2.0), OPSIN in JavaScript, Dimorphite-DL (Apache-2.0), cdxmorph (MIT), ChEBI (CC BY 4.0), Wikidata (CC0).
- **Structure from a name** uses the page's own name reader first, so systematic names and CAS numbers work without the Reactio Draw app; *Name the selected structure* still needs the app. Settings and README say so.
- **Network** (README): Reactio Draw's page goes online only on its *Check for updates* (GitHub) and *Search PubChem* (sends the InChIKey of the selected compound) buttons.
- Checks: the bridge tests in headless Chromium pass on 1.15.2 (and still on 1.7.1). IM_00 opened and saved again is byte-identical; IM_1 and IM_2 keep their Reactio record (structures, table, conditions) and SMILES, and their CDXML gains ChemDraw's label places (`LabelAlignment="Above"` on the product's NH, right-justified HO2C labels) on the first save. CDX Scheme Image draws such a file as before, the NH now with the H above the N as Reactio Draw shows it (test added); the tables are unchanged.

## 0.9.0 — 2026-11-04
Prepared for the Obsidian community directory, which installs only `main.js`, `manifest.json` and `styles.css`.
- **Reactio Draw's page is built into `main.js`** (`build.mjs`) and written to `reactio/reactio.html` in the plugin folder when the first drawing tab opens, if it is missing or differs from the built-in one; nothing is downloaded. `main.js` grows to about 7 MB. The vault still ships `reactio/` with the page and its licences; the plugin finds the same page there and leaves it.
- **Styles in `styles.css`** instead of the code (the drawing tab, the frame, the scheme picture, the name window).
- Drawing tabs are no longer closed when the plugin is unloaded (Obsidian's guidelines): they stay where you put them.
- The description no longer names Obsidian; the README lists network use (none by the plugin; Reactio Draw's *Check for updates* button asks GitHub), the programs it can start and the files it writes.
- `update-reactio.mjs`: one command puts a new Reactio Draw web version into the plugin, sets the version, builds and tests.
- Checks: `tests/page.test.js` (12): the page in `main.js` equals `reactio/reactio.html`; written on a fresh install, kept when the same, replaced when changed or unreadable, prepared once per session.

## 0.8.0 — 2026-11-03
- New setting **Open reaction files in**: *Reactio Draw tab in Obsidian* (as before, the default) or *Default program outside Obsidian*. In the second mode a click on the placeholder picture of a reaction note creates `A_122.cdxml` as a blank sheet (Reactio Draw's own blank CDXML: ACS document settings, Arial, no Reactio record), changes the note's link from `A_122.cdx` to `A_122.cdxml`, and opens the file in the program the system uses for `.cdxml` (ChemDraw, the Reactio Draw app…); an existing `A_122.cdx` or `A_122.cdxml` (the newer one if both exist) opens as it is. A click on the scheme picture `A_122 scheme.svg` opens the file the same way, also for ChemDraw files. When the program saves the file, CDX Scheme Image puts the scheme and the table into the note as for any reaction file; the blank file itself changes nothing (the placeholder stays). If no program is set for the file type, a notice says so.
- Checks: with a mocked Obsidian and Electron, both modes for a new note, an existing `.cdx`, both files, no program for the type, the scheme click and the placeholder click (11/11); CDX Scheme Image reads the blank file as "nothing to draw" and keeps the current picture.

## 0.7.1 — 2026-11-02
- Reactio Draw 1.7.1 (tag v1.7.1, commit 5860926; `reactio/reactio.html` is `Reactio Draw.html` of `ReactioDraw-Web.zip`, identical to `index.html` of the tag): hotkeys follow the letters printed on the keys (AZERTY, QWERTZ); keyboards whose letters are not Latin (Russian, Greek) use the key's place, as before. License files unchanged.
- Ctrl/Cmd+S (save and close) and Ctrl/Cmd+W (close) in a Reactio tab are found the same way: the Latin letter printed on the key, or on a keyboard with non-Latin letters the key's place. Before, with a Russian layout Ctrl+S opened Reactio Draw's own "Save as which format?" box instead of saving and closing the tab, and Ctrl+W did nothing.
- Checks: headless Chromium bridge test 10/10 with 1.7.1; IM_00, IM_1 and IM_2 saved by 1.7.1 give the same CDXML and the same Reactio document as with 1.3; the key letter for US, Russian, AZERTY, QWERTZ and Greek layouts 11/11.

## 0.7.0 — 2026-11-02
- Reactio Draw 1.7 (tag v1.7, commit 1347d0b; `reactio/reactio.html` is `Reactio Draw.html` of `ReactioDraw-Web.zip`, identical to `index.html` of the tag). New since 1.3, among others: Clean Up 2D and Clean Up of a part, a foldable side panel (1.4); 3D styles (ball and stick, tubes, spheres), crystal structures from CIF, more Clean Up layouts (1.5); multi-step CDX/CDXML grids read into the right step (1.5.1); XYZ files with a conformer search, R/S and E/Z labels, cLogP/TPSA, Markush structures (1.6); predicted ¹H multiplicities and couplings, isotopes, orbitals and mechanism arrows, chair and bridged templates, Mirror label; the reagent table keeps the equivalents when the limiting reagent's amount is typed (1.7). Licence files: `LICENSE.txt` unchanged; `LICENSES/xyzrender-MIT.txt` and its line in `THIRD-PARTY-NOTICES.md` added.
- The wrapper is unchanged. Checks in headless Chromium: the commands the wrapper uses (set, export cdxml/json/svg/smiles, list, selection, zoom, markSaved, saved, addSmiles, smilesFromName, events ready/change) answer as before (10/10); IM_00, IM_1 and IM_2 opened and saved by 1.7 give the same CDXML and the same Reactio document as with 1.3, so the reaction search, ORD/PubChem export and CDX Scheme Image read them the same way. `list` now also gives each structure's `id` (not used by the wrapper).

## 0.6.3 — 2026-10-22
- Reactio Draw 1.3 (tag v1.3; `reactio/reactio.html` is `Reactio Draw.html` of `ReactioDraw-Web.zip`, identical to `index.html` of the tag): Clean Up keeps R/S and E/Z; fused rings laid out on the hexagon grid (acenaphthene flat, fluorene symmetric); reagents written as text (MeMgBr, K2CO3) stay text and are counted in the reagent table, with a button to attach a structure to a text; more abbreviations from BChemLookup (CC0, now listed in THIRD-PARTY-NOTICES); the version in Info. The wrapper is unchanged. Checks: the bridge tests in headless Chromium pass, and IM_00, IM_1 and IM_2 opened and saved again by 1.3 give byte-identical files to 1.2, so the reaction search, ORD/PubChem export and CDX Scheme Image read them the same way.

## 0.6.2 — 2026-10-20
- When a reaction file `A_122.cdxml` is created from the placeholder, the note's link to `A_122.cdx` (from the templates) is changed to `A_122.cdxml`, so the link is not broken.

## 0.6.1 — 2026-10-20
- Reactio Draw 1.2 (tag v1.2): CDX/CDXML import keeps bold double bonds, generic labels (OR, NR2, CO2R, Ar), formula-style captions, curved arrows, brackets; a new color-blind-safe theme; and the 1.1 changes (foldable top bar, curved-arrow ends, orbitals). License files unchanged.

## 0.6.0 — 2026-10-19
- Reactio Draw 1.0.1, the first public release (https://github.com/Paivel/reactio-draw, AGPL-3.0-or-later): `reactio/reactio.html` is the `index.html` of tag v1.0.1, with its LICENSE, THIRD-PARTY-NOTICES and LICENSES (now also go-ole).
- Reactio Draw documents (`.reactio`, the JSON documents of the Reactio Draw apps) open in the tab (file menu *Edit in Reactio Draw*, or *Open*) and are saved back in place.

## 0.5.1 — 2026-10-18
- Reactio Draw web version of 2026-10-18: group labels left of a bond (HO2C, F3C) are written as ChemDraw writes them (text in normal order, right-justified), so ChemDraw and ChemDraw Scheme Image show them the right way round.

## 0.5.0 — 2026-10-17
- Part of the main vault (merged from the test branch). Reactio Draw web version of 2026-10-17 (its binary CDX now has ChemDraw's 22-byte header and an Arrow object).

## 0.4.6 — 2026-10-17
- One Reactio tab per file: opening a file that is already open (placeholder or scheme click, Open a drawing file, Edit in Reactio Draw) brings its tab to the front instead of opening a second one.

## 0.4.5 — 2026-10-17
- Ctrl/Cmd+S saves and closes the Reactio tab, like Ctrl/Cmd+W (the side panels come back). A new drawing asks for a name first; cancelled, it stays open. Placeholder text updated.

## 0.4.4 — 2026-10-17
- Side panels are hidden only while a Reactio tab is the active tab: switching to a note (for example after Ctrl/Cmd+S, which keeps the drawing open) brings them back, switching to the drawing hides them again.

## 0.4.3 — 2026-10-17
- Side panels: hidden when a Reactio tab opens and restored when the last one closes, judged from the Reactio tabs that really exist instead of a counter (a tab restored at start or closed another way left the counter wrong, so the panels were no longer hidden).

## 0.4.2 — 2026-10-17
- The placeholder is recognised by its name whatever its format: notes made from the earlier template (`Click to draw the reaction.png`) open Reactio Draw again.

## 0.4.1 — 2026-10-17
- Ctrl/Cmd+S while the drawing has the focus: Reactio Draw's own “Save as which format?” box is closed again (Escape) after the plugin has saved the file.

## 0.4.0 — 2026-10-16
- Names through the installed Reactio Draw app (its command line `reactio op …`): **Name the selected structure** (IUPAC name, with the OPSIN check; copy or insert into the note) and **Structure from a name** (common names in Reactio itself, systematic names through the app). Setting *Reactio Draw app*; found automatically in the usual install places.

## 0.3.1 — 2026-10-16
- Ctrl/Cmd+S in a Reactio tab saves the drawing (also while the drawing has the focus). The placeholder is now a vector picture (`Click to draw the reaction.svg`).

## 0.3.0 — 2026-10-16
- Reaction notes: a click on the template picture under **Table** creates `Files/<code>.cdxml` (code from the note name) and opens it; a click on the scheme picture drawn from a Reactio CDXML opens it again. Closing the tab (Ctrl/Cmd+W or ×) saves without a question (also `.rdraw` schemes). Ctrl/Cmd+W works inside the drawing (Electron `before-input-event`). Side panels hidden while a Reactio tab is open and restored afterwards. Settings: reaction folder, placeholder picture, hide side panels.

## 0.2.0 — 2026-10-16
- Schemes in notes are `.rdraw` files (SVG + drawing) instead of `.svg`: Obsidian no longer treats them as images (no zoom on click); the plugin draws the picture in the note (Live Preview and Reading view) and a click opens it in Reactio Draw. `![[x.rdraw|300]]` sets the width. An open drawing is brought to the front instead of opening a second tab.

## 0.1.0 — 2026-10-16
- Reactio Draw (web version, unchanged) in an Obsidian tab: search queries for Reaction Structure Search, editable SVG scheme pictures in notes (double-click to edit), CDXML drawings with the full Reactio document. No autosave.
