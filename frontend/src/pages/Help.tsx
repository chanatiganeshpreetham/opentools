import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useDocumentMeta } from '../components/useDocumentMeta'
import { catalog } from '../lib/site/catalog'

const available = catalog.filter((t) => t.availability === 'available')
const serverTools = available.filter((t) => t.processing_mode !== 'browser')

/** Static help page. Counts and tool names come from the catalogue so they cannot drift. */
export default function Help() {
  useDocumentMeta(
    'Help and FAQ | OpenTools',
    'Is my file uploaded, which tools use the server, file size limits and how to report a problem.',
  )
  const { hash } = useLocation()
  // In-page links such as /help#report: the router does not scroll to hashes by itself.
  useEffect(() => {
    if (!hash) return
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 0)
    return () => clearTimeout(t)
  }, [hash])
  const serverMax = Math.max(0, ...serverTools.map((t) => t.limits.max_file_mb ?? 0))
  const q = 'text-base font-semibold'
  return (
    <article className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Help and FAQ</h1>

      <section aria-labelledby="h-upload">
        <h2 id="h-upload" className={q}>
          Is my file uploaded?
        </h2>
        <p className="mt-1 text-slate-700">
          Not for most tools. {available.length - serverTools.length} of the {available.length}{' '}
          tools run in your browser, so your files stay on your device and nothing is sent to us.
          Every tool page shows a badge: &quot;On your device&quot; or &quot;Uploads to our
          server&quot;.
        </p>
      </section>

      <section aria-labelledby="h-server">
        <h2 id="h-server" className={q}>
          Which tools use the server?
        </h2>
        <p className="mt-1 text-slate-700">
          {serverTools.length === 1 ? 'One tool runs' : `${serverTools.length} tools run`} on our
          server:
        </p>
        <ul className="mt-1 list-disc pl-5 text-slate-700">
          {serverTools.map((t) => (
            <li key={t.id}>
              <Link to={`/tools/${t.id}`} className="underline">
                {t.name}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-slate-700">
          They say so before you choose a file, and nothing is uploaded until you press the button.
          Uploaded files are deleted as soon as the result is sent, and removed within 30 minutes by
          default. See{' '}
          <Link to="/privacy" className="underline">
            Privacy
          </Link>{' '}
          for details.
        </p>
      </section>

      <section aria-labelledby="h-limits">
        <h2 id="h-limits" className={q}>
          How big can my file be?
        </h2>
        <p className="mt-1 text-slate-700">
          Each tool page lists its limits under &quot;Limits&quot;.{' '}
          {serverMax > 0 && `Tools that upload accept files up to ${serverMax} MB. `}
          Tools that run in your browser are limited by your device&apos;s memory, so very large
          files can be slow or fail on phones and older computers. If that happens, try a smaller
          file or a computer.
        </p>
      </section>

      <section aria-labelledby="h-compress">
        <h2 id="h-compress" className={q}>
          Why did Compress PDF barely change my file?
        </h2>
        <p className="mt-1 text-slate-700">
          Compress PDF removes wasteful structure inside a PDF and does not lower image quality.
          PDFs saved from Word or other apps often get smaller. Scans and photo-heavy PDFs are
          mostly images, so they may stay about the same size. The tool shows the size before and
          after.
        </p>
      </section>

      <section aria-labelledby="h-account">
        <h2 id="h-account" className={q}>
          Do I need an account?
        </h2>
        <p className="mt-1 text-slate-700">
          No. There is no sign-in and no watermark. Only your favourite and recently used tool
          names, and your theme choice, are remembered, in this browser.
        </p>
      </section>

      <section aria-labelledby="report">
        <h2 id="report" className={q}>
          How do I report a problem?
        </h2>
        <p className="mt-1 text-slate-700">
          There is not yet a public place to send reports; a link will be added here when there is
          one. When you report a problem, please include the tool name, what you chose, and the
          message you saw. Do not send private documents.
        </p>
      </section>

      <p>
        <Link to="/" className="underline">
          Back to all tools
        </Link>
      </p>
    </article>
  )
}
