<script lang="ts">
  import { when } from '#lib/format.ts';
  import { t } from '#lib/i18n/index.ts';
  import { shortRevision } from '#lib/run-report.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import Badge from './Badge.svelte';
  import StepFooter from './StepFooter.svelte';

  let existing = $derived(wb.runs.findLast(run => run.rules_sha256 === wb.approval?.rules_sha256));
  let answers = $derived(wb.questions.map(key => wb.approval?.fields.find(field => field.key === key))
    .filter(field => !!field));
</script>

{#if wb.approval}
  <section aria-labelledby="run-title">
    <h2 id="run-title">{t.run.heading} <Badge label="demonstrated" /></h2>
    <p class="note">{t.run.text}</p>
    <h3>{t.run.uses}</h3>
    <ul>
      <li><code title={wb.approval.rules_sha256}>{t.run.rulesRevision(shortRevision(wb.approval.rules_sha256))}</code></li>
      {#each answers as field (field.key)}
        <li>{field.status === 'unresolved' ? t.run.open(field.key) : t.run.answerRevision(field.key, shortRevision(field.revision))}</li>
      {/each}
    </ul>
    {#if existing}<p class="note">{t.run.exists(when(existing.started_at))}</p>{/if}
    <button class="primary" onclick={() => wb.startRun()} disabled={!!wb.busy}>{wb.busy === t.run.running ? t.run.running : t.run.start}</button>
    {#if wb.progress}
      <p role="status" class="note">{wb.progress.message} <progress max="100" value={wb.progress.percentage}></progress></p>
    {/if}
    {#if wb.runBlocked}
      <div class="blocked" role="alert">
        <p><strong>{t.run.blocked}</strong></p>
        <p class="note">{wb.error}</p>
        <button onclick={() => wb.go('questions')}>{t.run.toQuestions}</button>
        <button onclick={() => wb.go('decisions')}>{t.run.toDecisions}</button>
      </div>
    {/if}
    <StepFooter step="run" />
  </section>
{/if}

<style>
  .blocked { border: 1px solid #fca5a5; background: #fef2f2; border-radius: 8px; padding: .25rem 1rem .75rem; margin-top: 1rem; }
  progress { vertical-align: middle; width: 10rem; }
</style>
