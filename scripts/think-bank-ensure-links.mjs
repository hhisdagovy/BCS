#!/usr/bin/env node
/**
 * Ensure every active Think Bank node has at least one edge into the main web.
 *
 * Why: multi-PR parallel work banks nodes on separate branches. Edges often
 * point at sibling nodes that have not merged yet, or agents forget edges.
 * Health then reports unlinked islands and (when strict) blocked deploys.
 *
 * This script appends a durable hub edge for every isolated active node:
 *   { from: <isolated-id>, to: <HUB>, rel: "relates-to" }
 *
 * Hub defaults to persist-self-grades (tier-1, stable on main). Override with
 * --hub=<id>. Safe to re-run: existing hub edges are not duplicated.
 *
 * Usage:
 *   node scripts/think-bank-ensure-links.mjs            # report only
 *   node scripts/think-bank-ensure-links.mjs --write     # append edges.jsonl
 *   node scripts/think-bank-ensure-links.mjs --write --staged  # then git add
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const NODES = resolve(ROOT, '.claude/think-bank.nodes.jsonl');
const EDGES = resolve(ROOT, '.claude/think-bank.edges.jsonl');
const DEFAULT_HUB = 'persist-self-grades';

const write = process.argv.includes('--write');
const staged = process.argv.includes('--staged');
const hubArg = process.argv.find(arg => arg.startsWith('--hub='));
const HUB = hubArg ? hubArg.slice('--hub='.length) : DEFAULT_HUB;

function readJsonl(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        console.error(`[ensure-links] skip bad line ${index + 1} in ${path}: ${error.message}`);
        return null;
      }
    })
    .filter(Boolean);
}

function dedupeBy(records, keyFn) {
  const map = new Map();
  for (const record of records) {
    const key = keyFn(record);
    if (key == null) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, record);
      continue;
    }
    const a = prev.updated || prev.created || '';
    const b = record.updated || record.created || '';
    map.set(key, b >= a ? record : prev);
  }
  return [...map.values()];
}

const nodeRecords = dedupeBy(readJsonl(NODES), n => n.id);
const activeNodes = nodeRecords.filter(n => n.active !== false);
const nodeIds = new Set(activeNodes.map(n => n.id));

if (!nodeIds.has(HUB)) {
  console.error(`Think Bank ensure-links failed: hub node "${HUB}" is not an active node.`);
  process.exit(1);
}

const edgeRecords = dedupeBy(
  readJsonl(EDGES).map(edge => ({
    from: edge.from,
    to: edge.to,
    rel: edge.rel || edge.relation || edge.type || 'relates-to',
    active: edge.active !== false,
  })),
  e => `${e.from}|${e.to}|${e.rel}`,
);

const activeEdges = edgeRecords.filter(e => e.active !== false
  && nodeIds.has(e.from)
  && nodeIds.has(e.to));

const degree = Object.fromEntries([...nodeIds].map(id => [id, 0]));
for (const edge of activeEdges) {
  degree[edge.from] += 1;
  degree[edge.to] += 1;
}

const isolated = activeNodes
  .map(n => n.id)
  .filter(id => id !== HUB && degree[id] === 0);

if (!isolated.length) {
  console.log(`Think Bank links OK: ${activeNodes.length} active nodes, 0 unlinked.`);
  process.exit(0);
}

console.log(`Think Bank ensure-links: ${isolated.length} unlinked node(s) → hub "${HUB}"`);
isolated.forEach(id => console.log(`  - ${id}`));

if (!write) {
  console.log('Dry run. Re-run with --write to append hub edges.');
  process.exit(0);
}

const today = new Date().toISOString().slice(0, 10);
const lines = isolated.map(id => JSON.stringify({
  from: id,
  to: HUB,
  rel: 'relates-to',
  source: 'auto-ensure-links',
  created: today,
  updated: today,
}));

appendFileSync(EDGES, `${lines.join('\n')}\n`);
console.log(`Appended ${lines.length} hub edge(s) to .claude/think-bank.edges.jsonl`);

if (staged) {
  execFileSync('git', ['add', '--', '.claude/think-bank.edges.jsonl'], { cwd: ROOT });
  console.log('Staged .claude/think-bank.edges.jsonl');
}
