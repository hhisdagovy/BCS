import type { GraphNodeType, GraphTopic } from '../types/graphTypes'
import { ThoughtWebIcon } from './ThoughtWebIcon'

export type TimeWindow = 'today' | '7d' | '30d' | 'all'

export interface FilterPanelProps {
  activeFilterCount: number
  activeNodeTypes: Set<GraphNodeType>
  activeTopics: Set<GraphTopic>
  availableNodeTypes: GraphNodeType[]
  availableTopics: GraphTopic[]
  date: string
  hasActiveFilterChanges: boolean
  isBusy: boolean
  isCollapsed: boolean
  nodeTypeCounts: Partial<Record<GraphNodeType, number>>
  search: string
  snapshotDates: string[]
  timeWindow: TimeWindow
  topicCounts: Partial<Record<GraphTopic, number>>
  totalNodeCount: number
  visibleNodeCount: number
  onCollapse: () => void
  onDateChange: (date: string) => void
  onExtract: () => void
  onNodeTypeToggle: (nodeType: GraphNodeType) => void
  onResetFilters: () => void
  onSearchChange: (search: string) => void
  onSnapshotSelect: (date: string) => void
  onTimeWindowChange: (window: TimeWindow) => void
  onTopicToggle: (topic: GraphTopic) => void
}

const topicLabels: Record<GraphTopic, string> = {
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

const nodeTypeLabels: Record<GraphNodeType, string> = {
  asset: 'Asset',
  company: 'Company',
  country: 'Country',
  concept: 'Concept',
  event: 'Event',
  sector: 'Sector',
  macro: 'Macro Theme',
  person: 'Person',
  team: 'Team',
  league: 'League',
  strategy: 'Strategy',
}

const timeWindows: Array<{ key: TimeWindow; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: 'all', label: 'All' },
]

const crestLogoUrl = new URL(
  '../../../../assets/images/Crest logo.png',
  import.meta.url,
).href

export function FilterPanel({
  activeFilterCount,
  activeNodeTypes,
  activeTopics,
  availableNodeTypes,
  availableTopics,
  date,
  hasActiveFilterChanges,
  isBusy,
  isCollapsed,
  nodeTypeCounts,
  search,
  snapshotDates,
  timeWindow,
  topicCounts,
  totalNodeCount,
  visibleNodeCount,
  onCollapse,
  onDateChange,
  onExtract,
  onNodeTypeToggle,
  onResetFilters,
  onSearchChange,
  onSnapshotSelect,
  onTimeWindowChange,
  onTopicToggle,
}: FilterPanelProps) {
  return (
    <aside className={`tw-sidebar ${isCollapsed ? 'is-collapsed' : ''}`}>
      <div className="tw-brand">
        <span className="tw-brand__mark">
          <img src={crestLogoUrl} alt="" width={28} height={28} />
        </span>
        <strong>Connections</strong>
      </div>

      <div className="tw-sidebar__body">
        {!isCollapsed && (
          <>
            <div className="tw-sidebar__heading">
              <span>
                <ThoughtWebIcon name="filter" size={16} />
                Filters
              </span>
              {hasActiveFilterChanges ? (
                <button type="button" onClick={onResetFilters}>Reset filters</button>
              ) : null}
            </div>
            <label className="tw-search">
              <ThoughtWebIcon name="search" size={15} />
              <input
                aria-label="Search nodes"
                placeholder="Search nodes..."
                type="search"
                value={search}
                disabled={isBusy}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </label>

            <div className="tw-filter-summary" aria-live="polite">
              <span>
                <strong>{visibleNodeCount}</strong> of {totalNodeCount} nodes visible
              </span>
              <span>
                {activeFilterCount
                  ? `${activeFilterCount} active ${activeFilterCount === 1 ? 'filter' : 'filters'}`
                  : 'All filters clear'}
              </span>
            </div>

            <label className="tw-field">
              <span>Date</span>
              <input
                aria-label="Snapshot date"
                type="date"
                value={date}
                disabled={isBusy}
                onChange={(event) => onDateChange(event.target.value)}
              />
            </label>

            <label className="tw-field tw-field--snapshot">
              <span>Saved</span>
              <select
                aria-label="Saved daily snapshots"
                disabled={isBusy || snapshotDates.length === 0}
                value={snapshotDates.includes(date) ? date : ''}
                onChange={(event) => {
                  if (event.target.value) onSnapshotSelect(event.target.value)
                }}
              >
                <option value="">
                  {snapshotDates.length ? 'Choose snapshot…' : 'No snapshots yet'}
                </option>
                {snapshotDates.map((snapshotDate) => (
                  <option key={snapshotDate} value={snapshotDate}>
                    {formatDate(snapshotDate)}
                  </option>
                ))}
              </select>
            </label>

            <FilterGroup title="Topic">
              {availableTopics.map((topic) => (
                <FilterToggle
                  color={`var(--tw-topic-${topic})`}
                  isActive={activeTopics.has(topic)}
                  key={topic}
                  label={topicLabels[topic]}
                  count={topicCounts[topic] ?? 0}
                  disabled={isBusy}
                  onClick={() => onTopicToggle(topic)}
                />
              ))}
            </FilterGroup>

            <FilterGroup title="Node type">
              {availableNodeTypes.map((nodeType) => (
                <FilterToggle
                  isActive={activeNodeTypes.has(nodeType)}
                  key={nodeType}
                  label={nodeTypeLabels[nodeType]}
                  count={nodeTypeCounts[nodeType] ?? 0}
                  disabled={isBusy}
                  onClick={() => onNodeTypeToggle(nodeType)}
                />
              ))}
            </FilterGroup>

            <FilterGroup title="Time window">
              <div className="tw-segmented">
                {timeWindows.map((window) => (
                  <button
                    className={timeWindow === window.key ? 'is-active' : ''}
                    disabled={isBusy}
                    key={window.key}
                    type="button"
                    onClick={() => onTimeWindowChange(window.key)}
                  >
                    {window.label}
                  </button>
                ))}
              </div>
            </FilterGroup>

            <button
              className="tw-button tw-button--gold tw-extract-button"
              disabled={isBusy}
              type="button"
              onClick={onExtract}
            >
              <ThoughtWebIcon name="network" size={18} />
              Extract graph
            </button>
          </>
        )}
      </div>

      <button
        aria-label={isCollapsed ? 'Open filters' : 'Collapse filters'}
        aria-expanded={!isCollapsed}
        className="tw-sidebar__collapse"
        type="button"
        onClick={onCollapse}
      >
        <ThoughtWebIcon name={isCollapsed ? 'expand' : 'collapse'} size={16} />
        {!isCollapsed && <span>Collapse</span>}
      </button>
    </aside>
  )
}

function FilterGroup({
  children,
  title,
}: {
  children: React.ReactNode
  title: string
}) {
  return (
    <section className="tw-filter-group">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function FilterToggle({
  color,
  count,
  disabled,
  isActive,
  label,
  onClick,
}: {
  color?: string
  count: number
  disabled: boolean
  isActive: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-pressed={isActive}
      className="tw-filter-toggle"
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      <span
        className="tw-filter-toggle__marker"
        style={{ background: color ?? 'transparent' }}
      />
      <span className="tw-filter-toggle__label">
        <span>{label}</span>
        <small>{count}</small>
      </span>
      <span className={`tw-filter-toggle__check ${isActive ? 'is-active' : ''}`}>
        {isActive ? '✓' : ''}
      </span>
    </button>
  )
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
