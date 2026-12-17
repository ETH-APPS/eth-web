#!/usr/bin/env python3
"""Conservative ETH release retention. No dependencies outside the Python stdlib.

The CLI has fixed VM paths. Tests inject a separate filesystem and command runner;
neither paths nor executable names can be supplied by the GitHub runner.
"""
from __future__ import annotations

import argparse
from contextlib import ExitStack, contextmanager
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import time
from dataclasses import dataclass, field

SHA = re.compile(r"[0-9a-f]{40}")
IMAGE_ID = re.compile(r"sha256:[0-9a-f]{64}")
FAMILIES = ("eth-cms-api", "eth-cms-api-migrate", "eth-cms-web",
            "eth-web-web", "eth-web-staging", "eth-crm")
LOCK_NAMES = ("eth-release-deploy", "eth-cms-production-deploy",
              "eth-cms-staging-deploy", "eth-web-deploy", "eth-web-staging-deploy",
              "eth-crm-staging-deploy", "eth-crm-production-deploy", "eth-crm-staging-promotion")
LOCK_WAIT_SECONDS = 600
SCOPES = ("cms-production", "cms-staging", "web-production", "web-staging", "crm-production", "crm-staging")
ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
       "HOME": "/root", "LC_ALL": "C"}


class Stop(RuntimeError):
    pass


@dataclass(frozen=True)
class Paths:
    repo: Path = Path("/opt/eth-web")
    state: Path = Path("/var/lib/eth-release")
    manifests: Path = Path("/var/lib/eth-cms-deploy/production/manifests")
    releases: tuple = (Path("/var/lib/eth-cms-deploy/staging/releases"),
                       Path("/var/lib/eth-cms-deploy/production/releases"),
                       Path("/var/lib/eth-web-deploy/releases"),
                       Path("/var/lib/eth-web-staging-deploy/releases"))
    crm_releases: tuple = (Path("/var/lib/eth-crm-deploy/staging/releases"),
                           Path("/var/lib/eth-crm-deploy/production/releases"))
    policy: Path = Path("/etc/eth-release/storage-policy.json")
    locks: Path = Path("/run/lock")
    runner: Path = Path("/opt/actions-runner")


@dataclass(frozen=True)
class Policy:
    enabled: bool = False
    keep_previous: int = 2
    min_age_hours: int = 24
    min_free_gib: int = 20
    min_free_inodes: int = 500000


class Commands:
    def run(self, args):
        result = subprocess.run(args, env=ENV, text=True, capture_output=True)
        if result.returncode:
            # Do not forward stdout/stderr: inspect/config can contain secrets.
            raise Stop("command failed (%s): %s" % (result.returncode, args[0]))
        return result.stdout

    def git(self, repo, *args):
        return self.run(["runuser", "-u", "ethapps", "--", "env", "-i",
                         "HOME=/home/ethapps", "PATH=/usr/bin:/bin", "LC_ALL=C",
                         "git", "-C", str(repo), *args])

    def inspect(self, kind, ids):
        records = []
        for start in range(0, len(ids), 40):
            args = ["docker", "image", "inspect"] if kind == "images" else ["docker", "inspect"]
            data = json.loads(self.run(args + ids[start:start + 40]))
            if not isinstance(data, list) or len(data) != len(ids[start:start + 40]):
                raise Stop("incomplete Docker inventory")
            records.extend(data)
        return records


def plain_path(path):
    """Reject symlinked components, including ancestors, for managed state."""
    if not path.is_absolute() or any(part == ".." for part in path.parts):
        raise Stop("unsafe managed path: %s" % path)
    for component in [*reversed(path.parents), path]:
        if component.is_symlink():
            raise Stop("symlink in managed path: %s" % path)


def json_file(path, require_root=False):
    plain_path(path)
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > 1024 * 1024:
        raise Stop("unsafe metadata file: %s" % path)
    if require_root and (info.st_uid != 0 or info.st_mode & 0o022):
        raise Stop("metadata must be root-owned and not writable by others: %s" % path)
    try:
        value = json.loads(path.read_text())
    except (ValueError, UnicodeError) as error:
        raise Stop("invalid metadata: %s" % path) from error
    if not isinstance(value, dict):
        raise Stop("metadata must be an object: %s" % path)
    return value


def read_policy(paths):
    plain_path(paths.policy)
    if not paths.policy.exists():
        return Policy()
    data = json_file(paths.policy, require_root=True)
    defaults = Policy().__dict__
    if set(data) - set(defaults):
        raise Stop("unknown storage policy setting")
    values = {**defaults, **data}
    if type(values["enabled"]) is not bool:
        raise Stop("enabled must be a boolean")
    bounds = {"keep_previous": (2, 20), "min_age_hours": (1, 8760),
              "min_free_gib": (20, 100000), "min_free_inodes": (500000, 10**12)}
    for key, (low, high) in bounds.items():
        if type(values[key]) is not int or not low <= values[key] <= high:
            raise Stop("invalid policy value: %s" % key)
    return Policy(**values)


def revision(image):
    return (image.get("Config", {}).get("Labels") or {}).get("org.opencontainers.image.revision", "")


def managed_family(image):
    tags = image.get("RepoTags") or []
    rev = revision(image)
    if not tags or not SHA.fullmatch(rev):
        return None
    if any(digest.split("@", 1)[0] not in FAMILIES for digest in image.get("RepoDigests") or []):
        return None
    families = set()
    for tag in tags:
        family, sep, suffix = tag.rpartition(":")
        if not sep or family not in FAMILIES or not re.fullmatch(r"[0-9a-f]{12,40}", suffix) or not rev.startswith(suffix):
            return None  # Includes images also tagged by another project.
        families.add(family)
    return next(iter(families)) if len(families) == 1 else None


def image_time(image):
    # Docker timestamps can have nanoseconds; Python accepts microseconds.
    timestamp = re.sub(r"\.(\d+)", lambda match: "." + (match[1] + "000000")[:6], image["Created"])
    return dt.datetime.fromisoformat(timestamp.replace("Z", "+00:00")).timestamp()


@dataclass
class Plan:
    keep: dict = field(default_factory=dict)
    remove_images: list = field(default_factory=list)
    remove_worktrees: list = field(default_factory=list)
    archive_manifests: list = field(default_factory=list)
    notes: list = field(default_factory=list)
    inventory: dict = field(default_factory=dict)
    protected_revisions: set = field(default_factory=set)


class Lifecycle:
    def __init__(self, paths, policy, commands, now=None):
        self.paths, self.policy, self.cmd = paths, policy, commands
        self.now = time.time() if now is None else now

    def containers(self):
        ids = self.cmd.run(["docker", "ps", "--all", "--quiet", "--no-trunc"]).split()
        return self.cmd.inspect("containers", ids)

    def services(self, containers):
        active = {}
        required = {("eth-web", "web"),
                    ("eth-web-staging", "staging-web"),
                    ("eth-web-named-tunnel", "cloudflared")}
        required.update(("eth-cms-" + scope, service)
                        for scope in ("staging", "production") for service in ("api", "cms", "postgres"))
        # CRM is optional until provisioned. Once present it must be healthy.
        for scope in ("staging", "production"):
            key = ("eth-crm-" + scope, "crm-" + scope)
            if any(((item.get("Config", {}).get("Labels") or {}).get("com.docker.compose.project"),
                    (item.get("Config", {}).get("Labels") or {}).get("com.docker.compose.service")) == key for item in containers):
                required.add(key)
        for item in containers:
            labels = item.get("Config", {}).get("Labels") or {}
            key = (labels.get("com.docker.compose.project"), labels.get("com.docker.compose.service"))
            if key not in required:
                continue
            state = item["State"]
            if not state.get("Running"):
                raise Stop("required service is stopped: %s/%s" % key)
            if key[1] != "cloudflared" and state.get("Health", {}).get("Status") != "healthy":
                raise Stop("required service is unhealthy: %s/%s" % key)
            if key in active:
                raise Stop("duplicate required service")
            active[key] = item
        if set(active) != required:
            raise Stop("required services missing; cleanup stopped")
        return active

    def plan(self):
        plan = Plan()
        containers = self.containers()
        services = self.services(containers)
        ids = sorted(set(self.cmd.run(["docker", "image", "ls", "--all", "--quiet", "--no-trunc"]).split()))
        images = self.cmd.inspect("images", ids)
        by_id = {item["Id"]: item for item in images}
        if len(by_id) != len(ids) or any(not IMAGE_ID.fullmatch(key) for key in by_id):
            raise Stop("invalid image inventory")
        plan.inventory = by_id
        protected = set()
        reasons = {}

        def protect(image_id, reason):
            if image_id not in by_id:
                raise Stop("referenced image is missing: %s" % image_id)
            protected.add(image_id)
            reasons.setdefault(image_id, set()).add(reason)

        def protect_sha(sha, reason):
            if not SHA.fullmatch(sha):
                raise Stop("invalid protected source revision")
            plan.protected_revisions.add(sha)
            for image in images:
                if revision(image) == sha:
                    protect(image["Id"], reason)

        for item in containers:  # Protect stopped containers and other projects too.
            protect(item["Image"], "referenced by container")
            rev = revision(by_id[item["Image"]])
            if SHA.fullmatch(rev):
                protect_sha(rev, "container release and sibling artifacts")

        for scope in ("staging", "production"):
            api = by_id[services[("eth-cms-" + scope, "api")]["Image"]]
            cms = by_id[services[("eth-cms-" + scope, "cms")]["Image"]]
            rev = revision(api)
            if managed_family(api) != "eth-cms-api" or managed_family(cms) != "eth-cms-web" or revision(cms) != rev:
                raise Stop("CMS/API release identity mismatch")
            siblings = {managed_family(image) for image in images if revision(image) == rev}
            if not {"eth-cms-api", "eth-cms-web", "eth-cms-api-migrate"} <= siblings:
                raise Stop("active CMS release is missing a promotion artifact")

        for branch in ("main", "staging"):
            sha = self.cmd.git(self.paths.repo, "rev-parse", "--verify", "refs/remotes/origin/%s^{commit}" % branch).strip()
            protect_sha(sha, "branch candidate " + branch)
        for scope in SCOPES:
            marker = self.paths.state / scope / "last-successful-sha"
            plain_path(marker)
            if marker.exists():
                protect_sha(marker.read_text().strip(), "last successful " + scope)

        self.manifests(plan, protect, protect_sha, images)
        self.crm_manifests(plan, protect, protect_sha)
        cutoff = self.now - self.policy.min_age_hours * 3600
        for family in FAMILIES:
            candidates = sorted((image for image in images if managed_family(image) == family), key=image_time, reverse=True)
            # Retain at least N older images for every running family. Also keep
            # the newest N+1 as a conservative fallback for pre-history web releases.
            retain = {image["Id"] for image in candidates[:self.policy.keep_previous + 1]}
            active_revisions = {revision(by_id[item["Image"]]) for item in containers}
            anchors = [image for image in candidates if revision(image) in active_revisions]
            for anchor in anchors:
                older = [image for image in candidates if image_time(image) < image_time(anchor)]
                retain.update(image["Id"] for image in older[:self.policy.keep_previous])
            for image_id in retain:
                protect(image_id, "retained image history")

        for image in images:
            image_id = image["Id"]
            family = managed_family(image)
            if image_id in protected:
                plan.keep[image_id] = sorted(reasons[image_id])
            elif not family:
                plan.keep[image_id] = ["unmanaged, untagged, or unverifiable image"]
            elif image_time(image) > cutoff:
                plan.keep[image_id] = ["younger than minimum age"]
            else:
                plan.remove_images.append(image)
            if image_id in plan.keep and SHA.fullmatch(revision(image)):
                plan.protected_revisions.add(revision(image))
        self.worktrees(plan, cutoff)
        return plan

    def manifests(self, plan, protect, protect_sha, images):
        root = self.paths.manifests
        plain_path(root)
        if not root.is_dir():
            raise Stop("production manifest directory missing")
        records = []
        for path in sorted(root.glob("*.json"), reverse=True):
            value = json_file(path)
            # Before merge-commit promotion was introduced, artifact/source SHA
            # were identical and manifests only recorded sourceSha + imageTag.
            if "artifactSourceSha" not in value:
                legacy_tag = value.get("imageTag", "")
                legacy_source = value.get("sourceSha", "")
                if not re.fullmatch(r"[0-9a-f]{12,40}", legacy_tag) or not legacy_source.startswith(legacy_tag):
                    raise Stop("unverifiable legacy production manifest")
                value["artifactSourceSha"] = legacy_source
            for field_name in ("sourceSha", "artifactSourceSha"):
                if not SHA.fullmatch(value.get(field_name, "")):
                    raise Stop("invalid production manifest revision: %s" % path.name)
            for key in ("apiImageId", "migrationImageId", "cmsImageId"):
                if not IMAGE_ID.fullmatch(value.get(key, "")):
                    raise Stop("invalid production manifest image identity: %s" % path.name)
            old_tag = value.get("previousImageTag", "")
            if old_tag and not re.fullmatch(r"[0-9a-f]{12,40}", old_tag):
                raise Stop("invalid previous image tag")
            records.append((path, value))
        if not records:
            raise Stop("no production manifests; cannot establish rollback retention")
        retained = []
        for _, record in records:
            if record["artifactSourceSha"] not in retained:
                retained.append(record["artifactSourceSha"])
        retained = set(retained[:self.policy.keep_previous + 1])
        cutoff = self.now - self.policy.min_age_hours * 3600
        initial_protected = set(plan.protected_revisions)
        for path, record in records:
            keep = record["artifactSourceSha"] in retained or path.stat().st_mtime > cutoff
            keep |= record["sourceSha"] in initial_protected or record["artifactSourceSha"] in initial_protected
            if not keep:
                destination = root / "archive" / path.name
                plain_path(destination)
                if destination.exists():
                    raise Stop("manifest archive destination already exists")
                plan.archive_manifests.append((path, destination, path.read_bytes()))
                continue
            protect_sha(record["sourceSha"], "retained production manifest source")
            protect_sha(record["artifactSourceSha"], "retained production manifest artifacts")
            for key in ("apiImageId", "migrationImageId", "cmsImageId"):
                if record[key] in plan.inventory:
                    protect(record[key], "retained production manifest image")
                else:
                    plan.notes.append("historical rollback image already unavailable: %s" % record[key])
            old_tag = record.get("previousImageTag", "")
            # A full SHA also identifies the previous revision when a verified
            # exact-ID baseline has no release tags left on API/CMS.
            if SHA.fullmatch(old_tag):
                protect_sha(old_tag, "previous image in retained manifest")
            if old_tag:
                for image in images:
                    if any(tag == family + ":" + old_tag for family in FAMILIES[:3] for tag in image.get("RepoTags") or []):
                        protect_sha(revision(image), "previous image in retained manifest")

    def crm_manifests(self, plan, protect, protect_sha):
        for releases in self.paths.crm_releases:
            root = releases.parent / "manifests"
            plain_path(root)
            if not root.exists():
                continue
            records = []
            for path in sorted(root.glob("*.json"), reverse=True):
                value = json_file(path)
                for key in ("sourceSha", "artifactSourceSha"):
                    if not SHA.fullmatch(value.get(key, "")):
                        raise Stop("invalid CRM manifest revision")
                if not IMAGE_ID.fullmatch(value.get("imageId", "")):
                    raise Stop("invalid CRM manifest image")
                previous_id = value.get("previousImageId", "")
                previous_sha = value.get("previousArtifactSha", "")
                if bool(previous_id) != bool(previous_sha) or (previous_id and
                    (not IMAGE_ID.fullmatch(previous_id) or not SHA.fullmatch(previous_sha))):
                    raise Stop("invalid CRM rollback identity")
                records.append((path, value))
            distinct = list(dict.fromkeys(value["artifactSourceSha"] for _, value in records))
            retained = set(distinct[:self.policy.keep_previous + 1])
            initial = set(plan.protected_revisions)
            for path, value in records:
                if (value["artifactSourceSha"] not in retained and value["sourceSha"] not in initial
                    and value["artifactSourceSha"] not in initial
                    and path.stat().st_mtime <= self.now - self.policy.min_age_hours * 3600):
                    destination = root / "archive" / path.name
                    plain_path(destination)
                    if destination.exists():
                        raise Stop("CRM manifest archive destination exists")
                    plan.archive_manifests.append((path, destination, path.read_bytes()))
                    continue
                for key in ("sourceSha", "artifactSourceSha", "previousArtifactSha"):
                    if value.get(key):
                        protect_sha(value[key], "retained CRM manifest source")
                for key in ("imageId", "previousImageId"):
                    if value.get(key) in plan.inventory:
                        protect(value[key], "retained CRM manifest image")
                    elif value.get(key):
                        plan.notes.append("historical CRM rollback image already unavailable: %s" % value[key])

    def worktrees(self, plan, cutoff):
        roots = (*self.paths.releases, *self.paths.crm_releases)
        for root in roots:
            plain_path(root)
        output = self.cmd.git(self.paths.repo, "worktree", "list", "--porcelain")
        for block in output.strip().split("\n\n"):
            lines = block.strip().splitlines()
            if not lines or not lines[0].startswith("worktree "):
                raise Stop("invalid worktree inventory")
            path = Path(lines[0][9:])
            if path.parent not in roots or not SHA.fullmatch(path.name):
                continue
            plain_path(path)
            head = next((line[5:] for line in lines if line.startswith("HEAD ")), "")
            if head != path.name or "detached" not in lines or any(line.startswith(("locked", "prunable")) for line in lines):
                plan.notes.append("KEEP worktree %s: identity/lock requires operator review" % path)
                continue
            if head in plan.protected_revisions or path.stat().st_mtime > cutoff:
                continue
            plain_path(path / ".git")
            if not (path / ".git").is_file():
                raise Stop("invalid managed worktree")
            if self.cmd.git(path, "status", "--porcelain", "--untracked-files=all", "--ignored"):
                plan.notes.append("KEEP worktree %s: local or ignored files" % path)
                continue
            plan.remove_worktrees.append(path)

    def report(self, plan, apply):
        print("[eth-storage] mode=%s keep_previous=%s min_age_hours=%s" %
              ("APPLY" if apply else "DRY-RUN", self.policy.keep_previous, self.policy.min_age_hours))
        for image_id, reasons in sorted(plan.keep.items()):
            print("KEEP %s | %s" % (", ".join(plan.inventory[image_id].get("RepoTags") or [image_id]), "; ".join(reasons)))
        for image in plan.remove_images:
            print("REMOVE image %s | expired managed release" % ", ".join(image["RepoTags"]))
        for path in plan.remove_worktrees:
            print("REMOVE worktree %s | expired clean managed release" % path)
        for path, _, _ in plan.archive_manifests:
            print("ARCHIVE manifest %s | audit only, outside rollback retention" % path.name)
        for note in plan.notes:
            print("NOTICE " + note)
        print("[eth-storage] candidates: images=%s worktrees=%s manifests=%s" %
              (len(plan.remove_images), len(plan.remove_worktrees), len(plan.archive_manifests)))

    def apply(self, plan):
        # Re-plan under the same locks. Any unexpected drift aborts before mutation.
        current = self.plan()
        if signature(current) != signature(plan):
            raise Stop("inventory changed since planning; no cleanup performed")
        for source, destination, expected in plan.archive_manifests:
            plain_path(source)
            plain_path(destination)
            if source.read_bytes() != expected:
                raise Stop("manifest changed before archive")
            if destination.exists():
                raise Stop("manifest archive destination appeared during cleanup")
            destination.parent.mkdir(mode=0o750, exist_ok=True)
            source.rename(destination)
        for image in plan.remove_images:
            used = {item["Image"] for item in self.containers()}
            if image["Id"] in used:
                raise Stop("candidate image gained a container reference")
            fresh = self.cmd.inspect("images", [image["Id"]])[0]
            if fresh["Id"] != image["Id"] or set(fresh.get("RepoTags") or []) != set(image["RepoTags"]):
                raise Stop("candidate image tags changed")
            # Exact reviewed tags only. Never force, prune images, or touch volumes.
            self.cmd.run(["docker", "image", "rm", *image["RepoTags"]])
            print("DELETED image " + ", ".join(image["RepoTags"]))
        for path in plan.remove_worktrees:
            plain_path(path)
            plain_path(path / ".git")
            if self.cmd.git(path, "rev-parse", "HEAD").strip() != path.name:
                raise Stop("worktree identity changed before removal")
            if self.cmd.git(path, "status", "--porcelain", "--untracked-files=all", "--ignored"):
                raise Stop("worktree gained local changes")
            self.cmd.git(self.paths.repo, "worktree", "remove", str(path))
            print("DELETED worktree " + str(path))


def signature(plan):
    return (sorted(plan.keep), sorted((item["Id"], tuple(sorted(item["RepoTags"]))) for item in plan.remove_images),
            tuple(plan.remove_worktrees), tuple((str(src), content) for src, _, content in plan.archive_manifests))


def capacity(paths, commands, policy):
    docker_root = Path(commands.run(["docker", "info", "--format", "{{.DockerRootDir}}"]).strip())
    if not docker_root.is_absolute() or not docker_root.is_dir():
        raise Stop("Docker data directory unavailable")
    low = False
    crm_roots = tuple(root for root in paths.crm_releases if root.exists())
    for path in dict.fromkeys((paths.runner, docker_root, paths.repo, *paths.releases, *crm_roots)):
        if not path.is_dir():
            raise Stop("capacity path unavailable: %s" % path)
        usage = shutil.disk_usage(path)
        free_inodes = os.statvfs(path).f_favail
        enough = usage.free >= policy.min_free_gib * 1024**3 and free_inodes >= policy.min_free_inodes
        low |= not enough
        print("%s capacity path=%s free_gib=%.2f free_inodes=%s" %
              ("OK" if enough else "WARNING", path, usage.free / 1024**3, free_inodes))
    return low


@contextmanager
def maintenance_locks(paths):
    deadline = time.monotonic() + LOCK_WAIT_SECONDS
    busy = None
    while busy is None or time.monotonic() < deadline:
        with ExitStack() as locks:
            for name in LOCK_NAMES:
                lock_path = paths.locks / (name + ".lock")
                plain_path(lock_path)
                descriptor = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
                locks.callback(os.close, descriptor)
                try:
                    fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    break
            else:
                if busy is not None:
                    print("[eth-storage] acquired maintenance locks; continuing", flush=True)
                yield
                return
        # Release partial acquisitions so backup and release can run while we wait.
        if busy is None:
            print(f"[eth-storage] waiting for maintenance locks (up to {LOCK_WAIT_SECONDS}s; busy: {name})",
                  flush=True)
        busy = name
        remaining = deadline - time.monotonic()
        if remaining > 0:
            time.sleep(min(1, remaining))
    raise Stop(f"maintenance lock timeout after {LOCK_WAIT_SECONDS}s (busy: {busy})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--dry-run", action="store_true")
    modes.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise Stop("run as root; dry-run also needs root-readable release metadata")
    paths = Paths()
    policy = read_policy(paths)
    apply = args.apply or (policy.enabled and not args.dry_run)
    with maintenance_locks(paths):
        lifecycle = Lifecycle(paths, policy, Commands())
        capacity(paths, lifecycle.cmd, policy)
        plan = lifecycle.plan()
        lifecycle.report(plan, apply)
        if apply:
            lifecycle.apply(plan)
        low = capacity(paths, lifecycle.cmd, policy)
        if low:
            print("WARNING capacity below build threshold; expand storage or review retained data")
            return 2
        return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (Stop, OSError, ValueError, KeyError, TypeError) as error:
        print("[eth-storage] STOP: " + str(error), file=sys.stderr)
        sys.exit(1)
