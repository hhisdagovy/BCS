import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createLocalThoughtWebApi,
  createSupabaseThoughtWebApi,
  type StorageLike,
  type SupabaseClientLike,
} from '../services/graphApi.ts'
import { mergeExtractedGraph } from '../services/graphMerge.ts'
import { extractMockGraph } from '../services/mockExtraction.ts'

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

function buildSnapshot(date: string, text: string) {
  const extractedGraph = extractMockGraph(text, {
    briefingDate: date,
    title: 'Daily test briefing',
  })
  const graph = mergeExtractedGraph(
    { nodes: [], edges: [] },
    extractedGraph,
    {
      seenDate: date,
      timestamp: `${date}T12:00:00.000Z`,
      idFactory: (kind, seed) => `${kind}:${seed}`,
    },
  ).graph

  return {
    briefingDate: date,
    title: extractedGraph.title,
    rawText: text,
    sourceType: extractedGraph.sourceType,
    extractedGraph,
    graph,
  }
}

test('local graph API saves, lists, loads, and replaces one snapshot per date', async () => {
  const api = createLocalThoughtWebApi(new MemoryStorage())
  const first = buildSnapshot(
    '2026-06-19',
    'NVIDIA supports QQQ while AI capex remains strong.',
  )
  const second = buildSnapshot(
    '2026-06-20',
    'Iran lifted oil and inflation risk while SPY weakened.',
  )

  const savedFirst = await api.saveSnapshot(first)
  await api.saveSnapshot(second)

  assert.deepEqual(await api.listSnapshotDates(), ['2026-06-20', '2026-06-19'])
  assert.equal(
    (await api.loadSnapshot('2026-06-19'))?.snapshot.id,
    savedFirst.snapshot.id,
  )
  assert.equal(
    (await api.loadLatestSnapshot('2026-06-19'))?.snapshot.snapshotDate,
    '2026-06-19',
  )
  assert.equal(
    (await api.loadLatestSnapshot('2026-06-21'))?.snapshot.snapshotDate,
    '2026-06-20',
  )

  const replacement = buildSnapshot(
    '2026-06-20',
    'Spot Bitcoin ETF inflows supported BTC and risk appetite.',
  )
  const replaced = await api.saveSnapshot(replacement)

  assert.equal(replaced.snapshot.snapshotDate, '2026-06-20')
  assert.equal((await api.listSnapshotDates()).length, 2)
  assert.match(
    (await api.loadSnapshot('2026-06-20'))?.briefing.rawText ?? '',
    /Bitcoin ETF inflows/,
  )
})

test('local graph API instances can share the same browser storage', async () => {
  const storage = new MemoryStorage()
  const writer = createLocalThoughtWebApi(storage)
  const reader = createLocalThoughtWebApi(storage)

  await writer.saveSnapshot(buildSnapshot(
    '2026-06-20',
    'VWAP and MFI momentum signals SPY.',
  ))

  const loaded = await reader.loadSnapshot('2026-06-20')
  if (!loaded) {
    assert.fail('Expected the saved snapshot to load.')
  }
  assert.equal(loaded.extractedGraph?.briefingDate, '2026-06-20')
  assert.ok(loaded.snapshot.graphJson.nodes.some((node) => node.ticker === 'SPY'))
})

test('local graph API surfaces persistence failures to the page state boundary', async () => {
  const api = createLocalThoughtWebApi({
    getItem: () => null,
    setItem: () => {
      throw new Error('Browser storage is unavailable.')
    },
  })

  await assert.rejects(
    api.saveSnapshot(buildSnapshot(
      '2026-06-20',
      'Spot Bitcoin ETF inflows supported BTC.',
    )),
    /Browser storage is unavailable/,
  )
})

test('Supabase graph API reuses an injected client and saves through the atomic RPC', async () => {
  const input = buildSnapshot(
    '2026-06-20',
    'NVIDIA supports QQQ and VWAP MFI momentum signals SPY.',
  )
  const rpcCalls: Array<{ name: string; parameters: Record<string, unknown> }> = []
  const row = {
    id: 'snapshot-id',
    snapshot_date: '2026-06-20',
    briefing_id: 'briefing-id',
    graph_json: input.graph,
    top_themes: input.extractedGraph.topThemes,
    created_at: '2026-06-20T12:00:00.000Z',
    briefings: {
      id: 'briefing-id',
      briefing_date: '2026-06-20',
      title: input.title,
      raw_text: input.rawText,
      source_type: input.sourceType,
      created_at: '2026-06-20T12:00:00.000Z',
    },
  }
  const query = {
    select() {
      return this
    },
    eq() {
      return this
    },
    maybeSingle: async () => ({ data: row, error: null }),
  }
  const client: SupabaseClientLike = {
    from: () => query,
    async rpc(name, parameters) {
      rpcCalls.push({ name, parameters })
      return { data: [], error: null }
    },
  }
  const api = createSupabaseThoughtWebApi(async () => client)
  const saved = await api.saveSnapshot(input)

  assert.equal(rpcCalls.length, 1)
  assert.equal(rpcCalls[0].name, 'save_thought_web_snapshot')
  assert.equal(rpcCalls[0].parameters.p_briefing_date, '2026-06-20')
  assert.equal(saved.snapshot.id, 'snapshot-id')
  assert.equal(saved.extractedGraph?.briefingDate, '2026-06-20')
})
