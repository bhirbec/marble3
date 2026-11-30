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

This example is now a section of the <a :href="withBase(params.movedTo)">examples page</a>.
