<script setup lang="ts">
import { ARTS } from './ids';
import { LOGOS } from './logos';
import { PIXEL_WORDMARK } from './pixels';
</script>

<!-- All five marks, so the server-rendered page already holds the right one: CSS keeps the one
     matching <html data-art>. Arcade's lettering stands in for the header's text there. -->
<template>
  <span class="m3-brand-logo" aria-hidden="true">
    <span v-for="a in ARTS" :key="a.id" :class="`m3-logo-${a.id}`" v-html="LOGOS[a.id]" />
  </span>
  <span class="m3-brand-pixels" v-html="PIXEL_WORDMARK" />
</template>
