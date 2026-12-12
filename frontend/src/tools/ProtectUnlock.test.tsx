import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import ProtectPdf from './ProtectPdf'
import UnlockPdf from './UnlockPdf'

const lock = vi.hoisted(() => ({ protectPdf: vi.fn(), unlockPdf: vi.fn() }))
vi.mock('../lib/pdf/lock', () => lock)

const pdf = () => new File(['%PDF-1.7'], 'My Doc.pdf', { type: 'application/pdf' })
const err = (code: string) => Object.assign(new Error('m'), { code })

beforeEach(() => {
  lock.protectPdf.mockReset()
  lock.unlockPdf.mockReset()
})

async function choose(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, pdf())
}

describe('ProtectPdf', () => {
  it('discloses the server upload before anything is chosen', () => {
    render(<ProtectPdf />)
    expect(screen.getByRole('heading', { name: /uploaded/ })).toBeInTheDocument()
    expect(screen.getByText(/We do not log passwords or file contents/)).toBeInTheDocument()
    expect(screen.getByText(/nobody can recover the file, including us/)).toBeInTheDocument()
  })

  it('uses password inputs with new-password and a working show toggle', async () => {
    const user = userEvent.setup()
    render(<ProtectPdf />)
    const pw = screen.getByLabelText('Password')
    expect(pw).toHaveAttribute('type', 'password')
    expect(pw).toHaveAttribute('autocomplete', 'new-password')
    await user.click(screen.getByRole('button', { name: /^Show password$/ }))
    expect(pw).toHaveAttribute('type', 'text')
  })

  it('stays disabled with a stated reason, then flags a mismatch inline', async () => {
    const user = userEvent.setup()
    render(<ProtectPdf />)
    const btn = screen.getByRole('button', { name: 'Upload and protect' })
    expect(btn).toBeDisabled()
    expect(screen.getByText('Choose a PDF to continue.')).toBeInTheDocument()
    await choose(user)
    await user.type(screen.getByLabelText('Password'), 'abcdefgh')
    await user.type(screen.getByLabelText('Confirm password'), 'abcdefgX')
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute('aria-invalid', 'true')
    expect(btn).toBeDisabled()
    await user.clear(screen.getByLabelText('Confirm password'))
    await user.type(screen.getByLabelText('Confirm password'), 'abcdefgh')
    expect(btn).toBeEnabled()
  })

  it('a short password is accepted; an over-long one (127+ bytes) blocks with a message', async () => {
    const user = userEvent.setup()
    render(<ProtectPdf />)
    await choose(user)
    await user.type(screen.getByLabelText('Password'), 'a')
    await user.type(screen.getByLabelText('Confirm password'), 'a')
    expect(screen.getByRole('button', { name: 'Upload and protect' })).toBeEnabled()
    await user.clear(screen.getByLabelText('Password'))
    await user.click(screen.getByLabelText('Password'))
    await user.paste('é'.repeat(64))
    expect(screen.getByText(/Too long: 128 bytes/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload and protect' })).toBeDisabled()
  })

  it('rejects an owner password equal to the open password', async () => {
    const user = userEvent.setup()
    render(<ProtectPdf />)
    await choose(user)
    await user.type(screen.getByLabelText('Password'), 'secret1')
    await user.type(screen.getByLabelText('Confirm password'), 'secret1')
    await user.click(screen.getByText('Advanced'))
    await user.type(screen.getByLabelText('Owner password (optional)'), 'secret1')
    expect(screen.getByText(/must be different/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload and protect' })).toBeDisabled()
  })

  it('sends options, shows the result, and clears passwords', async () => {
    const user = userEvent.setup()
    lock.protectPdf.mockResolvedValue(new Blob(['x'], { type: 'application/pdf' }))
    render(<ProtectPdf />)
    await choose(user)
    await user.type(screen.getByLabelText('Password'), 'secret1')
    await user.type(screen.getByLabelText('Confirm password'), 'secret1')
    await user.click(screen.getByLabelText('Allow printing'))
    await user.click(screen.getByRole('button', { name: 'Upload and protect' }))
    await waitFor(() => expect(lock.protectPdf).toHaveBeenCalled())
    const opts = lock.protectPdf.mock.calls[0]?.[1]
    expect(opts).toEqual({
      userPassword: 'secret1',
      ownerPassword: undefined,
      allowPrint: false,
      allowCopy: true,
      allowModify: true,
      allowAnnotate: true,
    })
    expect(
      await screen.findByRole('button', { name: /Download My Doc-protected\.pdf/ }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Process another file' }))
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  it.each([
    ['rate_limited', /try again later/],
    ['already_encrypted', /remove it first/],
    ['busy', /busy/],
  ])('maps %s to guidance and keeps the form', async (code, text) => {
    const user = userEvent.setup()
    lock.protectPdf.mockRejectedValue(err(code))
    render(<ProtectPdf />)
    await choose(user)
    await user.type(screen.getByLabelText('Password'), 'secret1')
    await user.type(screen.getByLabelText('Confirm password'), 'secret1')
    await user.click(screen.getByRole('button', { name: 'Upload and protect' }))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveValue('secret1')
  })

  it('cancel aborts the signal', async () => {
    const user = userEvent.setup()
    lock.protectPdf.mockImplementation(
      (_f: File, _o: unknown, signal: AbortSignal) =>
        new Promise((_res, rej) =>
          signal.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))),
        ),
    )
    render(<ProtectPdf />)
    await choose(user)
    await user.type(screen.getByLabelText('Password'), 'secret1')
    await user.type(screen.getByLabelText('Confirm password'), 'secret1')
    await user.click(screen.getByRole('button', { name: 'Upload and protect' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('Cancelled.')).toBeInTheDocument()
  })
})

describe('UnlockPdf', () => {
  it('uses current-password and discloses server processing', () => {
    render(<UnlockPdf />)
    expect(screen.getByLabelText(/^Password \(leave blank/)).toHaveAttribute(
      'autocomplete',
      'current-password',
    )
    expect(screen.getByRole('heading', { name: /uploaded/ })).toBeInTheDocument()
    expect(screen.getByText(/cannot find, guess or recover/)).toBeInTheDocument()
  })

  it('wrong_password gives retry guidance and keeps the file', async () => {
    const user = userEvent.setup()
    lock.unlockPdf.mockRejectedValue(err('wrong_password'))
    render(<UnlockPdf />)
    await choose(user)
    await user.type(screen.getByLabelText(/^Password \(leave blank/), 'nope')
    await user.click(screen.getByRole('button', { name: 'Upload and unlock' }))
    expect(await screen.findByText(/did not open this PDF/)).toBeInTheDocument()
    expect(screen.getByText('My Doc.pdf')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/^Password \(leave blank/)).toHaveFocus())
  })

  it('password_required asks for the password and refocuses the field', async () => {
    const user = userEvent.setup()
    lock.unlockPdf.mockRejectedValue(err('password_required'))
    render(<UnlockPdf />)
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Upload and unlock' }))
    expect(await screen.findByText(/needs a password to open/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/^Password \(leave blank/)).toHaveFocus())
  })

  it('unsupported_encryption offers no password step', async () => {
    const user = userEvent.setup()
    lock.unlockPdf.mockRejectedValue(err('unsupported_encryption'))
    render(<UnlockPdf />)
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Upload and unlock' }))
    expect(await screen.findByText(/certificate-based encryption/)).toBeInTheDocument()
    expect(screen.queryByText(/try again/i)).not.toBeInTheDocument()
  })

  it('not_encrypted points to the next step', async () => {
    const user = userEvent.setup()
    lock.unlockPdf.mockRejectedValue(err('not_encrypted'))
    render(<UnlockPdf />)
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Upload and unlock' }))
    expect(
      await screen.findByText(/no password, so there is nothing to remove/),
    ).toBeInTheDocument()
  })

  it('success shows download and clears the password on reset', async () => {
    const user = userEvent.setup()
    lock.unlockPdf.mockResolvedValue(new Blob(['x']))
    render(<UnlockPdf />)
    await choose(user)
    await user.type(screen.getByLabelText(/^Password \(leave blank/), 'right')
    await user.click(screen.getByRole('button', { name: 'Upload and unlock' }))
    expect(
      await screen.findByRole('button', { name: /Download My Doc-unlocked\.pdf/ }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Process another file' }))
    expect(screen.getByLabelText(/^Password \(leave blank/)).toHaveValue('')
  })
})
