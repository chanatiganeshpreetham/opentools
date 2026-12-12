import { extractText, type ExtractOptions, type ExtractResult } from './extractText'
import { openPdfJs } from './pdfjsDoc'

export async function extractPdfText(data: Uint8Array, o: ExtractOptions): Promise<ExtractResult> {
  const { doc, destroy } = await openPdfJs(data)
  try {
    return await extractText(doc, o)
  } finally {
    await destroy()
  }
}
