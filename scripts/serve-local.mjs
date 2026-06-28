#!/usr/bin/env node
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = new Map();

for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (!arg.startsWith('--')) continue;
  const [key, inlineValue] = arg.slice(2).split('=');
  const nextValue = inlineValue ?? process.argv[i + 1];
  args.set(key, nextValue);
  if (inlineValue == null && nextValue && !nextValue.startsWith('--')) i += 1;
}

const host = args.get('host') || '127.0.0.1';
const preferredPort = Number(args.get('port')) || 8000;
const maxPortAttempts = 20;

const mimeTypes = new Map([
  ['.avif', 'image/avif'],
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2']
]);

async function fileExists(filePath) {
  try {
    const fileStat = await stat(filePath);
    return fileStat.isFile();
  } catch (_) {
    return false;
  }
}

async function directoryExists(filePath) {
  try {
    const fileStat = await stat(filePath);
    return fileStat.isDirectory();
  } catch (_) {
    return false;
  }
}

function getSafeRequestPath(requestUrl) {
  const { pathname } = new URL(requestUrl, 'http://localhost');
  const decodedPath = decodeURIComponent(pathname);
  const normalizedPath = normalize(decodedPath).replace(/^(\.\.[/\\])+/, '');
  return normalizedPath === sep ? '' : normalizedPath.replace(/^[/\\]+/, '');
}

function isInsideRepo(filePath) {
  const rel = relative(repoRoot, filePath);
  return rel && !rel.startsWith('..') && !rel.includes(`..${sep}`);
}

async function resolveRequestPath(requestUrl) {
  const safePath = getSafeRequestPath(requestUrl);
  const basePath = resolve(repoRoot, safePath || 'index.html');

  if (!isInsideRepo(basePath) && basePath !== join(repoRoot, 'index.html')) {
    return null;
  }

  const candidates = [];
  if (safePath) {
    candidates.push(basePath);
    if (!extname(safePath)) {
      candidates.push(`${basePath}.html`);
      candidates.push(join(basePath, 'index.html'));
    }
    if (await directoryExists(basePath)) {
      candidates.push(join(basePath, 'index.html'));
    }
  } else {
    candidates.push(join(repoRoot, 'index.html'));
  }

  for (const candidate of candidates) {
    if (isInsideRepo(candidate) && await fileExists(candidate)) {
      return candidate;
    }
  }

  return null;
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(text);
}

const BLOCKED_BASENAMES = new Set([
  '.env',
  '.env.local',
  'service-account.json'
]);

let cachedPublicEnv = null;
let cachedEnvMap = null;

const CONFIG_PLACEHOLDERS = [
  'POLYGON_API_KEY',
  'BLS_API_KEY',
  'ALPHA_VANTAGE_KEY',
  'TWELVE_DATA_API',
  'FINNHUB_API'
];

async function loadEnvMap() {
  if (cachedEnvMap != null) return cachedEnvMap;
  const envPath = join(repoRoot, '.env');
  const map = new Map();
  if (!(await fileExists(envPath))) {
    cachedEnvMap = map;
    return cachedEnvMap;
  }
  const raw = await readFile(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    map.set(key, value);
  }
  cachedEnvMap = map;
  return cachedEnvMap;
}

async function injectConfigJs(templateText) {
  const env = await loadEnvMap();
  let out = templateText;
  for (const key of CONFIG_PLACEHOLDERS) {
    const token = `%%${key}%%`;
    const value = env.get(key) || token;
    out = out.split(token).join(value);
  }
  return out;
}

function missingConfigKeys(env) {
  return CONFIG_PLACEHOLDERS.filter((key) => !env.get(key));
}

async function loadPublicEnvText() {
  if (cachedPublicEnv != null) return cachedPublicEnv;
  const envPath = join(repoRoot, '.env');
  if (!(await fileExists(envPath))) {
    cachedPublicEnv = '';
    return cachedPublicEnv;
  }
  const raw = await readFile(envPath, 'utf8');
  cachedPublicEnv = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .filter((line) => /^VITE_SUPABASE_(URL|PUBLISHABLE_KEY)=/.test(line))
    .join('\n')
    .concat('\n');
  return cachedPublicEnv;
}

const server = createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method || '')) {
    sendText(res, 405, 'Method not allowed');
    return;
  }

  try {
    const safePath = getSafeRequestPath(req.url || '/');
    if (safePath === '.env') {
      const body = await loadPublicEnvText();
      if (!body.trim()) {
        sendText(res, 404, 'Missing .env with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY');
        return;
      }
      res.writeHead(200, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(body);
      return;
    }

    const baseName = safePath.split('/').pop() || '';
    if (BLOCKED_BASENAMES.has(baseName) || baseName.startsWith('.env.')) {
      sendText(res, 404, 'Not found');
      return;
    }

    const filePath = await resolveRequestPath(req.url || '/');
    if (!filePath) {
      sendText(res, 404, 'Not found');
      return;
    }

    const relPath = relative(repoRoot, filePath).split(sep).join('/');
    if (relPath === 'assets/js/config.js') {
      const templateText = await readFile(filePath, 'utf8');
      const body = await injectConfigJs(templateText);
      res.writeHead(200, {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control': 'no-store'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(body);
      return;
    }

    const fileStat = await stat(filePath);
    res.writeHead(200, {
      'content-type': mimeTypes.get(extname(filePath).toLowerCase()) || 'application/octet-stream',
      'content-length': fileStat.size,
      'cache-control': 'no-store'
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    createReadStream(filePath).pipe(res);
  } catch (error) {
    sendText(res, 500, error?.message || 'Server error');
  }
});

function listen(port, attemptsLeft = maxPortAttempts) {
  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsLeft > 1) {
      listen(port + 1, attemptsLeft - 1);
      return;
    }

    console.error(error);
    process.exit(1);
  });

  server.listen(port, host, async () => {
    const address = server.address();
    const origin = `http://${host}:${address.port}`;
    console.log(`BCS local server running at ${origin}`);
    console.log('Extensionless routes are enabled, e.g. /track-record -> /track-record.html');
    console.log('Local Supabase: keep this exact origin in the Supabase dashboard redirect allow-list.');
    console.log(`  Site URL (optional): ${origin}`);
    console.log(`  Redirect URL: ${origin}/**`);

    const env = await loadEnvMap();
    const missing = missingConfigKeys(env);
    if (missing.length) {
      console.warn('');
      console.warn('Market data APIs will 401 until these keys exist in .env:');
      for (const key of missing) console.warn(`  - ${key}`);
      console.warn('Copy values from GitHub repo Secrets (Settings → Secrets → Actions), then restart.');
      console.warn('serve-local injects assets/js/config.js from .env — do not use python -m http.server for dashboard.');
    }
  });
}

listen(preferredPort);
