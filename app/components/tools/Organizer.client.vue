<script setup lang="ts">
import { ArrowDown, ArrowUp, CheckSquare2, Copy, GripVertical, Plus, RotateCw, Trash2 } from '@lucide/vue'
import type { PDFDocumentLoadingTask } from 'pdfjs-dist'
import { openPDF, type PDFDocumentProxy } from '~/services/pdf/render'
import type { PageRow } from '~/types/pdf'

const props = defineProps<{ files: File[]; disabled: boolean }>()
const emit = defineEmits<{
  rows: [rows: PageRow[]]; rejected: [files: { file: File; message: string }[]]; loading: [value: boolean]
}>()
const config = useRuntimeConfig()
type Item = { id: number; file: File | null; page: number; rotation: number }
const entries = shallowRef<Item[]>([])
const docs = shallowRef(new Map<File, PDFDocumentProxy>())
const selected = shallowRef(new Set<number>())
const activeDrag = ref<number>()
const cache = new Map<File, PDFDocumentLoadingTask>()
let generation = 0
let nextId = 0

function update(items: Item[], files = props.files) {
  entries.value = items
  emit('rows', items.map(item => ({ source: item.file ? files.indexOf(item.file) : -1, page: item.page, rotation: item.rotation })))
}
watch(() => props.files, async files => {
  const ticket = ++generation
  const remaining = entries.value.filter(item => item.file === null || files.includes(item.file))
  update(remaining)
  const newItems: Item[] = []
  const nextDocs = new Map<File, PDFDocumentProxy>()
  const rejected: { file: File; message: string }[] = []
  for (const [file, task] of cache) {
    if (files.includes(file)) continue
    cache.delete(file)
    void task.destroy().catch(() => {})
  }
  emit('loading', true)
  try {
    for (const file of files) {
      let task = cache.get(file)
      try {
        if (!task) {
          const data = await readPdf(file)
          if (ticket !== generation) return
          task = openPDF(data, config.app.baseURL)
          cache.set(file, task)
        }
        const doc = await task.promise
        if (ticket !== generation) return
        if (!doc.numPages) throw new Error('This PDF contains no pages.')
        nextDocs.set(file, doc)
        if (!docs.value.has(file)) for (let page = 0; page < doc.numPages; page++) newItems.push({ id: ++nextId, file, page, rotation: 0 })
      } catch (error) {
        if (ticket !== generation) return
        cache.delete(file)
        if (task) void task.destroy().catch(() => {})
        rejected.push({ file, message: errorMessage(error) })
      }
    }
    docs.value = nextDocs
    const accepted = [...nextDocs.keys()]
    update([...remaining.filter(item => !item.file || nextDocs.has(item.file)), ...newItems], accepted)
    selected.value = new Set([...selected.value].filter(id => entries.value.some(item => item.id === id)))
    if (rejected.length) emit('rejected', rejected)
  } finally { if (ticket === generation) emit('loading', false) }
}, { immediate: true })
function toggle(id: number) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}
function move(from: number, to: number) { update(moveItem(entries.value, from, to)) }
function drop(to: number) {
  if (props.disabled) return
  if (activeDrag.value !== undefined) move(activeDrag.value, to)
  activeDrag.value = undefined
}
function rotate(ids: Set<number>) { update(entries.value.map(item => ids.has(item.id) ? { ...item, rotation: normalizeRotation(item.rotation + 90) } : item)) }
function duplicate(ids: Set<number>) { update(entries.value.flatMap(item => ids.has(item.id) ? [item, { ...item, id: ++nextId }] : [item])) }
function remove(ids: Set<number>) {
  update(entries.value.filter(item => !ids.has(item.id)))
  selected.value = new Set([...selected.value].filter(id => !ids.has(id)))
}
function addBlank() { update([...entries.value, { id: ++nextId, file: null, page: 0, rotation: 0 }]) }
onBeforeUnmount(() => {
  generation++
  for (const task of cache.values()) void task.destroy().catch(() => {})
  cache.clear()
})
</script>

<template>
  <div v-if="files.length || entries.length" class="organizer">
    <div class="organizer-actions">
      <button class="btn btn-outline btn-sm" type="button" :disabled="!entries.length || disabled" @click="selected = selected.size === entries.length ? new Set() : new Set(entries.map(item => item.id))"><CheckSquare2 :size="16" />{{ selected.size === entries.length && entries.length ? 'Deselect all' : 'Select all' }}</button>
      <button class="btn btn-outline btn-sm" type="button" :disabled="disabled" @click="addBlank"><Plus :size="16" /> Blank page</button>
      <button class="btn btn-outline btn-sm" type="button" :disabled="entries.length < 2 || disabled" @click="update(entries.slice().reverse())">Reverse order</button>
      <button class="btn btn-outline btn-sm" type="button" :disabled="!selected.size || disabled" @click="rotate(selected)"><RotateCw :size="16" /> Rotate selected</button>
      <button class="btn btn-outline btn-sm" type="button" :disabled="!selected.size || disabled" @click="duplicate(selected)"><Copy :size="16" /> Duplicate selected</button>
      <button class="btn btn-outline btn-sm" type="button" :disabled="!selected.size || disabled" @click="remove(selected)"><Trash2 :size="16" /> Remove selected</button>
    </div>
    <p v-if="entries.length" class="organizer-count" role="status">{{ entries.length }} pages · {{ selected.size }} selected</p>
    <ol class="organizer-grid">
      <li v-for="(item, index) in entries" :key="item.id" :draggable="!disabled" :class="{ 'is-selected': selected.has(item.id) }"
        @dragstart="activeDrag = index; $event.dataTransfer?.setData('text/plain', String(index))" @dragend="activeDrag = undefined" @dragover.prevent @drop.stop.prevent="drop(index)">
        <div class="organizer-item-top"><GripVertical :size="15" /><label><input type="checkbox" :checked="selected.has(item.id)" :disabled="disabled" :aria-label="'Select page ' + (index + 1)" @change="toggle(item.id)"></label></div>
        <EditorThumbnail v-if="item.file && docs.get(item.file)" :document="docs.get(item.file)!" :page="item.page + 1" :rotation="item.rotation" />
        <span v-else class="blank-thumb" aria-hidden="true"></span>
        <p>Page {{ index + 1 }}</p>
        <small :title="item.file?.name">{{ item.file ? 'Source page ' + (item.page + 1) : 'Blank' }}</small>
        <div class="organizer-item-actions">
          <button type="button" class="icon-btn" :aria-label="'Move page ' + (index + 1) + ' earlier'" :disabled="index === 0 || disabled" @click="move(index, index - 1)"><ArrowUp :size="15" /></button>
          <button type="button" class="icon-btn" :aria-label="'Move page ' + (index + 1) + ' later'" :disabled="index === entries.length - 1 || disabled" @click="move(index, index + 1)"><ArrowDown :size="15" /></button>
          <button type="button" class="icon-btn" :aria-label="'Rotate page ' + (index + 1)" :disabled="disabled" @click="rotate(new Set([item.id]))"><RotateCw :size="15" /></button>
          <button type="button" class="icon-btn danger-icon" :aria-label="'Remove page ' + (index + 1)" :disabled="disabled" @click="remove(new Set([item.id]))"><Trash2 :size="15" /></button>
        </div>
      </li>
    </ol>
  </div>
</template>
