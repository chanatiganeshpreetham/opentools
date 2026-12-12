import { useId, useMemo, useState } from 'react'
import { downloadBytes } from '../../lib/download'
import {
  EMPTY_VCARD,
  geoPayload,
  mailtoPayload,
  smsPayload,
  telPayload,
  urlPayload,
  vcardPayload,
  type SmsFormat,
  type VcardInput,
} from '../../lib/qr/presets'
import { makeQr, toImageData, toSvg, wifiPayload, type Ecc } from '../../lib/qr/qr'
import { attempt, Check, Field, Select, Valid } from '../dev/parts'
import { btnPrimary, btnSecondary, ErrorBox, inputCls } from '../shared'

type Kind = 'text' | 'url' | 'wifi' | 'vcard' | 'mailto' | 'tel' | 'sms' | 'geo'

/** A labelled single-line input with its own id. */
function Line(props: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  hint?: string
  inputMode?: 'text' | 'tel' | 'email' | 'url' | 'decimal'
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <input
        id={id}
        type={props.type ?? 'text'}
        inputMode={props.inputMode}
        className={`${inputCls} mt-1 w-full max-w-md`}
        value={props.value}
        autoComplete="off"
        onChange={(e) => props.onChange(e.target.value)}
        aria-describedby={props.hint ? `${id}-h` : undefined}
      />
      {props.hint && (
        <p id={`${id}-h`} className="text-sm text-slate-700">
          {props.hint}
        </p>
      )}
    </div>
  )
}

async function pngBytes(text: string, ecc: Ecc, scale: number): Promise<Uint8Array> {
  const img = toImageData(makeQr(text, ecc), scale)
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0)
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
  if (!blob) throw new Error('png')
  return new Uint8Array(await blob.arrayBuffer())
}

export default function QrGenerator() {
  const [kind, setKind] = useState<Kind>('text')
  const [text, setText] = useState('')
  const [ssid, setSsid] = useState('')
  const [password, setPassword] = useState('')
  const [security, setSecurity] = useState<'WPA' | 'WEP' | 'nopass'>('WPA')
  const [hidden, setHidden] = useState(false)
  const [card, setCard] = useState<VcardInput>(EMPTY_VCARD)
  const [mail, setMail] = useState({ to: '', cc: '', subject: '', body: '' })
  const [phone, setPhone] = useState('')
  const [smsText, setSmsText] = useState('')
  const [smsFormat, setSmsFormat] = useState<SmsFormat>('sms')
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [ecc, setEcc] = useState<Ecc>('M')
  const [pngError, setPngError] = useState<string | null>(null)

  const payload = useMemo(() => {
    const touched = (...v: string[]) => v.some((x) => x.trim() !== '')
    switch (kind) {
      case 'text':
        return text === '' ? null : attempt(() => text)
      case 'url':
        return text === '' ? null : attempt(() => urlPayload(text))
      case 'wifi':
        return ssid === '' && password === ''
          ? null
          : attempt(() => wifiPayload({ ssid, password, security, hidden }))
      case 'vcard':
        return touched(...Object.values(card)) ? attempt(() => vcardPayload(card)) : null
      case 'mailto':
        return touched(mail.to, mail.cc, mail.subject, mail.body)
          ? attempt(() => mailtoPayload(mail))
          : null
      case 'tel':
        return phone === '' ? null : attempt(() => telPayload(phone))
      case 'sms':
        return touched(phone, smsText) ? attempt(() => smsPayload(phone, smsText, smsFormat)) : null
      case 'geo':
        return touched(lat, lon) ? attempt(() => geoPayload(lat, lon)) : null
    }
  }, [
    kind,
    text,
    ssid,
    password,
    security,
    hidden,
    card,
    mail,
    phone,
    smsText,
    smsFormat,
    lat,
    lon,
  ])
  const qr = useMemo(
    () => (payload?.ok ? attempt(() => makeQr(payload.value, ecc)) : null),
    [payload, ecc],
  )
  const svg = qr?.ok ? toSvg(qr.value, { moduleSize: 8 }) : ''

  return (
    <div className="space-y-4">
      <Select
        label="What to put in the code"
        value={kind}
        onChange={setKind}
        options={[
          ['text', 'Text or a link'],
          ['url', 'Web address (URL)'],
          ['wifi', 'Wi-Fi network'],
          ['vcard', 'Contact card (vCard)'],
          ['mailto', 'Email message'],
          ['tel', 'Phone number'],
          ['sms', 'Text message (SMS)'],
          ['geo', 'Map location'],
        ]}
      />
      {kind === 'text' && (
        <Field
          label="Text or link"
          value={text}
          onChange={setText}
          rows={4}
          placeholder="https://example.com"
        />
      )}
      {kind === 'url' && (
        <Line
          label="Web address"
          value={text}
          onChange={setText}
          inputMode="url"
          hint="https:// is added if you leave it out. Only http and https addresses."
        />
      )}
      {kind === 'wifi' && (
        <div className="space-y-3">
          <div>
            <label htmlFor="ssid" className="block font-medium">
              Network name (SSID)
            </label>
            <input
              id="ssid"
              className={`${inputCls} mt-1 w-full max-w-md`}
              value={ssid}
              onChange={(e) => setSsid(e.target.value)}
            />
          </div>
          <Select
            label="Security"
            value={security}
            onChange={setSecurity}
            options={[
              ['WPA', 'WPA/WPA2/WPA3'],
              ['WEP', 'WEP'],
              ['nopass', 'No password'],
            ]}
          />
          {security !== 'nopass' && (
            <div>
              <label htmlFor="wifipw" className="block font-medium">
                Password
              </label>
              <input
                id="wifipw"
                className={`${inputCls} mt-1 w-full max-w-md`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
              />
            </div>
          )}
          <Check label="Hidden network" checked={hidden} onChange={setHidden} />
        </div>
      )}
      {kind === 'vcard' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ['givenName', 'First name'],
              ['familyName', 'Last name'],
              ['org', 'Organisation'],
              ['title', 'Job title'],
              ['phone', 'Work phone'],
              ['mobile', 'Mobile phone'],
              ['email', 'Email'],
              ['url', 'Website'],
              ['street', 'Street'],
              ['city', 'City'],
              ['region', 'State or region'],
              ['postal', 'Postal code'],
              ['country', 'Country'],
            ] as [keyof VcardInput, string][]
          ).map(([k, label]) => (
            <Line
              key={k}
              label={label}
              value={card[k]}
              onChange={(v) => setCard({ ...card, [k]: v })}
            />
          ))}
          <div className="sm:col-span-2">
            <Field
              label="Note"
              value={card.note}
              onChange={(v) => setCard({ ...card, note: v })}
              rows={3}
            />
          </div>
        </div>
      )}
      {kind === 'mailto' && (
        <div className="space-y-3">
          <Line
            label="To (separate several with commas)"
            value={mail.to}
            onChange={(v) => setMail({ ...mail, to: v })}
            inputMode="email"
          />
          <Line
            label="Cc (optional)"
            value={mail.cc}
            onChange={(v) => setMail({ ...mail, cc: v })}
            inputMode="email"
          />
          <Line
            label="Subject (optional)"
            value={mail.subject}
            onChange={(v) => setMail({ ...mail, subject: v })}
          />
          <Field
            label="Message (optional)"
            value={mail.body}
            onChange={(v) => setMail({ ...mail, body: v })}
            rows={4}
          />
        </div>
      )}
      {(kind === 'tel' || kind === 'sms') && (
        <Line
          label="Phone number"
          value={phone}
          onChange={setPhone}
          inputMode="tel"
          hint="Start with + and the country code for international numbers."
        />
      )}
      {kind === 'sms' && (
        <>
          <Field label="Message (optional)" value={smsText} onChange={setSmsText} rows={3} />
          <Select
            label="Link format"
            value={smsFormat}
            onChange={setSmsFormat}
            options={[
              ['sms', 'sms: link (RFC 5724)'],
              ['smsto', 'SMSTO: (many Android scanners)'],
            ]}
          />
        </>
      )}
      {kind === 'geo' && (
        <div className="flex flex-wrap gap-4">
          <Line
            label="Latitude"
            value={lat}
            onChange={setLat}
            inputMode="decimal"
            hint="-90 to 90"
          />
          <Line
            label="Longitude"
            value={lon}
            onChange={setLon}
            inputMode="decimal"
            hint="-180 to 180"
          />
        </div>
      )}
      <Select
        label="Error correction"
        value={ecc}
        onChange={setEcc}
        options={[
          ['L', 'Low (about 7% can be damaged)'],
          ['M', 'Medium (about 15%)'],
          ['Q', 'Quartile (about 25%)'],
          ['H', 'High (about 30%)'],
        ]}
      />
      {payload && !payload.ok && <ErrorBox message={payload.message} />}
      {qr && !qr.ok && <ErrorBox message={qr.message} />}
      {qr?.ok && (
        <div>
          <Valid>
            QR code ready (version {qr.value.version}, {qr.value.size}×{qr.value.size} modules).
          </Valid>
          <div
            role="img"
            aria-label="Generated QR code"
            className="mt-3 inline-block max-w-full rounded border border-slate-300 bg-[#ffffff] p-2 [&>svg]:h-auto [&>svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              className={btnPrimary}
              onClick={() =>
                downloadBytes(new TextEncoder().encode(svg), 'qr-code.svg', 'image/svg+xml')
              }
            >
              Download SVG
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setPngError(null)
                if (payload?.ok)
                  pngBytes(payload.value, ecc, 10)
                    .then((b) => downloadBytes(b, 'qr-code.png', 'image/png'))
                    .catch(() => setPngError('Your browser could not create the PNG.'))
              }}
            >
              Download PNG
            </button>
          </div>
          <ErrorBox message={pngError} />
        </div>
      )}
      <p className="text-sm text-slate-700">
        The code is made in your browser; the text, link, contact details or Wi-Fi password never
        leave your device. How a phone reacts to a contact, email, SMS or map code depends on its
        camera app, so test the code with the phones you care about before printing. Black on white
        with the empty border kept gives the most reliable scans. The SVG is generated by this page
        from the code matrix, not from your text.
      </p>
    </div>
  )
}
