<script lang="ts">
  import { when } from '#lib/format.ts';
  import { t } from '#lib/i18n/index.ts';
  import { fieldStatements, shortRevision, unconfirmedFields } from '#lib/run-report.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import AuditView from './AuditView.svelte';
  import Badge from './Badge.svelte';
  import StepFooter from './StepFooter.svelte';

  let run = $derived(wb.runView);
  let statements = $derived(run ? fieldStatements(run) : []);
  let notApplied = $derived(run ? unconfirmedFields(run) : []);
</script>

<section aria-labelledby="result-title">
  <h2 id="result-title">{t.result.heading} <Badge label="demonstrated" /></h2>
  {#if run}
    <div class="run-header">
      <h3>{t.result.run(when(run.started_at))}</h3>
      {#if wb.runs.length > 1}<button onclick={() => wb.go('compare')} disabled={!!wb.busy}>{t.result.otherRuns}</button>{/if}
    </div>
    <p class="verified" role="status">✓ {t.result.verified}</p>
    <p class="note">{t.result.rules(shortRevision(run.rules_sha256), shortRevision(run.approval.rule_set.revision))}{#if run.approval.rule_set.confirmation}, {t.result.confirmedBy(run.approval.rule_set.confirmation.confirmed_by, when(run.approval.rule_set.confirmation.confirmed_at))}{/if}</p>
    <p class="note">{t.result.identity(run.run_id, run.engine_version)}</p>
    <table class="sources">
      <caption>{t.result.sources.caption}</caption>
      <thead><tr><th>{t.result.sources.input}</th><th>{t.result.sources.original}</th><th>{t.result.sources.sha256}</th></tr></thead>
      <tbody>
        {#each run.sources as source (source.name)}
          <tr><td><code>{source.name}</code></td><td>{source.original_names.join(', ') || '–'}</td><td><code class="sha">{source.sha256}</code></td></tr>
        {/each}
      </tbody>
    </table>
    {#each statements as statement (statement.key)}
      <div class="statement">
        <p><strong><code>{statement.key}</code></strong> · {t.result.answerRevision(shortRevision(statement.revision))}{#if statement.confirmedBy && statement.confirmedAt}, {t.result.confirmedBy(statement.confirmedBy, when(statement.confirmedAt))}{/if}</p>
        <ul>{#each statement.sentences as sentence}<li>{sentence}</li>{/each}</ul>
      </div>
    {/each}
    {#if notApplied.length}<p class="note">{t.result.notApplied(notApplied.join(', '))}</p>{/if}
    <ul class="steps">
      {#each run.steps as step (step.step_id)}
        <li><q class="from-rules">{step.purpose ?? step.step_id}</q> – {t.result.stepCounts(step.records_left_out, step.values_changed)}</li>
      {/each}
    </ul>
    <p class="note">{t.result.stepsSource}</p>
    <p class="totals">{t.result.totals(run.counts.changed, run.counts.rejected, run.counts.finding)}</p>
    <AuditView {run} />
  {:else}
    <p>{t.result.none}</p>
  {/if}
  <StepFooter step="result" />
</section>

<style>
  .run-header { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  .run-header h3 { margin-bottom: .25rem; }
  .verified { color: #166534; font-weight: 600; }
  .statement { border-top: 1px solid #e2e8f0; padding-top: .25rem; }
  .totals { font-weight: 600; }
  .sources caption { text-align: left; font-weight: 600; padding-bottom: .25rem; }
  .sha { word-break: break-all; }
</style>
