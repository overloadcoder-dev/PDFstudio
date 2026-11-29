<script setup lang="ts">
import {
  ArrowLeft, ChevronLeft, ChevronRight, Circle, Download, Eraser, FilePlus2, FileText, FolderOpen, Hand, Highlighter,
  ImagePlus, Layers, ListTree, LockKeyhole, Maximize, MessageSquare, Minus, MousePointer2, PanelLeft, PanelRight,
  PenLine, Pencil, Plus, Redo2, Search, Shapes, Square, Type, Undo2, Upload, X,
} from '@lucide/vue'
import type { PDFDocumentLoadingTask } from 'pdfjs-dist'
import type { FabricObject } from 'fabric'
import EditorSurface from './Surface.client.vue'
import EditorSignature from './Signature.vue'
import { bakeOverlay } from '~/services/pdf/editor-canvas'
import { openPDF, pageText, rasterImage, type PDFDocumentProxy, type PDFPageProxy } from '~/services/pdf/render'
import { pdfJob } from '~/services/pdf/client'
import { takeFile } from '~/services/handoff'
import { useEditorStore } from '~/stores/editor'
import type { Layer, Mode, Properties } from '~/types/editor'
import type { Binary, Overlay } from '~/types/pdf'

const props = defineProps<{ entry?: 'edit-pdf' | 'sign-pdf' | 'create-pdf' }>()
const { remember } = usePreferences()
const state = useEditorStore()
state.reset()
const config = useRuntimeConfig()
const task = shallowRef<PDFDocumentLoadingTask>()
const pdf = shallowRef<PDFDocumentProxy>()
const page = shallowRef<PDFPageProxy>()
const original = shallowRef<Binary>()
const source = shallowRef<Binary>()
const surface = ref<InstanceType<typeof EditorSurface>>()
const fileInput = ref<HTMLInputElement>()
const imageInput = ref<HTMLInputElement>()
const workspace = ref<HTMLElement>()
const desk = ref<HTMLElement>()
const documentName = ref('Untitled.pdf')
const loadedName = ref('')
const sourceName = ref('')
const titleChanged = computed(() => !!pdf.value && documentName.value.trim() !== loadedName.value)
const hasChanges = computed(() => state.dirty || titleChanged.value)
const pageIndex = ref(0)
const docKey = ref(0)
const mode = ref<Mode>('Select')
const selection = ref<Properties | null>(null)
const clipboard = shallowRef<FabricObject[]>([])
const layers = ref<Layer[]>([])
const left = ref(true)
const right = ref(true)
const panel = ref<'Pages' | 'Outline' | 'Search' | 'Layers' | 'Comments'>('Pages')
const continuous = ref(false)
const zoom = ref(1)
const zoomPolicy = ref<'width' | 'page' | 'manual'>('page')
const snap = ref(false)
const fit = ref({ w: 640, h: 750 })
const busy = ref('')
const error = ref('')
const message = ref('')
const dragging = ref(false)
const showSignature = ref(false)
const showBlank = ref(false)
const appendBlank = ref(false)
const blankDialog = ref<HTMLDialogElement>()
const pendingTool = ref<Mode>()
const blankSize = ref({ width: 595.28, height: 841.89 })
const outline = ref<{ title: string; index: number | null }[]>([])
const searchQuery = ref('')
const searchMatches = ref<{ index: number; snippet: string }[]>([])
const searching = ref(false)
const objectUrls = new Set<string>()
let pendingTask: PDFDocumentLoadingTask | undefined
let job: AbortController | undefined
let searchJob: AbortController | undefined
let observer: ResizeObserver | undefined
let request = 0
let disposed = false
let lastSignature: string | Blob | File | undefined
let lastDetails = ''
let mobile = false

const toolbar = [
  { name: 'Select', icon: MousePointer2 }, { name: 'Hand', icon: Hand }, { name: 'Text', icon: Type },
  { name: 'Image', icon: ImagePlus }, { name: 'Draw', icon: Pencil }, { name: 'Highlight', icon: Highlighter },
  { name: 'Signature', icon: PenLine }, { name: 'Comment', icon: MessageSquare }, { name: 'Eraser', icon: Eraser },
] as const
const shapeTools = ['Rectangle', 'Circle', 'Line', 'Arrow', 'Underline', 'Strike through', 'Stamp', 'Checkmark', 'Cross', 'Visual replacement'] as const
const tabs = [
  { name: 'Pages', icon: PanelLeft }, { name: 'Outline', icon: ListTree }, { name: 'Search', icon: Search },
  { name: 'Layers', icon: Layers }, { name: 'Comments', icon: MessageSquare },
] as const
const shownLayers = computed(() => panel.value === 'Comments' ? layers.value.filter(layer => layer.kind === 'Comment') : layers.value)
const shapeValue = computed(() => shapeTools.includes(mode.value as typeof shapeTools[number]) ? mode.value : '')
const fileLabel = computed(() => pdf.value ? Math.min(pageIndex.value + 1, pdf.value.numPages) + ' / ' + pdf.value.numPages : 'No document')
const currentState = computed(() => state.pages[pageIndex.value])
const effectiveScale = computed(() => {
  if (!page.value) return zoom.value
  const viewport = page.value.getViewport({ scale: 1 })
  const density = Math.max(1, window.devicePixelRatio || 1)
  const maximum = Math.min(5, 8192 / (Math.max(viewport.width, viewport.height) * density),
    Math.sqrt(12_000_000 / (viewport.width * viewport.height)) / density)
  if (zoomPolicy.value === 'manual') return Math.min(zoom.value, maximum)
  const byWidth = fit.value.w / viewport.width
  return Math.min(maximum, zoomPolicy.value === 'width' ? byWidth : Math.min(byWidth, fit.value.h / viewport.height))
})
const shownZoom = computed(() => Math.round(effectiveScale.value * 100))

function confirmChange() {
  surface.value?.flush()
  return !hasChanges.value || window.confirm('Discard unsaved document changes?')
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (!hasChanges.value && !surface.value?.hasTextChanges()) return
  event.preventDefault()
  event.returnValue = ''
}
onBeforeRouteLeave(() => confirmChange())
onBeforeRouteUpdate((to, from) => to.path === from.path || confirmChange())
function releaseImages() {
  for (const url of objectUrls) URL.revokeObjectURL(url)
  objectUrls.clear()
}
function cancel() {
  job?.abort()
  void pendingTask?.destroy()
  pendingTask = undefined
}
function zoomTo(value: number) { zoom.value = Math.min(5, Math.max(.03, value)); zoomPolicy.value = 'manual' }
function measure() {
  if (!desk.value) return
  const w = Math.max(100, desk.value.clientWidth - 48)
  const h = Math.max(100, desk.value.clientHeight - 48)
  if (w !== fit.value.w || h !== fit.value.h) fit.value = { w, h }
}
async function setPage(index: number, skipFlush = false) {
  const document = pdf.value
  if (!document) return
  if (!skipFlush) surface.value?.flush()
  const ticket = ++request
  try {
    const next = await document.getPage(Math.min(document.numPages - 1, Math.max(0, index)) + 1)
    if (disposed || document !== pdf.value || ticket !== request) return
    pageIndex.value = next.pageNumber - 1
    page.value = next
    selection.value = null
    layers.value = []
    mode.value = 'Select'
    desk.value?.scrollTo(0, 0)
  } catch (exception) { error.value = errorMessage(exception) }
}
async function load(bytes: Binary, name: string, signal: AbortSignal, targetPage?: number) {
  signal.throwIfAborted()
  const currentTask = openPDF(new Uint8Array(bytes.slice(0)), config.app.baseURL)
  pendingTask = currentTask
  let adopted = false
  try {
    const document = await currentTask.promise
    signal.throwIfAborted()
    if (!document.numPages) throw new Error('This PDF contains no pages.')
    const first = await document.getPage(Math.min(targetPage ?? 0, document.numPages - 1) + 1)
    signal.throwIfAborted()
    if (disposed) return false
    const previous = task.value
    searchJob?.abort()
    pdf.value = document
    source.value = bytes
    task.value = currentTask
    page.value = first
    pageIndex.value = first.pageNumber - 1
    docKey.value++
    selection.value = null
    layers.value = []
    outline.value = []
    searchMatches.value = []
    continuous.value = false
    mode.value = 'Select'
    adopted = true
    if (targetPage === undefined) {
      state.reset()
      original.value = bytes
      documentName.value = name
      loadedName.value = name
      sourceName.value = name
      clipboard.value = []
      zoomPolicy.value = 'page'
      lastSignature = undefined
      lastDetails = ''
      // Wait for the previous Fabric canvas to dispose before releasing image URLs.
      await nextTick()
      releaseImages()
    }
    if (previous) void previous.destroy().catch(() => {})
    measure()
    return true
  } finally {
    if (pendingTask === currentTask) pendingTask = undefined
    if (!adopted) await currentTask.destroy().catch(() => {})
  }
}
async function work(label: string, action: (signal: AbortSignal) => Promise<void>) {
  if (busy.value) return
  const controller = new AbortController()
  job = controller
  busy.value = label
  error.value = ''
  message.value = ''
  try { await action(controller.signal) }
  catch (exception) {
    if (!controller.signal.aborted) error.value = errorMessage(exception)
    else message.value = 'Operation cancelled.'
  } finally {
    if (job === controller) { job = undefined; busy.value = '' }
  }
}
function open(file?: File) {
  if (!file || busy.value || !confirmChange()) return
  void work('Opening PDF…', async signal => {
    const bytes = (await readPdf(file)).buffer as Binary
    await load(bytes, file.name, signal)
    if (props.entry === 'sign-pdf') showSignature.value = true
  })
}
async function blank() {
  if (busy.value) return
  if (appendBlank.value) surface.value?.flush()
  else if (!confirmChange()) return
  showBlank.value = false
  await work(appendBlank.value ? 'Adding page…' : 'Creating PDF…', async signal => {
    const size = { ...blankSize.value }
    const current = appendBlank.value && source.value
    if (current && pdf.value) {
      const index = pdf.value.numPages
      const bytes = await pdfJob<Binary>({ op: 'add-pages', source: current, sizes: [size] }, signal)
      if (await load(bytes, documentName.value, signal, index)) state.append(index, size)
    } else {
      const bytes = await pdfJob<Binary>({ op: 'blank', size }, signal)
      await load(bytes, 'Untitled.pdf', signal)
    }
  })
}
function startBlank(append: boolean) { appendBlank.value = append; showBlank.value = true }
watch(blankDialog, dialog => { if (dialog && !dialog.open) dialog.showModal() })
function changeMode(next: Mode) {
  if (busy.value) return
  if (!pdf.value) return
  if (next === 'Image') {
    imageInput.value?.click()
    return
  }
  if (next === 'Visual replacement' && !window.confirm('Visual replacement covers existing content. Original content remains recoverable. Continue?')) return
  if (continuous.value && next !== 'Hand') {
    continuous.value = false
    pendingTool.value = next
    return
  }
  mode.value = next
}
function updateMode(next: Mode) { mode.value = next }
function selected(value: Properties | null) {
  selection.value = value
  if (value && !mobile) right.value = true
}
async function history(redo: boolean) {
  if (busy.value) return
  surface.value?.flush()
  const target = state.historyTarget(redo)
  if (!target) return
  const move = redo ? state.redo : state.undo
  const base = original.value
  if (base && target.appended !== state.appended) {
    await work(redo ? 'Restoring page…' : 'Removing page…', async signal => {
      const bytes = target.appended.length
        ? await pdfJob<Binary>({ op: 'add-pages', source: base, sizes: target.appended }, signal)
        : base
      if (await load(bytes, documentName.value, signal, target.page)) move()
    })
  } else {
    move()
    if (target.page !== pageIndex.value) await setPage(target.page, true)
  }
}
async function addImage(file?: File) {
  if (!file || !pdf.value || busy.value) return
  const target = docKey.value
  try {
    const url = URL.createObjectURL(await rasterImage(file))
    if (disposed || target !== docKey.value || busy.value) { URL.revokeObjectURL(url); return }
    objectUrls.add(url)
    if (continuous.value) { continuous.value = false; await nextTick() }
    await surface.value?.insertImage(url, 'Image', true)
    message.value = 'Click the page to place the image.'
  } catch (exception) { error.value = errorMessage(exception) }
}
async function placeSignature(value: string | Blob | File, details: string) {
  if (!pdf.value) return
  try {
    if (continuous.value) { continuous.value = false; await nextTick() }
    if (!surface.value) return
    if (typeof value === 'string') surface.value.insertSignature(value, details)
    else {
      const blob = value instanceof File ? await rasterImage(value) : value
      const url = URL.createObjectURL(blob)
      if (disposed) { URL.revokeObjectURL(url); return }
      objectUrls.add(url)
      await surface.value.insertImage(url, 'Signature', false, details)
    }
    lastSignature = value
    lastDetails = details
    showSignature.value = false
  } catch (exception) { showSignature.value = false; error.value = errorMessage(exception) }
}
function save() {
  const document = pdf.value, bytes = source.value
  if (!document || !bytes || busy.value) return
  surface.value?.flush()
  const snapshot = state.edits
  const title = documentName.value.trim()
  void work('Preparing export…', async signal => {
    const overlays: Overlay[] = []
    for (const [index, objects] of Object.entries(snapshot.pages)) {
      signal.throwIfAborted()
      busy.value = 'Preparing annotations for page ' + (Number(index) + 1) + '…'
      overlays.push(await bakeOverlay(objects, await document.getPage(Number(index) + 1), signal))
    }
    const filename = (title || 'Untitled').replace(/\.pdf$/i, '')
    const newTitle = title !== sourceName.value ? filename : undefined
    let output = bytes
    if (overlays.length || newTitle) {
      busy.value = 'Writing PDF…'
      output = await pdfJob<Binary>({ op: 'overlay', source: bytes, overlays, title: newTitle }, signal)
    }
    signal.throwIfAborted()
    download(new Blob([output], { type: 'application/pdf' }), filename + '.pdf')
    state.markSaved(snapshot)
    loadedName.value = title
    message.value = 'PDF exported.'
  })
}
async function setPanel(value: typeof panel.value) {
  panel.value = value
  left.value = true
  const document = pdf.value
  if (value !== 'Outline' || !document || outline.value.length) return
  try {
    const items = (await document.getOutline()) ?? []
    const queue = [...items]
    const result: typeof outline.value = []
    while (queue.length) {
      const item = queue.shift()!
      const destination = typeof item.dest === 'string' ? await document.getDestination(item.dest) : item.dest
      const first = destination?.[0]
      const index = typeof first === 'number' ? first : first && typeof first === 'object' && 'num' in first ? await document.getPageIndex(first) : null
      result.push({ title: item.title, index })
      queue.unshift(...item.items)
    }
    if (document === pdf.value) outline.value = result
  } catch { error.value = 'The document outline could not be read.' }
}
async function findText() {
  const document = pdf.value, term = searchQuery.value.trim().toLowerCase()
  if (!document || !term) return
  searchJob?.abort()
  const controller = new AbortController()
  searchJob = controller
  searching.value = true
  searchMatches.value = []
  try {
    for (let index = 1; index <= document.numPages && !controller.signal.aborted; index++) {
      const text = await pageText(await document.getPage(index))
      const match = text.toLowerCase().indexOf(term)
      if (match >= 0 && !controller.signal.aborted) searchMatches.value.push({ index: index - 1, snippet: text.slice(Math.max(0, match - 24), match + term.length + 45) })
    }
  } catch { if (!controller.signal.aborted) error.value = 'The document text could not be searched.' }
  finally { if (searchJob === controller) { searchJob = undefined; searching.value = false } }
}
function go(index: number) { if (!busy.value) { continuous.value = false; void setPage(index) } }
function switchView() { if (!busy.value) { surface.value?.flush(); continuous.value = !continuous.value } }
function dropped(event: DragEvent) { dragging.value = false; open(event.dataTransfer?.files[0]) }
function keyboard(event: KeyboardEvent) {
  if (!pdf.value || event.defaultPrevented || !(event.ctrlKey || event.metaKey)) return
  const key = event.key.toLowerCase()
  const field = event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable],dialog')
  if (key === 's' && (!field || surface.value?.ownsTextInput(event.target))) { event.preventDefault(); save() }
  if (key === 'z' && !field) { event.preventDefault(); void history(event.shiftKey) }
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await workspace.value?.requestFullscreen()
  } catch { error.value = 'Fullscreen is unavailable in this browser.' }
}
watch(surface, active => {
  if (active && pendingTool.value) { mode.value = pendingTool.value; pendingTool.value = undefined }
})
onMounted(() => {
  mobile = matchMedia('(max-width: 840px)').matches
  if (mobile) { left.value = false; right.value = false }
  observer = new ResizeObserver(measure)
  if (desk.value) observer.observe(desk.value)
  window.addEventListener('keydown', keyboard)
  window.addEventListener('beforeunload', beforeUnload)
  if (props.entry) remember(props.entry)
  const file = takeFile()
  if (file) open(file)
  else if (props.entry === 'create-pdf') startBlank(false)
})
onBeforeUnmount(() => {
  disposed = true
  cancel()
  searchJob?.abort()
  observer?.disconnect()
  window.removeEventListener('keydown', keyboard)
  window.removeEventListener('beforeunload', beforeUnload)
  void task.value?.destroy().catch(() => {})
  releaseImages()
  state.reset()
})
</script>

<template>
  <div ref="workspace" class="editor-shell" @dragover.prevent="dragging = true" @drop.prevent="dropped" @dragleave.self="dragging = false">
    <header class="editor-top">
      <SiteLogo />
      <span class="editor-divider" aria-hidden="true"></span>
      <input v-if="pdf" v-model="documentName" class="document-name" aria-label="Document filename" :disabled="!!busy" spellcheck="false">
      <span v-else class="workspace-title">PDF Editor</span>
      <div class="editor-top-actions">
        <button class="icon-btn" type="button" title="Open PDF" aria-label="Open PDF" :disabled="!!busy" @click="fileInput?.click()"><FolderOpen :size="18" /></button>
        <button class="icon-btn top-new" type="button" title="New document" aria-label="New document" :disabled="!!busy" @click="startBlank(false)"><FilePlus2 :size="17" /></button>
        <button class="icon-btn" type="button" title="Undo" aria-label="Undo" :disabled="!state.canUndo || !!busy" @click="history(false)"><Undo2 :size="18" /></button>
        <button class="icon-btn" type="button" title="Redo" aria-label="Redo" :disabled="!state.canRedo || !!busy" @click="history(true)"><Redo2 :size="18" /></button>
        <ThemeToggle />
        <button class="icon-btn top-fullscreen" type="button" title="Toggle fullscreen" aria-label="Toggle fullscreen" @click="fullscreen"><Maximize :size="16" /></button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!pdf || !!busy" @click="save"><Download :size="16" /> <span>Export PDF</span></button>
      </div>
      <input ref="fileInput" type="file" accept=".pdf,application/pdf" hidden @change="open(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''">
      <input ref="imageInput" type="file" accept=".png,.jpg,.jpeg,.webp" hidden @change="addImage(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''">
    </header>
    <div v-if="pdf" class="editor-toolbar" aria-label="Editing tools">
      <button class="icon-btn" type="button" title="Toggle pages and layers" aria-label="Toggle pages and layers" :aria-pressed="left" @click="left = !left"><PanelLeft :size="17" /></button>
      <div class="toolbar-tools">
        <button v-for="tool in toolbar" :key="tool.name" class="toolbar-btn" type="button" :title="tool.name" :aria-label="tool.name" :aria-pressed="mode === tool.name" :disabled="!!busy" @click="tool.name === 'Signature' ? showSignature = true : changeMode(tool.name)"><component :is="tool.icon" :size="17" /><span>{{ tool.name }}</span></button>
        <label class="toolbar-select" title="Shapes and marks"><Shapes :size="18" /><select :value="shapeValue" aria-label="Shapes and marks" :disabled="!!busy" @change="changeMode(($event.target as HTMLSelectElement).value as Mode); ($event.target as HTMLSelectElement).value = shapeValue">
          <option value="" disabled>Shapes &amp; marks</option><option v-for="shape in shapeTools" :key="shape">{{ shape }}</option>
        </select></label>
      </div>
      <button class="icon-btn toolbar-properties" type="button" title="Toggle properties" aria-label="Toggle properties" :aria-pressed="right" @click="right = !right"><PanelRight :size="17" /></button>
    </div>
    <div class="editor-main">
      <div v-if="busy || error || message" class="editor-messages">
        <div v-if="busy" class="notice editor-progress" role="status">{{ busy }} <button class="text-link" type="button" @click="cancel">Cancel</button></div>
        <div v-else-if="error" class="notice notice-error editor-progress" role="alert">{{ error }} <button class="text-link" type="button" @click="error = ''">Dismiss</button></div>
        <div v-else class="notice editor-progress" role="status">{{ message }} <button class="text-link" type="button" @click="message = ''">Dismiss</button></div>
      </div>
      <aside v-if="pdf && left" class="editor-panel pages-panel" aria-label="Document navigation">
        <div class="panel-heading"><h2>{{ panel }}</h2><button class="icon-btn panel-close" type="button" aria-label="Close document navigation" @click="left = false"><X :size="16" /></button></div>
        <div class="sidebar-tabs" aria-label="Sidebar sections">
          <button v-for="tab in tabs" :key="tab.name" type="button" class="icon-btn" :title="tab.name" :aria-label="'Show ' + tab.name.toLowerCase()" :aria-pressed="panel === tab.name" @click="setPanel(tab.name)"><component :is="tab.icon" :size="16" /></button>
        </div>
        <div v-if="panel === 'Pages'" class="sidebar-body">
          <button v-for="number in pdf.numPages" :key="docKey + '-' + number" type="button" class="page-thumb" :aria-label="'Go to page ' + number" :aria-current="pageIndex + 1 === number ? 'page' : undefined" @click="go(number - 1)">
            <EditorThumbnail :document="pdf" :page="number" /><span>{{ number }}</span>
          </button>
        </div>
        <div v-else-if="panel === 'Outline'" class="sidebar-body item-list">
          <p v-if="!outline.length" class="panel-empty">No outline entries.</p>
          <button v-for="(item, index) in outline" :key="index" type="button" :disabled="item.index === null" @click="go(item.index ?? 0)">{{ item.title }}</button>
        </div>
        <div v-else-if="panel === 'Search'" class="sidebar-body item-list">
          <form class="sidebar-search" @submit.prevent="findText"><label class="field">Document text<input v-model="searchQuery" type="search" placeholder="Find in PDF"></label><button class="btn btn-outline btn-sm" :disabled="!searchQuery.trim()">Find text</button></form>
          <p v-if="searching" class="mini-status" role="status">Searching…</p>
          <button v-for="result in searchMatches" :key="result.index" type="button" @click="go(result.index)"><strong>Page {{ result.index + 1 }}</strong><span>{{ result.snippet }}</span></button>
          <p v-if="!searching && searchQuery.trim() && !searchMatches.length" class="mini-status">No matches shown.</p>
        </div>
        <div v-else class="sidebar-body item-list">
          <p v-if="!shownLayers.length" class="panel-empty">No {{ panel.toLowerCase() }} on this page.</p>
          <button v-for="layer in shownLayers" :key="layer.id" type="button" :aria-pressed="selection?.id === layer.id" @click="surface?.selectLayer(layer.id)">{{ layer.label }}</button>
        </div>
        <div class="sidebar-footer"><button class="btn btn-outline btn-sm" type="button" :disabled="!!busy" @click="startBlank(true)"><Plus :size="15" /> Add blank page</button></div>
      </aside>
      <div ref="desk" class="editor-desk" :class="{ 'drop-active': dragging, 'has-document': pdf }" :aria-busy="!!busy">
        <div v-if="!pdf" class="editor-welcome">
          <NuxtLink class="text-link back-tools" to="/#tools"><ArrowLeft :size="15" /> All PDF tools</NuxtLink>
          <div class="welcome-card">
            <div class="paper-art" aria-hidden="true"><div class="paper-back"></div><div class="paper-front"><FileText :size="40" :stroke-width="1.45" /></div><div class="paper-upload"><Upload :size="15" /></div></div>
            <h1>{{ entry === 'sign-pdf' ? 'Sign a PDF' : 'PDF Editor' }}</h1>
            <p>Drop a PDF here or choose a file to start.</p>
            <div class="hero-actions"><button class="btn btn-primary" type="button" :disabled="!!busy" @click="fileInput?.click()"><FolderOpen :size="18" /> Choose PDF</button><button class="btn btn-outline" type="button" :disabled="!!busy" @click="startBlank(false)"><FilePlus2 :size="17" /> Create blank PDF</button></div>
            <span class="drop-caption"><LockKeyhole :size="14" /> Your file stays on this device</span>
          </div>
        </div>
        <div v-else-if="continuous" class="continuous-stack">
          <EditorPreview v-for="number in pdf.numPages" :key="number" :document="pdf" :page="number" :width="Math.min(780, fit.w)" :state="state.pages[number - 1]" @edit="go(number - 1)" />
        </div>
        <div v-else-if="page" class="page-stage" :class="{ 'editor-frozen': busy }">
          <EditorSurface :key="docKey + '-' + pageIndex" ref="surface" :page="page" :scale="effectiveScale" :state="currentState" :revision="state.version" :mode="mode" :scroll-area="desk" :snap="snap" :disabled="!!busy" :clipboard="clipboard"
            @change="state.commit(pageIndex, $event)" @mode="updateMode" @select="selected" @layers="layers = $event" @error="error = $event" @zoom="zoomTo" @copy="clipboard = $event" />
        </div>
      </div>
      <EditorProperties v-if="pdf && right" :selection="selection" :inert="!!busy" @close="right = false" @change="(key, value) => surface?.modify(key, value)" @order="front => surface?.order(front)" @duplicate="surface?.duplicate()" @remove="surface?.remove()" />
    </div>
    <footer class="editor-status">
      <div class="status-group">
        <button v-if="pdf" class="icon-btn" type="button" title="Previous page" aria-label="Previous page" :disabled="pageIndex <= 0 || !!busy" @click="go(pageIndex - 1)"><ChevronLeft :size="16" /></button>
        <span>{{ fileLabel }}</span>
        <button v-if="pdf" class="icon-btn" type="button" title="Next page" aria-label="Next page" :disabled="pageIndex + 1 >= pdf.numPages || !!busy" @click="go(pageIndex + 1)"><ChevronRight :size="16" /></button>
        <span v-if="source" class="editor-size">{{ formatBytes(source.byteLength) }}</span>
      </div>
      <div v-if="pdf" class="status-group zoom-group">
        <button class="icon-btn" type="button" title="Zoom out" aria-label="Zoom out" :disabled="continuous" @click="zoomTo(effectiveScale / 1.2)"><Minus :size="15" /></button>
        <label class="zoom-number"><input type="number" min="3" max="500" :value="shownZoom" :disabled="continuous" aria-label="Zoom percentage" @change="zoomTo(Number(($event.target as HTMLInputElement).value) / 100)">%</label>
        <button class="icon-btn" type="button" title="Zoom in" aria-label="Zoom in" :disabled="continuous" @click="zoomTo(effectiveScale * 1.2)"><Plus :size="15" /></button>
        <select aria-label="Page fit" :value="zoomPolicy" :disabled="continuous" @change="zoomPolicy = ($event.target as HTMLSelectElement).value as typeof zoomPolicy">
          <option value="manual" disabled>Custom zoom</option><option value="page">Fit page</option><option value="width">Fit width</option>
        </select>
        <button type="button" class="btn btn-outline btn-sm view-button" :aria-pressed="continuous" @click="switchView">{{ continuous ? 'Edit mode' : 'Continuous view' }}</button>
        <label class="snap-label"><input v-model="snap" type="checkbox"> Snap</label>
      </div>
      <div class="status-group local-status"><LockKeyhole :size="14" /><span>Local processing</span><button v-if="lastSignature" type="button" class="text-link" :disabled="!!busy" @click="placeSignature(lastSignature, lastDetails)">Reuse signature</button></div>
    </footer>

    <EditorSignature v-if="showSignature" @apply="placeSignature" @close="showSignature = false" />
    <dialog v-if="showBlank" ref="blankDialog" class="studio-dialog" aria-labelledby="new-title" @cancel.prevent="showBlank = false">
      <div class="dialog-heading"><h2 id="new-title">{{ appendBlank ? 'Add a blank page' : 'Create a blank PDF' }}</h2><button type="button" class="icon-btn" aria-label="Close new document dialog" @click="showBlank = false"><X :size="17" /></button></div>
      <form class="blank-form" @submit.prevent="blank"><SizeFields v-model="blankSize" /><div class="dialog-actions"><button type="button" class="btn btn-outline" @click="showBlank = false">Cancel</button><button class="btn btn-primary">{{ appendBlank ? 'Add page' : 'Create PDF' }}</button></div></form>
    </dialog>
  </div>
</template>
