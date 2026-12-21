<script setup lang="ts">
/* The homepage's first screen, the same words in every art direction: each direction lays them out
   its own way (styles/home-<art>.css) around its own live scene (hero/scenes/<art>.ts). The set
   pieces and the page are there at first paint; the canvas joins them with its first frame, and
   stays out with no WebGL, where the set alone is the picture. Arcade's scene is the backdrop of
   the whole page: its canvas goes in a layer of its own behind everything (styles/home-arcade.css),
   since the hero is a stacking context of its own and would draw it over the sections below. */
import { onMounted, onUnmounted, ref } from 'vue';
import { useData, withBase } from 'vitepress';

import { ARTS } from '../art/ids';
import { PIXEL_WORDMARK } from '../art/pixels';

type Home = {
  over: string;
  text: string;
  tagline: string;
  install: string;
  /** The demo to play: one large button under the install command. */
  play?: { text: string; link: string };
  actions: { text: string; link: string }[];
  /** Links to watch Marble3 on YouTube: off the site, unlike the actions. */
  watch: { text: string; link: string }[];
  facts: { k: string; v: string }[];
  scenes: Record<string, string>;
};

const { frontmatter } = useData();
const home = frontmatter.value.home as Home;

const stage = ref<HTMLElement>();
const readout = ref<HTMLElement>();
const state = ref<'loading' | 'live' | 'still' | 'fallback'>('loading');
const copied = ref(false);
let stop = () => {};
let gone = false;
let backdrop: HTMLElement | undefined;

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

const copy = async () => {
  try {
    await navigator.clipboard.writeText(home.install);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 1600);
  } catch {
    // No clipboard here: the command is still on screen to select.
  }
};

onMounted(async () => {
  if (!hasWebGL()) { state.value = 'fallback'; return; }
  try {
    const { mountHero } = await import('../hero/core');
    if (gone) return;
    let host = stage.value!;
    if (document.documentElement.dataset.art === 'arcade') {
      backdrop = host = document.createElement('div');
      host.className = 'm3-backdrop';
      host.setAttribute('aria-hidden', 'true');
      document.body.prepend(host);
    }
    stop = mountHero(host, readout.value, (s) => { state.value = s === 'lost' ? 'fallback' : s; }).dispose;
  } catch (err) {
    console.error(err);
    state.value = 'fallback';
  }
});

onUnmounted(() => {
  gone = true;
  stop();
  backdrop?.remove();
});
</script>

<template>
  <header class="m3h" :data-state="state">
    <div class="m3h-set" aria-hidden="true"><i v-for="n in 8" :key="n" :class="`s${n}`" /></div>
    <div class="m3h-stage">
      <div ref="stage" class="m3h-canvas" aria-hidden="true" />
      <p class="m3h-caption">
        <span v-for="a in ARTS" :key="a.id" :class="`m3h-caption-${a.id}`">{{ home.scenes[a.id] }}</span>
      </p>
      <p ref="readout" class="m3h-readout" aria-hidden="true" />
    </div>
    <div class="m3h-copy">
      <p class="m3h-over">{{ home.over }}</p>
      <h1 class="m3h-title">
        <span class="m3h-name"><span class="m3h-letters"><span class="m3-word">Marble</span><span class="m3-num">3</span></span><span class="m3h-pixels" v-html="PIXEL_WORDMARK" /></span>
        <span class="m3h-line" v-html="home.text" />
      </h1>
      <p class="m3h-tag" v-html="home.tagline" />
      <div class="m3h-cta">
        <a v-for="(a, i) in home.actions" :key="a.link" :class="['m3-btn', i === 0 ? 'primary' : 'ghost']" :href="withBase(a.link)">{{ a.text }}</a>
      </div>
      <p v-if="home.watch?.length" class="m3h-watch">
        <a v-for="w in home.watch" :key="w.link" :href="w.link" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12 31 31 0 0 0 1 16.8a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.7 15.1V8.9l5.8 3.1z" /></svg>
          <span>{{ w.text }}</span><span class="m3h-sr"> (YouTube, opens in a new tab)</span>
        </a>
      </p>
      <p class="m3h-install">
        <code>{{ home.install }}</code>
        <!-- A word in most styles, an icon in the ones that draw the command as a terminal. -->
        <button type="button" :class="{ copied }" :aria-label="copied ? 'Copied' : `Copy the command: ${home.install}`" @click="copy">
          <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" shape-rendering="crispEdges">
            <path v-if="copied" d="M2 9l4 4 8-9" />
            <path v-else d="M6 4V2h8v9h-3M2 5h9v9H2z" />
          </svg>
          <span>{{ copied ? 'Copied' : 'Copy' }}</span>
        </button>
        <span class="m3h-install-status" role="status">{{ copied ? 'Copied to the clipboard' : '' }}</span>
      </p>
      <a v-if="home.play" class="m3h-play" :href="withBase(home.play.link)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 2l10 6-10 6z" /></svg>
        <span>{{ home.play.text }}</span>
      </a>
    </div>
    <dl class="m3h-facts">
      <div v-for="f in home.facts" :key="f.k"><dt>{{ f.k }}</dt><dd v-html="f.v" /></div>
    </dl>
  </header>
</template>
