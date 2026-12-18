# Per-tab origin isolation proposal

Status: investigation and prototype on `security/per-tab-origin-isolation`. **Do not enable Eruda in production or merge this branch until every gate below passes.** Local use must need no purchased domain, external DNS, certificate, tunnel, or paid service.

## Threat model

A proxied website, an advertisement, or a dependency it loads may run arbitrary JavaScript. Treat its DOM, title, URL, messages, storage contents, and network responses as attacker controlled. A malicious tab must not read or change another tab, Glint's shell, MiniSearch, Glint AI credentials, or privileged server routes. Eruda is an inspector of the selected page, not a security boundary.

The current shell creates all Scramjet website iframes under its own origin. A live Chromium check on 2026-12-17 found that script executing in `example.com` could read the shell title, shell `localStorage`, a test shell cookie, and a Wikipedia sibling tab's title and body. Scramjet virtualized the sibling's `localStorage` and cookie in that check, but DOM and shell access already fail the required boundary. This is a browser-origin problem; filtering messages or URLs alone cannot repair it.

## Strategy evaluation

| Strategy | Security result | Compatibility result |
| --- | --- | --- |
| Different URL paths on port 8081 | No boundary: paths share an origin. | Keeps today's behavior but fails isolation. |
| One shared second origin for all proxy iframes | Protects the shell, but proxy tabs can read each other. | Requires a second reachable hostname and still fails isolation. |
| `iframe sandbox="allow-scripts"` without `allow-same-origin` | Gives each frame an opaque origin. | A live Scramjet navigation returned an unhandled `/~/sj/` route (HTTP 404); the service worker did not handle it. Opaque-origin storage also needs a replacement. |
| `allow-scripts allow-same-origin` | No durable boundary for a same-origin page. | Browser guidance warns that page script can remove the sandbox and reload. |
| A distinct port for every tab | Distinct origins in principle. | Requires unbounded externally reachable ports and breaks the single-port deployment model. |
| Native Electron views and sessions | Can isolate top-level views; an existing proof loads Scramjet. | Changes Glint from a hosted web app into a native application and leaves compatibility gates open. |
| **Sibling localhost hostname per tab** | **Browser-enforced separation between shell and every tab.** | **Chosen local web architecture: `glint.localhost` for the shell and `tab-<random>.localhost` for each tab, all on port 8081.** |

## Proposed web architecture

1. Keep the privileged Glint shell and MiniSearch at `http://glint.localhost:8081`. Serve each proxied tab at a unique, unpredictable sibling hostname, such as `http://tab-<random>.localhost:8081`, routed to the same local server and port. Paths alone do not count. Never reuse a tab hostname after closing it. Both origins are potentially trustworthy in supported browsers; no local TLS or DNS configuration is expected.
2. The tab hostname serves only a minimal, unprivileged tab runtime, Scramjet assets, its own service worker, proxy requests, and Wisp. It must reject shell pages, settings, MiniSearch, Glint AI credential routes, and other privileged application routes. The shell must reject tab-runtime and proxy routes.
3. Initialize Scramjet, Epoxy, and Wisp **inside each tab origin**. Its service worker controls only that origin. The runtime contains no shell secrets, tokens, or privileged object references. Since proxied page script can reach a same-origin runtime parent, assume it controls all runtime messages.
4. The shell treats every `postMessage` from a tab as untrusted. Bind a random tab ID to the exact iframe `contentWindow` and exact expected origin. Validate message schema and size. Allow only narrow events needed for navigation, title, loading, favicon, and user-initiated actions. Never accept a command to run shell JavaScript, fetch arbitrary application URLs, access another tab, or read storage. Rotate/revoke the binding on navigation and tab close.
5. Give each tab a stable origin for reload and saved-tab restoration, so its cookies and storage persist within that tab. Clear its service worker and storage on intentional deletion where possible. If users expect same-site login sharing across tabs, that needs a separate, explicit policy; blindly sharing physical browser cookies would defeat the requested per-tab cookie isolation.
6. **Do not use `tab-<id>.glint.localhost`.** Chromium accepted `Domain=glint.localhost` cookies from such a tab and exposed them to the shell and sibling tabs. In a live check, sibling `tab-a.localhost` and `tab-b.localhost` rejected a `Domain=localhost` cookie. Verify this in every supported browser, including server `Set-Cookie`, before relying on it. The tab runtime document needs `Cross-Origin-Resource-Policy: cross-origin` to embed under the shell's existing COEP policy; a live browser check confirmed this while retaining separate origins.
7. Remote hosting is optional. It needs its own configured per-tab hostname scheme and TLS; the default local installation must not depend on it. An unsupported host must fail closed rather than silently fall back to shared-origin tabs.
8. Once tab isolation is proven, inject Eruda only into the selected tab's proxied page through a tab-local mechanism. The shell may request show/hide through the validated bridge; a tab must never choose another target. Eruda's Console, Elements, Network, and Resources still need production browser tests.

## Required proof before merge

- Scramjet loads real sites and preserves Epoxy/Wisp, links, forms, WebSockets, downloads, cookies, service workers, and history across reload, navigation, close, and restore.
- Host A cannot read or write host B's DOM, URL, localStorage, sessionStorage, cookies, IndexedDB, network activity, or `BroadcastChannel`. Neither host can read Glint shell storage, cookies, DOM, settings, AI credentials, or privileged routes.
- Forged messages, wrong origins, wrong `event.source`, oversized messages, stale IDs, replay after close, and navigation races are rejected.
- MiniSearch, Glint AI, settings, appearance, tabs, search, and update checking still work. Production Eruda panels are tested with multiple proxied tabs.
- Automated adversarial tests run on the regular production build in Chromium and other supported browsers using `glint.localhost` and multiple `tab-<id>.localhost` origins. Optional remote hosting needs the same tests on its own hostnames before it is advertised as secure.

Until these checks pass, the existing `NODE_ENV` production gate remains in place and Glint's version is unchanged.

## Prototype results (2026-12-18)

The branch now runs real Scramjet website frames under separate `tab-<random>.localhost` origins. A Chromium browser probe at `experiments/per-tab-origin/adversarial-probe.cjs` opened example.com and Wikipedia at the same time. Website script could not read the shell DOM, shell storage, shell cookies, or the other tab's DOM; Chromium raised `SecurityError`. Per-tab local and session storage were separate. Scramjet's virtual website cookie remained available after navigating away and back and after reloading the shell. The browser's native cookie jar did not contain that virtual cookie; cookie support here comes from Scramjet's own persistence, not third-party native cookies.

The probe also found that proxied website script can read its own tab runtime parent. This is expected in the current Scramjet design and makes every tab-runtime message untrusted. The shell now binds a message to its iframe window and exact origin, requires a current navigation generation, and treats a changed URL report as a fresh browser navigation request instead of proof that a site loaded. The probe rejected a direct forged message from another frame and a stale-generation report. Closing a tab removed its frame and bridge while leaving the sibling tab active.

During this audit, the saved website title was found to be interpolated into `innerHTML` when recreating a tab. The branch now creates the title with `textContent`; the adversarial probe checks that markup in a title stays text.

The branch also has an Eruda prototype inside each tab runtime. The shell sends only show, hide, and destroy commands to the selected origin; the inspector code runs next to that tab's proxied page. A Chromium probe at `experiments/per-tab-origin/eruda-probe.cjs` confirmed a console log appeared, a new DOM element appeared in Elements, a fetch appeared in Network, and a local-storage item appeared in Resources. It also confirmed a second tab started without Eruda, navigating the inspected tab created a new inspector in the new document, closing that tab left the other inspector intact, and no `eruda` object appeared in the shell. The command bridge accepts only messages from the shell's exact origin and parent window with the current generation. The production `NODE_ENV` gate is **still enabled**.

The browser probe passed repeated runs in Chromium, and the existing version, suggestion, and Glint AI automated tests passed. These results are **partial**, not a release or security certification. We have not yet run the full production suite or browser matrix, tested server-set cookies and login flows, or verified all Scramjet website compatibility. No claim of complete isolation or production Developer Tools should be made until those gaps and the required proof above are resolved.

The regular `NODE_ENV=production pnpm start` server was started on port 8081 after stopping the development container. On that production server, the Chromium adversarial probe and Firefox direct-origin probe passed, `/api/devtools-config` returned `enabled: false`, `/devtools/eruda.js` returned 404, and a privileged API route on a tab host returned 404. This verifies the production gate remains closed while isolation work continues. It does not verify production Eruda, which is intentionally blocked pending the remaining security gates.

Origin IDs persisted with saved tabs can collide when two Glint windows restore the same saved state. The branch now claims each candidate ID through the browser's Web Locks API before setting a website frame's `src`. A busy ID is rotated to a new random ID, and closing a tab releases its claim. The Chromium production probe at `experiments/per-tab-origin/multiwindow-probe.cjs` opened two Glint windows, confirmed both websites loaded under different hostnames, then confirmed the first window's lock was released after its tab closed. A stored duplicate ID within one window is also rotated. Chromium and Firefox exposed Web Locks in this Codespace, but other browsers still need checking. A browser without Web Locks currently fails closed instead of loading an unisolated website frame.

The Wisp transport has upstream options that deny private and loopback IP destinations. The branch explicitly keeps both disabled. A proxied page's attempt to fetch Glint's local API through Wisp returned an error rather than API data; the adversarial probe now checks this path. This check is narrower than a full SSRF audit, so DNS rebinding, alternate address forms, and other internal services remain part of the final security review.

Additional Chromium adversarial checks now confirm separate IndexedDB values, distinct tab service-worker controller URLs, no cross-tab BroadcastChannel delivery, and no appearance of a second tab's network request in the first tab's Eruda Network panel. These verify several requested storage and inspector boundaries, while the browser matrix and full compatibility gates remain open.

An optional external compatibility probe at `experiments/per-tab-origin/server-cookie-probe.cjs` uses [httpbin's documented cookie endpoint](https://github.com/postmanlabs/httpbin/blob/master/httpbin/templates/httpbin.1.html). It confirmed that a server-set cookie was sent again after navigating to another website and back, and after reloading the shell. This test depends on httpbin.org being reachable; it is not a substitute for testing real login flows.

## Reproducing the browser probes

`playwright-core` is a development dependency; its browser binaries are installed separately and are not shipped to Glint users. From a local checkout, install the test browsers with `pnpm exec playwright-core install chromium-headless-shell firefox`, start Glint on port 8081, then run `node experiments/per-tab-origin/adversarial-probe.cjs`, `node experiments/per-tab-origin/multiwindow-probe.cjs`, and `node experiments/per-tab-origin/firefox-origin-probe.cjs`. Run `node experiments/per-tab-origin/server-cookie-probe.cjs` when httpbin.org is reachable. The Eruda probe requires `NODE_ENV=development` and runs with `node experiments/per-tab-origin/eruda-probe.cjs`. All probes use `glint.localhost` and therefore need a local server, not a Codespace URL. A fresh installation does not need Playwright browsers to run Glint itself.

Firefox 146 rendered the proxied `example.com` page under the tab hostname in a visual check, and its network requests for the runtime, Scramjet assets, Wisp, and proxied site returned successfully. A separate direct-origin probe at `experiments/per-tab-origin/firefox-origin-probe.cjs` confirmed that sibling localhost hosts cannot read each other's DOM or local storage and that a `Domain=localhost` cookie is rejected. However, Playwright's Firefox frame tree reported the nested Scramjet frames as `about:blank` or an empty URL and could not reliably evaluate their script contexts. The integrated Chromium adversarial probe therefore cannot be counted as a Firefox security pass. A Firefox-compatible integrated adversarial harness is still required.
