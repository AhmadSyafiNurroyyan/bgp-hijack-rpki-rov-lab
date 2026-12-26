import { useEffect, useMemo, useState } from 'react'
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  getBezierPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { CircleHelp, Router, Server, ShieldCheck, Smartphone } from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import { api, ApiError } from '../../lib/api'
import { ExperimentsPage } from '../experiments/ExperimentsPage'
import type { CliCommand, LabStatus, Topology } from '../../types/api'
import '@xyflow/react/dist/style.css'

type LabNodeData = {
  id: string
  label: string
  kind: string
  role: string
  asn: number | null
  image: string | null
  addresses: { address: string; interface: string }[]
  interfaces: string[]
  connections: string[]
  runtimeStatus: string
}

type GroupNodeData = {
  title: string
  subtitle: string
  groupKind: 'as' | 'support'
}

type LabFlowNode = Node<LabNodeData | GroupNodeData>
type LabFlowEdge = Edge<{ linkType: 'ebgp' | 'rtr' | 'data'; liveStatus: string | null; label: string }>

const GROUP_LAYOUT: Record<string, { x: number; y: number; width: number; height: number }> = {
  AS65010: { x: 20, y: 20, width: 210, height: 220 },
  AS65000: { x: 250, y: 20, width: 210, height: 190 },
  AS65020: { x: 480, y: 20, width: 210, height: 220 },
  AS65001: { x: 160, y: 280, width: 620, height: 280 },
  support: { x: 710, y: 20, width: 210, height: 190 },
}

const NODE_LAYOUT: Record<string, { x: number; y: number }> = {
  'router-origin': { x: 10, y: 48 },
  'web-server-origin': { x: 10, y: 142 },
  'router-isp': { x: 10, y: 58 },
  'router-hijacker': { x: 10, y: 48 },
  'decoy-target': { x: 10, y: 142 },
  'router-validator': { x: 10, y: 42 },
  'gateway-nat64-dns64': { x: 10, y: 152 },
  'client-v6': { x: 400, y: 42 },
  'client-dualstack': { x: 400, y: 152 },
  'rpki-server': { x: 10, y: 48 },
}

function stateByNode(status: LabStatus | null) {
  return new Map(status?.nodes.map((node) => [node.id, node.state]) || [])
}

function KindIcon({ kind }: { kind: string }) {
  if (kind === 'router') return <Router size={18} aria-hidden="true" />
  if (kind === 'server' || kind === 'gateway') return <Server size={18} aria-hidden="true" />
  if (kind === 'rpki') return <ShieldCheck size={18} aria-hidden="true" />
  if (kind === 'client') return <Smartphone size={18} aria-hidden="true" />
  return <CircleHelp size={18} aria-hidden="true" />
}

function GroupNode({ data }: NodeProps<Node<GroupNodeData>>) {
  return (
    <div className={`topology-group topology-group--${data.groupKind}`}>
      <span>{data.title}</span>
      <small>{data.subtitle}</small>
    </div>
  )
}

function EntityNode({ data, selected }: NodeProps<Node<LabNodeData>>) {
  return (
    <div className={`topology-node topology-node--${data.kind}${selected ? ' topology-node--selected' : ''}`}>
      <Handle type="source" position={Position.Left} id="source-left" className="topology-node-handle" />
      <Handle type="source" position={Position.Right} id="source-right" className="topology-node-handle" />
      <Handle type="source" position={Position.Top} id="source-top" className="topology-node-handle" />
      <Handle type="source" position={Position.Bottom} id="source-bottom" className="topology-node-handle" />
      <Handle type="target" position={Position.Left} id="target-left" className="topology-node-handle" />
      <Handle type="target" position={Position.Right} id="target-right" className="topology-node-handle" />
      <Handle type="target" position={Position.Top} id="target-top" className="topology-node-handle" />
      <Handle type="target" position={Position.Bottom} id="target-bottom" className="topology-node-handle" />
      <span className="topology-node__icon"><KindIcon kind={data.kind} /></span>
      <span className="topology-node__copy">
        <strong>{data.label}</strong>
        <small>{data.asn ? `AS${data.asn} · ` : ''}{data.kind}</small>
      </span>
    </div>
  )
}

function LinkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<LabFlowEdge>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
  const type = data?.linkType || 'data'
  const statusLabel = data?.liveStatus ? ` · ${data.liveStatus}` : ''
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: type === 'ebgp' ? 'var(--link-ebgp)' : 'var(--edge-muted)',
          strokeWidth: type === 'ebgp' ? 2.5 : 1.7,
          strokeDasharray: type === 'rtr' ? '7 5' : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <span
          className={`topology-edge-label topology-edge-label--${type}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}
        >
          {data?.label || type}{statusLabel}
        </span>
      </EdgeLabelRenderer>
    </>
  )
}

const nodeTypes = { entity: EntityNode, group: GroupNode }
const edgeTypes = { labLink: LinkEdge }

function makeFlowData(topology: Topology, status: LabStatus | null) {
  const nodeStates = stateByNode(status)
  const groups = new Map(topology.groups.map((group) => [group.id, group]))
  const parents: LabFlowNode[] = []
  for (const [id, layout] of Object.entries(GROUP_LAYOUT)) {
    const group = groups.get(id)
    if (group) {
      parents.push({
        id,
        type: 'group',
        position: { x: layout.x, y: layout.y },
        data: { title: group.name, subtitle: `AS${group.asn}`, groupKind: 'as' },
        style: { width: layout.width, height: layout.height },
        draggable: false,
        selectable: false,
        zIndex: -1,
      })
    } else if (id === 'support') {
      parents.push({
        id,
        type: 'group',
        position: { x: layout.x, y: layout.y },
        data: { title: 'Supporting service', subtitle: 'Outside the AS groups', groupKind: 'support' },
        style: { width: layout.width, height: layout.height },
        draggable: false,
        selectable: false,
        zIndex: -1,
      })
    }
  }

  const parentByNode = new Map<string, string>()
  for (const group of topology.groups) group.nodes.forEach((id) => parentByNode.set(id, group.id))
  parentByNode.set('rpki-server', 'support')
  const absoluteNodeCenter = (nodeId: string) => {
    const position = NODE_LAYOUT[nodeId] || { x: 10, y: 10 }
    const parent = GROUP_LAYOUT[parentByNode.get(nodeId) || '']
    return {
      x: position.x + (parent?.x || 0) + 95,
      y: position.y + (parent?.y || 0) + 34,
    }
  }
  const nodes: LabFlowNode[] = topology.nodes.map((node) => ({
    id: node.id,
    type: 'entity',
    parentId: parentByNode.get(node.id),
    extent: 'parent',
    position: NODE_LAYOUT[node.id] || { x: 10, y: 10 },
    data: {
      id: node.id,
      label: node.label,
      kind: node.kind,
      role: node.role,
      asn: node.asn,
      image: node.image,
      addresses: node.addresses,
      interfaces: node.interfaces,
      connections: node.connections,
      runtimeStatus: nodeStates.get(node.id) || 'unavailable',
    },
    draggable: false,
  }))

  const edges: LabFlowEdge[] = topology.edges.map((edge) => {
    const peer = status?.bgp_peers.peers.find(
      (item) => edge.type === 'ebgp' && edge.addresses.some((address) => address.split('/')[0] === item.address),
    )
    const liveStatus = edge.type === 'rtr' ? status?.rtr.state || null : peer?.state || null
    const sourceCenter = absoluteNodeCenter(edge.source)
    const targetCenter = absoluteNodeCenter(edge.target)
    const deltaX = targetCenter.x - sourceCenter.x
    const deltaY = targetCenter.y - sourceCenter.y
    const sourceSide = Math.abs(deltaX) > Math.abs(deltaY)
      ? deltaX >= 0 ? 'right' : 'left'
      : deltaY >= 0 ? 'bottom' : 'top'
    const targetSide = sourceSide === 'right'
      ? 'left'
      : sourceSide === 'left'
        ? 'right'
        : sourceSide === 'bottom'
          ? 'top'
          : 'bottom'
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: `source-${sourceSide}`,
      targetHandle: `target-${targetSide}`,
      type: 'labLink',
      data: { linkType: edge.type, label: edge.label, liveStatus },
      selectable: false,
    }
  })
  return { nodes: [...parents, ...nodes], edges }
}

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
  const flow = useMemo(
    () => topology.value ? makeFlowData(topology.value, status.value) : { nodes: [], edges: [] },
    [topology.value, status.value],
  )
  const nodeStates = stateByNode(status.value)
  const selectedTopologyNode = topology.value?.nodes.find((node) => node.id === selectedId)
  const selectedNode: LabNodeData | null = selectedTopologyNode
    ? {
        ...selectedTopologyNode,
        runtimeStatus: nodeStates.get(selectedTopologyNode.id) || 'unavailable',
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
              <div className="topology-canvas" aria-label="Interactive network topology">
                <ReactFlow
                  nodes={flow.nodes}
                  edges={flow.edges}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onNodeClick={(_event, node) => setSelectedId(node.type === 'entity' ? node.id : null)}
                  fitView
                  fitViewOptions={{ padding: 0.14, maxZoom: 0.9 }}
                  minZoom={0.3}
                  maxZoom={1.4}
                  nodesDraggable={false}
                  nodesConnectable={false}
                  elementsSelectable
                  aria-label="Topology nodes and links"
                >
                  <Background color="var(--grid-dot)" gap={24} size={1} />
                  <Controls showInteractive={false} />
                  <MiniMap
                    pannable
                    zoomable
                    nodeColor={(node) => node.type === 'group' ? 'var(--border)' : 'var(--accent-text)'}
                    maskColor="var(--minimap-mask)"
                  />
                </ReactFlow>
              </div>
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
