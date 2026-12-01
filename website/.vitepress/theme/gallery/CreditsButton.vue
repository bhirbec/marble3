<script setup lang="ts">
/* An example's credits, the same in every preview and play page: a Credits button at the bottom
   right opens a dialog with each work it ships (demos/<id>/credits.ts), its author, licence and
   what was changed. A credit whose licensor wants it beside the picture also stays on screen. */
import { computed, ref } from 'vue';
import { withBase } from 'vitepress';

import type { Credit } from '../../../demos/example';
import { EXAMPLES } from './entries';

const props = defineProps<{ id: string }>();
const modules = import.meta.glob<Credit[]>('../../../demos/*/credits.ts', { eager: true, import: 'CREDITS' });
const credits = computed(() => modules[`../../../demos/${props.id}/credits.ts`] ?? []);
const onScreen = computed(() => credits.value.filter((c) => c.onScreen));
const title = computed(() => EXAMPLES.find((e) => e.id === props.id)?.title ?? props.id);

const dialog = ref<HTMLDialogElement>();
const open = () => {
  // The cursor has to be free to read and close it; the player stops with the lock.
  if (document.pointerLockElement) document.exitPointerLock();
  dialog.value?.showModal();
};
const close = () => dialog.value?.close();
// A click on the backdrop lands on the dialog itself, outside its box.
const onClick = (e: MouseEvent) => {
  if (e.target === dialog.value) close();
};
</script>

<template>
  <div class="m3-credits-corner">
    <span v-for="c in onScreen" :key="c.work" class="m3-credits-shown">
      {{ c.work }}: <a :href="c.source" target="_blank" rel="noopener">{{ c.credit }}</a>
    </span>
    <button type="button" class="m3-credits-btn" aria-haspopup="dialog" @click="open">Credits</button>
    <!-- Keys and touches stay in here: the game listens on the whole document. -->
    <dialog
      ref="dialog"
      class="m3-credits-dialog"
      :aria-label="`${title} credits`"
      @click="onClick"
      @keydown.stop
      @keyup.stop
      @touchstart.stop
      @touchmove.stop
    >
      <div class="m3-credits-box">
        <header>
          <h2>{{ title }} · Credits</h2>
          <button type="button" class="m3-credits-close" aria-label="Close" @click="close">✕</button>
        </header>
        <ul v-if="credits.length">
          <li v-for="c in credits" :key="c.work">
            <strong>{{ c.work }}</strong>: <a :href="c.source" target="_blank" rel="noopener">{{ c.credit }}</a>,
            <a :href="c.licenseUrl" target="_blank" rel="noopener">{{ c.license }}</a><template v-if="c.changes">. Changed: {{ c.changes }}</template>.
          </li>
        </ul>
        <p v-else>Everything in this example is drawn by its code.</p>
        <p class="m3-credits-more"><a :href="withBase('/credits')">All credits and licences</a></p>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.m3-credits-corner {
  position: absolute;
  right: 10px;
  bottom: 10px;
  z-index: 250; /* over the engine's HUD (220) and the preview's link */
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 20px);
}
.m3-credits-shown {
  padding: 3px 7px;
  border-radius: 5px;
  background: rgba(5, 6, 12, 0.55);
  color: rgba(255, 255, 255, 0.85);
  font: 500 11px/1.3 var(--vp-font-family-base);
}
.m3-credits-shown a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.m3-credits-btn {
  padding: 4px 9px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 5px;
  background: rgba(5, 6, 12, 0.6);
  color: rgba(255, 255, 255, 0.9);
  font: 600 11px/1.3 var(--vp-font-family-base);
  cursor: pointer;
}
.m3-credits-btn:hover { background: rgba(5, 6, 12, 0.85); }
.m3-credits-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
.m3-credits-dialog {
  width: min(460px, calc(100vw - 32px));
  max-height: calc(100vh - 64px);
  padding: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: var(--m3-radius, 12px);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  box-shadow: 0 24px 60px -20px rgba(0, 0, 0, 0.6);
}
.m3-credits-dialog::backdrop { background: rgba(0, 0, 0, 0.45); }
.m3-credits-box { padding: 16px 18px 14px; font-size: 14px; line-height: 1.55; }
.m3-credits-box header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
/* Inside the examples page, the doc's h2 rule and spacing would apply too. */
.m3-credits-box h2 { margin: 0; padding: 0; border: 0; font: 600 16px/1.3 var(--m3-font-display, inherit); letter-spacing: normal; }
.m3-credits-box ul { margin: 12px 0 0; padding-left: 18px; }
.m3-credits-box li + li { margin-top: 8px; }
.m3-credits-box p { margin: 12px 0 0; }
.m3-credits-box a { color: var(--vp-c-brand-1); text-decoration: underline; text-underline-offset: 2px; }
.m3-credits-more { font-size: 13px; color: var(--vp-c-text-2); }
.m3-credits-close {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  color: var(--vp-c-text-2);
  cursor: pointer;
}
.m3-credits-close:hover { background: var(--vp-c-default-soft); color: var(--vp-c-text-1); }
.m3-credits-close:focus-visible { outline: 2px solid var(--vp-c-brand-1); }
</style>
