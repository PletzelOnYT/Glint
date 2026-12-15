# MiniSearch in Glint

This directory contains the MiniSearch source from
[felladrin/MiniSearch](https://github.com/felladrin/MiniSearch), pinned to
the release and commit recorded in [`upstream-version.json`](upstream-version.json).
`.source-commit` mirrors the pinned commit for source verification.
The original project name and Apache 2.0 license are preserved in
`package.json` and `license.txt`. MiniSearch and its contributors retain credit
for the original code. This source copy is included so the browser client can
be rebuilt and future upstream changes reviewed and incorporated.

Glint-specific modifications are marked in the changed source files:

- `vite.config.ts`: build assets under `/minisearch/`.
- `client/components/App/App.tsx`: use Glint's local theme and internal route.
- `client/modules/parentWindow.ts`: send same-origin navigation messages.
- `client/index.tsx`: offer public result titles to Glint for optional local
  Glinter suggestions.
- `client/modules/settings.ts`, `textGeneration.ts`,
  `textGenerationWithInternalApi.ts`, and `textGenerationUtilities.ts`: add the
  Glint Server location and send its prompts to Glint's authenticated local
  inference endpoint while preserving upstream inference options.
- `client/components/Pages/Main/Menu/AISettings/`: show Glint Server key
  connection, real model status, and per-key daily usage.

Glint serves the compiled client from `public/minisearch/` and proxies
MiniSearch's API through port 8081 to a private backend. The backend image is
pinned to the same upstream commit by digest in `docker-compose.yml`; it
includes MiniSearch's SearXNG service and search reranker. No user query or
browser AI model is added to Glint's server logs by this integration.

The optional Glint Server backend, credentials, quotas, and local model runtime
are Glint-specific code under `src/glint-ai/`. Its setup and privacy behavior
are documented in [Glint Server AI](../../docs/glint-ai-server.md). Upstream
MiniSearch's `/inference` option remains routed to its original backend.

Rebuild the client after source updates with `npm run build:minisearch` from
Glint's root. Review MiniSearch's own changelog and dependency licenses before
updating the pinned source or backend image. The
[upstream update guide](../../docs/minisearch-updates.md) documents the protected
three-way merge, scheduled update workflow, review gates, and manual checks.
