import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { ToolDefinition } from '../api/client'
import { CheckIcon, CloudIcon, LockIcon, SearchIcon } from '../components/Icons'
import ToolCard from '../components/ToolCard'
import { useDocumentMeta } from '../components/useDocumentMeta'
import { FEATURED_JOBS, PER_GROUP_LIMIT, sortByPopularity } from '../lib/curation'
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
  clearSaved,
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
  const sections = useMemo(
    () =>
      groupTools(visible).map(({ group, tools }) => ({
        group,
        tools: sortByPopularity(group.id, tools),
      })),
    [visible],
  )
  const filtering = q.trim() !== '' || cat !== 'all' || localOnly
  // Unfiltered Home shows the top few per category; "Show all" expands one category at a time.
  const [expanded, setExpanded] = useState<ReadonlySet<GroupId>>(new Set())
  const toggleGroup = (id: GroupId) =>
    setExpanded((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const jobs = FEATURED_JOBS.map((j) => ({
    ...j,
    tool: available.find((t) => t.id === j.id),
  })).filter((j): j is typeof j & { tool: ToolDefinition } => !!j.tool)
  const localCount = available.filter((t) => t.processing_mode === 'browser').length

  const favIds = useSavedIds(FAVORITES_KEY, KNOWN, MAX_FAVORITES)
  const recentIds = useSavedIds(RECENT_KEY, KNOWN, MAX_RECENT)
  const byId = (ids: string[]) =>
    ids.map((id) => available.find((t) => t.id === id)).filter((t): t is ToolDefinition => !!t)
  const favs = byId(favIds)
  const recents = byId(recentIds).slice(0, 4)

  const chips: { id: GroupId | 'all'; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: available.length },
    ...GROUPS.filter((g) => available.some((t) => groupOf(t) === g.id)).map((g) => ({
      ...g,
      count: available.filter((t) => groupOf(t) === g.id).length,
    })),
  ]
  const chipCls = (on: boolean) =>
    `min-h-11 shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium ${on ? 'border-blue-800 bg-blue-800 text-[#ffffff]' : 'border-slate-500 bg-white hover:bg-slate-100'}`

  // Keyboard path to a tool: Enter opens the first match, Down moves into the results, Up/Down walk them.
  const navigate = useNavigate()
  const links = () =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>('#results a[data-tool-link]'))
  const onSearchKey = (e: ReactKeyEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && q.trim() && visible[0]) {
      e.preventDefault()
      navigate(`/tools/${visible[0].id}`)
    } else if (e.key === 'ArrowDown') {
      const first = links()[0]
      if (first) {
        e.preventDefault()
        first.focus()
      }
    } else if (e.key === 'Escape' && q) {
      update({ q: '' })
    }
  }
  const onResultsKey = (e: ReactKeyEvent<HTMLElement>) => {
    if (!q.trim() || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    const all = links()
    const i = all.indexOf(e.target as HTMLAnchorElement)
    if (i < 0) return
    e.preventDefault()
    if (e.key === 'ArrowDown') all[i + 1]?.focus()
    else if (i === 0) searchRef.current?.focus()
    else all[i - 1]?.focus()
  }

  const compactLink =
    'inline-flex min-h-11 items-center rounded-full border border-slate-400 bg-white px-4 text-sm font-medium hover:border-blue-700 hover:underline'

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        Fix a PDF or image in seconds. Free, no sign-up.
      </h1>
      <p className="mt-2 max-w-2xl text-base text-slate-700 sm:text-lg">
        Merge, split, compress and convert files. Most tools run in your browser, so your files stay
        on your device.
      </p>

      <div className="mt-5" role="search">
        <label htmlFor="search" className="block text-sm font-medium">
          Search tools
        </label>
        <div className="relative mt-1 max-w-xl">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-600">
            <SearchIcon />
          </span>
          <input
            id="search"
            ref={searchRef}
            type="search"
            value={q}
            enterKeyHint="go"
            autoComplete="off"
            placeholder="compress pdf, jpg to pdf, merge"
            onChange={(e) => update({ q: e.target.value })}
            onKeyDown={onSearchKey}
            className="min-h-12 w-full rounded-lg border border-slate-500 bg-white py-2 pr-3 pl-10 text-base"
          />
        </div>
        <p className="mt-1 hidden text-xs text-slate-700 sm:block">
          Tip: press <kbd className="rounded border border-slate-400 px-1">/</kbd> to search. Enter
          opens the first match.
        </p>
      </div>

      {!filtering && (
        <section aria-labelledby="jobs-h" className="mt-6">
          <h2 id="jobs-h" className="text-xl font-semibold">
            Common jobs
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {jobs.map(({ id, label, tool }) => (
              <li key={id}>
                <Link
                  to={`/tools/${id}`}
                  className="ot-card flex h-full min-h-20 flex-col justify-between rounded-lg border border-slate-300 bg-white p-3 transition-colors hover:border-blue-700"
                >
                  <span className="font-semibold leading-snug">{label}</span>
                  <span className="mt-2 flex items-center gap-1 text-xs text-slate-700">
                    <span className="[&>svg]:h-3.5 [&>svg]:w-3.5">
                      {tool.processing_mode === 'browser' ? <LockIcon /> : <CloudIcon />}
                    </span>
                    {tool.processing_mode === 'browser'
                      ? 'On your device'
                      : 'Uploads to our server'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3">
            <a
              href="#categories"
              className="inline-flex min-h-11 items-center font-medium underline"
              onClick={(e) => {
                e.preventDefault()
                document.getElementById('categories')?.scrollIntoView()
                history.replaceState(null, '', '#categories')
              }}
            >
              More tools
            </a>
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-800">
            <li className="flex items-center gap-2">
              <span className="text-green-800">
                <CheckIcon />
              </span>
              No account, no watermark
            </li>
            <li className="flex items-center gap-2">
              <span className="text-green-800">
                <LockIcon />
              </span>
              {localCount} of {available.length} tools never upload your files
            </li>
          </ul>
        </section>
      )}

      <div
        id="categories"
        className="mt-8 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible"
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
            <span aria-hidden="true" className="ml-1.5 text-xs font-normal opacity-80">
              {c.count}
            </span>
          </button>
        ))}
      </div>
      <label className="mt-1 flex min-h-11 w-fit items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={localOnly}
          onChange={(e) => update({ local: e.target.checked })}
        />
        Runs in your browser
      </label>

      <p
        role="status"
        aria-live="polite"
        className={filtering ? 'mt-3 min-h-5 text-sm text-slate-700' : 'sr-only'}
      >
        {visible.length === 1 ? '1 tool' : `${visible.length} tools`}
        {filtering ? ' match your filters' : ''}
      </p>

      {visible.length === 0 && (
        <div className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
          <p>No tools match {q.trim() ? `“${q.trim()}”` : 'these filters'}.</p>
          <p className="mt-1 text-sm text-slate-700">
            Try a shorter word, a file type such as “pdf” or “csv”, or clear the filters.
          </p>
          <button
            type="button"
            className="mt-3 min-h-11 rounded-md border border-slate-500 px-4 text-sm font-medium"
            onClick={() => setParams(new URLSearchParams(), { replace: true })}
          >
            Clear search and filters
          </button>
        </div>
      )}

      <div id="results" onKeyDown={onResultsKey}>
        {!filtering && favs.length > 0 && (
          <section aria-labelledby="fav-h" className="mt-6">
            <h2 id="fav-h" className="text-xl font-semibold">
              Favourites
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {favs.map((t) => (
                <li key={t.id}>
                  <Link to={`/tools/${t.id}`} className={compactLink}>
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!filtering && recents.length > 0 && (
          <section aria-labelledby="recent-h" className="mt-6">
            <div className="flex items-center gap-3">
              <h2 id="recent-h" className="text-xl font-semibold">
                Recently used
              </h2>
              <button type="button" className="min-h-11 text-sm underline" onClick={clearSaved}>
                Clear
              </button>
            </div>
            <ul className="mt-1 flex flex-wrap gap-2">
              {recents.map((t) => (
                <li key={t.id}>
                  <Link to={`/tools/${t.id}`} className={compactLink}>
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sections.map(({ group, tools }) => {
          const open = filtering || expanded.has(group.id)
          const shown = open ? tools : tools.slice(0, PER_GROUP_LIMIT)
          return (
            <section key={group.id} aria-labelledby={`g-${group.id}`} className="mt-8">
              <h2 id={`g-${group.id}`} className="text-xl font-semibold">
                {group.label}{' '}
                <span className="text-sm font-normal text-slate-700">({tools.length})</span>
              </h2>
              <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </ul>
              {!filtering && tools.length > PER_GROUP_LIMIT && (
                <button
                  type="button"
                  aria-expanded={open}
                  className="mt-3 min-h-11 rounded-md border border-slate-500 bg-white px-4 text-sm font-medium hover:bg-slate-100"
                  onClick={() => toggleGroup(group.id)}
                >
                  {open ? `Show fewer ${group.label} tools` : `Show all ${tools.length}`}
                </button>
              )}
            </section>
          )
        })}
      </div>

      {planned.length > 0 && (
        <details className="mt-10">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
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
