<script setup lang="ts">
import { ARTS } from './directions';
import { LOGOS } from './logos';
</script>

<!-- All five, so the server-rendered page already shows the right one: CSS keeps the one matching
     <html data-art>. -->
<template>
  <span class="wm-brand-logo" aria-hidden="true">
    <span v-for="a in ARTS" :key="a.id" :class="`wm-logo-${a.id}`" v-html="LOGOS[a.id]" />
  </span>
</template>
