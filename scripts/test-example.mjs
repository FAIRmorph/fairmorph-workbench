/**
 * Engine CLI integration test for the bundled example (examples/cs-phoc): the path
 * the demonstrator takes with it. The prepared rule file is refused while
 * pup_count is open; with the answer of the CS-PHOC documentation nothing is
 * changed; with "an empty cell means no pups present" exactly the empty pup_count
 * cells are converted and the first RUN stays unchanged.
 * Run with: node scripts/test-example.mjs (Engine installed in Python), or with
 * FAIRMORPH_ENGINE_EXECUTABLE=<path> to drive a bundled (PyInstaller) Engine instead.
 * The project lies in a folder with spaces in its name, as people name them.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const python = process.env.FAIRMORPH_ENGINE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const bundled = process.env.FAIRMORPH_ENGINE_EXECUTABLE;
const engine = bundled
  ? { program: resolve(bundled), prefix: [], label: 'bundled Engine' }
  : { program: python, prefix: ['-m', 'fairmorph_engine.cli'], label: 'Engine in Python' };
const example = resolve('examples', 'cs-phoc');
const manifest = JSON.parse(readFileSync(join(example, 'example.json'), 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'fairmorph-example-integration-'));
const project = join(root, 'FAIRmorph projects', 'CS-PHOC example.fairmorph');
const drafts = join(project, 'configurations', 'drafts');
const tester = 'Automated test identity';

function cli(command, args = [], success = true) {
  const result = spawnSync(engine.program, [...engine.prefix, command, '--project', project, ...args], {
    encoding: 'utf8', timeout: 300_000, maxBuffer: 256 * 1024 * 1024
  });
  if (result.error) throw result.error;
  const results = (result.stdout || '').trim().split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line)).filter(event => event.event === 'result');
  assert.equal(results.length, 1, `Exactly one result for ${command}: ${result.stderr}`);
  assert.equal(results[0].status, success ? 'success' : 'error', `${command}: ${results[0].message}`);
  return success ? results[0].data : results[0];
}

function draft(name, document) {
  writeFileSync(join(drafts, name), JSON.stringify(document, null, 2) + '\n');
  return join(drafts, name);
}

const pupCount = {
  resource: 'counts', name: 'pup_count', type: 'integer', description: 'Pups counted in this survey.',
  constraints: { minimum: 0 }
};

try {
  cli('init-project', ['--name', 'CS-PHOC example']);
  mkdirSync(drafts, { recursive: true });

  // As the Workbench does: one original per rule file input, bound by input name.
  const rules = JSON.parse(readFileSync(join(example, manifest.rules), 'utf8'));
  for (const [input, file] of Object.entries(manifest.inputs)) {
    const imported = cli('import-resource', ['--source', join(example, file), '--role', input]);
    rules.resources[input] = { resource_id: imported.resource_id, format: rules.resources[input].format };
  }
  const { rules_sha256 } = cli('register-rules', ['--definition', draft('rules.json', rules)]);
  cli('confirm-rules', ['--rules-sha256', rules_sha256, '--confirmed-by', tester]);
  cli('select-rules', ['--rules-sha256', rules_sha256]);
  assert.match(cli('run', [], false).message, /Approval required: counts\/pup_count/, 'An open pup_count blocks the run');

  // The answer of the CS-PHOC documentation: an empty cell is no count, not zero.
  const documented = cli('revise-field', ['--rules-sha256', rules_sha256, '--definition', draft('answer.json', {
    ...pupCount, missingValues: [''],
    fairmorph: { status: 'defined', counting_unit: 'individual', zero_meaning: 'absence',
      missing_meanings: { '': 'No pup count recorded.' } }
  })]);
  cli('confirm-rules', ['--rules-sha256', documented.rules_sha256, '--confirmed-by', tester, '--field', 'counts/pup_count']);
  cli('select-rules', ['--rules-sha256', documented.rules_sha256]);
  const first = cli('run');
  assert.deepEqual(first.counts, { changed: 0, rejected: 0, finding: 0 });

  // The dataset description bundled with the example, confirmed as it is.
  draft('dataset-metadata.json', JSON.parse(readFileSync(join(example, manifest.dataset_metadata), 'utf8')));
  const staged = cli('stage-dataset-metadata');
  draft('dataset-metadata-approval.json', {
    schema_version: 'fairmorph.dataset-metadata-approval/1', decision: 'approve',
    revision_sha256: staged.revision_sha256, confirmed_by: tester
  });
  assert.equal(cli('approve-dataset-metadata').metadata.creators.length, 6);

  const archive = cli('export-dwca', ['--run-id', first.run_id]);
  const rows = Object.fromEntries(archive.tables.map(table => [table.row_type, table.rows]));
  assert.deepEqual(rows, { Event: 536, Occurrence: 16940 });
  assert.deepEqual([archive.derived_terms[0].absent, archive.derived_terms[0].present], [11599, 5341]);

  // The other answer: an empty pup_count cell means no pups present and is read as 0.
  const other = cli('revise-field', ['--rules-sha256', documented.rules_sha256, '--definition', draft('answer.json', {
    ...pupCount, missingValues: [],
    fairmorph: { status: 'defined', counting_unit: 'individual', zero_meaning: 'absence',
      conversions: { '': { value: 0, meaning: 'No pups present.' } } }
  })]);
  cli('confirm-rules', ['--rules-sha256', other.rules_sha256, '--confirmed-by', tester, '--field', 'counts/pup_count']);
  cli('select-rules', ['--rules-sha256', other.rules_sha256]);
  const second = cli('run');
  assert.deepEqual(second.counts, { changed: 200, rejected: 0, finding: 0 });
  const changed = cli('show-run', ['--run-id', second.run_id]).entries.filter(entry => entry.kind === 'changed');
  assert.ok(changed.every(entry => entry.source_column === 'pup_count' && entry.after.value === 0));
  assert.equal(changed[0].source_row, 1446);
  const secondArchive = cli('export-dwca', ['--run-id', second.run_id]);
  assert.equal(secondArchive.tables.find(table => table.row_type === 'Occurrence').rows, 17140);
  assert.equal(secondArchive.derived_terms[0].absent, 11799);

  // The first RUN is unchanged and still verifies.
  assert.deepEqual(cli('show-run', ['--run-id', first.run_id]).counts, { changed: 0, rejected: 0, finding: 0 });
  assert.equal(cli('list-runs').runs.length, 2);
  console.log(`Example integration PASS (${engine.label}): refused while open / documented answer: 536 events, 16,940 `
    + `occurrences, 0 changes / other answer: 200 located changes, 17,140 occurrences / first RUN unchanged`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
