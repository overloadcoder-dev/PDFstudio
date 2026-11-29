import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const root = resolve('.output/public')
const base = process.env.NUXT_APP_BASE_URL || '/'
const port = Number(process.env.PDFSTUDIO_PORT || 4173)
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.xml': 'application/xml', '.txt': 'text/plain', '.wasm': 'application/wasm',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json',
  '.bcmap': 'application/octet-stream', '.gz': 'application/gzip', '.icc': 'application/octet-stream',
}
const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  response.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
  let path
  try { path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname) }
  catch { response.writeHead(400).end(); return }
  if (!path.startsWith(base) || path.includes('\\') || path.includes('\0')) { response.writeHead(404).end(); return }
  const local = path.slice(base.length)
  let file = resolve(root, local || 'index.html')
  if (!file.startsWith(root + sep)) { response.writeHead(404).end(); return }
  const info = await stat(file).catch(() => null)
  if (info?.isDirectory()) file = resolve(file, 'index.html')
  const exists = (await stat(file).catch(() => null))?.isFile()
  if (!exists) file = resolve(root, '404.html')
  response.writeHead(exists ? 200 : 404, { 'Content-Type': types[extname(file)] || 'application/octet-stream' })
  if (request.method === 'HEAD') { response.end(); return }
  const stream = createReadStream(file)
  stream.on('error', () => response.end())
  stream.pipe(response)
})
server.listen(port, '127.0.0.1', () => {
  console.log('PDFStudio preview at http://127.0.0.1:' + port + base)
})
