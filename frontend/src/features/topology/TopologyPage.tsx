import { useMemo, useState } from 'react'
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
import { Cable, CircleHelp, Router, Server, ShieldCheck, Smartphone } from 'lucide-react'
import { useDashboard } from '../../app/DashboardContext'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import type { LabStatus, Topology } from '../../types/api'
import '@xyflow/react/dist/style.css'

type LabNodeData = {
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
  AS65010: { x: 25, y: 80, width: 270, height: 245 },
  AS65000: { x: 370, y: 30, width: 255, height: 205 },
  AS65020: { x: 705, y: 80, width: 270, height: 245 },
  AS65001: { x: 340, y: 360, width: 650, height: 300 },
  support: { x: 1030, y: 65, width: 260, height: 205 },
}

const NODE_LAYOUT: Record<string, { x: number; y: number }> = {
  'router-origin': { x: 22, y: 62 },
  'web-server-origin': { x: 22, y: 155 },
  'router-isp': { x: 30, y: 72 },
  'router-hijacker': { x: 22, y: 62 },
  'decoy-target': { x: 22, y: 155 },
  'router-validator': { x: 245, y: 45 },
  'gateway-nat64-dns64': { x: 22, y: 170 },
  'client-v6': { x: 245, y: 170 },
  'client-dualstack': { x: 440, y: 170 },
  'rpki-server': { x: 30, y: 75 },
}

function stateByNode(status: LabStatus | null) {
  return new Map(status?.nodes.map((node) => [node.id, node.state]) || [])
}

function KindIcon({ kind }: { kind: string }) {
  if (kind === 'router') return <Router size={16} aria-hidden="true" />
  if (kind === 'server' || kind === 'gateway') return <Server size={16} aria-hidden="true" />
  if (kind === 'rpki') return <ShieldCheck size={16} aria-hidden="true" />
  if (kind === 'client') return <Smartphone size={16} aria-hidden="true" />
  return <CircleHelp size={16} aria-hidden="true" />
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
      <span className="topology-node__state" aria-label={`Runtime: ${data.runtimeStatus}`}>
        <StatusPill value={data.runtimeStatus} />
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
      <BaseEdge id={id} path={path} style={{ stroke: type === 'ebgp' ? 'var(--link-ebgp)' : 'var(--edge-muted)', strokeWidth: type === 'ebgp' ? 2.5 : 1.5, strokeDasharray: type === 'rtr' ? '7 5' : undefined }} />
      <EdgeLabelRenderer>
        <span className={`topology-edge-label topology-edge-label--${type}`} style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}>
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
        data: { title: 'Supporting services', subtitle: 'Bukan AS', groupKind: 'support' },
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
      x: position.x + (parent?.x || 0) + 90,
      y: position.y + (parent?.y || 0) + 31.5,
    }
  }
  const nodes: LabFlowNode[] = topology.nodes.map((node) => ({
    id: node.id,
    type: 'entity',
    parentId: parentByNode.get(node.id),
    extent: 'parent',
    position: NODE_LAYOUT[node.id] || { x: 10, y: 10 },
    data: {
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

function DetailPanel({ node }: { node: LabNodeData | null }) {
  if (!node) {
    return <StateMessage kind="empty" title="Pilih node di canvas" detail="Panel ini menampilkan hanya data yang berasal dari topology dan konfigurasi." compact />
  }
  return (
    <div className="device-detail">
      <div className="device-detail__heading">
        <div><span className="eyebrow">{node.kind.toUpperCase()}</span><h3>{node.label}</h3></div>
        <StatusPill value={node.runtimeStatus} />
      </div>
      <p>{node.role}</p>
      {node.asn !== null && <div className="detail-row"><span>Autonomous System</span><code>AS{node.asn}</code></div>}
      {node.image && <div className="detail-row"><span>Image</span><code>{node.image}</code></div>}
      <div className="detail-section">
        <h4>Interfaces dan alamat</h4>
        {node.addresses.length ? (
          <ul className="address-list">
            {node.addresses.map((item) => <li key={`${item.interface}-${item.address}`}><code>{item.interface}</code><code>{item.address}</code></li>)}
          </ul>
        ) : <p className="source-note">Alamat tidak ditetapkan melalui exec di topology.</p>}
      </div>
      <div className="detail-section">
        <h4>Koneksi fisik</h4>
        {node.connections.length ? <div className="connection-chips">{node.connections.map((item) => <span key={item}>{item}</span>)}</div> : <p className="source-note">Tidak ada koneksi yang tercatat.</p>}
      </div>
      <p className="source-note">Data statis dari topology.clab.yml dan konfigurasi yang di-bind. Status runtime hanya berasal dari API.</p>
    </div>
  )
}

export function TopologyPage() {
  const { topology, status } = useDashboard()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const flow = useMemo(
    () => topology.value ? makeFlowData(topology.value, status.value) : { nodes: [], edges: [] },
    [topology.value, status.value],
  )
  const selectedNode = flow.nodes.find((node) => node.id === selectedId)
  const detail = selectedNode?.type === 'entity' ? selectedNode.data as LabNodeData : null

  return (
    <div className="page-stack">
      <PageIntro title="Topology" description="Pilih node untuk menjelajahi konfigurasi dan koneksi lab." />
      {topology.error ? (
        <StateMessage kind="unavailable" title="Topologi tidak dapat dimuat" detail={topology.error} />
      ) : !topology.value ? (
        <StateMessage kind="loading" title="Memuat konfigurasi topologi" />
      ) : (
        <>
          <div className="topology-legend" aria-label="Legenda koneksi">
            <span><i className="legend-line legend-line--ebgp" />eBGP · empat sesi</span>
            <span><i className="legend-line legend-line--rtr" />RTR · Routinator ke router-validator</span>
            <span><i className="legend-line legend-line--data" />Link data</span>
            <span className="topology-legend__source">Sumber: {topology.value.source}</span>
          </div>
          {status.error && <StateMessage kind="unavailable" compact title="Status runtime tidak tersedia" detail="Koneksi dan node tetap ditampilkan dari konfigurasi statis." />}
          <div className="topology-layout">
            <Panel title="Network canvas" eyebrow={`${topology.value.nodes.length} NODE · ${topology.value.groups.length} AS`} className="topology-canvas-panel">
              <div className="topology-canvas" aria-label="Interactive network topology">
                <ReactFlow
                  nodes={flow.nodes}
                  edges={flow.edges}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onNodeClick={(_event, node) => setSelectedId(node.type === 'entity' ? node.id : null)}
                  fitView
                  fitViewOptions={{ padding: 0.14, maxZoom: 1.1 }}
                  minZoom={0.3}
                  maxZoom={1.6}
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
            </Panel>
            <Panel title="Node details" eyebrow="DEVICE EXPLORER" className="topology-detail-panel">
              <DetailPanel node={detail} />
            </Panel>
          </div>
          <p className="footnote"><Cable size={14} aria-hidden="true" /> RTR bukan sesi BGP. Routinator memberikan VRP; router-validator yang menerapkan policy ROV.</p>
        </>
      )}
    </div>
  )
}
