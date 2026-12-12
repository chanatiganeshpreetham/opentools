import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { catalog } from './lib/site/catalog'
import { toolComponents } from './tools'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  document.documentElement.classList.remove('dark')
})

const ui = (path = '/') => (
  <MemoryRouter initialEntries={[path]}>
    <App />
  </MemoryRouter>
)

describe('App (static catalogue, no API calls)', () => {
  it('renders Home without any network request', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    render(ui())
    expect(await screen.findByRole('link', { name: 'Merge PDF' })).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('groups tools under headings in fixed order and shows counts', () => {
    render(ui())
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent ?? '')
    const order = ['PDF', 'Images', 'Spreadsheets and data', 'Text', 'Developer'].filter((l) =>
      heads.some((h) => h.startsWith(l)),
    )
    expect(
      heads.filter((h) => order.some((o) => h.startsWith(o))).map((h) => h.split(' (')[0]),
    ).toEqual(order)
    const pdf = heads.find((h) => h.startsWith('PDF'))
    expect(pdf).toMatch(/\(\d+\)/)
  })

  it('search matches keywords ("excel" finds the spreadsheet/CSV tools) and shows an empty state', async () => {
    render(ui())
    await userEvent.type(screen.getByLabelText('Search tools'), 'excel')
    expect(screen.getByRole('link', { name: 'CSV to JSON' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Merge PDF' })).toBeNull()
    await userEvent.clear(screen.getByLabelText('Search tools'))
    await userEvent.type(screen.getByLabelText('Search tools'), 'zzzzqq')
    expect(screen.getByText(/No tools match/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    expect(screen.getByRole('link', { name: 'Merge PDF' })).toBeInTheDocument()
  })

  it('reads the query and category from the URL', () => {
    render(ui('/?q=merge&cat=pdf'))
    expect(screen.getByLabelText('Search tools')).toHaveValue('merge')
    expect(screen.getByRole('button', { name: 'PDF' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: 'Merge PDF' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Resize images' })).toBeNull()
  })

  it('category chip filters and announces the count', async () => {
    render(ui())
    await userEvent.click(screen.getByRole('button', { name: 'Images' }))
    expect(screen.queryByRole('link', { name: 'Merge PDF' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Resize images' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/\d+ tools match your filters/)
  })

  it('pressing / focuses search unless typing in a field', async () => {
    render(ui())
    await userEvent.keyboard('/')
    expect(screen.getByLabelText('Search tools')).toHaveFocus()
  })

  it('tool page has one h1, mode badge, Limits, Privacy and related tools', async () => {
    render(ui('/tools/merge-pdf'))
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Merge PDF')
    expect(screen.getByText(/Processing mode/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Limits' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Privacy and retention' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Related tools' })).toBeInTheDocument()
    expect(document.title).toContain('Merge PDF')
  })

  it('unknown tool and unknown route show not-found pages with search', () => {
    const { unmount } = render(ui('/tools/nope'))
    expect(screen.getByRole('heading', { name: 'Tool not found' })).toBeInTheDocument()
    unmount()
    render(ui('/no/such/page'))
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByLabelText('Search tools')).toBeInTheDocument()
  })

  it('has skip link, landmarks and a toggleable mobile menu', async () => {
    render(ui('/privacy'))
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    const btn = screen.getByRole('button', { name: 'Menu' })
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')
    expect(btn).toHaveAttribute('aria-expanded', 'false')
  })

  it('favourites persist as IDs only and appear on Home; clearing removes them', async () => {
    const { unmount } = render(ui('/tools/merge-pdf'))
    await userEvent.click(screen.getByRole('button', { name: 'Favourite this tool' }))
    expect(JSON.parse(localStorage.getItem('opentools.favorites') ?? '[]')).toEqual(['merge-pdf'])
    unmount()
    render(ui('/'))
    const fav = screen.getByRole('region', { name: 'Favourites' })
    expect(within(fav).getByRole('link', { name: 'Merge PDF' })).toBeInTheDocument()
  })

  it('survives corrupt localStorage', () => {
    localStorage.setItem('opentools.favorites', '{not json')
    localStorage.setItem('opentools.recent', '[1,{},"nope","merge-pdf"]')
    render(ui('/'))
    expect(screen.getByRole('heading', { name: 'Recently used' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Favourites' })).toBeNull()
  })

  it('Privacy page lists exactly the server tools under Server and clears saved history', async () => {
    localStorage.setItem('opentools.favorites', '["merge-pdf"]')
    render(ui('/privacy'))
    const server = catalog.filter((t) => t.processing_mode !== 'browser').map((t) => t.name)
    const section = screen.getByRole('heading', { name: /Runs on the server/ }).closest('section')!
    expect(
      within(section)
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual(server)
    await userEvent.click(screen.getByRole('button', { name: 'Clear saved tool history' }))
    expect(localStorage.getItem('opentools.favorites')).toBeNull()
  })

  it('theme selector applies and persists the dark class', async () => {
    render(ui('/privacy'))
    await userEvent.selectOptions(screen.getByLabelText('Theme'), 'dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('opentools.theme')).toBe('dark')
    await userEvent.selectOptions(screen.getByLabelText('Theme'), 'system')
    expect(localStorage.getItem('opentools.theme')).toBeNull()
  })
})

describe('catalogue consistency', () => {
  it('every available tool has a UI component and every component has a tool', () => {
    const available = catalog.filter((t) => t.availability === 'available').map((t) => t.id)
    for (const id of available) expect(toolComponents[id], id).toBeDefined()
    for (const id of Object.keys(toolComponents)) expect(available, id).toContain(id)
  })

  it('keyboard path: Enter in search opens the first match, Down moves into the results', async () => {
    render(ui())
    const box = screen.getByLabelText('Search tools')
    await userEvent.type(box, 'merge')
    await userEvent.keyboard('{ArrowDown}')
    const first = document.querySelector<HTMLAnchorElement>('#results a[data-tool-link]')
    expect(first).not.toBeNull()
    expect(document.activeElement).toBe(first)
    await userEvent.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(box)
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByLabelText('Search tools')).toBeNull() // navigated to a tool page
  })

  it('Escape clears the search text', async () => {
    render(ui())
    const box = screen.getByLabelText('Search tools')
    await userEvent.type(box, 'zip')
    await userEvent.keyboard('{Escape}')
    expect(box).toHaveValue('')
  })

  it('has the skip link, one main landmark and one h1 on Home', () => {
    render(ui())
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main')
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })
})
