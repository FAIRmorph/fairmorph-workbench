<script lang="ts">
  import { when } from '#lib/format.ts';
  import { t } from '#lib/i18n/index.ts';
  import { fieldAnswerLines, fieldKey } from '#lib/rule-file.ts';
  import { shortRevision } from '#lib/run-report.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import Badge from './Badge.svelte';
  import StepFooter from './StepFooter.svelte';
  import FieldQuestion from './FieldQuestion.svelte';

  let fields = $derived(wb.questions.map(key => ({
    key,
    status: wb.approval?.fields.find(field => field.key === key),
    definition: wb.rules?.fields.find(field => fieldKey(field) === key)
  })));
</script>

<section aria-labelledby="questions-title">
  <h2 id="questions-title">{t.questions.heading} <Badge label="demonstrated" /></h2>
  <p class="note">{t.questions.text}</p>
  {#if !fields.length}
    <p>{t.questions.none}</p>
  {/if}
  {#each fields as item (item.key)}
    {@const status = item.status}
    <article class="field" aria-labelledby="field-{item.key}">
      <header>
        <h3 id="field-{item.key}"><code>{item.key}</code></h3>
        {#if status?.status === 'unresolved'}
          <span class="state open">{t.questions.open}</span>
        {:else if status?.confirmation}
          <span class="state done">{t.questions.answered(status.confirmation.confirmed_by, when(status.confirmation.confirmed_at))}</span>
        {:else}
          <span class="state open">{t.questions.unconfirmed}</span>
        {/if}
      </header>
      {#if status?.status === 'defined' && item.definition}
        <div class="current">
          <p class="current-title"><strong>{t.questions.current}</strong>
            <span class="note">{t.result.answerRevision(shortRevision(status.revision))}</span></p>
          <ul>{#each fieldAnswerLines(item.definition) as line}<li>{line}</li>{/each}</ul>
        </div>
      {/if}
      {#if wb.openQuestion === item.key}
        <FieldQuestion field={item.key} />
      {:else}
        <button class:primary={status?.status === 'unresolved'} onclick={() => (wb.openQuestion = item.key)} disabled={!!wb.busy}>
          {status?.status === 'unresolved' ? t.questions.answer : t.questions.change}</button>
      {/if}
    </article>
  {/each}
  <StepFooter step="questions" />
</section>

<style>
  .field { border-top: 1px solid #e2e8f0; padding-top: .75rem; margin-top: .75rem; }
  header { display: flex; align-items: baseline; gap: .75rem; flex-wrap: wrap; }
  header h3 { margin: 0; }
  .state { font-size: .85rem; }
  .open { color: #9a3412; }
  .done { color: #166534; }
  .current { border: 1px solid #d9e3d0; border-left: 4px solid #607850; background: #f7faf5; border-radius: 8px; padding: .75rem 1rem; margin: .75rem 0 1rem; }
  .current-title { display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin: 0 0 .4rem; }
  .current ul { margin: 0; padding-left: 1.2rem; }
  .current li { margin: .2rem 0; }
</style>
