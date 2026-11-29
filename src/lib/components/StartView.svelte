<script lang="ts">
  import type { RulesTemplateInfo } from '$lib/engine-protocol';
  import { t } from '$lib/i18n';
  import { canCreateProject, projectTarget, sourceFileName } from '$lib/project-setup';
  import { workbench as wb } from '$lib/workbench.svelte';
  import Badge from './Badge.svelte';
  import PersonName from './PersonName.svelte';
  import Required from './Required.svelte';

  let name = $state('');
  let parent = $state('');
  let template = $state<RulesTemplateInfo | null>(null);
  let files = $state<Record<string, string>>({});
  let target = $derived(projectTarget(parent, name));
  let named = $derived(!!wb.person.trim());
  let ready = $derived(named && canCreateProject(name, parent, template?.inputs, files));

  async function chooseLocation() {
    const chosen = await wb.chooseLocation();
    if (chosen) parent = chosen;
  }

  async function chooseRules() {
    const chosen = await wb.chooseRules();
    if (chosen) {
      template = chosen;
      files = {};
    }
  }

  async function chooseFile(input: string, format: string) {
    const chosen = await wb.chooseSource(format);
    if (chosen) files = { ...files, [input]: chosen };
  }

  function create() {
    if (template && ready) wb.createProject({ name, parent, template, files });
  }
</script>

<h2 id="start-title" class="start-title">{t.start.heading}</h2>
<p class="lead">{t.start.intro}</p>
<section aria-labelledby="start-title" class="start">
  <PersonName id="start-person" />
</section>

<div class="cards">
  <section aria-labelledby="open-title">
    <h3 id="open-title">{t.start.openHeading} <Badge label="demonstrated" /></h3>
    <p class="note">{t.start.openText}</p>
    <button class="primary" onclick={() => wb.chooseProjectFolder()} disabled={!named || !!wb.busy}>{t.start.openButton}</button>
    {#if !named}<p class="note">{t.start.nameFirst}</p>{/if}
  </section>

  <section aria-labelledby="new-title">
    <h3 id="new-title">{t.start.newHeading} <Badge label="demonstrated" /></h3>
    <p class="note">{t.start.newText}</p>
    <label for="new-name">{t.start.name}<Required /></label>
    <input id="new-name" type="text" required bind:value={name} disabled={!!wb.busy} />
    <span class="label">{t.start.location}<Required /></span>
    <div class="row">
      <button onclick={chooseLocation} disabled={!!wb.busy}>{t.start.chooseLocation}</button>
      {#if parent}<code>{parent}</code>{/if}
    </div>
    {#if target}<p class="note">{t.start.folderPreview(target)}</p>{/if}

    <span class="label">{t.start.rulesFile}<Required /> <Badge label="prepared" /></span>
    <p class="note">{t.start.rulesHint}</p>
    <div class="row">
      <button onclick={chooseRules} disabled={!!wb.busy}>{t.start.chooseRules}</button>
      {#if template}<span><code>{sourceFileName(template.path)}</code> · {t.start.rulesSummary(template.fields, template.steps)}</span>{/if}
    </div>
    {#if template}
      {#each template.inputs as input (input.name)}
        <span class="label">{t.start.inputFile(input.name)}<Required /></span>
        <div class="row">
          <button onclick={() => chooseFile(input.name, input.format)} disabled={!!wb.busy}>{t.start.chooseFile}</button>
          {#if files[input.name]}<code>{sourceFileName(files[input.name])}</code>{/if}
        </div>
      {/each}
    {/if}
    <button class="primary" onclick={create} disabled={!ready || !!wb.busy}>{t.start.create}</button>
    {#if !named}<p class="note">{t.start.nameFirst}</p>{/if}
  </section>
</div>

<style>
  .lead { font-size: .95rem; line-height: 1.45; color: var(--muted); margin: 0 0 .75rem; }
  .start-title { font-size: 1.1rem; margin: 0 0 .25rem; }
  .start { padding: .9rem 1.25rem .6rem; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr)); gap: 1rem; align-items: start; }
  .row { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; margin-bottom: .75rem; }
  .row button { margin: 0; }
  .label { display: block; font-weight: 600; margin: .5rem 0 .4rem; }
</style>
