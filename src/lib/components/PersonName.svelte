<script lang="ts">
  import { t } from '$lib/i18n';
  import { workbench as wb } from '$lib/workbench.svelte';

  let { id = 'person', required = false }: { id?: string; required?: boolean } = $props();
</script>

<label for={id}>{t.person.label}{#if required} <span class="required">({t.person.required})</span>{/if}</label>
<input {id} type="text" bind:value={wb.person} autocomplete="name" {required} aria-required={required}
  aria-describedby="{id}-hint {id}-local" disabled={!!wb.busy} />
<p class="note hint" id="{id}-hint">{wb.person.trim() ? t.person.hint : t.person.needed}</p>
<p class="note hint" id="{id}-local">{t.person.local}</p>

<style>
  .required { font-weight: normal; font-size: .85rem; color: #9f1239; }
  .hint { margin: 0 0 .2rem; font-size: .82rem; }
  input { margin-bottom: .4rem; }
</style>
