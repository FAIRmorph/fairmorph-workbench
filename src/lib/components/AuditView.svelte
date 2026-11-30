<script lang="ts">
  import type { RunViewInfo } from '#lib/engine-protocol.ts';
  import { t } from '#lib/i18n/index.ts';
  import { formatAuditValue, sourceLabel } from '#lib/run-report.ts';

  let { run }: { run: RunViewInfo } = $props();
  const TABS = ['byField', 'byStep', 'entries'] as const;
  let tab = $state<typeof TABS[number]>('byField');
</script>

<section aria-labelledby="audit-title" class="inner">
  <h3 id="audit-title">{t.audit.heading}</h3>
  <div class="tabs" role="tablist">
    {#each TABS as item (item)}
      <button role="tab" aria-selected={tab === item} class:active={tab === item} onclick={() => (tab = item)}>
        {t.audit[item]}{#if item === 'entries'} ({run.entries_total}){/if}</button>
    {/each}
  </div>

  {#if tab === 'byField'}
    <table>
      <thead><tr><th>{t.audit.field}</th><th>{t.audit.read}</th><th>{t.audit.changed}</th><th>{t.audit.unchanged}</th><th>{t.audit.rejected}</th><th>{t.audit.outside}</th></tr></thead>
      <tbody>
        {#each run.fields.filter(field => field.read !== undefined) as field (field.key)}
          <tr><td><code>{field.key}</code></td><td>{field.read}</td><td>{field.changed ?? 0}</td>
            <td>{(field.valid ?? 0) + (field.missing ?? 0)}</td><td>{field.rejected}</td><td>{field.findings}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="note">{t.audit.fieldNote}</p>
  {:else if tab === 'byStep'}
    <table>
      <thead><tr><th>{t.audit.step}</th><th>{t.audit.recordsIn}</th><th>{t.audit.recordsOut}</th><th>{t.audit.leftOut}</th><th>{t.audit.valuesChanged}</th></tr></thead>
      <tbody>
        {#each run.steps as step (step.step_id)}
          <tr><td title={step.operator}><q class="from-rules">{step.purpose ?? step.step_id}</q></td>
            <td>{step.input_rows.join(' + ')}</td><td>{step.output_rows}</td><td>{step.records_left_out}</td><td>{step.values_changed}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="note">{t.audit.stepSource}</p>
  {:else}
    {#if run.entries_total === 0}
      <p>{t.audit.noEntries}</p>
    {:else}
      {#if run.entries.length < run.entries_total}
        <p class="note">{t.audit.firstEntries(run.entries.length, run.entries_total)}</p>
      {/if}
      <div class="scroll">
        <table>
          <thead><tr><th>{t.audit.kind}</th><th>{t.audit.rule}</th><th>{t.audit.file}</th><th>{t.audit.row}</th><th>{t.audit.column}</th><th>{t.audit.before}</th><th>{t.audit.after}</th><th>{t.audit.note}</th></tr></thead>
          <tbody>
            {#each run.entries as entry, index (index)}
              <tr><td>{t.audit.kinds[entry.kind]}</td><td><code>{entry.rule}</code></td>
                <td>{sourceLabel(run, entry.source_object)}</td><td>{entry.source_row ?? '–'}</td>
                <td>{entry.source_column ?? '–'}</td><td>{formatAuditValue(entry.before)}</td>
                <td>{formatAuditValue(entry.after)}</td><td>{entry.message ?? ''}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    <p class="note">{t.audit.rowNote}</p>
  {/if}
</section>

<style>
  .tabs { display: flex; gap: .25rem; border-bottom: 1px solid #cbd5e1; margin-bottom: .75rem; }
  .tabs button { margin: 0 0 -1px; border: 1px solid transparent; border-bottom: none; border-radius: 6px 6px 0 0; background: none; }
  .tabs button.active { border-color: #cbd5e1; background: #fff; font-weight: 600; }
  .scroll { max-height: 28rem; overflow: auto; }
  .scroll thead th { position: sticky; top: 0; background: #fff; }
</style>
