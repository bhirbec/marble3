<script setup lang="ts">
import { useData } from 'vitepress';

/* What comes in the box (frontmatter `cards`), as one ordered list: each art direction sets it its
   own way, and its counter in its own numerals. `key` is the short name a direction may print. */
type Card = { key: string; title: string; details: string };
const { frontmatter } = useData();
</script>

<template>
  <section class="m3f" aria-labelledby="m3f-title">
    <h2 id="m3f-title" class="m3f-title">{{ frontmatter.cardsTitle }}</h2>
    <ol class="m3f-list">
      <li v-for="card in frontmatter.cards as Card[]" :key="card.key" class="m3f-item">
        <span class="m3f-key" aria-hidden="true">{{ card.key }}</span>
        <h3 v-html="card.title" />
        <p v-html="card.details" />
      </li>
    </ol>
  </section>
</template>
