<script setup lang="ts">
/* One example's live preview, with its Play and Credits buttons on the scene. The scene boots when it nears
   the viewport (the engine is only ever imported here, on the client), tours on its own while on
   screen and within the budget, and takes no input; Play, or a click anywhere on the scene, opens
   its play page; an example a tutorial builds has a Tutorial button beside Play. Reduced motion shows a still frame; no WebGL shows a note instead. */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';

import { loadExample } from './catalog';
import CreditsButton from './CreditsButton.vue';
import { EXAMPLES } from './entries';
import type { Stage } from './stage';

// `noTutorial` on the tutorial's own page, where the button would lead back to itself.
const props = defineProps<{ id: string; noTutorial?: boolean }>();
const entry = computed(() => EXAMPLES.find((e) => e.id === props.id));
const playUrl = computed(() => withBase(`/play/${props.id}`));
const tutorialUrl = computed(() => (!props.noTutorial && entry.value?.tutorial ? withBase(entry.value.tutorial) : undefined));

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
  <div ref="root" class="m3-stage" :data-status="status">
    <div ref="screen" class="m3-stage-screen" />
    <!-- The whole scene opens the game too; the visible, focusable control is the Play button. -->
    <a class="m3-stage-cover" :href="playUrl" tabindex="-1" aria-hidden="true" />
    <div v-if="status !== 'ready'" class="m3-stage-status" role="status">
      <template v-if="status === 'nowebgl'">This example needs WebGL, which this browser has turned off.</template>
      <template v-else-if="status === 'error'">This example failed to start.</template>
      <template v-else><span class="m3-stage-spinner" aria-hidden="true" />Building the world…</template>
    </div>
    <div class="m3-stage-actions">
      <a class="m3-play" :href="playUrl" :aria-label="`Play ${entry?.title ?? id}`">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        Play
      </a>
      <a v-if="tutorialUrl" class="m3-play m3-tutorial" :href="tutorialUrl" :aria-label="`Tutorial: build ${entry?.title ?? id}`">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zm16 0h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /></svg>
        Tutorial
      </a>
    </div>
    <CreditsButton :id="id" />
  </div>
</template>

<style scoped>
.m3-stage {
  position: relative;
  width: 100%;
  margin: 16px 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: var(--m3-border-width) solid var(--m3-card-border);
  border-radius: var(--m3-radius);
  background: #05060c;
  box-shadow: var(--m3-card-shadow);
}
@media (max-width: 639px) {
  .m3-stage { aspect-ratio: 4 / 3; }
}
/* The scene is only a picture of the game here: clicks go to the link over it. */
.m3-stage-screen { position: absolute; inset: 0; pointer-events: none; }
.m3-stage-cover { position: absolute; inset: 0; cursor: pointer; }
.m3-stage-actions {
  position: absolute;
  left: 14px;
  bottom: 14px;
  display: flex;
  gap: 10px;
}
.m3-play {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px 9px 14px;
  border-radius: var(--m3-radius-sm);
  background: var(--vp-button-brand-bg);
  box-shadow: 0 6px 20px -6px rgba(0, 0, 0, 0.6);
  color: var(--vp-button-brand-text) !important;
  font: 600 14px/1.2 var(--vp-font-family-base);
  text-decoration: none !important;
  transition: background 0.2s, transform 0.2s;
}
.m3-play:hover { background: var(--vp-button-brand-hover-bg); transform: translateY(-1px); }
.m3-play:focus-visible { outline: 2px solid #fff; outline-offset: 2px; box-shadow: 0 0 0 5px var(--vp-c-brand-1); }
.m3-play svg { width: 16px; height: 16px; }
.m3-tutorial { background: rgba(10, 12, 22, 0.78); border: 1px solid rgba(255, 255, 255, 0.3); color: #fff !important; }
.m3-tutorial:hover { background: rgba(10, 12, 22, 0.92); }
.m3-stage-status {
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
.m3-stage-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.25);
  border-top-color: #fff;
  border-radius: 50%;
  animation: m3-spin 0.9s linear infinite;
}
@keyframes m3-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .m3-stage-spinner { animation: none; }
  .m3-play { transition: none; }
  .m3-play:hover { transform: none; }
}
</style>
