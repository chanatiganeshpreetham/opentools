import type { ReactNode } from 'react'
import { CloudIcon } from './Icons'

/**
 * The one place a server-side tool says "this uploads your file". Short text first; the longer
 * explanation sits behind a native <details> disclosure (keyboard and screen-reader friendly).
 * It is shown before any file is chosen, and nothing is uploaded until the user presses the button.
 */
export default function ServerBanner({
  id,
  heading,
  children,
  details,
}: {
  id: string
  heading: string
  children: ReactNode
  details: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="rounded-lg border border-slate-400 bg-white p-4">
      <h2 id={id} className="flex flex-wrap items-center gap-2 text-base font-semibold">
        <span className="text-amber-900 [&>svg]:h-5 [&>svg]:w-5">
          <CloudIcon />
        </span>
        {heading}
      </h2>
      <p className="mt-2 text-sm text-slate-800">{children}</p>
      <details className="mt-1 text-sm text-slate-800">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium underline">
          Details
        </summary>
        <div className="mt-1 space-y-2">{details}</div>
      </details>
    </section>
  )
}
