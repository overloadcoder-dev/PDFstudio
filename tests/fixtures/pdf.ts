import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'

export async function samplePdf(options: { form?: boolean; label?: string } = {}) {
  const doc = await PDFDocument.create()
  doc.setAuthor('Sample Author')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const first = doc.addPage([360, 480])
  first.drawText(options.label || 'Original content', { x: 40, y: 410, size: 18, font })
  const second = doc.addPage([520, 280])
  second.setCropBox(20, 10, 470, 250)
  second.setRotation(degrees(90))
  second.drawText('Landscape content', { x: 60, y: 214, size: 18, font })
  if (options.form) {
    const form = doc.getForm()
    const name = form.createTextField('Name')
    name.addToPage(first, { x: 60, y: 260, width: 180, height: 24 })
    const checkbox = form.createCheckBox('Accepted')
    checkbox.addToPage(first, { x: 60, y: 212, width: 16, height: 16 })
    const choices = form.createDropdown('Color')
    choices.setOptions(['Blue', 'Green'])
    choices.addToPage(first, { x: 60, y: 180, width: 112, height: 19 })
    const radio = form.createRadioGroup('Level')
    radio.addOptionToPage('Basic', first, { x: 60, y: 143, width: 16, height: 16 })
    radio.addOptionToPage('Advanced', first, { x: 90, y: 143, width: 16, height: 16 })
  }
  return await doc.save()
}
