import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError, api } from '../../lib/api'
import type { Topology } from '../../types/api'

const NetworkTopologyCanvas = lazy(() => import('../topology/NetworkTopologyCanvas').then((module) => ({ default: module.NetworkTopologyCanvas })))

type TopologyLoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; topology: Topology }
  | { kind: 'error'; message: string }

function WelcomeTopology() {
  const [state, setState] = useState<TopologyLoadState>({ kind: 'loading' })

  useEffect(() => {
    let active = true
    api.topology().then(
      (topology) => {
        if (active) setState({ kind: 'ready', topology })
      },
      (error: unknown) => {
        if (active) {
          setState({
            kind: 'error',
            message: error instanceof ApiError
              ? error.message
              : 'The topology response could not be read. Check the local API, then reload this page.',
          })
        }
      },
    )
    return () => {
      active = false
    }
  }, [])

  return (
    <div className={`welcome-hero__map${state.kind === 'ready' ? '' : ' welcome-hero__map--state'}`}>
      {state.kind === 'ready' ? (
        <Suspense fallback={<p className="welcome-topology-state" role="status">Loading network topology...</p>}>
          <NetworkTopologyCanvas topology={state.topology} status={null} decorative />
        </Suspense>
      ) : (
        <p className="welcome-topology-state" role="status">
          {state.kind === 'loading' ? 'Loading network topology...' : `Network topology unavailable: ${state.message}`}
        </p>
      )}
    </div>
  )
}

export function WelcomePage() {
  return (
    <main className="welcome-screen">
      <div className="welcome-screen__top">
        <a className="welcome-brand" href="/" aria-label="BGP64 Lab home">
          <img src="/assets/logo.webp" alt="" />
          <span>BGP64 Lab</span>
        </a>
        <div className="welcome-screen__links">
          <a href="https://github.com/AhmadSyafiNurroyyan/bgp-hijack-rpki-rov-lab" target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={18} aria-hidden="true" />
          </a>
          <Link to="/app/overview">
            Open dashboard <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-content">
          <h1 id="welcome-title">Trace a route. Test the policy. See what changes.</h1>
          <p className="welcome-content__summary">
            Explore BGP prefix hijacking, RPKI Route Origin Validation, and IPv6 connectivity through DNS64 and NAT64 in an isolated Containerlab environment.
          </p>
          <div className="welcome-content__actions">
            <Link className="button button--primary welcome-content__action" to="/app/overview">Get started</Link>
            <Link className="button button--quiet welcome-content__guide" to="/app/implementation-guide">Read the implementation guide</Link>
          </div>
        </div>
        <WelcomeTopology />
      </section>
    </main>
  )
}
