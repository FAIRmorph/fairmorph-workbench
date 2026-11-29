"""Write or check the hashed lock of the Workbench's Python tools.

``requirements/tools.txt`` pins the tools in ``requirements/tools.in``
(PyInstaller and its hooks, pytest, uv) and everything they need, with the
SHA-256 of every published file, for every Python version the pinned Engine
supports on Linux, Windows and macOS. It is resolved against the pinned Engine's
``requirements/runtime.txt``, so a package both need gets the Engine's version.

Usage (from the Workbench root, with uv installed and the Engine checked out at
the commit in ``ENGINE_REVISION``)::

    python scripts/lock_tools.py            # add what tools.in needs, keep other pins
    python scripts/lock_tools.py --upgrade  # move every tool to its latest release
    python scripts/lock_tools.py --check    # fail if the lock is out of date

``--engine`` names the Engine checkout (default ``../fairmorph-engine``).
Install the Engine's lock first, then this one::

    pip install --require-hashes --only-binary=:all: -r <engine>/requirements/runtime.txt
    pip install --no-deps <engine>
    pip install --require-hashes --only-binary=:all: -r requirements/tools.txt
"""

import argparse
import difflib
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "requirements" / "tools.in"
LOCK = ROOT / "requirements" / "tools.txt"


def pinned_engine(engine: Path) -> Path:
    """The Engine's runtime lock, after checking the checkout is the pinned commit."""
    expected = (ROOT / "ENGINE_REVISION").read_text(encoding="utf-8").strip()
    head = subprocess.run(
        ["git", "-C", str(engine), "rev-parse", "HEAD"],
        capture_output=True, text=True, check=True,
    ).stdout.strip()  # fmt: skip
    if head != expected:
        raise SystemExit(f"{engine} is at {head}, ENGINE_REVISION names {expected}")
    return engine / "requirements" / "runtime.txt"


def lowest_python(engine: Path) -> str:
    """The lower bound of the Engine's ``requires-python``."""
    project = tomllib.loads((engine / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    match = re.fullmatch(r">=\s*(\d+\.\d+)", project["requires-python"].strip())
    if match is None:
        raise SystemExit("The Engine's requires-python must have the form '>=X.Y'")
    return match.group(1)


def compile_lock(engine: Path, target: Path, upgrade: bool) -> None:
    """Compile tools.in into ``target``, keeping the pins already in ``target``.

    uv runs in a temporary folder holding fixed file names, so the comments it
    writes do not depend on where the Engine is checked out.
    """
    with tempfile.TemporaryDirectory() as temporary:
        work = Path(temporary)
        shutil.copyfile(SOURCE, work / "tools.in")
        shutil.copyfile(pinned_engine(engine), work / "engine-runtime.txt")
        if target.exists():
            shutil.copyfile(target, work / "tools.txt")
        command = [
            sys.executable, "-m", "uv", "pip", "compile", "tools.in",
            "--constraint", "engine-runtime.txt",
            "--universal", "--python-version", lowest_python(engine), "--generate-hashes",
            "--quiet", "--custom-compile-command", "python scripts/lock_tools.py",
            "--output-file", "tools.txt",
        ]  # fmt: skip
        if upgrade:
            command.append("--upgrade")
        subprocess.run(command, cwd=work, check=True)
        shutil.copyfile(work / "tools.txt", target)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--engine", type=Path, default=ROOT.parent / "fairmorph-engine")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Compare without writing")
    mode.add_argument("--upgrade", action="store_true", help="Upgrade every tool")
    args = parser.parse_args()
    engine = args.engine.resolve()
    if not args.check:
        compile_lock(engine, LOCK, args.upgrade)
        return 0
    with tempfile.TemporaryDirectory() as temporary:
        copy = Path(temporary) / "tools.txt"
        shutil.copyfile(LOCK, copy)
        compile_lock(engine, copy, upgrade=False)
        current = LOCK.read_text(encoding="utf-8").splitlines(keepends=True)
        expected = copy.read_text(encoding="utf-8").splitlines(keepends=True)
    if current != expected:
        sys.stderr.writelines(difflib.unified_diff(current, expected, "tools.txt", "expected"))
        print("requirements/tools.txt is out of date. Run python scripts/lock_tools.py", file=sys.stderr)
        return 1
    print("requirements/tools.txt matches tools.in and the pinned Engine")
    return 0


if __name__ == "__main__":
    sys.exit(main())
