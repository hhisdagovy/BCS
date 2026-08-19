#!/usr/bin/env node
// operator-mine.mjs — passive half of the Operator Model (see .claude/operator-profile.md).
//
// Self-grades already record every time the user corrected me ("had to ask twice",
// "user caught both", "course-correcting", "should have proposed"). This script scans
// .claude/self-grades.md for that correction language and emits CANDIDATE operator
// signals — tendencies I may have logged as a grade but forgot to promote into the model.
//
// It only proposes. Promotion into think-bank.json (source: "operator-signal") stays a
// judgment call so the model never fills with noise.
//
//   node scripts/operator-mine.mjs
//   node scripts/operator-mine.mjs --since 2026-06-20
//
// Run on a cadence (or fold into the weekly ops batch). Read-only.

import { readFileSync } from 'node:fs';

const ROOT = process.env.CLAUDE_PROJECT_DIR || '.';
const args = process.argv.slice(2);
const sinceIdx = args.indexOf('--since');
const since = sinceIdx >= 0 ? args[sinceIdx + 1] : null;

// Phrases that mark a moment the user steered me — i.e. a tendency revealed.
const SIGNALS = [
  /had to ask twice/i,
  /user (?:caught|proposed|suggested|had to)/i,
  /course[- ]correct/i,
  /should have (?:proposed|led|asked|caught|flagged)/i,
  /the user (?:explicitly )?asked/i,
  /under[- ]reach/i,
  /skipped (?:the )?self[- ]grad/i,
  /user wants|user prefers|user dislikes|user hates/i,
];

let md;
try {
  md = readFileSync(`${ROOT}/.claude/self-grades.md`, 'utf8');
} catch {
  console.error('No .claude/self-grades.md found.');
  process.exit(0);
}

// Split into dated entries. The grade log has used ##, ###, and "- Date:" headings over
// time — accept all of them. (A heading level the parser does not know silently folds
// every later entry into the previous one, which made --since filter out six weeks of
// real signal before 2026-08-15.)
const lines = md.split('\n');
const entries = [];
let cur = null;
const dateRe = /(\d{4}-\d{2}-\d{2})/;
const headingRe = /^(#{2,4})\s+\d{4}-\d{2}-\d{2}/;
for (const line of lines) {
  if (headingRe.test(line) || /^- Date:/.test(line)) {
    if (cur) entries.push(cur);
    const d = (line.match(dateRe) || [])[1] || null;
    cur = { date: d, title: line.replace(/^#{2,4}\s*/, '').trim(), body: [] };
  } else if (cur) {
    cur.body.push(line);
  }
}
if (cur) entries.push(cur);

const candidates = [];
for (const e of entries) {
  if (since && e.date && e.date < since) continue;
  const text = e.body.join('\n');
  for (const re of SIGNALS) {
    const m = text.match(re);
    if (m) {
      // Capture the sentence around the match for context.
      const flat = text.replace(/\s+/g, ' ');
      const i = flat.search(re);
      const snippet = flat.slice(Math.max(0, i - 80), i + 120).trim();
      candidates.push({ date: e.date, title: e.title, cue: m[0], snippet });
    }
  }
}

if (!candidates.length) {
  console.log('No new correction signals found' + (since ? ` since ${since}` : '') + '.');
  process.exit(0);
}

console.log(`\nOPERATOR-MINE — ${candidates.length} candidate signal(s) from the grade log` +
            (since ? ` since ${since}` : '') + ':\n');
for (const c of candidates) {
  console.log(`• [${c.date || '????-??-??'}] cue="${c.cue}"`);
  console.log(`    ${c.title}`);
  console.log(`    …${c.snippet}…\n`);
}
console.log('Review each. If it is a durable tendency not already in the model, add an');
console.log('operator-signal node to .claude/think-bank.json (or sharpen an existing one),');
console.log('then run: bash .claude/hooks/think-bank.sh build');
