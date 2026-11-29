<script setup lang="ts">
import { pageSizes } from '~/utils/pages'
const model = defineModel<{ width: number; height: number }>({ required: true })
const preset = ref<keyof typeof pageSizes | 'Custom'>('A4')
const orientation = ref<'portrait' | 'landscape'>('portrait')
function choose() {
  if (preset.value === 'Custom') return
  const [width, height] = pageSizes[preset.value]
  model.value = orientation.value === 'portrait' ? { width, height } : { width: height, height: width }
}
function flip() {
  if (preset.value === 'Custom') model.value = { width: model.value.height, height: model.value.width }
  else choose()
}
</script>

<template>
  <div class="field-pair">
    <label class="field">Page size<select v-model="preset" @change="choose"><option>A4</option><option>A3</option><option>Letter</option><option>Custom</option></select></label>
    <label class="field">Orientation<select v-model="orientation" @change="flip"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
    <label v-if="preset === 'Custom'" class="field">Width (pt)<input v-model.number="model.width" type="number" min="36" max="14400" step=".1" required></label>
    <label v-if="preset === 'Custom'" class="field">Height (pt)<input v-model.number="model.height" type="number" min="36" max="14400" step=".1" required></label>
  </div>
</template>
