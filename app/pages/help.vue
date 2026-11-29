<script setup lang="ts">
usePageMeta('Help', 'Get help with PDFStudio, keyboard shortcuts, and opening or exporting PDFs.', '/help')
</script>

<template>
  <article class="wrap prose-page">
    <h1>Help</h1>
    <h2>Open and export a PDF</h2>
    <p>Choose a file or drag one into the editor. Select a tool, then work on the page. Use Export PDF to save a new copy. Export before leaving the editor to keep your work.</p>
    <h2>Editor shortcuts</h2>
    <dl class="shortcut-list">
      <dt>Ctrl / Cmd + Z</dt><dd>Undo</dd>
      <dt>Ctrl / Cmd + Shift + Z</dt><dd>Redo</dd>
      <dt>Ctrl / Cmd + D</dt><dd>Duplicate selected objects</dd>
      <dt>Ctrl / Cmd + C / V</dt><dd>Copy or paste selected objects</dd>
      <dt>Delete</dt><dd>Delete selected objects</dd>
      <dt>Arrow keys</dt><dd>Move selected objects. Hold Shift for a larger step.</dd>
      <dt>Escape</dt><dd>Deselect or close a dialog</dd>
    </dl>
    <h2>Files that need special handling</h2>
    <p>Use an unlocked copy of password-protected files. For scanned pages, choose OCR PDF to read text from images. Only supported AcroForm fields appear in the form tool.</p>
    <p><NuxtLink class="text-link" to="/#tools">Explore PDF tools</NuxtLink></p>
  </article>
</template>
