import { Link } from 'react-router-dom'
import { Clock3, RefreshCw, Router, Server, ShieldCheck } from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'

const LAB_FACTS = [
  { value: 10, label: 'nodes' },
  { value: 4, label: 'AS' },
  { value: 4, label: 'configured eBGP sessions' },
  { value: 8, label: 'scenarios' },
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
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
        )}
      />

      <section className="fact-strip" aria-label="Lab facts">
        {LAB_FACTS.map((fact) => (
          <div className="fact-strip__item" key={fact.label}>
            <strong>{fact.value ?? '—'}</strong>
            <span>{fact.label}</span>
          </div>
        ))}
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
                  <Router size={17} aria-hidden="true" />
                  <span>BGP peers</span>
                  {status.value.bgp_peers.state === 'unavailable'
                    ? <strong className="runtime-value runtime-value--unavailable">Unavailable</strong>
                    : <strong className={`runtime-value runtime-value--${status.value.bgp_peers.state === 'partial' ? 'partial' : 'available'}`}>
                        {establishedSessions} Established{status.value.bgp_peers.state === 'partial' ? ' · Partial' : ''}
                      </strong>}
                </div>
                <div className="runtime-detail">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>RTR connection</span>
                  <StatusPill value={status.value.rtr.state} />
                </div>
                <div className="runtime-detail">
                  <Server size={17} aria-hidden="true" />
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
                  <span className="latest-run__id"><Clock3 size={15} aria-hidden="true" /> Run {latest.value.run_id}</span>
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

      <Panel title="Lab topology">
        <img
          className="overview-topology-image"
          src="/assets/topology.png"
          alt="Static topology reference showing the lab's four autonomous systems and ten nodes"
        />
      </Panel>

      <div className="overview-shortcuts">
        <Link className="shortcut-link" to="/app/lab-control">
          <strong>Control the lab</strong>
          <span>Build, deploy, stop, or clean the local lab.</span>
        </Link>
        <Link className="shortcut-link" to="/app/lab-experiments">
          <strong>Explore Lab Experiments</strong>
          <span>Inspect the topology, select a node, and run a scenario.</span>
        </Link>
      </div>
    </div>
  )
}
