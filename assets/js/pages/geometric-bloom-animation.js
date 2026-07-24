const SVG_NS = 'http://www.w3.org/2000/svg';

const clamp = value => Math.max(0, Math.min(1, value));
const range = (value, start, end) => clamp((value - start) / (end - start));
const lerp = (start, end, progress) => start + (end - start) * progress;

const bloomMarkup = `
    <svg class="geometric-bloom-svg" xmlns="${SVG_NS}" role="presentation"
         preserveAspectRatio="none" focusable="false">
        <defs>
            <mask id="geometricBloomTrajectoryMask" maskUnits="userSpaceOnUse"
                  x="-200" y="-200" width="5000" height="1200">
                <path class="gb-draw-mask" data-gb-trajectory-mask pathLength="1"/>
            </mask>
            <mask id="geometricBloomContentMask" maskUnits="userSpaceOnUse"
                  x="-200" y="-200" width="5000" height="1200">
                <rect x="-200" y="-200" width="5000" height="1200" fill="#fff"/>
                <g data-gb-safe-zones></g>
            </mask>
        </defs>

        <g data-gb-artwork>
        <g id="originSeed" class="gb-origin-seed">
            <path class="gb-stroke gb-origin-arc" data-gb-origin-arc pathLength="1"
                  d="M -42 6 A 43 43 0 0 1 26 -34"/>
            <path class="gb-stroke gb-origin-arc gb-origin-arc-outer" data-gb-origin-arc pathLength="1"
                  d="M -61 19 A 64 64 0 1 1 42 43"/>
            <path class="gb-stroke gb-origin-tick" data-gb-origin-arc pathLength="1"
                  d="M -68 0 H -51 M 0 -68 V -51 M 51 0 H 68"/>
        </g>

        <g id="trajectory" class="gb-trajectory"
           mask="url(#geometricBloomTrajectoryMask)">
            <path class="gb-trajectory-path" data-gb-trajectory-path pathLength="1"/>
        </g>

        <g id="constructionRings" class="gb-construction-rings">
            <circle class="gb-stroke" r="78"/>
            <circle class="gb-stroke" r="116"/>
            <circle class="gb-stroke gb-mobile-detail" r="148"/>
            <path class="gb-stroke gb-construction-axis" d="M -164 0 H 164 M 0 -164 V 164"/>
        </g>

        <g id="bloomPetals" class="gb-bloom-petals">
            <path class="gb-petal" data-gb-petal data-final-rotation="0"
                  d="M 0 0 C -28 -38 -33 -91 0 -132 C 33 -91 28 -38 0 0 Z"/>
            <path class="gb-petal" data-gb-petal data-final-rotation="90"
                  d="M 0 0 C -28 -38 -33 -91 0 -132 C 33 -91 28 -38 0 0 Z"/>
            <path class="gb-petal" data-gb-petal data-final-rotation="180"
                  d="M 0 0 C -28 -38 -33 -91 0 -132 C 33 -91 28 -38 0 0 Z"/>
            <path class="gb-petal" data-gb-petal data-final-rotation="270"
                  d="M 0 0 C -28 -38 -33 -91 0 -132 C 33 -91 28 -38 0 0 Z"/>
        </g>

        <g id="orbitLines" class="gb-orbit-lines">
            <path class="gb-stroke gb-orbit-path" data-gb-orbit pathLength="1"
                  d="M -150 12 A 151 151 0 0 1 94 -119"/>
            <path class="gb-stroke gb-orbit-path" data-gb-orbit pathLength="1"
                  d="M -106 109 A 152 152 0 0 0 151 -15"/>
            <path class="gb-stroke gb-orbit-path gb-mobile-detail" data-gb-orbit pathLength="1"
                  d="M -68 -154 A 169 169 0 0 1 163 45"/>
            <path class="gb-stroke gb-orbit-path gb-mobile-detail" data-gb-orbit pathLength="1"
                  d="M -166 -35 A 171 171 0 0 0 59 160"/>
            <path class="gb-stroke gb-connector" data-gb-orbit pathLength="1"
                  d="M -205 76 H -176 L -151 47"/>
            <path class="gb-stroke gb-connector gb-mobile-detail" data-gb-orbit pathLength="1"
                  d="M -55 -198 L -42 -174 L -18 -155"/>
            <path class="gb-stroke gb-connector gb-mobile-detail" data-gb-orbit pathLength="1"
                  d="M 145 -112 L 174 -142 H 212"/>
            <path class="gb-stroke gb-connector gb-mobile-detail" data-gb-orbit pathLength="1"
                  d="M 158 65 L 190 85 V 111"/>
        </g>

        <g id="dataNodes" class="gb-data-nodes">
            <g class="gb-origin-data">
                <circle class="gb-node-glow" data-gb-origin-core r="11"/>
                <circle class="gb-node" data-gb-origin-core r="3.2"/>
                <circle class="gb-node" data-gb-node data-start="0.18" data-end="0.23"
                        data-final-opacity="0.32" cx="-40" cy="-26" r="2"/>
                <circle class="gb-node" data-gb-node data-start="0.21" data-end="0.26"
                        data-final-opacity="0.38" cx="27" cy="-33" r="2.4"/>
                <circle class="gb-node" data-gb-node data-start="0.24" data-end="0.29"
                        data-final-opacity="0.28" cx="45" cy="20" r="1.8"/>
                <circle class="gb-node" data-gb-node data-start="0.27" data-end="0.32"
                        data-final-opacity="0.34" cx="-18" cy="55" r="2.2"/>
            </g>
            <g class="gb-trajectory-nodes">
                <circle class="gb-node" data-gb-node data-start="0.36" data-end="0.40"
                        data-final-opacity="0.34" data-gb-trajectory-node="0" r="2.3"/>
                <circle class="gb-node" data-gb-node data-start="0.42" data-end="0.46"
                        data-final-opacity="0.38" data-gb-trajectory-node="1" r="2.5"/>
                <circle class="gb-node" data-gb-node data-start="0.48" data-end="0.52"
                        data-final-opacity="0.32" data-gb-trajectory-node="2" r="2.2"/>
            </g>
            <g class="gb-bloom-data">
                <circle class="gb-node-glow" data-gb-center-glow r="14"/>
                <circle class="gb-node gb-node-center" data-gb-center r="3.4"/>
                <circle class="gb-node" data-gb-node data-start="0.63" data-end="0.68"
                        data-final-opacity="0.42" cx="-137" cy="30" r="2.3"/>
                <circle class="gb-node" data-gb-node data-start="0.68" data-end="0.73"
                        data-final-opacity="0.38" cx="-71" cy="-121" r="2.2"/>
                <circle class="gb-node" data-gb-node data-start="0.72" data-end="0.77"
                        data-final-opacity="0.4" cx="52" cy="-137" r="2.4"/>
                <circle class="gb-node" data-gb-node data-start="0.76" data-end="0.81"
                        data-final-opacity="0.36" cx="139" cy="-44" r="2.1"/>
                <circle class="gb-node gb-mobile-detail" data-gb-node data-start="0.83" data-end="0.9"
                        data-final-opacity="0.45" cx="118" cy="93" r="2.5"/>
                <circle class="gb-node gb-mobile-detail" data-gb-node data-start="0.88" data-end="0.95"
                        data-final-opacity="0.4" cx="-44" cy="153" r="2.2"/>
            </g>
        </g>

        <g id="textureLines" class="gb-texture-lines">
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 0 -9 C -13 -39 -13 -78 0 -112"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M -7 -13 C -21 -43 -20 -74 -5 -104"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 7 -13 C 21 -43 20 -74 5 -104"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 9 0 C 39 -13 78 -13 112 0"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 13 -7 C 43 -21 74 -20 104 -5"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 13 7 C 43 21 74 20 104 5"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 0 9 C 13 39 13 78 0 112"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M 7 13 C 21 43 20 74 5 104"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M -7 13 C -21 43 -20 74 -5 104"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M -9 0 C -39 13 -78 13 -112 0"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M -13 7 C -43 21 -74 20 -104 5"/>
            <path class="gb-stroke gb-texture" data-gb-texture pathLength="1"
                  d="M -13 -7 C -43 -21 -74 -20 -104 -5"/>
            <circle class="gb-stroke gb-texture gb-mobile-detail" data-gb-texture
                    pathLength="1" r="25"/>
            <circle class="gb-stroke gb-texture gb-mobile-detail" data-gb-texture
                    pathLength="1" r="48"/>
        </g>
        </g>
    </svg>
`;

export class GeometricBloomAnimation {
    constructor(root) {
        this.root = root;
        this.section = root.closest('.numbers-section');
        this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.frame = 0;
        this.bounds = { start: 0, end: 1 };
        this.onScroll = this.requestRender.bind(this);
        this.onResize = this.measure.bind(this);
        this.onMotionChange = this.handleMotionChange.bind(this);

        root.innerHTML = bloomMarkup;
        this.svg = root.querySelector('.geometric-bloom-svg');
        this.artwork = root.querySelector('[data-gb-artwork]');
        this.originSeed = root.querySelector('#originSeed');
        this.originData = root.querySelector('.gb-origin-data');
        this.rings = root.querySelector('#constructionRings');
        this.trajectory = root.querySelector('[data-gb-trajectory-path]');
        this.trajectoryMask = root.querySelector('[data-gb-trajectory-mask]');
        this.trajectoryNodes = [...root.querySelectorAll('[data-gb-trajectory-node]')];
        this.bloomGroups = [
            root.querySelector('#constructionRings'),
            root.querySelector('#bloomPetals'),
            root.querySelector('#orbitLines'),
            root.querySelector('.gb-bloom-data'),
            root.querySelector('#textureLines')
        ];
        this.originArcs = [...root.querySelectorAll('[data-gb-origin-arc]')];
        this.petals = [...root.querySelectorAll('[data-gb-petal]')];
        this.orbits = [...root.querySelectorAll('[data-gb-orbit]')];
        this.textures = [...root.querySelectorAll('[data-gb-texture]')];
        this.nodes = [...root.querySelectorAll('[data-gb-node]')];
        this.originCore = [...root.querySelectorAll('[data-gb-origin-core]')];
        this.center = root.querySelector('[data-gb-center]');
        this.centerGlow = root.querySelector('[data-gb-center-glow]');
        this.safeZones = root.querySelector('[data-gb-safe-zones]');

        this.prepareDrawPaths();
        this.bind();
        this.measure();
        if (document.fonts?.ready) {
            document.fonts.ready.then(() => this.measure());
        }
    }

    prepareDrawPaths() {
        [...this.originArcs, ...this.orbits, ...this.textures].forEach(path => {
            path.style.strokeDasharray = '1';
            path.style.strokeDashoffset = '1';
        });
        this.trajectoryMask.style.strokeDasharray = '1';
        this.trajectoryMask.style.strokeDashoffset = '1';
    }

    bind() {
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
        this.measure();
    }

    measure() {
        if (!this.section || !this.svg) return;

        const sectionRect = this.section.getBoundingClientRect();
        const sectionTop = sectionRect.top + window.scrollY;
        const viewportHeight = Math.max(window.innerHeight, 1);
        const sectionHeight = Math.max(this.section.offsetHeight, 1);
        const viewHeight = 700;
        const viewWidth = Math.max(520, (this.section.clientWidth / sectionHeight) * viewHeight);
        const cssUnit = sectionHeight / viewHeight;
        const isMobile = this.section.clientWidth <= 600;
        const isTablet = !isMobile && this.section.clientWidth <= 1024;

        this.bounds.start = sectionTop - viewportHeight * 0.82;
        this.bounds.end = sectionTop + sectionHeight - viewportHeight * 0.16;
        if (this.bounds.end <= this.bounds.start) {
            this.bounds.end = this.bounds.start + viewportHeight;
        }

        this.svg.setAttribute('viewBox', `0 0 ${viewWidth.toFixed(2)} ${viewHeight}`);

        const originScale = isMobile ? 0.58 : isTablet ? 0.68 : 0.82;
        const originX = isMobile ? 28 : Math.max(52, viewWidth * 0.05);
        const originY = isMobile ? 92 : 108;
        const targetMobileDiameter = Math.max(180, Math.min(230, this.section.clientWidth * 0.54));
        const bloomScale = isMobile
            ? targetMobileDiameter / Math.max(300 * cssUnit, 1)
            : isTablet ? 0.8 : 1;
        const bloomX = isMobile ? viewWidth - 42 : isTablet ? viewWidth - 74 : viewWidth - 112;
        const bloomY = isMobile ? 633 : isTablet ? 594 : 575;

        const originTransform = `translate(${originX} ${originY}) scale(${originScale})`;
        this.originSeed.setAttribute('transform', originTransform);
        this.originData.setAttribute('transform', originTransform);

        const bloomTransform = `translate(${bloomX} ${bloomY}) scale(${bloomScale.toFixed(4)})`;
        this.bloomGroups.forEach(group => group.setAttribute('transform', bloomTransform));
        if (isMobile) {
            this.artwork.setAttribute('mask', 'url(#geometricBloomContentMask)');
        } else {
            this.artwork.removeAttribute('mask');
        }
        this.updateSafeZones({ isMobile, sectionRect, viewWidth, viewHeight });

        const trajectoryD = [
            `M ${originX.toFixed(1)} ${(originY + 48 * originScale).toFixed(1)}`,
            `C ${(originX + 2).toFixed(1)} 330 ${(viewWidth * 0.08).toFixed(1)} 626 ${(viewWidth * 0.34).toFixed(1)} 646`,
            `C ${(viewWidth * 0.58).toFixed(1)} 664 ${(viewWidth * 0.74).toFixed(1)} 654 ${(bloomX - 132 * bloomScale).toFixed(1)} ${(bloomY + 22 * bloomScale).toFixed(1)}`
        ].join(' ');
        this.trajectory.setAttribute('d', trajectoryD);
        this.trajectoryMask.setAttribute('d', trajectoryD);

        const nodePoints = [
            [viewWidth * 0.18, 615],
            [viewWidth * 0.43, 650],
            [viewWidth * 0.68, 648]
        ];
        this.trajectoryNodes.forEach((node, index) => {
            const point = nodePoints[index];
            node.setAttribute('cx', point[0].toFixed(1));
            node.setAttribute('cy', point[1].toFixed(1));
        });

        this.requestRender();
    }

    updateSafeZones({ isMobile, sectionRect, viewWidth, viewHeight }) {
        if (!isMobile) {
            this.safeZones.replaceChildren();
            return;
        }

        const scaleX = viewWidth / sectionRect.width;
        const scaleY = viewHeight / sectionRect.height;
        const padding = 9;
        const selectors = [
            '.numbers-inner .nh-value',
            '.numbers-inner .nh-label',
            '.numbers-inner .numbers-row',
            '.numbers-inner .numbers-trust'
        ];

        const zones = selectors.map(selector => {
            const rect = this.section.querySelector(selector)?.getBoundingClientRect();
            if (!rect) return '';
            const x = (rect.left - sectionRect.left - padding) * scaleX;
            const y = (rect.top - sectionRect.top - padding) * scaleY;
            const width = (rect.width + padding * 2) * scaleX;
            const height = (rect.height + padding * 2) * scaleY;
            return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" ` +
                `width="${width.toFixed(2)}" height="${height.toFixed(2)}" fill="#000"/>`;
        }).join('');

        this.safeZones.innerHTML = zones;
    }

    requestRender() {
        if (this.frame || this.motionQuery.matches) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            const progress = clamp((window.scrollY - this.bounds.start) /
                (this.bounds.end - this.bounds.start));
            this.render(progress);
        });
    }

    render(progress) {
        const seedIn = range(progress, 0, 0.15);
        const originDraw = range(progress, 0.15, 0.35);
        const trajectoryDraw = range(progress, 0.18, 0.55);
        const constructionIn = range(progress, 0.35, 0.55);
        const orbitIn = range(progress, 0.55, 0.88);
        const textureIn = range(progress, 0.8, 1);

        this.originCore.forEach((node, index) => {
            node.style.opacity = (seedIn * (index === 0 ? 0.22 : 0.35)).toFixed(3);
        });
        this.originArcs.forEach((path, index) => {
            const local = range(originDraw, index * 0.12, 0.72 + index * 0.1);
            path.style.opacity = (local * (index === 1 ? 0.28 : 0.4)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        this.trajectory.style.opacity = (trajectoryDraw * 0.48).toFixed(3);
        this.trajectoryMask.style.strokeDashoffset = (1 - trajectoryDraw).toFixed(4);

        this.rings.style.opacity = (constructionIn * 0.14).toFixed(3);
        this.center.style.opacity = (constructionIn * 0.34).toFixed(3);
        this.centerGlow.style.opacity = (constructionIn * 0.2).toFixed(3);

        this.petals.forEach((petal, index) => {
            const start = 0.55 + index * 0.035;
            const end = 0.72 + index * 0.035;
            const local = range(progress, start, end);
            const finalRotation = Number(petal.dataset.finalRotation);
            const rotationOffset = index % 2 === 0 ? -13 : 13;
            petal.style.opacity = (local * 0.45).toFixed(3);
            petal.style.transform =
                `rotate(${lerp(finalRotation + rotationOffset, finalRotation, local).toFixed(2)}deg) ` +
                `scale(${lerp(0.7, 1, local).toFixed(3)})`;
        });

        this.orbits.forEach((path, index) => {
            const local = range(orbitIn, index * 0.055, 0.72 + index * 0.04);
            path.style.opacity = (local * (index < 4 ? 0.24 : 0.42)).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        this.textures.forEach((path, index) => {
            const local = range(textureIn, index * 0.025, 0.68 + index * 0.018);
            path.style.opacity = (local * 0.3).toFixed(3);
            path.style.strokeDashoffset = (1 - local).toFixed(4);
        });

        this.nodes.forEach(node => {
            const start = Number(node.dataset.start);
            const end = Number(node.dataset.end);
            const finalOpacity = Number(node.dataset.finalOpacity);
            const local = range(progress, start, end);
            const finishLift = range(progress, 0.88, 1);
            const selectedLift = finalOpacity >= 0.4 ? finishLift * 0.05 : 0;
            node.style.opacity = Math.min(0.45, local * finalOpacity + selectedLift).toFixed(3);
        });

        this.root.dataset.progress = progress.toFixed(3);
    }
}

export function mountGeometricBloomAnimation() {
    const root = document.querySelector('[data-geometric-bloom]');
    if (!root || root.dataset.mounted === 'true') return null;
    root.dataset.mounted = 'true';
    return new GeometricBloomAnimation(root);
}
