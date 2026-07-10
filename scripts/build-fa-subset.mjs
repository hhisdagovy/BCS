#!/usr/bin/env node
/**
 * build-fa-subset.mjs — Blue Chip Signals
 *
 * Generates a self-hosted Font Awesome 6.4.0 SUBSET containing ONLY the
 * icon glyphs actually used across the repo (both `fas`/solid and `fab`/brands,
 * plus `far`/regular if used). Replaces the third-party cdnjs all.min.css
 * (~102KB CSS + 150KB+108KB woff2 + 394KB+187KB ttf) with a tiny self-hosted
 * woff2-only subset and a minimal CSS file.
 *
 * What it does:
 *  1. Reads the FA 6.4.0 `all.min.css` metadata to map every icon name -> codepoint.
 *  2. Scans repo *.html and the markup-injecting assets/js/*.js for `<i class="...">`
 *     usages, resolving each icon's style (solid / brands / regular) from its
 *     style class (fas/fa-solid, fab/fa-brands, far/fa-regular; bare `fa`/`fa-fw`
 *     style-less usage defaults to solid).
 *  3. Runs pyftsubset (fonttools) to emit per-style woff2 subsets under assets/fonts/.
 *  4. Writes assets/css/fontawesome-subset.css with the FA base rules,
 *     @font-face blocks (font-display:swap) and the `.fa-NAME::before{content:...}`
 *     rules for ONLY the used icons.
 *
 * Tooling: requires `pyftsubset` (fonttools) + brotli. In CI these are installed
 * by the deploy workflow step before this script runs. The generated assets are
 * ALSO committed so the site works without a regenerate; re-run this script to
 * refresh them after adding new icons.
 *
 * The upstream FA woff2/css source is fetched via `npm pack @fortawesome/fontawesome-free@6.4.0`
 * into a temp dir (no source webfonts committed to the repo besides the subset output).
 *
 * Usage:  node scripts/build-fa-subset.mjs
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..');
const FA_VERSION = '6.4.0';
const OUT_FONTS = join(REPO, 'assets', 'fonts');
const OUT_CSS = join(REPO, 'assets', 'css', 'fontawesome-subset.css');

const STYLE_FONT = {
  solid:   { file: 'fa-solid-900.woff2',   weight: 900, family: 'Font Awesome 6 Free',   selectors: ['.fas', '.fa-solid'] },
  regular: { file: 'fa-regular-400.woff2', weight: 400, family: 'Font Awesome 6 Free',   selectors: ['.far', '.fa-regular'] },
  brands:  { file: 'fa-brands-400.woff2',  weight: 400, family: 'Font Awesome 6 Brands', selectors: ['.fab', '.fa-brands'] },
};

function log(...a) { console.log('[fa-subset]', ...a); }

// --- 1. Acquire upstream FA source (css metadata + webfonts) ----------------
function acquireSource() {
  const tmp = mkdtempSync(join(tmpdir(), 'fa-src-'));
  log(`fetching @fortawesome/fontawesome-free@${FA_VERSION} -> ${tmp}`);
  execSync(`npm pack @fortawesome/fontawesome-free@${FA_VERSION}`, { cwd: tmp, stdio: 'pipe' });
  const tgz = readdirSync(tmp).find(f => f.endsWith('.tgz'));
  execSync(`tar xzf ${tgz}`, { cwd: tmp, stdio: 'pipe' });
  const pkg = join(tmp, 'package');
  return {
    css: readFileSync(join(pkg, 'css', 'all.min.css'), 'utf8'),
    webfonts: join(pkg, 'webfonts'),
  };
}

// --- 2. Parse name -> codepoint from all.min.css ----------------------------
// Rules look like: .fa-name:before{content:"\fXXX"} and may share a content
// across multiple selectors (aliases): .fa-a:before,.fa-b:before{content:"\f000"}
function parseCodepoints(css) {
  const map = new Map(); // icon-name -> codepoint string (e.g. "f015")
  const re = /((?:\.fa-[a-z0-9-]+:before\s*,?\s*)+)\{content:"\\([0-9a-fA-F]+)"\}/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    const selectors = m[1].match(/\.fa-[a-z0-9-]+/g) || [];
    const cp = m[2].toLowerCase();
    for (const sel of selectors) {
      const name = sel.slice(1); // strip leading dot -> "fa-name"
      map.set(name.replace(/^fa-/, ''), cp);
    }
  }
  return map;
}

// --- 3. Scan repo for icon usage with style resolution ----------------------
const SKIP_DIRS = new Set(['node_modules', '.git', 'scratchpad', '.claude', 'assets', '_site']);
function walk(dir, exts, out = [], skip = SKIP_DIRS) {
  for (const e of readdirSync(dir)) {
    if (skip.has(e)) continue;
    const p = join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, exts, out, skip);
    else if (exts.some(x => p.endsWith(x))) out.push(p);
  }
  return out;
}

// FA non-icon utility/style classes that must never be treated as icon names.
const NON_ICON = new Set([
  'fa', 'fas', 'far', 'fab', 'fal', 'fat', 'fad', 'fass', 'fasr',
  'fa-solid', 'fa-regular', 'fa-brands', 'fa-light', 'fa-thin', 'fa-duotone', 'fa-sharp',
  'fa-fw', 'fa-lg', 'fa-sm', 'fa-xs', 'fa-xl', 'fa-2xs', 'fa-2x', 'fa-3x', 'fa-4x',
  'fa-5x', 'fa-6x', 'fa-7x', 'fa-8x', 'fa-9x', 'fa-10x',
  'fa-spin', 'fa-pulse', 'fa-spin-pulse', 'fa-spin-reverse', 'fa-beat', 'fa-fade',
  'fa-beat-fade', 'fa-bounce', 'fa-flip', 'fa-shake', 'fa-flip-horizontal',
  'fa-flip-vertical', 'fa-flip-both', 'fa-rotate-90', 'fa-rotate-180', 'fa-rotate-270',
  'fa-rotate-by', 'fa-border', 'fa-pull-left', 'fa-pull-right', 'fa-inverse',
  'fa-stack', 'fa-stack-1x', 'fa-stack-2x', 'fa-li', 'fa-ul', 'fa-layers',
  'fa-swap-opacity',
  // NOTE: bare `fa-rotate` is a REAL icon in FA6 (the sync/refresh double-arrow,
  // \f2f1), NOT a transform utility. The rotation transforms are fa-rotate-90/
  // 180/270/by, which are listed above. Do not add `fa-rotate` here.
]);

function styleFromClasses(classes) {
  if (classes.includes('fab') || classes.includes('fa-brands')) return 'brands';
  if (classes.includes('far') || classes.includes('fa-regular')) return 'regular';
  return 'solid'; // fas / fa-solid / bare fa default to solid
}

function scanUsage(codepoints) {
  // All .html and .js across the repo that may render or inject FA markup,
  // EXCEPT vendored/build dirs. `assets` is skipped by the default walk and
  // re-added explicitly so we scan our own assets/js but not other asset blobs.
  const files = walk(REPO, ['.html', '.js']).concat(
    walk(join(REPO, 'assets', 'js'), ['.js'], [], new Set(['node_modules', '.git']))
  );
  // style -> Set(iconName)
  const used = { solid: new Set(), regular: new Set(), brands: new Set() };
  const unmatched = new Set();
  // Match class attribute groups that contain an fa* token.
  const classAttr = /class\s*=\s*["'`]([^"'`]*\bfa[bsrl]?\b[^"'`]*|[^"'`]*\bfa-[a-z0-9-]+[^"'`]*)["'`]/g;
  // Match JS data/config strings such as `icon: 'fas fa-server'` that later
  // become class attributes. The old scanner only saw literal `class=` markup.
  const quotedClassGroup = /["'`]([^"'`]*\b(?:fa|fas|far|fab|fa-solid|fa-regular|fa-brands)\b[^"'`]*)["'`]/g;
  // Match standalone quoted icon tokens that JS composes into class strings,
  // e.g.  icon: 'fa-receipt'  /  verdictIcon = 'fa-arrow-trend-up'  /
  // ${cond ? 'fa-check-circle' : 'fa-exclamation-circle'}. These are appended to
  // a `fas`/`fab` style elsewhere; in this repo every such token is solid (verified),
  // so they resolve to the solid font unless a brands style sits in the same literal.
  const quotedIcon = /["'`](fa-[a-z][a-z0-9-]*)["'`]/g;

  for (const f of files) {
    const txt = readFileSync(f, 'utf8');
    let m;
    classAttr.lastIndex = 0;
    while ((m = classAttr.exec(txt)) !== null) {
      const classes = m[1].split(/\s+/).filter(Boolean);
      const hasFa = classes.some(c => c === 'fa' || /^fa[bsrl]$/.test(c) || c.startsWith('fa-'));
      if (!hasFa) continue;
      const style = styleFromClasses(classes);
      for (const c of classes) {
        if (NON_ICON.has(c)) continue;
        if (!c.startsWith('fa-')) continue;
        const name = c.slice(3);
        if (codepoints.has(name)) used[style].add(name);
        else unmatched.add(c);
      }
    }
    quotedClassGroup.lastIndex = 0;
    while ((m = quotedClassGroup.exec(txt)) !== null) {
      const classes = m[1].split(/\s+/).filter(Boolean);
      const style = styleFromClasses(classes);
      for (const c of classes) {
        if (NON_ICON.has(c) || !c.startsWith('fa-')) continue;
        const name = c.slice(3);
        if (codepoints.has(name)) used[style].add(name);
        else unmatched.add(c);
      }
    }
    // Second pass: standalone quoted fa- icon tokens (JS-composed markup).
    quotedIcon.lastIndex = 0;
    while ((m = quotedIcon.exec(txt)) !== null) {
      const cls = m[1];
      if (NON_ICON.has(cls)) continue;
      const name = cls.slice(3);
      if (!name) continue;
      if (codepoints.has(name)) used.solid.add(name);
      else unmatched.add(cls);
    }
  }
  return { used, unmatched, fileCount: files.length };
}

// --- 4. Subset each needed style via pyftsubset ----------------------------
function subset(style, names, codepoints, webfontsDir) {
  const cfg = STYLE_FONT[style];
  const src = join(webfontsDir, cfg.file);
  const dst = join(OUT_FONTS, cfg.file);
  const unicodes = [...names].map(n => 'U+' + codepoints.get(n).toUpperCase()).join(',');
  execSync(
    `pyftsubset "${src}" --flavor=woff2 --output-file="${dst}" ` +
    `--unicodes="${unicodes}" --layout-features='*' --no-hinting --desubroutinize`,
    { stdio: 'pipe' }
  );
  return { file: cfg.file, bytes: statSync(dst).size, count: names.size };
}

// --- 5. Emit the minimal self-hosted CSS -----------------------------------
function buildCss(used, codepoints, activeStyles) {
  const lines = [];
  lines.push('/* Font Awesome 6.4.0 SUBSET — self-hosted, generated by scripts/build-fa-subset.mjs');
  lines.push('   Contains ONLY the icons used across this repo. Do not hand-edit; re-run the script.');
  lines.push('   Replaces the third-party cdnjs all.min.css + full woff2/ttf webfonts. */');
  lines.push('');
  // @font-face blocks
  for (const style of activeStyles) {
    const cfg = STYLE_FONT[style];
    lines.push('@font-face{');
    lines.push(`  font-family:"${cfg.family}";`);
    lines.push('  font-style:normal;');
    lines.push(`  font-weight:${cfg.weight};`);
    lines.push('  font-display:swap;');
    lines.push(`  src:url("../fonts/${cfg.file}") format("woff2");`);
    lines.push('}');
  }
  lines.push('');
  // Base FA rules (verbatim behavior from FA core).
  lines.push('.fa,.fas,.fa-solid,.far,.fa-regular,.fab,.fa-brands{');
  lines.push('  -moz-osx-font-smoothing:grayscale;');
  lines.push('  -webkit-font-smoothing:antialiased;');
  lines.push('  display:var(--fa-display,inline-block);');
  lines.push('  font-style:normal;');
  lines.push('  font-variant:normal;');
  lines.push('  line-height:1;');
  lines.push('  text-rendering:auto;');
  lines.push('}');
  lines.push('.fas,.fa-solid,.far,.fa-regular,.fa{font-family:"Font Awesome 6 Free";}');
  // Regular is folded into the solid weight (the regular source font is corrupt);
  // .far/.fa-regular therefore use weight 900 so their glyphs resolve from the solid subset.
  lines.push('.fas,.fa-solid,.far,.fa-regular,.fa{font-weight:900;}');
  lines.push('.fab,.fa-brands{font-family:"Font Awesome 6 Brands";font-weight:400;}');
  // Common utility/animation rules that the markup may rely on.
  lines.push('.fa-fw{text-align:center;width:1.25em;}');
  lines.push('.fa-spin{animation:fa-spin 2s linear infinite;}');
  lines.push('.fa-pulse,.fa-spin-pulse{animation:fa-spin 1s steps(8) infinite;}');
  lines.push('@keyframes fa-spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}');
  lines.push('@media (prefers-reduced-motion:reduce){.fa-spin,.fa-pulse,.fa-spin-pulse{animation-delay:-1ms;animation-duration:1ms;animation-iteration-count:1;}}');
  lines.push('');
  // Per-icon content rules. Union across styles (same name -> same codepoint).
  const allNames = new Map(); // name -> cp
  for (const style of activeStyles) for (const n of used[style]) allNames.set(n, codepoints.get(n));
  for (const [name, cp] of [...allNames].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`.fa-${name}::before{content:"\\${cp}";}`);
  }
  lines.push('');
  writeFileSync(OUT_CSS, lines.join('\n'));
  return allNames.size;
}

// --- main -------------------------------------------------------------------
function main() {
  mkdirSync(OUT_FONTS, { recursive: true });
  const { css, webfonts } = acquireSource();
  const codepoints = parseCodepoints(css);
  log(`parsed ${codepoints.size} icon codepoints from FA ${FA_VERSION}`);

  const { used, unmatched, fileCount } = scanUsage(codepoints);
  log(`scanned ${fileCount} files`);

  // The FA 6.4.0 free `fa-regular-400.woff2` shipped in the npm tarball has a
  // truncated `glyf` table and cannot be subset. Regular is used by exactly one
  // icon in this repo (`fa-eye`, in the staff-only CRM), and that glyph also
  // exists in solid. Fold every regular icon that exists in solid into the solid
  // subset and let `.far`/`.fa-regular` fall back to the solid family. Any
  // regular-only icon would be reported here so it is never silently dropped.
  if (used.regular.size) {
    const foldable = [...used.regular].filter(n => codepoints.has(n));
    const regularOnly = foldable.filter(n => !used.solid.has(n));
    for (const n of foldable) used.solid.add(n);
    log(`  regular: folding ${foldable.length} icon(s) into solid (regular source font is corrupt); ` +
        `regular-only -> rendered as solid: ${regularOnly.length ? regularOnly.join(', ') : 'none'}`);
    used.regular = new Set();
  }

  const activeStyles = Object.keys(STYLE_FONT).filter(s => used[s].size > 0);
  for (const s of activeStyles) log(`  ${s}: ${used[s].size} icons`);
  if (unmatched.size) log(`  UNMATCHED (not FA 6.4.0 icon names, ignored): ${[...unmatched].sort().join(', ')}`);

  const fontReport = [];
  for (const s of activeStyles) fontReport.push(subset(s, used[s], codepoints, webfonts));
  const ruleCount = buildCss(used, codepoints, activeStyles);

  log('subset woff2 written:');
  for (const r of fontReport) log(`  ${r.file}: ${(r.bytes / 1024).toFixed(1)}KB (${r.count} glyphs)`);
  log(`css written: ${relative(REPO, OUT_CSS)} (${ruleCount} icon rules)`);
}

main();
