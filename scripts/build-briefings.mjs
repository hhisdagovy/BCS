#!/usr/bin/env node
/*
 * build-briefings.mjs — generate crawlable static pages for every published
 * briefing, plus the pre-rendered archive list and the sitemap entries.
 *
 * Why this exists: bcs.ad is a static GitHub Pages site and briefings publish
 * twice daily into Supabase (table editorial_briefings). The live pages render
 * from Supabase in the browser, so crawlers see only a generic shell. This
 * script pulls the published rows and writes real HTML per issue, using the
 * SAME renderer the browser uses (assets/js/bd-render.mjs), so the static
 * page and the JS-rendered page are byte-identical articles.
 *
 * What it writes (only when the content changed):
 *   briefings/<slug>/index.html   one page per published briefing
 *   briefings.html                the archive mounts, pre-rendered
 *   sitemap.xml                   static URLs + one entry per briefing
 * It also prunes briefings/<slug>/ pages whose slug is no longer published.
 *
 * How new briefings stay crawlable: .github/workflows/briefings-static.yml
 * runs this script on a schedule (after the morning and post-market
 * publishes) and commits the result to main, which deploys via the normal
 * Test -> Pages pipeline. A failed fetch fails loudly (exit 1) and writes
 * nothing, so a Supabase outage never ships a half-built site.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... node scripts/build-briefings.mjs
 *   node scripts/build-briefings.mjs --check   # validate the generated tree, no fetch
 *
 * Env (read-only publishable key; the browser ships the same key):
 *   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
 */

import { readdir, readFile, writeFile, mkdir, rm, stat } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { composeBriefingHtml, EDITION_LABEL } from '../assets/js/bd-render.mjs';
import { initialArchiveHtml } from '../assets/js/bd-archive.mjs';
import { navFallbackHtml, footerFallbackHtml } from './nav-footer-fallback.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRIEFINGS_DIR = join(repoRoot, 'briefings');
const HERO_DIR = join(repoRoot, 'assets/images/brief-heroes');
const ARCHIVE_PATH = join(repoRoot, 'briefings.html');
const SITEMAP_PATH = join(repoRoot, 'sitemap.xml');
const SITE_ORIGIN = 'https://bcs.ad';
const OG_IMAGE = 'https://bcs.ad/assets/images/Crest%20logo.png';
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

function fail(msg) {
    console.error(`build-briefings: ${msg}`);
    process.exit(1);
}

function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}

/* JSON-LD must not contain a literal </script> that would close the tag. */
function jsonLd(obj) {
    return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function trunc(s, max) {
    const t = String(s || '').trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max - 1);
    const at = cut.lastIndexOf(' ');
    return (at > max * 0.6 ? cut.slice(0, at) : cut) + '…';
}

/* Validation throws (not process.exit) so tests can assert on it; the CLI
   entry converts a throw into a non-zero exit. */
function validateRow(r) {
    if (!r || typeof r !== 'object') throw new Error('briefing row is not an object');
    if (!SLUG_RE.test(String(r.slug || ''))) throw new Error(`bad slug: ${JSON.stringify(r.slug)}`);
    if (!String(r.title || '').trim()) throw new Error(`briefing ${r.slug} has no title`);
    if (!r.published_at || Number.isNaN(Date.parse(r.published_at))) {
        throw new Error(`briefing ${r.slug} has no parseable published_at`);
    }
    if (!String(r.body || '').trim()) throw new Error(`briefing ${r.slug} has an empty body`);
    if (r.edition !== 'morning' && r.edition !== 'postmarket') {
        throw new Error(`briefing ${r.slug} has unknown edition: ${r.edition}`);
    }
}

/* Per-row validation plus the duplicate-slug check. Pure; throws via fail(). */
export function checkRows(rows) {
    if (!Array.isArray(rows)) fail('Supabase returned a non-array response');
    const seen = new Set();
    for (const r of rows) {
        validateRow(r);
        if (seen.has(r.slug)) throw new Error(`duplicate slug: ${r.slug}`);
        seen.add(r.slug);
    }
    return rows;
}

async function fetchPublished() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
        fail('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set (read-only publishable key)');
    }
    const select = 'slug,edition,issue_no,title,dek,body,tickers,read_minutes,published_at';
    const endpoint = `${url.replace(/\/$/, '')}/rest/v1/editorial_briefings`
        + `?select=${encodeURIComponent(select)}`
        + `&status=eq.published&order=published_at.desc&limit=1000`;
    let res;
    try {
        res = await fetch(endpoint, {
            headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' }
        });
    } catch (e) {
        fail(`Supabase fetch failed: ${e.message}`);
    }
    if (!res.ok) fail(`Supabase returned HTTP ${res.status}`);
    const rows = await res.json();
    return checkRows(rows);
}

function relatedFor(b, all) {
    return all.filter(r => r.slug !== b.slug).slice(0, 4)
        .map(r => ({ slug: r.slug, title: r.title, edition: r.edition, published_at: r.published_at, tickers: r.tickers }));
}

export function pageHtml(b, articleHtml) {
    const title = `${b.title} - The Briefing Desk - Blue Chip Signals`;
    const desc = trunc(b.dek || 'A daily market briefing from The Briefing Desk by Blue Chip Signals.', 300);
    const canonical = `${SITE_ORIGIN}/briefings/${b.slug}/`;
    const schema = jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: b.title,
        description: desc,
        datePublished: b.published_at,
        author: { '@type': 'Organization', name: 'Blue Chip Signals', url: SITE_ORIGIN },
        publisher: { '@type': 'Organization', name: 'Blue Chip Signals', url: SITE_ORIGIN },
        mainEntityOfPage: canonical
    });
    /* Nav/footer fallback: the raw-HTML links from the same builders the
       runtime components use (scripts/nav-footer-fallback.mjs). The
       components replace the whole placeholder on load, so this is never
       painted and never duplicates. data-base="../../": briefing pages
       live two levels deep, and without it the JS nav/footer links
       resolve against /briefings/ and 404. */
    const navFallback = navFallbackHtml();
    const footerFallback = footerFallbackHtml();
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(desc)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:type" content="article">
    <meta property="og:site_name" content="Blue Chip Signals">
    <meta property="og:image" content="${OG_IMAGE}">
    <script type="application/ld+json">${schema}</script>
    <link rel="icon" href="/assets/images/favicon.ico" sizes="any">
    <link rel="apple-touch-icon" href="/assets/images/apple-touch-icon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="/assets/css/fontawesome-subset.css">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,300;1,6..72,400;1,6..72,500&family=IBM+Plex+Mono:wght@400;500&display=swap">
    <link rel="stylesheet" href="/assets/css/signal-style.css">
    <link rel="stylesheet" href="/assets/css/pages/briefing.css">
</head>
<body>
    <div id="nav-placeholder" data-nav-type="public" data-base="../../">${navFallback}</div>
    <script src="/assets/js/nav-component.js"></script>

    <main>

        <!-- Wrapped Flower 2 — the footer's vine, mirrored to hang from the top. -->
        <div class="bcs-top-floral" aria-hidden="true">
            <img src="/assets/images/ornaments/wrapped-flower-2-h.webp"
                 alt="" width="1400" height="427" decoding="async" fetchpriority="low">
        </div>
        <div class="bd-wrap" id="bd-wrap" data-static-slug="${esc(b.slug)}">
${articleHtml}
        </div>

        <section class="bd-end-cta" id="bd-end-cta">
            <h2>Get the <em>desk</em> in your inbox.</h2>
            <p>The Morning and Post-Market briefings, every trading day.</p>
            <form class="bd-form" id="bd-subscribe-form" novalidate>
                <input type="email" id="bd-email" placeholder="you@email.com" autocomplete="email" required aria-label="Email address">
                <button type="submit" id="bd-submit">Subscribe</button>
            </form>
            <div class="bd-form-msg" id="bd-form-msg" role="status" aria-live="polite"></div>
            <p class="bd-form-note">Free. Unsubscribe anytime. Educational market context, not personalized investment advice.</p>
        </section>
    </main>

    <div id="footer-placeholder" data-base="../../">${footerFallback}</div>
    <script src="/assets/js/footer-component.js"></script>

    <script type="module" src="/assets/js/pages/briefing-app.js"></script>
</body>
</html>
`;
}

async function writeIfChanged(path, content) {
    let existing = null;
    try { existing = await readFile(path, 'utf8'); } catch (_) { /* new file */ }
    if (existing === content) return false;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    return true;
}

function replaceMarked(html, name, inner) {
    const re = new RegExp(
        `(<!-- GENERATED:BRIEFINGS-${name}:START -->)([\\s\\S]*?)(<!-- GENERATED:BRIEFINGS-${name}:END -->)`
    );
    if (!re.test(html)) fail(`briefings.html is missing the ${name} generation markers`);
    return html.replace(re, `$1${inner}$3`);
}

async function updateArchive(all) {
    const html = await readFile(ARCHIVE_PATH, 'utf8');
    const { leadHtml, archiveHtml, countText, moreButton } = initialArchiveHtml(all);
    let out = replaceMarked(html, 'LEAD', leadHtml);
    out = replaceMarked(out, 'COUNT', esc(countText));
    out = replaceMarked(out, 'ARCHIVE', archiveHtml);
    const moreTag = moreButton.hidden
        ? '<button class="bd-more-btn" id="bd-more-btn" type="button" aria-controls="bd-archive-mount" hidden></button>'
        : '<button class="bd-more-btn" id="bd-more-btn" type="button" aria-controls="bd-archive-mount" aria-label="'
            + esc(moreButton.ariaLabel) + '">' + esc(moreButton.text) + '</button>';
    out = replaceMarked(out, 'MORE', moreTag);
    return writeIfChanged(ARCHIVE_PATH, out);
}

/* Pure sitemap builder: static URLs (in file order) then one entry per
   briefing, newest first, lastmod equal to the published date. */
export function buildSitemapXml(staticUrls, all) {
    const entries = staticUrls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`);
    for (const b of all) {
        const lastmod = new Date(b.published_at).toISOString().slice(0, 10);
        entries.push(`  <url><loc>${SITE_ORIGIN}/briefings/${b.slug}/</loc><lastmod>${lastmod}</lastmod></url>`);
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n'
        + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + entries.join('\n') + '\n</urlset>\n';
}

async function updateSitemap(all) {
    const xml = await readFile(SITEMAP_PATH, 'utf8');
    const staticUrls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)]
        .map(m => ({ loc: m[1], lastmod: m[2] }))
        .filter(u => !/^https:\/\/bcs\.ad\/briefings\/.+/.test(u.loc));
    if (!staticUrls.length) fail('sitemap.xml has no static URLs to preserve');
    return writeIfChanged(SITEMAP_PATH, buildSitemapXml(staticUrls, all));
}

async function pruneStale(publishedSlugs) {
    let pruned = 0;
    let entries = [];
    try { entries = await readdir(BRIEFINGS_DIR, { withFileTypes: true }); } catch (_) { return 0; }
    for (const e of entries) {
        if (!e.isDirectory()) continue;
        if (publishedSlugs.has(e.name)) continue;
        await rm(join(BRIEFINGS_DIR, e.name), { recursive: true, force: true });
        pruned++;
        console.log(`  pruned stale page: briefings/${e.name}/`);
    }
    return pruned;
}

/* A Names card with a ticker and no note is a silent content drop: the
   page still looks built, crawlers and readers just never see that name.
   December 21st, 2026 a text extractor reported bare AMZN and TSLA cards
   that turned out to be full in a real browser, and nothing in the build
   would have caught the real version of that bug. This guard is that
   missing check, shared by generation and --check. */
export function emptyBiasCards(html) {
    const empty = [];
    const cardRe = /bd-bias-ticker">([^<]+)<\/div>\s*(?:<div class="bd-bias-dir[^>]*>[^<]*<\/div>\s*)?(?:<div class="bd-bias-note">([\s\S]*?)<\/div>)?/g;
    for (const m of String(html || '').matchAll(cardRe)) {
        const note = String(m[2] || '').replace(/<[^>]+>/g, '').trim();
        if (!note) empty.push(m[1].trim());
    }
    return empty;
}

function assertPageSeo(b, html) {
    const checks = [
        [`<title>${esc(b.title)} - The Briefing Desk - Blue Chip Signals</title>`, 'title'],
        [`<link rel="canonical" href="${SITE_ORIGIN}/briefings/${b.slug}/">`, 'canonical'],
        ['"@type":"Article"', 'Article schema'],
        [`datePublished":"${b.published_at}"`, 'datePublished'],
        [esc(b.title), 'issue title in body'],
        ['class="bd-art-title"', 'article h1'],
        ['<!--nav-fallback-start-->', 'nav fallback'],
        ['<!--footer-fallback-start-->', 'footer fallback'],
        ['data-base="../../"', 'placeholder base for depth-2 page'],
    ];
    for (const [needle, what] of checks) {
        if (!html.includes(needle)) fail(`generated page ${b.slug} is missing ${what}`);
    }
    if (/Loading briefing/.test(html)) fail(`generated page ${b.slug} still contains the loading shell`);
    const emptyCards = emptyBiasCards(html);
    if (emptyCards.length) fail(`generated page ${b.slug} has Names cards with no note text: ${emptyCards.join(', ')}`);
}

/* Hero photo for a briefing, when the brief job has pushed one.
   Convention: assets/images/brief-heroes/<slug>.jpg plus an optional
   <slug>.json sidecar {"credit": "...", "alt": "...", "source_url": "..."}.
   No Supabase column: the photo is a repo asset, so the static build picks
   it up from the checkout and the page falls back to the generated SVG
   artwork when no photo exists for that issue. */
async function heroFor(slug) {
    const base = join(HERO_DIR, slug);
    try {
        await stat(base + '.jpg');
    } catch (_) {
        return null;
    }
    let credit = 'Briefing Desk photo';
    let alt = '';
    try {
        const sidecar = JSON.parse(await readFile(base + '.json', 'utf8'));
        if (sidecar.credit) credit = sidecar.credit;
        if (sidecar.alt) alt = sidecar.alt;
    } catch (_) { /* sidecar optional; caption falls back to a plain credit */ }
    return { image: '/assets/images/brief-heroes/' + slug + '.jpg', credit, alt };
}

async function run() {
    const rows = await fetchPublished();
    console.log(`build-briefings: ${rows.length} published briefings`);
    const publishedSlugs = new Set(rows.map(r => r.slug));
    let written = 0;
    for (const b of rows) {
        const hero = await heroFor(b.slug);
        if (hero) {
            b.hero_image = hero.image;
            b.hero_credit = hero.credit;
            if (hero.alt) b.hero_alt = hero.alt;
        }
        const articleHtml = composeBriefingHtml(b, relatedFor(b, rows));
        const html = pageHtml(b, articleHtml);
        assertPageSeo(b, html);
        if (await writeIfChanged(join(BRIEFINGS_DIR, b.slug, 'index.html'), html)) written++;
    }
    const pruned = await pruneStale(publishedSlugs);
    const archiveChanged = await updateArchive(rows);
    const sitemapChanged = await updateSitemap(rows);
    console.log(`build-briefings: ${written} pages written/updated, ${pruned} pruned, `
        + `archive ${archiveChanged ? 'updated' : 'unchanged'}, sitemap ${sitemapChanged ? 'updated' : 'unchanged'}`);
}

/* --check: validate the generated tree on disk without touching Supabase.
   Every committed briefing page must carry its SEO fields, the sitemap must
   parse and cover every generated page, and the archive mounts must be
   pre-rendered (no empty mounts, no loading shell). */
async function check() {
    const sitemap = await readFile(SITEMAP_PATH, 'utf8');
    if (!/<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/.test(sitemap)) {
        fail('sitemap.xml is not a valid urlset');
    }
    const sitemapSlugs = new Set([...sitemap.matchAll(/<loc>https:\/\/bcs\.ad\/briefings\/([a-z0-9-]+)\/?<\/loc>/g)].map(m => m[1]));
    let entries = [];
    try { entries = await readdir(BRIEFINGS_DIR, { withFileTypes: true }); } catch (_) { fail('briefings/ directory is missing'); }
    const pageSlugs = entries.filter(e => e.isDirectory()).map(e => e.name);
    if (!pageSlugs.length) fail('no generated briefing pages on disk');
    let failures = 0;
    for (const slug of pageSlugs) {
        if (!SLUG_RE.test(slug)) { console.error(`bad page directory: briefings/${slug}/`); failures++; continue; }
        let html;
        try { html = await readFile(join(BRIEFINGS_DIR, slug, 'index.html'), 'utf8'); }
        catch (_) { console.error(`missing index.html: briefings/${slug}/`); failures++; continue; }
        const needs = [
            '<title>', '<meta name="description"',
            `<link rel="canonical" href="${SITE_ORIGIN}/briefings/${slug}/">`,
            '"@type":"Article"', 'datePublished', 'bd-art-title', 'bd-body',
            '<!--nav-fallback-start-->', '<!--footer-fallback-start-->',
            'data-base="../../"',
        ];
        for (const n of needs) {
            if (!html.includes(n)) { console.error(`briefings/${slug}/index.html missing: ${n}`); failures++; }
        }
        if (/Loading briefing/.test(html)) { console.error(`briefings/${slug}/index.html contains the loading shell`); failures++; }
        const emptyCards = emptyBiasCards(html);
        if (emptyCards.length) { console.error(`briefings/${slug}/index.html has Names cards with no note text: ${emptyCards.join(', ')}`); failures++; }
        if (!sitemapSlugs.has(slug)) { console.error(`sitemap.xml is missing briefings/${slug}`); failures++; }
    }
    for (const slug of sitemapSlugs) {
        if (!pageSlugs.includes(slug)) { console.error(`sitemap lists briefings/${slug} but no page exists`); failures++; }
    }
    const archive = await readFile(ARCHIVE_PATH, 'utf8');
    for (const name of ['LEAD', 'ARCHIVE']) {
        const m = archive.match(new RegExp(`<!-- GENERATED:BRIEFINGS-${name}:START -->([\\s\\S]*?)<!-- GENERATED:BRIEFINGS-${name}:END -->`));
        if (!m || !m[1].trim() || /Loading briefing/.test(m[1])) {
            console.error(`briefings.html ${name} mount is empty or still a shell`); failures++;
        }
    }
    if (!archive.includes('/briefings/')) { console.error('briefings.html has no clean briefing links'); failures++; }
    if (failures) fail(`--check found ${failures} problem(s)`);
    console.log(`build-briefings --check: OK (${pageSlugs.length} pages, sitemap covers all)`);
}

const isMain = process.argv[1]
    && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
    try {
        if (process.argv.includes('--check')) await check();
        else await run();
    } catch (e) {
        fail(e.message);
    }
}
