import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerURL
export type { PDFDocumentProxy, PDFPageProxy }

export function openPDF(bytes: Uint8Array, base: string, stopAtErrors = false) {
  const assets = base + 'pdf-assets/'
  return getDocument({
    data: bytes,
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/',
    iccUrl: assets + 'iccs/',
    enableXfa: false,
    // Downsample large embedded images instead of skipping them entirely.
    canvasMaxAreaInBytes: 32_000_000,
    stopAtErrors,
  })
}

export function renderPage(page: PDFPageProxy, canvas: HTMLCanvasElement, scale: number, quality = 1, pixelBudget = 9_000_000) {
  const viewport = page.getViewport({ scale })
  const ratio = Math.min(quality, Math.sqrt(pixelBudget / (viewport.width * viewport.height)), 8192 / Math.max(viewport.width, viewport.height))
  canvas.width = Math.max(1, Math.floor(viewport.width * ratio))
  canvas.height = Math.max(1, Math.floor(viewport.height * ratio))
  return page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0], background: '#fff' })
}

export async function pageText(page: PDFPageProxy) {
  const result = await page.getTextContent()
  return result.items.flatMap(item => 'str' in item ? [item.str + (item.hasEOL ? '\n' : ' ')] : []).join('').replace(/ +\n/g, '\n').trim()
}

export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === type) resolve(blob)
    else reject(new Error('This browser cannot create the requested image format.'))
  }, type, quality))
}

export async function rasterImage(file: File, quality = 0.92, mime = 'image/png') {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  const webp = bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 &&
    bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80
  if (!png && !jpeg && !webp) throw new Error('Choose a JPG, PNG, or WebP image.')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(1, Math.sqrt(12_000_000 / (bitmap.width * bitmap.height)), 8192 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not create an image canvas.')
    if (mime === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height) }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await canvasBlob(canvas, mime, quality)
  } finally { bitmap.close(); canvas.width = canvas.height = 0 }
}
