// The Numbers. Draw each stem from its cut end, then open the petals at their bases.
(() => {
    const band = document.getElementById('numbers');
    const art = band?.querySelector('.bcs-florals');
    if (!art) return;

    const repeat = (count, draw) => Array.from({length: count}, (_, i) => draw(i)).join('');
    const vein = (d, width = 0.6) => `<path d="${d}" fill="none" stroke-width="${width}"/>`;
    const use = (part, transform) => `<use href="#nb-${part}" transform="${transform}"/>`;
    const ink = '#080a10';

    function seedHead(count, radius, width, seed) {
        let stalks = '', dots = '';
        for (let i = 0; i < count; i++) {
            const [line, x, y] = seed(i);
            stalks += line;
            const arc = `a${radius} ${radius} 0 0 1 `;
            dots += `M${x} ${y}m-${radius} 0${arc}${2*radius} 0${arc}-${2*radius} 0Z`;
        }
        return vein(stalks, width) + `<path fill="currentColor" d="${dots}"/>`;
    }

    // Paint equal-weight veins as one compound path per motif. Each petal
    // keeps its own transform and timing, without a paint per etched line.
    const definitions = `<defs>
        <path id="nb-blade" d="M0 0 C-14 -35 -35 -58 8 -102 C5 -75 44 -41 0 0Z"/>
        <clipPath id="nb-outline" visibility="visible"><use href="#nb-blade"/></clipPath>
        <g id="nb-leaf" stroke-width="1.15">
            <use href="#nb-blade"/>
            <g clip-path="url(#nb-outline)">
            ${vein('M0 0 C6 -41 -12 -44 8 -102', 1.6)}
            ${vein(repeat(16, i => {
                const t = (i + 1) / 18;
                const y = -85 * t;
                const w = 17 * Math.sin(t * Math.PI);
                return `M0 ${y} q${w * .8} -10 ${w} -20 M0 ${y} q${-w * .7} -8 ${-w} -18`;
            }), .7)}
            </g>
        </g>
        <g id="nb-lance" stroke-width="1.2">
            <path d="M0 3 C-10 -12 -38 -48 -19 -80 Q-14 -94 -6 -106 C-5 -89 40 -83 18 -40 Q16 -31 0 3Z"/>
            ${vein('M-3 0 Q-25 -58 -6 -102 Q-8 -86 11 -73 Q24 -52 -1 -6')}
            ${vein(repeat(12, i => `M0 0 Q${(i-6)*6} -50 -6 ${-67-i*3}`), .68)}
        </g>
        <g id="nb-petal" stroke-width="1.25">
            <path d="M0 4 C-10 -20 -48 -31 -42 -68 Q-42 -81 -33 -86 Q-30 -99 -17 -95 Q-9 -104 3 -99 Q18 -107 24 -95 C50 -87 43 -65 34 -50 Q28 -32 0 4Z"/>
            ${vein('M-41 -67 Q-38 -85 -24 -87 Q-16 -96 -4 -93 Q17 -101 26 -89 Q40 -84 39 -70 M-33 -86 Q-28 -81 -26 -64 M22 -96 Q19 -86 24 -79')}
            ${vein(repeat(28, i => {
                const x = (i - 13.5) * 2.45;
                const y = -62 + 15 * Math.sin(i * 13) + 6 * Math.cos(i * 43);
                return `M${x * .08} -3 Q${x * .7} -29 ${x} ${y} M${x} ${-90 + x*x/100} l${-x * .08} ${5 + i*7%15}`;
            }), .66)}
        </g>
        <g id="nb-heart" fill="currentColor">
            ${seedHead(47, 1.25, .9, i => {
                const a = i * 2.4;
                const r = 3 * Math.sqrt(i);
                const x = (r * Math.cos(a)).toFixed(1), y = (r * Math.sin(a)).toFixed(1);
                return [`M0 0 L${x} ${y}`, x, y];
            })}
        </g>
        <g id="nb-sprig" stroke-width="1.25">
            ${vein('M0 0 Q-16 -64 16 -106', 1.6)}
            ${seedHead(9, 3.4, 1, i => {
                const x = (i%2 ? -1 : 1) * (31 - i * 2), y = -9 * i - 9;
                const base = -3 + i * (i - 3) * .24;
                return [`M${base} ${y} q${x} -12 ${x} -32`, base + x, y - 34];
            })}
        </g>
    </defs>`;

    const grow = (content, time, type = 'leaf') =>
        `<g class="nb-${type}" style="--at:${time}ms">${content}</g>`;
    const stem = (path, time, duration, width = 2) =>
        `<path class="nb-stem" style="--at:${time}ms;--span:${duration}ms" d="${path}" pathLength="1" stroke-width="${width}" fill="none"/>`;

    function foliage(points) {
        return points.map(([x, y, angle, size, time, name = 'leaf']) =>
            `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})">
                ${grow(use(name, ''), time)}
            </g>`).join('');
    }

    function bloom(x, y, size, angle, time, pointed = false) {
        // Place the animated group inside the rotation so every petal unfolds outward.
        const ring = (count, radius, turn, delay) => repeat(count, i => {
            const length = radius * (1 + .09 * Math.sin(13 * i + turn));
            const rotation = turn + i * 360 / count + 5 * Math.sin(4 * i);
            return `<g transform="rotate(${rotation}) scale(${radius} ${length})">
                ${grow(use(pointed ? 'lance' : 'petal', ''), time + delay + (i * 71 % 230), 'petal')}
            </g>`;
        });
        const petals = size < .7
            ? ring(7, 1, 0, 0)
            : ring(pointed ? 14 : 9, 1, 0, 0) + ring(pointed ? 11 : 7, .72, 17, 160) + ring(pointed ? 8 : 5, .46, 41, 310);
        return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size} ${size*.86})">
            ${petals}
            ${grow(use('heart', ''), time + 430)}
        </g>`;
    }

    // Foliage rows specify root x/y, angle, scale, then stem arrival in ms.
    const upper = `
        ${stem('M-6 333 C124 321 208 95 385 83 S649 240 868 71', 0, 1900, 3)}
        ${stem('M-6 339 C124 326 210 98 385 83', 0, 920, 1)}
        ${stem('M93 284 Q136 231 82 150 T137 36', 235, 780)}
        ${stem('M263 129 C333 86 353 265 443 202 Q494 163 448 141 Q417 131 419 159 Q423 172 435 163', 635, 1100)}
        ${stem('M388 83 Q508 81 564 21 T684 1', 915, 780)}
        ${stem('M723 144 Q754 77 805 62 T874 16', 1510, 750, 1.4)}
        ${foliage([
            [27,325,30,1.14,85],[68,303,161,1.12,176],[112,235,-61,1.07,394],
            [107,199,18,.84,487,'sprig'],[79,145,-32,.8,643],[89,58,25,.82,899],[137,36,62,.65,1020,'sprig'],
            [148,233,144,1.27,381],[188,192,123,1.33,491,'sprig'],[218,164,-27,1.26,571],
            [272,124,29,1.3,686],[347,174,188,1.04,974],[359,189,137,.93,1031],
            [387,83,-29,.91,940,'sprig'],[415,83,37,1.12,993],[473,91,195,1.06,1107],
            [508,60,-10,.87,1228],[545,39,84,.87,1331],[600,133,122,.91,1365],
            [656,145,29,.96,1475],[751,136,96,1.32,1662],[793,66,-18,.66,1923,'sprig'],
            [824,101,62,1.02,1817],[868,71,37,.62,1910,'sprig']
        ])}
        ${bloom(70,129,.46,-21,690)}
        ${bloom(201,180,1.26,-24,520)}
        ${bloom(394,87,.49,20,960)}
        ${bloom(554,117,.89,15,1250)}
        ${bloom(766,131,.61,-12,1690)}`;

    const lower = `
        ${stem('M635 67 C416 91 537 312 318 360 S152 487 24 449', 330, 1960, 3)}
        ${stem('M630 71 C418 98 539 314 318 360', 330, 1140, 1)}
        ${stem('M516 137 C475 232 272 179 310 288 Q331 326 357 296 Q371 262 344 271', 690, 990)}
        ${stem('M449 256 Q491 369 551 377 T613 511', 1070, 950)}
        ${stem('M326 358 Q219 421 278 536', 1440, 750)}
        ${foliage([
            [563,87,-23,.99,538],[549,95,108,1.13,581],[516,137,-55,1.2,710],
            [475,179,-18,1.32,862,'sprig'],[408,201,-59,1.14,1043],[363,213,-14,.88,1161],
            [454,258,117,1.48,1063],[475,312,96,1.28,1270],[521,366,210,1.32,1478],
            [390,332,-72,1.2,1314],[373,341,164,1.23,1361,'sprig'],[295,365,-25,1.35,1569],
            [230,386,-57,1.21,1742],[258,445,156,1.47,1871],[163,419,208,1.14,1930],
            [131,441,-47,1.29,2028,'sprig'],[97,457,246,.98,2122],[24,449,-62,.68,2300,'sprig']
        ])}
        ${bloom(480,196,1.35,24,890,true)}
        ${bloom(347,218,.51,15,1250)}
        ${bloom(530,371,.58,10,1510,true)}
        ${bloom(319,363,1.05,-26,1490,true)}
        ${bloom(151,427,.66,20,1970)}`;

    const svg = (name, bounds, body) =>
        `<svg class="numbers-bloom-${name}" viewBox="0 0 ${bounds}" fill="${ink}" stroke="currentColor" stroke-linejoin="round" focusable="false">${body}</svg>`;
    art.innerHTML = svg('top', '900 450', definitions + upper) + svg('base', '620 510', lower);

    // Two flowering branches. The attachment points stay fixed to the glass.
    const simGarden = document.querySelector('.sim-garden');
    if (simGarden) {
        const leaf = (x, y, angle, size, at, moving = false) => `
            <g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})">
                <g${moving ? ` class="sim-leaf" style="--delay:${at * 2}ms"` : ''}>${grow(`<path d="M0 0 Q-15 -17 2 -36 Q14 -12 0 0Z"/>
                    ${vein('M0 0 Q-3 -15 2 -34 M-1 -8 L-5 -18 M-1 -13 L4 -23 M0 -19 L-3 -25', .9)}`, at)}</g>
            </g>`;
        const bud = (x, y, angle, at) => `<g transform="translate(${x} ${y}) rotate(${angle})">
            ${grow('<path d="M0 1 C-6 -4 -5 -9 0 -12 Q8 -7 0 1Z M0 0 L0 -8"/>', at)}
        </g>`;
        function blossom(x, y, size, turn, at) {
            const petals = repeat(5, i => `
                <g transform="rotate(${72 * i + turn})">
                    ${grow(`<path d="M0 0 C-6 -6 -17 -15 -10 -24 Q-7 -28 -2 -26 Q0 -25 4 -28 C15 -30 17 -12 0 0Z"/>
                        ${vein('M-1 -3 Q-9 -14 -8 -20 M0 -4 Q-3 -14 -1 -22 M2 -5 Q8 -13 8 -21 M-1 -4 Q-6 -13 -5 -17 M1 -6 Q4 -14 4 -23 M4 -6 Q10 -13 10 -18', .75)}`,
                        at + [0, 110, 55, 140, 85][i], 'petal')}
                </g>`);
            const heart = repeat(8, i => `<g transform="rotate(${45 * i})">
                ${vein('M0 0 L1 -7', .85)}<circle cx="1" cy="-7" r="1.25" fill="currentColor" stroke="none"/>
            </g>`);
            return `<g transform="translate(${x} ${y}) scale(${size})">${petals}${grow(heart, at + 310)}</g>`;
        }

        simGarden.innerHTML = ['left', 'right'].map((side, i) => `
            <svg class="sim-branch ${side}" viewBox="0 0 300 110" fill="${ink}" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">
                <g transform="${i ? '' : 'translate(300 0) scale(-1 1)'}"><g class="sim-shoot">
                ${stem('M0 80 C52 80 56 28 119 39 S222 78 277 40', 0, 1350, 1.65)}
                ${stem('M36 69.5 Q55 50 38 26', 175, 370, 1.2)}
                ${stem('M115 38.4 Q149 39 171 18', 585, 370, 1.2)}
                ${stem('M149 45.6 Q173 72 142 86', 745, 330, 1.2)}
                ${leaf(38,68,-66,.82,200)}
                ${leaf(45,43,12,.82,400,true)}
                ${leaf(62,51,174,.89,360)}
                ${leaf(111,38,35,.94,550)}
                ${leaf(123,40,152,1,615)}
                ${leaf(148,31,-8,.54,780)}
                ${leaf(159,69,87,.74,930)}
                ${leaf(191,56,12,1.1,935,true)}
                ${leaf(223,59,132,.9,1090)}
                ${leaf(244,56,-12,.85,1180)}
                ${leaf(265,47.4,54,.93,1300,true)}
                ${blossom(89,43,1.01,12 + i*17,490)}
                ${blossom(208,60,.68,28 - i*10,1020)}
                ${bud(38,26,-36,530)}
                ${bud(171,18,47,925)}
                ${bud(142,86,-119,1060)}
                </g></g>
            </svg>`).join('');
        animateGarden(simGarden);
    }

    function animateGarden(engraving) {
        const section = engraving.closest('.home-layer');
        const sync = () => engraving.classList.toggle('growing', section.hasAttribute('data-entered'));
        section.addEventListener('deckvisibility', sync);
        sync();
    }

    const replay = band.querySelector('button.numbers-eyebrow');
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    function syncReplay() {
        replay.disabled = !motion.matches;
        replay.title = motion.matches ? 'Replay floral animation' : '';
        replay.setAttribute('aria-label', motion.matches ? 'The Numbers, replay floral animation' : 'The Numbers');
    }
    syncReplay();
    motion.addEventListener('change', syncReplay);
    replay.addEventListener('click', () => {
        art.classList.remove('growing');
        void art.offsetWidth; // Commit the reset before starting a new sequence.
        art.classList.add('growing');
    });

    // Desktop opens on landing. Mobile uses the same art, driven by title visibility.
    const dock = document.querySelector('.journey-dock');
    if (dock) {
        const fan = (count, step, scale, lag, shape = 'petal') => repeat(count, i => {
            const offset = i - (count - 1) / 2;
            const height = scale * (1 - Math.abs(offset) * .06);
            return `<g transform="rotate(${offset * step}) scale(${scale} ${height})">
                ${grow(use(shape, ''), lag + Math.abs(offset) * 42, 'petal')}
            </g>`;
        });
        const spray = `
            ${stem('M0 0 C84 -4 130 -64 219 -26', 60, 520, 1.4)}
            ${stem('M0 0 Q105 70 188 17', 80, 460, 1.25)}
            ${foliage([
                [53,-13,27,.66,120],[83,-24,49,.64,170],[119,-34,68,.54,240,'sprig'],
                [151,-39,62,.57,300],[180,-37,81,.53,360],[200,-32,119,.39,420],
                [54,25,116,.51,180],[101,37,88,.57,250],[147,33,97,.61,330],
                [183,20,65,.53,400]
            ])}`;
        dock.insertAdjacentHTML('afterbegin', `
            <svg class="journey-crest" viewBox="-240 -100 480 200" aria-hidden="true"
                 fill="${ink}" stroke="currentColor" stroke-linejoin="round">
                ${spray}<g transform="scale(-1 1)">${spray}</g>
                ${fan(9, 21, .92, 0, 'lance')}${fan(5, 32, .72, 110)}
                <g transform="rotate(180)">${fan(5, 32, .49, 120)}</g>
            </svg>`);
    }

    const journey = dock?.closest('.signal-journey');
    const title = dock?.querySelector('.signal-journey-eyebrow');
    if (journey && title) {
        const mobileMotion = matchMedia('(max-width: 767px) and (prefers-reduced-motion: no-preference)');
        const deck = journey.closest('.home-deck');
        let frame = 0;
        let open = false;
        dock.classList.add('mobile-bloom-ready');

        function updateBloom() {
            frame = 0;
            if (!mobileMotion.matches || !journey.hasAttribute('data-entered')) {
                open = false;
            } else {
                // The pill's place comes from the deck's cached
                // geometry, the same numbers coverage used this
                // frame. The old code also measured .home-tape here,
                // an element the page hasn't had in a while, so the
                // edge it computed was always just the viewport.
                // That's written plainly now, and the data-entered
                // gate above is what keeps a covered panel closed.
                const cached = title.id === 'signal-journey-title' ? deck?._deckGeometry?.().badge : null;
                const badge = cached || title.getBoundingClientRect();
                const visible = Math.max(0, Math.min(badge.bottom, innerHeight) - Math.max(badge.top, 0));
                open = badge.height > 0 && visible / badge.height >= (open ? .35 : .65);
            }
            dock.classList.toggle('mobile-bloom', open);
        }
        function queueBloom() {
            if (mobileMotion.matches && !frame) frame = requestAnimationFrame(updateBloom);
        }
        journey.addEventListener('deckvisibility', updateBloom);
        mobileMotion.addEventListener('change', updateBloom);
        window.addEventListener('scroll', queueBloom, { passive: true });
        window.addEventListener('resize', queueBloom);
        new ResizeObserver(() => { deck?._deckGeometry?.invalidate(); queueBloom(); }).observe(title);
        updateBloom();
    }

    // Frame the portrait with two flowering branches and two lighter sprays.
    const garden = document.querySelector('.founder-garden');
    if (garden) {
        function branch(side, delay, full, pointed) {
            const leaves = [
                [-28,168,231,.95,130],[-42,122,298,.94,225,'sprig'],
                [-45,77,231,.89,310],[-34,28,316,.93,420],
                [3,-15,338,.85,520],[48,-30,24,.93,630],
                [106,-36,58,.78,760,'sprig'],[148,-35,71,.78,860],
                [176,-34,107,.57,940]
            ];
            if (full) leaves.push([-133,43,301,.85,670],[-149,6,350,.93,810,'sprig']);
            return `<svg class="${side}" viewBox="-240 -140 480 400" fill="${ink}" stroke="currentColor" stroke-linejoin="round" focusable="false">
                ${stem('M16 232 C-64 154 -62 24 1 -14 Q47 -42 177 -34', delay, 1130, 2.4)}
                ${stem('M-42 122 Q-58 63 -106 55 C-178 43 -124 -50 -192 -57', delay+260, 920, 1.65)}
                ${stem('M-28 168 C-143 234 -195 123 -132 115 Q-99 115 -113 142 Q-124 154 -132 139', delay+180, 990, 1.45)}
                ${foliage(leaves.map(([x,y,a,k,t,part]) => [x,y,a,k,t+delay,part]))}
                ${bloom(-106,55,full ? 1.02 : .54, -20, delay+550, pointed)}
                ${bloom(71,-33,full ? .67 : .43, 12, delay+660, !pointed)}
                ${bloom(-192,-57,.32, 10, delay+970)}
            </svg>`;
        }
        garden.innerHTML = branch('flower-left flower-top', 120, true, false)
            + branch('flower-right flower-bottom', 240, true, true)
            + branch('flower-right flower-top', 380, false, true)
            + branch('flower-left flower-bottom', 480, false, false);
    }

    const founder = document.querySelector('.founder-head');
    founder?.insertAdjacentHTML('afterbegin', `
        <svg class="founder-crest" viewBox="-240 -70 480 140" aria-hidden="true"
             fill="${ink}" stroke="currentColor" stroke-linejoin="round">
            ${bloom(-156, 0, .52, -12, 140)}
            ${bloom(156, 0, .52, 12, 280)}
            ${foliage([[-174,0,-67,.62,0],[-175,0,-127,.5,80],[174,0,67,.62,140],[175,0,127,.5,220]])}
        </svg>`);

    if (founder) animateGarden(founder.querySelector('.founder-crest'));

    // Blue masks the engraving. Red and green bend the backdrop toward
    // the surface interior. Limit the depth on large cards to keep the center flat.
    function lensMap(ctx, w, h, rounding, depth = h / 2, steep = false) {
        ctx.canvas.width = w;
        ctx.canvas.height = h;
        const radius = Math.min(depth, h / 2);
        const corner = Math.min(radius, rounding);
        const straight = w / 2 - corner;
        const map = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const offset = x + .5 - w / 2;
                const dx = Math.sign(offset) * Math.max(0, Math.abs(offset) - straight);
                const vertical = y + .5 - h / 2;
                const dy = Math.sign(vertical) * Math.max(0, Math.abs(vertical) - h / 2 + corner);
                // Distance to the rounded rectangle, including its flat interior.
                const side = Math.abs(offset) - straight;
                const edge = Math.abs(vertical) - h / 2 + corner;
                const distance = Math.hypot(dx, dy);
                const inset = corner - distance - Math.min(0, Math.max(side, edge));
                const rim = Math.min(1, Math.max(0, inset / radius));
                // Real glass barely bends across the face and bends hard in
                // the last few pixels. The old sine hump put the strongest
                // bend mid-rim, which is what read soft (design plan 001).
                // Only Chrome's backdrop controls get the steep shoulder.
                // Safari renders the portrait and pill SVG filters itself,
                // and a bend that's still strong at the exact edge tears
                // there, which was the glitchiness.
                const bend = steep ? (1 - rim) ** 2.2 * 108 : Math.sin(Math.PI * rim ** .55) * 100;
                // Blend adjacent face normals across the card's interior.
                // A hard switch between the two creates a diagonal seam.
                const horizontal = Math.max(0, Math.abs(offset) - w / 2 + radius);
                const upright = Math.max(0, Math.abs(vertical) - h / 2 + radius);
                const weight = horizontal / (horizontal + upright || 1);
                const nx = corner === h / 2 ? dx / (distance || 1) : weight * Math.sign(offset);
                const ny = corner === h / 2 ? dy / (distance || 1) : (1 - weight) * Math.sign(vertical);
                const i = (y * w + x) * 4;
                map.data[i] = 128 - nx * bend;
                map.data[i + 1] = 128 - ny * bend;
                map.data[i + 2] = 255 * Math.min(1, inset);
                map.data[i + 3] = 255;
            }
        }
        ctx.putImageData(map, 0, 0);
        return ctx.canvas.toDataURL();
    }

    // Scale shared maps with the surface. Expanding the nav never
    // rasterizes a texture per frame or filters its menu descendants.
    const lens = document.querySelector('#deck-lens');
    const surface = document.createElement('canvas').getContext('2d');
    if (lens && surface) {
        function addLens(id, w, h, radius, depth, scale) {
            const filter = lens.cloneNode(true);
            filter.id = id;
            filter.querySelector('feImage').setAttribute('href', lensMap(surface, w, h, radius, depth, id !== 'portrait-lens'));
            filter.querySelector('feDisplacementMap').setAttribute('scale', scale);
            // Desktop Chrome gets the channel split: red and blue separate
            // by a few percent of the bend at the rim, and the face stays
            // clean because the bend is zero there. Phones keep one pass
            // until somebody measures the frame cost.
            if (innerWidth > 767 && id !== 'portrait-lens') {
                const NS = lens.namespaceURI;
                const mk = (name, attrs) => { const el = document.createElementNS(NS, name);
                    for (const k in attrs) el.setAttribute(k, attrs[k]); filter.append(el); return el; };
                filter.querySelector('feDisplacementMap').remove();
                const chan = (name, s, row) => {
                    mk('feDisplacementMap', {in:'surface', in2:'lensMap', xChannelSelector:'R',
                        yChannelSelector:'G', scale:s, result:name + 'Bent'});
                    const m = [0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0];
                    m[row * 5 + row] = 1;
                    // Filters run premultiplied, so a channel with zero
                    // alpha loses its color entirely. That was the green
                    // glass: only green carried alpha, so only green lived.
                    m[18] = 1;
                    mk('feColorMatrix', {in:name + 'Bent', type:'matrix', values:m.join(' '), result:name});
                };
                chan('red', scale * 1.09, 0); chan('green', scale, 1); chan('blue', scale * .91, 2);
                mk('feComposite', {in:'red', in2:'green', operator:'arithmetic', k1:0, k2:1, k3:1, k4:0, result:'rg'});
                mk('feComposite', {in:'rg', in2:'blue', operator:'arithmetic', k1:0, k2:1, k3:1, k4:0});
            }
            lens.parentNode.append(filter);
            return filter;
        }
        // Bend the portrait edge itself, leaving the face and lettering sharp.
        const portrait = addLens('portrait-lens', 180, 240, 9, 8, 14);
        portrait.querySelector('feGaussianBlur').setAttribute('stdDeviation', '0');
        document.documentElement.classList.add('has-portrait-lens');
        if (!document.querySelector('.home-deck.webkit-glass') && CSS.supports('selector(::-webkit-scrollbar)')) {
            addLens('control-lens', 168, 44, 22, 22, 21);
            addLens('card-lens', 490, 240, 10, 17, 32);
            addLens('pill-lens', 320, 58, 29, 29, 34);
            document.documentElement.classList.add('surface-lenses');
        }
    }

    // Refract the live floral drawing only. Map the pill from CSS pixels into
    // each SVG's coordinates, including the two separate simulator branches.
    function glass(artwork, pill, id) {
        if (!artwork || !pill) return;
        const texture = document.createElement('canvas');
        const ctx = texture.getContext('2d');
        if (!ctx) return;
        const drawing = document.createElementNS(artwork.namespaceURI, 'g');
        for (const child of [...artwork.children]) {
            if (child.localName !== 'defs') drawing.append(child);
        }
        artwork.append(drawing);
        artwork.insertAdjacentHTML('afterbegin', `
            <defs>
                <filter id="${id}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
                    <feImage preserveAspectRatio="none" result="rays"/>
                    <feDisplacementMap in="SourceGraphic" in2="rays" xChannelSelector="R" yChannelSelector="G" result="bent"/>
                    <feGaussianBlur in="bent" result="soft"/>
                    <feColorMatrix in="rays" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="inside"/>
                    <feComposite in="soft" in2="inside" operator="in" result="glass"/>
                    <feComposite in="SourceGraphic" in2="inside" operator="out"/>
                    <feMerge><feMergeNode/><feMergeNode in="glass"/></feMerge>
                </filter>
            </defs>`);
        const filter = artwork.querySelector('filter');
        const rays = filter.querySelector('feImage');
        const view = artwork.viewBox.baseVal;
        // Give leaves that extend beyond the viewBox room to open.
        for (const key of ['x', 'y', 'width', 'height']) {
            filter.setAttribute(key, view[key] + (key === 'x' || key === 'y' ? -160 : 320));
        }
        function fitGlass() {
            const matrix = artwork.getScreenCTM();
            if (!matrix?.a || !artwork.clientWidth) return;
            const box = pill.getBoundingClientRect();
            const unit = 1 / matrix.a;
            const origin = new DOMPoint(box.left, box.top).matrixTransform(matrix.inverse());
            rays.setAttribute('x', origin.x);
            rays.setAttribute('y', origin.y);
            rays.setAttribute('width', box.width * unit);
            rays.setAttribute('height', box.height * unit);
            filter.querySelector('feDisplacementMap').setAttribute('scale', box.height * .56 * unit);
            filter.querySelector('feGaussianBlur').setAttribute('stdDeviation', (pill === stats ? 1 : .4) * unit);

            const w = Math.round(box.width), h = Math.round(box.height);
            if (!w || !h || (rays.hasAttribute('href') && texture.width === w && texture.height === h)) return;
            rays.setAttribute('href', lensMap(ctx, w, h, parseFloat(getComputedStyle(pill).borderTopLeftRadius)));
            drawing.setAttribute('filter', 'url(#' + id + ')');
        }
        const size = new ResizeObserver(fitGlass);
        size.observe(artwork);
        size.observe(pill, {box: 'border-box'});
        // The Numbers slides independently of its engraving on reveal.
        if (pill.classList.contains('ix-reveal')) pill.addEventListener('transitionend', fitGlass);
    }
    glass(dock?.querySelector('.journey-crest'), title, 'journey-lens');
    const stats = band.querySelector('.numbers-row');
    glass(art.querySelector('.numbers-bloom-base'), stats, 'stats-lens');
    glass(art.querySelector('.numbers-bloom-top'), replay, 'numbers-lens');
    for (const side of ['left', 'right']) {
        glass(simGarden?.querySelector('.' + side), document.querySelector('.idx-sim-title'), 'sim-lens-' + side);
    }
    glass(founder?.querySelector('.founder-crest'), founder?.querySelector('.founder-eyebrow'), 'founder-lens');

    animateGarden(art);
})();
