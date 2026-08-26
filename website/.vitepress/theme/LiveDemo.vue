<script setup lang="ts">
/* Runs an example game in a fullscreen overlay. The engine sizes its renderer to the
   window, so demos run in "theater mode" rather than inline: click to open, ✕ or Escape
   to close. The engine is only ever imported here, dynamically, on click — never during
   SSG (its physics WASM boots with a top-level await that has no place in node). */
import { onUnmounted, ref } from 'vue';

const props = defineProps<{ demo: string; label?: string }>();

// One entry per module in demos/; the key mirrors the `demo` prop.
const demos = import.meta.glob('../../demos/*.ts') as Record<string, () => Promise<{ createGame: () => HTMLElement }>>;

const running = ref(false);
const failed = ref('');
let host: HTMLElement | null = null;
let dispose: (() => void) | null = null;

const close = () => {
  dispose?.();
  dispose = null;
  host?.remove();
  host = null;
  running.value = false;
  window.removeEventListener('keydown', onKey);
};

const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && !document.pointerLockElement) close();
};

const run = async () => {
  if (running.value) return;
  failed.value = '';
  const loader = demos[`../../demos/${props.demo}.ts`];
  if (!loader) { failed.value = `unknown demo "${props.demo}"`; return; }
  running.value = true;

  // Theater overlay on document.body: the engine sizes to the window, so give it the window.
  host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '1000', background: '#000' });
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕ close';
  Object.assign(closeBtn.style, {
    position: 'absolute', top: '14px', right: '14px', zIndex: '1400',
    padding: '8px 14px', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.25)',
    background: 'rgba(18,18,26,0.85)', color: '#fff', cursor: 'pointer', font: '600 13px system-ui',
  });
  closeBtn.addEventListener('click', close);
  document.body.appendChild(host);

  try {
    const [{ createGame }, { disposeGame }] = await Promise.all([loader(), import('@maomi/sge')]);
    const el = createGame();
    host.appendChild(el);
    host.appendChild(closeBtn);
    dispose = () => disposeGame(host!);
    window.addEventListener('keydown', onKey);
  } catch (err) {
    close();
    failed.value = String(err);
  }
};

onUnmounted(close);
</script>

<template>
  <div class="live-demo">
    <button class="run" @click="run">▶ {{ props.label ?? 'Run this example' }}</button>
    <p v-if="failed" class="err">Demo failed to start: {{ failed }}</p>
  </div>
</template>

<style scoped>
.live-demo { margin: 16px 0; }
.run {
  padding: 10px 22px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  font: 600 14px/1 var(--vp-font-family-base);
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}
.run:hover { background: var(--vp-c-brand-1); color: var(--vp-c-bg); }
.err { color: var(--vp-c-danger-1); font-size: 14px; }
</style>
