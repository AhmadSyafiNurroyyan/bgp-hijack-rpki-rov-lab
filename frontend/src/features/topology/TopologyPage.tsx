import { useEffect, useState } from 'react'
import { useDashboard } from '../../app/useDashboard'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import { api, ApiError } from '../../lib/api'
import { ExperimentsPage } from '../experiments/ExperimentsPage'
import type { CliCommand } from '../../types/api'
import { NetworkTopologyCanvas, type LabNodeData } from './NetworkTopologyCanvas'

function NodeInspector({ node }: { node: LabNodeData | null }) {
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

  if (!node) {
    return <StateMessage kind="empty" title="Select a node" detail="Choose a router or service on the canvas to inspect its details and read-only commands." compact />
  }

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
        <p>Select a command to run it once on this node. Commands are fixed by the backend; free-form input is not accepted.</p>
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
  const selectedTopologyNode = topology.value?.nodes.find((node) => node.id === selectedId)
  const selectedNode: LabNodeData | null = selectedTopologyNode
    ? {
        ...selectedTopologyNode,
        runtimeStatus: status.value?.nodes.find((node) => node.id === selectedTopologyNode.id)?.state || 'unavailable',
      }
    : null
  const activeScenario = operation?.action === 'scenario' && (operation.status === 'queued' || operation.status === 'running')

  return (
    <div className="page-stack lab-experiments-page">
      <header className="page-intro"><h1>Lab Experiments</h1></header>
      {topology.error ? (
        <StateMessage kind="unavailable" title="Topology unavailable" detail={topology.error} />
      ) : !topology.value ? (
        <StateMessage kind="loading" title="Loading topology" />
      ) : (
        <>
          {status.error && <StateMessage kind="unavailable" title="Live status unavailable" detail="The network map comes from the repository topology. Node and BGP status require the local runtime." compact />}
          <div className="topology-layout">
            <Panel title="Network topology" className={`topology-canvas-panel${activeScenario ? ' topology-canvas-panel--active' : ''}`}>
              {activeScenario && (
                <div className="canvas-operation" role="status" aria-live="polite">
                  <StatusPill value={operation.status} />
                  <span>{operation.scenario_id} is running · preparing the lab and collecting evidence</span>
                </div>
              )}
              <NetworkTopologyCanvas topology={topology.value} status={status.value} onNodeSelect={setSelectedId} />
              <label className="topology-mobile-node-picker">
                <span>Choose a node</span>
                <select value={selectedId || ''} onChange={(event) => setSelectedId(event.target.value || null)}>
                  <option value="">Select a node</option>
                  {topology.value.nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
                </select>
              </label>
            </Panel>
            <Panel title="Node details">
              <NodeInspector node={selectedNode} />
            </Panel>
          </div>
          <ExperimentsPage />
        </>
      )}
    </div>
  )
}
