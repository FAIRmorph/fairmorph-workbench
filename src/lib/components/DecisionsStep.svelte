<script lang="ts">
  import { when } from '$lib/format';
  import { t } from '$lib/i18n';
  import { fieldAnswerLines, fieldKey, mappingLines } from '$lib/rule-file';
  import { workbench as wb } from '$lib/workbench.svelte';
  import Badge from './Badge.svelte';
  import StepFooter from './StepFooter.svelte';
  import PersonName from './PersonName.svelte';

  let fields = $derived((wb.rules?.fields ?? []).map(field => {
    const key = fieldKey(field);
    return { key, field, status: wb.approval?.fields.find(item => item.key === key) };
  }).filter(item => !wb.questions.includes(item.key)));
  let resources = $derived([...new Set(fields.map(item => item.field.resource))]);
  let mapping = $derived(wb.rules ? mappingLines(wb.rules) : []);
  let ruleSet = $derived(wb.approval?.rule_set.confirmation ?? null);
  let allConfirmed = $derived(!!ruleSet && fields.every(item => item.status?.status !== 'defined' || !!item.status.confirmation));
</script>

{#if wb.rules && wb.approval}
  <section aria-labelledby="decisions-title">
    <h2 id="decisions-title">{t.decisions.heading} <Badge label="prepared" /></h2>
    <p class="note">{t.decisions.text}</p>
    <p class="status" class:done={!!ruleSet}>
      {t.decisions.status(!!ruleSet, ruleSet?.confirmed_by, ruleSet ? when(ruleSet.confirmed_at) : undefined)}</p>

    <h3>{t.decisions.ruleSet}</h3>
    <ol class="steps">
      {#each wb.rules.steps as step (step.id)}
        <li>{step.purpose ?? step.id}
          {#if step.uses?.length}<span class="note"> – {t.decisions.uses(step.uses.join(', '))}</span>{/if}</li>
      {/each}
    </ol>
    <p class="note">{t.decisions.outputs(wb.rules.outputs.join(', '))}</p>

    <h3>{t.decisions.fields}</h3>
    {#each resources as resource (resource)}
      <h4><code>{resource}</code></h4>
      {#each fields.filter(item => item.field.resource === resource) as item (item.key)}
        <details>
          <summary>
            <span class="check" aria-hidden="true">{item.status?.confirmation ? '✓' : '○'}</span>
            <code>{item.field.name}</code>
            {#if item.field.description}<span class="summary-text">{item.field.description}</span>{/if}
            {#if !item.status?.used_by.length}<span class="note"> · {t.decisions.unused}</span>{/if}
          </summary>
          <ul>
            {#each fieldAnswerLines(item.field).slice(item.field.description ? 1 : 0) as line}<li>{line}</li>{/each}
            {#if item.field.fairmorph.suggestion?.origin === 'ai_assistance'}<li class="note">{t.decisions.aiAssisted}</li>{/if}
            {#if item.field.fairmorph.basis}<li class="note">{t.decisions.basis}: {item.field.fairmorph.basis}</li>{/if}
          </ul>
        </details>
      {/each}
    {/each}

    <h3>{t.decisions.mapping} <Badge label="partial" /></h3>
    {#if mapping.length}
      {#each mapping as table (table.rowType + table.table)}
        <p><strong>{table.rowType}</strong> <span class="note">← {table.table}</span></p>
        <ul class="terms">{#each table.terms as term}<li><code>{term}</code></li>{/each}</ul>
      {/each}
    {:else}
      <p class="note">{t.decisions.noMapping}</p>
    {/if}

    <div class="planned">
      <h3>{t.decisions.planned} <Badge label="planned" /></h3>
      <p class="note">{t.decisions.plannedText}</p>
    </div>

    <div class="confirm">
      {#if !wb.person.trim()}<PersonName id="decisions-person" />{/if}
      <button class="primary" onclick={() => wb.approveAll()} disabled={!wb.person.trim() || allConfirmed || !!wb.busy}>
        {wb.person.trim() ? t.decisions.approve(wb.person.trim()) : t.decisions.approveNoPerson}</button>
    </div>
    <StepFooter step="decisions" />
  </section>
{/if}

<style>
  .status { font-weight: 600; color: #9a3412; }
  .status.done { color: #166534; }
  .steps li { margin-bottom: .3rem; }
  details { border-bottom: 1px solid #f1f5f9; padding: .35rem 0; }
  summary { cursor: pointer; }
  .check { display: inline-block; width: 1.2rem; color: #166534; }
  .summary-text { color: #334155; margin-left: .4rem; }
  details ul { margin: .4rem 0 .4rem 1.6rem; }
  .terms { columns: 2; }
  .planned { border: 1px dashed #94a3b8; border-radius: 8px; padding: .25rem 1rem; margin: 1.25rem 0; background: #f8fafc; }
  .confirm { margin-top: 1rem; max-width: 30rem; }
</style>
