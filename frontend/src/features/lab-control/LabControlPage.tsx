import { useState } from 'react'
import { AlertTriangle, Box, CircleStop, Play, Router, Trash2 } from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import type { OperationRequest } from '../../types/api'

type Confirmation = {
  title: string
  description: string
  confirmLabel: string
  action: OperationRequest
}

const COMPONENTS = [
  { key: 'rov', title: 'ROV policy', detail: 'Update the inbound FRR route map to accept or reject RPKI-invalid routes.' },
  { key: 'hijack', title: 'Hijack announcement', detail: 'Announce or withdraw 203.0.113.0/25 from router-hijacker.' },
  { key: 'dns64', title: 'DNS64', detail: 'Update the Unbound module configuration and restart the resolver.' },
  { key: 'nat64', title: 'NAT64', detail: 'Stop or start Tayga. Its TUN interface remains when Tayga is stopped.' },
] as const

const FRR_ROUTER_IDS = new Set(['router-isp', 'router-origin', 'router-hijacker', 'router-validator'])

export function LabControlPage() {
  const { backendConnected, status, controlState, operation, runOperation } = useDashboard()
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const isBusy = operation?.status === 'queued' || operation?.status === 'running'
  const labRunning = status.value?.state === 'running'
  const labExists = status.value?.state === 'running' || status.value?.state === 'partial' || status.value?.state === 'stopped'
  const routinatorState = status.value?.nodes.find((node) => node.id === 'rpki-server')?.state
  const runtimeNodes = status.value?.available ? status.value.nodes : []
  const frrRouters = runtimeNodes.filter((node) => FRR_ROUTER_IDS.has(node.id))
  const runningFrrRouters = frrRouters.filter((node) => node.state === 'running').length
  const establishedSessions = new Set(
    (status.value?.bgp_peers.peers || []).flatMap((peer) =>
      peer.remote_as !== undefined && peer.remote_as !== null && peer.state.toLowerCase() === 'established'
        ? [`${Math.min(peer.local_as, peer.remote_as)}-${Math.max(peer.local_as, peer.remote_as)}`]
        : [],
    ),
  ).size
  const observedSessions = new Set(
    (status.value?.bgp_peers.peers || []).flatMap((peer) =>
      peer.remote_as !== undefined && peer.remote_as !== null
        ? [`${Math.min(peer.local_as, peer.remote_as)}-${Math.max(peer.local_as, peer.remote_as)}`]
        : [],
    ),
  ).size

  async function submit(action: OperationRequest) {
    setConfirmation(null)
    await runOperation(action)
  }

  const canRunLifecycle = backendConnected && !isBusy
  const canChangeFeature = backendConnected && labRunning && !isBusy

  return (
    <div className="page-stack">
      <PageIntro
        title="Lab Control"
      />

      <div className="control-state-bar">
        <div className="control-state-bar__summary">
          <div className="control-state-bar__main">
            <StatusPill value={status.value?.state || 'unavailable'} />
            <span>{status.value ? `${status.value.nodes.filter((node) => node.state === 'running').length} of ${status.value.nodes.length} containers running` : 'Runtime status unavailable'}</span>
          </div>
          <span className="source-note">Runtime is read from Docker. FRR peers are queried with vtysh.</span>
        </div>
        <div className="control-runtime-proof" aria-label="Live container and FRRouting status">
          <div className="control-runtime-proof__item">
            <Box size={17} aria-hidden="true" />
            <div>
              <strong>Containerlab and Docker</strong>
              <span>
                {status.value?.available
                  ? `${runtimeNodes.filter((node) => node.state === 'running').length} Docker containers reported running`
                  : 'Container runtime unavailable'}
              </span>
            </div>
          </div>
          <div className="control-runtime-proof__item">
            <Router size={17} aria-hidden="true" />
            <div>
              <strong>FRRouting (FRR)</strong>
              <span>
                {!status.value?.available
                  ? 'FRR runtime status unavailable'
                  : status.value.bgp_peers.state === 'unavailable'
                    ? `${runningFrrRouters} of ${frrRouters.length} FRR routers running. BGP peer status unavailable.`
                    : `${runningFrrRouters} of ${frrRouters.length} FRR routers running. ${establishedSessions} Established of ${observedSessions} observed BGP sessions.`}
              </span>
            </div>
          </div>
        </div>
        {isBusy ? (
          <div className="operation-inline"><StatusPill value={operation.status} /><span>{operation.action}{operation.scenario_id ? `: ${operation.scenario_id}` : ''}</span></div>
        ) : null}
      </div>

      {!backendConnected && (
        <StateMessage
          kind="unavailable"
          title="Local API unavailable"
          detail="Start the API on a Linux or WSL2 host with Docker and Containerlab. Operation controls remain disabled until the API responds."
        />
      )}
      {status.error && backendConnected && (
        <StateMessage kind="error" title="Could not read lab status" detail={status.error} />
      )}

      <Panel title="Lab lifecycle">
        <div className="lifecycle-actions">
          <article className="action-row">
            <span className="action-row__icon"><Box size={18} aria-hidden="true" /></span>
            <div><h3>Build image</h3><p>Run <code>make build</code> to create the lab-tools image.</p></div>
            <button type="button" className="button button--primary" disabled={!canRunLifecycle} onClick={() => void submit({ action: 'build' })}>
              <Box size={18} aria-hidden="true" /> Build
            </button>
          </article>
          <article className="action-row">
            <span className="action-row__icon"><Play size={18} aria-hidden="true" /></span>
            <div><h3>Deploy lab</h3><p>Run <code>make up</code> to build the image and deploy the topology.</p></div>
            <button type="button" className="button button--primary" disabled={!canRunLifecycle || labRunning} onClick={() => void submit({ action: 'up' })}>
              <Play size={18} aria-hidden="true" /> Up
            </button>
          </article>
          <article className="action-row">
            <span className="action-row__icon action-row__icon--danger"><CircleStop size={18} aria-hidden="true" /></span>
            <div><h3>Destroy lab</h3><p>Stop the topology and remove the Containerlab resources it created.</p></div>
            <button
              type="button"
              className="button button--danger-outline"
              disabled={!canRunLifecycle || !labExists}
              onClick={() => setConfirmation({
                title: 'Destroy lab?',
                description: 'Containerlab will stop the nodes and remove the topology resources. Saved experiment results are not deleted.',
                confirmLabel: 'Destroy lab',
                action: { action: 'down' },
              })}
            ><CircleStop size={18} aria-hidden="true" /> Down</button>
          </article>
          <article className="action-row">
            <span className="action-row__icon"><Trash2 size={18} aria-hidden="true" /></span>
            <div><h3>Clean local output</h3><p>Remove <code>results/history</code>, the pytest cache, and <code>__pycache__</code>. Keep <code>results/latest.json</code>.</p></div>
            <button
              type="button"
              className="button button--quiet"
              disabled={!canRunLifecycle}
              onClick={() => setConfirmation({
                title: 'Clean local output?',
                description: 'This removes results/history, .pytest_cache, and __pycache__ directories. results/latest.json is kept, and running lab containers are not stopped.',
                confirmLabel: 'Clean output',
                action: { action: 'clean' },
              })}
            ><Trash2 size={18} aria-hidden="true" /> Clean</button>
          </article>
        </div>
      </Panel>

      <div className="control-grid">
        <Panel title="Experiment state">
          {!labRunning && (
            <StateMessage
              kind="unavailable"
              compact
              title="Lab must be running to change experiment state"
              detail="Deploy the lab first. A state change is shown only after the backend confirms the operation."
            />
          )}
          <div className="feature-toggle-list">
            {COMPONENTS.map((component) => {
              const value = controlState.value?.state?.components[component.key]
              return (
                <article key={component.key} className="feature-toggle">
                  <div className="feature-toggle__copy">
                    <div className="feature-toggle__title">
                      <h3>{component.title}</h3>
                      <StatusPill value={value === true ? 'on' : value === false ? 'off' : 'unavailable'} />
                    </div>
                    <p>{component.detail}</p>
                  </div>
                  <div className="feature-toggle__actions">
                    <button
                      type="button"
                      className="button button--quiet button--small"
                      disabled={!canChangeFeature || value === false}
                      onClick={() => void submit({ action: 'toggle', feature: component.key, enabled: false })}
                    >Off</button>
                    <button
                      type="button"
                      className="button button--secondary button--small"
                      disabled={!canChangeFeature || value === true}
                      onClick={() => void submit({ action: 'toggle', feature: component.key, enabled: true })}
                    >On</button>
                  </div>
                </article>
              )
            })}
          </div>
          <p className="footnote"><AlertTriangle size={18} aria-hidden="true" /> ROV is an FRR policy. Routinator availability is controlled separately.</p>
        </Panel>

        <Panel title="Routinator service">
          <div className="service-control">
            <div>
              <h3>rpki-server</h3>
              <p>Routinator provides VRPs over RTR. The router-validator applies the ROV policy.</p>
              <StatusPill value={routinatorState || 'unavailable'} />
            </div>
            <div className="service-control__actions">
              <button
                type="button"
                className="button button--quiet button--small"
                disabled={!backendConnected || !labExists || isBusy || routinatorState === 'exited'}
                onClick={() => void submit({ action: 'routinator-stop' })}
              >Stop service</button>
              <button
                type="button"
                className="button button--secondary button--small"
                disabled={!backendConnected || !labExists || isBusy || routinatorState === 'running'}
                onClick={() => void submit({ action: 'routinator-start' })}
              >Start service</button>
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Latest operation">
        {operation ? (
          <div className="operation-detail">
            <div className="operation-detail__header">
              <div><strong>{operation.action}{operation.scenario_id ? `: ${operation.scenario_id}` : ''}</strong><span>{operation.id}</span></div>
              <StatusPill value={operation.status} />
            </div>
            {operation.error && <StateMessage kind="error" compact title="Operation failed" detail={operation.error} />}
            {operation.output ? <pre className="terminal-output">{operation.output}</pre> : operation.status === 'succeeded' ? <p className="operation-empty-output">This operation returned no output.</p> : null}
            {operation.exit_code !== null && <p className="source-note">Exit code: <code>{operation.exit_code}</code></p>}
          </div>
        ) : (
          <StateMessage kind="empty" title="No operations yet" detail="Operation output appears here after the backend accepts an action." compact />
        )}
      </Panel>

      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          busy={isBusy}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => void submit(confirmation.action)}
        />
      )}
    </div>
  )
}
