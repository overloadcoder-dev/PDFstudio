<script setup lang="ts">
import { ArrowDown, ArrowUp, CheckCircle2, Copy, Download, FileText, LockKeyhole, Upload, X } from '@lucide/vue'
import type { Tool } from '~/data/tools'
import type { Field, Metadata, PageRow } from '~/types/pdf'
import type { Result, Settings } from '~/services/pdf/tool-runner'
import { pdfJob } from '~/services/pdf/client'
import { readPdf, download, errorMessage, formatBytes } from '~/utils/files'

const props = defineProps<{ tool: Tool }>()
const config = useRuntimeConfig()
const { remember } = usePreferences()
const input = ref<HTMLInputElement>()
const files = shallowRef<File[]>([])
const result = shallowRef<Result>()
const fields = ref<Field[]>([])
const initialValues = shallowRef<Record<string, boolean | string>>({})
const packet = ref('')
const error = ref('')
const offerOCR = ref(false)
const progress = ref('')
const copied = ref(false)
const isDragging = ref(false)
const reading = ref(false)
const organizing = ref(false)
let active: AbortController | undefined
let inspection: AbortController | undefined
let dragDepth = 0

const id = props.tool.id
const textTool = ['text-to-pdf', 'markdown-to-pdf'].includes(id)
const images = id === 'image-to-pdf'
const ocr = id === 'ocr-pdf'
const multiple = ['merge-pdf', 'image-to-pdf', 'organize-pdf', 'compare-pdf', 'ocr-pdf'].includes(id)
const imageConversion = /^pdf-to-(jpg|png|webp)$/.test(id)
const canRange = imageConversion || ['split-pdf', 'extract-pdf', 'rotate-pdf', 'crop-pdf', 'resize-pdf', 'page-numbers', 'watermark-pdf', 'pdf-to-text', 'ocr-pdf'].includes(id)
const fileTypes = textTool ? '.txt,.md,.markdown,text/plain' : images ? '.png,.jpg,.jpeg,.webp' : ocr ? '.pdf,.png,.jpg,.jpeg,.webp' : '.pdf,application/pdf'
const settings = reactive<Settings>({
  range: '', angle: 90, size: { width: 595.28, height: 841.89 }, margins: [0, 0, 0, 0], text: '', opacity: .25,
  header: '', footer: '', start: 1, margin: 32, perPage: 1, align: 'center', quality: .83, dpi: 144, preserve: true,
  formValues: {}, clear: false, flatten: false, removePacket: false, language: 'eng', rows: [],
  metadata: { title: '', author: '', subject: '', keywords: '', producer: '', creator: '' },
})
const compression = ref('lossless')
const changedFields = computed(() => Object.entries(settings.formValues).filter(([name, value]) => value !== initialValues.value[name]))
watch(settings, resetResult)
watch(compression, resetResult)
const canRun = computed(() => {
  if (progress.value || reading.value || organizing.value) return false
  if (textTool) return Boolean(settings.text.trim() || files.value.length)
  if (id === 'merge-pdf' || id === 'compare-pdf') return files.value.length >= 2
  if (id === 'organize-pdf') return !!settings.rows.length
  if (id === 'fill-pdf') {
    const canClear = settings.clear && fields.value.some(field => !field.readOnly && field.kind !== 'unsupported')
    return !result.value && fields.value.length > 0 && (settings.flatten || canClear || changedFields.value.length > 0)
  }
  return !!files.value.length && (id !== 'pdf-metadata' || !error.value)
})
const filePrompt = textTool ? 'Choose a text file' : images ? 'Choose images' : ocr ? 'Choose PDFs or images' : multiple ? 'Choose PDFs' : 'Choose PDF'
const savings = computed(() => result.value?.original ? Math.max(0, (1 - result.value.blob.size / result.value.original) * 100).toFixed(1) : null)
const fieldOptions = ['title', 'author', 'subject', 'keywords', 'creator', 'producer'] as const
const cropOptions = ['Top', 'Right', 'Bottom', 'Left'] as const

function resetResult() {
  result.value = undefined
  copied.value = false
  offerOCR.value = false
}
function updateRows(rows: PageRow[]) { settings.rows = rows }
function rejectOrganizerFiles(rejected: { file: File; message: string }[]) {
  const invalid = new Set(rejected.map(({ file }) => file))
  files.value = files.value.filter(file => !invalid.has(file))
  error.value = rejected.map(({ file, message }) => `${file.name}: ${message}`).join(' ')
}
function preset() {
  settings.preserve = compression.value === 'lossless'
  const options: Record<string, [number, number]> = { low: [180, .88], balanced: [132, .72], high: [96, .53] }
  const current = options[compression.value]
  if (current) [settings.dpi, settings.quality] = current
}

async function inspect(file?: File) {
  inspection?.abort()
  fields.value = []
  packet.value = ''
  settings.formValues = {}
  initialValues.value = {}
  settings.clear = settings.flatten = false
  if (!file || (id !== 'fill-pdf' && id !== 'pdf-metadata')) { reading.value = false; return }
  const controller = new AbortController()
  inspection = controller
  reading.value = true
  try {
    const source = (await readPdf(file)).buffer as ArrayBuffer
    if (id === 'fill-pdf') {
      const { fields: detected } = await pdfJob<{ fields: Field[] }>({ op: 'inspect-form', source }, controller.signal)
      if (controller.signal.aborted) return
      fields.value = detected
      const values = Object.fromEntries(detected.filter(field => field.kind !== 'unsupported').map(field => [field.name, field.value]))
      settings.formValues = { ...values }
      initialValues.value = values
    } else {
      const info = await pdfJob<{ metadata: Metadata; packet: string }>({ op: 'inspect-metadata', source }, controller.signal)
      if (controller.signal.aborted) return
      settings.metadata = info.metadata
      settings.removePacket = false
      packet.value = info.packet
    }
  } catch (exception) { if (!controller.signal.aborted) error.value = errorMessage(exception) }
  finally { if (inspection === controller) { inspection = undefined; reading.value = false } }
}

function choose(candidates?: FileList | File[]) {
  if (!candidates?.length || progress.value) return
  error.value = ''
  resetResult()
  let next = multiple ? [...files.value, ...Array.from(candidates)] : [candidates[0]!]
  if (id === 'compare-pdf') {
    if (next.length > 2) {
      if (files.value.length >= 2) { error.value = 'Remove one file before adding another PDF.'; return }
      error.value = 'Comparison uses the first two PDFs.'
    }
    next = next.slice(0, 2)
  }
  files.value = next
  void inspect(next[0])
}
function remove(index: number) {
  const next = files.value.filter((_, position) => position !== index)
  files.value = next
  resetResult()
  error.value = ''
  void inspect(next[0])
}
function reorder(index: number, direction: number) { files.value = moveItem(files.value, index, index + direction); resetResult() }
function updateTextField(name: string, event: Event) {
  settings.formValues = { ...settings.formValues, [name]: (event.target as HTMLTextAreaElement).value }
}

async function run() {
  if (!canRun.value) return
  const controller = new AbortController()
  active = controller
  error.value = ''
  resetResult()
  progress.value = 'Preparing files…'
  try {
    const { runTool, NoComparableTextError } = await import('~/services/pdf/tool-runner')
    const snapshot = JSON.parse(JSON.stringify(settings)) as Settings
    if (id === 'fill-pdf') snapshot.formValues = snapshot.clear ? {} : Object.fromEntries(changedFields.value)
    const output = await runTool({ id, files: [...files.value], settings: snapshot, signal: controller.signal, base: config.app.baseURL, report: label => { if (!controller.signal.aborted) progress.value = label } })
      .catch(error => { offerOCR.value = error instanceof NoComparableTextError; throw error })
    controller.signal.throwIfAborted()
    result.value = output
    remember(id)
  } catch (exception) {
    error.value = controller.signal.aborted ? 'Processing cancelled. Your files are ready to try again.' : errorMessage(exception)
  } finally {
    if (active === controller) { active = undefined; progress.value = '' }
  }
}
async function copy() {
  try { if (result.value?.text) await navigator.clipboard.writeText(result.value.text); copied.value = true }
  catch { error.value = 'Clipboard access was blocked. Select the output or download it.' }
}
onBeforeUnmount(() => { active?.abort(); inspection?.abort() })
</script>

<template>
  <div class="tool-workspace">
    <div class="tool-drop" :class="{ 'is-dragging': isDragging }"
      @dragenter.prevent="dragDepth++; isDragging = true" @dragleave.prevent="dragDepth--; isDragging = dragDepth > 0" @dragover.prevent
      @drop.prevent="dragDepth = 0; isDragging = false; choose($event.dataTransfer?.files)">
      <span class="tool-icon" :data-tone="tool.tone"><Upload :size="21" /></span>
      <div><h2>{{ files.length ? multiple ? 'Add more files' : 'Replace file' : 'Drag and drop ' + (images ? 'images' : textTool ? 'a text file' : ocr ? 'a PDF or image' : 'a PDF') }}</h2><p>{{ multiple ? 'Files are processed in the order shown below.' : 'Choose a file from your device.' }}</p></div>
      <button type="button" class="btn btn-primary btn-sm" :disabled="!!progress" @click="input?.click()"><Upload :size="16" /> {{ filePrompt }}</button>
      <input ref="input" type="file" hidden :accept="fileTypes" :multiple="multiple" @change="choose(($event.target as HTMLInputElement).files ?? undefined); ($event.target as HTMLInputElement).value = ''">
    </div>

    <ol v-if="files.length" class="file-list" aria-label="Selected files">
      <li v-for="(file, index) in files" :key="index">
        <FileText :size="18" class="file-icon" />
        <div class="file-info"><strong>{{ file.name }}</strong><small>{{ formatBytes(file.size) }}</small></div>
        <div class="file-buttons">
          <template v-if="multiple && id !== 'organize-pdf'">
            <button type="button" class="icon-btn" :aria-label="'Move file ' + (index + 1) + ' up'" :disabled="index === 0 || !!progress" @click="reorder(index, -1)"><ArrowUp :size="15" /></button>
            <button type="button" class="icon-btn" :aria-label="'Move file ' + (index + 1) + ' down'" :disabled="index === files.length - 1 || !!progress" @click="reorder(index, 1)"><ArrowDown :size="15" /></button>
          </template>
          <button type="button" class="icon-btn" :aria-label="'Remove file ' + (index + 1)" :disabled="!!progress" @click="remove(index)"><X :size="15" /></button>
        </div>
      </li>
    </ol>

    <ToolsOrganizer v-if="id === 'organize-pdf'" :files="files" :disabled="!!progress || organizing" @rows="updateRows" @loading="organizing = $event" @rejected="rejectOrganizerFiles" />

    <form class="tool-form" @submit.prevent="run">
      <fieldset :disabled="!!progress">
        <label v-if="textTool" class="field">{{ id === 'markdown-to-pdf' ? 'Markdown' : 'Text' }}<textarea v-model="settings.text" rows="8" placeholder="Enter text or choose a file"></textarea></label>
        <label v-if="canRange" class="field">Pages <span class="field-tip">Leave blank for all pages. Use 1, 3-5, odd, or even.{{ ocr && files.length > 1 ? ' The selection applies to each PDF.' : '' }}</span><input v-model="settings.range" placeholder="All pages"></label>
        <label v-if="id === 'rotate-pdf'" class="field">Rotation<select v-model.number="settings.angle"><option :value="90">90° clockwise</option><option :value="180">180°</option><option :value="-90">90° counterclockwise</option></select></label>
        <template v-if="id === 'crop-pdf'">
          <div class="field-pair">
            <label v-for="(key, index) in cropOptions" :key="key" class="field">{{ key }} margin (pt)<input v-model.number="settings.margins[index]" type="number" min="0" step=".5" required></label>
          </div>
          <p class="notice">Cropping changes the visible page area. Content outside that area may remain in the file.</p>
        </template>
        <SizeFields v-if="images || textTool || id === 'resize-pdf'" v-model="settings.size" />
        <div v-if="images" class="field-pair">
          <label class="field">Images per page<select v-model.number="settings.perPage"><option :value="1">1</option><option :value="2">2</option><option :value="4">4</option></select></label>
          <label class="field">Alignment<select v-model="settings.align"><option value="center">Center</option><option value="left">Left</option><option value="right">Right</option></select></label>
          <label class="field">Page margins (pt)<input v-model.number="settings.margin" type="number" min="0" step=".5" required></label>
          <label class="field">Image quality<select v-model.number="settings.quality"><option :value="1">Lossless</option><option :value=".83">High</option><option :value=".65">Balanced</option><option :value=".45">Smaller file</option></select></label>
        </div>
        <div v-if="imageConversion" class="field-pair">
          <label class="field">Resolution<select v-model.number="settings.dpi"><option :value="96">96 DPI</option><option :value="144">144 DPI</option><option :value="216">216 DPI</option><option :value="288">288 DPI</option></select></label>
          <label v-if="id !== 'pdf-to-png'" class="field">Image quality<select v-model.number="settings.quality"><option :value=".96">Maximum</option><option :value=".83">High</option><option :value=".65">Balanced</option></select></label>
        </div>
        <template v-if="id === 'compress-pdf'">
          <label class="field">Compression mode<select v-model="compression" @change="preset"><option value="lossless">Lossless optimization</option><option value="low">Low compression (rasterized)</option><option value="balanced">Balanced (rasterized)</option><option value="high">High compression (rasterized)</option><option value="custom">Custom (rasterized)</option></select></label>
          <div v-if="compression === 'custom'" class="field-pair">
            <label class="field">Resolution (DPI)<input v-model.number="settings.dpi" type="number" min="36" max="300" required></label>
            <label class="field">JPEG quality (0.1–1)<input v-model.number="settings.quality" type="number" min=".1" max="1" step=".01" required></label>
          </div>
          <p v-if="!settings.preserve" class="notice notice-error">Rasterization turns pages into images. It removes selectable text, links, accessibility tags, and interactive form fields.</p>
        </template>
        <div v-if="id === 'watermark-pdf'" class="field-pair">
          <label class="field">Watermark text<input v-model="settings.text" maxlength="160" placeholder="DRAFT" required></label>
          <label class="field">Opacity {{ Math.round(settings.opacity * 100) }}%<input v-model.number="settings.opacity" type="range" min=".05" max=".85" step=".05"></label>
        </div>
        <template v-if="id === 'page-numbers'">
          <div class="field-pair"><label class="field">Header text (optional)<input v-model="settings.header" maxlength="160"></label><label class="field">Footer text (optional)<input v-model="settings.footer" maxlength="160"></label></div>
          <label class="field">Start numbering at<input v-model.number="settings.start" type="number" min="0" max="999999" required></label>
        </template>
        <label v-if="ocr" class="field">Text language<select v-model="settings.language"><option value="eng">English</option><option value="msa">Malay</option><option value="chi_sim">Simplified Chinese</option><option value="chi_tra">Traditional Chinese</option></select><span class="field-tip">The OCR engine and selected language download when you start recognition.</span></label>
        <p v-if="id === 'compare-pdf'" class="notice">Choose two PDFs. The report compares extracted text in corresponding page positions.</p>
        <p v-if="id === 'split-pdf'" class="notice">Each selected page becomes its own PDF. Multiple pages are downloaded together as a ZIP.</p>
        <template v-if="id === 'fill-pdf' && fields.length">
          <div class="form-fields">
            <div v-for="field in fields" :key="field.name">
              <label v-if="field.kind === 'text'" class="field">{{ field.name }}<textarea :value="String(settings.formValues[field.name] ?? field.value)" rows="2" :disabled="field.readOnly || settings.clear" @input="updateTextField(field.name, $event)"></textarea></label>
              <label v-else-if="field.kind === 'checkbox'" class="check-label"><input v-model="settings.formValues[field.name]" type="checkbox" :disabled="field.readOnly || settings.clear">{{ field.name }}</label>
              <label v-else-if="field.kind !== 'unsupported'" class="field">{{ field.name }}<select v-model="settings.formValues[field.name]" :disabled="field.readOnly || settings.clear"><option value="">No selection</option><option v-for="option in field.options" :key="option">{{ option }}</option></select></label>
              <p v-else class="notice">{{ field.name }} · Unsupported field type</p>
            </div>
          </div>
          <label class="check-label"><input v-model="settings.clear" type="checkbox"> Clear supported editable fields on export</label>
          <label class="check-label"><input v-model="settings.flatten" type="checkbox"> Flatten form fields into the page on export</label>
        </template>
        <template v-if="id === 'pdf-metadata' && files.length && !reading">
          <div class="field-pair"><label v-for="field in fieldOptions" :key="field" class="field metadata-field">{{ field }}<input v-model="settings.metadata[field]"></label></div>
          <details v-if="packet" class="metadata-packet"><summary>Inspect embedded XMP metadata</summary><pre>{{ packet }}</pre></details>
          <label class="check-label"><input v-model="settings.removePacket" type="checkbox"> Remove document-level XMP metadata</label>
          <p class="notice">Empty properties are removed. Other embedded data and document contents are outside this tool’s scope.</p>
        </template>
      </fieldset>
      <p v-if="error" class="notice notice-error" role="alert">
        {{ error }} <NuxtLink v-if="offerOCR" to="/ocr-pdf" class="text-link">Extract text with OCR PDF</NuxtLink>
      </p>
      <div v-if="reading || organizing" class="notice" role="status">Reading the PDF…</div>
      <div v-if="progress" class="notice tool-progress" role="status"><span>{{ progress }}</span><button class="text-link" type="button" @click="active?.abort()">Cancel</button></div>
      <div class="tool-form-actions"><button class="btn btn-primary" :disabled="!canRun">{{ tool.verb }}</button><span><LockKeyhole :size="14" /> Processed on your device</span></div>
    </form>

    <section v-if="result" class="tool-result" aria-labelledby="result-heading">
      <div class="result-header"><div><h2 id="result-heading"><CheckCircle2 :size="21" /> Result ready</h2><p>{{ result.name }} · {{ formatBytes(result.blob.size) }}</p></div>
        <div class="result-actions"><button v-if="result.text" class="btn btn-outline btn-sm" type="button" @click="copy"><Copy :size="16" />{{ copied ? 'Copied' : 'Copy text' }}</button><button class="btn btn-primary btn-sm" type="button" @click="download(result.blob, result.name)"><Download :size="17" /> Download</button></div>
      </div>
      <p v-if="savings !== null" class="notice">Original {{ formatBytes(result.original!) }} · Output {{ formatBytes(result.blob.size) }} · {{ savings }}% smaller</p>
      <p v-if="result.report" class="notice">{{ result.report }}</p>
      <label v-if="result.text" class="field">Extracted output<textarea :value="result.text" readonly rows="10"></textarea></label>
    </section>
  </div>
</template>
