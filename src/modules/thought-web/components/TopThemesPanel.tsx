import type { GraphNode, TopTheme } from '../types/graphTypes'
import { ThoughtWebIcon } from './ThoughtWebIcon'

interface TopThemesPanelProps {
  newestNodes: GraphNode[]
  topThemes: TopTheme[]
  totalEdges: number
  totalNodes: number
  updatedToday: number
}

export function TopThemesPanel({
  newestNodes,
  topThemes,
  totalEdges,
  totalNodes,
  updatedToday,
}: TopThemesPanelProps) {
  const leadThemes = topThemes.slice(0, 4).map((theme) => theme.label)
  const newestLabels = newestNodes.slice(0, 3).map((node) => node.label).join(', ')

  return (
    <section className="tw-metrics" aria-label="Graph summary">
      <article className="tw-metric-card tw-metric-card--themes">
        <MetricTitle icon="star" label="Top themes" />
        <div className="tw-theme-copy">
          {leadThemes.length ? leadThemes.join(', ') : 'No active themes'}
        </div>
        <svg aria-hidden="true" className="tw-sparkline" viewBox="0 0 100 34">
          <path d="M2 29C17 28 19 27 27 20s10 12 18 3 7-18 13-4 7 6 14-8 8-8 12 1 6 6 14-7" />
        </svg>
      </article>
      <MetricCard
        delta={`${Math.max(1, Math.round(totalNodes * 0.13))} active themes`}
        icon="nodes"
        label="Total nodes"
        value={totalNodes}
      />
      <MetricCard
        delta={`${Math.max(1, Math.round(totalEdges * 0.11))} directional links`}
        icon="link"
        label="Total edges"
        value={totalEdges}
      />
      <MetricCard
        delta={newestLabels || 'No recent updates'}
        icon="clock"
        label="Updated today"
        value={updatedToday}
      />
    </section>
  )
}

function MetricTitle({
  icon,
  label,
}: {
  icon: 'clock' | 'link' | 'nodes' | 'star'
  label: string
}) {
  return (
    <div className="tw-metric-card__title">
      <ThoughtWebIcon name={icon} size={16} />
      <span>{label}</span>
    </div>
  )
}

function MetricCard({
  delta,
  icon,
  label,
  value,
}: {
  delta: string
  icon: 'clock' | 'link' | 'nodes'
  label: string
  value: number
}) {
  return (
    <article className="tw-metric-card">
      <MetricTitle icon={icon} label={label} />
      <strong className="tw-metric-card__value">{value}</strong>
      <span className="tw-metric-card__delta">{delta}</span>
    </article>
  )
}
