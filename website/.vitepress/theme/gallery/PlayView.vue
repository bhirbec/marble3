<script setup lang="ts">
/* An example's play page: the whole window is the game, the player is in it from the start, and a
   thin bar leads back to the example's page. Browser full screen is a button (it needs the click);
   where the browser has none, the page already fills the viewport. Pointer lock waits for a click
   on the scene or a movement key. */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { withBase } from 'vitepress';

import { loadExample } from './catalog';
import ExampleCredits from './ExampleCredits.vue';
import { EXAMPLES } from './entries';
import type { Stage } from './stage';

const props = defineProps<{ id: string }>();
const entry = computed(() => EXAMPLES.find((e) => e.id === props.id));

const screen = ref<HTMLElement>();
const status = ref<'loading' | 'ready' | 'nowebgl' | 'error'>('loading');
const touch = ref(false);
const canFull = ref(false);
const isFull = ref(false);
let stage: Stage | undefined;
let gone = false;

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

const syncFull = () => { isFull.value = !!document.fullscreenElement; };
const toggleFull = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
};

onMounted(async () => {
  touch.value = matchMedia('(pointer: coarse)').matches;
  canFull.value = !!document.fullscreenEnabled;
  document.addEventListener('fullscreenchange', syncFull);
  document.documentElement.classList.add('wm-playing');
  if (!hasWebGL()) { status.value = 'nowebgl'; return; }
  try {
    const [{ mountStage }, mount] = await Promise.all([import('./stage'), loadExample(props.id)]);
    if (gone) return;
    const s = await mountStage(screen.value!, mount, 'play', false);
    if (gone) { s.dispose(); return; }
    stage = s;
    status.value = 'ready';
  } catch (err) {
    console.error(err);
    status.value = 'error';
  }
});

onUnmounted(() => {
  gone = true;
  stage?.dispose();
  document.removeEventListener('fullscreenchange', syncFull);
  document.documentElement.classList.remove('wm-playing');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
</script>

<template>
  <main class="wm-play-view">
    <div ref="screen" class="wm-play-screen" />
    <div v-if="status !== 'ready'" class="wm-play-status" role="status">
      <template v-if="status === 'nowebgl'">This game needs WebGL, which this browser has turned off.</template>
      <template v-else-if="status === 'error'">This game failed to start.</template>
      <template v-else>Building the world…</template>
    </div>
    <header class="wm-play-bar">
      <a class="wm-play-btn" :href="withBase(`/examples/#${id}`)">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        Back
      </a>
      <h1>{{ entry?.title ?? id }}</h1>
      <button v-if="canFull" type="button" class="wm-play-btn" :aria-pressed="isFull" @click="toggleFull">
        {{ isFull ? 'Exit full screen' : 'Full screen' }}
      </button>
    </header>
    <!-- The sky and models ask for a visible credit beside the picture, so it stays on screen. -->
    <footer class="wm-play-credits"><ExampleCredits :id="id" compact /></footer>
    <p v-if="status === 'ready' && entry" class="wm-play-help">{{ touch ? entry.controls.touch : entry.controls.desktop }}</p>
  </main>
</template>

<style scoped>
.wm-play-view {
  position: fixed;
  inset: 0;
  background: #05060c;
  color: #fff;
}
.wm-play-screen { position: absolute; inset: 0; }
.wm-play-status {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 15px;
  color: #d9dbea;
}
.wm-play-bar {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 250; /* over the engine's HUD (220) */
  display: flex;
  align-items: center;
  gap: 12px;
  pointer-events: none;
}
.wm-play-bar > * { pointer-events: auto; }
.wm-play-bar h1 {
  margin: 0 auto 0 4px;
  font: 600 15px/1 var(--wm-font-display);
  letter-spacing: var(--wm-display-tracking);
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}
.wm-play-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: var(--wm-radius-sm);
  background: rgba(10, 12, 22, 0.75);
  color: #fff;
  font: 600 13px/1 var(--vp-font-family-base);
  text-decoration: none;
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.wm-play-btn:hover { background: rgba(10, 12, 22, 0.95); }
.wm-play-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
.wm-play-btn svg { width: 16px; height: 16px; }
.wm-play-credits {
  position: absolute;
  right: 10px;
  bottom: 8px;
  z-index: 250;
  max-width: min(560px, calc(100vw - 20px));
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(5, 6, 12, 0.55);
  text-align: right;
}
.wm-play-credits:empty { display: none; }
/* The engine's HUD starts under the bar (stage.ts); the controls note sits at the right, then fades. */
.wm-play-help {
  position: absolute;
  top: 56px;
  right: 12px;
  z-index: 250;
  max-width: min(420px, calc(100vw - 24px));
  margin: 0;
  padding: 7px 12px;
  border-radius: 8px;
  background: rgba(10, 12, 22, 0.78);
  font-size: 13px;
  line-height: 1.35;
  text-align: right;
  pointer-events: none;
  animation: wm-fade 8s forwards;
}
@keyframes wm-fade { 0%, 80% { opacity: 1; } 100% { opacity: 0; visibility: hidden; } }
@media (prefers-reduced-motion: reduce) {
  .wm-play-help { animation-duration: 0.01s; animation-delay: 8s; }
}
</style>
