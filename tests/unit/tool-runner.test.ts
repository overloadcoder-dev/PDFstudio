import { afterEach, expect, it, vi } from 'vitest'
import { unzipSync } from 'fflate'
import { runTool, type Settings } from '../../app/services/pdf/tool-runner'

vi.mock('../../app/services/pdf/render', () => ({
  openPDF: (source: Uint8Array) => ({
    promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({ content: source.at(-1), cleanup() {}, getViewport: () => ({ width: 360, height: 480 }) }),
    }),
    destroy: async () => {},
  }),
  renderPage: (page: { content: number }, canvas: { content: number }) => {
    canvas.content = page.content
    const promise = page.content === 'X'.charCodeAt(0) ? Promise.reject(new Error('Render failed')) : Promise.resolve()
    return { promise, cancel() {} }
  },
  canvasBlob: (canvas: { content: number }) => Promise.resolve(new Blob([Uint8Array.of(canvas.content)])),
  pageText: (page: { content: number }) => Promise.resolve(String.fromCharCode(page.content)),
  rasterImage: vi.fn(),
}))

afterEach(() => vi.unstubAllGlobals())

it('keeps each rendered file when names and requested page numbers match', async () => {
  vi.stubGlobal('document', { createElement: () => ({}) })
  const files = ['A', 'B'].map(content => new File(['%PDF-1.7\n' + content], 'same.pdf'))
  const task = {
    files, signal: new AbortController().signal, base: '/',
    settings: { range: '1', dpi: 72, quality: .8 } as Settings,
    report() {},
  }
  const images = await runTool({ ...task, id: 'pdf-to-png' })
  const archive = unzipSync(new Uint8Array(await images.blob.arrayBuffer()))
  expect(Object.keys(archive)).toEqual(['1-same-page-1.png', '2-same-page-1.png'])
  expect(Array.from(archive['1-same-page-1.png']!)).toEqual([65])
  expect(Array.from(archive['2-same-page-1.png']!)).toEqual([66])
  const text = await runTool({ ...task, id: 'pdf-to-text' })
  expect(text.text).toBe('File 1 (same.pdf)\nA\n\nFile 2 (same.pdf)\nB')
})

it('withholds raster output when any selected page fails to render', async () => {
  vi.stubGlobal('document', { createElement: () => ({}) })
  const files = ['A', 'X'].map(content => new File(['%PDF-1.7\n' + content], 'sample.pdf'))
  await expect(runTool({
    id: 'pdf-to-png', files, signal: new AbortController().signal, base: '/',
    settings: { range: '1', dpi: 72, quality: .8 } as Settings,
    report() {},
  })).rejects.toThrow('Could not render page 1 of file 2.')
})
