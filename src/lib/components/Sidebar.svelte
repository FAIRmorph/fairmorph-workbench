<script lang="ts">
  import { t } from '#lib/i18n/index.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import { STEPS, STEP_LABELS } from '#lib/workflow.ts';
  import Badge from './Badge.svelte';
</script>

<nav aria-label="Steps">
  <ol>
    {#each STEPS as step, index (step)}
      {@const state = wb.states[step]}
      <li>
        <button class="step {state}" class:current={wb.view === step} disabled={state === 'locked' || !!wb.busy}
          aria-current={wb.view === step ? 'step' : undefined} onclick={() => wb.go(step)}>
          <span class="number" aria-hidden="true">{state === 'done' ? '✓' : index + 1}</span>
          <span class="name">{t.steps[step]}<span class="visually-hidden"> – {t.stepState[state]}</span></span>
          <Badge label={STEP_LABELS[step]} />
        </button>
      </li>
    {/each}
  </ol>
  <button class="switch" onclick={() => wb.go('start')} disabled={!!wb.busy}>{t.app.switchProject}</button>
</nav>

<style>
  nav { display: flex; flex-direction: column; gap: 1rem; }
  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .25rem; }
  .step { width: 100%; display: grid; grid-template-columns: 1.6rem 1fr auto; align-items: center; gap: .5rem; text-align: left; background: none; border: 1px solid transparent; border-radius: 8px; padding: .55rem .6rem; margin: 0; font: inherit; color: inherit; }
  .step:hover:not(:disabled) { background: #f1f5f9; }
  .step.current { background: #fff; border-color: #cbd5e1; box-shadow: 0 1px 2px rgb(15 23 42 / .06); font-weight: 600; }
  .number { width: 1.6rem; height: 1.6rem; border-radius: 50%; display: grid; place-items: center; font-size: .8rem; border: 1px solid #94a3b8; color: #475569; background: #fff; }
  .done .number { background: #166534; border-color: #166534; color: #fff; }
  .current .number { border-color: #0f172a; color: #0f172a; }
  .done.current .number { color: #fff; }
  .locked { opacity: .5; }
  .switch { font-size: .85rem; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
