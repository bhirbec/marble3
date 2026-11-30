<script setup lang="ts">
/* One example's live preview, with its Play and Credits buttons on the scene. The scene boots when it nears
   the viewport (the engine is only ever imported here, on the client), tours on its own while on
   screen and within the budget, and takes no input; Play, or a click anywhere on the scene, opens
   its play page. Reduced motion shows a still frame; no WebGL shows a note instead. */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';

import { loadExample } from './catalog';
import CreditsButton from './CreditsButton.vue';
import { EXAMPLES } from './entries';
import type { Stage } from './stage';

const props = defineProps<{ id: string }>();
const entry = computed(() => EXAMPLES.find((e) => e.id === props.id));
const playUrl = computed(() => withBase(`/play/${props.id}`));

const root = ref<HTMLElement>();
const screen = ref<HTMLElement>();
const status = ref<'waiting' | 'loading' | 'ready' | 'nowebgl' | 'error'>('waiting');
let stage: Stage | undefined;
let gone = false;
let near: IntersectionObserver | undefined;

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

const boot = async () => {
  if (!hasWebGL()) { status.value = 'nowebgl'; return; }
  status.value = 'loading';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const [{ mountStage }, mount] = await Promise.all([import('./stage'), loadExample(props.id)]);
    if (gone) return;
    const s = await mountStage(screen.value!, mount, 'preview', still);
    if (gone) { s.dispose(); return; }
    stage = s;
    status.value = 'ready';
  } catch (err) {
    console.error(err);
    status.value = 'error';
  }
};

onMounted(() => {
  near = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    near?.disconnect();
    void boot();
  }, { rootMargin: '300px' });
  near.observe(root.value!);
});

onUnmounted(() => {
  gone = true;
  near?.disconnect();
  stage?.dispose();
});
</script>

<template>
  <div ref="root" class="wm-stage" :data-status="status">
    <div ref="screen" class="wm-stage-screen" />
    <!-- The whole scene opens the game too; the visible, focusable control is the Play button. -->
    <a class="wm-stage-cover" :href="playUrl" tabindex="-1" aria-hidden="true" />
    <div v-if="status !== 'ready'" class="wm-stage-status" role="status">
      <template v-if="status === 'nowebgl'">This example needs WebGL, which this browser has turned off.</template>
      <template v-else-if="status === 'error'">This example failed to start.</template>
      <template v-else><span class="wm-stage-spinner" aria-hidden="true" />Building the world…</template>
    </div>
    <a class="wm-play" :href="playUrl" :aria-label="`Play ${entry?.title ?? id}`">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
      Play
    </a>
    <CreditsButton :id="id" />
  </div>
</template>

<style scoped>
.wm-stage {
  position: relative;
  width: 100%;
  margin: 16px 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: var(--wm-border-width) solid var(--wm-card-border);
  border-radius: var(--wm-radius);
  background: #05060c;
  box-shadow: var(--wm-card-shadow);
}
@media (max-width: 639px) {
  .wm-stage { aspect-ratio: 4 / 3; }
}
/* The scene is only a picture of the game here: clicks go to the link over it. */
.wm-stage-screen { position: absolute; inset: 0; pointer-events: none; }
.wm-stage-cover { position: absolute; inset: 0; cursor: pointer; }
.wm-play {
  position: absolute;
  left: 14px;
  bottom: 14px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px 9px 14px;
  border-radius: var(--wm-radius-sm);
  background: var(--vp-button-brand-bg);
  box-shadow: 0 6px 20px -6px rgba(0, 0, 0, 0.6);
  color: var(--vp-button-brand-text) !important;
  font: 600 14px/1.2 var(--vp-font-family-base);
  text-decoration: none !important;
  transition: background 0.2s, transform 0.2s;
}
.wm-play:hover { background: var(--vp-button-brand-hover-bg); transform: translateY(-1px); }
.wm-play:focus-visible { outline: 2px solid #fff; outline-offset: 2px; box-shadow: 0 0 0 5px var(--vp-c-brand-1); }
.wm-play svg { width: 16px; height: 16px; }
.wm-stage-status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  color: #d9dbea;
  font-size: 14px;
  text-align: center;
  pointer-events: none;
}
.wm-stage-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.25);
  border-top-color: #fff;
  border-radius: 50%;
  animation: wm-spin 0.9s linear infinite;
}
@keyframes wm-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .wm-stage-spinner { animation: none; }
  .wm-play { transition: none; }
  .wm-play:hover { transform: none; }
}
</style>
