#!/usr/bin/env node
/** Build the GitHub Pages artifact from an explicit public allowlist. */

import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
} from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listMirrorSources,
  mirrorPathFor,
} from './build-trailing-slash-mirrors.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = resolve(repoRoot, '_site');
const verifyOnly = process.argv.includes('--verify-only');
const requireInjected = process.argv.includes('--require-injected');

const ROOT_FILES = [
  'CNAME',
  'robots.txt',
  'sitemap.xml',
  'favicon.ico',
  '8038b4365a8fcdc5af7eb4e66fa6d1f8.txt',
  'BCS_Quarterly_Review.pdf',
  '.nojekyll',
  // Installable dashboard. The worker has to sit at the root or its
  // scope can't cover the dashboard, and the manifest travels with it.
  'dashboard-sw.js',
  'dashboard-manifest.json',
];

const PUBLIC_EXTENSIONS = new Set([
  '.css', '.gif', '.html', '.ico', '.jpeg', '.jpg', '.js', '.json', '.mjs', '.mp4',
  '.pdf', '.png', '.svg', '.txt', '.ttf', '.wc', '.webp', '.woff', '.woff2', '.xml',
]);

const RUNTIME_EXTENSIONS = new Set(['.css', '.html', '.js', '.json', '.mjs']);
const FORBIDDEN_ROOTS = new Set([
  '.claude', '.env', '.env.example', '.git', '.github',
  'AGENTS.md', 'CLAUDE.md', 'Procfile', 'README.md',
  'agent_system', 'app', 'backend', 'deno.lock', 'docs', 'lighthouserc.json',
  'nixpacks.toml', 'node_modules', 'package-lock.json', 'package.json',
  'railpack.toml', 'railway.toml', 'reports', 'scripts', 'supabase',
]);

// Source files that stay in the repo but never reach the public site.
// The fundraising deck came off bcs.ad on December 18th, 2026: there is
// no raise running, so an investor deck has no business on a public URL.
// The source stays for a real raise later, and the deck guards in
// scripts/test-sales-deck.mjs still scan it in pitch-decks/. Publishing
// it again is a deliberate edit to this list, never a side effect of
// widening a copy rule: copyTree skips these paths, copyRelative refuses
// them outright, and validateArtifact fails if one is in _site anyway.
const UNPUBLISHED_FILES = new Set([
  'pitch-decks/bcs-fundraising-deck.html',
  'pitch-decks/bcs-fundraising-deck.pdf',
]);

const REQUIRED_FILES = [
  'index.html',
  'pricing.html',
  'assets/js/nav-component.js',
  'assets/js/footer-component.js',
  'src/lib/supabase-browser.js',
  'crm/index.html',
  'agents/index.html',
  'agents/thought-web/index.html',
  'think-bank.html',
  'pages/signals/spy-signal.html',
  'dashboard-sw.js',
  'dashboard-manifest.json',
];

const DEPLOY_PLACEHOLDERS = {
  'assets/js/config.js': [
    'POLYGON_API_KEY', 'BLS_API_KEY', 'ALPHA_VANTAGE_KEY', 'TWELVE_DATA_API', 'FINNHUB_API',
  ],
  'assets/js/signal-chart.js': ['POLYGON_API_KEY_2'],
  'src/lib/supabase-browser.js': ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'],
  'assets/js/checkout-config.js': ['VITE_SUPABASE_URL'],
  'assets/js/supabase-config.mjs': ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'],
};

function isWithinRepo(path) {
  const rel = relative(repoRoot, path);
  return rel && !rel.startsWith('..') && !rel.startsWith('/');
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

async function copyRelative(relativePath) {
  if (UNPUBLISHED_FILES.has(relativePath)) {
    throw new Error(`Refusing unpublished Pages artifact entry: ${relativePath}`);
  }
  const source = join(repoRoot, relativePath);
  if (!(await exists(source))) return false;
  const info = await lstat(source);
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error(`Refusing non-file public artifact entry: ${relativePath}`);
  }
  const destination = join(outputRoot, relativePath);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(source, destination);
  return true;
}

async function copyTree(relativeDirectory, accept = (path) => PUBLIC_EXTENSIONS.has(extname(path).toLowerCase())) {
  const sourceRoot = join(repoRoot, relativeDirectory);
  if (!(await exists(sourceRoot))) return;
  const entries = await readdir(sourceRoot, { withFileTypes: true });
  for (const entry of entries) {
    const child = join(relativeDirectory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Refusing symlink in public artifact: ${child}`);
    }
    if (entry.isDirectory()) {
      await copyTree(child, accept);
    } else if (entry.isFile() && !UNPUBLISHED_FILES.has(child) && accept(child)) {
      await copyRelative(child);
    }
  }
}

async function listFiles(root, prefix = '') {
  const entries = await readdir(root, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? join(prefix, entry.name) : entry.name;
    const absolute = join(root, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Symlink found in Pages artifact: ${rel}`);
    }
    if (entry.isDirectory()) files.push(...await listFiles(absolute, rel));
    else if (entry.isFile()) files.push(rel);
  }
  return files;
}

async function validateArtifact() {
  if (!(await exists(outputRoot))) throw new Error('_site does not exist. Build it first.');
  const files = await listFiles(outputRoot);
  const fileSet = new Set(files);
  const forbidden = files.filter((path) => FORBIDDEN_ROOTS.has(path.split('/')[0]));
  if (forbidden.length) {
    throw new Error(`Forbidden Pages artifact files: ${forbidden.slice(0, 10).join(', ')}`);
  }
  const unpublished = files.filter((path) => UNPUBLISHED_FILES.has(path));
  if (unpublished.length) {
    throw new Error(`Unpublished files reached the Pages artifact: ${unpublished.join(', ')}`);
  }
  const missing = REQUIRED_FILES.filter((path) => !fileSet.has(path));
  if (missing.length) throw new Error(`Missing required Pages files: ${missing.join(', ')}`);

  if (requireInjected) {
    const unresolved = [];
    for (const [path, tokens] of Object.entries(DEPLOY_PLACEHOLDERS)) {
      const text = await readFile(join(outputRoot, path), 'utf8');
      for (const token of tokens) {
        if (text.includes(`%%${token}%%`)) unresolved.push(`${path}:%%${token}%%`);
      }
    }
    if (unresolved.length) {
      throw new Error(`Unresolved deploy placeholders: ${unresolved.join(', ')}`);
    }
  }

  console.log(`[pages-artifact] OK: ${files.length} public files, protected roots absent`);
}

async function buildArtifact() {
  if (!isWithinRepo(outputRoot)) throw new Error('Artifact output must stay inside the repository.');
  await rm(outputRoot, { recursive: true, force: true });
  await copyTree('playbook');
  await mkdir(outputRoot, { recursive: true });

  const rootEntries = await readdir(repoRoot, { withFileTypes: true });
  for (const entry of rootEntries) {
    if (entry.isFile() && extname(entry.name).toLowerCase() === '.html') {
      await copyRelative(entry.name);
    }
  }
  // Trailing-slash mirrors live in new directories (pricing/, faq/, ...) that
  // the root .html loop never sees. Copy every generated mirror; fail closed
  // when one is missing so a stale generator run can never ship a half-built
  // site. The list is derived by the generator, single source of truth.
  for (const source of await listMirrorSources()) {
    const mirror = mirrorPathFor(source);
    if (!(await copyRelative(mirror))) {
      throw new Error(`Missing trailing-slash mirror: ${mirror}`);
    }
  }
  for (const path of ROOT_FILES) await copyRelative(path);

  await copyTree('assets');
  await copyTree('about');
  await copyTree('pages');
  await copyTree('briefings');
  await copyTree('crm', (path) => RUNTIME_EXTENSIONS.has(extname(path).toLowerCase()));
  await copyRelative('agents/index.html');
  await copyTree('agents/thought-web');
  await copyTree('src/lib', (path) => extname(path).toLowerCase() === '.js');
  await copyTree('pitch-decks', (path) => ['.html', '.pdf'].includes(extname(path).toLowerCase()));

  await validateArtifact();
}

if (verifyOnly) await validateArtifact();
else await buildArtifact();
