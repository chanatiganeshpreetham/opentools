import type { RegexFailure, RegexRequest, RegexResult } from './regexCore'

export const REGEX_TIMEOUT_MS = 2000

export interface RunHandle {
  promise: Promise<RegexResult | RegexFailure>
  cancel: () => void
}

/**
 * Runs a regex in a fresh Web Worker and terminates it after `timeoutMs`, so a catastrophic pattern
 * (for example `(a+)+$` on a long run of "a") reports a time-out instead of freezing the page.
 */
export function runRegexInWorker(req: RegexRequest, timeoutMs = REGEX_TIMEOUT_MS): RunHandle {
  const worker = new Worker(new URL('./regex.worker.ts', import.meta.url), { type: 'module' })
  let done = false
  let finish: (r: RegexResult | RegexFailure) => void = () => {}
  const promise = new Promise<RegexResult | RegexFailure>((resolve) => {
    finish = (r) => {
      if (done) return
      done = true
      clearTimeout(timer)
      worker.terminate()
      resolve(r)
    }
  })
  const timer = setTimeout(
    () =>
      finish({
        ok: false,
        message: `Stopped after ${timeoutMs / 1000} seconds. This pattern is too slow on this text (it may backtrack catastrophically). Simplify the pattern.`,
      }),
    timeoutMs,
  )
  worker.onmessage = (e: MessageEvent<RegexResult | RegexFailure>) => finish(e.data)
  worker.onerror = () => finish({ ok: false, message: 'The pattern could not be run.' })
  worker.postMessage(req)
  return {
    promise,
    cancel: () => finish({ ok: false, message: 'Cancelled.' }),
  }
}
