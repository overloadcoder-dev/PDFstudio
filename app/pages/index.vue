<script setup lang="ts">
import {
  Check, ChevronDown, CircleHelp, FilePlus2, FileText, FolderOpen, HardDrive,
  History, LayoutGrid, LockKeyhole, Search, ShieldCheck, Upload, X,
} from '@lucide/vue'
import { categories, tools, type Category } from '~/data/tools'
import { handoff } from '~/services/handoff'

usePageMeta('Free PDF tools for your browser', 'Edit, sign, merge, and convert PDF files right in your browser. Free to use, without accounts or document uploads.', '/')
const { recent, remember } = usePreferences()
const query = ref('')
const category = ref<Category>('All tools')
const expanded = ref(false)
const search = ref<HTMLInputElement>()
const picker = ref<HTMLInputElement>()
const dragging = ref(false)
const error = ref('')
let dragDepth = 0

const matches = computed(() => {
  const term = query.value.trim().toLowerCase()
  return tools.filter(tool => (category.value === 'All tools' || tool.category === category.value) &&
    (!term || (tool.name + ' ' + tool.description + ' ' + tool.id).toLowerCase().includes(term)))
})
const visible = computed(() => expanded.value || query.value.trim() || category.value !== 'All tools' ? matches.value : matches.value.slice(0, 12))
const recentTools = computed(() => recent.value.flatMap(id => tools.find(tool => tool.id === id) ?? []))
const faqs = [
  { q: 'Are my files uploaded anywhere?', a: 'PDFStudio reads and processes files on your device. The website loads its own code and, when requested, OCR language files. Document contents, filenames, and signatures stay in your browser.' },
  { q: 'Can I edit text that is already in a PDF?', a: 'You can add and edit your own text boxes and position them anywhere on a page. Visual replacement covers an area with new content, and the original text can still be recovered. Use a verified redaction tool for sensitive information.' },
  { q: 'Can I sign a PDF without an account?', a: 'Yes. Draw, type, or import a signature and place it on the page before exporting. PDFStudio adds a visible electronic signature. Certificate-based digital signing is a separate process.' },
  { q: 'Is PDFStudio free?', a: 'Yes. The tools are available without a subscription or usage quotas. Very large files depend on the memory available to your browser.' },
]

async function open(file?: File) {
  if (!file) return
  if (!/%PDF-\d\.\d/.test(await file.slice(0, 1024).text())) {
    error.value = 'Choose a valid PDF file to open in the editor.'
    return
  }
  error.value = ''
  handoff(file)
  remember('edit-pdf')
  await navigateTo('/editor')
}

function keyboard(event: KeyboardEvent) {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
    (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return
  event.preventDefault()
  search.value?.focus()
}
onMounted(() => window.addEventListener('keydown', keyboard))
onBeforeUnmount(() => { if (import.meta.client) window.removeEventListener('keydown', keyboard) })
</script>

<template>
  <section class="hero">
    <div class="wrap hero-grid">
      <div class="hero-copy">
        <span class="privacy-tag"><ShieldCheck :size="15" /> Private by design</span>
        <h1>All the PDF tools<br class="hero-break"> <span>you need.</span></h1>
        <p>Edit, sign, merge, and convert PDFs right in your browser. Completely free, and your files stay on your device.</p>
        <div class="hero-actions">
          <NuxtLink class="btn btn-primary" to="/editor"><FolderOpen :size="18" /> Open PDF editor</NuxtLink>
          <NuxtLink class="btn btn-outline" to="/create-pdf"><FilePlus2 :size="17" /> Create blank PDF</NuxtLink>
        </div>
      </div>
      <div class="drop-card" :class="{ 'is-dragging': dragging }"
        @dragenter.prevent="dragDepth++; dragging = true" @dragover.prevent
        @dragleave.prevent="dragDepth--; dragging = dragDepth > 0"
        @drop.prevent="dragDepth = 0; dragging = false; open($event.dataTransfer?.files[0])">
        <div class="drop-inner">
          <div class="paper-art" aria-hidden="true">
            <div class="paper-back"></div>
            <div class="paper-front"><FileText :size="40" :stroke-width="1.45" /></div>
            <div class="paper-upload"><Upload :size="15" :stroke-width="2.4" /></div>
          </div>
          <h2>Drop your PDF here</h2>
          <p>or select a file to start editing</p>
          <button class="btn btn-primary btn-sm" type="button" @click="picker?.click()"><Upload :size="16" /> Choose PDF</button>
          <input ref="picker" type="file" accept=".pdf,application/pdf" hidden @change="open(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''">
          <p v-if="error" class="file-error" role="alert">{{ error }}</p>
        </div>
        <div class="drop-caption"><LockKeyhole :size="13" /> Files are processed on your device</div>
      </div>
    </div>
  </section>

  <div class="trust-strip">
    <div class="wrap trust-inner">
      <span><ShieldCheck :size="18" /> No file uploads</span>
      <span><HardDrive :size="17" /> Browser-based processing</span>
      <span><Check :size="18" /> Free, no account needed</span>
    </div>
  </div>

  <section id="tools" class="wrap tools-section" aria-labelledby="tool-title">
    <div class="section-header">
      <div><h2 id="tool-title">PDF tools</h2><p>Everything you need to get work done with PDFs.</p></div>
      <div class="tool-search" role="search"><Search :size="18" /><input ref="search" v-model="query" type="search" placeholder="Search tools…" aria-label="Search PDF tools">
        <button v-if="query" class="search-clear" type="button" aria-label="Clear search" @click="query = ''; search?.focus()"><X :size="15" /></button>
        <kbd v-else aria-hidden="true">/</kbd>
      </div>
    </div>
    <div v-if="recentTools.length && !query" class="recent-tools">
      <span><History :size="15" /> Recent</span>
      <NuxtLink v-for="tool in recentTools" :key="tool.id" :to="'/' + tool.id" @click="remember(tool.id)">{{ tool.name }}</NuxtLink>
    </div>
    <div class="category-row" aria-label="Tool categories">
      <button v-for="option in categories" :key="option" type="button" :aria-pressed="category === option" @click="category = option">
        <LayoutGrid v-if="option === 'All tools'" :size="15" />{{ option }}
      </button>
    </div>
    <div v-if="visible.length" class="tool-grid">
      <NuxtLink v-for="tool in visible" :key="tool.id" class="tool-card" :to="'/' + tool.id" @click="remember(tool.id)">
        <span class="tool-icon" :data-tone="tool.tone"><component :is="tool.icon" :size="21" :stroke-width="1.9" /></span>
        <h3>{{ tool.name }}</h3>
        <p>{{ tool.description }}</p>
      </NuxtLink>
    </div>
    <div v-else class="empty-state" role="status"><Search :size="24" /><h3>No tools found</h3><p>Try a different search or category.</p><button class="btn btn-outline btn-sm" type="button" @click="query = ''; category = 'All tools'">Reset filters</button></div>
    <div v-if="!query && category === 'All tools' && matches.length > 12" class="show-tools"><button type="button" class="btn btn-outline btn-sm" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? 'Show fewer tools' : 'Show all ' + tools.length + ' tools' }} <ChevronDown :size="16" :class="{ 'chevron-up': expanded }" /></button></div>
  </section>

  <section class="wrap faq-section" aria-labelledby="faq-title">
    <div class="faq-heading"><div class="tool-icon" data-tone="red"><CircleHelp :size="22" /></div><h2 id="faq-title">Good to know</h2><p>Answers to common PDFStudio questions.</p></div>
    <div class="faq-items">
      <details v-for="item in faqs" :key="item.q"><summary>{{ item.q }}<ChevronDown :size="17" /></summary><p>{{ item.a }}</p></details>
    </div>
  </section>
</template>
