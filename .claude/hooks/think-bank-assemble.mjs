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

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const CLAUDE = join(REPO_ROOT, '.claude');

const NODES_JSONL = join(CLAUDE, 'think-bank.nodes.jsonl');
const EDGES_JSONL = join(CLAUDE, 'think-bank.edges.jsonl');
const CATS_JSONL  = join(CLAUDE, 'think-bank.categories.jsonl');
const OUT         = join(CLAUDE, 'think-bank.json');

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

const CATEGORY_ALIASES = {
  debug: 'bug',
};

const RELATION_ALIASES = {
  related: 'relates-to',
  'related-to': 'relates-to',
  reinforces: 'supports',
  sharpens: 'refines',
  extends: 'refines',
  'extends-rule': 'refines',
  'sibling-css-gotcha': 'sibling',
  'discovered-in-same-session': 'relates-to',
};

const TITLE_STOP_WORDS = new Set(['should', 'must', 'its', 'own']);
const TITLE_ACRONYMS = new Map([
  ['ai', 'AI'], ['api', 'API'], ['bcs', 'BCS'], ['ci', 'CI'], ['cls', 'CLS'],
  ['crm', 'CRM'], ['css', 'CSS'], ['dom', 'DOM'], ['e2e', 'E2E'], ['faq', 'FAQ'],
  ['html', 'HTML'], ['js', 'JS'], ['json', 'JSON'], ['jsonl', 'JSONL'], ['lcp', 'LCP'],
  ['mcp', 'MCP'], ['og', 'OG'], ['pkce', 'PKCE'], ['pr', 'PR'], ['qa', 'QA'],
  ['rls', 'RLS'], ['seo', 'SEO'], ['sql', 'SQL'], ['svg', 'SVG'], ['ttfb', 'TTFB'],
  ['ui', 'UI'], ['url', 'URL'], ['ux', 'UX'],
]);
const TITLE_OVERRIDES = new Map([
  ['autonomous-scheduled-tasks-validate-secrets-first', 'Scheduled Tasks Validate Secrets'],
  ['fixed-overlays-need-viewport-containing-block', 'Fixed Overlay Viewport Scope'],
  ['global-nav-selector-collides-with-local-nav', 'Global and Local Nav Collision'],
  ['inspect-data-model-before-writing-the-query', 'Inspect Data Before Querying'],
  ['shared-working-tree-collisions-need-isolation', 'Shared Worktree Isolation'],
]);

function compactTitle(node) {
  if (node.shortName) return node.shortName;
  if (TITLE_OVERRIDES.has(node.id)) return TITLE_OVERRIDES.get(node.id);
  const source = String(node.id || node.name || 'Untitled thought')
    .replace(/^(?:perf|hygiene-edge)-\d{4}-\d{2}-\d{2}-/, '')
    .replace(/^\d{4}-\d{2}-\d{2}-/, '');
  const words = source.split('-').filter(Boolean);
  const compact = words.filter((word, index) => index === 0 || !TITLE_STOP_WORDS.has(word));
  return compact.map((word, index) => {
    const lower = word.toLowerCase();
    if (TITLE_ACRONYMS.has(lower)) return TITLE_ACRONYMS.get(lower);
    if (index > 0 && ['and', 'for', 'from', 'in', 'of', 'on', 'to', 'vs', 'with'].includes(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(' ');
}

function normalizeNode(node) {
  const category = CATEGORY_ALIASES[node.category] || node.category;
  return { ...node, category, tier: node.tier ?? 3, shortName: compactTitle(node) };
}

function normalizeEdge(edge) {
  const raw = edge.rel || edge.relation || edge.type || 'relates-to';
  return {
    from: edge.from,
    to: edge.to,
    rel: RELATION_ALIASES[raw] || raw,
    active: edge.active !== false,
    updated: edge.updated || edge.created || '',
    reason: edge.reason || '',
  };
}

function graphHealth(nodes, edges, orphanEdges, categoryAliasCount, retiredNodes, retiredEdges) {
  const degrees = Object.fromEntries(nodes.map(node => [node.id, 0]));
  const adjacency = Object.fromEntries(nodes.map(node => [node.id, []]));
  for (const edge of edges) {
    degrees[edge.from] += 1;
    degrees[edge.to] += 1;
    adjacency[edge.from].push(edge.to);
    adjacency[edge.to].push(edge.from);
  }

  const seen = new Set();
  const componentSizes = [];
  for (const node of nodes) {
    if (seen.has(node.id)) continue;
    const pending = [node.id];
    let size = 0;
    seen.add(node.id);
    while (pending.length) {
      const current = pending.pop();
      size += 1;
      for (const neighbor of adjacency[current]) {
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        pending.push(neighbor);
      }
    }
    componentSizes.push(size);
  }
  componentSizes.sort((a, b) => b - a);

  const tierCounts = { 1: 0, 2: 0, 3: 0 };
  nodes.forEach(node => { tierCounts[node.tier ?? 3] = (tierCounts[node.tier ?? 3] || 0) + 1; });
  const isolatedNodes = nodes.filter(node => degrees[node.id] === 0).length;
  const fullNamesOver42 = nodes.filter(node => String(node.name || '').length > 42).length;
  const compactNamesOver42 = nodes.filter(node => String(node.shortName || '').length > 42).length;
  const latestUpdate = nodes.reduce((latest, node) => {
    const date = node.updated || node.created || '';
    return date > latest ? date : latest;
  }, '');

  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    connectedNodes: nodes.length - isolatedNodes,
    isolatedNodes,
    orphanEdgesSkipped: orphanEdges.length,
    componentCount: componentSizes.length,
    largestComponent: componentSizes[0] || 0,
    largestComponentCoverage: nodes.length ? Math.round(((componentSizes[0] || 0) / nodes.length) * 100) : 0,
    relationTypes: new Set(edges.map(edge => edge.rel)).size,
    tierCounts,
    tier1Limit: 15,
    fullNamesOver42,
    compactNamesOver42,
    normalizedCategoryAliases: categoryAliasCount,
    retiredNodes: retiredNodes.length,
    retiredEdges: retiredEdges.length,
    latestUpdate,
  };
}

// Scan the repo and build the feature inventory automatically.
// Called every assemble run — always reflects the current state of the filesystem.
// No maintenance required: adding a page or edge function makes it appear automatically.
function buildInventory() {
  const ls = (dir, ext) => {
    try {
      return readdirSync(join(REPO_ROOT, dir))
        .filter(f => !ext || f.endsWith(ext))
        .sort();
    } catch { return []; }
  };

  // Public/marketing pages at repo root
  const PUBLIC_SKIP = new Set([
    'account.html','admin.html','dashboard.html','signal-history.html',
    'trade-planner.html','trading-journal.html','upgrade.html','welcome-setup.html',
    'login.html','reset-password.html','maintenance.html','think-bank.html',
  ]);
  const AUTH_PAGES   = new Set(['login.html','reset-password.html','welcome-setup.html']);
  const MEMBER_PAGES = new Set(['dashboard.html','signal-history.html','account.html','upgrade.html','trade-planner.html','trading-journal.html']);
  const ADMIN_PAGES  = new Set(['admin.html']);

  const allRoot = ls('', '.html');
  const publicPages  = allRoot.filter(f => !PUBLIC_SKIP.has(f) && !AUTH_PAGES.has(f) && !ADMIN_PAGES.has(f) && f !== 'think-bank.html');
  const authPages    = allRoot.filter(f => AUTH_PAGES.has(f));
  const memberPages  = allRoot.filter(f => MEMBER_PAGES.has(f));
  const adminPages   = allRoot.filter(f => ADMIN_PAGES.has(f));

  const signalPages = ls('pages/signals', '.html').map(f => f.replace('.html',''));
  const guidePages  = ls('pages/guides', '.html').map(f => f.replace('.html',''));

  // Edge functions: each is a subdirectory under supabase/functions (exclude _shared)
  const edgeFns = ls('supabase/functions').filter(d => !d.startsWith('_') && !d.includes('.'));

  // Staff tools
  const staffTools = [];
  if (existsSync(join(REPO_ROOT, 'crm/index.html')))    staffTools.push('crm/index.html (CRM)');
  if (existsSync(join(REPO_ROOT, 'agents/index.html'))) staffTools.push('agents/index.html (Agents Command Center, staff-gated)');

  // Migration count
  const migrationCount = ls('supabase/migrations', '.sql').length;

  return [
    `PUBLIC pages (${publicPages.length}): ${publicPages.map(f => f.replace('.html','')).join(', ')}`,
    `AUTH pages: ${authPages.map(f => f.replace('.html','')).join(', ')}`,
    `MEMBER pages (auth + paid): ${memberPages.map(f => f.replace('.html','')).join(', ')}`,
    `ADMIN pages (dual staff check): ${adminPages.map(f => f.replace('.html','')).join(', ')}`,
    `SIGNAL pages (${signalPages.length}): pages/signals/ — ${signalPages.join(', ')}`,
    `GUIDE pages (${guidePages.length}): pages/guides/ — ${guidePages.join(', ')}`,
    staffTools.length ? `STAFF tools: ${staffTools.join(', ')}` : null,
    `EDGE FUNCTIONS (${edgeFns.length}): ${edgeFns.join(', ')}`,
    `KEY JS: nav-component.js (every page nav), footer-component.js, supabase-auth-check.js, supabase-member-access.js, supabase-browser.js (single Supabase client), bcs-replay.mjs (risk replay engine), config.js (%%PLACEHOLDER%% tokens only)`,
    `BACKEND: backend/main_flask.py (Railway/Python Flask), ${migrationCount} Supabase migrations`,
    `AGENT SYSTEM: agent_system/scanner/ (producer), agent_system/controller/ (router), .claude/agents/ (Claude Code subagent defs)`,
  ].filter(Boolean);
}

const categories = dedupeBy(readJsonl(CATS_JSONL), c => c.id);
const nodeRecords = dedupeBy(readJsonl(NODES_JSONL), n => n.id);
const retiredNodes = nodeRecords.filter(node => node.active === false);
const rawNodes   = nodeRecords.filter(node => node.active !== false);
const nodes      = rawNodes.map(normalizeNode);
const categoryAliasCount = rawNodes.filter(node => CATEGORY_ALIASES[node.category]).length;
const nodeIds    = new Set(nodes.map(node => node.id));
const edgeRecords = dedupeBy(
  readJsonl(EDGES_JSONL).map(normalizeEdge),
  edge => `${edge.from}|${edge.to}|${edge.rel}`,
);
const retiredEdges = edgeRecords.filter(edge => edge.active === false);
const edgeCandidates = edgeRecords.filter(edge => edge.active !== false);
const orphanEdges = edgeCandidates.filter(edge => !nodeIds.has(edge.from) || !nodeIds.has(edge.to));
const edges = edgeCandidates
  .filter(edge => nodeIds.has(edge.from) && nodeIds.has(edge.to))
  .map(({ from, to, rel }) => ({ from, to, rel }));

const machine = {
  summary: 'See CLAUDE.md.',
  inventory: buildInventory(),
  health: graphHealth(nodes, edges, orphanEdges, categoryAliasCount, retiredNodes, retiredEdges),
  retired: {
    nodes: retiredNodes.map(node => ({
      id: node.id,
      reason: node.reason || '',
      supersededBy: node.supersededBy || null,
    })),
    edges: retiredEdges.map(edge => ({
      from: edge.from,
      to: edge.to,
      rel: edge.rel,
      reason: edge.reason || '',
    })),
  },
};

const data = { categories, nodes, edges, machine };
writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n');
console.log(`[assemble] wrote ${OUT} — ${categories.length} categories, ${nodes.length} nodes, ${edges.length} edges`);
