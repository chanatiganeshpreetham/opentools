import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { FEATURED_JOBS, PER_GROUP_LIMIT } from '../lib/curation'
import { catalog, groupOf } from '../lib/site/catalog'
import { pickButtonText, touchLabel } from '../tools/shared'

afterEach(() => localStorage.clear())

const ui = (path = '/') => (
  <MemoryRouter initialEntries={[path]}>
    <App />
  </MemoryRouter>
)

describe('Home as jobs', () => {
  it('shows the common-jobs strip with plain names and a More tools anchor', () => {
    render(ui())
    const strip = screen.getByRole('region', { name: 'Common jobs' })
    const links = within(strip).getAllByRole('link')
    // one link per job plus "More tools"
    expect(links).toHaveLength(FEATURED_JOBS.length + 1)
    expect(within(strip).getByRole('link', { name: /^Compress PDF/ })).toHaveAttribute(
      'href',
      '/tools/optimize-pdf',
    )
    expect(within(strip).getByRole('link', { name: 'More tools' })).toHaveAttribute(
      'href',
      '#categories',
    )
  })

  it('hides the strip while searching', async () => {
    render(ui())
    await userEvent.type(screen.getByLabelText('Search tools'), 'compress')
    expect(screen.queryByRole('region', { name: 'Common jobs' })).toBeNull()
  })

  it('finds tools by the words people type', async () => {
    render(ui('/?q=pdf to jpg'))
    expect(screen.getByRole('link', { name: 'PDF to JPG / PNG' })).toBeInTheDocument()
    render(ui('/?q=shrink pdf'))
    expect(screen.getAllByRole('link', { name: 'Compress PDF' }).length).toBeGreaterThan(0)
  })

  it('shows the top tools per category and "Show all N" reveals the rest', async () => {
    render(ui())
    const pdfTotal = catalog.filter(
      (t) => groupOf(t) === 'pdf' && t.availability === 'available',
    ).length
    const section = screen.getByRole('region', { name: /^PDF/ })
    expect(within(section).getAllByRole('heading', { level: 3 })).toHaveLength(PER_GROUP_LIMIT)
    expect(within(section).getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Merge PDF')
    await userEvent.click(within(section).getByRole('button', { name: `Show all ${pdfTotal}` }))
    expect(within(section).getAllByRole('heading', { level: 3 })).toHaveLength(pdfTotal)
  })

  it('a category filter shows every tool in it, with no toggle', () => {
    render(ui('/?cat=pdf'))
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
  })
})

describe('header, help and not-found', () => {
  it('header has category links and Help', () => {
    render(ui('/help'))
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    for (const [name, href] of [
      ['Tools', '/'],
      ['PDF', '/?cat=pdf'],
      ['Images', '/?cat=image'],
      ['Data', '/?cat=data'],
      ['Text', '/?cat=text'],
      ['Developer', '/?cat=developer'],
      ['Help', '/help'],
    ]) {
      expect(within(nav).getByRole('link', { name })).toHaveAttribute('href', href)
    }
    expect(within(nav).getByRole('link', { name: 'Help' })).toHaveAttribute('aria-current', 'page')
  })

  it('Help page answers the main questions and lists the server tools from the catalogue', () => {
    render(ui('/help'))
    expect(screen.getByRole('heading', { level: 1, name: 'Help and FAQ' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Is my file uploaded?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'How do I report a problem?' })).toBeInTheDocument()
    const server = catalog.filter((t) => t.processing_mode !== 'browser')
    for (const t of server) expect(screen.getByRole('link', { name: t.name })).toBeInTheDocument()
  })

  it('NotFound adds a robots noindex tag and removes it when leaving', () => {
    const { unmount } = render(ui('/nowhere'))
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    unmount()
    expect(document.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('tool page related tools are the hand-picked ones', () => {
    render(ui('/tools/merge-pdf'))
    const nav = screen.getByRole('navigation', { name: 'Related tools' })
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual([
      '/tools/organize-pdf',
      '/tools/reorder-pdf',
      '/tools/optimize-pdf',
      '/tools/pdf-page-numbers',
    ])
  })
})

describe('server tools show one short banner with Details', () => {
  it('Protect PDF: banner heading before upload, text behind Details', async () => {
    render(ui('/tools/protect-pdf'))
    expect(await screen.findByRole('heading', { name: /uploaded/ })).toBeInTheDocument()
    expect(screen.getAllByText('Details')).toHaveLength(1)
  })
})

describe('first action', () => {
  it('names the primary button from what the tool accepts', () => {
    expect(pickButtonText('application/pdf,.pdf', true)).toBe('Select PDF files')
    expect(pickButtonText('application/pdf,.pdf')).toBe('Select PDF')
    expect(pickButtonText('image/png,image/jpeg', true)).toBe('Select images')
    expect(pickButtonText('.csv,.xlsx', true)).toBe('Select files')
  })

  it('uses "Tap to choose" wording for touch screens', () => {
    expect(touchLabel('Choose a PDF or drop it here')).toBe('Tap to choose a PDF')
    expect(touchLabel('Choose images or drop them here')).toBe('Tap to choose images')
    expect(touchLabel('Choose two or more CSV or Excel files, or drop them here')).toBe(
      'Tap to choose two or more CSV or Excel files',
    )
  })

  it('renders the primary select button on a tool page', () => {
    render(ui('/tools/merge-pdf'))
    return screen.findByText('Select PDF files')
  })
})
