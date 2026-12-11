import { Suspense, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type ToolDefinition } from '../api/client'
import ModeBadge from '../components/ModeBadge'
import { toolComponents } from '../tools'

export default function ToolPage() {
  const { toolId } = useParams()
  const [tools, setTools] = useState<ToolDefinition[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    api
      .listTools(ctrl.signal)
      .then(setTools)
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true)
      })
    return () => ctrl.abort()
  }, [])

  if (failed) return <p role="alert">Could not load this tool.</p>
  if (!tools) return <p>Loading…</p>
  const tool = tools.find((t) => t.id === toolId)
  if (!tool)
    return (
      <p>
        Tool not found.{' '}
        <Link to="/" className="underline">
          Back to all tools
        </Link>
      </p>
    )

  const Tool = tool.availability === 'available' ? toolComponents[tool.id] : undefined

  return (
    <article>
      <Link to="/" className="text-sm underline">
        ← All tools
      </Link>
      <h1 className="mt-3 text-2xl font-semibold">{tool.name}</h1>
      <p className="mt-1">
        <ModeBadge mode={tool.processing_mode} />
      </p>
      <p className="mt-3 text-slate-700">{tool.description}</p>
      <h2 className="mt-6 font-semibold">Privacy and retention</h2>
      <p className="text-slate-700">{tool.privacy}</p>
      {Tool && (
        <section aria-label={tool.name} className="mt-6">
          <Suspense fallback={<p>Loading tool…</p>}>
            <Tool />
          </Suspense>
        </section>
      )}
      {tool.limits.notes && (
        <p className="mt-6 text-sm text-slate-700">Limits: {tool.limits.notes}</p>
      )}
      {tool.availability === 'planned' && (
        <p className="mt-6 rounded border border-amber-700 bg-amber-50 p-3 text-amber-900">
          This tool is planned and not implemented yet.
        </p>
      )}
    </article>
  )
}
