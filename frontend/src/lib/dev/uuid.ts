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

/** State for monotonic UUID v7 generation: the last millisecond used and the 12-bit counter. */
export interface V7State {
  ms: number
  counter: number
}
const sharedV7: V7State = { ms: -1, counter: 0 }

/**
 * RFC 9562 version 7 with monotonicity "Method 1" (section 6.2): the 12 bits after the version
 * nibble (rand_a) are a counter. At the start of each new millisecond the counter is seeded with 11
 * random bits (top bit 0, leaving room for 2048+ increments), and it is incremented for each further
 * value in the same millisecond, so values sort in creation order. If the counter overflows, or the
 * clock moves backwards, the timestamp field is advanced instead of going backwards (still
 * monotonic, as the RFC allows). The remaining 62 bits (rand_b) are random.
 * With an explicit `now` and no `state`, a fresh state is used (deterministic for tests).
 */
export function uuidV7(now?: number, rand: RandomBytes = secureRandom, state?: V7State): string {
  const st = state ?? (now === undefined ? sharedV7 : { ms: -1, counter: 0 })
  const b = rand(16).slice()
  const t = Math.floor(now ?? Date.now())
  if (t > st.ms) {
    st.ms = t
    st.counter = (((b[6] as number) & 0x07) << 8) | (b[7] as number) // 11 random bits
  } else {
    st.counter += 1
    if (st.counter > 0xfff) {
      st.ms += 1
      st.counter = (((b[6] as number) & 0x07) << 8) | (b[7] as number)
    }
  }
  let ts = st.ms
  for (let i = 5; i >= 0; i--) {
    b[i] = ts % 256
    ts = Math.floor(ts / 256)
  }
  b[6] = 0x70 | (st.counter >> 8)
  b[7] = st.counter & 0xff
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
  const state: V7State | undefined = o.now === undefined ? undefined : { ms: -1, counter: 0 }
  return Array.from({ length: o.count }, () => {
    let u = o.version === 4 ? uuidV4(o.rand) : uuidV7(o.now, o.rand, state)
    if (o.hyphens === false) u = u.replace(/-/g, '')
    return o.uppercase ? u.toUpperCase() : u
  })
}
