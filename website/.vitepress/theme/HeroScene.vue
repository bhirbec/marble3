<script setup lang="ts">
/* The homepage hero art: a cube, a voxel stack and a bouncing ball drawn with CSS 3D
   transforms, so the landing page loads neither Three.js nor the physics WASM. */
const faces = ['front', 'back', 'right', 'left', 'top', 'bottom'];
const voxels = [
  [0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [0, 1, 0], [1, 1, 1], [0, 2, 0],
];
</script>

<template>
  <div class="wm-scene" aria-hidden="true">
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
</template>

<style scoped>
.wm-scene {
  position: relative;
  width: 320px;
  height: 320px;
  perspective: 900px;
}

.wm-face {
  position: absolute;
  inset: 0;
  border: 2px solid var(--wm-wasm);
  background: color-mix(in srgb, var(--wm-wasm) 14%, transparent);
}

/* The cube: 140px, centred, turning slowly. */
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

/* The voxel stack: 28px blocks, bottom left. */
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

/* The ball: falls onto its shadow, squashes, rises. */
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

@media (max-width: 959px) {
  .wm-scene { transform: scale(0.72); margin: -44px auto; }
}

@media (prefers-reduced-motion: reduce) {
  .wm-cube-spin, .wm-ball, .wm-shadow { animation: none; }
  .wm-ball { transform: translateY(112px); }
}
</style>
