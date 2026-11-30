<script lang="ts">
  import { t } from '#lib/i18n/index.ts';
  import { shortRevision } from '#lib/run-report.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import Badge from './Badge.svelte';
  import StepFooter from './StepFooter.svelte';

  async function attach() {
    const template = await wb.chooseRules();
    if (template) await wb.attachRules(template);
  }
</script>

{#if wb.project}
  <section aria-labelledby="project-title">
    <h2 id="project-title">{wb.project.name} <Badge label="demonstrated" /></h2>
    <p class="note">{t.project.text}</p>
    <p><span class="label">{t.project.folder}</span> <code>{wb.project.project_path}</code></p>

    <h3>{t.project.originals}</h3>
    {#if wb.project.resources.length}
      <table>
        <thead><tr><th>{t.project.file}</th><th>{t.project.input}</th><th>{t.project.checksum}</th></tr></thead>
        <tbody>
          {#each wb.project.resources as resource (resource.resource_id)}
            <tr>
              <td>{resource.original_name}</td>
              <td><code>{resource.role}</code></td>
              <td><code title={resource.sha256}>{shortRevision(resource.sha256)}…</code> · {t.project.unchanged}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="note">{t.project.noOriginals}</p>
    {/if}

    <h3>{t.project.rules} <Badge label="prepared" /></h3>
    {#if wb.rules && wb.approval}
      <p>
        {#if wb.rules.title}{t.project.rulesTitle(wb.rules.title)} · {/if}
        <code title={wb.approval.rules_sha256}>{t.project.rulesRevision(shortRevision(wb.approval.rules_sha256))}</code>
        {#if wb.rules.parent_sha256}<span class="note"> · {t.project.rulesParent(shortRevision(wb.rules.parent_sha256))}</span>{/if}
      </p>
    {:else}
      <p class="note">{t.project.noRules}</p>
      <button onclick={attach} disabled={!!wb.busy || !wb.project.resources.length}>{t.project.attachRules}</button>
    {/if}
    <StepFooter step="project" />
  </section>
{/if}

<style>
  .label { font-weight: 600; margin-right: .3rem; }
</style>
