import { zipSync } from 'fflate'

/** Store files in a ZIP without recompression (PDF and PNG/JPEG data is already compressed). */
export function zipFiles(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {}
  const used = new Set<string>()
  for (const f of files) {
    // eslint-disable-next-line no-control-regex
    const safe = f.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') || 'file'
    let name = safe
    for (let k = 2; used.has(name); k++) name = safe.replace(/(\.[^.]*)?$/, `-${k}$1`)
    used.add(name)
    entries[name] = [f.bytes, { level: 0 }]
  }
  return zipSync(entries)
}
