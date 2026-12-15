# Glint versioning policy

At the beginning of every development task, inspect `public/version.json`.
Glint's baseline is 2.0.0, Development, build 2.0.0-dev.1. The repository is
https://github.com/PletzelOnYT/PletzelGo.

Every successfully completed and tested software update MUST include exactly one
Semantic Versioning increment and a meaningful `public/changelog.json` entry.
Do not bump per file or for failed, incomplete, reverted, or experimental work.

- PATCH: bug fixes, minor UI changes, animation improvements, performance
  optimizations, small quality-of-life improvements, and compatibility fixes.
- MINOR: new settings sections, browser features, significant interface
  improvements, major performance improvements, or compatible new functionality.
  Reset PATCH to zero.
- MAJOR: only complete/substantial browser rewrites, fundamental architecture
  changes, or major breaking changes. These must be extremely rare. NEVER bump
  to 3.0.0 or any later major without explicit user approval. Reset MINOR/PATCH.

Components are integers: 2.0.9 becomes 2.0.10, never automatically 2.1.0.
After tests pass, classify the complete update and prepare a JSON notes file with
`releaseDate` (actual release date, YYYY-MM-DD), `added`, `improvements`, and
`bugFixes` arrays. Empty categories are allowed; at least one meaningful note is
required. Run `npm run release:update -- patch /path/to/notes.json` (or `minor`).
Only after explicit user approval may `major` and `--approve-major` be used.
The helper synchronizes version.json, package.json, applicable npm root lockfile
metadata and the build identifier, and prepends the changelog entry. It also
updates the current version, build and channel inside README.md’s
`glint-release` markers; retain these markers so the README stays synchronized. The current
pnpm and Bun lock formats contain no root application version. Never change
DEPENDENCY versions to match Glint's version. Do not run the helper again for the
same completed update.

Retain all previous changelog entries permanently, newest first. Each entry must
contain version, releaseDate, releaseChannel, updateType, added, improvements,
and bugFixes. Never invent historical changes or use generic commit messages.
`glint://settings/help/whats-new` must display this structured file.

Use version.json as the installed application version. Keep About Glint,
technical information, open-source licenses, What's new, and update checking
consistent. Display the installed version separately from the latest published
GitHub release. Build identifiers use VERSION-dev.N for Development,
VERSION-beta.N for Beta, and VERSION for Stable. Generate the actual build date
at build time; never hardcode it in source or confuse it with the release date.
Build/start operations must not increment versions.

Run `npm run test:version` and `npm run build` plus checks appropriate to the
software change. Build validation must reject inconsistent metadata. Review the
diff and commit only the intended changes, preserving unrelated workspace work.

# Glinter training and evaluation

Read `docs/glinter-datasets.md` and `docs/search-suggestions-model.md` before
changing Glinter. Human search data, synthetic queries, counted statistics,
retrieval indexes, and learned neural weights are distinct. Do not count phrase
records as neural parameters or claim that retrieved phrases were generated.
Keep local typed text and browsing history out of training and external AI calls.

The pinned AmazonQAC shards, preparation scripts, frozen validation fixtures,
official test split, incremental neural checkpoint, and streaming evaluation
scripts are documented in `docs/glinter-datasets.md`. Check source licenses and
privacy before incorporating more data. Keep official test terms out of the
runtime index and all training. Mine failures from training data only; never use
validation or official test results to choose targeted examples or checkpoints.
The PAQ-L1 question index is a distinct CC BY-SA 3.0 synthetic source with a
pinned archive hash and separate frozen validation/test buckets. Do not count
it as human search logs or train on its held-out questions. Preserve its
attribution and change notice when updating derived data.
The cold-start `glinter-prefix-heads.json` table is counted from existing
licensed phrase indexes by `scripts/train-glinter-prefix-heads.py`; it has zero
neural parameters. Keep completed-word boundaries, including trailing spaces,
intact when requesting predictions, while preserving the user's exact input.
Compare against the frozen validation setup after each training epoch, retain
the best checkpoint, and run the official test only for final reporting.
Report actual accuracy, loss, query coverage, exact-query recovery, warm latency,
memory, and regression results; keep incompatible metrics separate. A larger
model or corpus is useful only when measured autocomplete quality improves.

Keep Glinter local by default. Any public-knowledge lookup must require an
explicit, off-by-default preference, disclose the destination and transmitted
query, avoid sending saved searches or browsing history, rate-limit requests,
and cancel stale lookups. Apply suggestion safety checks to every source while
preserving the user's exact typed text. Glint's development server reuses port
8081; the Web Worker needs no separate AI server port.

# MiniSearch Glint Server AI

MiniSearch's vendored source and private backend image are pinned to the
release recorded in `vendor/MiniSearch/upstream-version.json`; this is separate
from Glint's Semantic Versioning. For upstream updates, use
`scripts/minisearch_updater.py` and the protected three-way merge described in
`docs/minisearch-updates.md`. Never replace the vendored tree wholesale or
discard Glint changes in AI Processing Location, the Glint Server key UI,
theme, navigation, or result integration. Review upstream release notes,
client/server compatibility, the Docker image digest, licensing, and the
updater's conflict report. Keep update PRs draft until real search and UI
checks pass. New MiniSearch releases alone do not bump Glint's version.

MiniSearch's optional Glint Server processing location is separate from
Glinter autocomplete. It sends AI prompts and search-result context to Glint's
host only after the user selects it and authenticates. Preserve MiniSearch's
browser, remote API, AI Horde, and upstream internal processing choices.
Keep model files and credential data outside the public tree and Git. Store
only API-key verifiers, use HttpOnly sessions, check origins, and enforce every
inference request's persistent per-key UTC daily quota before generation.
The default is 100 admitted requests per key per day. Do not expose raw keys,
prompts, or another user's usage. Keep inference on the existing public port
8081, with no publicly reachable model worker. Run `npm run test:ai`, rebuild
MiniSearch's client after editing its vendored source, and verify a real model
response before releasing changes to this path. See `docs/glint-ai-server.md`.
