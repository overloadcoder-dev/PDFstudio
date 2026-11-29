export type Point = readonly [number, number]
export type Matrix = readonly [number, number, number, number, number, number]

export function toPDFPoint([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point {
  const determinant = a * d - b * c
  if (!determinant) throw new Error('Invalid PDF page transform.')
  return [(d * (x - e) - c * (y - f)) / determinant, (a * (y - f) - b * (x - e)) / determinant]
}

export function overlayPlacement(transform: Matrix, width: number, height: number) {
  const [x, y] = toPDFPoint(transform, [0, height])
  const [rightX, rightY] = toPDFPoint(transform, [width, height])
  const [topX, topY] = toPDFPoint(transform, [0, 0])
  return {
    x, y,
    width: Math.hypot(rightX - x, rightY - y), height: Math.hypot(topX - x, topY - y),
    angle: Math.atan2(rightY - y, rightX - x) * 180 / Math.PI,
  }
}

export function linkBounds(transform: Matrix, points: Point[]) {
  const corners = points.map(point => toPDFPoint(transform, point))
  const x = corners.map(point => point[0])
  const y = corners.map(point => point[1])
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const
}

export function safeLink(value: string) {
  try { const url = new URL(value); return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : '' }
  catch { return '' }
}
