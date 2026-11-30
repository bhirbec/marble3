<script setup lang="ts">
import { onMounted, useId } from 'vue';

import { ARTS, art, chooseArt, syncArt } from './directions';

defineProps<{ screen?: boolean }>();
const id = useId();
onMounted(syncArt);
</script>

<template>
  <div class="wm-art-picker" :class="{ screen }">
    <label :for="id">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
        <path d="M12 3 20 7.5v9L12 21 4 16.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" />
      </svg>
      <span>Style</span>
    </label>
    <select :id="id" :value="art" @change="chooseArt(($event.target as HTMLSelectElement).value as never)">
      <option v-for="a in ARTS" :key="a.id" :value="a.id">{{ a.label }}</option>
    </select>
  </div>
</template>

<style scoped>
.wm-art-picker {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--vp-c-text-2);
}
.wm-art-picker label {
  display: flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}
select {
  height: 32px;
  padding: 0 26px 0 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: var(--wm-radius-sm, 8px);
  background: var(--vp-c-bg-alt) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23888' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 9px center / 10px 6px;
  color: var(--vp-c-text-1);
  font: inherit;
  cursor: pointer;
  appearance: none;
}
select:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}
/* In the nav bar from 768px; below that it lives in the menu screen instead. */
.wm-art-picker:not(.screen) { display: none; }
@media (min-width: 768px) {
  .wm-art-picker:not(.screen) { display: flex; }
}
@media (min-width: 768px) and (max-width: 1099px) {
  .wm-art-picker:not(.screen) label span { display: none; }
}
.wm-art-picker.screen {
  justify-content: space-between;
  margin: 12px 0 0;
  padding: 12px 14px 12px 16px;
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
}
</style>
