import { useDocumentMeta } from '../components/useDocumentMeta'
import { catalog } from '../lib/site/catalog'
import { clearSaved, FAVORITES_KEY, RECENT_KEY } from '../lib/site/saved'
import { THEME_KEY } from '../lib/site/theme'

function names(mode: 'browser' | 'server') {
  return catalog
    .filter((t) => t.availability === 'available')
    .filter((t) =>
      mode === 'browser' ? t.processing_mode === 'browser' : t.processing_mode !== 'browser',
    )
    .map((t) => t.name)
}

/** Generated from the tool catalogue, so the lists below cannot drift from what each tool does. */
export default function Privacy() {
  useDocumentMeta(
    'Privacy | OpenTools',
    'What runs in your browser, what is uploaded, and what is stored.',
  )
  const local = names('browser')
  const server = names('server')
  return (
    <article className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Privacy</h1>

      <section aria-labelledby="p-local">
        <h2 id="p-local" className="text-lg font-semibold">
          Runs in your browser ({local.length} tools)
        </h2>
        <p className="mt-1 text-slate-700">
          Your files and text are processed on your device and are not uploaded. Browser processing
          is limited by your device memory and browser.
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {local.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="p-server">
        <h2 id="p-server" className="text-lg font-semibold">
          Runs on the server ({server.length} {server.length === 1 ? 'tool' : 'tools'})
        </h2>
        <p className="mt-1 text-slate-700">
          These tools upload your file for processing. The file is handled in a temporary isolated
          directory and deleted right after processing; leftover files are removed within 30 minutes
          by default. People who host OpenTools themselves control this period.
        </p>
        {server.length > 0 ? (
          <ul className="mt-2 list-disc pl-5 text-sm">
            {server.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm">No tools use the server.</p>
        )}
      </section>

      <section aria-labelledby="p-stored">
        <h2 id="p-stored" className="text-lg font-semibold">
          Stored in your browser
        </h2>
        <p className="mt-1 text-slate-700">
          Only your theme choice (<code>{THEME_KEY}</code>), favourite tools (
          <code>{FAVORITES_KEY}</code>) and recently used tools (<code>{RECENT_KEY}</code>). The
          last two hold tool IDs only, never file names or contents. This stays on your device.
        </p>
        <button
          type="button"
          className="mt-2 min-h-11 rounded border border-slate-500 bg-white px-3 text-sm hover:bg-slate-100"
          onClick={() => {
            clearSaved()
          }}
        >
          Clear saved tool history
        </button>
      </section>

      <section aria-labelledby="p-never">
        <h2 id="p-never" className="text-lg font-semibold">
          What OpenTools does not do
        </h2>
        <ul className="mt-1 list-disc pl-5 text-slate-700">
          <li>No accounts or sign-in.</li>
          <li>No analytics, advertising or third-party requests (no CDN fonts or scripts).</li>
          <li>Document contents are never written to server logs.</li>
          <li>No document contents are sent to third-party services.</li>
        </ul>
      </section>
    </article>
  )
}
