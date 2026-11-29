export type Mode = 'Select' | 'Hand' | 'Text' | 'Image' | 'Draw' | 'Highlight' | 'Rectangle' | 'Circle' | 'Line' | 'Arrow' | 'Underline' | 'Strike through' | 'Stamp' | 'Comment' | 'Visual replacement' | 'Eraser' | 'Checkmark' | 'Cross'
export type Properties = {
  id: string
  label: string
  kind: string
  x: number
  y: number
  width: number
  height: number
  angle: number
  opacity: number
  color: string
  background: string
  text?: string
  textLabel?: string
  details?: string
  fontSize?: number
  fontFamily?: string
  fontWeight?: string
  fontStyle?: string
  textAlign?: string
  lineHeight?: number
  charSpacing?: number
  underline?: boolean
  href?: string
}
export type Layer = { id: string; label: string; kind: string }
