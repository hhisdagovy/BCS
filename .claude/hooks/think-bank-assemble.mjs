// Think Bank assembler — builds .claude/think-bank.json from the append-only JSONL
// sources that are the real committed source of truth:
//
//   .claude/think-bank.nodes.jsonl       one node object per line
//   .claude/think-bank.edges.jsonl       one edge object per line
//   .claude/think-bank.categories.jsonl  one category object per line
//
// WHY JSONL: a single monolithic think-bank.json was edited by many parallel sessions
// and merged by git line-by-line, which mangled the nested-array boundaries and produced
// invalid JSON that broke the deploy. One node per line + a `merge=union` gitattribute
// (see .gitattributes) means concurrent appends from different branches BOTH survive a
// merge untouched — including GitHub's server-side PR merges, since `union` is a built-in
// git driver. think-bank.json is now a generated artifact (gitignored); every reader
// (render, card, push) builds it from the JSONL via this script first.
//
// Fault isolation: a single malformed line is skipped with a warning, never crashing the
// whole bank. Dedupe is by id (nodes/categories, newest `updated` wins) and by
// from|to|rel (edges), so union-merge duplicate lines collapse cleanly.
//
//   node .claude/hooks/think-bank-assemble.mjs   ->  writes .claude/think-bank.json

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const CLAUDE = join(REPO_ROOT, '.claude');

const NODES_JSONL   = join(CLAUDE, 'think-bank.nodes.jsonl');
const EDGES_JSONL   = join(CLAUDE, 'think-bank.edges.jsonl');
const CATS_JSONL    = join(CLAUDE, 'think-bank.categories.jsonl');
const MACHINE_JSON  = join(CLAUDE, 'think-bank.machine.json');
const OUT           = join(CLAUDE, 'think-bank.json');

// Read a .jsonl file into an array of objects, skipping blank or unparseable lines.
function readJsonl(path) {
  if (!existsSync(path)) return [];
  const out = [];
  const lines = readFileSync(path, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      out.push(JSON.parse(trimmed));
    } catch (err) {
      // One bad line must not poison the bank. Warn and skip it.
      console.error(`[assemble] skipped bad line ${i + 1} in ${path}: ${err.message}`);
    }
  });
  return out;
}

// Last-write-wins by key, preferring the record with the newest `updated` date when both
// have one (handles union-merge duplicates: two branches editing the same node id).
function dedupeBy(records, keyFn) {
  const map = new Map();
  for (const r of records) {
    const key = keyFn(r);
    if (key == null) continue;
    const prev = map.get(key);
    if (!prev) { map.set(key, r); continue; }
    const a = prev.updated || prev.created || '';
    const b = r.updated || r.created || '';
    map.set(key, b >= a ? r : prev);
  }
  return [...map.values()];
}

const categories = dedupeBy(readJsonl(CATS_JSONL), c => c.id);
const nodes      = dedupeBy(readJsonl(NODES_JSONL), n => n.id);
const edges      = dedupeBy(readJsonl(EDGES_JSONL), e => `${e.from}|${e.to}|${e.rel}`);

// Merge static machine config (summary + feature inventory). This file is hand-maintained
// and committed — update it when pages or edge functions are added/removed.
let machine = {};
if (existsSync(MACHINE_JSON)) {
  try {
    machine = JSON.parse(readFileSync(MACHINE_JSON, 'utf8'));
  } catch (err) {
    console.error(`[assemble] could not parse ${MACHINE_JSON}: ${err.message}`);
  }
}

const data = { categories, nodes, edges, machine };
writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n');
console.log(`[assemble] wrote ${OUT} — ${categories.length} categories, ${nodes.length} nodes, ${edges.length} edges`);
