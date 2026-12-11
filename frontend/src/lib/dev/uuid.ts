import { DevError } from './errors'

export type RandomBytes = (n: number) => Uint8Array

export const secureRandom: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const dashed = (h: string) =>
  `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`

/** RFC 9562 version 4: 122 random bits. */
export function uuidV4(rand: RandomBytes = secureRandom): string {
  const b = rand(16).slice()
  b[6] = ((b[6] as number) & 0x0f) | 0x40
  b[8] = ((b[8] as number) & 0x3f) | 0x80
  return dashed(hex(b))
}

/** RFC 9562 version 7: 48-bit Unix millisecond timestamp followed by random bits. */
export function uuidV7(now: number = Date.now(), rand: RandomBytes = secureRandom): string {
  const b = rand(16).slice()
  let t = Math.floor(now)
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256
    t = Math.floor(t / 256)
  }
  b[6] = ((b[6] as number) & 0x0f) | 0x70
  b[8] = ((b[8] as number) & 0x3f) | 0x80
  return dashed(hex(b))
}

export const MAX_UUIDS = 1000

export function generateUuids(o: {
  version: 4 | 7
  count: number
  uppercase?: boolean
  hyphens?: boolean
  now?: number
  rand?: RandomBytes
}): string[] {
  if (!Number.isInteger(o.count) || o.count < 1 || o.count > MAX_UUIDS)
    throw new DevError(`Choose a count from 1 to ${MAX_UUIDS}.`)
  return Array.from({ length: o.count }, () => {
    let u = o.version === 4 ? uuidV4(o.rand) : uuidV7(o.now, o.rand)
    if (o.hyphens === false) u = u.replace(/-/g, '')
    return o.uppercase ? u.toUpperCase() : u
  })
}
