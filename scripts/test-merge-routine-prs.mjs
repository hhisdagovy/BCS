#!/usr/bin/env node
/**
 * Tests for the routine auto-merge sweep's decision logic.
 *
 * The cases below are the real conflicts the 2026-08-18 backlog merge (PRs #604-#613)
 * had to resolve by hand. If the resolver regresses, a routine's rotation state silently
 * rewinds and a section gets re-scanned or skipped, so these are worth keeping honest.
 */

import {
  mergeRotationState,
  mergeLogChunks,
  parseLogChunks,
  isRoutineBranch,
  matchAny,
  SENSITIVE_PATHS,
  ROTATION_STATE,
  APPEND_ONLY_TEXT,
} from './merge-routine-prs.mjs';

let passed = 0;
const failures = [];

function check(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed += 1;
  else failures.push(`${name}\n    expected ${e}\n    actual   ${a}`);
}

// --- branch gating -----------------------------------------------------------------
for (const b of [
  'perf_agent/2026-08-16/legal-clean',
  'fix/hygiene-2026-08-15',
  'operator_review/2026-08-15',
  'distill/2026-08-16',
  'legal/2026-08-16',
  'chore/reports',
]) check(`routine branch: ${b}`, isRoutineBranch(b), true);

for (const b of [
  'claude/pr-merge-automation-446555',
  'grok/2026-07-29/win-strictly-tp1',
  'codex/2026-08-01/roadmap-base44',
  'frontend-builder/new-hero',
  'debug_agent/2026-08-02/fix',
  'main',
]) check(`interactive branch: ${b}`, isRoutineBranch(b), false);

// --- sensitive-path gating ---------------------------------------------------------
for (const f of [
  'supabase/migrations/20260318_add_table.sql',
  'supabase/functions/telegram-bot/index.ts',
  'backend/main_flask.py',
  'assets/js/config.js',
  'assets/js/supabase-auth-check.js',
  'assets/js/nav-component.js',
  'src/lib/supabase-browser.js',
  'assets/js/bcs-replay.mjs',
  'admin.html',
  'assets/js/pages/admin-app.js',
  '.github/workflows/deploy.yml',
  'agent_system/controller/main.py',
]) check(`sensitive: ${f}`, matchAny(SENSITIVE_PATHS, f), true);

for (const f of [
  '.claude/perf-state.json',
  '.claude/reports/perf-2026-08-16.md',
  'assets/css/news-style.css',
  'index.html',
  'CLAUDE.md',
  'pages/guides/aapl-product-cycles.html',
  'scripts/operator-mine.mjs',
]) check(`not sensitive: ${f}`, matchAny(SENSITIVE_PATHS, f), false);

// --- conflict classification -------------------------------------------------------
check('perf-state is rotation state', ROTATION_STATE.test('.claude/perf-state.json'), true);
check('hygiene-state is rotation state', ROTATION_STATE.test('.claude/hygiene-state.json'), true);
check('think-bank.json is not rotation state', ROTATION_STATE.test('.claude/think-bank.json'), false);
check('agent memory is append-only',
  matchAny(APPEND_ONLY_TEXT, '.claude/agents/memory/codehygiene.md'), true);
check('self-grades is append-only', matchAny(APPEND_ONLY_TEXT, '.claude/self-grades.md'), true);
check('index.html is not append-only', matchAny(APPEND_ONLY_TEXT, 'index.html'), false);

// --- rotation state: same cycle on both sides (PR #608 shape) ----------------------
// Two hygiene runs in the same cycle visited different sections. Neither may be lost.
{
  const checklist = ['backend', 'edge', 'auth-js', 'admin-pages', 'member-pages', 'js', 'crm', 'css'];
  const merged = mergeRotationState(
    { checklist, cycle_start: '2026-08-10', visited: ['backend', 'edge', 'js'], clean_log: ['2026-08-14 js: clean'] },
    { checklist, cycle_start: '2026-08-10', visited: ['backend', 'auth-js'], clean_log: ['2026-08-13 auth-js: clean'] },
  );
  check('same cycle keeps cycle_start', merged.cycle_start, '2026-08-10');
  check('same cycle unions visited in checklist order', merged.visited,
    ['backend', 'edge', 'auth-js', 'js']);
  check('same cycle keeps both receipts newest-first', merged.clean_log,
    ['2026-08-14 js: clean', '2026-08-13 auth-js: clean']);
}

// --- rotation state: one side advanced the cycle (PR #609 shape) -------------------
// The branch was cut before the cycle completed; main already reset. The reset wins,
// but the branch's receipt still has to survive.
{
  const checklist = ['home', 'pricing', 'guides', 'legal'];
  const merged = mergeRotationState(
    { checklist, cycle_start: '2026-07-23', visited: ['home', 'pricing', 'guides'], clean_log: ['2026-08-15 guides: clean'] },
    { checklist, cycle_start: '2026-08-14', visited: [], clean_log: ['2026-08-14 legal: clean'] },
  );
  check('newer cycle_start wins', merged.cycle_start, '2026-08-14');
  check('newer side owns visited', merged.visited, []);
  check('receipts from the stale side survive', merged.clean_log,
    ['2026-08-15 guides: clean', '2026-08-14 legal: clean']);
}

// --- rotation state: the newer side archived the finished cycle (PR #611 shape) ----
// A deliberate reset. Rehydrating clean_log here would have undone it, which is exactly
// the bug this case exists to prevent.
{
  const checklist = ['home', 'legal'];
  const merged = mergeRotationState(
    {
      checklist,
      cycle_start: '2026-08-16',
      visited: [],
      clean_log: [],
      cycle_4_final_clean_log: ['2026-08-16 legal: clean', '2026-07-24 home: clean'],
    },
    { checklist, cycle_start: '2026-08-14', visited: [], clean_log: ['2026-08-14 legal: clean'] },
  );
  check('archive case keeps the reset', merged.clean_log, []);
  check('archive case keeps the new cycle_start', merged.cycle_start, '2026-08-16');
  check('archive case folds the older log into the archive', merged.cycle_4_final_clean_log,
    ['2026-08-16 legal: clean', '2026-08-14 legal: clean', '2026-07-24 home: clean']);
}

// --- rotation state: identical receipts are not duplicated ------------------------
{
  const merged = mergeRotationState(
    { checklist: [], cycle_start: '2026-08-10', visited: [], clean_log: ['2026-08-10 css: clean'] },
    { checklist: [], cycle_start: '2026-08-10', visited: [], clean_log: ['2026-08-10 css: clean'] },
  );
  check('duplicate receipts collapse', merged.clean_log, ['2026-08-10 css: clean']);
}

// --- markdown log: both sides appended a different entry -------------------------
// The case that broke a line-level union: both entries end in the same "- clean" body
// line, so git leaves only the headings inside the conflict hunk and the shared line
// sits outside it. Patching the hunk cannot put the body back on the right entry.
{
  const base = '# log\n';
  const ours = '# log\n\n### 2026-08-18 pricing\n- clean\n';
  const theirs = '# log\n\n### 2026-08-17 legal\n- clean\n';
  const merged = mergeLogChunks(base, ours, theirs);
  check('both entries survive', parseLogChunks(merged).chunks.map(c => c.title),
    ['### 2026-08-18 pricing', '### 2026-08-17 legal']);
  check('each entry keeps its own body',
    parseLogChunks(merged).chunks.map(c => c.text.split('\n')[1]), ['- clean', '- clean']);
}

// --- markdown log: one side edits in place, the other appends (PR #612 shape) -----
// The weekly distill sharpens Operating Lessons near the top while an agent appends a
// log entry at the bottom. Both must land, and the edited lesson must stay in place.
{
  const base = '# memory\n\n## Operating Lessons\n- old lesson\n\n## Log\n\n### 2026-08-01 run\n- done\n';
  const ours = '# memory\n\n## Operating Lessons\n- sharpened lesson\n\n## Log\n\n### 2026-08-01 run\n- done\n';
  const theirs = `${base}\n### 2026-08-18 run\n- done\n`;
  const merged = mergeLogChunks(base, ours, theirs);
  check('in-place edit and append both land', parseLogChunks(merged).chunks.map(c => c.title),
    ['## Operating Lessons', '## Log', '### 2026-08-01 run', '### 2026-08-18 run']);
  check('the edited lesson keeps its position and its new text',
    parseLogChunks(merged).chunks[0].text, '## Operating Lessons\n- sharpened lesson');
}

// --- markdown log: a side deletes a chunk (distill demoting a lesson) -------------
{
  const base = '# memory\n\n## Lessons\n- a\n\n### entry one\n- x\n';
  const ours = '# memory\n\n## Lessons\n- a\n';
  const merged = mergeLogChunks(base, ours, base);
  check('a one-sided deletion is honoured', parseLogChunks(merged).chunks.map(c => c.title),
    ['## Lessons']);
}

// --- markdown log: both sides edit the same chunk differently -> park -------------
{
  const base = '# memory\n\n## Lessons\n- a\n';
  const ours = '# memory\n\n## Lessons\n- b\n';
  const theirs = '# memory\n\n## Lessons\n- c\n';
  check('conflicting edits to one chunk are not guessed at',
    mergeLogChunks(base, ours, theirs), null);
}

// --- markdown log: repeated headings stay distinct --------------------------------
// codehygiene.md really does carry five separate entries titled the same thing.
{
  const base = '# log\n';
  const ours = '# log\n\n### same day\n- first\n\n### same day\n- second\n';
  const merged = mergeLogChunks(base, ours, base);
  check('duplicate headings are kept as separate entries',
    parseLogChunks(merged).chunks.map(c => c.text.split('\n')[1]), ['- first', '- second']);
}

if (failures.length) {
  console.error(`FAIL — ${failures.length} of ${passed + failures.length} assertions failed:\n`);
  failures.forEach(f => console.error(`  - ${f}\n`));
  process.exit(1);
}
console.log(`PASS — ${passed}/${passed} assertions.`);
