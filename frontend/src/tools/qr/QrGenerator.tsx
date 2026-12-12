import { useMemo, useState } from 'react'
import { downloadBytes } from '../../lib/download'
import { makeQr, toImageData, toSvg, wifiPayload, type Ecc } from '../../lib/qr/qr'
import { attempt, Check, Field, Select, Valid } from '../dev/parts'
import { btnPrimary, btnSecondary, ErrorBox, inputCls } from '../shared'

type Kind = 'text' | 'wifi'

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
  const [ecc, setEcc] = useState<Ecc>('M')
  const [pngError, setPngError] = useState<string | null>(null)

  const payload = useMemo(
    () =>
      kind === 'text'
        ? text === ''
          ? null
          : attempt(() => text)
        : ssid === '' && password === ''
          ? null
          : attempt(() => wifiPayload({ ssid, password, security, hidden })),
    [kind, text, ssid, password, security, hidden],
  )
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
          ['wifi', 'Wi-Fi network'],
        ]}
      />
      {kind === 'text' ? (
        <Field
          label="Text or link"
          value={text}
          onChange={setText}
          rows={4}
          placeholder="https://example.com"
        />
      ) : (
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
        The code is made in your browser; the text, link or Wi-Fi password never leaves your device.
        Check by scanning the code with a phone before printing. Black on white with the empty
        border kept gives the most reliable scans. The SVG is generated by this page from the code
        matrix, not from your text.
      </p>
    </div>
  )
}
