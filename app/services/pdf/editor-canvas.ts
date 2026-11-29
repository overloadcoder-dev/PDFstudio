import { FabricObject, StaticCanvas, type Canvas } from 'fabric'
import type { CanvasState } from '../../stores/editor'
import type { Overlay } from '../../types/pdf'
import type { Matrix } from '../../utils/coordinates'
import { safeLink } from '../../utils/coordinates'
import { canvasBlob, type PDFPageProxy } from './render'

declare module 'fabric' {
  interface FabricObject { annotationId?: string; annotationLabel?: string; annotationKind?: string; href?: string }
  interface SerializedObjectProps { annotationId?: string; annotationLabel?: string; annotationKind?: string; href?: string }
}

FabricObject.customProperties = ['annotationId', 'annotationLabel', 'annotationKind', 'href']

export const identify = (object: FabricObject, kind: string, label = kind) =>
  object.set({ annotationId: crypto.randomUUID(), annotationKind: kind, annotationLabel: label })

export function snapshot(canvas: Canvas): CanvasState {
  return canvas.toJSON() as CanvasState
}

async function withArtwork<T>(state: CanvasState, width: number, height: number, scale: number, read: (canvas: StaticCanvas, surface: HTMLCanvasElement) => T | Promise<T>, signal?: AbortSignal) {
  const surface = document.createElement('canvas')
  const artwork = new StaticCanvas(surface, {
    width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)),
    viewportTransform: [scale, 0, 0, scale, 0, 0],
    enableRetinaScaling: false, renderOnAddRemove: false, skipOffscreen: false,
  })
  try {
    await artwork.loadFromJSON(state, undefined, { signal })
    signal?.throwIfAborted()
    artwork.renderAll()
    return await read(artwork, surface)
  } finally {
    await artwork.dispose()
    surface.width = surface.height = 0
  }
}

export async function drawPreviewAnnotations(state: CanvasState, screen: HTMLCanvasElement, width: number, height: number, signal: AbortSignal) {
  await withArtwork(state, width, height, screen.width / width, (_canvas, surface) => {
    screen.getContext('2d')?.drawImage(surface, 0, 0, screen.width, screen.height)
  }, signal)
}

function artworkBounds(surface: HTMLCanvasElement) {
  const { width, height } = surface
  const pixels = surface.getContext('2d')!.getImageData(0, 0, width, height).data
  let left = width, right = -1, top = height, bottom = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4 + 3
    let first = 0
    while (first < width && pixels[row + first * 4] === 0) first++
    if (first === width) continue
    let last = width - 1
    while (last > Math.max(first, right) && pixels[row + last * 4] === 0) last--
    left = Math.min(left, first)
    right = Math.max(right, last)
    top = Math.min(top, y)
    bottom = y
  }
  if (right < 0) return { left: 0, top: 0, width: 1, height: 1 }
  // Keep a transparent pixel around the artwork for readers that interpolate images.
  left = Math.max(0, left - 1)
  top = Math.max(0, top - 1)
  right = Math.min(width - 1, right + 1)
  bottom = Math.min(height - 1, bottom + 1)
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

export async function bakeOverlay(state: CanvasState, page: PDFPageProxy, signal?: AbortSignal): Promise<Overlay> {
  const { width, height, transform } = page.getViewport({ scale: 1 })
  const multiplier = Math.min(2, Math.sqrt(12_000_000 / (width * height)), 8192 / Math.max(width, height))
  return withArtwork(state, width, height, multiplier, async (canvas, surface) => {
    const bounds = artworkBounds(surface)
    const unitsX = width / surface.width, unitsY = height / surface.height
    const offsetX = bounds.left * unitsX, offsetY = bounds.top * unitsY
    const matrix: Matrix = [
      transform[0]!, transform[1]!, transform[2]!, transform[3]!, transform[4]! - offsetX, transform[5]! - offsetY,
    ]
    // Keep the same pixels and page scale while encoding only the visible artwork.
    const cropped = bounds.width !== surface.width || bounds.height !== surface.height
      ? document.createElement('canvas')
      : surface
    try {
      if (cropped !== surface) {
        cropped.width = bounds.width
        cropped.height = bounds.height
        cropped.getContext('2d')!.drawImage(surface, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height)
      }
      const png = await (await canvasBlob(cropped)).arrayBuffer()
      signal?.throwIfAborted()
      return {
        page: page.pageNumber - 1, png, width: bounds.width * unitsX, height: bounds.height * unitsY, transform: matrix,
        links: canvas.getObjects().flatMap(object => {
          const uri = safeLink(object.href || '')
          return uri ? [{ uri, corners: object.getCoords().map(({ x, y }) => [x - offsetX, y - offsetY] as const) }] : []
        }),
      }
    } finally { if (cropped !== surface) cropped.width = cropped.height = 0 }
  }, signal)
}
