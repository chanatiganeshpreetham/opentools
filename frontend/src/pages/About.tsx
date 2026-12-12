import { Link } from 'react-router-dom'
import { useDocumentMeta } from '../components/useDocumentMeta'
import { RUNTIME_LICENCES } from '../lib/site/licences'

export default function About() {
  useDocumentMeta(
    'About and licences | OpenTools',
    'OpenTools is free software whose own code is MIT licensed. The libraries it uses and their licences.',
  )
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">About and licences</h1>
      <section aria-labelledby="own">
        <h2 id="own" className="text-lg font-semibold">
          OpenTools
        </h2>
        <p className="mt-2">
          OpenTools is free to use. Its own code is released under the MIT licence (copyright holder
          name provisional: "OpenTools contributors"). A link to the source code will be added here
          when the repository is made public. Hosting has real costs; core features need no account
          or API key. See{' '}
          <Link to="/privacy" className="underline">
            Privacy
          </Link>{' '}
          for how each tool handles your files.
        </p>
      </section>
      <section aria-labelledby="libs">
        <h2 id="libs" className="text-lg font-semibold">
          Third-party libraries
        </h2>
        <p className="mt-2">
          These libraries are shipped to your browser. Each keeps its own licence; indirect
          dependencies and full licence texts are listed in THIRD_PARTY_NOTICES.md in the source
          repository.
        </p>
        <table className="mt-3 w-full text-left text-sm">
          <caption className="sr-only">Direct runtime libraries and licences</caption>
          <thead>
            <tr>
              <th scope="col" className="py-1 pr-4">
                Library
              </th>
              <th scope="col" className="py-1 pr-4">
                Licence
              </th>
              <th scope="col" className="py-1">
                Used for
              </th>
            </tr>
          </thead>
          <tbody>
            {RUNTIME_LICENCES.map((l) => (
              <tr key={l.name} className="border-t border-slate-300">
                <th scope="row" className="py-1 pr-4 font-normal">
                  {l.name}
                </th>
                <td className="py-1 pr-4">{l.licence}</td>
                <td className="py-1">{l.use}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
