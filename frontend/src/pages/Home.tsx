import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ToolDefinition } from '../api/client'
import ToolCard from '../components/ToolCard'
import { useDocumentMeta } from '../components/useDocumentMeta'
import {
  catalog,
  filterTools,
  GROUPS,
  groupOf,
  groupTools,
  type GroupId,
} from '../lib/site/catalog'
import { HOME_DESCRIPTION, HOME_TITLE } from '../lib/site/meta'
import {
  FAVORITES_KEY,
  MAX_FAVORITES,
  MAX_RECENT,
  RECENT_KEY,
  useSavedIds,
} from '../lib/site/saved'

export { filterTools }

const KNOWN: ReadonlySet<string> = new Set(catalog.map((t) => t.id))

/** True when a bare-key shortcut must not fire (the user is typing, or a modifier is held). */
export function isTypingTarget(
  e: Pick<KeyboardEvent, 'target' | 'ctrlKey' | 'metaKey' | 'altKey'>,
) {
  if (e.ctrlKey || e.metaKey || e.altKey) return true
  const t = e.target as HTMLElement | null
  if (!t || !t.tagName) return false
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)
}

export default function Home() {
  useDocumentMeta(HOME_TITLE, HOME_DESCRIPTION)
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const catParam = params.get('cat') ?? 'all'
  const cat: GroupId | 'all' = GROUPS.some((g) => g.id === catParam) ? (catParam as GroupId) : 'all'
  const localOnly = params.get('local') === '1'
  const searchRef = useRef<HTMLInputElement>(null)

  const update = (next: { q?: string; cat?: string; local?: boolean }) => {
    const p = new URLSearchParams(params)
    const set = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k))
    if ('q' in next) set('q', next.q ?? null)
    if ('cat' in next) set('cat', next.cat && next.cat !== 'all' ? next.cat : null)
    if ('local' in next) set('local', next.local ? '1' : null)
    setParams(p, { replace: true })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !isTypingTarget(e)) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const available = useMemo(() => catalog.filter((t) => t.availability === 'available'), [])
  const planned = useMemo(() => catalog.filter((t) => t.availability === 'planned'), [])
  const visible = useMemo(
    () => filterTools(available, { q, group: cat, localOnly }),
    [available, q, cat, localOnly],
  )
  const sections = useMemo(() => groupTools(visible), [visible])
  const filtering = q.trim() !== '' || cat !== 'all' || localOnly

  const favIds = useSavedIds(FAVORITES_KEY, KNOWN, MAX_FAVORITES)
  const recentIds = useSavedIds(RECENT_KEY, KNOWN, MAX_RECENT)
  const byId = (ids: string[]) =>
    ids.map((id) => available.find((t) => t.id === id)).filter((t): t is ToolDefinition => !!t)
  const favs = byId(favIds)
  const recents = byId(recentIds).slice(0, MAX_RECENT)

  const chips: { id: GroupId | 'all'; label: string }[] = [
    { id: 'all', label: 'All' },
    ...GROUPS.filter((g) => available.some((t) => groupOf(t) === g.id)),
  ]
  const chipCls = (on: boolean) =>
    `min-h-11 rounded border px-3 py-1.5 text-sm ${on ? 'border-blue-800 bg-blue-800 text-[#ffffff]' : 'border-slate-500 bg-white hover:bg-slate-100'}`

  return (
    <section>
      <h1 className="text-2xl font-semibold">Free, private online tools</h1>
      <p className="mt-2 text-slate-700">
        PDF, image, spreadsheet, text and developer tools. Each one says whether it runs in your
        browser or on the server.
      </p>

      <div className="mt-6" role="search">
        <label htmlFor="search" className="block text-sm font-medium">
          Search tools
        </label>
        <input
          id="search"
          ref={searchRef}
          type="search"
          value={q}
          placeholder="Try “excel”, “jpg” or “merge”"
          onChange={(e) => update({ q: e.target.value })}
          className="mt-1 min-h-11 w-full max-w-md rounded border border-slate-500 bg-white px-3 py-2"
        />
        <p className="mt-1 text-xs text-slate-700">
          Press <kbd className="rounded border border-slate-400 px-1">/</kbd> to jump to search.
        </p>
      </div>

      <div
        className="mt-4 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filter by category"
      >
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={cat === c.id}
            className={chipCls(cat === c.id)}
            onClick={() => update({ cat: c.id })}
          >
            {c.label}
          </button>
        ))}
        <label className="ml-2 flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={localOnly}
            onChange={(e) => update({ local: e.target.checked })}
          />
          Runs in your browser
        </label>
      </div>

      <p role="status" aria-live="polite" className="mt-4 text-sm text-slate-700">
        {visible.length === 1 ? '1 tool' : `${visible.length} tools`}
        {filtering ? ' match your filters' : ''}
      </p>

      {visible.length === 0 && (
        <div className="mt-4 rounded border border-slate-300 bg-white p-4">
          <p>No tools match {q.trim() ? `“${q.trim()}”` : 'these filters'}.</p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-slate-500 px-3 text-sm"
            onClick={() => setParams(new URLSearchParams(), { replace: true })}
          >
            Clear search and filters
          </button>
        </div>
      )}

      {!filtering && favs.length > 0 && (
        <section aria-labelledby="fav-h" className="mt-8">
          <h2 id="fav-h" className="text-lg font-semibold">
            Favourites
          </h2>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {favs.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </ul>
        </section>
      )}
      {!filtering && recents.length > 0 && (
        <section aria-labelledby="recent-h" className="mt-8">
          <h2 id="recent-h" className="text-lg font-semibold">
            Recently used
          </h2>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {recents.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </ul>
        </section>
      )}

      {sections.map(({ group, tools }) => (
        <section key={group.id} aria-labelledby={`g-${group.id}`} className="mt-8">
          <h2 id={`g-${group.id}`} className="text-lg font-semibold">
            {group.label}{' '}
            <span className="text-sm font-normal text-slate-700">({tools.length})</span>
          </h2>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {tools.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </ul>
        </section>
      ))}

      {planned.length > 0 && (
        <details className="mt-10">
          <summary className="cursor-pointer font-semibold">
            Coming later ({planned.length})
          </summary>
          <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">
            {planned.map((t) => (
              <li key={t.id}>{t.name}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
