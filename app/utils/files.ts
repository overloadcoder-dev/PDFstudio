export function formatBytes(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  const level = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3)
  return new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(bytes / (1024 ** level)) + ' ' + ['B', 'KB', 'MB', 'GB'][level]
}

export async function readPdf(file: File) {
  const header = await file.slice(0, 1024).text()
  if (!/%PDF-\d\.\d/.test(header)) throw new Error('Choose a valid PDF file.')
  return new Uint8Array(await file.arrayBuffer())
}

export function outputName(name: string, affix: string, extension = 'pdf') {
  return (name.replace(/\.[^.]+$/, '').trim() || 'document') + affix + '.' + extension
}

export function download(data: Blob, name: string) {
  const href = URL.createObjectURL(data)
  const anchor = Object.assign(document.createElement('a'), { href, download: name })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 30_000)
}

export function errorMessage(error: unknown) {
  if (!(error instanceof Error)) return 'The operation could not be completed. Try opening the file again.'
  if (error.name === 'PageSelectionError') return error.message
  if (error.name === 'PasswordException' || /EncryptedPDFError|encrypted/i.test(error.message)) return 'This PDF is password protected. Use an unlocked copy to edit or process it.'
  if (error.name === 'InvalidPDFException' || /PDFHeader|failed to parse/i.test(error.message)) return 'This PDF could not be read. Try a fresh copy of the file.'
  if (/canvas|memory|allocation/i.test(error.message)) return 'The browser ran out of resources or could not render this file. Try fewer pages or a lower resolution.'
  if (/WinAnsi cannot encode/i.test(error.message)) return 'The selected PDF font cannot display one or more characters in this text.'
  return error.message
}
