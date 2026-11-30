<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { listen } from '@tauri-apps/api/event';
  import { ProgressEvent } from '#lib/engine-protocol.ts';
  import { t } from '#lib/i18n/index.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import CompareStep from '#lib/components/CompareStep.svelte';
  import DecisionsStep from '#lib/components/DecisionsStep.svelte';
  import ExportStep from '#lib/components/ExportStep.svelte';
  import ProjectStep from '#lib/components/ProjectStep.svelte';
  import QuestionsStep from '#lib/components/QuestionsStep.svelte';
  import ResultStep from '#lib/components/ResultStep.svelte';
  import RunStep from '#lib/components/RunStep.svelte';
  import Sidebar from '#lib/components/Sidebar.svelte';
  import StartView from '#lib/components/StartView.svelte';

  onMount(() => {
    wb.checkEngine();
    wb.loadExamples();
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
    <img src="/logo.png" alt={t.app.logo} width="44" height="44" />
    <div class="app-name">{t.app.title}</div>
  </div>
  <p class="poc" role="note">{t.app.notice}</p>
  <dl class="facts">
    <div><dt>{t.header.project}</dt><dd>{wb.project?.name ?? t.header.none}</dd></div>
    <div><dt>{t.header.person}</dt><dd>{wb.person.trim() || t.header.none}</dd></div>
    <div><dt>{t.header.engine}</dt><dd>
      {#if wb.engineVersion}{wb.engineVersion}{:else if wb.engineError}<span class="error">{t.app.engineMissing}</span>{:else}{t.header.none}{/if}
    </dd></div>
  </dl>
</header>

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
  .top { background: #fff; border-bottom: 1px solid var(--line); padding: .9rem .75rem .8rem 1.5rem; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'brand poc' 'facts facts'; gap: .7rem 1rem; align-items: start; }
  .facts { grid-area: facts; }
  .brand { grid-area: brand; display: flex; align-items: center; gap: .75rem; }
  .brand img { display: block; }
  .app-name { font-size: 1.2rem; font-weight: 700; letter-spacing: -.01em; }
  .facts { display: flex; flex-wrap: wrap; gap: .5rem 2rem; margin: 0; padding-top: .6rem; border-top: 1px solid #e2e8f0; }
  .facts > div { display: flex; flex-direction: column; min-width: 8rem; }
  .facts dt { font-size: .72rem; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
  .facts dd { margin: .1rem 0 0; font-size: .95rem; overflow-wrap: anywhere; }
  .poc { grid-area: poc; justify-self: end; margin: 0; max-width: 21rem; padding: .35rem .7rem; border-radius: 6px; background: #b91c1c; color: #fff; font-size: .75rem; font-weight: 600; line-height: 1.35; }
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
