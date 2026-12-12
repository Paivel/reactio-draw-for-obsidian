// Reactio Draw's web version (reactio/reactio.html, MPL-2.0) in the plugin folder.
// The Obsidian community directory installs only main.js, manifest.json and styles.css, so the build (build.mjs)
// writes the page into main.js (PAGE below), and the plugin puts it into its folder when it is missing or differs
// (a new version of the plugin brings a new page). Nothing is downloaded. In the source tree PAGE stays null and the
// page is the file reactio/reactio.html itself.

const PAGE = null; // build.mjs puts Reactio Draw's page here

/** Path of the page inside the vault's plugin folder */
const pagePath = (dir) => `${dir}/reactio/reactio.html`;

/**
 * Makes sure reactio/reactio.html in the plugin folder is the page built into main.js.
 * adapter: Obsidian's vault adapter (exists, read, write, mkdir). Returns 'source' (no page built in), 'kept' or 'written'.
 */
async function ensurePage(adapter, dir, page = PAGE) {
  if (page == null) return 'source';
  const file = pagePath(dir);
  if (await adapter.exists(file)) {
    let text = null;
    try { text = await adapter.read(file); } catch { /* unreadable: written again */ }
    if (text === page) return 'kept';
  } else if (!(await adapter.exists(`${dir}/reactio`))) {
    await adapter.mkdir(`${dir}/reactio`);
  }
  await adapter.write(file, page);
  return 'written';
}

module.exports = { PAGE, ensurePage, pagePath };
