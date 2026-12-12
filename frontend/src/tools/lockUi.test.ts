import { codeOf, lockMessage, outputName, passwordBytes, MAX_PASSWORD_BYTES } from './lockUi'

const err = (code: string, message = 'x') => Object.assign(new Error(message), { code })

describe('lockMessage', () => {
  const codes = [
    'wrong_password',
    'not_encrypted',
    'already_encrypted',
    'rate_limited',
    'busy',
    'client_busy',
    'file_too_large',
    'invalid_pdf',
    'network',
    'aborted',
    'server_error',
  ]
  it.each(codes)('gives a title and a next step for %s', (c) => {
    const m = lockMessage(err(c), 'unlock')
    expect(m.title.length).toBeGreaterThan(5)
    expect(m.next.length).toBeGreaterThan(10)
  })
  it('wrong_password says we cannot crack passwords', () => {
    expect(lockMessage(err('wrong_password'), 'unlock').next).toMatch(
      /cannot guess, find or recover/,
    )
  })
  it('rate_limited gives wait guidance', () => {
    expect(lockMessage(err('rate_limited'), 'protect').next).toMatch(/wait/i)
  })
  it('not_encrypted and already_encrypted point to the other tool', () => {
    expect(lockMessage(err('not_encrypted'), 'unlock').next).toMatch(/Protect PDF/)
    expect(lockMessage(err('already_encrypted'), 'protect').next).toMatch(/Unlock PDF/)
  })
  it('treats AbortError as aborted and unknown errors generically', () => {
    expect(codeOf(new DOMException('x', 'AbortError'))).toBe('aborted')
    expect(lockMessage(new Error('boom secret'), 'protect').title).not.toMatch(/boom/)
  })
})

describe('outputName', () => {
  it('adds a suffix and sanitizes', () => {
    expect(outputName('Report.PDF', 'protected')).toBe('Report-protected.pdf')
    expect(outputName('a/b\\c:d.pdf', 'unlocked')).toBe('a_b_c_d-unlocked.pdf')
    expect(outputName('..pdf', 'unlocked')).toBe('document-unlocked.pdf')
    expect(outputName('', 'protected')).toBe('document-protected.pdf')
  })
})

describe('passwordBytes', () => {
  it('counts UTF-8 bytes, not characters', () => {
    expect(passwordBytes('abc')).toBe(3)
    expect(passwordBytes('é')).toBe(2)
    expect(passwordBytes('日本')).toBe(6)
    expect(passwordBytes('a'.repeat(MAX_PASSWORD_BYTES))).toBe(127)
  })
})
