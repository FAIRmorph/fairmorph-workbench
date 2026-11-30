<script lang="ts">
  import { t } from '#lib/i18n/index.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import { followingStep, type StepId } from '#lib/workflow.ts';

  let { step }: { step: StepId } = $props();
  let next = $derived(followingStep(step));
  let locked = $derived(!!next && wb.states[next] === 'locked');
</script>

{#if next}
  <div class="footer">
    <button class="primary continue" onclick={() => wb.go(next!)} disabled={locked || !!wb.busy}>{t.app.continueTo(t.steps[next])} →</button>
    {#if locked}<span class="note">{t.app.continueLocked}</span>{/if}
  </div>
{/if}

<style>
  .footer { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; border-top: 1px solid #e2e8f0; margin-top: 1.5rem; padding-top: 1rem; }
  .footer button { margin: 0; }
  /* The darker leaf green of the logo; 4.9:1 against white text. */
  .continue { background: #607850; border-color: #607850; }
  .continue:hover:not(:disabled) { background: #4d6340; border-color: #4d6340; }
</style>
