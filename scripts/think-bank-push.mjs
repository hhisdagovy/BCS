#!/usr/bin/env node
// think-bank-push.mjs
// Reads .claude/think-bank.json and upserts all categories, nodes, and edges
// into the Supabase think_bank_* tables (service-role, bypasses RLS).
//
// Usage:
//   node scripts/think-bank-push.mjs              # full push
//   node scripts/think-bank-push.mjs --dry-run    # print counts only, no writes
//
// Credentials: reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env at
// repo root (same file used by Flask backend dev setup).

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');

// ── Credentials ──────────────────────────────────────────────────────────────
function loadEnv() {
  // Walk up from ROOT to find .env (handles git worktrees where .env lives in the main repo)
  let dir = ROOT;
  for (let i = 0; i < 5; i++) {
    try {
      const raw = readFileSync(resolve(dir, '.env'), 'utf8');
      return Object.fromEntries(
        raw.split(/\r?\n/)
          .filter(l => l && !l.startsWith('#') && l.includes('='))
          .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
      );
    } catch { dir = resolve(dir, '..'); }
  }
  return {};
}

const env = { ...loadEnv(), ...process.env };
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const SERVICE_KEY  = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

// ── Supabase REST helper ──────────────────────────────────────────────────────
async function upsert(table, rows, conflictCols) {
  if (!rows.length) return;
  if (DRY) { console.log(`  [dry-run] would upsert ${rows.length} rows → ${table}`); return; }
  // For tables with a serial PK + separate unique constraint, specify the conflict
  // target explicitly so PostgREST knows which constraint to use for deduplication.
  const url = conflictCols
    ? `${SUPABASE_URL}/rest/v1/${table}?on_conflict=${conflictCols}`
    : `${SUPABASE_URL}/rest/v1/${table}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'apikey': SERVICE_KEY,
      'Authorization': `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Upsert ${table} failed (${res.status}): ${body}`);
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────
const data = JSON.parse(readFileSync(resolve(ROOT, '.claude/think-bank.json'), 'utf8'));

console.log(`Think Bank push → ${SUPABASE_URL}`);
if (DRY) console.log('  (dry-run mode — no writes)');

// Categories
const cats = (data.categories || []).map(c => ({ id: c.id, name: c.name, color: c.color }));
console.log(`  categories: ${cats.length}`);
await upsert('think_bank_categories', cats);

// Nodes — map JSON fields to DB columns (x/y/z → pos_x/pos_y/pos_z)
const nodes = (data.nodes || []).map(n => ({
  id:         n.id,
  name:       n.name ?? n.id,
  category:   n.category ?? 'process',
  tier:       n.tier ?? 3,
  source:     n.source ?? null,
  learned:    n.learned ?? null,
  context:    n.context ?? null,
  tags:       n.tags ?? [],
  confidence: n.confidence ?? 'high',
  created:    n.created ?? null,
  updated:    n.updated ?? null,
  pos_x:      n.x != null ? +n.x.toFixed(2) : null,
  pos_y:      n.y != null ? +n.y.toFixed(2) : null,
  pos_z:      n.z != null ? +n.z.toFixed(2) : null,
}));
console.log(`  nodes: ${nodes.length}`);
await upsert('think_bank_nodes', nodes);

// Edges must point at nodes present in this assembled graph. Older append-only
// files can contain orphan edges after a node is superseded or stripped.
const nodeIds = new Set((data.nodes || []).map(n => n.id));
const rawEdges = data.edges || [];
const orphanEdges = rawEdges.filter(e => !nodeIds.has(e.from) || !nodeIds.has(e.to));
if (orphanEdges.length) {
  console.warn(`  skipping ${orphanEdges.length} orphan edge${orphanEdges.length === 1 ? '' : 's'}`);
}
const edges = rawEdges
  .filter(e => nodeIds.has(e.from) && nodeIds.has(e.to))
  .map(e => ({ from_node: e.from, to_node: e.to, rel: e.rel || e.label || 'relates-to' }));
console.log(`  edges: ${edges.length}`);
await upsert('think_bank_edges', edges, 'from_node,to_node,rel');

console.log(DRY ? 'Dry-run complete.' : 'Push complete.');
