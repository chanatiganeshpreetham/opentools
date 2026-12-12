import { runRegex, type RegexRequest } from './regexCore'

self.onmessage = (e: MessageEvent<RegexRequest>) => {
  try {
    self.postMessage(runRegex(e.data))
  } catch {
    self.postMessage({ ok: false, message: 'The pattern could not be run.' })
  }
}
