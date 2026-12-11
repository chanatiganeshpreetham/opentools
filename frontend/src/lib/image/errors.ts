export type ImageErrorCode = 'invalid' | 'unsupported' | 'too_large' | 'range' | 'cancelled'

/** User-facing image error with a stable code. Messages are safe to show as-is. */
export class ImageError extends Error {
  constructor(
    readonly code: ImageErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ImageError'
  }
}
