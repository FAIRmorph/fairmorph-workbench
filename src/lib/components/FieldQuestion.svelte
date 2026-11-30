<script lang="ts">
  import { untrack } from 'svelte';
  import type { FieldFactsInfo } from '#lib/engine-protocol.ts';
  import { t } from '#lib/i18n/index.ts';
  import { workbench as wb } from '#lib/workbench.svelte.ts';
  import PersonName from './PersonName.svelte';
  import Required from './Required.svelte';

  let { field }: { field: string } = $props();

  const ZERO_OPTIONS = ['measured_value', 'absence', 'not_applicable', 'unknown', 'other'];
  const TYPE_OPTIONS = ['integer', 'number', 'string', 'date', 'boolean'];

  let facts = $state<FieldFactsInfo | null>(null);
  let type = $state('');
  let description = $state('');
  let unit = $state('');
  let minimum = $state('');
  let maximum = $state('');
  let zero = $state('');
  let emptyMeaning = $state('');
  let emptyAsZero = $state(false);
  let basis = $state('');

  let numeric = $derived(type === 'integer' || type === 'number');
  let ready = $derived(!!facts && !!type && !!description.trim() && !!zero
    && (facts.empty === 0 || !!emptyMeaning.trim())
    && (facts.empty === 0 || !emptyAsZero || numeric)
    && (!minimum.trim() || Number.isFinite(Number(minimum)))
    && (!maximum.trim() || Number.isFinite(Number(maximum)))
    && !!wb.person.trim());

  /** Show only the person's own earlier answer again; the Workbench suggests nothing. */
  $effect(() => {
    const key = field;
    untrack(() => wb.inspectField(key)).then(result => {
      if (!result || key !== field) return;
      const own = result.definition?.fairmorph.status === 'defined' ? result.definition : null;
      const constraints = (own?.constraints ?? {}) as { minimum?: number; maximum?: number };
      const extension = (own?.fairmorph ?? {}) as Record<string, unknown>;
      const meanings = (extension.missing_meanings ?? {}) as Record<string, string>;
      const converted = ((extension.conversions ?? {}) as Record<string, { meaning: string }>)[''];
      type = own ? String(own.type ?? '') : '';
      description = own ? String(own.description ?? '') : '';
      unit = own ? String(extension.counting_unit ?? '') : '';
      minimum = constraints.minimum !== undefined ? String(constraints.minimum) : '';
      maximum = constraints.maximum !== undefined ? String(constraints.maximum) : '';
      zero = own ? String(extension.zero_meaning ?? '') : '';
      emptyAsZero = !!converted;
      emptyMeaning = converted ? converted.meaning : meanings[''] ?? '';
      basis = own ? String(extension.basis ?? '') : '';
      facts = result;
    });
  });

  function save() {
    if (!facts || !ready) return;
    wb.answerField({
      field,
      field_type: type,
      description,
      counting_unit: unit.trim() || null,
      minimum: numeric && minimum.trim() ? Number(minimum) : null,
      maximum: numeric && maximum.trim() ? Number(maximum) : null,
      zero_meaning: zero,
      empty_meaning: facts.empty > 0 ? emptyMeaning : null,
      empty_as_zero: facts.empty > 0 && emptyAsZero,
      basis: basis.trim() || null
    });
  }
</script>

{#if facts}
  <div class="question">
    <div class="facts">
      <p><strong>{t.questions.facts(facts.cells, facts.zero, facts.empty, facts.distinct_values)}</strong>
        <span class="note"> · {t.questions.factsNote}</span></p>
      {#if facts.samples.length}
        <details class="samples">
          <summary>{t.questions.samples(facts.samples.length)}</summary>
          <table>
            <thead><tr><th>{t.questions.sample}</th><th>{t.questions.count}</th></tr></thead>
            <tbody>
              {#each facts.samples as sample (sample.value)}
                <tr><td><code>{sample.value}</code></td><td>{sample.count}</td></tr>
              {/each}
            </tbody>
          </table>
        </details>
      {/if}
    </div>

    <div class="answers">
      <div class="q">
        <label for="answer-description">{t.questions.description}<Required /></label>
        <input id="answer-description" type="text" required bind:value={description} disabled={!!wb.busy} />
      </div>
      <div class="q">
        <label for="answer-unit">{t.questions.unit}</label>
        <input id="answer-unit" type="text" bind:value={unit} disabled={!!wb.busy} />
      </div>
      <div class="q">
        <label for="answer-zero">{t.questions.zero}<Required /></label>
        <select id="answer-zero" required bind:value={zero} disabled={!!wb.busy}>
          <option value="">{t.questions.choose}</option>
          {#each ZERO_OPTIONS as option (option)}<option value={option}>{t.zeroMeanings[option]}</option>{/each}
        </select>
      </div>
      {#if facts.empty > 0}
        <fieldset class="q">
          <legend>{t.questions.empty}<Required /></legend>
          <label class="inline"><input type="radio" name="answer-empty" value={false} bind:group={emptyAsZero} disabled={!!wb.busy} />
            {t.questions.emptyMissing}</label>
          <label class="inline"><input type="radio" name="answer-empty" value={true} bind:group={emptyAsZero} disabled={!!wb.busy} />
            {t.questions.emptyZero}</label>
          <label for="answer-empty" class="sub">{t.questions.emptyWords}<Required /></label>
          <input id="answer-empty" type="text" required bind:value={emptyMeaning} disabled={!!wb.busy} />
          {#if emptyAsZero}
            <p class="note">{t.questions.emptyZeroNote(facts.empty)}
              {#if type && !numeric}<strong>{t.questions.emptyZeroNumber}</strong>{/if}</p>
          {/if}
        </fieldset>
      {/if}
      <div class="q">
        <label for="answer-type">{t.questions.type}<Required /></label>
        <select id="answer-type" required bind:value={type} disabled={!!wb.busy}>
          <option value="">{t.questions.choose}</option>
          {#each TYPE_OPTIONS as option (option)}<option value={option}>{t.types[option]}</option>{/each}
        </select>
        {#if numeric}
          <div class="limits">
            <label>{t.questions.minimum}<input type="text" inputmode="decimal" bind:value={minimum} disabled={!!wb.busy} /></label>
            <label>{t.questions.maximum}<input type="text" inputmode="decimal" bind:value={maximum} disabled={!!wb.busy} /></label>
          </div>
        {/if}
      </div>
      <div class="q">
        <label for="answer-basis">{t.questions.basis}</label>
        <input id="answer-basis" type="text" bind:value={basis} disabled={!!wb.busy} />
      </div>
    </div>

    <p class="note">{t.questions.validity}</p>
    {#if !wb.person.trim()}<PersonName id="question-person" />{/if}
    <div class="actions">
      <button class="primary" onclick={save} disabled={!ready || !!wb.busy}>
        {wb.person.trim() ? t.questions.save(wb.person.trim()) : t.questions.saveNoPerson}</button>
      <button onclick={() => (wb.openQuestion = '')} disabled={!!wb.busy}>{t.questions.cancel}</button>
    </div>
  </div>
{/if}

<style>
  .question { margin-top: 1rem; border-top: 1px solid #e2e8f0; padding-top: 1rem; }
  .facts p { margin: 0 0 .5rem; }
  .samples { border: 1px solid var(--line); border-radius: 8px; padding: .5rem .9rem; background: var(--canvas); }
  .samples summary { cursor: pointer; font-weight: 600; }
  .samples table { max-width: 26rem; margin-top: .5rem; font-size: .9rem; }
  /* One question per block, separated by a line; the answer sits close below its question. */
  .answers { margin-top: 1.25rem; }
  .q { padding: 1.25rem 0; border: none; border-top: 1px solid #e2e8f0; border-radius: 0; margin: 0; }
  .q:first-child { border-top: none; padding-top: .25rem; }
  .q > label, .q > legend { display: block; color: var(--ink); font-weight: 600; margin-bottom: .5rem; padding: 0; }
  .q input[type='text'], .q select { margin: 0; }
  .q label.inline { margin: .4rem 0 0; }
  .q label.sub { margin-top: 1rem; }
  .q .note { margin: .6rem 0 0; }
  .limits { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem; }
  .limits label { margin: 0; }
  .limits input[type='text'] { margin-top: .4rem; }
  .actions { display: flex; gap: .5rem; flex-wrap: wrap; margin-top: 1rem; }
</style>
