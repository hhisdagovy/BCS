export const CANONICAL_PREFIXES = [
  'asset',
  'company',
  'country',
  'concept',
  'event',
  'sector',
  'macro',
  'person',
  'team',
  'league',
  'strategy',
] as const

export const GRAPH_TOPICS = [
  'markets',
  'ai_tech',
  'crypto',
  'geopolitics',
  'business',
  'startups',
  'sports',
  'macro',
  'other',
] as const

export const GRAPH_SENTIMENTS = [
  'bullish',
  'bearish',
  'positive',
  'negative',
  'neutral',
  'mixed',
] as const

export const TIME_HORIZONS = [
  'immediate',
  'short_term',
  'medium_term',
  'long_term',
  'unknown',
] as const

export const EDGE_DIRECTIONS = [
  'directed',
  'undirected',
  'bidirectional',
] as const

export type CanonicalPrefix = (typeof CANONICAL_PREFIXES)[number]
export type GraphNodeType = CanonicalPrefix
export type GraphTopic = (typeof GRAPH_TOPICS)[number]
export type GraphSentiment = (typeof GRAPH_SENTIMENTS)[number]
export type TimeHorizon = (typeof TIME_HORIZONS)[number]
export type EdgeDirection = (typeof EDGE_DIRECTIONS)[number]
export type GraphImportance = 1 | 2 | 3 | 4 | 5
export type GraphStrength = GraphImportance
export type ISODateString = string
export type ISODateTimeString = string

export interface GraphNode {
  id: string
  canonicalKey: string
  label: string
  nodeType: GraphNodeType
  topic: GraphTopic
  sentiment: GraphSentiment
  importance: GraphImportance
  summary: string
  firstSeen: ISODateString
  lastSeen: ISODateString
  mentionCount: number
  ticker?: string
  assetSymbol?: string
  sourceSystem?: string
  sourceId?: string
  createdAt: ISODateTimeString
  updatedAt: ISODateTimeString
}

export interface GraphEdge {
  id: string
  sourceNodeId: string
  targetNodeId: string
  relationshipType: string
  direction: EdgeDirection
  strength: GraphStrength
  confidence: number
  timeHorizon: TimeHorizon
  sentiment: GraphSentiment
  summary: string
  relatedSignalId?: string
  relatedAlertId?: string
  relatedStrategy?: string
  tradeDirection?: string
  firstSeen: ISODateString
  lastSeen: ISODateString
  mentionCount: number
  createdAt: ISODateTimeString
  updatedAt: ISODateTimeString
}

export interface Briefing {
  id: string
  briefingDate: ISODateString
  title: string
  rawText: string
  sourceType: string
  createdAt: ISODateTimeString
}

export interface TopTheme {
  key: string
  label: string
  topic: GraphTopic
  score: number
  summary: string
  nodeKeys: string[]
}

export interface ThoughtWebGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface DailySnapshot {
  id: string
  snapshotDate: ISODateString
  briefingId: string
  graphJson: ThoughtWebGraph
  topThemes: TopTheme[]
  createdAt: ISODateTimeString
}

export interface ThoughtWebSnapshotBundle {
  snapshot: DailySnapshot
  briefing: Briefing
  extractedGraph?: ExtractedGraphPayload
}

export interface ExtractedNode {
  canonicalKey: string
  label: string
  nodeType: GraphNodeType
  topic: GraphTopic
  sentiment: GraphSentiment
  importance: GraphImportance
  summary: string
  ticker?: string
  assetSymbol?: string
  sourceSystem?: string
  sourceId?: string
  mentionText?: string
}

export interface ExtractedEdge {
  source: string
  target: string
  relationshipType: string
  direction: EdgeDirection
  strength: GraphStrength
  confidence: number
  timeHorizon: TimeHorizon
  sentiment: GraphSentiment
  summary: string
  relatedSignalId?: string
  relatedAlertId?: string
  relatedStrategy?: string
  tradeDirection?: string
  evidenceText?: string
}

export interface ExtractedGraphPayload {
  briefingDate: ISODateString
  title: string
  sourceType: string
  sources: string[]
  nodes: ExtractedNode[]
  edges: ExtractedEdge[]
  topThemes: TopTheme[]
}

export interface NodeMention {
  id: string
  briefingId: string
  nodeId: string
  mentionText: string
  importance: GraphImportance
  createdAt: ISODateTimeString
}

export interface EdgeMention {
  id: string
  briefingId: string
  edgeId: string
  evidenceText: string
  createdAt: ISODateTimeString
}
