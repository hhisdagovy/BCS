#!/usr/bin/env node
/**
 * Single source for %%PLACEHOLDER%% injection (deploy + local serve).
 *
 * Usage:
 *   node scripts/inject-config.mjs --write --root _site --strict
 *   node scripts/inject-config.mjs             # print configured key names only
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Where the real .env lives. `.env` is gitignored, so a fresh `git worktree`
 * (e.g. .claude/worktrees/<name>) never receives a copy — the worktree root is
 * empty and local/LAN servers boot with no Supabase or market-data config.
 * Resolve the SHARED .env once: the current root first, then the main worktree
 * (via git's common dir), then a short walk up the tree as a last resort. This
 * is what lets every worktree and `--host` LAN server load real data with no
 * manual copy. In CI, process.env wins before any of this runs (see loadEnvMap).
 */
function candidateEnvPaths() {
  const paths = [join(repoRoot, '.env')];
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: repoRoot, encoding: 'utf8' }
    ).trim();
    // <main-worktree>/.git -> parent is the main worktree root that holds .env
    if (commonDir) paths.push(join(dirname(commonDir), '.env'));
  } catch {
    // git not available / not a repo: fall through to the walk-up below
  }
  let dir = repoRoot;
  for (let i = 0; i < 6; i += 1) {
    dir = dirname(dir);
    paths.push(join(dir, '.env'));
  }
  return [...new Set(paths)];
}

const ENV_KEYS = [
  'POLYGON_API_KEY',
  'POLYGON_API_KEY_2',
  'ALPHA_VANTAGE_KEY',
  'BLS_API_KEY',
  'TWELVE_DATA_API',
  'FINNHUB_API',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY'
];

const FILE_REPLACEMENTS = [
  {
    path: 'assets/js/config.js',
    tokens: ['POLYGON_API_KEY', 'ALPHA_VANTAGE_KEY', 'BLS_API_KEY', 'TWELVE_DATA_API', 'FINNHUB_API']
  },
  {
    path: 'assets/js/signal-chart.js',
    tokens: ['POLYGON_API_KEY_2']
  },
  {
    path: 'src/lib/supabase-browser.js',
    tokens: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']
  },
  {
    // URL only, never a key. The pricing sheet needs the functions host
    // without pulling the whole Supabase client onto a sales page.
    path: 'assets/js/checkout-config.js',
    tokens: ['VITE_SUPABASE_URL']
  },
  {
    // Publishable coordinates for read-only PostgREST calls from the
    // homepage, so its proof sections never wait on a CDN client.
    path: 'assets/js/supabase-config.mjs',
    tokens: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']
  }
];

function parseEnvText(raw) {
  const map = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    map.set(key, value);
  }
  return map;
}

function loadEnvFromProcess() {
  const map = new Map();
  for (const key of ENV_KEYS) {
    const value = process.env[key];
    if (value) map.set(key, value);
  }
  return map;
}

export function injectPlaceholders(text, envMap) {
  let out = text;
  for (const [key, value] of envMap.entries()) {
    const token = `%%${key}%%`;
    if (out.includes(token)) {
      out = out.split(token).join(value);
    }
  }
  return out;
}

export async function loadEnvMap() {
  const fromProcess = loadEnvFromProcess();
  if ([...fromProcess.keys()].length > 0) {
    return fromProcess;
  }
  for (const envPath of candidateEnvPaths()) {
    try {
      const raw = await readFile(envPath, 'utf8');
      const map = parseEnvText(raw);
      if (map.size > 0) return map;
    } catch {
      // try the next candidate
    }
  }
  return new Map();
}

export async function injectFile(relativePath, envMap) {
  const abs = join(repoRoot, relativePath);
  const text = await readFile(abs, 'utf8');
  const spec = FILE_REPLACEMENTS.find((f) => f.path === relativePath);
  const scoped = new Map();
  if (spec) {
    for (const token of spec.tokens) {
      if (envMap.has(token)) scoped.set(token, envMap.get(token));
    }
  } else {
    for (const [k, v] of envMap) scoped.set(k, v);
  }
  return injectPlaceholders(text, scoped);
}

function isUsableValue(value) {
  return typeof value === 'string' && value.trim() && !value.includes('%%');
}

async function writeAll(envMap, targetRoot, strict) {
  const rel = relative(repoRoot, targetRoot);
  if (!rel || rel.startsWith('..')) {
    throw new Error('[inject-config] --root must be a generated directory inside the repository');
  }

  const pendingWrites = [];
  const missing = [];
  const missingPlaceholders = [];
  for (const spec of FILE_REPLACEMENTS) {
    const abs = join(targetRoot, spec.path);
    const text = await readFile(abs, 'utf8');
    const scoped = new Map();
    for (const token of spec.tokens) {
      if (strict && !text.includes(`%%${token}%%`)) {
        missingPlaceholders.push(`${spec.path}:%%${token}%%`);
      }
      const value = envMap.get(token);
      if (!isUsableValue(value)) {
        missing.push(token);
        continue;
      }
      scoped.set(token, value);
    }
    const out = injectPlaceholders(text, scoped);
    if (strict && /%%[A-Z0-9_]+%%/.test(out)) {
      missing.push(...[...out.matchAll(/%%([A-Z0-9_]+)%%/g)].map((match) => match[1]));
    }
    pendingWrites.push({ abs, path: spec.path, out });
  }

  const unresolved = [...new Set(missing)];
  if (missingPlaceholders.length) {
    throw new Error(`[inject-config] expected placeholders absent: ${missingPlaceholders.join(', ')}`);
  }
  if (unresolved.length) {
    const message = `[inject-config] missing required values: ${unresolved.join(', ')}`;
    if (strict) throw new Error(message);
    console.warn(message);
  }

  for (const write of pendingWrites) {
    await writeFile(write.abs, write.out, 'utf8');
    console.log(`[inject-config] wrote ${write.path} in ${rel}`);
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const envMap = await loadEnvMap();
  if (process.argv.includes('--write')) {
    const rootIndex = process.argv.indexOf('--root');
    if (rootIndex === -1 || !process.argv[rootIndex + 1]) {
      throw new Error('[inject-config] --write requires --root <generated-directory>');
    }
    const targetRoot = resolve(repoRoot, process.argv[rootIndex + 1]);
    await writeAll(envMap, targetRoot, process.argv.includes('--strict'));
  } else {
    console.log(JSON.stringify({ configuredKeys: [...envMap.keys()].sort() }, null, 2));
  }
}
