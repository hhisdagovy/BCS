import type {
  EdgeDirection,
  ExtractedEdge,
  ExtractedGraphPayload,
  ExtractedNode,
  GraphImportance,
  GraphNodeType,
  GraphSentiment,
  GraphStrength,
  GraphTopic,
  TimeHorizon,
  TopTheme,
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

export interface MockExtractionOptions {
  briefingDate?: string
  title?: string
  sourceType?: string
  sources?: string[]
}

interface MockNodeDefinition {
  canonicalKey: string
  label: string
  nodeType: GraphNodeType
  topic: GraphTopic
  sentiment: GraphSentiment
  importance: GraphImportance
  summary: string
  ticker?: string
  assetSymbol?: string
  patterns: RegExp[]
}

interface MockEdgeDefinition {
  source: string
  target: string
  relationshipType: string
  direction: EdgeDirection
  strength: GraphStrength
  confidence: number
  timeHorizon: TimeHorizon
  sentiment: GraphSentiment
  summary: string
  relatedStrategy?: string
  tradeDirection?: string
  patterns: RegExp[]
}

const MOCK_NODE_DEFINITIONS: MockNodeDefinition[] = [
  {
    canonicalKey: 'asset:spy',
    label: 'SPY',
    nodeType: 'asset',
    topic: 'markets',
    sentiment: 'mixed',
    importance: 5,
    summary: 'The S&P 500 ETF remains the broadest liquid expression of U.S. equity risk appetite.',
    ticker: 'SPY',
    assetSymbol: 'SPY',
    patterns: [/\$SPY\b/, /\bSPY\b/, /\bS&P(?:\s*500)?\b/i, /\bbroad market\b/i],
  },
  {
    canonicalKey: 'asset:qqq',
    label: 'QQQ',
    nodeType: 'asset',
    topic: 'markets',
    sentiment: 'bullish',
    importance: 5,
    summary: 'The Nasdaq 100 ETF is the primary market proxy for large-cap AI and technology leadership.',
    ticker: 'QQQ',
    assetSymbol: 'QQQ',
    patterns: [/\$QQQ\b/, /\bQQQ\b/, /\bNasdaq(?:\s*100)?\b/i, /\btech index\b/i],
  },
  {
    canonicalKey: 'asset:btc',
    label: 'Bitcoin',
    nodeType: 'asset',
    topic: 'crypto',
    sentiment: 'bullish',
    importance: 5,
    summary: 'Bitcoin is acting as a high-beta liquidity barometer shaped by ETF demand and risk appetite.',
    ticker: 'BTC',
    assetSymbol: 'BTC',
    patterns: [/\$BTC\b/, /\bBTC\b/, /\bBitcoin\b/i, /\bcrypto(?:currency)?\b/i],
  },
  {
    canonicalKey: 'asset:oil',
    label: 'Oil',
    nodeType: 'asset',
    topic: 'markets',
    sentiment: 'bullish',
    importance: 4,
    summary: 'Crude oil prices transmit geopolitical supply risk into inflation expectations and equity margins.',
    ticker: 'CL',
    assetSymbol: 'OIL',
    patterns: [/\bcrude(?:\s+oil)?\b/i, /\bWTI\b/, /\bBrent\b/i, /\boil\b/i],
  },
  {
    canonicalKey: 'asset:nvda',
    label: 'NVDA',
    nodeType: 'asset',
    topic: 'ai_tech',
    sentiment: 'bullish',
    importance: 5,
    summary: 'NVDA is the liquid market expression of demand for accelerated computing and AI infrastructure.',
    ticker: 'NVDA',
    assetSymbol: 'NVDA',
    patterns: [/\$NVDA\b/, /\bNVDA\b/, /\bNvidia shares?\b/i, /\bNvidia stock\b/i],
  },
  {
    canonicalKey: 'company:nvidia',
    label: 'NVIDIA',
    nodeType: 'company',
    topic: 'ai_tech',
    sentiment: 'positive',
    importance: 5,
    summary: 'NVIDIA anchors the AI compute supply chain and influences technology earnings expectations.',
    ticker: 'NVDA',
    patterns: [/\bNVIDIA\b/i, /\bBlackwell\b/i, /\bAI chips?\b/i, /\bGPU demand\b/i],
  },
  {
    canonicalKey: 'company:anthropic',
    label: 'Anthropic',
    nodeType: 'company',
    topic: 'startups',
    sentiment: 'positive',
    importance: 4,
    summary: 'Anthropic represents frontier-model competition and continued investor demand for AI startups.',
    patterns: [/\bAnthropic\b/i, /\bClaude\b/, /\bfrontier model\b/i],
  },
  {
    canonicalKey: 'country:iran',
    label: 'Iran',
    nodeType: 'country',
    topic: 'geopolitics',
    sentiment: 'negative',
    importance: 4,
    summary: 'Iran is a focal point for Middle East escalation risk and potential disruption to energy supply.',
    patterns: [/\bIran\b/i, /\bIranian\b/i, /\bTehran\b/i],
  },
  {
    canonicalKey: 'concept:risk_appetite',
    label: 'Risk Appetite',
    nodeType: 'concept',
    topic: 'markets',
    sentiment: 'mixed',
    importance: 5,
    summary: 'Cross-asset willingness to accept risk links equities, crypto, volatility, and macro expectations.',
    patterns: [
      /\brisk appetite\b/i,
      /\brisk[- ]on\b/i,
      /\brisk[- ]off\b/i,
      /\binvestor sentiment\b/i,
      /\bmarket sentiment\b/i,
    ],
  },
  {
    canonicalKey: 'concept:inflation_risk',
    label: 'Inflation Risk',
    nodeType: 'concept',
    topic: 'macro',
    sentiment: 'negative',
    importance: 4,
    summary: 'Renewed inflation pressure can delay easing expectations and compress valuation multiples.',
    patterns: [/\binflation(?:ary)?\b/i, /\bprice pressures?\b/i, /\bCPI\b/, /\bPCE\b/],
  },
  {
    canonicalKey: 'concept:etf_flows',
    label: 'ETF Flows',
    nodeType: 'concept',
    topic: 'crypto',
    sentiment: 'positive',
    importance: 4,
    summary: 'ETF creations and redemptions provide a visible institutional demand signal for Bitcoin.',
    patterns: [/\bETF flows?\b/i, /\bETF inflows?\b/i, /\bspot Bitcoin ETFs?\b/i, /\bfund flows?\b/i],
  },
  {
    canonicalKey: 'concept:ai_capex_cycle',
    label: 'AI Capex Cycle',
    nodeType: 'concept',
    topic: 'ai_tech',
    sentiment: 'positive',
    importance: 4,
    summary: 'Hyperscaler infrastructure spending sustains demand across chips, networking, and data centers.',
    patterns: [/\bAI capex\b/i, /\bcapital spending\b/i, /\bdata cent(?:er|re)\b/i, /\bhyperscaler\b/i],
  },
  {
    canonicalKey: 'concept:venture_funding',
    label: 'Venture Funding',
    nodeType: 'concept',
    topic: 'startups',
    sentiment: 'positive',
    importance: 3,
    summary: 'Private funding appetite shows where investors expect durable startup growth and strategic value.',
    patterns: [/\bventure(?: capital)?\b/i, /\bstartup funding\b/i, /\bfunding round\b/i, /\bSeries [A-F]\b/],
  },
  {
    canonicalKey: 'macro:middle_east_tension',
    label: 'Middle East Tension',
    nodeType: 'macro',
    topic: 'geopolitics',
    sentiment: 'negative',
    importance: 5,
    summary: 'Regional escalation raises the probability of supply disruption, safe-haven demand, and volatility.',
    patterns: [
      /\bMiddle East\b/i,
      /\bgeopolitical tensions?\b/i,
      /\bregional escalation\b/i,
      /\bStrait of Hormuz\b/i,
    ],
  },
  {
    canonicalKey: 'macro:rate_cut_expectations',
    label: 'Rate Cut Expectations',
    nodeType: 'macro',
    topic: 'macro',
    sentiment: 'positive',
    importance: 4,
    summary: 'Expected policy easing supports duration-sensitive assets when inflation remains contained.',
    patterns: [/\brate cuts?\b/i, /\bFed easing\b/i, /\blower rates?\b/i, /\bdovish\b/i],
  },
  {
    canonicalKey: 'strategy:vwap_mfi_momentum',
    label: 'VWAP + MFI Momentum',
    nodeType: 'strategy',
    topic: 'markets',
    sentiment: 'bullish',
    importance: 4,
    summary: 'The BCS momentum setup combines VWAP acceptance with improving money flow confirmation.',
    patterns: [/\bVWAP\b/, /\bMFI\b/, /\bmoney flow\b/i, /\bmomentum setup\b/i],
  },
  {
    canonicalKey: 'strategy:reversal_bounce',
    label: 'Reversal Bounce',
    nodeType: 'strategy',
    topic: 'markets',
    sentiment: 'bullish',
    importance: 3,
    summary: 'The reversal setup looks for exhaustion, support confirmation, and a reclaim after an orderly pullback.',
    patterns: [/\breversal bounce\b/i, /\bbounce setup\b/i, /\breclaim\b/i, /\borderly pullback\b/i],
  },
  {
    canonicalKey: 'league:nba',
    label: 'NBA',
    nodeType: 'league',
    topic: 'sports',
    sentiment: 'neutral',
    importance: 3,
    summary: 'NBA attention cycles can connect media demand, sponsorship value, and consumer sentiment.',
    patterns: [/\bNBA\b/, /\bbasketball\b/i, /\bplayoffs?\b/i, /\bFinals\b/],
  },
  {
    canonicalKey: 'team:new_york_knicks',
    label: 'New York Knicks',
    nodeType: 'team',
    topic: 'sports',
    sentiment: 'positive',
    importance: 3,
    summary: 'The Knicks provide a concrete sports node for tracking attention and regional media momentum.',
    patterns: [/\bKnicks\b/i, /\bNew York basketball\b/i],
  },
]

const MOCK_EDGE_DEFINITIONS: MockEdgeDefinition[] = [
  {
    source: 'company:nvidia',
    target: 'asset:qqq',
    relationshipType: 'supports',
    direction: 'directed',
    strength: 5,
    confidence: 0.92,
    timeHorizon: 'medium_term',
    sentiment: 'bullish',
    summary: 'NVIDIA earnings and AI leadership support the largest technology weights inside QQQ.',
    patterns: [/\bNVIDIA\b/i, /\bNVDA\b/, /\bAI chips?\b/i, /\bQQQ\b/],
  },
  {
    source: 'company:nvidia',
    target: 'asset:nvda',
    relationshipType: 'drives',
    direction: 'directed',
    strength: 5,
    confidence: 0.98,
    timeHorizon: 'immediate',
    sentiment: 'bullish',
    summary: 'Company execution, guidance, and demand expectations directly drive NVDA shares.',
    patterns: [/\bNVIDIA\b/i, /\bNVDA\b/, /\bBlackwell\b/i],
  },
  {
    source: 'company:nvidia',
    target: 'concept:ai_capex_cycle',
    relationshipType: 'reinforces',
    direction: 'directed',
    strength: 4,
    confidence: 0.86,
    timeHorizon: 'medium_term',
    sentiment: 'positive',
    summary: 'Accelerator demand reinforces expectations for sustained AI infrastructure investment.',
    patterns: [/\bAI capex\b/i, /\bGPU demand\b/i, /\bhyperscaler\b/i],
  },
  {
    source: 'concept:ai_capex_cycle',
    target: 'asset:qqq',
    relationshipType: 'supports',
    direction: 'directed',
    strength: 4,
    confidence: 0.83,
    timeHorizon: 'medium_term',
    sentiment: 'bullish',
    summary: 'Durable AI infrastructure spending supports technology revenue expectations and QQQ leadership.',
    patterns: [/\bAI capex\b/i, /\bcapital spending\b/i, /\bdata cent(?:er|re)\b/i],
  },
  {
    source: 'company:anthropic',
    target: 'concept:venture_funding',
    relationshipType: 'attracts',
    direction: 'directed',
    strength: 4,
    confidence: 0.84,
    timeHorizon: 'medium_term',
    sentiment: 'positive',
    summary: 'Frontier-model competition continues to attract large strategic and venture commitments.',
    patterns: [/\bAnthropic\b/i, /\bClaude\b/, /\bfunding round\b/i, /\bventure\b/i],
  },
  {
    source: 'company:anthropic',
    target: 'concept:risk_appetite',
    relationshipType: 'boosts',
    direction: 'directed',
    strength: 3,
    confidence: 0.72,
    timeHorizon: 'short_term',
    sentiment: 'positive',
    summary: 'Strong AI adoption and funding headlines can improve sentiment toward high-growth assets.',
    patterns: [/\bAnthropic\b/i, /\bfrontier model\b/i, /\bAI startup\b/i],
  },
  {
    source: 'country:iran',
    target: 'asset:oil',
    relationshipType: 'increases_risk_for',
    direction: 'directed',
    strength: 5,
    confidence: 0.91,
    timeHorizon: 'immediate',
    sentiment: 'negative',
    summary: 'Escalation involving Iran raises the risk premium embedded in crude oil.',
    patterns: [/\bIran\b/i, /\bTehran\b/i, /\bStrait of Hormuz\b/i],
  },
  {
    source: 'country:iran',
    target: 'macro:middle_east_tension',
    relationshipType: 'intensifies',
    direction: 'directed',
    strength: 5,
    confidence: 0.9,
    timeHorizon: 'immediate',
    sentiment: 'negative',
    summary: 'Iran-related developments can intensify broader regional geopolitical tension.',
    patterns: [/\bIran\b/i, /\bregional escalation\b/i, /\bMiddle East\b/i],
  },
  {
    source: 'asset:oil',
    target: 'asset:spy',
    relationshipType: 'pressures',
    direction: 'directed',
    strength: 4,
    confidence: 0.79,
    timeHorizon: 'short_term',
    sentiment: 'bearish',
    summary: 'Rising oil prices can pressure SPY through inflation expectations and weaker corporate margins.',
    patterns: [/\boil prices?\b/i, /\bcrude\b/i, /\benergy costs?\b/i, /\bSPY\b/],
  },
  {
    source: 'asset:oil',
    target: 'concept:inflation_risk',
    relationshipType: 'elevates',
    direction: 'directed',
    strength: 4,
    confidence: 0.87,
    timeHorizon: 'short_term',
    sentiment: 'negative',
    summary: 'Higher energy costs elevate headline inflation risk and complicate the policy path.',
    patterns: [/\boil prices?\b/i, /\benergy costs?\b/i, /\binflation\b/i],
  },
  {
    source: 'concept:etf_flows',
    target: 'asset:btc',
    relationshipType: 'supports',
    direction: 'directed',
    strength: 5,
    confidence: 0.93,
    timeHorizon: 'short_term',
    sentiment: 'bullish',
    summary: 'Positive spot ETF flows create direct incremental demand for Bitcoin.',
    patterns: [/\bETF flows?\b/i, /\bETF inflows?\b/i, /\bspot Bitcoin ETFs?\b/i],
  },
  {
    source: 'macro:middle_east_tension',
    target: 'concept:inflation_risk',
    relationshipType: 'increases_risk_for',
    direction: 'directed',
    strength: 4,
    confidence: 0.85,
    timeHorizon: 'short_term',
    sentiment: 'negative',
    summary: 'Middle East tension increases inflation risk through energy, freight, and supply-chain channels.',
    patterns: [/\bMiddle East\b/i, /\bgeopolitical tensions?\b/i, /\bsupply disruption\b/i],
  },
  {
    source: 'concept:inflation_risk',
    target: 'macro:rate_cut_expectations',
    relationshipType: 'delays',
    direction: 'directed',
    strength: 4,
    confidence: 0.88,
    timeHorizon: 'medium_term',
    sentiment: 'negative',
    summary: 'Sticky inflation can delay the timing and magnitude of expected policy easing.',
    patterns: [/\binflation\b/i, /\brate cuts?\b/i, /\bFed easing\b/i],
  },
  {
    source: 'macro:rate_cut_expectations',
    target: 'asset:qqq',
    relationshipType: 'supports',
    direction: 'directed',
    strength: 4,
    confidence: 0.82,
    timeHorizon: 'medium_term',
    sentiment: 'bullish',
    summary: 'Lower expected rates support the long-duration growth exposure concentrated in QQQ.',
    patterns: [/\brate cuts?\b/i, /\blower rates?\b/i, /\bdovish\b/i, /\bQQQ\b/],
  },
  {
    source: 'concept:risk_appetite',
    target: 'asset:btc',
    relationshipType: 'supports',
    direction: 'directed',
    strength: 4,
    confidence: 0.8,
    timeHorizon: 'short_term',
    sentiment: 'bullish',
    summary: 'Improving risk appetite tends to support Bitcoin and other high-beta liquidity assets.',
    patterns: [/\brisk appetite\b/i, /\brisk[- ]on\b/i, /\bBitcoin\b/i, /\bBTC\b/],
  },
  {
    source: 'concept:risk_appetite',
    target: 'asset:spy',
    relationshipType: 'supports',
    direction: 'directed',
    strength: 4,
    confidence: 0.84,
    timeHorizon: 'short_term',
    sentiment: 'bullish',
    summary: 'Broader risk appetite supports participation and multiple expansion in SPY.',
    patterns: [/\brisk appetite\b/i, /\brisk[- ]on\b/i, /\bSPY\b/, /\bS&P\b/i],
  },
  {
    source: 'strategy:vwap_mfi_momentum',
    target: 'asset:spy',
    relationshipType: 'signals',
    direction: 'directed',
    strength: 4,
    confidence: 0.78,
    timeHorizon: 'immediate',
    sentiment: 'bullish',
    summary: 'VWAP acceptance and improving money flow signal near-term SPY momentum.',
    relatedStrategy: 'vwap_mfi_momentum',
    tradeDirection: 'long',
    patterns: [/\bVWAP\b/, /\bMFI\b/, /\bmoney flow\b/i, /\bmomentum setup\b/i],
  },
  {
    source: 'strategy:reversal_bounce',
    target: 'asset:qqq',
    relationshipType: 'signals',
    direction: 'directed',
    strength: 3,
    confidence: 0.7,
    timeHorizon: 'immediate',
    sentiment: 'bullish',
    summary: 'Support confirmation and a reclaim signal a possible QQQ reversal bounce.',
    relatedStrategy: 'reversal_bounce',
    tradeDirection: 'long',
    patterns: [/\breversal bounce\b/i, /\bbounce setup\b/i, /\breclaim\b/i, /\borderly pullback\b/i],
  },
  {
    source: 'league:nba',
    target: 'team:new_york_knicks',
    relationshipType: 'drives_attention_for',
    direction: 'directed',
    strength: 3,
    confidence: 0.76,
    timeHorizon: 'short_term',
    sentiment: 'positive',
    summary: 'Playoff and Finals attention increases the media value around prominent teams such as the Knicks.',
    patterns: [/\bNBA\b/, /\bplayoffs?\b/i, /\bFinals\b/, /\bKnicks\b/i],
  },
]

const FALLBACK_NODE_KEYS = [
  'asset:spy',
  'asset:qqq',
  'asset:btc',
  'asset:oil',
  'company:nvidia',
  'concept:risk_appetite',
  'concept:inflation_risk',
  'concept:etf_flows',
  'macro:middle_east_tension',
] as const

const FALLBACK_EDGE_KEYS = new Set([
  'company:nvidia|supports|asset:qqq',
  'asset:oil|pressures|asset:spy',
  'concept:etf_flows|supports|asset:btc',
  'macro:middle_east_tension|increases_risk_for|concept:inflation_risk',
  'concept:risk_appetite|supports|asset:spy',
])

const TOPIC_LABELS: Record<GraphTopic, string> = {
  markets: 'Market Risk',
  ai_tech: 'AI & Technology',
  crypto: 'Digital Assets',
  geopolitics: 'Geopolitical Risk',
  business: 'Business',
  startups: 'Startup Capital',
  sports: 'Sports Attention',
  macro: 'Macro Policy',
  other: 'Other Signals',
}

const TOPIC_SUMMARIES: Record<GraphTopic, string> = {
  markets: 'Equity leadership, cross-asset risk appetite, and tactical market setups.',
  ai_tech: 'AI infrastructure demand, semiconductor leadership, and technology earnings.',
  crypto: 'Bitcoin demand, institutional flows, and liquidity-sensitive risk appetite.',
  geopolitics: 'Regional escalation, supply disruption, and geopolitical volatility.',
  business: 'Company execution and corporate developments shaping the graph.',
  startups: 'Private funding, frontier AI competition, and startup investor appetite.',
  sports: 'League and team attention cycles with media and consumer relevance.',
  macro: 'Inflation pressure, monetary policy expectations, and economic transmission.',
  other: 'Relevant briefing concepts outside the primary topic taxonomy.',
}

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text))
}

function normalizeDate(value?: string): string {
  const candidate = value?.trim()

  if (candidate && /^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    const [year, month, day] = candidate.split('-').map(Number)
    const parsed = new Date(Date.UTC(year, month - 1, day))

    if (
      parsed.getUTCFullYear() === year
      && parsed.getUTCMonth() === month - 1
      && parsed.getUTCDate() === day
    ) {
      return candidate
    }
  }

  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function deriveTitle(rawText: string, explicitTitle?: string): string {
  const suppliedTitle = explicitTitle?.trim()

  if (suppliedTitle) {
    return suppliedTitle.slice(0, 240)
  }

  const firstLine = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/^#+\s*/, '').trim())
    .find(Boolean)

  if (!firstLine || firstLine.length > 96) {
    return 'Daily market intelligence briefing'
  }

  return firstLine.replace(/[.:;,\s]+$/, '').slice(0, 240)
}

function splitSentences(rawText: string): string[] {
  return rawText
    .replace(/\r/g, '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

function evidenceFor(
  sentences: string[],
  patterns: RegExp[],
  fallbackText: string,
): string {
  const matchedSentence = sentences.find((sentence) => matchesAny(sentence, patterns))
  const evidence = matchedSentence ?? fallbackText.replace(/\s+/g, ' ').trim()

  if (evidence.length <= 280) {
    return evidence
  }

  return `${evidence.slice(0, 277).trimEnd()}...`
}

function buildNode(
  definition: MockNodeDefinition,
  mentionText: string,
  sourceSystem: string,
): ExtractedNode {
  const nodeType = normalizeNodeType(definition.nodeType)

  return {
    canonicalKey: normalizeCanonicalKey(definition.canonicalKey, nodeType),
    label: definition.label.trim(),
    nodeType,
    topic: normalizeTopic(definition.topic),
    sentiment: normalizeSentiment(definition.sentiment),
    importance: normalizeImportance(definition.importance),
    summary: definition.summary.trim(),
    ...(definition.ticker ? { ticker: definition.ticker.trim().toUpperCase() } : {}),
    ...(definition.assetSymbol
      ? { assetSymbol: definition.assetSymbol.trim().toUpperCase() }
      : {}),
    sourceSystem,
    mentionText,
  }
}

function buildEdge(
  definition: MockEdgeDefinition,
  evidenceText: string,
): ExtractedEdge {
  return {
    source: normalizeCanonicalKey(definition.source),
    target: normalizeCanonicalKey(definition.target),
    relationshipType: normalizeRelationship(definition.relationshipType),
    direction: normalizeEdgeDirection(definition.direction),
    strength: normalizeStrength(definition.strength),
    confidence: normalizeConfidence(definition.confidence),
    timeHorizon: normalizeTimeHorizon(definition.timeHorizon),
    sentiment: normalizeSentiment(definition.sentiment),
    summary: definition.summary.trim(),
    ...(definition.relatedStrategy
      ? { relatedStrategy: normalizeCanonicalKey(definition.relatedStrategy, 'strategy') }
      : {}),
    ...(definition.tradeDirection
      ? { tradeDirection: definition.tradeDirection.trim().toLowerCase() }
      : {}),
    evidenceText,
  }
}

function buildTopThemes(nodes: ExtractedNode[], edges: ExtractedEdge[]): TopTheme[] {
  const edgeCounts = new Map<GraphTopic, number>()
  const nodeTopics = new Map(nodes.map((node) => [node.canonicalKey, node.topic]))

  edges.forEach((edge) => {
    const sourceTopic = nodeTopics.get(edge.source)
    const targetTopic = nodeTopics.get(edge.target)

    if (sourceTopic) {
      edgeCounts.set(sourceTopic, (edgeCounts.get(sourceTopic) ?? 0) + 1)
    }

    if (targetTopic && targetTopic !== sourceTopic) {
      edgeCounts.set(targetTopic, (edgeCounts.get(targetTopic) ?? 0) + 1)
    }
  })

  const grouped = new Map<GraphTopic, ExtractedNode[]>()
  nodes.forEach((node) => {
    const topicNodes = grouped.get(node.topic) ?? []
    topicNodes.push(node)
    grouped.set(node.topic, topicNodes)
  })

  const ranked = [...grouped.entries()]
    .map(([topic, topicNodes]) => {
      const importanceTotal = topicNodes.reduce((sum, node) => sum + node.importance, 0)
      const rawScore = importanceTotal * 10 + (edgeCounts.get(topic) ?? 0) * 4

      return { topic, topicNodes, rawScore }
    })
    .sort((left, right) => right.rawScore - left.rawScore || left.topic.localeCompare(right.topic))

  const highestScore = ranked[0]?.rawScore ?? 1

  return ranked.slice(0, 4).map(({ topic, topicNodes, rawScore }) => ({
    key: `theme:${topic}`,
    label: TOPIC_LABELS[topic],
    topic,
    score: Math.max(1, Math.round((rawScore / highestScore) * 100)),
    summary: TOPIC_SUMMARIES[topic],
    nodeKeys: topicNodes
      .slice()
      .sort((left, right) => right.importance - left.importance)
      .map((node) => node.canonicalKey),
  }))
}

function edgeKey(definition: MockEdgeDefinition): string {
  return `${definition.source}|${definition.relationshipType}|${definition.target}`
}

export function extractMockGraph(
  rawText: string,
  options: MockExtractionOptions = {},
): ExtractedGraphPayload {
  const trimmedText = rawText.trim()

  if (!trimmedText) {
    throw new Error('Paste a daily briefing before extracting the thought web.')
  }

  const sentences = splitSentences(trimmedText)
  const fallbackEvidence = sentences[0] ?? trimmedText
  const directlyMatchedNodeKeys = new Set(
    MOCK_NODE_DEFINITIONS
      .filter((definition) => matchesAny(trimmedText, definition.patterns))
      .map((definition) => definition.canonicalKey),
  )

  const selectedEdgeDefinitions = MOCK_EDGE_DEFINITIONS.filter((definition) => {
    const bothEndpointsMentioned = directlyMatchedNodeKeys.has(definition.source)
      && directlyMatchedNodeKeys.has(definition.target)

    return bothEndpointsMentioned || matchesAny(trimmedText, definition.patterns)
  })

  if (directlyMatchedNodeKeys.size < 2 && selectedEdgeDefinitions.length < 2) {
    FALLBACK_NODE_KEYS.forEach((canonicalKey) => directlyMatchedNodeKeys.add(canonicalKey))
    MOCK_EDGE_DEFINITIONS.forEach((definition) => {
      if (
        FALLBACK_EDGE_KEYS.has(edgeKey(definition))
        && !selectedEdgeDefinitions.includes(definition)
      ) {
        selectedEdgeDefinitions.push(definition)
      }
    })
  }

  const selectedNodeKeys = new Set(directlyMatchedNodeKeys)
  selectedEdgeDefinitions.forEach((definition) => {
    selectedNodeKeys.add(definition.source)
    selectedNodeKeys.add(definition.target)
  })

  const resolvedSources = (options.sources ?? []).filter(Boolean)
  const sourceSystem = resolvedSources.length > 0
    ? resolvedSources.join(', ')
    : 'Morning Brief'

  const nodes = MOCK_NODE_DEFINITIONS
    .filter((definition) => selectedNodeKeys.has(definition.canonicalKey))
    .map((definition) => buildNode(
      definition,
      evidenceFor(sentences, definition.patterns, fallbackEvidence),
      sourceSystem,
    ))

  const nodeKeySet = new Set(nodes.map((node) => node.canonicalKey))
  const edges = selectedEdgeDefinitions
    .map((definition) => buildEdge(
      definition,
      evidenceFor(sentences, definition.patterns, fallbackEvidence),
    ))
    .filter((edge) => nodeKeySet.has(edge.source) && nodeKeySet.has(edge.target))

  return {
    briefingDate: normalizeDate(options.briefingDate),
    title: deriveTitle(trimmedText, options.title),
    sourceType: options.sourceType?.trim() || 'rule_extraction',
    sources: resolvedSources,
    nodes,
    edges,
    topThemes: buildTopThemes(nodes, edges),
  }
}

export const mockExtractBriefing = extractMockGraph
