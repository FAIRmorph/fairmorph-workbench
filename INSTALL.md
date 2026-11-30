# Installation and development

> **Prototype Fund (Germany) · Proof of concept — not production software.** FAIRmorph is an experimental open-source project for Germany's [Prototype Fund](https://prototypefund.de/). The pre-release packages and the developer setup below run the **prototype**, not a validated end-user installer. Complete no-code curation and automatic publication into multiple repositories are not implemented.

## Install a pre-release package

Download the package for your system from the [releases page](https://github.com/FAIRmorph/fairmorph-workbench/releases). The Engine is bundled; no Python installation is needed. The release notes name the bundled Engine commit.

- **Windows (installer `.exe` or portable `.zip`):** the builds are not code-signed yet. On first start Microsoft Defender SmartScreen shows *"Windows protected your PC"*. Choose **More info**, check that the file is the one you downloaded from the releases page, then choose **Run anyway**.
- **Linux `.deb`:** `sudo apt install ./<file>.deb`
- **Linux AppImage:** `chmod +x <file>.AppImage`, then start it.

### Check a download

Each release lists `SHA256SUMS` next to the packages, and GitHub records a build attestation for every package: it states that the file was built by this repository's release workflow from the tagged commit. In the folder with the downloaded files:

```bash
sha256sum --check --ignore-missing SHA256SUMS
gh attestation verify <file> --repo FAIRmorph/fairmorph-workbench
```

In Windows PowerShell, `Get-FileHash <file>` prints the SHA-256 to compare with the line in `SHA256SUMS`.

## Developer setup: prerequisites

- **Node.js 22+**, [pnpm](https://pnpm.io/), **Rust/Cargo** and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/).
- **Python 3.11+**, Git and a local checkout of the [Engine](https://github.com/FAIRmorph/fairmorph-engine) at the commit named in [`ENGINE_REVISION`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/ENGINE_REVISION).
- A desktop session with access to native file dialogs and a writable project directory.

## Install the Engine first

Clone both repositories next to each other, then set up the Engine:

```bash
git clone https://github.com/FAIRmorph/fairmorph-workbench.git
git clone https://github.com/FAIRmorph/fairmorph-engine.git
cd fairmorph-engine
# Check out the Engine commit this Workbench is tested and released with:
git checkout "$(cat ../fairmorph-workbench/ENGINE_REVISION)"
# Windows PowerShell: git checkout (Get-Content ..\fairmorph-workbench\ENGINE_REVISION)
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install --require-hashes --only-binary=:all: -r requirements/runtime.txt
python -m pip install --no-deps -e .
python -m fairmorph_engine.cli handshake
```

The Engine's dependencies come from its hashed lock `requirements/runtime.txt`, the same set CI tests and every release bundles. `--require-hashes` refuses any file whose checksum differs; `--only-binary=:all:` never builds a package from source.

For platform details and troubleshooting see [Engine installation](https://github.com/FAIRmorph/fairmorph-engine/blob/main/INSTALL.md).

## Run the Workbench developer application

In the Workbench checkout:

```bash
cd ../fairmorph-workbench
pnpm install --frozen-lockfile
pnpm check
pnpm tauri dev
```

The developer launcher looks for a compatible Engine interpreter in the sibling `fairmorph-engine/.venv`. If stored elsewhere, set `FAIRMORPH_ENGINE_PYTHON` to the absolute path of the Engine virtual environment's Python executable:

```bash
export FAIRMORPH_ENGINE_PYTHON=/absolute/path/fairmorph-engine/.venv/bin/python
pnpm tauri dev
```

In Windows PowerShell: `$env:FAIRMORPH_ENGINE_PYTHON = 'C:\path\fairmorph-engine\.venv\Scripts\python.exe'`.

Run checks with `pnpm test:frontend` (`pnpm test:coverage` adds the coverage report), `pnpm test:rust` and—when the compatible Engine is configured—`node scripts/test-project-setup.mjs`, `node scripts/test-run-export.mjs` and `node scripts/test-example.mjs`. The tests do not replace a complete graphical or scientific end-to-end acceptance.

## Build and test tools

CI and the release install PyInstaller, its hooks, pytest and uv from [`requirements/tools.txt`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/requirements/tools.txt), a hashed lock resolved against the pinned Engine's `requirements/runtime.txt`, so a package both need has the Engine's version. Install it into the Engine environment after the Engine:

```bash
python -m pip install --require-hashes --only-binary=:all: -r requirements/tools.txt
```

After changing [`requirements/tools.in`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/requirements/tools.in) or `ENGINE_REVISION`, run `python scripts/lock_tools.py` with the Engine checked out at the pinned commit next to the Workbench (`--engine <path>` otherwise); `--upgrade` moves every tool to its latest release, `--check` only compares. CI fails if the lock is out of date.

Continue with the [step-by-step Workbench user guide](docs/USER-GUIDE.md) for the bundled CS-PHOC example and its expected figures. The Workbench does not provide a code-signed installer, a Data Package export or the guided dialog for every field.
