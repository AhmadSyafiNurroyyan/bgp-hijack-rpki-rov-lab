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
  getStraightPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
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
  groupId?: string
}

type LabFlowNode = Node<LabNodeData | GroupNodeData>
type LabFlowEdge = Edge<{ linkType: 'ebgp' | 'rtr' | 'data'; liveStatus: string | null; label: string }>

const GROUP_LAYOUT: Record<string, { x: number; y: number; width: number; height: number }> = {
  AS65010: { x: 0, y: 20, width: 370, height: 370 },
  AS65000: { x: 550, y: 20, width: 340, height: 190 },
  AS65020: { x: 1090, y: 20, width: 450, height: 210 },
  AS65001: { x: 550, y: 330, width: 630, height: 430 },
  support: { x: 100, y: 510, width: 270, height: 200 },
}

const NODE_LAYOUT: Record<string, { x: number; y: number }> = {
  'router-origin': { x: 190, y: 130 },
  'web-server-origin': { x: 190, y: 290 },
  'router-isp': { x: 720, y: 130 },
  'router-hijacker': { x: 1240, y: 130 },
  'decoy-target': { x: 1450, y: 130 },
  'router-validator': { x: 720, y: 450 },
  'gateway-nat64-dns64': { x: 1050, y: 480 },
  'client-v6': { x: 660, y: 665 },
  'client-dualstack': { x: 880, y: 665 },
  'rpki-server': { x: 235, y: 615 },
}

function stateByNode(status: LabStatus | null) {
  return new Map(status?.nodes.map((node) => [node.id, node.state]) || [])
}

function GroupNode({ data }: NodeProps<Node<GroupNodeData>>) {
  return (
    <div className={`topology-group topology-group--${data.groupKind}${data.groupId ? ` topology-group--${data.groupId}` : ''}`}>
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
      <img className="topology-node__icon" src={`/assets/icons/${data.id}.svg`} alt="" draggable={false} />
      <strong>{data.label}</strong>
    </div>
  )
}

function LinkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}: EdgeProps<LabFlowEdge>) {
  const [path, labelX, labelY] = getStraightPath({ sourceX, sourceY, targetX, targetY })
  const type = data?.linkType || 'data'
  const statusLabel = data?.liveStatus ? ` · ${data.liveStatus}` : ''
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: type === 'ebgp' ? 'var(--link-ebgp)' : 'var(--edge-muted)',
          strokeWidth: type === 'ebgp' ? 2.5 : 1.5,
          strokeDasharray: type === 'rtr' ? '7 5' : undefined,
        }}
      />
      {type !== 'data' && (
        <EdgeLabelRenderer>
          <span
            className={`topology-edge-label topology-edge-label--${type}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}
          >
            {data?.label || type}{statusLabel}
          </span>
        </EdgeLabelRenderer>
      )}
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
        data: { title: group.name, subtitle: `AS${group.asn}`, groupKind: 'as', groupId: group.id },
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
  const absoluteNodeCenter = (nodeId: string) => NODE_LAYOUT[nodeId] || { x: 80, y: 80 }
  const nodePosition = (nodeId: string) => {
    const center = absoluteNodeCenter(nodeId)
    const parent = GROUP_LAYOUT[parentByNode.get(nodeId) || '']
    return { x: center.x - (parent?.x || 0) - 32, y: center.y - (parent?.y || 0) - 32 }
  }
  const nodes: LabFlowNode[] = topology.nodes.map((node) => ({
    id: node.id,
    type: 'entity',
    parentId: parentByNode.get(node.id),
    extent: 'parent',
    position: nodePosition(node.id),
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
