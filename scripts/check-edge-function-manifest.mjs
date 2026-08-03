#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const functionsRoot = path.join(root, 'supabase', 'functions');
const manifestPath = path.join(functionsRoot, 'manifest.json');
const writeMode = process.argv.includes('--write');

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function posixRelative(filePath) {
  return path.relative(root, filePath).split(path.sep).join('/');
}

function listFunctionEntries() {
  return readdirSync(functionsRoot)
    .filter((name) => !name.startsWith('_') && name !== 'tests')
    .sort()
    .flatMap((name) => {
      const dir = path.join(functionsRoot, name);
      const entrypoint = path.join(dir, 'index.ts');
      if (!statSync(dir).isDirectory() || !existsSync(entrypoint)) return [];
      return [[name, {
        entrypoint: posixRelative(entrypoint),
        sha256: sha256(entrypoint),
      }]];
    });
}

function walkSharedFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) return walkSharedFiles(fullPath);
      if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name.endsWith('_test.ts')) return [];
      return [fullPath];
    });
}

function currentManifest() {
  const sharedEntries = walkSharedFiles(path.join(functionsRoot, '_shared'))
    .map((filePath) => [posixRelative(filePath), sha256(filePath)]);

  return {
    schemaVersion: 1,
    note: 'Edge Functions are deployed manually. Update this manifest only after reviewing the deploy plan.',
    functions: Object.fromEntries(listFunctionEntries()),
    shared: Object.fromEntries(sharedEntries),
  };
}

function canonical(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const expected = currentManifest();

if (writeMode) {
  writeFileSync(manifestPath, canonical(expected));
  console.log(`[edge-manifest] Wrote ${posixRelative(manifestPath)}`);
  process.exit(0);
}

if (!existsSync(manifestPath)) {
  console.error('[edge-manifest] Missing supabase/functions/manifest.json');
  console.error('[edge-manifest] Run: node scripts/check-edge-function-manifest.mjs --write');
  process.exit(1);
}

let recorded;
try {
  recorded = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (error) {
  console.error(`[edge-manifest] Could not parse manifest: ${error.message}`);
  process.exit(1);
}

if (canonical(recorded) !== canonical(expected)) {
  console.error('[edge-manifest] Edge Function source drift detected.');
  console.error('[edge-manifest] Review changed functions, note the required manual Supabase deploy, then update the manifest:');
  console.error('[edge-manifest]   node scripts/check-edge-function-manifest.mjs --write');
  console.error('[edge-manifest] Manual deploy command shape: supabase functions deploy <function-name>');
  process.exit(1);
}

console.log(`[edge-manifest] OK: ${Object.keys(expected.functions).length} functions and ${Object.keys(expected.shared).length} shared files match ${posixRelative(manifestPath)}`);
