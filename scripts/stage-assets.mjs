import { copyFile, mkdir, readdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const destination = join(root, 'public', 'ocr-assets')
const licenses = join(root, 'public', 'licenses')
await Promise.all([
  mkdir(join(destination, 'languages'), { recursive: true }),
  mkdir(licenses, { recursive: true }),
])

const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js/dist/worker.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm', 'tesseract-core-lstm.wasm'],
  ['tesseract.js-core/LICENSE', 'LICENSE'],
  ...['eng', 'msa', 'chi_sim', 'chi_tra'].map(language =>
    ['@tesseract.js-data/' + language + '/4.0.0_best_int/' + language + '.traineddata.gz', 'languages/' + language + '.traineddata.gz']),
]
const shipped = [
  'nuxt', 'vue', 'pinia', 'tailwindcss', 'pdfjs-dist', 'pdf-lib', 'fabric',
  '@lucide/vue', '@fontsource-variable/dm-sans', 'fflate', 'tesseract.js', 'tesseract.js-core',
]
const notices = shipped.map(name => {
  const source = ['pdf-lib', 'tesseract.js'].includes(name) ? 'LICENSE.md' : 'LICENSE'
  const filename = name.replace(/^@/, '').replace(/\//g, '-') + '.txt'
  return [name + '/' + source, filename]
})

async function pruneFiles(directory, keep) {
  const entries = await readdir(directory, { withFileTypes: true })
  await Promise.all(entries.filter(entry => entry.isFile() && !keep.includes(entry.name))
    .map(entry => rm(join(directory, entry.name), { force: true })))
}

const ocrNames = files.map(([, name]) => name)
await Promise.all([
  pruneFiles(licenses, notices.map(([, name]) => name)),
  pruneFiles(destination, ocrNames),
  pruneFiles(join(destination, 'languages'), ocrNames.filter(name => name.startsWith('languages/')).map(name => name.slice('languages/'.length))),
])

await Promise.all([
  ...files.map(([source, name]) => copyFile(join(root, 'node_modules', source), join(destination, name))),
  ...notices.map(([source, name]) => copyFile(join(root, 'node_modules', source), join(licenses, name))),
])
