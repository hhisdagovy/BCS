import { useEffect, useMemo, useState } from 'react'
import type { GraphEdge, GraphNode } from '../types/graphTypes'
import { ThoughtWebIcon } from './ThoughtWebIcon'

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
  const [copyStatus, setCopyStatus] = useState('')
  const sortedConnections = useMemo(
    () => connectedNodes.slice().sort((left, right) => (
      right.edge.strength - left.edge.strength
      || right.edge.confidence - left.edge.confidence
    )),
    [connectedNodes],
  )

  useEffect(() => {
    setCopyStatus('')
  }, [node?.id])

  if (!node) {
    return (
      <aside
        aria-label="Node inspector"
        className="tw-detail-panel tw-detail-panel--empty"
      >
        <span className="tw-kicker">Node details</span>
        <strong>Select a node</strong>
        <p>
          Click a graph entity, or focus the graph and use the arrow keys, to
          inspect its context and relationships.
        </p>
      </aside>
    )
  }

  const isUpdatedOnCurrentDate = node.lastSeen === currentDate
  const strongestConnection = sortedConnections[0]

  const copyTicker = async () => {
    if (!node.ticker) return

    try {
      await navigator.clipboard.writeText(node.ticker)
      setCopyStatus(`${node.ticker} copied`)
    } catch {
      setCopyStatus('Copy unavailable')
    }
    window.setTimeout(() => setCopyStatus(''), 1800)
  }

  return (
    <aside aria-label={`Node inspector for ${node.label}`} className="tw-detail-panel">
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

      {(strongestConnection || node.ticker) ? (
        <div className="tw-detail-actions">
          {strongestConnection ? (
            <button
              className="tw-button tw-button--gold"
              type="button"
              onClick={() => onNodeSelect(strongestConnection.node.id)}
            >
              <ThoughtWebIcon name="fit" size={15} />
              Focus strongest link
            </button>
          ) : null}
          {node.ticker ? (
            <button
              className="tw-button tw-button--ghost"
              type="button"
              onClick={() => void copyTicker()}
            >
              <ThoughtWebIcon name="copy" size={15} />
              {copyStatus || `Copy ${node.ticker}`}
            </button>
          ) : null}
        </div>
      ) : null}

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
          {sortedConnections.length ? sortedConnections.slice(0, 8).map((connection) => (
            <button
              aria-label={`Focus ${connection.node.label}, ${formatRelationship(connection)}`}
              key={`${connection.edge.id}-${connection.node.id}`}
              type="button"
              onClick={() => onNodeSelect(connection.node.id)}
            >
              <span className="tw-connected-list__heading">
                <span
                  className="tw-connected-list__dot"
                  style={{ background: `var(--tw-topic-${connection.node.topic})` }}
                />
                <strong>{connection.node.label}</strong>
                <small>{connection.relationship.replaceAll('_', ' ')}</small>
              </span>
              <span className="tw-connected-list__meta">
                <span>Strength {connection.edge.strength}/5</span>
                <span>{Math.round(connection.edge.confidence * 100)}% confidence</span>
                <span>{connection.edge.direction.replaceAll('_', ' ')}</span>
              </span>
              {connection.edge.summary ? (
                <span className="tw-connected-list__summary">
                  {connection.edge.summary}
                </span>
              ) : null}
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

function formatRelationship(connection: ConnectedNodeDetail) {
  return [
    connection.relationship.replaceAll('_', ' '),
    `strength ${connection.edge.strength} out of 5`,
    `${Math.round(connection.edge.confidence * 100)} percent confidence`,
    connection.edge.direction.replaceAll('_', ' '),
  ].join(', ')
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
