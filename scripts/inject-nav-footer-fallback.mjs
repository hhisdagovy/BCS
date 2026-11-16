#!/usr/bin/env node
/*
 * inject-nav-footer-fallback.mjs — put the raw-HTML nav/footer fallback
 * into every public page's placeholders.
 *
 * The fallback markup is generated, never hand-written: it comes from the
 * same builders the runtime components use (assets/js/nav-markup.mjs,
 * assets/js/footer-markup.mjs) via scripts/nav-footer-fallback.mjs. The
 * components replace the whole placeholder on load, so the fallback is
 * never painted and never duplicates the live nav.
 *
 * Usage:
 *   node scripts/inject-nav-footer-fallback.mjs        # inject, write changes
 *   node scripts/inject-nav-footer-fallback.mjs --check # verify, exit 1 on drift
 *
 * Scope: tracked *.html files with a public nav placeholder or a
 * non-member footer placeholder. Member/internal/minimal/member-v2 navs,
 * member-scope footers, and internal tooling paths are left alone.
 * Re-running is safe: placeholders already holding the current fallback
 * are refreshed in place, never duplicated.
 */

import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { injectPlaceholders, hasCurrentFallback, isSkippedPath } from './nav-footer-fallback.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function trackedHtmlFiles() {
    const out = execFileSync('git', ['ls-files', '*.html'], { cwd: repoRoot, encoding: 'utf8' });
    return out.split('\n').map((s) => s.trim()).filter(Boolean);
}

const check = process.argv.includes('--check');
let changed = 0;
let injected = 0;
let skipped = 0;
const drift = [];

for (const rel of trackedHtmlFiles()) {
    if (isSkippedPath(rel)) { skipped += 1; continue; }
    const path = resolve(repoRoot, rel);
    const html = await readFile(path, 'utf8');
    if (check) {
        if (!hasCurrentFallback(html)) drift.push(rel);
        continue;
    }
    const out = injectPlaceholders(html);
    if (out.changed) {
        await writeFile(path, out.html);
        changed += 1;
    }
    if (out.nav || out.footer) injected += 1;
    if (out.skipped.length) skipped += 1;
}

if (check) {
    if (drift.length) {
        console.error(`inject-nav-footer-fallback --check: ${drift.length} file(s) missing or stale fallback:`);
        for (const f of drift) console.error('  ' + f);
        process.exit(1);
    }
    console.log('inject-nav-footer-fallback --check: OK');
} else {
    console.log(`inject-nav-footer-fallback: ${changed} file(s) written, ${injected} with fallback, ${skipped} skipped`);
}
