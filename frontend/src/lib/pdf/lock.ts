import { ApiError, send } from '../../api/client'

/**
 * Client for the server-side Protect PDF and Unlock PDF tools.
 *
 * The password travels in a multipart/form-data body over TLS (UTF-8 text field), never in the URL
 * or a header, and is never stored, logged or echoed in an error message.
 */

export type LockErrorCode =
  | 'wrong_password'
  | 'password_required'
  | 'unsupported_encryption'
  | 'not_encrypted'
  | 'already_encrypted'
  | 'rate_limited'
  | 'busy'
  | 'client_busy'
  | 'file_too_large'
  | 'invalid_pdf'
  | 'network'
  | 'aborted'
  | 'server_error'

/** Typed error with a stable code. The message is plain language and safe to show as-is. */
export class LockError extends Error {
  constructor(
    readonly code: LockErrorCode,
    message: string,
    readonly requestId?: string | null,
  ) {
    super(message)
    this.name = 'LockError'
  }
}

export interface ProtectOptions {
  userPassword: string
  ownerPassword?: string
  allowPrint: boolean
  allowCopy: boolean
  allowModify: boolean
  /** Annotations and form filling. Defaults to allowed. */
  allowAnnotate?: boolean
}

const MESSAGES: Record<LockErrorCode, string> = {
  wrong_password: 'That password is not correct. Check it and try again.',
  password_required: 'This PDF needs a password to open. Enter it above.',
  unsupported_encryption:
    'This PDF uses certificate-based protection, which this tool does not support.',
  not_encrypted: 'This PDF does not have a password, so there is nothing to unlock.',
  already_encrypted: 'This PDF already has a password. Unlock it first, then protect it again.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  busy: 'The server is busy. Please try again in a moment.',
  client_busy: 'You already have a file being processed. Wait for it to finish, then try again.',
  file_too_large: 'This file is larger than the 50 MB limit for this tool.',
  invalid_pdf: 'This file could not be read as a PDF. It may be damaged or not a PDF.',
  network: 'Cannot reach the server. Check your connection and try again.',
  aborted: 'Cancelled.',
  server_error: 'The server could not process this file. Please try again.',
}

const BACKEND_CODES: Record<string, LockErrorCode> = {
  wrong_password: 'wrong_password',
  password_required: 'password_required',
  unsupported_encryption: 'unsupported_encryption',
  too_many_attempts: 'rate_limited',
  not_encrypted: 'not_encrypted',
  already_encrypted: 'already_encrypted',
  rate_limited: 'rate_limited',
  busy: 'busy',
  client_busy: 'client_busy',
  limit_exceeded: 'file_too_large',
  unsupported_format: 'invalid_pdf',
  processing_error: 'invalid_pdf',
  validation_error: 'invalid_pdf',
  network_error: 'network',
}

function toLockError(e: unknown): LockError {
  if (e instanceof LockError) return e
  if (e instanceof DOMException && e.name === 'AbortError')
    return new LockError('aborted', MESSAGES.aborted)
  if (e instanceof ApiError) {
    // A proxy (Nginx) can answer 413/429 with a non-JSON body, so fall back to the status.
    const code =
      BACKEND_CODES[e.code] ??
      (e.status === 413 ? 'file_too_large' : e.status === 429 ? 'rate_limited' : 'server_error')
    return new LockError(code, MESSAGES[code], e.requestId)
  }
  return new LockError('server_error', MESSAGES.server_error)
}

async function post(path: string, form: FormData, signal?: AbortSignal): Promise<Blob> {
  try {
    // No Content-Type header: the browser adds multipart/form-data with its boundary.
    const res = await send(path, { method: 'POST', body: form, signal })
    return new Blob([await res.arrayBuffer()], { type: 'application/pdf' })
  } catch (e) {
    throw toLockError(e)
  }
}

/** Password fields first and the PDF last; the file name is fixed, never the user's. */
function formFor(file: File, fields: Record<string, string>): FormData {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, v)
  form.append('file', file, 'document.pdf')
  return form
}

/** Adds a password (AES-256) to a PDF on the server. Resolves to the protected PDF. */
export function protectPdf(file: File, opts: ProtectOptions, signal?: AbortSignal): Promise<Blob> {
  const fields: Record<string, string> = {
    password: opts.userPassword,
    allow_print: String(opts.allowPrint),
    allow_copy: String(opts.allowCopy),
    allow_modify: String(opts.allowModify),
    allow_annotate: String(opts.allowAnnotate ?? true),
  }
  if (opts.ownerPassword) fields.owner_password = opts.ownerPassword
  return post('/tools/protect-pdf', formFor(file, fields), signal)
}

/** Removes the password from a PDF on the server. The correct password is required (blank for owner-only files). */
export function unlockPdf(file: File, password: string, signal?: AbortSignal): Promise<Blob> {
  return post('/tools/unlock-pdf', formFor(file, { password }), signal)
}
