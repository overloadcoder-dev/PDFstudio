import type { Binary, ImagePage, Metadata, PageRow, PdfRequest } from '../../types/pdf'
import type { Language } from '../ocr/local'
import { readPdf, outputName } from '../../utils/files'
import { pageSelection } from '../../utils/pages'
import { pdfJob } from './client'

export type Settings = {
  range: string; angle: number; margins: [number, number, number, number]; size: { width: number; height: number }
  text: string; opacity: number; header: string; footer: string; start: number; margin: number; perPage: number
  align: string; quality: number; preserve: boolean; dpi: number; formValues: Record<string, string | boolean>
  flatten: boolean; clear: boolean; metadata: Metadata; removePacket: boolean; language: Language; rows: PageRow[]
}
export type Result = { name: string; blob: Blob; text?: string; original?: number; report?: string }
type Task = { id: string; files: File[]; settings: Settings; signal: AbortSignal; base: string; report: (label: string) => void }

const imagePattern = /^pdf-to-(jpg|png|webp)$/
const pdfBlob = (buffer: Binary) => new Blob([buffer], { type: 'application/pdf' })
const txtBlob = (text: string) => new Blob([text], { type: 'text/plain;charset=utf-8' })
async function bytes(file: File) { return (await readPdf(file)).buffer as Binary }
function isPdf(file: File) { return /\.pdf$/i.test(file.name) || file.type === 'application/pdf' }

async function packed(files: Record<string, Uint8Array>, signal: AbortSignal) {
  const { zip } = await import('fflate')
  return new Promise<Blob>((resolve, reject) => {
    function abort() { stop(); reject(new DOMException('Cancelled.', 'AbortError')) }
    const stop = zip(files, { level: 0 }, (error, data) => {
      signal.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve(new Blob([data.slice()], { type: 'application/zip' }))
    })
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  })
}

async function renderTool({ id, files, settings, signal, base, report }: Task): Promise<Result> {
  const { renderPage, openPDF, pageText, canvasBlob, rasterImage } = await import('./render')
  const file = files[0]!
  const imageType = imagePattern.exec(id)?.[1]
  const imageMime = imageType === 'jpg' ? 'image/jpeg' : 'image/' + imageType
  const ocr = id === 'ocr-pdf'
  const comparing = id === 'compare-pdf'
  const rendersPages = !comparing && id !== 'pdf-to-text'
  const archive: Record<string, Uint8Array> = {}
  const compressed: ImagePage[] = []
  const texts: string[][] = []
  let loneImage: Result | undefined
  const canvas = document.createElement('canvas')
  let recognizer: Awaited<ReturnType<typeof import('../ocr/local')['localOCR']>> | undefined
  try {
    if (ocr) {
      const { localOCR } = await import('../ocr/local')
      recognizer = await localOCR(settings.language, base, signal, report)
    }
    for (const [fileIndex, entry] of files.entries()) {
      signal.throwIfAborted()
      const output: string[] = []
      texts.push(output)
      if (ocr && !isPdf(entry)) {
        report('Reading image ' + (fileIndex + 1) + ' of ' + files.length + '…')
        output.push(await recognizer!.recognize(await rasterImage(entry)))
        continue
      }
      const input = new Uint8Array(await bytes(entry))
      signal.throwIfAborted()
      const reader = openPDF(input, base, rendersPages)
      const stop = () => { void reader.destroy().catch(() => {}) }
      signal.addEventListener('abort', stop, { once: true })
      try {
        const pdf = await reader.promise
        let chosen: number[]
        try {
          chosen = pageSelection(comparing || id === 'compress-pdf' ? '' : settings.range, pdf.numPages)
          if (!chosen.length) throw new Error('No pages match that selection.')
        } catch (error) {
          if (files.length === 1 || !(error instanceof Error)) throw error
          const selectionError = new Error(`File ${fileIndex + 1} (${entry.name}): ${error.message}`, { cause: error })
          selectionError.name = 'PageSelectionError'
          throw selectionError
        }
        for (const [position, pageIndex] of chosen.entries()) {
          signal.throwIfAborted()
          report('Processing page ' + (position + 1) + ' of ' + chosen.length + '…')
          const page = await pdf.getPage(pageIndex + 1)
          if (comparing || id === 'pdf-to-text') output.push(await pageText(page))
          else {
            const viewport = page.getViewport({ scale: 1 })
            const render = renderPage(page, canvas, ocr ? 1.8 : settings.dpi / 72, 1, 12_000_000)
            const stopRender = () => render.cancel()
            signal.addEventListener('abort', stopRender, { once: true })
            try { await render.promise }
            catch (error) {
              signal.throwIfAborted()
              const fileLabel = files.length > 1 ? ' of file ' + (fileIndex + 1) : ''
              throw new Error(`Could not render page ${pageIndex + 1}${fileLabel}. Try a fresh copy of the PDF.`, { cause: error })
            }
            finally { signal.removeEventListener('abort', stopRender) }
            if (ocr) output.push('Page ' + (pageIndex + 1) + '\n' + await recognizer!.recognize(canvas))
            else {
              const blob = await canvasBlob(canvas, imageType ? imageMime : 'image/jpeg', settings.quality)
              if (imageType) {
                const basename = entry.name.split(/[\\/]/).at(-1) ?? ''
                const prefix = files.length > 1 ? (fileIndex + 1) + '-' : ''
                const name = prefix + outputName(basename, '-page-' + (pageIndex + 1), imageType)
                if (files.length === 1 && chosen.length === 1) loneImage = { name, blob }
                else archive[name] = new Uint8Array(await blob.arrayBuffer())
              } else compressed.push({ bytes: await blob.arrayBuffer(), width: viewport.width, height: viewport.height })
            }
          }
          page.cleanup()
        }
      } finally {
        signal.removeEventListener('abort', stop)
        await reader.destroy().catch(() => {})
      }
    }
    signal.throwIfAborted()
    if (imageType) return loneImage ?? { name: outputName(file.name, '-images', 'zip'), blob: await packed(archive, signal) }
    if (id === 'compress-pdf') {
      report('Writing compressed PDF…')
      const buffer = await pdfJob<Binary>({ op: 'raster-pdf', images: compressed }, signal)
      if (buffer.byteLength >= file.size) return { name: file.name, blob: file, original: file.size, report: 'The generated version was larger. The original remains available.' }
      return { name: outputName(file.name, '-compressed'), blob: pdfBlob(buffer), original: file.size }
    }
    let text: string
    let summary: string | undefined
    if (comparing) {
      const [first = [], second = []] = texts
      if (!texts.some(pages => pages.some(text => text.trim()))) throw new NoComparableTextError()
      const normalize = (value: string) => value.replace(/\s+/g, ' ').trim()
      const changes: string[] = []
      for (let index = 0; index < Math.max(first.length, second.length); index++) {
        const before = first[index], after = second[index]
        if (before === undefined || after === undefined) changes.push('Page ' + (index + 1) + (before === undefined ? ' added\n+ ' + after : ' removed\n− ' + before))
        else if (normalize(before) !== normalize(after)) {
          const left = normalize(before).split(' '), right = normalize(after).split(' ')
          let start = 0, end = 0
          while (start < Math.min(left.length, right.length) && left[start] === right[start]) start++
          while (end < Math.min(left.length, right.length) - start && left[left.length - end - 1] === right[right.length - end - 1]) end++
          changes.push('Page ' + (index + 1) + ' changed\n− ' + left.slice(start, left.length - end).join(' ') + '\n+ ' + right.slice(start, right.length - end).join(' '))
        }
      }
      summary = first.length + ' pages in the first PDF · ' + second.length + ' pages in the second PDF'
      text = changes.join('\n\n') || 'No differences found in extracted page text.'
    } else {
      if (!texts.some(sections => sections.some(item => (ocr ? item.replace(/^Page \d+\n/, '') : item).trim())))
        throw new Error(ocr ? 'No text was recognized. Try a clearer image or a different language.' : 'No selectable text was found. Try OCR PDF for scanned pages.')
      text = texts.map((sections, index) => (files.length > 1 ? `File ${index + 1} (${files[index]!.name})\n` : '') + sections.join('\n\n')).join('\n\n').trim()
    }
    return { text, name: outputName(file.name, comparing ? '-comparison' : ocr ? '-ocr' : '', 'txt'), blob: txtBlob(text), report: summary }
  } finally {
    canvas.width = canvas.height = 0
    await recognizer?.close()
  }
}

export class NoComparableTextError extends Error {
  constructor() {
    super('No selectable text to compare.')
  }
}

export async function runTool(task: Task): Promise<Result> {
  const { id, files, settings, signal, report } = task
  const file = files[0]
  if (id === 'text-to-pdf' || id === 'markdown-to-pdf') {
    const input = settings.text || (file ? await file.text() : '')
    if (!input.trim()) throw new Error('Enter text or select a text file.')
    const output = await pdfJob<Binary>({ op: 'text-pdf', text: input, markdown: id === 'markdown-to-pdf', size: settings.size }, signal)
    return { name: file ? outputName(file.name, '') : 'text.pdf', blob: pdfBlob(output) }
  }
  if (!file) throw new Error('Choose a file to continue.')
  if (imagePattern.test(id) || ['pdf-to-text', 'compare-pdf', 'ocr-pdf'].includes(id) || (id === 'compress-pdf' && !settings.preserve)) return renderTool(task)
  if (id === 'image-to-pdf') {
    const { rasterImage } = await import('./render')
    const images: ImagePage[] = []
    for (const [index, input] of files.entries()) {
      signal.throwIfAborted()
      report('Preparing image ' + (index + 1) + ' of ' + files.length + '…')
      const png = settings.quality >= .99
      const blob = await rasterImage(input, settings.quality, png ? 'image/png' : 'image/jpeg')
      images.push({ bytes: await blob.arrayBuffer(), width: 0, height: 0, png })
    }
    const output = await pdfJob<Binary>({ op: 'image-pdf', images, size: settings.size, margin: settings.margin, perPage: settings.perPage, align: settings.align }, signal)
    return { name: outputName(file.name, '-images'), blob: pdfBlob(output) }
  }
  if (id === 'merge-pdf' || id === 'organize-pdf') {
    const sources = await Promise.all(files.map(bytes))
    const request: PdfRequest = id === 'merge-pdf' ? { op: 'merge', sources } : { op: 'organize', sources, rows: settings.rows }
    const output = await pdfJob<Binary>(request, signal)
    return { name: id === 'merge-pdf' ? 'merged.pdf' : outputName(file.name, '-organized'), blob: pdfBlob(output) }
  }
  const source = await bytes(file)
  const range = settings.range
  let request: PdfRequest
  switch (id) {
    case 'compress-pdf': request = { op: 'optimize', source }; break
    case 'extract-pdf': request = { op: 'extract', source, range }; break
    case 'split-pdf': {
      const outputs = await pdfJob<Binary[]>({ op: 'split', source, range }, signal)
      if (outputs.length === 1) return { name: outputName(file.name, '-split'), blob: pdfBlob(outputs[0]!) }
      const items = Object.fromEntries(outputs.map((output, index) => [outputName(file.name, '-part-' + (index + 1)), new Uint8Array(output)]))
      return { name: outputName(file.name, '-split', 'zip'), blob: await packed(items, signal) }
    }
    case 'rotate-pdf': request = { op: 'rotate', source, range, angle: settings.angle }; break
    case 'crop-pdf': request = { op: 'crop', source, range, margins: settings.margins }; break
    case 'resize-pdf': request = { op: 'resize', source, range, size: settings.size }; break
    case 'watermark-pdf': request = { op: 'watermark', source, range, text: settings.text, opacity: settings.opacity }; break
    case 'page-numbers': request = { op: 'numbers', source, range, start: settings.start, header: settings.header, footer: settings.footer }; break
    case 'fill-pdf': request = { op: 'fill', source, values: settings.formValues, clear: settings.clear, flatten: settings.flatten }; break
    case 'pdf-metadata': request = { op: 'metadata', source, fields: settings.metadata, removePacket: settings.removePacket }; break
    default: throw new Error('This tool is unavailable.')
  }
  const output = await pdfJob<Binary>(request, signal)
  if (id === 'compress-pdf' && output.byteLength >= file.size) return { name: file.name, blob: file, original: file.size, report: 'No smaller lossless copy was produced. The original remains available.' }
  const suffix = id === 'compress-pdf' ? 'compressed' : id === 'fill-pdf' ? 'filled' : id.replace('pdf-', '').replace('-pdf', '')
  return { name: outputName(file.name, '-' + suffix), blob: pdfBlob(output), original: id === 'compress-pdf' ? file.size : undefined }
}
