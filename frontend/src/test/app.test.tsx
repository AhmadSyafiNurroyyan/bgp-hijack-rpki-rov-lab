import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'

describe('dashboard navigation', () => {
  it('shows the five approved sections without a separate devices menu', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<App />)

    const navigation = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(within(navigation).getAllByRole('link').map((link) => link.textContent?.trim())).toEqual([
      'Overview',
      'Lab Control',
      'Topology',
      'Experiments',
      'Implementation Guide',
    ])
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeVisible()
    expect(screen.getByText('Backend lokal tidak terhubung')).toBeVisible()
  })

  it('navigates to topology and reports its unavailable state when the API is offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('link', { name: 'Topology' }))

    expect(await screen.findByText('Topologi tidak dapat dimuat')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Topology' })).toHaveClass('nav-link--active')
  })
})
