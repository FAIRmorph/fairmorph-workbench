<script lang="ts">
  import { t } from '$lib/i18n';
  import { workbench as wb } from '$lib/workbench.svelte';
  import { followingStep, type StepId } from '$lib/workflow';

  let { step }: { step: StepId } = $props();
  let next = $derived(followingStep(step));
  let locked = $derived(!!next && wb.states[next] === 'locked');
</script>

{#if next}
  <div class="footer">
    <button class="primary" onclick={() => wb.go(next!)} disabled={locked || !!wb.busy}>{t.app.continueTo(t.steps[next])} →</button>
    {#if locked}<span class="note">{t.app.continueLocked}</span>{/if}
  </div>
{/if}

<style>
  .footer { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; border-top: 1px solid #e2e8f0; margin-top: 1.5rem; padding-top: 1rem; }
  .footer button { margin: 0; }
</style>
