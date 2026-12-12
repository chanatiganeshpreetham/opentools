import type { ToolDefinition } from '../api/client'
import { groupOf, type GroupId } from './site/catalog'

/**
 * Editorial curation for Home. These lists are chosen by the maintainers, not measured from usage:
 * the site has no analytics by design. Unknown or removed IDs are ignored, and any tool missing from
 * a list still appears after the curated ones (alphabetically), so adding a tool never hides it.
 */

export interface FeaturedJob {
  id: string
  /** Short verb-first label people recognise, shown on the tile. */
  label: string
}

/** The "Common jobs" strip, in display order. */
export const FEATURED_JOBS: FeaturedJob[] = [
  { id: 'merge-pdf', label: 'Merge PDF' },
  { id: 'optimize-pdf', label: 'Compress PDF' },
  { id: 'split-pdf', label: 'Split PDF' },
  { id: 'pdf-to-images', label: 'PDF to JPG' },
  { id: 'images-to-pdf', label: 'JPG to PDF' },
  { id: 'compress-image', label: 'Compress image' },
  { id: 'fill-pdf-form', label: 'Fill PDF form' },
  { id: 'protect-pdf', label: 'Protect PDF' },
  { id: 'unlock-pdf', label: 'Unlock PDF' },
  { id: 'edit-pdf', label: 'Edit / sign PDF' },
]

/** Most useful first, per display group. */
export const POPULAR_ORDER: Record<GroupId, string[]> = {
  pdf: [
    'merge-pdf',
    'optimize-pdf',
    'split-pdf',
    'fill-pdf-form',
    'edit-pdf',
    'organize-pdf',
    'pdf-to-images',
    'images-to-pdf',
    'rotate-pdf',
    'protect-pdf',
    'unlock-pdf',
    'delete-pdf-pages',
    'reorder-pdf',
    'pdf-extract-text',
    'pdf-page-numbers',
    'pdf-watermark',
    'crop-pdf',
    'pdf-metadata',
  ],
  image: [
    'compress-image',
    'resize-image',
    'convert-image',
    'crop-image',
    'rotate-flip-image',
    'remove-image-metadata',
    'watermark-image',
    'favicon-maker',
    'exif-viewer',
    'image-palette',
  ],
  data: [
    'csv-to-xlsx',
    'xlsx-to-csv',
    'merge-spreadsheets',
    'remove-duplicates',
    'clean-spreadsheet',
    'sort-filter-spreadsheet',
    'split-spreadsheet',
    'compare-spreadsheets',
  ],
  text: [
    'word-counter',
    'text-case-converter',
    'text-diff',
    'find-replace',
    'line-tools',
    'regex-tester',
  ],
  developer: [
    'json-formatter',
    'json-to-csv',
    'csv-to-json',
    'base64',
    'url-encode',
    'uuid-generator',
    'hash-generator',
    'password-generator',
    'qr-generator',
    'qr-reader',
    'timestamp-converter',
    'unit-converter',
    'percentage-calculator',
    'loan-calculator',
    'date-calculator',
  ],
  business: [],
}

/** How many tools a category shows on Home before "Show all". */
export const PER_GROUP_LIMIT = 8

/** Curated tools first (in list order), then the rest alphabetically by name. */
export function sortByPopularity(group: GroupId, tools: ToolDefinition[]): ToolDefinition[] {
  const order = POPULAR_ORDER[group]
  const rank = (t: ToolDefinition) => {
    const i = order.indexOf(t.id)
    return i < 0 ? order.length : i
  }
  return [...tools].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
  )
}

/** Tools of a group in curated order (convenience for tests and the header menu). */
export function curatedGroup(group: GroupId, tools: ToolDefinition[]): ToolDefinition[] {
  return sortByPopularity(
    group,
    tools.filter((t) => groupOf(t) === group),
  )
}
