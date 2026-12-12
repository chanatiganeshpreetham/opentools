import { Suspense } from 'react'
import { getTool } from '../lib/site/catalog'
import ToolShell from '../components/ToolShell'
import NotFound from './NotFound'
import { useParams } from 'react-router-dom'
import { toolComponents } from '../tools'

export default function ToolPage() {
  const { toolId } = useParams()
  const tool = getTool(toolId)
  if (!tool) return <NotFound what="tool" />
  const Tool = tool.availability === 'available' ? toolComponents[tool.id] : undefined
  return (
    <ToolShell tool={tool}>
      {Tool && (
        <Suspense fallback={<p>Loading tool…</p>}>
          <Tool />
        </Suspense>
      )}
    </ToolShell>
  )
}
