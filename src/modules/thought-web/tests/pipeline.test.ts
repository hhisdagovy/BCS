import assert from 'node:assert/strict'
import test from 'node:test'
import cytoscape from 'cytoscape'
import { mergeExtractedGraph } from '../services/graphMerge.ts'
import { extractMockGraph } from '../services/mockExtraction.ts'
import { transformGraphForCytoscape } from '../utils/graphTransform.ts'
import {
  normalizeCanonicalKey,
  normalizeRelationship,
  normalizeTopic,
} from '../utils/normalize.ts'

const FULL_BRIEFING = `
NVIDIA and NVDA support QQQ through the AI capex cycle.
Iran and Middle East tension lifted oil, increasing inflation risk and pressuring SPY.
Spot Bitcoin ETF inflows supported BTC and improved risk appetite.
The VWAP MFI momentum setup signals SPY while a reversal bounce develops in QQQ.
`

test('normalization produces database-safe canonical graph values', () => {
  assert.equal(normalizeCanonicalKey('NVIDIA, Inc.', 'company'), 'company:nvidia_inc')
  assert.equal(normalizeCanonicalKey('asset:BTC!'), 'asset:btc')
  assert.equal(normalizeCanonicalKey('Risk Appetite'), 'concept:risk_appetite')
  assert.equal(normalizeTopic('AI & Tech'), 'ai_tech')
  assert.equal(normalizeRelationship('Increases Risk'), 'increases_risk_for')
})

test('mock extraction, merge, and Cytoscape transform form one valid pipeline', () => {
  const payload = extractMockGraph(FULL_BRIEFING, {
    briefingDate: '2026-06-20',
  })
  const result = mergeExtractedGraph(
    { nodes: [], edges: [] },
    payload,
    {
      seenDate: '2026-06-20',
      timestamp: '2026-06-20T12:00:00.000Z',
      idFactory: (kind, seed) => `${kind}:${seed}`,
    },
  )
  const transformed = transformGraphForCytoscape(
    result.graph.nodes,
    result.graph.edges,
    '2026-06-20',
  )
  const cy = cytoscape({
    headless: true,
    elements: transformed.elements,
    layout: { name: 'preset' },
  })

  assert.ok(result.graph.nodes.length >= 13)
  assert.ok(result.graph.edges.length >= 6)
  assert.equal(cy.nodes().length, result.graph.nodes.length)
  assert.equal(cy.edges().length, result.graph.edges.length)
  assert.equal(cy.nodes('.updated-today').length, result.graph.nodes.length)
  assert.ok(cy.edges().some((edge) => edge.data('label') === 'signals'))
  cy.destroy()
})

test('repeated themes merge without duplicate nodes or edges', () => {
  const firstPayload = extractMockGraph(FULL_BRIEFING, {
    briefingDate: '2026-06-19',
  })
  const first = mergeExtractedGraph(
    { nodes: [], edges: [] },
    firstPayload,
    {
      seenDate: '2026-06-19',
      timestamp: '2026-06-19T12:00:00.000Z',
      idFactory: (kind, seed) => `${kind}:${seed}`,
    },
  ).graph
  const secondPayload = extractMockGraph(FULL_BRIEFING, {
    briefingDate: '2026-06-20',
  })
  const second = mergeExtractedGraph(
    first,
    secondPayload,
    {
      seenDate: '2026-06-20',
      timestamp: '2026-06-20T12:00:00.000Z',
      idFactory: (kind, seed) => `${kind}:${seed}`,
    },
  ).graph

  assert.equal(second.nodes.length, first.nodes.length)
  assert.equal(second.edges.length, first.edges.length)
  assert.ok(second.nodes.every((node) => node.mentionCount === 2))
  assert.ok(second.edges.every((edge) => edge.mentionCount === 2))
  assert.ok(second.edges.every((edge) => edge.strength <= 5))
})
