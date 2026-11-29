import { afterEach, expect, it, vi } from 'vitest'
import { createWorker } from 'tesseract.js'
import { localOCR } from '../../app/services/ocr/local'

vi.mock('tesseract.js', () => ({ createWorker: vi.fn(), OEM: { LSTM_ONLY: 1 } }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('stops waiting for an unresponsive OCR startup and cleans up a late worker', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('location', { origin: 'http://localhost' })
  const terminate = vi.fn().mockResolvedValue(undefined)
  let ready!: (value: Awaited<ReturnType<typeof createWorker>>) => void
  vi.mocked(createWorker).mockImplementation(() => new Promise(resolve => { ready = resolve }))
  const report = vi.fn()
  const result = localOCR('eng', '/', new AbortController().signal, report)
  const check = expect(result).rejects.toThrow('The OCR engine could not load')
  await vi.advanceTimersByTimeAsync(45_000)
  await check
  ready({ terminate } as unknown as Awaited<ReturnType<typeof createWorker>>)
  await Promise.resolve()
  expect(terminate).toHaveBeenCalledOnce()
  const options = vi.mocked(createWorker).mock.calls[0]?.[2]
  options?.logger?.({ status: 'loading language', progress: 1, jobId: '', userJobId: '', workerId: '' })
  expect(report).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})
