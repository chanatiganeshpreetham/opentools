import { useEffect, useMemo, useState } from 'react'
import { downloadBytes } from '../../lib/download'
import {
  asCssUrl,
  asHtmlImg,
  asMarkdownImg,
  encodeImage,
  EXT_FOR,
  MAX_DATA_URI_BYTES,
  parseImageText,
  type EncodedImage,
} from '../../lib/image/dataUri'
import { formatBytes } from '../../lib/pdf/limits'
import { attempt, Field, Output, Select, Valid, Warnings } from '../dev/parts'
import { btnPrimary, ErrorBox, FileDropzone, messageOf } from '../shared'

const ACCEPT =
  '.png,.jpg,.jpeg,.gif,.webp,.bmp,.ico,.avif,.svg,image/png,image/jpeg,image/gif,image/webp,image/bmp,image/x-icon,image/avif,image/svg+xml'

/** Object URL for a preview; revoked when the bytes change. SVG is only ever shown through <img>, where scripts do not run. */
function usePreview(bytes: Uint8Array | null, mime: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!bytes || !mime) return
    const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
    // The object URL is an external resource that must be created after mount and revoked on cleanup.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [bytes, mime])
  return bytes && mime ? url : null
}

type OutKind = 'uri' | 'base64' | 'css' | 'html' | 'md'

function ToBase64() {
  const [file, setFile] = useState<File | null>(null)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<OutKind>('uri')
  const enc = useMemo(
    () =>
      bytes && file ? attempt<EncodedImage>(() => encodeImage(bytes, `"${file.name}"`)) : null,
    [bytes, file],
  )
  const preview = usePreview(bytes, enc?.ok ? enc.value.mime : null)

  const pick = async (files: File[]) => {
    setError(null)
    const f = files[0]
    if (!f) return
    if (f.size > MAX_DATA_URI_BYTES) {
      setFile(null)
      setBytes(null)
      return setError(
        `"${f.name}" is ${formatBytes(f.size)}. The limit for this tool is ${formatBytes(MAX_DATA_URI_BYTES)}.`,
      )
    }
    try {
      setBytes(new Uint8Array(await f.arrayBuffer()))
      setFile(f)
    } catch (e) {
      setError(messageOf(e))
    }
  }
  const text = enc?.ok
    ? {
        uri: enc.value.dataUri,
        base64: enc.value.base64,
        css: asCssUrl(enc.value.dataUri),
        html: asHtmlImg(enc.value.dataUri),
        md: asMarkdownImg(enc.value.dataUri),
      }[kind]
    : ''
  return (
    <div className="space-y-4">
      <FileDropzone
        accept={ACCEPT}
        label="Choose an image or drop it here"
        hint="PNG, JPEG, GIF, WebP, BMP, ICO, AVIF or SVG, up to 20 MB. Processed in your browser."
        onFiles={pick}
      />
      <ErrorBox message={error} />
      {enc && !enc.ok && <ErrorBox message={enc.message} />}
      {enc?.ok && file && (
        <>
          <Valid>
            {file.name}: {enc.value.mime}, {formatBytes(enc.value.bytes)} becomes{' '}
            {formatBytes(enc.value.base64.length)} of Base64 text.
          </Valid>
          {preview && (
            <img
              src={preview}
              alt={`Preview of ${file.name}`}
              className="max-h-48 max-w-full rounded border border-slate-300 bg-[repeating-conic-gradient(#e2e8f0_0_25%,#ffffff_0_50%)] bg-[length:16px_16px] object-contain"
            />
          )}
          <Select
            label="Output"
            value={kind}
            onChange={setKind}
            options={[
              ['uri', 'Data URI (data:image/…;base64,…)'],
              ['base64', 'Base64 only'],
              ['css', 'CSS url("…")'],
              ['html', 'HTML <img> tag'],
              ['md', 'Markdown image'],
            ]}
          />
          <Output
            label="Result"
            value={text}
            filename={`${kind === 'uri' || kind === 'base64' ? 'image' : kind}.txt`}
            rows={8}
          />
        </>
      )}
    </div>
  )
}

function FromBase64() {
  const [text, setText] = useState('')
  const r = useMemo(() => (text.trim() === '' ? null : attempt(() => parseImageText(text))), [text])
  const bytes = r?.ok ? r.value.bytes : null
  const preview = usePreview(bytes, r?.ok ? r.value.mime : null)
  return (
    <div className="space-y-4">
      <Field
        label="Base64 text or data URI"
        value={text}
        onChange={setText}
        rows={8}
        placeholder="data:image/png;base64,iVBORw0KGgo…"
        help="Also accepts CSS url(…), an HTML <img> tag or a Markdown image that contains a data URI."
      />
      {r && !r.ok && <ErrorBox message={r.message} />}
      {r?.ok && (
        <>
          <Warnings list={r.value.warnings} />
          <Valid>
            Decoded a {r.value.mime} image of {formatBytes(r.value.bytes.length)}.
          </Valid>
          {preview && (
            <img
              src={preview}
              alt="Decoded image"
              className="max-h-64 max-w-full rounded border border-slate-300 bg-[repeating-conic-gradient(#e2e8f0_0_25%,#ffffff_0_50%)] bg-[length:16px_16px] object-contain"
            />
          )}
          <button
            type="button"
            className={btnPrimary}
            onClick={() =>
              downloadBytes(r.value.bytes, `image.${EXT_FOR[r.value.mime]}`, r.value.mime)
            }
          >
            Download image.{EXT_FOR[r.value.mime]}
          </button>
        </>
      )}
    </div>
  )
}

export default function ImageToBase64() {
  const [mode, setMode] = useState<'to' | 'from'>('to')
  return (
    <div className="space-y-4">
      <Select
        label="Direction"
        value={mode}
        onChange={setMode}
        options={[
          ['to', 'Image → Base64 / data URI'],
          ['from', 'Base64 / data URI → image'],
        ]}
      />
      {mode === 'to' ? <ToBase64 /> : <FromBase64 />}
      <p className="text-sm text-slate-700">
        The file type is read from the file&apos;s contents, not its name. Base64 makes data about a
        third bigger, and large data URIs make pages and style sheets slow, so inline only small
        images. SVG images are shown through an image element, where scripts do not run, and are not
        edited. Nothing is uploaded.
      </p>
    </div>
  )
}
