// What's underneath: the iceberg never moves. The water does, quietly,
// and the six points arrive on the scroll, settle, and stay.
//
// Restraint is the whole effect. One canvas redraws only what's below the
// waterline: the submerged ice in thin strips, each strip nudged sideways
// by a slow sine, which is roughly what real refraction does to a straight
// edge. Over that, caustics you notice only when you stop scrolling, a
// handful of bubbles, faint rays from the same top-left light the deck's
// glass uses, and now and then one dim glint down a facet edge. Anything
// louder reads as a filter on a picture, so there isn't anything louder.
//
// The points are scrubbed by scroll progress rather than timed, so the
// sequence reverses cleanly and never jumps. Dots sit on measured image
// coordinates, so the cover crop can't detach a leader line from the ice.
(() => {
    const section = document.querySelector('.iceberg-section');
    if (!section) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // still picture, every label readable

    const pin = section.querySelector('.ice-pin');
    const art = section.querySelector('.ice-art');
    const canvas = section.querySelector('.ice-water');
    const svg = section.querySelector('.ice-lines');
    const labels = [...section.querySelectorAll('.ice-label')];
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    section.classList.add('ice-live');

    // Measured on the art itself: the waterline is the bright row at
    // 34.7% of the frame, the peak sits near (50.5%, 10%), the submerged
    // tip near (50.5%, 90%). Points are [u, v, side] in image space.
    const WL = .347;
    const POINTS = [
        [.552, .205, 'r'], [.362, .435, 'l'], [.648, .525, 'r'],
        [.405, .655, 'l'], [.562, .760, 'r'], [.495, .855, 'l'],
    ];
    // Rough outline of the submerged crystal, for clipping caustics to ice.
    const HULL = [[.278, .347], [.745, .347], [.725, .42], [.685, .52], [.625, .64],
        [.565, .77], [.505, .905], [.445, .75], [.365, .60], [.305, .47]];
    const EDGE = [[.505, .105], [.478, .185], [.452, .27], [.443, .347]]; // the lit central facet

    const dots = POINTS.map(() => {
        const d = document.createElement('span');
        d.className = 'ice-dot'; d.setAttribute('aria-hidden', 'true');
        pin.querySelector('.ice-stage').append(d);
        return d;
    });
    // Phones get a camera shot, not a trick with a flat picture. The
    // shot is rendered in HyperFrames (bcs-iceberg/hyperframes-orbit)
    // from generated angles of this same crystal: close on the tip,
    // orbiting and descending past the waterline, tracking along the
    // facets in the deep with bubbles drifting in front, then pulling
    // back to the whole iceberg. The scroll scrubs the 66 rendered
    // frames here, and the shot list below stays only so the dots can
    // be registered to the ice exactly as the camera framed it.
    const stage = pin.querySelector('.ice-stage');
    // [t0, t1, zoom0, zoom1, focusX0, focusX1, focusY0, focusY1]
    const SHOTS = [
        [0,   .12, 1.28, 1.10, .57, .50, .36, .45], // close on the tip, easing back and down
        [.12, .21, 1.12, 1.03, .45, .55, .40, .49], // orbiting the peak toward the waterline
        [.21, .30, 1.20, 1.06, .55, .47, .45, .55], // split level, the mass below appears
        [.30, .40, 1.04, 1.20, .48, .56, .40, .56], // under the surface, pushing in as it sinks
        [.40, .51, 1.00, 1.08, .38, .62, .50, .50], // tracking close along the facets (wide frame)
        [.51, .61, 1.08, 1.00, .60, .40, .50, .52], // and around the other side, deeper
        [.61, .71, 1.18, 1.04, .44, .50, .34, .46], // low beside the tapering bottom tip
        [.71, .80, 1.14, 1.04, .50, .50, .47, .50], // pulling back, the crystal comes whole again
        [.80, .89, 1.09, 1.01, .50, .50, .50, .51], // wider still
        [.89, 1,   .96,  .90, .50, .50, .52, .52], // rest: the entire iceberg, margin around it
    ];
    const FADE = .05; // dissolve length at the head of each shot
    // Cards arrive when the camera reaches their depth. Dots sit on the
    // ice in a named shot's image coordinates, so they ride that shot's
    // camera move exactly, then fade with it instead of floating.
    const CARDS = [[.02, .16], [.19, .305], [.32, .43], [.455, .60], [.63, .76], [.80, 1.02]];
    const ORBIT_DOTS = [
        { shot: 0, u: .605, v: .30, win: [.03, .145] },
        { shot: 2, u: .36,  v: .66, win: [.22, .315] },
        { shot: 3, u: .60,  v: .44, win: [.335, .435] },
        { shot: 4, u: .52,  v: .40, win: [.455, .565] },
        { shot: 6, u: .44,  v: .40, win: [.64, .745] },
        { shot: 9, u: .50,  v: .79, win: [.865, 1.02] },
    ];
    // Measured on the final frame: where each point lives on the whole
    // crystal, for the resting picture at the end.
    const FINAL_DOTS = [[.575, .315], [.38, .49], [.625, .555], [.42, .645], [.565, .72], [.50, .79]];
    const PLATE = [[576,1024],[576,1024],[576,1024],[576,1024],[900,446],[900,446],
        [576,1024],[576,1024],[576,1024],[576,1024]];
    const NFRAMES = 66;              // HyperFrames render, 12fps over the shot
    const frames = Array.from({ length: NFRAMES }, () => null);
    let orbitBuilt = false;
    function buildOrbit() {
        if (orbitBuilt) return; orbitBuilt = true;
        const base = art.getAttribute('src').replace('iceberg.webp', 'orbit/');
        const load = i => {
            const im = new Image(); im.decoding = 'async';
            im.onload = () => { frames[i] = im; wake(); };
            im.src = base + String(i).padStart(2, '0') + '.webp';
        };
        // Every sixth frame first, so the whole shot scrubs within a
        // moment, then the rest fill the gaps when the phone is idle.
        const order = [];
        for (let i = 0; i < NFRAMES; i += 6) order.push(i);
        order.push(NFRAMES - 1);
        order.forEach(load);
        const rest = () => { for (let i = 0; i < NFRAMES; i++) if (!order.includes(i)) load(i); };
        if ('requestIdleCallback' in window) requestIdleCallback(rest, { timeout: 3000 });
        else setTimeout(rest, 700);
    }
    // Where a shot sat inside the 480x1040 HyperFrames composition,
    // mapped through the same cover fit the rendered frames get on this
    // phone. Dots computed this way stay on the ice at any phone ratio.
    function seqRect() {
        const scale = Math.max(W / 480, H / 1040);
        return { x: (W - 480 * scale) / 2, y: (H - 1040 * scale) / 2, s: scale };
    }
    function shotRect(i, p) {
        const [t0, t1, z0, z1, fx0, fx1, fy0, fy1] = SHOTS[i];
        const [nw, nh] = PLATE[i], CW = 480, CH = 1040;
        const t = easeInOut(seg(p, t0 - FADE * .6, t1 + FADE * .4));
        const z = z0 + (z1 - z0) * t, fx = fx0 + (fx1 - fx0) * t, fy = fy0 + (fy1 - fy0) * t;
        const scale = (nw > nh ? CW * 2.45 / nw : Math.max(CW / nw, CH / nh)) * z;
        const w = nw * scale, h = nh * scale;
        let x = CW / 2 - fx * w, y = CH / 2 - fy * h;
        x = w > CW ? clamp(x, CW - w, 0) : (CW - w) / 2;
        y = h > CH ? clamp(y, CH - h, 0) : (CH - h) / 2;
        const q = seqRect();
        return { x: q.x + x * q.s, y: q.y + y * q.s, w: w * q.s, h: h * q.s };
    }
    function drawOrbit(p) {
        ctx.fillStyle = '#050810'; ctx.fillRect(0, 0, W, H);
        const q = seqRect();
        const f = clamp(p) * (NFRAMES - 1), i = Math.min(NFRAMES - 2, f | 0), k = f - i;
        const nearest = n => frames[n] ? n
            : frames.map((v, j) => v ? j : -1).filter(j => j >= 0)
                .sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
        const draw = (n, a) => {
            const j = nearest(n); if (j === undefined || a <= 0) return;
            ctx.globalAlpha = a;
            ctx.drawImage(frames[j], q.x, q.y, 480 * q.s, 1040 * q.s);
            ctx.globalAlpha = 1;
        };
        draw(i, 1);
        if (k > .02) draw(i + 1, k); // blend neighbours, so 66 frames scrub like film
    }
    const NS = 'http://www.w3.org/2000/svg';
    const lines = POINTS.map(() => {
        const l = document.createElementNS(NS, 'line');
        svg.append(l); return l;
    });

    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const seg = (t, a, b) => clamp((t - a) / (b - a));
    const easeOut = t => 1 - (1 - t) ** 3;
    const easeInOut = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

    let W = 0, H = 0, img = null, mobile = false, bubbles = [];

    // Caustic filaments, painted once offscreen and drifted in two layers.
    // Bright thin cells on black, drawn back with 'screen' at very low
    // alpha, is what keeps this looking like light instead of texture.
    function causticTexture(seed) {
        const c = document.createElement('canvas'); c.width = c.height = 192;
        const g = c.getContext('2d');
        let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        const pts = Array.from({ length: 46 }, () => [rnd() * 192, rnd() * 192]);
        g.lineCap = 'round';
        for (const [x, y] of pts) {
            const near = pts.filter(p => p !== undefined)
                .map(p => [(p[0] - x) ** 2 + (p[1] - y) ** 2, p])
                .sort((a, b) => a[0] - b[0]).slice(1, 4);
            for (const [, p] of near) {
                const mx = (x + p[0]) / 2 + (rnd() - .5) * 14, my = (y + p[1]) / 2 + (rnd() - .5) * 14;
                for (const [w, a] of [[6, .06], [3, .09], [1.4, .14]]) {
                    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, p[0], p[1]);
                    g.strokeStyle = `rgba(190,220,240,${a})`; g.lineWidth = w; g.stroke();
                }
            }
        }
        return c;
    }
    const caustics = [causticTexture(1234567), causticTexture(7654321)];

    function layout() {
        const r = pin.getBoundingClientRect();
        W = r.width; H = r.height;
        if (!W || !H) return;
        mobile = W <= 820;
        const dpr = Math.min(devicePixelRatio || 1, 1.75);
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // object-fit: cover, reproduced exactly so canvas and dots agree
        // with the picture the browser actually painted.
        const nw = art.naturalWidth || 2048, nh = art.naturalHeight || 1152;
        if (mobile) {
            buildOrbit();
            const scale = Math.max(W / nw, H / nh);
            img = { nw, nh, w: nw * scale, h: nh * scale };
            img.x = (W - img.w) / 2; img.y = (H - img.h) / 2;
        } else {
            // About 15% under cover, at Hamza's call: at full bleed the
            // deck lip's glass band sliced straight through the peak as
            // the section covered the walkthrough. Smaller, the tip sits
            // clear of the distortion, and the art's edges feather into
            // the section's dark instead of ending in a rectangle.
            const scale = Math.max(W / nw, H / nh) * .85;
            img = { nw, nh, w: nw * scale, h: nh * scale };
            img.x = (W - img.w) / 2; img.y = (H - img.h) / 2 + H * .015;
        }
        art.style.cssText = `left:${img.x}px;top:${img.y}px;width:${img.w}px;height:${img.h}px;object-fit:fill`;
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        const px = u => img.x + u * img.w, py = v => img.y + v * img.h;
        POINTS.forEach(([u, v, side], i) => {
            const x = px(u), y = py(v);
            dots[i].style.left = x + 'px'; dots[i].style.top = y + 'px';
            if (!mobile) {
                const lab = labels[i];
                lab.style.top = clamp(y - 9, 76, H - 118) + 'px';
                const lr = lab.getBoundingClientRect(), pr = pin.getBoundingClientRect();
                const x2 = side === 'l' ? lr.right - pr.left + 18 : lr.left - pr.left - 18;
                const l = lines[i];
                l.setAttribute('x1', x); l.setAttribute('y1', y);
                l.setAttribute('x2', x2); l.setAttribute('y2', y);
                l.dataset.len = Math.abs(x2 - x);
                l.style.strokeDasharray = l.dataset.len;
            }
        });
        // Sparse. Twelve bubbles on a phone is already a decision, not a default.
        const n = mobile ? 11 : 17;
        bubbles = Array.from({ length: n }, (_, i) => ({
            u: .16 + ((i * 37.7) % 68) / 100,          // spread across the water
            v: WL + .05 + ((i * 23.3) % 58) / 100,
            r: .7 + (i % 4) * .55, speed: .006 + (i % 5) * .0022,
            phase: i * 1.7, dust: i % 3 === 2,
        }));
    }

    function drawWater(t) {
        if (!img || !art.naturalWidth || mobile) return; // phones: the canvas is the camera
        ctx.clearRect(0, 0, W, H);
        const px = u => img.x + u * img.w, py = v => img.y + v * img.h;
        const wlY = py(WL);
        // Refraction: redraw the submerged picture in strips. The sway
        // grows with depth and stays inside a few pixels, because the ice
        // is heavy and the water is calm.
        const strip = 7;
        for (let y = wlY + 1; y < H; y += strip) {
            const depth = clamp((y - wlY) / (H - wlY || 1));
            const off = (Math.sin(y * .022 + t * .55) + Math.sin(y * .007 - t * .31) * .7)
                * (1.2 + depth * 2.6);
            const sy = (y - img.y) / img.h * img.nh, sh = strip / img.h * img.nh;
            if (sy >= img.nh) break;
            ctx.drawImage(art, 0, sy, img.nw, Math.min(sh + 1, img.nh - sy),
                img.x + off, y, img.w, strip + 1);
        }
        // Rays from the top-left, the light the deck glass already uses.
        ctx.save();
        ctx.beginPath(); ctx.rect(0, wlY, W, H - wlY); ctx.clip();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < 3; i++) {
            const breathe = .5 + .5 * Math.sin(t * .14 + i * 2.1);
            const x0 = W * (.18 + i * .17), w = W * (.05 + i * .018);
            const grad = ctx.createLinearGradient(0, wlY, 0, H);
            grad.addColorStop(0, `rgba(170,200,225,${.028 + breathe * .030})`);
            grad.addColorStop(1, 'rgba(170,200,225,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(x0, wlY); ctx.lineTo(x0 + w, wlY);
            ctx.lineTo(x0 + w + (H - wlY) * .34, H); ctx.lineTo(x0 + (H - wlY) * .34, H);
            ctx.closePath(); ctx.fill();
        }
        // Caustics, clipped to the crystal and fading with depth.
        ctx.beginPath();
        HULL.forEach(([u, v], i) => i ? ctx.lineTo(px(u), py(v)) : ctx.moveTo(px(u), py(v)));
        ctx.closePath(); ctx.clip();
        caustics.forEach((tex, i) => {
            const s = mobile ? 300 : 430;
            const dx = Math.sin(t * (i ? -.07 : .09) + i * 3) * 26;
            const dy = Math.cos(t * (i ? .06 : -.05)) * 14;
            ctx.globalAlpha = i ? .07 : .10;
            for (let x = px(.2) - s + dx; x < px(.82); x += s)
                for (let y = wlY - s * .4 + dy; y < py(.95); y += s)
                    ctx.drawImage(tex, x, y, s, s);
        });
        ctx.globalAlpha = 1;
        ctx.restore();
        // Depth swallows light: darken the caustic zone back toward the bottom.
        const fade = ctx.createLinearGradient(0, wlY, 0, H);
        fade.addColorStop(0, 'rgba(5,8,16,0)'); fade.addColorStop(.55, 'rgba(5,8,16,.05)');
        fade.addColorStop(1, 'rgba(5,8,16,.22)');
        ctx.fillStyle = fade; ctx.fillRect(0, wlY, W, H - wlY);
        // Surface shimmer: short specular catches drifting along the line.
        ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.lineCap = 'round';
        for (let i = 0; i < 14; i++) {
            const speed = .008 + (i % 4) * .003;
            const u = ((i * .173 + t * speed) % 1.15) - .07;
            const a = Math.max(0, Math.sin(t * .7 + i * 2.4)) ** 3;
            if (!a) continue;
            const x = u * W, len = 14 + (i % 5) * 11;
            const g = ctx.createLinearGradient(x, 0, x + len, 0);
            g.addColorStop(0, 'rgba(240,220,185,0)');
            g.addColorStop(.5, `rgba(240,220,185,${a * .5})`);
            g.addColorStop(1, 'rgba(240,220,185,0)');
            ctx.strokeStyle = g; ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.moveTo(x, wlY + Math.sin(i * 7) * 1.5);
            ctx.lineTo(x + len, wlY + Math.sin(i * 7) * 1.5); ctx.stroke();
        }
        ctx.restore();
        // Bubbles and dust, rising at their own pace, gone at the surface.
        for (const b of bubbles) {
            const span = .62;
            const v = WL + .03 + ((b.v - WL - t * b.speed) % span + span) % span;
            const x = px(b.u) + Math.sin(t * .8 + b.phase) * 4, y = py(v);
            if (y < wlY + 4 || y > H) continue;
            const a = clamp((y - wlY) / 60) * (b.dust ? .28 : .5);
            ctx.beginPath(); ctx.arc(x, y, b.r, 0, 7);
            if (b.dust) { ctx.fillStyle = `rgba(200,215,230,${a})`; ctx.fill(); }
            else {
                ctx.strokeStyle = `rgba(205,225,240,${a})`; ctx.lineWidth = .8; ctx.stroke();
                ctx.beginPath(); ctx.arc(x - b.r * .35, y - b.r * .35, b.r * .28, 0, 7);
                ctx.fillStyle = `rgba(235,245,255,${a * .9})`; ctx.fill();
            }
        }
        // One glint, rarely: about a second and a half of travel down the
        // central facet, then several seconds of nothing. Ice, not jewelry.
        const cycle = 9.5, gt = (t % cycle) / 1.6;
        if (gt < 1) {
            const e = easeInOut(gt), alpha = Math.sin(gt * Math.PI) * .55;
            const total = EDGE.length - 1, f = e * total, i = Math.min(total - 1, f | 0), k = f - i;
            const x = px(EDGE[i][0] + (EDGE[i + 1][0] - EDGE[i][0]) * k);
            const y = py(EDGE[i][1] + (EDGE[i + 1][1] - EDGE[i][1]) * k);
            const g = ctx.createRadialGradient(x, y, 0, x, y, 26);
            g.addColorStop(0, `rgba(255,240,210,${alpha})`);
            g.addColorStop(.35, `rgba(240,220,185,${alpha * .28})`);
            g.addColorStop(1, 'rgba(240,220,185,0)');
            ctx.save(); ctx.globalCompositeOperation = 'screen';
            ctx.fillStyle = g; ctx.fillRect(x - 26, y - 26, 52, 52); ctx.restore();
        }
    }

    // Six arrivals across the short scroll, the last one done with room to
    // spare so the section rests on the full picture before Numbers covers it.
    const START = .02, SPAN = .13;
    const step = () => mobile ? .138 : .118; // desktop finishes early, so the full picture gets a real rest before Numbers slides over the lowest label
    const head = stage.querySelector('.ice-head');
    function applyProgress(p) {
        if (mobile) {
            // The headline belongs to the tip. Once the camera leaves the
            // surface it gets out of the shot's way.
            const ha = 1 - easeOut(seg(p, .10, .20));
            head.style.opacity = ha;
            head.style.transform = `translateY(${-(1 - ha) * 18}px)`;
            head.style.visibility = ha > .01 ? 'visible' : 'hidden';
        } else { head.style.opacity = ''; head.style.transform = ''; head.style.visibility = ''; }
        POINTS.forEach((_, i) => {
            const t = seg(p, START + i * step(), START + i * step() + SPAN);
            const dot = dots[i], lab = labels[i];
            const settle = easeOut(seg(t, 0, .3));
            if (mobile) {
                const d = ORBIT_DOTS[i];
                const active = easeOut(seg(p, d.win[0], d.win[0] + .025))
                    * (1 - easeOut(seg(p, d.win[1] - .03, d.win[1])));
                const fin = easeOut(seg(p, .915 + i * .008, .955 + i * .008));
                const useFinal = fin > active;
                const r = shotRect(useFinal ? 9 : d.shot, p);
                if (r) {
                    const [u, v] = useFinal ? FINAL_DOTS[i] : [d.u, d.v];
                    dot.style.left = (r.x + u * r.w) + 'px';
                    dot.style.top = (r.y + v * r.h) + 'px';
                }
                const a = Math.max(active, fin);
                dot.style.opacity = a;
                dot.style.transform = `scale(${.4 + a * .6})`;
                const pulse = seg(p, d.win[0] + .005, d.win[0] + .07);
                dot.style.boxShadow = pulse > 0 && pulse < 1 && !useFinal
                    ? `0 0 0 ${5 + pulse * 16}px rgba(226,207,181,${.16 * (1 - pulse)}), 0 0 14px rgba(226,207,181,.5)`
                    : '';
                // One frosted card at a time, arriving as the camera
                // reaches its depth and holding while you read.
                const [inAt, outAt] = CARDS[i];
                let ca = easeOut(seg(p, inAt, inAt + .035));
                if (i < POINTS.length - 1) ca *= 1 - easeOut(seg(p, outAt - .03, outAt + .01));
                lab.style.opacity = ca;
                lab.style.transform = `translateY(${(1 - ca) * 14}px) scale(${.985 + ca * .015})`;
                lab.style.visibility = ca > .01 ? 'visible' : 'hidden';
                lab.style.zIndex = ca > .5 ? 4 : 3;
                return;
            }
            dot.style.opacity = settle;
            dot.style.transform = `scale(${.4 + settle * .6})`;
            const pulse = seg(t, .05, .55);
            dot.style.boxShadow = pulse > 0 && pulse < 1
                ? `0 0 0 ${5 + pulse * 16}px rgba(226,207,181,${.16 * (1 - pulse)}), 0 0 14px rgba(226,207,181,.5)`
                : '';
            const len = +lines[i].dataset.len || 0;
            lines[i].style.strokeDashoffset = len * (1 - easeInOut(seg(t, .12, .62)));
            lines[i].style.opacity = t > 0 ? 1 : 0;
            const a = easeOut(seg(t, .42, 1));
            lab.style.opacity = a;
            lab.style.transform = `translateY(${(1 - a) * 16}px)`;
            lab.style.visibility = a ? 'visible' : 'hidden';
        });
    }

    // The deck lip is a backdrop lens: it can only bend what is actually
    // behind it. Every other layer keeps its lip zone empty with padding,
    // but this stage is a full-bleed photograph, so the art filled the
    // lip with its own dark sky and the lens had nothing to bend. Clip
    // the stage to below the lip while the section enters, and give the
    // pixels back as the lip leaves the top of the screen.
    let lipClip = -1;
    function updateLip() {
        const depth = parseFloat(getComputedStyle(section).getPropertyValue('--lip-depth')) || 0;
        if (!depth) return;
        const clip = Math.round(clamp(section.getBoundingClientRect().top + depth
            - pin.getBoundingClientRect().top, 0, depth) * 2) / 2;
        if (clip === lipClip) return; lipClip = clip;
        stage.style.clipPath = clip ? `inset(${clip}px 0 0)` : '';
    }
    addEventListener('scroll', updateLip, { passive: true });
    let visible = false, raf = 0, lastWater = 0, smooth = null;
    function frame(now) {
        raf = 0;
        if (!visible || document.hidden || section.hasAttribute('data-covered')) return;
        const track = section.querySelector('.ice-track');
        const r = track.getBoundingClientRect();
        const raw = clamp(-r.top / Math.max(1, r.height - H));
        // A light lerp takes the notch out of wheel steps without letting
        // the points lag behind the reader's hand.
        smooth = smooth === null ? raw : smooth + (raw - smooth) * .22;
        if (Math.abs(raw - smooth) < .0004) smooth = raw;
        applyProgress(smooth);
        if (mobile) drawOrbit(smooth);
        else if (now - lastWater > 33) { lastWater = now; drawWater(now / 1000); } // water at 30fps is plenty
        raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); },
        { rootMargin: '12% 0px' }).observe(section);
    section.addEventListener('deckvisibility', wake);
    document.addEventListener('visibilitychange', wake);
    new ResizeObserver(() => { layout(); smooth = null; wake(); }).observe(pin);
    if (art.complete && art.naturalWidth) layout(); else art.addEventListener('load', () => { layout(); wake(); });
    layout(); updateLip();
    // Test hook, same spirit as the deck's measured vars: lets a scroll
    // test read progress without reaching into closures.
    section._ice = { progress: () => smooth, layout, frames: () => frames.filter(Boolean).length, img: () => img };
})();
