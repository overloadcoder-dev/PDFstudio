import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { PDFArray, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib'
import { useEditorStore } from '../../app/stores/editor'
import { linkBounds, overlayPlacement, safeLink, toPDFPoint, type Matrix } from '../../app/utils/coordinates'
import { errorMessage, formatBytes, readPdf } from '../../app/utils/files'
import { moveItem, normalizeRotation, pageSelection } from '../../app/utils/pages'
import { runPdf } from '../../app/services/pdf/write'
import { samplePdf } from '../fixtures/pdf'

afterEach(() => vi.unstubAllGlobals())

describe('editor coordinates', () => {
  it('maps cropped, portrait and quarter-turn page corners back into PDF coordinates', () => {
    const portrait: Matrix = [1, 0, 0, -1, -20, 260]
    expect(toPDFPoint(portrait, [0, 0])).toEqual([20, 260])
    expect(overlayPlacement(portrait, 470, 250)).toEqual({ x: 20, y: 10, width: 470, height: 250, angle: 0 })
    const rotated: Matrix = [0, 1, 1, 0, -10, -20]
    expect(overlayPlacement(rotated, 250, 470)).toEqual({ x: 490, y: 10, width: 250, height: 470, angle: 90 })
    expect(linkBounds(rotated, [[25, 70], [55, 75], [42, 92]])).toEqual([90, 35, 112, 65])
    expect(overlayPlacement([0, -1, -1, 0, 260, 490], 250, 470)).toEqual({ x: 20, y: 260, width: 250, height: 470, angle: -90 })
  })
  it('rejects executable link schemes', () => {
    expect(safeLink('javascript:alert(1)')).toBe('')
    expect(safeLink('data:text/html,a')).toBe('')
    expect(safeLink('https://example.com')).toBe('https://example.com/')
  })
})

describe('validation and document history', () => {
  it('handles input signatures, encrypted-reader errors, and file size labels', async () => {
    await expect(readPdf(new File(['not a PDF'], 'odd.pdf'))).rejects.toThrow('valid PDF')
    expect((await readPdf(new File(['%PDF-1.7'], 'odd.bin'))).length).toBe(8)
    expect(errorMessage(Object.assign(new Error('Incorrect password'), { name: 'PasswordException' }))).toContain('password protected')
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
  })
  it('maintains order, ranges and quarter-turns with typed boundaries', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(pageSelection('3, 1-2, 2', 5)).toEqual([2, 0, 1])
    expect(pageSelection('even', 5)).toEqual([1, 3])
    expect(pageSelection('odd', 5)).toEqual([0, 2, 4])
    expect(normalizeRotation(-90)).toBe(270)
    expect(() => pageSelection('3-8', 4)).toThrow('1 to 4')
  })
  it('undoes and redoes independent page changes and drops invalidated redo entries', () => {
    vi.stubGlobal('ref', ref); vi.stubGlobal('shallowRef', shallowRef); vi.stubGlobal('computed', computed)
    setActivePinia(createPinia())
    const store = useEditorStore()
    store.commit(0, { objects: [{ annotationId: 'one' }] })
    store.commit(1, { objects: [{ annotationId: 'two' }] })
    expect(store.undo()).toBe(1)
    expect(store.pages[1]).toBeUndefined()
    expect(store.redo()).toBe(1)
    expect(store.pages[1]?.objects).toHaveLength(1)
    store.undo()
    store.commit(0, { objects: [{ annotationId: 'updated' }] })
    expect(store.canRedo).toBe(false)
    store.reset()
    expect(store.dirty).toBe(false)
    expect(Object.keys(store.pages)).toHaveLength(0)
  })
  it('keeps appended pages and annotations in order and recognizes the saved revision', () => {
    setActivePinia(createPinia())
    const store = useEditorStore()
    store.commit(0, { objects: [{ annotationId: 'original' }] })
    const size = { width: 360, height: 480 }
    store.append(1, size)
    store.commit(1, { objects: [{ annotationId: 'added' }] })
    store.markSaved()
    expect(store.undo()).toBe(1)
    expect(store.pages[1]).toBeUndefined()
    expect(store.historyTarget(false)?.appended).toEqual([])
    expect(store.undo()).toBe(1)
    expect(store.pages[0]?.objects).toHaveLength(1)
    expect(store.appended).toEqual([])
    expect(store.dirty).toBe(true)
    expect(store.historyTarget(true)?.appended).toEqual([size])
    store.redo()
    store.redo()
    expect(store.pages[1]?.objects).toHaveLength(1)
    expect(store.dirty).toBe(false)
  })
})

describe('document processing', () => {
  it('merges and organizes documents while retaining source page geometry', async () => {
    const source = (await samplePdf()).slice().buffer as ArrayBuffer
    const merged = await PDFDocument.load(await runPdf({ op: 'merge', sources: [source, source] }) as ArrayBuffer)
    expect(merged.getPageCount()).toBe(4)
    const rows = [{ source: 0, page: 1, rotation: 90 }, { source: -1, page: 0, rotation: 90 }, { source: 0, page: 1, rotation: 0 }]
    const organized = await PDFDocument.load(await runPdf({ op: 'organize', sources: [source], rows }) as ArrayBuffer)
    expect(organized.getPages().map(page => page.getRotation().angle)).toEqual([180, 90, 90])
    expect(organized.getPage(0).getCropBox()).toEqual({ x: 20, y: 10, width: 470, height: 250 })
  })
  it('fills AcroForm values, updates widget appearances, and flattens on request', async () => {
    const source = (await samplePdf({ form: true })).slice().buffer as ArrayBuffer
    const values = { Name: 'Ada', Accepted: true, Color: 'Green', Level: 'Advanced' }
    const bytes = await runPdf({ op: 'fill', source, values, flatten: false, clear: false }) as ArrayBuffer
    const doc = await PDFDocument.load(bytes)
    const form = doc.getForm()
    const field = form.getTextField('Name')
    expect(field.getText()).toBe('Ada')
    const widgets = field.acroField.getWidgets()
    expect(widgets).toHaveLength(1)
    expect(widgets.every(widget => !!widget.getAppearances()?.normal)).toBe(true)
    expect(form.getCheckBox('Accepted').isChecked()).toBe(true)
    expect(form.getDropdown('Color').getSelected()).toEqual(['Green'])
    expect(form.getRadioGroup('Level').getSelected()).toBe('Advanced')
    const flattened = await PDFDocument.load(await runPdf({ op: 'fill', source, values, flatten: true, clear: false }) as ArrayBuffer)
    expect(flattened.getForm().getFields()).toHaveLength(0)
    expect(flattened.getPage(0).node.Annots()?.size() ?? 0).toBe(0)
  })
  it('removes requested metadata and splits page selections', async () => {
    const source = (await samplePdf()).slice().buffer as ArrayBuffer
    const output = await runPdf({ op: 'metadata', source, fields: { author: '', title: 'Edited', creator: '', producer: '', keywords: '', subject: '' }, removePacket: true }) as ArrayBuffer
    const metadata = await PDFDocument.load(output, { updateMetadata: false })
    expect(metadata.getAuthor()).toBeUndefined()
    expect(metadata.getTitle()).toBe('Edited')
    const result = await runPdf({ op: 'split', source, range: '2,1' }) as ArrayBuffer[]
    expect(result).toHaveLength(2)
    expect((await PDFDocument.load(result[0]!)).getPage(0).getRotation().angle).toBe(90)
  })
  it('resizes the visible area of a rotated and cropped page to the requested size', async () => {
    const source = (await samplePdf()).slice().buffer as ArrayBuffer
    const result = await runPdf({ op: 'resize', source, range: '2', size: { width: 612, height: 792 } }) as ArrayBuffer
    const doc = await PDFDocument.load(result)
    expect(doc.getPage(0).getSize()).toEqual({ width: 360, height: 480 })
    expect(doc.getPage(1).getRotation().angle).toBe(90)
    expect(doc.getPage(1).getCropBox()).toEqual({ x: 0, y: 0, width: 792, height: 612 })
  })
  it('wraps single streams and shared indirect content arrays without modifying other pages', async () => {
    const doc = await PDFDocument.create()
    const stream = doc.context.register(doc.context.flateStream('10 10 20 20 re f'))
    const shared = doc.context.register(doc.context.obj([stream]))
    for (const contents of [stream, shared, shared, undefined]) {
      const page = doc.addPage([100, 100])
      if (contents) page.node.set(PDFName.Contents, contents)
    }
    const source = (await doc.save()).slice().buffer as ArrayBuffer
    const request = { op: 'resize', source, range: '1-2,4', size: { width: 200, height: 300 } } as const
    const resized = await PDFDocument.load(await runPdf(request) as ArrayBuffer)
    for (const page of resized.getPages().slice(0, 2)) {
      const contents = page.node.lookup(PDFName.Contents, PDFArray)
      expect(contents.size()).toBe(3)
      const decoded = contents.asArray().map(ref => new TextDecoder().decode(decodePDFRawStream(resized.context.lookup(ref) as PDFRawStream).getBytes()))
      expect(decoded[0]).toContain('2 0 0 2 0 50 cm')
      expect(decoded[1]).toBe('10 10 20 20 re f')
      expect(decoded[2]).toContain('Q')
    }
    expect(resized.getPage(2).node.lookup(PDFName.Contents, PDFArray).size()).toBe(1)
    expect(resized.getPage(3).node.Contents()).toBeUndefined()
    doc.getPage(1).node.set(PDFName.Contents, PDFRef.of(999, 0))
    await expect(runPdf({ ...request, source: (await doc.save()).slice().buffer as ArrayBuffer })).rejects.toThrow('Page 2 has invalid PDF content')
  })
  it('preserves plain and fenced code spacing and validates native PDF fonts', async () => {
    const size = { width: 360, height: 480 }
    const text = '    first  value\r\n\tsecond'
    for (const markdown of [false, true]) {
      const input = markdown ? '\x60\x60\x60\r\n' + text + '\r\n\x60\x60\x60' : text
      const output = await PDFDocument.load(await runPdf({ op: 'text-pdf', size, text: input, markdown }) as ArrayBuffer)
      const contents = output.getPage(0).node.lookup(PDFName.Contents, PDFArray)
      const operators = new TextDecoder().decode(decodePDFRawStream(output.context.lookup(contents.get(0)) as PDFRawStream).getBytes())
      for (const line of ['    first  value', '    second']) expect(operators).toContain('<' + Buffer.from(line).toString('hex').toUpperCase() + '> Tj')
    }
    const source = (await samplePdf()).slice().buffer as ArrayBuffer
    const watermark = { op: 'watermark', source, range: '1', opacity: .3 } as const
    const numbers = { op: 'numbers', source, range: '1', start: 1 } as const
    await expect(runPdf({ ...watermark, text: 'Draft\tfor\nreview' })).resolves.toBeInstanceOf(ArrayBuffer)
    await expect(runPdf({ ...numbers, header: 'Page\tHeader', footer: 'My\r\nFooter' })).resolves.toBeInstanceOf(ArrayBuffer)
    await expect(runPdf({ ...watermark, text: '中文' })).rejects.toThrow('Watermark text contains characters the PDF font cannot display')
    await expect(runPdf({ ...numbers, header: '😀', footer: '' })).rejects.toThrow('Header text contains characters')
    await expect(runPdf({ op: 'text-pdf', size, text: 'العربية', markdown: false })).rejects.toThrow('Text contains characters')
  })
})
