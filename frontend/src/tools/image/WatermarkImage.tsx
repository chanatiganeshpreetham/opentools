import { useState } from 'react'
import { encodePixels, loadPixels } from '../../lib/image/canvas'
import { ImageError } from '../../lib/image/errors'
import { EXT, outputName } from '../../lib/image/names'
import { ANCHORS, blend, place, tile, type Anchor, type Rgba } from '../../lib/image/watermark'
import { inputCls } from '../shared'
import BatchImageTool from './BatchImageTool'

const ANCHOR_LABEL: Record<Anchor, string> = {
  tl: 'Top left',
  tc: 'Top centre',
  tr: 'Top right',
  ml: 'Middle left',
  mc: 'Centre',
  mr: 'Middle right',
  bl: 'Bottom left',
  bc: 'Bottom centre',
  br: 'Bottom right',
}

function textOverlay(text: string, px: number, colour: string): Rgba {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new ImageError('unsupported', 'Your browser cannot create a drawing surface.')
  const font = `bold ${px}px system-ui, "Segoe UI", Arial, sans-serif`
  ctx.font = font
  const w = Math.max(1, Math.ceil(ctx.measureText(text).width) + 4)
  const h = Math.max(1, Math.ceil(px * 1.4))
  c.width = w
  c.height = h
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.fillStyle = colour
  ctx.fillText(text, 2, h / 2)
  const d = ctx.getImageData(0, 0, w, h)
  c.width = 0
  c.height = 0
  return { width: w, height: h, data: d.data }
}

async function logoOverlay(logo: File, targetWidth: number): Promise<Rgba> {
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(logo)
  } catch {
    throw new ImageError('invalid', 'The logo could not be read. Use a PNG, JPEG or WebP picture.')
  }
  const w = Math.max(1, Math.round(targetWidth))
  const h = Math.max(1, Math.round((bmp.height * w) / bmp.width))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new ImageError('unsupported', 'Your browser cannot create a drawing surface.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const d = ctx.getImageData(0, 0, w, h)
  c.width = 0
  c.height = 0
  return { width: w, height: h, data: d.data }
}

export default function WatermarkImage() {
  const [kind, setKind] = useState<'text' | 'logo'>('text')
  const [text, setText] = useState('© Your name')
  const [colour, setColour] = useState('#ffffff')
  const [logo, setLogo] = useState<File | null>(null)
  const [anchor, setAnchor] = useState<Anchor>('br')
  const [opacity, setOpacity] = useState(50)
  const [scale, setScale] = useState(25)
  const [margin, setMargin] = useState(2)
  const [repeat, setRepeat] = useState(false)

  return (
    <BatchImageTool
      actionLabel="Add watermark"
      zipName="watermarked-images.zip"
      precheck={() =>
        kind === 'text' && text.trim() === ''
          ? 'Enter the watermark text.'
          : kind === 'logo' && !logo
            ? 'Choose a logo picture first.'
            : null
      }
      options={
        <div className="space-y-4">
          <fieldset>
            <legend className="font-medium">Watermark</legend>
            <label className="mt-1 flex items-center gap-2">
              <input
                type="radio"
                name="wm-kind"
                checked={kind === 'text'}
                onChange={() => setKind('text')}
              />{' '}
              Text
            </label>
            <label className="mt-1 flex items-center gap-2">
              <input
                type="radio"
                name="wm-kind"
                checked={kind === 'logo'}
                onChange={() => setKind('logo')}
              />{' '}
              Logo picture
            </label>
          </fieldset>
          {kind === 'text' ? (
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label htmlFor="wm-t" className="block font-medium">
                  Text
                </label>
                <input
                  id="wm-t"
                  className={`${inputCls} mt-1 w-64`}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={80}
                />
              </div>
              <div>
                <label htmlFor="wm-c" className="block font-medium">
                  Colour
                </label>
                <input
                  id="wm-c"
                  type="color"
                  className="mt-1 h-11 w-16"
                  value={colour}
                  onChange={(e) => setColour(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="wm-l" className="block font-medium">
                Logo (PNG with transparency works best)
              </label>
              <input
                id="wm-l"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="mt-1"
                onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
              />
            </div>
          )}
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="wm-a" className="block font-medium">
                Position
              </label>
              <select
                id="wm-a"
                className={`${inputCls} mt-1`}
                value={anchor}
                onChange={(e) => setAnchor(e.target.value as Anchor)}
                disabled={repeat}
              >
                {ANCHORS.map((a) => (
                  <option key={a} value={a}>
                    {ANCHOR_LABEL[a]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wm-o" className="block font-medium">
                Opacity: {opacity} %
              </label>
              <input
                id="wm-o"
                type="range"
                min={1}
                max={100}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="mt-2 w-48"
              />
            </div>
            <div>
              <label htmlFor="wm-s" className="block font-medium">
                Size: {scale} % of the width
              </label>
              <input
                id="wm-s"
                type="range"
                min={3}
                max={100}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="mt-2 w-48"
              />
            </div>
            <div>
              <label htmlFor="wm-m" className="block font-medium">
                Margin: {margin} % of the width
              </label>
              <input
                id="wm-m"
                type="range"
                min={0}
                max={20}
                value={margin}
                onChange={(e) => setMargin(Number(e.target.value))}
                className="mt-2 w-48"
              />
            </div>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />{' '}
            Repeat across the whole picture
          </label>
          <p className="text-sm text-slate-700">
            The mark is drawn into the pixels, so it cannot be switched off later, but it can be
            hidden by cropping or retouching: a watermark deters casual reuse, it does not prevent
            it. JPEG and WebP results are saved again (lossy); PNG stays exact. Text uses a font
            from your own device. Animated images keep only the first frame; metadata is not copied
            to the result.
          </p>
        </div>
      }
      process={async (file) => {
        const px = await loadPixels(file)
        const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
        const fmt: 'png' | 'jpeg' | 'webp' =
          head[0] === 0xff ? 'jpeg' : head[0] === 0x52 ? 'webp' : 'png'
        const target = Math.max(4, Math.round((px.width * scale) / 100))
        let ov: Rgba
        if (kind === 'text') {
          // size the text so that it is `scale` percent of the image width
          const probe = textOverlay(text, 100, colour)
          ov = textOverlay(
            text,
            Math.max(6, Math.round((100 * target) / Math.max(1, probe.width))),
            colour,
          )
        } else ov = await logoOverlay(logo as File, target)
        const m = Math.round((px.width * margin) / 100)
        const data = repeat
          ? tile(px, ov, Math.round(ov.height / 2), opacity)
          : (() => {
              const p = place(px.width, px.height, ov.width, ov.height, anchor, m)
              return blend(px, ov, p.x, p.y, opacity)
            })()
        const enc = await encodePixels({ width: px.width, height: px.height, data }, fmt, 0.92)
        return {
          bytes: enc.bytes,
          filename: outputName(file.name, '-watermarked', EXT[fmt] as string),
          mime: enc.mime,
          note: `${ov.width}×${ov.height} px mark.`,
        }
      }}
    />
  )
}
