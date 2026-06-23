// platform-snapshot — ingests a platform-health snapshot from the BCS hygiene
// pipeline and stores it for the agents dashboard (agents.bluechipsignals.online).
//
// Inserts one row into platform_snapshots and (optionally) one into agent_runs.
// Computes the hygiene score server-side so the dashboard and email always agree.
// Service-role write only — no user auth. Called by the hygiene pipeline.

import { createClient } from 'npm:@supabase/supabase-js@2.57.4'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

// Deterministic score: start at 100, subtract weighted penalties, floor at 0.
function computeScore(critical: number, high: number, medium: number): number {
  const raw = 100 - (critical * 15 + high * 7 + medium * 2)
  return Math.max(0, Math.min(100, raw))
}

function gradeFor(score: number): string {
  if (score >= 97) return 'A+'
  if (score >= 93) return 'A'
  if (score >= 90) return 'A-'
  if (score >= 87) return 'B+'
  if (score >= 83) return 'B'
  if (score >= 80) return 'B-'
  if (score >= 70) return 'C'
  if (score >= 60) return 'D'
  return 'F'
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  // Reject callers that don't present the service role key — anon key is not sufficient.
  const _expectedKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const _callerKey = (req.headers.get('Authorization') ?? '').replace('Bearer ', '').trim()
  if (!_expectedKey || _callerKey !== _expectedKey) {
    return jsonResponse({ error: 'Forbidden.' }, 403)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Supabase service credentials not configured.' }, 500)
    }

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return jsonResponse({ error: 'Request body must be valid JSON.' }, 400)
    }

    const b = body as Record<string, unknown>

    const criticalOpen = Number(b.critical ?? 0)
    const highOpen = Number(b.high ?? 0)
    const mediumOpen = Number(b.medium ?? 0)
    const fixedTotal = Number(b.fixed ?? 0)
    const score = computeScore(criticalOpen, highOpen, mediumOpen)
    const grade = gradeFor(score)

    const asStrArray = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
    const asJsonArray = (v: unknown) => (Array.isArray(v) ? v : [])

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    })

    const snapshotRow = {
      hygiene_score: score,
      grade,
      critical_open: criticalOpen,
      high_open: highOpen,
      medium_open: mediumOpen,
      fixed_total: fixedTotal,
      sections_scanned: asStrArray(b.sections_scanned),
      sections_clean: asStrArray(b.clean_sections),
      cycle_position: Number(b.cycle_position ?? 0),
      cycle_total: Number(b.cycle_total ?? 12),
      open_findings: asJsonArray(b.open_findings),
      recently_fixed: asJsonArray(b.recently_fixed),
      pr_url: String(b.pr_url ?? ''),
      source: String(b.source ?? 'hygiene-pipeline'),
      raw: body,
    }

    const { data: snapshot, error: snapErr } = await supabase
      .from('platform_snapshots')
      .insert(snapshotRow)
      .select('id, created_at, hygiene_score, grade')
      .single()

    if (snapErr) throw new Error(`platform_snapshots insert failed: ${snapErr.message}`)

    // Optional activity-log row (when the caller names the agent/run).
    let runId: string | null = null
    if (b.agent_slug || b.run_type) {
      const runRow = {
        agent_slug: String(b.agent_slug ?? 'codehygiene'),
        run_type: String(b.run_type ?? 'scan'),
        status: String(b.status ?? (criticalOpen + highOpen + mediumOpen > 0 ? 'flagged' : 'success')),
        summary: String(b.summary ?? ''),
        report_path: String(b.report_path ?? ''),
        pr_url: String(b.pr_url ?? ''),
        critical: criticalOpen,
        high: highOpen,
        medium: mediumOpen,
        fixed: fixedTotal,
      }
      const { data: run, error: runErr } = await supabase
        .from('agent_runs')
        .insert(runRow)
        .select('id')
        .single()
      if (runErr) {
        console.error('[platform-snapshot] agent_runs insert failed:', runErr.message)
      } else {
        runId = run?.id ?? null
      }
    }

    return jsonResponse({
      ok: true,
      snapshot_id: snapshot?.id,
      run_id: runId,
      hygiene_score: score,
      grade,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[platform-snapshot]', message)
    return jsonResponse({ error: message }, 500)
  }
})
