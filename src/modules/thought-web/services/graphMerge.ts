import type {
  ExtractedEdge,
  ExtractedGraphPayload,
  ExtractedNode,
  GraphEdge,
  GraphNode,
  GraphStrength,
  ThoughtWebGraph,
} from '../types/graphTypes'
import {
  normalizeCanonicalKey,
  normalizeConfidence,
  normalizeEdgeDirection,
  normalizeImportance,
  normalizeNodeType,
  normalizeRelationship,
  normalizeSentiment,
  normalizeStrength,
  normalizeTimeHorizon,
  normalizeTopic,
} from '../utils/normalize'

export type GraphEntityKind = 'node' | 'edge'

export interface GraphMergeOptions {
  seenDate?: string
  timestamp?: string
  idFactory?: (kind: GraphEntityKind, seed: string) => string
}

export interface GraphMergeStats {
  inputNodes: number
  inputEdges: number
  createdNodes: number
  updatedNodes: number
  duplicateNodesCollapsed: number
  createdEdges: number
  updatedEdges: number
  duplicateEdgesCollapsed: number
  skippedEdges: number
}

export interface GraphMergeResult {
  graph: ThoughtWebGraph
  stats: GraphMergeStats
  nodeIdByCanonicalKey: Record<string, string>
}

interface ExtractedNodeGroup {
  canonicalKey: string
  occurrences: number
  value: ExtractedNode
}

interface ExtractedEdgeGroup {
  identity: string
  occurrences: number
  value: ExtractedEdge
}

let fallbackIdCounter = 0

function defaultIdFactory(kind: GraphEntityKind): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }

  fallbackIdCounter += 1

  return `${kind}_${Date.now().toString(36)}_${fallbackIdCounter.toString(36)}`
}

function isValidIsoDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))

  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day
}

function resolveTimestamp(value: string | undefined): string {
  if (value && Number.isFinite(Date.parse(value))) {
    return new Date(value).toISOString()
  }

  return new Date().toISOString()
}

function resolveSeenDate(
  payloadDate: string,
  explicitDate: string | undefined,
  timestamp: string,
): string {
  if (isValidIsoDate(explicitDate)) {
    return explicitDate
  }

  if (isValidIsoDate(payloadDate)) {
    return payloadDate
  }

  return timestamp.slice(0, 10)
}

function minDate(left: string, right: string): string {
  if (!isValidIsoDate(left)) {
    return right
  }

  if (!isValidIsoDate(right)) {
    return left
  }

  return left <= right ? left : right
}

function maxDate(left: string, right: string): string {
  if (!isValidIsoDate(left)) {
    return right
  }

  if (!isValidIsoDate(right)) {
    return left
  }

  return left >= right ? left : right
}

function positiveInteger(value: number, fallback = 1): number {
  if (!Number.isFinite(value)) {
    return fallback
  }

  return Math.max(1, Math.round(value))
}

function latestText(nextValue: string | undefined, currentValue: string): string {
  const normalized = nextValue?.trim()

  return normalized || currentValue
}

function latestOptionalText(
  nextValue: string | undefined,
  currentValue: string | undefined,
): string | undefined {
  const normalized = nextValue?.trim()

  return normalized || currentValue
}

function timestampValue(value: string): number {
  const parsed = Date.parse(value)

  return Number.isFinite(parsed) ? parsed : 0
}

function edgeIdentity(
  sourceId: string,
  targetId: string,
  relationshipType: string,
  direction: GraphEdge['direction'],
): string {
  return `${sourceId}|${targetId}|${relationshipType}|${direction}`
}

function canonicalizeEndpointKeys(
  source: string,
  target: string,
  direction: GraphEdge['direction'],
): [string, string] {
  if (direction === 'directed' || source <= target) {
    return [source, target]
  }

  return [target, source]
}

function canonicalizeEndpointIds(
  sourceId: string,
  targetId: string,
  direction: GraphEdge['direction'],
  canonicalKeyByNodeId: Map<string, string>,
): [string, string] {
  if (direction === 'directed') {
    return [sourceId, targetId]
  }

  const sourceKey = canonicalKeyByNodeId.get(sourceId) ?? sourceId
  const targetKey = canonicalKeyByNodeId.get(targetId) ?? targetId

  return sourceKey <= targetKey
    ? [sourceId, targetId]
    : [targetId, sourceId]
}

function normalizeExtractedNode(node: ExtractedNode): ExtractedNode {
  const nodeType = normalizeNodeType(node.nodeType)

  return {
    canonicalKey: normalizeCanonicalKey(node.canonicalKey, nodeType),
    label: node.label.trim() || 'Unknown',
    nodeType,
    topic: normalizeTopic(node.topic),
    sentiment: normalizeSentiment(node.sentiment),
    importance: normalizeImportance(node.importance),
    summary: node.summary.trim(),
    ...(node.ticker?.trim() ? { ticker: node.ticker.trim().toUpperCase() } : {}),
    ...(node.assetSymbol?.trim()
      ? { assetSymbol: node.assetSymbol.trim().toUpperCase() }
      : {}),
    ...(node.sourceSystem?.trim()
      ? { sourceSystem: node.sourceSystem.trim() }
      : {}),
    ...(node.sourceId?.trim() ? { sourceId: node.sourceId.trim() } : {}),
    ...(node.mentionText?.trim()
      ? { mentionText: node.mentionText.trim() }
      : {}),
  }
}

function normalizeExtractedEdge(edge: ExtractedEdge): ExtractedEdge {
  const direction = normalizeEdgeDirection(edge.direction)
  const rawSource = normalizeCanonicalKey(edge.source)
  const rawTarget = normalizeCanonicalKey(edge.target)
  const [source, target] = canonicalizeEndpointKeys(rawSource, rawTarget, direction)

  return {
    source,
    target,
    relationshipType: normalizeRelationship(edge.relationshipType),
    direction,
    strength: normalizeStrength(edge.strength),
    confidence: normalizeConfidence(edge.confidence),
    timeHorizon: normalizeTimeHorizon(edge.timeHorizon),
    sentiment: normalizeSentiment(edge.sentiment),
    summary: edge.summary.trim(),
    ...(edge.relatedSignalId?.trim()
      ? { relatedSignalId: edge.relatedSignalId.trim() }
      : {}),
    ...(edge.relatedAlertId?.trim()
      ? { relatedAlertId: edge.relatedAlertId.trim() }
      : {}),
    ...(edge.relatedStrategy?.trim()
      ? { relatedStrategy: edge.relatedStrategy.trim() }
      : {}),
    ...(edge.tradeDirection?.trim()
      ? { tradeDirection: edge.tradeDirection.trim().toLowerCase() }
      : {}),
    ...(edge.evidenceText?.trim()
      ? { evidenceText: edge.evidenceText.trim() }
      : {}),
  }
}

function groupExtractedNodes(nodes: ExtractedNode[]): ExtractedNodeGroup[] {
  const groups = new Map<string, ExtractedNodeGroup>()

  nodes.forEach((rawNode) => {
    const node = normalizeExtractedNode(rawNode)
    const existing = groups.get(node.canonicalKey)

    if (!existing) {
      groups.set(node.canonicalKey, {
        canonicalKey: node.canonicalKey,
        occurrences: 1,
        value: node,
      })
      return
    }

    existing.occurrences += 1
    existing.value = {
      ...existing.value,
      ...node,
      importance: Math.max(
        existing.value.importance,
        node.importance,
      ) as ExtractedNode['importance'],
      summary: latestText(node.summary, existing.value.summary),
      ticker: latestOptionalText(node.ticker, existing.value.ticker),
      assetSymbol: latestOptionalText(node.assetSymbol, existing.value.assetSymbol),
      sourceSystem: latestOptionalText(node.sourceSystem, existing.value.sourceSystem),
      sourceId: latestOptionalText(node.sourceId, existing.value.sourceId),
      mentionText: latestOptionalText(node.mentionText, existing.value.mentionText),
    }
  })

  return [...groups.values()]
}

function groupExtractedEdges(edges: ExtractedEdge[]): ExtractedEdgeGroup[] {
  const groups = new Map<string, ExtractedEdgeGroup>()

  edges.forEach((rawEdge) => {
    const edge = normalizeExtractedEdge(rawEdge)
    const identity = `${edge.source}|${edge.target}|${edge.relationshipType}|${edge.direction}`
    const existing = groups.get(identity)

    if (!existing) {
      groups.set(identity, { identity, occurrences: 1, value: edge })
      return
    }

    existing.occurrences += 1
    existing.value = {
      ...existing.value,
      ...edge,
      strength: Math.max(
        existing.value.strength,
        edge.strength,
      ) as ExtractedEdge['strength'],
      confidence: Math.max(existing.value.confidence, edge.confidence),
      summary: latestText(edge.summary, existing.value.summary),
      relatedSignalId: latestOptionalText(
        edge.relatedSignalId,
        existing.value.relatedSignalId,
      ),
      relatedAlertId: latestOptionalText(
        edge.relatedAlertId,
        existing.value.relatedAlertId,
      ),
      relatedStrategy: latestOptionalText(
        edge.relatedStrategy,
        existing.value.relatedStrategy,
      ),
      tradeDirection: latestOptionalText(
        edge.tradeDirection,
        existing.value.tradeDirection,
      ),
      evidenceText: latestOptionalText(
        edge.evidenceText,
        existing.value.evidenceText,
      ),
    }
  })

  return [...groups.values()]
}

function deduplicateExistingNodes(nodes: GraphNode[]): {
  nodesByCanonicalKey: Map<string, GraphNode>
  canonicalKeyByNodeId: Map<string, string>
  canonicalNodeIdByInputId: Map<string, string>
  duplicatesCollapsed: number
} {
  const nodesByCanonicalKey = new Map<string, GraphNode>()
  const canonicalKeyByNodeId = new Map<string, string>()
  const canonicalNodeIdByInputId = new Map<string, string>()
  let duplicatesCollapsed = 0

  nodes.forEach((rawNode) => {
    const nodeType = normalizeNodeType(rawNode.nodeType)
    const canonicalKey = normalizeCanonicalKey(rawNode.canonicalKey, nodeType)
    const node: GraphNode = {
      ...rawNode,
      canonicalKey,
      nodeType,
      topic: normalizeTopic(rawNode.topic),
      sentiment: normalizeSentiment(rawNode.sentiment),
      importance: normalizeImportance(rawNode.importance),
      mentionCount: positiveInteger(rawNode.mentionCount),
    }
    const existing = nodesByCanonicalKey.get(canonicalKey)

    if (!existing) {
      nodesByCanonicalKey.set(canonicalKey, node)
      canonicalKeyByNodeId.set(node.id, canonicalKey)
      canonicalNodeIdByInputId.set(rawNode.id, node.id)
      return
    }

    duplicatesCollapsed += 1
    canonicalNodeIdByInputId.set(rawNode.id, existing.id)
    canonicalKeyByNodeId.set(rawNode.id, canonicalKey)
    canonicalKeyByNodeId.set(existing.id, canonicalKey)
    const nodeIsNewer = timestampValue(node.updatedAt)
      >= timestampValue(existing.updatedAt)
    const preferred = nodeIsNewer ? node : existing
    const fallback = nodeIsNewer ? existing : node
    nodesByCanonicalKey.set(canonicalKey, {
      ...existing,
      label: latestText(preferred.label, fallback.label),
      nodeType: preferred.nodeType,
      topic: preferred.topic,
      sentiment: preferred.sentiment,
      importance: Math.max(existing.importance, node.importance) as GraphNode['importance'],
      summary: latestText(preferred.summary, fallback.summary),
      firstSeen: minDate(existing.firstSeen, node.firstSeen),
      lastSeen: maxDate(existing.lastSeen, node.lastSeen),
      mentionCount: positiveInteger(existing.mentionCount)
        + positiveInteger(node.mentionCount),
      ticker: latestOptionalText(preferred.ticker, fallback.ticker),
      assetSymbol: latestOptionalText(preferred.assetSymbol, fallback.assetSymbol),
      sourceSystem: latestOptionalText(
        preferred.sourceSystem,
        fallback.sourceSystem,
      ),
      sourceId: latestOptionalText(preferred.sourceId, fallback.sourceId),
      createdAt: existing.createdAt <= node.createdAt
        ? existing.createdAt
        : node.createdAt,
      updatedAt: existing.updatedAt >= node.updatedAt
        ? existing.updatedAt
        : node.updatedAt,
    })
  })

  nodesByCanonicalKey.forEach((node, canonicalKey) => {
    canonicalKeyByNodeId.set(node.id, canonicalKey)
    canonicalNodeIdByInputId.set(node.id, node.id)
  })

  return {
    nodesByCanonicalKey,
    canonicalKeyByNodeId,
    canonicalNodeIdByInputId,
    duplicatesCollapsed,
  }
}

function deduplicateExistingEdges(
  edges: GraphEdge[],
  canonicalNodeIdByInputId: Map<string, string>,
  canonicalKeyByNodeId: Map<string, string>,
): {
  edgesByIdentity: Map<string, GraphEdge>
  duplicatesCollapsed: number
  skippedEdges: number
} {
  const edgesByIdentity = new Map<string, GraphEdge>()
  let duplicatesCollapsed = 0
  let skippedEdges = 0

  edges.forEach((rawEdge) => {
    const rawSourceId = canonicalNodeIdByInputId.get(rawEdge.sourceNodeId)
    const rawTargetId = canonicalNodeIdByInputId.get(rawEdge.targetNodeId)

    if (!rawSourceId || !rawTargetId || rawSourceId === rawTargetId) {
      skippedEdges += 1
      return
    }

    const direction = normalizeEdgeDirection(rawEdge.direction)
    const [sourceNodeId, targetNodeId] = canonicalizeEndpointIds(
      rawSourceId,
      rawTargetId,
      direction,
      canonicalKeyByNodeId,
    )
    const relationshipType = normalizeRelationship(rawEdge.relationshipType)
    const identity = edgeIdentity(
      sourceNodeId,
      targetNodeId,
      relationshipType,
      direction,
    )
    const edge: GraphEdge = {
      ...rawEdge,
      sourceNodeId,
      targetNodeId,
      relationshipType,
      direction,
      strength: normalizeStrength(rawEdge.strength),
      confidence: normalizeConfidence(rawEdge.confidence),
      timeHorizon: normalizeTimeHorizon(rawEdge.timeHorizon),
      sentiment: normalizeSentiment(rawEdge.sentiment),
      mentionCount: positiveInteger(rawEdge.mentionCount),
    }
    const existing = edgesByIdentity.get(identity)

    if (!existing) {
      edgesByIdentity.set(identity, edge)
      return
    }

    duplicatesCollapsed += 1
    const edgeIsNewer = timestampValue(edge.updatedAt)
      >= timestampValue(existing.updatedAt)
    const preferred = edgeIsNewer ? edge : existing
    const fallback = edgeIsNewer ? existing : edge
    edgesByIdentity.set(identity, {
      ...existing,
      strength: Math.max(existing.strength, edge.strength) as GraphStrength,
      confidence: Math.max(existing.confidence, edge.confidence),
      timeHorizon: preferred.timeHorizon,
      sentiment: preferred.sentiment,
      summary: latestText(preferred.summary, fallback.summary),
      relatedSignalId: latestOptionalText(
        preferred.relatedSignalId,
        fallback.relatedSignalId,
      ),
      relatedAlertId: latestOptionalText(
        preferred.relatedAlertId,
        fallback.relatedAlertId,
      ),
      relatedStrategy: latestOptionalText(
        preferred.relatedStrategy,
        fallback.relatedStrategy,
      ),
      tradeDirection: latestOptionalText(
        preferred.tradeDirection,
        fallback.tradeDirection,
      ),
      firstSeen: minDate(existing.firstSeen, edge.firstSeen),
      lastSeen: maxDate(existing.lastSeen, edge.lastSeen),
      mentionCount: positiveInteger(existing.mentionCount)
        + positiveInteger(edge.mentionCount),
      createdAt: existing.createdAt <= edge.createdAt
        ? existing.createdAt
        : edge.createdAt,
      updatedAt: existing.updatedAt >= edge.updatedAt
        ? existing.updatedAt
        : edge.updatedAt,
    })
  })

  return { edgesByIdentity, duplicatesCollapsed, skippedEdges }
}

export function mergeExtractedGraph(
  existingGraph: ThoughtWebGraph,
  payload: ExtractedGraphPayload,
  options: GraphMergeOptions = {},
): GraphMergeResult {
  const timestamp = resolveTimestamp(options.timestamp)
  const seenDate = resolveSeenDate(payload.briefingDate, options.seenDate, timestamp)
  const idFactory = options.idFactory ?? defaultIdFactory
  const existingNodes = deduplicateExistingNodes(existingGraph.nodes)
  const extractedNodeGroups = groupExtractedNodes(payload.nodes)
  const stats: GraphMergeStats = {
    inputNodes: payload.nodes.length,
    inputEdges: payload.edges.length,
    createdNodes: 0,
    updatedNodes: 0,
    duplicateNodesCollapsed: existingNodes.duplicatesCollapsed
      + payload.nodes.length
      - extractedNodeGroups.length,
    createdEdges: 0,
    updatedEdges: 0,
    duplicateEdgesCollapsed: 0,
    skippedEdges: 0,
  }

  extractedNodeGroups.forEach(({ canonicalKey, occurrences, value }) => {
    const existing = existingNodes.nodesByCanonicalKey.get(canonicalKey)

    if (existing) {
      existingNodes.nodesByCanonicalKey.set(canonicalKey, {
        ...existing,
        label: latestText(value.label, existing.label),
        nodeType: value.nodeType,
        topic: value.topic,
        sentiment: value.sentiment,
        importance: Math.max(
          existing.importance,
          value.importance,
        ) as GraphNode['importance'],
        summary: latestText(value.summary, existing.summary),
        firstSeen: minDate(existing.firstSeen, seenDate),
        lastSeen: maxDate(existing.lastSeen, seenDate),
        mentionCount: positiveInteger(existing.mentionCount) + occurrences,
        ticker: latestOptionalText(value.ticker, existing.ticker),
        assetSymbol: latestOptionalText(value.assetSymbol, existing.assetSymbol),
        sourceSystem: latestOptionalText(value.sourceSystem, existing.sourceSystem),
        sourceId: latestOptionalText(value.sourceId, existing.sourceId),
        updatedAt: timestamp,
      })
      stats.updatedNodes += 1
      return
    }

    const id = idFactory('node', canonicalKey)
    const node: GraphNode = {
      id,
      canonicalKey,
      label: value.label,
      nodeType: value.nodeType,
      topic: value.topic,
      sentiment: value.sentiment,
      importance: value.importance,
      summary: value.summary,
      firstSeen: seenDate,
      lastSeen: seenDate,
      mentionCount: occurrences,
      ...(value.ticker ? { ticker: value.ticker } : {}),
      ...(value.assetSymbol ? { assetSymbol: value.assetSymbol } : {}),
      ...(value.sourceSystem ? { sourceSystem: value.sourceSystem } : {}),
      ...(value.sourceId ? { sourceId: value.sourceId } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
    }

    existingNodes.nodesByCanonicalKey.set(canonicalKey, node)
    existingNodes.canonicalKeyByNodeId.set(id, canonicalKey)
    existingNodes.canonicalNodeIdByInputId.set(id, id)
    stats.createdNodes += 1
  })

  const nodeIdByCanonicalKey = new Map<string, string>()
  existingNodes.nodesByCanonicalKey.forEach((node, canonicalKey) => {
    nodeIdByCanonicalKey.set(canonicalKey, node.id)
    existingNodes.canonicalKeyByNodeId.set(node.id, canonicalKey)
    existingNodes.canonicalNodeIdByInputId.set(node.id, node.id)
  })

  const existingEdges = deduplicateExistingEdges(
    existingGraph.edges,
    existingNodes.canonicalNodeIdByInputId,
    existingNodes.canonicalKeyByNodeId,
  )
  const extractedEdgeGroups = groupExtractedEdges(payload.edges)
  stats.duplicateEdgesCollapsed = existingEdges.duplicatesCollapsed
    + payload.edges.length
    - extractedEdgeGroups.length
  stats.skippedEdges = existingEdges.skippedEdges

  extractedEdgeGroups.forEach(({ occurrences, value }) => {
    const rawSourceId = nodeIdByCanonicalKey.get(value.source)
    const rawTargetId = nodeIdByCanonicalKey.get(value.target)

    if (!rawSourceId || !rawTargetId || rawSourceId === rawTargetId) {
      stats.skippedEdges += occurrences
      return
    }

    const [sourceNodeId, targetNodeId] = canonicalizeEndpointIds(
      rawSourceId,
      rawTargetId,
      value.direction,
      existingNodes.canonicalKeyByNodeId,
    )
    const identity = edgeIdentity(
      sourceNodeId,
      targetNodeId,
      value.relationshipType,
      value.direction,
    )
    const existing = existingEdges.edgesByIdentity.get(identity)

    if (existing) {
      const baseStrength = Math.max(existing.strength, value.strength)
      existingEdges.edgesByIdentity.set(identity, {
        ...existing,
        strength: Math.min(5, baseStrength + occurrences) as GraphStrength,
        confidence: Math.max(existing.confidence, value.confidence),
        timeHorizon: value.timeHorizon,
        sentiment: value.sentiment,
        summary: latestText(value.summary, existing.summary),
        relatedSignalId: latestOptionalText(
          value.relatedSignalId,
          existing.relatedSignalId,
        ),
        relatedAlertId: latestOptionalText(
          value.relatedAlertId,
          existing.relatedAlertId,
        ),
        relatedStrategy: latestOptionalText(
          value.relatedStrategy,
          existing.relatedStrategy,
        ),
        tradeDirection: latestOptionalText(
          value.tradeDirection,
          existing.tradeDirection,
        ),
        firstSeen: minDate(existing.firstSeen, seenDate),
        lastSeen: maxDate(existing.lastSeen, seenDate),
        mentionCount: positiveInteger(existing.mentionCount) + occurrences,
        updatedAt: timestamp,
      })
      stats.updatedEdges += 1
      return
    }

    const id = idFactory('edge', identity)
    const edge: GraphEdge = {
      id,
      sourceNodeId,
      targetNodeId,
      relationshipType: value.relationshipType,
      direction: value.direction,
      strength: Math.min(
        5,
        value.strength + occurrences - 1,
      ) as GraphStrength,
      confidence: value.confidence,
      timeHorizon: value.timeHorizon,
      sentiment: value.sentiment,
      summary: value.summary,
      ...(value.relatedSignalId
        ? { relatedSignalId: value.relatedSignalId }
        : {}),
      ...(value.relatedAlertId
        ? { relatedAlertId: value.relatedAlertId }
        : {}),
      ...(value.relatedStrategy
        ? { relatedStrategy: value.relatedStrategy }
        : {}),
      ...(value.tradeDirection
        ? { tradeDirection: value.tradeDirection }
        : {}),
      firstSeen: seenDate,
      lastSeen: seenDate,
      mentionCount: occurrences,
      createdAt: timestamp,
      updatedAt: timestamp,
    }

    existingEdges.edgesByIdentity.set(identity, edge)
    stats.createdEdges += 1
  })

  return {
    graph: {
      nodes: [...existingNodes.nodesByCanonicalKey.values()],
      edges: [...existingEdges.edgesByIdentity.values()],
    },
    stats,
    nodeIdByCanonicalKey: Object.fromEntries(nodeIdByCanonicalKey),
  }
}

export const mergeGraphPayload = mergeExtractedGraph
