import { DevError } from '../dev/errors'

/** Characters RFC 2426 (vCard 3.0, section 4) requires escaping in text values: \ , ; and line breaks. */
export function vcardEscape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/([,;])/g, '\\$1')
}

export interface VcardInput {
  givenName: string
  familyName: string
  org: string
  title: string
  phone: string
  mobile: string
  email: string
  url: string
  street: string
  city: string
  region: string
  postal: string
  country: string
  note: string
}

export const EMPTY_VCARD: VcardInput = {
  givenName: '',
  familyName: '',
  org: '',
  title: '',
  phone: '',
  mobile: '',
  email: '',
  url: '',
  street: '',
  city: '',
  region: '',
  postal: '',
  country: '',
  note: '',
}

const noBreaks = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/** vCard 3.0 (RFC 2426) with CRLF line ends and no line folding (readers accept long lines). */
export function vcardPayload(i: VcardInput): string {
  const given = noBreaks(i.givenName)
  const family = noBreaks(i.familyName)
  const org = noBreaks(i.org)
  if (!given && !family && !org) throw new DevError('Enter a name or an organisation.')
  const fn = [given, family].filter(Boolean).join(' ') || org
  const L: string[] = ['BEGIN:VCARD', 'VERSION:3.0']
  L.push(`N:${vcardEscape(family)};${vcardEscape(given)};;;`)
  L.push(`FN:${vcardEscape(fn)}`)
  if (org) L.push(`ORG:${vcardEscape(org)}`)
  if (noBreaks(i.title)) L.push(`TITLE:${vcardEscape(noBreaks(i.title))}`)
  if (noBreaks(i.phone)) L.push(`TEL;TYPE=WORK,VOICE:${vcardEscape(noBreaks(i.phone))}`)
  if (noBreaks(i.mobile)) L.push(`TEL;TYPE=CELL:${vcardEscape(noBreaks(i.mobile))}`)
  if (noBreaks(i.email)) {
    if (!EMAIL.test(noBreaks(i.email))) throw new DevError('The email address does not look right.')
    L.push(`EMAIL;TYPE=INTERNET:${vcardEscape(noBreaks(i.email))}`)
  }
  if (noBreaks(i.url)) L.push(`URL:${vcardEscape(noBreaks(i.url))}`)
  if ([i.street, i.city, i.region, i.postal, i.country].some((x) => noBreaks(x)))
    L.push(
      `ADR;TYPE=WORK:;;${[i.street, i.city, i.region, i.postal, i.country].map((x) => vcardEscape(noBreaks(x))).join(';')}`,
    )
  if (i.note.trim()) L.push(`NOTE:${vcardEscape(i.note.trim())}`)
  L.push('END:VCARD')
  return L.join('\r\n')
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/

/** Header values: line breaks become CRLF (RFC 6068), then everything outside the unreserved set is percent-encoded. */
const enc = (s: string) => encodeURIComponent(s.replace(/\r\n|\r|\n/g, '\r\n'))

function mailAddress(a: string): string {
  const t = a.trim()
  if (!EMAIL.test(t)) throw new DevError(`"${t}" does not look like an email address.`)
  const at = t.lastIndexOf('@')
  const local = t.slice(0, at)
  let domain = t.slice(at + 1)
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7f]/.test(domain)) {
    try {
      domain = new URL(`http://${domain}`).hostname
    } catch {
      throw new DevError('The domain part of the email address is not valid.')
    }
  }
  return `${encodeURIComponent(local)}@${domain}`
}

export interface MailtoInput {
  to: string
  cc: string
  subject: string
  body: string
}

/** mailto: URI per RFC 6068. Several recipients are separated by commas or semicolons. */
export function mailtoPayload(i: MailtoInput): string {
  const list = (s: string) =>
    s
      .split(/[,;]/)
      .map((x) => x.trim())
      .filter(Boolean)
  const to = list(i.to)
  if (to.length === 0) throw new DevError('Enter at least one email address.')
  const parts: string[] = []
  const cc = list(i.cc)
  if (cc.length) parts.push(`cc=${cc.map(mailAddress).join(',')}`)
  if (i.subject) parts.push(`subject=${enc(i.subject)}`)
  if (i.body) parts.push(`body=${enc(i.body)}`)
  return `mailto:${to.map(mailAddress).join(',')}${parts.length ? `?${parts.join('&')}` : ''}`
}

/** Phone number for a tel: or sms: link (RFC 3966): optional +, then digits; spaces, dashes, dots and brackets are dropped. */
export function phoneNumber(input: string): string {
  const t = input.trim()
  if (t === '') throw new DevError('Enter a phone number.')
  if (/[^\d\s().+-]/.test(t))
    throw new DevError('A phone number can only contain digits, spaces, + - . and brackets.')
  if (t.lastIndexOf('+') > 0) throw new DevError('A + may only appear at the start of the number.')
  const plus = t.startsWith('+')
  const digits = t.replace(/\D/g, '')
  if (digits.length < 3 || digits.length > 15)
    throw new DevError('A phone number has 3 to 15 digits (the international limit).')
  return `${plus ? '+' : ''}${digits}`
}

export const telPayload = (n: string) => `tel:${phoneNumber(n)}`

export type SmsFormat = 'sms' | 'smsto'

/** "sms" = RFC 5724 (sms:+1555?body=Hello); "smsto" = SMSTO:+1555:Hello, which many Android scanners prefer. */
export function smsPayload(number: string, message: string, format: SmsFormat): string {
  const n = phoneNumber(number)
  if (format === 'smsto') return `SMSTO:${n}:${message}`
  return message ? `sms:${n}?body=${enc(message)}` : `sms:${n}`
}

const COORD = /^[+-]?(?:\d+\.?\d*|\.\d+)$/

/** geo: URI (RFC 5870): latitude and longitude in decimal degrees. */
export function geoPayload(lat: string, lon: string): string {
  const la = lat.trim().replace(',', '.')
  const lo = lon.trim().replace(',', '.')
  if (!COORD.test(la) || !COORD.test(lo))
    throw new DevError(
      'Enter latitude and longitude as decimal degrees, for example 48.8584 and 2.2945.',
    )
  if (Math.abs(Number(la)) > 90) throw new DevError('Latitude must be between -90 and 90.')
  if (Math.abs(Number(lo)) > 180) throw new DevError('Longitude must be between -180 and 180.')
  const norm = (s: string) => {
    const neg = s.startsWith('-') && Number(s) !== 0
    const body = s.replace(/^[+-]/, '').replace(/^\./, '0.').replace(/\.$/, '')
    return `${neg ? '-' : ''}${body}`
  }
  return `geo:${norm(la)},${norm(lo)}`
}

/** Web address for a QR code: https:// is added when no scheme is typed; only http and https are allowed. */
export function urlPayload(input: string): string {
  const t = input.trim()
  if (t === '') throw new DevError('Enter a web address.')
  if (/\s/.test(t)) throw new DevError('A web address cannot contain spaces.')
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]*:\d+(\/|$)/.test(t)
  const withScheme = hasScheme ? t : `https://${t}`
  let u: URL
  try {
    u = new URL(withScheme)
  } catch {
    throw new DevError('This is not a valid web address.')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:')
    throw new DevError(
      'Only http:// and https:// addresses are supported here. Use "Text" for anything else.',
    )
  if (!u.hostname) throw new DevError('The web address has no host name.')
  return u.href
}
