import {
  CANONICAL_PREFIXES,
  EDGE_DIRECTIONS,
  GRAPH_SENTIMENTS,
  GRAPH_TOPICS,
  TIME_HORIZONS,
  type CanonicalPrefix,
  type EdgeDirection,
  type GraphImportance,
  type GraphNodeType,
  type GraphSentiment,
  type GraphStrength,
  type GraphTopic,
  type TimeHorizon,
} from '../types/graphTypes'

const canonicalPrefixSet = new Set<string>(CANONICAL_PREFIXES)
const topicSet = new Set<string>(GRAPH_TOPICS)
const sentimentSet = new Set<string>(GRAPH_SENTIMENTS)
const timeHorizonSet = new Set<string>(TIME_HORIZONS)
const edgeDirectionSet = new Set<string>(EDGE_DIRECTIONS)

const topicAliases: Record<string, GraphTopic> = {
  ai: 'ai_tech',
  artificial_intelligence: 'ai_tech',
  ai_and_tech: 'ai_tech',
  tech: 'ai_tech',
  technology: 'ai_tech',
  bitcoin: 'crypto',
  btc: 'crypto',
  cryptocurrency: 'crypto',
  cryptocurrencies: 'crypto',
  digital_assets: 'crypto',
  equity: 'markets',
  equities: 'markets',
  finance: 'markets',
  market: 'markets',
  stocks: 'markets',
  geopolitical: 'geopolitics',
  world_affairs: 'geopolitics',
  company: 'business',
  companies: 'business',
  corporate: 'business',
  startup: 'startups',
  venture_capital: 'startups',
  athletics: 'sports',
  sport: 'sports',
  economy: 'macro',
  economics: 'macro',
  macroeconomics: 'macro',
}

const nodeTypeAliases: Record<string, GraphNodeType> = {
  stock: 'asset',
  ticker: 'asset',
  etf: 'asset',
  index: 'asset',
  commodity: 'asset',
  currency: 'asset',
  cryptocurrency: 'asset',
  crypto: 'asset',
  organization: 'company',
  organisation: 'company',
  corporation: 'company',
  business: 'company',
  startup: 'company',
  nation: 'country',
  government: 'country',
  idea: 'concept',
  theme: 'concept',
  indicator: 'concept',
  incident: 'event',
  catalyst: 'event',
  industry: 'sector',
  vertical: 'sector',
  macro_theme: 'macro',
  macroeconomic: 'macro',
  executive: 'person',
  founder: 'person',
  athlete: 'person',
  sports_team: 'team',
  club: 'team',
  sports_league: 'league',
  algo: 'strategy',
  algorithm: 'strategy',
  trading_strategy: 'strategy',
}

const relationshipAliases: Record<string, string> = {
  support: 'supports',
  boost: 'boosts',
  pressure: 'pressures',
  increase_risk: 'increases_risk_for',
  increases_risk: 'increases_risk_for',
  risk_for: 'increases_risk_for',
  signal: 'signals',
  correlate: 'correlates_with',
  correlates: 'correlates_with',
  correlation: 'correlates_with',
  drive: 'drives',
  impact: 'impacts',
  influence: 'influences',
  enable: 'enables',
  hedge: 'hedges',
  hedge_for: 'hedges',
  related: 'related_to',
  relation: 'related_to',
}

const sentimentAliases: Record<string, GraphSentiment> = {
  bull: 'bullish',
  bullishly: 'bullish',
  up: 'bullish',
  upside: 'bullish',
  bear: 'bearish',
  bearishly: 'bearish',
  down: 'bearish',
  downside: 'bearish',
  favorable: 'positive',
  favourable: 'positive',
  optimistic: 'positive',
  unfavourable: 'negative',
  unfavorable: 'negative',
  pessimistic: 'negative',
  flat: 'neutral',
  unchanged: 'neutral',
  uncertain: 'mixed',
}

const timeHorizonAliases: Record<string, TimeHorizon> = {
  now: 'immediate',
  today: 'immediate',
  intraday: 'immediate',
  near_term: 'short_term',
  nearterm: 'short_term',
  short: 'short_term',
  days: 'short_term',
  weeks: 'short_term',
  medium: 'medium_term',
  intermediate: 'medium_term',
  months: 'medium_term',
  long: 'long_term',
  structural: 'long_term',
  secular: 'long_term',
  years: 'long_term',
  n_a: 'unknown',
  na: 'unknown',
  none: 'unknown',
  unspecified: 'unknown',
}

const edgeDirectionAliases: Record<string, EdgeDirection> = {
  one_way: 'directed',
  forward: 'directed',
  two_way: 'bidirectional',
  mutual: 'bidirectional',
  both: 'bidirectional',
  non_directional: 'undirected',
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function removeDiacritics(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
}

function toSnakeToken(value: unknown): string {
  return removeDiacritics(toText(value))
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[-/\s]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)

  if (!Number.isFinite(parsed)) {
    return fallback
  }

  return Math.min(max, Math.max(min, Math.round(parsed)))
}

export function isCanonicalPrefix(value: unknown): value is CanonicalPrefix {
  return canonicalPrefixSet.has(toText(value).toLowerCase())
}

export function normalizeCanonicalKey(
  value: unknown,
  fallbackPrefix: CanonicalPrefix = 'concept',
): string {
  const rawValue = removeDiacritics(toText(value)).toLowerCase()
  const separatorIndex = rawValue.indexOf(':')
  const prefixCandidate = separatorIndex >= 0
    ? rawValue.slice(0, separatorIndex).trim()
    : ''
  const hasKnownPrefix = isCanonicalPrefix(prefixCandidate)
  const prefix = hasKnownPrefix ? prefixCandidate : fallbackPrefix
  const rawBody = hasKnownPrefix
    ? rawValue.slice(separatorIndex + 1)
    : rawValue.replace(/:/g, ' ')
  const body = toSnakeToken(rawBody) || 'unknown'

  return `${prefix}:${body}`
}

export function normalizeTopic(value: unknown): GraphTopic {
  const token = toSnakeToken(value)

  if (topicSet.has(token)) {
    return token as GraphTopic
  }

  return topicAliases[token] ?? 'other'
}

export function normalizeNodeType(value: unknown): GraphNodeType {
  const token = toSnakeToken(value)

  if (canonicalPrefixSet.has(token)) {
    return token as GraphNodeType
  }

  return nodeTypeAliases[token] ?? 'concept'
}

export function normalizeRelationship(value: unknown): string {
  const token = toSnakeToken(value)
  const normalized = relationshipAliases[token] ?? (token || 'related_to')

  return /^[a-z]/.test(normalized) ? normalized : `related_${normalized}`
}

export function normalizeSentiment(value: unknown): GraphSentiment {
  const token = toSnakeToken(value)

  if (sentimentSet.has(token)) {
    return token as GraphSentiment
  }

  return sentimentAliases[token] ?? 'neutral'
}

export function normalizeTimeHorizon(value: unknown): TimeHorizon {
  const token = toSnakeToken(value)

  if (timeHorizonSet.has(token)) {
    return token as TimeHorizon
  }

  return timeHorizonAliases[token] ?? 'unknown'
}

export function normalizeEdgeDirection(value: unknown): EdgeDirection {
  const token = toSnakeToken(value)

  if (edgeDirectionSet.has(token)) {
    return token as EdgeDirection
  }

  return edgeDirectionAliases[token] ?? 'directed'
}

export function normalizeImportance(
  value: unknown,
  fallback: GraphImportance = 3,
): GraphImportance {
  return clampInteger(value, fallback, 1, 5) as GraphImportance
}

export function normalizeStrength(
  value: unknown,
  fallback: GraphStrength = 1,
): GraphStrength {
  return clampInteger(value, fallback, 1, 5) as GraphStrength
}

export function normalizeConfidence(value: unknown, fallback = 0.5): number {
  const parsed = typeof value === 'number' ? value : Number(value)

  if (!Number.isFinite(parsed)) {
    return Math.min(1, Math.max(0, fallback))
  }

  return Math.min(1, Math.max(0, parsed))
}
