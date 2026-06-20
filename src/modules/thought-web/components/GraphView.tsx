import { useEffect, useMemo, useRef, useState } from 'react'
import type { GraphEdge, GraphNode } from '../types/graphTypes'
import { TOPIC_COLORS, TOPIC_LABELS } from '../utils/graphTransform'
import { ThoughtWebIcon } from './ThoughtWebIcon'

interface GraphViewProps {
  currentDate: string
  emptyActionLabel?: string
  emptyDescription?: string
  emptyTitle?: string
  edges: GraphEdge[]
  errorMessage?: string
  isLoading?: boolean
  nodes: GraphNode[]
  selectedNodeId?: string
  onEmptyAction?: () => void
  onNodeSelect: (nodeId: string) => void
  onRetry?: () => void
}

interface Vec3 { x: number; y: number; z: number }
interface ClusteredVec3 extends Vec3 { clusterCenter: Vec3 }

const FOV = 1500
const DESKTOP_CLUSTER_SPACING = 1.65
const TABLET_CLUSTER_SPACING = 1.35
const MOBILE_CLUSTER_SPACING = 1.12

// Seeded xorshift32 — deterministic per node id, no external deps
function seededRng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h = ((h ^ seed.charCodeAt(i)) >>> 0)
    h = (Math.imul(h, 16777619) >>> 0)
  }
  return (): number => {
    h = ((h ^ (h << 13)) >>> 0)
    h = ((h ^ (h >> 17)) >>> 0)
    h = ((h ^ (h << 5)) >>> 0)
    return h / 0x100000000
  }
}

// Fibonacci lattice on a sphere — uniformly distributes topic cluster centers
function buildClusterCenters(topics: string[], R: number): Map<string, Vec3> {
  const n = topics.length
  const PHI = (1 + Math.sqrt(5)) / 2
  const map = new Map<string, Vec3>()
  topics.forEach((t, i) => {
    const theta = 2 * Math.PI * i / PHI
    const phi = Math.acos(1 - 2 * (i + 0.5) / n)
    map.set(t, {
      x: R * Math.sin(phi) * Math.cos(theta),
      y: R * Math.cos(phi),
      z: R * Math.sin(phi) * Math.sin(theta),
    })
  })
  return map
}

function clusterSpacingForWidth(width: number) {
  if (width >= 1100) return DESKTOP_CLUSTER_SPACING
  if (width >= 640) return TABLET_CLUSTER_SPACING
  return MOBILE_CLUSTER_SPACING
}

// Compute deterministic 3D positions: nodes cluster by topic, scattered inside each cluster.
// Cluster centers are retained so the renderer can spread subjects apart without
// loosening the relationships inside each subject.
function computeLayout(nodes: GraphNode[]): Map<string, ClusteredVec3> {
  const CLUSTER_R = 190
  const SPREAD = 58
  const uniqueTopics = [...new Set(nodes.map(n => n.topic))]
  const centers = buildClusterCenters(uniqueTopics, CLUSTER_R)
  const map = new Map<string, ClusteredVec3>()
  nodes.forEach(n => {
    const c = centers.get(n.topic) ?? { x: 0, y: 0, z: 0 }
    const rng = seededRng(n.id)
    const u = rng(), v = rng()
    const r = SPREAD * Math.cbrt(rng())
    const theta = 2 * Math.PI * u
    const phi = Math.acos(2 * v - 1)
    map.set(n.id, {
      x: c.x + r * Math.sin(phi) * Math.cos(theta),
      y: c.y + r * Math.cos(phi),
      z: c.z + r * Math.sin(phi) * Math.sin(theta),
      clusterCenter: c,
    })
  })
  return map
}

export function GraphView({
  emptyActionLabel,
  emptyDescription = 'Restore a topic or node type to repopulate the graph.',
  emptyTitle = 'No nodes match these filters',
  edges,
  errorMessage,
  isLoading = false,
  nodes,
  selectedNodeId,
  onEmptyAction,
  onNodeSelect,
  onRetry,
}: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const onNodeSelectRef = useRef(onNodeSelect)
  const selectedIdRef = useRef(selectedNodeId)
  const autoSpinRef = useRef(true)
  const zoomCmdRef = useRef(0)    // toolbar zoom deltas — consumed each frame
  const resetCmdRef = useRef(false)

  const [autoSpin, setAutoSpin] = useState(true)
  const [showLegend, setShowLegend] = useState(true)
  const [zoomPct, setZoomPct] = useState(100)

  useEffect(() => { onNodeSelectRef.current = onNodeSelect }, [onNodeSelect])
  useEffect(() => { selectedIdRef.current = selectedNodeId }, [selectedNodeId])
  useEffect(() => { autoSpinRef.current = autoSpin }, [autoSpin])

  const positions = useMemo(() => computeLayout(nodes), [nodes])
  const topics = useMemo(() => [...new Set(nodes.map(n => n.topic))], [nodes])

  const neighbors = useMemo(() => {
    const map: Record<string, string[]> = {}
    for (const e of edges) {
      ;(map[e.sourceNodeId] ??= []).push(e.targetNodeId)
      ;(map[e.targetNodeId] ??= []).push(e.sourceNodeId)
    }
    return map
  }, [edges])

  // 3D canvas render loop — only rebuilt when graph data changes
  useEffect(() => {
    if (nodes.length === 0) return
    const canvasEl = canvasRef.current
    const stageEl = stageRef.current
    if (!canvasEl || !stageEl) return
    const ctxOrNull = canvasEl.getContext('2d')
    if (!ctxOrNull) return

    // Create explicitly typed non-null bindings so closures below don't see | null
    const canvas: HTMLCanvasElement = canvasEl
    const stage: HTMLDivElement = stageEl
    const ctx: CanvasRenderingContext2D = ctxOrNull

    let rotX = 0.38, rotY = 0.5, zoom = 1
    let velX = 0, velY = 0
    let easeTarget: { rx: number; ry: number; z: number } | null = null
    let dragging = false, lastX = 0, lastY = 0, dragMoved = 0, pinchDist = 0
    let W = 0, H = 0
    let hoverNodeId: string | undefined
    let afId: number
    let projected: Record<string, { x: number; y: number; s: number; z: number }> = {}

    const clampX = (v: number) => Math.max(-1.3, Math.min(1.3, v))

    function resize() {
      const DPR = window.devicePixelRatio || 1
      W = stage.clientWidth; H = stage.clientHeight
      canvas.width = W * DPR; canvas.height = H * DPR
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px'
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(stage)
    resize()

    function spreadCluster(pos: ClusteredVec3): Vec3 {
      const spacing = clusterSpacingForWidth(W)
      const expansion = spacing - 1
      return {
        x: pos.x + pos.clusterCenter.x * expansion,
        y: pos.y + pos.clusterCenter.y * expansion,
        z: pos.z + pos.clusterCenter.z * expansion,
      }
    }

    function project(layoutPos: ClusteredVec3) {
      const pos = spreadCluster(layoutPos)
      const cy2 = Math.cos(rotY), sy2 = Math.sin(rotY)
      const x1 = pos.x * cy2 - pos.z * sy2
      const z1 = pos.x * sy2 + pos.z * cy2
      const cx2 = Math.cos(rotX), sx2 = Math.sin(rotX)
      const y1 = pos.y * cx2 - z1 * sx2
      const z2 = pos.y * sx2 + z1 * cx2
      const p = FOV / (FOV + z2 + 350)
      return { x: W / 2 + x1 * p * zoom, y: H / 2 + y1 * p * zoom, s: p * zoom, z: z2 }
    }

    function nodeRadius(n: GraphNode, s: number) {
      return Math.max(3.5, (8 + n.importance * 3) * s)
    }

    function draw() {
      ctx.clearRect(0, 0, W, H)
      projected = {}
      for (const n of nodes) {
        const pos = positions.get(n.id)
        if (pos) projected[n.id] = project(pos)
      }

      const selId = selectedIdRef.current
      const nbrs = selId ? (neighbors[selId] ?? []) : []

      // Edges
      for (const e of edges) {
        const pa = projected[e.sourceNodeId], pb = projected[e.targetNodeId]
        if (!pa || !pb) continue
        const active = selId === e.sourceNodeId || selId === e.targetNodeId
        ctx.strokeStyle = '#c9b037'
        ctx.globalAlpha = active ? 0.6 : 0.09
        ctx.lineWidth = active ? 1.6 : 0.7
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke()
      }

      // Nodes — depth sorted back to front
      const sorted = nodes.slice().sort((a, b) => (projected[b.id]?.z ?? 0) - (projected[a.id]?.z ?? 0))
      ctx.shadowBlur = 0

      for (const n of sorted) {
        const p = projected[n.id]; if (!p) continue
        const r = nodeRadius(n, p.s)
        const isSel = n.id === selId
        const isHov = n.id === hoverNodeId
        const isLinked = nbrs.includes(n.id)
        const dimmed = Boolean(selId) && !isSel && !isLinked
        const depth = Math.max(0.25, Math.min(1, p.s))
        const color = TOPIC_COLORS[n.topic] ?? '#b3a17d'

        if (isSel) { ctx.shadowColor = color; ctx.shadowBlur = 22 }

        const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.05, p.x, p.y, r)
        g.addColorStop(0, color + 'cc')
        g.addColorStop(1, color + '40')
        ctx.fillStyle = g
        ctx.globalAlpha = (dimmed ? 0.18 : 1) * depth
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill()

        ctx.shadowBlur = 0
        ctx.strokeStyle = isSel ? '#e2cfb5' : isHov ? color : color + '80'
        ctx.lineWidth = isSel ? 2.5 : isHov ? 1.8 : 1
        ctx.globalAlpha = (dimmed ? 0.22 : 1) * Math.max(0.45, depth)
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke()

        // Labels: selected, hovered, linked-to-selected, or large front-facing nodes
        if (isSel || isHov || isLinked || p.s > 1.05) {
          ctx.shadowColor = 'rgba(0,0,0,0.95)'; ctx.shadowBlur = 7
          ctx.globalAlpha = (dimmed ? 0.25 : 1) * (isSel || isHov ? 0.97 : isLinked ? 0.82 : 0.55)
          const fs = Math.max(10, Math.round(11 * Math.min(1.2, p.s)))
          ctx.font = `${isSel ? '700' : '500'} ${fs}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`
          ctx.fillStyle = isSel ? '#ffffff' : '#dde0e6'
          ctx.textAlign = 'center'
          let label = n.label
          const maxW = Math.min(128, W - 20)
          while (label.length > 4 && ctx.measureText(label).width > maxW) label = label.slice(0, -1)
          if (label.length < n.label.length) label += '…'
          const hw = ctx.measureText(label).width / 2
          const lx = Math.max(hw + 8, Math.min(W - hw - 8, p.x))
          const ly = Math.min(H - 8, p.y + r + 14)
          ctx.fillText(label, lx, ly)
          ctx.shadowBlur = 0
        }
        ctx.globalAlpha = 1
      }
    }

    function loop() {
      // Consume toolbar commands
      if (zoomCmdRef.current !== 0) {
        zoom = Math.max(0.18, Math.min(5, zoom + zoomCmdRef.current))
        zoomCmdRef.current = 0
      }
      if (resetCmdRef.current) {
        easeTarget = { rx: 0.38, ry: 0.5, z: 1 }
        resetCmdRef.current = false
      }

      // Camera easing (node focus or reset)
      if (easeTarget) {
        rotX += (easeTarget.rx - rotX) * 0.1
        rotY += (easeTarget.ry - rotY) * 0.1
        zoom += (easeTarget.z - zoom) * 0.1
        const done = Math.abs(easeTarget.rx - rotX) < 0.002
          && Math.abs(easeTarget.ry - rotY) < 0.002
          && Math.abs(easeTarget.z - zoom) < 0.01
        if (done) {
          rotX = easeTarget.rx; rotY = easeTarget.ry; zoom = easeTarget.z; easeTarget = null
        }
      } else if (!dragging) {
        if (Math.abs(velX) + Math.abs(velY) > 0.0004) {
          rotX = clampX(rotX + velX); rotY += velY; velX *= 0.93; velY *= 0.93
        } else if (autoSpinRef.current) {
          rotY += 0.002
        }
      }

      setZoomPct(Math.round(zoom * 100))
      draw()
      afId = requestAnimationFrame(loop)
    }
    afId = requestAnimationFrame(loop)

    function pick(cx: number, cy: number): GraphNode | undefined {
      let best: GraphNode | undefined, bz = Infinity
      for (const n of nodes) {
        const p = projected[n.id]; if (!p) continue
        const r = nodeRadius(n, p.s) + 10
        if ((cx - p.x) ** 2 + (cy - p.y) ** 2 <= r * r && p.z < bz) { best = n; bz = p.z }
      }
      return best
    }

    function relPos(e: MouseEvent | Touch) {
      const rect = canvas.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }

    function focusNode(n: GraphNode) {
      const layoutPos = positions.get(n.id)
      if (!layoutPos) return
      const pos = spreadCluster(layoutPos)
      const d = Math.hypot(pos.x, pos.y, pos.z)
      easeTarget = {
        rx: clampX(d > 1 ? -Math.asin(pos.y / d) : 0),
        ry: -Math.atan2(pos.x, pos.z),
        z: Math.max(zoom, 1.35),
      }
    }

    function handleMouseDown(e: MouseEvent) {
      const p = relPos(e); dragging = true; lastX = p.x; lastY = p.y; dragMoved = 0
      easeTarget = null; velX = velY = 0; autoSpinRef.current = false
    }
    function handleMouseMove(e: MouseEvent) {
      const p = relPos(e)
      if (dragging) {
        const dx = p.x - lastX, dy = p.y - lastY
        dragMoved += Math.abs(dx) + Math.abs(dy)
        velY = dx * 0.006; velX = dy * 0.006
        rotY += velY; rotX = clampX(rotX + velX)
        lastX = p.x; lastY = p.y
      } else {
        const n = pick(p.x, p.y)
        hoverNodeId = n?.id
        canvas.style.cursor = n ? 'pointer' : 'grab'
      }
    }
    function handleMouseUp(e: MouseEvent) {
      if (dragging && dragMoved < 6) {
        const p = relPos(e), n = pick(p.x, p.y)
        if (n) { selectedIdRef.current = n.id; onNodeSelectRef.current(n.id); focusNode(n) }
      }
      dragging = false
    }
    function handleWheel(e: WheelEvent) {
      e.preventDefault(); easeTarget = null
      zoom = Math.max(0.18, Math.min(5, zoom * (e.deltaY < 0 ? 1.12 : 0.89)))
    }
    function handleTouchStart(e: TouchEvent) {
      e.preventDefault()
      if (e.touches.length === 2) {
        pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        )
        dragging = false
      } else if (e.touches.length === 1) {
        const p = relPos(e.touches[0]); dragging = true; lastX = p.x; lastY = p.y; dragMoved = 0
        easeTarget = null; velX = velY = 0; autoSpinRef.current = false
      }
    }
    function handleTouchMove(e: TouchEvent) {
      e.preventDefault()
      if (e.touches.length === 2 && pinchDist) {
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        )
        zoom = Math.max(0.18, Math.min(5, zoom * (d / pinchDist))); pinchDist = d
      } else if (dragging && e.touches.length === 1) {
        const p = relPos(e.touches[0])
        const dx = p.x - lastX, dy = p.y - lastY
        dragMoved += Math.abs(dx) + Math.abs(dy)
        velY = dx * 0.006; velX = dy * 0.006
        rotY += velY; rotX = clampX(rotX + velX)
        lastX = p.x; lastY = p.y
      }
    }
    function handleTouchEnd(e: TouchEvent) {
      if (e.touches.length === 0 && dragging && dragMoved < 12 && e.changedTouches[0]) {
        const p = relPos(e.changedTouches[0]), n = pick(p.x, p.y)
        if (n) { selectedIdRef.current = n.id; onNodeSelectRef.current(n.id); focusNode(n) }
      }
      dragging = false; pinchDist = 0
    }

    canvas.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    canvas.addEventListener('wheel', handleWheel, { passive: false })
    canvas.addEventListener('touchstart', handleTouchStart, { passive: false })
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false })
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false })

    return () => {
      cancelAnimationFrame(afId)
      ro.disconnect()
      canvas.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      canvas.removeEventListener('wheel', handleWheel)
      canvas.removeEventListener('touchstart', handleTouchStart)
      canvas.removeEventListener('touchmove', handleTouchMove)
      canvas.removeEventListener('touchend', handleTouchEnd)
    }
  }, [nodes, edges, positions, neighbors])

  return (
    <section className="tw-graph-shell" aria-label="Thought relationship graph">
      <div className="tw-graph-toolbar">
        <div className="tw-toolbar-group">
          <button
            aria-label="Reset view"
            title="Reset view"
            type="button"
            onClick={() => { resetCmdRef.current = true }}
          >
            <ThoughtWebIcon name="fit" size={17} />
          </button>
          <button
            aria-label={autoSpin ? 'Pause rotation' : 'Auto-rotate'}
            aria-pressed={autoSpin}
            className={autoSpin ? 'is-active' : ''}
            title={autoSpin ? 'Pause rotation' : 'Auto-rotate'}
            type="button"
            onClick={() => {
              const next = !autoSpinRef.current
              autoSpinRef.current = next
              setAutoSpin(next)
            }}
          >
            <ThoughtWebIcon name="rotate" size={17} />
          </button>
        </div>
        <div className="tw-toolbar-group tw-zoom-control">
          <button aria-label="Zoom out" type="button" onClick={() => { zoomCmdRef.current -= 0.15 }}>
            <ThoughtWebIcon name="zoomOut" size={16} />
          </button>
          <span>{zoomPct}%</span>
          <button aria-label="Zoom in" type="button" onClick={() => { zoomCmdRef.current += 0.15 }}>
            <ThoughtWebIcon name="zoomIn" size={16} />
          </button>
        </div>
        <button
          aria-expanded={showLegend}
          className="tw-legend-button"
          type="button"
          onClick={() => setShowLegend(v => !v)}
        >
          <ThoughtWebIcon name="legend" size={16} />
          Legend
          <ThoughtWebIcon name="chevronDown" size={14} />
        </button>
      </div>

      <div className="tw-graph-stage" ref={stageRef}>
        {isLoading ? (
          <GraphState
            description="Loading the saved graph, briefing, and theme summary."
            isLoading
            title="Loading daily snapshot"
          />
        ) : errorMessage ? (
          <GraphState
            actionLabel="Try again"
            description={errorMessage}
            title="Snapshot unavailable"
            onAction={onRetry}
          />
        ) : nodes.length === 0 ? (
          <div className="tw-graph-empty">
            <ThoughtWebIcon name="network" size={32} />
            <strong>{emptyTitle}</strong>
            <span>{emptyDescription}</span>
            {onEmptyAction && emptyActionLabel ? (
              <button
                className="tw-button tw-button--ghost"
                type="button"
                onClick={onEmptyAction}
              >
                {emptyActionLabel}
              </button>
            ) : null}
          </div>
        ) : (
          <canvas
            aria-label={`${nodes.length} nodes, ${edges.length} edges — drag to orbit, scroll to zoom, click to select`}
            className="tw-graph-canvas"
            ref={canvasRef}
            role="img"
          />
        )}
      </div>

      {showLegend && topics.length > 0 ? (
        <div className="tw-graph-legend">
          {topics.map(topic => (
            <span key={topic}>
              <i style={{ background: TOPIC_COLORS[topic] }} />
              {TOPIC_LABELS[topic]}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function GraphState({
  actionLabel,
  description,
  isLoading,
  title,
  onAction,
}: {
  actionLabel?: string
  description: string
  isLoading?: boolean
  title: string
  onAction?: () => void
}) {
  return (
    <div className="tw-graph-empty tw-graph-state">
      {isLoading ? <span className="tw-spinner tw-spinner--large" /> : (
        <ThoughtWebIcon name="network" size={32} />
      )}
      <strong>{title}</strong>
      <span>{description}</span>
      {actionLabel && onAction ? (
        <button className="tw-button tw-button--ghost" type="button" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  )
}
