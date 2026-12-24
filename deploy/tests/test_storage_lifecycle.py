"""Retention acceptance tests: fake Docker + disposable release metadata.

No Docker socket, VM, root privileges, or network are used by this suite.
"""
import copy
import contextlib
import datetime as dt
from dataclasses import replace
import fcntl
import hashlib
import importlib.util
import json
import io
import itertools
import os
from pathlib import Path
import shutil
import sys
import subprocess
import tempfile
import time
import unittest
from unittest import mock

SPEC = importlib.util.spec_from_file_location("eth_storage", Path(__file__).parents[1] / "ops/storage/lifecycle.py")
storage = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = storage
SPEC.loader.exec_module(storage)
NOW = 1800000000


def sha(number):
    return ("%02x" % number) * 20


def image_id(text):
    return "sha256:" + hashlib.sha256(text.encode()).hexdigest()


class FakeCommands:
    def __init__(self, paths):
        self.paths = paths
        self.images, self.container_records, self.changes = {}, [], []
        self.dirty, self.worktree_heads = {}, {}
        self.worktree_extra = {}
        self.fail_inventory = False
        self.fail_remove = False
        for family in storage.FAMILIES:
            for number in range(1, 8):
                self.add_image(family, number)
        self.add_image("eth-web-web", 8)
        for family in ("postgres", "caddy", "cloudflare/cloudflared"):
            self.images[image_id(family)] = {"Id": image_id(family), "Created": self.timestamp(1),
                                           "RepoTags": [family + ":infrastructure"], "Config": {"Labels": {}}}
        for project, service, family, number in (
                ("eth-web", "web", "eth-web-web", 8),
                ("eth-web-staging", "staging-web", "eth-web-staging", 7),
                ("eth-cms-staging", "api", "eth-cms-api", 7),
                ("eth-cms-staging", "cms", "eth-cms-web", 7),
                ("eth-cms-production", "api", "eth-cms-api", 7),
                ("eth-cms-production", "cms", "eth-cms-web", 7),
                ("eth-cms-staging", "postgres", "postgres", None),
                ("eth-cms-production", "postgres", "postgres", None),
                ("eth-web-named-tunnel", "cloudflared", "cloudflare/cloudflared", None)):
            self.container_records.append({"Id": project + "-" + service,
                "Image": self.find(family, number)["Id"] if number else image_id(family),
                "Config": {"Labels": {"com.docker.compose.project": project, "com.docker.compose.service": service}},
                "State": {"Running": True, "Health": {"Status": "healthy"}}})

    def timestamp(self, number):
        return dt.datetime.fromtimestamp(NOW - (10 - number) * 86400, dt.timezone.utc).isoformat()

    def add_image(self, family, number):
        key = image_id(family + sha(number))
        self.images[key] = {"Id": key, "Created": self.timestamp(number),
            "RepoTags": [family + ":" + sha(number)[:12]], "RepoDigests": [],
            "Config": {"Labels": {"org.opencontainers.image.revision": sha(number)}}}
        return self.images[key]

    def find(self, family, number):
        return self.images[image_id(family + sha(number))]

    def run(self, args):
        if args == ["docker", "ps", "--all", "--quiet", "--no-trunc"]:
            if self.fail_inventory:
                raise storage.Stop("Docker inventory failed")
            return "\n".join(item["Id"] for item in self.container_records)
        if args == ["docker", "image", "ls", "--all", "--quiet", "--no-trunc"]:
            return "\n".join(self.images)
        if args[:3] == ["docker", "image", "rm"]:
            if self.fail_remove:
                raise storage.Stop("simulated deletion failure")
            self.changes.append(args)
            for reference in args[3:]:
                matching = [item for item in self.images.values() if reference in item.get("RepoTags", [])]
                if len(matching) != 1:
                    raise AssertionError("ambiguous or missing tag")
                item = matching[0]
                if any(container["Image"] == item["Id"] for container in self.container_records):
                    raise storage.Stop("container reference conflict")
                item["RepoTags"].remove(reference)
                if not item["RepoTags"]:
                    del self.images[item["Id"]]
            return ""
        raise AssertionError("unexpected command: " + str(args))

    def inspect(self, kind, ids):
        records = self.images if kind == "images" else {item["Id"]: item for item in self.container_records}
        return copy.deepcopy([records[key] for key in ids])

    def git(self, repo, *args):
        repo = Path(repo)
        if args[:2] == ("rev-parse", "--verify"):
            return sha(8 if "main" in args[2] else 7)
        if args == ("rev-parse", "HEAD"):
            return self.worktree_heads.get(repo, repo.name)
        if args == ("worktree", "list", "--porcelain"):
            return "\n\n".join("worktree %s\nHEAD %s\ndetached\n%s" %
                (path, self.worktree_heads.get(path, path.name), self.worktree_extra.get(path, ""))
                for root in (*self.paths.releases, *self.paths.crm_releases) if root.exists() for path in root.iterdir()) + "\n"
        if args == ("status", "--porcelain", "--untracked-files=all", "--ignored"):
            return self.dirty.get(repo, "")
        if args[:2] == ("worktree", "remove"):
            target = Path(args[2])
            assert target.parent in (*self.paths.releases, *self.paths.crm_releases) and storage.SHA.fullmatch(target.name)
            assert not self.dirty.get(target)
            self.changes.append(["git", *args])
            shutil.rmtree(target)
            return ""
        raise AssertionError("unexpected git command: " + str(args))


class RetentionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        base = Path(self.temp.name).resolve()
        self.paths = storage.Paths(repo=base / "repo", state=base / "state", manifests=base / "manifests",
            releases=tuple(base / ("release-" + scope) for scope in storage.SCOPES[:4]),
            crm_releases=tuple(base / "crm" / scope / "releases" for scope in ("staging", "production")),
            policy=base / "policy.json", locks=base / "locks", runner=base / "runner")
        for path in (self.paths.repo, self.paths.state, self.paths.manifests, *self.paths.releases):
            path.mkdir()
        self.paths.locks.mkdir()
        self.paths.runner.mkdir()
        self.output = io.StringIO()
        self.redirect = contextlib.redirect_stdout(self.output)
        self.redirect.__enter__()
        self.addCleanup(self.redirect.__exit__, None, None, None)
        self.cmd = FakeCommands(self.paths)
        self.policy = storage.Policy()
        self.lifecycle = storage.Lifecycle(self.paths, self.policy, self.cmd, NOW)
        for number in range(1, 8):
            self.manifest(number)
        for root in self.paths.releases:
            for number in range(1, 9):
                path = root / sha(number)
                path.mkdir()
                (path / ".git").write_text("gitdir: fixture")
                os.utime(path, (NOW - 864000, NOW - 864000))

    def manifest(self, number):
        path = self.paths.manifests / ("20261201T0000%02dZ-1-%s.json" % (number, sha(number)))
        data = {"sourceSha": sha(number), "artifactSourceSha": sha(number),
                "apiImageId": image_id("eth-cms-api" + sha(number)),
                "migrationImageId": image_id("eth-cms-api-migrate" + sha(number)),
                "cmsImageId": image_id("eth-cms-web" + sha(number)),
                "previousImageTag": sha(number - 1)[:12] if number > 1 else ""}
        path.write_text(json.dumps(data))
        os.utime(path, (NOW - 864000, NOW - 864000))
        return path

    def test_dry_run_builds_plan_without_mutation(self):
        plan = self.lifecycle.plan()
        self.assertGreater(len(plan.remove_images), 0)
        self.assertGreater(len(plan.remove_worktrees), 0)
        self.assertGreater(len(plan.archive_manifests), 0)
        self.assertEqual(self.cmd.changes, [])
        self.assertFalse((self.paths.manifests / "archive").exists())

    def test_running_and_stopped_containers_are_protected(self):
        item = self.cmd.find("eth-web-staging", 1)
        self.cmd.container_records.append({"Id": "legacy-stopped", "Image": item["Id"],
            "Config": {"Labels": {}}, "State": {"Running": False}})
        plan = self.lifecycle.plan()
        self.assertIn(item["Id"], plan.keep)
        for container in self.cmd.container_records:
            self.assertIn(container["Image"], plan.keep)

    def test_active_migration_and_previous_rollback_artifacts_are_protected(self):
        plan = self.lifecycle.plan()
        for family in storage.FAMILIES[:3]:
            for number in (7, 6, 5):
                self.assertIn(self.cmd.find(family, number)["Id"], plan.keep)
        self.assertIn(sha(7), plan.protected_revisions)

    def test_recovery_predecessor_is_protected_without_historical_manifests(self):
        for path in self.paths.manifests.glob("*.json"):
            path.unlink()
        cms_path = self.manifest(7)
        cms = json.loads(cms_path.read_text())
        crm_path = self.paths.crm_releases[1].parent / "manifests" / "20261201T000007Z-release.json"
        crm_path.parent.mkdir(parents=True)
        crm = {"sourceSha": sha(8), "artifactSourceSha": sha(7), "imageId": self.cmd.find("eth-crm", 7)["Id"]}
        previous_cms, previous_crm = 1, 2  # Older than the active and newest-image retention windows.
        cms_ids = {self.cmd.find(family, previous_cms)["Id"] for family in storage.FAMILIES[:3]}
        crm_id = self.cmd.find("eth-crm", previous_crm)["Id"]
        crm_worktree = self.paths.crm_releases[1] / sha(previous_crm)
        crm_worktree.mkdir(parents=True)
        (crm_worktree / ".git").write_text("gitdir: fixture")
        os.utime(crm_worktree, (NOW - 864000, NOW - 864000))

        cms_path.write_text(json.dumps(dict(cms, previousImageTag="")))
        crm_path.write_text(json.dumps(dict(crm, previousImageId="", previousArtifactSha="")))
        without = self.lifecycle.plan()
        self.assertLessEqual(cms_ids | {crm_id}, {image["Id"] for image in without.remove_images})
        self.assertIn(crm_worktree, without.remove_worktrees)

        crm_path.write_text(json.dumps(dict(crm, previousImageId=crm_id, previousArtifactSha=sha(previous_crm))))
        for previous_tag in (sha(previous_cms)[:12], sha(previous_cms)):
            with self.subTest(previous_tag=previous_tag):
                cms_path.write_text(json.dumps(dict(cms, previousImageTag=previous_tag)))
                plan = self.lifecycle.plan()
                for image_id_ in cms_ids:
                    self.assertEqual(plan.keep[image_id_], ["production manifest " + cms_path.name + " predecessor"])
                crm_reason = "CRM production manifest " + crm_path.name
                self.assertEqual(plan.keep[crm_id], [crm_reason + " previousArtifactSha", crm_reason + " previousImageId"])
                self.assertTrue({sha(previous_cms), sha(previous_crm)} <= plan.protected_revisions)
                self.assertNotIn(crm_worktree, plan.remove_worktrees)
        self.assertEqual(self.cmd.changes, [])

    def test_branch_candidates_are_protected_even_without_containers(self):
        image = self.cmd.add_image("eth-cms-api", 8)
        self.assertIn(image["Id"], self.lifecycle.plan().keep)

    def test_new_or_failed_builds_have_minimum_age(self):
        item = self.cmd.find("eth-web-staging", 1)
        item["Created"] = dt.datetime.fromtimestamp(NOW - 60, dt.timezone.utc).isoformat()
        self.assertIn(item["Id"], self.lifecycle.plan().keep)

    def test_unmanaged_shared_and_untagged_images_are_preserved(self):
        self.cmd.find("eth-web-staging", 1)["RepoTags"].append("another-project:keep")
        self.cmd.find("eth-web-staging", 2)["RepoTags"] = []
        self.cmd.find("eth-web-staging", 3)["RepoDigests"] = ["another-project@sha256:123"]
        plan = self.lifecycle.plan()
        for number in (1, 2, 3):
            self.assertIn(self.cmd.find("eth-web-staging", number)["Id"], plan.keep)

    def test_dirty_ignored_and_locked_worktrees_are_preserved(self):
        root = self.paths.releases[0]
        self.cmd.dirty[root / sha(1)] = " M source.py\n"
        self.cmd.dirty[root / sha(2)] = "!! .env\n"
        self.cmd.worktree_extra[root / sha(3)] = "locked operator checkout\n"
        plan = self.lifecycle.plan()
        for number in (1, 2, 3):
            self.assertNotIn(root / sha(number), plan.remove_worktrees)

    def test_wrong_worktree_identity_is_preserved(self):
        path = self.paths.releases[0] / sha(1)
        self.cmd.worktree_heads[path] = sha(99)
        self.assertNotIn(path, self.lifecycle.plan().remove_worktrees)

    def test_unrelated_worktree_is_preserved(self):
        path = self.paths.releases[0] / "user-feature"
        path.mkdir()
        plan = self.lifecycle.plan()
        self.assertNotIn(path, plan.remove_worktrees)

    def test_symlinked_release_is_rejected_before_deletion(self):
        path = self.paths.releases[0] / sha(1)
        shutil.rmtree(path)
        path.symlink_to(self.paths.repo, target_is_directory=True)
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_invalid_or_symlinked_manifest_stops_all_cleanup(self):
        path = self.manifest(1)
        path.write_text("not JSON")
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()
        path.unlink()
        path.symlink_to(self.manifest(2))
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_missing_active_migration_stops_cleanup(self):
        del self.cmd.images[image_id("eth-cms-api-migrate" + sha(7))]
        with self.assertRaisesRegex(storage.Stop, "promotion artifact"):
            self.lifecycle.plan()

    def test_unhealthy_service_stops_cleanup(self):
        self.cmd.container_records[0]["State"]["Health"]["Status"] = "unhealthy"
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_inventory_failure_stops_cleanup(self):
        self.cmd.fail_inventory = True
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_last_success_marker_protects_prior_source(self):
        marker = self.paths.state / "web-staging" / "last-successful-sha"
        marker.parent.mkdir()
        marker.write_text(sha(1))
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-web-staging", 1)["Id"], plan.keep)
        self.assertNotIn(self.paths.releases[0] / sha(1), plan.remove_worktrees)

    def test_apply_only_removes_reviewed_tags_and_clean_managed_worktrees(self):
        plan = self.lifecycle.plan()
        keep = set(plan.keep)
        expected = {tag for image in plan.remove_images for tag in image["RepoTags"]}
        backups = self.paths.manifests.parent / "backup.dump"
        backups.write_bytes(b"database backup sentinel")
        self.lifecycle.apply(plan)
        self.assertTrue(keep <= self.cmd.images.keys())
        removed = {tag for args in self.cmd.changes if args[:3] == ["docker", "image", "rm"] for tag in args[3:]}
        self.assertEqual(removed, expected)
        self.assertFalse(any("--force" in args or "prune" in args or "volume" in args for args in self.cmd.changes))
        self.assertEqual(backups.read_bytes(), b"database backup sentinel")
        for source, destination, content in plan.archive_manifests:
            self.assertFalse(source.exists())
            self.assertEqual(destination.read_bytes(), content)

    def test_repeated_cleanup_is_safe(self):
        self.lifecycle.apply(self.lifecycle.plan())
        self.cmd.changes.clear()
        self.lifecycle.apply(self.lifecycle.plan())
        self.assertEqual(self.cmd.changes, [])

    def test_new_reference_between_plan_and_apply_aborts(self):
        plan = self.lifecycle.plan()
        image = plan.remove_images[0]
        self.cmd.container_records.append({"Id": "new-reference", "Image": image["Id"],
            "Config": {"Labels": {}}, "State": {"Running": False}})
        with self.assertRaisesRegex(storage.Stop, "inventory changed"):
            self.lifecycle.apply(plan)
        self.assertEqual(self.cmd.changes, [])

    def test_deletion_failure_is_reported(self):
        plan = self.lifecycle.plan()
        self.cmd.fail_remove = True
        with self.assertRaisesRegex(storage.Stop, "deletion failure"):
            self.lifecycle.apply(plan)

    def test_default_policy_is_dry_run(self):
        self.assertFalse(storage.read_policy(self.paths).enabled)
        self.assertEqual(storage.read_policy(self.paths).keep_previous, 2)

    def test_crm_is_optional_until_deployed_and_protected_afterward(self):
        image = self.cmd.find("eth-crm", 7)
        self.cmd.container_records.append({"Id": "crm", "Image": image["Id"],
            "Config": {"Labels": {"com.docker.compose.project": "eth-crm-staging", "com.docker.compose.service": "crm-staging"}},
            "State": {"Running": True, "Health": {"Status": "healthy"}}})
        self.assertIn(image["Id"], self.lifecycle.plan().keep)
        self.cmd.container_records[-1]["State"]["Health"]["Status"] = "unhealthy"
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()

    def test_crm_history_protects_rollback_and_expires_old_sources(self):
        root = self.paths.crm_releases[0]
        root.mkdir(parents=True)
        manifests = root.parent / "manifests"
        manifests.mkdir()
        for number in range(1, 8):
            path = manifests / ("20261201T0000%02dZ-%s.json" % (number, sha(number)))
            path.write_text(json.dumps({"sourceSha": sha(number), "artifactSourceSha": sha(number),
                "imageId": image_id("eth-crm" + sha(number)),
                "previousImageId": image_id("eth-crm" + sha(number-1)) if number > 1 else "",
                "previousArtifactSha": sha(number-1) if number > 1 else ""}))
            os.utime(path, (NOW-864000, NOW-864000))
            worktree = root / sha(number)
            worktree.mkdir()
            (worktree / ".git").write_text("gitdir: fixture")
            os.utime(worktree, (NOW-864000, NOW-864000))
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-crm", 4)["Id"], plan.keep)
        self.assertNotIn(root / sha(4), plan.remove_worktrees)
        self.assertIn(root / sha(1), plan.remove_worktrees)
        self.assertTrue(any(source.parent == manifests for source, _, _ in plan.archive_manifests))
        self.lifecycle.apply(plan)
        self.assertFalse((root / sha(1)).exists())
        self.assertTrue((root / sha(4)).exists())
        self.assertTrue((manifests / "archive").is_dir())
        self.assertIsNotNone(self.cmd.find("eth-crm", 4))

    def test_invalid_crm_manifest_stops_cleanup_before_mutation(self):
        manifests = self.paths.crm_releases[0].parent / "manifests"
        manifests.mkdir(parents=True)
        (manifests / "invalid.json").write_text(json.dumps({
            "sourceSha": sha(7), "artifactSourceSha": sha(7),
            "imageId": image_id("eth-crm" + sha(7)),
            "previousImageId": image_id("missing"), "previousArtifactSha": ""}))
        with self.assertRaises(storage.Stop):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def crm_manifest(self, scope, number, source=None, artifact=None, previous=None):
        root = next(p for p in self.paths.crm_releases if p.parent.name == scope)
        folder = root.parent / "manifests"
        folder.mkdir(parents=True, exist_ok=True)
        artifact = number if artifact is None else artifact
        previous = number - 1 if previous is None else previous
        path = folder / ("20261201T0000%02dZ-%s.json" % (number, sha(number)))
        path.write_text(json.dumps({"sourceSha": sha(number if source is None else source),
            "artifactSourceSha": sha(artifact), "imageId": image_id("eth-crm" + sha(artifact)),
            "previousImageId": image_id("eth-crm" + sha(previous)) if previous else "",
            "previousArtifactSha": sha(previous) if previous else ""}))
        os.utime(path, (NOW - 864000, NOW - 864000))
        return path

    def test_crm_scopes_do_not_expand_other_image_families_or_each_other(self):
        before = self.lifecycle.plan()
        non_crm = {key for key in before.keep if storage.managed_family(before.inventory[key]) != "eth-crm"}
        for scope in ("staging", "production"):
            for number in range(1, 8):
                self.crm_manifest(scope, number)
            plan = self.lifecycle.plan()
            self.assertEqual(non_crm, {key for key in plan.keep if storage.managed_family(plan.inventory[key]) != "eth-crm"})
            self.assertIn(self.cmd.find("eth-cms-api", 3)["Id"], {i["Id"] for i in plan.remove_images})
            self.assertIn(self.cmd.find("eth-crm", 3)["Id"], {i["Id"] for i in plan.remove_images})
        forward = self.lifecycle.plan()
        reversed_paths = replace(self.paths, crm_releases=tuple(reversed(self.paths.crm_releases)))
        backward = storage.Lifecycle(reversed_paths, self.policy, self.cmd, NOW).plan()
        self.assertEqual(forward.keep, backward.keep)
        self.assertEqual({i["Id"] for i in forward.remove_images}, {i["Id"] for i in backward.remove_images})
        self.assertEqual({str(p) for p, _, _ in forward.archive_manifests}, {str(p) for p, _, _ in backward.archive_manifests})
        self.assertEqual(self.cmd.changes, [])

    def test_retained_source_commit_does_not_pin_other_component_images(self):
        path = self.manifest(7)
        value = json.loads(path.read_text())
        value["sourceSha"] = sha(2)
        path.write_text(json.dumps(value))
        self.crm_manifest("production", 7, source=1, artifact=7, previous=6)
        plan = self.lifecycle.plan()
        candidates = {i["Id"] for i in plan.remove_images}
        self.assertIn(self.cmd.find("eth-web-web", 2)["Id"], candidates)
        self.assertIn(self.cmd.find("eth-cms-api", 1)["Id"], candidates)
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], candidates)
        self.assertTrue({sha(1), sha(2)} <= plan.protected_revisions)
        self.assertNotIn(self.paths.releases[0] / sha(1), plan.remove_worktrees)

    def test_explicit_promotion_reference_retains_old_artifact_per_component(self):
        for path in self.paths.manifests.glob("*.json"):
            path.unlink()
        path = self.manifest(1)
        value = json.loads(path.read_text())
        value["sourceSha"] = sha(8)  # main merge commit, distinct staging artifact
        path.write_text(json.dumps(value))
        self.crm_manifest("production", 1, source=8, artifact=2, previous=1)
        for number in (5, 6, 7):
            self.manifest(number)
            self.crm_manifest("production", number)
        plan = self.lifecycle.plan()
        for family in storage.CMS_FAMILIES:
            self.assertIn(self.cmd.find(family, 1)["Id"], plan.keep)
        self.assertIn(self.cmd.find("eth-crm", 2)["Id"], plan.keep)
        self.assertNotIn(path, [src for src, _, _ in plan.archive_manifests])

    def test_scoped_marker_does_not_seed_another_components_manifest(self):
        marker = self.paths.state / "web-staging/last-successful-sha"
        marker.parent.mkdir()
        marker.write_text(sha(1))
        old = self.crm_manifest("staging", 1, previous=0)
        for number in (5, 6, 7):
            self.crm_manifest("staging", number)
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-web-staging", 1)["Id"], plan.keep)
        self.assertIn(old, [src for src, _, _ in plan.archive_manifests])
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], {i["Id"] for i in plan.remove_images})

    def test_history_anchors_are_scoped_to_the_running_family(self):
        # Old CRM shares revision 4 with API, but must not anchor API history at 4.
        self.cmd.container_records.append({"Id": "old-crm", "Image": self.cmd.find("eth-crm", 4)["Id"],
            "Config": {"Labels": {}}, "State": {"Running": False}})
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-crm", 2)["Id"], plan.keep)
        self.assertIn(self.cmd.find("eth-cms-api", 2)["Id"], {i["Id"] for i in plan.remove_images})

    def test_partial_release_keeps_each_components_own_successful_marker(self):
        for scope, number in (("cms-staging", 7), ("web-staging", 7), ("crm-staging", 1)):
            marker = self.paths.state / scope / "last-successful-sha"
            marker.parent.mkdir()
            marker.write_text(sha(number))
        self.crm_manifest("staging", 1, source=1, artifact=2, previous=1)
        for number in (5, 6, 7):
            self.crm_manifest("staging", number)
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], plan.keep)
        self.assertIn(self.cmd.find("eth-crm", 2)["Id"], plan.keep)
        for family in storage.CMS_FAMILIES:
            self.assertIn(self.cmd.find(family, 7)["Id"], plan.keep)
        self.assertEqual(self.cmd.changes, [])

    def test_recent_crm_manifest_keeps_its_artifacts_only(self):
        old = self.crm_manifest("staging", 1, artifact=1, previous=0)
        os.utime(old, (NOW - 30, NOW - 30))
        for number in (5, 6, 7):
            self.crm_manifest("staging", number)
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], plan.keep)
        self.assertIn(self.cmd.find("eth-cms-api-migrate", 1)["Id"], {i["Id"] for i in plan.remove_images})
        self.assertNotIn(old, [src for src, _, _ in plan.archive_manifests])

    def recovery_package(self, component="crm", scope="staging", role="accepted", current=1, previous=2,
                         attempt="a" * 32, named=False):
        root = self.paths.state / "config-recovery"
        base = root / scope / component
        folder = base / attempt
        for path in (root, root / scope, base, folder):
            path.mkdir(mode=0o700, exist_ok=True)
        pointer = base / "current.json"
        pointer.write_text(json.dumps(dict(attempt=attempt, role=role)))
        pointer.chmod(0o600)
        services = {"crm": ["crm-" + scope], "cms": ["api", "cms"],
                    "web": ["web" if scope == "production" else "staging-web"]}[component]
        project = ("eth-web" if scope == "production" else "eth-web-staging") if component == "web" else "eth-" + component + "-" + scope
        family = {"api": "eth-cms-api", "cms": "eth-cms-web", "web": "eth-web-web",
                  "staging-web": "eth-web-staging", "crm-" + scope: "eth-crm"}
        for package_role, number in (("accepted", current), ("snapshot", previous)) if role == "accepted" else (("snapshot", current),):
            package = folder / package_role
            package.mkdir(mode=0o700)
            model = {"name": project, "services": {s: {"image": self.cmd.find(family[s], number)["Id"]} for s in services}, "networks": {}}
            if named and package_role == "accepted":
                assert (component, scope) == ("crm", "staging")
                model["services"]["crm-staging"]["container_name"] = "eth-staging-crm-1"
            path = package / "compose.json"
            path.write_text(json.dumps(model))
            path.chmod(0o600)
            metadata = {"version": 1, "scope": scope, "component": component, "project": project,
                "services": services, "attempt": attempt, "role": package_role, "status": "captured", "sourceSha": sha(7),
                "checksum": hashlib.sha256(path.read_bytes()).hexdigest(),
                "baseline": {s: {"image": model["services"][s]["image"], "revision": sha(number),
                    "container": "c" * 64, "config": "d" * 64, "networks": {}} for s in services}}
            path = package / "manifest.json"
            path.write_text(json.dumps(metadata))
            path.chmod(0o600)
        return base, folder

    def terminal_recovery(self, attempt="b" * 32, component="crm", scope="staging", status="accept",
                          bootstrap=False, current=False):
        base = self.paths.state / "config-recovery" / scope / component
        pointer = base / "current.json"
        old = pointer.read_bytes() if pointer.exists() else None
        role = "accepted" if status == "accept" else "snapshot"
        base, folder = self.recovery_package(component, scope, role=role, attempt=attempt)

        def write(path, value):
            path.write_text(json.dumps(value))
            path.chmod(0o600)

        if bootstrap:
            path = folder / "snapshot/compose.json"
            model = json.loads(path.read_bytes())
            model["services"] = {}
            write(path, model)
            path = folder / "snapshot/manifest.json"
            meta = json.loads(path.read_bytes())
            meta["baseline"] = {}
            meta["checksum"] = hashlib.sha256((folder / "snapshot/compose.json").read_bytes()).hexdigest()
            write(path, meta)
        package = "accepted" if status == "accept" else "snapshot"
        meta = json.loads((folder / package / "manifest.json").read_bytes())
        services = meta["services"]
        family = {"api": "eth-cms-api", "cms": "eth-cms-web", "web": "eth-web-web",
                  "staging-web": "eth-web-staging", "crm-" + scope: "eth-crm"}
        candidate = {"name": meta["project"], "services": {service: {
            "image": family[service] + ":" + meta["sourceSha"],
            "environment": {"SYNTHETIC_SECRET": "fixture-only-never-log"}}
            for service in services}, "networks": {}}
        db = {"POSTGRES_USER": "fixture", "POSTGRES_DB": "fixture_test", "POSTGRES_PASSWORD": "synthetic-only"}
        write(folder / "candidate.json", {"model": candidate, "db": db if component == "cms" else None})
        write(folder / "db-baseline.json", (None if bootstrap else "e" * 64) if component == "cms" else None)
        number = 1
        write(folder / "images.json", {service: self.cmd.find(family[service], number)["Id"] for service in services})
        write(folder / "result.json", {"status": status})
        # Include both optional templates actually written by recovery_prepare.
        write(folder / "local.json", candidate)
        write(folder / "bundle.json", candidate)
        if not current:
            if old is None:
                pointer.unlink()
                # Historical GC needs a distinct, valid current attempt.
                self.recovery_package(component, scope, current=7, previous=6)
            else:
                pointer.write_bytes(old)
        # Fixtures are old relative to this clock, including their ctime.
        self.lifecycle.now = max(NOW, time.time() + 9 * 86400)
        return base, folder

    def enable_snapshot_cleanup(self):
        self.lifecycle.policy = replace(self.policy, snapshot_cleanup_enabled=True)

    def test_snapshot_cleanup_deletes_terminal_history_and_is_idempotent(self):
        self.recovery_package()
        _, folder = self.terminal_recovery()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        self.assertEqual(set(plan.remove_snapshots), {("staging", "crm", "b" * 32)})
        self.assertTrue(folder.exists())
        self.lifecycle.report(plan, True)
        self.assertIn("REMOVE snapshot staging/crm/" + "b" * 32, self.output.getvalue())
        self.assertNotIn("fixture-only-never-log", self.output.getvalue())
        self.lifecycle.apply(plan)
        self.assertFalse(folder.exists())
        active = folder.parent / ("a" * 32)
        self.assertTrue((active / "snapshot/compose.json").exists())
        self.assertTrue((active / "accepted/compose.json").exists())
        self.assertEqual(self.lifecycle.plan().remove_snapshots, {})
        self.lifecycle.apply(self.lifecycle.plan())

    def test_snapshot_current_attempt_never_expires_in_all_scopes_and_components(self):
        self.enable_snapshot_cleanup()
        for scope in ("staging", "production"):
            for component in ("cms", "web", "crm"):
                for role in ("accepted", "snapshot"):
                    with self.subTest(scope=scope, component=component, role=role):
                        base = self.paths.state / "config-recovery" / scope / component
                        if base.exists():
                            shutil.rmtree(base)
                        _, folder = self.recovery_package(component, scope, role=role)
                        self.lifecycle.now = max(NOW, time.time() + 90 * 86400)
                        plan = self.lifecycle.plan()
                        self.assertNotIn((scope, component, "a" * 32), plan.remove_snapshots)
                        self.assertIn((scope, component, "a" * 32), plan.keep_snapshots)
                        self.assertTrue(folder.exists())

    def test_snapshot_terminal_layouts_across_scopes_and_components(self):
        self.enable_snapshot_cleanup()
        for scope in ("staging", "production"):
            for component in ("cms", "web", "crm"):
                for status, bootstrap in (("accept", False), ("accept", True), ("restored", False), ("cleaned", True)):
                    with self.subTest(scope=scope, component=component, status=status, bootstrap=bootstrap):
                        attempt = hashlib.md5((scope + component + status + str(bootstrap)).encode()).hexdigest()
                        _, folder = self.terminal_recovery(attempt, component, scope, status, bootstrap)
                        self.assertIn((scope, component, attempt), self.lifecycle.plan().remove_snapshots)
        plan = self.lifecycle.plan()
        self.assertEqual(len(plan.remove_snapshots), 24)
        self.lifecycle.apply(plan)
        self.assertEqual(self.lifecycle.plan().remove_snapshots, {})

    def test_snapshot_disabled_policy_and_explicit_apply_never_remove_history(self):
        _, folder = self.terminal_recovery()
        for enabled in (False, True):
            self.lifecycle.policy = replace(self.policy, enabled=enabled)
            plan = self.lifecycle.plan()
            self.assertFalse(plan.remove_snapshots)
            self.assertIn("disabled", plan.keep_snapshots["staging", "crm", "b" * 32])
            self.lifecycle.apply(plan)
            self.assertTrue(folder.exists())

    def test_snapshot_recent_file_and_backdated_mtime_retain_attempt(self):
        _, folder = self.terminal_recovery()
        self.enable_snapshot_cleanup()
        path = folder / "snapshot/compose.json"
        original = path.stat()
        os.utime(path, (self.lifecycle.now, self.lifecycle.now))
        self.assertFalse(self.lifecycle.plan().remove_snapshots)
        os.utime(path, ns=(original.st_atime_ns, original.st_mtime_ns))
        # Recent ctime alone must prevent cleanup even after resetting mtime.
        self.lifecycle.now = time.time() + 86400
        self.assertFalse(self.lifecycle.plan().remove_snapshots)

    def test_snapshot_capture_only_and_incomplete_attempts_are_kept(self):
        _, folder = self.terminal_recovery()
        (folder / "result.json").unlink()
        empty = folder.parent / ("c" * 32)
        empty.mkdir(mode=0o700)
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        self.assertFalse(plan.remove_snapshots)
        self.assertIn("capture-only", plan.keep_snapshots["staging", "crm", "b" * 32])
        self.assertIn("incomplete", plan.keep_snapshots["staging", "crm", "c" * 32])

    def test_snapshot_historical_images_may_be_missing_but_current_images_may_not(self):
        _, folder = self.terminal_recovery()
        self.cmd.images.pop(self.cmd.find("eth-crm", 1)["Id"])
        self.cmd.images.pop(self.cmd.find("eth-crm", 2)["Id"])
        self.enable_snapshot_cleanup()
        self.assertIn(("staging", "crm", "b" * 32), self.lifecycle.plan().remove_snapshots)
        pointer = folder.parent / "current.json"
        pointer.write_text(json.dumps({"attempt": folder.name, "role": "accepted"}))
        pointer.chmod(0o600)
        with self.assertRaisesRegex(storage.Stop, "image missing"):
            self.lifecycle.plan()
        self.assertTrue(folder.exists())

    def test_snapshot_candidate_drift_aborts_all_mutation(self):
        self.enable_snapshot_cleanup()
        for change in ("file", "pointer", "journal", "directory", "extra"):
            with self.subTest(change=change):
                _, folder = self.terminal_recovery(attempt=hashlib.md5(change.encode()).hexdigest())
                plan = self.lifecycle.plan()
                if change == "file":
                    path = folder / "candidate.json"
                    value = json.loads(path.read_bytes())
                    value["model"]["services"]["crm-staging"]["environment"]["SYNTHETIC_SECRET"] = "changed"
                    path.write_text(json.dumps(value))
                elif change == "pointer":
                    self.recovery_package(attempt="d" * 32)
                elif change == "journal":
                    (folder.parent / "in-flight.json").write_text('{}')
                elif change == "directory":
                    renamed = folder.with_name(folder.name + "-moved")
                    folder.rename(renamed)
                    shutil.copytree(renamed, folder)
                else:
                    (folder / "foreign.txt").write_text("do not delete")
                self.cmd.changes.clear()
                with self.assertRaises(storage.Stop):
                    self.lifecycle.apply(plan)
                self.assertEqual(self.cmd.changes, [])
                self.assertTrue(folder.exists())
                # Reset just the disposable recovery fixture between scenarios.
                shutil.rmtree(self.paths.state / "config-recovery")

    def test_snapshot_unsafe_history_is_kept_and_redacted(self):
        self.enable_snapshot_cleanup()
        for change in ("scope", "checksum", "mode", "hardlink", "symlink", "extra", "nested", "duplicate_json"):
            with self.subTest(change=change):
                _, folder = self.terminal_recovery()
                path = folder / "snapshot/compose.json"
                if change == "scope":
                    meta = folder / "snapshot/manifest.json"
                    value = json.loads(meta.read_bytes()); value["scope"] = "production"; meta.write_text(json.dumps(value))
                elif change == "checksum":
                    path.write_text('{}')
                elif change == "mode":
                    path.chmod(0o644)
                elif change == "hardlink":
                    os.link(path, folder / "foreign.txt")
                elif change == "symlink":
                    path.unlink(); path.symlink_to(self.paths.policy)
                elif change == "extra":
                    (folder / "fixture-only-never-log").write_text("do not delete")
                elif change == "nested":
                    (folder / "nested").mkdir()
                else:
                    (folder / "result.json").write_text('{"status":"accept","status":"restored"}')
                plan = self.lifecycle.plan()
                self.assertFalse(plan.remove_snapshots)
                self.lifecycle.report(plan, True)
                self.assertNotIn("fixture-only-never-log", self.output.getvalue())
                self.assertTrue(path.is_symlink() or path.exists())
                shutil.rmtree(self.paths.state / "config-recovery")

    def test_snapshot_deletion_failure_is_nonzero_and_does_not_touch_other_resources(self):
        _, folder = self.terminal_recovery()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        with mock.patch.object(storage.os, "unlink", side_effect=PermissionError("private sentinel")):
            with self.assertRaisesRegex(storage.Stop, "filesystem operation failed"):
                self.lifecycle.apply(plan)
        self.assertTrue(folder.exists())
        self.assertEqual(self.cmd.changes, [])
        self.assertNotIn("private sentinel", self.output.getvalue())

    def test_snapshot_symlink_replacement_during_delete_does_not_follow_outside_path(self):
        _, folder = self.terminal_recovery()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        external = self.paths.repo / "outside"
        external.mkdir(); (external / "compose.json").write_text("outside sentinel")
        original = storage.os.unlink
        changed = False

        def unlink(name, *, dir_fd=None):
            nonlocal changed
            if not changed:
                changed = True
                package = folder / "accepted"
                package.rename(folder / "accepted-moved")
                package.symlink_to(external, target_is_directory=True)
            return original(name, dir_fd=dir_fd)

        with mock.patch.object(storage.os, "unlink", side_effect=unlink):
            with self.assertRaisesRegex(storage.Stop, "path changed"):
                self.lifecycle.apply(plan)
        self.assertEqual((external / "compose.json").read_text(), "outside sentinel")
        self.assertEqual(self.cmd.changes, [])

    def test_snapshot_parent_replacement_after_validation_aborts(self):
        base, folder = self.terminal_recovery()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        original = self.lifecycle.delete_snapshot

        def remove(candidate, guard, remaining):
            base.rename(base.with_name("crm-moved"))
            shutil.copytree(base.with_name("crm-moved"), base)
            original(candidate, guard, remaining)

        with mock.patch.object(self.lifecycle, "delete_snapshot", side_effect=remove):
            with self.assertRaisesRegex(storage.Stop, "parents changed"):
                self.lifecycle.apply(plan)
        self.assertTrue(folder.exists())
        self.assertEqual(self.cmd.changes, [])

    def test_snapshot_cleanup_preserves_outside_sentinels_and_current_bytes(self):
        base, current = self.recovery_package()
        _, expired = self.terminal_recovery()
        sentinels = [self.paths.repo / "database.dump", self.paths.repo / "postgres-volume" / "data",
                     self.paths.state / "stack-staging" / "v2-fixture" / "common.sh",
                     self.paths.state / "credentials.env", self.paths.manifests / "backup.keep"]
        for path in sentinels:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("unrelated sentinel")
        before = {path: path.read_bytes() for path in sentinels}
        before.update({path: path.read_bytes() for path in current.rglob("*") if path.is_file()})
        before[base / "current.json"] = (base / "current.json").read_bytes()
        self.enable_snapshot_cleanup()
        self.lifecycle.apply(self.lifecycle.plan())
        self.assertFalse(expired.exists())
        for path, expected in before.items():
            self.assertEqual(path.read_bytes(), expected)

    def test_snapshot_policy_legacy_default_and_type_validation(self):
        real = storage.json_file
        self.paths.policy.write_text(json.dumps({"enabled": True}))
        # The public CLI remains root-only; only replace the ownership context
        # of this user's private policy fixture for the policy parser test.
        with mock.patch.object(storage, "json_file", side_effect=lambda path, **kwargs: real(path)):
            self.assertFalse(storage.read_policy(self.paths).snapshot_cleanup_enabled)
            self.paths.policy.write_text(json.dumps({"snapshot_cleanup_enabled": True}))
            self.assertTrue(storage.read_policy(self.paths).snapshot_cleanup_enabled)
            self.paths.policy.write_text(json.dumps({"snapshot_cleanup_enabled": 1}))
            with self.assertRaisesRegex(storage.Stop, "must be a boolean"):
                storage.read_policy(self.paths)

    def test_snapshot_dry_run_never_removes_enabled_candidates(self):
        _, folder = self.terminal_recovery()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        self.assertTrue(plan.remove_snapshots)
        policy = replace(self.lifecycle.policy, enabled=True)
        # CLI root check is mocked, while filesystem owner validation uses the
        # actual unprivileged fixture identity. No runtime paths are used.
        real_owner = storage.os.geteuid()
        with mock.patch.object(storage, "Paths", return_value=self.paths), \
             mock.patch.object(storage, "Commands", return_value=self.cmd), \
             mock.patch.object(storage, "read_policy", return_value=policy), \
             mock.patch.object(storage, "capacity", return_value=False), \
             mock.patch.object(storage.sys, "argv", ["storage-lifecycle.py", "--dry-run"]), \
             mock.patch.object(storage.time, "time", return_value=self.lifecycle.now):
            # The CLI privilege check alone is patched; use a one-call result
            # then the genuine identity for all private metadata operations.
            with mock.patch.object(storage.os, "geteuid", side_effect=itertools.chain([0], itertools.repeat(real_owner))):
                self.assertEqual(storage.main(), 0)
        self.assertTrue(folder.exists())
        self.assertEqual(self.cmd.changes, [])

    def test_snapshot_signature_tracks_state_and_does_not_alias_plan(self):
        self.terminal_recovery()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        expected = storage.signature(plan)
        plan.recovery_state["sentinel"] = "different"
        self.assertNotEqual(storage.signature(plan), expected)

    def test_snapshot_missing_current_pointer_retains_history_for_operator_review(self):
        base, folder = self.terminal_recovery()
        (base / "current.json").unlink()
        self.enable_snapshot_cleanup()
        plan = self.lifecycle.plan()
        self.assertFalse(plan.remove_snapshots)
        self.assertIn("no current pointer", plan.keep_snapshots["staging", "crm", folder.name])
        self.lifecycle.apply(plan)
        self.assertTrue((folder / "accepted/compose.json").exists())

    def test_snapshot_pointer_and_journal_change_after_precheck_abort_before_deletion(self):
        self.enable_snapshot_cleanup()
        for change in ("pointer", "journal", "active-file", "candidate-file"):
            with self.subTest(change=change):
                base, active = self.recovery_package()
                _, folder = self.terminal_recovery()
                plan = self.lifecycle.plan()
                original = self.lifecycle.delete_snapshot

                def remove(candidate, guard, remaining):
                    if change == "pointer":
                        path = base / "current.json"
                        path.write_text(json.dumps({"attempt": folder.name, "role": "accepted"}))
                    elif change == "journal":
                        (base / "in-flight.json").write_text('{}')
                    elif change == "active-file":
                        path = active / "accepted/compose.json"
                        value = json.loads(path.read_bytes())
                        value["services"]["crm-staging"]["environment"] = {"PRIVATE": "never-log"}
                        path.write_text(json.dumps(value))
                    else:
                        path = folder / "candidate.json"
                        value = json.loads(path.read_bytes())
                        value["model"]["services"]["crm-staging"]["environment"] = {"PRIVATE": "never-log"}
                        path.write_text(json.dumps(value))
                    original(candidate, guard, remaining)

                with mock.patch.object(self.lifecycle, "delete_snapshot", side_effect=remove):
                    with self.assertRaises(storage.Stop):
                        self.lifecycle.apply(plan)
                self.assertTrue((folder / "result.json").exists())
                self.assertTrue((folder / "accepted/compose.json").exists())
                self.assertTrue((folder / "snapshot/compose.json").exists())
                self.assertEqual(self.cmd.changes, [])
                shutil.rmtree(self.paths.state / "config-recovery")

    def test_current_recovery_pins_exact_images_and_predecessor_without_cross_family_fanout(self):
        base, folder = self.recovery_package(named=True)
        # Current explicit name and its legacy predecessor remain live references.
        # A missing local tag is valid when recovery uses the exact image ID.
        self.cmd.find("eth-crm", 1)["RepoTags"] = []
        plan = self.lifecycle.plan()
        self.assertIn(("staging", "crm", folder.name), plan.keep_snapshots)
        for number in (1, 2):
            self.assertIn(self.cmd.find("eth-crm", number)["Id"], plan.keep)
            self.assertIn(sha(number), plan.protected_revisions)
            self.assertIn(self.cmd.find("eth-cms-api", number)["Id"], {i["Id"] for i in plan.remove_images})
        self.assertEqual(self.cmd.changes, [])

    def test_recovery_cms_pins_pair_and_migration_and_restored_pointer(self):
        self.recovery_package(component="cms", scope="production", role="snapshot", current=1)
        plan = self.lifecycle.plan()
        for family in storage.CMS_FAMILIES:
            self.assertIn(self.cmd.find(family, 1)["Id"], plan.keep)
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], {i["Id"] for i in plan.remove_images})

    def test_recovery_web_is_scoped_to_the_referenced_environment(self):
        self.recovery_package(component="web", scope="production", current=1, previous=2)
        plan = self.lifecycle.plan()
        for number in (1, 2):
            self.assertIn(self.cmd.find("eth-web-web", number)["Id"], plan.keep)
            self.assertIn(self.cmd.find("eth-web-staging", number)["Id"], {i["Id"] for i in plan.remove_images})

    def test_new_recovery_reference_between_plan_and_apply_aborts(self):
        plan = self.lifecycle.plan()
        self.recovery_package()
        with self.assertRaisesRegex(storage.Stop, "inventory changed"):
            self.lifecycle.apply(plan)
        self.assertEqual(self.cmd.changes, [])

    def test_recovery_empty_bootstrap_snapshot_and_invalid_pointer(self):
        base, folder = self.recovery_package()
        model = folder / "snapshot/compose.json"
        value = json.loads(model.read_text())
        value["services"] = {}
        model.write_text(json.dumps(value))
        path = folder / "snapshot/manifest.json"
        meta = json.loads(path.read_text())
        meta["baseline"] = {}
        meta["checksum"] = hashlib.sha256(model.read_bytes()).hexdigest()
        path.write_text(json.dumps(meta))
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], self.lifecycle.plan().keep)
        (base / "current.json").write_text(json.dumps({"role": "accepted", "attempt": "../escape"}))
        with self.assertRaisesRegex(storage.Stop, "invalid configuration recovery pointer"):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_orphan_recovery_attempt_does_not_pin_images_forever(self):
        base, folder = self.recovery_package()
        (base / "current.json").unlink()
        plan = self.lifecycle.plan()
        self.assertIn(self.cmd.find("eth-crm", 1)["Id"], {i["Id"] for i in plan.remove_images})
        self.assertTrue((folder / "snapshot/compose.json").exists())  # No private state GC.

    def test_incomplete_recovery_stops_cleanup_before_any_mutation(self):
        base, _ = self.recovery_package()
        (base / "in-flight.json").write_text('{}')
        with self.assertRaisesRegex(storage.Stop, "swap incomplete"):
            self.lifecycle.apply(self.lifecycle.plan())
        self.assertEqual(self.cmd.changes, [])

    def test_invalid_recovery_metadata_stops_cleanup(self):
        base, folder = self.recovery_package()
        model = folder / "accepted/compose.json"
        original = model.read_bytes()
        model.write_text('{}')
        with self.assertRaisesRegex(storage.Stop, "checksum mismatch"):
            self.lifecycle.plan()
        model.write_bytes(original)
        model.chmod(0o644)
        with self.assertRaisesRegex(storage.Stop, "unsafe configuration recovery"):
            self.lifecycle.plan()
        model.chmod(0o600)
        os.link(model, folder / "hardlink")
        with self.assertRaisesRegex(storage.Stop, "unsafe configuration recovery"):
            self.lifecycle.plan()
        (folder / "hardlink").unlink()
        self.cmd.images.pop(self.cmd.find("eth-crm", 1)["Id"])
        with self.assertRaisesRegex(storage.Stop, "image missing"):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_recovery_symlink_and_scope_mismatch_stop_cleanup(self):
        base, folder = self.recovery_package()
        pointer = base / "current.json"
        original = pointer.read_bytes()
        pointer.unlink()
        pointer.symlink_to(folder / "accepted/manifest.json")
        with self.assertRaisesRegex(storage.Stop, "symlink"):
            self.lifecycle.plan()
        pointer.unlink()
        pointer.write_bytes(original)
        pointer.chmod(0o600)
        path = folder / "accepted/manifest.json"
        meta = json.loads(path.read_text())
        meta["scope"] = "production"
        path.write_text(json.dumps(meta))
        with self.assertRaisesRegex(storage.Stop, "identity mismatch"):
            self.lifecycle.plan()
        self.assertEqual(self.cmd.changes, [])

    def test_legacy_manifests_are_understood_without_rewriting_them(self):
        path = self.manifest(1)
        value = json.loads(path.read_text())
        del value["artifactSourceSha"]
        value["imageTag"] = sha(1)[:12]
        path.write_text(json.dumps(value))
        os.utime(path, (NOW - 864000, NOW - 864000))
        self.lifecycle.plan()
        self.assertNotIn("artifactSourceSha", json.loads(path.read_text()))

    def test_docker_nanosecond_timestamp_is_supported(self):
        item = self.cmd.find("eth-cms-api", 1)
        item["Created"] = "2026-11-28T12:01:02.123456789Z"
        self.assertGreater(storage.image_time(item), 0)

    def invoke_main(self, *args, policy=None):
        with mock.patch.object(storage, "Paths", return_value=self.paths), \
             mock.patch.object(storage, "Commands", return_value=self.cmd), \
             mock.patch.object(storage, "read_policy", return_value=policy or self.policy), \
             mock.patch.object(storage, "capacity", return_value=False), \
             mock.patch.object(storage.os, "geteuid", return_value=0), \
             mock.patch.object(storage.sys, "argv", ["storage-lifecycle.py", *args]), \
             mock.patch.object(storage.time, "time", return_value=NOW):
            return storage.main()

    def test_no_argument_entry_point_defaults_to_dry_run(self):
        self.assertEqual(self.invoke_main(), 0)
        self.assertEqual(self.cmd.changes, [])

    def test_force_dry_run_overrides_enabled_policy(self):
        self.assertEqual(self.invoke_main("--dry-run", policy=storage.Policy(enabled=True)), 0)
        self.assertEqual(self.cmd.changes, [])

    def test_explicit_apply_runs_under_managed_locks(self):
        original = self.cmd.run
        def locked_run(args):
            if args[:3] == ["docker", "image", "rm"]:
                for name in storage.LOCK_NAMES:
                    with (self.paths.locks / (name + ".lock")).open("a") as lock:
                        with self.assertRaises(BlockingIOError):
                            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return original(args)
        self.cmd.run = locked_run
        self.assertEqual(self.invoke_main("--apply"), 0)
        self.assertTrue(self.cmd.changes)

    def test_backup_starts_between_release_and_maintenance(self):
        finished = self.paths.state / "web-production" / "last-successful-sha"
        finished.parent.mkdir()
        with (self.paths.locks / "eth-release-deploy.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            finished.write_text(sha(7) + "\n")

        with contextlib.ExitStack() as backup:
            for name in ("eth-postgres-backup", *storage.LOCK_NAMES[:2]):
                lock = backup.enter_context((self.paths.locks / (name + ".lock")).open("a"))
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

            def finish_backup(_seconds):
                self.assertIn("waiting for maintenance locks", self.output.getvalue())
                inspect.assert_not_called()
                self.assertEqual(self.cmd.changes, [])
                backup.close()

            with mock.patch.object(storage.time, "sleep", side_effect=finish_backup) as sleep, \
                 mock.patch.object(self.cmd, "inspect", wraps=self.cmd.inspect) as inspect:
                self.assertEqual(self.invoke_main(policy=storage.Policy(enabled=True)), 0)
            sleep.assert_called_once_with(1)
            inspect.assert_called()
        self.assertIn("acquired maintenance locks; continuing", self.output.getvalue())
        self.assertTrue(self.cmd.changes)
        self.assertEqual(finished.read_text(), sha(7) + "\n")

    def test_busy_deploy_lock_times_out_before_inventory_and_deletion(self):
        with (self.paths.locks / "eth-release-deploy.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with mock.patch.object(storage, "LOCK_WAIT_SECONDS", 2), \
                 mock.patch.object(storage.time, "monotonic", side_effect=[0, 0, 1, 1, 2]), \
                 mock.patch.object(storage.time, "sleep") as sleep, \
                 mock.patch.object(self.cmd, "inspect") as inspect:
                with self.assertRaisesRegex(storage.Stop, "maintenance lock timeout after 2s"):
                    self.invoke_main("--apply")
            self.assertEqual(sleep.call_args_list, [mock.call(1), mock.call(1)])
            inspect.assert_not_called()
        self.assertEqual(self.cmd.changes, [])

    def test_retry_does_not_hold_global_lock_when_legacy_lock_is_busy(self):
        with (self.paths.locks / "eth-cms-production-deploy.lock").open("a") as legacy:
            fcntl.flock(legacy, fcntl.LOCK_EX | fcntl.LOCK_NB)

            def release_legacy(_seconds):
                with (self.paths.locks / "eth-release-deploy.lock").open("a") as global_lock:
                    fcntl.flock(global_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                legacy.close()

            with mock.patch.object(storage.time, "sleep", side_effect=release_legacy) as sleep:
                self.assertEqual(self.invoke_main(), 0)
            sleep.assert_called_once_with(1)

    def test_invalid_lock_path_is_not_retried(self):
        (self.paths.locks / "eth-release-deploy.lock").symlink_to(self.paths.repo)
        with mock.patch.object(storage.time, "sleep") as sleep:
            with self.assertRaisesRegex(storage.Stop, "symlink in managed path"):
                self.invoke_main("--apply")
        sleep.assert_not_called()

    def test_main_does_not_retry_invalid_metadata_or_cleanup_failure(self):
        with mock.patch.object(storage.time, "sleep") as sleep:
            self.manifest(1).write_text("not JSON")
            with self.assertRaises(storage.Stop):
                self.invoke_main("--apply")
            self.assertEqual(self.cmd.changes, [])
            self.manifest(1)
            self.cmd.fail_remove = True
            with self.assertRaisesRegex(storage.Stop, "deletion failure"):
                self.invoke_main("--apply")
        sleep.assert_not_called()

    def test_capacity_warning_becomes_failure_exit_code(self):
        with mock.patch.object(storage, "Paths", return_value=self.paths), \
             mock.patch.object(storage, "Commands", return_value=self.cmd), \
             mock.patch.object(storage, "read_policy", return_value=self.policy), \
             mock.patch.object(storage, "capacity", return_value=True), \
             mock.patch.object(storage.os, "geteuid", return_value=0), \
             mock.patch.object(storage.sys, "argv", ["storage-lifecycle.py"]), \
             mock.patch.object(storage.time, "time", return_value=NOW):
            self.assertEqual(storage.main(), 2)
        self.assertEqual(self.cmd.changes, [])

    def test_capacity_checks_both_disk_and_inodes(self):
        class CapacityCommands:
            def run(inner, args):
                return str(self.paths.repo)
        for free, inodes, expected in ((30 * 1024**3, 900000, False),
                                       (19 * 1024**3, 900000, True),
                                       (30 * 1024**3, 400000, True)):
            with mock.patch.object(storage.shutil, "disk_usage", return_value=mock.Mock(free=free)), \
                 mock.patch.object(storage.os, "statvfs", return_value=mock.Mock(f_favail=inodes)):
                self.assertEqual(storage.capacity(self.paths, CapacityCommands(), self.policy), expected)

    @unittest.skipUnless(shutil.which("git"), "Git unavailable in this sandbox")
    def test_real_git_worktree_status_and_removal(self):
        def git(repo, *args):
            result = subprocess.run(["git", "-C", str(repo), *args], text=True, capture_output=True)
            if result.returncode:
                raise storage.Stop("fixture Git failed: " + result.stderr)
            return result.stdout
        for root in self.paths.releases:
            for path in root.iterdir():
                shutil.rmtree(path)
        git(self.paths.repo, "init", "--quiet")
        git(self.paths.repo, "config", "user.email", "fixture@example.test")
        git(self.paths.repo, "config", "user.name", "Fixture")
        (self.paths.repo / ".gitignore").write_text(".env\n")
        git(self.paths.repo, "add", ".gitignore")
        git(self.paths.repo, "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "fixture")
        commit = git(self.paths.repo, "rev-parse", "HEAD").strip()
        path = self.paths.releases[0] / commit
        git(self.paths.repo, "worktree", "add", "--detach", str(path), commit)
        os.utime(path, (NOW - 864000, NOW - 864000))
        self.cmd.git = git
        plan = storage.Plan()
        self.lifecycle.worktrees(plan, NOW - 86400)
        self.assertEqual(plan.remove_worktrees, [path])
        (path / ".env").write_text("fixture-only")
        plan = storage.Plan()
        self.lifecycle.worktrees(plan, NOW - 86400)
        self.assertEqual(plan.remove_worktrees, [])
        (path / ".env").unlink()
        git(self.paths.repo, "worktree", "remove", str(path))
        self.assertFalse(path.exists())


if __name__ == "__main__":
    unittest.main()
