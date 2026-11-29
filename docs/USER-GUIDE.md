# FAIRmorph Workbench — User Guide

This guide is for people who want to **operate the currently implemented desktop proof of concept** without knowing its development history. Workbench controls a separately installed local FAIRmorph Engine. Scientific interpretation and data publication are **not** automated by the UI.

**Coverage:** Create/open a project, import two sample CSVs, register, confirm and select a prepared rule file, run it explicitly, read the result in plain words and the audit, verify the project, confirm dataset metadata and save a Darwin Core Archive with EML.

## 1. Install and start

You need:

- **Node.js 22+** and **pnpm** (the Workbench's package manager).
- **Rust/Cargo** stable and [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system.
- **Python 3.11+** with a compatible local checkout of [FAIRmorph Engine](https://github.com/FAIRmorph/fairmorph-engine).
- A desktop environment with native Tauri dialogs and a writable directory for projects.

Install the Engine **in a separate directory**, for example as a sibling of Workbench:

```bash
git clone https://github.com/FAIRmorph/fairmorph-engine.git
cd fairmorph-engine
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -e .
python -m fairmorph_engine.cli handshake
```

Open a **separate sibling checkout** of Workbench and run its development server:

```bash
cd ..
git clone https://github.com/FAIRmorph/fairmorph-workbench.git
cd fairmorph-workbench
pnpm install --frozen-lockfile
pnpm check
pnpm tauri dev
```

**Important:** Execute the Workbench commands from the Workbench checkout, **not** from the Engine checkout. If the two folders are not siblings, set `FAIRMORPH_ENGINE_PYTHON` to the **absolute path of the Engine virtual environment's Python executable** before starting Tauri, for example:

```bash
export FAIRMORPH_ENGINE_PYTHON=/absolute/path/fairmorph-engine/.venv/bin/python
pnpm tauri dev
```

On Windows PowerShell use `$env:FAIRMORPH_ENGINE_PYTHON = 'C:\path\fairmorph-engine\.venv\Scripts\python.exe'`.

The **development** launcher resolves a sibling Engine interpreter or `FAIRMORPH_ENGINE_PYTHON`. A **release build** looks for an Engine executable bundled in the Tauri `engine/` resources; completing a development run does **not** imply a distributable installer has been validated.

The Workbench opens with a **Connection** section (currently labelled `Engine-Verbindung`). Click **Check Connection** (`Verbindung prüfen`). A successful handshake confirms that the local Engine process can be launched; it does not confirm the scientific validity of any dataset.

## 2. Create a project and import unchanged source files

Create two UTF-8 CSVs on disk **outside** the intended new project folder.

**`events.csv`**

```csv
id,date
1,2026-01-01
2,2026-01-02
```

**`counts.csv`**

```csv
id,count
1,0
2,4
```

In **New Project / Setup** (currently `Neues Projekt · Einrichtung`):

1. Enter a **project name**, e.g. `Synthetic Survey`.
2. Select an **existing parent folder** using the folder dialog, or provide an absolute directory.
3. Enter a **new, nonexistent child folder** name, e.g. `synthetic.fairmorph`.
4. Click **Create Project** (`Projekt anlegen`). The Engine creates `project.json`, the SQLite catalog and project subdirectories.
5. Use **Choose Files** (`Dateien auswählen`) to add both CSVs. For each file, choose its **technical resource role**: `events` for `events.csv` and `counts` for `counts.csv`. The UI does **not** guess roles, and import is disabled until all pending files have an explicit role.
6. Choose **Import Original Files** (`Originaldateien importieren`).

**Expected result:** Two imported resources, each with a real Engine `resource_id` and SHA-256. The two original CSVs are **unchanged** and are stored as immutable content-addressed objects inside the project. There is **no RUN yet**, and **no scientific mapping, biological entity or metadata approval** has been inferred.

For an already created FAIRmorph project, select its existing folder under **Project** (`Projekt`) or provide the path, then use **Load Project Resources** (`Projektressourcen laden`) when necessary. Existing projects must contain a valid `project.json`; selecting a source directory is not the same as selecting a FAIRmorph project.

## 3. Configure and confirm a rule file

A rule file (`fairmorph.rules/1`) holds the field definitions and the declarative steps a RUN depends on. The current Workbench does **not** write field definitions; it uses a prepared rule file **template**, binds its resources to imported files and lets you confirm it. It preserves the template's field definitions and steps.

Save the following as `select-events-rules.json` **outside** the FAIRmorph project (it is a template to pick in a file dialog). It defines the `date` field of the events file, keeps two columns and maps them to Darwin Core:

```json
{
  "schema_version": "fairmorph.rules/1",
  "resources": {
    "events": {
      "resource_id": "REPLACE_WHEN_SELECTED_IN_UI",
      "format": "csv"
    }
  },
  "fields": [
    {
      "resource": "events",
      "name": "date",
      "type": "date",
      "description": "Date of the survey event.",
      "fairmorph": { "status": "defined" }
    }
  ],
  "steps": [
    {
      "id": "select_events",
      "operator": "table.select/1",
      "inputs": ["events"],
      "output": "selected_events",
      "parameters": {
        "columns": ["id", "date"]
      },
      "purpose": "Keep the event identifier and date.",
      "uses": ["events/date"]
    }
  ],
  "outputs": ["selected_events"],
  "mappings": {
    "dwca": {
      "core": {
        "row_type": "Event",
        "table": "selected_events",
        "id": "id",
        "terms": { "eventID": "id", "eventDate": "date" }
      }
    }
  }
}
```

The `mappings` part names which output columns are which Darwin Core terms. It belongs to the rule set and is confirmed with it; the Workbench only uses it for the export.

In **Configure Rule File** (`Regeldatei konfigurieren`):

1. Click **Choose Rule File Template (JSON)** (`Regeldatei-Vorlage auswählen (JSON)`) and select the file.
2. For the declared input `events`, explicitly choose the imported `events.csv` resource and set format to `csv`.
3. Click **1. Save Draft** (`1. Entwurf speichern`). This writes only the editable project draft `configurations/drafts/rules.json`.
4. Click **2. Register Rule File** (`2. Regeldatei registrieren`). The Engine validates the rule file, stores it content-addressed and returns a 64-character `rules_sha256`. **Nothing is confirmed yet.** The **Confirmation Status** (`Bestätigungsstatus`) shows the rule set and the field `events/date` as unconfirmed.
5. Enter your name under **Confirming Person** (`Bestätigende Person`) and click **3. Confirm Rule File as a Whole** (`3. Regeldatei als Ganzes bestätigen`). The Engine records a confirmation with your name and the time for the rule set and every defined field; fields marked `unresolved` cannot be confirmed and stay open.
6. Click **4. Select Rule File** (`4. Regeldatei auswählen`). The Engine marks the registered rule file as active for the project.

**Expected result:** A registered, confirmed and selected rule file SHA-256 is visible; the template's fields and steps are unchanged and the Engine owns the registered rule file. **No RUN has started simply because a rule file was registered, confirmed or selected.**

If you select the rule file without confirming it, the RUN is refused: the Engine reports *approval required* and names the unconfirmed rule set or fields, and the Workbench refreshes the confirmation status.

### Answer the questions about an open field

A prepared rule file can leave a field open (`"fairmorph": {"status": "unresolved"}`) when its meaning still has to be decided. Such a field cannot be confirmed, and a step that uses it blocks the RUN with *approval required*. In the confirmation status, click **Answer Questions** (`Fragen beantworten`) next to the field:

1. The Workbench shows facts from the imported file: the number of cells, how many hold `0`, how many are empty, and the most frequent values. It offers **no suggested answer**.
2. Answer what the field holds and what is counted, what `0` means, what an empty cell means (if there are empty cells), the data type and, for numbers, the limits – for a count, for example, whole numbers with a minimum of 0. For an empty cell choose either **No value recorded** (`Kein Wert erfasst`): it stays missing, not `0`; or, for a numeric field, **None present** (`Keine vorhanden`): it is read as `0`. The second answer is a confirmed conversion; the next RUN converts exactly the empty cells and lists each one in the audit with file, row and column, empty before and `0` after. Describe the meaning in your own words in both cases.
3. Click **Save Answer as New Revision** (`Antwort als neue Revision speichern`). The Engine writes a new rule file that names the previous one as its parent; the previous rule file is unchanged. The rule set and the other fields keep their confirmations; the answered field is unconfirmed.
4. Click **Confirm Field** (`Feld bestätigen`) with your name, then **4. Select Rule File** (`4. Regeldatei auswählen`) to make the new revision active.

Values outside a limit are kept and reported as findings in the RUN's audit; values that do not match the data type are rejected and listed with their original text. **Change Answer** (`Antwort ändern`) repeats the steps for a defined field and produces a further revision. Run again after confirming and selecting it: the new RUN uses the new answer, the earlier RUN stays as it was.

## 4. Execute and verify a RUN

In **Execute RUN/2** (`RUN/2 ausführen`), click **Start RUN** (`RUN starten`) **after** confirming and selecting the rule file. The Workbench passes only the project path to the Engine's `run`; the Engine uses the project's selected rule file and checks its confirmations.

**Expected output for the two-record example:**

| Output table | Rows | Columns |
| --- | ---: | --- |
| `selected_events` | **2** | `id`, `date` |

The UI shows the generated `run_id` and the table summary. Do **not** expect a fixed RUN ID; it is generated at execution time. On disk the Engine stores its completed, checksummed RUN under `runs/<run-id>/`, with a manifest, input/configuration snapshots, output Parquet and audit evidence.

The Workbench then asks the Engine for the verified RUN and shows two views:

- **Result in Words** (`Ergebnis in Worten`): that the RUN was verified, the rule file and rule set revision, and for each confirmed field its **answer revision**, who confirmed it and when, how many cells were read, how many zeros were kept as zero, how many missing cells were kept as missing (not as zero), how many values could not be read and how many lie outside the confirmed limits. Below that, what each step did and the totals. Here: `events/date`, 2 cells read, 0 rejected, 0 outside limits.
- **Audit** (`Audit`): counts per field (read, changed, unchanged, rejected, outside limits) and per step (records in and out, left out, values changed), and every individual entry with kind, rule, file, row, column and the value before and after. Here there are no entries. Rows count in the original file; the header is row 1. Large audits show the first 1000 entries; filtering and paging are planned.

**RUNs of this Project** (`RUNs dieses Projekts`) lists every RUN, newest first, with its start time, rule file, the counts of changed, rejected and out-of-limit values and – for every field whose answer differs between RUNs – the answer revision and how many cells it converted. **Show** (`Anzeigen`) opens an earlier RUN in the result and audit views. The list appears as soon as an existing project with RUNs is opened.

Click **Verify Project Integrity** (`Projektintegrität prüfen`): the Engine's `verify-project` should report a **verified** project. This confirms specified technical integrity checks only. It is **not** a declaration that the source's biological meaning was confirmed.

## 5. Edit and confirm the dataset metadata

The dataset metadata describe the dataset in the EML of an export: title, abstract, licence, the creating person and the contact person. A Darwin Core Archive needs at least a creator and a contact. With the project open:

1. Use **Load Project Metadata** (`Projektmetadaten laden`) to read the currently effective revision, if any.
2. Enter a title in **Dataset Title** (`Datensatztitel`, about **5–255 characters**), optionally an abstract and a licence, and the creating person's surname (given name, organisation and ORCID are optional). Leave **The creating person is also the contact person** (`Die erstellende Person ist auch die Kontaktperson`) checked or enter a separate contact.
3. Click **1. Save Draft** (`1. Entwurf speichern`). The Workbench writes an editable project-local draft file.
4. Click **2. Register Revision** (`2. Revision registrieren`). The Engine validates the draft and returns a content-addressed revision SHA-256. **This is not approval.**
5. Read that exact staged revision and enter the **actual responsible confirming user identity**; then explicitly confirm/approve it. The Workbench writes a separate approval-decision draft; the Engine validates and records the approval and current revision pointer.

A subsequent **new** RUN snapshots the approved revision; an export uses the revision approved at export time and records it. Earlier RUNs retain their original snapshots. The metadata are descriptive, **not** inferred from the data. Confirming them does not approve field definitions, mappings or a publication.

## 6. Save a Darwin Core Archive with EML

Under **Darwin Core Archive with EML** (`Darwin Core Archive mit EML`, marked *Partial*), click **Create Archive** (`Archiv erzeugen`). The Engine builds `exports/<export-id>/package/dwca.zip` from the RUN, the `mappings` of its rule file and the approved dataset metadata. For the example the archive holds `event.csv` with 2 records, `meta.xml` and `eml.xml`; the EML `methods` section names the RUN, the rule file, the answer revision of `events/date` with its counts and the step's purpose. The audit stays in the project.

If an Occurrence table maps `individualCount`, the Engine adds `occurrenceStatus` from the confirmed meaning of zero: `absent` for a count of `0` and `present` above, for counts from fields whose `0` is confirmed as "counted, none found". Counts from other fields get no status; the Workbench states both numbers after the export.

Click **Save Archive …** (`Archiv speichern …`) and choose a place outside the project folder. `eml.xml` is validated against the EML 2.2.0 schema and `meta.xml` against the TDWG text schema; the archive is **not** checked against a GBIF profile or the Darwin Core term list. Without approved dataset metadata with a creator and a contact the Engine refuses the export and names what is missing.

The Engine retains the authoritative immutable revisions and SQLite review records. Manually editing a JSON file or clicking Save does not alter an approved revision.

## 7. What you should see (and what you should not)

| Action | Expected visible evidence | What it does **not** establish |
| --- | --- | --- |
| Connect | Engine handshake/version information | Data or publication validation |
| Import | Resource IDs, original file checksums | Semantic field definitions |
| Register, confirm and select rule file | 64-character registered SHA-256; confirmation status with your name | Successful execution or scientific correctness of the definitions |
| Execute RUN | Generated RUN ID; `selected_events` with two rows; result in words and audit | Population estimates or domain Entity records |
| Verify | Engine reports `verified` | Research-author endorsement |
| Stage dataset metadata | New immutable revision SHA | Approved metadata |
| Confirm dataset metadata | Explicit approval and current revision | Confirmed field definitions or mappings |
| Create and save archive | Export ID, records per table, schema validation of EML and `meta.xml` | Acceptance by GBIF or another portal |

## 8. Run the checks independently

From the **Workbench** repository:

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test:frontend
pnpm test:rust
```

With the compatible Engine installed and its interpreter selected:

```bash
node scripts/test-project-setup.mjs
node scripts/test-run-export.mjs
```

The Node integration test creates temporary synthetic CSVs, invokes the actual Engine CLI, tests SHA-256 and source immutability, registers a rule file, checks that an unconfirmed rule file is refused with `approval_required`, confirms it as a whole (open fields stay open), answers an open field as a new revision and confirms that field, selects the rule file, and verifies that project setup **does not execute a RUN**. It is **not** a test of the full visual Tauri application or manual native dialogs. CI separately runs Linux frontend/Rust checks, Windows checks, and the pinned Engine setup integration where configured.

For genuine scientific input and full recorded-data checks, see [FAIRmorph validations](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md). That test exercises the Engine and dataset-specific validation scripts—not the Workbench UI.

## 9. Limitations and troubleshooting

- **Engine connection fails:** Ensure a compatible Engine is installed into the interpreter identified by `FAIRMORPH_ENGINE_PYTHON` or the expected sibling virtual environment. Start from the Workbench directory.
- **Create Project disabled:** Provide nonempty name, parent directory and a valid, new folder name. A project folder must not already exist.
- **Import disabled:** Assign a supported explicit role to every selected pending file.
- **Cannot configure a rule file:** Select/open a valid project, load imported resources, and pick a valid `fairmorph.rules/1` template (every step with `purpose` and `uses`) with every declared input bound.
- **RUN disabled:** Register and **select** the rule file in the currently opened project; registration alone does not launch or authorize a RUN.
- **Approval required:** Confirm the rule file as a whole with your name. A field marked `unresolved` cannot be confirmed; if a step uses it, the rule file needs a new revision with a complete definition.
- **Metadata approval unavailable:** Load the metadata state, save a draft, stage its actual revision, and provide a responsible user identity. An unconfirmed draft remains unapproved.
- **Export refused:** The rule file of the RUN needs `mappings.dwca`, and the approved dataset metadata need a creator and a contact. Every core record needs an identifier.
- **Project verification fails:** Check the Engine's error result; do not rewrite imported source objects or completed RUN files.
- **Release executable missing:** Development mode requires a Python interpreter; a production build expects a separately bundled Engine executable. See [architecture](ARCHITECTURE.md).

**Current UI localization:** Some user-facing UI text is still in German. This guide uses English names with the actual German labels in parentheses for navigability. This documentation update does not translate the application interface.

**Scope reminder:** The current Workbench does not yet ask the guided questions about field meanings for any field, list earlier RUNs, upload anything or interpret data with AI. The [Engine](https://github.com/FAIRmorph/fairmorph-engine) owns rule files and confirmations; future UI support must invoke them without inventing a separate approval system.
