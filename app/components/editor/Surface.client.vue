<script setup lang="ts">
import { ActiveSelection, Canvas, Circle, FabricImage, Group, IText, Line, Path, PencilBrush, Rect, Textbox, type FabricObject, type TPointerEvent } from 'fabric'
import type { RenderTask } from 'pdfjs-dist'
import { identify, snapshot } from '~/services/pdf/editor-canvas'
import { renderPage, type PDFPageProxy } from '~/services/pdf/render'
import type { CanvasState } from '~/stores/editor'
import type { Layer, Mode, Properties } from '~/types/editor'
import { safeLink } from '~/utils/coordinates'

const props = defineProps<{
  page: PDFPageProxy
  scale: number
  state?: CanvasState
  revision: number
  mode: Mode
  scrollArea?: HTMLElement
  snap: boolean
  disabled: boolean
  clipboard: FabricObject[]
}>()
const emit = defineEmits<{
  change: [state: CanvasState]; select: [properties: Properties | null]; layers: [layers: Layer[]]
  mode: [mode: Mode]; error: [message: string]; zoom: [scale: number]; copy: [objects: FabricObject[]]
}>()

const background = ref<HTMLCanvasElement>()
const foreground = ref<HTMLCanvasElement>()
const drawing = ref(false)
const guides = ref({ x: false, y: false })
const pageSize = computed(() => props.page.getViewport({ scale: props.scale }))
let canvas: Canvas | undefined
let rendering: RenderTask | undefined
let renderTimer: ReturnType<typeof setTimeout> | undefined
let propertiesTimer: ReturnType<typeof setTimeout> | undefined
let editingText: { target: IText; initial: string } | undefined
let restoring: AbortController | undefined
let brush: PencilBrush | undefined
let pan: { x: number; y: number; sx: number; sy: number } | undefined
let armedImage: FabricImage | undefined
let imageSequence = 0
const touches = new Map<number, PointerEvent>()
let pinch: { distance: number; scale: number } | undefined
let mounted = false
let zoomPainted = false

function allObjects() { return canvas?.getObjects() ?? [] }
function selected() { return canvas?.getActiveObjects() ?? [] }
function number(value: number) { return Math.round(value * 100) / 100 }

function signatureParts(object: FabricObject) {
  if (!(object instanceof Group) || object.annotationKind !== 'Signature') return {}
  const [mark, caption] = object.getObjects()
  return { group: object, mark, caption: caption instanceof Textbox ? caption : undefined }
}

function properties() {
  clearTimeout(propertiesTimer)
  const object = canvas?.getActiveObject()
  if (!object) { emit('select', null); return }
  const { mark, caption } = signatureParts(object)
  const text = object instanceof IText ? object : mark instanceof IText ? mark : caption
  const style = text ?? object
  const common: Properties = {
    id: object.annotationId ?? 'selection',
    label: object.annotationLabel ?? 'Selection',
    kind: object.annotationKind ?? 'selection',
    x: number(object.left), y: number(object.top), width: number(object.getScaledWidth()), height: number(object.getScaledHeight()),
    angle: number(object.angle), opacity: number(object.opacity),
    color: typeof style.fill === 'string' && /^#[\da-f]{6}$/i.test(style.fill) ? style.fill :
      typeof object.stroke === 'string' && /^#[\da-f]{6}$/i.test(object.stroke) ? object.stroke : '#252939',
    background: typeof style.backgroundColor === 'string' && /^#[\da-f]{6}$/i.test(style.backgroundColor) ? style.backgroundColor : '',
  }
  if (text) Object.assign(common, {
    text: text.text, fontSize: number(text.fontSize), fontFamily: text.fontFamily, fontWeight: String(text.fontWeight),
    fontStyle: text.fontStyle, textAlign: text.textAlign, lineHeight: text.lineHeight, charSpacing: text.charSpacing,
    underline: text.underline, href: object.href ?? '',
    textLabel: text === caption ? 'Signature details' : 'Text',
    details: text === mark ? caption?.text : undefined,
  })
  emit('select', common)
}

function hasTextChanges() { return !!editingText && editingText.target.text !== editingText.initial }
function ownsTextInput(target: EventTarget | null) { return target != null && target === editingText?.target.hiddenTextarea }

function layers() {
  emit('layers', allObjects().map(object => ({
    id: object.annotationId ?? '', label: object instanceof IText && object.text.trim() ? object.text.trim().slice(0, 60) : object.annotationLabel ?? 'Object',
    kind: object.annotationKind ?? '',
  })).reverse())
}

function save() {
  if (!canvas || restoring) return
  const active = canvas.getActiveObject()
  // Fabric's selection applies a temporary group transform to its objects.
  // Serialize after releasing that transform, then restore the selection.
  if (active instanceof ActiveSelection) {
    const objects = selected()
    canvas.discardActiveObject()
    emit('change', snapshot(canvas))
    canvas.setActiveObject(new ActiveSelection(objects, { canvas }))
  } else emit('change', snapshot(canvas))
  properties()
  layers()
}

function configure() {
  if (!canvas) return
  const draw = props.mode === 'Draw'
  const select = props.mode === 'Select'
  canvas.isDrawingMode = draw
  canvas.selection = select
  canvas.skipTargetFind = !select && props.mode !== 'Eraser'
  canvas.defaultCursor = props.mode === 'Hand' ? 'grab' : select ? 'default' : 'crosshair'
  if (!select) canvas.discardActiveObject()
  canvas.requestRenderAll()
}

function resize() {
  if (!canvas) return
  const { width, height } = pageSize.value
  canvas.setDimensions({ width, height })
  canvas.setViewportTransform([props.scale, 0, 0, props.scale, 0, 0])
  canvas.requestRenderAll()
}

function paint(immediate = false) {
  if (renderTimer) clearTimeout(renderTimer)
  rendering?.cancel()
  const render = () => {
    if (!background.value || !mounted) return
    drawing.value = true
    const task = renderPage(props.page, background.value, props.scale, window.devicePixelRatio || 1)
    rendering = task
    void task.promise.then(() => { if (rendering === task) zoomPainted = true }).catch(error => {
      if (mounted && error?.name !== 'RenderingCancelledException') emit('error', 'This page could not be rendered.')
    }).finally(() => { if (rendering === task) { rendering = undefined; drawing.value = false } })
  }
  if (immediate || !zoomPainted) render()
  else renderTimer = setTimeout(render, 90)
}

async function restore() {
  if (!canvas) return
  restoring?.abort()
  const controller = new AbortController()
  restoring = controller
  canvas.discardActiveObject()
  try {
    await canvas.loadFromJSON(props.state ?? { objects: [] }, undefined, { signal: controller.signal })
    if (!controller.signal.aborted) { configure(); properties(); layers() }
  } catch {
    if (!controller.signal.aborted) emit('error', 'The page annotations could not be restored.')
  } finally { if (restoring === controller) restoring = undefined }
}

function add(object: FabricObject, kind: string, x: number, y: number, label = kind, edit = false) {
  if (!canvas) return
  object.set({ left: x, top: y, originX: 'left', originY: 'top', cornerColor: '#df4439', borderColor: '#df4439', cornerStrokeColor: '#fff', cornerSize: 10, touchCornerSize: 25, transparentCorners: false })
  identify(object, kind, label)
  canvas.add(object)
  canvas.setActiveObject(object)
  emit('mode', 'Select')
  canvas.requestRenderAll()
  save()
  if (edit && object instanceof IText) { object.enterEditing(); object.selectAll(); canvas.requestRenderAll() }
}

function shape(mode: Mode, x: number, y: number) {
  const red = '#c93832'
  const ink = '#252939'
  switch (mode) {
    case 'Text': return add(new Textbox('Type here', { fontSize: 22, width: 175, fill: ink, fontFamily: 'Arial' }), 'Text', x, y, 'Text', true)
    case 'Visual replacement': return add(new Textbox('Replacement text', { fontSize: 18, width: 175, fill: ink, backgroundColor: '#ffffff', fontFamily: 'Arial' }), 'Visual replacement', x, y, 'Visual replacement', true)
    case 'Rectangle': return add(new Rect({ width: 115, height: 65, fill: '#faeee9', stroke: red, strokeWidth: 2 }), mode, x, y)
    case 'Circle': return add(new Circle({ radius: 36, fill: '#faeee9', stroke: red, strokeWidth: 2 }), mode, x, y)
    case 'Line': return add(new Line([0, 0, 115, 0], { stroke: red, strokeWidth: 3 }), mode, x, y)
    case 'Arrow': return add(new Path('M 0 10 L 102 10 M 91 0 L 102 10 L 91 20', { fill: '', stroke: red, strokeWidth: 3, strokeLineJoin: 'round' }), mode, x, y)
    case 'Highlight': return add(new Rect({ width: 125, height: 20, fill: '#ffd347', opacity: .4, strokeWidth: 0 }), mode, x, y)
    case 'Underline': return add(new Line([0, 0, 100, 0], { stroke: '#2065c0', strokeWidth: 2 }), mode, x, y)
    case 'Strike through': return add(new Line([0, 0, 100, 0], { stroke: red, strokeWidth: 2 }), mode, x, y)
    case 'Stamp': return add(new IText('APPROVED', { fontSize: 27, fontWeight: 'bold', fill: red, fontFamily: 'Arial', backgroundColor: '#faeee9', angle: -10 }), mode, x, y, mode, true)
    case 'Comment': return add(new Textbox('Write a note', { fontSize: 16, width: 150, fontFamily: 'Arial', fill: '#442e02', backgroundColor: '#fff0bb' }), mode, x, y, mode, true)
    case 'Checkmark': return add(new Path('M 1 14 L 12 26 L 34 1', { fill: '', stroke: '#167757', strokeWidth: 4, strokeLineCap: 'round', strokeLineJoin: 'round' }), mode, x, y)
    case 'Cross': return add(new Path('M 1 1 L 25 25 M 25 1 L 1 25', { fill: '', stroke: red, strokeWidth: 4, strokeLineCap: 'round' }), mode, x, y)
  }
}

function placeAt(x: number, y: number) {
  if (props.mode === 'Image' && armedImage) {
    add(armedImage, 'Image', x, y)
    armedImage = undefined
  } else shape(props.mode, x, y)
}

function placeWithKeyboard() {
  if (props.disabled || restoring) return
  const viewport = props.page.getViewport({ scale: 1 })
  placeAt(viewport.width / 4, viewport.height / 4)
}

function modify(key: keyof Properties, value: string | number | boolean) {
  const object = canvas?.getActiveObject()
  if (!object || object instanceof ActiveSelection) return
  const { group, mark, caption } = signatureParts(object)
  const text = mark instanceof IText ? mark : caption
  if (key === 'href') {
    const uri = safeLink(String(value))
    if (value && !uri) { emit('error', 'Enter a full http, https, or mailto link.'); return }
    object.set('href', uri)
  } else if (key === 'x') object.set('left', Number(value))
  else if (key === 'y') object.set('top', Number(value))
  else if (key === 'width') {
    if (Number(value) > 0) object.set('scaleX', object.scaleX * Number(value) / Math.max(1, object.getScaledWidth()))
  } else if (key === 'height') {
    if (Number(value) > 0) object.set('scaleY', object.scaleY * Number(value) / Math.max(1, object.getScaledHeight()))
  } else if (key === 'opacity' || key === 'angle') object.set(key, value)
  else {
    const target = text ?? object
    if (key === 'color') target.set(object instanceof Line || object instanceof Path ? 'stroke' : 'fill', String(value))
    else if (key === 'background') target.set('backgroundColor', String(value))
    else if (key === 'details') caption?.set('text', String(value))
    else target.set(key, value)
    if (mark instanceof IText && caption) {
      caption.set({ top: mark.top + mark.getScaledHeight() + 6, width: Math.max(145, mark.getScaledWidth()) })
    }
    group?.triggerLayout()
  }
  object.setCoords()
  canvas?.requestRenderAll()
  save()
}

function remove() {
  if (!canvas) return
  const objects = selected()
  canvas.discardActiveObject()
  canvas.remove(...objects)
  canvas.requestRenderAll()
  save()
}

function order(front: boolean) {
  if (!canvas) return
  for (const object of (front ? selected() : selected().reverse())) {
    if (front) canvas.bringObjectToFront(object)
    else canvas.sendObjectToBack(object)
  }
  canvas.requestRenderAll()
  save()
}

async function cloneSelection(useClipboard: boolean) {
  if (!canvas) return
  const current = canvas
  const objects = useClipboard ? props.clipboard : selected()
  if (!objects.length) return
  const active = current.getActiveObject()
  if (!useClipboard && active instanceof ActiveSelection) current.discardActiveObject()
  const duplicates = await Promise.all(objects.map(object => object.clone()))
  if (current !== canvas || !mounted) return
  current.discardActiveObject()
  for (const duplicate of duplicates) {
    duplicate.set({ left: duplicate.left + 12, top: duplicate.top + 12, annotationId: crypto.randomUUID() }).setCoords()
    current.add(duplicate)
  }
  const first = duplicates[0]
  if (first) current.setActiveObject(duplicates.length === 1 ? first : new ActiveSelection(duplicates, { canvas: current }))
  current.requestRenderAll()
  save()
}

async function copySelection() {
  const current = canvas
  const objects = selected()
  if (!current || !objects.length) return
  const active = current.getActiveObject()
  if (active instanceof ActiveSelection) current.discardActiveObject()
  const pending = objects.map(object => object.clone())
  if (active instanceof ActiveSelection) current.setActiveObject(new ActiveSelection(objects, { canvas: current }))
  const copied = await Promise.all(pending)
  if (mounted) emit('copy', copied)
}

function selectLayer(id: string) {
  const object = allObjects().find(item => item.annotationId === id)
  if (!canvas || !object) return
  canvas.discardActiveObject()
  canvas.setActiveObject(object)
  canvas.requestRenderAll()
  emit('mode', 'Select')
}

async function insertImage(url: string, kind = 'Image', place = false, details = '') {
  const id = ++imageSequence
  const object = await FabricImage.fromURL(url)
  if (!mounted || id !== imageSequence) return
  const page = props.page.getViewport({ scale: 1 })
  object.scale(Math.min(1, Math.min(230, page.width * .45) / object.width, Math.min(160, page.height * .35) / object.height))
  if (place) {
    armedImage = object
    emit('mode', 'Image')
  } else add(withDetails(object, details), kind, Math.max(0, (page.width - object.getScaledWidth()) / 2), Math.max(0, (page.height - object.getScaledHeight()) / 2))
}

function withDetails(object: FabricObject, details: string) {
  if (!details) return object
  object.set({ left: 0, top: 0, originX: 'left', originY: 'top' })
  const caption = new Textbox(details, { left: 0, top: object.getScaledHeight() + 6, originX: 'left', originY: 'top', width: Math.max(145, object.getScaledWidth()), fontFamily: 'Arial', fontSize: 12, fill: '#172444' })
  return new Group([object, caption])
}

function insertSignature(text: string, details = '') {
  const page = props.page.getViewport({ scale: 1 })
  const signature = new IText(text, { fontStyle: 'italic', fontFamily: 'Georgia', fontSize: 34, fill: '#172444' })
  signature.scale(Math.min(1, page.width * .62 / signature.width))
  add(withDetails(signature, details), 'Signature', page.width / 4, page.height / 2)
}

function key(event: KeyboardEvent) {
  if (!canvas || props.disabled || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], dialog'))) return
  if (event.key === 'Escape') {
    canvas.discardActiveObject()
    canvas.requestRenderAll()
    emit('mode', 'Select')
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && props.clipboard.length) {
    event.preventDefault()
    void cloneSelection(true)
    return
  }
  const object = canvas.getActiveObject()
  if (!object || object instanceof IText && object.isEditing) return
  if (event.ctrlKey || event.metaKey) {
    switch (event.key.toLowerCase()) {
      case 'c': event.preventDefault(); void copySelection(); break
      case 'd': event.preventDefault(); void cloneSelection(false); break
    }
  } else if (['Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault()
    if (event.key === 'Delete' || event.key === 'Backspace') remove()
    else {
      const step = event.shiftKey ? 10 : 1
      object.set({
        left: object.left + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0),
        top: object.top + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0),
      }).setCoords()
      canvas.requestRenderAll()
      save()
    }
  }
}

function pointerXY(event: TPointerEvent) {
  if ('touches' in event) return event.touches[0] ?? event.changedTouches[0]
  return event
}

function downTouch(event: PointerEvent) {
  if (event.pointerType !== 'touch') return
  touches.set(event.pointerId, event)
  const [first, second] = [...touches.values()]
  if (first && second) {
    pinch = { distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY), scale: props.scale }
    event.stopImmediatePropagation()
  }
}
function moveTouch(event: PointerEvent) {
  if (!touches.has(event.pointerId)) return
  touches.set(event.pointerId, event)
  const [first, second] = [...touches.values()]
  if (!pinch || !first || !second || !pinch.distance) return
  event.preventDefault()
  event.stopImmediatePropagation()
  emit('zoom', pinch.scale * Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY) / pinch.distance)
}
function endTouch(event: PointerEvent) {
  touches.delete(event.pointerId)
  if (touches.size === 0) pinch = undefined
}

onMounted(() => {
  if (!foreground.value) return
  mounted = true
  canvas = new Canvas(foreground.value, {
    preserveObjectStacking: true, selectionColor: '#e9544822', selectionBorderColor: '#df4439',
    enablePointerEvents: true, allowTouchScrolling: false,
  })
  brush = new PencilBrush(canvas)
  brush.color = '#c93832'
  brush.width = 3
  canvas.freeDrawingBrush = brush
  canvas.on('mouse:down', ({ e, scenePoint, target }) => {
    if (pinch || restoring || !canvas) return
    const { x, y } = scenePoint
    if (props.mode === 'Hand') {
      const area = props.scrollArea
      const point = pointerXY(e)
      if (area && point) pan = { x: point.clientX, y: point.clientY, sx: area.scrollLeft, sy: area.scrollTop }
    } else if (props.mode === 'Eraser' && target?.annotationKind === 'Draw') {
      canvas.remove(target)
      save()
    } else placeAt(x, y)
  })
  canvas.on('mouse:move', ({ e }) => {
    const point = pointerXY(e), area = props.scrollArea
    if (pan && point && area) { area.scrollLeft = pan.sx - (point.clientX - pan.x); area.scrollTop = pan.sy - (point.clientY - pan.y) }
  })
  canvas.on('mouse:up', () => { pan = undefined; guides.value = { x: false, y: false } })
  canvas.on('path:created', ({ path }) => { identify(path, 'Draw', 'Freehand drawing'); save() })
  canvas.on('selection:created', properties)
  canvas.on('selection:updated', properties)
  canvas.on('selection:cleared', properties)
  canvas.on('object:modified', save)
  canvas.on('text:editing:entered', ({ target }) => { editingText = { target, initial: target.text } })
  canvas.on('text:editing:exited', () => {
    clearTimeout(propertiesTimer)
    // Fabric sends object:modified after this event if the text has changed.
    if (!hasTextChanges()) properties()
    editingText = undefined
  })
  canvas.on('text:changed', () => {
    clearTimeout(propertiesTimer)
    propertiesTimer = setTimeout(properties, 120)
  })
  canvas.on('object:moving', ({ target }) => {
    if (props.snap) {
      const width = pageSize.value.width / props.scale
      const height = pageSize.value.height / props.scale
      target.setCoords()
      const bounds = target.getBoundingRect()
      const dx = width / 2 - (bounds.left + bounds.width / 2)
      const dy = height / 2 - (bounds.top + bounds.height / 2)
      const hit = { x: Math.abs(dx * props.scale) < 6, y: Math.abs(dy * props.scale) < 6 }
      target.set({
        left: hit.x ? target.left + dx : Math.round(target.left / 8) * 8,
        top: hit.y ? target.top + dy : Math.round(target.top / 8) * 8,
      })
      if (guides.value.x !== hit.x || guides.value.y !== hit.y) guides.value = hit
    }
    properties()
  })
  const upper = canvas.upperCanvasEl
  upper.addEventListener('pointerdown', downTouch, { capture: true })
  window.addEventListener('pointermove', moveTouch, { capture: true, passive: false })
  window.addEventListener('pointerup', endTouch, true)
  window.addEventListener('pointercancel', endTouch, true)
  window.addEventListener('keydown', key)
  resize()
  void restore()
  paint(true)
})

watch(() => props.scale, () => { resize(); paint() })
watch(() => props.revision, () => { void restore() })
watch(() => props.mode, configure)
onBeforeUnmount(() => {
  mounted = false
  clearTimeout(propertiesTimer)
  if (renderTimer) clearTimeout(renderTimer)
  rendering?.cancel()
  restoring?.abort()
  canvas?.upperCanvasEl.removeEventListener('pointerdown', downTouch, true)
  window.removeEventListener('pointermove', moveTouch, true)
  window.removeEventListener('pointerup', endTouch, true)
  window.removeEventListener('pointercancel', endTouch, true)
  window.removeEventListener('keydown', key)
  void canvas?.dispose()
  canvas = undefined
})

function flush() {
  const current = canvas?.getActiveObject()
  if (current instanceof IText && current.isEditing) current.exitEditing()
  else save()
}
defineExpose({ modify, remove, order, duplicate: () => cloneSelection(false), selectLayer, insertImage, insertSignature, flush, hasTextChanges, ownsTextInput })
</script>

<template>
  <div class="pdf-sheet" :style="{ width: pageSize.width + 'px', height: pageSize.height + 'px' }">
    <canvas ref="background" class="pdf-background" :aria-label="'PDF page ' + page.pageNumber" role="img" />
    <div class="pdf-foreground" tabindex="0" role="group" aria-label="Page annotation canvas. Press Enter to place the selected tool." @keydown.enter.self.prevent="placeWithKeyboard"><canvas ref="foreground" /></div>
    <span v-if="guides.x" class="alignment-guide guide-x" aria-hidden="true"></span>
    <span v-if="guides.y" class="alignment-guide guide-y" aria-hidden="true"></span>
    <span v-if="drawing && !zoomPainted" class="sheet-loading" role="status">Rendering page…</span>
  </div>
</template>
