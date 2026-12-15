import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

SOURCE = pathlib.Path(__file__).resolve().parents[1] / "scripts/minisearch_updater.py"
spec = importlib.util.spec_from_file_location("minisearch_updater", SOURCE)
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)


class UpstreamUpdaterTests(unittest.TestCase):
    def test_calendar_release_order_and_three_way_merge(self):
        self.assertLess(updater.calendar("2026.12.9"), updater.calendar("2026.12.14"))
        base = b"first\nsecond\nthird\nfourth\nfifth\nsixth\nseventh\neighth\n"
        merged, touched = updater.merge_bytes(base.replace(b"first", b"local"), base,
                                              base.replace(b"eighth", b"new"))
        self.assertTrue(touched)
        self.assertEqual(merged, base.replace(b"first", b"local").replace(b"eighth", b"new"))
        with self.assertRaisesRegex(RuntimeError, "conflict"):
            updater.merge_bytes(b"local\n", b"base\n", b"upstream\n")

    def test_conflict_does_not_modify_existing_integration(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            vendor = root / "vendor/MiniSearch"
            vendor.mkdir(parents=True)
            (vendor / "protected.ts").write_bytes(b"Glint Server local\n")
            (vendor / ".source-commit").write_text("base\n")
            (vendor / "upstream-version.json").write_text(json.dumps({
                "integratedRelease": "2026.12.14", "upstreamCommit": "base",
            }))
            (root / "docker-compose.yml").write_text(
                "image: ghcr.io/felladrin/minisearch@sha256:" + "a" * 64)
            release = {"tag_name": "2026.12.15", "html_url": "https://example.com",
                       "published_at": "2026-12-15T00:00:00Z", "body": "fix"}
            with patch.object(updater, "ROOT", root), patch.object(updater, "VENDOR", vendor), \
                 patch.object(updater, "MANIFEST", vendor / "upstream-version.json"), \
                 patch.object(updater, "PROTECTED", {"protected.ts": (b"Glint Server",)}), \
                 patch.object(updater, "releases", return_value=[release]), \
                 patch.object(updater, "request", return_value=(json.dumps({"object": {
                     "type": "commit", "sha": "new"}}).encode(), {})), \
                 patch.object(updater, "archive", side_effect=[
                     {"protected.ts": b"base\n"}, {"protected.ts": b"upstream\n"}]):
                with self.assertRaisesRegex(RuntimeError, "Protected merge blocked"):
                    updater.prepare("2026.12.15")
            self.assertEqual((vendor / "protected.ts").read_bytes(), b"Glint Server local\n")
            self.assertNotIn("2026.12.15", (vendor / "upstream-version.json").read_text())


if __name__ == "__main__":
    unittest.main()
