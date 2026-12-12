// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LockError, protectPdf, unlockPdf } from './lock'

const file = () =>
  new File([new Uint8Array([37, 80, 68, 70])], 'a.pdf', { type: 'application/pdf' })
const opts = { userPassword: 'pässwörd€🔑', allowPrint: true, allowCopy: false, allowModify: false }

function stub(res: Response | Error) {
  const f = vi.fn().mockImplementation(async () => {
    if (res instanceof Error) throw res
    return res.clone()
  })
  vi.stubGlobal('fetch', f)
  return f
}
const err = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: 'server text', request_id: 'r1' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
async function codeOf(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof LockError ? e.code : 'other'
  }
  return 'none'
}

afterEach(() => vi.unstubAllGlobals())

const formOf = (f: ReturnType<typeof vi.fn>) =>
  (f.mock.calls[0] as [string, RequestInit])[1].body as FormData

describe('protectPdf', () => {
  it('sends the password in the multipart body only, never in the URL or a header', async () => {
    const f = stub(new Response(new Uint8Array([1, 2, 3]), { status: 200 }))
    const blob = await protectPdf(file(), { ...opts, ownerPassword: 'own€r' })
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBe(3)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/tools\/protect-pdf$/)
    expect(JSON.stringify(init.headers ?? {})).not.toContain('pässwörd')
    expect(init.method).toBe('POST')
    const form = formOf(f)
    expect(form.get('password')).toBe(opts.userPassword)
    expect(form.get('owner_password')).toBe('own€r')
    expect(form.get('allow_print')).toBe('true')
    expect(form.get('allow_copy')).toBe('false')
    expect(form.get('allow_modify')).toBe('false')
    expect(form.get('allow_annotate')).toBe('true')
    expect((form.get('file') as File).name).toBe('document.pdf')
    expect([...form.keys()].at(-1)).toBe('file')
  })
  it('omits the owner field when none is given', async () => {
    const f = stub(new Response(new Uint8Array([1]), { status: 200 }))
    await protectPdf(file(), opts)
    expect(formOf(f).has('owner_password')).toBe(false)
  })
  it('maps already_encrypted', async () => {
    stub(err(422, 'already_encrypted'))
    expect(await codeOf(protectPdf(file(), opts))).toBe('already_encrypted')
  })
})

describe('unlockPdf', () => {
  it('returns the PDF and posts to the unlock endpoint', async () => {
    const f = stub(new Response(new Uint8Array([9, 9]), { status: 200 }))
    expect((await unlockPdf(file(), 'pw')).size).toBe(2)
    expect((f.mock.calls[0] as [string])[0]).toMatch(/\/tools\/unlock-pdf$/)
    expect(formOf(f).get('password')).toBe('pw')
  })
  it.each([
    [422, 'wrong_password', 'wrong_password'],
    [422, 'not_encrypted', 'not_encrypted'],
    [422, 'password_required', 'password_required'],
    [422, 'unsupported_encryption', 'unsupported_encryption'],
    [429, 'too_many_attempts', 'rate_limited'],
    [429, 'rate_limited', 'rate_limited'],
    [429, 'client_busy', 'client_busy'],
    [503, 'busy', 'busy'],
    [413, 'limit_exceeded', 'file_too_large'],
    [415, 'unsupported_format', 'invalid_pdf'],
    [422, 'processing_error', 'invalid_pdf'],
    [400, 'validation_error', 'invalid_pdf'],
    [504, 'timeout', 'server_error'],
    [500, 'internal_error', 'server_error'],
  ])('maps %i %s to %s', async (status, backend, expected) => {
    stub(err(status, backend))
    expect(await codeOf(unlockPdf(file(), 'pw'))).toBe(expected)
  })
  it('maps proxy answers without a JSON envelope by status', async () => {
    stub(new Response('<html>', { status: 413 }))
    expect(await codeOf(unlockPdf(file(), 'pw'))).toBe('file_too_large')
    stub(new Response('<html>', { status: 429 }))
    expect(await codeOf(unlockPdf(file(), 'pw'))).toBe('rate_limited')
    stub(new Response('<html>', { status: 502 }))
    expect(await codeOf(unlockPdf(file(), 'pw'))).toBe('server_error')
  })
  it('maps network failure and abort', async () => {
    stub(new TypeError('fetch failed'))
    expect(await codeOf(unlockPdf(file(), 'pw'))).toBe('network')
    stub(new DOMException('x', 'AbortError'))
    expect(await codeOf(unlockPdf(file(), 'pw'))).toBe('aborted')
  })
  it('never puts the password or server text in the error message', async () => {
    stub(err(422, 'wrong_password'))
    try {
      await unlockPdf(file(), 'hunter2-secret')
    } catch (e) {
      expect((e as Error).message).not.toContain('hunter2')
      expect((e as Error).message).not.toContain('server text')
      expect((e as LockError).requestId).toBe('r1')
    }
  })
})
