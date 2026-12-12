import { Link } from 'react-router-dom'
import type { ToolDefinition } from '../api/client'
import FavoriteButton from './FavoriteButton'
import ModeBadge from './ModeBadge'

export default function ToolCard({ tool }: { tool: ToolDefinition }) {
  return (
    <li className="rounded border border-slate-300 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">
          <Link to={`/tools/${tool.id}`} className="underline">
            {tool.name}
          </Link>
        </h3>
        <div className="-mt-2 -mr-2 flex items-center gap-1">
          <ModeBadge mode={tool.processing_mode} />
          <FavoriteButton id={tool.id} name={tool.name} />
        </div>
      </div>
      <p className="mt-1 text-sm text-slate-700">{tool.description}</p>
    </li>
  )
}
