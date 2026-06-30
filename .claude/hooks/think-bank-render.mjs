// Think Bank static renderer.
// Reads .claude/think-bank.json, settles a force-directed layout, and writes a
// fully self-contained .claude/think-bank.html: an inline SVG graph that renders
// with NO JavaScript (so it shows in any file preview / sandboxed webview), plus a
// readable, categorized list of every thought. Run via: think-bank.sh build.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

// Script lives at .claude/hooks/think-bank-render.mjs → resolve two levels up to repo root.
// Using import.meta.url makes paths correct regardless of CWD or CLAUDE_PROJECT_DIR.
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');

const JSON_PATH   = join(REPO_ROOT, '.claude', 'think-bank.json');
const OUT         = join(REPO_ROOT, '.claude', 'think-bank.html');
const OUT3        = join(REPO_ROOT, '.claude', 'think-bank-3d.html');
const OUT_DEPLOY  = join(REPO_ROOT, 'think-bank.html'); // staff-gated page published to the site at /think-bank
const APP3D       = join(REPO_ROOT, '.claude', 'hooks', 'think-bank-3d.app.js');
// Categories whose thoughts must never enter the deployed payload. Client-side gating
// hides the UI, not the page source, so anything exploitable (security findings) stays
// local only. These nodes remain in .claude/ (excluded from the Pages build).
const DEPLOY_EXCLUDE = new Set(['security']);

let data;
try {
  data = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
} catch (err) {
  // A corrupt memory file must never take down the whole site deploy. Warn loudly,
  // skip rendering the (staff-only, non-critical) /think-bank page, and let the rest
  // of the Pages build proceed. Fix the JSON and re-deploy to refresh the page.
  console.error(`[think-bank-render] SKIPPED — ${JSON_PATH} is not valid JSON: ${err.message}`);
  console.error('[think-bank-render] Site deploy continues; /think-bank page not updated this run.');
  process.exit(0);
}
const cats = data.categories || [];
const catColor = Object.fromEntries(cats.map(c => [c.id, c.color]));
const catName = Object.fromEntries(cats.map(c => [c.id, c.name]));
const colorOf = n => catColor[n.category] || '#b3a17d';

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- Force layout (settled synchronously, then frozen into the SVG) ----
const nodes = data.nodes.map((n, i) => {
  const a = i / data.nodes.length * Math.PI * 2;
  return { ...n, x: Math.cos(a) * 70, y: Math.sin(a) * 70, vx: 0, vy: 0, deg: 0 };
});
const idx = Object.fromEntries(nodes.map(n => [n.id, n]));
const edges = (data.edges || []).filter(e => idx[e.from] && idx[e.to]);
edges.forEach(e => { idx[e.from].deg++; idx[e.to].deg++; });

let alpha = 1;
for (let t = 0; t < 600; t++) {
  const k = alpha;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 0.01, d = Math.sqrt(d2);
      const rep = 3000 / d2, fx = dx / d * rep, fy = dy / d * rep;
      a.vx += fx * k; a.vy += fy * k; b.vx -= fx * k; b.vy -= fy * k;
    }
  }
  edges.forEach(e => {
    const a = idx[e.from], b = idx[e.to];
    let dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
    const f = (d - 115) * 0.02 * k, fx = dx / d * f, fy = dy / d * f;
    a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
  });
  nodes.forEach(n => { n.vx += (-n.x) * 0.006 * k; n.vy += (-n.y) * 0.006 * k; n.vx *= 0.85; n.vy *= 0.85; n.x += n.vx; n.y += n.vy; });
  alpha = Math.max(alpha * 0.99, 0.02);
}

const radius = n => 13 + Math.min(n.deg, 6) * 3;
let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
nodes.forEach(n => { const r = radius(n) + 46; // room for the label under each node
  minx = Math.min(minx, n.x - r); miny = Math.min(miny, n.y - r);
  maxx = Math.max(maxx, n.x + r); maxy = Math.max(maxy, n.y + r); });
const pad = 24;
const vbx = minx - pad, vby = miny - pad, vbw = (maxx - minx) + pad * 2, vbh = (maxy - miny) + pad * 2;

// ---- SVG ----
const edgeSvg = edges.map(e => {
  const a = idx[e.from], b = idx[e.to];
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(201,176,55,0.28)" stroke-width="1.5"/>`;
}).join('');

const nodeSvg = nodes.map(n => {
  const r = radius(n);
  return `<a href="#node-${esc(n.id)}">`
    + `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${r}" fill="${colorOf(n)}" stroke="rgba(0,0,0,0.35)" stroke-width="1"/>`
    + `<text x="${n.x.toFixed(1)}" y="${(n.y + r + 16).toFixed(1)}" text-anchor="middle" font-size="15" font-weight="700" fill="rgba(255,255,255,0.82)" font-family="-apple-system,Segoe UI,Roboto,sans-serif">${esc(n.name)}</text>`
    + `</a>`;
}).join('');

const svg = `<svg viewBox="${vbx.toFixed(0)} ${vby.toFixed(0)} ${vbw.toFixed(0)} ${vbh.toFixed(0)}" xmlns="http://www.w3.org/2000/svg" class="graph" role="img" aria-label="Think Bank knowledge graph">`
  + `<g>${edgeSvg}</g><g>${nodeSvg}</g></svg>`;

// ---- Legend ----
const legend = cats.filter(c => nodes.some(n => n.category === c.id)).map(c => {
  const count = nodes.filter(n => n.category === c.id).length;
  return `<span class="chip"><span class="dot" style="background:${c.color}"></span>${esc(c.name)} (${count})</span>`;
}).join('');

// ---- Readable list, grouped by category ----
const list = cats.filter(c => nodes.some(n => n.category === c.id)).map(c => {
  const items = nodes.filter(n => n.category === c.id).map(n => {
    const rel = edges.filter(e => e.from === n.id || e.to === n.id).map(e => {
      const other = e.from === n.id ? idx[e.to] : idx[e.from];
      const dir = e.from === n.id ? e.rel : ('&larr; ' + e.rel);
      return `<a class="lnk" href="#node-${esc(other.id)}">${esc(other.name)} <span class="rel">(${dir})</span></a>`;
    }).join('');
    const tags = (n.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('');
    return `<article class="card" id="node-${esc(n.id)}">`
      + `<div class="cardhead"><span class="dot" style="background:${colorOf(n)}"></span><h3>${esc(n.name)}</h3></div>`
      + `<p class="learned">${esc(n.learned)}</p>`
      + `<p class="ctx"><span class="lbl">Where it came from</span>${esc(n.context)}</p>`
      + (tags ? `<div class="tags">${tags}</div>` : '')
      + (rel ? `<div class="links"><span class="lbl">Linked</span>${rel}</div>` : '')
      + `<div class="meta">${esc(n.source || '')} · ${esc(n.confidence || '')} · ${esc(n.updated || n.created || '')}</div>`
      + `</article>`;
  }).join('');
  return `<section class="catsec"><h2><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</h2>${items}</section>`;
}).join('');

const html = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Think Bank — Knowledge Web</title>
<style>
  :root{--gold:#c9b037;--gold-soft:#E2CFB5;--bg:#080B0F;--panel:rgba(10,14,22,0.72);--line:rgba(201,176,55,0.18);--muted:#A0A0A0}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%}
  .wrap{max-width:760px;margin:0 auto;padding:20px 16px 60px}
  h1{font-size:1.2rem;margin:0 0 4px}.h1 b{color:var(--gold-soft)}
  .sub{color:var(--muted);font-size:0.74rem;margin:0 0 14px;line-height:1.4}
  .graph{width:100%;height:auto;display:block;background:radial-gradient(circle at 50% 40%,rgba(201,176,55,0.05),transparent 70%);
    border:1px solid var(--line);border-radius:14px;margin-bottom:14px}
  .legend{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:22px}
  .chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;font-size:0.62rem;font-weight:700;
    border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:rgba(255,255,255,0.66)}
  .dot{width:9px;height:9px;border-radius:50%;flex:none}
  .catsec{margin-bottom:26px}
  .catsec>h2{display:flex;align-items:center;gap:8px;font-size:0.7rem;text-transform:uppercase;letter-spacing:0.14em;
    color:rgba(255,255,255,0.5);margin:0 0 10px;font-weight:800}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:14px;margin-bottom:10px;
    box-shadow:0 10px 28px rgba(0,0,0,0.3)}
  .card:target{border-color:rgba(201,176,55,0.55);box-shadow:0 0 0 2px rgba(201,176,55,0.25)}
  .cardhead{display:flex;align-items:center;gap:8px;margin-bottom:8px}
  .cardhead h3{margin:0;font-size:0.96rem}
  .learned{margin:0 0 10px;font-size:0.82rem;line-height:1.5;color:rgba(255,255,255,0.9)}
  .ctx{margin:0 0 10px;font-size:0.74rem;line-height:1.5;color:var(--muted)}
  .lbl{display:block;font-size:0.54rem;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:rgba(255,255,255,0.4);margin-bottom:3px}
  .tags{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px}
  .tag{font-size:0.6rem;color:rgba(255,255,255,0.5);background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:5px;padding:2px 7px}
  .links{margin-bottom:10px}
  .lnk{display:block;font-size:0.76rem;color:var(--gold-soft);text-decoration:none;padding:3px 0}
  .rel{color:var(--muted);font-style:italic}
  .meta{font-size:0.62rem;color:rgba(255,255,255,0.35)}
  a{color:var(--gold-soft)}
  text{pointer-events:none}
</style></head>
<body><div class="wrap">
  <h1 class="h1">Think <b>Bank</b> Web</h1>
  <p class="sub">${nodes.length} thoughts, ${edges.length} links. The map renders with no scripts, so it shows anywhere. Tap a node to jump to what was learned. For the spatial 3D version (orbit, zoom, isolate categories), open <code>think-bank-3d.html</code> in a real browser. Generated by think-bank.sh build.</p>
  ${svg}
  <div class="legend">${legend}</div>
  ${list}
</div></body></html>`;

writeFileSync(OUT, html);

// ---- 3D spatial viewer (interactive, needs a real browser) ----
// Settle a 3D force layout, bake positions in, and inline the app so the file is
// self-contained and works offline.
const n3 = data.nodes.map((n, i) => {
  const phi = Math.acos(1 - 2 * (i + 0.5) / data.nodes.length);
  const theta = Math.PI * (1 + Math.sqrt(5)) * i;
  return { ...n, x: Math.sin(phi) * Math.cos(theta) * 60, y: Math.sin(phi) * Math.sin(theta) * 60, z: Math.cos(phi) * 60, vx: 0, vy: 0, vz: 0, deg: 0 };
});
const i3 = Object.fromEntries(n3.map(n => [n.id, n]));
const e3 = (data.edges || []).filter(e => i3[e.from] && i3[e.to]);
e3.forEach(e => { i3[e.from].deg++; i3[e.to].deg++; });
let a3 = 1;
for (let t = 0; t < 700; t++) {
  const k = a3;
  for (let i = 0; i < n3.length; i++) {
    const A = n3[i];
    for (let j = i + 1; j < n3.length; j++) {
      const B = n3[j];
      let dx = A.x - B.x, dy = A.y - B.y, dz = A.z - B.z, d2 = dx * dx + dy * dy + dz * dz || 0.01, d = Math.sqrt(d2);
      const rep = 2600 / d2, fx = dx / d * rep, fy = dy / d * rep, fz = dz / d * rep;
      A.vx += fx * k; A.vy += fy * k; A.vz += fz * k; B.vx -= fx * k; B.vy -= fy * k; B.vz -= fz * k;
    }
  }
  e3.forEach(e => {
    const A = i3[e.from], B = i3[e.to];
    let dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    const f = (d - 95) * 0.02 * k, fx = dx / d * f, fy = dy / d * f, fz = dz / d * f;
    A.vx += fx; A.vy += fy; A.vz += fz; B.vx -= fx; B.vy -= fy; B.vz -= fz;
  });
  n3.forEach(N => { N.vx += (-N.x) * 0.005 * k; N.vy += (-N.y) * 0.005 * k; N.vz += (-N.z) * 0.005 * k; N.vx *= 0.86; N.vy *= 0.86; N.vz *= 0.86; N.x += N.vx; N.y += N.vy; N.z += N.vz; });
  a3 = Math.max(a3 * 0.99, 0.02);
}
const data3 = JSON.stringify({
  categories: cats,
  nodes: n3.map(n => ({ id: n.id, name: n.name, category: n.category, learned: n.learned, context: n.context, tags: n.tags || [], source: n.source, confidence: n.confidence, created: n.created, updated: n.updated, x: +n.x.toFixed(2), y: +n.y.toFixed(2), z: +n.z.toFixed(2) })),
  edges: e3.map(e => ({ from: e.from, to: e.to, rel: e.rel }))
});
const app3d = readFileSync(APP3D, 'utf8');

const html3 = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<title>Think Bank — 3D Web</title>
<style>
  :root{--gold:#c9b037;--gold-soft:#E2CFB5;--bg:#070a0f;--panel:rgba(10,14,22,0.86);--line:rgba(201,176,55,0.18);--muted:#A0A0A0}
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;overflow:clip;background:radial-gradient(circle at 50% 38%,#0d1320,#05070c 70%);color:#fff;
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%;touch-action:none}
  #stage{position:fixed;inset:0;top:0;right:0;bottom:0;left:0}
  canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
  .hud{position:fixed;top:10px;left:10px;z-index:5;max-width:min(74vw,300px)}
  .title{font-size:0.7rem;font-weight:800}.title b{color:var(--gold-soft)}
  .sub{font-size:0.5rem;color:var(--muted);line-height:1.35;margin-top:2px}
  .tools{position:fixed;top:10px;right:10px;z-index:5;display:flex;gap:6px}
  .tbtn{height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--gold-soft);
    font-size:0.56rem;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px}
  .tbtn.on{background:rgba(201,176,55,0.18);border-color:rgba(201,176,55,0.5)}
  .legend{position:fixed;bottom:10px;left:12px;right:12px;z-index:5;display:flex;flex-wrap:wrap;gap:4px;justify-content:center}
  .chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;cursor:pointer;font-size:0.52rem;font-weight:700;
    border:1px solid rgba(255,255,255,0.1);background:rgba(10,14,22,0.7);color:rgba(255,255,255,0.66);user-select:none}
  .chip .cdot{width:7px;height:7px;border-radius:50%}
  .chip.on{border-color:rgba(201,176,55,0.6);color:#fff}.chip.off{opacity:0.32}
  .panel{position:fixed;top:0;right:0;width:min(360px,92vw);height:100%;overflow:auto;z-index:6;padding:56px 18px 90px;
    border-left:1px solid var(--line);background:var(--panel);backdrop-filter:blur(12px);box-shadow:-18px 0 40px rgba(0,0,0,0.5);
    transform:translateX(100%);transition:transform .22s ease}
  .panel.open{transform:none}
  .panel .cat{display:inline-block;font-size:0.56rem;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;padding:3px 9px;border-radius:999px;margin-bottom:10px}
  .panel h2{margin:0 0 10px;font-size:1.06rem;line-height:1.2}
  .field{margin:13px 0}
  .label{font-size:0.55rem;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:rgba(255,255,255,0.4);margin-bottom:5px}
  .val{font-size:0.8rem;line-height:1.5;color:rgba(255,255,255,0.9)}.val.muted,.muted{color:var(--muted);font-size:0.74rem}
  .tags{display:flex;flex-wrap:wrap;gap:5px}
  .tag{font-size:0.6rem;color:rgba(255,255,255,0.5);background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:5px;padding:2px 7px}
  #p-links a{display:block;font-size:0.76rem;color:var(--gold-soft);text-decoration:none;padding:4px 0;cursor:pointer}
  #p-links .rel{color:var(--muted);font-style:italic}
  .meta{font-size:0.62rem;color:rgba(255,255,255,0.35)}
  .close{position:absolute;top:14px;right:16px;cursor:pointer;color:var(--muted);font-size:1.5rem;line-height:1}
  .hint{position:fixed;bottom:50px;left:0;right:0;text-align:center;z-index:4;font-size:0.56rem;color:rgba(255,255,255,0.3)}
  #err{display:none;position:fixed;inset:0;align-items:center;justify-content:center;z-index:9;color:#ff8a8a;font-size:0.8rem;padding:24px;text-align:center}
</style></head>
<body>
  <div id="stage"><canvas id="c"></canvas></div>
  <div class="hud"><div class="title">Think <b>Bank</b> 3D</div>
    <div class="sub">Drag to orbit, scroll or pinch to zoom, tap a node to read it, tap a category to isolate it.</div></div>
  <div class="tools">
    <button class="tbtn" id="spin">spin</button>
    <button class="tbtn" id="reset">reset</button>
  </div>
  <aside class="panel" id="panel">
    <span class="close" id="close">&times;</span>
    <span class="cat" id="p-cat"></span>
    <h2 id="p-name"></h2>
    <div class="field"><div class="label">What was learned</div><div class="val" id="p-learned"></div></div>
    <div class="field"><div class="label">Where it came from</div><div class="val muted" id="p-context"></div></div>
    <div class="field"><div class="label">Tags</div><div class="tags" id="p-tags"></div></div>
    <div class="field"><div class="label">Linked thoughts</div><div id="p-links"></div></div>
    <div class="field"><div class="meta" id="p-meta"></div></div>
  </aside>
  <div class="legend" id="legend"></div>
  <div id="err"></div>
  <script>window.THINK_BANK = ${data3};</script>
  <script>${app3d}</script>
</body></html>`;
writeFileSync(OUT3, html3);

// ---- Deployed staff-gated page (/think-bank), security nodes stripped from payload ----
const depNodes = n3.filter(n => !DEPLOY_EXCLUDE.has(n.category));
const depIds = new Set(depNodes.map(n => n.id));
const depEdges = e3.filter(e => depIds.has(e.from) && depIds.has(e.to));
const depCats = cats.filter(c => depNodes.some(n => n.category === c.id));
const dataDeploy = JSON.stringify({
  categories: depCats,
  nodes: depNodes.map(n => ({ id: n.id, name: n.name, category: n.category, learned: n.learned, context: n.context, tags: n.tags || [], source: n.source, confidence: n.confidence, created: n.created, updated: n.updated, x: +n.x.toFixed(2), y: +n.y.toFixed(2), z: +n.z.toFixed(2) })),
  edges: depEdges.map(e => ({ from: e.from, to: e.to, rel: e.rel }))
});

const deployHtml = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<title>Think Bank — Blue Chip Signals</title>
<link rel="icon" href="assets/images/favicon.ico" sizes="any">
<link rel="icon" type="image/png" href="assets/images/favicon-16x16.png" sizes="16x16">
<link rel="icon" type="image/png" href="assets/images/favicon-32x32.png" sizes="32x32">
<link rel="apple-touch-icon" href="assets/images/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/css/fontawesome-subset.css">
<link rel="stylesheet" href="/assets/css/signal-style.css">
<style>
  :root{--gold:#c9b037;--gold-soft:#E2CFB5;--panelbg:rgba(12,16,24,0.88);--line:rgba(201,176,55,0.2);--muted:#A0A0A0}
  /* Solid dark base first so it can never fail to paint, then the BCS gold-wash texture. */
  html,body{background:#080B0F}
  body{margin:0;color:#fff;overflow:clip;touch-action:none}
  .fx-bg{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden}
  .fx-bg::before{content:'';position:absolute;inset:-20%;background:
    radial-gradient(ellipse 40% 38% at 18% 12%, rgba(179,161,125,0.10) 0%, transparent 60%),
    radial-gradient(ellipse 36% 40% at 85% 8%, rgba(226,207,181,0.07) 0%, transparent 60%),
    radial-gradient(ellipse 50% 50% at 50% 112%, rgba(179,161,125,0.06) 0%, transparent 60%);
    animation:fxdrift 24s ease-in-out infinite alternate}
  .fx-bg::after{content:'';position:absolute;inset:0;background-image:
    linear-gradient(rgba(179,161,125,0.04) 1px,transparent 1px),
    linear-gradient(90deg,rgba(179,161,125,0.04) 1px,transparent 1px);
    background-size:48px 48px;
    -webkit-mask-image:radial-gradient(ellipse 80% 60% at 50% 30%,#000 0%,transparent 80%);
    mask-image:radial-gradient(ellipse 80% 60% at 50% 30%,#000 0%,transparent 80%)}
  @keyframes fxdrift{from{transform:translate3d(-1.4%,-1%,0)}to{transform:translate3d(1.4%,1%,0)}}
  #stage{position:fixed;top:5.6rem;left:0;right:0;bottom:0;overflow:clip;z-index:1}
  #stage canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none;position:relative;z-index:1}
  .hud{position:absolute;top:10px;left:10px;z-index:5;max-width:min(60vw,228px);
    background:rgba(8,11,15,0.5);backdrop-filter:blur(8px);border:1px solid rgba(201,176,55,0.14);border-radius:9px;padding:5px 8px}
  .hud .title{font-size:0.62rem;font-weight:800;letter-spacing:0.01em}.hud .title b{color:var(--gold-soft)}
  .hud .sub{font-size:0.46rem;color:var(--muted);line-height:1.35;margin-top:2px}
  .tools{position:absolute;top:10px;right:10px;z-index:5;display:flex;gap:6px}
  .tbtn{height:26px;padding:0 9px;border-radius:8px;border:1px solid var(--line);background:var(--panelbg);color:var(--gold-soft);font-size:0.52rem;font-weight:700;cursor:pointer}
  .tbtn.on{background:rgba(201,176,55,0.18);border-color:rgba(201,176,55,0.5)}
  .legend{position:absolute;bottom:8px;left:10px;right:10px;z-index:5;display:flex;flex-wrap:wrap;gap:4px;justify-content:center}
  .chip{display:inline-flex;align-items:center;gap:5px;padding:3px 7px;border-radius:999px;cursor:pointer;font-size:0.5rem;font-weight:700;border:1px solid rgba(255,255,255,0.1);background:rgba(10,14,22,0.78);color:rgba(255,255,255,0.66);user-select:none}
  .chip .cdot{width:6px;height:6px;border-radius:50%}.chip.on{border-color:rgba(201,176,55,0.6);color:#fff}.chip.off{opacity:0.32}
  .panel{position:absolute;top:0;right:0;width:min(360px,92vw);height:100%;overflow:auto;z-index:6;padding:20px 18px 80px;border-left:1px solid var(--line);background:var(--panelbg);backdrop-filter:blur(12px);box-shadow:-18px 0 40px rgba(0,0,0,0.5);transform:translateX(100%);transition:transform .22s ease}
  .panel.open{transform:none}
  .panel .cat{display:inline-block;font-size:0.56rem;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;padding:3px 9px;border-radius:999px;margin-bottom:10px}
  .panel h2{margin:0 0 10px;font-size:1.04rem}
  .field{margin:12px 0}.label{font-size:0.55rem;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:rgba(255,255,255,0.4);margin-bottom:5px}
  .val{font-size:0.8rem;line-height:1.5;color:rgba(255,255,255,0.9)}.val.muted,.muted{color:var(--muted);font-size:0.74rem}
  .tags{display:flex;flex-wrap:wrap;gap:5px}.tag{font-size:0.6rem;color:rgba(255,255,255,0.5);background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:5px;padding:2px 7px}
  #p-links a{display:block;font-size:0.76rem;color:var(--gold-soft);text-decoration:none;padding:4px 0;cursor:pointer}#p-links .rel{color:var(--muted);font-style:italic}
  .meta{font-size:0.62rem;color:rgba(255,255,255,0.35)}
  .close{position:absolute;top:12px;right:14px;cursor:pointer;color:var(--muted);font-size:1.5rem;line-height:1}
  #err{display:none;position:absolute;inset:0;align-items:center;justify-content:center;z-index:9;color:#ff8a8a;font-size:0.8rem;padding:24px;text-align:center}
  #auth-gate{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:#080B0F}
  #auth-gate .gi{max-width:340px}
  .gate-spinner{width:34px;height:34px;margin:0 auto 16px;border:3px solid rgba(201,176,55,0.25);border-top-color:var(--gold);border-radius:50%;animation:tbspin 0.9s linear infinite}
  @keyframes tbspin{to{transform:rotate(360deg)}}
  #auth-gate h2{font-size:1.1rem;margin:0 0 8px}#auth-gate p{color:var(--muted);font-size:0.82rem;margin:0 0 16px}
  .gate-btn{display:inline-block;padding:0.6rem 1.2rem;border-radius:999px;background:linear-gradient(135deg,#f0dfb5,#c9b037);color:#0a0d12;font-weight:800;font-size:0.8rem;text-decoration:none}
  .hidden{display:none !important}
  @media (max-width:520px){#stage{top:4.7rem}}
  @media (prefers-reduced-motion:reduce){*{animation-duration:0.001ms !important}}
</style></head>
<body>
  <div class="fx-bg"></div>
  <section id="auth-gate"><div class="gi">
    <div class="gate-spinner" id="gate-spinner"></div>
    <h2 id="gate-title">Verifying access…</h2>
    <p id="gate-msg">Checking your staff credentials.</p>
    <a href="/login" class="gate-btn hidden" id="gate-login">Go to login</a>
  </div></section>

  <div id="nav-placeholder" data-nav-type="internal" data-base="/"></div>
  <script src="/assets/js/nav-component.js"></script>

  <main id="stage" class="hidden">
    <canvas id="c"></canvas>
    <div class="hud"><div class="title">Think <b>Bank</b> 3D</div>
      <div class="sub">Drag to orbit · pinch to zoom · tap a node or a category.</div></div>
    <div class="tools"><button class="tbtn" id="spin">spin</button><button class="tbtn" id="reset">reset</button></div>
    <aside class="panel" id="panel">
      <span class="close" id="close">&times;</span>
      <span class="cat" id="p-cat"></span>
      <h2 id="p-name"></h2>
      <div class="field"><div class="label">What was learned</div><div class="val" id="p-learned"></div></div>
      <div class="field"><div class="label">Where it came from</div><div class="val muted" id="p-context"></div></div>
      <div class="field"><div class="label">Tags</div><div class="tags" id="p-tags"></div></div>
      <div class="field"><div class="label">Linked thoughts</div><div id="p-links"></div></div>
      <div class="field"><div class="meta" id="p-meta"></div></div>
    </aside>
    <div class="legend" id="legend"></div>
    <div id="err"></div>
  </main>

  <script type="module">
    import { getSupabase } from '/src/lib/supabase-browser.js';
    import { isStaffUser } from '/assets/js/supabase-auth-check.js';
    function gate(t, m, login) {
      document.getElementById('gate-spinner').classList.add('hidden');
      document.getElementById('gate-title').textContent = t;
      document.getElementById('gate-msg').textContent = m;
      if (login) document.getElementById('gate-login').classList.remove('hidden');
    }
    (async () => {
      try {
        const supabase = await getSupabase();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return gate('Sign in required', 'Sign in as staff to view the Think Bank.', true);
        const staff = await isStaffUser(supabase);
        if (!staff) return gate('Access denied', 'Your account is not authorized for the Think Bank.');
        document.getElementById('auth-gate').style.display = 'none';
        document.getElementById('stage').classList.remove('hidden');
        window.dispatchEvent(new Event('resize'));
      } catch (e) {
        gate('Something went wrong', 'Could not verify access. Refresh to retry.');
      }
    })();
  </script>
  <script>window.THINK_BANK = ${dataDeploy};</script>
  <script>${app3d}</script>
</body></html>`;
writeFileSync(OUT_DEPLOY, deployHtml);

console.log(`Rendered ${OUT} (static SVG), ${OUT3} (3D local), ${OUT_DEPLOY} (staff-gated deploy: ${depNodes.length}/${nodes.length} nodes, security stripped) — ${edges.length} edges`);
