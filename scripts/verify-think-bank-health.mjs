#!/usr/bin/env node
/**
 * Think Bank health gate.
 *
 * HARD failures block ship (pages-artifact / verify:think-bank). These are real
 * data corruption risks: empty graph, missing required fields, undefined
 * categories, invalid tiers, broken retirement records.
 *
 * SOFT failures print as warnings and do NOT block ship. Connectivity debt
 * (unlinked nodes, orphan edges, multi-component web) is expected under
 * multi-PR parallel work: branches bank nodes, edges land out of order, and
 * union-merge keeps every line. Product code must still ship. Repair soft
 * issues with: node scripts/think-bank-ensure-links.mjs --write
 * then: bash .claude/hooks/think-bank.sh build
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const graphPath = resolve(process.argv[2] || '.claude/think-bank.json');
const graph = JSON.parse(readFileSync(graphPath, 'utf8'));
const health = graph.machine?.health;
const retired = graph.machine?.retired || { nodes: [], edges: [] };
const strict = process.argv.includes('--strict');

if (!health) {
  console.error('Think Bank health check failed: machine.health is missing.');
  process.exit(1);
}

const hard = [];
const soft = [];
const nodeIds = new Set((graph.nodes || []).map(node => node.id));
const categoryIds = new Set((graph.categories || []).map(category => category.id));

if (!graph.nodes?.length) hard.push('active graph has no nodes');

if ((graph.nodes || []).some(node => !node.id || !node.name || !node.learned)) {
  hard.push('an active node is missing id, name, or learned text');
}
if ((graph.nodes || []).some(node => ![1, 2, 3].includes(node.tier))) {
  hard.push('an active node has an invalid tier');
}

const nodesWithUndefinedCategories = (graph.nodes || [])
  .filter(node => !categoryIds.has(node.category))
  .map(node => `${node.id} (${node.category || 'missing'})`);
if (nodesWithUndefinedCategories.length) {
  hard.push(`active nodes have undefined categories: ${nodesWithUndefinedCategories.join(', ')}`);
}

// Edges that survived assemble already resolve both endpoints. Flag malformed ones.
if ((graph.edges || []).some(edge => !nodeIds.has(edge.from) || !nodeIds.has(edge.to) || !edge.rel)) {
  hard.push('an active edge has an invalid endpoint or relation');
}

if ((retired.nodes || []).some(node => !node.id || !node.reason || !node.supersededBy)) {
  hard.push('a retired node lacks its reason or canonical successor');
}
if ((retired.edges || []).some(edge => !edge.from || !edge.to || !edge.rel || !edge.reason)) {
  hard.push('a retired edge lacks its identity or reason');
}

if ((health.tierCounts?.[1] || 0) > (health.tier1Limit || 15)) {
  hard.push('tier 1 exceeds its attention cap');
}

// Soft: connectivity and display quality. Multi-PR out-of-order banking routinely
// creates temporary unlinked nodes; do not hold product deploys for that.
if (health.isolatedNodes !== 0) {
  soft.push(`${health.isolatedNodes} active thoughts are unlinked`);
}
if (health.orphanEdgesSkipped !== 0) {
  soft.push(`${health.orphanEdgesSkipped} active source links are unresolved (forward refs from other PRs often resolve on next merge)`);
}
if (health.componentCount !== 1) {
  soft.push(`active graph has ${health.componentCount} components`);
}
if (health.largestComponentCoverage !== 100) {
  soft.push(`main-web coverage is ${health.largestComponentCoverage}%`);
}
if (health.compactNamesOver42 !== 0) {
  soft.push(`${health.compactNamesOver42} compact titles exceed 42 characters`);
}
if ((health.autoHealedNodes || 0) > 0) {
  soft.push(`${health.autoHealedNodes} nodes were auto-linked to the web hub at assemble time`);
}

const failList = strict ? [...hard, ...soft] : hard;

if (failList.length) {
  console.error(strict
    ? 'Think Bank health check failed (--strict includes connectivity):'
    : 'Think Bank health check failed (hard / ship-blocking):');
  failList.forEach(failure => console.error(`  - ${failure}`));
  if (!strict && soft.length) {
    console.error('Soft (non-blocking) connectivity notes:');
    soft.forEach(item => console.error(`  ~ ${item}`));
    console.error('Repair: node scripts/think-bank-ensure-links.mjs --write && bash .claude/hooks/think-bank.sh build');
  }
  process.exit(1);
}

if (soft.length) {
  console.warn('Think Bank health OK for ship, with soft connectivity notes:');
  soft.forEach(item => console.warn(`  ~ ${item}`));
  console.warn('Repair when convenient: node scripts/think-bank-ensure-links.mjs --write && bash .claude/hooks/think-bank.sh build');
} else {
  console.log(`Think Bank health OK: ${health.nodeCount} active thoughts, ${health.edgeCount} links, 100% connected, 0 unresolved.`);
}
console.log(`Source history preserved: ${health.retiredNodes || 0} archived thoughts, ${health.retiredEdges || 0} retired links.`);
