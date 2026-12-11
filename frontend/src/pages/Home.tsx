import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, type ToolDefinition } from '../api/client'
import ModeBadge from '../components/ModeBadge'

export function filterTools(tools: ToolDefinition[], query: string): ToolDefinition[] {
  const q = query.trim().toLowerCase()
  if (!q) return tools
  return tools.filter((t) =>
    [t.name, t.description, t.category, t.id].some((s) => s.toLowerCase().includes(q)),
  )
}

export default function Home() {
  const [tools, setTools] = useState<ToolDefinition[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const ctrl = new AbortController()
    api
      .listTools(ctrl.signal)
      .then(setTools)
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(e instanceof ApiError ? e.message : 'Something went wrong.')
      })
    return () => ctrl.abort()
  }, [])

  const visible = useMemo(() => (tools ? filterTools(tools, query) : []), [tools, query])

  return (
    <section>
      <h1 className="text-2xl font-semibold">Free, private online tools</h1>
      <p className="mt-2 text-slate-700">
        Each tool says whether it runs in your browser or on the server.
      </p>
      <div className="mt-6">
        <label htmlFor="search" className="block text-sm font-medium">
          Search tools
        </label>
        <input
          id="search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mt-1 w-full max-w-md rounded border border-slate-400 bg-white px-3 py-2"
        />
      </div>
      {error && (
        <p role="alert" className="mt-6 rounded border border-red-700 bg-red-50 p-3 text-red-900">
          Could not load tools: {error}
        </p>
      )}
      {!tools && !error && <p className="mt-6">Loading tools…</p>}
      {tools && visible.length === 0 && <p className="mt-6">No tools match your search.</p>}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {visible.map((t) => (
          <li key={t.id} className="rounded border border-slate-300 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">
                <Link to={`/tools/${t.id}`} className="underline">
                  {t.name}
                </Link>
              </h2>
              <ModeBadge mode={t.processing_mode} />
            </div>
            <p className="mt-1 text-sm text-slate-700">{t.description}</p>
            {t.availability === 'planned' && (
              <p className="mt-2 text-xs font-medium text-amber-900">Planned — not available yet</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
