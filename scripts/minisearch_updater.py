#!/usr/bin/env python3
"""Deterministic MiniSearch release detector and protected three-way updater.

No generated file is written until every upstream/custom merge succeeds.
"""
import argparse
import io
import json
import pathlib
import re
import subprocess
import sys
import tarfile
import urllib.request
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[1]
VENDOR = ROOT / "vendor/MiniSearch"
MANIFEST = VENDOR / "upstream-version.json"
API = "https://api.github.com/repos/felladrin/MiniSearch"
REPOSITORY = "https://github.com/felladrin/MiniSearch"
HEADERS = {"Accept": "application/vnd.github+json", "User-Agent": "Glint-MiniSearch-updater"}
LOCAL_ONLY = {".source-commit", "GLINT_INTEGRATION.md", "upstream-version.json"}
PROTECTED = {
    "client/components/Pages/Main/Menu/AISettings/components/GlintServerSettings.tsx":
        (b"Glint Server", b"PasswordInput", b"Connect", b"Disconnect", b"Requests remaining"),
    "client/components/Pages/Main/Menu/AISettings/AISettingsForm.tsx":
        (b"GlintServerSettings", b"AI Processing Location"),
    "client/modules/settings.ts": (b"glint-server",),
    "client/modules/textGenerationWithInternalApi.ts": (b"glint-ai/inference",),
}


def request(url, headers=None, method="GET"):
    req = urllib.request.Request(url, headers={**HEADERS, **(headers or {})}, method=method)
    with urllib.request.urlopen(req, timeout=60) as response:
        return response.read(), response.headers


def calendar(tag):
    match = re.fullmatch(r"(20\d{2})\.(\d{1,2})\.(\d{1,2})", tag)
    if not match:
        raise ValueError(f"Unsupported upstream release tag: {tag}")
    date = datetime(*map(int, match.groups()), tzinfo=timezone.utc)
    return date.date()


def releases():
    data, _ = request(f"{API}/releases?per_page=100")
    return sorted((r for r in json.loads(data) if not r["draft"] and not r["prerelease"]
                   and re.fullmatch(r"20\d{2}\.\d{1,2}\.\d{1,2}", r["tag_name"])),
                  key=lambda r: calendar(r["tag_name"]))


def release_summary(release):
    notes = release.get("body") or ""
    security = bool(re.search(r"\b(CVE-\d|security|vulnerabilit\w*|critical|exploit\w*)\b", notes, re.I))
    important = bool(re.search(r"\b(data loss|regression|major bug|crash\w*|urgent)\b", notes, re.I))
    return {"tag": release["tag_name"], "url": release["html_url"],
            "publishedAt": release["published_at"],
            "priority": "security" if security else "important" if important else "normal",
            "notes": notes[:12000]}


def save_json(file, data):
    file.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def check():
    manifest = json.loads(MANIFEST.read_text())
    candidates = releases()
    if not candidates:
        raise RuntimeError("No published MiniSearch calendar releases found")
    latest = candidates[-1]
    integrated = calendar(manifest["integratedRelease"])
    manifest["latestDetectedRelease"] = latest["tag_name"]
    manifest["pendingUpdates"] = [release_summary(r) for r in candidates
                                  if calendar(r["tag_name"]) > integrated]
    manifest["integrationStatus"] = "pending" if manifest["pendingUpdates"] else "current"
    save_json(MANIFEST, manifest)
    return manifest


def archive(ref):
    data, _ = request(f"{API}/tarball/{ref}")
    if len(data) > 50_000_000:
        raise RuntimeError("Upstream archive exceeds 50 MB")
    result = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for entry in tar:
            if not entry.isfile():
                continue
            relative = pathlib.PurePosixPath(*pathlib.PurePosixPath(entry.name).parts[1:])
            if relative.is_absolute() or ".." in relative.parts or not relative.parts or entry.size > 20_000_000:
                raise RuntimeError(f"Unsafe upstream archive entry: {entry.name}")
            result[relative.as_posix()] = tar.extractfile(entry).read()
    return result


def tracked_current():
    result = {}
    for file in VENDOR.rglob("*"):
        if not file.is_file():
            continue
        relative = file.relative_to(VENDOR)
        if any(part in {"node_modules", "dist", ".git", ".vitest"} for part in relative.parts):
            continue
        if relative.as_posix() in LOCAL_ONLY or relative.name == "vite-build-stats.html":
            continue
        result[relative.as_posix()] = file.read_bytes()
    return result


def merge_bytes(current, base, incoming):
    if current == base:
        return incoming, False
    if incoming == base:
        return current, False
    if current == incoming:
        return current, False
    if None in (current, base, incoming) or any(b"\0" in item for item in (current, base, incoming)):
        raise RuntimeError("Custom and upstream changes overlap a binary or deleted file")
    import tempfile
    with tempfile.TemporaryDirectory(prefix="glint-merge-") as directory:
        files = [pathlib.Path(directory) / name for name in ("local", "base", "upstream")]
        for file, data in zip(files, (current, base, incoming)):
            file.write_bytes(data)
        result = subprocess.run(["git", "merge-file", "-p", *map(str, files)], capture_output=True)
        if result.returncode:
            raise RuntimeError("Custom and upstream edits conflict; manual review required")
        return result.stdout, True


def image_digest(tag):
    data, _ = request("https://ghcr.io/token?scope=repository:felladrin/minisearch:pull")
    token = json.loads(data)["token"]
    _, headers = request(f"https://ghcr.io/v2/felladrin/minisearch/manifests/{tag}",
                         {"Authorization": f"Bearer {token}",
                          "Accept": "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json"},
                         method="HEAD")
    digest = headers.get("Docker-Content-Digest", "")
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        raise RuntimeError("Cannot verify upstream container image digest")
    return digest


def prepare(tag):
    manifest = json.loads(MANIFEST.read_text())
    if calendar(tag) <= calendar(manifest["integratedRelease"]):
        raise RuntimeError("Target release must be newer than the integrated release")
    if (VENDOR / ".source-commit").read_text().strip() != manifest["upstreamCommit"]:
        raise RuntimeError("Vendored source pin differs from the release manifest")
    target = next((r for r in releases() if r["tag_name"] == tag), None)
    if not target:
        raise RuntimeError("Target is not a published upstream release")
    commit_data, _ = request(f"{API}/git/ref/tags/{tag}")
    commit = json.loads(commit_data)["object"]
    if commit["type"] != "commit":
        raise RuntimeError("Annotated release tags require manual review")
    base, incoming, current = archive(manifest["upstreamCommit"]), archive(tag), tracked_current()
    result, conflicts, merged = {}, [], []
    for name in sorted(set(base) | set(incoming) | set(current)):
        old, new, local = base.get(name), incoming.get(name), current.get(name)
        try:
            output, had_both = merge_bytes(local, old, new)
            if had_both:
                merged.append(name)
            if output is not None:
                result[name] = output
        except RuntimeError as error:
            conflicts.append({"file": name, "reason": str(error)})
    for name, tokens in PROTECTED.items():
        if name not in result or any(token not in result[name] for token in tokens):
            conflicts.append({"file": name, "reason": "Glint Server integration marker missing"})
    if conflicts:
        raise RuntimeError("Protected merge blocked:\n" + json.dumps(conflicts, indent=2))
    digest = image_digest(tag)
    compose_path = ROOT / "docker-compose.yml"
    compose = compose_path.read_text()
    image_line = re.search(r"ghcr\.io/felladrin/minisearch@sha256:[0-9a-f]{64}", compose)
    if not image_line:
        raise RuntimeError("Cannot locate pinned MiniSearch backend image")
    changes = {"added": sorted(incoming.keys() - base.keys()),
               "removed": sorted(base.keys() - incoming.keys()),
               "updated": sorted(k for k in base.keys() & incoming.keys() if base[k] != incoming[k]),
               "customizedMerged": merged, "backendDigest": digest,
               "release": release_summary(target), "upstreamCommit": commit["sha"]}
    # All checks above complete before the first source mutation.
    for name in sorted(current.keys() - result.keys()):
        (VENDOR / name).unlink()
    for name, content in result.items():
        path = VENDOR / name
        if not path.exists() or path.read_bytes() != content:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    (VENDOR / ".source-commit").write_text(commit["sha"] + "\n")
    compose_path.write_text(compose.replace(image_line.group(), f"ghcr.io/felladrin/minisearch@{digest}"))
    manifest.update(integratedRelease=tag, upstreamCommit=commit["sha"],
                    latestDetectedRelease=tag, lastSuccessfulUpdate=datetime.now(timezone.utc).date().isoformat(),
                    pendingUpdates=[], integrationStatus="current")
    save_json(MANIFEST, manifest)
    return changes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("check", "prepare"))
    parser.add_argument("--tag")
    parser.add_argument("--report", type=pathlib.Path)
    args = parser.parse_args()
    if args.action == "prepare" and not args.tag:
        parser.error("prepare requires --tag")
    result = check() if args.action == "check" else prepare(args.tag)
    if args.report:
        save_json(args.report, result)
    else:
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
