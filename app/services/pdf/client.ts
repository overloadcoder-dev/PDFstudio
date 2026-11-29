import type { PdfRequest, PdfResponse } from '../../types/pdf'

export async function pdfJob<T extends PdfResponse>(request: PdfRequest, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted()
  const { default: PdfWorker } = await import('../../workers/pdf.worker?worker')
  signal?.throwIfAborted()
  const worker = new PdfWorker()
  return new Promise<T>((resolve, reject) => {
    function finish() {
      worker.terminate()
      signal?.removeEventListener('abort', abort)
    }
    function abort() { finish(); reject(new DOMException('Processing cancelled.', 'AbortError')) }
    worker.onmessage = (event: MessageEvent<{ result?: T; error?: string }>) => {
      finish()
      if (event.data.result !== undefined) resolve(event.data.result)
      else reject(new Error(event.data.error || 'PDF processing failed.'))
    }
    worker.onerror = () => { finish(); reject(new Error('The PDF worker could not start. Refresh the page and try again.')) }
    signal?.addEventListener('abort', abort, { once: true })
    try {
      // Encoded editor overlays are used once. Keep the original document buffer available to the editor.
      worker.postMessage(request, request.op === 'overlay' ? request.overlays.map(overlay => overlay.png) : [])
    }
    catch (error) { finish(); reject(error) }
  })
}
