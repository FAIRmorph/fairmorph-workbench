<script lang="ts">
  import type { PersonInfo } from '$lib/engine-protocol';
  import { when } from '$lib/format';
  import { t } from '$lib/i18n';
  import { derivedTermStatements } from '$lib/run-report';
  import { workbench as wb } from '$lib/workbench.svelte';
  import Badge from './Badge.svelte';
  import StepFooter from './StepFooter.svelte';
  import PersonName from './PersonName.svelte';
  import Required from './Required.svelte';

  const LICENSES = [
    ['https://creativecommons.org/publicdomain/zero/1.0/legalcode', 'CC0 1.0'],
    ['https://creativecommons.org/licenses/by/4.0/legalcode', 'CC BY 4.0'],
    ['https://creativecommons.org/licenses/by-nc/4.0/legalcode', 'CC BY-NC 4.0']
  ];

  let title = $state('');
  let abstractText = $state('');
  let license = $state('');
  let creator = $state({ given_name: '', surname: '', organization: '', orcid: '' });
  let contactIsCreator = $state(true);
  let contact = $state({ given_name: '', surname: '', email: '' });
  let edited = $state(false);

  let approved = $derived(wb.dataset?.status === 'approved' ? wb.dataset : null);
  let validTitle = $derived(title.trim().length >= 5 && title.trim().length <= 255);
  let hasCreator = $derived(!!approved?.metadata.creators?.length);

  /** Show the confirmed description again; nothing is filled in for the person. */
  $effect(() => {
    const metadata = approved?.metadata;
    title = metadata?.title ?? '';
    abstractText = metadata?.abstract ?? '';
    license = metadata?.license ?? '';
    const savedCreator = metadata?.creators?.[0];
    const savedContact = metadata?.contacts?.[0];
    creator = {
      given_name: savedCreator?.given_name ?? '', surname: savedCreator?.surname ?? '',
      organization: savedCreator?.organization ?? '', orcid: savedCreator?.orcid ?? ''
    };
    contactIsCreator = !savedContact || JSON.stringify(savedContact) === JSON.stringify(savedCreator);
    contact = { given_name: savedContact?.given_name ?? '', surname: savedContact?.surname ?? '', email: savedContact?.email ?? '' };
    edited = false;
  });

  function people(person: PersonInfo): PersonInfo[] {
    return person.surname.trim() ? [person] : [];
  }

  async function confirm() {
    const creators = people(creator);
    await wb.confirmDataset({
      title, abstract_text: abstractText, license: license || null,
      creators, contacts: contactIsCreator ? creators : people(contact)
    });
  }
</script>

<section aria-labelledby="export-title">
  <h2 id="export-title">{t.export.heading} <Badge label="partial" /></h2>

  <section aria-labelledby="dataset-title" class="inner">
    <h3 id="dataset-title">{t.export.datasetHeading}</h3>
    <p class="note">{t.export.datasetText}</p>
    <p class="status" class:done={!!approved}>
      {approved ? t.export.datasetConfirmed(approved.confirmed_by, when(approved.confirmed_at)) : t.export.datasetNone}</p>
    <div class="form" oninput={() => (edited = true)} onchange={() => (edited = true)}>
      <label for="title">{t.export.title}<Required /></label>
      <input id="title" type="text" required bind:value={title} maxlength="255" disabled={!!wb.busy} />
      <label for="abstract">{t.export.abstract}</label>
      <textarea id="abstract" rows="3" bind:value={abstractText} disabled={!!wb.busy}></textarea>
      <label for="license">{t.export.license}</label>
      <select id="license" bind:value={license} disabled={!!wb.busy}>
        <option value="">{t.export.noLicense}</option>
        {#each LICENSES as [url, name] (url)}<option value={url}>{name}</option>{/each}
      </select>
      <fieldset>
        <legend>{t.export.creator}</legend>
        <div class="pair">
          <label>{t.export.givenName}<input type="text" bind:value={creator.given_name} disabled={!!wb.busy} /></label>
          <label>{t.export.surname}<Required /><input type="text" required bind:value={creator.surname} disabled={!!wb.busy} /></label>
        </div>
        <label>{t.export.organization}<input type="text" bind:value={creator.organization} disabled={!!wb.busy} /></label>
        <label>{t.export.orcid}<input type="text" bind:value={creator.orcid} disabled={!!wb.busy} /></label>
      </fieldset>
      <label class="inline"><input type="checkbox" bind:checked={contactIsCreator} disabled={!!wb.busy} /> {t.export.contactIsCreator}</label>
      {#if !contactIsCreator}
        <fieldset>
          <legend>{t.export.contact}</legend>
          <div class="pair">
            <label>{t.export.givenName}<input type="text" bind:value={contact.given_name} disabled={!!wb.busy} /></label>
            <label>{t.export.surname}<Required /><input type="text" required bind:value={contact.surname} disabled={!!wb.busy} /></label>
          </div>
          <label>{t.export.email}<input type="email" bind:value={contact.email} disabled={!!wb.busy} /></label>
        </fieldset>
      {/if}
    </div>
    {#if !wb.person.trim()}<PersonName id="dataset-person" />{/if}
    <button class:primary={!approved} onclick={confirm} disabled={!validTitle || !wb.person.trim() || (!!approved && !edited) || !!wb.busy}>
      {wb.person.trim() ? t.export.confirmDataset(wb.person.trim()) : t.export.confirmDatasetNoPerson}</button>
  </section>

  {#if wb.runView}
    <section aria-labelledby="archive-title" class="inner">
      <h3 id="archive-title">{t.export.archiveHeading}</h3>
      <p class="note">{t.export.forRun(when(wb.runView.started_at))}</p>
      {#if wb.runView.has_dwca_mapping}
        <p class="note">{t.export.archiveText}</p>
        {#if !hasCreator}<p class="note"><strong>{t.export.needsDataset}</strong></p>{/if}
        <button class="primary" onclick={() => wb.exportArchive()} disabled={!hasCreator || !!wb.busy}>{t.export.create}</button>
      {:else}
        <p class="note">{t.export.noMapping}</p>
      {/if}
      {#if wb.dwcaExport}
        <div role="status" class="result">
          <p><strong>{t.export.created(wb.dwcaExport.export_id)}</strong></p>
          <ul>
            {#each wb.dwcaExport.tables as table (table.file)}<li>{t.export.tableLine(table.row_type, table.rows, table.file)}</li>{/each}
            {#each derivedTermStatements(wb.dwcaExport) as sentence}<li>{sentence}</li>{/each}
            <li>{t.export.validated}</li>
          </ul>
          <p class="note">{t.export.notValidated}</p>
          {#if wb.savedArchive}
            <p>{t.export.saved(wb.savedArchive)}</p>
          {:else}
            <p class="note">{t.export.notSaved}</p>
            <button onclick={() => wb.saveArchive()} disabled={!!wb.busy}>{t.export.saveAgain}</button>
          {/if}
        </div>
      {/if}
    </section>
  {/if}
  <StepFooter step="export" />
</section>

<style>
  .status { font-weight: 600; color: #9a3412; }
  .status.done { color: #166534; font-weight: normal; }
  .form { max-width: 40rem; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
  .result { border-top: 1px solid #e2e8f0; margin-top: 1rem; }
</style>
