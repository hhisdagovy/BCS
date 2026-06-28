#!/usr/bin/env node
/**
 * Merge market-data API keys into root .env from the deployed config.js.
 * Keys are already client-side on GitHub Pages; this only fills missing entries.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(fileURLToPath(new URL('..', import.meta.url)));
const envPath = join(repoRoot, '.env');
const CONFIG_URL = process.env.BCS_CONFIG_URL || 'https://bluechipsignals.online/assets/js/config.js';

const KEYS = [
  'POLYGON_API_KEY',
  'BLS_API_KEY',
  'ALPHA_VANTAGE_KEY',
  'TWELVE_DATA_API',
  'FINNHUB_API'
];

function parseConfigExports(text) {
  const out = new Map();
  for (const key of KEYS) {
    const re = new RegExp(`export const ${key}\\s*=\\s*'([^']*)'`);
    const match = text.match(re);
    if (match && match[1] && !match[1].includes('%%')) out.set(key, match[1]);
  }
  return out;
}

function parseEnvLines(text) {
  return text.split(/\r?\n/);
}

function envHasKey(lines, key) {
  return lines.some((line) => {
    const trimmed = line.trim();
    return trimmed && !trimmed.startsWith('#') && trimmed.startsWith(`${key}=`);
  });
}

async function main() {
  const res = await fetch(CONFIG_URL);
  if (!res.ok) throw new Error(`Failed to fetch ${CONFIG_URL}: HTTP ${res.status}`);
  const remote = parseConfigExports(await res.text());
  if (!remote.size) throw new Error('No injected keys found in remote config.js');

  let envText = '';
  try {
    envText = await readFile(envPath, 'utf8');
  } catch (_) {
    envText = '';
  }

  const lines = parseEnvLines(envText.endsWith('\n') || !envText ? envText : `${envText}\n`);
  const added = [];

  for (const [key, value] of remote) {
    if (envHasKey(lines, key)) continue;
    lines.push(`${key}=${value}`);
    added.push(key);
  }

  if (!added.length) {
    console.log('All API keys already present in .env — nothing to sync.');
    return;
  }

  const body = lines.join('\n').replace(/\n*$/, '\n');
  await writeFile(envPath, body, 'utf8');
  console.log(`Added to .env: ${added.join(', ')}`);
  console.log('Restart serve-local.mjs so dashboard quotes and sparklines pick up the keys.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});