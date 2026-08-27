#!/usr/bin/env node
/**
 * Auto-merge the scheduled routines' pull requests into main.
 *
 * The routines (perf-optimize, hygiene, distill, legal, operator-review) each open a
 * PR and stop, per the CLAUDE.md front-door rule. Their PRs are almost entirely
 * append-only bookkeeping under .claude/, so they pile up waiting on a human merge and
 * conflict with each other on the same handful of state files. This sweep lands them.
 *
 * For each qualifying PR, oldest first:
 *   1. gate on branch prefix   — only the scheduled routines, never an interactive branch
 *   2. gate on changed paths   — anything on the sensitive surface parks for a human
 *   3. gate on the PR's own CI — must be green on its head commit
 *   4. merge main in locally, resolving the known append-only state files
 *   5. re-run the fast guards on the merged tree
 *   6. push the branch, then merge it to main with a merge commit
 *
 * A PR that fails any gate is left open, labelled, and reported. Nothing is force-pushed
 * and nothing is closed.
 *
 * Usage:
 *   node scripts/merge-routine-prs.mjs [--dry-run] [--limit N] [--pr N]
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

// Branches the scheduled routines publish from. Interactive sessions (claude/, grok/,
// codex/, frontend-builder/, debug_agent/, ux_agent/) are deliberately excluded — those
// carry real feature work and a human should look at them.
const ROUTINE_BRANCH_PREFIXES = [
  'perf_agent/',
  'operator_review/',
  'distill/',
  'legal/',
  'codehygiene/',
  'fix/hygiene-',
  'chore/hygiene',
  'chore/reports',
  'hygiene-scan-',
];

// Touching any of these parks the PR for a human, even though it is on a branch.
// Mirrors the CLAUDE.md front-door carve-outs: security/auth, migrations, edge
// functions, secrets, the trading/replay engine, backend, and CI itself.
const SENSITIVE_PATHS = [
  /^supabase\//,
  /^backend\//,
  /^agent_system\//,
  /^\.github\//,
  /^assets\/js\/config\.js$/,
  /^assets\/js\/supabase-auth-check\.js$/,
  /^assets\/js\/supabase-member-access\.js$/,
  /^assets\/js\/nav-component\.js$/,
  /^src\/lib\//,
  /^assets\/js\/bcs-replay\.mjs$/,
  /^scripts\/replay-fixture-206\.json$/,
  /^admin\.html$/,
  /^assets\/(js|css)\/pages\/admin/,
  /(^|\/)\.env/,
];

// Changed paths worth calling out in the report even though they are allowed through.
const NOTABLE_PATHS = [/^CLAUDE\.md$/, /^AGENTS\.md$/, /^index\.html$/];

// Conflicts this sweep knows how to resolve. Anything else parks the PR.
const ROTATION_STATE = /^\.claude\/[a-z-]+-state\.json$/;                 // perf-state, hygiene-state, distill-state
const APPEND_ONLY_TEXT = [
  /^\.claude\/agents\/memory\/.+\.md$/,
  /^\.claude\/self-grades\.md$/,
  /^\.claude\/(grok|codex)\/.+-self-grades\.md$/,
  /^\.claude\/operator-profile\.md$/,
  /^\.claude\/reports\//,
];

// Fast guards re-run against the merged tree. The PR's own CI already covered its head
// commit; these catch damage introduced by the merge resolution itself.
const GUARDS = [
  ['npm', ['run', '--silent', 'verify:think-bank']],
  ['node', ['scripts/legal-guards.mjs']],
  ['bash', ['scripts/check-secrets.sh']],
];

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const LIMIT = numericFlag('--limit') ?? Infinity;
const ONLY_PR = numericFlag('--pr');

function numericFlag(name) {
  const i = args.indexOf(name);
  if (i === -1 || !args[i + 1]) return null;
  const n = Number(args[i + 1]);
  return Number.isFinite(n) ? n : null;
}

function run(cmd, cmdArgs, { allowFail = false } = {}) {
  try {
    return execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    if (allowFail) return null;
    const detail = [err.stdout, err.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`${cmd} ${cmdArgs.join(' ')} failed:\n${detail || err.message}`);
  }
}

/**
 * `gh pr checks` exits non-zero when a check is failing or pending, so its verdict
 * arrives on stdout alongside a failure code. Reading only the success path would
 * silently turn "CI red" into "no checks found".
 */
function runCapture(cmd, cmdArgs) {
  try {
    return execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    return typeof err.stdout === 'string' ? err.stdout.trim() : '';
  }
}

const git = (...a) => run('git', a);
const gitTry = (...a) => run('git', a, { allowFail: true });
const gh = (...a) => run('gh', a);

function isRoutineBranch(branch) {
  return ROUTINE_BRANCH_PREFIXES.some(p => branch.startsWith(p));
}

function matchAny(patterns, value) {
  return patterns.some(p => p.test(value));
}

/**
 * Merge two rotation-state files (perf-state.json, hygiene-state.json, ...).
 *
 * These track a staged sweep: `visited` names the sections done this cycle, `clean_log`
 * accumulates one receipt per run, and completing the checklist resets both under a new
 * `cycle_start`. Two branches editing them concurrently is the normal case.
 *
 * Rules:
 *   - the side with the newer cycle_start owns cycle_start and visited (its reset is the
 *     later fact); equal cycle_start means the same cycle, so visited is the union
 *   - clean_log receipts are never dropped, only re-sorted newest-first
 *   - if the newer side archived the finished cycle (a `cycle_N_final_clean_log` key),
 *     its empty clean_log is a deliberate reset — fold the older side's receipts into
 *     that archive rather than rehydrating the fresh cycle's log
 */
function mergeRotationState(ours, theirs) {
  const oursNewer = (ours.cycle_start ?? '') >= (theirs.cycle_start ?? '');
  const [newer, older] = oursNewer ? [ours, theirs] : [theirs, ours];
  const merged = { ...newer };

  const archiveKey = Object.keys(newer).find(k => /^cycle_\d+_final_clean_log$/.test(k));
  const sameCycle = ours.cycle_start === theirs.cycle_start;

  if (!sameCycle && archiveKey) {
    merged[archiveKey] = dedupeByDate([...(newer[archiveKey] ?? []), ...(older.clean_log ?? [])]);
    merged.clean_log = newer.clean_log ?? [];
  } else {
    merged.clean_log = dedupeByDate([...(ours.clean_log ?? []), ...(theirs.clean_log ?? [])]);
  }

  if (sameCycle) {
    const order = merged.checklist ?? [];
    const seen = new Set([...(ours.visited ?? []), ...(theirs.visited ?? [])]);
    merged.visited = [
      ...order.filter(s => seen.has(s)),
      ...[...seen].filter(s => !order.includes(s)).sort(),
    ];
  }
  return merged;
}

function dedupeByDate(entries) {
  const seen = new Set();
  const out = [];
  for (const e of entries) {
    if (!seen.has(e)) { seen.add(e); out.push(e); }
  }
  // Every receipt starts with its ISO date, so a plain descending sort is chronological.
  return out.sort((a, b) => String(b).slice(0, 10).localeCompare(String(a).slice(0, 10)));
}

function resolveRotationState(path) {
  const ours = JSON.parse(git('show', `:2:${path}`));
  const theirs = JSON.parse(git('show', `:3:${path}`));
  const merged = mergeRotationState(ours, theirs);
  writeFileSync(path, `${JSON.stringify(merged, null, 2)}\n`);
  return `cycle_start=${merged.cycle_start} visited=${(merged.visited ?? []).length} clean_log=${(merged.clean_log ?? []).length}`;
}

/**
 * Split a markdown log into its lead-in text plus one chunk per `##`/`###` heading.
 *
 * Chunks are the unit these files actually change in: an agent appends a `### <date>`
 * log entry, the weekly distill rewrites the `## Operating Lessons` bullet list. Merging
 * them line-by-line is what breaks — two entries routinely share a short body line
 * ("- clean", "- Self-grade: 10/10"), so git aligns the shared line as common context
 * and leaves only the headings inside the conflict. Patching that hunk can never put the
 * body back on the right entry, because the information is outside the hunk.
 */
function parseLogChunks(text) {
  const lines = text.split('\n');
  const starts = [];
  lines.forEach((line, i) => { if (/^#{2,4}\s+\S/.test(line)) starts.push(i); });
  const header = lines.slice(0, starts[0] ?? lines.length).join('\n');
  const chunks = starts.map((start, i) => {
    const end = starts[i + 1] ?? lines.length;
    return { title: lines[start].trim(), text: lines.slice(start, end).join('\n').replace(/\n+$/, '') };
  });
  return { header, chunks };
}

/** Key a chunk by heading plus occurrence, since repeated headings are common. */
function chunkKeys(chunks) {
  const seen = new Map();
  return chunks.map(c => {
    const n = (seen.get(c.title) ?? 0) + 1;
    seen.set(c.title, n);
    return `${c.title}#${n}`;
  });
}

/**
 * Three-way merge of an append-only markdown log at chunk granularity.
 *
 * Per chunk present in the merge base: if only one side changed it, that side wins
 * (including a deletion — that is how the weekly distill prunes lessons); if both changed
 * it differently, the merge is not safe to guess at and the PR parks. Chunks new to
 * either side are appended, ours first, which is where new log entries belong.
 * Returns null when the file cannot be merged safely.
 */
function mergeLogChunks(base, ours, theirs) {
  const b = parseLogChunks(base);
  const o = parseLogChunks(ours);
  const t = parseLogChunks(theirs);

  // `value: undefined` means the chunk was deleted on the winning side, which is
  // distinct from `ok: false` (both sides edited it differently — not safe to guess).
  const pick = (baseVal, ourVal, theirVal) => {
    if (ourVal === theirVal) return { ok: true, value: ourVal };
    if (ourVal === baseVal) return { ok: true, value: theirVal };
    if (theirVal === baseVal) return { ok: true, value: ourVal };
    return { ok: false };
  };

  const header = pick(b.header, o.header, t.header);
  if (!header.ok) return null;

  const bKeys = chunkKeys(b.chunks);
  const oMap = new Map(chunkKeys(o.chunks).map((k, i) => [k, o.chunks[i].text]));
  const tMap = new Map(chunkKeys(t.chunks).map((k, i) => [k, t.chunks[i].text]));

  const out = [];
  for (const [i, key] of bKeys.entries()) {
    const merged = pick(b.chunks[i].text, oMap.get(key), tMap.get(key));
    if (!merged.ok) return null;
    if (merged.value !== undefined) out.push(merged.value);
  }
  const known = new Set(bKeys);
  for (const map of [oMap, tMap]) {
    for (const [key, text] of map) {
      if (!known.has(key)) { known.add(key); out.push(text); }
    }
  }
  return [header.value.replace(/\n+$/, ''), ...out].filter(s => s !== '').join('\n\n') + '\n';
}

/** Resolve an append-only markdown log from its three merge stages. */
function resolveAppendOnlyLog(path) {
  const stage = n => run('git', ['show', `:${n}:${path}`], { allowFail: true }) ?? '';
  const merged = mergeLogChunks(stage(1), stage(2), stage(3));
  if (merged === null) return null;
  writeFileSync(path, merged);
  return `${parseLogChunks(merged).chunks.length} chunk(s) after 3-way merge`;
}

function conflictedPaths() {
  const out = gitTry('diff', '--name-only', '--diff-filter=U');
  return out ? out.split('\n').filter(Boolean) : [];
}

function resolveConflicts() {
  const paths = conflictedPaths();
  const notes = [];
  const unresolved = [];
  for (const path of paths) {
    if (ROTATION_STATE.test(path)) {
      notes.push(`${path}: ${resolveRotationState(path)}`);
    } else if (matchAny(APPEND_ONLY_TEXT, path)) {
      const note = resolveAppendOnlyLog(path);
      if (note === null) { unresolved.push(path); continue; }
      notes.push(`${path}: ${note}`);
    } else {
      unresolved.push(path);
      continue;
    }
    git('add', path);
  }
  return { notes, unresolved };
}

function runGuards() {
  for (const [cmd, cmdArgs] of GUARDS) {
    if (cmd === 'bash' && !existsSync(cmdArgs[0])) continue;
    try {
      run(cmd, cmdArgs);
    } catch (err) {
      return `${cmd} ${cmdArgs.join(' ')}\n${err.message}`;
    }
  }
  return null;
}

function ciVerdict(number) {
  const raw = runCapture('gh', ['pr', 'checks', String(number), '--json', 'name,bucket']);
  if (!raw) return { state: 'none' };            // no checks configured or none reported yet
  let checks;
  try {
    checks = JSON.parse(raw);
  } catch {
    return { state: 'fail', detail: `could not read check status: ${raw.split('\n')[0]}` };
  }
  if (!checks.length) return { state: 'none' };
  const failing = checks.filter(c => c.bucket === 'fail');
  if (failing.length) return { state: 'fail', detail: failing.map(c => c.name).join(', ') };
  if (checks.some(c => c.bucket === 'pending')) return { state: 'pending' };
  return { state: 'pass' };
}

function park(number, reason) {
  console.log(`  PARKED: ${reason}`);
  if (DRY_RUN) return;
  run('gh', ['pr', 'edit', String(number), '--add-label', 'needs-human'], { allowFail: true });
}

function landPr(pr) {
  const { number, title, headRefName: branch } = pr;
  console.log(`\n#${number} ${branch}\n  ${title}`);

  if (!isRoutineBranch(branch)) {
    console.log('  skipped: not a scheduled-routine branch');
    return 'skipped';
  }

  const changed = gh('pr', 'diff', String(number), '--name-only').split('\n').filter(Boolean);
  const sensitive = changed.filter(f => matchAny(SENSITIVE_PATHS, f));
  if (sensitive.length) {
    park(number, `touches the sensitive surface: ${sensitive.join(', ')}`);
    return 'parked';
  }
  const notable = changed.filter(f => matchAny(NOTABLE_PATHS, f));
  if (notable.length) console.log(`  note: also changes ${notable.join(', ')}`);

  const ci = ciVerdict(number);
  if (ci.state === 'pending') {
    console.log('  skipped: CI still running, will retry next sweep');
    return 'skipped';
  }
  if (ci.state === 'fail') {
    park(number, `CI failing: ${ci.detail}`);
    return 'parked';
  }
  if (ci.state === 'none') {
    // Every PR here gets the guard jobs (changes, legal-guards, memory-flywheel), so no
    // reported check at all means something is wrong with the run, not that it is clean.
    park(number, 'no CI checks reported — cannot confirm the branch is green');
    return 'parked';
  }

  if (DRY_RUN) {
    console.log(`  would merge (${changed.length} files, CI ${ci.state})`);
    return 'dry-run';
  }

  git('fetch', '--quiet', 'origin');
  git('checkout', '--quiet', '--detach', `origin/${branch}`);

  const mergeFailed = run('git', ['merge', 'origin/main', '--no-edit'], { allowFail: true }) === null;
  if (mergeFailed) {
    const { notes, unresolved } = resolveConflicts();
    if (unresolved.length) {
      git('merge', '--abort');
      park(number, `unhandled merge conflict in ${unresolved.join(', ')}`);
      return 'parked';
    }
    notes.forEach(n => console.log(`  resolved ${n}`));
    git('commit', '--no-edit', '--quiet');
  }

  const guardFailure = runGuards();
  if (guardFailure) {
    park(number, `guard failed on the merged tree:\n${guardFailure}`);
    return 'parked';
  }

  // Build the merge commit on a detached HEAD and push it to main by ref. Checking out
  // `main` by name fails outright when any other worktree holds it, which is the normal
  // state of this repo — .claude/worktrees/* and the main checkout share one object store.
  git('push', '--quiet', 'origin', `HEAD:${branch}`);
  git('checkout', '--quiet', '--detach', 'origin/main');
  git('merge', '--no-ff', '-m', `Merge PR #${number}: ${title}`, `origin/${branch}`);
  git('push', '--quiet', 'origin', 'HEAD:main');
  git('fetch', '--quiet', 'origin');
  console.log('  MERGED');
  return 'merged';
}

function main() {
  // Restore whatever HEAD pointed at, named branch or detached commit.
  const named = git('rev-parse', '--abbrev-ref', 'HEAD');
  const startRef = named === 'HEAD' ? git('rev-parse', 'HEAD') : named;
  if (git('status', '--porcelain')) {
    console.error('Working tree is dirty. Commit or stash before running the sweep.');
    process.exit(1);
  }

  const open = JSON.parse(gh('pr', 'list', '--state', 'open', '--limit', '100',
    '--json', 'number,title,headRefName,createdAt,isDraft'))
    .filter(pr => !pr.isDraft)
    .filter(pr => (ONLY_PR ? pr.number === ONLY_PR : isRoutineBranch(pr.headRefName)))
    // Oldest first: each merge becomes the base the next one resolves against.
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, LIMIT);

  if (!open.length) {
    console.log('No routine PRs open. Nothing to do.');
    return;
  }
  console.log(`${open.length} routine PR(s) to consider${DRY_RUN ? ' (dry run)' : ''}.`);

  const tally = { merged: [], parked: [], skipped: [], 'dry-run': [] };
  for (const pr of open) {
    let outcome;
    try {
      outcome = landPr(pr);
    } catch (err) {
      gitTry('merge', '--abort');
      console.log(`  ERROR: ${err.message}`);
      park(pr.number, 'the sweep hit an error, see the run log');
      outcome = 'parked';
    }
    tally[outcome].push(pr.number);
  }

  git('checkout', '--quiet', ...(named === 'HEAD' ? ['--detach', startRef] : [startRef]));
  console.log('\n--- sweep summary ---');
  for (const [state, numbers] of Object.entries(tally)) {
    if (numbers.length) console.log(`${state}: ${numbers.map(n => `#${n}`).join(', ')}`);
  }
  if (tally.parked.length) {
    console.log('\nParked PRs are labelled needs-human and were left open, unchanged.');
    process.exitCode = 2;
  }
}

// Exported for scripts/test-merge-routine-prs.mjs; the sweep only runs when invoked directly.
export {
  mergeRotationState, mergeLogChunks, parseLogChunks, isRoutineBranch, matchAny,
  resolveConflicts, SENSITIVE_PATHS, ROTATION_STATE, APPEND_ONLY_TEXT,
};

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main();
}
