/** Output filename for download/ZIP only (never used as a path). Strips path parts and control characters. */
export function outputName(original: string, suffix: string, ext: string): string {
  const base = original
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]*$/, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .trim()
  return `${base || 'image'}${suffix}.${ext}`
}

/** Make names unique within a batch by inserting -2, -3, … before the extension. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((n) => {
    let name = n
    for (let k = 2; used.has(name.toLowerCase()); k++) name = n.replace(/(\.[^.]*)?$/, `-${k}$1`)
    used.add(name.toLowerCase())
    return name
  })
}

export const EXT: Record<string, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }
export const MIME: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}
