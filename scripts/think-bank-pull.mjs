#!/usr/bin/env node
// think-bank-pull.mjs
// Fetches all categories, nodes, and edges from Supabase and writes
// them to .claude/think-bank.json (the local cache), then rebuilds
// the viewers via think-bank.sh build.
//
// Usage:
//   node scripts/think-bank-pull.mjs              # pull + rebuild
//   node scripts/think-bank-pull.mjs --no-build   # pull only, skip rebuild
//
// This is the "sync down" path. Use it to get remote changes made via the
// Agents Command Center or by another session.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NO_BUILD = process.argv.includes('--no-build');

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
async function fetchAll(table, select = '*') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${select}`, {
    headers: {
      'apikey': SERVICE_KEY,
      'Authorization': `Bearer ${SERVICE_KEY}`,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Fetch ${table} failed (${res.status}): ${body}`);
  }
  return res.json();
}

// ── Main ─────────────────────────────────────────────────────────────────────
console.log(`Think Bank pull ← ${SUPABASE_URL}`);

const [cats, nodes, edges] = await Promise.all([
  fetchAll('think_bank_categories', 'id,name,color'),
  fetchAll('think_bank_nodes', 'id,name,category,tier,source,learned,context,tags,confidence,created,updated,pos_x,pos_y,pos_z'),
  fetchAll('think_bank_edges', 'from_node,to_node,rel'),
]);

console.log(`  categories: ${cats.length}, nodes: ${nodes.length}, edges: ${edges.length}`);

// Pull is a deliberate, full resync from Supabase (not a concurrent append), so it
// overwrites the local JSONL sources wholesale. think-bank.json is generated from these
// by the subsequent build, so it is not written here.
const outCats = cats.map(c => ({ id: c.id, name: c.name, color: c.color }));
const outNodes = nodes.map(n => ({
  id:         n.id,
  name:       n.name,
  category:   n.category,
  tier:       n.tier,
  source:     n.source,
  learned:    n.learned,
  context:    n.context,
  tags:       n.tags ?? [],
  confidence: n.confidence,
  created:    n.created,
  updated:    n.updated,
  // Only include positions if the DB has them (they're set during build)
  ...(n.pos_x != null ? { x: n.pos_x, y: n.pos_y, z: n.pos_z } : {}),
}));
const outEdges = edges.map(e => ({ from: e.from_node, to: e.to_node, rel: e.rel }));

// One compact object per line so git's `union` merge stays collision-safe.
const toLine = arr => arr.map(x => JSON.stringify(x)).join('\n') + '\n';
writeFileSync(resolve(ROOT, '.claude/think-bank.nodes.jsonl'), toLine(outNodes));
writeFileSync(resolve(ROOT, '.claude/think-bank.edges.jsonl'), toLine(outEdges));
writeFileSync(resolve(ROOT, '.claude/think-bank.categories.jsonl'), toLine(outCats));
console.log('  wrote JSONL sources (.claude/think-bank.{nodes,edges,categories}.jsonl)');

if (!NO_BUILD) {
  execSync('bash .claude/hooks/think-bank.sh build', { cwd: ROOT, stdio: 'inherit' });
}

console.log('Pull complete.');
