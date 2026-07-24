const SVG_NS = 'http://www.w3.org/2000/svg';

const clamp = value => Math.max(0, Math.min(1, value));
const range = (value, start, end) => clamp((value - start) / (end - start));
const lerp = (start, end, progress) => start + (end - start) * progress;
const easeOutCubic = progress => 1 - Math.pow(1 - progress, 3);

const seedMarkup = `
    <svg class="geometric-artwork-svg" xmlns="${SVG_NS}" role="presentation"
         viewBox="-90 -90 180 180" focusable="false">
        <g id="originSeed" class="gb-origin-seed">
            <g class="gb-origin-petals">
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="-10"
                      d="M 0 0 C -11 -14 -12 -31 0 -44 C 12 -31 11 -14 0 0 Z"/>
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="110"
                      d="M 0 0 C -11 -14 -12 -31 0 -44 C 12 -31 11 -14 0 0 Z"/>
                <path class="gb-origin-petal" data-gb-origin-petal data-final-rotation="230"
                      d="M 0 0 C -11 -14 -12 -31 0 -44 C 12 -31 11 -14 0 0 Z"/>
            </g>
            <path class="gb-stroke gb-origin-arc" data-gb-origin-arc pathLength="1"
                  d="M -52 19 C -59 -19 -28 -58 14 -57 C 41 -56 59 -41 66 -18"/>
            <path class="gb-stroke gb-origin-vein" data-gb-origin-arc pathLength="1"
                  d="M 0 -8 C -3 -18 -2 -28 0 -38"/>
            <circle class="gb-origin-halo" data-gb-origin-halo r="10"/>
            <circle class="gb-origin-core" data-gb-origin-core r="3.2"/>
        </g>
    </svg>
`;

const bloomMarkup = `
    <svg class="geometric-artwork-svg" xmlns="${SVG_NS}" role="presentation"
         viewBox="-220 -220 440 440" focusable="false">
        <g data-gb-bloom-artwork>
            <g id="constructionRings" class="gb-construction-rings">
                <circle class="gb-stroke" data-gb-ring pathLength="1" r="76"/>
                <circle class="gb-stroke" data-gb-ring pathLength="1" r="116"/>
                <circle class="gb-stroke gb-ring-outer" data-gb-ring pathLength="1" r="162"/>
                <path class="gb-stroke gb-construction-axis" data-gb-ring pathLength="1"
                      d="M -178 0 H 178 M 0 -178 V 178"/>
                <path class="gb-stroke gb-ring-ticks" data-gb-ring pathLength="1"
                      d="M -188 0 H -171 M 188 0 H 171 M 0 -188 V -171 M 0 188 V 171"/>
            </g>

            <g id="bloomPetals" class="gb-bloom-petals">
                <g class="gb-petal-motion">
                    <path class="gb-petal" data-gb-petal data-final-rotation="0"
                          d="M 0 0 C -31 -40 -36 -98 0 -139 C 36 -98 31 -40 0 0 Z"/>
                    <path class="gb-petal" data-gb-petal data-final-rotation="90"
                          d="M 0 0 C -31 -40 -36 -98 0 -139 C 36 -98 31 -40 0 0 Z"/>
                    <path class="gb-petal" data-gb-petal data-final-rotation="180"
                          d="M 0 0 C -31 -40 -36 -98 0 -139 C 36 -98 31 -40 0 0 Z"/>
                    <path class="gb-petal" data-gb-petal data-final-rotation="270"
                          d="M 0 0 C -31 -40 -36 -98 0 -139 C 36 -98 31 -40 0 0 Z"/>
                </g>
            </g>

            <g id="orbitLines" class="gb-orbit-lines">
                <g class="gb-orbit-motion">
                    <path class="gb-stroke gb-orbit-path" data-gb-orbit pathLength="1"
                          d="M -161 12 A 162 162 0 0 1 101 -128"/>
                    <path class="gb-stroke gb-orbit-path" data-gb-orbit pathLength="1"
                          d="M -114 117 A 164 164 0 0 0 163 -16"/>
                    <path class="gb-stroke gb-orbit-path" data-gb-orbit pathLength="1"
                          d="M -73 -166 A 181 181 0 0 1 175 49"/>
                    <path class="gb-stroke gb-orbit-path" data-gb-orbit pathLength="1"
                          d="M -178 -38 A 183 183 0 0 0 63 172"/>
                    <path class="gb-stroke gb-connector" data-gb-orbit pathLength="1"
                          d="M -205 82 H -181 L -157 54"/>
                    <path class="gb-stroke gb-connector" data-gb-orbit pathLength="1"
                          d="M -59 -207 L -45 -181 L -19 -163"/>
                    <path class="gb-stroke gb-connector" data-gb-orbit pathLength="1"
                          d="M 153 -119 L 181 -148 H 211"/>
                    <path class="gb-stroke gb-connector" data-gb-orbit pathLength="1"
                          d="M 168 69 L 198 88 V 118"/>
                </g>
            </g>

            <g id="dataNodes" class="gb-data-nodes">
                <circle class="gb-center-halo" data-gb-center-halo r="18"/>
                <circle class="gb-center-ring" data-gb-center-ring r="8"/>
                <circle class="gb-center-core" data-gb-center-core r="3.8"/>
            </g>

            <g id="textureLines" class="gb-texture-lines">
                <g class="gb-texture-motion">
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 0 -10 C -14 -42 -14 -84 0 -119"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M -8 -14 C -23 -46 -22 -79 -6 -111"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 8 -14 C 23 -46 22 -79 6 -111"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 10 0 C 42 -14 84 -14 119 0"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 14 -8 C 46 -23 79 -22 111 -6"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 14 8 C 46 23 79 22 111 6"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 0 10 C 14 42 14 84 0 119"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M 8 14 C 23 46 22 79 6 111"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M -8 14 C -23 46 -22 79 -6 111"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M -10 0 C -42 14 -84 14 -119 0"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M -14 8 C -46 23 -79 22 -111 6"/>
                    <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                          d="M -14 -8 C -46 -23 -79 -22 -111 -6"/>
                    <circle class="gb-stroke gb-texture gb-texture-ring" data-gb-texture
                            pathLength="1" r="28"/>
                    <circle class="gb-stroke gb-texture gb-texture-ring" data-gb-texture
                            pathLength="1" r="51"/>
                </g>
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
        this.originHalo = seedRoot.querySelector('[data-gb-origin-halo]');
        this.originCore = seedRoot.querySelector('[data-gb-origin-core]');
        this.rings = [...bloomRoot.querySelectorAll('[data-gb-ring]')];
        this.petals = [...bloomRoot.querySelectorAll('[data-gb-petal]')];
        this.orbits = [...bloomRoot.querySelectorAll('[data-gb-orbit]')];
        this.textures = [...bloomRoot.querySelectorAll('[data-gb-texture]')];
        this.centerHalo = bloomRoot.querySelector('[data-gb-center-halo]');
        this.centerRing = bloomRoot.querySelector('[data-gb-center-ring]');
        this.centerCore = bloomRoot.querySelector('[data-gb-center-core]');

        this.prepareDrawPaths();
        this.bind();
        this.requestRender();
    }

    prepareDrawPaths() {
        [...this.originArcs, ...this.rings, ...this.orbits, ...this.textures].forEach(path => {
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
        // The bloom sits at the numbers/simulator boundary and only enters the
        // viewport during the ribbon's second half. Remap its assembly so the
        // construction is visible, while preserving exact ribbon completion.
        const bloomProgress = range(progress, 0.5, 1);
        const constructionIn = easeOutCubic(range(bloomProgress, 0, 0.36));
        const orbitIn = range(bloomProgress, 0.42, 0.93);
        const textureIn = range(bloomProgress, 0.68, 1);

        this.originCore.style.opacity = (seedIn * 0.52).toFixed(3);
        this.originHalo.style.opacity = (seedIn * 0.28).toFixed(3);
        this.originArcs.forEach((path, index) => {
            const local = range(seedDraw, index * 0.1, 0.76 + index * 0.08);
            path.style.opacity = (local * (index === 1 ? 0.46 : 0.55)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });
        this.originPetals.forEach((petal, index) => {
            const local = easeOutCubic(range(progress, 0.12 + index * 0.035, 0.34 + index * 0.035));
            const finalRotation = Number(petal.dataset.finalRotation);
            petal.style.opacity = (local * 0.5).toFixed(3);
            petal.style.transform =
                `rotate(${lerp(finalRotation - 22, finalRotation, local).toFixed(2)}deg) ` +
                `scale(${lerp(0.58, 1, local).toFixed(3)})`;
        });

        this.rings.forEach((path, index) => {
            const local = range(constructionIn, index * 0.06, 0.72 + index * 0.04);
            path.style.opacity = (local * (index < 3 ? 0.42 : 0.34)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
            path.style.transform = `rotate(${lerp(-34 + index * 8, 0, local).toFixed(2)}deg) ` +
                `scale(${lerp(0.68, 1, easeOutCubic(local)).toFixed(3)})`;
        });

        this.petals.forEach((petal, index) => {
            const start = 0.16 + index * 0.075;
            const end = 0.58 + index * 0.075;
            const local = easeOutCubic(range(bloomProgress, start, end));
            const finalRotation = Number(petal.dataset.finalRotation);
            const offset = index % 2 === 0 ? -52 : 52;
            petal.style.opacity = (local * 0.58).toFixed(3);
            petal.style.transform =
                `rotate(${lerp(finalRotation + offset, finalRotation, local).toFixed(2)}deg) ` +
                `scale(${lerp(0.42, 1, local).toFixed(3)})`;
        });

        this.orbits.forEach((path, index) => {
            const local = range(orbitIn, index * 0.045, 0.68 + index * 0.035);
            path.style.opacity = (local * (index < 4 ? 0.38 : 0.52)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        this.textures.forEach((path, index) => {
            const local = range(textureIn, index * 0.022, 0.68 + index * 0.018);
            path.style.opacity = (local * 0.44).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        const centerIn = easeOutCubic(range(bloomProgress, 0.04, 0.34));
        this.centerHalo.style.opacity = (centerIn * 0.34).toFixed(3);
        this.centerRing.style.opacity = (centerIn * 0.56).toFixed(3);
        this.centerCore.style.opacity = (centerIn * 0.72).toFixed(3);
        this.centerRing.style.transform = `scale(${lerp(0.55, 1, centerIn).toFixed(3)})`;
        this.centerCore.style.transform = `scale(${lerp(0.65, 1, centerIn).toFixed(3)})`;

        const orbitRotation = lerp(-38, 0, easeOutCubic(orbitIn));
        const textureRotation = lerp(28, 0, easeOutCubic(textureIn));
        this.bloomRoot.style.setProperty('--gb-orbit-rotation', `${orbitRotation.toFixed(2)}deg`);
        this.bloomRoot.style.setProperty('--gb-texture-rotation', `${textureRotation.toFixed(2)}deg`);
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
