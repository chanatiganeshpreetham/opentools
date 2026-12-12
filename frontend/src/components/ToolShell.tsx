import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ToolDefinition } from '../api/client'
import { relatedFor } from '../lib/related'
import { catalog, groupLabel, groupOf } from '../lib/site/catalog'
import { toolDescription, toolTitle } from '../lib/site/meta'
import { recordRecent } from '../lib/site/saved'
import FavoriteButton from './FavoriteButton'
import ModeBadge from './ModeBadge'
import { useDocumentMeta } from './useDocumentMeta'

const KNOWN: ReadonlySet<string> = new Set(catalog.map((t) => t.id))

export const MODE_EXPLANATION: Record<ToolDefinition['processing_mode'], string> = {
  browser: 'Your files stay on your device. Nothing is uploaded.',
  backend: 'Your file is uploaded to our server and deleted after processing.',
  hybrid: 'Runs on your device unless you choose server processing.',
}

/** Tools that work on typed or pasted text, where "files" would be the wrong word. */
function isTextTool(tool: ToolDefinition): boolean {
  if (tool.processing_mode !== 'browser') return false
  if (tool.category !== 'developer') return false
  return !tool.input_formats.some((f) => f.startsWith('image/') || f === 'application/octet-stream')
}

export function modeExplanation(tool: ToolDefinition): string {
  return isTextTool(tool)
    ? 'Your text stays in this browser tab. Nothing is uploaded.'
    : MODE_EXPLANATION[tool.processing_mode]
}

/** Consistent layout for every tool page: heading, mode, the tool, limits, privacy, related tools. */
export default function ToolShell({
  tool,
  children,
}: {
  tool: ToolDefinition
  children?: ReactNode
}) {
  useDocumentMeta(toolTitle(tool), toolDescription(tool))
  useEffect(() => {
    if (tool.availability === 'available') recordRecent(tool.id, KNOWN)
  }, [tool.id, tool.availability])
  const related = relatedFor(tool, 4)
  return (
    <article>
      <nav aria-label="Breadcrumb" className="text-sm text-slate-700">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link to="/" className="inline-block min-h-8 py-1 underline">
              All tools
            </Link>
            <span aria-hidden="true"> / </span>
          </li>
          <li>
            <Link to={`/?cat=${groupOf(tool)}`} className="inline-block min-h-8 py-1 underline">
              {groupLabel(groupOf(tool))}
            </Link>
          </li>
        </ol>
      </nav>
      <div className="mt-3 flex items-start justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tool.name}</h1>
        <FavoriteButton id={tool.id} />
      </div>
      <p className="mt-1 max-w-3xl text-slate-700">{tool.description}</p>
      <p
        className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-300 bg-white px-3 py-2"
        data-testid="mode-line"
      >
        <ModeBadge mode={tool.processing_mode} />
        <span className="min-w-0 flex-1 basis-56 text-sm text-slate-700">
          {modeExplanation(tool)}
        </span>
      </p>
      {tool.availability === 'planned' && (
        <p className="mt-6 rounded-lg border border-amber-700 bg-amber-50 p-3 text-amber-900">
          This tool is planned and not implemented yet.
        </p>
      )}
      {children && (
        <section aria-label={tool.name} className="mt-6 min-h-[14rem]">
          {children}
        </section>
      )}
      <div className="mt-10 grid gap-x-8 gap-y-4 border-t border-slate-300 pt-6 md:grid-cols-2">
        <section aria-labelledby="limits-h">
          <h2 id="limits-h" className="font-semibold">
            Limits
          </h2>
          <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
            {tool.limits.max_file_mb && <li>Up to {tool.limits.max_file_mb} MB per file.</li>}
            {tool.limits.max_files && tool.multi_file && (
              <li>Up to {tool.limits.max_files} files.</li>
            )}
            {tool.limits.notes && <li>{tool.limits.notes}</li>}
          </ul>
        </section>
        <section aria-labelledby="privacy-h">
          <h2 id="privacy-h" className="font-semibold">
            Privacy and retention
          </h2>
          <p className="mt-1 text-sm text-slate-700">{tool.privacy}</p>
        </section>
      </div>
      {related.length > 0 && (
        <nav aria-labelledby="related-h" className="mt-6">
          <h2 id="related-h" className="font-semibold">
            Related tools
          </h2>
          <ul className="mt-1 flex flex-wrap gap-x-5 text-sm">
            {related.map((t) => (
              <li key={t.id}>
                <Link to={`/tools/${t.id}`} className="inline-block min-h-11 py-3 underline">
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </article>
  )
}
