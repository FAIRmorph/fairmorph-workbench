<script lang="ts">
  import { t } from '#lib/i18n/index.ts';
  import Required from './Required.svelte';
  import { workbench as wb } from '#lib/workbench.svelte.ts';

  let { id = 'person' }: { id?: string } = $props();
</script>

<label for={id}>{t.person.label}<Required /></label>
<div class="person-field">
  <input {id} type="text" bind:value={wb.person} autocomplete="name" required
    aria-describedby="{id}-hint" disabled={!!wb.busy} />
  <p class="note hint" id="{id}-hint">
    {wb.person.trim() ? t.person.hint : t.person.needed}<br />{t.person.local}
  </p>
</div>

<style>
  .person-field { display: grid; grid-template-columns: minmax(12rem, 18rem) 1fr; gap: .4rem 1rem; align-items: center; margin-bottom: .5rem; }
  .person-field input { margin: 0; }
  .hint { margin: 0; font-size: .8rem; line-height: 1.4; }
  @media (max-width: 640px) { .person-field { grid-template-columns: 1fr; } }
</style>
