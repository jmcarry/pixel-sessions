"""Run the macOS WebKit renderer and manage its short-lived snapshots."""
import fcntl
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import uuid

RELATIVE = Path("data/md-preview-tools/html")
SNAPSHOT_NAME = re.compile(r"[a-f0-9]{32}\.png")
INPUT_NAME = re.compile(r"remote-[a-f0-9]{32}\.html")
MAX_LOCAL = 2 * 1024 * 1024
MAX_REMOTE = 96 * 1024


def prune(directory, keep):
    entries = []
    now = time.time()
    for path in directory.iterdir():
        snapshot = SNAPSHOT_NAME.fullmatch(path.name)
        if not snapshot and not INPUT_NAME.fullmatch(path.name):
            continue
        if path == keep or path.is_symlink() or not path.is_file():
            continue
        try:
            info = path.stat()
            if now - info.st_mtime > 1800:
                path.unlink(missing_ok=True)
            elif snapshot:
                entries.append((info.st_mtime, info.st_size, path))
        except FileNotFoundError:
            continue
    total = sum(x[1] for x in entries) + keep.stat().st_size
    count = len(entries) + 1
    for _, size, path in sorted(entries):
        if count <= 24 and total <= 96 * 1024 * 1024:
            break
        path.unlink(missing_ok=True)
        count -= 1
        total -= size


def render(source, mode, directory, target):
    swift = Path(__file__).with_name("html_preview.swift")
    version = hashlib.sha256(swift.read_bytes()).hexdigest()[:16]
    binary = directory / ("renderer-" + version)
    if not binary.is_file():
        with tempfile.TemporaryDirectory(dir=directory) as scratch:
            pending = Path(scratch, "renderer")
            result = subprocess.run(["/usr/bin/swiftc", "-O", "-parse-as-library", str(swift), "-o", str(pending)],
                                    capture_output=True, text=True, timeout=25)
            if result.returncode:
                raise ValueError("Cannot build the HTML renderer. Install the macOS Command Line Tools. "
                                 + result.stderr.strip()[:180])
            pending.replace(binary)
        for old in directory.glob("renderer-*"):
            if old != binary and re.fullmatch(r"renderer-[a-f0-9]{16}", old.name):
                old.unlink(missing_ok=True)
    result = subprocess.run([str(binary), str(source), str(target), mode], capture_output=True, text=True, timeout=12)
    if result.returncode:
        raise ValueError(result.stderr.strip() or "The HTML renderer stopped.")
    return json.loads(result.stdout)


def prepare(directory, mode, source):
    target = directory / (uuid.uuid4().hex + ".png")
    try:
        if mode == "remote":
            if source.is_symlink() or not source.is_file() or source.stat().st_size > MAX_REMOTE:
                raise ValueError("Remote HTML preview supports up to 96 KiB of self-contained HTML.")
        elif not source.is_file() or source.stat().st_size > MAX_LOCAL:
            raise ValueError("HTML preview supports regular files up to 2 MiB.")
        # Serialize WebKit across panes and avoid compiling the same renderer twice.
        with (directory / "render.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            result = render(source, mode, directory, target)
            target.chmod(0o600)
            prune(directory, target)
        return {**result, "path": (RELATIVE / target.name).as_posix()}
    except BaseException:
        target.unlink(missing_ok=True)
        raise
    finally:
        if mode == "remote":
            source.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        app_home, mode, value = sys.argv[1:]
        directory = Path(app_home) / RELATIVE
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        path = Path(value)
        staged = path.parent == RELATIVE and INPUT_NAME.fullmatch(path.name)
        if mode == "stage":
            name = f"remote-{uuid.uuid4().hex}.html"
            print(json.dumps({"path": (RELATIVE / name).as_posix()}))
        elif mode == "release":
            if staged or (path.parent == RELATIVE and SNAPSHOT_NAME.fullmatch(path.name)):
                (directory / path.name).unlink(missing_ok=True)
        elif mode == "local":
            print(json.dumps(prepare(directory, mode, path.resolve(strict=True))))
        elif mode == "remote" and staged:
            print(json.dumps(prepare(directory, mode, directory / path.name)))
        else:
            raise ValueError("Invalid HTML preview input.")
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
