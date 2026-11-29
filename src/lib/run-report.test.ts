import { describe, expect, it } from 'vitest';
import { RunView } from './engine-protocol';
import { fieldStatements, formatAuditValue, sourceLabel, unconfirmedFields } from './run-report';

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
});
