#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const graphPath = resolve(process.argv[2] || '.claude/think-bank.json');
const graph = JSON.parse(readFileSync(graphPath, 'utf8'));
const health = graph.machine?.health;
const retired = graph.machine?.retired || { nodes: [], edges: [] };

if (!health) {
  console.error('Think Bank health check failed: machine.health is missing.');
  process.exit(1);
}

const failures = [];
const nodeIds = new Set((graph.nodes || []).map(node => node.id));
const categoryIds = new Set((graph.categories || []).map(category => category.id));

if (!graph.nodes?.length) failures.push('active graph has no nodes');
if (health.isolatedNodes !== 0) failures.push(`${health.isolatedNodes} active thoughts are unlinked`);
if (health.orphanEdgesSkipped !== 0) failures.push(`${health.orphanEdgesSkipped} active source links are unresolved`);
if (health.componentCount !== 1) failures.push(`active graph has ${health.componentCount} components`);
if (health.largestComponentCoverage !== 100) failures.push(`main-web coverage is ${health.largestComponentCoverage}%`);
if ((health.tierCounts?.[1] || 0) > (health.tier1Limit || 15)) failures.push('tier 1 exceeds its attention cap');
if (health.compactNamesOver42 !== 0) failures.push(`${health.compactNamesOver42} compact titles exceed 42 characters`);
if ((graph.nodes || []).some(node => !node.id || !node.name || !node.learned)) failures.push('an active node is missing id, name, or learned text');
if ((graph.nodes || []).some(node => ![1, 2, 3].includes(node.tier))) failures.push('an active node has an invalid tier');
const nodesWithUndefinedCategories = (graph.nodes || [])
  .filter(node => !categoryIds.has(node.category))
  .map(node => `${node.id} (${node.category || 'missing'})`);
if (nodesWithUndefinedCategories.length) {
  failures.push(`active nodes have undefined categories: ${nodesWithUndefinedCategories.join(', ')}`);
}
if ((graph.edges || []).some(edge => !nodeIds.has(edge.from) || !nodeIds.has(edge.to) || !edge.rel)) failures.push('an active edge has an invalid endpoint or relation');
if ((retired.nodes || []).some(node => !node.id || !node.reason || !node.supersededBy)) failures.push('a retired node lacks its reason or canonical successor');
if ((retired.edges || []).some(edge => !edge.from || !edge.to || !edge.rel || !edge.reason)) failures.push('a retired edge lacks its identity or reason');

if (failures.length) {
  console.error('Think Bank health check failed:');
  failures.forEach(failure => console.error(`  - ${failure}`));
  process.exit(1);
}

console.log(`Think Bank health OK: ${health.nodeCount} active thoughts, ${health.edgeCount} links, 100% connected, 0 unresolved.`);
console.log(`Source history preserved: ${health.retiredNodes || 0} archived thoughts, ${health.retiredEdges || 0} retired links.`);
