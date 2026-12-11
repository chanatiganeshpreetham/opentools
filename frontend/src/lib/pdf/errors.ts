export type PdfErrorCode =
  'encrypted' | 'invalid' | 'empty' | 'range' | 'too_large' | 'unsupported' | 'cancelled'

/** User-facing error with a stable code. Messages are safe to show as-is. */
export class PdfError extends Error {
  constructor(
    readonly code: PdfErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'PdfError'
  }
}
