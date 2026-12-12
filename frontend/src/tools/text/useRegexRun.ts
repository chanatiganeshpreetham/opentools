import { useEffect, useState } from 'react'
import type { RegexFailure, RegexRequest, RegexResult } from '../../lib/text/regexCore'
import { runRegexInWorker } from '../../lib/text/regexRunner'

export type RegexState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; result: RegexResult }
  | { status: 'error'; message: string }

/** Debounced regex run in a worker with a time-out; a newer request cancels the previous one. */
export function useRegexRun(req: RegexRequest | null): RegexState {
  const [state, setState] = useState<RegexState>({ status: 'idle' })
  const key = req ? JSON.stringify(req) : ''
  useEffect(() => {
    if (!key) return
    const request = JSON.parse(key) as RegexRequest
    let live = true
    let cancel = () => {}
    const t = setTimeout(() => {
      if (!live) return
      setState({ status: 'running' })
      const h = runRegexInWorker(request)
      cancel = h.cancel
      void h.promise.then((r: RegexResult | RegexFailure) => {
        if (live)
          setState(r.ok ? { status: 'done', result: r } : { status: 'error', message: r.message })
      })
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
      cancel()
    }
  }, [key])
  return key ? state : { status: 'idle' }
}
