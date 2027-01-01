"""User-private plugin state outside the installed mod and its distributable files."""
import json
import os
from pathlib import Path
import stat
import tempfile

KEY_FILE = "api-key.json"


def private_directory(home, relative):
    path = home
    for component in relative.parts:
        path /= component
        path.mkdir(mode=0o700, exist_ok=True)
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid():
            raise ValueError("Check the plugin data folder and its owner.")
    if info.st_mode & 0o077:
        path.chmod(0o700)
    return path


def check_file(info):
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or
            info.st_uid != os.getuid() or info.st_mode & 0o077):
        raise ValueError("The plugin key file must be private to your account (0600).")


def file_credential(directory, account, *, save=None, remove=False):
    """Only the Python helper ever reads a saved key. Do not return it to the UI."""
    path = directory / KEY_FILE
    try:
        check_file(path.lstat())
    except FileNotFoundError:
        if remove:
            return
        if save is None:
            raise ValueError("No local key found. Enter your API key in Settings.") from None
    if save is not None:
        fd, name = tempfile.mkstemp(dir=directory, prefix=".api-key.")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as output:
                os.fchmod(fd, 0o600)
                json.dump({"endpoint": account, "key": save}, output)
                output.flush()
                os.fsync(fd)
            os.replace(name, path)
        finally:
            Path(name).unlink(missing_ok=True)
        return
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        check_file(os.fstat(fd))
        try:
            stored = json.loads(stream.read(32768))
        except (ValueError, UnicodeError):
            raise ValueError("Cannot read the local API key. Enter it again in Settings.") from None
    if not isinstance(stored, dict) or stored.get("endpoint") != account:
        raise ValueError("The saved API key belongs to another URL. Enter a key for this provider.")
    if remove:
        path.unlink()
        return
    key = stored.get("key")
    if not isinstance(key, str) or not key:
        raise ValueError("Enter your API key in Settings.")
    return key
