import type { Matrix, Point } from '../utils/coordinates'

export type Binary = ArrayBuffer
export type Overlay = { page: number; png: Binary; width: number; height: number; transform: Matrix; links: { uri: string; corners: Point[] }[] }
export type ImagePage = { bytes: Binary; width: number; height: number; png?: boolean }
export type PageRow = { source: number; page: number; rotation: number; width?: number; height?: number }
export type Field = { name: string; kind: 'text' | 'checkbox' | 'radio' | 'list' | 'dropdown' | 'unsupported'; value: string | boolean; options?: string[]; readOnly: boolean }
export type Metadata = { title: string; author: string; subject: string; keywords: string; creator: string; producer: string }
export type PageRange = { range: string }
export type SizeOptions = { width: number; height: number }
export type PdfRequest =
  | { op: 'blank'; size: SizeOptions }
  | { op: 'overlay'; source: Binary; overlays: Overlay[]; title?: string }
  | { op: 'add-pages'; source: Binary; sizes: readonly SizeOptions[] }
  | { op: 'optimize'; source: Binary }
  | { op: 'merge'; sources: Binary[] }
  | { op: 'organize'; sources: Binary[]; rows: PageRow[] }
  | { op: 'extract' | 'split'; source: Binary; range: string }
  | { op: 'rotate'; source: Binary; range: string; angle: number }
  | { op: 'crop'; source: Binary; range: string; margins: [number, number, number, number] }
  | { op: 'resize'; source: Binary; range: string; size: SizeOptions }
  | { op: 'watermark'; source: Binary; range: string; text: string; opacity: number }
  | { op: 'numbers'; source: Binary; range: string; start: number; header: string; footer: string }
  | { op: 'inspect-form'; source: Binary }
  | { op: 'fill'; source: Binary; values: Record<string, string | boolean>; flatten: boolean; clear: boolean }
  | { op: 'inspect-metadata'; source: Binary }
  | { op: 'metadata'; source: Binary; fields: Metadata; removePacket: boolean }
  | { op: 'raster-pdf'; images: ImagePage[] }
  | { op: 'image-pdf'; images: ImagePage[]; size: SizeOptions; margin: number; perPage: number; align: string }
  | { op: 'text-pdf'; text: string; markdown: boolean; size: SizeOptions }
export type PdfResponse = Binary | Binary[] | { fields: Field[] } | { metadata: Metadata; packet: string }
