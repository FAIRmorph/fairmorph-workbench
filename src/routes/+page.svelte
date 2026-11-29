<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { listen } from '@tauri-apps/api/event';
  import { ProgressEvent } from '$lib/engine-protocol';
  import { t } from '$lib/i18n';
  import { workbench as wb } from '$lib/workbench.svelte';
  import CompareStep from '$lib/components/CompareStep.svelte';
  import DecisionsStep from '$lib/components/DecisionsStep.svelte';
  import ExportStep from '$lib/components/ExportStep.svelte';
  import ProjectStep from '$lib/components/ProjectStep.svelte';
  import QuestionsStep from '$lib/components/QuestionsStep.svelte';
  import ResultStep from '$lib/components/ResultStep.svelte';
  import RunStep from '$lib/components/RunStep.svelte';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import StartView from '$lib/components/StartView.svelte';

  onMount(() => {
    wb.checkEngine();
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    listen<unknown>('engine-progress', ({ payload }) => {
      const parsed = ProgressEvent.safeParse(payload);
      if (parsed.success) wb.setProgress(parsed.data);
    }).then(stop => {
      if (disposed) stop();
      else unsubscribe = stop;
    });
    return () => { disposed = true; unsubscribe?.(); };
  });

  let showSteps = $derived(!!wb.project && wb.view !== 'start');
</script>

<svelte:head><title>{wb.project ? `${wb.project.name} – ${t.app.title}` : t.app.title}</title></svelte:head>

<header class="top">
  <div class="brand">
    <strong>{t.app.title}</strong>
    {#if wb.project}<span class="project">{wb.project.name}</span>{/if}
  </div>
  <div class="meta">
    {#if wb.person.trim()}<span>{t.person.label}: <strong>{wb.person.trim()}</strong></span>{/if}
    {#if wb.engineVersion}<span>{t.app.engine(wb.engineVersion)}</span>{:else if wb.engineError}<span class="error">{t.app.engineMissing}</span>{/if}
  </div>
</header>
<p class="poc note">{t.app.notice}</p>

<div class="layout" class:with-steps={showSteps}>
  {#if showSteps}<aside><Sidebar /></aside>{/if}
  <main>
    {#if wb.engineError}<p role="alert" class="banner error">{t.app.engineMissing}: {wb.engineError}</p>{/if}
    {#if wb.busy}<p role="status" class="banner busy">{wb.busy}</p>{/if}
    {#if wb.error && !wb.runBlocked}
      <p role="alert" class="banner error">{wb.error}
        <button class="dismiss" onclick={() => (wb.error = '')}>{t.app.dismiss}</button></p>
    {/if}
    {#if wb.notice}<p role="status" class="banner notice">{wb.notice}</p>{/if}

    {#if !showSteps}
      <StartView />
    {:else if wb.view === 'project'}
      <ProjectStep />
    {:else if wb.view === 'questions'}
      <QuestionsStep />
    {:else if wb.view === 'decisions'}
      <DecisionsStep />
    {:else if wb.view === 'run'}
      <RunStep />
    {:else if wb.view === 'result'}
      <ResultStep />
    {:else if wb.view === 'export'}
      <ExportStep />
    {:else if wb.view === 'compare'}
      <CompareStep />
    {/if}
  </main>
</div>

<style>
  .top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; padding: .75rem 1.5rem; background: #fff; border-bottom: 1px solid var(--line); }
  .brand { display: flex; gap: .75rem; align-items: baseline; }
  .project { color: var(--muted); }
  .meta { display: flex; gap: 1.25rem; font-size: .85rem; color: var(--muted); }
  .poc { margin: 0; padding: .4rem 1.5rem; background: #f1f5f9; border-bottom: 1px solid #e2e8f0; font-size: .82rem; }
  .layout { max-width: 1180px; margin: 0 auto; padding: 1.25rem 1.5rem 3rem; }
  .layout.with-steps { display: grid; grid-template-columns: 17rem minmax(0, 1fr); gap: 1.5rem; align-items: start; }
  aside { position: sticky; top: 1rem; }
  @media (max-width: 860px) { .layout.with-steps { grid-template-columns: 1fr; } aside { position: static; } }
  .banner { border-radius: 8px; padding: .6rem 1rem; margin: 0 0 1rem; border: 1px solid; }
  .banner.error { background: #fef2f2; border-color: #fecaca; }
  .banner.busy { background: #f8fafc; border-color: var(--line); color: var(--muted); }
  .banner.notice { background: #f0fdf4; border-color: #bbf7d0; color: #14532d; }
  .dismiss { margin: 0 0 0 .75rem; padding: .15rem .5rem; font-size: .8rem; }
</style>
