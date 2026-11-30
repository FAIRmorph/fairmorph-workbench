# FAIRmorph Workbench

**The local desktop app of FAIRmorph — built with Svelte 5 and Tauri 2.**

[FAIRmorph](https://www.fairmorph.org/) is open-source software that guides ecological researchers from raw field data to documented, checked and reusable data packages. The Workbench is its desktop interface; all processing, decisions and verification are handled by the [FAIRmorph Engine](https://github.com/FAIRmorph/fairmorph-engine).

> **Proof of concept** for an application to Germany's Prototype Fund ([application and six-month plan, German](https://www.fairmorph.org/guide/prototype-fund/)). Package version `0.2.0`; not a finished no-code scientific application.

## Download

The [v0.2.0 pre-release](https://github.com/FAIRmorph/fairmorph-workbench/releases/tag/v0.2.0) provides packages for **Windows and Linux** with the Engine already bundled. macOS is not part of the MVP.

## What the demonstrator shows

**Demonstrated** means shown in the proof of concept and covered by tests — not ready for productive use. **Partial**: parts are demonstrated. **Planned**: goal of the funded development.

| Task | Status | Details |
| --- | --- | --- |
| Connect to the Engine | Demonstrated | Local process handshake and connection status |
| Create or open a project | Demonstrated | New local project folder, from the bundled example or your own files; existing folders are never overwritten |
| Import files | Demonstrated | Original files stay unchanged; the app shows each file's checksum |
| Approve and run a rule file | Demonstrated | A new project starts from a prepared rule file and one original per input; the app shows its field definitions, steps and Darwin Core mapping as readable answers, you approve them as a whole by name and run it |
| Result and audit | Demonstrated | The verified RUN in plain words – its identifier, the Engine version that made it and the SHA-256 of every source file, per confirmed field how many zeros were kept as zero, how many missing cells were kept as missing and which answer revision was used – and an audit view with counts per field and step and every changed, rejected or out-of-limit value with file, row, column and the value before and after |
| Check integrity | Demonstrated | Every RUN shown is recomputed from the unchanged originals and verified; the list of RUNs checks each RUN's checksums |
| Dataset metadata | Demonstrated | Enter and confirm a versioned title, creators, contact, abstract, language and licence; the example brings a prepared description for you to check and confirm |
| Answer the questions for one field | Demonstrated | For a field left open in a prepared rule file: the app shows how many cells hold `0`, how many are empty and sample values, offers no suggested answer, and records your answers (meaning, zero, empty cells, type, limits) as a new rule file revision that you confirm. An empty cell either stays missing or, if you answer "none present", is read as `0` – a confirmed conversion whose every cell the audit lists |
| Change an answer and run again | Demonstrated | A changed answer produces a new rule file revision and, once confirmed, a new RUN; earlier RUNs stay unchanged, and the list of RUNs shows each one with its answer revisions |
| Guided questions about field meanings, units and missing values for any field | Planned | Core of the funded development phase |
| Darwin Core Archive with EML | Partial | The Engine builds the archive from the RUN, the rule file's Darwin Core mapping and the confirmed dataset metadata; EML `methods` names the RUN, the answer revisions and any conversion; `occurrenceStatus` is set from the confirmed meaning of zero (`absent` for a count of 0 where zero means "counted, none found"); you save it where you choose. EML and `meta.xml` are validated against their official schemas, not against a GBIF profile |
| Data Package export from the app | Planned | Available in the Engine |

## Privacy and network

The Workbench runs offline. It has no account, no telemetry, no automatic update check and loads no remote fonts or scripts. Nothing leaves your computer unless you export it yourself.

## Try it in ten minutes

Enter your name, click **Start with the example** under **New project**, choose a name and a location and create the project. The example is the published CS-PHOC seal census (CC0) with a prepared rule file in which `pup_count` is left open ([details](examples/cs-phoc/README.md)). Then follow the steps: answer the questions about `pup_count`, approve the prepared decisions, run, read the result and the audit, confirm the prepared dataset description and save a Darwin Core Archive, and change the answer for empty cells to see a second run with exactly 200 converted cells. The original files stay untouched.

## Develop

Requirements: **Node.js 22+**, **pnpm**, **Rust/Cargo**, the Tauri 2 platform dependencies and **Python 3.11+** with the Engine installed in a sibling `fairmorph-engine/.venv` (or set `FAIRMORPH_ENGINE_PYTHON`). Details: [installation](INSTALL.md).

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test:frontend
pnpm test:rust
pnpm tauri dev
```

With a compatible Engine installed, `node scripts/test-example.mjs` runs the bundled example with both answers through the Engine (release builds and pull requests that change the bundle run it with the bundled Engine executable), and `node scripts/test-project-setup.mjs` and `node scripts/test-run-export.mjs` run integration tests with synthetic CSVs. Native dialogs and the full desktop window still need manual review on each operating system.

## Documentation

- **[Installation](INSTALL.md)** — prerequisites, Engine setup and development launch
- **[User guide](docs/USER-GUIDE.md)** — screen-by-screen example, expected results and troubleshooting
- **[Architecture and boundaries](docs/ARCHITECTURE.md)** — UI versus Engine responsibilities, project files and tests
- **[Engine](https://github.com/FAIRmorph/fairmorph-engine)** — CLI, decisions, RUNs and data contracts

## Development

FAIRmorph is maintained by Titus Keuler. Code and documentation are written with AI assistance (Claude); every change is reviewed and released by the maintainer. The [AI policy](https://github.com/FAIRmorph/.github/blob/main/AI_POLICY.md) says what the assistant does and does not do. The Workbench never interprets scientific values or infers mappings from file names — those decisions stay with researchers. FAIRmorph itself does not use AI to interpret data.

Contributions and questions are welcome — see the [contribution guide](https://github.com/FAIRmorph/.github/blob/main/CONTRIBUTING.md). Licensed under the [Apache License 2.0](LICENSE).
