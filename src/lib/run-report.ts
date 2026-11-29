import type { AuditValueInfo, RunViewInfo } from './engine-protocol';

// Plain-language statements about a verified RUN. They restate the Engine's counts
// and confirmations; the Workbench adds no interpretation of its own.

type Field = RunViewInfo['fields'][number];

export interface FieldStatement {
  key: string;
  revision: string;
  confirmedBy: string | null;
  confirmedAt: string | null;
  sentences: string[];
}

const TYPE_NAMES: Record<string, string> = {
  integer: 'ganze Zahl', number: 'Zahl', string: 'Text', boolean: 'Wahrheitswert', date: 'Datum'
};

export function shortRevision(revision: string): string {
  return revision.slice(0, 12);
}

function missingTokens(field: Field): string {
  const tokens = field.definition?.missingValues ?? [''];
  if (tokens.length === 0) return 'keine Fehlwert-Kennung';
  return tokens.map(token => (token === '' ? 'leere Zelle' : `„${token}“`)).join(', ');
}

function count(value: number | undefined, one: string, many: string): string {
  return `${value ?? 0} ${value === 1 ? one : many}`;
}

/** One statement per confirmed field the RUN applied, in the order of the rule file. */
export function fieldStatements(view: RunViewInfo): FieldStatement[] {
  const confirmations = new Map(view.approval.fields.map(field => [field.key, field.confirmation]));
  return view.fields.filter(field => field.confirmed && field.read !== undefined).map(field => {
    const confirmation = confirmations.get(field.key) ?? null;
    const type = TYPE_NAMES[field.definition?.type ?? ''] ?? field.definition?.type ?? 'Wert';
    const sentences = [`${count(field.read, 'Zelle', 'Zellen')} gelesen.`];
    if (field.zeros !== undefined) {
      sentences.push(`${count(field.zeros, 'Null', 'Nullen')} als 0 übernommen.`);
    }
    sentences.push(`${count(field.missing, 'Zelle', 'Zellen')} mit Fehlwert (${missingTokens(field)}) `
      + 'als fehlend übernommen, nicht als 0.');
    sentences.push(`${count(field.rejected, 'Wert', 'Werte')} nicht als ${type} lesbar: im Ergebnis fehlend, `
      + 'im Audit mit dem Originalwert.');
    sentences.push(`${count(field.findings, 'Wert', 'Werte')} außerhalb der bestätigten Grenzen: `
      + 'unverändert übernommen und im Audit gelistet.');
    return {
      key: field.key,
      revision: field.revision,
      confirmedBy: confirmation?.confirmed_by ?? null,
      confirmedAt: confirmation?.confirmed_at ?? null,
      sentences
    };
  });
}

/** Fields that are defined but were not confirmed and therefore not applied. */
export function unconfirmedFields(view: RunViewInfo): string[] {
  return view.fields.filter(field => !field.confirmed).map(field => field.key);
}

/** A source file by its original name(s), falling back to the short checksum. */
export function sourceLabel(view: RunViewInfo, sha: string | null): string {
  if (!sha) return '–';
  const source = view.sources.find(item => item.sha256 === sha);
  const names = source?.original_names ?? [];
  return names.length ? names.join(', ') : `SHA-256 ${shortRevision(sha)}`;
}

export function formatAuditValue(value: AuditValueInfo): string {
  if (value.type === 'missing') return 'fehlend';
  if (value.type === 'string' && value.value === '') return 'leer';
  return String(value.value);
}

export const ENTRY_KINDS: Record<string, string> = {
  changed: 'geändert', rejected: 'abgelehnt', finding: 'außerhalb Grenze'
};
