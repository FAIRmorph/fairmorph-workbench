# FAIRmorph Workbench — Architecture, Contracts and Verification

**Scope:** Tauri 2/Rust + Svelte 5 **desktop proof of concept**. This document describes implemented behavior, not an abandoned implementation plan. The Workbench is not the generic Engine, an independent scientific reviewer, or an EML/DwC-A publication service.

## 1. Responsibilities

```text
User
  |
  v
Svelte Workbench UI
  |  (the demonstrator path as steps: project and data, questions about open
  |   fields, approval of the prepared decisions, RUN, result and audit view,
  |   dataset description, Darwin Core Archive export, changed answer and RUN list)
  v
Tauri/Rust allowlisted commands
  |  project and path checks; native file dialogs;
  |  local draft JSON writes; Engine subprocess + NDJSON event parsing
  v
FAIRmorph Engine (separate local Python package)
  |  immutable original object import and hashes; SQLite catalog;
  |  registered immutable rule file and metadata revisions;
  |  confirmation checks; RUN Parquet + manifests; RUN verification
  v
Local FAIRmorph project directory
```

**Authority is separated:** The Workbench may create or update **editable** draft files and request Engine operations, but must not edit immutable registered source objects, approved revision payloads, registered rule files, completed RUNs or Engine SQLite decisions directly. Field definitions and steps are read from project files by the Engine—not injected via UI CLI arguments. The only value the Workbench passes is the name of the confirming person.

The current interface uses a **bounded set of Engine commands**: `handshake`, `init-project`, `import-resource`, `register-rules`, `show-rules`, `confirm-rules`, `inspect-field`, `revise-field`, `select-rules`, `run`, `show-run`, `list-runs`, `export-dwca`, `show-dataset-metadata`, `stage-dataset-metadata`, `approve-dataset-metadata`. The Rust bridge validates the command, project path and returned NDJSON; it is not an arbitrary shell-command executor.

## 2. Implemented project lifecycle

| User action | Workbench writes or asks | Engine responsibility |
| --- | --- | --- |
| Start with the example | Lists the bundled examples (`examples/*/example.json`) and fills in the form with the example's rule file and one original per input | – (example content, not product: the Workbench knows no dataset by name) |
| Create project | Name, new folder in the chosen location, a prepared rule file and one original per rule file input; for an example, its prepared dataset description as the draft `configurations/drafts/dataset-metadata.json` (not a revision, not a confirmation) | `init-project` creates `project.json`, the SQLite catalog and the project structure; `import-resource` stores each original unchanged with its SHA-256, using the input name as its technical role |
| | Binds each input of the rule file to the imported original and writes `configurations/drafts/rules.json`; then calls `register-rules` and `select-rules` | Validates and stores the rule file content-addressed and pins it in `project.json`; nothing is confirmed |
| Open project | Project folder with `project.json`; reads its name, the selected rule file and the Engine-created import manifests, then asks the Engine for the rest | `show-rules` (and, for the questions, the predecessors named by `parent_sha256`), `show-dataset-metadata`, `list-runs`, `show-run` of the latest RUN |
| Project without a rule file | A prepared rule file; inputs bound to the imported originals of the same role | As above: register and select |
| Answer the questions about a field | Reads facts via `inspect-field`; writes the answers as one field definition to `configurations/drafts/field-answer.json`; calls `revise-field`, `confirm-rules` for that field with the person's name and `select-rules` | Reports cells, empty cells, zeros and samples without a suggestion; writes a new rule file revision with `parent_sha256`; records the confirmation of that field revision; other confirmations carry over. "None present" for empty cells becomes `fairmorph.conversions` (`""` → `0`) |
| Approve as a whole | Calls `confirm-rules` with the selected revision and the person's name | Records confirmations of the rule set and every defined field; open (`unresolved`) fields stay unconfirmed |
| Run | Calls `run` with the project path | Stops with `approval_required` while the rule set or a used field is unconfirmed; otherwise executes the selected rule file and persists verified artefacts and the value audit |
| Result and audit | Calls `show-run` with the RUN ID | Verifies the RUN and returns its confirmations, counts per field and step, and the audit entries with source file, row and column; the Workbench restates them in plain words |
| Dataset description | Shows the confirmed description, or else the draft prepared with an example; writes `configurations/drafts/dataset-metadata.json` (title, abstract, language, licence, creators, contact) and the approval decision; calls `stage-dataset-metadata` and `approve-dataset-metadata` with the person's name | Stages an immutable metadata revision, verifies the exact SHA/parent/reviewer and records the approval |
| Export Darwin Core Archive | Calls `export-dwca` with the RUN ID; native save dialog copies `dwca.zip` outside the project | Builds `exports/<export-id>/package/dwca.zip` with `meta.xml` and `eml.xml` from the RUN, the rule file's `mappings.dwca` and the approved dataset description |
| Change the answer and compare | As for the questions; calls `list-runs` | Lists every RUN with its rule file, rule set revision, field revisions and counts; checks artefact checksums |

Registering and selecting rule file revisions are technical steps the Workbench performs without a separate button. Every confirmation is a separate, explicit action of a named person.

**No automatic RUN and no automatic confirmation:** Importing, editing, registering or selecting a rule file does not start execution, and registering it confirms nothing. The RUN action is explicit; the Engine refuses it with `code: approval_required` and names what is unconfirmed until a person has confirmed the rule set and every field a step uses. The Workbench explains this message, refreshes the confirmation status and links to the questions and the prepared decisions.

**No automatic approval:** Editing dataset metadata or saving a draft is not equivalent to approving it. A separate project-local decision and Engine validation are required. An export uses the revision approved at export time and records it. Earlier RUNs remain unchanged.

## 3. UI, subprocess and packaging

- Frontend: Svelte 5/SvelteKit, state and protocol validation using TypeScript and Zod.
- Desktop: Tauri 2/Rust, native file/folder dialog plugin, explicitly registered `tauri::command` handlers and controlled Engine process execution.
- Development transport: Python `-m fairmorph_engine.cli` launched from `FAIRMORPH_ENGINE_PYTHON` (or a sibling `fairmorph-engine/.venv`). The Engine must actually be importable by that interpreter.
- Release transport: expected prepackaged executable at Tauri resource `engine/fairmorph-engine` (Windows: `engine/fairmorph-engine.exe`). The Engine remains a console-capable CLI executable, but the Workbench's Windows Rust launcher suppresses the child console window while retaining piped stdout/stderr for JSON protocol and diagnostics. Its presence is a packaging prerequisite; successful packaged installation and interactive UI workflows must still be checked on target systems.
- Engine pin: [`ENGINE_REVISION`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/ENGINE_REVISION) names the one Engine commit that CI tests against and every release bundles. The release build copies it to `engine/ENGINE_REVISION` inside the packages and appends it to the release notes. Every workflow installs the Engine's dependencies only from that commit's hashed lock `requirements/runtime.txt`, and the build and test tools from the Workbench's [`requirements/tools.txt`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/requirements/tools.txt), so the pinned commit also fixes every Python package a release bundles.
- Engine protocol: JSON-line progress and one result event; the UI validates the result, displays RUN ID, table names, row counts and columns, and then loads the verified RUN view (`show-run`) for the result and audit view. The plain-language statements only restate the Engine's counts and confirmations. An Engine error `code` is kept as a prefix of the error message so the UI can recognise `approval_required`.
- Network boundary: a Content Security Policy (`app.security.csp` in `src-tauri/tauri.conf.json`) restricts the web view to bundled content and Tauri IPC; it loads no remote scripts, styles, fonts or data. Any future network access (for example retrieving data from an API) belongs in the Engine, runs only on explicit user action and is recorded like an import. `devCsp` additionally allows the local Vite reload websocket during `pnpm tauri dev`.

These restrictions are important: Workbench provides user interaction, while the **Engine owns scientific decisions, immutable revisions and RUN evidence**. EML is compiled only by the Engine from approved revisions; the Workbench never passes metadata values to it directly.

## 4. Concrete example and expected artifacts

The Workbench bundles one example, [`examples/cs-phoc`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/examples/cs-phoc/README.md): the two published CSV files of the CS-PHOC seal census (CC0), a prepared rule file with 23 field definitions of which `pup_count` is left open, and a prepared dataset description. The files are copied unchanged from the example kit in [fairmorph-validations](https://github.com/FAIRmorph/fairmorph-validations/blob/main/cs-phoc/validation/README.md) at the commit and with the SHA-256 recorded in `example.json`; there the Engine's archive is compared with the one the authors published. Release builds ship the folder as the Tauri resource `examples/`; a development build reads `examples/` of the checkout.

Expected with the [user guide](USER-GUIDE.md):

- New Engine project with **two original, unchanged source resources**, each identified by an Engine SHA-256.
- A content-addressed rule file selected in the project; a RUN refused with `approval_required` until `pup_count` is answered and confirmed and the rule set is approved.
- **No RUN** before clicking the RUN action.
- With the answer "No value recorded": one RUN with no changed value; its archive has 536 events and 16,940 occurrences (11,599 `absent`). After the answer "None present": a second RUN with exactly 200 changed cells (`cs-phoc-counts.csv`, column `pup_count`, the first in row 1446) and 17,140 occurrences, while the first RUN stays unchanged.
- The prepared dataset description as a draft; after confirmation a registered immutable revision and a separate approval decision. `eml.xml` exists only inside an exported archive.

The Workbench does not implement scientific mapping of a resource merely because it was imported. An input named `counts` is a technical role, **not** an `Occurrence`, `MeasurementOrFact` or population estimate; the meaning comes only from the confirmed rule file.

## 5. Test and assurance boundaries

| Command / workflow | Checks | Does not prove |
| --- | --- | --- |
| `pnpm check` | Svelte and TypeScript correctness | Real scientific user flow |
| `pnpm test:frontend` | Protocol validation and frontend project-setup rules | Native dialogs work on all systems |
| `pnpm test:rust` | Rust bridge safety, subprocess integration where configured | Desktop distribution is production-ready |
| `node scripts/test-run-export.mjs` | Real Engine CLI against synthetic originals: RUN, verified RUN view with a located finding, export refused without approved people, dataset metadata approval, Darwin Core Archive export, project verification | Completed graphical UI run, GBIF acceptance |
| `node scripts/test-example.mjs` | Real Engine CLI with the bundled example: refusal while `pup_count` is open, the documented answer (no change, 536 events, 16,940 occurrences), the other answer (200 located changes, 17,140 occurrences), first RUN unchanged | Completed graphical UI run, scientific approval of the prepared answers |
| `FAIRMORPH_ENGINE_EXECUTABLE=<bundled engine> node scripts/test-example.mjs` | The same example run with the PyInstaller-bundled Engine instead of the Engine in Python; the release workflow runs it on Linux and Windows (on Windows also with the Engine unpacked from the portable ZIP), and *Workbench CI* on every pull request and every push to `main` | Completed graphical UI run, the installers on a user's machine |
| `node scripts/sync-example.mjs --check` | Bundled example files equal the checksums in `example.json`; with `--validations`, also the Validations commit they come from | That the example's answers are scientifically confirmed |
| `node scripts/test-project-setup.mjs` | Real Engine CLI against synthetic originals: import hashes, deduplication, rule file registration and status, `approval_required` before confirmation, confirmation as a whole (open fields stay unconfirmed), field facts, an answer as a new revision with its parent, field confirmation, selection, no implicit RUN | Completed graphical UI run or real research validity |
| *Workbench CI* (GitHub Actions, every pull request and every push to `main`) | All rows above on Linux, the front-end and Rust checks also on Windows, and the bundled Engine on both; one check `required` passes only when every job passed | Native graphical workflows and publication approval |
| *Build and Publish Release* (every published release; by hand without publishing) | Engine tests and the front-end checks and tests with coverage on Linux, the bundled Engine through the example on Linux and Windows; the test reports, the front-end coverage and the logs of the example runs are attached to the release with the packages, listed in `SHA256SUMS` and attested | Native graphical workflows and publication approval |

The integration test intentionally verifies `completed_runs: 0` **during setup**. That is an expected and desirable result, not a failed RUN. A user can subsequently execute an explicitly selected and confirmed rule file through the Workbench interface; that separate step requires a live desktop review.

For scientific input, [fairmorph-validations](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md) runs a pinned Engine on the same CS-PHOC files and compares its Darwin Core Archive with the one the authors published, **without exercising this Workbench UI**.

## 6. Current limits and future UI scope

The Workbench follows the demonstrator path of the specification: a project from a prepared rule file, the questions about the fields that rule file leaves open, approval of the prepared decisions as a whole, RUN, result and audit view, dataset description, the export of a Darwin Core Archive with EML, and a changed answer with the list of RUNs. It bundles one example (CS-PHOC). There is **no** guided dialog for arbitrary fields yet, no filtering or paging of large audits, no mapping preview, no Data Package export in the app and no AI runtime.

The guided dialog must write field answers through the Engine as new rule file revisions and use the Engine's confirmations. The UI must not introduce separate scientific approval systems, silently infer species/counting meanings, or claim publisher review.

All interface texts are English and live in one catalog (`src/lib/i18n/en.ts`), so a translation is one file of the same shape.

## See also

- [Step-by-step Workbench user guide](USER-GUIDE.md)
- [FAIRmorph Engine usage and contracts](https://github.com/FAIRmorph/fairmorph-engine/blob/main/docs/README.md)
- [Independent CS-PHOC real-data evaluation](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md)
