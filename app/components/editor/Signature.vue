<script setup lang="ts">
import { PenLine, Upload, X } from '@lucide/vue'
import { download } from '~/utils/files'
const emit = defineEmits<{ apply: [signature: string | Blob | File, details: string]; close: [] }>()
const dialog = ref<HTMLDialogElement>()
const canvas = ref<HTMLCanvasElement>()
const method = ref<'Draw' | 'Type' | 'Upload'>('Draw')
const didDraw = ref(false)
const text = ref('')
const signer = ref('')
const date = ref('')
const image = shallowRef<File>()
const saving = ref(false)
let pointer: number | undefined
let last: { x: number; y: number } | undefined
let drawn: ImageData | undefined

function coord(event: PointerEvent) {
  const area = canvas.value!.getBoundingClientRect()
  return { x: (event.clientX - area.left) * 720 / area.width, y: (event.clientY - area.top) * 240 / area.height }
}
function start(event: PointerEvent) {
  if (pointer !== undefined) return
  pointer = event.pointerId
  canvas.value?.setPointerCapture(pointer)
  last = coord(event)
  move(event)
}
function move(event: PointerEvent) {
  if (pointer !== event.pointerId) return
  const context = canvas.value?.getContext('2d')
  if (!context || !last) return
  const point = coord(event)
  context.lineWidth = 5
  context.lineCap = 'round'
  context.strokeStyle = '#192746'
  context.beginPath()
  context.moveTo(last.x, last.y)
  context.lineTo(point.x + .01, point.y + .01)
  context.stroke()
  last = point
  didDraw.value = true
}
function end(event: PointerEvent) {
  if (pointer !== event.pointerId) return
  pointer = undefined
  last = undefined
  drawn = canvas.value?.getContext('2d')?.getImageData(0, 0, 720, 240)
}
function clear() { canvas.value?.getContext('2d')?.clearRect(0, 0, 720, 240); drawn = undefined; didDraw.value = false }
function blob() {
  return new Promise<Blob | null>(resolve => {
    const ctx = canvas.value?.getContext('2d')
    if (!ctx) { resolve(null); return }
    const { data, width, height } = ctx.getImageData(0, 0, 720, 240)
    let x0 = width, x1 = 0, y0 = height, y1 = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    }
    if (x0 > x1 || y0 > y1) { resolve(null); return }
    const crop = document.createElement('canvas')
    crop.width = x1 - x0 + 7
    crop.height = y1 - y0 + 7
    crop.getContext('2d')?.putImageData(new ImageData(data, width, height), 3 - x0, 3 - y0)
    crop.toBlob(resolve)
  })
}
async function apply() {
  saving.value = true
  try {
    const signature = method.value === 'Type' ? text.value.trim() : method.value === 'Upload' ? image.value : await blob()
    if (signature) emit('apply', signature, [signer.value.trim(), date.value].filter(Boolean).join('  ·  '))
  } finally { saving.value = false }
}
watch(method, async value => {
  await nextTick()
  if (value === 'Draw' && drawn) canvas.value?.getContext('2d')?.putImageData(drawn, 0, 0)
})
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="studio-dialog" aria-labelledby="signature-title" @cancel.prevent="emit('close')">
    <div class="dialog-heading"><h2 id="signature-title"><PenLine :size="20" /> Add signature</h2><button class="icon-btn" type="button" aria-label="Close signature dialog" @click="emit('close')"><X :size="17" /></button></div>
    <p class="dialog-copy">Place a visible electronic signature on your PDF.</p>
    <div class="category-row"><button v-for="choice in (['Draw', 'Type', 'Upload'] as const)" :key="choice" type="button" :aria-pressed="method === choice" @click="method = choice">{{ choice }}</button></div>
    <div v-if="method === 'Draw'" class="signature-pad">
      <canvas ref="canvas" width="720" height="240" aria-label="Signature drawing area. Use the Type option for keyboard entry." @pointerdown.prevent="start" @pointermove="move" @pointerup="end" @pointercancel="end"></canvas>
      <button v-if="didDraw" type="button" class="text-link" @click="clear">Clear drawing</button>
    </div>
    <label v-else-if="method === 'Type'" class="field">Signature<input v-model="text" type="text" placeholder="Your signature" maxlength="120"><span v-if="text" class="signature-type">{{ text }}</span></label>
    <label v-else class="field"><span class="inline-label"><Upload :size="16" /> Signature image</span><input type="file" accept=".png,.jpg,.jpeg,.webp" @change="image = ($event.target as HTMLInputElement).files?.[0]"></label>
    <div class="field-pair signature-details">
      <label class="field">Signer name (optional)<input v-model="signer" maxlength="120"></label>
      <label class="field">Date (optional)<input v-model="date" type="date"></label>
    </div>
    <div class="dialog-actions">
      <button v-if="method === 'Draw' && didDraw" class="btn btn-outline" type="button" @click="blob().then(file => { if (file) download(file, 'signature.png') })">Save image to device</button>
      <button class="btn btn-primary" type="button" :disabled="saving || (method === 'Draw' ? !didDraw : method === 'Type' ? !text.trim() : !image)" @click="apply">Place signature</button>
    </div>
  </dialog>
</template>
