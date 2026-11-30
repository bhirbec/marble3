<script setup lang="ts">
/* One example, running live in the page. It boots when it nears the viewport (the engine is only
   ever imported here, on the client), runs while on screen and within the budget, and goes full
   screen on request — the same world, so nothing restarts. Reduced motion shows a still frame
   and waits for Play; no WebGL shows a note instead. */
import { computed, onMounted, onUnmounted, ref } from 'vue';

import { EXAMPLES, loadExample } from './catalog';
import type { Stage } from './stage';

const props = withDefaults(defineProps<{ id: string; card?: boolean }>(), { card: false });
const entry = computed(() => EXAMPLES.find((e) => e.id === props.id));

const root = ref<HTMLElement>();
const screen = ref<HTMLElement>();
const status = ref<'waiting' | 'loading' | 'ready' | 'nowebgl' | 'error'>('waiting');
const full = ref(false);
const running = ref(false);
const paused = ref(false);
const playable = ref(false);
const touch = ref(false);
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
  paused.value = still;
  try {
    const [{ mountStage }, mount] = await Promise.all([import('./stage'), loadExample(props.id)]);
    if (gone) return;
    const s = await mountStage(screen.value!, mount, still, {
      change: (state) => {
        full.value = state.full;
        running.value = state.running;
      },
    });
    if (gone) { s.dispose(); return; }
    stage = s;
    playable.value = s.playable;
    status.value = 'ready';
  } catch (err) {
    console.error(err);
    status.value = 'error';
  }
};

const toggleFull = () => stage?.toggleFull();
const togglePause = () => {
  paused.value = !paused.value;
  stage?.setPaused(paused.value);
};

const help = computed(() => {
  if (!playable.value) return touch.value ? 'Drag to orbit · pinch to zoom' : 'Drag to orbit · scroll to zoom';
  const move = touch.value ? 'Left stick moves · swipe to look · tap Jump' : 'Click to look around · WASD moves · Space jumps';
  return [move, entry.value?.keys, touch.value ? '' : 'Esc leaves'].filter(Boolean).join(' · ');
});

onMounted(() => {
  touch.value = matchMedia('(pointer: coarse)').matches;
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
  <figure ref="root" class="wm-stage" :class="{ card, full }" :data-status="status" :data-running="running" role="group" :aria-label="`${entry?.title ?? id} — live example`">
    <div ref="screen" class="wm-stage-screen" />

    <div v-if="status !== 'ready'" class="wm-stage-status" role="status">
      <template v-if="status === 'nowebgl'">This example needs WebGL, which this browser has turned off.</template>
      <template v-else-if="status === 'error'">This example failed to start.</template>
      <template v-else><span class="wm-stage-spinner" aria-hidden="true" />Building the world…</template>
    </div>

    <div v-if="status === 'ready'" class="wm-stage-bar">
      <p v-if="full" class="wm-stage-help">{{ help }}</p>
      <button type="button" class="wm-stage-btn" :aria-pressed="paused" :aria-label="paused ? 'Play the animation' : 'Pause the animation'" @click="togglePause">
        <svg v-if="paused" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
      </button>
      <button type="button" class="wm-stage-btn wm-stage-full" :aria-label="full ? 'Leave full screen' : playable ? 'Explore full screen' : 'Full screen'" @click="toggleFull">
        <svg v-if="!full" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        <span v-if="!card || full">{{ full ? 'Leave' : playable ? 'Explore' : 'Full screen' }}</span>
      </button>
    </div>
  </figure>
</template>

<style scoped>
.wm-stage {
  position: relative;
  width: 100%;
  margin: 20px 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: var(--wm-border-width) solid var(--wm-card-border);
  border-radius: var(--wm-radius);
  background: #05060c;
  box-shadow: var(--wm-card-shadow);
}
.wm-stage.card { margin: 0; aspect-ratio: 4 / 3; }
@media (max-width: 639px) {
  .wm-stage:not(.card) { aspect-ratio: 4 / 3; }
}
.wm-stage.full {
  position: fixed;
  inset: 0;
  z-index: 100; /* over VitePress's nav (30) and sidebar (60), under the engine's touch stick (130) */
  margin: 0;
  aspect-ratio: auto;
  border: 0;
  border-radius: 0;
}
.wm-stage-screen { position: absolute; inset: 0; }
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
/* The controls note shows on entering full screen, then gets out of the way. */
@keyframes wm-fade { 0%, 80% { opacity: 1; } 100% { opacity: 0; visibility: hidden; } }
.wm-stage-bar {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 250; /* over the engine's HUD (220) */
  display: flex;
  align-items: center;
  gap: 6px;
}
.full .wm-stage-bar { top: 14px; right: 14px; }
/* The engine's HUD keeps the top-left, top-centre and bottom; the controls take the top-right. */
.wm-stage-help {
  position: fixed;
  top: 64px;
  left: 50%;
  max-width: calc(100vw - 28px);
  margin: 0;
  transform: translateX(-50%);
  text-align: center;
  animation: wm-fade 7s forwards;
  padding: 7px 12px;
  border-radius: 8px;
  background: rgba(10, 12, 22, 0.78);
  color: #fff;
  font-size: 13px;
  line-height: 1.35;
}
.wm-stage-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  min-width: 34px;
  padding: 0 9px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: var(--wm-radius-sm);
  background: rgba(10, 12, 22, 0.72);
  color: #fff;
  font: 600 13px/1 var(--vp-font-family-base);
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.wm-stage-btn:hover { background: rgba(10, 12, 22, 0.92); }
.wm-stage-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
.wm-stage-btn svg { width: 16px; height: 16px; }
@media (prefers-reduced-motion: reduce) {
  .wm-stage-spinner { animation: none; }
  .wm-stage-help { animation-duration: 0.01s; animation-delay: 7s; }
}
</style>
