import type { ElementDefinition } from 'cytoscape'
import type {
  GraphEdge,
  GraphNode,
  GraphTopic,
} from '../types/graphTypes'

interface GraphPosition {
  x: number
  y: number
}

export interface CytoscapeGraphElements {
  elements: ElementDefinition[]
  topics: GraphTopic[]
}

export const TOPIC_COLORS: Record<GraphTopic, string> = {
  markets: '#4386e8',
  ai_tech: '#8357df',
  crypto: '#d77b08',
  geopolitics: '#c34147',
  business: '#54a56a',
  startups: '#a259d1',
  sports: '#e4b336',
  macro: '#a34fc5',
  other: '#7a8796',
}

export const TOPIC_LABELS: Record<GraphTopic, string> = {
  markets: 'Markets',
  ai_tech: 'AI & Tech',
  crypto: 'Crypto',
  geopolitics: 'Geopolitics',
  business: 'Business',
  startups: 'Startups',
  sports: 'Sports',
  macro: 'Macro',
  other: 'Other',
}

const GRAPH_WIDTH = 1000
const GRAPH_HEIGHT = 620

const knownPositions: Record<string, GraphPosition> = {
  'company:anthropic': { x: 230, y: 150 },
  'company:nvidia': { x: 710, y: 145 },
  'asset:btc': { x: 480, y: 105 },
  'asset:nvda': { x: 720, y: 300 },
  'asset:spy': { x: 820, y: 355 },
  'asset:qqq': { x: 700, y: 495 },
  'asset:oil': { x: 240, y: 470 },
  'country:iran': { x: 185, y: 310 },
  'concept:risk_appetite': { x: 485, y: 315 },
  'concept:inflation_risk': { x: 485, y: 520 },
  'concept:etf_flows': { x: 470, y: 30 },
  'concept:ai_capex_cycle': { x: 880, y: 185 },
  'concept:venture_funding': { x: 90, y: 185 },
  'macro:middle_east_tension': { x: 325, y: 385 },
  'macro:rate_cut_expectations': { x: 885, y: 525 },
  'strategy:vwap_mfi_momentum': { x: 920, y: 385 },
  'strategy:reversal_bounce': { x: 110, y: 530 },
  'league:nba': { x: 90, y: 390 },
  'team:new_york_knicks': { x: 915, y: 80 },
}

export function transformGraphForCytoscape(
  nodes: GraphNode[],
  edges: GraphEdge[],
  currentDate: string,
): CytoscapeGraphElements {
  const fallbackPositions = buildFallbackPositions(nodes)
  const nodeIds = new Set(nodes.map((node) => node.id))
  const nodeElements: ElementDefinition[] = nodes.map((node) => ({
    group: 'nodes',
    data: {
      id: node.id,
      canonicalKey: node.canonicalKey,
      label: node.label,
      topic: node.topic,
      nodeType: node.nodeType,
      importance: node.importance,
      color: TOPIC_COLORS[node.topic],
      updatedToday: node.lastSeen === currentDate ? 1 : 0,
    },
    position: knownPositions[node.canonicalKey]
      ?? fallbackPositions.get(node.canonicalKey)
      ?? { x: GRAPH_WIDTH / 2, y: GRAPH_HEIGHT / 2 },
    classes: node.lastSeen === currentDate ? 'updated-today' : '',
    locked: true,
  }))
  const edgeElements: ElementDefinition[] = edges
    .filter((edge) => (
      nodeIds.has(edge.sourceNodeId)
      && nodeIds.has(edge.targetNodeId)
    ))
    .map((edge) => ({
      group: 'edges',
      data: {
        id: edge.id,
        source: edge.sourceNodeId,
        target: edge.targetNodeId,
        label: edge.relationshipType.replaceAll('_', ' '),
        strength: edge.strength,
        confidence: edge.confidence,
        direction: edge.direction,
      },
      classes: edge.direction,
    }))

  return {
    elements: [...nodeElements, ...edgeElements],
    topics: [...new Set(nodes.map((node) => node.topic))],
  }
}

function buildFallbackPositions(nodes: GraphNode[]): Map<string, GraphPosition> {
  const fallbackNodes = nodes.filter((node) => !knownPositions[node.canonicalKey])
  const positions = new Map<string, GraphPosition>()

  fallbackNodes.forEach((node, index) => {
    const angle = (Math.PI * 2 * index) / Math.max(fallbackNodes.length, 1)
    positions.set(node.canonicalKey, {
      x: GRAPH_WIDTH / 2 + Math.cos(angle) * 410,
      y: GRAPH_HEIGHT / 2 + Math.sin(angle) * 245,
    })
  })

  return positions
}
