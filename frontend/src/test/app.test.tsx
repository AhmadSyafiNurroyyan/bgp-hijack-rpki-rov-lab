import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'

describe('dashboard navigation', () => {
  it('starts with a welcome page and opens the four dashboard sections', async () => {
    window.history.replaceState({}, '', '/')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<App />)
    const user = userEvent.setup()

    expect(screen.getByRole('heading', { name: 'Trace a route. Test the policy. See what changes.' })).toBeVisible()
    expect(await screen.findByText(/Network topology unavailable:/)).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Get started' }))

    const navigation = await screen.findByRole('navigation', { name: 'Primary navigation' })
    expect(within(navigation).getAllByRole('link').map((link) => link.textContent?.trim())).toEqual([
      'Overview',
      'Lab Control',
      'Lab Experiments',
      'Implementation Guide',
    ])
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeVisible()
  })

  it('navigates to Lab Experiments and reports unavailable topology when the API is offline', async () => {
    window.history.replaceState({}, '', '/')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('link', { name: 'Get started' }))
    await user.click(await screen.findByRole('link', { name: 'Lab Experiments' }))

    expect(await screen.findByText('Topology unavailable')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Lab Experiments' })).toHaveClass('nav-link--active')
  })

  it('does not report zero running containers when runtime status is unavailable', async () => {
    window.history.replaceState({}, '', '/app/overview')
    const unavailableStatus = {
      available: false,
      state: 'unavailable',
      error: 'Docker is unavailable',
      observed_at: null,
      nodes: Array.from({ length: 10 }, (_, index) => ({ id: `node-${index}`, state: 'unavailable' })),
      bgp_peers: { state: 'unavailable', peers: [], error: 'Docker is unavailable' },
      rtr: { state: 'unavailable', error: 'Docker is unavailable' },
      routinator_state: 'unavailable',
    }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes('/api/lab/status')) {
        return Promise.resolve(new Response(JSON.stringify(unavailableStatus), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }))
      }
      return Promise.reject(new Error('offline'))
    }))
    render(<App />)

    expect(await screen.findByText('Container status unavailable')).toBeVisible()
    expect(screen.queryByText('0 of 10 containers running')).not.toBeInTheDocument()
  })
})
