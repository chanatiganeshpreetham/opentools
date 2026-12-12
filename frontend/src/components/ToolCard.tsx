import { Link } from 'react-router-dom'
import type { ToolDefinition } from '../api/client'
import { groupLabel, groupOf } from '../lib/site/catalog'
import FavoriteButton from './FavoriteButton'
import ModeBadge from './ModeBadge'

/**
 * The whole card is one link (the title link is stretched over the card); the favourite button sits
 * above it. `data-tool-link` lets the search box move focus between results with the arrow keys.
 */
export default function ToolCard({ tool }: { tool: ToolDefinition }) {
  return (
    <li className="ot-card relative flex flex-col rounded-lg border border-slate-300 bg-white p-4 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold leading-snug">
          <Link
            to={`/tools/${tool.id}`}
            data-tool-link
            className="after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none"
          >
            {tool.name}
          </Link>
        </h3>
        <div className="relative z-[1] -mt-2 -mr-2 shrink-0">
          <FavoriteButton id={tool.id} name={tool.name} />
        </div>
      </div>
      <p className="mt-1 flex-1 text-sm text-slate-700">{tool.description}</p>
      <p className="mt-3 flex items-center gap-2 text-xs text-slate-700">
        <ModeBadge mode={tool.processing_mode} />
        <span>{groupLabel(groupOf(tool))}</span>
      </p>
    </li>
  )
}
