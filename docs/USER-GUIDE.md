# FAIRmorph Workbench — User Guide

This guide is for people who want to **operate the currently implemented desktop proof of concept** without knowing its development history. Workbench controls a separately installed local FAIRmorph Engine. Scientific interpretation and data publication are **not** automated by the UI.

**Coverage:** Create or open a project with a prepared rule file and two sample CSVs, answer the questions about one open field, approve the prepared decisions, run, read the result in plain words and the audit, describe the dataset and save a Darwin Core Archive with EML, then change the answer and compare both runs.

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

The Workbench checks the Engine when it starts. The header shows the open project, the name you confirm with and the Engine version, or a message if the Engine cannot be started. A successful check confirms that the local Engine process can be launched; it does not confirm the scientific validity of any dataset.

## 2. The steps

On the start page, enter **Your name** once; it is required before you open or create a project. It is recorded with every confirmation you give in this session and stays on your computer. Then open an existing project or create a new one. With a project open, the left side lists the steps of the path; each step is labelled *Demonstrated* (works in this proof of concept with real processing; not the final interface), *Prepared* (prepared once for the example, reviewed and approved by you) or *Partial*, and a placeholder is labelled *Planned*. A step stays unavailable until what it needs exists. **Continue** at the end of each step leads to the next one. **Open or create another project** returns to the start page.

| Step | What you do |
| --- | --- |
| 1 Project and data | Check the imported originals and the rule file |
| 2 Answer the questions | Answer what an open field means and confirm the answer |
| 3 Approve the prepared decisions | Review all other decisions and approve them as a whole |
| 4 Run | Start the run |
| 5 Result and audit | Read the result in plain words and the audit |
| 6 Export | Describe the dataset, then create and save a Darwin Core Archive |
| 7 Change the answer | Change the answer, run again and compare the runs |

## 3. Create a project

Create two UTF-8 CSVs and a rule file on disk **outside** the intended project folder.

**`events.csv`**

```csv
id,date
1,2026-01-01
2,2026-01-02
```

**`counts.csv`**

```csv
id,event_id,count
1,1,0
2,1,4
3,2,
```

A rule file (`fairmorph.rules/1`) holds every decision a run depends on: field definitions, steps and the Darwin Core mapping. In the funded development the Workbench writes it from your answers; for now you start from a prepared one. Save the following as `survey-rules.json`. It defines the `date` field, leaves the `count` field open (`"status": "unresolved"`) and maps the events to Darwin Core:

```json
{
  "schema_version": "fairmorph.rules/1",
  "title": "Synthetic survey",
  "resources": {
    "events": { "resource_id": "REPLACED_WHEN_THE_PROJECT_IS_CREATED", "format": "csv" },
    "counts": { "resource_id": "REPLACED_WHEN_THE_PROJECT_IS_CREATED", "format": "csv" }
  },
  "fields": [
    {
      "resource": "events",
      "name": "date",
      "type": "date",
      "description": "Date of the survey event.",
      "fairmorph": { "status": "defined" }
    },
    {
      "resource": "counts",
      "name": "count",
      "type": "integer",
      "fairmorph": { "status": "unresolved" }
    }
  ],
  "steps": [
    {
      "id": "select_events",
      "operator": "table.select/1",
      "inputs": ["events"],
      "output": "selected_events",
      "parameters": { "columns": ["id", "date"] },
      "purpose": "Keep the event identifier and date.",
      "uses": ["events/date"]
    },
    {
      "id": "select_counts",
      "operator": "table.select/1",
      "inputs": ["counts"],
      "output": "selected_counts",
      "parameters": { "columns": ["id", "event_id", "count"] },
      "purpose": "Keep the count identifier, its event and the count.",
      "uses": ["counts/count"]
    }
  ],
  "outputs": ["selected_events", "selected_counts"],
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

Under **New project**:

1. Enter a **project name**, e.g. `Synthetic survey`, and **choose a location**. The Workbench shows the new project folder, named after the project; an existing folder is never overwritten.
2. **Choose the rule file**. The Workbench shows how many field definitions and steps it has and asks for one file per input it declares.
3. Choose `events.csv` for `events` and `counts.csv` for `counts`.
4. Click **Create project**.

The Engine creates the project folder, imports both originals **unchanged** (each identified by its SHA-256 checksum), stores the rule file in the project and selects it. Nothing is confirmed and no run is started.

To continue later, use **Open project folder …** and choose the project folder (the one with `project.json`). The imported originals, the current rule file with its confirmations, the dataset description and all runs load automatically.

## 4. Answer the questions about an open field

**Answer the questions** lists the fields the rule file left open. A step that uses an open field blocks the run with *approval required*. Click **Answer the questions** next to `counts/count`:

1. The Workbench shows facts from the imported file: here 3 cells, 1 with `0`, 1 empty, and the values found. It offers **no suggested answer**.
2. Answer what the field holds and what is counted, what `0` means, what an empty cell means, the data type and, for numbers, the limits – for a count, for example, whole numbers with a minimum of 0. For an empty cell choose either **No value recorded – stays missing, not 0** or, for a number field, **None present – read as 0**. The second answer is a recorded conversion. Describe the meaning in your own words in both cases.
3. Click **Confirm answer as …**. The Engine writes a new rule file revision that names the previous one as its parent, records your confirmation of the answer and selects the new revision. The previous revision stays unchanged; the other confirmations carry over.

Values outside a limit are kept and reported as findings in the audit; values that do not match the data type are rejected and listed with their original text.

## 5. Approve the prepared decisions

**Approve the prepared decisions** (*Prepared*) shows everything else in the rule file as readable answers, in a box marked *From the rule file*: every field definition (description, data type and limits, meaning of `0`, missing values, basis), the Darwin Core mapping and, collapsed, the processing steps with their purpose. The Workbench shows this content as written and adds nothing of its own. A dashed box marks the guided dialog for every field as *Planned*. Click **Approve as a whole as …**: the Engine records your confirmation of the rule set and of every defined field of this revision. A field that is still open stays unconfirmed; the Workbench names it.

## 6. Run, result and audit

Under **Run**, the Workbench names the rule file revision and the answer revision it will use. Click **Start run**. The Workbench passes only the project path; the Engine uses the selected rule file and checks the confirmations. While the rule set or a field a step uses is unconfirmed, the Engine refuses with *approval required*; the Workbench explains this and links to the questions and the prepared decisions.

**Result and audit** opens after the run:

- **The result in words**: that the run was verified (recomputed from the unchanged originals and the confirmed rule file), the rule file and rule set revision, and for each confirmed field its **answer revision**, who confirmed it and when, how many cells were read, how many zeros were kept as zero, how many cells a confirmed conversion changed, how many missing cells were kept as missing (not as zero), how many values could not be read and how many lie outside the confirmed limits; below that, what each step did and the totals.
- **Audit**: *Per field* (read, changed, unchanged, rejected, outside limits), *Per step* (records in and out, left out, values changed) and *Entries*, each with kind, rule, file, row, column and the value before and after. Rows count in the original file; the header is row 1. Large audits show the first 1000 entries; filtering and paging are planned.

For the example with the answer "No value recorded" the run keeps 2 events and 3 counts, with 0 changed values: the empty cell stays missing.

## 7. Describe the dataset and export

**Export** (*Partial*) has two parts.

**Dataset description**: title (5–255 characters), optional abstract and licence, the creator's surname (given name, organisation and ORCID optional) and a contact (by default the creator). Click **Confirm description as …**: the Engine records a new revision of the dataset description with your confirmation. Nothing is filled in for you. A changed description becomes a further revision; earlier runs keep the one they used.

**Darwin Core Archive with EML**: click **Create and save archive …**. The Engine builds `exports/<export-id>/package/dwca.zip` from the shown run, the `mappings` of its rule file and the confirmed dataset description; then choose where to save a copy. For the example the archive holds `event.csv` with 2 records, `meta.xml` and `eml.xml`; the EML `methods` section names the run, the rule file, the answer revisions with their counts and the steps' purposes. `eml.xml` is validated against the EML 2.2.0 schema and `meta.xml` against the TDWG text schema; the archive is **not** checked against a GBIF profile or the Darwin Core term list.

If an Occurrence table maps `individualCount`, the Engine adds `occurrenceStatus` from the confirmed meaning of zero: `absent` for a count of `0` and `present` above, for counts from fields whose `0` is confirmed as "counted, none found". The Workbench states both numbers after the export.

## 8. Change the answer and compare the runs

Under **Change the answer**, click **Change the answer for counts/count** and choose **None present – read as 0** for empty cells. After confirming, start a new run. It converts exactly the one empty cell; the audit lists it with file `counts.csv`, row 4, column `count`, empty before and `0` after. The first run stays unchanged.

**Runs of this project** lists every run, newest first, with its start time, rule file, the answer revision of every field whose answer differs between runs (with how many cells it converted) and the counts of changed, rejected and out-of-limit values. **Show** opens a run in the result and audit view.

## 9. What you should see (and what you should not)

| Action | Expected visible evidence | What it does **not** establish |
| --- | --- | --- |
| Create project | Imported originals with checksums; the rule file revision | Semantic field definitions or confirmations |
| Confirm an answer | New answer revision with your name and the time | Scientific correctness of the answer |
| Approve as a whole | The rule set and every defined field approved with your name | Successful execution |
| Run | Result in words and audit, run verified | Population estimates or domain entity records |
| Confirm the dataset description | Your confirmation with the time | Confirmed field definitions or mappings |
| Create and save archive | Export ID, records per table, schema validation of EML and `meta.xml` | Acceptance by GBIF or another portal |

## 10. Run the checks independently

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

The Node integration tests create temporary synthetic CSVs and invoke the actual Engine CLI: import checksums and source immutability, rule file registration, refusal of an unconfirmed rule file with `approval_required`, confirmation as a whole (open fields stay open), an answer as a new revision with field confirmation, a run with its verified view, the export and a changed answer with a second run. They are **not** a test of the graphical application or native dialogs. CI separately runs Linux frontend/Rust checks, Windows checks and the pinned Engine integration.

For genuine scientific input and full recorded-data checks, see [FAIRmorph validations](https://github.com/FAIRmorph/fairmorph-validations/blob/main/docs/CS-PHOC-REPRODUCTION-AND-RESULTS.md). That test exercises the Engine and dataset-specific validation scripts – not the Workbench UI.

## 11. Limitations and troubleshooting

- **Engine not available:** Ensure a compatible Engine is installed into the interpreter identified by `FAIRMORPH_ENGINE_PYTHON` or the expected sibling virtual environment. Start from the Workbench directory.
- **Create project disabled:** Enter a project name, choose a location and a rule file, and choose one file for every input of the rule file. The project folder must not exist yet.
- **Project without rule file:** If creating a project stopped part-way, the project opens as it is; choose the rule file under *Project and data*. Its inputs are connected to the imported files of the same role.
- **Approval required:** Answer and confirm the open fields, and approve the prepared decisions as a whole.
- **Confirm buttons disabled:** Enter your name.
- **Export refused:** The rule file of the run needs `mappings.dwca`, and the confirmed dataset description needs a creator and a contact. Every core record needs an identifier.
- **Release executable missing:** Development mode requires a Python interpreter; a production build expects a bundled Engine executable. See [architecture](ARCHITECTURE.md).

**Scope reminder:** The Workbench asks the questions only for fields a prepared rule file leaves open; the guided dialog for every field, re-application to new files, preview, filtering of large audits and other exports are planned. It uploads nothing and does not interpret data with AI. The [Engine](https://github.com/FAIRmorph/fairmorph-engine) stores rule files and confirmations; the Workbench sends what the person decides.
