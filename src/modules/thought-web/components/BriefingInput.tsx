import { useEffect, useMemo, useState } from 'react'
import type { ExtractedGraphPayload } from '../types/graphTypes'
import type { ThoughtWebPersistenceMode } from '../services/graphApi'
import { ThoughtWebIcon } from './ThoughtWebIcon'

export type BriefingFlowState =
  | 'editing'
  | 'extracting'
  | 'preview'
  | 'saving'
  | 'saved'
  | 'error'

interface BriefingInputProps {
  date: string
  errorMessage?: string
  flowState: BriefingFlowState
  initialValue: string
  isOpen: boolean
  persistenceMode: ThoughtWebPersistenceMode
  preview?: ExtractedGraphPayload
  previewRawText?: string
  onClose: () => void
  onExtract: (rawText: string, sources: string[]) => void
  onSave: () => void
}

export function BriefingInput({
  date,
  errorMessage,
  flowState,
  initialValue,
  isOpen,
  persistenceMode,
  preview,
  previewRawText,
  onClose,
  onExtract,
  onSave,
}: BriefingInputProps) {
  const [rawText, setRawText] = useState(initialValue)
  const [sourcesRaw, setSourcesRaw] = useState('')

  useEffect(() => {
    if (isOpen) {
      setRawText(initialValue)
    }
  }, [initialValue, isOpen])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && flowState !== 'saving') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [flowState, isOpen, onClose])

  const jsonPreview = useMemo(
    () => preview ? JSON.stringify(preview, null, 2) : '',
    [preview],
  )

  if (!isOpen) {
    return null
  }

  const isBusy = flowState === 'extracting' || flowState === 'saving'
  const canExtract = rawText.trim().length > 0 && !isBusy
  const canSave = Boolean(
    preview
    && previewRawText === rawText
    && flowState !== 'extracting'
    && flowState !== 'saving',
  )

  return (
    <div className="tw-modal" role="presentation" onMouseDown={() => !isBusy && onClose()}>
      <section
        aria-busy={isBusy}
        aria-labelledby="tw-briefing-title"
        aria-modal="true"
        className="tw-modal__card tw-modal__card--briefing"
        role="dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="tw-modal__header">
          <div>
            <span className="tw-kicker">Daily source · {formatDate(date)}</span>
            <h2 id="tw-briefing-title">Extract a daily thought web</h2>
          </div>
          <button
            aria-label="Close briefing input"
            className="tw-icon-button"
            disabled={isBusy}
            type="button"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className="tw-briefing-grid">
          <section className="tw-briefing-source">
            <div className="tw-modal__section-heading">
              <div>
                <strong>Briefing source</strong>
                <span>Markets, AI, Bitcoin, geopolitics, startups, sports, or BCS notes.</span>
              </div>
              <span>{wordCount(rawText)} words</span>
            </div>
            <textarea
              autoFocus
              aria-label="Daily briefing text"
              className="tw-briefing-textarea"
              disabled={isBusy}
              rows={16}
              value={rawText}
              onChange={(event) => setRawText(event.target.value)}
            />
            <div className="tw-sources-row">
              <label className="tw-sources-label" htmlFor="tw-sources-input">Sources</label>
              <input
                id="tw-sources-input"
                className="tw-sources-input"
                disabled={isBusy}
                placeholder="Bloomberg, CoinShares ETF Flows, Polygon, Reuters…"
                type="text"
                value={sourcesRaw}
                onChange={(event) => setSourcesRaw(event.target.value)}
              />
            </div>
          </section>

          <section className="tw-json-preview" aria-label="Extracted graph JSON preview">
            <div className="tw-modal__section-heading">
              <div>
                <strong>Graph JSON preview</strong>
                <span>Review the normalized entities before saving this snapshot.</span>
              </div>
              {preview ? (
                <span>{preview.nodes.length} nodes · {preview.edges.length} edges</span>
              ) : null}
            </div>

            {flowState === 'extracting' ? (
              <div className="tw-preview-state">
                <span className="tw-spinner" />
                <strong>Extracting relationships</strong>
                <p>Normalizing entities, evidence, themes, and directional links.</p>
              </div>
            ) : preview ? (
              <pre className="tw-json-code" data-testid="json-preview">{jsonPreview}</pre>
            ) : (
              <div className="tw-preview-state">
                <ThoughtWebIcon name="network" size={30} />
                <strong>No preview yet</strong>
                <p>Paste a briefing and extract it to inspect the exact payload.</p>
              </div>
            )}
          </section>
        </div>

        {errorMessage ? (
          <div className="tw-inline-alert is-error" role="alert">
            <strong>Couldn&apos;t complete that step.</strong>
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {flowState === 'saved' ? (
          <div className="tw-inline-alert is-success" role="status">
            <strong>Snapshot saved.</strong>
            <span>
              {persistenceMode === 'supabase'
                ? 'The briefing, canonical graph, evidence, and daily snapshot are in Supabase.'
                : 'The standalone MVP saved this snapshot in this browser.'}
            </span>
          </div>
        ) : null}

        <footer className="tw-modal__footer">
          <span>
            {previewRawText && previewRawText !== rawText
              ? 'Briefing changed — extract again before saving.'
              : persistenceMode === 'supabase'
                ? 'Staff-only Supabase persistence'
                : 'Standalone browser persistence'}
          </span>
          <div>
            <button
              className="tw-button tw-button--ghost"
              disabled={isBusy}
              type="button"
              onClick={onClose}
            >
              {flowState === 'saved' ? 'View graph' : 'Cancel'}
            </button>
            <button
              className="tw-button tw-button--ghost"
              disabled={!canExtract}
              type="button"
              onClick={() => onExtract(rawText, parseSources(sourcesRaw))}
            >
              {flowState === 'extracting' ? <span className="tw-spinner" /> : (
                <ThoughtWebIcon name="spark" size={16} />
              )}
              {preview && previewRawText === rawText ? 'Extract again' : 'Preview JSON'}
            </button>
            <button
              className="tw-button tw-button--gold"
              disabled={!canSave}
              type="button"
              onClick={onSave}
            >
              {flowState === 'saving' ? <span className="tw-spinner" /> : (
                <ThoughtWebIcon name="network" size={16} />
              )}
              {flowState === 'saving' ? 'Saving…' : 'Save snapshot'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length
}

function parseSources(raw: string): string[] {
  return raw.split(',').map((s) => s.trim()).filter(Boolean)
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
