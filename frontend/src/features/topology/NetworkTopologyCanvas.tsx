import { useMemo } from 'react'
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
import type { LabStatus, Topology } from '../../types/api'
import '@xyflow/react/dist/style.css'

export type LabNodeData = {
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

type NetworkTopologyCanvasProps = {
  topology: Topology
  status: LabStatus | null
  decorative?: boolean
  onNodeSelect?: (nodeId: string | null) => void
}

export function NetworkTopologyCanvas({
  topology,
  status,
  decorative = false,
  onNodeSelect,
}: NetworkTopologyCanvasProps) {
  const flow = useMemo(() => makeFlowData(topology, status), [topology, status])

  return (
    <div
      className={`topology-canvas${decorative ? ' topology-canvas--decorative' : ''}`}
      aria-label={decorative ? undefined : 'Interactive network topology'}
      aria-hidden={decorative || undefined}
    >
      <ReactFlow
        nodes={flow.nodes}
        edges={flow.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={decorative || !onNodeSelect ? undefined : (_event, node) => {
          onNodeSelect(node.type === 'entity' ? node.id : null)
        }}
        fitView
        fitViewOptions={{ padding: 0.14, maxZoom: 0.9 }}
        minZoom={0.3}
        maxZoom={1.4}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={!decorative}
        nodesFocusable={!decorative}
        edgesFocusable={!decorative}
        panOnDrag={!decorative}
        zoomOnScroll={!decorative}
        aria-label={decorative ? undefined : 'Topology nodes and links'}
      >
        <Background color="var(--grid-dot)" gap={24} size={1} />
        {!decorative && <Controls showInteractive={false} />}
        {!decorative && (
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => node.type === 'group' ? 'var(--border)' : 'var(--accent-text)'}
            maskColor="var(--minimap-mask)"
          />
        )}
      </ReactFlow>
    </div>
  )
}
