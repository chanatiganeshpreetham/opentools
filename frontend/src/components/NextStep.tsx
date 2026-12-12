import { Link, useParams } from 'react-router-dom'
import { relatedFor } from '../lib/related'

/**
 * "What next?" links shown on a finished result. The tool is read from the route (/tools/:toolId),
 * so every tool that uses the shared result panel gets the block without wiring.
 */
export default function NextStep({ toolId }: { toolId?: string }) {
  const params = useParams()
  const id = toolId ?? params.toolId
  if (!id) return null
  const next = relatedFor({ id }, 3)
  if (next.length === 0) return null
  return (
    <nav aria-labelledby="next-step-h" className="mt-4 border-t border-green-800/40 pt-3">
      <h2 id="next-step-h" className="text-sm font-semibold text-green-950">
        Next step
      </h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {next.map((t) => (
          <li key={t.id}>
            <Link
              to={`/tools/${t.id}`}
              className="inline-flex min-h-11 items-center rounded-md border border-slate-500 bg-white px-4 py-1.5 text-sm font-medium hover:bg-slate-100"
            >
              {t.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
