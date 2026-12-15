#!/usr/bin/env python3
"""Format a reviewable MiniSearch upstream update PR body."""
import json
import pathlib
import sys

changes = json.loads(pathlib.Path(sys.argv[1]).read_text())
release = changes["release"]
print(f"## MiniSearch {release['tag']}\n")
print(f"Upstream release: {release['url']}  ")
print(f"Priority: **{release['priority']}**  ")
print(f"Pinned backend image: `{changes['backendDigest']}`\n")
for key, label in (("added", "Added upstream files"), ("updated", "Updated upstream files"),
                   ("removed", "Removed upstream files"), ("customizedMerged", "Three-way merged Glint files")):
    values = changes[key]
    print(f"### {label} ({len(values)})\n")
    for value in values[:100]:
        print(f"- `{value}`")
    if len(values) > 100:
        print(f"- …and {len(values)-100} more")
    if not values:
        print("None")
    print()
print("## Upstream release notes\n")
print(release["notes"] or "The upstream release did not provide notes.")
print("\n## Verification\n")
print("The workflow runs Glint version, AI authentication/quota, autocomplete, MiniSearch settings, build, Docker startup and HTTP smoke checks before opening this draft PR. Review the workflow run for exact results. Perform a manual browser check of search results, AI overviews, follow-up questions, new tabs, and both themes before marking ready or merging. A real model inference is not run by this workflow.\n")
print("Glint customizations are three-way merged against the previous upstream release and protected by integration markers. Backend credentials and models stay outside the vendored source. This PR is draft until a maintainer approves it; deployment is never automatic.")
