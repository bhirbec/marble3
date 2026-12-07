<script setup lang="ts">
/* An example's play page: the whole window is the game, and a thin bar leads back to the example's
   page. It is rendered on the server too, so its title, intro and controls are in the HTML before
   the game loads. The world waits, frozen, under a small controls panel until Start: that click is
   what adds the player and takes the pointer. Controls, in the bar, brings the panel back and
   holds the game meanwhile. Browser full screen is a button (it needs the click); where the browser
   has none, the page already fills the viewport. */
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { withBase } from 'vitepress';

import { loadExample } from './catalog';
import CreditsButton from './CreditsButton.vue';
import { EXAMPLES } from './entries';
import type { Stage } from './stage';

const props = defineProps<{ id: string }>();
const entry = computed(() => EXAMPLES.find((e) => e.id === props.id));

const screen = ref<HTMLElement>();
const startButton = ref<HTMLButtonElement>();
const status = ref<'loading' | 'ready' | 'nowebgl' | 'error'>('loading');
/* 'intro' before the first Start, 'held' while Controls has the panel back up. */
const phase = ref<'intro' | 'playing' | 'held'>('intro');
const touch = ref(false);
const canFull = ref(false);
const isFull = ref(false);
const goalId = useId();
let stage: Stage | undefined;
let gone = false;

const controls = computed(() => entry.value?.controls[touch.value ? 'touch' : 'desktop'] ?? []);
const failed = computed(() => status.value === 'nowebgl' || status.value === 'error');
// A first-person game takes the mouse on Start; an orbit scene and a touchscreen do not.
const locks = computed(() => !touch.value && entry.value?.view === 'first-person');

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

/** Start or Resume. A click (or Enter, or Space) may take the pointer; Esc may not: browsers refuse
    it the lock, and the next click on the scene asks again. */
const begin = (byClick: boolean) => {
  if (!stage || phase.value === 'playing') return;
  if (phase.value === 'intro') stage.start();
  else {
    stage.hold(false);
    if (byClick) stage.takePointer();
  }
  phase.value = 'playing';
  // Off the button that is about to go: Tab from the scene reaches the game's own buttons first.
  screen.value?.focus({ preventScroll: true });
};
const toggleControls = () => {
  if (phase.value === 'held') return begin(true);
  stage?.hold(true);
  phase.value = 'held';
};
// The scrim keeps the focus where it is; inside the panel a press behaves as usual.
const onPress = (e: MouseEvent) => {
  if (e.target === e.currentTarget) e.preventDefault();
};
const onKey = (e: KeyboardEvent) => {
  if (e.code === 'Escape' && phase.value === 'held') begin(false);
};

watch([status, phase], async () => {
  if (status.value !== 'ready' || phase.value === 'playing') return;
  await nextTick();
  startButton.value?.focus({ preventScroll: true });
});

onMounted(async () => {
  touch.value = matchMedia('(pointer: coarse)').matches;
  canFull.value = !!document.fullscreenEnabled;
  document.addEventListener('fullscreenchange', syncFull);
  document.documentElement.classList.add('m3-playing');
  if (!hasWebGL()) { status.value = 'nowebgl'; return; }
  try {
    const [{ mountStage, TOUCH }, mount] = await Promise.all([import('./stage'), loadExample(props.id)]);
    if (gone) return;
    touch.value = TOUCH;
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
  document.documentElement.classList.remove('m3-playing');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
</script>

<template>
  <main class="m3-play-view">
    <div ref="screen" class="m3-play-screen" tabindex="-1" />
    <div v-if="failed" class="m3-play-status" role="status">
      <template v-if="status === 'nowebgl'">This game needs WebGL, which this browser has turned off.</template>
      <template v-else>This game failed to start.</template>
    </div>
    <header class="m3-play-bar">
      <a class="m3-play-btn" :href="withBase(`/examples/#${id}`)">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        Back
      </a>
      <h1>{{ entry?.title ?? id }}</h1>
      <!-- Presses stop here: the game listens for the mouse on the whole document. -->
      <button v-if="phase !== 'intro'" type="button" class="m3-play-btn" :aria-expanded="phase === 'held'" @mousedown.stop @click="toggleControls">
        Controls
      </button>
      <button v-if="canFull" type="button" class="m3-play-btn" :aria-pressed="isFull" @click="toggleFull">
        {{ isFull ? 'Exit full screen' : 'Full screen' }}
      </button>
    </header>
    <!-- Not modal: Back, Full screen and Credits stay in reach. The game hears none of what happens in here. -->
    <div
      v-if="entry && !failed && phase !== 'playing'"
      class="m3-preplay"
      :data-phase="phase"
      :data-view="entry.view"
      @mousedown.stop="onPress"
      @touchstart.stop
      @touchmove.stop
      @keydown.stop="onKey"
      @keyup.stop
    >
      <p v-if="phase === 'intro'" class="m3-preplay-about">
        {{ entry.about }}
        <a :href="withBase(`/examples/#${id}`)">How it is built</a>
      </p>
      <section class="m3-preplay-panel" role="dialog" aria-modal="false" :aria-label="`${entry.title} controls`" :aria-describedby="goalId">
        <h2 class="m3-preplay-title">Controls</h2>
        <p :id="goalId" class="m3-preplay-goal">{{ entry.goal }}</p>
        <dl class="m3-preplay-list">
          <div v-for="c in controls" :key="c.action" class="m3-preplay-row">
            <dt><kbd v-for="k in c.keys" :key="k">{{ k }}</kbd></dt>
            <dd>{{ c.action }}</dd>
          </div>
        </dl>
        <button ref="startButton" type="button" class="m3-preplay-start" :disabled="status !== 'ready'" @click="begin(true)">
          <template v-if="status !== 'ready'"><span class="m3-preplay-spinner" aria-hidden="true" />Building the world…</template>
          <template v-else>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
            {{ phase === 'held' ? 'Resume' : 'Start' }}
          </template>
        </button>
        <p v-if="locks" class="m3-preplay-note">{{ phase === 'held' ? 'Resume' : 'Start' }} takes the mouse to look around.</p>
      </section>
    </div>
    <CreditsButton v-if="status === 'ready'" :id="id" />
  </main>
</template>

<style scoped>
.m3-play-view {
  position: fixed;
  inset: 0;
  background: #05060c;
  color: #fff;
}
.m3-play-screen { position: absolute; inset: 0; outline: none; }
.m3-play-status {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 15px;
  color: #d9dbea;
}
.m3-play-bar {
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
.m3-play-bar > * { pointer-events: auto; }
.m3-play-bar h1 {
  margin: 0 auto 0 4px;
  font: 600 15px/1 var(--m3-font-display);
  letter-spacing: var(--m3-display-tracking);
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
  pointer-events: none;
  /* With Controls in the bar a phone has little room left: one line, cut short if it must be. */
  min-width: 0;
  padding: 3px 0; /* room for descenders, which the clip would cut at line-height 1 */
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.m3-play-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: var(--m3-radius-sm);
  background: rgba(10, 12, 22, 0.75);
  color: #fff;
  font: 600 13px/1 var(--vp-font-family-base);
  text-decoration: none;
  white-space: nowrap;
  flex: none;
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.m3-play-btn:hover { background: rgba(10, 12, 22, 0.95); }
.m3-play-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
.m3-play-btn[aria-expanded='true'] { background: rgba(255, 255, 255, 0.92); color: #0a0c16; }
.m3-play-btn svg { width: 16px; height: 16px; }
@media (max-width: 420px) {
  .m3-play-bar { gap: 8px; }
  .m3-play-bar h1 { font-size: 14px; }
  .m3-play-btn { padding: 0 8px; }
}

/* The controls panel: over the engine's HUD (220), under the bar and the credits (250). */
.m3-preplay {
  position: absolute;
  inset: 0;
  z-index: 240;
  display: grid;
  /* The intro has a row of its own above the panel's, so it never covers an orbit scene's board. */
  grid-template-rows: auto minmax(0, 1fr);
  place-items: center;
  padding: 58px 16px 52px;
  background: radial-gradient(closest-side, rgba(5, 6, 12, 0.5), rgba(5, 6, 12, 0.22));
}
/* An orbit scene is small and in the middle: the panel sits under it rather than on it. */
.m3-preplay[data-view='orbit'] { align-items: end; padding-bottom: 76px; }
.m3-preplay-panel {
  grid-row: 2;
  width: min(340px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 18px 20px 20px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: var(--m3-radius, 14px);
  background: rgba(10, 12, 22, 0.88);
  box-shadow: 0 24px 60px -24px rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #fff;
  font-family: var(--vp-font-family-base);
}
.m3-preplay-title {
  margin: 0;
  font: 600 12px/1 var(--m3-font-display);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.66);
}
.m3-preplay-goal {
  margin: 10px 0 0;
  font-size: 15px;
  line-height: 1.45;
}
.m3-preplay-list {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 9px 14px;
  margin: 16px 0 0;
  padding: 14px 0 0;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}
.m3-preplay-row { display: contents; }
.m3-preplay-row dt { display: flex; gap: 4px; }
.m3-preplay-row dd {
  margin: 0;
  align-self: center;
  font-size: 14px;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.88);
}
.m3-preplay-row kbd {
  display: inline-grid;
  place-items: center;
  min-width: 26px;
  height: 26px;
  padding: 0 7px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  border-bottom-width: 2px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font: 600 12px/1 var(--vp-font-family-mono);
  white-space: nowrap;
}
.m3-preplay-start {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 44px;
  margin-top: 18px;
  border-radius: var(--m3-radius-sm, 8px);
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
  font: 600 15px/1 var(--vp-font-family-base);
  cursor: pointer;
  transition: background 0.2s;
}
.m3-preplay-start:hover:not(:disabled) { background: var(--vp-button-brand-hover-bg); }
.m3-preplay-start:focus-visible { outline: 2px solid #fff; outline-offset: 2px; box-shadow: 0 0 0 5px var(--vp-c-brand-1); }
.m3-preplay-start:disabled { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.8); cursor: progress; }
.m3-preplay-start svg { width: 16px; height: 16px; }
.m3-preplay-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: m3-preplay-spin 0.9s linear infinite;
}
@keyframes m3-preplay-spin { to { transform: rotate(360deg); } }
.m3-preplay-note {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.4;
  text-align: center;
  color: rgba(255, 255, 255, 0.66);
}
.m3-preplay-about {
  grid-row: 1;
  justify-self: start;
  align-self: start;
  max-width: 440px;
  margin: 0 0 12px;
  padding: 8px 12px;
  border-radius: var(--m3-radius-sm, 8px);
  background: rgba(10, 12, 22, 0.75);
  backdrop-filter: blur(6px);
  font: 13px/1.45 var(--vp-font-family-base);
  color: rgba(255, 255, 255, 0.82);
}
.m3-preplay-about a { color: #fff; text-decoration: underline; text-underline-offset: 2px; }
@media (max-height: 520px) {
  .m3-preplay-goal, .m3-preplay-about { display: none; }
  .m3-preplay-list { margin-top: 12px; padding-top: 12px; gap: 6px 14px; }
  .m3-preplay-start { margin-top: 12px; height: 40px; }
}
@media (prefers-reduced-motion: reduce) {
  .m3-preplay-spinner { animation: none; }
  .m3-preplay-start { transition: none; }
}
</style>
