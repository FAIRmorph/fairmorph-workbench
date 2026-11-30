<script lang="ts">
  import { t } from '#lib/i18n/index.ts';

  let { label }: { label: 'demonstrated' | 'prepared' | 'planned' | 'partial' } = $props();
  const hints = { demonstrated: t.labels.demonstratedHint, prepared: t.labels.preparedHint, planned: t.labels.plannedHint, partial: t.labels.partialHint };
</script>

<span class="badge {label}" title={hints[label]}>{t.labels[label]}</span>

<style>
  .badge { display: inline-block; font-size: .62rem; font-weight: 600; letter-spacing: .03em; line-height: 1.4; border-radius: 999px; padding: 0 .4rem; vertical-align: middle; white-space: nowrap; border: 1px solid; }
  .demonstrated { color: #166534; background: #f0fdf4; border-color: #86efac; }
  .prepared { color: #1e40af; background: #eff6ff; border-color: #93c5fd; }
  .partial { color: #92400e; background: #fffbeb; border-color: #fcd34d; }
  .planned { color: #475569; background: #f8fafc; border-color: #94a3b8; border-style: dashed; }
</style>
