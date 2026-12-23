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
import hashlib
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
RECOVERY_ATTEMPT = re.compile(r"[0-9a-f]{32}")
HEX_ID = re.compile(r"[0-9a-f]{64}")
SNAPSHOT_MIN_AGE_DAYS = 7
FAMILIES = ("eth-cms-api", "eth-cms-api-migrate", "eth-cms-web",
            "eth-web-web", "eth-web-staging", "eth-crm")
CMS_FAMILIES = FAMILIES[:3]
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
    snapshot_cleanup_enabled: bool = False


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
    for key in ("enabled", "snapshot_cleanup_enabled"):
        if type(values[key]) is not bool:
            raise Stop("%s must be a boolean" % key)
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
    keep_snapshots: dict = field(default_factory=dict)
    remove_snapshots: dict = field(default_factory=dict)
    recovery_state: dict = field(default_factory=dict)


def recovery_identity(info):
    return (info.st_dev, info.st_ino, info.st_mode, info.st_uid, info.st_gid)


def recovery_stamp(info):
    return (*recovery_identity(info), info.st_nlink, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def recovery_private(info, directory):
    group = 0 if os.geteuid() == 0 else os.getegid()
    if (info.st_uid != os.geteuid() or info.st_gid != group or
        stat.S_IMODE(info.st_mode) != (0o700 if directory else 0o600) or
        not (stat.S_ISDIR(info.st_mode) if directory else
             stat.S_ISREG(info.st_mode) and info.st_nlink == 1)):
        raise Stop("unsafe configuration recovery metadata (owner, mode, type, symlink or link)")


def recovery_stat(parent, name):
    try:
        return os.stat(name, dir_fd=parent, follow_symlinks=False)
    except FileNotFoundError:
        return None


@contextmanager
def recovery_dir(parent, name, *, private=False, optional=False):
    info = recovery_stat(parent, name)
    if info is None and optional:
        yield None
        return
    if info is None or not stat.S_ISDIR(info.st_mode):
        raise Stop("unsafe configuration recovery directory (missing, symlink or non-directory)")
    if private:
        recovery_private(info, True)
        if info.st_dev != os.fstat(parent).st_dev:
            raise Stop("configuration recovery directory crosses filesystem boundary")
    fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        if recovery_identity(os.fstat(fd)) != recovery_identity(info):
            raise Stop("configuration recovery directory changed")
        yield fd
    finally:
        os.close(fd)


def recovery_json(parent, name, records, key):
    def unique(pairs):
        value = dict(pairs)
        if len(value) != len(pairs):
            raise ValueError
        return value

    def invalid_constant(_value):
        raise ValueError

    info = recovery_stat(parent, name)
    if info is None:
        raise Stop("incomplete configuration recovery metadata")
    recovery_private(info, False)
    limit = 1024 * 1024
    if info.st_size > limit or info.st_dev != os.fstat(parent).st_dev:
        raise Stop("unsafe configuration recovery metadata (size or filesystem)")
    with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent), "rb") as stream:
        stamp = recovery_stamp(info)
        if recovery_stamp(os.fstat(stream.fileno())) != stamp:
            raise Stop("configuration recovery file changed")
        raw = stream.read(limit + 1)
        if len(raw) != info.st_size or recovery_stamp(os.fstat(stream.fileno())) != stamp:
            raise Stop("configuration recovery file changed")
    digest = hashlib.sha256(raw).hexdigest()
    records[key] = (stamp, digest)
    try:
        return json.loads(raw, object_pairs_hook=unique, parse_constant=invalid_constant), digest
    except (ValueError, UnicodeError, RecursionError):
        raise Stop("invalid or ambiguous configuration recovery JSON") from None


@contextmanager
def recovery_bases(state):
    """Hold checked directory descriptors; never follow symlinks in the chain."""
    identities, bases = {}, {}
    try:
        with ExitStack() as stack:
            parent = None
            for path in (*reversed(state.parents), state):
                parent = stack.enter_context(recovery_dir(parent, path.name or "/", optional=True))
                identities[path] = recovery_identity(os.fstat(parent)) if parent is not None else None
                if parent is None:
                    yield bases, identities
                    return
                if state == Path("/var/lib/eth-release") or (
                        path == state and recovery_stat(parent, "config-recovery") is not None):
                    info = os.fstat(parent)
                    group = 0 if os.geteuid() == 0 else os.getegid()
                    if (info.st_uid != os.geteuid() or info.st_gid != group or
                        stat.S_IMODE(info.st_mode) not in (0o700, 0o750, 0o755)):
                        raise Stop("unsafe configuration recovery parent")
            root = stack.enter_context(recovery_dir(parent, "config-recovery", private=True, optional=True))
            identities[()] = recovery_identity(os.fstat(root)) if root is not None else None
            if root is not None:
                for scope in ("staging", "production"):
                    env = stack.enter_context(recovery_dir(root, scope, private=True, optional=True))
                    identities[scope,] = recovery_identity(os.fstat(env)) if env is not None else None
                    if env is None:
                        continue
                    for component in ("cms", "web", "crm"):
                        base = stack.enter_context(recovery_dir(env, component, private=True, optional=True))
                        identities[scope, component] = recovery_identity(os.fstat(base)) if base is not None else None
                        if base is not None:
                            bases[scope, component] = base
            for base in bases.values():
                if recovery_stat(base, "in-flight.json") is not None:
                    raise Stop("configuration recovery swap incomplete; cleanup stopped")
            yield bases, identities
    except OSError:
        # Do not forward filesystem errors containing private entry names.
        raise Stop("configuration recovery filesystem operation failed") from None


def matches(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def recovery_package(folder, role, attempt, scope, component, records):
    services = {"cms": ["api", "cms"], "web": ["web" if scope == "production" else "staging-web"],
                "crm": ["crm-" + scope]}[component]
    project = ("eth-web" if scope == "production" else "eth-web-staging") if component == "web" else "eth-" + component + "-" + scope
    with recovery_dir(folder, role, private=True) as package:
        records[role,] = (recovery_stamp(os.fstat(package)), None)
        if set(os.listdir(package)) != {"manifest.json", "compose.json"}:
            raise Stop("unexpected or missing configuration recovery package files")
        meta, _ = recovery_json(package, "manifest.json", records, (role, "manifest.json"))
        expected = dict(version=1, scope=scope, component=component, project=project,
                        services=services, attempt=attempt, role=role, status="captured")
        if (not isinstance(meta, dict) or set(meta) != set(expected) | {"sourceSha", "baseline", "checksum"} or
            type(meta["version"]) is not int or any(meta[key] != value for key, value in expected.items()) or
            not matches(SHA, meta["sourceSha"])):
            raise Stop("configuration recovery package identity mismatch")
        model, digest = recovery_json(package, "compose.json", records, (role, "compose.json"))
        if digest != meta["checksum"]:
            raise Stop("configuration recovery package checksum mismatch")
        baseline = meta["baseline"]
        if (not isinstance(baseline, dict) or set(baseline) not in (set(), set(services)) or
            not recovery_model(model, project, set(baseline)) or (role == "accepted" and not baseline)):
            raise Stop("invalid configuration recovery baseline")
        for service, entry in baseline.items():
            if (not isinstance(entry, dict) or set(entry) != {"image", "revision", "container", "config", "networks"} or
                not matches(SHA, entry["revision"]) or not matches(IMAGE_ID, entry["image"]) or
                model["services"][service].get("image") != entry["image"] or
                not all(matches(HEX_ID, entry[key]) for key in ("container", "config")) or
                not isinstance(entry["networks"], dict) or
                not all(matches(HEX_ID, ident) for ident in entry["networks"].values())):
                raise Stop("invalid configuration recovery baseline")
        if component == "cms" and baseline and baseline["api"]["revision"] != baseline["cms"]["revision"]:
            raise Stop("configuration recovery API/CMS revisions differ")
        return meta


def recovery_model(model, project, services):
    # Inspect only the package envelope. This is not a replay/config validator.
    return (isinstance(model, dict) and set(model) == {"name", "services", "networks"} and
            model["name"] == project and isinstance(model["networks"], dict) and
            isinstance(model["services"], dict) and set(model["services"]) == services and
            all(isinstance(value, dict) for value in model["services"].values()))


def recovery_pointer(base, records):
    if recovery_stat(base, "current.json") is None:
        records["current.json"] = None
        return None
    pointer, _ = recovery_json(base, "current.json", records, "current.json")
    if (not isinstance(pointer, dict) or set(pointer) != {"attempt", "role"} or
        not matches(RECOVERY_ATTEMPT, pointer["attempt"]) or pointer["role"] not in ("accepted", "snapshot")):
        raise Stop("invalid configuration recovery pointer")
    return pointer


def historical_attempt(folder, attempt, scope, component, names, records):
    """Recognize the terminal layouts written by common.sh, not arbitrary old files."""
    if "result.json" not in names:
        return None, ("capture-only or interrupted before result" if "snapshot" in names
                      else "incomplete attempt (no snapshot/result)"), set()
    required = {"candidate.json", "db-baseline.json", "images.json", "snapshot", "result.json"}
    if not required <= names or names - required - {"local.json", "bundle.json", "accepted"}:
        raise Stop("incomplete attempt or unexpected entries")
    result, _ = recovery_json(folder, "result.json", records, ("result.json",))
    if not isinstance(result, dict) or set(result) != {"status"} or result["status"] not in ("accept", "restored", "cleaned"):
        raise Stop("unrecognized recovery result")
    status = result["status"]
    if (status == "accept") != ("accepted" in names):
        raise Stop("recovery result and package roles disagree")
    snapshot = recovery_package(folder, "snapshot", attempt, scope, component, records)
    accepted = recovery_package(folder, "accepted", attempt, scope, component, records) if status == "accept" else None
    bootstrap = not snapshot["baseline"]
    if (bootstrap and status == "restored") or (not bootstrap and status == "cleaned"):
        raise Stop("recovery result and baseline disagree")
    if accepted and accepted["sourceSha"] != snapshot["sourceSha"]:
        raise Stop("recovery package sources disagree")
    values = {name: recovery_json(folder, name, records, (name,))[0]
              for name in sorted(names - {"snapshot", "accepted", "result.json"})}
    services = set(snapshot["services"])
    project = snapshot["project"]
    desired, images, db = (values[name] for name in ("candidate.json", "images.json", "db-baseline.json"))
    if (not isinstance(desired, dict) or set(desired) != {"model", "db"} or
        not recovery_model(desired["model"], project, services) or
        not isinstance(images, dict) or set(images) != services or
        not all(matches(IMAGE_ID, ident) for ident in images.values()) or
        (accepted and images != {service: entry["image"] for service, entry in accepted["baseline"].items()})):
        raise Stop("invalid recovery candidate metadata")
    families = {"api": "eth-cms-api", "cms": "eth-cms-web", "web": "eth-web-web", "staging-web": "eth-web-staging"}
    if any(desired["model"]["services"][service].get("image") !=
           families.get(service, "eth-crm") + ":" + snapshot["sourceSha"] for service in services):
        raise Stop("recovery candidate source mismatch")
    if component == "cms":
        if (not isinstance(desired["db"], dict) or
            not all(isinstance(value, str) for value in desired["db"].values()) or
            not all(desired["db"].get(key) for key in ("POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD")) or
            (not matches(HEX_ID, db) and not (bootstrap and db is None))):
            raise Stop("invalid recovery database metadata")
    elif desired["db"] is not None or db is not None:
        raise Stop("unexpected recovery database metadata")
    if any(not recovery_model(values[name], project, services) for name in ("local.json", "bundle.json") if name in values):
        raise Stop("invalid recovery template metadata")
    label = {"accept": "accepted", "restored": "rollback restored", "cleaned": "bootstrap cleaned"}[status]
    if bootstrap and accepted:
        label = "bootstrap accepted"
    image_ids = set(images.values()) | {entry["image"] for entry in snapshot["baseline"].values()}
    return records, label, image_ids


def recovery_attempt_stamp(folder):
    return (recovery_stamp(os.fstat(folder)), None)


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
        # Only explicit runtime/branch/marker/recovery references select manifests.
        # Historical manifest dependencies must not become seeds for another scope.
        scope_revisions = {scope: set() for scope in SCOPES}
        anchors = {family: set() for family in FAMILIES}

        def protect(image_id, reason):
            if image_id not in by_id:
                raise Stop("referenced image is missing: %s" % image_id)
            protected.add(image_id)
            reasons.setdefault(image_id, set()).add(reason)

        def protect_sha(sha, reason, families=FAMILIES):
            if not SHA.fullmatch(sha):
                raise Stop("invalid protected source revision")
            plan.protected_revisions.add(sha)
            for image in images:
                if revision(image) == sha and managed_family(image) in families:
                    protect(image["Id"], reason)

        for item in containers:  # Protect stopped containers and other projects too.
            protect(item["Image"], "referenced by container")
            rev = revision(by_id[item["Image"]])
            if SHA.fullmatch(rev):
                protect_sha(rev, "container release and sibling artifacts")
                family = managed_family(by_id[item["Image"]])
                for sibling in CMS_FAMILIES if family in CMS_FAMILIES else (family,):
                    if sibling in anchors:
                        anchors[sibling].add(rev)

        for (project, service), item in services.items():
            if project.startswith("eth-cms-") and service in ("api", "cms"):
                component, scope = "cms", project.removeprefix("eth-cms-")
            elif (project, service) == ("eth-web", "web"):
                component, scope = "web", "production"
            elif (project, service) == ("eth-web-staging", "staging-web"):
                component, scope = "web", "staging"
            elif project.startswith("eth-crm-") and service == project.removeprefix("eth-"):
                component, scope = "crm", project.removeprefix("eth-crm-")
            else:
                continue
            rev = revision(by_id[item["Image"]])
            if SHA.fullmatch(rev):
                scope_revisions[component + "-" + scope].add(rev)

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
            scope = "production" if branch == "main" else "staging"
            for component in ("cms", "web", "crm"):
                scope_revisions[component + "-" + scope].add(sha)
        for scope in SCOPES:
            marker = self.paths.state / scope / "last-successful-sha"
            plain_path(marker)
            if marker.exists():
                sha = marker.read_text().strip()
                family = CMS_FAMILIES if scope.startswith("cms-") else (
                    "eth-crm" if scope.startswith("crm-") else
                    "eth-web-web" if scope == "web-production" else "eth-web-staging",)
                protect_sha(sha, "last successful " + scope, family)
                scope_revisions[scope].add(sha)

        self.recovery(plan, protect, protect_sha, scope_revisions)
        seeds = {scope: frozenset(revisions) for scope, revisions in scope_revisions.items()}
        self.manifests(plan, protect, protect_sha, images, seeds["cms-production"])
        self.crm_manifests(plan, protect, protect_sha, seeds)
        cutoff = self.now - self.policy.min_age_hours * 3600
        for family in FAMILIES:
            candidates = sorted((image for image in images if managed_family(image) == family), key=image_time, reverse=True)
            # Retain at least N older images for every running family. Also keep
            # the newest N+1 as a conservative fallback for pre-history web releases.
            retain = {image["Id"] for image in candidates[:self.policy.keep_previous + 1]}
            family_anchors = [image for image in candidates if revision(image) in anchors[family]]
            for anchor in family_anchors:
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

    def recovery(self, plan, protect, protect_sha, scope_revisions):
        """Protect the current attempt; only classify known, terminal history for GC."""
        with recovery_bases(self.paths.state) as (bases, identities):
            plan.recovery_state["parents"] = identities
            for (scope, component), base in bases.items():
                records = {}
                pointer = recovery_pointer(base, records)
                names = tuple(sorted(os.listdir(base)))
                plan.recovery_state[scope, component] = (records, names)
                if pointer:
                    attempt, role = pointer["attempt"], pointer["role"]
                    key = (scope, component, attempt)
                    families = CMS_FAMILIES if component == "cms" else (
                        "eth-crm" if component == "crm" else
                        "eth-web-web" if scope == "production" else "eth-web-staging",)
                    package_records = {}
                    with recovery_dir(base, attempt, private=True) as folder:
                        package_records[()] = recovery_attempt_stamp(folder)
                        for package_role in (("accepted", "snapshot") if role == "accepted" else ("snapshot",)):
                            meta = recovery_package(folder, package_role, attempt, scope, component, package_records)
                            scope_key = component + "-" + scope
                            plan.protected_revisions.add(meta["sourceSha"])
                            scope_revisions[scope_key].add(meta["sourceSha"])
                            reason = "configuration recovery " + scope_key + " " + attempt + " " + package_role
                            for entry in meta["baseline"].values():
                                ident, rev = entry["image"], entry["revision"]
                                if ident not in plan.inventory or revision(plan.inventory[ident]) != rev:
                                    raise Stop("configuration recovery image missing or identity mismatch")
                                protect(ident, reason)
                                protect_sha(rev, reason, families)
                                scope_revisions[scope_key].add(rev)
                    plan.recovery_state[key] = package_records
                    plan.keep_snapshots[key] = "current attempt and its baseline; never eligible"
                for attempt in names:
                    if attempt in ("current.json", "in-flight.json") or pointer and attempt == pointer["attempt"]:
                        continue
                    if not matches(RECOVERY_ATTEMPT, attempt):
                        # Never echo an arbitrary filename (it could contain private data).
                        plan.notes.append("KEEP unrecognized recovery entry in " + component + "-" + scope)
                        continue
                    key = (scope, component, attempt)
                    if not self.policy.snapshot_cleanup_enabled:
                        plan.keep_snapshots[key] = "snapshot cleanup disabled"
                        continue
                    if pointer is None:
                        plan.keep_snapshots[key] = "no current pointer; recovery ownership requires operator review"
                        continue
                    try:
                        records = {}
                        with recovery_dir(base, attempt, private=True) as folder:
                            records[()] = recovery_attempt_stamp(folder)
                            records, label, _ = historical_attempt(
                                folder, attempt, scope, component, set(os.listdir(folder)), records)
                        if records is None:
                            plan.keep_snapshots[key] = label + "; operator review required"
                            continue
                    except Stop:
                        plan.keep_snapshots[key] = "unrecognized, incomplete or unsafe history; operator review required"
                        continue
                    plan.recovery_state[key] = records
                    # ctime prevents backdating a recently modified file with utime.
                    newest = max(max(record[0][-2:]) for record in records.values()) / 10**9
                    if newest > self.now - SNAPSHOT_MIN_AGE_DAYS * 86400:
                        plan.keep_snapshots[key] = label + "; younger than seven-day minimum (latest mtime/ctime)"
                    else:
                        plan.remove_snapshots[key] = records

    @contextmanager
    def snapshot_handles(self, plan):
        """Check and hold candidate descriptors before any kind of cleanup starts."""
        with recovery_bases(self.paths.state) as (bases, identities), ExitStack() as stack:
            if identities != plan.recovery_state.get("parents"):
                raise Stop("configuration recovery parents changed; no cleanup performed")
            remaining = {}
            for key, base in bases.items():
                records = {}
                recovery_pointer(base, records)
                names = tuple(sorted(os.listdir(base)))
                if (records, names) != plan.recovery_state.get(key):
                    raise Stop("configuration recovery references changed; no cleanup performed")
                remaining[key] = set(names)
            candidates = []
            if plan.remove_snapshots and not self.policy.snapshot_cleanup_enabled:
                raise Stop("snapshot cleanup disabled")
            for key, expected in sorted(plan.remove_snapshots.items()):
                scope, component, attempt = key
                base = bases[scope, component]
                folder = stack.enter_context(recovery_dir(base, attempt, private=True))
                records = {(): recovery_attempt_stamp(folder)}
                records, _, _ = historical_attempt(folder, attempt, scope, component, set(os.listdir(folder)), records)
                if records != expected:
                    raise Stop("configuration recovery attempt changed; no cleanup performed")
                packages = {role: stack.enter_context(recovery_dir(folder, role, private=True))
                            for role in ("snapshot", "accepted") if (role,) in records}
                candidates.append((key, base, folder, packages, expected))

            def guard():
                # Re-open from the fixed root: held FDs alone cannot detect a renamed parent.
                with recovery_bases(self.paths.state) as (fresh, fresh_identities):
                    if fresh_identities != identities:
                        raise Stop("configuration recovery parents changed during cleanup")
                    for key, base in fresh.items():
                        records = {}
                        recovery_pointer(base, records)
                        if (records != plan.recovery_state[key][0] or
                            set(os.listdir(base)) != remaining[key]):
                            raise Stop("configuration recovery references changed during cleanup")
                        pointer = recovery_pointer(base, {})
                        if pointer:
                            scope, component = key
                            attempt, role = pointer["attempt"], pointer["role"]
                            active_records = {}
                            with recovery_dir(base, attempt, private=True) as active:
                                active_records[()] = recovery_attempt_stamp(active)
                                for package_role in (("accepted", "snapshot") if role == "accepted" else ("snapshot",)):
                                    recovery_package(active, package_role, attempt, scope, component, active_records)
                            if active_records != plan.recovery_state[scope, component, attempt]:
                                raise Stop("configuration recovery active package changed during cleanup")

            yield candidates, guard, remaining

    def delete_snapshot(self, candidate, guard, remaining):
        key, base, folder, packages, expected = candidate
        scope, component, attempt = key

        def linked():
            guard()
            info = recovery_stat(base, attempt)
            if info is None or recovery_identity(info) != recovery_identity(os.fstat(folder)):
                raise Stop("configuration recovery attempt path changed during cleanup")
            for role, descriptor in packages.items():
                info = recovery_stat(folder, role)
                if info is None or recovery_identity(info) != recovery_identity(os.fstat(descriptor)):
                    raise Stop("configuration recovery package path changed during cleanup")

        linked()
        records = {(): recovery_attempt_stamp(folder)}
        records, _, _ = historical_attempt(folder, attempt, scope, component, set(os.listdir(folder)), records)
        if records != expected:
            raise Stop("configuration recovery attempt changed before deletion")
        # Flat allowlist only: no rmtree, traversal, wildcard or secret-bearing names in logs.
        for path in sorted((path for path in expected if len(path) == 2)) + sorted(
                (path for path in expected if len(path) == 1 and path[0] not in packages),
                key=lambda path: (path[0] == "result.json", path[0])):
            linked()
            parent = packages[path[0]] if len(path) == 2 else folder
            records = {}
            recovery_json(parent, path[-1], records, path)
            if records[path] != expected[path]:
                raise Stop("configuration recovery file changed during cleanup")
            os.unlink(path[-1], dir_fd=parent)
        for role in tuple(packages):
            linked()
            if os.listdir(packages[role]):
                raise Stop("unexpected configuration recovery package entries during cleanup")
            os.rmdir(role, dir_fd=folder)
            del packages[role]
        linked()
        if os.listdir(folder):
            raise Stop("unexpected configuration recovery attempt entries during cleanup")
        os.rmdir(attempt, dir_fd=base)
        remaining[scope, component].remove(attempt)
        os.fsync(base)
        print("DELETED snapshot " + "/".join(key))

    def manifests(self, plan, protect, protect_sha, images, seeds):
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
        for path, record in records:
            keep = record["artifactSourceSha"] in retained or path.stat().st_mtime > cutoff
            keep |= record["sourceSha"] in seeds or record["artifactSourceSha"] in seeds
            if not keep:
                destination = root / "archive" / path.name
                plain_path(destination)
                if destination.exists():
                    raise Stop("manifest archive destination already exists")
                plan.archive_manifests.append((path, destination, path.read_bytes()))
                continue
            reason = "production manifest " + path.name
            # Source commits retain worktrees, not unrelated application images.
            plan.protected_revisions.add(record["sourceSha"])
            protect_sha(record["artifactSourceSha"], reason + " artifacts", CMS_FAMILIES)
            for key in ("apiImageId", "migrationImageId", "cmsImageId"):
                if record[key] in plan.inventory:
                    protect(record[key], reason + " " + key)
                else:
                    plan.notes.append("historical rollback image already unavailable: %s" % record[key])
            old_tag = record.get("previousImageTag", "")
            # A full SHA also identifies the previous revision when a verified
            # exact-ID baseline has no release tags left on API/CMS.
            if SHA.fullmatch(old_tag):
                protect_sha(old_tag, reason + " predecessor", CMS_FAMILIES)
            if old_tag:
                for image in images:
                    if any(tag == family + ":" + old_tag for family in FAMILIES[:3] for tag in image.get("RepoTags") or []):
                        protect_sha(revision(image), reason + " predecessor", CMS_FAMILIES)

    def crm_manifests(self, plan, protect, protect_sha, seeds):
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
            scope = releases.parent.name
            if scope not in ("staging", "production"):
                raise Stop("invalid CRM release scope")
            initial = seeds["crm-" + scope]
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
                reason = "CRM " + scope + " manifest " + path.name
                plan.protected_revisions.add(value["sourceSha"])
                for key in ("artifactSourceSha", "previousArtifactSha"):
                    if value.get(key):
                        protect_sha(value[key], reason + " " + key, ("eth-crm",))
                for key in ("imageId", "previousImageId"):
                    if value.get(key) in plan.inventory:
                        protect(value[key], reason + " " + key)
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
        print("[eth-storage] snapshot_cleanup_enabled=%s snapshot_min_age_days=%s" %
              (self.policy.snapshot_cleanup_enabled, SNAPSHOT_MIN_AGE_DAYS))
        for key, reason in sorted(plan.keep_snapshots.items()):
            print("KEEP snapshot %s | %s" % ("/".join(key), reason))
        for key in sorted(plan.remove_snapshots):
            print("REMOVE snapshot %s | unreferenced terminal attempt older than seven days" % "/".join(key))
        print("[eth-storage] candidates: images=%s worktrees=%s manifests=%s snapshots=%s" %
              (len(plan.remove_images), len(plan.remove_worktrees), len(plan.archive_manifests), len(plan.remove_snapshots)))

    def apply(self, plan):
        # Re-plan under the same locks. Any unexpected drift aborts before mutation.
        current = self.plan()
        if signature(current) != signature(plan):
            raise Stop("inventory changed since planning; no cleanup performed")
        with self.snapshot_handles(plan) as (candidates, guard, remaining):
            for candidate in candidates:
                self.delete_snapshot(candidate, guard, remaining)
            guard()
            for source, destination, expected in plan.archive_manifests:
                guard()
                plain_path(source)
                plain_path(destination)
                if source.read_bytes() != expected:
                    raise Stop("manifest changed before archive")
                if destination.exists():
                    raise Stop("manifest archive destination appeared during cleanup")
                destination.parent.mkdir(mode=0o750, exist_ok=True)
                source.rename(destination)
            for image in plan.remove_images:
                guard()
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
                guard()
                plain_path(path)
                plain_path(path / ".git")
                if self.cmd.git(path, "rev-parse", "HEAD").strip() != path.name:
                    raise Stop("worktree identity changed before removal")
                if self.cmd.git(path, "status", "--porcelain", "--untracked-files=all", "--ignored"):
                    raise Stop("worktree gained local changes")
                self.cmd.git(self.paths.repo, "worktree", "remove", str(path))
                print("DELETED worktree " + str(path))


def recovery_signature(value):
    if isinstance(value, dict):
        return tuple(sorted((repr(key), recovery_signature(item)) for key, item in value.items()))
    if isinstance(value, (list, tuple)):
        return tuple(recovery_signature(item) for item in value)
    return value


def signature(plan):
    return (sorted(plan.keep), sorted((item["Id"], tuple(sorted(item["RepoTags"]))) for item in plan.remove_images),
            tuple(plan.remove_worktrees), tuple((str(src), content) for src, _, content in plan.archive_manifests),
            recovery_signature((plan.recovery_state, plan.keep_snapshots, plan.remove_snapshots)))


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
