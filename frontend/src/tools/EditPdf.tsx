import { lazy, Suspense } from 'react'
import { FileDropzone, ErrorBox, Status, useSinglePdf } from './shared'

const EditorShell = lazy(() => import('./pdfedit/EditorShell'))

export function EditPdfTool(props: { startWith?: 'signature' }) {
  const pdf = useSinglePdf()
  return (
    <div>
      {!pdf.file && (
        <>
          <p className="mb-3 text-sm text-slate-800">
            Your file stays on your device. Nothing is uploaded or stored. Add text, pictures,
            shapes, drawings, highlights and a signature on top of the pages. This tool does not
            edit the text or pictures that are already in the PDF.
          </p>
          <FileDropzone
            accept="application/pdf,.pdf"
            label="Choose a PDF or drop it here"
            onFiles={pdf.load}
            disabled={pdf.loading}
          />
        </>
      )}
      <ErrorBox message={pdf.error} />
      {pdf.loading && <Status>Reading the PDF...</Status>}
      {pdf.file && pdf.bytes && (
        <Suspense fallback={<Status>Opening the editor...</Status>}>
          <EditorShell
            key={pdf.file.name + pdf.bytes.length}
            bytes={pdf.bytes}
            fileName={pdf.file.name}
            size={pdf.file.size}
            onReset={pdf.reset}
            startWith={props.startWith}
          />
        </Suspense>
      )}
    </div>
  )
}

export default function EditPdf() {
  return <EditPdfTool />
}
