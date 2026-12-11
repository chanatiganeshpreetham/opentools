import { PdfError } from './errors'

/**
 * Parse a page specification such as "1-3, 5, 8-" into 0-based page indices.
 * Pages are 1-based for users. "8-" means 8 to the last page. Whitespace is ignored.
 * Out-of-range, reversed, zero or non-numeric parts raise PdfError('range').
 */
export function parsePageSpec(
  spec: string,
  pageCount: number,
  opts: { allowDuplicates?: boolean } = {},
): number[] {
  const parts = parseGroups(spec, pageCount)
  const flat = parts.flat()
  if (opts.allowDuplicates) return flat
  return [...new Set(flat)]
}

/** Like parsePageSpec but keeps each comma-separated part as its own group (used for split). */
export function parseGroups(spec: string, pageCount: number): number[][] {
  const cleaned = spec.replace(/\s+/g, '')
  if (!cleaned) throw new PdfError('range', 'Enter at least one page or range, for example 1-3,5.')
  const groups: number[][] = []
  for (const part of cleaned.split(',')) {
    if (part === '') throw new PdfError('range', 'Remove the extra comma in the page list.')
    const m = /^(\d+)(?:(-)(\d*))?$/.exec(part)
    if (!m) throw new PdfError('range', `"${part}" is not a valid page or range.`)
    const start = Number(m[1])
    const end = m[2] ? (m[3] === '' ? pageCount : Number(m[3])) : start
    if (start < 1 || end < 1) throw new PdfError('range', 'Page numbers start at 1.')
    if (start > pageCount || end > pageCount)
      throw new PdfError(
        'range',
        `This PDF has ${pageCount} page${pageCount === 1 ? '' : 's'}; "${part}" is out of range.`,
      )
    if (end < start)
      throw new PdfError('range', `"${part}" goes backwards. Write ranges from low to high.`)
    const g: number[] = []
    for (let p = start; p <= end; p++) g.push(p - 1)
    groups.push(g)
  }
  return groups
}

/** A new page order must list every page exactly once. Returns 0-based indices. */
export function parseOrder(spec: string, pageCount: number): number[] {
  const order = parsePageSpec(spec, pageCount, { allowDuplicates: true })
  if (order.length !== pageCount || new Set(order).size !== pageCount) {
    const seen = new Set(order)
    const missing = Array.from({ length: pageCount }, (_, i) => i).filter((i) => !seen.has(i))
    const dup = order.length !== seen.size
    throw new PdfError(
      'range',
      dup
        ? 'Each page must appear exactly once; some pages are repeated.'
        : `List every page exactly once. Missing: ${missing
            .slice(0, 10)
            .map((i) => i + 1)
            .join(', ')}${missing.length > 10 ? '…' : ''}.`,
    )
  }
  return order
}
