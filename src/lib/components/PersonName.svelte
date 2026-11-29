<script lang="ts">
  import { t } from '$lib/i18n';
  import { workbench as wb } from '$lib/workbench.svelte';

  let { id = 'person' }: { id?: string } = $props();
</script>

<label for={id}>{t.person.label}</label>
<input {id} type="text" bind:value={wb.person} autocomplete="name" disabled={!!wb.busy} />
<p class="note">{wb.person.trim() ? t.person.hint : t.person.needed}</p>
