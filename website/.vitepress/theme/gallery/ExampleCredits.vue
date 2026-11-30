<script setup lang="ts">
/* An example's credits, from demos/<id>/credits.ts: each third-party work it ships, its author,
   licence and what was changed. An example without the file ships nothing it did not draw. */
import { computed } from 'vue';

import type { Credit } from '../../../demos/example';

const props = withDefaults(defineProps<{ id: string; compact?: boolean }>(), { compact: false });
const modules = import.meta.glob<Credit[]>('../../../demos/*/credits.ts', { eager: true, import: 'CREDITS' });
const credits = computed(() => modules[`../../../demos/${props.id}/credits.ts`] ?? []);
</script>

<template>
  <div v-if="credits.length || !compact" class="wm-credits" :class="{ compact }">
    <template v-if="credits.length">
      <span class="label">Credits</span>
      <span v-for="(c, i) in credits" :key="i" class="item">
        {{ c.work }}: <a :href="c.source" target="_blank" rel="noopener">{{ c.credit }}</a>,
        <a :href="c.licenseUrl" target="_blank" rel="noopener">{{ c.license }}</a><template v-if="c.changes && !compact"> ({{ c.changes }})</template><template v-if="i < credits.length - 1">; </template>
      </span>
    </template>
    <span v-else-if="!compact" class="item">Every texture and model in this example is drawn by its code.</span>
  </div>
</template>

<style scoped>
.wm-credits { font-size: 13px; line-height: 1.6; color: var(--vp-c-text-2); }
.label {
  margin-right: 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--vp-c-text-3);
}
.wm-credits a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.compact { font-size: 11px; line-height: 1.45; color: rgba(255, 255, 255, 0.82); }
.compact .label { color: rgba(255, 255, 255, 0.6); }
</style>
