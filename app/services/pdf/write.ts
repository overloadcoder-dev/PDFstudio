import {
  PDFArray, PDFCheckBox, PDFContentStream, PDFDict, PDFDocument, PDFDropdown, PDFName, PDFNumber, PDFOptionList, PDFRadioGroup,
  PDFNull, PDFRawStream, PDFRef, PDFStream, PDFTextField, PDFString, StandardFonts, clip, concatTransformationMatrix, decodePDFRawStream, degrees,
  endPath, popGraphicsState, pushGraphicsState, rectangle, rgb,
  type PDFForm, type PDFPage, type PDFFont,
} from 'pdf-lib'
import type { Binary, Field, ImagePage, Metadata, PdfRequest, PdfResponse, SizeOptions } from '../../types/pdf'
import { linkBounds, overlayPlacement, safeLink } from '../../utils/coordinates'
import { normalizeRotation, pageSelection } from '../../utils/pages'

function open(bytes: Binary) { return PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true }) }
async function save(doc: PDFDocument): Promise<Binary> {
  const bytes = await doc.save({ updateFieldAppearances: false })
  return bytes.slice().buffer as ArrayBuffer
}
function size({ width, height }: SizeOptions): [number, number] {
  if (![width, height].every(value => Number.isFinite(value) && value >= 36 && value <= 14_400))
    throw new Error('Page dimensions must be between 36 and 14,400 points.')
  return [width, height]
}
function selected(range: string, doc: PDFDocument) {
  const indices = pageSelection(range, doc.getPageCount())
  if (!indices.length) throw new Error('No pages match that selection.')
  return indices
}
async function copy(source: PDFDocument, indices: number[]) {
  const output = await PDFDocument.create()
  for (const page of await output.copyPages(source, indices)) output.addPage(page)
  return output
}
function displayedPlacement(page: PDFPage, left: number, bottom: number) {
  const { x, y, width, height } = page.getCropBox()
  const angle = normalizeRotation(page.getRotation().angle)
  if (angle === 90) return { x: x + width - bottom, y: y + left, rotate: degrees(90) }
  if (angle === 180) return { x: x + width - left, y: y + height - bottom, rotate: degrees(180) }
  if (angle === 270) return { x: x + bottom, y: y + height - left, rotate: degrees(270) }
  return { x: x + left, y: y + bottom, rotate: degrees(0) }
}
function displayedSize(page: PDFPage) {
  const { width, height } = page.getCropBox()
  return page.getRotation().angle % 180 === 0 ? [width, height] as const : [height, width] as const
}

function resizePage(page: PDFPage, width: number, height: number) {
  const media = page.getMediaBox()
  const crop = page.getCropBox()
  const x = Math.max(media.x, crop.x)
  const y = Math.max(media.y, crop.y)
  const sourceWidth = Math.min(media.x + media.width, crop.x + crop.width) - x
  const sourceHeight = Math.min(media.y + media.height, crop.y + crop.height) - y
  if (sourceWidth <= 0 || sourceHeight <= 0) throw new Error('One of the selected pages has invalid page dimensions.')

  const scale = Math.min(width / sourceWidth, height / sourceHeight)
  const left = (width - sourceWidth * scale) / 2
  const bottom = (height - sourceHeight * scale) / 2
  const dx = left - x * scale
  const dy = bottom - y * scale
  const context = page.doc.context
  const contents = page.node.get(PDFName.Contents)
  const resolved = context.lookup(contents)
  const streams = resolved instanceof PDFArray ? resolved.asArray() : contents && resolved !== PDFNull ? [contents] : []
  const references = streams.map(entry => {
    const stream = context.lookup(entry)
    if (!(stream instanceof PDFStream)) throw new Error(`Page ${page.doc.getPages().indexOf(page) + 1} has invalid PDF content and could not be resized.`)
    return entry instanceof PDFRef ? entry : context.register(stream)
  })
  if (references.length) {
    const start = PDFContentStream.of(context.obj({}), [
      pushGraphicsState(), rectangle(left, bottom, sourceWidth * scale, sourceHeight * scale), clip(), endPath(),
      concatTransformationMatrix(scale, 0, 0, scale, dx, dy),
    ])
    const end = PDFContentStream.of(context.obj({}), [popGraphicsState()])
    // A content array can be shared by pages. Give each resized page its own wrapper.
    page.node.set(PDFName.Contents, context.obj([context.register(start), ...references, context.register(end)]))
  }

  function translatePoints(points: PDFArray) {
    for (let index = 0; index < points.size(); index++) {
      const value = points.lookup(index)
      if (value instanceof PDFNumber) points.set(index, PDFNumber.of(value.asNumber() + (index % 2 ? dy : dx)))
    }
  }
  page.scaleAnnotations(scale, scale)
  for (const reference of page.node.Annots()?.asArray() ?? []) {
    const entry = context.lookup(reference)
    if (!(entry instanceof PDFDict)) continue
    for (const name of ['Rect', 'QuadPoints', 'Vertices', 'L', 'CL']) {
      const points = entry.lookup(PDFName.of(name))
      if (points instanceof PDFArray) translatePoints(points)
    }
    const ink = entry.lookup(PDFName.of('InkList'))
    if (ink instanceof PDFArray) for (const stroke of ink.asArray()) {
      const points = context.lookup(stroke)
      if (points instanceof PDFArray) translatePoints(points)
    }
  }
  page.setMediaBox(0, 0, width, height)
  page.setCropBox(0, 0, width, height)
  page.setTrimBox(0, 0, width, height)
  page.setBleedBox(0, 0, width, height)
  page.setArtBox(0, 0, width, height)
  page.node.delete(PDFName.of('UserUnit'))
}

function checkForm(doc: PDFDocument) {
  const form = doc.getForm()
  if (form.hasXFA()) throw new Error('This form contains XFA fields. Choose a standard AcroForm PDF.')
  if (!form.getFields().length) throw new Error('This PDF has no supported interactive form fields.')
  return form
}

function getFields(form: PDFForm): Field[] {
  return form.getFields().map(field => {
    const base = { name: field.getName(), readOnly: field.isReadOnly() }
    if (field instanceof PDFTextField) return { ...base, kind: 'text', value: field.getText() ?? '' }
    if (field instanceof PDFCheckBox) return { ...base, kind: 'checkbox', value: field.isChecked() }
    if (field instanceof PDFRadioGroup) return { ...base, kind: 'radio', value: field.getSelected() ?? '', options: field.getOptions() }
    if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
      const selected = field.getSelected()
      if (selected.length > 1 || field.isMultiselect()) return { ...base, kind: 'unsupported', value: selected.join(', ') }
      return { ...base, kind: field instanceof PDFDropdown ? 'dropdown' : 'list', value: selected[0] ?? '', options: field.getOptions() }
    }
    return { ...base, kind: 'unsupported', value: '' }
  })
}

function flattenForm(doc: PDFDocument, form: PDFForm) {
  const widget = PDFName.of('Widget')
  const subtype = PDFName.of('Subtype')
  const pages = doc.getPages().map(page => {
    const annotations = page.node.Annots()
    const widgets = new Set(annotations?.asArray().filter(ref => {
      const entry = doc.context.lookup(ref)
      return entry instanceof PDFDict && entry.get(subtype) === widget
    }))
    return { annotations, widgets }
  })
  form.flatten({ updateFieldAppearances: false })
  // pdf-lib can leave references to deleted child widgets in page annotation arrays.
  for (const { annotations, widgets } of pages) {
    if (!annotations) continue
    for (let index = annotations.size() - 1; index >= 0; index--) {
      if (widgets.has(annotations.get(index))) annotations.remove(index)
    }
  }
  const key = PDFName.of('AcroForm')
  const reference = doc.catalog.get(key)
  doc.catalog.delete(key)
  if (reference instanceof PDFRef) doc.context.delete(reference)
}

async function image(doc: PDFDocument, input: ImagePage) {
  return input.png ? doc.embedPng(input.bytes) : doc.embedJpg(input.bytes)
}

function checkText(text: string, alphabet: Set<number>, label: string) {
  for (const character of text) {
    if (!alphabet.has(character.codePointAt(0)!))
      throw new Error(label + ' contains characters the PDF font cannot display. Remove them or add the text in the PDF Editor.')
  }
}

function singleLine(text: string) {
  return text.replace(/\s+/g, ' ').trim()
}

function textLines(text: string, font: PDFFont, fontSize: number, width: number, preserveSpaces: boolean) {
  const parts = preserveSpaces ? text.match(/ +|[^ ]+/g) ?? [] : text.split(' ')
  const measure = (value: string) => font.widthOfTextAtSize(value, fontSize)
  const lines: string[] = []
  let line = ''
  for (const part of parts) {
    const combined = line + (!preserveSpaces && line ? ' ' : '') + part
    if (measure(combined) <= width) {
      line = combined
      continue
    }
    if (line && (!preserveSpaces || !part.startsWith(' '))) { lines.push(line); line = '' }
    for (const character of part) {
      if (line && measure(line + character) > width) { lines.push(line); line = '' }
      line += character
    }
  }
  lines.push(line)
  return lines
}

export async function runPdf(request: PdfRequest): Promise<PdfResponse> {
  switch (request.op) {
    case 'optimize': return save(await open(request.source))
    case 'blank': {
      const doc = await PDFDocument.create()
      doc.addPage(size(request.size))
      return save(doc)
    }
    case 'add-pages': {
      const doc = await open(request.source)
      for (const dimensions of request.sizes) doc.addPage(size(dimensions))
      return save(doc)
    }
    case 'overlay': {
      if (!request.overlays.length && !request.title) return request.source
      const doc = await open(request.source)
      if (request.title) doc.setTitle(request.title)
      for (const entry of request.overlays) {
        const page = doc.getPage(entry.page)
        const { angle, ...placement } = overlayPlacement(entry.transform, entry.width, entry.height)
        page.drawImage(await doc.embedPng(entry.png), { ...placement, rotate: degrees(angle) })
        for (const link of entry.links) {
          const uri = safeLink(link.uri)
          if (!uri) continue
          const reference = doc.context.register(doc.context.obj({
            Type: 'Annot', Subtype: 'Link', Rect: [...linkBounds(entry.transform, link.corners)],
            Border: [0, 0, 0], A: { S: 'URI', URI: PDFString.of(uri) },
          }))
          page.node.addAnnot(reference)
        }
      }
      return save(doc)
    }
    case 'merge': {
      const doc = await PDFDocument.create()
      for (const source of request.sources) {
        const input = await open(source)
        for (const page of await doc.copyPages(input, input.getPageIndices())) doc.addPage(page)
      }
      return save(doc)
    }
    case 'organize': {
      const doc = await PDFDocument.create()
      const sources = await Promise.all(request.sources.map(open))
      for (const row of request.rows) {
        if (row.source === -1) {
          doc.addPage(size({ width: row.width ?? 595.28, height: row.height ?? 841.89 })).setRotation(degrees(normalizeRotation(row.rotation)))
          continue
        }
        const source = sources[row.source]
        if (!source) throw new Error('A source PDF is missing.')
        const [page] = await doc.copyPages(source, [row.page])
        if (!page) throw new Error('A selected page is missing.')
        page.setRotation(degrees(normalizeRotation(page.getRotation().angle + row.rotation)))
        doc.addPage(page)
      }
      if (!doc.getPageCount()) throw new Error('Keep at least one page before exporting.')
      return save(doc)
    }
    case 'extract':
    case 'split': {
      const original = await open(request.source)
      const indices = selected(request.range, original)
      if (request.op === 'extract') return save(await copy(original, indices))
      const results: Binary[] = []
      for (const index of indices) results.push(await save(await copy(original, [index])))
      return results
    }
    case 'rotate': {
      const doc = await open(request.source)
      for (const index of selected(request.range, doc)) {
        const page = doc.getPage(index)
        page.setRotation(degrees(normalizeRotation(page.getRotation().angle + request.angle)))
      }
      return save(doc)
    }
    case 'crop': {
      const doc = await open(request.source)
      if (request.margins.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Set margins to zero or greater.')
      for (const index of selected(request.range, doc)) {
        const page = doc.getPage(index)
        const [top, right, bottom, left] = request.margins
        const angle = normalizeRotation(page.getRotation().angle)
        const [t, r, b, l] = angle === 90 ? [right, bottom, left, top] : angle === 180 ? [bottom, left, top, right] :
          angle === 270 ? [left, top, right, bottom] : [top, right, bottom, left]
        const box = page.getCropBox()
        if (box.width <= r + l || box.height <= t + b) throw new Error('The margins would remove the entire page.')
        page.setCropBox(box.x + l, box.y + b, box.width - l - r, box.height - t - b)
      }
      return save(doc)
    }
    case 'resize': {
      const doc = await open(request.source)
      const dimensions = size(request.size)
      for (const index of selected(request.range, doc)) {
        const page = doc.getPage(index)
        const [width, height] = page.getRotation().angle % 180 ? [dimensions[1], dimensions[0]] : dimensions
        resizePage(page, width, height)
      }
      return save(doc)
    }
    case 'watermark':
    case 'numbers': {
      const doc = await open(request.source)
      const font = await doc.embedFont(StandardFonts.Helvetica)
      const indices = selected(request.range, doc)
      const [watermark, header, footer] = request.op === 'watermark'
        ? [singleLine(request.text), '', '']
        : ['', singleLine(request.header), singleLine(request.footer)]
      if (request.op === 'watermark' && !watermark) throw new Error('Enter the watermark text.')
      const alphabet = new Set(font.getCharacterSet())
      checkText(watermark, alphabet, 'Watermark text')
      checkText(header, alphabet, 'Header text')
      checkText(footer, alphabet, 'Footer text')
      for (const [order, index] of indices.entries()) {
        const page = doc.getPage(index)
        const [width, height] = displayedSize(page)
        if (request.op === 'watermark') {
          const text = watermark
          const fontSize = Math.min(52, (width * .72) / font.widthOfTextAtSize(text, 1))
          const length = font.widthOfTextAtSize(text, fontSize)
          const tilt = 24
          const placement = displayedPlacement(page, (width - length * Math.cos(tilt * Math.PI / 180)) / 2, (height - length * Math.sin(tilt * Math.PI / 180)) / 2)
          page.drawText(text, { ...placement, rotate: degrees(placement.rotate.angle + tilt), font, size: fontSize, opacity: request.opacity, color: rgb(.35, .35, .38) })
        } else {
          const number = String(request.start + order)
          const numberedFooter = footer ? footer + '  ·  ' + number : number
          for (const [text, bottom] of [[header, height - 28], [numberedFooter, 20]] as const) {
            if (!text) continue
            const fontSize = Math.min(11, width * .85 / font.widthOfTextAtSize(text, 1))
            page.drawText(text, { ...displayedPlacement(page, (width - font.widthOfTextAtSize(text, fontSize)) / 2, bottom), font, size: fontSize })
          }
        }
      }
      return save(doc)
    }
    case 'inspect-form': return { fields: getFields(checkForm(await open(request.source))) }
    case 'fill': {
      const doc = await open(request.source)
      const form = checkForm(doc)
      for (const field of form.getFields()) {
        const name = field.getName()
        if (field.isReadOnly() || (!Object.hasOwn(request.values, name) && !request.clear)) continue
        const value = request.values[name]
        const text = typeof value === 'string' && !request.clear ? value : ''
        if (field instanceof PDFTextField) field.setText(text === '' ? undefined : text)
        else if (field instanceof PDFCheckBox) { if (value === true && !request.clear) field.check(); else field.uncheck() }
        else if (field instanceof PDFRadioGroup || (field instanceof PDFDropdown || field instanceof PDFOptionList) && !field.isMultiselect()) {
          if (text) field.select(text)
          else field.clear()
        }
      }
      form.updateFieldAppearances()
      if (request.flatten) flattenForm(doc, form)
      return save(doc)
    }
    case 'inspect-metadata': {
      const doc = await open(request.source)
      const metadata: Metadata = {
        title: doc.getTitle() ?? '', author: doc.getAuthor() ?? '', subject: doc.getSubject() ?? '',
        keywords: doc.getKeywords() ?? '', creator: doc.getCreator() ?? '', producer: doc.getProducer() ?? '',
      }
      const packet = doc.catalog.lookup(PDFName.of('Metadata'))
      let embedded = ''
      if (packet instanceof PDFRawStream) {
        try { embedded = new TextDecoder().decode(decodePDFRawStream(packet).getBytes(65_536)) }
        catch { embedded = 'This embedded metadata uses an unsupported encoding.' }
      }
      return { metadata, packet: embedded }
    }
    case 'metadata': {
      const doc = await open(request.source)
      const fields = request.fields
      for (const [key, value] of Object.entries(fields)) {
        if (value.trim()) {
          switch (key) {
            case 'title': doc.setTitle(value); break
            case 'author': doc.setAuthor(value); break
            case 'subject': doc.setSubject(value); break
            case 'keywords': doc.setKeywords(value.split(',').map(keyword => keyword.trim()).filter(Boolean)); break
            case 'creator': doc.setCreator(value); break
            case 'producer': doc.setProducer(value); break
          }
        } else {
          const dict = doc.context.lookup(doc.context.trailerInfo.Info)
          if (dict instanceof PDFDict) dict.delete(PDFName.of(key.charAt(0).toUpperCase() + key.slice(1)))
        }
      }
      if (request.removePacket) {
        const name = PDFName.of('Metadata')
        const ref = doc.catalog.get(name)
        doc.catalog.delete(name)
        if (ref instanceof PDFRef) doc.context.delete(ref)
      }
      return save(doc)
    }
    case 'raster-pdf': {
      const doc = await PDFDocument.create()
      for (const input of request.images) {
        const page = doc.addPage([input.width, input.height])
        page.drawImage(await image(doc, input), { x: 0, y: 0, width: input.width, height: input.height })
      }
      return save(doc)
    }
    case 'image-pdf': {
      const doc = await PDFDocument.create()
      const [width, height] = size(request.size)
      const { margin, perPage } = request
      if (!Number.isFinite(margin) || margin < 0 || width <= margin * 2 || height <= margin * 2 || ![1, 2, 4].includes(perPage))
        throw new Error('Set a margin that fits inside the page.')
      const columns = perPage === 4 ? 2 : 1
      const rows = Math.ceil(perPage / columns)
      const cellWidth = (width - 2 * margin) / columns
      const cellHeight = (height - 2 * margin) / rows
      let page: PDFPage | undefined
      for (const [index, input] of request.images.entries()) {
        const slot = index % perPage
        if (slot === 0) page = doc.addPage([width, height])
        const embedded = await image(doc, input)
        const fit = embedded.scaleToFit(cellWidth - (columns > 1 ? 4 : 0), cellHeight - (rows > 1 ? 4 : 0))
        const offset = request.align === 'left' ? 0 : request.align === 'right' ? cellWidth - fit.width : (cellWidth - fit.width) / 2
        page?.drawImage(embedded, {
          x: margin + slot % columns * cellWidth + offset,
          y: height - margin - (Math.floor(slot / columns) + 1) * cellHeight + (cellHeight - fit.height) / 2,
          ...fit,
        })
      }
      return save(doc)
    }
    case 'text-pdf': {
      const doc = await PDFDocument.create()
      const [width, height] = size(request.size)
      const margin = Math.min(42, width / 5, height / 5)
      const regular = await doc.embedFont(StandardFonts.Helvetica)
      const bold = await doc.embedFont(StandardFonts.HelveticaBold)
      const mono = await doc.embedFont(StandardFonts.Courier)
      const alphabet = new Set(regular.getCharacterSet())
      let page = doc.addPage([width, height])
      let y = height - margin
      let code = false
      for (const paragraph of request.text.replace(/\r\n?/g, '\n').split('\n')) {
        if (request.markdown && /^\s*```/.test(paragraph)) { code = !code; continue }
        const heading = request.markdown && !code ? paragraph.match(/^\s*(#{1,6})\s+(.*)$/) : null
        const fontSize = Math.min(heading ? Math.max(14, 25 - heading[1]!.length * 2) : 11, (height - 2 * margin) / 2)
        const font = heading ? bold : code ? mono : regular
        const body = request.markdown && !code ? (heading?.[2] ?? paragraph).replace(/^\s*[-*+]\s+/, '• ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/(\*\*|__|`)/g, '') : paragraph
        const preserveSpaces = code || !request.markdown
        const text = preserveSpaces ? body.replace(/\t/g, '    ') : singleLine(body)
        checkText(text, alphabet, request.markdown ? 'Markdown' : 'Text')
        for (const line of textLines(text, font, fontSize, width - margin * 2, preserveSpaces)) {
          if (y - fontSize < margin) { page = doc.addPage([width, height]); y = height - margin }
          if (line) page.drawText(line, { x: margin, y: y - fontSize, size: fontSize, font, color: rgb(.12, .14, .2) })
          y -= fontSize * 1.42
        }
      }
      return save(doc)
    }
  }
}
