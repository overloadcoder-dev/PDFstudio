import {
  Blend, Columns2, Crop, FileImage, FilePlus2, FileText, Images, ListOrdered, Maximize,
  Merge, Minimize2, PenLine, Pencil, RotateCw, Scissors, Stamp, Tags, TextCursorInput,
  PanelsTopLeft, SquareCheck, ScanText,
} from '@lucide/vue'

export const categories = ['All tools', 'Edit', 'Organize', 'Convert', 'Optimize'] as const
export type Category = typeof categories[number]

export const tools = [
  { id: 'edit-pdf', name: 'Edit PDF', category: 'Edit', verb: 'Open editor', icon: Pencil, tone: 'red', description: 'Add text, images, drawings, and shapes.', editor: true },
  { id: 'merge-pdf', name: 'Merge PDF', category: 'Organize', verb: 'Merge PDFs', icon: Merge, tone: 'blue', description: 'Combine several PDFs into one file.' },
  { id: 'split-pdf', name: 'Split PDF', category: 'Organize', verb: 'Split PDF', icon: Scissors, tone: 'violet', description: 'Separate a PDF into individual files.' },
  { id: 'compress-pdf', name: 'Compress PDF', category: 'Optimize', verb: 'Compress PDF', icon: Minimize2, tone: 'green', description: 'Reduce file size for easier sharing.' },
  { id: 'sign-pdf', name: 'Sign PDF', category: 'Edit', verb: 'Open signing editor', icon: PenLine, tone: 'amber', description: 'Place a drawn, typed, or uploaded signature.', editor: true },
  { id: 'organize-pdf', name: 'Organize PDF', category: 'Organize', verb: 'Export pages', icon: PanelsTopLeft, tone: 'red', description: 'Reorder, duplicate, or remove pages.' },
  { id: 'pdf-to-jpg', name: 'PDF to JPG', category: 'Convert', verb: 'Convert to JPG', icon: FileImage, tone: 'blue', description: 'Turn PDF pages into JPG images.' },
  { id: 'image-to-pdf', name: 'Image to PDF', category: 'Convert', verb: 'Create PDF', icon: Images, tone: 'violet', description: 'Combine JPG, PNG, and WebP images.' },
  { id: 'rotate-pdf', name: 'Rotate PDF', category: 'Organize', verb: 'Rotate pages', icon: RotateCw, tone: 'amber', description: 'Fix the orientation of selected pages.' },
  { id: 'extract-pdf', name: 'Extract Pages', category: 'Organize', verb: 'Extract pages', icon: Columns2, tone: 'green', description: 'Save selected pages as a new PDF.' },
  { id: 'watermark-pdf', name: 'Watermark PDF', category: 'Edit', verb: 'Apply watermark', icon: Stamp, tone: 'violet', description: 'Apply a custom text watermark.' },
  { id: 'pdf-to-text', name: 'PDF to Text', category: 'Convert', verb: 'Extract text', icon: FileText, tone: 'blue', description: 'Extract selectable text as a TXT file.' },
  { id: 'create-pdf', name: 'Create PDF', category: 'Edit', verb: 'Create a blank PDF', icon: FilePlus2, tone: 'red', description: 'Start with a blank page in the editor.', editor: true },
  { id: 'crop-pdf', name: 'Crop PDF', category: 'Organize', verb: 'Crop pages', icon: Crop, tone: 'violet', description: 'Trim the visible margins of selected pages.' },
  { id: 'resize-pdf', name: 'Resize PDF', category: 'Organize', verb: 'Resize pages', icon: Maximize, tone: 'green', description: 'Fit pages to A4, Letter, or a custom size.' },
  { id: 'pdf-to-png', name: 'PDF to PNG', category: 'Convert', verb: 'Convert to PNG', icon: FileImage, tone: 'blue', description: 'Save PDF pages as lossless PNG images.' },
  { id: 'pdf-to-webp', name: 'PDF to WebP', category: 'Convert', verb: 'Convert to WebP', icon: FileImage, tone: 'violet', description: 'Turn PDF pages into WebP images.' },
  { id: 'text-to-pdf', name: 'Text to PDF', category: 'Convert', verb: 'Create PDF', icon: TextCursorInput, tone: 'amber', description: 'Lay out plain text in a new PDF.' },
  { id: 'markdown-to-pdf', name: 'Markdown to PDF', category: 'Convert', verb: 'Create PDF', icon: FileText, tone: 'green', description: 'Convert Markdown headings, lists, and paragraphs.' },
  { id: 'page-numbers', name: 'Page Numbers', category: 'Edit', verb: 'Add page numbers', icon: ListOrdered, tone: 'amber', description: 'Number pages and add a header or footer.' },
  { id: 'fill-pdf', name: 'Fill PDF', category: 'Edit', verb: 'Export filled PDF', icon: SquareCheck, tone: 'green', description: 'Fill, clear, or flatten supported PDF form fields.' },
  { id: 'pdf-metadata', name: 'PDF Metadata', category: 'Optimize', verb: 'Export PDF', icon: Tags, tone: 'violet', description: 'Inspect and edit common document properties.' },
  { id: 'compare-pdf', name: 'Compare PDF', category: 'Optimize', verb: 'Compare text', icon: Blend, tone: 'blue', description: 'Find text changes between two PDF files.' },
  { id: 'ocr-pdf', name: 'OCR PDF', category: 'Convert', verb: 'Recognize text', icon: ScanText, tone: 'amber', description: 'Read scanned pages or images with local OCR.' },
] as const

export type Tool = typeof tools[number]
