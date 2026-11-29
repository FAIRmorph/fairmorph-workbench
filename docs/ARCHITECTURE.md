# FAIRmorph Workbench — Architecture, Contracts and Verification

**Scope:** Tauri 2/Rust + Svelte 5 **desktop proof of concept**. This document describes implemented behavior, not an abandoned implementation plan. The Workbench is not the generic Engine, an independent scientific reviewer, or an EML/DwC-A publication service.

## 1. Responsibilities

```text
User
  |
  v
Svelte Workbench UI
  |  (explicit source selection, project setup, template input bindings,
  |   dataset title draft and explicit confirmation, RUN and verify actions)
  v
Tauri/Rust allowlisted commands
  |  project and path checks; native file dialogs;
  |  local draft JSON writes; Engine subprocess + NDJSON event parsing
  v
FAIRmorph Engine (separate local Python package)
  |  immutable original object import and hashes; SQLite catalog;
  |  registered immutable rule file and metadata revisions;
  |  confirmation checks; RUN/2 Parquet + manifests; verification
  v
Local FAIRmorph project directory
```

**Authority is separated:** The Workbench may create or update **editable** draft files and request Engine operations, but must not edit immutable registered source objects, approved revision payloads, registered rule files, completed RUNs or Engine SQLite decisions directly. Field definitions and steps are read from project files by the Engine—not injected via UI CLI arguments. The only value the Workbench passes is the name of the confirming person.

The current interface uses a **bounded set of Engine commands**: `handshake`, `init-project`, `import-resource`, `register-rules`, `show-rules`, `confirm-rules`, `inspect-field`, `revise-field`, `select-rules`, `run`, `verify-project`, `show-dataset-metadata`, `stage-dataset-metadata`, `approve-dataset-metadata`. The Rust bridge validates the command, project path and returned NDJSON; it is not an arbitrary shell-command executor.

## 2. Implemented project lifecycle

| User action | Workbench writes or asks | Engine responsibility |
| --- | --- | --- |
| Create project | Explicit name, new path | Creates `project.json`, SQLite catalog and project structure |
| Import file | Explicit selected path and technical role | Registers source resource identity, stores original bytes and SHA-256 |
| Open existing project | Project folder with `project.json` | Current project resources are read from Engine-created import manifests |
| Select rule file template | Existing `fairmorph.rules/1` JSON with `resources`, `fields`, `steps`, `outputs` | Template is not executed; resource slots are explicitly bound |
| Save rule file draft | `configurations/drafts/rules.json` | No immutable revision or RUN yet |
| Register rule file | Calls Engine with draft path | Validates and stores the rule file content-addressed; nothing is confirmed |
| Show confirmation status | Calls Engine with returned SHA | Reports the rule set and every field revision with its confirmation |
| Confirm as a whole | Calls Engine with SHA and the confirming person's name | Records confirmations of the rule set and every defined field; open (`unresolved`) fields stay unconfirmed |
| Answer the questions about a field | Reads facts via `inspect-field`; writes the answers as one field definition to `configurations/drafts/field-answer.json` and calls `revise-field` | Reports cells, empty cells, zeros and samples without a suggestion; writes a new rule file revision with `parent_sha256`; the changed field is unconfirmed |
| Confirm one field | Calls Engine with SHA, field key and the confirming person's name | Records the confirmation of that field revision |
| Select rule file | Calls Engine with SHA | Pins the active rule file in `project.json` |
| Run/verify | Calls Engine with project path | Stops with `approval_required` while the rule set or a used field is unconfirmed; otherwise executes the selected rule file, persists verified artifacts and the value audit; verifies project |
| Save dataset title | `configurations/drafts/dataset-metadata.json` | Stages a **separate** immutable title revision when requested |
| Confirm dataset title | `configurations/drafts/dataset-metadata-approval.json` | Verifies the exact SHA/parent/reviewer and records approval |

**No automatic RUN and no automatic confirmation:** Importing, editing, registering or selecting a rule file does not start execution, and registering it confirms nothing. The RUN action is explicit; the Engine refuses it with `code: approval_required` and names what is unconfirmed until a person has confirmed the rule set and every field a step uses. The Workbench shows this message and the current confirmation status.

**No automatic approval:** Editing a title or saving a draft is not equivalent to approving it. A separate project-local decision and Engine validation are required. The Engine's approved current title revision may be included in later generic RUN snapshots. Earlier RUNs remain unchanged.

## 3. UI, subprocess and packaging

- Frontend: Svelte 5/SvelteKit, state and protocol validation using TypeScript and Zod.
- Desktop: Tauri 2/Rust, native file/folder dialog plugin, explicitly registered `tauri::command` handlers and controlled Engine process execution.
- Development transport: Python `-m fairmorph_engine.cli` launched from `FAIRMORPH_ENGINE_PYTHON` (or a sibling `fairmorph-engine/.venv`). The Engine must actually be importable by that interpreter.
- Release transport: expected prepackaged executable at Tauri resource `engine/fairmorph-engine` (Windows: `engine/fairmorph-engine.exe`). The Engine remains a console-capable CLI executable, but the Workbench's Windows Rust launcher suppresses the child console window while retaining piped stdout/stderr for JSON protocol and diagnostics. Its presence is a packaging prerequisite; successful packaged installation and interactive UI workflows must still be checked on target systems.
- Engine pin: [`ENGINE_REVISION`](https://github.com/FAIRmorph/fairmorph-workbench/blob/main/ENGINE_REVISION) names the one Engine commit that CI tests against and every release bundles. The release build copies it to `engine/ENGINE_REVISION` inside the packages and appends it to the release notes.
- Engine protocol: JSON-line progress and one result event; the UI validates the result and displays RUN ID, table names, row counts, columns and the audit counts (changed, rejected, findings). An Engine error `code` is kept as a prefix of the error message so the UI can recognise `approval_required`.
- Network boundary: a Content Security Policy (`app.security.csp` in `src-tauri/tauri.conf.json`) restricts the web view to bundled content and Tauri IPC; it loads no remote scripts, styles, fonts or data. Any future network access (for example retrieving data from an API) belongs in the Engine, runs only on explicit user action and is recorded like an import. `devCsp` additionally allows the local Vite reload websocket during `pnpm tauri dev`.

These restrictions are important: Workbench provides user interaction, while the **Engine owns scientific decisions, immutable revisions and RUN evidence**. A single input field directly passed to an EML compiler would bypass those boundaries and is not supported.

## 4. Concrete example and expected artifacts

The [user guide](USER-GUIDE.md) imports a two-row `events.csv` and a two-row `counts.csv`. The rule file template defines the `date` field of the events resource and a `table.select/1` step that uses it; it binds to the imported events resource.

Expected:

- New Engine project with **two original, unchanged source resources**, each identified by an Engine SHA-256.
- New content-addressed rule file SHA-256, an explicit confirmation with the person's name and explicit project selection.
- **No RUN** before clicking the RUN action.
- One executed RUN with `selected_events` containing exactly **two** rows and `id`, `date` columns.
- A `verified` project response after explicit integrity verification.
- If the optional title editor is used: draft JSON, registered immutable revision, and separate approval decision; **not** an automatically generated `eml.xml`.

The Workbench does not implement scientific mapping of the `counts` resource merely because it was imported. A technical role named `counts` is **not** an `Occurrence`, `MeasurementOrFact` or population estimate.

## 5. Test and assurance boundaries

| Command / workflow | Checks | Does not prove |
| --- | --- | --- |
| `pnpm check` | Svelte and TypeScript correctness | Real scientific user flow |
| `pnpm test:frontend` | Protocol validation and frontend project-setup rules | Native dialogs work on all systems |
| `pnpm test:rust` | Rust bridge safety, subprocess integration where configured | Desktop distribution is production-ready |
| `node scripts/test-project-setup.mjs` | Real Engine CLI against synthetic originals: import hashes, deduplication, rule file registration and status, `approval_required` before confirmation, confirmation as a whole (open fields stay unconfirmed), field facts, an answer as a new revision with its parent, field confirmation, selection, no implicit RUN | Completed graphical UI run or real research validity |
| Linux / Windows GitHub Actions | Platform-specific synthetic build/test checks | Native graphical workflows and publication approval |

The integration test intentionally verifies `completed_runs: 0` **during setup**. That is an expected and desirable result, not a failed RUN. A user can subsequently execute an explicitly selected and confirmed rule file through the Workbench interface; that separate step requires a live desktop review.

For scientific input, [fairmorph-validations](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md) tests a pinned Engine on original CS-PHOC census data and audits dataset-specific exports, **without exercising this Workbench UI**.

## 6. Current limits and future UI scope

The Workbench currently offers a bounded setup, confirmation of a prepared rule file as a whole, RUN execution, project verification and a dataset-title revision editor. The questions about a field are shown only for a field used by a step of a prepared rule file; there is **no** guided dialog for arbitrary fields yet, no audit view, no mapping preview, no publication export interface and no AI runtime.

The guided dialog must write field answers through the Engine as new rule file revisions and use the Engine's confirmations. The UI must not introduce separate scientific approval systems, silently infer species/counting meanings, or claim publisher review.

The current Svelte UI contains **German labels and messages**. English documentation records the actual behavior and gives matching control names; translating the UI itself would be a separate application change.

## See also

- [Step-by-step Workbench user guide](USER-GUIDE.md)
- [FAIRmorph Engine usage and contracts](https://github.com/FAIRmorph/fairmorph-engine/blob/main/docs/README.md)
- [Independent CS-PHOC real-data evaluation](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md)
