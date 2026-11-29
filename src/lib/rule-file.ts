import type { RuleFieldInfo, RuleFileInfo, RulesApprovalInfo } from './engine-protocol';
import { t } from './i18n';
import { tokenLabel } from './run-report';

// A rule file restated as readable answers. The Workbench only restates what the
// rule file says; it adds no meaning of its own.

export function fieldKey(field: Pick<RuleFieldInfo, 'resource' | 'name'>): string {
  return `${field.resource}/${field.name}`;
}

function limit(value: unknown): string | null {
  return typeof value === 'number' || typeof value === 'string' ? String(value) : null;
}

/** The answers a field definition holds, one sentence each. */
export function fieldAnswerLines(field: RuleFieldInfo): string[] {
  const extension = field.fairmorph;
  const lines: string[] = [];
  if (field.description) lines.push(field.description);
  if (field.type) {
    const limits = [
      limit(field.constraints?.minimum) !== null ? t.field.minimum(limit(field.constraints?.minimum)!) : '',
      limit(field.constraints?.maximum) !== null ? t.field.maximum(limit(field.constraints?.maximum)!) : ''
    ].filter(Boolean);
    lines.push(t.field.type(t.types[field.type] ?? field.type) + (limits.length ? `, ${limits.join(', ')}` : ''));
  }
  if (extension.counting_unit) lines.push(t.field.unit(extension.counting_unit));
  if (extension.zero_meaning) {
    lines.push(t.field.zero(t.zeroMeanings[extension.zero_meaning] ?? extension.zero_meaning));
  }
  if (field.missingValues) {
    lines.push(field.missingValues.length
      ? field.missingValues.map(token => t.field.missing(tokenLabel(token), extension.missing_meanings?.[token])).join('; ')
      : t.field.noMissingLine);
  }
  for (const [token, conversion] of Object.entries(extension.conversions ?? {})) {
    lines.push(t.field.conversion(tokenLabel(token), conversion.value, conversion.meaning));
  }
  return lines;
}

/** Darwin Core mapping per row type: `eventID ← event_id`. */
export function mappingLines(rules: RuleFileInfo): { rowType: string; table: string; terms: string[] }[] {
  const dwca = rules.mappings?.dwca;
  if (!dwca) return [];
  return [dwca.core, ...(dwca.extensions ?? [])].map(table => ({
    rowType: table.row_type,
    table: table.table,
    terms: Object.entries(table.terms).map(([term, source]) =>
      `${term} ← ${typeof source === 'string' ? source : JSON.stringify(source)}`)
  }));
}

/**
 * The fields the person answers: those the first registered revision left open, plus
 * any still open now. Later revisions only define fields, so the first revision decides.
 */
export function questionKeys(first: RulesApprovalInfo, current: RulesApprovalInfo): string[] {
  const open = new Set([
    ...first.fields.filter(field => field.status === 'unresolved').map(field => field.key),
    ...current.fields.filter(field => field.status === 'unresolved').map(field => field.key)
  ]);
  return current.fields.map(field => field.key).filter(key => open.has(key));
}
