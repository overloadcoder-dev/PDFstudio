import { runPdf } from '../services/pdf/write'
import type { PdfRequest } from '../types/pdf'

self.onmessage = async (event: MessageEvent<PdfRequest>) => {
  try {
    const result = await runPdf(event.data)
    const transfer = result instanceof ArrayBuffer ? [result] : Array.isArray(result) ? result : []
    self.postMessage({ result }, { transfer })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'PDF processing failed.' })
  }
}
