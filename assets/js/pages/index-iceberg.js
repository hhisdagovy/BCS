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
    // Phone turntable layers, built here so desktops never download the
    // cut-out. Two lit faces and three dark core layers between them: the
    // core is what keeps the crystal from vanishing to a line edge-on.
    const stage = pin.querySelector('.ice-stage');
    const scene = document.createElement('div'); scene.className = 'ice-scene'; scene.setAttribute('aria-hidden', 'true');
    const spin = document.createElement('div'); spin.className = 'ice-spin'; spin.setAttribute('aria-hidden', 'true');
    const turn = document.createElement('div'); turn.className = 'ice-turn'; spin.append(turn);
    const DEPTH = 88, faces = {};
    let spinBuilt = false;
    function buildSpin() {
        if (spinBuilt) return; spinBuilt = true;
        const src = art.getAttribute('src').replace('iceberg.webp', 'crystal.webp');
        // One lit crystal over a darker core offset behind it. CSS planes
        // were the first attempt and the screenshots killed them: edge-on,
        // extruded planes separate into slices because a plane has no
        // thickness of its own. A volume squash keeps the peak and the
        // facets at every angle, and the core peeking out on the trailing
        // side is what gives the ice depth while it turns.
        for (const kind of ['core', 'main']) {
            const face = document.createElement('div');
            face.className = 'ice-face' + (kind === 'core' ? ' ice-core' : '');
            const imgEl = document.createElement('img'); imgEl.src = src; imgEl.alt = ''; imgEl.decoding = 'async';
            face.append(imgEl); turn.append(face); faces[kind] = face;
            if (kind === 'main') {
                const shade = document.createElement('span'); shade.className = 'ice-faceshade';
                const spec = document.createElement('span'); spec.className = 'ice-spec';
                face.append(shade, spec); faces.shade = shade; faces.spec = spec;
            }
        }
        stage.insertBefore(scene, canvas); stage.insertBefore(spin, canvas);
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

    let W = 0, H = 0, img = null, mobile = false, bubbles = [], angle = 0;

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
            buildSpin();
            // Three measured zones, no guessed offsets: headline, the
            // whole crystal, then the tallest card. The crystal is fitted
            // into what is left, so its peak, sides and bottom tip are in
            // frame on a tall phone and a short one alike.
            const head = stage.querySelector('.ice-head');
            const zoneTop = head.offsetTop + head.offsetHeight + 12;
            const cardH = Math.max(...labels.map(l => l.offsetHeight));
            const zoneBot = H - cardH - 46;
            // Crystal cut-out bounds in image space (measured in the cut).
            const CB = [.2856, .1094, .7104, .9436];
            const cw = (CB[2] - CB[0]) * nw, ch = (CB[3] - CB[1]) * nh;
            const fit = Math.min((W - 40) / cw, Math.max(180, zoneBot - zoneTop) / ch);
            img = { nw, nh, w: nw * fit, h: nh * fit };
            img.x = W / 2 - .505 * img.w;
            img.y = zoneTop + (Math.max(180, zoneBot - zoneTop) - ch * fit) / 2 - CB[1] * img.h;
            turn.style.cssText = `left:${img.x + CB[0] * img.w}px;top:${img.y + CB[1] * img.h}px;`
                + `width:${cw * fit}px;height:${ch * fit}px;transform-origin:${(.505 - CB[0]) / (CB[2] - CB[0]) * 100}% 50%`;
            scene.style.setProperty('--wl', (img.y + WL * img.h) + 'px');
            img.crystalW = cw * fit;
        } else {
            const scale = Math.max(W / nw, H / nh);
            img = { nw, nh, w: nw * scale, h: nh * scale };
            img.x = (W - img.w) / 2; img.y = (H - img.h) / 2;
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
        if (!img || !art.naturalWidth) return;
        ctx.clearRect(0, 0, W, H);
        const px = u => img.x + u * img.w, py = v => img.y + v * img.h;
        const wlY = py(WL);
        // Refraction: redraw the submerged picture in strips. The sway
        // grows with depth and stays inside a few pixels, because the ice
        // is heavy and the water is calm.
        // Phones: the crystal is a turning DOM layer, so the canvas owns
        // only what belongs to the water. A soft contact glow at the
        // surface tracks how wide the ice currently presents, which is
        // most of what sells the turn as happening in water.
        if (mobile) {
            const half = ((img.crystalW || 300) * Math.abs(Math.cos(angle)) + DEPTH * Math.abs(Math.sin(angle))) / 2 + 16;
            const cx = img.x + .505 * img.w;
            const g = ctx.createRadialGradient(cx, wlY, 0, cx, wlY, half);
            g.addColorStop(0, 'rgba(226,207,181,.16)'); g.addColorStop(1, 'rgba(226,207,181,0)');
            ctx.save(); ctx.translate(cx, wlY); ctx.scale(1, .10); ctx.translate(-cx, -wlY);
            ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(cx, wlY, half, 0, 7); ctx.fill(); ctx.restore();
        }
        const strip = 7;
        for (let y = mobile ? H : wlY + 1; y < H; y += strip) {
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
        (mobile ? [] : caustics).forEach((tex, i) => {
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
        if (gt < 1 && !mobile) {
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
    // One full turn, scrubbed, resting front-facing at both ends. The
    // sine term slows the ice where it faces you and carries it through
    // edge-on with weight, the way the phone turn does, instead of a
    // linear spin that reads as a card trick.
    function applySpin(p) {
        if (!mobile || !img) { angle = 0; return; }
        const t = seg(p, .055, .895);
        const eased = t - Math.sin(4 * Math.PI * t) / (4 * Math.PI) * .34;
        angle = eased * Math.PI * 2;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        // Presented width of a real volume: never a line, narrowest
        // edge-on at a bit over a third, which is about how deep this
        // crystal reads. The image itself doesn't mirror on the back
        // half, because a hard flip at edge-on pops worse than a crystal
        // whose back resembles its front.
        const w = Math.sqrt(cos * cos + .145 * sin * sin);
        if (faces.main) {
            faces.main.style.transform = `scaleX(${w})`;
            faces.core.style.transform = `translateX(${-sin * 24}px) scale(${w * .97}, .985)`;
            faces.core.style.opacity = Math.abs(sin);
            // Light stays top-left in the world: cylindrical shading
            // deepens toward edge-on, the back half sits a little dimmer,
            // and a specular band crosses the facets as they catch it.
            faces.shade.style.opacity = Math.abs(sin) * .8 + clamp(-cos) * .25;
            faces.shade.style.transform = `scaleX(${sin < 0 ? -1 : 1})`;
            faces.spec.style.opacity = Math.max(0, Math.abs(sin) - .35) * 1.1;
            faces.spec.style.backgroundPositionX = `${50 + sin * 42}%`; // band moves, mask doesn't
        }
    }
    function applyProgress(p) {
        applySpin(p);
        POINTS.forEach((_, i) => {
            const t = seg(p, START + i * step(), START + i * step() + SPAN);
            const dot = dots[i], lab = labels[i];
            const settle = easeOut(seg(t, 0, .3));
            if (mobile && img) {
                // Dots live on the front face, projected by hand so they
                // can stay faintly visible through the crystal when it has
                // turned away. Ice is translucent; a dot that vanishes for
                // half the scroll would read as a bug, not as depth.
                const cx = img.x + .505 * img.w;
                const X = img.x + POINTS[i][0] * img.w - cx, Z = 26;
                const xr = X * Math.cos(angle) + Z * Math.sin(angle);
                const zr = -X * Math.sin(angle) + Z * Math.cos(angle);
                const persp = 1050 / (1050 - zr);
                const facing = .30 + .70 * clamp((Math.cos(angle) + .18) / .36);
                dot.style.left = (cx + xr * persp) + 'px';
                dot.style.opacity = settle * facing;
                dot.style.transform = `scale(${(.4 + settle * .6) * persp * (.82 + .18 * facing)})`;
            } else {
                dot.style.opacity = settle;
                dot.style.transform = `scale(${.4 + settle * .6})`;
            }
            const pulse = seg(t, .05, .55);
            dot.style.boxShadow = pulse > 0 && pulse < 1
                ? `0 0 0 ${5 + pulse * 16}px rgba(226,207,181,${.16 * (1 - pulse)}), 0 0 14px rgba(226,207,181,.5)`
                : '';
            if (!mobile) {
                const len = +lines[i].dataset.len || 0;
                lines[i].style.strokeDashoffset = len * (1 - easeInOut(seg(t, .12, .62)));
                lines[i].style.opacity = t > 0 ? 1 : 0;
                const a = easeOut(seg(t, .42, 1));
                lab.style.opacity = a;
                lab.style.transform = `translateY(${(1 - a) * 16}px)`;
                lab.style.visibility = a ? 'visible' : 'hidden';
            } else {
                // One card at a time. It arrives with its dot, holds while
                // you read, and gives the spot to the next point.
                const inAt = START + i * step(), outAt = START + (i + 1) * step();
                let a = easeOut(seg(p, inAt + .02, inAt + .085));
                if (i < POINTS.length - 1) a *= 1 - easeOut(seg(p, outAt - .015, outAt + .045));
                lab.style.opacity = a;
                lab.style.transform = `translateY(${(1 - a) * 14}px) scale(${.985 + a * .015})`;
                lab.style.visibility = a > .01 ? 'visible' : 'hidden';
                lab.style.zIndex = a > .5 ? 4 : 3;
            }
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
        if (now - lastWater > 33) { lastWater = now; drawWater(now / 1000); } // water at 30fps is plenty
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
    section._ice = { progress: () => smooth, layout, angle: () => angle, img: () => img };
})();
