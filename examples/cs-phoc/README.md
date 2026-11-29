# CS-PHOC example

The example of the Workbench demonstrator: real seal census data with a prepared rule file in which one question is left open. *Start with the example* on the start page fills in the rule file and the two files; you choose a project name and a location.

This folder is example content, not part of the product: the Workbench lists what is bundled here and knows no dataset by name.

| File | Contents |
| --- | --- |
| `cs-phoc-events.csv` | 322 surveys: dates, number of survey days, whether Punta San Telmo was surveyed |
| `cs-phoc-counts.csv` | 2,144 count records: species and location per survey, ten count columns by life stage and sex |
| `rules.json` | The prepared rule file: 23 field definitions with `pup_count` left open, the processing steps and the Darwin Core mapping |
| `dataset-metadata.json` | The prepared dataset description (title, creators, abstract, licence, contact) from the authors' published metadata; you check and confirm it before the export |
| `LICENSE-CC0-1.0` | The licence of the data |
| `example.json` | Which file is which, the source commit and the SHA-256 of every file |

## Where the files come from

All files are copied unchanged from the CS-PHOC example kit in [fairmorph-validations](https://github.com/FAIRmorph/fairmorph-validations/tree/main/cs-phoc/example), at the commit named in `example.json`. There, the same files run through the Engine with the answer documented by the authors, and the resulting Darwin Core Archive is compared term by term with the archive the authors published. The Workbench CI checks that the files here equal that commit and runs the example with both answers.

To take a newer kit: `node scripts/sync-example.mjs --validations <path to a fairmorph-validations checkout> [--revision <commit>]`.

## What the example shows

| Answer for `pup_count` | Result |
| --- | --- |
| None yet | The run is refused: *approval required* |
| An empty cell means no count was recorded (as documented by the authors) | 536 events and 16,940 occurrences, 11,599 of them `absent`; no value changed |
| An empty cell means no pups were present | A new run with 200 changed values, each with file, row and column (the first: row 1446); 17,140 occurrences, 11,799 `absent`; the first run stays unchanged |

## Data and citation

The two CSV files are the published files of the CS-PHOC dataset, byte for byte as in [`us-amlr/cs-phoc@64f0b77`](https://github.com/us-amlr/cs-phoc/tree/64f0b77e631c711c681306bbb56a7636ae91a471/data/manuscript), licensed **CC0 1.0** by the authors. CC0 does not require attribution, but please cite the dataset and the publication:

- Woodman S M, Borras-Chavez R, Goebel M E, Torres D, Aguayo A, Krause D J (2026). *CS-PHOC: weekly census counts of Southern Ocean phocids at Cape Shirreff, Livingston Island.* Version 2.4. SCAR - AntOBIS. https://doi.org/10.48361/gklk1u
- Woodman, S.M. et al. CS-PHOC: weekly census counts of Southern Ocean phocids at Cape Shirreff, Livingston Island. *Sci Data* 11, 895 (2024). https://doi.org/10.1038/s41597-024-03744-9

The rule file and its field descriptions were written for FAIRmorph, with AI assistance where marked; the CS-PHOC authors did not write, review or endorse them. An archive you export from the demonstrator is your own derived work, not the authors' published dataset.
