---
search: false
sidebar: false
aside: false
---

<script setup>
import { onMounted } from 'vue';
import { useData, withBase } from 'vitepress';
const { params } = useData();
onMounted(() => location.replace(withBase(params.value.movedTo)));
</script>

# Moved

This chapter is now <a :href="withBase(params.movedTo)">here</a>.
