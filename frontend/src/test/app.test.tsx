import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'

describe('dashboard navigation', () => {
  it('starts with a welcome page and opens the four dashboard sections', async () => {
    window.history.replaceState({}, '', '/')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const { container } = render(<App />)
    const user = userEvent.setup()

    expect(screen.getByRole('heading', { name: 'Trace a route. Test the policy. See what changes.' })).toBeVisible()
    expect(container.querySelector('.topology-canvas')).not.toBeInTheDocument()
    expect(container.querySelector('.welcome-screen__video source')).toHaveAttribute('src', '/assets/motion-homepage.mp4')
    expect(screen.getByRole('button', { name: 'Pause background motion' })).toBeInTheDocument()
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

  it('uses the repository topology and disables scenario actions when the API is offline', async () => {
    window.history.replaceState({}, '', '/app/lab-experiments')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const user = userEvent.setup()
    const { container } = render(<App />)

    expect(await screen.findByRole('heading', { name: 'Lab Experiments' })).toBeVisible()
    expect(await screen.findByText('Static map from the repository. Live status unavailable.')).toBeVisible()
    expect(screen.getByLabelText('Topology nodes and links')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run S0' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reset to baseline' })).toBeDisabled()
    expect(screen.getByRole('link', { name: 'Lab Experiments' })).toHaveClass('nav-link--active')

    const canvas = container.querySelector<HTMLElement>('.topology-canvas')
    if (!canvas) throw new Error('Topology canvas did not render.')
    const requestFullscreen = vi.fn().mockResolvedValue(undefined)
    const fullscreenEnabledDescriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled')
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(canvas, 'requestFullscreen', { configurable: true, value: requestFullscreen })
    try {
      await user.click(screen.getByRole('button', { name: 'Enter fullscreen' }))
      expect(requestFullscreen).toHaveBeenCalledOnce()
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
      await user.click(screen.getByRole('button', { name: 'Enter fullscreen' }))
      expect(await screen.findByText('Fullscreen is not supported in this browser or page context.')).toBeVisible()
    } finally {
      if (fullscreenEnabledDescriptor) {
        Object.defineProperty(document, 'fullscreenEnabled', fullscreenEnabledDescriptor)
      } else {
        Reflect.deleteProperty(document, 'fullscreenEnabled')
      }
    }

    await user.click(screen.getByRole('button', { name: /Run history/ }))
    expect(await screen.findByText('Could not load experiment history')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Evidence' }))
    expect(screen.getByText('No evidence yet')).toBeVisible()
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

  it('shows live Containerlab and FRRouting status from the runtime API', async () => {
    window.history.replaceState({}, '', '/app/lab-control')
    const routerNodes = ['router-isp', 'router-origin', 'router-hijacker', 'router-validator']
    const runtimeStatus = {
      available: true,
      state: 'running',
      error: null,
      observed_at: '2026-12-27T00:00:00Z',
      nodes: [
        ...routerNodes,
        'web-server-origin',
        'decoy-target',
        'rpki-server',
        'gateway-nat64-dns64',
        'client-v6',
        'client-dualstack',
      ].map((id) => ({ id, state: 'running' })),
      bgp_peers: {
        state: 'available',
        peers: [
          { router: 'router-isp', local_as: 65000, address: '198.51.100.2', remote_as: 65010, state: 'Established' },
          { router: 'router-isp', local_as: 65000, address: '198.51.100.6', remote_as: 65020, state: 'Established' },
          { router: 'router-isp', local_as: 65000, address: '198.51.100.10', remote_as: 65001, state: 'Established' },
          { router: 'router-validator', local_as: 65001, address: '198.51.100.9', remote_as: 65000, state: 'Established' },
          { router: 'router-validator', local_as: 65001, address: '198.51.100.14', remote_as: 65010, state: 'Established' },
        ],
        error: null,
      },
      rtr: { state: 'Established', error: null },
      routinator_state: 'running',
    }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      const path = String(input)
      if (path.includes('/api/health')) {
        return Promise.resolve(new Response(JSON.stringify({ available: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }))
      }
      if (path.includes('/api/lab/status')) {
        return Promise.resolve(new Response(JSON.stringify(runtimeStatus), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }))
      }
      return Promise.reject(new Error('not needed by this test'))
    }))
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Lab Control' })).toBeVisible()
    expect(await screen.findByText('Containerlab and Docker')).toBeVisible()
    expect(screen.getByText('10 Docker containers reported running')).toBeVisible()
    expect(screen.getByText('10 of 10 containers running')).toBeVisible()
    expect(screen.getByText('4 of 4 FRR routers running. 4 Established of 4 observed BGP sessions.')).toBeVisible()
    expect(screen.getByText('Runtime is read from Docker. FRR peers are queried with vtysh.')).toBeVisible()
  })
})
