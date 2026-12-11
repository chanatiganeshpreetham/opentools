/** User-facing developer-tool error. Messages are safe to show as-is. */
export class DevError extends Error {
  constructor(
    message: string,
    readonly line?: number,
    readonly column?: number,
  ) {
    super(message)
    this.name = 'DevError'
  }
}

/** Soft size cap for text tools. It protects the tab, it is not a security limit. */
export const MAX_TEXT_CHARS = 5_000_000
export function assertTextSize(text: string): void {
  if (text.length > MAX_TEXT_CHARS)
    throw new DevError(
      `The text is ${text.length.toLocaleString('en-US')} characters. The browser limit is ${MAX_TEXT_CHARS.toLocaleString('en-US')}.`,
    )
}
