import { EditPdfTool } from './EditPdf'

/** Sign PDF: the same editor, opened on the signature dialog. */
export default function SignPdf() {
  return <EditPdfTool startWith="signature" />
}
