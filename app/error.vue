<script setup lang="ts">
import { FileQuestion } from '@lucide/vue'
defineProps<{ error: { statusCode?: number } }>()
</script>

<template>
  <SiteHeader />
  <main id="main" class="wrap error-page">
    <span class="tool-icon" data-tone="red"><FileQuestion :size="22" /></span>
    <h1>{{ error.statusCode === 404 ? 'Page not found' : 'Something went wrong' }}</h1>
    <p>Return to PDFStudio to choose a tool.</p>
    <button class="btn btn-primary" type="button" @click="clearError({ redirect: '/' })">Go to PDFStudio</button>
  </main>
  <SiteFooter />
</template>
