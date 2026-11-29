export function pageSelection(value: string, total: number) {
  const text = value.trim().toLowerCase()
  if (!text || text === 'all') return Array.from({ length: total }, (_, index) => index)
  if (text === 'odd' || text === 'even') {
    const parity = text === 'odd' ? 1 : 0
    return Array.from({ length: total }, (_, index) => index).filter(index => (index + 1) % 2 === parity)
  }
  const indices = new Set<number>()
  for (const range of text.split(',')) {
    const match = range.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!match) throw new Error('Enter page numbers or ranges, such as 1, 3-5.')
    const first = Number(match[1])
    const last = Number(match[2] || first)
    if (first < 1 || last < first || last > total) throw new Error('Select pages from 1 to ' + total + '.')
    for (let page = first; page <= last; page++) indices.add(page - 1)
  }
  return [...indices]
}

export function normalizeRotation(angle: number) {
  return ((angle % 360) + 360) % 360
}

export function moveItem<T>(items: readonly T[], from: number, to: number) {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return [...items]
  const result = [...items]
  result.splice(to, 0, ...result.splice(from, 1))
  return result
}

export const pageSizes = { A4: [595.28, 841.89], A3: [841.89, 1190.55], Letter: [612, 792] } as const
