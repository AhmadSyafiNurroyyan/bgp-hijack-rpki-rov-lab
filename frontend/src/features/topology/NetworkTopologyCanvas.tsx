import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Panel as FlowPanel,
  Position,
  ReactFlow,
  getSmoothStepPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { Maximize, Minimize } from 'lucide-react'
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
  AS65010: { x: 0, y: 0, width: 326, height: 339 },
  AS65000: { x: 487, y: 20, width: 301, height: 147 },
  AS65020: { x: 956, y: 21, width: 430, height: 201 },
  AS65001: { x: 487, y: 289, width: 560, height: 402 },
  support: { x: 86, y: 451, width: 244, height: 158 },
}

const NODE_LAYOUT: Record<string, { x: number; y: number }> = {
  'router-origin': { x: 170, y: 115 },
  'web-server-origin': { x: 168, y: 258 },
  'router-isp': { x: 638, y: 115 },
  'router-hijacker': { x: 1100, y: 113 },
  'decoy-target': { x: 1285, y: 113 },
  'router-validator': { x: 638, y: 396 },
  'gateway-nat64-dns64': { x: 936, y: 430 },
  'client-v6': { x: 591, y: 585 },
  'client-dualstack': { x: 780, y: 585 },
  'rpki-server': { x: 196, y: 554 },
}

const NODE_WIDTH = 160
const NODE_HEIGHT = 92
const FIT_PADDING = '14%'
const FIT_PADDING_RATIO = 0.14
const MAX_FIT_ZOOM = 0.9
const TOPOLOGY_BOUNDS = Object.values(GROUP_LAYOUT).reduce(
  (bounds, group) => ({
    width: Math.max(bounds.width, group.x + group.width),
    height: Math.max(bounds.height, group.y + group.height),
  }),
  { width: 0, height: 0 },
)

function getMaxFitZoom(canvas: HTMLDivElement | null) {
  if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return 0.55
  const availableRatio = 1 - FIT_PADDING_RATIO * 2
  return Math.max(0.1, Math.min(
    MAX_FIT_ZOOM,
    canvas.clientWidth * availableRatio / TOPOLOGY_BOUNDS.width,
    canvas.clientHeight * availableRatio / TOPOLOGY_BOUNDS.height,
  ))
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
      <img className="topology-node__icon" src={`/assets/cisco-icons/${data.id}.svg`} alt="" draggable={false} />
      <strong>{data.label}</strong>
    </div>
  )
}

function FullscreenControl({
  targetRef,
  onFitZoomChange,
}: {
  targetRef: RefObject<HTMLDivElement | null>
  onFitZoomChange: (zoom: number) => void
}) {
  const { fitView } = useReactFlow()
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)

  useEffect(() => {
    let firstFrame = 0
    let secondFrame = 0
    const fitCanvas = () => {
      const maxZoom = getMaxFitZoom(targetRef.current)
      onFitZoomChange(maxZoom)
      void fitView({ padding: FIT_PADDING, maxZoom })
    }
    const scheduleFit = () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(fitCanvas)
      })
    }
    const syncFullscreen = () => {
      setIsFullscreen(document.fullscreenElement === targetRef.current)
      scheduleFit()
    }
    const canvas = targetRef.current
    const resizeObserver = canvas && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(scheduleFit)
      : null
    if (canvas) resizeObserver?.observe(canvas)
    window.addEventListener('resize', scheduleFit)
    scheduleFit()
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', scheduleFit)
      document.removeEventListener('fullscreenchange', syncFullscreen)
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
    }
  }, [fitView, onFitZoomChange, targetRef])

  const toggleFullscreen = async () => {
    const target = targetRef.current
    if (!target) {
      setFullscreenError('The topology canvas is not available for fullscreen.')
      return
    }

    setFullscreenError(null)
    if (document.fullscreenElement === target) {
      if (typeof document.exitFullscreen !== 'function') {
        setFullscreenError('Fullscreen cannot be closed by this browser. Press Escape to exit.')
        return
      }
      try {
        await document.exitFullscreen()
      } catch {
        setFullscreenError('Could not exit fullscreen. Press Escape or use the browser fullscreen controls.')
      }
      return
    }

    if (document.fullscreenElement) {
      setFullscreenError('Another element is already fullscreen. Exit it before opening the topology.')
      return
    }
    if (!document.fullscreenEnabled || typeof target.requestFullscreen !== 'function') {
      setFullscreenError('Fullscreen is not supported in this browser or page context.')
      return
    }
    try {
      await target.requestFullscreen()
    } catch {
      setFullscreenError('Could not enter fullscreen. Check browser permission and try again.')
    }
  }

  return (
    <>
      <FlowPanel position="top-right" className="topology-fullscreen-panel">
        <button
          type="button"
          className="topology-fullscreen-toggle"
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          aria-pressed={isFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          onClick={() => void toggleFullscreen()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {isFullscreen ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
        </button>
      </FlowPanel>
      {fullscreenError && (
        <FlowPanel position="bottom-left">
          <p className="topology-fullscreen-error" role="status">{fullscreenError}</p>
        </FlowPanel>
      )}
    </>
  )
}

function LinkEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  data,
}: EdgeProps<LabFlowEdge>) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 0,
  })
  const type = data?.linkType || 'data'
  const statusLabel = data?.liveStatus ? `: ${data.liveStatus}` : ''
  const labelOffsetY = type === 'data' && Math.abs(sourceX - targetX) < 1 ? 18 : 0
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
      <EdgeLabelRenderer>
        <span
          className={`topology-edge-label topology-edge-label--${type}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY + labelOffsetY}px)` }}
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
    return {
      x: center.x - (parent?.x || 0) - NODE_WIDTH / 2,
      y: center.y - (parent?.y || 0) - NODE_HEIGHT / 2,
    }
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
  const canvasRef = useRef<HTMLDivElement>(null)
  const [fitMaxZoom, setFitMaxZoom] = useState(0.55)

  return (
    <div
      ref={canvasRef}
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
        fitViewOptions={{ padding: FIT_PADDING, maxZoom: fitMaxZoom }}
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
        {!decorative && <FullscreenControl targetRef={canvasRef} onFitZoomChange={setFitMaxZoom} />}
        <Background color="var(--grid-dot)" gap={24} size={1} />
        {!decorative && <Controls showInteractive={false} fitViewOptions={{ padding: FIT_PADDING, maxZoom: fitMaxZoom }} />}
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
