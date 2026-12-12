import type { ToolDefinition } from '../../api/client'

export const SITE_NAME = 'OpenTools'
export const HOME_TITLE = 'OpenTools - free PDF and image tools'
export const HOME_DESCRIPTION =
  'Free tools for PDFs, images, spreadsheets, text and developers. Most run in your browser, so your files stay on your device.'

export function toolTitle(tool: Pick<ToolDefinition, 'name'>): string {
  const long = `${tool.name} - free, private | ${SITE_NAME}`
  return long.length <= 60 ? long : `${tool.name} | ${SITE_NAME}`
}

export function toolDescription(
  tool: Pick<ToolDefinition, 'description' | 'processing_mode'>,
): string {
  const tail =
    tool.processing_mode === 'browser'
      ? ' Runs in your browser; nothing is uploaded.'
      : ' Files are uploaded and deleted after processing.'
  const full = tool.description + tail
  return full.length <= 160 ? full : tool.description.slice(0, 160)
}
