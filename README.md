<div align="center">
  <img
    src="https://raw.githubusercontent.com/PletzelOnYT/Glint/main/public/images/logo-light.png#gh-dark-mode-only"
    alt="Glint logo"
    width="112"
    height="112"
  >
  <img
    src="https://raw.githubusercontent.com/PletzelOnYT/Glint/main/public/images/logo.png#gh-light-mode-only"
    alt="Glint logo"
    width="112"
    height="112"
  >
  <h1>Glint</h1>
  <p>A self-hosted, browser-style web app powered by Scramjet, with tabs, customizable search, and built-in settings.</p>
</div>

<!-- glint-release:start -->
<p align="center">
  <a href="public/version.json"><img src="https://img.shields.io/badge/version-2.12.0-blue" alt="Version 2.12.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License AGPL-3.0"></a>
  <a href="public/version.json"><img src="https://img.shields.io/badge/status-Development-orange" alt="Development status"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-%3E%3D22.12.0-339933" alt="Node.js 22.12.0 or newer"></a>
</p>

<p align="center">
  <a href="public/changelog.json">Changelog</a> ·
  <a href="https://github.com/PletzelOnYT/PletzelGo/releases">Releases</a> ·
  <a href="https://github.com/PletzelOnYT/PletzelGo/issues">Issue tracker</a> ·
  <a href="public/version.json">Version metadata</a>
</p>

Glint runs inside your existing browser and uses a Node.js server. The current version is **2.12.0**, on the **Development** channel, with build identifier **`2.12.0-dev.1`**. Glint currently has no official public website; run your own instance using the instructions below.

<!-- glint-release:end -->

## Features

- **Chrome-inspired interface:** an address bar, navigation controls, multiple tabs, animated tab opening and closing, and drag-and-drop tab reordering. Tab order and saved tabs persist locally.
- **Light and dark appearance:** switch themes in Settings; your preference is saved in the browser.
- **Search engine management:** choose Google, Bing, DuckDuckGo, Yahoo, Brave Search, Startpage, or Ecosia. Add, edit, and remove custom engines with a keyword shortcut and a search URL containing `%s`.
- **Built-in settings pages:** navigate with `glint://` URLs inside Glint. An identity button and popup identify internal pages.
- **About and technical information:** view the installed version, release channel, build identifier and date, host browser, runtime, and engine details. When live server metadata is unavailable, generated build information is labeled as such.
- **Open-source information:** view project attribution, dependency versions, license links, and bundled license texts.
- **Release notes and update checks:** read the local structured changelog and manually check GitHub Releases. The checker distinguishes the installed build from published releases; it does not install updates automatically.
- **Local search suggestions:** saved searches, decoded search history, visited pages, internal pages, and Glinter's local completion and spelling models. Glinter indexes about 8.33 million distinct phrases, including filtered human searches and generated questions across many subjects, and uses a trained next-word ranker to form some new completions. A compact prefix table supplies common next-word suggestions while larger models load. Contextual tail suggestions shorten related searches with an ellipsis while keeping their full search text for selection. Suggestions leave typed text untouched until selected with the keyboard or clicked; Right Arrow accepts a selected result for further editing. The dropdown updates rows in place and has separate privacy controls. [Model details](docs/search-suggestions-model.md) · [Dataset and training pipeline](docs/glinter-datasets.md).
- **Suggestion safety and optional public knowledge:** local context rules screen suggested text from every source without changing what you type. An off-by-default Search setting can send a sparse query to Wikipedia's public API after a pause and add relevant article titles. Local suggestions appear first; browsing history is never sent. This is a limited retrieval source, not a general web crawler or a conversational AI.
- **Proxy engine:** Scramjet with Epoxy transport and a Wisp endpoint served by the application.

Glint is under active development. Disabled settings categories and the Settings search field are placeholders, not implemented features. Settings and tabs are stored locally; there is no account synchronization.

## Screenshots

Captured from the running Glint 2.0.2 interface.

### Main interface · dark appearance

![Glint main interface in dark mode, showing multiple tabs and the search field](docs/screenshots/glint-main.png)

### Settings · light appearance

![Glint Appearance settings in light mode, showing the navigation sidebar and theme controls](docs/screenshots/glint-settings.png)

## Getting started

### Requirements

- **Node.js 22.12.0 or newer** and **npm 9 or newer**, as required by [package.json](package.json).
- **pnpm 9.12.2**, the package manager pinned by the project.
- Git and a browser with service worker support. Use `localhost` for local development or HTTPS for a hosted instance.

### Install and run

```bash
git clone https://github.com/PletzelOnYT/PletzelGo.git
cd PletzelGo
npm install --global pnpm@9.12.2
pnpm install --frozen-lockfile
pnpm run check-node
pnpm start
```

Open **[http://localhost:8081](http://localhost:8081)**. The repository directory retains its existing name; the application is Glint.

The application listens on port `8081` and host `0.0.0.0` by default. Reuse this port for local development; Glinter runs in a browser Web Worker and needs no separate AI server. `PORT` and `HOST` remain available when a deployment environment explicitly requires different bindings. Glint does not fall back to another port if its selected port is occupied.

Startup generates the runtime and dependency-license metadata used by About Glint. These generated JSON files are excluded from Git.

### Development and checks

Run the server with Node's file watcher:

```bash
pnpm dev
```

Validate the version metadata, run the versioning tests, and generate build artifacts:

```bash
pnpm run check:version
pnpm run test:version
pnpm run test:suggestions
pnpm run build
```

| Script | Purpose |
| --- | --- |
| `pnpm start` | Start the server and generate About metadata. |
| `pnpm dev` | Start the server with `node --watch`. |
| `pnpm run check-node` | Check the required Node.js version. |
| `pnpm run check:version` | Validate application versions, build identifiers, and changelog consistency. |
| `pnpm run test:version` | Run versioning and About-metadata tests. |
| `pnpm run test:suggestions` | Run local suggestion and model fallback tests. |
| `pnpm run generate:about` | Generate runtime, build-date, and dependency-license metadata. |
| `pnpm run build` | Validate version metadata and generate About artifacts. |
| `pnpm run release:update -- patch notes.json` | Maintainer command to record a completed software update from a release-notes JSON file. |

The release helper is not an installation step. Follow the [versioning policy](.github/copilot-instructions.md) for software updates; major version increments require explicit maintainer approval. Documentation-only changes do not change the software version.

### Recovering a stale browser cache

If service worker activation or control times out, Glint attempts one automatic cache reset. To run recovery manually, open **[http://localhost:8081/reset-cache](http://localhost:8081/reset-cache)**, or `/reset-cache` on your instance's origin.

Recovery unregisters the app's service worker, removes its cached assets, and reloads Glint. Saved tabs, search engines, and appearance settings remain intact.

## Internal pages

Enter these addresses in **Glint's address bar**, not the address bar of your host browser.

| Address | Page |
| --- | --- |
| `glint://settings` | Settings overview |
| `glint://settings/appearance` | Light and dark appearance |
| `glint://settings/search` | Default search engine |
| `glint://settings/searchEngines` | Search engine management |
| `glint://settings/help` | About Glint and manual update checking |
| `glint://settings/help/technical` | Build and technical information |
| `glint://settings/help/licenses` | Project and dependency licenses |
| `glint://settings/help/whats-new` | Release notes |

## Releases and feedback

[Version metadata](public/version.json) describes the installed application. The [changelog](public/changelog.json) records completed updates, newest first. Published releases, when available, appear on [GitHub Releases](https://github.com/PletzelOnYT/PletzelGo/releases); a development build may be newer than the latest published release.

Report problems through the [issue tracker](https://github.com/PletzelOnYT/PletzelGo/issues). Include the Glint version and build identifier, your host browser, steps to reproduce the problem, and relevant screenshots or logs without credentials or personal information.

## Credits and licensing

Glint is developed and maintained by **Pletzel**. The original Glint project is credited to **Griffin and the Hydra Network team**, as documented in [NOTICE.md](NOTICE.md) and the accessible [upstream attribution source](https://github.com/justatmeasthis1/THRproxy). This independently maintained version is not affiliated with or endorsed by Griffin or Hydra Network.

The project declares **AGPL-3.0** in [package.json](package.json), and [LICENSE](LICENSE) contains the complete GNU Affero General Public License v3.0 text. The legacy license declaration in `public/version.json` differs; the Open-source licenses page reports that discrepancy. Existing license text and attribution notices are preserved.

Dependency licenses and their bundled notices are available at `glint://settings/help/licenses`. The settings stylesheet also retains its Chromium visual-reference attribution and BSD-style license notice.

Glinter's distributed query data has its own source licenses and attribution, including AmazonQAC under CDLA Permissive 2.0 and PAQ under CC BY-SA 3.0. The derived prefix table is shared under CC BY-SA 4.0. See the [dataset documentation](docs/glinter-datasets.md) and [prefix-table source metadata](public/models/glinter-prefix-heads-source.json).
