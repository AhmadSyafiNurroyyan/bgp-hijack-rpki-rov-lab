import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import { api, ApiError } from '../../lib/api'
import { ExperimentsPage } from '../experiments/ExperimentsPage'
import type { CliCommand } from '../../types/api'
import { STATIC_TOPOLOGY } from '../../data/topology.static'
import { NetworkTopologyCanvas, type LabNodeData } from './NetworkTopologyCanvas'

function NodeInspector({ node }: { node: LabNodeData }) {
  const { backendConnected, operation, runOperation } = useDashboard()
  const [catalogState, setCatalogState] = useState<{
    nodeId: string
    commands: CliCommand[] | null
    error: string | null
  } | null>(null)
  const nodeOperation = operation?.action === 'cli' && operation.node_id === node?.id ? operation : null
  const isBusy = operation?.status === 'queued' || operation?.status === 'running'
  const nodeId = node?.id
  const catalogMatchesNode = Boolean(nodeId && catalogState?.nodeId === nodeId)
  const commands = catalogMatchesNode ? catalogState?.commands || null : null
  const commandsLoading = Boolean(nodeId && !catalogMatchesNode)
  const commandsError = catalogMatchesNode ? catalogState?.error || null : null

  useEffect(() => {
    let cancelled = false
    if (!nodeId) return
    api.cliCommands(nodeId).then(
      (catalog) => {
        if (!cancelled) setCatalogState({ nodeId, commands: catalog.commands, error: null })
      },
      (error: unknown) => {
        if (!cancelled) {
          setCatalogState({
            nodeId,
            commands: null,
            error: error instanceof ApiError ? error.message : 'Could not load the read-only command catalog.',
          })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [nodeId])

  const canRunCommand = backendConnected && node.runtimeStatus === 'running' && !isBusy
  return (
    <div className="device-detail">
      <div className="device-detail__heading">
        <div><span className="node-kind-label">{node.kind}</span><h3>{node.label}</h3></div>
        <StatusPill value={node.runtimeStatus} />
      </div>
      <p>{node.role}</p>
      {node.asn !== null && <div className="detail-row"><span>Autonomous system</span><code>AS{node.asn}</code></div>}
      {node.image && <div className="detail-row"><span>Container image</span><code>{node.image}</code></div>}
      <div className="detail-section">
        <h4>Interfaces and addresses</h4>
        {node.addresses.length ? (
          <ul className="address-list">
            {node.addresses.map((item) => <li key={`${item.interface}-${item.address}`}><code>{item.interface}</code><code>{item.address}</code></li>)}
          </ul>
        ) : <p className="source-note">No interface addresses are declared in the topology configuration.</p>}
      </div>
      <div className="detail-section">
        <h4>Connections</h4>
        {node.connections.length
          ? <div className="connection-chips">{node.connections.map((item) => <span key={item}>{item}</span>)}</div>
          : <p className="source-note">No connections are declared for this node.</p>}
      </div>
      <div className="detail-section cli-section">
        <h4>Read-only CLI</h4>
        <p>Select a command to run it once on this node. Commands are fixed by the backend. Free-form input is not accepted.</p>
        {!backendConnected && <StateMessage kind="unavailable" title="Local API unavailable" detail="Start the backend to load and run commands." compact />}
        {node.runtimeStatus !== 'running' && backendConnected && (
          <p className="cli-disabled-reason">This node must be running before a command can run.</p>
        )}
        {commandsLoading && <StateMessage kind="loading" title="Loading commands" compact />}
        {commandsError && <StateMessage kind="error" title="Could not load commands" detail={commandsError} compact />}
        {commands && (
          <div className="cli-command-list">
            {commands.map((command) => (
              <button
                type="button"
                className="cli-command"
                key={command.id}
                disabled={!canRunCommand}
                onClick={() => void runOperation({ action: 'cli', node_id: node.id, command_id: command.id })}
              >
                <strong>{command.label}</strong>
                <span>{command.description}</span>
                <code>{command.display_command}</code>
              </button>
            ))}
          </div>
        )}
        {nodeOperation && (
          <div className="cli-output">
            <div><strong>{nodeOperation.status === 'running' || nodeOperation.status === 'queued' ? 'Command running' : 'Command result'}</strong><StatusPill value={nodeOperation.status} /></div>
            {nodeOperation.error && <StateMessage kind="error" title="Command failed" detail={nodeOperation.error} compact />}
            {nodeOperation.output
              ? <pre className="terminal-output" aria-label="Read-only command output">{nodeOperation.output}</pre>
              : nodeOperation.status === 'succeeded'
                ? <p className="source-note">The command completed without output.</p>
                : null}
          </div>
        )}
      </div>
    </div>
  )
}

export function LabExperimentsPage() {
  const { topology, status, operation } = useDashboard()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [topologyView, setTopologyView] = useState<'map' | 'list'>(() =>
    typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 960px)').matches ? 'list' : 'map',
  )
  const usingStaticTopology = !topology.value && Boolean(topology.error)
  const data = topology.value ?? (usingStaticTopology ? STATIC_TOPOLOGY : null)
  const liveStatus = usingStaticTopology ? null : status.value
  const staticErrors = [...new Set([topology.error, status.error].filter((error): error is string => Boolean(error)))]
  const groupedNodeIds = new Set(data?.groups.flatMap((group) => group.nodes) ?? [])
  const supportingNodes = data?.nodes.filter((node) => !groupedNodeIds.has(node.id)) ?? []
  const selectedTopologyNode = data?.nodes.find((node) => node.id === selectedId)
  const selectedNode: LabNodeData | null = selectedTopologyNode
    ? {
        ...selectedTopologyNode,
        runtimeStatus: liveStatus?.nodes.find((node) => node.id === selectedTopologyNode.id)?.state || 'unavailable',
      }
    : null
  const activeScenario = operation?.action === 'scenario' && (operation.status === 'queued' || operation.status === 'running')

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(max-width: 960px)')
    const updateView = (event?: MediaQueryListEvent) => {
      setTopologyView((event?.matches ?? media.matches) ? 'list' : 'map')
    }
    updateView()
    media.addEventListener('change', updateView)
    return () => media.removeEventListener('change', updateView)
  }, [])

  return (
    <div className="page-stack lab-experiments-page">
      <header className="page-intro"><h1>Lab Experiments</h1></header>
      {!data ? (
        <StateMessage kind="loading" title="Loading topology" />
      ) : (
        <>
          {usingStaticTopology ? (
            <StateMessage
              kind="unavailable"
              title="Static map from the repository. Live status unavailable."
              detail={staticErrors.join(' ')}
              compact
            />
          ) : status.error ? (
            <StateMessage kind="unavailable" title="Live status unavailable" detail={status.error} compact />
          ) : null}
          <div className="topology-layout">
            <Panel title="Network topology" className={`topology-canvas-panel${activeScenario ? ' topology-canvas-panel--active' : ''}`}>
              <div className="topology-mobile-view-controls" role="group" aria-label="Topology view">
                <button type="button" className="button button--secondary" aria-pressed={topologyView === 'map'} onClick={() => setTopologyView('map')}>Map</button>
                <button type="button" className="button button--secondary" aria-pressed={topologyView === 'list'} onClick={() => setTopologyView('list')}>Node list</button>
              </div>
              {topologyView === 'map' ? (
                <>
                  {activeScenario && (
                    <div className="canvas-operation" role="status" aria-live="polite">
                      <StatusPill value={operation.status} />
                      <span>{operation.scenario_id} is running. Preparing the lab and collecting evidence.</span>
                    </div>
                  )}
                  <NetworkTopologyCanvas topology={data} status={liveStatus} onNodeSelect={setSelectedId} />
                  <div className="topology-legend" role="group" aria-label="Link types">
                    <span><i className="legend-line legend-line--ebgp" aria-hidden="true" />eBGP session</span>
                    <span><i className="legend-line" aria-hidden="true" />Internal/data link</span>
                    <span><i className="legend-line legend-line--rtr" aria-hidden="true" />RTR session</span>
                  </div>
                </>
              ) : (
                <div className="topology-mobile-node-list">
                  {data.groups.map((group) => (
                    <section className={`topology-mobile-group topology-mobile-group--${group.id}`} key={group.id}>
                      <h3><span>{group.name}</span><small>AS{group.asn}</small></h3>
                      <div className="topology-mobile-group__nodes">
                        {group.nodes.map((id) => {
                          const node = data.nodes.find((candidate) => candidate.id === id)
                          if (!node) return null
                          return (
                            <button
                              type="button"
                              className="topology-mobile-node-choice"
                              aria-pressed={selectedId === node.id}
                              key={node.id}
                              onClick={() => setSelectedId(node.id)}
                            >
                              <img src={`/assets/cisco-icons/${node.id}.svg`} alt="" />
                              <span><strong>{node.label}</strong><small>{node.connections.length ? `Connects to ${node.connections.join(', ')}` : 'No declared connections.'}</small></span>
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  ))}
                  {supportingNodes.length > 0 && (
                    <section className="topology-mobile-group topology-mobile-group--support">
                      <h3><span>Supporting service</span><small>Outside the AS groups</small></h3>
                      <div className="topology-mobile-group__nodes">
                        {supportingNodes.map((node) => (
                          <button
                            type="button"
                            className="topology-mobile-node-choice"
                            aria-pressed={selectedId === node.id}
                            key={node.id}
                            onClick={() => setSelectedId(node.id)}
                          >
                            <img src={`/assets/cisco-icons/${node.id}.svg`} alt="" />
                            <span><strong>{node.label}</strong><small>{node.connections.length ? `Connects to ${node.connections.join(', ')}` : 'No declared connections.'}</small></span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </Panel>
            {selectedNode && (
              <aside className="node-drawer" aria-label={`${selectedNode.label} details`}>
                <button type="button" className="icon-button" aria-label="Close node details" onClick={() => setSelectedId(null)}>
                  <X size={18} aria-hidden="true" />
                </button>
                <NodeInspector node={selectedNode} />
              </aside>
            )}
          </div>
          <ExperimentsPage topologyIsStatic={usingStaticTopology} />
        </>
      )}
    </div>
  )
}
