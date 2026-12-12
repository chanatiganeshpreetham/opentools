/** Direct runtime dependencies and their licences. A unit test fails if package.json and this list diverge. */
export const RUNTIME_LICENCES: { name: string; licence: string; use: string }[] = [
  { name: '@cantoo/fontkit', licence: 'MIT', use: 'Embedding fonts in PDFs' },
  { name: '@cantoo/pdf-lib', licence: 'MIT', use: 'Editing PDFs' },
  { name: 'cron-parser', licence: 'MIT', use: 'Next cron run times' },
  { name: 'cronstrue', licence: 'MIT', use: 'Explaining cron expressions' },
  { name: 'fflate', licence: 'MIT', use: 'ZIP files' },
  {
    name: 'dompurify',
    licence: '(MPL-2.0 OR Apache-2.0)',
    use: 'Sanitising the Markdown preview (Apache-2.0 elected)',
  },
  { name: 'jsqr', licence: 'Apache-2.0', use: 'Reading QR codes' },
  { name: 'marked', licence: 'MIT', use: 'Markdown parser' },
  { name: 'pdfjs-dist', licence: 'Apache-2.0', use: 'Reading and drawing PDFs' },
  { name: 'qrcode-generator', licence: 'MIT', use: 'Making QR codes' },
  { name: 'react', licence: 'MIT', use: 'User interface' },
  { name: 'react-dom', licence: 'MIT', use: 'User interface' },
  { name: 'react-router-dom', licence: 'MIT', use: 'Page navigation' },
  { name: 'read-excel-file', licence: 'MIT', use: 'Reading .xlsx files' },
  { name: 'smol-toml', licence: 'BSD-3-Clause', use: 'TOML' },
  { name: 'write-excel-file', licence: 'MIT', use: 'Writing .xlsx files' },
  { name: 'yaml', licence: 'ISC', use: 'YAML' },
]
