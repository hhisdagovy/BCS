// Think Bank static renderer.
// Reads .claude/think-bank.json, settles a force-directed layout, and writes a
// fully self-contained .claude/think-bank.html: an inline SVG graph that renders
// with NO JavaScript (so it shows in any file preview / sandboxed webview), plus a
// readable, categorized list of every thought. Run via: think-bank.sh build.

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = process.env.CLAUDE_PROJECT_DIR || '.';
const JSON_PATH = `${ROOT}/.claude/think-bank.json`;
const OUT = `${ROOT}/.claude/think-bank.html`;

const data = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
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
  <p class="sub">${nodes.length} thoughts, ${edges.length} links. The map renders with no scripts, so it shows anywhere. Tap a node to jump to what was learned. Generated by think-bank.sh build.</p>
  ${svg}
  <div class="legend">${legend}</div>
  ${list}
</div></body></html>`;

writeFileSync(OUT, html);
console.log(`Rendered ${OUT} (${nodes.length} nodes, ${edges.length} edges, static SVG)`);
