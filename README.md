# FAIRmorph Workbench

**The FAIRmorph desktop app for researchers.**

## What this repository provides

- **For whom:** Ecologists who want to publish their field data — for example a spreadsheet of animal counts — in a standard format, and should not need to program for it.
- **What it does:** It asks plain questions about the data, such as *"Does `0` mean that none were found, or that nothing was counted?"*, shows every decision before anything happens, and turns the confirmed answers into documented processing.
- **What you get:** A Darwin Core Archive, the format biodiversity portals such as GBIF and OBIS use, and a record of every value that was changed and why. The original files stay untouched.
- **Try it:** Windows and Linux, offline and without an account, with a real example dataset, in about ten minutes.

## Part of FAIRmorph

[FAIRmorph](https://www.fairmorph.org/) is open-source software that guides ecological researchers from raw field data to documented, checked and reusable data packages. It has three repositories: the [Engine](https://github.com/FAIRmorph/fairmorph-engine) processes and checks the data, the **Workbench** is the desktop app researchers work with, and [Validations](https://github.com/FAIRmorph/fairmorph-validations) tests the result on real, published data. The Workbench bundles the Engine: the Engine does the processing, the Workbench asks the questions, shows the results and records who confirmed what.

> **Proof of concept** for an application to Germany's Prototype Fund ([application and six-month plan, German](https://www.fairmorph.org/guide/prototype-fund/)). Package version `0.2.0`; not a finished no-code scientific application.

## Status

**Demonstrated** means shown in the proof of concept and covered by tests — not ready for productive use. **Partial**: parts are demonstrated. **Planned**: goal of the funded development.

| Task | Status | Details |
| --- | --- | --- |
| Create or open a project | Demonstrated | From the bundled example or your own files; originals stay unchanged, existing folders are never overwritten |
| Answer the questions for one field | Demonstrated | Meaning, zero, empty cells, type and limits, recorded as a confirmed rule file revision |
| Approve and run a prepared rule file | Demonstrated | Approved as a whole by the named person |
| Result, audit and integrity | Demonstrated | The RUN identifier, the Engine version that made it and the SHA-256 of every source file; counts per field and step, every affected value before and after; every RUN shown is verified |
| Dataset metadata | Demonstrated | Title, creators, contact, abstract, language and licence, versioned and confirmed |
| Change an answer and run again | Demonstrated | A new revision and a new RUN; earlier RUNs stay unchanged |
| Darwin Core Archive with EML | Partial | Built by the Engine from the RUN and the confirmed answers; validated against the official schemas, not against a GBIF profile |
| Guided questions for any field | Planned | Core of the funded development phase |
| Data Package export from the app | Planned | Available in the Engine |

## Get started

Download the [v0.2.0 pre-release](https://github.com/FAIRmorph/fairmorph-workbench/releases/tag/v0.2.0) for **Windows or Linux**; the Engine is included. macOS is not part of the MVP.

Enter your name, click **Start with the example** under **New project**, and follow the steps: answer the questions about `pup_count`, approve, run, read the result and the audit, export, and change the answer for empty cells to see a second RUN with exactly 200 converted cells. It takes about ten minutes; step by step: [try the demonstrator](https://www.fairmorph.org/guide/try-the-demonstrator/). Development setup: **[installation](INSTALL.md)**.

## In this repository

- `src/` — the Svelte interface: one component per step in `src/lib/components/`, all Engine calls in `src/lib/workbench.svelte.ts`, all texts in `src/lib/i18n/en.ts`
- `src-tauri/` — the Tauri/Rust bridge that starts the Engine as a local process and opens the file dialogs
- [`examples/cs-phoc/`](examples/cs-phoc/README.md) — the bundled example, copied unchanged from [Validations](https://github.com/FAIRmorph/fairmorph-validations) with a checksum for every file
- `ENGINE_REVISION`, `packaging/`, `requirements/` — the one Engine commit the app is tested with, and how it is bundled from hashed dependency locks
- `scripts/` — integration tests through the Engine and the check of the bundled example

## Documentation

- **[Installation](INSTALL.md)** — prerequisites, Engine setup, development launch and tests
- **[User guide](docs/USER-GUIDE.md)** — screen-by-screen example, expected results and troubleshooting
- **[Architecture and boundaries](docs/ARCHITECTURE.md)** — UI versus Engine responsibilities, project files and tests
- **[Changelog](CHANGELOG.md)**

## Privacy and scientific boundaries

The Workbench runs offline: no account, no telemetry, no automatic update check, no remote fonts or scripts. Nothing leaves your computer unless you export it yourself. The Workbench never interprets scientific values or infers mappings from file names, and FAIRmorph does not use AI to interpret data — those decisions stay with researchers.

## How FAIRmorph is developed

FAIRmorph is maintained by Titus Keuler. Code and documentation are written with AI assistance (Claude); every change is reviewed and released by the maintainer. The [AI policy](https://github.com/FAIRmorph/.github/blob/main/AI_POLICY.md) says what the assistant does and does not do.

Contributions and questions are welcome — see the [contribution guide](https://github.com/FAIRmorph/.github/blob/main/CONTRIBUTING.md). Licensed under the [Apache License 2.0](LICENSE).
