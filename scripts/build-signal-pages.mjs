#!/usr/bin/env node
/**
 * Signal page manifest tooling.
 *
 *   node scripts/build-signal-pages.mjs --check
 *     Verify committed pages/signals/*-signal.html match manifest.json (accent, title, slug).
 *
 *   node scripts/build-signal-pages.mjs --list
 *     Print tickers in manifest.
 *
 *   node scripts/build-signal-pages.mjs --scaffold GOOGL
 *     Copy aapl-signal.html → new page and apply manifest-style token replacements
 *     (run /new-signal afterward to fill body sections).
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(repoRoot, 'pages/signals/manifest.json');
const signalsDir = join(repoRoot, 'pages/signals');

async function loadManifest() {
  const raw = await readFile(manifestPath, 'utf8');
  return JSON.parse(raw);
}

function pagePath(entry) {
  return join(signalsDir, `${entry.slug}.html`);
}

async function checkEntry(entry) {
  const path = pagePath(entry);
  const html = await readFile(path, 'utf8');
  const errors = [];

  if (!html.includes(entry.accent)) {
    errors.push(`missing accent ${entry.accent}`);
  }
  if (!html.includes(`<title>${entry.seo.title}</title>`)) {
    errors.push(`title mismatch (expected "${entry.seo.title}")`);
  }
  if (!html.includes(entry.slug)) {
    errors.push(`slug "${entry.slug}" not found in page`);
  }
  if (entry.extraCss && !html.includes(entry.extraCss.trim())) {
    errors.push('extraCss block missing');
  }
  if (!html.includes(`${entry.ticker} Options Trading Signals`)) {
    errors.push(`ticker heading pattern missing for ${entry.ticker}`);
  }

  return errors;
}

async function runCheck(manifest) {
  let failed = 0;
  for (const entry of manifest.tickers) {
    const errors = await checkEntry(entry);
    if (errors.length) {
      failed += 1;
      console.error(`[signal-pages] FAIL ${entry.slug}: ${errors.join('; ')}`);
    } else {
      console.log(`[signal-pages] OK ${entry.slug}`);
    }
  }
  if (failed) {
    process.exitCode = 1;
    console.error(`[signal-pages] ${failed} page(s) out of sync with manifest.json`);
  } else {
    console.log(`[signal-pages] all ${manifest.tickers.length} pages match manifest`);
  }
}

function replaceAll(text, pairs) {
  let out = text;
  for (const [from, to] of pairs) {
    out = out.split(from).join(to);
  }
  return out;
}

async function runScaffold(manifest, ticker) {
  const sym = String(ticker || '').toUpperCase();
  if (!sym) {
    console.error('[signal-pages] --scaffold requires a ticker symbol (e.g. GOOGL)');
    process.exitCode = 1;
    return;
  }
  if (manifest.tickers.some((t) => t.ticker === sym)) {
    console.error(`[signal-pages] ${sym} already exists in manifest`);
    process.exitCode = 1;
    return;
  }

  const slug = `${sym.toLowerCase()}-signal`;
  const src = join(signalsDir, 'aapl-signal.html');
  const dest = join(signalsDir, `${slug}.html`);
  let html = await readFile(src, 'utf8');

  html = replaceAll(html, [
    ['AAPL', sym],
    ['aapl-signal', slug],
    ['aapl-product-cycles', `${sym.toLowerCase()}-product-cycles`],
    ['aapl-orderly-pullbacks', `${sym.toLowerCase()}-orderly-pullbacks`],
    ['aapl-options-volume', `${sym.toLowerCase()}-options-volume`],
    ['Apple Inc.', `${sym} Inc.`],
    ['fab fa-apple', 'fas fa-chart-line'],
    ['apple.com', 'example.com'],
    ['investor.apple.com', 'example.com']
  ]);

  await writeFile(dest, html, 'utf8');
  console.log(`[signal-pages] scaffolded ${dest}`);
  console.log('[signal-pages] Next: add manifest entry, fill body copy, run /new-signal checklist, update nav-component.js');
}

async function main() {
  const manifest = await loadManifest();
  const args = process.argv.slice(2);

  if (args.includes('--list')) {
    manifest.tickers.forEach((t) => console.log(`${t.ticker}\t${t.slug}.html`));
    return;
  }

  const scaffoldIdx = args.indexOf('--scaffold');
  if (scaffoldIdx !== -1) {
    await runScaffold(manifest, args[scaffoldIdx + 1]);
    return;
  }

  if (args.includes('--check') || args.length === 0) {
    await runCheck(manifest);
    return;
  }

  console.log('Usage: node scripts/build-signal-pages.mjs [--check|--list|--scaffold TICKER]');
  process.exitCode = 1;
}

main().catch((err) => {
  console.error('[signal-pages]', err);
  process.exitCode = 1;
});