<script setup lang="ts">
import { ArrowDownToLine, ArrowUpToLine, Copy, MousePointer2, Trash2, X } from '@lucide/vue'
import type { Properties } from '~/types/editor'
defineProps<{ selection: Properties | null }>()
const emit = defineEmits<{ change: [key: keyof Properties, value: string | number | boolean]; order: [front: boolean]; duplicate: []; remove: []; close: [] }>()
const dimensions = [{ key: 'x', label: 'X' }, { key: 'y', label: 'Y' }, { key: 'width', label: 'Width' }, { key: 'height', label: 'Height' }, { key: 'angle', label: 'Rotation' }] as const
const value = (event: Event) => (event.target as HTMLInputElement).value
</script>

<template>
  <aside class="editor-panel properties-panel" aria-label="Element properties">
    <div class="panel-heading"><h2>Properties</h2><button class="icon-btn panel-close" type="button" aria-label="Close properties" @click="emit('close')"><X :size="16" /></button></div>
    <div v-if="!selection" class="panel-empty"><MousePointer2 :size="24" /><p>Select an element on the page to edit its properties.</p></div>
    <div v-else class="property-body">
      <p class="property-kind">{{ selection.label }}</p>
      <template v-if="selection.kind !== 'selection'">
        <template v-if="selection.text !== undefined">
          <label class="field">{{ selection.textLabel || 'Text' }}<textarea :value="selection.text" rows="3" @change="emit('change', 'text', value($event))"></textarea></label>
          <label v-if="selection.details !== undefined" class="field">Signature details<textarea :value="selection.details" rows="2" @change="emit('change', 'details', value($event))"></textarea></label>
          <div class="field-pair">
            <label class="field">Typeface<select :value="selection.fontFamily" @change="emit('change', 'fontFamily', value($event))"><option>Arial</option><option>Georgia</option><option>Courier New</option><option>Times New Roman</option></select></label>
            <label class="field">Font size<input type="number" min="1" max="300" :value="selection.fontSize" @change="emit('change', 'fontSize', Math.min(300, Math.max(1, Number(value($event)))))"></label>
          </div>
          <div class="field-pair">
            <label class="field">Align<select :value="selection.textAlign" @change="emit('change', 'textAlign', value($event))"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="justify">Justify</option></select></label>
            <label class="field">Line height<input type="number" min=".5" max="5" step=".1" :value="selection.lineHeight" @change="emit('change', 'lineHeight', Math.min(5, Math.max(.5, Number(value($event)))))"></label>
          </div>
          <label class="field">Letter spacing<input type="number" min="-200" max="1000" step="10" :value="selection.charSpacing" @change="emit('change', 'charSpacing', Math.min(1000, Math.max(-200, Number(value($event)))))"></label>
          <div class="property-actions">
            <button class="icon-btn format-bold" type="button" aria-label="Bold" :aria-pressed="selection.fontWeight === 'bold'" @click="emit('change', 'fontWeight', selection.fontWeight === 'bold' ? 'normal' : 'bold')">B</button>
            <button class="icon-btn format-italic" type="button" aria-label="Italic" :aria-pressed="selection.fontStyle === 'italic'" @click="emit('change', 'fontStyle', selection.fontStyle === 'italic' ? 'normal' : 'italic')">I</button>
            <button class="icon-btn format-underline" type="button" aria-label="Underline" :aria-pressed="selection.underline" @click="emit('change', 'underline', !selection.underline)">U</button>
          </div>
          <label class="field">Link<input type="url" placeholder="https://…" :value="selection.href" @change="emit('change', 'href', value($event))"></label>
        </template>
        <div class="field-pair">
          <label v-if="selection.kind !== 'Image' && (selection.kind !== 'Signature' || selection.text !== undefined)" class="field">Color<input type="color" :value="selection.color" @change="emit('change', 'color', value($event))"></label>
          <label v-if="selection.text !== undefined" class="field">Background<input type="color" :value="selection.background || '#ffffff'" @change="emit('change', 'background', value($event))"></label>
        </div>
        <button v-if="selection.background" class="text-link property-clear" type="button" @click="emit('change', 'background', '')">Clear background</button>
        <div class="field-pair">
          <label v-for="item in dimensions" :key="item.key" class="field">{{ item.label }}<input type="number" step=".5" :min="item.key === 'width' || item.key === 'height' ? 1 : undefined" :value="selection[item.key]" @change="emit('change', item.key, Number(value($event)))"></label>
          <label class="field">Opacity %<input type="number" min="0" max="100" :value="Math.round(selection.opacity * 100)" @change="emit('change', 'opacity', Math.min(100, Math.max(0, Number(value($event)))) / 100)"></label>
        </div>
      </template>
      <div class="property-actions">
        <button class="icon-btn" type="button" title="Bring to front" aria-label="Bring to front" @click="emit('order', true)"><ArrowUpToLine :size="17" /></button>
        <button class="icon-btn" type="button" title="Send to back" aria-label="Send to back" @click="emit('order', false)"><ArrowDownToLine :size="17" /></button>
        <button class="icon-btn" type="button" title="Duplicate" aria-label="Duplicate selection" @click="emit('duplicate')"><Copy :size="17" /></button>
        <button class="icon-btn danger-icon" type="button" title="Delete" aria-label="Delete selection" @click="emit('remove')"><Trash2 :size="17" /></button>
      </div>
    </div>
  </aside>
</template>
