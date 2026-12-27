import { Link } from 'react-router-dom'
import { ArrowUpRight, Clock3, Network, RefreshCw, Router, Server, ServerCog, ShieldCheck } from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'

const LAB_FACTS = [
  { value: 10, label: 'nodes', note: 'Routers, servers, clients, RPKI validator' },
  { value: 4, label: 'AS', note: 'ISP, origin, hijacker, validator' },
  { value: 4, label: 'eBGP sessions', note: 'Between the four routers' },
  { value: 8, label: 'scenarios', note: 'S0 to S4b' },
]

const NODE_IDS = [
  'router-isp',
  'router-origin',
  'web-server-origin',
  'router-hijacker',
  'decoy-target',
  'router-validator',
  'rpki-server',
  'gateway-nat64-dns64',
  'client-v6',
  'client-dualstack',
]

function formatTime(value: string | null | undefined) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' }).format(date)
}

export function OverviewPage() {
  const { loading, status, latest, refresh } = useDashboard()
  const peers = status.value?.bgp_peers.peers || []
  const establishedSessions = new Set(
    peers.flatMap((peer) =>
      peer.remote_as !== undefined && peer.remote_as !== null && peer.state.toLowerCase() === 'established'
        ? [`${Math.min(peer.local_as, peer.remote_as)}-${Math.max(peer.local_as, peer.remote_as)}`]
        : [],
    ),
  ).size
  return (
    <div className="page-stack">
      <PageIntro
        title="Overview"
        action={(
          <button type="button" className="button button--secondary" onClick={() => void refresh()}>
            <RefreshCw size={18} aria-hidden="true" /> Refresh
          </button>
        )}
      />

      <section className="glance" aria-label="Lab facts">
        <div className="glance__facts">
          {LAB_FACTS.map((fact) => (
            <div key={fact.label}>
              <strong>{fact.value}</strong>
              <span>{fact.label}</span>
              <small>{fact.note}</small>
            </div>
          ))}
        </div>
        <div className="marquee">
          <div className="marquee__track">
            {[false, true].map((copy) => (
              <ul key={String(copy)} aria-hidden={copy || undefined}>
                {NODE_IDS.map((id) => (
                  <li key={id}>
                    <img src={`/assets/icons/${id}.svg`} alt="" />
                    {id}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </section>

      <div className="overview-grid">
        <Panel title="Lab runtime">
          {loading && !status.value ? (
            <StateMessage kind="loading" title="Loading runtime status" compact />
          ) : status.error ? (
            <StateMessage kind="unavailable" title="Runtime unavailable" detail={status.error} compact />
          ) : status.value ? (
            <>
              <div className="runtime-summary">
                <StatusPill value={status.value.state} />
                <span>
                  {status.value.available
                    ? `${status.value.nodes.filter((node) => node.state === 'running').length} of ${status.value.nodes.length} containers running`
                    : 'Container status unavailable'}
                </span>
              </div>
              <div className="runtime-details">
                <div className="runtime-detail runtime-detail--primary">
                  <Router size={18} aria-hidden="true" />
                  <span>BGP peers</span>
                  {status.value.bgp_peers.state === 'unavailable'
                    ? <strong className="runtime-value runtime-value--unavailable">Unavailable</strong>
                    : <strong className={`runtime-value runtime-value--${status.value.bgp_peers.state === 'partial' ? 'partial' : 'available'}`}>
                        {establishedSessions} Established{status.value.bgp_peers.state === 'partial' ? ', partial data' : ''}
                      </strong>}
                </div>
                <div className="runtime-detail">
                  <ShieldCheck size={18} aria-hidden="true" />
                  <span>RTR connection</span>
                  <StatusPill value={status.value.rtr.state} />
                </div>
                <div className="runtime-detail">
                  <Server size={18} aria-hidden="true" />
                  <span>Routinator service</span>
                  <StatusPill value={status.value.routinator_state} />
                </div>
              </div>
              {formatTime(status.value.observed_at) && (
                <p className="source-note">Last update {formatTime(status.value.observed_at)}</p>
              )}
            </>
          ) : (
            <StateMessage kind="unavailable" title="Runtime unavailable" detail="Connect the local backend to read container and BGP status." compact />
          )}
        </Panel>

        <Panel
          title="Latest experiment"
          action={<Link className="button button--secondary" to="/app/lab-experiments">Open Lab Experiments</Link>}
        >
          {loading && !latest.value ? (
            <StateMessage kind="loading" title="Checking experiment results" compact />
          ) : latest.error ? (
            <StateMessage kind="empty" title="No experiment results yet" detail={latest.error} compact />
          ) : latest.value ? (
            <>
              <div className="latest-run">
                <div>
                  <span className="latest-run__id"><Clock3 size={18} aria-hidden="true" /> Run {latest.value.run_id}</span>
                  <StatusPill value={latest.value.status} />
                </div>
                <strong>{latest.value.scenarios.length} scenarios recorded</strong>
                <span className="source-note">
                  {latest.value.scope === 'selected'
                    ? 'Selected scenario run'
                    : latest.value.scope === 'suite'
                      ? 'Experiment suite'
                      : 'Run scope not recorded'}
                </span>
              </div>
              {latest.value.scenarios.length > 0 ? (
                <ul className="scenario-outcome-list">
                  {latest.value.scenarios.slice(0, 4).map((scenario) => (
                    <li key={scenario.id}>
                      <code>{scenario.id}</code>
                      <span>{scenario.name || 'Scenario'}</span>
                      <StatusPill value={scenario.status || 'incomplete'} />
                    </li>
                  ))}
                </ul>
              ) : (
                <StateMessage kind="empty" title="This run has no recorded scenarios" compact />
              )}
            </>
          ) : (
            <StateMessage kind="empty" title="No experiment results yet" detail="Results appear here after an experiment has run." compact />
          )}
        </Panel>
      </div>

      <section className="overview-map">
        <h2>Lab topology</h2>
        <div className="overview-map__viewport" role="region" aria-label="Lab topology diagram" tabIndex={0}>
          <img className="overview-map__light" src="/assets/topology-light.webp" alt="Lab topology with four autonomous systems and ten nodes" />
          <img className="overview-map__dark" src="/assets/topology-dark.webp" alt="Lab topology with four autonomous systems and ten nodes" />
        </div>
      </section>

      <div className="overview-shortcuts">
        <Link className="shortcut-link" to="/app/lab-control">
          <ServerCog className="shortcut-link__icon" aria-hidden="true" />
          <ArrowUpRight className="shortcut-link__arrow" aria-hidden="true" />
          <strong>Control the lab</strong>
          <span>Build, deploy, stop, or clean the local lab.</span>
        </Link>
        <Link className="shortcut-link" to="/app/lab-experiments">
          <Network className="shortcut-link__icon" aria-hidden="true" />
          <ArrowUpRight className="shortcut-link__arrow" aria-hidden="true" />
          <strong>Explore Lab Experiments</strong>
          <span>Inspect the topology, select a node, and run a scenario.</span>
        </Link>
      </div>
    </div>
  )
}
