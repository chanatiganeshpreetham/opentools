export default function Privacy() {
  return (
    <article className="space-y-3">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <p>Tools marked “Local” run in your browser; your files are not uploaded.</p>
      <p>
        Tools marked “Server” upload files for processing. Server-side files are temporary and are
        deleted within 30 minutes by default (self-hosters can change this).
      </p>
      <p>No document contents are sent to third-party services. No account is required.</p>
    </article>
  )
}
