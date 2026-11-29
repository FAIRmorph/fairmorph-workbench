"""Build the PyInstaller spec into Tauri's resource directory.

The pinned Engine revision (``ENGINE_REVISION``) is copied next to the bundled
executable, so every installed Workbench records which Engine commit it ships.
"""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "packaging" / "engine.spec"
DIST = ROOT / "src-tauri"
ENGINE = DIST / "engine"
REVISION = ROOT / "ENGINE_REVISION"

def main() -> None:
    subprocess.run(
        [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
         "--distpath", str(DIST), "--workpath", str(ROOT / "build" / "pyinstaller"),
         str(SPEC)],
        cwd=ROOT,
        check=True,
    )
    binary = ENGINE / ("fairmorph-engine.exe" if sys.platform == "win32" else "fairmorph-engine")
    if not binary.is_file():
        raise SystemExit(f"Bundled engine executable missing: {binary}")
    shutil.copyfile(REVISION, ENGINE / REVISION.name)
    print(f"Engine {REVISION.read_text().strip()} bundled at {binary}")

if __name__ == "__main__":
    main()
