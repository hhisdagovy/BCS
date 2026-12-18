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
// Desktop scrubs the points by scroll progress. Phones don't scrub at
// all: a swipe picks a station, the camera travels there on its own
// eased move, and every rest is a sharp, composed frame. Dots sit on
// measured image coordinates either way, so nothing detaches from the ice.
(() => {
    const section = document.querySelector('.iceberg-section');
    if (!section) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // still picture, every label readable

    const pin = section.querySelector('.ice-pin');
    const art = section.querySelector('.ice-art');
    const canvas = section.querySelector('.ice-water');
    const svg = section.querySelector('.ice-lines');
    const labels = [...section.querySelectorAll('.ice-label')];
    // The phone card's text rides its own wrapper. The card itself can
    // then stay at full opacity the whole time, which matters because
    // WebKit drops a backdrop blur the moment an ancestor's opacity
    // leaves 1, and that dropped blur is what the old cards showed.
    labels.forEach(lab => {
        const body = document.createElement('div');
        body.className = 'ice-card-body';
        body.append(...lab.childNodes);
        lab.append(body);
    });
    const track = section.querySelector('.ice-track');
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
    // Phones get one unbroken camera shot over the original art. The
    // shot was designed in HyperFrames (bcs-iceberg/hyperframes-orbit)
    // and round 4 scrubbed 84 rendered frames of it, crossfading
    // neighbours. Hamza's phone recording showed why that can't work
    // at a human scroll pace: neighbouring frames sit a median 15px
    // apart on screen and up to about 30px in the deep, a slow scroll
    // spends roughly 400ms inside each crossfade, so every facet edge
    // stood still as a double image and then jumped to the next
    // frame. That's the shaking he saw, and no amount of smoothing
    // the scroll fixes a dissolve between stills. The canvas now
    // renders the same shot live from the one source image, same
    // spline, same glow, rays and particles, so the camera moves
    // exactly as far as the finger does and there's never a second
    // edge on screen. It also deletes 84 webp downloads and decodes.
    // The camera rides one smooth spline over one image: whole
    // iceberg, push in to the tip, descend along the ice into the
    // deep, pull back to rest. The dots below use the same math,
    // which is how they stay on the ice instead of floating.
    const stage = pin.querySelector('.ice-stage');
    // [p, scale, focusU, focusV, centerY] in the 480x1040 composition
    const CAM = [
        [0, .455, .505, .500, 505], [.06, .445, .510, .465, 495],
        [.14, .920, .520, .220, 440], [.22, .975, .460, .320, 470],
        [.30, .950, .400, .435, 480], [.38, 1.020, .515, .500, 480],
        [.46, 1.050, .615, .540, 480], [.54, 1.075, .500, .630, 480],
        [.62, 1.050, .415, .680, 470], [.70, 1.000, .500, .760, 460],
        [.77, .870, .540, .800, 450], [.85, .620, .515, .660, 480],
        [.93, .455, .505, .500, 505], [1, .455, .505, .500, 505],
    ];
    function camera(p) {
        let i = CAM.findIndex((k, j) => j < CAM.length - 1 && p < CAM[j + 1][0]);
        if (i < 0) i = CAM.length - 2;
        const a = CAM[Math.max(0, i - 1)], b = CAM[i], c = CAM[i + 1],
            d = CAM[Math.min(CAM.length - 1, i + 2)];
        const t = clamp((p - b[0]) / ((c[0] - b[0]) || 1)), t2 = t * t, t3 = t2 * t;
        const cr = (j, log) => {
            const f = v => log ? Math.log(v) : v;
            const m1 = (f(c[j]) - f(a[j])) / 2, m2 = (f(d[j]) - f(b[j])) / 2;
            const v = (2 * t3 - 3 * t2 + 1) * f(b[j]) + (t3 - 2 * t2 + t) * m1
                + (-2 * t3 + 3 * t2) * f(c[j]) + (t3 - t2) * m2;
            return log ? Math.exp(v) : v;
        };
        return { s: clamp(cr(1, true), .43, 1.12), u: cr(2), v: cr(3), cy: cr(4) };
    }
    // Seven stations on that spline: the whole iceberg under the
    // headline, one per point as the camera descends, and the pull-back
    // where losses stay in and all six dots are on the ice. Hamza asked
    // for this after two free-flow rounds, and his recording shows why:
    // 41 seconds of scrolling, long stretches between points with cards
    // half-faded, and no way to stop where he wanted. A swipe now picks
    // a station and the camera travels there by itself, so it never
    // chases his finger and there's nothing left to shake at rest.
    const STATIONS = [0, .155, .30, .465, .62, .745, 1];
    function seqRect() {
        const scale = Math.max(W / 480, H / 1040);
        return { x: (W - 480 * scale) / 2, y: (H - 1040 * scale) / 2, s: scale };
    }
    // An art coordinate through the camera, then through the cover fit
    // the frames get on this phone. Same math as the render, so the
    // dot can't drift off the facet it belongs to.
    function project(u, v, p) {
        const c = camera(p), q = seqRect();
        return [q.x + (240 + (u - c.u) * 2048 * c.s) * q.s,
                q.y + (c.cy + (v - c.v) * 1152 * c.s) * q.s];
    }
    // The live shot, in the render's own 480x1040 composition space,
    // then cover-fitted to this phone exactly the way the frames were.
    // Everything expensive is built once: the feathered art, the light
    // rays (painted small and scaled up, which softens them without a
    // per-frame canvas filter), and the vignette. A scroll frame is a
    // gradient, one cropped draw of the visible part of the crystal,
    // and a handful of particles.
    let shot = null, shotLoading = false;
    function buildShot() {
        if (shot || shotLoading) return; shotLoading = true;
        // Our own Image, not the <img>: phones hide the still art, and
        // a hidden lazy image isn't guaranteed to load in Safari.
        const im = new Image(); im.decoding = 'async';
        im.onload = () => {
            const c = document.createElement('canvas');
            c.width = im.naturalWidth; c.height = im.naturalHeight;
            const g = c.getContext('2d'); g.drawImage(im, 0, 0);
            g.globalCompositeOperation = 'destination-in';
            let m = g.createLinearGradient(0, 0, c.width, 0);
            m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(.17, '#000');
            m.addColorStop(.83, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = m; g.fillRect(0, 0, c.width, c.height);
            m = g.createLinearGradient(0, 0, 0, c.height);
            m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(.07, '#000');
            m.addColorStop(.93, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = m; g.fillRect(0, 0, c.width, c.height);
            // Rays at an eighth of the size, with room to slide sideways.
            const rc = document.createElement('canvas'); rc.width = 80; rc.height = 130;
            const rg = rc.getContext('2d');
            for (let i = 0; i < 3; i++) {
                const x0 = (60 + 480 * (.06 + i * .16)) / 8, w = 480 * (.07 + i * .03) / 8;
                const gr = rg.createLinearGradient(0, 0, 0, 130);
                gr.addColorStop(0, 'rgba(170,200,225,.05)');
                gr.addColorStop(.7, 'rgba(170,200,225,.014)');
                gr.addColorStop(1, 'rgba(170,200,225,0)');
                rg.fillStyle = gr; rg.beginPath();
                rg.moveTo(x0, -5); rg.lineTo(x0 + w, -5);
                rg.lineTo(x0 + w + 1040 * .30 / 8, 130); rg.lineTo(x0 + 1040 * .30 / 8, 130);
                rg.closePath(); rg.fill();
            }
            const vc = document.createElement('canvas'); vc.width = 240; vc.height = 520;
            const vg = vc.getContext('2d');
            const v = vg.createRadialGradient(120, 520 * .48, 520 * .30, 120, 520 * .52, 520 * .80);
            v.addColorStop(0, 'rgba(5,8,16,0)'); v.addColorStop(1, 'rgba(5,8,16,.40)');
            vg.fillStyle = v; vg.fillRect(0, 0, 240, 520);
            let seed = 987654321;
            const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
            const parts = Array.from({ length: 70 }, () =>
                ({ x: rnd() * 1.3 - .15, y: rnd() * 1.7 - .25, r: .6 + rnd() * 2.1, near: rnd() > .6, ph: rnd() * 6.28 }));
            const gc = document.createElement('canvas'); gc.width = gc.height = 256;
            const gg = gc.getContext('2d');
            const glow = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
            glow.addColorStop(0, 'rgba(38,66,96,.55)');
            glow.addColorStop(.55, 'rgba(18,36,58,.28)');
            glow.addColorStop(1, 'rgba(10,20,36,0)');
            gg.fillStyle = glow; gg.fillRect(0, 0, 256, 256);
            shot = { art: c, nw: c.width, nh: c.height, rays: rc, vig: vc, glow: gc, parts };
            drawn = -1; wake();
        };
        im.src = art.getAttribute('src');
    }
    function drawShot(p) {
        const q = seqRect();
        ctx.save();
        ctx.translate(q.x, q.y); ctx.scale(q.s, q.s);
        // Only the slice of the composition this phone can see.
        const vx = -q.x / q.s, vy = -q.y / q.s, vw = W / q.s, vh = H / q.s;
        const bg = ctx.createLinearGradient(0, 0, 0, 1040);
        bg.addColorStop(0, '#030610'); bg.addColorStop(.34, '#061222');
        bg.addColorStop(.52, '#051120'); bg.addColorStop(1, '#02060f');
        ctx.fillStyle = bg; ctx.fillRect(vx, vy, vw, vh);
        if (!shot) { ctx.restore(); return; }
        const cam = camera(p), NW = shot.nw, NH = shot.nh;
        const gx = 240 + (.505 - cam.u) * NW * cam.s * .35;
        const gy = cam.cy + (.52 - cam.v) * NH * cam.s * .35;
        const gr = 340 + cam.s * 420;
        ctx.drawImage(shot.glow, gx - gr, gy - gr, gr * 2, gr * 2);
        const depth = seg(p, .12, .30) * (1 - seg(p, .88, .99) * .7);
        if (depth > 0) {
            ctx.save(); ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = depth; ctx.imageSmoothingEnabled = true;
            ctx.drawImage(shot.rays, -60 - (cam.u - .505) * 260, 0, 640, 1040);
            ctx.restore();
        }
        // The crystal, cropped to what's on screen. Deep in the shot
        // that's a small piece of the source instead of a 2048px image
        // scaled and clipped by the GPU every frame.
        const dx = 240 - cam.u * NW * cam.s, dy = cam.cy - cam.v * NH * cam.s;
        const x0 = Math.max(dx, vx), y0 = Math.max(dy, vy);
        const x1 = Math.min(dx + NW * cam.s, vx + vw), y1 = Math.min(dy + NH * cam.s, vy + vh);
        if (x1 > x0 && y1 > y0)
            ctx.drawImage(shot.art, (x0 - dx) / cam.s, (y0 - dy) / cam.s,
                (x1 - x0) / cam.s, (y1 - y0) / cam.s, x0, y0, x1 - x0, y1 - y0);
        if (depth > 0) {
            for (const q2 of shot.parts) {
                const par = q2.near ? 1 : .45;
                const x = q2.x * 480 - (cam.u - .505) * 900 * par + Math.sin(p * 4 + q2.ph) * 5;
                const y = q2.y * 1040 - (cam.v - .50) * 1150 * par - (cam.s - .42) * 120 * par;
                if (x < vx - 20 || x > vx + vw + 20 || y < vy - 20 || y > vy + vh + 20) continue;
                const a = depth * (q2.near ? .5 : .28) * (.55 + .45 * Math.sin(q2.ph + p * 7));
                if (a <= .02) continue;
                const r = q2.r * (.7 + cam.s * .55) * (q2.near ? 1.25 : 1);
                if (q2.near && q2.r > 1.9) {
                    ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, 7);
                    ctx.strokeStyle = `rgba(205,225,240,${a * .8})`; ctx.lineWidth = 1; ctx.stroke();
                    ctx.beginPath(); ctx.arc(x - r * .55, y - r * .55, r * .42, 0, 7);
                    ctx.fillStyle = `rgba(240,248,255,${a})`; ctx.fill();
                } else {
                    ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
                    ctx.fillStyle = `rgba(200,218,235,${a})`; ctx.fill();
                }
            }
        }
        ctx.drawImage(shot.vig, 0, 0, 480, 1040);
        ctx.restore();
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
        const wasMobile = mobile; mobile = W <= 820;
        if (mobile !== wasMobile) stationInit = false;
        const dpr = Math.min(devicePixelRatio || 1, 1.75);
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // object-fit: cover, reproduced exactly so canvas and dots agree
        // with the picture the browser actually painted.
        const nw = art.naturalWidth || 2048, nh = art.naturalHeight || 1152;
        if (mobile) {
            buildShot();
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
        // The water canvas covers the whole stage but only paints
        // inside the art's rectangle, so its feather has to be placed
        // in pixels on that rectangle. Percentage masks on the stage
        // would leave the refraction strips starting with real alpha
        // at the art's edge, which is the hard line Hamza saw.
        if (!mobile) {
            const m = `linear-gradient(90deg, transparent ${img.x}px, #000 ${img.x + img.w * .17}px, #000 ${img.x + img.w * .83}px, transparent ${img.x + img.w}px),`
                + `linear-gradient(180deg, transparent ${img.y}px, #000 ${img.y + img.h * .07}px, #000 ${img.y + img.h * .93}px, transparent ${img.y + img.h}px)`;
            canvas.style.webkitMaskImage = m; canvas.style.maskImage = m;
            canvas.style.webkitMaskComposite = 'source-in'; canvas.style.maskComposite = 'intersect';
        } else { canvas.style.webkitMaskImage = ''; canvas.style.maskImage = ''; }
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        const px = u => img.x + u * img.w, py = v => img.y + v * img.h;
        POINTS.forEach(([u, v, side], i) => {
            const x = px(u), y = py(v);
            dots[i].style.left = (mobile ? 0 : x) + 'px';
            dots[i].style.top = (mobile ? 0 : y) + 'px';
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
        if (!mobile) {
            // The scans label carries the counter and its method line,
            // which made it tall enough to crowd "shadow before live"
            // down to 5px of air at 1440x900. Labels on a side now keep
            // a real gap: a crowded one steps down, and if the chain
            // runs off the bottom it steps back up together. Leader
            // lines stay horizontal at their dots, since only the text
            // block moves.
            for (const side of ['l', 'r']) {
                const col = labels.filter((_, i) => POINTS[i][2] === side)
                    .map(lab => ({ lab, top: parseFloat(lab.style.top), h: lab.offsetHeight }))
                    .sort((a, b) => a.top - b.top);
                const GAP = 28;
                for (let i = 1; i < col.length; i++)
                    col[i].top = Math.max(col[i].top, col[i - 1].top + col[i - 1].h + GAP);
                const over = col.length
                    ? col[col.length - 1].top + col[col.length - 1].h - (H - 24) : 0;
                if (over > 0) for (let i = col.length - 1; i >= 0; i--) {
                    col[i].top -= over;
                    if (i && col[i - 1].top + col[i - 1].h + GAP > col[i].top)
                        col[i - 1].top = col[i].top - col[i - 1].h - GAP;
                }
                col.forEach(c => { c.lab.style.top = Math.max(76, c.top) + 'px'; });
            }
        }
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

    // Desktop: six arrivals across the short scroll, the last one done
    // with room to spare so the section rests on the full picture before
    // Numbers covers it.
    const START = .02, SPAN = .13;
    const head = stage.querySelector('.ice-head');
    function applyProgress(p) {
        head.style.opacity = ''; head.style.transform = ''; head.style.visibility = '';
        POINTS.forEach((_, i) => {
            const t = seg(p, START + i * .118, START + i * .118 + SPAN);
            const dot = dots[i], lab = labels[i];
            const settle = easeOut(seg(t, 0, .3));
            if (lab._ca !== undefined) { lab._ca = undefined; lab.style.removeProperty('--ice-a'); }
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

    // Phones: stations, not a scrub.
    //
    // I tested native CSS scroll-snap first, because iOS momentum is
    // best at it, and the root scroller ruled it out. Mandatory with
    // snap areas only in this track traps the whole deck: in a probe
    // page the browser pulled a jump to well below the track straight
    // back to the last snap point, and no swipe could leave. Proximity
    // wouldn't promise a rest on a station, which is the one thing
    // Hamza asked for. So the script owns the snapping, and the pinned
    // stage makes that safe in a way it usually isn't: while the stage
    // is pinned, the scroll position inside the track has no visual at
    // all, so recentering it on a station after a gesture is invisible.
    // Nothing ever slides back under his finger.
    //
    // The gesture decides the station. A swipe that starts inside the
    // section moves one point once it travels 60px, and it takes a
    // genuinely hard flick, most of a screen more, to earn each extra
    // point, so a normal swipe can't overshoot the point he wanted:
    // iOS-sized momentum curves in testing put a normal 700px swipe
    // at one point and a hard 1600px flick at two. A
    // gesture that starts outside (flicking in from the walkthrough,
    // an anchor link, a reload) lands on the nearest station instead.
    // Buffers before the first station and after the last absorb
    // momentum, so arriving at either end doesn't drag the walkthrough
    // or Numbers partway over the stage and then retreat. Resting
    // outside the pinned range means he's leaving, and the script
    // doesn't pull him back: the last station exits into Numbers and
    // the first exits upward, both on natural momentum.
    let station = 0, stationInit = false, camP = 0, travel = null, earned = 0;
    let cardA = POINTS.map(() => 0), dotA = POINTS.map(() => 0), pulses = {};
    let cardInAt = 0, dotInAt = 0, lastMotion = 0, camVel = 0;
    // Motion runs on its own clock, and the clock never advances more
    // than 34ms in one frame. The old travel read absolute time, so a
    // main-thread hitch didn't pause the camera, it teleported it: the
    // recording has one zoom interval stepping 20.6 log-% where its
    // neighbours stepped 9 and 15. A capped clock turns a hitch into a
    // slightly longer travel, which nobody can see, instead of a jump
    // everybody can. Cards, dots and pulses share the clock so they
    // can't drift apart from the camera during one.
    let vnow = performance.now(), lastReal = 0;
    const tick = now => {
        if (lastReal) vnow += clamp(now - lastReal, 0, 34);
        lastReal = now;
        return vnow;
    };
    // Track proportions, in svh: 22 of lead buffer, six steps of 48,
    // 36 of tail, then the pinned screen and one more screen that the
    // Numbers band spends covering the still-pinned stage. CSS gives
    // the mobile track 546svh to match, and the cover screen isn't
    // station territory: the station range ends where Numbers first
    // reaches the bottom of the viewport, and the pin itself doesn't
    // let go until Numbers reaches the top. That's what makes the
    // cover and the return position-continuous, with no handoff
    // between two stickies in between.
    const stationSpan = () => geom.h - 2 * H;
    const stationOffsets = () => {
        const total = stationSpan();
        return STATIONS.map((_, i) => geom.top + total * (22 + 48 * i) / 346);
    };
    const pinnedRange = () => [geom.top, geom.top + stationSpan()];
    function nearestStation(y) {
        const off = stationOffsets();
        let n = 0;
        for (let i = 1; i < off.length; i++) if (y > (off[i - 1] + off[i]) / 2) n = i;
        return n;
    }
    function setStation(n) {
        const now = tick(performance.now());
        n = clamp(n, 0, STATIONS.length - 1);
        if (n === station && stationInit) return;
        const dist = Math.abs(n - station) || 1;
        station = n;
        // One eased travel along the spline. The old move was a cubic
        // over 880ms, and a cubic peaks at three times its average
        // speed, so even a perfect pin would have shown 17-37px a frame
        // mid-travel and the ice would strobe. A sine peaks at 1.57
        // times, and 1,120ms brings the fastest frame near 10-14px. A
        // swipe mid-move carries the camera's velocity into the new
        // travel instead of restarting from zero, which is the lurch
        // the recording shows where a travel slows and then accelerates
        // harder than before. Hermite with the real starting slope and
        // a still landing does that in one curve; the clamp keeps a
        // reversal from throwing the camera well past where it was.
        const dur = Math.min(1750, 1120 + 260 * (dist - 1));
        const span = STATIONS[n] - camP;
        const m0 = travel ? clamp(camVel * dur, -(2.5 * Math.abs(span) + .04), 2.5 * Math.abs(span) + .04) : 0;
        travel = { from: camP, to: STATIONS[n], start: now, dur, m0 };
        cardInAt = now + dur * .42;   // the card arrives as the camera does
        dotInAt = now + dur * .5;
        if (n > earned) {
            for (let i = earned; i < n; i++) pulses[i] = now + dur * .5;
            earned = n;
        }
        wake();
    }
    function initStation() {
        const [top, end] = pinnedRange();
        station = scrollY < top ? 0 : scrollY > end ? STATIONS.length - 1 : nearestStation(scrollY);
        earned = station; stationInit = true; travel = null; camP = STATIONS[station];
        cardA = POINTS.map((_, i) => i === station - 1 ? 1 : 0);
        dotA = POINTS.map((_, i) => i < earned ? 1 : 0);
        pulses = {}; lastMotion = 0; camVel = 0;
    }
    // Advance the camera, cards and dots on time alone. Returns whether
    // anything moved, so a resting station costs no DOM writes at all.
    function updateMotion(real) {
        const now = tick(real);
        const dt = lastMotion ? now - lastMotion : 16;
        lastMotion = now;
        let changed = false;
        if (travel) {
            const before = camP;
            const t = clamp((now - travel.start) / travel.dur);
            if (travel.m0) {
                const t2 = t * t, t3 = t2 * t;
                camP = (2 * t3 - 3 * t2 + 1) * travel.from
                    + (t3 - 2 * t2 + t) * travel.m0
                    + (-2 * t3 + 3 * t2) * travel.to;
            } else {
                camP = travel.from + (travel.to - travel.from) * (1 - Math.cos(Math.PI * t)) / 2;
            }
            if (dt > 0) camVel = (camP - before) / dt;
            if (t >= 1) { camP = travel.to; travel = null; camVel = 0; }
            changed = true;
        }
        const toward = (a, target, ms) =>
            a + clamp(target - a, -dt / ms, dt / ms);
        POINTS.forEach((_, i) => {
            const ct = i === station - 1 ? 1 : 0;
            if (cardA[i] !== ct && (ct === 0 || now >= cardInAt)) {
                cardA[i] = toward(cardA[i], ct, ct ? 380 : 200); changed = true;
            }
            const dtg = i < earned ? 1 : 0;
            if (dotA[i] !== dtg && now >= dotInAt) {
                dotA[i] = toward(dotA[i], dtg, 320); changed = true;
            }
            if (pulses[i] !== undefined) {
                if (now - pulses[i] > 700) { delete pulses[i]; dots[i].style.boxShadow = ''; }
                else if (now >= pulses[i]) changed = true;
            }
        });
        return changed;
    }
    function applyMobile(now) {
        // The headline belongs to the whole iceberg. It leaves during
        // the first travel and is simply gone, or back, at every rest.
        const ha = 1 - easeOut(seg(camP, .02, .10));
        head.style.opacity = ha;
        head.style.transform = `translateY(${-(1 - ha) * 18}px)`;
        head.style.visibility = ha > .01 ? 'visible' : 'hidden';
        POINTS.forEach((_, i) => {
            const [x, y] = project(POINTS[i][0], POINTS[i][1], camP);
            const dot = dots[i], a = easeOut(dotA[i]);
            dot.style.transform = `translate3d(${x}px,${y}px,0) scale(${.4 + a * .6})`;
            dot.style.opacity = a;
            if (pulses[i] !== undefined && now >= pulses[i]) {
                const pulse = clamp((now - pulses[i]) / 700);
                dot.style.boxShadow =
                    `0 0 0 ${5 + pulse * 16}px rgba(226,207,181,${.16 * (1 - pulse)}), 0 0 14px rgba(226,207,181,.5)`;
            }
            // The card element itself never fades. One variable drives
            // the frost layer, the light over it, and the text wrapper,
            // so WebKit has no ancestor opacity to drop the backdrop
            // blur over.
            const ca = easeOut(cardA[i]), lab = labels[i];
            if (Math.abs(ca - (lab._ca ?? -1)) > .001) {
                lab._ca = ca;
                lab.style.setProperty('--ice-a', ca.toFixed(3));
                lab.style.transform = `translateY(${(1 - ca) * 14}px) scale(${.985 + ca * .015})`;
                lab.style.visibility = ca > .01 ? 'visible' : 'hidden';
            }
        });
    }
    // The finger decides, not the scroll position. Round 9 read
    // stations off scroll events, and Hamza's recording shows why
    // that can't work on iOS: Safari reports scroll sparsely during
    // a drag and momentum (measured elsewhere at 5-26 events a
    // second), so a careful drag can move the page hundreds of
    // pixels between reports, the 280ms silence timer then declares
    // the gesture over, and the recenter snaps him back to the
    // station he was trying to leave. In the recording the scrollbar
    // travels far from "stops" and from the last point again and
    // again while the card never changes, and each excursion ends in
    // a pullback. A hard flick had the opposite problem: its first
    // report was already most of a screen away, so the distance
    // formula awarded several points, and an entry flick flew from
    // the walkthrough to the last point in one go. One mechanism,
    // all three symptoms: trapped, too fast, stuck on the way back.
    //
    // Touch events don't have that problem. One touch inside the
    // section moves exactly one point once the finger travels 28px,
    // however hard the flick, and momentum never gets a vote. A
    // touch at an end station heading outward is an exit, and exits
    // are never recentered, so a modest swipe that only starts the
    // Numbers cover stays there and the next swipe continues it. A
    // touch that starts outside and heads in lands on the nearest
    // end station, with its momentum contained there. Scroll events
    // now only contain momentum at the boundaries and handle
    // non-touch input (anchors, keyboard, scrollbar), which can't
    // be trapped because it never builds a touch gesture.
    let gesture = null, touching = false, gestureTimer = 0, prevY = scrollY, settling = null;
    function endGesture() {
        gestureTimer = 0;
        if (touching) { gestureTimer = setTimeout(endGesture, 280); return; }
        if (travel) { gestureTimer = setTimeout(endGesture, 120); return; }
        const g = gesture; gesture = null;
        if (!mobile || !geom || !stationInit) return;
        if (g?.mode === 'exit' || g?.mode === 'free') return; // never pull him back
        const [top, end] = pinnedRange();
        const inside = scrollY >= top && scrollY <= end;
        // An entry swipe that never reached the pin is just scrolling
        // in the neighbouring section, so it doesn't get pulled in.
        if (!inside && (g?.mode === 'entry' || !(g && scrollY >= top - 420 && scrollY <= end + 420))) return;
        const target = stationOffsets()[station];
        if (Math.abs(scrollY - target) > 1) {
            settling = { target, until: performance.now() + 900 };
            scrollTo({ top: target, behavior: inside ? 'instant' : 'smooth' });
        }
    }
    const scheduleEnd = () => { clearTimeout(gestureTimer); gestureTimer = setTimeout(endGesture, 280); };
    function decide(g, dy) {
        // dy > 0 means the finger moved up and the page goes down.
        const dir = Math.sign(dy), [top, end] = pinnedRange();
        if (g.inside) {
            if ((g.startStation === 0 && dir < 0) ||
                (g.startStation === STATIONS.length - 1 && dir > 0)) {
                g.mode = 'exit'; g.lo = -Infinity; g.hi = Infinity; return;
            }
            g.mode = 'step';
            setStation(g.startStation + dir); // one touch, one point
            g.lo = top + 56; g.hi = end - 56; // momentum dies inside the pin
        } else if (g.startY < top) {
            if (dir < 0) { g.mode = 'free'; return; }
            g.mode = 'entry'; setStation(0);
            g.hi = stationOffsets()[0] + 90; // a flick in lands on the whole iceberg
        } else {
            if (dir > 0) { g.mode = 'free'; return; }
            g.mode = 'entry'; setStation(STATIONS.length - 1);
            g.lo = stationOffsets()[STATIONS.length - 1] - 90;
        }
    }
    function onScrollStations() {
        let y = scrollY;
        if (settling) {
            if (Math.abs(y - settling.target) < 2 || performance.now() > settling.until) settling = null;
            prevY = y; return;
        }
        if (!mobile || !geom) { prevY = y; return; }
        if (!stationInit) initStation();
        if (gesture?.touch) {
            // Containment only. The finger already chose the station,
            // so sparse or late scroll reports can't change it, and a
            // bound only stops momentum while the stage is pinned and
            // the stop has no visual.
            if (!touching && (y < gesture.lo || y > gesture.hi)) {
                y = clamp(y, gesture.lo, gesture.hi);
                scrollTo({ top: y, behavior: 'instant' });
            }
        } else {
            // Anchors, keyboard, scrollbar, reload: land on the
            // nearest station and settle there if we're inside.
            if (!gesture) gesture = { touch: false, mode: 'step', inside: true, lo: -Infinity, hi: Infinity };
            const [top, end] = pinnedRange();
            if (y >= top && y <= end) setStation(nearestStation(y));
            else { setStation(y > end ? STATIONS.length - 1 : 0); gesture.mode = 'free'; }
        }
        prevY = y;
        scheduleEnd();
    }
    addEventListener('scroll', onScrollStations, { passive: true });
    addEventListener('touchstart', e => {
        touching = true; settling = null;
        if (!mobile || !geom) return;
        if (!stationInit) initStation();
        clearTimeout(gestureTimer);
        const [top, end] = pinnedRange();
        gesture = { touch: true, mode: null, startY: scrollY, startStation: station,
            inside: scrollY >= top && scrollY <= end,
            finger: e.touches[0]?.clientY ?? 0, lo: -Infinity, hi: Infinity };
        prevY = scrollY;
    }, { passive: true });
    addEventListener('touchmove', e => {
        if (!gesture?.touch || gesture.mode || !mobile || !geom) return;
        const dy = gesture.finger - (e.touches[0]?.clientY ?? gesture.finger);
        if (Math.abs(dy) >= 28) decide(gesture, dy);
    }, { passive: true });
    for (const type of ['touchend', 'touchcancel'])
        addEventListener(type, e => {
            touching = Boolean(e.touches.length);
            if (touching) return;
            // A flick can be too quick for a move report past the
            // threshold, so the release position gets the last word.
            if (gesture?.touch && !gesture.mode && mobile && geom) {
                const endY = e.changedTouches?.[0]?.clientY;
                const dy = endY === undefined ? scrollY - gesture.startY : gesture.finger - endY;
                if (Math.abs(dy) >= 20) decide(gesture, dy);
                else gesture.mode = gesture.inside ? 'step' : 'free'; // a nudge rests where it was
            }
            scheduleEnd();
        }, { passive: true });

    // The deck lip is a backdrop lens: it can only bend what is actually
    // behind it. Every other layer keeps its lip zone empty with padding,
    // but this stage is a full-bleed photograph, so the art filled the
    // lip with its own dark sky and the lens had nothing to bend. Clip
    // the stage to below the lip while the section enters, and give the
    // pixels back as the lip leaves the top of the screen.
    let lipClip = -1;
    // Geometry is measured when it can actually change, then the
    // scroll path does arithmetic on scrollY alone. That's the iPhone
    // walkthrough's proven pattern, and its comment names the reason:
    // getBoundingClientRect during a scroll can force the browser to
    // flush layout inside the frame that's supposed to be drawing.
    // This section used to read rects in every animation frame, plus
    // getComputedStyle and two more rects on every scroll event for
    // the lip. The deck's zero-height anchor sits right before the
    // section and never sticks, so it gives the true document position
    // even when the section itself is pinned.
    let geom = null;
    function cacheGeom() {
        const anchor = section.previousElementSibling?.classList.contains('home-anchor')
            ? section.previousElementSibling : null;
        const base = anchor ? anchor.getBoundingClientRect().top + scrollY
            : section.getBoundingClientRect().top + scrollY;
        geom = {
            top: base + (track.offsetParent === section ? track.offsetTop + (parseFloat(getComputedStyle(section).borderTopWidth) || 0) : 0),
            h: track.offsetHeight,
            depth: parseFloat(getComputedStyle(section).getPropertyValue('--lip-depth')) || 0,
        };
    }
    function updateLip() {
        if (!geom?.depth) return;
        // The pin travels with the section until it sticks at the top,
        // and only then does the lip leave it. Same result as the old
        // rect math, from scrollY and the cached top.
        const clip = Math.round(clamp(geom.depth - Math.max(0, scrollY - geom.top),
            0, geom.depth) * 2) / 2;
        if (clip === lipClip) return; lipClip = clip;
        stage.style.clipPath = clip ? `inset(${clip}px 0 0)` : '';
    }
    let visible = false, raf = 0, lastWater = 0, smooth = null, velocity = 0,
        prev = 0, drawn = -1, applied = -1, lastDrawAt = 0;
    function frame(now) {
        raf = 0;
        if (!visible || document.hidden || section.hasAttribute('data-covered')) { prev = 0; return; }
        if (!geom) cacheGeom();
        updateLip();
        if (mobile) {
            if (!stationInit) { initStation(); applied = -1; }
            const changed = updateMotion(now);
            if (changed || applied === -1) { applied = camP; applyMobile(vnow); }
            // Redraw when the camera moved, plus a slow heartbeat:
            // Safari can evict canvas tiles during a fast scroll, and
            // a blank stage that stays blank is worse than one cheap
            // redraw a second. The shot is deterministic in camP, so
            // the heartbeat repaints identical pixels and a resting
            // station is genuinely still.
            if (camP !== drawn || now - lastDrawAt > 700) {
                drawn = camP; lastDrawAt = now; drawShot(camP);
            }
            prev = now;
        } else {
            const raw = clamp((scrollY - geom.top) / Math.max(1, geom.h - H));
            const dt = prev ? Math.min(250, Math.max(0, now - prev)) : 0;
            prev = now;
            if (smooth === null || !dt) { smooth = smooth === null ? raw : smooth; }
            else {
                // The walkthrough's critically damped spring, closed form,
                // instead of a per-frame lerp. A lerp changes speed the
                // instant the finger does and its strength depends on the
                // refresh rate, so a dropped frame or a 120Hz phone each
                // got a different follow. The spring carries velocity,
                // can't overshoot, and a long frame can't destabilise it.
                const w = 26, d = dt / 1000, e = Math.exp(-w * d), x = smooth - raw;
                smooth = raw + e * (x + (velocity + w * x) * d);
                velocity = e * (velocity - w * (velocity + w * x) * d);
            }
            if (Math.abs(raw - smooth) < .0004 && Math.abs(velocity) < .002) { smooth = raw; velocity = 0; }
            if (smooth !== applied) { applied = smooth; applyProgress(smooth); }
            if (now - lastWater > 33) { lastWater = now; drawWater(now / 1000); } // water at 30fps is plenty
        }
        raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };
    new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        // Layout again on arrival, not just geometry: the counter
        // module runs after this script and its number arrives over
        // the network, so the first layout measures the scans label
        // without it and the de-overlap pass can't see the crowding.
        if (visible) { layout(); cacheGeom(); drawn = -1; applied = -1; prev = 0; }
        wake();
    }, { rootMargin: '12% 0px' }).observe(section);
    section.addEventListener('deckvisibility', wake);
    document.addEventListener('visibilitychange', wake);
    // A toolbar collapsing is not a resize worth rebuilding for. The
    // pin is sized in svh, which already holds still for toolbars, and
    // this guard covers the browsers that move it anyway: same width
    // and a toolbar-sized height change keeps the canvas, the cached
    // geometry, and the scroll exactly as they are. Rotation changes
    // the width, so real resizes still land.
    new ResizeObserver(([e]) => {
        const { width, height } = e.contentRect;
        if (W && W <= 820 && Math.abs(width - W) < 1 && Math.abs(height - H) < 160) return;
        layout(); cacheGeom(); drawn = -1; applied = -1; wake();
    }).observe(pin);
    // A label can grow after layout: the counter's number arrives
    // over the network, and fonts settle late. Either one re-runs
    // the de-overlap pass. Desktop only, and only on a real height
    // change, so a resting page costs nothing.
    let labelHeights = labels.map(l => l.offsetHeight);
    new ResizeObserver(() => {
        if (mobile) return;
        const now = labels.map(l => l.offsetHeight);
        if (now.every((h, i) => Math.abs(h - labelHeights[i]) < 1)) return;
        labelHeights = now;
        layout(); cacheGeom(); applied = -1; wake();
    }).observe(labels[1]);
    addEventListener('load', () => { cacheGeom(); wake(); });
    document.fonts?.ready.then(() => { cacheGeom(); wake(); });
    if (art.complete && art.naturalWidth) layout(); else art.addEventListener('load', () => { layout(); cacheGeom(); drawn = -1; applied = -1; wake(); });
    layout(); cacheGeom(); updateLip();
    // Test hook, same spirit as the deck's measured vars: lets a scroll
    // test read progress without reaching into closures.
    section._ice = { progress: () => mobile ? camP : smooth, layout, shot: () => !!shot, geom: () => geom, draw: drawShot, img: () => img,
        station: () => station, offsets: () => geom ? stationOffsets() : null, travelling: () => !!travel, earned: () => earned, range: () => geom ? pinnedRange() : null };
})();
