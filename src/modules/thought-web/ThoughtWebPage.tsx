import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BriefingInput,
  type BriefingFlowState,
} from './components/BriefingInput'
import { FilterPanel, type TimeWindow } from './components/FilterPanel'
import { GraphView } from './components/GraphView'
import {
  NodeDetailPanel,
  type ConnectedNodeDetail,
} from './components/NodeDetailPanel'
import { ThoughtWebIcon } from './components/ThoughtWebIcon'
import { TopThemesPanel } from './components/TopThemesPanel'
import {
  createLocalThoughtWebApi,
  type ThoughtWebGraphApi,
} from './services/graphApi'
import { mergeExtractedGraph } from './services/graphMerge'
import { extractMockGraph } from './services/mockExtraction'
import type {
  ExtractedGraphPayload,
  GraphNode,
  GraphNodeType,
  GraphTopic,
  ThoughtWebGraph,
  ThoughtWebSnapshotBundle,
  TopTheme,
} from './types/graphTypes'

const DEMO_BRIEFING = `Morning Intelligence
NVIDIA and NVDA remain the center of the AI capex cycle as hyperscaler capital spending supports QQQ. Anthropic closed another venture funding round as Claude adoption expanded.
Iran and broader Middle East tension lifted oil, increasing inflation risk and pressuring SPY. Rate cut expectations moved lower.
Spot Bitcoin ETF inflows supported BTC while improving risk appetite helped crypto.
The BCS VWAP and MFI momentum setup signals SPY, while an orderly pullback and reclaim creates a reversal bounce opportunity in QQQ.`

const EMPTY_GRAPH: ThoughtWebGraph = { nodes: [], edges: [] }
const defaultGraphApi = createLocalThoughtWebApi()

type PageState = 'ready' | 'loading' | 'empty' | 'error'
type FeedbackKind = 'info' | 'success'

interface PageFeedback {
  kind: FeedbackKind
  message: string
}

interface ThoughtWebPageProps {
  graphApi?: ThoughtWebGraphApi
  initialDate?: string
}

function buildGraph(
  payload: ExtractedGraphPayload,
  baseGraph: ThoughtWebGraph = EMPTY_GRAPH,
): ThoughtWebGraph {
  return mergeExtractedGraph(
    baseGraph,
    payload,
    {
      seenDate: payload.briefingDate,
      timestamp: `${payload.briefingDate}T13:30:00.000Z`,
      idFactory: (kind, seed) => `${kind}:${seed}`,
    },
  ).graph
}

export function ThoughtWebPage({
  graphApi = defaultGraphApi,
  initialDate = getLocalDateString(),
}: ThoughtWebPageProps) {
  const demoPayload = useMemo(
    () => extractMockGraph(DEMO_BRIEFING, {
      briefingDate: initialDate,
      title: 'Morning Intelligence',
    }),
    [initialDate],
  )
  const demoGraph = useMemo(() => buildGraph(demoPayload), [demoPayload])
  const loadRequestRef = useRef(0)
  const [date, setDate] = useState(initialDate)
  const [payload, setPayload] = useState<ExtractedGraphPayload | undefined>(demoPayload)
  const [graph, setGraph] = useState<ThoughtWebGraph>(demoGraph)
  const [topThemes, setTopThemes] = useState<TopTheme[]>(demoPayload.topThemes)
  const [briefingRawText, setBriefingRawText] = useState(DEMO_BRIEFING)
  const [briefingTitle, setBriefingTitle] = useState('Morning Intelligence')
  const [mergeBaseGraph, setMergeBaseGraph] = useState<ThoughtWebGraph>(EMPTY_GRAPH)
  const [snapshotDates, setSnapshotDates] = useState<string[]>([])
  const [pageState, setPageState] = useState<PageState>('ready')
  const [pageError, setPageError] = useState<string>()
  const [feedback, setFeedback] = useState<PageFeedback>({
    kind: 'info',
    message: 'Demo graph loaded · extract and save to create the first daily snapshot.',
  })
  const [activeTopics, setActiveTopics] = useState<Set<GraphTopic>>(
    () => new Set(demoGraph.nodes.map((node) => node.topic)),
  )
  const [activeNodeTypes, setActiveNodeTypes] = useState<Set<GraphNodeType>>(
    () => new Set(demoGraph.nodes.map((node) => node.nodeType)),
  )
  const [search, setSearch] = useState('')
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('today')
  const [selectedNodeId, setSelectedNodeId] = useState<string>()
  const [isSidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined'
      && window.matchMedia('(max-width: 900px)').matches,
  )
  const [isBriefingOpen, setBriefingOpen] = useState(false)
  const [briefingFlow, setBriefingFlow] = useState<BriefingFlowState>('editing')
  const [briefingError, setBriefingError] = useState<string>()
  const [previewRawText, setPreviewRawText] = useState<string | undefined>(
    DEMO_BRIEFING,
  )
  const [isDirty, setDirty] = useState(true)

  const availableTopics = useMemo(
    () => [...new Set(graph.nodes.map((node) => node.topic))],
    [graph.nodes],
  )
  const availableNodeTypes = useMemo(
    () => [...new Set(graph.nodes.map((node) => node.nodeType))],
    [graph.nodes],
  )
  const topicCounts = useMemo(
    () => countBy(graph.nodes, (node) => node.topic),
    [graph.nodes],
  )
  const nodeTypeCounts = useMemo(
    () => countBy(graph.nodes, (node) => node.nodeType),
    [graph.nodes],
  )
  const filteredNodes = useMemo(() => {
    const query = search.trim().toLowerCase()
    const cutoff = getCutoffDate(date, timeWindow)

    return graph.nodes.filter((node) => {
      const matchesSearch = !query
        || node.label.toLowerCase().includes(query)
        || node.canonicalKey.includes(query)
        || node.summary.toLowerCase().includes(query)
      const matchesTime = !cutoff || node.lastSeen >= cutoff

      return activeTopics.has(node.topic)
        && activeNodeTypes.has(node.nodeType)
        && matchesSearch
        && matchesTime
    })
  }, [activeNodeTypes, activeTopics, date, graph.nodes, search, timeWindow])
  const filteredNodeIds = useMemo(
    () => new Set(filteredNodes.map((node) => node.id)),
    [filteredNodes],
  )
  const filteredEdges = useMemo(
    () => graph.edges.filter((edge) => (
      filteredNodeIds.has(edge.sourceNodeId)
      && filteredNodeIds.has(edge.targetNodeId)
    )),
    [filteredNodeIds, graph.edges],
  )
  const selectedNode = filteredNodes.find((node) => node.id === selectedNodeId)
  const connectedNodes = useMemo<ConnectedNodeDetail[]>(() => {
    if (!selectedNode) return []

    const nodeById = new Map(filteredNodes.map((node) => [node.id, node]))
    return filteredEdges.flatMap((edge) => {
      if (edge.sourceNodeId === selectedNode.id) {
        const node = nodeById.get(edge.targetNodeId)
        return node ? [{
          edge,
          node,
          relationship: edge.relationshipType,
        }] : []
      }
      if (edge.targetNodeId === selectedNode.id) {
        const node = nodeById.get(edge.sourceNodeId)
        return node ? [{
          edge,
          node,
          relationship: edge.relationshipType,
        }] : []
      }
      return []
    })
  }, [filteredEdges, filteredNodes, selectedNode])
  const evidenceByCanonicalKey = useMemo(
    () => new Map((payload?.nodes ?? []).map((node) => [
      node.canonicalKey,
      node.mentionText,
    ])),
    [payload?.nodes],
  )
  const newestNodes = useMemo(
    () => graph.nodes
      .slice()
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    [graph.nodes],
  )
  const visibleUpdatedToday = useMemo(
    () => filteredNodes.filter((node) => node.lastSeen === date).length,
    [date, filteredNodes],
  )
  const activeFilterCount = (
    availableTopics.length - activeTopics.size
    + availableNodeTypes.length - activeNodeTypes.size
    + (search.trim().length > 0 ? 1 : 0)
    + (timeWindow !== 'today' ? 1 : 0)
  )
  const hasActiveFilterChanges = activeFilterCount > 0
  const selectedEvidence = selectedNode
    ? evidenceByCanonicalKey.get(selectedNode.canonicalKey)
      ?? findEvidenceSentence(briefingRawText, selectedNode)
    : undefined
  const isBusy = pageState === 'loading'
    || briefingFlow === 'extracting'
    || briefingFlow === 'saving'

  const applyGraph = useCallback((
    nextGraph: ThoughtWebGraph,
    nextThemes: TopTheme[],
  ) => {
    setGraph(nextGraph)
    setTopThemes(nextThemes)
    setActiveTopics(new Set(nextGraph.nodes.map((node) => node.topic)))
    setActiveNodeTypes(new Set(nextGraph.nodes.map((node) => node.nodeType)))
    setSearch('')
    setTimeWindow('today')
    setSelectedNodeId(undefined)
  }, [])

  const hydrateSnapshot = useCallback((
    bundle: ThoughtWebSnapshotBundle,
  ) => {
    setPayload(bundle.extractedGraph)
    setBriefingRawText(bundle.briefing.rawText)
    setBriefingTitle(bundle.briefing.title)
    setPreviewRawText(bundle.extractedGraph ? bundle.briefing.rawText : undefined)
    applyGraph(bundle.snapshot.graphJson, bundle.snapshot.topThemes)
    setDirty(false)
    setPageState('ready')
    setPageError(undefined)
    setFeedback({
      kind: 'success',
      message: `Loaded ${formatDate(bundle.snapshot.snapshotDate)} snapshot.`,
    })
  }, [applyGraph])

  const refreshSnapshotDates = useCallback(async () => {
    const dates = await graphApi.listSnapshotDates()
    setSnapshotDates(dates)
    return dates
  }, [graphApi])

  const loadDate = useCallback(async (
    nextDate: string,
    preserveDemo = false,
  ) => {
    const requestId = ++loadRequestRef.current
    setDate(nextDate)
    setPageState('loading')
    setPageError(undefined)

    try {
      const [bundle, , previous] = await Promise.all([
        graphApi.loadSnapshot(nextDate),
        refreshSnapshotDates(),
        graphApi.loadLatestSnapshot(previousDate(nextDate)),
      ])

      if (requestId !== loadRequestRef.current) return

      setMergeBaseGraph(previous?.snapshot.graphJson ?? EMPTY_GRAPH)

      if (bundle) {
        hydrateSnapshot(bundle)
        return
      }

      if (preserveDemo) {
        setPageState('ready')
        return
      }

      setPayload(undefined)
      setBriefingRawText('')
      setBriefingTitle('Daily market intelligence briefing')
      setPreviewRawText(undefined)
      applyGraph(EMPTY_GRAPH, [])
      setDirty(false)
      setPageState('empty')
      setFeedback({
        kind: 'info',
        message: `No saved snapshot exists for ${formatDate(nextDate)}.`,
      })
    } catch (error) {
      if (requestId !== loadRequestRef.current) return
      setPageState('error')
      setPageError(toErrorMessage(error))
    }
  }, [applyGraph, graphApi, hydrateSnapshot, refreshSnapshotDates])

  useEffect(() => {
    void loadDate(initialDate, graphApi.mode === 'local')

    return () => {
      loadRequestRef.current += 1
    }
  }, [graphApi.mode, initialDate, loadDate])

  const resetFilters = useCallback(() => {
    setActiveTopics(new Set(availableTopics))
    setActiveNodeTypes(new Set(availableNodeTypes))
    setSearch('')
    setTimeWindow('today')
  }, [availableNodeTypes, availableTopics])

  const openBriefing = useCallback(() => {
    setBriefingError(undefined)
    setBriefingFlow(payload && previewRawText ? 'preview' : 'editing')
    setBriefingOpen(true)
  }, [payload, previewRawText])

  const closeBriefing = useCallback(() => {
    setBriefingOpen(false)
    setBriefingError(undefined)
  }, [])

  const handleExtract = useCallback(async (rawText: string, sources: string[]) => {
    setBriefingFlow('extracting')
    setBriefingError(undefined)

    try {
      await waitForPaint()
      const nextPayload = extractMockGraph(rawText, {
        briefingDate: date,
        title: getBriefingTitle(rawText),
        sources,
      })
      const previous = await graphApi.loadLatestSnapshot(previousDate(date))
      const baseGraph = previous?.snapshot.graphJson ?? mergeBaseGraph
      const nextGraph = buildGraph(nextPayload, baseGraph)

      setMergeBaseGraph(baseGraph)
      setPayload(nextPayload)
      setBriefingRawText(rawText)
      setBriefingTitle(nextPayload.title)
      setPreviewRawText(rawText)
      applyGraph(nextGraph, nextPayload.topThemes)
      setDirty(true)
      setPageState('ready')
      setPageError(undefined)
      setBriefingFlow('preview')
      setFeedback({
        kind: 'info',
        message: `Preview ready · ${nextGraph.nodes.length} nodes and ${nextGraph.edges.length} edges are not saved yet.`,
      })
    } catch (error) {
      setBriefingFlow('error')
      setBriefingError(toErrorMessage(error))
    }
  }, [applyGraph, date, graphApi, mergeBaseGraph])

  const handleSave = useCallback(async () => {
    if (!payload || !previewRawText) return

    setBriefingFlow('saving')
    setBriefingError(undefined)

    try {
      const saved = await graphApi.saveSnapshot({
        briefingDate: date,
        title: briefingTitle,
        rawText: previewRawText,
        sourceType: payload.sourceType,
        extractedGraph: payload,
        graph,
      })

      hydrateSnapshot(saved)
      await refreshSnapshotDates()
      setBriefingFlow('saved')
      setDirty(false)
      setFeedback({
        kind: 'success',
        message: graphApi.mode === 'supabase'
          ? `Saved ${formatDate(date)} to the staff Thought Web workspace.`
          : `Saved ${formatDate(date)} in this browser.`,
      })
    } catch (error) {
      setBriefingFlow('error')
      setBriefingError(toErrorMessage(error))
    }
  }, [
    briefingTitle,
    date,
    graph,
    graphApi,
    hydrateSnapshot,
    payload,
    previewRawText,
    refreshSnapshotDates,
  ])

  const graphIsFilterEmpty = graph.nodes.length > 0 && filteredNodes.length === 0
  const graphEmptyAction = pageState === 'empty' ? openBriefing : resetFilters
  const graphEmptyActionLabel = pageState === 'empty'
    ? 'Create this snapshot'
    : graphIsFilterEmpty ? 'Reset filters' : undefined
  const graphEmptyTitle = pageState === 'empty'
    ? `No snapshot for ${formatDate(date)}`
    : 'No nodes match these filters'
  const graphEmptyDescription = pageState === 'empty'
    ? 'Paste a daily briefing to extract, preview, and save a graph for this date.'
    : 'Restore a topic, node type, time window, or search query to repopulate the graph.'

  return (
    <main
      className={`thought-web-page ${isSidebarCollapsed ? 'has-collapsed-sidebar' : ''}`}
    >
      <FilterPanel
        activeNodeTypes={activeNodeTypes}
        activeTopics={activeTopics}
        availableNodeTypes={availableNodeTypes}
        availableTopics={availableTopics}
        activeFilterCount={activeFilterCount}
        date={date}
        hasActiveFilterChanges={hasActiveFilterChanges}
        isBusy={isBusy}
        isCollapsed={isSidebarCollapsed}
        nodeTypeCounts={nodeTypeCounts}
        search={search}
        snapshotDates={snapshotDates}
        timeWindow={timeWindow}
        topicCounts={topicCounts}
        totalNodeCount={graph.nodes.length}
        visibleNodeCount={filteredNodes.length}
        onCollapse={() => setSidebarCollapsed((value) => !value)}
        onDateChange={(nextDate) => void loadDate(nextDate)}
        onExtract={openBriefing}
        onNodeTypeToggle={(nodeType) => setActiveNodeTypes((current) => toggleSet(current, nodeType))}
        onResetFilters={resetFilters}
        onSearchChange={setSearch}
        onSnapshotSelect={(nextDate) => void loadDate(nextDate)}
        onTimeWindowChange={setTimeWindow}
        onTopicToggle={(topic) => setActiveTopics((current) => toggleSet(current, topic))}
      />

      <section className="tw-workspace">
        <header className="tw-page-header">
          <div className={`tw-page-feedback is-${feedback.kind}`} role="status">
            <span className="tw-status-dot" />
            <span>{feedback.message}</span>
            {isDirty ? <strong>Unsaved</strong> : null}
          </div>
          <label className="tw-date-control">
            <ThoughtWebIcon name="calendar" size={16} />
            <input
              aria-label="Current graph date"
              disabled={isBusy}
              type="date"
              value={date}
              onChange={(event) => void loadDate(event.target.value)}
            />
            <ThoughtWebIcon name="chevronDown" size={14} />
          </label>
        </header>

        {pageState === 'error' ? (
          <div className="tw-page-alert" role="alert">
            <div>
              <strong>Couldn&apos;t load this daily snapshot.</strong>
              <span>{pageError}</span>
            </div>
            <button
              className="tw-button tw-button--ghost"
              type="button"
              onClick={() => void loadDate(date)}
            >
              Try again
            </button>
          </div>
        ) : null}

        <TopThemesPanel
          newestNodes={newestNodes}
          topThemes={topThemes}
          totalEdges={graph.edges.length}
          totalNodes={graph.nodes.length}
          topicCount={new Set(filteredNodes.map((node) => node.topic)).size}
          updatedToday={visibleUpdatedToday}
          visibleEdges={filteredEdges.length}
          visibleNodes={filteredNodes.length}
        />

        <GraphView
          activeFilterCount={activeFilterCount}
          currentDate={date}
          edges={filteredEdges}
          emptyActionLabel={graphEmptyActionLabel}
          emptyDescription={graphEmptyDescription}
          emptyTitle={graphEmptyTitle}
          errorMessage={pageState === 'error' ? pageError : undefined}
          isLoading={pageState === 'loading'}
          nodes={filteredNodes}
          selectedNodeId={selectedNode?.id}
          totalEdges={graph.edges.length}
          totalNodes={graph.nodes.length}
          onEmptyAction={graphEmptyActionLabel ? graphEmptyAction : undefined}
          onNodeSelect={setSelectedNodeId}
          onRetry={() => void loadDate(date)}
        />
      </section>

      <NodeDetailPanel
        connectedNodes={connectedNodes}
        currentDate={date}
        evidence={selectedEvidence}
        evidenceLabel={briefingTitle || 'Daily briefing'}
        node={selectedNode}
        onNodeSelect={setSelectedNodeId}
      />

      <BriefingInput
        date={date}
        errorMessage={briefingError}
        flowState={briefingFlow}
        initialValue={briefingRawText || DEMO_BRIEFING}
        isOpen={isBriefingOpen}
        persistenceMode={graphApi.mode}
        preview={payload}
        previewRawText={previewRawText}
        onClose={closeBriefing}
        onExtract={(rawText, sources) => void handleExtract(rawText, sources)}
        onSave={() => void handleSave()}
      />
    </main>
  )
}

function toggleSet<T>(current: Set<T>, value: T): Set<T> {
  const next = new Set(current)

  if (next.has(value)) {
    next.delete(value)
  } else {
    next.add(value)
  }

  return next
}

function countBy<T, K extends string>(
  values: T[],
  getKey: (value: T) => K,
): Record<K, number> {
  return values.reduce((counts, value) => {
    const key = getKey(value)
    counts[key] = (counts[key] ?? 0) + 1
    return counts
  }, {} as Record<K, number>)
}

function getCutoffDate(date: string, timeWindow: TimeWindow): string | undefined {
  if (timeWindow === 'all') {
    return undefined
  }

  const parsed = new Date(`${date}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) {
    return undefined
  }

  const days = timeWindow === 'today' ? 0 : timeWindow === '7d' ? 6 : 29
  parsed.setDate(parsed.getDate() - days)

  return toLocalDateString(parsed)
}

function previousDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00`)
  parsed.setDate(parsed.getDate() - 1)
  return toLocalDateString(parsed)
}

function getLocalDateString(): string {
  return toLocalDateString(new Date())
}

function toLocalDateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function getBriefingTitle(rawText: string): string {
  const firstLine = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)

  return firstLine?.slice(0, 120) || 'Daily market intelligence briefing'
}

function findEvidenceSentence(rawText: string, node: GraphNode): string | undefined {
  if (!rawText.trim()) return undefined

  const terms = [
    node.label,
    node.ticker,
    node.assetSymbol,
    node.canonicalKey.split(':')[1]?.replaceAll('_', ' '),
  ]
    .filter((term): term is string => Boolean(term))
    .map((term) => term.toLowerCase())

  return rawText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .find((sentence) => (
      terms.some((term) => sentence.toLowerCase().includes(term))
    ))
    ?? rawText.trim().slice(0, 260)
}

function formatDate(value: string): string {
  const parsed = new Date(`${value}T12:00:00`)

  if (Number.isNaN(parsed.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed)
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 180)
  })
}
