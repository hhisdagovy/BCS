const SVG_NS = 'http://www.w3.org/2000/svg';

const clamp = value => Math.max(0, Math.min(1, value));
const range = (value, start, end) => clamp((value - start) / (end - start));
const lerp = (start, end, progress) => start + (end - start) * progress;
const easeOutCubic = progress => 1 - Math.pow(1 - progress, 3);

const petalMarkup = (layer, path, rotations, scales) => rotations.map((rotation, index) => `
    <path class="gb-botanical-petal gb-${layer}-petal" data-gb-petal
          data-gb-layer="${layer}" data-gb-petal-index="${index}"
          data-final-rotation="${rotation}" data-final-scale="${scales[index] || 1}"
          d="${path}"/>
`).join('');

const outerPetalsMarkup = petalMarkup(
    'outer',
    'M 0 15 C -47 14 -86 -9 -98 -50 C -112 -95 -80 -133 -26 -151 C 20 -148 67 -124 83 -84 C 100 -39 58 7 0 15 Z',
    [-14, 31, 78, 121, 165, 211, 256, 308],
    [1, 0.92, 1.04, 0.95, 1.02, 0.93, 1.05, 0.97]
);

const middlePetalsMarkup = petalMarkup(
    'middle',
    'M 0 12 C -38 12 -68 -7 -77 -41 C -88 -77 -62 -109 -20 -125 C 18 -121 53 -101 66 -68 C 79 -33 44 7 0 12 Z',
    [5, 56, 108, 159, 211, 264, 317],
    [1, 0.92, 1.04, 0.95, 1.02, 0.94, 1.01]
);

const innerPetalsMarkup = petalMarkup(
    'inner',
    'M 0 8 C -28 9 -48 -5 -54 -29 C -61 -57 -42 -81 -13 -94 C 16 -91 42 -74 47 -49 C 54 -23 31 4 0 8 Z',
    [-8, 53, 114, 174, 235, 298],
    [1, 0.92, 1.05, 0.95, 1.02, 0.94]
);

const veinMarkup = Array.from({ length: 10 }, (_, index) => {
    const rotation = index * 36 + (index % 2 ? 7 : -4);
    const length = index % 3 === 0 ? 139 : 116;
    return `
        <path class="gb-botanical-vein" data-gb-vein pathLength="1"
              style="transform: rotate(${rotation}deg)"
              d="M 0 0 C -7 -34 2 -82 5 -${length}"/>
    `;
}).join('');

const stamenMarkup = Array.from({ length: 12 }, (_, index) => {
    const angle = (-105 + index * 19) * Math.PI / 180;
    const radius = index % 2 ? 38 : 31;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    const cx = Math.cos(angle - 0.22) * radius * 0.55;
    const cy = Math.sin(angle - 0.22) * radius * 0.55;
    return `
        <path class="gb-botanical-stamen" data-gb-stamen pathLength="1"
              d="M 0 0 Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}"/>
        <circle class="gb-stamen-tip" data-gb-stamen-tip
                cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2"/>
    `;
}).join('');

const seedMarkup = `
    <svg class="geometric-artwork-svg" xmlns="${SVG_NS}" role="presentation"
         viewBox="-120 -120 240 240" focusable="false">
        <g id="originSeed" class="gb-origin-seed">
            <path class="gb-origin-stem" data-gb-origin-arc pathLength="1"
                  d="M -91 101 C -75 67 -50 35 -17 11 C 4 -4 20 -22 25 -54"/>
            <path class="gb-origin-leaf" data-gb-origin-leaf
                  d="M -50 50 C -84 43 -98 15 -88 -15 C -54 -11 -32 10 -33 38 Z"/>
            <path class="gb-origin-leaf" data-gb-origin-leaf
                  d="M -13 12 C 10 1 35 9 47 34 C 19 43 -4 33 -15 16 Z"/>
            <g class="gb-origin-petals">
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="-10"
                      d="M 24 -51 C 5 -60 -3 -83 8 -103 C 33 -94 43 -72 28 -51 Z"/>
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="55"
                      d="M 24 -51 C 5 -60 -3 -83 8 -103 C 33 -94 43 -72 28 -51 Z"/>
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="120"
                      d="M 24 -51 C 5 -60 -3 -83 8 -103 C 33 -94 43 -72 28 -51 Z"/>
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="185"
                      d="M 24 -51 C 5 -60 -3 -83 8 -103 C 33 -94 43 -72 28 -51 Z"/>
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="250"
                      d="M 24 -51 C 5 -60 -3 -83 8 -103 C 33 -94 43 -72 28 -51 Z"/>
            </g>
            <path class="gb-origin-vein" data-gb-origin-arc pathLength="1"
                  d="M 24 -51 C 20 -67 20 -82 18 -96"/>
            <circle class="gb-origin-halo" data-gb-origin-halo cx="24" cy="-51" r="13"/>
            <circle class="gb-origin-core" data-gb-origin-core cx="24" cy="-51" r="3.4"/>
        </g>
    </svg>
`;

const bloomMarkup = `
    <svg class="geometric-artwork-svg" xmlns="${SVG_NS}" role="presentation"
         viewBox="-210 -210 420 420" focusable="false">
        <g data-gb-bloom-artwork class="gb-botanical-motion">
            <g id="botanicalStems" class="gb-botanical-stems">
                <path class="gb-botanical-stem" data-gb-stem pathLength="1"
                      d="M -235 183 C -174 175 -124 139 -82 79 C -48 31 -22 15 0 0"/>
                <path class="gb-botanical-stem" data-gb-stem pathLength="1"
                      d="M 75 91 C 139 57 166 6 177 -57 C 185 -104 205 -138 236 -162"/>
                <path class="gb-botanical-stem gb-stem-fine" data-gb-stem pathLength="1"
                      d="M 166 -8 C 196 -3 217 16 230 47 C 242 75 238 102 218 118"/>
            </g>

            <g id="botanicalLeaves" class="gb-botanical-leaves">
                <path class="gb-botanical-leaf" data-gb-leaf
                      d="M -151 145 C -194 124 -211 87 -196 53 C -151 62 -126 93 -129 131 Z"/>
                <path class="gb-botanical-leaf" data-gb-leaf
                      d="M -103 104 C -126 66 -112 31 -76 14 C -52 50 -58 83 -88 108 Z"/>
                <path class="gb-botanical-leaf" data-gb-leaf
                      d="M 143 43 C 106 21 102 -17 126 -48 C 164 -29 178 7 159 37 Z"/>
                <path class="gb-botanical-leaf" data-gb-leaf
                      d="M 177 -61 C 143 -88 145 -127 175 -154 C 210 -129 215 -91 193 -63 Z"/>
                <path class="gb-botanical-leaf" data-gb-leaf
                      d="M 211 47 C 180 67 177 101 198 128 C 232 111 244 80 228 52 Z"/>
            </g>

            <g id="botanicalBud" class="gb-botanical-bud">
                <path class="gb-bud-petal" data-gb-bud-petal
                      d="M 198 -157 C 176 -177 177 -207 201 -226 C 225 -204 229 -177 211 -156 Z"/>
                <path class="gb-bud-petal" data-gb-bud-petal
                      d="M 200 -157 C 174 -159 158 -178 161 -203 C 187 -202 204 -184 207 -159 Z"/>
                <path class="gb-bud-petal" data-gb-bud-petal
                      d="M 207 -158 C 229 -166 242 -187 235 -208 C 214 -202 202 -182 202 -161 Z"/>
                <path class="gb-bud-sepal" data-gb-bud-petal
                      d="M 191 -153 C 198 -139 214 -135 225 -148 C 214 -158 203 -162 191 -153 Z"/>
            </g>

            <g id="bloomPetals" class="gb-bloom-petals">
                <g class="gb-petal-layer gb-outer-petals">${outerPetalsMarkup}</g>
                <g class="gb-petal-layer gb-middle-petals">${middlePetalsMarkup}</g>
                <g class="gb-petal-layer gb-inner-petals">${innerPetalsMarkup}</g>
            </g>

            <g id="petalVeins" class="gb-petal-veins">${veinMarkup}</g>
            <g id="petalContours" class="gb-petal-contours">
                <path class="gb-petal-contour" data-gb-contour pathLength="1"
                      d="M -74 -29 C -55 -69 -14 -84 25 -63 C 58 -46 70 -11 50 19"/>
                <path class="gb-petal-contour" data-gb-contour pathLength="1"
                      d="M 50 19 C 23 7 -8 13 -31 37 C -49 57 -39 83 -15 94"/>
                <path class="gb-petal-contour" data-gb-contour pathLength="1"
                      d="M -15 94 C 1 59 35 40 70 51 C 96 60 104 85 89 105"/>
                <path class="gb-petal-contour" data-gb-contour pathLength="1"
                      d="M -35 -2 C -66 8 -83 40 -70 68 C -58 91 -30 98 -7 86"/>
                <path class="gb-petal-contour" data-gb-contour pathLength="1"
                      d="M -25 -26 C -6 -47 29 -39 35 -14 C 42 12 15 30 -8 21 C -23 16 -27 0 -18 -10 C -8 -20 8 -17 10 -6"/>
                <path class="gb-petal-contour" data-gb-contour pathLength="1"
                      d="M -2 -79 C -17 -55 -10 -31 12 -22 C 31 -15 50 -27 56 -44"/>
            </g>

            <g id="flowerCenter" class="gb-flower-center">
                <circle class="gb-center-halo" data-gb-center-halo r="36"/>
                <g class="gb-stamens">${stamenMarkup}</g>
                <circle class="gb-center-ring" data-gb-center-ring r="14"/>
                <circle class="gb-center-core" data-gb-center-core r="4.2"/>
            </g>
        </g>
    </svg>
`;

export class GeometricBloomAnimation {
    constructor({ seedRoot, bloomRoot }) {
        this.seedRoot = seedRoot;
        this.bloomRoot = bloomRoot;
        this.numbersSection = seedRoot.closest('.numbers-section');
        this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.ribbonProgress = null;
        this.frame = 0;
        this.onRibbonProgress = this.handleRibbonProgress.bind(this);
        this.onScroll = this.requestRender.bind(this);
        this.onResize = this.handleResize.bind(this);
        this.onMotionChange = this.handleMotionChange.bind(this);

        seedRoot.innerHTML = seedMarkup;
        bloomRoot.innerHTML = bloomMarkup;

        this.originSeed = seedRoot.querySelector('#originSeed');
        this.originArcs = [...seedRoot.querySelectorAll('[data-gb-origin-arc]')];
        this.originPetals = [...seedRoot.querySelectorAll('[data-gb-origin-petal]')];
        this.originLeaves = [...seedRoot.querySelectorAll('[data-gb-origin-leaf]')];
        this.originHalo = seedRoot.querySelector('[data-gb-origin-halo]');
        this.originCore = seedRoot.querySelector('[data-gb-origin-core]');
        this.stems = [...bloomRoot.querySelectorAll('[data-gb-stem]')];
        this.leaves = [...bloomRoot.querySelectorAll('[data-gb-leaf]')];
        this.budPetals = [...bloomRoot.querySelectorAll('[data-gb-bud-petal]')];
        this.petals = [...bloomRoot.querySelectorAll('[data-gb-petal]')];
        this.veins = [...bloomRoot.querySelectorAll('[data-gb-vein]')];
        this.contours = [...bloomRoot.querySelectorAll('[data-gb-contour]')];
        this.stamens = [...bloomRoot.querySelectorAll('[data-gb-stamen]')];
        this.stamenTips = [...bloomRoot.querySelectorAll('[data-gb-stamen-tip]')];
        this.centerHalo = bloomRoot.querySelector('[data-gb-center-halo]');
        this.centerRing = bloomRoot.querySelector('[data-gb-center-ring]');
        this.centerCore = bloomRoot.querySelector('[data-gb-center-core]');

        this.prepareDrawPaths();
        this.bind();
        this.requestRender();
    }

    prepareDrawPaths() {
        [...this.originArcs, ...this.stems, ...this.veins, ...this.contours, ...this.stamens].forEach(path => {
            path.style.strokeDasharray = '1';
            path.style.strokeDashoffset = '1';
        });
    }

    bind() {
        document.addEventListener('bcs:ribbon-progress', this.onRibbonProgress);
        if (this.motionQuery.addEventListener) {
            this.motionQuery.addEventListener('change', this.onMotionChange);
        } else {
            this.motionQuery.addListener(this.onMotionChange);
        }
        this.handleMotionChange();
    }

    handleMotionChange() {
        window.removeEventListener('scroll', this.onScroll);
        window.removeEventListener('resize', this.onResize);

        if (this.motionQuery.matches) {
            this.render(1);
            return;
        }

        window.addEventListener('scroll', this.onScroll, { passive: true });
        window.addEventListener('resize', this.onResize, { passive: true });
        this.requestRender();
    }

    handleRibbonProgress(event) {
        this.ribbonProgress = clamp(Number(event.detail?.progress) || 0);
        if (this.motionQuery.matches || window.innerWidth < 900) return;
        if (this.frame) {
            cancelAnimationFrame(this.frame);
            this.frame = 0;
        }
        this.render(this.ribbonProgress);
    }

    handleResize() {
        this.ribbonProgress = null;
        this.requestRender();
    }

    fallbackProgress() {
        if (!this.numbersSection) return 0;
        const rect = this.numbersSection.getBoundingClientRect();
        const viewportHeight = Math.max(window.innerHeight, 1);
        const start = viewportHeight * 0.9;
        const end = -rect.height * 0.12;
        return clamp((start - rect.top) / (start - end));
    }

    requestRender() {
        if (this.frame || this.motionQuery.matches) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            const hasRibbon = window.innerWidth >= 900 && this.ribbonProgress != null;
            this.render(hasRibbon ? this.ribbonProgress : this.fallbackProgress());
        });
    }

    render(progress) {
        const seedIn = easeOutCubic(range(progress, 0, 0.16));
        const seedDraw = range(progress, 0.05, 0.34);
        const bloomProgress = range(progress, 0.42, 1);

        this.originCore.style.opacity = (seedIn * 0.52).toFixed(3);
        this.originHalo.style.opacity = (seedIn * 0.28).toFixed(3);
        this.originArcs.forEach((path, index) => {
            const local = range(seedDraw, index * 0.1, 0.76 + index * 0.08);
            path.style.opacity = (local * (index === 1 ? 0.46 : 0.55)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });
        this.originPetals.forEach((petal, index) => {
            const local = easeOutCubic(range(progress, 0.11 + index * 0.026, 0.34 + index * 0.026));
            const finalRotation = Number(petal.dataset.finalRotation);
            petal.style.opacity = (local * 0.54).toFixed(3);
            petal.style.transform =
                `rotate(${lerp(finalRotation - 18, finalRotation, local).toFixed(2)}deg) ` +
                `scale(${lerp(0.62, 1, local).toFixed(3)})`;
        });
        this.originLeaves.forEach((leaf, index) => {
            const local = easeOutCubic(range(progress, 0.08 + index * 0.05, 0.28 + index * 0.05));
            leaf.style.opacity = (local * 0.42).toFixed(3);
            leaf.style.transform = `scale(${lerp(0.58, 1, local).toFixed(3)})`;
        });

        this.stems.forEach((path, index) => {
            const local = range(bloomProgress, index * 0.06, 0.3 + index * 0.06);
            path.style.opacity = (local * (index === 2 ? 0.34 : 0.48)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        this.leaves.forEach((leaf, index) => {
            const local = easeOutCubic(range(bloomProgress, 0.08 + index * 0.035, 0.42 + index * 0.035));
            leaf.style.opacity = (local * 0.46).toFixed(3);
            leaf.style.transform =
                `rotate(${lerp(index % 2 ? 9 : -9, 0, local).toFixed(2)}deg) ` +
                `scale(${lerp(0.48, 1, local).toFixed(3)})`;
        });
        this.budPetals.forEach((petal, index) => {
            const local = easeOutCubic(range(bloomProgress, 0.22 + index * 0.035, 0.55 + index * 0.035));
            petal.style.opacity = (local * (index === 3 ? 0.4 : 0.52)).toFixed(3);
            petal.style.transform = `scale(${lerp(0.56, 1, local).toFixed(3)})`;
        });

        this.petals.forEach((petal, index) => {
            const layer = petal.dataset.gbLayer;
            const layerIndex = Number(petal.dataset.gbPetalIndex);
            const timing = layer === 'outer'
                ? { start: 0.16, end: 0.61, stagger: 0.018, opacity: 0.5, scale: 0.28, rotation: 48 }
                : layer === 'middle'
                    ? { start: 0.38, end: 0.79, stagger: 0.022, opacity: 0.56, scale: 0.34, rotation: 40 }
                    : { start: 0.62, end: 0.97, stagger: 0.024, opacity: 0.64, scale: 0.42, rotation: 32 };
            const start = timing.start + layerIndex * timing.stagger;
            const end = timing.end + layerIndex * timing.stagger;
            const local = easeOutCubic(range(bloomProgress, start, end));
            const finalRotation = Number(petal.dataset.finalRotation);
            const finalScale = Number(petal.dataset.finalScale);
            const offset = index % 2 === 0 ? -timing.rotation : timing.rotation;
            petal.style.opacity = (local * timing.opacity).toFixed(3);
            petal.style.transform =
                `rotate(${lerp(finalRotation + offset, finalRotation, local).toFixed(2)}deg) ` +
                `scale(${(finalScale * lerp(timing.scale, 1, local)).toFixed(3)})`;
        });

        this.veins.forEach((path, index) => {
            const local = range(bloomProgress, 0.55 + index * 0.012, 0.9 + index * 0.006);
            path.style.opacity = (local * 0.42).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });
        this.contours.forEach((path, index) => {
            const local = range(bloomProgress, 0.67 + index * 0.025, 0.97 + index * 0.004);
            path.style.opacity = (local * 0.58).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        this.stamens.forEach((path, index) => {
            const local = range(bloomProgress, 0.76 + index * 0.012, 0.98 + index * 0.002);
            path.style.opacity = (local * 0.62).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });
        this.stamenTips.forEach((tip, index) => {
            const local = easeOutCubic(range(bloomProgress, 0.83 + index * 0.009, 0.99));
            tip.style.opacity = (local * 0.68).toFixed(3);
            tip.style.transform = `scale(${lerp(0.35, 1, local).toFixed(3)})`;
        });

        const centerIn = easeOutCubic(range(bloomProgress, 0.88, 1));
        this.centerHalo.style.opacity = (centerIn * 0.3).toFixed(3);
        this.centerRing.style.opacity = (centerIn * 0.68).toFixed(3);
        this.centerCore.style.opacity = (centerIn * 0.82).toFixed(3);
        this.centerRing.style.transform = `scale(${lerp(0.35, 1, centerIn).toFixed(3)})`;
        this.centerCore.style.transform = `scale(${lerp(0.45, 1, centerIn).toFixed(3)})`;

        this.bloomRoot.classList.toggle('is-complete', progress >= 0.999);
        this.seedRoot.classList.toggle('is-complete', progress >= 0.999);
        this.seedRoot.dataset.progress = progress.toFixed(3);
        this.bloomRoot.dataset.progress = progress.toFixed(3);
        this.bloomRoot.dataset.assemblyProgress = bloomProgress.toFixed(3);
    }
}

export function mountGeometricBloomAnimation() {
    const seedRoot = document.querySelector('[data-geometric-seed]');
    const bloomRoot = document.querySelector('[data-geometric-bloom]');
    if (!seedRoot || !bloomRoot || seedRoot.dataset.mounted === 'true') return null;
    seedRoot.dataset.mounted = 'true';
    bloomRoot.dataset.mounted = 'true';
    return new GeometricBloomAnimation({ seedRoot, bloomRoot });
}
