/* Think Bank 3D — a self-contained spatial knowledge web. No libraries.
   Nodes live in 3D; the camera orbits (drag), zooms (wheel/pinch), and depth-sorts
   so it reads as a real space. Click a node to open its thought; click a category to
   isolate it and the thoughts it links to. Reads window.THINK_BANK (positions baked
   in by think-bank-render.mjs). Needs a real browser, not a sandboxed file preview. */
(function () {
  const D = window.THINK_BANK;
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('c');
  const errEl = document.getElementById('err');
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  function fail(msg) { if (errEl) { errEl.style.display = 'flex'; errEl.textContent = '3D view error: ' + msg; } }

  try {
    if (!ctx) return fail('canvas unsupported');
    if (!D || !D.nodes || !D.nodes.length) return fail('no data');

    const cat = {}; (D.categories || []).forEach(c => cat[c.id] = c);
    const colorOf = n => (cat[n.category] || {}).color || '#b3a17d';
    const nodes = D.nodes;
    const idx = {}; nodes.forEach(n => { n.deg = 0; idx[n.id] = n; });
    const edges = (D.edges || []).filter(e => idx[e.from] && idx[e.to]);
    const neighbors = {};
    edges.forEach(e => {
      idx[e.from].deg++; idx[e.to].deg++;
      (neighbors[e.from] = neighbors[e.from] || []).push(e.to);
      (neighbors[e.to] = neighbors[e.to] || []).push(e.from);
    });
    const radius = n => 9 + Math.min(n.deg, 6) * 2.4;

    let W, H, DPR;
    function resize() {
      DPR = window.devicePixelRatio || 1;
      W = stage.clientWidth || window.innerWidth;
      H = stage.clientHeight || window.innerHeight;
      canvas.width = W * DPR; canvas.height = H * DPR;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    window.addEventListener('resize', resize); resize();

    // Camera
    let rotX = 0.45, rotY = 0.5, zoom = 1, autoSpin = true;
    let velX = 0, velY = 0, target = null; // velX/velY = orbit momentum; target = eased focus
    const FOV = 1500;
    let selected = null, hover = null, focusCat = null;
    let P = {};
    let dragging = false, last = null, moved = 0, pinch = 0; // declared before loop() reads them
    const clampX = v => Math.max(-1.45, Math.min(1.45, v));

    function project(n) {
      const cy = Math.cos(rotY), sy = Math.sin(rotY);
      const x1 = n.x * cy - n.z * sy;
      const z1 = n.x * sy + n.z * cy;
      const cx = Math.cos(rotX), sx = Math.sin(rotX);
      const y1 = n.y * cx - z1 * sx;
      const z2 = n.y * sx + z1 * cx;
      const persp = FOV / (FOV + z2);
      return { x: W / 2 + x1 * persp * zoom, y: H / 2 + y1 * persp * zoom, s: persp * zoom, z: z2 };
    }

    function inFocusNeighborhood(n) {
      if (!focusCat) return true;
      if (n.category === focusCat) return true;
      return (neighbors[n.id] || []).some(id => idx[id] && idx[id].category === focusCat);
    }
    const show = n => inFocusNeighborhood(n);

    function draw() {
      ctx.clearRect(0, 0, W, H);
      P = {}; nodes.forEach(n => P[n.id] = project(n));

      edges.forEach(e => {
        const a = idx[e.from], b = idx[e.to];
        if (!show(a) || !show(b)) return;
        const pa = P[a.id], pb = P[b.id];
        const active = selected && (e.from === selected.id || e.to === selected.id);
        ctx.strokeStyle = active ? 'rgba(201,176,55,0.7)' : 'rgba(201,176,55,0.13)';
        ctx.lineWidth = active ? 1.7 : 0.8;
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      });

      const order = nodes.filter(show).slice().sort((a, b) => P[b.id].z - P[a.id].z);
      order.forEach(n => {
        const p = P[n.id], r = Math.max(2.5, radius(n) * p.s);
        const isSel = selected === n, isHov = hover === n;
        const linked = selected && (neighbors[selected.id] || []).indexOf(n.id) !== -1;
        const dim = (selected && !isSel && !linked) ? 0.26
          : (focusCat && n.category !== focusCat) ? 0.5 : 1;
        const depth = Math.max(0.32, Math.min(1, p.s));
        ctx.globalAlpha = dim * depth;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = colorOf(n); ctx.fill();
        if (isSel || isHov) { ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.stroke(); }
        // Labels: only the front-most nodes at rest (plus the selected node, its
        // neighbors, and any hovered node) so they do not pile up; truncated and
        // clamped so they never overlap badly or run off the screen edge.
        const emphasize = isSel || isHov || linked;
        if (emphasize || p.s > 1.04) {
          ctx.globalAlpha = dim;
          ctx.fillStyle = 'rgba(255,255,255,' + (emphasize ? 0.98 : 0.64) + ')';
          ctx.font = (isSel ? '700 ' : '') + Math.max(9, Math.round(10.5 * Math.min(1.18, p.s))) + 'px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif';
          ctx.textAlign = 'center';
          let text = n.name; const maxW = Math.min(148, W - 16);
          if (ctx.measureText(text).width > maxW) {
            while (text.length > 4 && ctx.measureText(text + '…').width > maxW) text = text.slice(0, -1);
            text += '…';
          }
          const half = ctx.measureText(text).width / 2 + 6;
          const cx = Math.max(half, Math.min(W - half, p.x));
          ctx.shadowColor = 'rgba(0,0,0,0.82)'; ctx.shadowBlur = 4;
          ctx.fillText(text, cx, p.y + r + 12);
          ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
      });
    }

    function loop() {
      if (target) {
        // Eased camera focus toward a selected node, then release.
        rotX += (target.rx - rotX) * 0.1;
        rotY += (target.ry - rotY) * 0.1;
        zoom += (target.zoom - zoom) * 0.1;
        if (Math.abs(target.rx - rotX) < 0.002 && Math.abs(target.ry - rotY) < 0.002 && Math.abs(target.zoom - zoom) < 0.01) target = null;
      } else if (dragging) {
        // live rotation handled in move()
      } else if (Math.abs(velX) > 0.0002 || Math.abs(velY) > 0.0002) {
        rotY += velY; rotX = clampX(rotX + velX); velX *= 0.93; velY *= 0.93; // momentum
      } else if (autoSpin) {
        rotY += 0.0024;
      }
      draw(); requestAnimationFrame(loop);
    }
    loop();

    // Interaction
    function down(x, y) { dragging = true; last = { x, y }; moved = 0; autoSpin = false; target = null; velX = velY = 0; }
    function move(x, y) {
      if (!dragging) { hover = pick(x, y); canvas.style.cursor = hover ? 'pointer' : 'grab'; return; }
      const dx = x - last.x, dy = y - last.y; moved += Math.abs(dx) + Math.abs(dy);
      velY = dx * 0.006; velX = dy * 0.006;           // feed momentum
      rotY += velY; rotX = clampX(rotX + velX); last = { x, y };
    }
    function up(x, y) { if (dragging && moved < 6) { const n = pick(x, y); n ? select(n) : deselect(); } dragging = false; }
    function pick(x, y) {
      let best = null, bz = 1e9;
      nodes.forEach(n => {
        if (!show(n)) return; const p = P[n.id]; if (!p) return;
        const r = Math.max(9, radius(n) * p.s + 7);
        if ((x - p.x) ** 2 + (y - p.y) ** 2 <= r * r && p.z < bz) { best = n; bz = p.z; }
      });
      return best;
    }
    const rel = (cx, cy) => { const r = canvas.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; };

    canvas.addEventListener('mousedown', e => { const p = rel(e.clientX, e.clientY); down(p.x, p.y); });
    window.addEventListener('mousemove', e => { const p = rel(e.clientX, e.clientY); move(p.x, p.y); });
    window.addEventListener('mouseup', e => { const p = rel(e.clientX, e.clientY); up(p.x, p.y); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom *= e.deltaY < 0 ? 1.12 : 0.89; zoom = Math.max(0.3, Math.min(4.5, zoom)); }, { passive: false });

    canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      if (e.touches.length === 2) { pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); dragging = false; }
      else { const p = rel(e.touches[0].clientX, e.touches[0].clientY); down(p.x, p.y); }
    }, { passive: false });
    canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      if (e.touches.length === 2 && pinch) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        zoom *= d / pinch; zoom = Math.max(0.3, Math.min(4.5, zoom)); pinch = d;
      } else { const p = rel(e.touches[0].clientX, e.touches[0].clientY); move(p.x, p.y); }
    }, { passive: false });
    canvas.addEventListener('touchend', e => {
      if (e.touches.length === 0) {
        if (dragging && moved < 6 && e.changedTouches[0]) { const p = rel(e.changedTouches[0].clientX, e.changedTouches[0].clientY); const n = pick(p.x, p.y); n ? select(n) : deselect(); }
        dragging = false; pinch = 0;
      }
    }, { passive: false });

    // Detail panel
    const panel = document.getElementById('panel');
    const $ = id => document.getElementById(id);
    function select(n) {
      selected = n; autoSpin = false; velX = velY = 0;
      // Ease the camera so the tapped node rotates to the front and zooms in a touch.
      target = {
        rx: clampX(Math.atan2(n.y, Math.hypot(n.x, n.z))),
        ry: -Math.atan2(n.x, n.z),
        zoom: Math.max(zoom, 1.5)
      };
      $('p-cat').textContent = (cat[n.category] || {}).name || n.category;
      $('p-cat').style.background = colorOf(n) + '22'; $('p-cat').style.color = colorOf(n);
      $('p-name').textContent = n.name;
      $('p-learned').textContent = n.learned || '';
      $('p-context').textContent = n.context || 'No source recorded.';
      const tw = $('p-tags'); tw.innerHTML = '';
      (n.tags || []).forEach(t => { const s = document.createElement('span'); s.className = 'tag'; s.textContent = t; tw.appendChild(s); });
      const lw = $('p-links'); lw.innerHTML = '';
      const links = edges.filter(e => e.from === n.id || e.to === n.id);
      if (!links.length) lw.innerHTML = '<span class="muted">No links yet.</span>';
      links.forEach(e => {
        const other = idx[e.from === n.id ? e.to : e.from]; if (!other) return;
        const dir = e.from === n.id ? e.rel : ('← ' + e.rel);
        const a = document.createElement('a');
        a.innerHTML = other.name + ' <span class="rel">(' + dir + ')</span>';
        a.onclick = () => select(other); lw.appendChild(a);
      });
      $('p-meta').textContent = (n.source || '') + '  ·  ' + (n.confidence || '') + '  ·  ' + (n.updated || n.created || '');
      panel.classList.add('open');
    }
    function deselect() { selected = null; panel.classList.remove('open'); }
    $('close').onclick = deselect;

    // Controls
    $('spin').onclick = () => { autoSpin = !autoSpin; $('spin').classList.toggle('on', autoSpin); };
    $('spin').classList.toggle('on', autoSpin);
    $('reset').onclick = () => { rotX = 0.45; rotY = 0.5; zoom = 1; focusCat = null; selected = null; panel.classList.remove('open'); document.querySelectorAll('.chip').forEach(c => c.classList.remove('off', 'on')); };

    // Legend: click a category to isolate it and the thoughts it links to
    const legend = document.getElementById('legend');
    (D.categories || []).forEach(c => {
      const count = nodes.filter(n => n.category === c.id).length; if (!count) return;
      const chip = document.createElement('span'); chip.className = 'chip';
      chip.innerHTML = '<span class="cdot" style="background:' + c.color + '"></span>' + c.name + ' (' + count + ')';
      chip.onclick = () => {
        focusCat = (focusCat === c.id) ? null : c.id;
        document.querySelectorAll('.chip').forEach(x => x.classList.remove('on', 'off'));
        if (focusCat) document.querySelectorAll('.chip').forEach((x, i) => x.classList.add(((D.categories.filter(cc => nodes.some(n => n.category === cc.id))[i] || {}).id === focusCat) ? 'on' : 'off'));
        autoSpin = false;
      };
      legend.appendChild(chip);
    });
  } catch (err) { fail(err && err.message ? err.message : String(err)); }
})();
