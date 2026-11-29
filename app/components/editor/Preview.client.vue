<script setup lang="ts">
import type { RenderTask } from 'pdfjs-dist'
import { renderPage, type PDFDocumentProxy } from '~/services/pdf/render'
import { drawPreviewAnnotations } from '~/services/pdf/editor-canvas'
import type { CanvasState } from '~/stores/editor'
const props = defineProps<{ document: PDFDocumentProxy; page: number; width: number; state?: CanvasState }>()
const canvas = ref<HTMLCanvasElement>()
const frame = ref<HTMLElement>()
const height = ref(0)
let task: RenderTask | undefined
let observer: IntersectionObserver | undefined
let visible = false
let drawController: AbortController | undefined

async function draw() {
  if (!visible) return
  drawController?.abort()
  const controller = new AbortController()
  drawController = controller
  task?.cancel()
  try {
    const page = await props.document.getPage(props.page)
    if (controller.signal.aborted || !canvas.value || !visible) return
    const viewport = page.getViewport({ scale: 1 })
    const scale = props.width / viewport.width
    height.value = viewport.height * scale
    task = renderPage(page, canvas.value, scale, devicePixelRatio, 5_000_000)
    await task.promise
    if (props.state?.objects.length && canvas.value && !controller.signal.aborted) {
      await drawPreviewAnnotations(props.state, canvas.value, viewport.width, viewport.height, controller.signal)
    }
  } catch { /* The edit view can report page-specific rendering errors. */ }
}
function release() {
  drawController?.abort()
  task?.cancel()
  if (canvas.value) canvas.value.width = canvas.value.height = 0
}
onMounted(() => {
  if (!frame.value) return
  observer = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting)
    if (visible) void draw()
    else release()
  }, { rootMargin: '200px' })
  observer.observe(frame.value)
})
watch(() => [props.width, props.state], draw)
onBeforeUnmount(() => { observer?.disconnect(); release() })
</script>
<template>
  <div ref="frame" class="continuous-page" :style="{ width: width + 'px', height: (height || width * 1.3) + 'px' }">
    <canvas ref="canvas" aria-hidden="true" />
    <button class="btn btn-outline btn-sm" type="button" @click="$emit('edit')">Edit page {{ page }}</button>
  </div>
</template>
