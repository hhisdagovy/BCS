#!/usr/bin/env node
/**
 * Single source for %%PLACEHOLDER%% injection (deploy + local serve).
 *
 * Usage:
 *   node scripts/inject-config.mjs --write     # mutate tracked source files (CI deploy)
 *   node scripts/inject-config.mjs             # print env map JSON (debug)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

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
  try {
    const raw = await readFile(join(repoRoot, '.env'), 'utf8');
    return parseEnvText(raw);
  } catch {
    return new Map();
  }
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

async function writeAll(envMap) {
  for (const spec of FILE_REPLACEMENTS) {
    const abs = join(repoRoot, spec.path);
    const text = await readFile(abs, 'utf8');
    const scoped = new Map();
    for (const token of spec.tokens) {
      const value = envMap.get(token);
      if (!value) {
        console.warn(`[inject-config] missing ${token} — leaving placeholder in ${spec.path}`);
        continue;
      }
      scoped.set(token, value);
    }
    const out = injectPlaceholders(text, scoped);
    await writeFile(abs, out, 'utf8');
    console.log(`[inject-config] wrote ${spec.path}`);
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const envMap = await loadEnvMap();
  if (process.argv.includes('--write')) {
    await writeAll(envMap);
  } else {
    console.log(JSON.stringify(Object.fromEntries(envMap), null, 2));
  }
}