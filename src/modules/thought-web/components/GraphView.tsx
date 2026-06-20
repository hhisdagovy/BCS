import type {
  Core,
  EventObjectNode,
  StylesheetStyle,
} from 'cytoscape'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GraphEdge, GraphNode } from '../types/graphTypes'
import {
  TOPIC_COLORS,
  TOPIC_LABELS,
  transformGraphForCytoscape,
} from '../utils/graphTransform'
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

type InteractionMode = 'pan' | 'select'

const CYTOSCAPE_STYLE: StylesheetStyle[] = [
  {
    selector: 'node',
    style: {
      width: 'mapData(importance, 1, 5, 42, 78)',
      height: 'mapData(importance, 1, 5, 42, 78)',
      'background-color': 'data(color)',
      'background-opacity': 0.13,
      'border-width': 2,
      'border-color': 'data(color)',
      label: 'data(label)',
      color: '#f0f2f4',
      'font-family': '-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif',
      'font-size': 11,
      'font-weight': 600,
      'text-valign': 'bottom',
      'text-halign': 'center',
      'text-margin-y': 9,
      'text-wrap': 'wrap',
      'text-max-width': '104px',
      'text-outline-color': '#050a10',
      'text-outline-width': 3,
      'text-outline-opacity': 0.96,
      'overlay-opacity': 0,
      'underlay-opacity': 0,
      'underlay-shape': 'ellipse',
      shape: 'ellipse',
      'transition-property': 'border-width, border-color, underlay-opacity, underlay-padding',
      'transition-duration': 140,
    },
  },
  {
    selector: 'node.updated-today',
    style: {
      'border-width': 3,
      'underlay-color': 'data(color)',
      'underlay-opacity': 0.2,
      'underlay-padding': 7,
      'underlay-shape': 'ellipse',
    },
  },
  {
    selector: 'node:selected',
    style: {
      'border-width': 4,
      'border-color': '#e2cfb5',
      'underlay-color': '#b3a17d',
      'underlay-opacity': 0.34,
      'underlay-padding': 11,
      'underlay-shape': 'ellipse',
    },
  },
  {
    selector: 'edge',
    style: {
      width: 'mapData(strength, 1, 5, 1, 4)',
      'curve-style': 'bezier',
      'line-color': '#c9b790',
      'line-opacity': 0.53,
      'target-arrow-shape': 'triangle',
      'target-arrow-color': '#d5c39e',
      'arrow-scale': 0.75,
      label: 'data(label)',
      color: '#d7dadd',
      'font-family': '-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif',
      'font-size': 8,
      'font-weight': 500,
      'text-rotation': 'autorotate',
      'text-background-color': '#07101a',
      'text-background-opacity': 0.82,
      'text-background-padding': '2px',
      'text-margin-y': -5,
      'overlay-opacity': 0,
      'selection-box-opacity': 0,
    },
  },
  {
    selector: 'edge.undirected',
    style: {
      'target-arrow-shape': 'none',
    },
  },
  {
    selector: 'edge.bidirectional',
    style: {
      'source-arrow-shape': 'triangle',
      'source-arrow-color': '#d5c39e',
    },
  },
  {
    selector: 'edge:selected',
    style: {
      'line-color': '#e2cfb5',
      'line-opacity': 0.9,
      'target-arrow-color': '#e2cfb5',
    },
  },
]

export function GraphView({
  currentDate,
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
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const modeRef = useRef<InteractionMode>('select')
  const onNodeSelectRef = useRef(onNodeSelect)
  const selectedNodeIdRef = useRef(selectedNodeId)
  const [mode, setMode] = useState<InteractionMode>('select')
  const [showLegend, setShowLegend] = useState(true)
  const [zoomPercent, setZoomPercent] = useState(100)
  const [renderState, setRenderState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [renderError, setRenderError] = useState<string>()
  const [retryToken, setRetryToken] = useState(0)
  const transformed = useMemo(
    () => transformGraphForCytoscape(nodes, edges, currentDate),
    [currentDate, edges, nodes],
  )

  useEffect(() => {
    if (!containerRef.current || transformed.elements.length === 0) {
      cyRef.current?.destroy()
      cyRef.current = null
      setRenderState('idle')
      return
    }

    setRenderState('loading')
    setRenderError(undefined)
    let cancelled = false
    let localCy: Core | null = null
    let resizeObserver: ResizeObserver | null = null

    void import('cytoscape').then(({ default: cytoscape }) => {
      if (cancelled || !containerRef.current) {
        return
      }

      const cy = cytoscape({
        container: containerRef.current,
        elements: transformed.elements,
        style: CYTOSCAPE_STYLE,
        layout: {
          name: 'preset',
          fit: true,
          padding: getFitPadding(containerRef.current),
        },
        minZoom: 0.2,
        maxZoom: 2.1,
        selectionType: 'single',
        boxSelectionEnabled: true,
        autoungrabify: true,
        userPanningEnabled: modeRef.current === 'pan',
      })

      const handleNodeTap = (event: EventObjectNode) => {
        if (modeRef.current === 'select') {
          onNodeSelectRef.current(event.target.id())
        }
      }
      const handleZoom = () => setZoomPercent(Math.round(cy.zoom() * 100))

      cy.on('tap', 'node', handleNodeTap)
      cy.on('zoom', handleZoom)
      cy.ready(() => {
        cy.fit(cy.elements(), getFitPadding(containerRef.current))
        if (selectedNodeIdRef.current) {
          cy.getElementById(selectedNodeIdRef.current).select()
        }
        handleZoom()
        setRenderState('ready')
      })

      resizeObserver = new ResizeObserver(() => {
        cy.resize()
      })
      resizeObserver.observe(containerRef.current)

      localCy = cy
      cyRef.current = cy
      cy.container()?.classList.toggle('is-pan-mode', modeRef.current === 'pan')
    }).catch((error: unknown) => {
      if (cancelled) return

      setRenderError(
        error instanceof Error ? error.message : 'Unable to initialize Cytoscape.',
      )
      setRenderState('error')
    })

    return () => {
      cancelled = true
      resizeObserver?.disconnect()
      localCy?.destroy()
      if (cyRef.current === localCy) {
        cyRef.current = null
      }
    }
  }, [retryToken, transformed.elements])

  useEffect(() => {
    onNodeSelectRef.current = onNodeSelect
  }, [onNodeSelect])

  useEffect(() => {
    modeRef.current = mode
    const cy = cyRef.current
    if (!cy) return
    cy.userPanningEnabled(mode === 'pan')
    cy.boxSelectionEnabled(mode === 'select')
    cy.container()?.classList.toggle('is-pan-mode', mode === 'pan')
  }, [mode])

  useEffect(() => {
    selectedNodeIdRef.current = selectedNodeId
    const cy = cyRef.current
    if (!cy) return

    cy.$(':selected').unselect()
    if (selectedNodeId) {
      cy.getElementById(selectedNodeId).select()
    }
  }, [selectedNodeId, transformed.elements])

  const fitGraph = () => {
    const cy = cyRef.current
    if (!cy) return
    cy.animate({
      fit: { eles: cy.elements(), padding: getFitPadding(cy.container()) },
      duration: 180,
    })
  }

  const changeZoom = (delta: number) => {
    const cy = cyRef.current
    if (!cy) return
    const level = Math.min(cy.maxZoom(), Math.max(cy.minZoom(), cy.zoom() + delta))
    const container = cy.container()
    cy.animate({
      zoom: {
        level,
        position: {
          x: (container?.clientWidth ?? 0) / 2,
          y: (container?.clientHeight ?? 0) / 2,
        },
      },
      duration: 140,
    })
  }

  return (
    <section className="tw-graph-shell" aria-label="Thought relationship graph">
      <div className="tw-graph-toolbar" aria-hidden={isLoading || Boolean(errorMessage)}>
        <div className="tw-toolbar-group">
          <button
            aria-label="Pan mode"
            aria-pressed={mode === 'pan'}
            className={mode === 'pan' ? 'is-active' : ''}
            type="button"
            onClick={() => setMode('pan')}
          >
            <ThoughtWebIcon name="hand" size={17} />
          </button>
          <button
            aria-label="Select mode"
            aria-pressed={mode === 'select'}
            className={mode === 'select' ? 'is-active' : ''}
            type="button"
            onClick={() => setMode('select')}
          >
            <span className="tw-selection-icon" />
          </button>
          <button aria-label="Fit graph" type="button" onClick={fitGraph}>
            <ThoughtWebIcon name="fit" size={17} />
          </button>
        </div>
        <div className="tw-toolbar-group tw-zoom-control">
          <button aria-label="Zoom out" type="button" onClick={() => changeZoom(-0.12)}>
            <ThoughtWebIcon name="zoomOut" size={16} />
          </button>
          <span>{zoomPercent}%</span>
          <button aria-label="Zoom in" type="button" onClick={() => changeZoom(0.12)}>
            <ThoughtWebIcon name="zoomIn" size={16} />
          </button>
        </div>
        <button
          aria-expanded={showLegend}
          className="tw-legend-button"
          type="button"
          onClick={() => setShowLegend((value) => !value)}
        >
          <ThoughtWebIcon name="legend" size={16} />
          Legend
          <ThoughtWebIcon name="chevronDown" size={14} />
        </button>
      </div>

      <div className={`tw-graph-stage tw-graph-stage--${mode}`}>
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
          <>
            <div
              aria-label={`${nodes.length} nodes and ${edges.length} relationships`}
              className="tw-cytoscape"
              data-testid="cytoscape-graph"
              ref={containerRef}
              role="img"
            />
            {renderState === 'loading' ? (
              <GraphState
                description="Preparing the interactive relationship canvas."
                isLoading
                title="Rendering network"
              />
            ) : null}
            {renderState === 'error' ? (
              <GraphState
                actionLabel="Retry graph"
                description={renderError || 'The graph renderer could not start.'}
                title="Graph renderer unavailable"
                onAction={() => setRetryToken((value) => value + 1)}
              />
            ) : null}
          </>
        )}
      </div>

      {showLegend && transformed.topics.length > 0 ? (
        <div className="tw-graph-legend">
          {transformed.topics.map((topic) => (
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

function getFitPadding(container: HTMLElement | null | undefined): number {
  return (container?.clientWidth ?? 0) < 520 ? 18 : 58
}
