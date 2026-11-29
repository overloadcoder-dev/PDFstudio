<script setup lang="ts">
import type { RenderTask } from 'pdfjs-dist'
import { renderPage, type PDFDocumentProxy } from '~/services/pdf/render'

const props = defineProps<{ document: PDFDocumentProxy; page: number; max?: number; rotation?: number }>()
const frame = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const ready = ref(false)
let observer: IntersectionObserver | undefined
let task: RenderTask | undefined
let ticket = 0

async function draw() {
  const id = ++ticket
  task?.cancel()
  try {
    const page = await props.document.getPage(props.page)
    if (!canvas.value || id !== ticket) return
    const { width, height } = page.getViewport({ scale: 1 })
    task = renderPage(page, canvas.value, (props.max || 88) / Math.max(width, height), Math.min(devicePixelRatio, 1.4), 30_000)
    await task.promise
    if (id === ticket) ready.value = true
  } catch { /* A failed thumbnail leaves the page number available. */ }
}
function release() {
  ++ticket
  task?.cancel()
  ready.value = false
  if (canvas.value) canvas.value.width = canvas.value.height = 0
}
onMounted(() => {
  if (!frame.value) return
  observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) void draw()
    else release()
  }, { rootMargin: '125px' })
  observer.observe(frame.value)
})
onBeforeUnmount(() => { observer?.disconnect(); release() })
</script>
<template>
  <span ref="frame" class="thumb-image" aria-hidden="true">
    <canvas ref="canvas" :style="{ visibility: ready ? 'visible' : 'hidden', transform: 'rotate(' + (rotation ?? 0) + 'deg)' }" />
  </span>
</template>
