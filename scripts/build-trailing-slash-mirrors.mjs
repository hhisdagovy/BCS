#!/usr/bin/env node
/** Build trailing-slash directory mirrors for GitHub Pages.
 *
 * GitHub Pages serves /pricing from pricing.html but /pricing/ only when a
 * real pricing/index.html directory exists. There are no server redirect
 * rules, so a trailing-slash URL 404s unless it is a real directory.
 *
 * This script copies each public flat page to <page>/index.html, so the
 * slash version returns 200 with the same content. The mirror is generated
 * from the source, never hand-edited:
 * - relative URLs are rewritten to root-absolute, because the mirror sits
 *   one level deeper than its source (assets, page links, srcset, meta
 *   refresh, and inline style urls);
 * - the canonical is kept pointing at the no-slash URL, so Google
 *   consolidates to the no-slash version (a source with no canonical gets
 *   one inserted; a source whose canonical points elsewhere, such as the dd
 *   redirect stub, keeps it);
 * - the nav/footer data-base is deepened to the mirror's depth, so the JS
 *   components resolve their manifest and scripts from the right directory.
 *
 * The mirror list is derived, not hardcoded: the sitemap's static URLs
 * (minus the homepage, the playbook directory, and the briefing
 * directories), every page under pages/guides/, plus the legacy briefing
 * shell and the dd redirect stub, which are public but not in the sitemap.
 * Member pages and noindex pages are never in the sitemap or the guides
 * directory, so they get no mirror by construction.
 *
 * Usage: node scripts/build-trailing-slash-mirrors.mjs [--check]
 *   --check  exit 1 if any mirror is missing, stale, or orphaned; write
 *            nothing.
 */

import {
  mkdir,
  readFile,
  readdir,
  rm,
  rmdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE_ORIGIN = 'https://bcs.ad';

// The repo root, computed the same way build-pages-artifact.mjs does it.
// Never dirname(fileURLToPath(new URL('..', import.meta.url))): the URL
// path carries a trailing slash and dirname strips the last component,
// which resolves to the workspace root instead of the repo.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Public flat pages that are not in the sitemap: the legacy briefing shell
// (/briefing?slug=) and the dd redirect stub (/dd -> /about/due-diligence).
const EXTRA_SOURCES = ['briefing.html', 'dd.html'];

// The dd stub redirects with a relative target in three places (meta
// refresh, JS location.replace, body link). The meta refresh and the body
// link go through the general relative-URL rewrite; the JS string needs
// this targeted replacement because it is code, not markup.
const DD_JS_REDIRECT_FROM = "location.replace('about/due-diligence.html'";
const DD_JS_REDIRECT_TO = "location.replace('/about/due-diligence'";

function isWithinRepo(path) {
  const rel = relative(repoRoot, path);
  return rel && !rel.startsWith('..') && !rel.startsWith('/');
}

/** Map a sitemap <loc> to its source file, or null when it needs no mirror. */
export function sourcePathForLoc(loc) {
  if (!loc.startsWith(SITE_ORIGIN)) return null;
  const path = loc.slice(SITE_ORIGIN.length);
  if (path === '/' || path === '') return null; // homepage: root is already the slash form
  if (path === '/playbook/') return null; // real directory with index.html
  if (path.startsWith('/briefings/')) return null; // real directories
  const clean = path.replace(/\/$/, '');
  return `${clean.slice(1)}.html`;
}

export function mirrorPathFor(sourcePath) {
  return `${sourcePath.replace(/\.html$/, '')}/index.html`;
}

function mirrorDepth(mirrorPath) {
  return mirrorPath.split('/').length - 1;
}

function canonicalUrlFor(sourcePath) {
  return `${SITE_ORIGIN}/${sourcePath.replace(/\.html$/, '')}`;
}

/** Derive the full mirror source list from the repo. Fails closed. */
export async function listMirrorSources(root = repoRoot) {
  const sitemap = await readFile(join(root, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  const sources = new Set();
  for (const loc of locs) {
    const source = sourcePathForLoc(loc);
    if (source) sources.add(source);
  }
  const guides = await readdir(join(root, 'pages', 'guides'));
  for (const name of guides.filter((n) => n.endsWith('.html'))) {
    sources.add(`pages/guides/${name}`);
  }
  for (const extra of EXTRA_SOURCES) sources.add(extra);
  const list = [...sources].sort();
  for (const source of list) {
    try {
      await stat(join(root, source));
    } catch {
      throw new Error(`Mirror source missing: ${source}`);
    }
  }
  return list;
}

/** Resolve a relative URL against the source page's directory to root-absolute.
 * Absolute URLs, fragments, queries, and non-page schemes pass through.
 * Page targets lose their .html extension to match the site's extensionless
 * URL style; asset targets keep theirs. */
export function resolveRelativeUrl(raw, sourceDir) {
  if (!raw) return raw;
  const split = raw.match(/^([^?#]*)([?#].*)?$/);
  const path = split[1];
  const suffix = split[2] || '';
  if (!path) return raw;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return raw;
  if (path.startsWith('/')) return raw;
  const resolved = posix.normalize(posix.join('/', sourceDir, path));
  let out = resolved === '/' ? '/' : resolved;
  if (out.endsWith('.html')) out = out.slice(0, -'.html'.length);
  if (out === '') out = '/';
  return out + suffix;
}

function rewriteSrcset(value, sourceDir) {
  return value
    .split(',')
    .map((candidate) => {
      const parts = candidate.trim().split(/\s+/);
      if (!parts[0]) return candidate;
      parts[0] = resolveRelativeUrl(parts[0], sourceDir);
      return parts.join(' ');
    })
    .join(', ');
}

function rewriteStyleUrls(css, sourceDir) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote, url) => {
    if (!url || url.startsWith('#') || url.startsWith('data:')) return match;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(url)) return match;
    return `url(${quote}${resolveRelativeUrl(url, sourceDir)}${quote})`;
  });
}

/** Rewrite relative URLs in markup tags only. Inline script bodies are
 * never touched: no mirror source has href=/src= inside an inline script,
 * and the dd redirect string gets its own targeted replacement. */
export function rewriteRelativeUrls(html, sourceDir) {
  return html.replace(/<[^>]*>/g, (tag) => {
    let out = tag;
    const isMetaRefresh =
      /^<\s*meta\b/i.test(tag) && /http-equiv\s*=\s*["']refresh["']/i.test(tag);
    if (isMetaRefresh) {
      out = out.replace(/(\scontent\s*=\s*")([^"]*)(")/i, (m, open, content, close) => {
        const fixed = content.replace(/url\s*=\s*([^;]+)/i, (u, url) =>
          `url=${resolveRelativeUrl(url.trim(), sourceDir)}`);
        return `${open}${fixed}${close}`;
      });
    }
    out = out.replace(
      /(\s)(href|src|action)\s*=\s*"([^"]*)"/g,
      (m, space, attr, url) => `${space}${attr}="${resolveRelativeUrl(url, sourceDir)}"`,
    );
    out = out.replace(
      /(\s)(href|src|action)\s*=\s*'([^']*)'/g,
      (m, space, attr, url) => `${space}${attr}='${resolveRelativeUrl(url, sourceDir)}'`,
    );
    out = out.replace(
      /(\s)srcset\s*=\s*"([^"]*)"/g,
      (m, space, value) => `${space}srcset="${rewriteSrcset(value, sourceDir)}"`,
    );
    out = out.replace(
      /(\s)srcset\s*=\s*'([^']*)'/g,
      (m, space, value) => `${space}srcset='${rewriteSrcset(value, sourceDir)}'`,
    );
    out = out.replace(
      /(\s)style\s*=\s*"([^"]*)"/g,
      (m, space, css) => `${space}style="${rewriteStyleUrls(css, sourceDir)}"`,
    );
    return out;
  });
}

/** Keep an existing canonical untouched. Insert one after <title> when the
 * source has none, pointing at the no-slash URL. */
export function ensureCanonical(html, canonicalUrl) {
  if (/<link[^>]*rel=["']canonical["'][^>]*>/i.test(html)) return html;
  const tag = `<link rel="canonical" href="${canonicalUrl}">`;
  if (/<title[^>]*>.*?<\/title>/is.test(html)) {
    return html.replace(/(<title[^>]*>.*?<\/title>)/is, `$1\n    ${tag}`);
  }
  return html.replace(/(<head[^>]*>)/i, `$1\n    ${tag}`);
}

/** Set data-base on the nav/footer placeholder opening tags to the mirror's
 * depth, so the JS components load their manifest and scripts from the
 * right directory. Adds the attribute when the source has none. */
export function setPlaceholderBase(html, depth) {
  const base = '../'.repeat(depth);
  return html.replace(
    /<div id="(nav|footer)-placeholder"([^>]*)>/g,
    (match, kind, attrs) => {
      if (/data-base\s*=/.test(attrs)) {
        const fixed = attrs
          .replace(/data-base\s*=\s*"[^"]*"/, `data-base="${base}"`)
          .replace(/data-base\s*=\s*'[^']*'/, `data-base="${base}"`);
        return `<div id="${kind}-placeholder"${fixed}>`;
      }
      return `<div id="${kind}-placeholder"${attrs} data-base="${base}">`;
    },
  );
}

/** Build the mirror HTML for one source page. Pure: no file access. */
export function buildMirrorHtml(sourceHtml, sourcePath) {
  const sourceDir = posix.dirname(sourcePath) === '.' ? '' : posix.dirname(sourcePath);
  const mirror = mirrorPathFor(sourcePath);
  let html = sourceHtml;
  if (sourcePath === 'dd.html') {
    html = html.replace(DD_JS_REDIRECT_FROM, DD_JS_REDIRECT_TO);
  }
  html = rewriteRelativeUrls(html, sourceDir);
  html = html.replace(
    /(<style[^>]*>)(.*?)(<\/style>)/gis,
    (m, open, css, close) => `${open}${rewriteStyleUrls(css, sourceDir)}${close}`,
  );
  html = ensureCanonical(html, canonicalUrlFor(sourcePath));
  html = setPlaceholderBase(html, mirrorDepth(mirror));
  return html;
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Directories that look like mirrors: <dir>/index.html exists and the
 * sibling <dir>.html exists at the same level. Real directories such as
 * playbook/ and briefings/<slug>/ have no sibling .html file, so they are
 * never mistaken for mirrors. */
async function findMirrorCandidates(root) {
  const candidates = [];
  const scan = async (dir, prefix) => {
    let entries;
    try {
      entries = await readdir(join(root, dir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const sibling = join(root, dir, `${entry.name}.html`);
      const index = join(root, dir, entry.name, 'index.html');
      if ((await exists(sibling)) && (await exists(index))) {
        candidates.push(`${rel}/index.html`);
      }
    }
  };
  await scan('', '');
  await scan('pages/guides', 'pages/guides');
  await scan('pages/signals', 'pages/signals');
  await scan('about', 'about');
  return candidates.sort();
}

async function run({ check }) {
  const sources = await listMirrorSources();
  const expected = new Set(sources.map(mirrorPathFor));
  const problems = [];
  let written = 0;
  let current = 0;
  for (const source of sources) {
    const mirror = mirrorPathFor(source);
    const dest = join(repoRoot, mirror);
    if (!isWithinRepo(dest)) throw new Error(`Mirror path escapes repo: ${mirror}`);
    const html = await readFile(join(repoRoot, source), 'utf8');
    const built = buildMirrorHtml(html, source);
    let existing = null;
    try {
      existing = await readFile(dest, 'utf8');
    } catch {
      existing = null;
    }
    if (existing === built) {
      current += 1;
      continue;
    }
    if (check) {
      problems.push(`${mirror} is ${existing === null ? 'missing' : 'stale'}`);
      continue;
    }
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, built);
    written += 1;
  }
  for (const candidate of await findMirrorCandidates(repoRoot)) {
    if (expected.has(candidate)) continue;
    if (check) {
      problems.push(`${candidate} is orphaned (no source page)`);
      continue;
    }
    const indexPath = join(repoRoot, candidate);
    await rm(indexPath, { force: true });
    try {
      await rmdir(dirname(indexPath));
    } catch {
      // Directory still holds other files; leave it.
    }
    written += 1;
  }
  if (check) {
    if (problems.length) {
      console.error(`[trailing-slash-mirrors] FAIL:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
      console.error('Run node scripts/build-trailing-slash-mirrors.mjs to regenerate.');
      process.exit(1);
    }
    console.log(`[trailing-slash-mirrors] OK: ${current} mirrors current`);
    return;
  }
  console.log(
    `[trailing-slash-mirrors] OK: ${sources.length} sources, ${written} written, ${current} unchanged`,
  );
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await run({ check: process.argv.includes('--check') });
}
