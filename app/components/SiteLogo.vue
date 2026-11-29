<script setup lang="ts">
import { FileText } from '@lucide/vue'
</script>

<template>
  <NuxtLink class="brand" to="/" aria-label="PDFStudio home">
    <span class="brand-mark"><FileText :size="19" :stroke-width="2.3" /></span>
    <span>PDF<span class="brand-end">Studio</span></span>
  </NuxtLink>
</template>
