import { runDataJob, type DataRequest } from './jobs'

self.onmessage = async (e: MessageEvent<DataRequest>) => {
  self.postMessage(await runDataJob(e.data))
}
