import type { ToolDefinition } from '../api/client'
import { catalog, groupOf } from './site/catalog'

/**
 * Hand-picked "what would I do next?" tools, 3 to 4 per tool, most useful first.
 * A tool without an entry falls back to other tools in its own group (see relatedFor).
 */
export const RELATED: Record<string, string[]> = {
  'merge-pdf': ['organize-pdf', 'reorder-pdf', 'optimize-pdf', 'pdf-page-numbers'],
  'organize-pdf': ['optimize-pdf', 'pdf-page-numbers', 'protect-pdf', 'split-pdf'],
  'fill-pdf-form': ['edit-pdf', 'protect-pdf', 'optimize-pdf', 'pdf-metadata'],
  'edit-pdf': ['fill-pdf-form', 'pdf-watermark', 'pdf-page-numbers', 'protect-pdf'],
  'sign-pdf': ['edit-pdf', 'fill-pdf-form', 'protect-pdf', 'optimize-pdf'],
  'split-pdf': ['organize-pdf', 'merge-pdf', 'delete-pdf-pages', 'rotate-pdf'],
  'optimize-pdf': ['protect-pdf', 'split-pdf', 'merge-pdf', 'fill-pdf-form'],
  'rotate-pdf': ['organize-pdf', 'reorder-pdf', 'merge-pdf', 'optimize-pdf'],
  'reorder-pdf': ['organize-pdf', 'merge-pdf', 'delete-pdf-pages', 'pdf-page-numbers'],
  'delete-pdf-pages': ['organize-pdf', 'reorder-pdf', 'split-pdf', 'merge-pdf'],
  'crop-pdf': ['rotate-pdf', 'optimize-pdf', 'merge-pdf', 'pdf-to-images'],
  'pdf-to-images': ['images-to-pdf', 'compress-image', 'convert-image', 'resize-image'],
  'images-to-pdf': ['merge-pdf', 'optimize-pdf', 'protect-pdf', 'pdf-to-images'],
  'pdf-extract-text': ['word-counter', 'text-diff', 'find-replace', 'split-pdf'],
  'pdf-page-numbers': ['merge-pdf', 'edit-pdf', 'pdf-watermark', 'optimize-pdf'],
  'pdf-watermark': ['pdf-page-numbers', 'edit-pdf', 'protect-pdf', 'optimize-pdf'],
  'pdf-metadata': ['optimize-pdf', 'protect-pdf', 'remove-image-metadata', 'merge-pdf'],
  'protect-pdf': ['unlock-pdf', 'edit-pdf', 'optimize-pdf', 'pdf-metadata'],
  'unlock-pdf': ['merge-pdf', 'optimize-pdf', 'split-pdf', 'protect-pdf'],
  'compress-image': ['resize-image', 'convert-image', 'images-to-pdf', 'remove-image-metadata'],
  'resize-image': ['compress-image', 'crop-image', 'convert-image', 'images-to-pdf'],
  'convert-image': ['compress-image', 'resize-image', 'images-to-pdf', 'remove-image-metadata'],
  'crop-image': ['resize-image', 'compress-image', 'rotate-flip-image', 'convert-image'],
  'rotate-flip-image': ['crop-image', 'resize-image', 'compress-image', 'images-to-pdf'],
  'remove-image-metadata': ['exif-viewer', 'compress-image', 'resize-image', 'convert-image'],
  'exif-viewer': ['remove-image-metadata', 'compress-image', 'resize-image', 'convert-image'],
  'watermark-image': ['compress-image', 'resize-image', 'convert-image', 'images-to-pdf'],
  'favicon-maker': ['resize-image', 'convert-image', 'crop-image', 'compress-image'],
  'image-palette': ['color-converter', 'resize-image', 'crop-image', 'convert-image'],
  'json-formatter': ['json-to-csv', 'json-path-query', 'json-diff-patch', 'data-format-converter'],
  'json-to-csv': ['csv-to-xlsx', 'csv-to-json', 'json-formatter', 'csv-statistics'],
  'csv-to-json': ['json-to-csv', 'json-formatter', 'csv-to-xlsx', 'csv-statistics'],
  base64: ['url-encode', 'hash-generator', 'jwt-decoder', 'html-entities'],
  'url-encode': ['base64', 'html-entities', 'hash-generator', 'qr-generator'],
  'uuid-generator': ['password-generator', 'hash-generator', 'timestamp-converter', 'base64'],
  'hash-generator': ['hmac-generator', 'file-checksum', 'base64', 'password-generator'],
  'text-diff': ['find-replace', 'line-tools', 'word-counter', 'json-diff-patch'],
  'csv-to-xlsx': ['xlsx-to-csv', 'clean-spreadsheet', 'remove-duplicates', 'merge-spreadsheets'],
  'xlsx-to-csv': ['csv-to-xlsx', 'csv-to-json', 'clean-spreadsheet', 'split-spreadsheet'],
  'merge-spreadsheets': [
    'remove-duplicates',
    'clean-spreadsheet',
    'sort-filter-spreadsheet',
    'xlsx-to-csv',
  ],
  'remove-duplicates': [
    'clean-spreadsheet',
    'sort-filter-spreadsheet',
    'compare-spreadsheets',
    'csv-to-xlsx',
  ],
  'clean-spreadsheet': [
    'remove-duplicates',
    'sort-filter-spreadsheet',
    'merge-spreadsheets',
    'csv-to-xlsx',
  ],
  'sort-filter-spreadsheet': [
    'remove-duplicates',
    'split-spreadsheet',
    'xlsx-to-csv',
    'clean-spreadsheet',
  ],
  'split-spreadsheet': [
    'merge-spreadsheets',
    'sort-filter-spreadsheet',
    'xlsx-to-csv',
    'csv-to-xlsx',
  ],
  'compare-spreadsheets': [
    'remove-duplicates',
    'merge-spreadsheets',
    'clean-spreadsheet',
    'text-diff',
  ],
  'html-to-markdown': ['markdown-preview', 'markdown-to-pdf', 'html-entities', 'find-replace'],
  'markdown-to-pdf': ['markdown-preview', 'html-to-markdown', 'word-counter', 'merge-pdf'],
  'markdown-preview': ['markdown-to-pdf', 'html-to-markdown', 'text-diff', 'word-counter'],
  'word-counter': ['text-case-converter', 'text-diff', 'find-replace', 'line-tools'],
  'text-case-converter': ['word-counter', 'find-replace', 'line-tools', 'text-diff'],
  'find-replace': ['regex-tester', 'line-tools', 'text-diff', 'text-case-converter'],
  'line-tools': ['find-replace', 'text-diff', 'word-counter', 'text-case-converter'],
  'regex-tester': ['find-replace', 'text-diff', 'line-tools', 'word-counter'],
  'qr-generator': ['qr-reader', 'url-encode', 'favicon-maker', 'resize-image'],
  'qr-reader': ['qr-generator', 'url-encode', 'resize-image', 'crop-image'],
}

/**
 * Next-step tools for a tool: the hand-picked list (existing, available, never itself), topped up
 * from the same group if the list is short or an entry has been removed.
 */
export function relatedFor(
  tool: Pick<ToolDefinition, 'id'>,
  n = 4,
  tools: ToolDefinition[] = catalog,
): ToolDefinition[] {
  const byId = new Map(tools.filter((t) => t.availability === 'available').map((t) => [t.id, t]))
  const picked: ToolDefinition[] = []
  for (const id of RELATED[tool.id] ?? []) {
    const t = byId.get(id)
    if (t && t.id !== tool.id && !picked.includes(t)) picked.push(t)
  }
  if (picked.length < 3) {
    const self = byId.get(tool.id)
    const g = self ? groupOf(self) : undefined
    for (const t of byId.values()) {
      if (picked.length >= n) break
      if (t.id !== tool.id && !picked.includes(t) && (!g || groupOf(t) === g)) picked.push(t)
    }
  }
  return picked.slice(0, n)
}
