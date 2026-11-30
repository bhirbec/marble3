<script setup lang="ts">
/* The homepage's backdrop: the live world in universe.ts behind the whole page, under a scrim that
   keeps the hero text readable. Fixed and pointer-transparent, so the page scrolls and clicks as if
   it were not there. The engine is imported only on the client, after mount. With reduced motion it
   is one still frame; without WebGL, or if the engine fails, a painted gradient. */
import { onMounted, onUnmounted, ref } from 'vue';

import { oneAtATime } from '../gallery/budget';

const stage = ref<HTMLElement>();
const state = ref<'loading' | 'live' | 'still' | 'fallback'>('loading');
let stop = () => {};
let unmounted = false;

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

onMounted(async () => {
  if (!hasWebGL()) { state.value = 'fallback'; return; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const { mountUniverse } = await import('./universe');
    await oneAtATime(async () => {
      if (unmounted) return;
      const universe = mountUniverse(stage.value!, { still });
      stop = universe.dispose;
      await universe.ready;
    });
    if (!unmounted) state.value = still ? 'still' : 'live';
  } catch (err) {
    console.error(err);
    state.value = 'fallback';
  }
});

onUnmounted(() => {
  unmounted = true;
  stop();
});
</script>

<template>
  <div class="wm-universe" :data-state="state" aria-hidden="true">
    <div ref="stage" class="wm-universe-stage" />
    <div class="wm-universe-scrim" />
  </div>
</template>

<style scoped>
.wm-universe {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  background:
    radial-gradient(60% 50% at 78% 38%, color-mix(in srgb, var(--wm-cube-1) 22%, transparent), transparent),
    radial-gradient(50% 40% at 20% 85%, color-mix(in srgb, var(--wm-cube-3) 16%, transparent), transparent),
    var(--wm-scene-bg);
}
.wm-universe-stage {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 900ms ease 200ms;
}
[data-state='live'] .wm-universe-stage,
[data-state='still'] .wm-universe-stage { opacity: 1; }

/* The hero text sits left (wide) or on top (narrow): the page colour there, the world beyond. */
.wm-universe-scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(to bottom, var(--vp-c-bg) 0, transparent 120px),
    linear-gradient(to right, color-mix(in srgb, var(--vp-c-bg) var(--wm-scrim), transparent) 26%, transparent 62%);
}
@media (max-width: 959px) {
  .wm-universe-scrim {
    background:
      linear-gradient(to bottom, var(--vp-c-bg) 0, color-mix(in srgb, var(--vp-c-bg) var(--wm-scrim), transparent) 90px 400px, color-mix(in srgb, var(--vp-c-bg) 40%, transparent) 75%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wm-universe-stage { transition: none; }
}
</style>
