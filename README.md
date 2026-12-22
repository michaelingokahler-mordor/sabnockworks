# Sabnock Works

Static website for Sabnock Works.

## Structure

- `index.html` - homepage
- `imprint.html` - legal notice
- `assets/style.css` - website design
- `assets/works.css` - homepage games, workshop and planning sections
- `assets/media/` - website images

GitHub Pages publishes the root of the `main` branch directly. No Node.js, build process, or deployment workflow is required.

## War of the Wizards web edition

The Windows and macOS editions are released on itch.io. Both the homepage
and game page link to the store and the ten-round browser demo at
`games/war-of-the-wizards/demo/`. The separate Windows demo also has a ten-round limit.
The game page keeps a link to the earlier, free browser edition at
`games/war-of-the-wizards/play/`. This edition has no round limit.

Copy the reviewed web deployment from the game repository's
`builds/web/deployment/` directory. Preserve the exported file names and keep
the `.wasm`, `.pck`, JavaScript, audio worklets and license files together.
The build uses Godot 4.5.1 Compatibility rendering without threads, so it does
not require cross-origin isolation headers. The web export's existing checks
are documented in the game repository.

## Game information pages

The homepage shows the releases, free game and public beta under **Play now**.
Images and titles lead to the corresponding game pages. Demo and play links
go straight to the browser editions. International Kumite opens the public
beta on itch.io. The closed alpha links to lathmar.de. The four other workshop
projects use native disclosures. Routes of Africa is in planning.
When availability changes, update the homepage, game page, sharing and
structured metadata, and `llms.txt` together.

With the same local server and Playwright setup as the Velvet Cruise checks,
run `node tools/check-works.cjs` to verify game links, status text, keyboard
navigation and responsive layouts. Pass the server URL to use a port other than 8080.

Keep `games/more-projects/index.html` and its `#velvet-cruise` and
`#emerald-hollows` anchors available for older external posts.

## Update Velvet Cruise

The public browser game at `games/more-projects/velvet-cruise/` is the coastal
**demo-e** edition. It has five stages ending at E. Its content notice appears
before play, including direct URLs. Records stay local. The demo reports
successful game loads and race starts to the protected Sabnock Works report.

The full Windows and Mac edition has all routes. The game page and its
collection entry link to the itch.io store with **Buy on itch.io** and the
free browser demo with **Play the Demo**.

Build the reviewed game source with `npm run check`, `npm test`,
`npm run qa:demo` and `npm run build:demo`. Browser output is
`output/web-demo-e/game`. Run the content-notice and route browser checks
from the game repository before publishing.

Copy the complete reviewed browser output into a new immutable directory
under `games/more-projects/velvet-cruise/releases/`. Retain its hashed scripts,
CSS and assets together. Update the root game `index.html` with a relative
`base` selecting that release. Record the exact game commit, release,
entry file, `demo-e` edition and the online and statistics flags in
`build-info.json`. Keep previous releases for cached sessions.

`tools/update-velvet-cruise.mjs` is a historical Full updater. Do not use it
for the public demo. It builds `standalone` and would replace the demo.

GitHub Pages publishes the website root from `main`. Publishing does not
run game build tools. Verify the public information page, collection entry,
button targets, direct start notice and demo route after deployment.

The existing Cloudflare Worker remains available for the purchased Full
versions. Private report credentials must never enter this repository.

With a local static server running, `node tools/check-velvet-cruise.cjs`
checks the collection, assets, keyboard play and touch controls. It needs
Playwright and Chromium. On Windows, set `CHROMIUM_PATH` to the Chrome
executable if necessary.
