// One-time migration: adds tier (1/2/3) and triggers[] to every node in think-bank.json,
// and inserts a machine{} block (summary + inventory) for the card generator.
// Run: node .claude/hooks/think-bank-migrate-tiers.mjs
// Safe to delete after running.

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = process.env.CLAUDE_PROJECT_DIR || '.';
const PATH = `${ROOT}/.claude/think-bank.json`;
const data = JSON.parse(readFileSync(PATH, 'utf8'));

// ── Tier 1: apply to every session, unconditionally ──────────────────────────
const TIER1 = new Set([
  'bcs-north-star',
  'dark-luxury-aesthetic',
  'three-tier-architecture',
  'authenticity-as-moat',
  'algo-not-bot',
  'copy-style-goal',
  'no-unnecessary-icons',
  'default-to-smaller-text',
  'density-is-a-feature',
  'placeholder-token-system',
  'no-build-step-static',
  'branch-isolation-posture',
  'verify-in-a-real-browser',
  'member-journey-funnel',
  'always-bank-every-self-grade',
  'persist-self-grades',
]);

// ── Tier 2: inject when session context matches a trigger keyword ─────────────
const TRIGGERS = {
  'bcs-replay-engine':               ['track-record', 'replay', 'simulator', 'bcs-replay'],
  'track-record-two-models':         ['track-record', 'replay', 'simulator', 'performance'],
  'performance-numbers-must-be-fenced': ['track-record', 'performance', 'simulator', 'legal'],
  'modeled-disclaimer-outside-the-skin': ['track-record', 'simulator', 'legal', 'disclaimer', 'modeled'],
  'modeled-replay-is-substantiated': ['track-record', 'simulator', 'replay', 'modeled'],
  'dont-hardcode-derived-data':      ['dates', 'data', 'labels', 'hardcode'],
  'signal-pages-six-structure':      ['signal', 'ticker', 'landing', 'aapl', 'amzn', 'meta', 'nvda', 'spy', 'tsla'],
  'signal-pages-as-landing-pages':   ['signal', 'landing', 'conversion', 'paid'],
  'six-ticker-depth':                ['signal', 'ticker', 'googl', 'msft', 'expansion'],
  'member-portal-features':          ['dashboard', 'journal', 'planner', 'member', 'portal'],
  'member-retention-value-stack':    ['member', 'retention', 'tools', 'journal', 'planner'],
  'seo-guide-page-strategy':         ['guide', 'seo', 'organic', 'acquisition'],
  'guide-pages-auth-loads-late':     ['guide', 'auth', 'member', 'security'],
  'supabase-single-client':          ['supabase', 'auth', 'client', 'import', 'database'],
  'supabase-auth-cutover':           ['supabase', 'auth', 'membership', 'login', 'profiles'],
  'dual-admin-check':                ['admin', 'auth', 'staff', 'security', 'bcs-site-staff'],
  'backend-secrets-fail-open':       ['backend', 'flask', 'admin', 'security', 'secret'],
  'client-gating-hides-ui-not-source': ['auth', 'gating', 'staff', 'admin', 'security'],
  'migrations-append-only':          ['migration', 'supabase', 'database', 'schema', 'sql'],
  'edge-functions-never-auto':       ['edge-function', 'deploy', 'stripe', 'supabase', 'function'],
  'stripe-payment-stack':            ['stripe', 'payment', 'checkout', 'subscription', 'member'],
  'nav-footer-injection':            ['nav', 'footer', 'navigation', 'nav-component'],
  'overflow-x-clip-rule':            ['css', 'overflow', 'sticky', 'clip'],
  'crm-internal':                    ['crm', 'email', 'staff', 'resend'],
  'telegram-signal-delivery':        ['telegram', 'signal', 'algo', 'delivery'],
  'due-diligence-trust-builder':     ['due-diligence', 'dd', 'trust', 'credibility'],
  'software-factory-goal':           ['agent', 'automation', 'factory', 'ship', 'command'],
  'agents-command-center-goal':      ['agents', 'ops', 'command-center', 'control-plane'],
  'hygiene-scan-pipeline':           ['hygiene', 'scan', 'report', 'codehygiene'],
  'weekly-ops-cadence':              ['legal', 'hygiene', 'schedule', 'weekly', 'ops'],
  'authenticity-refactor':           ['testimonial', 'social-proof', 'signal-log', 'fabricated'],
};

// ── machine block: BCS summary + feature inventory for the card ───────────────
const machine = {
  summary: "Blue Chip Signals (BCS) is a premium algorithmic options trading signal service — signals delivered via Telegram by 'the Algo' (never 'bot') across 6 large-cap tickers: AAPL, AMZN, META, NVDA, SPY, TSLA. Website is the sales funnel + member portal, built as static HTML/CSS/JS on GitHub Pages (no bundler) backed by Railway Flask + Supabase (Postgres + Auth + Edge Functions) + Stripe. One founder; active members; signals are real including losers — authenticity is the brand.",
  inventory: [
    "6 signal pages: pages/signals/{ticker}-signal.html — conversion landing pages (AAPL/AMZN/META/NVDA/SPY/TSLA)",
    "17 guide pages: pages/guides/ — SEO acquisition + member-gated education",
    "Member portal: dashboard (live signal card + activity wheel + fear/greed), signal-history, trade-planner, trading-journal (3.7k lines, flagship), account",
    "CRM: crm/ — internal staff only, Supabase + Resend email, not member-facing",
    "Track record: track-record.html — measured headline stats + modeled Risk Simulator (bcs-replay.mjs, 54-assertion test suite)",
    "Agents Command Center: /agents/ — staff ops control plane, realtime Supabase, gold-glassmorphism UI",
    "Nav/footer: runtime JS injection via nav-component.js / footer-component.js — never hardcode HTML",
  ],
};

// ── Apply tier + triggers to every node ──────────────────────────────────────
let t1 = 0, t2 = 0, t3 = 0;
data.nodes = data.nodes.map(n => {
  const tier = TIER1.has(n.id) ? 1 : TRIGGERS[n.id] ? 2 : 3;
  const triggers = TRIGGERS[n.id] ?? [];
  if (tier === 1) t1++;
  else if (tier === 2) t2++;
  else t3++;
  return { ...n, tier, triggers };
});

data.machine = machine;
data.updated = new Date().toISOString().slice(0, 10);

writeFileSync(PATH, JSON.stringify(data, null, 2));
console.log(`✓ think-bank.json updated — tier1:${t1}  tier2:${t2}  tier3:${t3}  total:${data.nodes.length}`);
