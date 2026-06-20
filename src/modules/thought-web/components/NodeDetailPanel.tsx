import type { GraphEdge, GraphNode } from '../types/graphTypes'

export interface ConnectedNodeDetail {
  edge: GraphEdge
  node: GraphNode
  relationship: string
}

interface NodeDetailPanelProps {
  connectedNodes: ConnectedNodeDetail[]
  currentDate: string
  evidence?: string
  evidenceLabel?: string
  node?: GraphNode
  onNodeSelect: (nodeId: string) => void
}

export function NodeDetailPanel({
  connectedNodes,
  currentDate,
  evidence,
  evidenceLabel = 'Daily briefing',
  node,
  onNodeSelect,
}: NodeDetailPanelProps) {
  if (!node) {
    return (
      <aside className="tw-detail-panel tw-detail-panel--empty">
        <span className="tw-kicker">Node details</span>
        <strong>Select a node</strong>
        <p>Click any graph entity to inspect its context and relationships.</p>
      </aside>
    )
  }

  const isUpdatedOnCurrentDate = node.lastSeen === currentDate

  return (
    <aside className="tw-detail-panel">
      <header className="tw-detail-panel__header">
        <span className="tw-kicker">Node details</span>
        <div className="tw-node-heading">
          <span className="tw-node-heading__symbol" data-topic={node.topic}>
            {node.ticker ?? node.label.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <h2>{node.label}</h2>
            <span className="tw-updated-badge">
              {isUpdatedOnCurrentDate ? 'Updated this snapshot' : `Last seen ${formatDate(node.lastSeen)}`}
            </span>
          </div>
        </div>
      </header>

      <dl className="tw-node-facts">
        <Fact label="Topic" value={node.topic.replaceAll('_', ' ')} />
        <Fact label="Type" value={node.nodeType.replaceAll('_', ' ')} />
        <Fact
          className={`is-${node.sentiment}`}
          label="Sentiment"
          value={node.sentiment}
        />
        <div>
          <dt>Importance</dt>
          <dd aria-label={`${node.importance} out of 5`}>
            <span className="tw-stars">
              {'★'.repeat(node.importance)}
              <i>{'★'.repeat(5 - node.importance)}</i>
            </span>
          </dd>
        </div>
        <Fact label="First seen" value={formatDate(node.firstSeen)} />
        <Fact label="Last seen" value={formatDate(node.lastSeen)} />
        <Fact label="Mention count" value={String(node.mentionCount)} />
      </dl>

      <DetailSection title="Summary">
        <p>{node.summary || 'No summary has been recorded for this node.'}</p>
      </DetailSection>

      <DetailSection title={`Connected nodes (${connectedNodes.length})`}>
        <div className="tw-connected-list">
          {connectedNodes.length ? connectedNodes.slice(0, 8).map((connection) => (
            <button
              key={`${connection.edge.id}-${connection.node.id}`}
              type="button"
              onClick={() => onNodeSelect(connection.node.id)}
            >
              <span
                className="tw-connected-list__dot"
                style={{ background: `var(--tw-topic-${connection.node.topic})` }}
              />
              <span>{connection.node.label}</span>
              <small>{connection.relationship.replaceAll('_', ' ')}</small>
            </button>
          )) : (
            <p className="tw-muted-copy">No visible connections.</p>
          )}
        </div>
      </DetailSection>

      <DetailSection title="Evidence">
        <div className="tw-evidence-card">
          <strong>{evidenceLabel}</strong>
          <p>{evidence || 'Evidence will appear with the selected daily snapshot.'}</p>
          <span>{formatDate(currentDate)}</span>
        </div>
      </DetailSection>

      {(node.ticker || node.assetSymbol || node.sourceSystem) && (
        <DetailSection title="BCS fields">
          <div className="tw-bcs-fields">
            {node.ticker && <Fact label="Ticker" value={node.ticker} />}
            {node.assetSymbol && <Fact label="Asset" value={node.assetSymbol} />}
            {node.sourceSystem && (
              <div>
                <dt>Sources</dt>
                <dd className="tw-source-chips">
                  {node.sourceSystem.split(',').map((s) => s.trim()).filter(Boolean).map((src) => (
                    <span key={src} className="tw-source-chip">{src}</span>
                  ))}
                </dd>
              </div>
            )}
          </div>
        </DetailSection>
      )}
    </aside>
  )
}

function DetailSection({
  children,
  title,
}: {
  children: React.ReactNode
  title: string
}) {
  return (
    <section className="tw-detail-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function Fact({
  className,
  label,
  value,
}: {
  className?: string
  label: string
  value: string
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={className}>{value}</dd>
    </div>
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
