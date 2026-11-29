import { createWorker, OEM } from 'tesseract.js'

export type Language = 'eng' | 'msa' | 'chi_sim' | 'chi_tra'

export async function localOCR(language: Language, base: string, signal: AbortSignal, report: (message: string) => void) {
  signal.throwIfAborted()
  const assets = new URL(base + 'ocr-assets/', location.origin).href
  let closed = false
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(new DOMException('OCR cancelled.', 'AbortError'))
    signal.addEventListener('abort', abort, { once: true })
  })
  let rejectWorker!: (reason: Error) => void
  const failed = new Promise<never>((_, reject) => { rejectWorker = reject })
  let deadline: ReturnType<typeof setTimeout> | undefined
  const startupExpired = new Promise<never>((_, reject) => {
    deadline = setTimeout(() => reject(new Error('The OCR engine took too long to load.')), 45_000)
  })
  const pending = createWorker(language, OEM.LSTM_ONLY, {
    workerPath: assets + 'worker.min.js',
    corePath: assets + 'tesseract-core-lstm.wasm.js',
    langPath: assets + 'languages',
    cacheMethod: 'none',
    workerBlobURL: false,
    logger: message => {
      if (!closed && !signal.aborted) report(message.status + ' · ' + Math.round(message.progress * 100) + '%')
    },
    // Tesseract can call errorHandler while leaving its startup promise pending.
    errorHandler: cause => rejectWorker(new Error('The OCR worker failed.', { cause })),
  })
  try {
    const worker = await Promise.race([pending, cancelled, failed, startupExpired])
    return {
      recognize: async (image: HTMLCanvasElement | Blob) => {
        signal.throwIfAborted()
        try { return (await Promise.race([worker.recognize(image), cancelled, failed])).data.text.trim() }
        catch (cause) {
          signal.throwIfAborted()
          throw new Error('OCR could not read this page or image. Try again or choose a smaller image.', { cause })
        }
      },
      close: async () => {
        closed = true
        signal.removeEventListener('abort', abort)
        await worker.terminate()
      },
    }
  } catch (cause) {
    closed = true
    signal.removeEventListener('abort', abort)
    void pending.then(worker => worker.terminate()).catch(() => {})
    signal.throwIfAborted()
    throw new Error('The OCR engine could not load. Check your connection and try again.', { cause })
  } finally { clearTimeout(deadline) }
}
