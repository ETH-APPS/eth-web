"""Retention acceptance tests: fake Docker + disposable release metadata.

No Docker socket, VM, root privileges, or network are used by this suite.
"""
import copy
import contextlib
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import io
import os
from pathlib import Path
import shutil
import sys
import subprocess
import tempfile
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
            crm_releases=tuple(base / ("crm-" + scope) / "releases" for scope in ("staging", "production")),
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
                    self.assertEqual(plan.keep[image_id_], ["previous image in retained manifest"])
                self.assertEqual(plan.keep[crm_id], ["retained CRM manifest image", "retained CRM manifest source"])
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
