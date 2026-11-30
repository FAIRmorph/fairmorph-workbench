<script lang="ts">
  import { when } from '#lib/format.ts';
  import { t } from '#lib/i18n/index.ts';
  import { changedAnswers, shortRevision } from '#lib/run-report.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import Badge from './Badge.svelte';

  let answerKeys = $derived(wb.runList ? changedAnswers(wb.runList) : []);
  let shownKeys = $derived(answerKeys.length ? answerKeys : wb.questions);

  function change(key: string) {
    wb.go('questions');
    wb.openQuestion = key;
  }
</script>

<section aria-labelledby="compare-title">
  <h2 id="compare-title">{t.compare.heading} <Badge label="demonstrated" /></h2>
  <p class="note">{t.compare.text}</p>
  <dl class="explain">
    <div><dt>1 · {t.compare.whatHeading}</dt><dd>{t.compare.what}</dd></div>
    <div><dt>2 · {t.compare.effectHeading}</dt><dd>{t.compare.effect}</dd></div>
    <div><dt>3 · {t.compare.whereHeading}</dt><dd>{t.compare.where}</dd></div>
  </dl>
  {#each wb.questions as key (key)}
    <button class="primary" onclick={() => change(key)} disabled={!!wb.busy}>{t.compare.change(key)}</button>
  {/each}

  <h3>{t.compare.runs}</h3>
  <p class="note">{t.compare.runsText}</p>
  {#if wb.runList?.runs.length}
    <table>
      <thead><tr><th>{t.compare.started}</th><th>{t.compare.rules}</th><th>{t.compare.answers}</th><th>{t.compare.counts}</th><th></th></tr></thead>
      <tbody>
        {#each [...wb.runList.runs].reverse() as listed (listed.run_id)}
          {#if listed.intact}
            <tr class:shown={wb.runView?.run_id === listed.run_id}>
              <td>{when(listed.started_at)}{#if wb.runView?.run_id === listed.run_id} <strong>({t.compare.shown})</strong>{/if}</td>
              <td><code>{shortRevision(listed.rules_sha256)}</code></td>
              <td>
                {#each listed.fields.filter(field => shownKeys.includes(field.key)) as field (field.key)}
                  <div><code>{field.key}</code>: <code>{shortRevision(field.revision)}</code>{#if field.changed} · {t.compare.converted(field.changed)}{/if}</div>
                {:else}–{/each}
              </td>
              <td>{listed.counts.changed} · {listed.counts.rejected} · {listed.counts.finding}</td>
              <td><button onclick={() => wb.showRun(listed.run_id)} disabled={!!wb.busy}>{t.compare.show}</button></td>
            </tr>
          {:else}
            <tr><td colspan="5"><code>{listed.run_id}</code>: <span class="error">{t.compare.broken(listed.problem)}</span></td></tr>
          {/if}
        {/each}
      </tbody>
    </table>
    {#if wb.runs.length > 1 && !answerKeys.length}<p class="note">{t.compare.sameAnswers}</p>{/if}
  {:else}
    <p class="note">{t.compare.noRuns}</p>
  {/if}
</section>

<style>
  tr.shown { background: #f8fafc; }
  .explain { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: .75rem; margin: 1rem 0 1.25rem; }
  .explain > div { border: 1px solid var(--line); border-radius: 8px; padding: .7rem .9rem; background: var(--canvas); }
  .explain dt { font-weight: 600; margin-bottom: .3rem; }
  .explain dd { margin: 0; font-size: .9rem; line-height: 1.45; color: #334155; }
</style>
