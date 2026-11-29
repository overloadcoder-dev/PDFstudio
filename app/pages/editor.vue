<script setup lang="ts">
definePageMeta({ layout: 'workspace' })
usePageMeta('PDF Editor', 'Open a PDF, add text, images, and a signature, then export an edited copy from your browser.', '/editor', true)
</script>

<template>
  <ClientOnly>
    <EditorWorkspace />
    <template #fallback><div class="workspace-fallback"><SiteLogo /><h1>PDF Editor</h1><p>Loading the local editor…</p></div></template>
  </ClientOnly>
</template>
