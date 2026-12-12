import { assertTextSize, DevError } from '../dev/errors'

/** Shifts ASCII letters by `shift` places (any integer; negative decodes). Other characters pass through. */
export function caesar(text: string, shift: number): string {
  assertTextSize(text)
  if (!Number.isInteger(shift)) throw new DevError('The shift must be a whole number.')
  const s = ((shift % 26) + 26) % 26
  return text.replace(/[A-Za-z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97
    return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base)
  })
}

export const rot13 = (text: string) => caesar(text, 13)

/** All 25 possible shifts of a text, for reading a message whose shift is unknown. */
export function bruteForce(text: string): { shift: number; text: string }[] {
  return Array.from({ length: 25 }, (_, i) => ({ shift: i + 1, text: caesar(text, i + 1) }))
}
