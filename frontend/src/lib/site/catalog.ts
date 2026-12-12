import type { ToolDefinition } from '../../api/client'
import raw from '../../generated/tools.json'

/**
 * Static tool catalogue, generated from the backend registry (backend/scripts/export_tools.py).
 * Reading it at build time means browser-only tools render even when the API is unreachable.
 */
export const catalog = raw as unknown as ToolDefinition[]

export type GroupId = 'pdf' | 'image' | 'data' | 'text' | 'developer' | 'business'

export interface Group {
  id: GroupId
  label: string
}

/** Fixed display order. Display groups are a frontend concern; the registry has no "text" category. */
export const GROUPS: Group[] = [
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Images' },
  { id: 'data', label: 'Spreadsheets and data' },
  { id: 'text', label: 'Text' },
  { id: 'developer', label: 'Developer' },
  { id: 'business', label: 'Business documents' },
]

/** Registry category `developer` tools that are shown in the "Text" display group. */
export const TEXT_TOOL_IDS: ReadonlySet<string> = new Set([
  'text-diff',
  'text-case-converter',
  'word-counter',
  'line-tools',
  'find-replace',
  'regex-tester',
])

export function groupOf(tool: ToolDefinition): GroupId {
  if (TEXT_TOOL_IDS.has(tool.id)) return 'text'
  return tool.category
}

export function groupLabel(id: GroupId): string {
  return GROUPS.find((g) => g.id === id)?.label ?? id
}

export function getTool(id: string | undefined, tools: ToolDefinition[] = catalog) {
  return id ? tools.find((t) => t.id === id) : undefined
}

/** Lower-case, strip diacritics, so "Café" matches "cafe". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
}

export interface Filter {
  q?: string
  group?: GroupId | 'all'
  localOnly?: boolean
}

export function filterTools(tools: ToolDefinition[], f: Filter = {}): ToolDefinition[] {
  const words = normalize(f.q ?? '')
    .split(/\s+/)
    .filter(Boolean)
  return tools.filter((t) => {
    if (f.group && f.group !== 'all' && groupOf(t) !== f.group) return false
    if (f.localOnly && t.processing_mode !== 'browser') return false
    if (words.length === 0) return true
    const hay = normalize([t.name, t.description, t.id, ...t.keywords].join(' '))
    return words.every((w) => hay.includes(w))
  })
}

export function groupTools(tools: ToolDefinition[]): { group: Group; tools: ToolDefinition[] }[] {
  return GROUPS.map((group) => ({
    group,
    tools: tools.filter((t) => groupOf(t) === group.id),
  })).filter((g) => g.tools.length > 0)
}

export function relatedTools(tool: ToolDefinition, n = 3, tools = catalog): ToolDefinition[] {
  const g = groupOf(tool)
  return tools
    .filter((t) => t.id !== tool.id && groupOf(t) === g && t.availability === 'available')
    .slice(0, n)
}
