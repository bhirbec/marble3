<script setup lang="ts">
/* The homepage hero's backdrop: a live Wasmotion world (hero-world.ts) behind the hero text, under a
   scrim that keeps the text readable. The engine is imported only on the client, after mount. With
   reduced motion it is one still frame; without WebGL, or if the engine fails, the CSS art below. */
import { onMounted, onUnmounted, ref } from 'vue';

const faces = ['front', 'back', 'right', 'left', 'top', 'bottom'];
const voxels = [
  [0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [0, 1, 0], [1, 1, 1], [0, 2, 0],
];

const root = ref<HTMLElement>();
const stage = ref<HTMLElement>();
const state = ref<'loading' | 'live' | 'still' | 'fallback'>('loading');
let stop = () => {};
let unmounted = false;
let placer: ResizeObserver | undefined;

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

// The hero is pulled up under the nav bar by a negative margin, so cover its measured box.
const place = () => {
  const hero = document.querySelector<HTMLElement>('.VPHero');
  const home = root.value?.parentElement;
  if (!hero || !home || !root.value) return;
  const [h, p] = [hero.getBoundingClientRect(), home.getBoundingClientRect()];
  Object.assign(root.value.style, { top: `${h.top - p.top}px`, height: `${h.height}px` });
};

onMounted(async () => {
  place();
  const hero = document.querySelector<HTMLElement>('.VPHero');
  if (hero) (placer = new ResizeObserver(place)).observe(hero);
  if (!hasWebGL()) { state.value = 'fallback'; return; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const { mountHeroWorld } = await import('./hero-world');
    if (unmounted) return;
    stop = mountHeroWorld(stage.value!, { still }).dispose;
    state.value = still ? 'still' : 'live';
  } catch {
    state.value = 'fallback';
  }
});

onUnmounted(() => {
  unmounted = true;
  placer?.disconnect();
  stop();
});
</script>

<template>
  <div ref="root" class="wm-hero-bg" :data-state="state" aria-hidden="true">
    <div ref="stage" class="wm-stage" />

    <div v-if="state === 'fallback'" class="wm-scene">
      <div class="wm-cube-spin">
        <div class="wm-cube">
          <span v-for="f in faces" :key="f" :class="['wm-face', f]" />
        </div>
      </div>

      <div class="wm-voxels">
        <div
          v-for="([x, y, z], i) in voxels"
          :key="i"
          class="wm-voxel"
          :style="{ transform: `translate3d(${x * 28}px, ${-y * 28}px, ${z * 28}px)` }"
        >
          <span v-for="f in faces" :key="f" :class="['wm-face', f]" />
        </div>
      </div>

      <div class="wm-bounce">
        <div class="wm-shadow" />
        <div class="wm-ball" />
      </div>
    </div>

    <div class="wm-scrim" />
  </div>
</template>

<style scoped>
.wm-hero-bg {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: min(100vh, 760px);
  overflow: hidden;
  pointer-events: none;
}

.wm-stage {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 900ms ease 500ms;
}
/* The engine's loading cover shows for its first few hundred ms; the fade starts after it. */
[data-state='live'] .wm-stage,
[data-state='still'] .wm-stage { opacity: 1; }

/* Text sits on the left (wide) or the top (narrow): solid page colour there, the world beyond. */
.wm-scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(to bottom, var(--vp-c-bg) 8%, transparent 22% 72%, var(--vp-c-bg)),
    linear-gradient(to right, var(--vp-c-bg) 28%, color-mix(in srgb, var(--vp-c-bg) 80%, transparent) 46%, transparent 64%);
}
@media (max-width: 959px) {
  .wm-scrim {
    background:
      linear-gradient(to bottom, color-mix(in srgb, var(--vp-c-bg) 88%, transparent) 30%, color-mix(in srgb, var(--vp-c-bg) 55%, transparent) 65%, var(--vp-c-bg));
  }
}

.wm-scene {
  position: absolute;
  right: max(24px, calc((100% - 1152px) / 2));
  top: 50%;
  width: 320px;
  height: 320px;
  margin-top: -130px;
  perspective: 900px;
}
/* Below the text there is no free space for it, and behind the text it is noise. */
@media (max-width: 959px) {
  .wm-scene { display: none; }
}

.wm-face {
  position: absolute;
  inset: 0;
  border: 2px solid var(--wm-wasm);
  background: color-mix(in srgb, var(--wm-wasm) 14%, transparent);
}

.wm-cube-spin {
  position: absolute;
  left: 90px;
  top: 60px;
  width: 140px;
  height: 140px;
  transform-style: preserve-3d;
  animation: wm-spin 18s linear infinite;
}
.wm-cube {
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transform: rotateX(-24deg) rotateY(32deg);
}
.wm-cube .front { transform: translateZ(70px); }
.wm-cube .back { transform: rotateY(180deg) translateZ(70px); }
.wm-cube .right { transform: rotateY(90deg) translateZ(70px); }
.wm-cube .left { transform: rotateY(-90deg) translateZ(70px); }
.wm-cube .top { transform: rotateX(90deg) translateZ(70px); background: color-mix(in srgb, var(--wm-otion) 22%, transparent); border-color: var(--wm-otion); }
.wm-cube .bottom { transform: rotateX(-90deg) translateZ(70px); }

.wm-voxels {
  position: absolute;
  left: 16px;
  bottom: 40px;
  width: 28px;
  height: 28px;
  transform-style: preserve-3d;
  transform: rotateX(-28deg) rotateY(42deg);
}
.wm-voxel {
  position: absolute;
  width: 28px;
  height: 28px;
  transform-style: preserve-3d;
}
.wm-voxel .wm-face {
  border-width: 1px;
  border-color: var(--wm-otion);
  background: color-mix(in srgb, var(--wm-otion) 30%, var(--vp-c-bg));
}
.wm-voxel .wm-face.top { background: color-mix(in srgb, var(--wm-otion) 55%, var(--vp-c-bg)); }
.wm-voxel .front { transform: translateZ(14px); }
.wm-voxel .back { transform: rotateY(180deg) translateZ(14px); }
.wm-voxel .right { transform: rotateY(90deg) translateZ(14px); }
.wm-voxel .left { transform: rotateY(-90deg) translateZ(14px); }
.wm-voxel .top { transform: rotateX(90deg) translateZ(14px); }
.wm-voxel .bottom { transform: rotateX(-90deg) translateZ(14px); }

.wm-bounce {
  position: absolute;
  right: 24px;
  bottom: 36px;
  width: 56px;
  height: 160px;
}
.wm-ball {
  position: absolute;
  left: 8px;
  top: 0;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: radial-gradient(circle at 34% 30%, #fff 0 8%, var(--wm-wasm) 45%, color-mix(in srgb, var(--wm-wasm) 55%, #000) 100%);
  animation: wm-fall 1.6s cubic-bezier(0.5, 0, 0.5, 1) infinite;
}
.wm-shadow {
  position: absolute;
  left: 6px;
  bottom: 0;
  width: 44px;
  height: 10px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--vp-c-text-1) 22%, transparent);
  animation: wm-shadow 1.6s cubic-bezier(0.5, 0, 0.5, 1) infinite;
}

@keyframes wm-spin {
  to { transform: rotateY(360deg); }
}
@keyframes wm-fall {
  0%, 100% { transform: translateY(0); }
  46% { transform: translateY(112px) scale(1, 1); }
  50% { transform: translateY(116px) scale(1.15, 0.85); }
  54% { transform: translateY(112px) scale(1, 1); }
}
@keyframes wm-shadow {
  0%, 100% { transform: scale(0.5); opacity: 0.4; }
  50% { transform: scale(1); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .wm-stage { transition: none; }
  .wm-cube-spin, .wm-ball, .wm-shadow { animation: none; }
  .wm-ball { transform: translateY(112px); }
}
</style>
