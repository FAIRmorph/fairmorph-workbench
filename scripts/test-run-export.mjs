/**
 * Data-independent Engine CLI integration test for the Workbench result, audit and
 * export sequence: run -> show-run -> dataset metadata -> export-dwca, then a changed
 * empty-cell answer -> revise-field -> confirm the field -> new RUN -> list-runs.
 * Uses synthetic inputs only. Run with: node scripts/test-run-export.mjs
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const python = process.env.FAIRMORPH_ENGINE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const root = mkdtempSync(join(tmpdir(), 'fairmorph-run-export-integration-'));
const project = join(root, 'synthetic.fairmorph');
const drafts = join(project, 'configurations', 'drafts');

function cli(command, args = [], success = true) {
  const result = spawnSync(python, ['-m', 'fairmorph_engine.cli', command, '--project', project, ...args], {
    encoding: 'utf8', timeout: 60_000
  });
  if (result.error) throw result.error;
  const results = (result.stdout || '').trim().split(/\r?\n/).filter(Boolean)
    .map(line => JSON.parse(line)).filter(event => event.event === 'result');
  assert.equal(results.length, 1, `Exactly one result for ${command}: ${result.stdout}; ${result.stderr}`);
  assert.equal(results[0].status, success ? 'success' : 'error', `${command}: ${results[0].message}`);
  return success ? results[0].data : results[0];
}

function draft(name, document) {
  writeFileSync(join(drafts, name), JSON.stringify(document, null, 2) + '\n');
  return join(drafts, name);
}

try {
  cli('init-project', ['--name', 'Synthetic Test']);
  mkdirSync(drafts, { recursive: true });
  const source = join(root, 'counts.csv');
  writeFileSync(source, 'id,count\n1,0\n2,\n3,250\n');
  const counts = cli('import-resource', ['--source', source, '--role', 'counts']);
  const rules = draft('rules.json', {
    schema_version: 'fairmorph.rules/1',
    resources: { counts: { resource_id: counts.resource_id, format: 'csv' } },
    fields: [{
      resource: 'counts', name: 'count', type: 'integer', description: 'Synthetic count',
      constraints: { minimum: 0, maximum: 100 }, missingValues: [''],
      fairmorph: { status: 'defined', counting_unit: 'individual', zero_meaning: 'absence',
        missing_meanings: { '': 'not counted' } }
    }],
    steps: [{
      id: 'records', operator: 'table.select/1', inputs: ['counts'], output: 'records',
      parameters: { columns: ['id', 'count'] }, purpose: 'Keep identifier and count.',
      uses: ['counts/count']
    }],
    outputs: ['records'],
    mappings: { dwca: { core: {
      row_type: 'Occurrence', table: 'records', id: 'id',
      terms: { occurrenceID: 'id', individualCount: 'count' }
    } } }
  });
  const { rules_sha256 } = cli('register-rules', ['--definition', rules]);
  cli('confirm-rules', ['--rules-sha256', rules_sha256, '--confirmed-by', 'Synthetic Tester']);
  cli('select-rules', ['--rules-sha256', rules_sha256]);
  const run = cli('run');
  assert.deepEqual(run.counts, { changed: 0, rejected: 0, finding: 1 });

  const view = cli('show-run', ['--run-id', run.run_id]);
  assert.equal(view.verified, true);
  const field = view.fields.find(item => item.key === 'counts/count');
  assert.deepEqual([field.read, field.zeros, field.missing, field.findings], [3, 1, 1, 1]);
  assert.deepEqual(view.entries.map(entry => [entry.kind, entry.source_row, entry.source_column]),
    [['finding', 4, 'count']]);
  assert.deepEqual(view.sources[0].original_names, ['counts.csv']);
  assert.equal(view.has_dwca_mapping, true);

  // EML needs approved people; without them the export is refused and nothing is written.
  assert.match(cli('export-dwca', ['--run-id', run.run_id], false).message, /dataset metadata/);
  draft('dataset-metadata.json', {
    schema_version: 'fairmorph.dataset-metadata/1', title: 'Synthetic counts',
    creators: [{ surname: 'Tester' }], contacts: [{ surname: 'Tester' }],
    parent_revision_sha256: null
  });
  const staged = cli('stage-dataset-metadata');
  draft('dataset-metadata-approval.json', {
    schema_version: 'fairmorph.dataset-metadata-approval/1', decision: 'approve',
    revision_sha256: staged.revision_sha256, confirmed_by: 'Synthetic Tester'
  });
  assert.equal(cli('approve-dataset-metadata').metadata.creators[0].surname, 'Tester');

  const exported = cli('export-dwca', ['--run-id', run.run_id]);
  assert.equal(exported.source_run_id, run.run_id);
  assert.deepEqual(exported.tables, [{ row_type: 'Occurrence', file: 'occurrence.csv', rows: 3 }]);
  assert.equal(exported.eml_schema_validated, true);
  // The confirmed meaning of zero is absence: the Engine sets occurrenceStatus, the empty cell gets none.
  assert.deepEqual([exported.derived_terms[0].absent, exported.derived_terms[0].present,
    exported.derived_terms[0].not_set], [1, 1, 1]);
  assert.equal(cli('show-run', ['--run-id', run.run_id]).exports[0].export_id, exported.export_id);
  assert.equal(cli('verify-project').exports, 1);

  // Changed answer: an empty cell means "none present" and is read as 0.
  const answer = draft('field-answer.json', {
    resource: 'counts', name: 'count', type: 'integer', description: 'Synthetic count',
    constraints: { minimum: 0, maximum: 100 }, missingValues: [],
    fairmorph: { status: 'defined', counting_unit: 'individual', zero_meaning: 'absence',
      conversions: { '': { value: 0, meaning: 'none present' } } }
  });
  const revised = cli('revise-field', ['--rules-sha256', rules_sha256, '--definition', answer]);
  assert.equal(revised.parent_sha256, rules_sha256);
  assert.equal(revised.field.confirmation, null);
  assert.equal(revised.rule_set.confirmation === null, false);
  cli('confirm-rules', ['--rules-sha256', revised.rules_sha256, '--confirmed-by', 'Synthetic Tester',
    '--field', 'counts/count']);
  cli('select-rules', ['--rules-sha256', revised.rules_sha256]);
  const second = cli('run');
  assert.deepEqual(second.counts, { changed: 1, rejected: 0, finding: 1 });
  const secondView = cli('show-run', ['--run-id', second.run_id]);
  const converted = secondView.entries.filter(entry => entry.kind === 'changed');
  assert.deepEqual(converted.map(entry => [entry.source_row, entry.source_column, entry.before, entry.after]),
    [[3, 'count', { type: 'string', value: '' }, { type: 'integer', value: 0 }]]);
  const secondExport = cli('export-dwca', ['--run-id', second.run_id]);
  assert.equal(secondExport.derived_terms[0].absent, 2);

  const runs = cli('list-runs').runs;
  assert.deepEqual(runs.map(item => item.run_id), [run.run_id, second.run_id]);
  const revisions = runs.map(item => item.fields.find(field => field.key === 'counts/count'));
  assert.notEqual(revisions[0].revision, revisions[1].revision);
  assert.deepEqual(revisions.map(field => [field.changed, field.missing]), [[0, 1], [1, 0]]);
  // The first RUN is unchanged and still verifies.
  assert.deepEqual(cli('show-run', ['--run-id', run.run_id]).counts, { changed: 0, rejected: 0, finding: 1 });
  assert.equal(cli('verify-project').exports, 2);
  console.log('Run and export integration PASS: run/show-run/located finding/metadata/export-dwca/'
    + 'occurrenceStatus/changed answer/conversion audit/list-runs/verify');
} finally {
  rmSync(root, { recursive: true, force: true });
}
