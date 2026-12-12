import { Link } from 'react-router-dom'
import { useDocumentMeta } from '../components/useDocumentMeta'

export default function NotFound({ what = 'page' }: { what?: 'page' | 'tool' }) {
  useDocumentMeta('Not found | OpenTools', 'This page does not exist.', true)
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {what === 'tool' ? 'Tool not found' : 'Page not found'}
      </h1>
      <p className="mt-2 text-slate-700">
        There is nothing at this address. Check the link, or find what you need in the list of
        tools.
      </p>
      <form action="/" method="get" role="search" className="mt-4 flex max-w-md gap-2">
        <label htmlFor="nf-q" className="sr-only">
          Search tools
        </label>
        <input
          id="nf-q"
          name="q"
          type="search"
          className="min-h-11 flex-1 rounded border border-slate-500 bg-white px-3 py-2"
        />
        <button type="submit" className="min-h-11 rounded border border-slate-500 px-3">
          Search
        </button>
      </form>
      <p className="mt-4">
        <Link to="/" className="underline">
          Back to all tools
        </Link>
      </p>
    </section>
  )
}
