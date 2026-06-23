// think-bank-card.mjs
// Generates a compact, machine-readable BCS context card from think-bank.json.
// Designed for LLM consumption at session start: covers everything a new session
// needs in ~500 tokens instead of dumping all 63 nodes.
//
// Output layers:
//   1. BCS summary  — what the product is and what stack it runs on
//   2. Tier-1 rules — always-on, one line each (applies to every response)
//   3. Feature inventory — what pages/tools exist right now
//   4. Tier-2 trigger index — "when working on X, look up these nodes"
//
// Called by: think-bank.sh card  (and also on: think-bank.sh build)
// Writes to stdout — piped into session-start-context.sh.

import { readFileSync } from 'node:fs';

const ROOT = process.env.CLAUDE_PROJECT_DIR || '.';
const data  = JSON.parse(readFileSync(`${ROOT}/.claude/think-bank.json`, 'utf8'));
const { nodes = [], edges = [], machine = {} } = data;

const tier1 = nodes.filter(n => n.tier === 1);
const tier2 = nodes.filter(n => n.tier === 2);
const today = data.updated || new Date().toISOString().slice(0, 10);

// First sentence of learned/summary, capped at 95 chars.
const oneLiner = n => {
  const raw = n.learned ?? n.summary ?? '';
  const s = raw.replace(/\n/g, ' ').split(/(?<=[.!?])\s/)[0].trim();
  return s.length > 95 ? s.slice(0, 92) + '…' : s;
};

// Build trigger clusters: group tier-2 nodes by their first (most-specific) trigger.
// Each cluster entry: "  [trigger/trigger2] → node-id, node-id"
// Multiple nodes share trigger keywords — we union them under shared cluster headings.
const clusterMap = new Map(); // trigger-key → Set<nodeId>
for (const n of tier2) {
  const triggers = n.triggers ?? [];
  if (!triggers.length) continue;
  // Primary trigger is the first; also alias under each trigger for lookup ease.
  // But for display we cluster by primary trigger only (keeps the card compact).
  const key = triggers[0];
  if (!clusterMap.has(key)) clusterMap.set(key, new Set());
  clusterMap.get(key).add(n.id);
}
// Also cross-list nodes under secondary triggers if the secondary doesn't already
// have its own cluster (avoids duplicate primary clusters while still catching lookups).
for (const n of tier2) {
  const [, ...rest] = n.triggers ?? [];
  for (const t of rest) {
    if (!clusterMap.has(t)) {
      // Don't create a new cluster — just find the closest existing one.
      // The trigger index note at bottom tells the reader to do a text-search.
    }
  }
}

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
  ...tier1.map(n => `  • ${n.name}: ${oneLiner(n)}`),
  '',
  '◆ WHAT EXISTS  (feature inventory)',
  ...(machine.inventory ?? []).map(i => `  • ${i}`),
  '',
  '◆ LOOK UP WHEN RELEVANT  (tier-2 node IDs → read from think-bank.json for full detail)',
  ...[...clusterMap.entries()].map(([trigger, ids]) =>
    `  [${trigger}] → ${[...ids].join(', ')}`
  ),
  '  (search think-bank.json by .id for any node listed above)',
  '',
  sep,
];

process.stdout.write(lines.join('\n') + '\n');
