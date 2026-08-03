import type {
  Briefing,
  ExtractedGraphPayload,
  ThoughtWebGraph,
  ThoughtWebSnapshotBundle,
  TopTheme,
} from '../types/graphTypes'

const LOCAL_STORAGE_KEY = 'bcs_thought_web_snapshots_v1'

export type ThoughtWebPersistenceMode = 'local' | 'supabase'

export interface SaveThoughtWebSnapshotInput {
  briefingDate: string
  title: string
  rawText: string
  sourceType: string
  extractedGraph: ExtractedGraphPayload
  graph: ThoughtWebGraph
}

export interface ThoughtWebGraphApi {
  readonly mode: ThoughtWebPersistenceMode
  listSnapshotDates(): Promise<string[]>
  loadSnapshot(date: string): Promise<ThoughtWebSnapshotBundle | null>
  loadLatestSnapshot(onOrBeforeDate: string): Promise<ThoughtWebSnapshotBundle | null>
  saveSnapshot(input: SaveThoughtWebSnapshotInput): Promise<ThoughtWebSnapshotBundle>
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface StoredSnapshotCollection {
  version: 1
  snapshots: ThoughtWebSnapshotBundle[]
}

interface SupabaseResult<T = unknown> {
  data: T | null
  error: { message?: string } | null
}

export interface SupabaseClientLike {
  from(table: string): any
  rpc(name: string, parameters: Record<string, unknown>): Promise<SupabaseResult>
}

export function createLocalThoughtWebApi(
  explicitStorage?: StorageLike,
): ThoughtWebGraphApi {
  const memorySnapshots = new Map<string, ThoughtWebSnapshotBundle>()

  const readSnapshots = (): ThoughtWebSnapshotBundle[] => {
    const storage = resolveStorage(explicitStorage)

    if (!storage) {
      return [...memorySnapshots.values()]
    }

    try {
      const rawValue = storage.getItem(LOCAL_STORAGE_KEY)
      if (!rawValue) return []

      const parsed = JSON.parse(rawValue) as Partial<StoredSnapshotCollection>
      if (parsed.version !== 1 || !Array.isArray(parsed.snapshots)) {
        return []
      }

      return parsed.snapshots.filter(isSnapshotBundle)
    } catch {
      return []
    }
  }

  const writeSnapshots = (snapshots: ThoughtWebSnapshotBundle[]) => {
    const storage = resolveStorage(explicitStorage)

    if (!storage) {
      memorySnapshots.clear()
      snapshots.forEach((bundle) => {
        memorySnapshots.set(bundle.snapshot.snapshotDate, bundle)
      })
      return
    }

    const collection: StoredSnapshotCollection = {
      version: 1,
      snapshots,
    }
    storage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(collection))
  }

  const findSnapshot = (
    date: string,
    mode: 'exact' | 'latest',
  ): ThoughtWebSnapshotBundle | null => {
    const snapshots = readSnapshots()

    if (mode === 'exact') {
      return snapshots.find((bundle) => bundle.snapshot.snapshotDate === date)
        ?? null
    }

    return snapshots
      .filter((bundle) => bundle.snapshot.snapshotDate <= date)
      .sort((left, right) => (
        right.snapshot.snapshotDate.localeCompare(left.snapshot.snapshotDate)
      ))[0] ?? null
  }

  return {
    mode: 'local',
    async listSnapshotDates() {
      return readSnapshots()
        .map((bundle) => bundle.snapshot.snapshotDate)
        .sort((left, right) => right.localeCompare(left))
    },
    async loadSnapshot(date) {
      return findSnapshot(date, 'exact')
    },
    async loadLatestSnapshot(onOrBeforeDate) {
      return findSnapshot(onOrBeforeDate, 'latest')
    },
    async saveSnapshot(input) {
      const snapshots = readSnapshots()
      const existing = snapshots.find(
        (bundle) => bundle.snapshot.snapshotDate === input.briefingDate,
      )
      const timestamp = new Date().toISOString()
      const briefing: Briefing = {
        id: existing?.briefing.id ?? createId('briefing'),
        briefingDate: input.briefingDate,
        title: input.title,
        rawText: input.rawText,
        sourceType: input.sourceType,
        createdAt: existing?.briefing.createdAt ?? timestamp,
      }
      const bundle: ThoughtWebSnapshotBundle = {
        briefing,
        extractedGraph: input.extractedGraph,
        snapshot: {
          id: existing?.snapshot.id ?? createId('snapshot'),
          snapshotDate: input.briefingDate,
          briefingId: briefing.id,
          graphJson: input.graph,
          topThemes: input.extractedGraph.topThemes,
          createdAt: existing?.snapshot.createdAt ?? timestamp,
        },
      }
      const nextSnapshots = snapshots.filter(
        (candidate) => candidate.snapshot.snapshotDate !== input.briefingDate,
      )
      nextSnapshots.push(bundle)
      writeSnapshots(nextSnapshots)

      return bundle
    },
  }
}

export function createSupabaseThoughtWebApi(
  getClient: () => Promise<SupabaseClientLike>,
): ThoughtWebGraphApi {
  const loadWithQuery = async (
    configure: (query: any) => any,
  ): Promise<ThoughtWebSnapshotBundle | null> => {
    const client = await getClient()
    let query = client
      .from('daily_snapshots')
      .select(`
        id,
        snapshot_date,
        briefing_id,
        graph_json,
        top_themes,
        created_at,
        briefings!inner (
          id,
          briefing_date,
          title,
          raw_text,
          source_type,
          created_at
        )
      `)
    query = configure(query)
    const { data, error } = await query.maybeSingle()

    if (error) {
      throw new Error(error.message || 'Unable to load the thought-web snapshot.')
    }

    return data ? mapSupabaseBundle(data) : null
  }

  return {
    mode: 'supabase',
    async listSnapshotDates() {
      const client = await getClient()
      const { data, error } = await client
        .from('daily_snapshots')
        .select('snapshot_date')
        .order('snapshot_date', { ascending: false })

      if (error) {
        throw new Error(error.message || 'Unable to list thought-web snapshots.')
      }

      return Array.isArray(data)
        ? data
          .map((row) => String(row.snapshot_date || ''))
          .filter(Boolean)
        : []
    },
    async loadSnapshot(date) {
      return loadWithQuery((query) => query.eq('snapshot_date', date))
    },
    async loadLatestSnapshot(onOrBeforeDate) {
      return loadWithQuery((query) => query
        .lte('snapshot_date', onOrBeforeDate)
        .order('snapshot_date', { ascending: false })
        .limit(1))
    },
    async saveSnapshot(input) {
      const client = await getClient()
      const { error } = await client.rpc('save_thought_web_snapshot', {
        p_briefing_date: input.briefingDate,
        p_title: input.title,
        p_raw_text: input.rawText,
        p_source_type: input.sourceType,
        p_extracted_graph: input.extractedGraph,
        p_graph_json: input.graph,
        p_top_themes: input.extractedGraph.topThemes,
      })

      if (error) {
        throw new Error(error.message || 'Unable to save the thought-web snapshot.')
      }

      const saved = await loadWithQuery(
        (query) => query.eq('snapshot_date', input.briefingDate),
      )

      if (!saved) {
        throw new Error('The snapshot was saved but could not be reloaded.')
      }

      return {
        ...saved,
        extractedGraph: input.extractedGraph,
      }
    },
  }
}

function resolveStorage(explicitStorage?: StorageLike): StorageLike | null {
  if (explicitStorage) return explicitStorage
  if (typeof window === 'undefined') return null

  try {
    return window.localStorage
  } catch {
    return null
  }
}

function createId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }

  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
}

function isSnapshotBundle(value: unknown): value is ThoughtWebSnapshotBundle {
  if (!value || typeof value !== 'object') return false

  const bundle = value as Partial<ThoughtWebSnapshotBundle>
  return Boolean(
    bundle.snapshot
    && typeof bundle.snapshot.snapshotDate === 'string'
    && Array.isArray(bundle.snapshot.graphJson?.nodes)
    && Array.isArray(bundle.snapshot.graphJson?.edges)
    && bundle.briefing
    && typeof bundle.briefing.rawText === 'string',
  )
}

function mapSupabaseBundle(row: any): ThoughtWebSnapshotBundle {
  const briefingRow = Array.isArray(row.briefings)
    ? row.briefings[0]
    : row.briefings

  if (!briefingRow) {
    throw new Error('The snapshot is missing its briefing record.')
  }

  return {
    briefing: {
      id: String(briefingRow.id),
      briefingDate: String(briefingRow.briefing_date),
      title: String(briefingRow.title),
      rawText: String(briefingRow.raw_text),
      sourceType: String(briefingRow.source_type),
      createdAt: String(briefingRow.created_at),
    },
    snapshot: {
      id: String(row.id),
      snapshotDate: String(row.snapshot_date),
      briefingId: String(row.briefing_id),
      graphJson: row.graph_json as ThoughtWebGraph,
      topThemes: Array.isArray(row.top_themes)
        ? row.top_themes as TopTheme[]
        : [],
      createdAt: String(row.created_at),
    },
  }
}
