<script setup lang="ts">
import { ArrowLeft, LockKeyhole } from '@lucide/vue'
import { tools } from '~/data/tools'

const route = useRoute()
const tool = tools.find(item => item.id === route.params.tool)
if (!tool) throw createError({ statusCode: 404, statusMessage: 'Page not found' })
const editor = 'editor' in tool ? tool.id : undefined
if (editor) setPageLayout('workspace')
usePageMeta(tool.name, tool.description + ' Process files privately with PDFStudio.', '/' + tool.id, true)
const related = tools.filter(candidate => candidate.category === tool.category && candidate.id !== tool.id).slice(0, 4)
definePageMeta({ key: route => route.path })
</script>

<template>
  <ClientOnly v-if="editor">
    <EditorWorkspace :entry="editor" />
    <template #fallback><div class="workspace-fallback"><SiteLogo /><h1>{{ tool.name }}</h1><p>{{ tool.description }}</p></div></template>
  </ClientOnly>
  <div v-else class="wrap utility-page">
    <NuxtLink class="text-link back-tools" to="/#tools"><ArrowLeft :size="15" /> All PDF tools</NuxtLink>
    <header class="utility-heading">
      <span class="tool-icon" :data-tone="tool.tone"><component :is="tool.icon" :size="27" /></span>
      <div><h1>{{ tool.name }}</h1><p>{{ tool.description }}</p></div>
    </header>
    <ClientOnly>
      <ToolsWorkspace :tool="tool" />
      <template #fallback><div class="tool-workspace tool-loading" role="status">Loading the file picker…</div></template>
    </ClientOnly>
    <section class="related-tools" aria-labelledby="related-title">
      <h2 id="related-title">Related tools</h2>
      <div class="tool-grid">
        <NuxtLink v-for="item in related" :key="item.id" class="tool-card" :to="'/' + item.id">
          <span class="tool-icon" :data-tone="item.tone"><component :is="item.icon" :size="20" /></span>
          <h3>{{ item.name }}</h3><p>{{ item.description }}</p>
        </NuxtLink>
      </div>
    </section>
  </div>
</template>
