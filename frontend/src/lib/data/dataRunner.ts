import type { DataRequest, DataResponse } from './jobs'

export interface DataHandle {
  promise: Promise<DataResponse>
  cancel: () => void
}

/** Runs a spreadsheet job in a Web Worker so large files do not freeze the page; cancellable. */
export function runDataInWorker(req: DataRequest): DataHandle {
  const worker = new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' })
  let finish: (r: DataResponse) => void = () => {}
  let done = false
  const promise = new Promise<DataResponse>((resolve) => {
    finish = (r) => {
      if (done) return
      done = true
      worker.terminate()
      resolve(r)
    }
  })
  worker.onmessage = (e: MessageEvent<DataResponse>) => finish(e.data)
  worker.onerror = () => finish({ ok: false, message: 'The file could not be processed.' })
  worker.postMessage(req)
  return { promise, cancel: () => finish({ ok: false, message: 'Cancelled.' }) }
}
