# Updating MiniSearch inside Glint

MiniSearch keeps its original name and Apache 2.0 license. Glint includes a
vendored source tree at `vendor/MiniSearch/`, a built browser client at
`public/minisearch/`, and a private MiniSearch backend image pinned by digest in
`docker-compose.yml`. The release, commit, last successful update date, and
pending releases are recorded separately from Glint's own version in
[`upstream-version.json`](../vendor/MiniSearch/upstream-version.json).

## Automatic checks and review

[The GitHub Actions workflow](../.github/workflows/minisearch-upstream.yml)
polls official upstream releases every six hours. Ordinary releases accumulate
for a Sunday update. Release notes mentioning security problems or urgent
regressions trigger preparation at the next poll. A maintainer can run the
workflow manually with **prepare_now**. Each check compares calendar release
dates, reads the upstream notes, and records pending releases. The bot uses one
`automation/minisearch-update` branch and one draft pull request. It does not
change the deployed `main` branch or start a deployment.

The updater downloads the previous pinned source and the selected release. It
compares both with Glint's vendored source, then uses a three-way merge for files
modified by Glint. New and removed upstream files are listed in the PR. A
conflict, removed Glint integration marker, missing release image, or failed
test stops preparation and creates or updates an issue. No conflicting source
file is written. The backend image is resolved by release tag and pinned by
registry digest, so the client and server target the same release. Review the
upstream release notes, dependency and license changes, and every three-way
merged file before merging. Architectural changes always require manual review.

The workflow tests Glint version metadata, authentication, quotas, suggestions,
the MiniSearch Glint Server settings component, the MiniSearch client build,
Glint's build, Docker startup, and basic HTTP responses. Its PR stays **draft**:
a maintainer must also check real search results, AI overviews, follow-up
questions, new tabs, and light/dark themes before marking it ready. The
workflow does not download the AI model or run a real model answer; that check
requires a suitably provisioned host and an owner-issued test key.

## Protected Glint functionality

Glint-specific browser changes live in the vendored client files listed in
[`GLINT_INTEGRATION.md`](../vendor/MiniSearch/GLINT_INTEGRATION.md). The Glint
Server key form, processing-location option, Connect/Disconnect actions, error
and connection states, model and hardware status, quota display, and styling
are protected by merge checks and component tests. The backend API, secret
verifiers, sessions, quota storage, rate limits, and model runtime live outside
the upstream tree under `src/glint-ai/`; they are not overwritten by upstream
source refreshes. Private keys, SQLite data, and downloaded models live outside
Git in `GLINT_AI_DATA_DIR` or the `glint_ai_data` Docker volume.

An upstream client change can still alter behavior without causing a text
merge conflict. That is why the PR is draft and needs a browser review. If a
merge is blocked, resolve it in the update branch, retain all Glint behavior,
rerun the tests, and document the adaptation in the PR.

## Manual commands

From the repository root:

```sh
python3 scripts/minisearch_updater.py check
python3 scripts/minisearch_updater.py prepare --tag YYYY.M.D --report /tmp/minisearch-changes.json
python3 -m unittest discover -s tests -p 'test_minisearch_updater.py'
npm run build:minisearch
```

Replace the example tag with a **newer** official MiniSearch release. `check`
updates the local manifest; `prepare` modifies vendored source and the pinned
backend image only after all merge and integration-marker checks pass. Review
the diff and run the full test suite. Glint's software version is bumped once
for a successfully integrated update, never merely because upstream published
a release. Keep `public/changelog.json` and the build identifier synchronized
through `npm run release:update` when completing that update.

For Glint Server setup, key generation, per-key daily limits, model caching,
and troubleshooting, see [Glint Server AI](glint-ai-server.md).
