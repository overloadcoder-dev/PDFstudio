import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { SizeOptions } from '../types/pdf'

export type CanvasState = { objects: Record<string, unknown>[] }
type Edits = { pages: Record<number, CanvasState>; appended: readonly SizeOptions[] }
type Change = { page: number; before: Edits; after: Edits }
export const useEditorStore = defineStore('editor', () => {
  const edits = shallowRef<Edits>({ pages: {}, appended: [] })
  const saved = shallowRef(edits.value)
  const pages = computed(() => edits.value.pages)
  const appended = computed(() => edits.value.appended)
  const undoStack = shallowRef<Change[]>([])
  const redoStack = shallowRef<Change[]>([])
  const version = ref(0)
  const dirty = computed(() => edits.value !== saved.value)
  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  function record(page: number, after: Edits) {
    undoStack.value = [...undoStack.value.slice(-79), { page, before: edits.value, after }]
    redoStack.value = []
    edits.value = after
  }
  function commit(page: number, after: CanvasState) {
    const before = pages.value[page]
    if (JSON.stringify(before?.objects ?? []) === JSON.stringify(after.objects)) return
    const next = { ...pages.value }
    if (after.objects.length) next[page] = after
    else delete next[page]
    record(page, { pages: next, appended: appended.value })
  }
  function append(page: number, size: SizeOptions) {
    record(page, { pages: pages.value, appended: [...appended.value, size] })
  }
  function historyTarget(redo: boolean) {
    const change = (redo ? redoStack.value : undoStack.value).at(-1)
    if (!change) return
    return { page: change.page, appended: (redo ? change.after : change.before).appended }
  }
  function undo() {
    const change = undoStack.value.at(-1)
    if (!change) return
    undoStack.value = undoStack.value.slice(0, -1)
    redoStack.value = [...redoStack.value, change]
    edits.value = change.before
    version.value++
    return change.page
  }
  function redo() {
    const change = redoStack.value.at(-1)
    if (!change) return
    redoStack.value = redoStack.value.slice(0, -1)
    undoStack.value = [...undoStack.value, change]
    edits.value = change.after
    version.value++
    return change.page
  }
  function reset() {
    edits.value = { pages: {}, appended: [] }
    undoStack.value = []
    redoStack.value = []
    markSaved()
    version.value++
  }
  function markSaved(snapshot = edits.value) { saved.value = snapshot }
  return { edits, pages, appended, version, dirty, canUndo, canRedo, commit, append, historyTarget, undo, redo, reset, markSaved }
})
