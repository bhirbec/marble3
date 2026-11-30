---
layout: false
search: false
---

<script setup>
import { onMounted } from 'vue';
import { useData, withBase } from 'vitepress';
const { params } = useData();
onMounted(() => { if (params.value.movedTo) location.replace(withBase(params.value.movedTo)); });
</script>

<ClientOnly><PlayView v-if="!params.movedTo" :id="params.id" /></ClientOnly>
