#!/usr/bin/env node
/**
 * Proves connectivity debt is soft (non-blocking) while real corruption is hard.
 * Run: node scripts/test-think-bank-health-gate.mjs
 */

import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const VERIFY = resolve(ROOT, 'scripts/verify-think-bank-health.mjs');

function run(graph, extraArgs = []) {
  const dir = mkdtempSync(join(tmpdir(), 'tb-health-'));
  const path = join(dir, 'think-bank.json');
  writeFileSync(path, JSON.stringify(graph, null, 2));
  const result = spawnSync(process.execPath, [VERIFY, path, ...extraArgs], {
    encoding: 'utf8',
  });
  rmSync(dir, { recursive: true, force: true });
  return result;
}

const base = {
  categories: [{ id: 'process', name: 'Process' }],
  nodes: [
    { id: 'hub', name: 'Hub', learned: 'root', category: 'process', tier: 2 },
    { id: 'island', name: 'Island', learned: 'unlinked', category: 'process', tier: 3 },
  ],
  edges: [],
  machine: {
    health: {
      nodeCount: 2,
      edgeCount: 0,
      isolatedNodes: 2,
      orphanEdgesSkipped: 1,
      componentCount: 2,
      largestComponentCoverage: 50,
      compactNamesOver42: 0,
      tierCounts: { 1: 0, 2: 1, 3: 1 },
      tier1Limit: 15,
      retiredNodes: 0,
      retiredEdges: 0,
    },
    retired: { nodes: [], edges: [] },
  },
};

let failed = 0;

const soft = run(base);
if (soft.status !== 0) {
  console.error('expected soft connectivity debt to pass ship gate, got', soft.status, soft.stderr);
  failed = 1;
} else if (!/soft connectivity/i.test(soft.stderr + soft.stdout)) {
  console.error('expected soft connectivity warning in output');
  failed = 1;
} else {
  console.log('ok: soft connectivity does not block ship');
}

const strict = run(base, ['--strict']);
if (strict.status === 0) {
  console.error('expected --strict to fail on connectivity debt');
  failed = 1;
} else {
  console.log('ok: --strict still fails connectivity debt');
}

const corrupt = structuredClone(base);
corrupt.nodes[0].category = 'not-a-real-category';
const hard = run(corrupt);
if (hard.status === 0) {
  console.error('expected undefined category to hard-fail');
  failed = 1;
} else if (!/undefined categories/i.test(hard.stderr)) {
  console.error('expected undefined category message, got:', hard.stderr);
  failed = 1;
} else {
  console.log('ok: undefined category hard-fails ship gate');
}

const healthy = structuredClone(base);
healthy.nodes = [healthy.nodes[0]];
healthy.edges = [];
healthy.machine.health = {
  ...healthy.machine.health,
  nodeCount: 1,
  isolatedNodes: 0,
  orphanEdgesSkipped: 0,
  componentCount: 1,
  largestComponentCoverage: 100,
  tierCounts: { 1: 0, 2: 1, 3: 0 },
};
// Single node with no edges is still isolated by degree — force soft-clean numbers
// the way assemble reports a one-node graph with a self-supporting convention:
// our gate only reads machine.health fields for connectivity.
const clean = run(healthy);
if (clean.status !== 0) {
  console.error('expected clean health to pass', clean.stderr);
  failed = 1;
} else {
  console.log('ok: clean graph passes');
}

if (failed) process.exit(1);
console.log('think-bank health gate tests passed');
