---
layout: false
search: false
---

<script setup>
import { useData } from 'vitepress';
const { params } = useData();
</script>

<ClientOnly><PlayView :id="params.id" /></ClientOnly>
