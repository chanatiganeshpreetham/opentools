// @vitest-environment node
import fx from './presets.fixtures.json'
import { DevError } from '../dev/errors'
import { decodeQr, makeQr, toImageData } from './qr'
import {
  EMPTY_VCARD,
  geoPayload,
  mailtoPayload,
  phoneNumber,
  smsPayload,
  telPayload,
  urlPayload,
  vcardEscape,
  vcardPayload,
} from './presets'

const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}
const scan = (text: string) => decodeQr(toImageData(makeQr(text, 'M'), 4))?.text

/** Reader written from RFC 2426 section 2.6 and 4: split on the first colon, honour \\ \, \; \n escapes. */
function readVcard(text: string): Map<string, string[][]> {
  const lines = text.split('\r\n')
  const out = new Map<string, string[][]>()
  const splitUnescaped = (v: string, sep: string): string[] => {
    const parts: string[] = []
    let cur = ''
    for (let i = 0; i < v.length; i++) {
      if (v[i] === '\\' && i + 1 < v.length) {
        const n = v[++i] as string
        cur += n === 'n' || n === 'N' ? '\n' : n
      } else if (v[i] === sep) {
        parts.push(cur)
        cur = ''
      } else cur += v[i]
    }
    parts.push(cur)
    return parts
  }
  for (const l of lines) {
    const k = l.indexOf(':')
    if (k < 0) continue
    const name = l.slice(0, k).split(';')[0] as string
    const rows = out.get(name) ?? []
    rows.push(splitUnescaped(l.slice(k + 1), ';'))
    out.set(name, rows)
  }
  return out
}

describe('mailto and sms encoding (oracle: Python urllib.parse.quote with RFC 6068 safe set)', () => {
  it('subject and body are encoded exactly like the oracle', () => {
    for (const c of fx.enc) {
      const subj = mailtoPayload({ to: 'a@example.com', cc: '', subject: c.in, body: '' })
      expect(subj, JSON.stringify(c.in)).toBe(
        c.in === '' ? 'mailto:a@example.com' : `mailto:a@example.com?subject=${c.out}`,
      )
      const body = mailtoPayload({ to: 'a@example.com', cc: '', subject: '', body: c.in })
      expect(body).toBe(c.in === '' ? 'mailto:a@example.com' : `mailto:a@example.com?body=${c.out}`)
      expect(smsPayload('+15551234567', c.in, 'sms')).toBe(
        c.in === '' ? 'sms:+15551234567' : `sms:+15551234567?body=${c.out}`,
      )
    }
  })
  it('several recipients, cc, order of fields and decoding by a reader', () => {
    const u = mailtoPayload({
      to: 'a@x.org; b@y.org',
      cc: 'c@z.org',
      subject: 'Hi & bye',
      body: 'L1\nL2',
    })
    expect(u).toBe('mailto:a@x.org,b@y.org?cc=c@z.org&subject=Hi%20%26%20bye&body=L1%0D%0AL2')
    const q = new URLSearchParams(u.split('?')[1])
    expect(q.get('subject')).toBe('Hi & bye')
    expect(q.get('body')).toBe('L1\r\nL2')
  })
  it('plus addressing and internationalised domains', () => {
    expect(mailtoPayload({ to: 'me+tag@example.com', cc: '', subject: '', body: '' })).toBe(
      'mailto:me%2Btag@example.com',
    )
    expect(mailtoPayload({ to: 'a@bücher.example', cc: '', subject: '', body: '' })).toBe(
      'mailto:a@xn--bcher-kva.example',
    )
  })
  it('refuses missing or malformed addresses', () => {
    expect(fails(() => mailtoPayload({ to: '', cc: '', subject: '', body: '' }))).toContain(
      'at least one',
    )
    expect(fails(() => mailtoPayload({ to: 'nope', cc: '', subject: '', body: '' }))).toContain(
      'does not look like',
    )
    expect(fails(() => mailtoPayload({ to: 'a@b.co', cc: 'x@', subject: '', body: '' }))).toContain(
      'does not look like',
    )
    expect(fails(() => mailtoPayload({ to: 'a b@c.de', cc: '', subject: '', body: '' }))).toContain(
      'does not look like',
    )
  })
})

describe('vCard 3.0 (RFC 2426)', () => {
  it('escapes backslash, comma, semicolon and newline', () => {
    expect(vcardEscape('a\\b,c;d\ne\r\nf')).toBe('a\\\\b\\,c\\;d\\ne\\nf')
  })
  it('round trips tricky values through an RFC reader and through a QR scan', () => {
    const v = {
      ...EMPTY_VCARD,
      givenName: 'Zoë; Ann',
      familyName: "O'Brien, Jr\\",
      org: 'Acme, Inc.; Ltd',
      title: 'Head of R&D',
      phone: '+1 555 0100',
      mobile: '+44 7700 900123',
      email: 'zoe@example.com',
      url: 'https://example.com/a?b=c;d',
      street: '1 Main St, Apt 2',
      city: 'Köln',
      region: 'NRW',
      postal: '50667',
      country: 'Germany',
      note: 'Line one\nLine two; with, punctuation',
    }
    const text = vcardPayload(v)
    expect(text.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n')).toBe(true)
    expect(text.endsWith('\r\nEND:VCARD')).toBe(true)
    const r = readVcard(text)
    expect(r.get('N')?.[0]).toEqual(["O'Brien, Jr\\", 'Zoë; Ann', '', '', ''])
    expect(r.get('FN')?.[0]).toEqual(["Zoë; Ann O'Brien, Jr\\"])
    expect(r.get('ORG')?.[0]).toEqual(['Acme, Inc.; Ltd'])
    expect(r.get('TEL')?.map((x) => x[0])).toEqual(['+1 555 0100', '+44 7700 900123'])
    expect(r.get('EMAIL')?.[0]).toEqual(['zoe@example.com'])
    expect(r.get('URL')?.[0]).toEqual(['https://example.com/a?b=c;d'])
    expect(r.get('ADR')?.[0]).toEqual([
      '',
      '',
      '1 Main St, Apt 2',
      'Köln',
      'NRW',
      '50667',
      'Germany',
    ])
    expect(r.get('NOTE')?.[0]).toEqual(['Line one\nLine two; with, punctuation'])
    expect(scan(text)).toBe(text)
  })
  it('minimal card and organisation-only card; errors', () => {
    expect(vcardPayload({ ...EMPTY_VCARD, givenName: 'Ann' })).toBe(
      'BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ann;;;\r\nFN:Ann\r\nEND:VCARD',
    )
    expect(vcardPayload({ ...EMPTY_VCARD, org: 'Acme' })).toContain('FN:Acme')
    expect(fails(() => vcardPayload(EMPTY_VCARD))).toContain('name or an organisation')
    expect(fails(() => vcardPayload({ ...EMPTY_VCARD, givenName: 'A', email: 'bad' }))).toContain(
      'email',
    )
  })
  it('a pasted line break in a one-line field cannot inject a property', () => {
    const t = vcardPayload({ ...EMPTY_VCARD, givenName: 'Ann\r\nEMAIL:evil@x.com' })
    expect(readVcard(t).has('EMAIL')).toBe(false)
  })
})

describe('tel, sms, geo, url', () => {
  it('phone numbers keep the leading + and digits', () => {
    expect(telPayload('+1 (555) 010-0100')).toBe('tel:+15550100100')
    expect(telPayload('020 7946 0000')).toBe('tel:02079460000')
    expect(phoneNumber(' 911 ')).toBe('911')
    expect(fails(() => phoneNumber(''))).toContain('Enter a phone')
    expect(fails(() => phoneNumber('12'))).toContain('3 to 15')
    expect(fails(() => phoneNumber('1'.repeat(16)))).toContain('3 to 15')
    expect(fails(() => phoneNumber('555-CALL'))).toContain('only contain')
    expect(fails(() => phoneNumber('555+123'))).toContain('start')
  })
  it('sms in both formats', () => {
    expect(smsPayload('+1 555 123 4567', 'Hi there', 'sms')).toBe(
      'sms:+15551234567?body=Hi%20there',
    )
    expect(smsPayload('+15551234567', 'Hi: there', 'smsto')).toBe('SMSTO:+15551234567:Hi: there')
    expect(smsPayload('5551234', '', 'smsto')).toBe('SMSTO:5551234:')
  })
  it('geo normalises and checks ranges', () => {
    expect(geoPayload('48.8584', '2.2945')).toBe('geo:48.8584,2.2945')
    expect(geoPayload('+40.7', '-74')).toBe('geo:40.7,-74')
    expect(geoPayload('-0', '0.0')).toBe('geo:0,0.0')
    expect(geoPayload('48,8584', '2,2945')).toBe('geo:48.8584,2.2945')
    expect(geoPayload('90', '180')).toBe('geo:90,180')
    expect(fails(() => geoPayload('91', '0'))).toContain('Latitude')
    expect(fails(() => geoPayload('0', '-181'))).toContain('Longitude')
    expect(fails(() => geoPayload('', '1'))).toContain('decimal degrees')
    expect(fails(() => geoPayload('1e2', '1'))).toContain('decimal degrees')
  })
  it('urls get https:// when no scheme is typed; other schemes are refused', () => {
    expect(urlPayload('example.com')).toBe('https://example.com/')
    expect(urlPayload('example.com:8080/a b'.replace(' ', '%20'))).toBe(
      'https://example.com:8080/a%20b',
    )
    expect(urlPayload('http://Example.com/a?b=c#d')).toBe('http://example.com/a?b=c#d')
    expect(urlPayload('https://bücher.example/')).toBe('https://xn--bcher-kva.example/')
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,hi',
      'ftp://x.org',
      'file:///etc/passwd',
    ])
      expect(
        fails(() => urlPayload(bad)),
        bad,
      ).toContain('Only http')
    expect(fails(() => urlPayload(''))).toContain('Enter a web address')
    expect(fails(() => urlPayload('a b.com'))).toContain('spaces')
    expect(fails(() => urlPayload('https://'))).toContain('valid web address')
  })
  it('every preset survives a scan with the existing jsQR reader', () => {
    for (const t of [
      telPayload('+1 555 010 0100'),
      smsPayload('+15551234567', 'Café at 5?', 'sms'),
      smsPayload('+15551234567', 'Café at 5?', 'smsto'),
      geoPayload('48.8584', '2.2945'),
      urlPayload('example.com/path?q=ü'),
      mailtoPayload({ to: 'a@b.co', cc: '', subject: 'S ü', body: 'B\nC' }),
    ])
      expect(scan(t), t).toBe(t)
  })
})
