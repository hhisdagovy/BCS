// think-bank-card.mjs
// Generates a compact, machine-readable BCS context card from think-bank.json.
// Designed for LLM consumption at session start: covers everything a new session
// needs in ~500 tokens instead of dumping all 63 nodes.
//
// Output layers:
//   1. BCS summary  — what the product is and what stack it runs on
//   2. Tier-1 rules — always-on, one line each (applies to every response)
//   3. Tier-2 trigger index — scan BEFORE the first tool call; key insight inline
//   4. Feature inventory — what pages/tools exist right now
//
// Called by: think-bank.sh card  (and also on: think-bank.sh build)
// Writes to stdout — piped into session-start-context.sh.

import { readFileSync } from 'node:fs';

const ROOT = process.env.CLAUDE_PROJECT_DIR || '.';
const data  = JSON.parse(readFileSync(`${ROOT}/.claude/think-bank.json`, 'utf8'));
const { nodes = [], edges = [], machine = {} } = data;
const health = machine.health || {};

const nodeById = Object.fromEntries(nodes.map(n => [n.id, n]));
const tier1 = nodes.filter(n => n.tier === 1);
const tier2 = nodes.filter(n => n.tier === 2);
const today = data.updated || new Date().toISOString().slice(0, 10);

// First sentence of learned/summary, capped at N chars.
const oneLiner = (n, cap = 90) => {
  const raw = n.learned ?? n.summary ?? '';
  const s = raw.replace(/\n/g, ' ').split(/(?<=[.!?])\s/)[0].trim();
  return s.length > cap ? s.slice(0, cap - 1) + '…' : s;
};

// Build trigger clusters grouped by the PRIMARY trigger of each node (first in the list).
// Secondary triggers are listed in the cluster label for keyword scanning, but each node
// only generates ONE card entry (under its primary trigger). This keeps the card compact.
const clusterMap = new Map(); // primary-trigger → [nodeId, ...]
for (const n of tier2) {
  const [primary] = n.triggers ?? [];
  if (!primary) continue;
  if (!clusterMap.has(primary)) clusterMap.set(primary, []);
  clusterMap.get(primary).push(n.id);
}

// For compact display, merge clusters whose node sets are identical (avoids repeating
// the same one-liner for two clusters that both resolve to exactly one node).
// Result: one card line per unique (primary-trigger, node-set) combination.

// Render each cluster as a single scannable line:
//   [trigger / alias / alias] → "key insight from primary node" (+ N more: id2, id3)
// Aliases = secondary triggers shared by all nodes in the cluster (shows what to search for).
const clusterLines = [...clusterMap.entries()]
  .filter(([, ids]) => ids.length > 0 && nodeById[ids[0]])
  .map(([trigger, ids]) => {
    const primary = nodeById[ids[0]];
    // Collect secondary triggers shared across ALL nodes in this cluster for the label
    const sharedAliases = (primary.triggers ?? []).slice(1).slice(0, 2); // cap at 2 aliases
    const label = sharedAliases.length
      ? `${trigger} / ${sharedAliases.join(' / ')}`
      : trigger;
    const insight = oneLiner(primary, 82);
    const extras = ids.slice(1);
    const tail = extras.length === 0
      ? ` (${ids[0]})`
      : ` (${ids[0]}; +${extras.length}: ${extras.join(', ')})`;
    return `  [${label}] → ${insight}${tail}`;
  });

const sep = '━'.repeat(74);

const lines = [
  sep,
  `BCS CONTEXT CARD  ${today}  |  ${nodes.length} nodes / ${edges.length} edges`,
  `Full graph: .claude/think-bank.json  |  Visual: .claude/think-bank.html`,
  sep,
  '',
  '◆ WHAT BCS IS',
  machine.summary ?? 'See CLAUDE.md.',
  '',
  '◆ ALWAYS-ON  (tier 1 — hold for every response)',
  ...tier1.map(n => `  • ${n.shortName || n.name}: ${oneLiner(n)}`),
  '',
  '◆ MEMORY HEALTH  (derived from the current graph build)',
  `  • ${health.largestComponentCoverage ?? 0}% in the main web · ${health.isolatedNodes ?? 0} unlinked · ${health.orphanEdgesSkipped ?? 0} unresolved links · ${health.retiredEdges ?? 0} retired links · ${health.retiredNodes ?? 0} archived thoughts · tier 1: ${(health.tierCounts || {})[1] ?? 0}/${health.tier1Limit ?? 15}`,
  '',
  '◆ SCAN BEFORE STARTING  (match task keywords → apply insight before first tool call)',
  '  For features: match the task description. For issues/bugs: match the symptom keywords',
  '  (error text, broken component, affected area). State which clusters apply, then proceed.',
  ...clusterLines,
  '',
  '◆ WHAT EXISTS  (feature inventory)',
  ...(machine.inventory ?? []).map(i => `  • ${i}`),
  '',
  sep,
];

process.stdout.write(lines.join('\n') + '\n');
