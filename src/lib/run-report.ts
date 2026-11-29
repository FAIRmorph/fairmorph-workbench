import type { AuditValueInfo, DwcaExportInfo, RunListInfo, RunViewInfo } from './engine-protocol';
import { t } from './i18n';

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

export function shortRevision(revision: string): string {
  return revision.slice(0, 12);
}

/** A missing-value or conversion token in words: the empty string is an empty cell. */
export function tokenLabel(value: string): string {
  return value === '' ? t.field.emptyCell : t.field.quoted(value);
}

function missingTokens(field: Field): string {
  const tokens = field.definition?.missingValues ?? [''];
  if (tokens.length === 0) return t.field.noMissing;
  return tokens.map(tokenLabel).join(', ');
}

type Conversions = Record<string, { value: number; meaning: string }>;

function conversions(field: Field): Conversions {
  const extension = (field.definition?.fairmorph ?? {}) as { conversions?: Conversions };
  return extension.conversions ?? {};
}

/** One statement per confirmed field the RUN applied, in the order of the rule file. */
export function fieldStatements(view: RunViewInfo): FieldStatement[] {
  const say = t.result.statements;
  const confirmations = new Map(view.approval.fields.map(field => [field.key, field.confirmation]));
  return view.fields.filter(field => field.confirmed && field.read !== undefined).map(field => {
    const confirmation = confirmations.get(field.key) ?? null;
    const typeKey = field.definition?.type ?? '';
    const type = t.types[typeKey] ?? (typeKey || say.value);
    const sentences = [say.read(field.read)];
    if (field.zeros !== undefined) sentences.push(say.zeros(field.zeros));
    for (const [source, conversion] of Object.entries(conversions(field))) {
      sentences.push(say.converted(field.changed, tokenLabel(source), conversion.value, conversion.meaning));
    }
    sentences.push(say.missing(field.missing, missingTokens(field)));
    sentences.push(say.rejected(field.rejected, type));
    sentences.push(say.findings(field.findings));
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
  return names.length ? names.join(', ') : shortRevision(sha);
}

export function formatAuditValue(value: AuditValueInfo): string {
  if (value.type === 'missing') return t.audit.missing;
  if (value.type === 'string' && value.value === '') return t.audit.empty;
  return String(value.value);
}

/** Darwin Core terms the Engine set from confirmed meanings, in plain words. */
export function derivedTermStatements(exported: DwcaExportInfo): string[] {
  return exported.derived_terms.map(item => item.absent + item.present === 0
    ? t.export.derivedNone(item.term)
    : t.export.derived(item.term, item.fields.join(', '), item.absent, item.present, item.not_set,
      item.other_fields.join(', ')));
}

export type ListedRun = Extract<RunListInfo['runs'][number], { intact: true }>;

/** Field keys whose answer revision differs between the listed RUNs. */
export function changedAnswers(list: RunListInfo): string[] {
  const runs = list.runs.filter((run): run is ListedRun => run.intact);
  const revisions = new Map<string, Set<string>>();
  for (const run of runs) {
    for (const field of run.fields) {
      if (!revisions.has(field.key)) revisions.set(field.key, new Set());
      revisions.get(field.key)!.add(field.revision);
    }
  }
  return [...revisions].filter(([, values]) => values.size > 1).map(([key]) => key);
}
