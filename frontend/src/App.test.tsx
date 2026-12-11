import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { ToolDefinition } from './api/client'
import App from './App'
import { filterTools } from './pages/Home'

const tool: ToolDefinition = {
  id: 'json-formatter',
  name: 'JSON Formatter & Validator',
  category: 'developer',
  description: 'Format and validate JSON text.',
  input_formats: [],
  output_formats: [],
  processing_mode: 'browser',
  limits: { notes: '' },
  multi_file: false,
  privacy: 'Runs entirely in your browser. Nothing is uploaded.',
  availability: 'planned',
}

function stubTools(res: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res))
}
afterEach(() => vi.unstubAllGlobals())

const ui = (path = '/') => (
  <MemoryRouter initialEntries={[path]}>
    <App />
  </MemoryRouter>
)

describe('App', () => {
  it('lists tools from the API with mode badge and planned status', async () => {
    stubTools(new Response(JSON.stringify([tool])))
    render(ui())
    expect(await screen.findByRole('link', { name: tool.name })).toBeInTheDocument()
    expect(screen.getByText('Local')).toBeInTheDocument()
    expect(screen.getByText(/Planned/)).toBeInTheDocument()
  })

  it('shows an accessible error when the API fails', async () => {
    stubTools(new Response('{}', { status: 500 }))
    render(ui())
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load tools')
  })

  it('search filters and shows empty state', async () => {
    stubTools(new Response(JSON.stringify([tool])))
    render(ui())
    await screen.findByRole('link', { name: tool.name })
    await userEvent.type(screen.getByLabelText('Search tools'), 'zzz')
    expect(screen.getByText('No tools match your search.')).toBeInTheDocument()
  })

  it('tool page shows privacy text', async () => {
    stubTools(new Response(JSON.stringify([tool])))
    render(ui('/tools/json-formatter'))
    expect(await screen.findByText(/Nothing is uploaded/)).toBeInTheDocument()
  })

  it('unknown tool shows not found', async () => {
    stubTools(new Response(JSON.stringify([tool])))
    render(ui('/tools/nope'))
    expect(await screen.findByText(/Tool not found/)).toBeInTheDocument()
  })

  it('has skip link, landmarks and a toggleable mobile menu', async () => {
    stubTools(new Response('[]'))
    render(ui('/privacy'))
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    const btn = screen.getByRole('button', { name: 'Menu' })
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
  })

  it('filterTools matches case-insensitively and trims', () => {
    expect(filterTools([tool], '  JSON ')).toHaveLength(1)
    expect(filterTools([tool], 'pdf')).toHaveLength(0)
    expect(filterTools([tool], '')).toHaveLength(1)
  })
})
