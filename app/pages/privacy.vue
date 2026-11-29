<script setup lang="ts">
import { ShieldCheck, Trash2 } from '@lucide/vue'
usePageMeta('Privacy', 'Learn how PDFStudio keeps files and document processing in your browser.', '/privacy')
const { clear } = usePreferences()
const status = ref('')
function reset() {
  try { clear(); status.value = 'Local preferences cleared.' }
  catch { status.value = 'Your browser blocked access to site preferences.' }
}
</script>

<template>
  <article class="wrap prose-page">
    <span class="privacy-tag"><ShieldCheck :size="15" /> Local processing</span>
    <h1>Your files stay with you</h1>
    <p>When you choose a document, PDFStudio reads it directly from your browser and processes it on your device. PDFStudio does not upload files, filenames, text, or signatures.</p>
    <h2>What your browser stores</h2>
    <p>Your theme and recent tool IDs can be saved in browser storage. Open documents and signatures stay in the current editor session. Downloaded files are saved wherever your browser puts downloads.</p>
    <h2>Connections</h2>
    <p>Your browser downloads PDFStudio code, rendering assets, and any OCR language you select from this website. There are no analytics or third-party tracking scripts.</p>
    <button type="button" class="btn btn-outline" @click="reset"><Trash2 :size="17" /> Clear local preferences</button>
    <p role="status">{{ status }}</p>
  </article>
</template>
