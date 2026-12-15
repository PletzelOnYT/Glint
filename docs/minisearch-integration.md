# MiniSearch integration

Glint uses [MiniSearch](https://github.com/felladrin/MiniSearch) as the default
engine for new profiles. Its name, user interface, browser AI, search history,
analytics, image search, result cache, model selection, citations, and
follow-up conversations remain MiniSearch features. Glint adds the native
`glint://search` tab, theme synchronization, address-bar routing, and optional
use of public result titles in Glinter. Existing users' saved engine choices
are left intact.

## Where work happens

| Component | Location | Data handled |
| --- | --- | --- |
| Search UI, AI model and conversations | User's browser, in a same-origin internal frame | Query, result display, AI tokens and local chat state |
| Model download and cache | User's browser | MiniSearch's selected GGUF model and WebAssembly assets |
| History, settings, result cache and analytics | Browser IndexedDB/local storage | User-specific state, not a Glint server database |
| Glinter suggestions | Browser Web Worker and local storage | Typed text, saved Glint searches, optional MiniSearch result titles |
| Web and image retrieval | Private MiniSearch/SearXNG service | Submitted query; SearXNG contacts public search engines |
| Result reranking | Private MiniSearch service | Public search result snippets; shared ONNX cross-encoder |

MiniSearch defaults to browser inference. The user chooses whether to download
a model; MiniSearch's upstream client detects WebGPU support and selects a GPU
or CPU/WebAssembly model accordingly. Its default CPU model is LittleLamb 290M
(about 231 MB); the GPU default may be much larger. Downloaded model files are
cached in the browser. No Glint account, API key, or per-user server LLM is
required. Optional upstream MiniSearch backends remain user-configurable.

Web searches are inherently online: the submitted query passes through
Glint's 8081 proxy to the private MiniSearch service, then to SearXNG and its
configured public engines. Glint does not send saved Glint browsing history to
MiniSearch. MiniSearch's own history and chats stay in browser storage. In
Glint Settings → Search engine, **Use MiniSearch result titles** is off by
default; enabling it stores up to 150 public titles and their query context locally for Glinter
suggestions. Turning it off erases that title cache. Wikipedia knowledge is a
separate, off-by-default Glinter preference.

## Serving and isolation

The client is built from [the pinned upstream source](../vendor/MiniSearch/GLINT_INTEGRATION.md)
into `public/minisearch/`. Glint serves it at `/minisearch/` inside a
`glint://search` tab. It does not pass through Scramjet. Its API requests use
the same public origin and are forwarded only to the private backend. Compose
exposes **8081** publicly and keeps port **7860** inside the Docker network.
For host-side development, bind 7860 to `127.0.0.1` only.

Glint sends `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`. In a compatible browser on
localhost or HTTPS, the MiniSearch frame reports `crossOriginIsolated` and
`SharedArrayBuffer`. The client detects WebGPU; CPU/WebAssembly remains an
option when GPU inference is unavailable. Cross-origin web pages opened as
search results continue through Glint's existing Scramjet navigation path.

The MiniSearch backend image is pinned by digest in `docker-compose.yml` to
the same upstream commit as the vendored source. The private service includes
SearXNG and an ONNX result reranker. In the Codespace integration test, the
container used about **2.0 GiB RAM** after searches; this is a shared service
cost, not browser AI inference. Deployments should budget memory accordingly.

## Maintenance

Run `npm run build:minisearch` after updating the vendored source. This
installs MiniSearch's pinned dependencies if needed and refreshes the bundled
client assets. Review upstream changes, dependency licenses, the backend image
digest, and Glint's four marked modifications before upgrading. The original
Apache 2.0 license is in `vendor/MiniSearch/license.txt`; Glint's source and
overall license remain separate. The Open-source licenses page lists
MiniSearch and links to its original repository.

The integration was tested with Glint on port 8081 and MiniSearch bound to
loopback: real text search, same-origin API forwarding, live theme switching,
isolation and browser capabilities, and the default-engine preference. Browser
AI quality depends on the selected model and available device memory/GPU.
