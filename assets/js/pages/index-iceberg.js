// What's underneath: the iceberg never moves. The water does, quietly,
// and the eight scale points arrive on the scroll, one card speaking
// at a time while the dots accumulate on the ice.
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
// all: the scroll position picks a station, the camera travels there
// on its own eased move, and every rest is a sharp, composed frame.
// The script never scrolls the page itself. Dots sit on
// measured image coordinates either way, so nothing detaches from the ice.
(() => {
    const section = document.querySelector('.iceberg-section');
    if (!section) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        staticDesktopSky(); return; // still picture, every label readable, sky included
    }
    // Reduced motion still deserves the canopy, just without a clock.
    // This paints the desktop stars once per size from the same seeded
    // recipe the live sky uses, then nothing animates, twinkles, or
    // shoots. Phones keep their still art exactly as it was. The
    // literals repeat WL and PEAK below because this runs before those
    // constants exist; the art hasn't moved, so neither have they.
    function staticDesktopSky() {
        const stage = section.querySelector('.ice-stage');
        const shade = stage && stage.querySelector('.ice-shade');
        if (!stage || !shade) return;
        const sky = document.createElement('canvas');
        sky.className = 'ice-sky'; sky.setAttribute('aria-hidden', 'true');
        shade.after(sky);
        const g = sky.getContext('2d');
        const PEAK = [[.255,.347],[.315,.275],[.38,.225],[.45,.155],[.505,.095],
            [.56,.16],[.625,.225],[.69,.285],[.76,.347]];
        const paint = () => {
            const W = stage.clientWidth, H = stage.clientHeight;
            if (W <= 820 || !H) { sky.width = sky.height = 0; return; }
            const dpr = Math.min(devicePixelRatio || 1, 1.75), dev = 1 / dpr;
            sky.width = Math.round(W * dpr); sky.height = Math.round(H * dpr);
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            // The still art is object-fit: cover, so reproduce that fit
            // to know where the waterline and peak actually landed.
            const sc = Math.max(W / 2048, H / 1152);
            const iw = 2048 * sc, ih = 1152 * sc, ix = (W - iw) / 2, iy = (H - ih) / 2;
            const wlY = iy + .347 * ih;
            const peak = PEAK.map(([u, v]) => [ix + u * iw, iy + v * ih]);
            const onIce = (x, y) => { let inside = false;
                for (let i = 0, j = peak.length - 1; i < peak.length; j = i++) {
                    const [xi, yi] = peak[i], [xj, yj] = peak[j];
                    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
                } return inside; };
            let seed = 20261218;
            const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
            const clamp01 = v => Math.max(0, Math.min(1, v));
            g.save();
            g.beginPath(); g.rect(0, 0, W, Math.max(0, wlY - 2)); g.clip();
            g.globalCompositeOperation = 'screen';
            const n = Math.round(Math.max(480, Math.min(1600, W * Math.max(0, wlY) / 620)));
            for (let i = 0; i < n; i++) {
                const m = rnd(), tint = rnd(), spike = i % 59 === 23;
                const x = rnd() * W, y = 6 + (rnd() ** 1.28) * Math.max(0, wlY - 14);
                rnd(); rnd(); rnd(); // keep the seeded sequence in step with the live sky
                if (y > wlY - 4 || onIce(x, y)) continue;
                const a = Math.min(1, (spike ? 1 : .36 + .64 * (m ** 1.55)) * 1.14)
                    * (.22 + .78 * clamp01((wlY - 8 - y) / 120));
                if (a < .03) continue;
                const rgb = tint < .62 ? '205,226,255' : tint < .88 ? '246,249,255' : '255,233,202';
                const px = Math.round(x * dpr) / dpr, py = Math.round(y * dpr) / dpr;
                if (spike) {
                    const cx = px + dev / 2, cy = py + dev / 2, len = 7 * dev;
                    g.lineWidth = dev;
                    for (const [x0,y0,x1,y1] of [[cx-len,cy,cx+len,cy],[cx,cy-len*.78,cx,cy+len*.78]]) {
                        const gr = g.createLinearGradient(x0,y0,x1,y1);
                        gr.addColorStop(0, `rgba(${rgb},0)`);
                        gr.addColorStop(.5, `rgba(${rgb},${a * .82})`);
                        gr.addColorStop(1, `rgba(${rgb},0)`);
                        g.strokeStyle = gr; g.beginPath(); g.moveTo(x0,y0); g.lineTo(x1,y1); g.stroke();
                    }
                }
                g.fillStyle = `rgba(${rgb},${a})`;
                const size = (!spike && m > .94 ? 2 : 1) * dev;
                g.fillRect(px, py, size, size);
            }
            g.restore();
        };
        paint();
        new ResizeObserver(paint).observe(stage);
    }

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
    // Eight points descend from one session to the months. The tip
    // keeps its measured spot; the deep spreads the rest along the
    // crystal so no two markers crowd one facet.
    const POINTS = [
        [.552, .205, 'r'], [.362, .400, 'l'], [.648, .475, 'r'],
        [.390, .565, 'l'], [.600, .640, 'r'], [.420, .715, 'l'],
        [.560, .790, 'r'], [.495, .870, 'l'],
    ];
    // Rough outline of the submerged crystal, for clipping caustics to ice.
    const HULL = [[.278, .347], [.745, .347], [.725, .42], [.685, .52], [.625, .64],
        [.565, .77], [.505, .905], [.445, .75], [.365, .60], [.305, .47]];
    const EDGE = [[.505, .105], [.478, .185], [.452, .27], [.443, .347]]; // the lit central facet
    // Rough outline of the ice above the line, a little inflated, so the
    // stars can keep their sky off the crystal.
    const PEAK = [[.255, .347], [.315, .275], [.38, .225], [.45, .155], [.505, .095],
        [.56, .16], [.625, .225], [.69, .285], [.76, .347]];
    // The Starlight canopy at the high level he picked on December 18th,
    // after low, medium and high rode the preview as query variants.
    // The points stay minute, because the distance is the feeling: stars
    // are far away and bright, so they're tiny. Soft round discs were an
    // earlier round's mistake, and he named it exactly, they read as more
    // bubbles. High also carries the occasional shooting star.
    const STAR_LEVEL = { n: 740, a: 1.14, shoot: true };
    // Shooting stars run on their own clock, and the clock only counts
    // time spent resting with the sky actually on screen. The water clock
    // was the wrong one to borrow: the observer wakes the section 12%
    // early, so water time starts before the pin lands, the first pass
    // could burn itself during the approach or a camera travel, and the
    // next one wasn't due for another 24 seconds. He picked high and
    // never saw one, and the seeded first path also started about 29px
    // from the top of his phone, which put most of it behind the nav.
    let shootT = 0, shootOn = false, shootY = -1, shootStillAt = 0;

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
    // Desktop's sky, on its own canvas. The stars were never lost
    // up here. They only ever existed inside drawShot, the phone
    // camera, because the Starlight round was a phone round, and
    // desktop's one canvas is masked to the art's rectangle and
    // paints below the waterline besides. A second canvas keeps
    // the canopy off that mask and above the shade, whose side
    // darkening would swallow stars at the edges. Phones never
    // size or paint it, so the approved phone shot can't move.
    const sky = document.createElement('canvas');
    sky.className = 'ice-sky'; sky.setAttribute('aria-hidden', 'true');
    stage.querySelector('.ice-shade').after(sky);
    const skyCtx = sky.getContext('2d');
    let skyStars = [], skyT = 0;
    const skyBase = document.createElement('canvas'); // steady stars, painted once per layout
    // The phone canopy's own recipe, seeded separately so its
    // arrangement stays exactly what he approved: minute points
    // carrying brightness instead of size, cool white mostly, a
    // handful with diffraction spikes, thinning toward the
    // horizon. Positions are fractions of the sky here, because
    // a desktop sky changes shape with the window.
    const SKY_SEED_STARS = (() => {
        let seed = 20261218;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        return Array.from({ length: 1700 }, (_, i) => {
            const m = rnd(), tint = rnd();
            const spike = i % 59 === 23;
            return { x: rnd(), y: rnd() ** 1.28,
                a: spike ? 1 : .36 + .64 * (m ** 1.55),
                big: !spike && m > .94, spike,
                rgb: tint < .62 ? '205,226,255' : tint < .88 ? '246,249,255' : '255,233,202',
                // A small share twinkles, on long staggered cycles.
                // The first desktop sky breathed most of the field on
                // a faint sine, and he read it, correctly, as a sky
                // with no life in it: everything moving a little is
                // the same as nothing moving. Here and there means
                // most stars never change at all.
                tw: rnd() > .82, ph: rnd() * 6.28, per: 5.5 + rnd() * 6.5 };
        });
    })();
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
    // Nine stations on that spline: the whole iceberg under the
    // headline, one per point as the camera descends, and the pull-back
    // where the months land and all eight dots are on the ice. The
    // spline itself didn't change. Two more stops ride the same shot,
    // which is what keeps four rounds of phone tuning intact. Hamza asked
    // for this after two free-flow rounds, and his recording shows why:
    // 41 seconds of scrolling, long stretches between points with cards
    // half-faded, and no way to stop where he wanted. Position now picks a
    // station and the camera travels there by itself, so
    // it never chases his finger and nothing shakes at rest.
    const STATIONS = [0, .155, .28, .40, .50, .60, .69, .78, 1];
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
            const parts = Array.from({ length: 110 }, () =>
                ({ x: rnd() * 1.3 - .15, y: rnd() * 1.7 - .25, r: .6 + rnd() * 2.1, near: rnd() > .6, ph: rnd() * 6.28 }));
            // A Starlight canopy, the Rolls-Royce headliner he pointed
            // at: hundreds of fibre-optic pinpoints in a dark field,
            // dense enough to feel overhead, each point minute. So a
            // star here carries brightness, not size. Most draw as one
            // device pixel and the brightest few as two, cool white
            // mostly with pure white and a little warm mixed in, and
            // only a handful earn the tiny diffraction spikes that say
            // star instead of bubble. The distribution thins toward
            // the horizon, where the water's glow would swallow them
            // anyway. All three levels slice this same sky, so high is
            // low with more of it, never a different arrangement.
            const stars = Array.from({ length: 740 }, (_, i) => {
                const m = rnd(), tint = rnd();
                const spike = i % 59 === 23;
                return { x: rnd() * 600 - 60, y: 16 + (rnd() ** 1.28) * 412,
                    a: spike ? 1 : .36 + .64 * (m ** 1.55),
                    big: !spike && m > .94, spike,
                    rgb: tint < .62 ? '205,226,255' : tint < .88 ? '246,249,255' : '255,233,202',
                    tw: rnd() > .38, ph: rnd() * 6.28, per: 2.6 + rnd() * 4.4 };
            });
            // One soft current band, painted once and stretched at draw
            // time. Elongated light drifting through the dark is most of
            // what makes open water read as water instead of backdrop.
            const cc = document.createElement('canvas'); cc.width = 256; cc.height = 64;
            const cg = cc.getContext('2d');
            cg.translate(128, 32); cg.scale(1, .25);
            const cur = cg.createRadialGradient(0, 0, 0, 0, 0, 128);
            cur.addColorStop(0, 'rgba(96,146,190,.55)');
            cur.addColorStop(.55, 'rgba(70,112,156,.22)');
            cur.addColorStop(1, 'rgba(50,84,124,0)');
            cg.fillStyle = cur; cg.fillRect(-128, -128, 256, 256);
            const gc = document.createElement('canvas'); gc.width = gc.height = 256;
            const gg = gc.getContext('2d');
            const glow = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
            glow.addColorStop(0, 'rgba(38,66,96,.55)');
            glow.addColorStop(.55, 'rgba(18,36,58,.28)');
            glow.addColorStop(1, 'rgba(10,20,36,0)');
            gg.fillStyle = glow; gg.fillRect(0, 0, 256, 256);
            shot = { art: c, nw: c.width, nh: c.height, rays: rc, vig: vc, glow: gc, parts, stars, current: cc };
            drawn = -1; wake();
        };
        im.src = art.getAttribute('src');
    }
    // region splits a resting frame at the waterline: 'water' repaints
    // from a few composition pixels above the line down, 'sky' paints
    // everything above that same edge, and 'all' is the frame this
    // always drew. The edge sits 7 units above the waterline because
    // the surface shimmer and ripples reach that far up, and it snaps
    // to the device pixel grid so the two clips share a boundary
    // instead of leaving a half-covered row between them. Stars run
    // in both passes, clipped: the horizon strip belongs to the
    // water pass, so a water frame never erases a star it doesn't
    // put back. Same t in both passes, same picture as 'all'.
    function drawShot(p, t = 0, travelling = false, region = 'all') {
        const q = seqRect();
        ctx.save();
        ctx.translate(q.x, q.y); ctx.scale(q.s, q.s);
        // Only the slice of the composition this phone can see.
        const vx = -q.x / q.s, vy = -q.y / q.s, vw = W / q.s, vh = H / q.s;
        const bg = ctx.createLinearGradient(0, 0, 0, 1040);
        bg.addColorStop(0, '#030610'); bg.addColorStop(.34, '#061222');
        bg.addColorStop(.52, '#051120'); bg.addColorStop(1, '#02060f');
        if (!shot) { ctx.fillStyle = bg; ctx.fillRect(vx, vy, vw, vh); ctx.restore(); return; }
        const cam = camera(p), NW = shot.nw, NH = shot.nh;
        const dx = 240 - cam.u * NW * cam.s, dy = cam.cy - cam.v * NH * cam.s;
        const wlY = dy + WL * NH * cam.s;
        const dpr0 = Math.min(devicePixelRatio || 1, 1.75);
        const edge = (Math.round(dpr0 * (q.y + q.s * (wlY - 7))) / dpr0 - q.y) / q.s;
        const top = region === 'water' ? Math.max(vy, edge) : vy;
        const bottom = region === 'sky' ? Math.min(vy + vh, edge) : vy + vh;
        if (bottom <= top) { ctx.restore(); return; } // deep stations have no sky to paint
        // Only the shared edge is exact. The other three sides run
        // past the canvas, because a clip that ends on a fractional
        // device pixel antialiases the last row and column pale.
        if (region !== 'all') {
            const ct = region === 'water' ? top : vy - 20;
            const cb = region === 'sky' ? bottom : vy + vh + 20;
            ctx.beginPath(); ctx.rect(vx - 20, ct, vw + 40, cb - ct); ctx.clip();
        }
        const water = region !== 'sky';
        ctx.fillStyle = bg; ctx.fillRect(vx, top, vw, bottom - top);
        const gx = 240 + (.505 - cam.u) * NW * cam.s * .35;
        const gy = cam.cy + (.52 - cam.v) * NH * cam.s * .35;
        const gr = 340 + cam.s * 420;
        ctx.drawImage(shot.glow, gx - gr, gy - gr, gr * 2, gr * 2);
        const depth = seg(p, .12, .30) * (1 - seg(p, .88, .99) * .7);
        // Moving water on the phone (prototype, December 18th). Desktop
        // has had living water all along in drawWater; the phone shot was
        // the frozen one, because drawShot only knew scroll progress and
        // its rays and particles were gated to the deep. This ports the
        // desktop system into the camera's own composition space, on the
        // same canvas, so there is no second layer to composite and the
        // camera math can't drift from the water. He saw that first,
        // restrained pass on his phone and asked for more life in it, so
        // round three roughly doubles the refraction and its speed,
        // brightens the caustics, adds currents, surface ripples and
        // facet sparkle, and more than doubles the bubbles. The ice
        // still stays heavy: refraction is zero at the waterline itself
        // and tops out near six composition pixels at the deep tip, and
        // most of what the eye reads as movement is still light.
        if (water) {
        ctx.save();
        ctx.beginPath(); ctx.rect(vx, Math.max(wlY, vy), vw, vy + vh); ctx.clip();
        ctx.globalCompositeOperation = 'screen';
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = (.38 + .62 * depth) * (.74 + .26 * Math.sin(t * .30));
        ctx.drawImage(shot.rays, -60 - (cam.u - .505) * 260 + Math.sin(t * .16) * 42, 0, 640, 1040);
        // A second, dimmer set leaning the other way, so the light
        // overhead keeps rearranging itself instead of sliding as one.
        if (!travelling) {
            ctx.globalAlpha = (.30 + .60 * depth) * (.34 + .20 * Math.sin(t * .23 + 2.1));
            ctx.drawImage(shot.rays, 30 - (cam.u - .505) * 200 - Math.sin(t * .12 + 1.4) * 56, 0, 640, 1040);
        }
        ctx.restore();
        }
        // The crystal, cropped to what's on screen. Above the waterline
        // it's the one cropped draw it always was. Below it, the same
        // crop arrives in strips, each strip nudged sideways by two slow
        // sines, which is roughly what real refraction does to a straight
        // edge. Strips replace the submerged draw instead of painting
        // over it, so the feathered edges never ghost.
        const x0 = Math.max(dx, vx), y0 = Math.max(dy, vy);
        const x1 = Math.min(dx + NW * cam.s, vx + vw), y1 = Math.min(dy + NH * cam.s, vy + vh);
        if (x1 > x0 && y1 > y0) {
            const dry = Math.min(y1, Math.max(y0, wlY + 1));
            const dryTop = Math.max(y0, top), dryBot = Math.min(dry, bottom);
            if (dryBot > dryTop)
                ctx.drawImage(shot.art, (x0 - dx) / cam.s, (dryTop - dy) / cam.s,
                    (x1 - x0) / cam.s, (dryBot - dryTop) / cam.s, x0, dryTop, x1 - x0, dryBot - dryTop);
            if (water) {
            const strip = travelling ? 18 : 8, artBottom = dy + NH * cam.s;
            // Wider than the screen, so a strip leaning right never
            // leaves a dark gap standing at the left edge.
            const ex0 = Math.max(dx, x0 - 18), ex1 = Math.min(dx + NW * cam.s, x1 + 18);
            for (let y = Math.max(dry, wlY + 1); y < y1; y += strip) {
                const h = Math.min(strip + 1, y1 - y + 1);
                const d = clamp((y - wlY) / Math.max(1, artBottom - wlY));
                const off = (Math.sin(y * .030 + t * 1.25) + Math.sin(y * .009 - t * .70) * .6
                        + Math.sin(y * .085 + t * 2.3) * .28) / 1.88
                    * (d ** .65) * 6.4 * (.7 + cam.s * .7)
                    // The skin of the water moves fastest: a small, quick
                    // wobble that dies within a few strips of the surface.
                    + Math.sin(y * .12 + t * 3.2) * 1.3 * Math.exp(-(y - wlY) / 30);
                ctx.drawImage(shot.art, (ex0 - dx) / cam.s, (y - dy) / cam.s,
                    (ex1 - ex0) / cam.s, h / cam.s, ex0 + off, y, ex1 - ex0, h);
            }
            }
        }
        // Caustics: the desktop textures, clipped to the submerged hull
        // through the camera, drifting in two layers at low alpha. This
        // is the layer that says water without moving a single facet.
        if (water && y1 > wlY && x1 > x0) {
            ctx.save();
            ctx.beginPath();
            HULL.forEach(([u, v], i) => { const hx = dx + u * NW * cam.s, hy = dy + v * NH * cam.s; i ? ctx.lineTo(hx, hy) : ctx.moveTo(hx, hy); });
            ctx.closePath(); ctx.clip();
            ctx.globalCompositeOperation = 'screen';
            (travelling ? caustics.slice(0, 1) : caustics).forEach((tex, i) => {
                const size = 260 * (.55 + cam.s);
                const ox = Math.sin(t * (i ? -.26 : .34) + i * 3) * 52;
                const oy = Math.cos(t * (i ? .20 : -.16) + i) * 30;
                ctx.globalAlpha = (i ? .16 : .23) * (.85 + .15 * Math.sin(t * .5 + i * 2));
                for (let x = dx + .20 * NW * cam.s - size + ox; x < dx + .82 * NW * cam.s; x += size)
                    for (let y = wlY - size * .35 + oy; y < dy + .95 * NH * cam.s; y += size)
                        if (x + size > vx && x < vx + vw && y + size > vy && y < vy + vh)
                            ctx.drawImage(tex, x, y, size, size);
            });
            ctx.restore();
        }
        // Stars. They live in composition space but
        // take just a fraction of the camera's move, because a sky that
        // zoomed with the ice would read as a backdrop glued to it. The
        // clip above the waterline is what retires them honestly: as the
        // camera descends the sky leaves the frame and so do they, and
        // the inflated peak outline keeps them off the crystal.
        if (wlY > vy + 4) {
            const peak = PEAK.map(([u, v]) => [dx + u * NW * cam.s, dy + v * NH * cam.s]);
            const onIce = (x, y) => {
                let inside = false;
                for (let i = 0, j = peak.length - 1; i < peak.length; j = i++) {
                    const [xi, yi] = peak[i], [xj, yj] = peak[j];
                    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
                }
                return inside;
            };
            const L = STAR_LEVEL;
            // Crispness is the whole effect, so the points snap to the
            // canvas's own device pixel grid. The canvas caps DPR at
            // 1.75 in layout, and a point drawn off that grid smears
            // across its neighbours and turns back into a soft disc.
            // dev is one device pixel in composition units.
            const dpr = Math.min(devicePixelRatio || 1, 1.75);
            const dev = 1 / (q.s * dpr);
            const snapX = x => (Math.round(dpr * (q.x + q.s * x)) / dpr - q.x) / q.s;
            const snapY = y => (Math.round(dpr * (q.y + q.s * y)) / dpr - q.y) / q.s;
            ctx.save();
            ctx.beginPath(); ctx.rect(vx, vy, vw, wlY - 2 - vy); ctx.clip();
            ctx.globalCompositeOperation = 'screen';
            for (let i = 0; i < L.n; i++) {
                const st = shot.stars[i];
                const x = st.x - (cam.u - .505) * 190;
                const y = st.y - (cam.v - .50) * 170 - (cam.s - .455) * 130;
                if (x < vx - 8 || x > vx + vw + 8 || y < top - 8 || y > Math.min(wlY - 4, bottom + 8) || onIce(x, y)) continue;
                // Ease toward the horizon, and twinkle as brightness
                // only. A point that grows and shrinks breathes, and
                // breathing is what the bubbles below already do.
                let a = Math.min(1, st.a * L.a) * (.22 + .78 * clamp((wlY - 8 - y) / 120));
                if (st.tw) a *= .80 + .20 * Math.sin(t * 6.283 / st.per + st.ph);
                if (a < .03) continue;
                const px = snapX(x), py = snapY(y), size = (st.big ? 2 : 1) * dev;
                if (st.spike) {
                    // Tiny four-point diffraction, one device pixel
                    // thick and gone in a few pixels. This is the cue
                    // that separates a star from everything underwater.
                    const cx = px + dev / 2, cy = py + dev / 2, len = 7 * dev;
                    ctx.lineWidth = dev;
                    for (const [x0, y0, x1, y1] of [[cx - len, cy, cx + len, cy],
                            [cx, cy - len * .78, cx, cy + len * .78]]) {
                        const g = ctx.createLinearGradient(x0, y0, x1, y1);
                        g.addColorStop(0, `rgba(${st.rgb},0)`);
                        g.addColorStop(.5, `rgba(${st.rgb},${a * .82})`);
                        g.addColorStop(1, `rgba(${st.rgb},0)`);
                        ctx.strokeStyle = g;
                        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    }
                }
                ctx.fillStyle = `rgba(${st.rgb},${a})`;
                ctx.fillRect(px, py, size, size);
            }
            // The shooting star, the way the headliner does it: rare,
            // thin, then the canopy is still again. Rare can't mean
            // theoretical, though. The first pass comes 2.4 seconds
            // after the sky is resting on screen, later passes follow
            // every 16 seconds of that same rest time, and each pass
            // lasts 1.5 seconds so a glance has something to catch.
            // Paths are chosen lines in screen terms, not seeded
            // accidents: across the open band above the pill, then down
            // either corner. All of them stay clear of the nav (which
            // ends near 60px), the pill and the headline on his phone,
            // and the clip above still retires them at the waterline.
            if (region !== 'water' && L.shoot && shootOn && wlY - vy > 150) {
                const FIRST = 2.4, EVERY = 16, DUR = 1.5;
                const since = shootT - FIRST;
                const cyc = since < 0 ? -1 : Math.floor(since / EVERY);
                const u = since - cyc * EVERY;
                if (cyc >= 0 && u < DUR) {
                    const k = u / DUR;
                    // [startX, startY, endX, endY]: x as a fraction of the
                    // visible width, y in CSS pixels from the top, because
                    // the nav and headline the path has to miss are laid
                    // out in CSS pixels, not composition units.
                    const PATHS = [
                        [.93, 66, .44, 100],   // across the top, above the pill
                        [.99, 82, .80, 168],   // down the right corner
                        [.07, 70, .52, 98],    // across the top, other way
                        [.01, 88, .20, 172],   // down the left corner
                    ];
                    const [ax, ay, bx, by] = PATHS[cyc % PATHS.length];
                    const X = f => vx + vw * f, Y = css => vy + css / q.s;
                    const sx = X(ax), sy = Y(ay), ex = X(bx), ey = Y(by);
                    // Ease the travel a little: quick entry, gentle exit,
                    // the way a real streak spends its brightness.
                    const e = 1 - (1 - k) ** 1.35;
                    const hx = sx + (ex - sx) * e, hy = sy + (ey - sy) * e;
                    const fade = Math.sin(Math.PI * Math.min(1, k * 1.04)) ** .8;
                    const dist = Math.hypot(ex - sx, ey - sy);
                    const tail = Math.min(dist * e, 96 / q.s) * Math.min(1, k * 5);
                    const tx = hx - (ex - sx) / dist * tail;
                    const ty = hy - (ey - sy) / dist * tail;
                    ctx.lineCap = 'round';
                    // A faint wider pass under a thin bright core. One
                    // device pixel alone was easy to miss in daylight;
                    // this stays thin without turning into a cartoon.
                    for (const [w, a0, a1] of [[3.4, .16, .44], [1.8, .55, 1]]) {
                        const g = ctx.createLinearGradient(tx, ty, hx, hy);
                        g.addColorStop(0, 'rgba(220,235,255,0)');
                        g.addColorStop(.65, `rgba(220,235,255,${fade * a0})`);
                        g.addColorStop(1, `rgba(248,251,255,${fade * a1})`);
                        ctx.strokeStyle = g; ctx.lineWidth = w * dev;
                        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
                    }
                    ctx.fillStyle = `rgba(252,254,255,${fade})`;
                    ctx.fillRect(snapX(hx), snapY(hy), 2.5 * dev, 2.5 * dev);
                }
            }
            ctx.restore();
        }
        // Currents: six elongated bands of light travelling through the
        // dark at their own speeds and directions, tied to art depth so
        // the camera carries them, wrapping across the visible slice.
        if (water && !travelling) {
            ctx.save(); ctx.globalCompositeOperation = 'screen';
            ctx.beginPath(); ctx.rect(vx, Math.max(wlY + 4, vy), vw, vh); ctx.clip();
            for (let i = 0; i < 6; i++) {
                const v = .405 + i * .098 + (i % 2) * .03;
                const y = dy + v * NH * cam.s + Math.sin(t * .22 + i * 2.1) * 11;
                if (y < vy - 60 || y > vy + vh + 60) continue;
                const dir = i % 2 ? -1 : 1, speed = 15 + (i % 3) * 10;
                const span = vw + 460;
                const x = vx - 230 + (((i * 173 + dir * t * speed) % span) + span) % span;
                const w = (250 + (i % 3) * 115) * (.7 + cam.s * .55), h = 30 + (i % 3) * 12;
                ctx.globalAlpha = (.15 + .07 * Math.sin(t * .3 + i * 1.7)) * (1 - i * .07);
                ctx.drawImage(shot.current, x - w / 2, y - h / 2, w, h);
            }
            ctx.restore();
            // Facet sparkle: brief catches on the submerged crystal, the
            // caustics' bright punctuation. Each point sits inside the
            // hull's narrowing width at its depth and flashes rarely.
            ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.lineCap = 'round';
            for (let i = 0; i < 16; i++) {
                const v = .38 + ((i * 17.3) % 48) / 100;
                const half = Math.max(.035, .19 * (1 - (v - .35) / .68));
                const u = .505 + (((i * 29.7) % 100) / 100 - .5) * 2 * half;
                const a = Math.max(0, Math.sin(t * .85 + i * 2.7)) ** 16;
                if (a < .03) continue;
                const x = dx + u * NW * cam.s, y = dy + v * NH * cam.s;
                if (x < vx || x > vx + vw || y < Math.max(wlY + 6, vy) || y > vy + vh) continue;
                const len = (2.5 + 4.5 * a) * (.7 + cam.s * .6);
                ctx.strokeStyle = `rgba(235,246,255,${a * .5})`; ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x - len, y); ctx.lineTo(x + len, y);
                ctx.moveTo(x, y - len * .7); ctx.lineTo(x, y + len * .7); ctx.stroke();
                ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7);
                ctx.fillStyle = `rgba(255,244,220,${a * .9})`; ctx.fill();
            }
            ctx.restore();
        }
        // Surface shimmer: short gold catches drifting along the real
        // waterline, the desktop's own recipe. They live only where the
        // line is on screen, so the deep stations pay nothing for them.
        if (water && wlY > vy - 4 && wlY < vy + vh + 4) {
            ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.lineCap = 'round';
            for (let i = 0; i < 22; i++) {
                const speed = .020 + (i % 4) * .009;
                const u = ((i * .173 + t * speed) % 1.15) - .07;
                const a = Math.max(0, Math.sin(t * 1.5 + i * 2.4)) ** 3;
                if (a < .02) continue;
                const x = vx + u * vw, len = 16 + (i % 5) * 14;
                const g = ctx.createLinearGradient(x, 0, x + len, 0);
                g.addColorStop(0, 'rgba(240,220,185,0)');
                g.addColorStop(.5, `rgba(240,220,185,${a * .8})`);
                g.addColorStop(1, 'rgba(240,220,185,0)');
                ctx.strokeStyle = g; ctx.lineWidth = 1.6;
                const sy = wlY + Math.sin(i * 7 + t * 1.1) * 2.2;
                ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x + len, sy); ctx.stroke();
            }
            // Just under the skin, a second rank of shorter blue catches
            // going the other way. Two ranks is what makes a surface.
            for (let i = 0; i < 14; i++) {
                const u = ((i * .241 - t * (.014 + (i % 3) * .007)) % 1.15 + 1.15) % 1.15 - .07;
                const a = Math.max(0, Math.sin(t * 1.9 + i * 3.1)) ** 3;
                if (a < .02) continue;
                const x = vx + u * vw, len = 10 + (i % 4) * 9;
                const sy = wlY + 7 + (i % 4) * 8 + Math.sin(i * 5 + t * 1.4) * 2;
                const g = ctx.createLinearGradient(x, 0, x + len, 0);
                g.addColorStop(0, 'rgba(190,220,245,0)');
                g.addColorStop(.5, `rgba(190,220,245,${a * .5})`);
                g.addColorStop(1, 'rgba(190,220,245,0)');
                ctx.strokeStyle = g; ctx.lineWidth = 1.2;
                ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x + len, sy); ctx.stroke();
            }
            // Ripples: flat rings opening on the surface and fading as
            // they grow, six of them on a four second stagger.
            for (let i = 0; i < 6; i++) {
                const k = ((t + i * .83) % 4.2) / 4.2;
                const x = vx + (((i * .197 + .07) % 1) * vw) + Math.sin(i * 9.3) * 22;
                const a = (1 - k) * .38 * Math.min(1, k * 6);
                if (a < .02) continue;
                ctx.strokeStyle = i % 2 ? `rgba(220,235,250,${a})` : `rgba(240,224,190,${a})`;
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.ellipse(x, wlY + 3, 6 + k * 50, 1.2 + k * 6, 0, 0, 7);
                ctx.stroke();
            }
            ctx.restore();
        }
        // Bubbles and dust, rising in art space so the camera carries
        // them honestly, gone at the surface. Eleven on a phone, the
        // count layout already chose.
        if (water) for (const b of bubbles) {
            const span = .62;
            const v = WL + .03 + ((b.v - WL - t * b.speed) % span + span) % span;
            const x = dx + b.u * NW * cam.s + Math.sin(t * 1.7 + b.phase) * 7 + Math.sin(t * 3.3 + b.phase * 2) * 2;
            const y = dy + v * NH * cam.s;
            if (x < vx - 8 || x > vx + vw + 8 || y < Math.max(wlY + 5, vy - 8) || y > vy + vh + 8) continue;
            const a = clamp((y - wlY) / 70) * (b.dust ? .38 : .68);
            const r = b.r * (.85 + cam.s * .65);
            ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
            if (b.dust) { ctx.fillStyle = `rgba(200,215,230,${a})`; ctx.fill(); }
            else {
                ctx.strokeStyle = `rgba(205,225,240,${a})`; ctx.lineWidth = .9; ctx.stroke();
                ctx.beginPath(); ctx.arc(x - r * .35, y - r * .35, r * .28, 0, 7);
                ctx.fillStyle = `rgba(235,245,255,${a * .9})`; ctx.fill();
                // Bigger bubbles trail a small one, the way real ones do.
                if (b.r > 1.4) {
                    ctx.beginPath();
                    ctx.arc(x + Math.sin(t * 2.2 + b.phase) * 5, y + r * 4 + 7, r * .45, 0, 7);
                    ctx.strokeStyle = `rgba(205,225,240,${a * .6})`; ctx.lineWidth = .8; ctx.stroke();
                }
            }
        }
        if (water) {
            for (const q2 of shot.parts) {
                const par = q2.near ? 1 : .45;
                const x = q2.x * 480 - (cam.u - .505) * 900 * par + Math.sin(p * 4 + q2.ph) * 5 + Math.sin(t * .28 + q2.ph) * 18 * par + Math.sin(t * .07 + q2.ph * 2) * 10;
                const y = q2.y * 1040 - (cam.v - .50) * 1150 * par - (cam.s - .42) * 120 * par + Math.cos(t * .21 + q2.ph * 1.7) * 13;
                if (x < vx - 20 || x > vx + vw + 20 || y < Math.max(vy - 20, wlY + 6) || y > vy + vh + 20) continue;
                const a = (.45 + .55 * depth) * (q2.near ? .62 : .36) * (.55 + .45 * Math.sin(q2.ph + p * 7 + t * .9));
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
    // The line shoots out with light on it, at his December 19th call
    // once the pacing landed perfect. Each leader is four pieces: a
    // soft glow under the hairline, the hairline itself, a glint that
    // rides the leading tip, and a small ring that blooms where the
    // line lands beside the card. Every piece is a plain function of
    // the card's scroll clock, so it reverses cleanly, reads no layout
    // per frame, and rests completely once the card is up. Reduced
    // motion never adds .ice-live, so none of this exists there, and
    // phones hide the whole SVG.
    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = '<radialGradient id="ice-tip-grad">'
        + '<stop offset="0" stop-color="#fff3d9" stop-opacity=".95"/>'
        + '<stop offset=".28" stop-color="#e2cfb5" stop-opacity=".55"/>'
        + '<stop offset="1" stop-color="#e2cfb5" stop-opacity="0"/></radialGradient>';
    svg.append(defs);
    const lines = [], glows = [], tips = [], blooms = [], lineGeom = [];
    POINTS.forEach(() => {
        const mk = (tag, cls) => { const el = document.createElementNS(NS, tag); el.setAttribute('class', cls); svg.append(el); return el; };
        glows.push(mk('line', 'ice-line-glow'));
        lines.push(mk('line', 'ice-line'));
        const tip = mk('g', 'ice-line-tip');
        tip.innerHTML = '<circle r="15" fill="url(#ice-tip-grad)"/><circle r="2.3" class="ice-tip-core"/>';
        tip.style.opacity = 0; tips.push(tip);
        const bloom = mk('circle', 'ice-line-bloom');
        bloom.style.opacity = 0; blooms.push(bloom);
    });

    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const seg = (t, a, b) => clamp((t - a) / (b - a));
    const easeOut = t => 1 - (1 - t) ** 3;
    const easeInOut = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

    let W = 0, H = 0, img = null, mobile = false, bubbles = [];
    let pinDead = false; // sticky proven broken in this browser: static layout owns the section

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
        if (pinDead) return;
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
            // The scene takes the space the type doesn't need, no
            // more and no less. The old rule, 15% under cover, was
            // sized for a headline parked in the corner, and on a
            // wide or short window cover is decided by width, so
            // the crystal grew straight through where a centered
            // headline has to sit. These reserves mirror the
            // desktop head in index-iceberg.css exactly: head top,
            // a 59px pill, the gap, the title clamp, then air
            // before the peak; at the bottom, the cue's top with
            // air under the deep tip. The peak and tip sit at 9.5%
            // and 90.5% of the art, so the height between the two
            // reserves decides the scale, and their midpoint is
            // the art's own midpoint. A tall, narrow window would
            // let that height push the art far past the screen, so
            // width caps it there and the crystal centers in the
            // space instead. The lip still can't slice the peak:
            // the peak sits well below the nav now, farther than
            // the old rule ever put it.
            const short = H <= 720;
            const headTop = short ? 86 : clamp(H * .10, 90, 110);
            const title = clamp(Math.min(W * .04, H * .06), 36, 58);
            const peakY = headTop + 59 + (short ? 10 : 14) + title * .99 + 12;
            const tipY = H - H * .035 - 122 - 16;
            let h = Math.max(240, (tipY - peakY) / .81);
            h = Math.min(h, W * 1.22 * nh / nw, H * .78);
            img = { nw, nh, w: nw * h / nh, h };
            img.x = (W - img.w) / 2;
            img.y = (peakY + tipY) / 2 - h / 2;
        }
        // Place the canopy for this window. Count follows the
        // sky's area, so a big screen doesn't spread the phone's
        // 740 points thin and a small one doesn't crowd them into
        // noise, and the inflated peak outline keeps stars off
        // the crystal the same way the phone shot does.
        if (mobile) { skyStars = []; sky.width = sky.height = 0; }
        else {
            sky.width = Math.round(W * dpr); sky.height = Math.round(H * dpr);
            skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const wlY = img.y + WL * img.h;
            const peak = PEAK.map(([u, v]) => [img.x + u * img.w, img.y + v * img.h]);
            const onIce = (x, y) => {
                let inside = false;
                for (let i = 0, j = peak.length - 1; i < peak.length; j = i++) {
                    const [xi, yi] = peak[i], [xj, yj] = peak[j];
                    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
                }
                return inside;
            };
            const n = Math.round(clamp(W * Math.max(0, wlY) / 620, 480, 1600));
            skyStars = [];
            for (let i = 0; i < n; i++) {
                const st = SKY_SEED_STARS[i % SKY_SEED_STARS.length];
                const x = st.x * W, y = 6 + st.y * Math.max(0, wlY - 14);
                if (y > wlY - 4 || onIce(x, y)) continue;
                skyStars.push({ ...st, x, y,
                    base: Math.min(1, st.a * STAR_LEVEL.a) * (.22 + .78 * clamp((wlY - 8 - y) / 120)) });
            }
            paintSkyBase(wlY);
        }
        if (mobile) skyBase.width = skyBase.height = 0;
        // The stage background continues the art's deep water, so it
        // needs the art's rectangle in CSS terms. Desktop only in
        // effect: the rule that reads these lives above the phone width.
        stage.style.setProperty('--ice-art-w', img.w + 'px');
        stage.style.setProperty('--ice-art-h', img.h + 'px');
        stage.style.setProperty('--ice-art-bottom', (img.y + img.h) + 'px');
        art.style.cssText = `left:${img.x}px;top:${img.y}px;width:${img.w}px;height:${img.h}px;object-fit:fill`;
        // The water canvas covers the whole stage but only paints
        // inside the art's rectangle, so its feather has to be placed
        // in pixels on that rectangle. Percentage masks on the stage
        // would leave the refraction strips starting with real alpha
        // at the art's edge, which is the hard line Hamza saw.
        if (!mobile) {
            // Smoothstep stops, not one linear ramp, and they mirror
            // the art's mask in index-iceberg.css stop for stop. A
            // linear feather changes slope all at once where it
            // starts and again where it ends, and the eye reads both
            // corners as edges even when the colors nearly match.
            // The bottom keeps full alpha just past the tip at 90.5%,
            // then eases away into the stage glow that continues it.
            const X = f => img.x + img.w * f, Y = f => img.y + img.h * f;
            const m = `linear-gradient(90deg, transparent ${X(0)}px, rgba(0,0,0,.16) ${X(.0425)}px, rgba(0,0,0,.5) ${X(.085)}px, rgba(0,0,0,.84) ${X(.1275)}px, #000 ${X(.17)}px, #000 ${X(.83)}px, rgba(0,0,0,.84) ${X(.8725)}px, rgba(0,0,0,.5) ${X(.915)}px, rgba(0,0,0,.16) ${X(.9575)}px, transparent ${X(1)}px),`
                + `linear-gradient(180deg, transparent ${Y(0)}px, rgba(0,0,0,.16) ${Y(.0175)}px, rgba(0,0,0,.5) ${Y(.035)}px, rgba(0,0,0,.84) ${Y(.0525)}px, #000 ${Y(.07)}px, #000 ${Y(.905)}px, rgba(0,0,0,.84) ${Y(.929)}px, rgba(0,0,0,.5) ${Y(.953)}px, rgba(0,0,0,.16) ${Y(.976)}px, transparent ${Y(1)}px)`;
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
                // One card speaks at a time on desktop too, now that
                // eight full cards can't accumulate legibly on one
                // screen. Each card centers near its dot, clamped by
                // its real measured height so a tall card (the session,
                // the lab) never runs off the pin.
                const lh = lab.offsetHeight;
                const top = clamp(y - lh * .32, 72, Math.max(72, H - lh - 28));
                lab.style.top = top + 'px';
                const lr = lab.getBoundingClientRect(), pr = pin.getBoundingClientRect();
                const x2 = side === 'l' ? lr.right - pr.left + 18 : lr.left - pr.left - 18;
                const y2 = clamp(y, top + 26, top + Math.max(26, lh - 26));
                lineGeom[i] = { x, y, x2, y2, len: Math.hypot(x2 - x, y2 - y) };
                for (const l of [glows[i], lines[i]]) {
                    l.setAttribute('x1', x); l.setAttribute('y1', y);
                    l.setAttribute('x2', x2); l.setAttribute('y2', y2);
                    l.dataset.len = lineGeom[i].len;
                    l.style.strokeDasharray = lineGeom[i].len;
                }
                blooms[i].setAttribute('cx', x2); blooms[i].setAttribute('cy', y2);
            }
        });
        // The phone got more life at his call: 26 rising, about two and
        // a half times the old pace, with dust a smaller share. Desktop
        // wasn't the complaint, so it keeps its 17 and its own tempo.
        const n = mobile ? 26 : 17;
        bubbles = Array.from({ length: n }, (_, i) => ({
            u: (mobile ? .10 : .16) + ((i * 37.7) % (mobile ? 80 : 68)) / 100,
            v: WL + .05 + ((i * 23.3) % 58) / 100,
            r: .7 + (i % 4) * (mobile ? .6 : .55),
            speed: mobile ? .015 + (i % 5) * .006 : .006 + (i % 5) * .0022,
            phase: i * 1.7, dust: mobile ? i % 4 === 3 : i % 3 === 2,
        }));
    }

    // One star, brightness only. Crispness is the whole effect, so
    // points snap to the canvas's device pixel grid, the phone's own
    // lesson. A point off that grid smears into a soft disc, and soft
    // discs read as bubbles.
    function paintStar(g, st, a, dpr) {
        if (a < .03) return;
        const dev = 1 / dpr;
        const px = Math.round(st.x * dpr) / dpr, py = Math.round(st.y * dpr) / dpr;
        if (st.spike) {
            const cx = px + dev / 2, cy = py + dev / 2, len = 7 * dev;
            g.lineWidth = dev;
            for (const [x0, y0, x1, y1] of [[cx - len, cy, cx + len, cy],
                    [cx, cy - len * .78, cx, cy + len * .78]]) {
                const gr = g.createLinearGradient(x0, y0, x1, y1);
                gr.addColorStop(0, `rgba(${st.rgb},0)`);
                gr.addColorStop(.5, `rgba(${st.rgb},${a * .82})`);
                gr.addColorStop(1, `rgba(${st.rgb},0)`);
                g.strokeStyle = gr;
                g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
            }
        }
        g.fillStyle = `rgba(${st.rgb},${a})`;
        const size = (st.big ? 2 : 1) * dev;
        g.fillRect(px, py, size, size);
    }
    // The steady field, painted once when the window changes shape.
    // Repainting a thousand points at the water's 30fps to move a
    // handful of them was the old sky's quiet waste.
    function paintSkyBase(wlY) {
        const dpr = Math.min(devicePixelRatio || 1, 1.75);
        skyBase.width = sky.width; skyBase.height = sky.height;
        const g = skyBase.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.save();
        g.beginPath(); g.rect(0, 0, W, Math.max(0, wlY - 2)); g.clip();
        g.globalCompositeOperation = 'screen';
        for (const st of skyStars) if (!st.tw) paintStar(g, st, st.base, dpr);
        g.restore();
    }

    function drawSky(t) {
        if (!skyStars.length || !img) return;
        const g = skyCtx, wlY = img.y + WL * img.h;
        g.clearRect(0, 0, W, H);
        const dpr = Math.min(devicePixelRatio || 1, 1.75), dev = 1 / dpr;
        // A frame is one blit of the steady field, the twinkling
        // share, and maybe a shooting star. The loop itself only
        // runs while the section is on screen, the same observer
        // the water already answers to.
        if (skyBase.width) g.drawImage(skyBase, 0, 0, W, H);
        g.save();
        g.beginPath(); g.rect(0, 0, W, Math.max(0, wlY - 2)); g.clip();
        g.globalCompositeOperation = 'screen';
        // Here and there, in numbers: about 18% of the field can
        // twinkle at all, each on its own 5.5 to 12 second cycle,
        // and the event itself takes only the first fifth of that
        // cycle. At any moment a few percent of the sky is mid-flare
        // and the rest is honestly still, which is what makes the
        // ones that move readable. Dim stars flare toward bright,
        // because a multiplier alone can't lift a faint point into
        // notice. The spiked stars already sit at full brightness,
        // so theirs is a brief dip instead, a blink rather than a
        // flare. Size never changes either way.
        for (const st of skyStars) {
            if (!st.tw) continue;
            const u = ((t / st.per + st.ph / 6.283) % 1 + 1) % 1;
            let a = st.base;
            if (u < .22) {
                const bell = Math.sin(Math.PI * u / .22) ** 2;
                a = st.spike ? st.base * (1 - .52 * bell)
                    : Math.min(1, st.base + bell * .38 * (1 - st.base));
            }
            paintStar(g, st, a, dpr);
        }
        // The occasional shooting star he picked with the high
        // canopy, on visible time: the first pass a few seconds
        // after the section arrives, then a long stillness
        // between passes. Paths stay in the open sky at the sides
        // and over the headline's shoulders, clear of the nav and
        // the pill, and the clip above retires them at the water.
        if (STAR_LEVEL.shoot && wlY > 170) {
            const FIRST = 3, EVERY = 18, DUR = 1.5, since = skyT - FIRST;
            const cyc = since < 0 ? -1 : Math.floor(since / EVERY);
            const u = since - cyc * EVERY;
            if (cyc >= 0 && u < DUR) {
                const k = u / DUR;
                const PATHS = [
                    [.97, 64, .79, 128], [.03, 58, .20, 118],
                    [.88, 44, .66, 84], [.12, 40, .33, 78],
                ];
                const [ax, ay, bx, by] = PATHS[cyc % PATHS.length];
                const sx = ax * W, sy = ay, ex = bx * W, ey = by;
                const e = 1 - (1 - k) ** 1.35;
                const hx = sx + (ex - sx) * e, hy = sy + (ey - sy) * e;
                const fade = Math.sin(Math.PI * Math.min(1, k * 1.04)) ** .8;
                const dist = Math.hypot(ex - sx, ey - sy);
                const tail = Math.min(dist * e, 150) * Math.min(1, k * 5);
                const tx = hx - (ex - sx) / dist * tail, ty = hy - (ey - sy) / dist * tail;
                g.lineCap = 'round';
                for (const [w, a0, a1] of [[3.4, .16, .44], [1.8, .55, 1]]) {
                    const gr = g.createLinearGradient(tx, ty, hx, hy);
                    gr.addColorStop(0, 'rgba(220,235,255,0)');
                    gr.addColorStop(.65, `rgba(220,235,255,${fade * a0})`);
                    gr.addColorStop(1, `rgba(248,251,255,${fade * a1})`);
                    g.strokeStyle = gr; g.lineWidth = w * dev;
                    g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx, hy); g.stroke();
                }
                g.fillStyle = `rgba(252,254,255,${fade})`;
                g.fillRect(Math.round(hx * dpr) / dpr, Math.round(hy * dpr) / dpr, 2.5 * dev, 2.5 * dev);
            }
        }
        g.restore();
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
        drawSky(t);
    }

    // Desktop: eight arrivals across the scroll, one card at a time.
    // The dots accumulate and stay, because the descent is the story,
    // but the cards take turns: eight cards this size accumulating in
    // two columns would run off a 900px screen before the lab even
    // arrived. Each card owns an eighth of the scrub, arrives across the
    // first half of it, holds still long enough to read, and hands
    // over at the boundary. The last one stays, so the section rests
    // on the months with every dot lit before Numbers covers it. The
    // headline leaves during the first handover, the way it already
    // does on phones, which frees the left column for card two.
    const head = stage.querySelector('.ice-head');
    const cue = head.querySelector('.ice-scroll-cue');
    let cueA = -1;
    // The cue retires as soon as the scroll into the pin says it
    // worked, well before the head's own fade during the first
    // travel. It reads scrollY and the cached geometry, the same
    // two numbers the lip already uses, and it writes only when
    // the value actually moved. Scrolling back to the whole
    // iceberg brings it back with the headline it belongs to.
    function updateCue() {
        if (!cue || !geom) return;
        const a = 1 - seg(scrollY - geom.top, 24, 160);
        if (Math.abs(a - cueA) < .001) return;
        cueA = a;
        cue.style.opacity = a.toFixed(3);
        cue.style.visibility = a > .01 ? 'visible' : 'hidden';
    }
    function applyProgress(p) {
        const ha = 1 - easeOut(seg(p, .012, .07));
        head.style.opacity = ha;
        head.style.transform = `translateY(${-(1 - ha) * 18}px)`;
        head.style.visibility = ha > .01 ? 'visible' : 'hidden';
        POINTS.forEach((_, i) => {
            const t = p * POINTS.length - i;   // this card's own clock
            const last = i === POINTS.length - 1;
            const dot = dots[i], lab = labels[i];
            const settle = easeOut(seg(t, 0, .22));
            if (lab._ca !== undefined) { lab._ca = undefined; lab.style.removeProperty('--ice-a'); }
            // The speaking dot carries the card's presence, earned
            // dots stay plainly visible without competing.
            const speak = seg(t, .05, .3) * (last ? 1 : 1 - seg(t, .86, 1.02));
            dot.style.setProperty('--ice-dot-act', speak.toFixed(3));
            dot.style.opacity = settle;
            dot.style.transform = `scale(${(.4 + settle * .6) * (1 + speak * .14)})`;
            const pulse = seg(t, .04, .58);
            dot.style.boxShadow = pulse > 0 && pulse < 1
                ? `0 0 0 1px rgba(226,207,181,.92), 0 2px 7px rgba(0,0,0,.62), 0 0 0 ${9 + pulse * 18}px rgba(226,207,181,${.18 * (1 - pulse)}), 0 0 16px rgba(226,207,181,.45)`
                : '';
            const len = +lines[i].dataset.len || 0;
            // December 19th, after the doubled track still read as
            // way too fast: he asked for the line coming out of the
            // iceberg slowed by half, and the line alone couldn't
            // honestly deliver that. Stretching its draw from .30 to
            // .45 of the card's clock only cuts its speed by a third,
            // so the CSS track grew with it, to 105svh a point, then
            // 140, then back to 127 when he asked for 10% of the
            // speed returned. Together the line takes 57svh of scroll
            // to come out instead of 21, and the whole
            // section slows with it. The card rides the same arrival
            // instead of finishing before its own line lands, fading
            // in across .18 to .55 before its reading hold.
            const drawRaw = seg(t, .08, .53), draw = easeInOut(drawRaw);
            const lineA = speak > 0 ? Math.min(1, speak * 1.6) : 0;
            lines[i].style.strokeDashoffset = len * (1 - draw);
            lines[i].style.opacity = lineA;
            // Light on the shot. The glow is strongest while the line
            // travels and settles to a whisper under it at rest. The
            // glint leaves the dot with the line, rides its tip at the
            // eased position so the two can't drift apart, swells a
            // little mid-flight, and dies into the landing. The ring
            // answers at the card, once, then nothing moves.
            const g = lineGeom[i];
            glows[i].style.strokeDashoffset = len * (1 - draw);
            glows[i].style.opacity = draw > 0 ? lineA * seg(t, .08, .15) * (1 - .82 * seg(t, .55, .82)) : 0;
            const tipA = seg(t, .08, .16) * (1 - seg(t, .50, .58));
            tips[i].style.opacity = tipA.toFixed(3);
            if (g && tipA > 0) {
                const swell = .72 + .38 * Math.sin(drawRaw * Math.PI);
                tips[i].setAttribute('transform',
                    `translate(${(g.x + (g.x2 - g.x) * draw).toFixed(1)} ${(g.y + (g.y2 - g.y) * draw).toFixed(1)}) scale(${swell.toFixed(3)})`);
            }
            const bloom = seg(t, .53, .74);
            blooms[i].style.opacity = bloom > 0 && bloom < 1 ? (.8 * (1 - bloom)).toFixed(3) : 0;
            if (bloom > 0 && bloom < 1) blooms[i].setAttribute('r', (3 + easeOut(bloom) * 16).toFixed(1));
            const arrive = easeOut(seg(t, .18, .55));
            const a = arrive * (last ? 1 : 1 - easeOut(seg(t, .88, 1.04)));
            lab.style.opacity = a;
            lab.style.transform = `translateY(${(1 - arrive) * 16 - (last ? 0 : easeOut(seg(t, .88, 1.04)) * 10)}px)`;
            lab.style.visibility = a > .01 ? 'visible' : 'hidden';
        });
    }

    // Phones: stations, not a scrub, and the script never scrolls.
    //
    // Hamza's iPhone log from round 10 settled this. That version let
    // a touch pick a station and then clamped momentum with scrollTo
    // inside the scroll handler. iOS doesn't cancel momentum when a
    // script scrolls, so the compositor pushed past the cap again
    // 12-25ms later, the clamp answered again, and 540 clamps later
    // the entry gesture still hadn't ended, because every clamp made
    // another scroll event and every scroll event reset the silence
    // timer. One touchstart reached the page in 21.6 seconds. He
    // wasn't fighting a stiff section. The script was fighting his
    // phone, and it couldn't win or stop.
    //
    // So native scroll belongs to iOS now, whole. There's no
    // scrollTo or scrollBy call anywhere in this file. No containment, no
    // recentering, no settling, no pullback, and no touch handling
    // at all. The scroll position alone picks the station. Zones sit
    // between midpoints, with 36px of hysteresis on each side of a
    // boundary, so a rest near a line, or a small nudge across it,
    // can't flap the camera between two points. The camera keeps its
    // eased travel, and a rest is still a composed frame, because
    // nothing on screen depends on where inside a zone he stopped.
    //
    // Point-by-point control comes from geometry. Stations sit 96svh
    // apart, about a full screen a point, so a normal swipe (roughly
    // 700px on his 662px viewport, where a step measures about 635px)
    // crosses one boundary and reads as one point. A genuinely hard
    // flick passes two or three, natively and honestly. That's the
    // right trade: skipping a point on a hard flick is a small
    // thing, and trapping him is the failure we already shipped once.
    // CSS scroll-snap didn't earn a place beside the spacing.
    // Mandatory on the root traps the deck outright, which an earlier
    // probe showed, and proximity still hands the root scroller a
    // browser-chosen pull radius around areas inside this track while
    // the deck's stickies, anchors, and the Numbers cover all share
    // that scroller. The spacing and hysteresis already do the job
    // without asking iOS to negotiate.
    //
    // Entry and exit need no cases. Flicking in from the walkthrough
    // or back up from Numbers lands wherever the scroll rests, and
    // the nearest station is simply the one whose zone that is.
    // Leaving is scrolling out. Anchors, reloads, scrollbar drags,
    // and keyboards all take the same path, because position is the
    // only input there is.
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
    // Track proportions, in svh: the whole iceberg sits at the pin
    // itself, eight steps of 96 put the last point at 768, and the
    // station span ends at 816, half a step later, so every zone
    // measures the same 96. The old lead and tail buffers existed to
    // give clamped momentum somewhere to die, and without clamps
    // they'd only be dead scroll: a long lead means the pin holds a
    // still picture while he swipes at it, and a long tail does the
    // same after the last point. Half a step past the last station is
    // enough room for a normal swipe that earned it to rest before
    // Numbers reaches the bottom of the viewport, and a swipe from
    // the whole iceberg upward unpins at once. Then the pinned screen
    // and one more screen that the Numbers band spends covering the
    // still-pinned stage. CSS gives the mobile track 1016svh to match,
    // and the cover screen isn't station territory: the station range
    // ends where Numbers first reaches the bottom, and the pin itself
    // doesn't let go until Numbers reaches the top. That's what makes
    // the cover and the return position-continuous, with no handoff
    // between two stickies in between.
    const stationSpan = () => geom.h - 2 * H;
    const stationOffsets = () => {
        const total = stationSpan();
        return STATIONS.map((_, i) => geom.top + total * (96 * i) / 816);
    };
    const pinnedRange = () => [geom.top, geom.top + stationSpan()];
    // Hysteresis, in pixels on each side of a boundary. Small enough
    // that a deliberate swipe never notices it (a step is 96svh),
    // wide enough that resting on a line, a toolbar shift, or a
    // fingertip nudge can't alternate stations. Walking from the
    // current station instead of snapping to the nearest is what
    // gives the band a direction, and the loops still cross as many
    // boundaries as a hard flick or an anchor jump actually passed.
    const HYSTERESIS = 36;
    function stationFor(y, from = station) {
        const off = stationOffsets();
        let n = clamp(from, 0, STATIONS.length - 1);
        while (n < STATIONS.length - 1 && y > (off[n] + off[n + 1]) / 2 + HYSTERESIS) n++;
        while (n > 0 && y < (off[n - 1] + off[n]) / 2 - HYSTERESIS) n--;
        return n;
    }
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
            // The dot whose card is up is the one speaking: it carries
            // the card's own arrival, so it grows and its ring brightens
            // as the card settles, then everything rests still.
            const act = easeOut(cardA[i]);
            dot.style.setProperty('--ice-dot-act', act.toFixed(3));
            dot.style.transform = `translate3d(${x}px,${y}px,0) scale(${(.4 + a * .6) * (.94 + act * .2)})`;
            dot.style.opacity = a;
            if (pulses[i] !== undefined && now >= pulses[i]) {
                const pulse = clamp((now - pulses[i]) / 700);
                dot.style.boxShadow =
                    `0 0 0 1px rgba(226,207,181,.92), 0 2px 7px rgba(0,0,0,.62), 0 0 0 ${9 + pulse * 18}px rgba(226,207,181,${.18 * (1 - pulse)}), 0 0 16px rgba(226,207,181,.45)`;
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
    // The whole mobile input handler. Read the position, pick the
    // station, done. The frame loop runs the same sync while the
    // section is visible, which covers geometry that shifts under a
    // resting scroll (fonts landing, live data resizing a section
    // above) without waiting for a scroll event that may not come.
    // Both paths are idempotent, and neither writes the scroll.
    function syncStation() {
        if (!mobile || !geom) return;
        if (!stationInit) { initStation(); return; }
        setStation(stationFor(scrollY));
    }
    addEventListener('scroll', syncStation, { passive: true });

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
            // The desktop cover screen, when the deck arrangement is
            // on. CSS owns whether it exists, so the script reads it
            // instead of restating the media conditions and drifting.
            cover: parseFloat(getComputedStyle(section).getPropertyValue('--ice-cover')) || 0,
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
    let visible = false, raf = 0, lastWater = 0, waterT = 0, lastFrameAt = 0, smooth = null, velocity = 0,
        prev = 0, drawn = -1, applied = -1, lastDrawAt = 0, lastSkyAt = 0;
    // The pin is the whole section: if sticky does not hold in this
    // browser, the stage scrolls away and the tall track becomes a
    // blank black stretch with every card offscreen. That is exactly
    // what a December 25th recording showed on production while the
    // same code pinned cleanly in a stock Chromium, so the cause sits
    // in the visitor's browser or an extension rewriting overflow on
    // an ancestor, neither of which this page controls. What it does
    // control is the failure shape. Well inside the track the pin's
    // top must sit at zero; two checks a beat apart proving it has
    // travelled up with the page means sticky is dead here, and the
    // section falls back to its static layout, still picture with
    // every label readable, landing near the card being read. A
    // working pin never trips this: near the track's end, where the
    // pin legitimately releases under Numbers, the check is off.
    let pinBrokenSince = 0, lastPinCheck = 0;
    function fallBackStatic() {
        pinDead = true;
        const progress = clamp((scrollY - geom.top) / Math.max(1, geom.h - H));
        const card = Math.min(labels.length - 1, Math.floor(progress * labels.length));
        section.classList.remove('ice-live');
        section.classList.add('ice-static-fallback');
        head.style.opacity = ''; head.style.transform = ''; head.style.visibility = '';
        cue.style.opacity = ''; cue.style.visibility = '';
        stage.style.clipPath = '';
        art.style.cssText = '';
        canvas.style.webkitMaskImage = ''; canvas.style.maskImage = '';
        labels.forEach(lab => {
            lab.style.opacity = ''; lab.style.transform = ''; lab.style.visibility = '';
            lab.style.top = ''; lab.style.removeProperty('--ice-a');
        });
        const target = labels[card];
        if (target) scrollTo(0, Math.max(0, target.getBoundingClientRect().top + scrollY - 120));
    }
    function pinWatch(now) {
        if (pinDead || !geom || now - lastPinCheck < 200) return pinDead;
        lastPinCheck = now;
        const inside = scrollY > geom.top + 60 && scrollY < geom.top + geom.h - H - 60;
        // Pinch zoom pans the visual viewport inside the layout one,
        // which can push a correctly stuck pin's rect above zero.
        // That is the reader zooming, not sticky dying: stand down.
        const vv = window.visualViewport;
        if (vv && (vv.scale > 1.01 || vv.offsetTop > 1)) { pinBrokenSince = 0; return false; }
        const pinTop = pin.getBoundingClientRect().top;
        if (!inside || pinTop > -40) { pinBrokenSince = 0; return false; }
        // A whole screen above the viewport, well inside the track,
        // needs no dwell time to call: the stage is gone.
        if (pinTop < -H) { fallBackStatic(); return true; }
        if (!pinBrokenSince) { pinBrokenSince = now; return false; }
        if (now - pinBrokenSince < 300) return false;
        fallBackStatic();
        return true;
    }
    function frame(now) {
        raf = 0;
        if (pinDead || !visible || document.hidden || section.hasAttribute('data-covered')) { prev = 0; lastFrameAt = 0; return; }
        if (!geom) cacheGeom();
        if (pinWatch(now)) return;
        updateLip();
        updateCue();
        if (mobile) {
            if (!stationInit) { initStation(); applied = -1; }
            else syncStation();
            const changed = updateMotion(now);
            if (changed || applied === -1) { applied = camP; applyMobile(vnow); }
            // Redraw when the camera moved, plus a slow heartbeat:
            // Safari can evict canvas tiles during a fast scroll, and
            // a blank stage that stays blank is worse than one cheap
            // redraw a second. The shot is deterministic in camP, so
            // the heartbeat repaints identical pixels and a resting
            // station is genuinely still.
            // Water runs on accumulated visible time, capped per frame
            // like the camera clock, so hiding the tab or scrolling away
            // doesn't teleport the current. At rest the canvas redraws
            // at 30fps, the desktop water's own rate. During a travel
            // the camera already owns every frame and the water simply
            // rides the draw it was making anyway.
            const dtS = lastFrameAt ? Math.min(50, now - lastFrameAt) / 1000 : 0;
            waterT += dtS;
            lastFrameAt = now;
            // Rest time with the sky on screen, the shooting star's only
            // currency. The whole iceberg and the pull-back are the two
            // stations that show a sky, travel doesn't count, and the pin
            // has to be essentially landed (a little lead-in is fine, the
            // paths sit low enough to stay visible). Scrolling away
            // pauses the clock where it stands, so returning never
            // triggers a burst and never resets the wait either.
            if (Math.abs(scrollY - shootY) > 1) { shootY = scrollY; shootStillAt = now; }
            shootOn = !travel && now - shootStillAt > 200
                && (station === 0 || station === STATIONS.length - 1)
                && scrollY >= geom.top - 60 && scrollY <= geom.top + geom.h - H + 60;
            if (shootOn) shootT += dtS;
            // A resting phone used to repaint the whole shot at 30fps
            // because the water moves, full screen under a 36px card
            // blur, while desktop has always repainted water only.
            // Now the water keeps its 30fps and the sky answers at
            // 10fps, which its own motion can't tell apart: the
            // twinkle is a 20% brightness sine on 2.6 to 7 second
            // periods, so a 100ms step moves it under 5%. A shooting
            // star is the one fast thing up there, so while a pass is
            // actually in the air the sky rides every water frame.
            // Travel still owns full frames, because the camera
            // genuinely moves everything, and the deep stations gain
            // nothing here: their waterline is off screen, so the
            // water honestly is the whole picture. The win is the
            // opening and the pull-back, which is where a visitor
            // actually rests and reads.
            if (camP !== drawn) {
                drawn = camP; lastDrawAt = lastSkyAt = now; drawShot(camP, waterT, !!travel);
            } else if (now - lastDrawAt > 33) {
                lastDrawAt = now;
                if (travel) { lastSkyAt = now; drawShot(camP, waterT, true); }
                else {
                    drawShot(camP, waterT, false, 'water');
                    const since = shootT - 2.4;
                    const shooting = shootOn && since >= 0 && since % 16 < 1.5;
                    if (shooting || now - lastSkyAt > 100) {
                        lastSkyAt = now; drawShot(camP, waterT, false, 'sky');
                    }
                }
            }
            prev = now;
        } else {
            // The cover screen isn't scrub territory, the same call
            // the phone's stationSpan makes: progress finishes where
            // Numbers reaches the bottom, then the finished picture
            // rests while the band covers the still-pinned stage.
            // Without a cover (a window too short for the deck) this
            // is the old h - H exactly, so pacing never moves.
            const raw = clamp((scrollY - geom.top) / Math.max(1, geom.h - H - geom.cover * H));
            const dt = prev ? Math.min(250, Math.max(0, now - prev)) : 0;
            prev = now;
            skyT += Math.min(50, dt) / 1000; // visible time, the shooting star's clock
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
        // The thesis water rides this same observer: one visibility
        // check owns the canvas loop and the CSS light together.
        head.querySelector('.ice-thesis')?.classList.toggle('ice-thesis-inview', visible);
        // Layout again on arrival, not just geometry: the counter
        // module runs after this script and its numbers arrive over
        // the network, so the first layout measures the cards
        // without them and the clamps can't see the real card heights.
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
    // the height clamps. Desktop only, and only on a real height
    // change, so a resting page costs nothing.
    let labelHeights = labels.map(l => l.offsetHeight);
    const labelWatch = new ResizeObserver(() => {
        if (mobile) return;
        const now = labels.map(l => l.offsetHeight);
        if (now.every((h, i) => Math.abs(h - labelHeights[i]) < 1)) return;
        labelHeights = now;
        layout(); cacheGeom(); applied = -1; wake();
    });
    labels.forEach(l => labelWatch.observe(l));
    addEventListener('load', () => { cacheGeom(); wake(); });
    document.fonts?.ready.then(() => { cacheGeom(); wake(); });
    if (art.complete && art.naturalWidth) layout(); else art.addEventListener('load', () => { layout(); cacheGeom(); drawn = -1; applied = -1; wake(); });
    layout(); cacheGeom(); updateLip();
    // Test hook, same spirit as the deck's measured vars: lets a scroll
    // test read progress without reaching into closures.
    section._ice = { progress: () => mobile ? camP : smooth, layout, shot: () => !!shot, geom: () => geom, draw: drawShot, waterT: () => waterT, shootT: () => shootT, shootOn: () => shootOn, img: () => img,
        station: () => station, skyStars: () => skyStars.length, skyTwinkle: () => skyStars.filter(s => s.tw).length, drawSky, hysteresis: HYSTERESIS, stationFor: (y, from) => geom ? stationFor(y, from) : null, offsets: () => geom ? stationOffsets() : null, travelling: () => !!travel, earned: () => earned, range: () => geom ? pinnedRange() : null };
})();
