import { describe, expect, it } from 'vitest';
import { DwcaExport, RunList, RunView } from './engine-protocol';
import {
  changedAnswers, derivedTermStatements, fieldStatements, formatAuditValue, sourceLabel, unconfirmedFields
} from './run-report';

const sha = (c: string) => c.repeat(64);
const view = RunView.parse({
  run_id: '20261129T025621Z-c4951211fb98',
  started_at: '2026-11-29T02:56:21+00:00',
  engine_version: '0.1.0',
  rules_sha256: sha('a'),
  verified: true,
  approval: {
    rules_sha256: sha('a'),
    rule_set: { revision: sha('b'), confirmation: null },
    fields: [
      { key: 'counts/pups', revision: sha('c'), used_by: ['long'],
        confirmation: { confirmation_id: 'x', confirmed_by: 'Curator', confirmed_at: '2026-11-29' } },
      { key: 'counts/notes', revision: sha('d'), used_by: [], confirmation: null }
    ]
  },
  sources: [{ name: 'counts', sha256: sha('e'), original_names: ['counts.csv'] }],
  fields: [
    { key: 'counts/pups', revision: sha('c'), used_by: ['long'], confirmed: true, type: 'integer',
      read: 5, missing: 2, valid: 3, zeros: 1, rejected: 0, findings: 0,
      definition: { type: 'integer', missingValues: [''], constraints: { minimum: 0 } } },
    { key: 'counts/notes', revision: sha('d'), used_by: [], confirmed: false, definition: null }
  ],
  steps: [],
  outputs: [],
  counts: { changed: 0, rejected: 0, finding: 0 },
  has_dwca_mapping: true,
  entries: [],
  entries_total: 0,
  exports: []
});

describe('plain-language RUN report', () => {
  it('restates zeros, missing cells and the answer revision of each confirmed field', () => {
    const [pups] = fieldStatements(view);
    expect(pups.key).toBe('counts/pups');
    expect(pups.revision).toBe(sha('c'));
    expect(pups.confirmedBy).toBe('Curator');
    expect(pups.sentences).toContain('1 Null als 0 übernommen.');
    expect(pups.sentences).toContain('2 Zellen mit Fehlwert (leere Zelle) als fehlend übernommen, nicht als 0.');
    expect(fieldStatements(view)).toHaveLength(1);
  });

  it('names fields that were not confirmed and not applied', () => {
    expect(unconfirmedFields(view)).toEqual(['counts/notes']);
  });

  it('locates sources by original file name and keeps missing distinct from empty text', () => {
    expect(sourceLabel(view, sha('e'))).toBe('counts.csv');
    expect(sourceLabel(view, sha('f'))).toBe(`SHA-256 ${'f'.repeat(12)}`);
    expect(formatAuditValue({ type: 'missing' })).toBe('fehlend');
    expect(formatAuditValue({ type: 'string', value: '' })).toBe('leer');
    expect(formatAuditValue({ type: 'integer', value: 0 })).toBe('0');
  });

  it('states a confirmed conversion of empty cells with its count and meaning', () => {
    const converted = RunView.parse({
      ...view,
      fields: [{
        ...view.fields[0], missing: 0, changed: 2,
        definition: { type: 'integer', missingValues: [],
          fairmorph: { status: 'defined', conversions: { '': { value: 0, meaning: 'No pups present' } } } }
      }]
    });
    const [pups] = fieldStatements(converted);
    expect(pups.sentences).toContain('2 Zellen (leere Zelle) nach der bestätigten Umwandlung als 0 gelesen – '
      + '„No pups present“; jede im Audit mit Datei, Zeile und Spalte.');
    expect(pups.sentences).toContain('0 Zellen mit Fehlwert (keine Fehlwert-Kennung) als fehlend übernommen, nicht als 0.');
  });
});

describe('RUN list and Darwin Core terms from confirmed meanings', () => {
  const listed = (id: string, revision: string, changed: number) => ({
    run_id: id, intact: true, started_at: '2026-11-29T03:00:00+00:00', engine_version: '0.1.0',
    rules_sha256: sha(revision), rule_set_revision: sha('b'),
    fields: [
      { key: 'counts/pups', revision: sha(revision), confirmed_at: '2026-11-29', changed },
      { key: 'counts/adults', revision: sha('9'), confirmed_at: '2026-11-29', changed: 0 }
    ],
    counts: { changed, rejected: 0, finding: 0 }
  });

  it('names only the fields whose answer revision differs between RUNs', () => {
    const list = RunList.parse({ runs: [
      listed('20261129T030000Z-aaaaaaaaaaaa', 'c', 0),
      listed('20261129T031000Z-bbbbbbbbbbbb', 'd', 200),
      { run_id: '20261129T032000Z-cccccccccccc', intact: false, problem: 'Checksum mismatch' }
    ] });
    expect(changedAnswers(list)).toEqual(['counts/pups']);
  });

  it('restates the occurrenceStatus counts the Engine reports', () => {
    const exported = DwcaExport.parse({
      export_id: 'x', source_run_id: 'y', format: 'dwca', archive_path: '/a/dwca.zip',
      archive_sha256: sha('a'), dataset_metadata_revision_sha256: sha('b'), tables: [],
      derived_terms: [{ row_type: 'Occurrence', term: 'occurrenceStatus', from_term: 'individualCount',
        column: 'count', fields: ['counts/pups'], other_fields: ['counts/notes'],
        absent: 3, present: 4, not_set: 1 }],
      eml_schema_validated: true, meta_xml_schema_validated: true
    });
    expect(derivedTermStatements(exported)).toEqual([
      'occurrenceStatus aus der bestätigten Bedeutung von 0 in counts/pups: 3 absent (Zählung 0), '
        + '4 present, 1 ohne Status. Werte aus counts/notes erhalten keinen Status.'
    ]);
  });
});
