// Keep page-specific notes outside the generated footer fallback until it is replaced.
const performanceNotes = document.querySelector('.performance-notes');
if (performanceNotes) document.querySelector('.bcs-footer .ff-inner')?.prepend(performanceNotes);

// Follow dashboard-deck's native sticky layers and small post-scroll settle.
// The footer remains in normal flow so the page releases without a spacer.
(() => {
    const deck = document.querySelector('.home-deck');
    if (!deck) return;
    const enabled = matchMedia('(min-height:560px) and (prefers-reduced-motion:no-preference)');
    const compact = matchMedia('(max-width:767px)');
    const openingActions = deck.querySelector('.opening-actions');
    function clipOpeningActions() {
        if (!openingActions) return;
        if (!compact.matches) {
            openingActions.style.removeProperty('clip-path');
            return;
        }
        const view = deckGeometry();
        const actions = view.actions;
        if (!actions) return;
        const overlap = view.navBottom !== null ? Math.max(0, view.navBottom - actions.top) : 0;
        const clip = overlap ? `inset(${Math.min(actions.height, overlap)}px 0 0)` : '';
        if (openingActions.style.clipPath !== clip) openingActions.style.clipPath = clip;
    }
    const layers = [...deck.children].filter(el => el.matches(
        '.opening, .signal-journey, .iceberg-section, .numbers-sim-band, .idx-sim-section, .home-pricing, .founder-section, .bcs-footer'
    ));
    const anchors = layers.map(layer => {
        const anchor = document.createElement('div');
        anchor.className = 'home-anchor';
        anchor.setAttribute('aria-hidden', 'true');
        layer.before(anchor);
        layer.classList.add('home-layer');
        return anchor;
    });
    // Cached deck geometry, measured in measureDeck below and dropped
    // whenever something can actually move it. Null means the next
    // reader measures fresh.
    let deckGeom = null, deckMeasures = 0;
    // Share one displacement texture across the deck. Only resize rasterizes it.
    const lips = layers.slice(1).map(layer => {
        const lip = document.createElement('span');
        lip.className = 'deck-lip';
        lip.setAttribute('aria-hidden', 'true');
        layer.append(lip);
        return lip;
    });
    // WebKit can parse an SVG backdrop URL without applying its displacement.
    const webkit = lips.length && (navigator.vendor === 'Apple Computer, Inc.' ||
        CSS.supports('-webkit-touch-callout', 'none') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)'));
    const lens = document.querySelector('#deck-lens');
    if (webkit) deck.classList.add('webkit-glass');
    // The taller lip already includes the 50% increase in ray travel.
    let depth = 0, strip;
    if (lens && lips.length) {
        const backdrop = !webkit && CSS.supports('selector(::-webkit-scrollbar)') &&
            CSS.supports('backdrop-filter', 'blur(1px)');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: !!webkit });
        const resizeLens = () => {
            const { offsetWidth: w, offsetHeight: h } = lips[0];
            depth = h;
            // Safari gets real frosted glass, Chrome keeps the liquid bend.
            // Hamza's call December 17th: the hand-painted lens kept missing
            // whatever it hadn't been taught, and real backdrop blur can't.
            if (webkit) return updateCoverage();
            if (!w || !h || !ctx || !backdrop) return;
            // Returning from reduced motion can reveal the same dimensions.
            if (w === canvas.width && h === canvas.height) return updateCoverage();
            canvas.width = w;
            canvas.height = h;
            const map = ctx.createImageData(w, h);
            // Trace a ray through a convex cross-section. Red and green hold
            // signed sample offsets, with half a strip of travel in each direction.
            const half = h / 2;
            lens.querySelector('feDisplacementMap').setAttribute('scale', h);
            for (let y = 0; y < h; y++) {
                const v = 1 - (y + .5) / half;
                const arc = Math.sqrt(1 - v * v);
                const incidence = Math.asin(v);
                const refracted = Math.asin(v / 1.48);
                // The curved face thins at the rim. Fade the offset there
                // so a line crosses the leading edge without a hard jump.
                const bend = Math.tan(incidence - refracted) * (1.42 * arc);
                const bulge = arc ** 3;
                for (let x = 0; x < w; x++) {
                    const i = 4 * (y * w + x);
                    const side = 1 - 2 * (x + .5) / w;
                    // Follow the quarter circle at each end. Perspective bows
                    // vertical strokes through the middle instead of shearing them.
                    const end = Math.max(0, h - Math.min(x + .5, w - x - .5));
                    const angle = end ? Math.atan2(end, h - y - .5) : 0;
                    const dx = side * (.5 * bulge + Math.sin(angle) * Math.abs(bend));
                    map.data[i] = 128 + 127 * dx;
                    map.data[i + 1] = 128 + 127 * (bend * Math.cos(angle) + .24 * bulge * side * side);
                    map.data[i + 3] = 255;
                }
            }
            {
                ctx.putImageData(map, 0, 0);
                lens.querySelector('feImage').setAttribute('href', canvas.toDataURL());
                deck.classList.add('has-lens');
            }
            updateCoverage();
        };
        new ResizeObserver(resizeLens).observe(lips[0]);
    }
    // Never filter a sticky panel. Keep both the sample and output lip-sized.
    function createStrip(buffer, map) {
        const { width, height } = map;
        const glass = document.createElement('canvas');
        glass.width = width;
        glass.height = height;
        const output = glass.getContext('2d');
        if (!output) return;
        const frame = output.createImageData(width, height);
        const pixels = new Uint32Array(frame.data.buffer);
        const lookup = new Uint32Array(pixels.length);
        for (let i = 0; i < lookup.length; i++) {
            const x = i % width + Math.round((map.data[4 * i] / 255 - .5) * height);
            // Start at the actual edge so small labels never skip the first rows.
            const row = Math.floor(i / width);
            const travel = Math.min(height, row * 4);
            const y = row + Math.round((map.data[4 * i + 1] / 255 - .5) * travel);
            lookup[i] = Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x));
        }

        // The charts and the recorded phone are inline SVGs. Keep the previous
        // decoded frame while the next one loads, even during fast scrolling.
        let graphic, decoded, pending, refreshed, timer, dirty, lastScroll = 0;
        const observer = new MutationObserver(() => {
            dirty = true;
            if (!timer && !pending) timer = setTimeout(refresh, 120);
        });
        function drawGraphic(svg, box) {
            if (graphic !== svg) {
                graphic = svg;
                decoded = pending = null;
                refreshed = 0;
                dirty = true;
                observer.disconnect();
                observer.observe(svg, { attributes: true, childList: true, subtree: true, characterData: true });
            }
            const moving = decoded && svg.id === 'journey-phone' && performance.now() - lastScroll < 100;
            if (!moving && dirty && !pending && (!refreshed || performance.now() - refreshed >= 120)) {
                dirty = false;
                refreshed = performance.now();
                const copy = svg.cloneNode(true);
                // The clone travels without page CSS, so anything the page
                // hides would reappear in the lens alone. The chart caption
                // is display:none on phones and was showing up only in the
                // distortion, which is exactly how Hamza spotted this.
                const sources = svg.querySelectorAll('*');
                copy.querySelectorAll('*').forEach((node, i) => {
                    if (getComputedStyle(sources[i]).display === 'none') node.remove();
                });
                copy.setAttribute('width', Math.round(box.width));
                copy.setAttribute('height', Math.round(box.height));
                if (svg.id === 'journey-phone') {
                    for (const screen of copy.querySelectorAll('g[style]')) {
                        if (screen.style.display === 'none') screen.remove();
                    }
                }
                if (svg.id === 'simChart') {
                    // The simulator inherits its line and grid styles from the page.
                    const originals = svg.querySelectorAll('path, line, text, circle');
                    copy.querySelectorAll('path, line, text, circle').forEach((node, i) => {
                        const style = getComputedStyle(originals[i]);
                        for (const prop of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-size']) {
                            node.setAttribute(prop, style.getPropertyValue(prop));
                        }
                    });
                }
                const image = pending = new Image();
                image.onload = () => {
                    if (pending !== image) return;
                    // Rasterize once per update, never on every scroll frame.
                    const bitmap = document.createElement('canvas');
                    bitmap.width = image.naturalWidth;
                    bitmap.height = image.naturalHeight;
                    bitmap.getContext('2d').drawImage(image, 0, 0);
                    decoded = bitmap;
                    pending = null;
                    requestAnimationFrame(refresh);
                };
                image.onerror = () => { if (pending === image) pending = null; };
                image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
            }
            if (dirty && !timer && !pending) timer = setTimeout(refresh, 120);
            if (decoded) buffer.drawImage(decoded, box.left, box.top, box.width, box.height);
        }
        const range = document.createRange();
        function drawText(node, top) {
            range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            if (!rect.width || rect.bottom < top || rect.top > top + height) return;
            const style = getComputedStyle(node.parentElement);
            if (style.visibility !== 'visible') return;
            buffer.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
            buffer.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
            buffer.fillStyle = style.backgroundClip === 'text' ? '#e2cfb5' : style.color;
            buffer.textBaseline = 'middle';
            const paint = (str, box) => {
                const label = style.textTransform === 'uppercase' ? str.toUpperCase() : str;
                buffer.fillText(label, box.left, box.top + box.height / 2, box.width);
            };
            // Canvas uses proportional digits even when the page sets tabular numbers.
            if (style.fontVariantNumeric.includes('tabular-nums') && parseFloat(style.fontSize) > 50) {
                for (let i = 0; i < node.length; i++) {
                    range.setStart(node, i);
                    range.setEnd(node, i + 1);
                    const cell = range.getBoundingClientRect();
                    const offset = (cell.width - buffer.measureText(node.data[i]).width) / 2;
                    buffer.fillText(node.data[i], cell.left + offset, cell.top + cell.height / 2);
                }
                return;
            }
            if (range.getClientRects().length === 1) return paint(node.data.trim(), rect);
            for (const word of node.data.matchAll(/\S+/g)) {
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                paint(word[0], range.getBoundingClientRect());
            }
        }
        // Cache each engraving separately. Several can cross a lip at once.
        const artwork = new WeakMap();
        // The Numbers snapshots contain the final petal geometry. Sample
        // only after the live animation completes, including on replay.
        const florals = deck.querySelector('.bcs-florals');
        const blooming = new WeakSet();
        const syncBloom = () => {
            for (const svg of florals.children) {
                const animations = svg.getAnimations({subtree: true});
                if (!animations.length) continue;
                blooming.add(svg);
                Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
                    if (svg.getAnimations({subtree: true}).length) return;
                    blooming.delete(svg);
                    requestAnimationFrame(refresh);
                });
            }
        };
        const bloomObserver = new MutationObserver(() => {
            syncBloom();
            requestAnimationFrame(refresh);
        });
        if (florals) {
            bloomObserver.observe(florals, {attributes: true, attributeFilter: ['class']});
            syncBloom();
        }
        function drawFlowers(layer, top) {
            for (const svg of layer.querySelectorAll('.bcs-florals.growing svg, .journey-crest, .sim-garden.growing svg, .founder-crest.growing, .founder-garden.open svg')) {
                if (blooming.has(svg)) continue;
                const m = svg.getScreenCTM();
                if (!m?.a || !svg.clientWidth) continue;
                const v = svg.viewBox.baseVal;
                const y = m.f + v.y * m.d;
                const bottom = y + v.height * m.d;
                if (Math.min(y, bottom) > top + height + 96 || Math.max(y, bottom) < top - 96) continue;
                const style = getComputedStyle(svg);
                if (style.visibility !== 'visible') continue;
                if (svg.matches('.journey-crest') && !svg.closest('.mobile-bloom, .plane-landed') && !compact.matches) continue;
                let image = artwork.get(svg);
                if (!image) {
                    const copy = svg.cloneNode(true);
                    copy.setAttribute('color', style.color);
                    copy.setAttribute('width', v.width);
                    copy.setAttribute('height', v.height);
                    // The lip supplies its own displacement. Keep the shared
                    // petal paths, without embedding another lens texture.
                    copy.querySelector('filter')?.parentNode.remove();
                    copy.querySelector('g[filter]')?.removeAttribute('filter');
                    const defs = document.getElementById('nb-blade')?.parentNode;
                    if (defs && !copy.querySelector('#nb-blade')) copy.prepend(defs.cloneNode(true));
                    image = new Image();
                    artwork.set(svg, image);
                    image.onload = () => {
                        const raster = document.createElement('canvas');
                        raster.width = v.width;
                        raster.height = v.height;
                        raster.getContext('2d').drawImage(image, 0, 0);
                        artwork.set(svg, raster);
                        requestAnimationFrame(refresh);
                    };
                    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
                }
                if (image instanceof HTMLImageElement) continue;
                buffer.save();
                buffer.globalAlpha *= Number(style.opacity) * (svg.closest('.founder-garden') ? .34 : 1);
                buffer.transform(m.a, m.b, m.c, m.d, m.e, m.f);
                buffer.drawImage(image, v.x, v.y, v.width, v.height);
                buffer.restore();
            }
        }
        function drawSurfaces(layer, top) {
            const selector = '.founder-card, .founder-action, .glass-pill, .glass-action, .opening-switch, #simSliderVal, .receipt, .r-rule, .r-barcode, .r-stamp, .sim-slider .track, .sim-slider .fill, .sim-slider .handle, select, .chart-tip';
            for (const el of layer.querySelectorAll(selector)) {
                const box = el.getBoundingClientRect();
                if (!box.width || box.bottom <= top || box.top >= top + height) continue;
                const style = getComputedStyle(el);
                if (style.visibility !== 'visible' || style.opacity === '0') continue;
                const { left, top: y, width: w, height: h } = box;
                buffer.save();
                buffer.beginPath();
                buffer.fillStyle = style.backgroundColor;
                if (el.matches('.receipt')) {
                    const tooth = parseFloat(style.getPropertyValue('--tooth'));
                    for (const side of [1, -1]) {
                        const edge = side === 1 ? y : y + h;
                        for (let x = 0; x < w; x += tooth) {
                            const start = left + (side === 1 ? x : w - x);
                            buffer.lineTo(start, edge + side * tooth / 2);
                            buffer.lineTo(start + side * tooth / 2, edge);
                        }
                    }
                    buffer.closePath();
                } else {
                    buffer.roundRect(left, y, w, h, parseFloat(style.borderTopLeftRadius) || 0);
                }
                if (el.matches('.founder-action.primary, .sim-slider .fill')) buffer.fillStyle = '#d3bf9d';
                // Glass controls get their look from gradients, inset shadows
                // and backdrop blur, none of which a canvas fill inherits.
                // Paint the glass by hand: a lit body, a bright rim, and the
                // highlight that runs along the top edge.
                const glass = el.matches('.glass-pill, .glass-action, .opening-switch, #simSliderVal, .founder-action:not(.primary)');
                if (glass) {
                    const body = buffer.createLinearGradient(left, y, left, y + h);
                    body.addColorStop(0, 'rgba(88,104,132,.85)');
                    body.addColorStop(.25, 'rgba(38,48,66,.85)');
                    body.addColorStop(1, 'rgba(16,22,34,.9)');
                    buffer.fillStyle = body;
                }
                buffer.fill();
                if (glass) {
                    buffer.strokeStyle = 'rgba(213,229,250,.65)';
                    buffer.lineWidth = 1;
                    buffer.stroke();
                    buffer.save();
                    buffer.clip();
                    const sheen = buffer.createLinearGradient(left, y, left, y + Math.min(h, 14));
                    sheen.addColorStop(0, 'rgba(255,246,230,.55)');
                    sheen.addColorStop(1, 'rgba(255,246,230,0)');
                    buffer.fillStyle = sheen;
                    buffer.fillRect(left, y, w, Math.min(h, 14));
                    buffer.restore();
                } else if (parseFloat(style.borderTopWidth)) {
                    buffer.strokeStyle = style.borderTopColor;
                    buffer.stroke();
                }
                if (el.id === 'simSliderVal') {
                    // The account size lives in an input, so the text pass
                    // never sees it.
                    const input = el.querySelector('input');
                    const inputStyle = getComputedStyle(input);
                    buffer.font = inputStyle.fontWeight + ' ' + inputStyle.fontSize + ' ' + inputStyle.fontFamily;
                    buffer.fillStyle = inputStyle.color;
                    buffer.textBaseline = 'middle';
                    buffer.textAlign = 'center';
                    buffer.fillText(input.value, left + w / 2 - 10, y + h / 2);
                    buffer.textAlign = 'left';
                    buffer.strokeStyle = inputStyle.color;
                    buffer.lineWidth = 1.2;
                    buffer.save();
                    buffer.translate(left + w - 24, y + h / 2 - 6);
                    buffer.scale(.8, .8);
                    buffer.stroke(new Path2D('M2 11l9-9 3 3-9 9H2zM9 4l3 3'));
                    buffer.restore();
                }
                if (el.matches('.opening-switch')) {
                    const pressed = el.querySelector('[aria-pressed="true"]');
                    if (pressed) {
                        const b = pressed.getBoundingClientRect();
                        buffer.fillStyle = '#d7b887';
                        buffer.fillRect(b.left + b.width * .1, b.bottom - 6, b.width * .8, 2);
                    }
                }
                if (el.matches('.r-barcode')) {
                    buffer.clip();
                    buffer.fillStyle = style.color;
                    for (let x = left; x < left + w; x += 17) {
                        for (const [at, size] of [[0,2],[4,1],[9,3],[13,1]]) buffer.fillRect(x + at, y, size, h);
                    }
                } else if (el.matches('.r-stamp')) {
                    const svg = el.querySelector('svg');
                    const m = svg.getScreenCTM();
                    buffer.transform(m.a, m.b, m.c, m.d, m.e, m.f);
                    buffer.strokeStyle = '#b23a2f';
                    for (const circle of svg.querySelectorAll('circle')) {
                        buffer.beginPath();
                        buffer.arc(circle.cx.baseVal.value, circle.cy.baseVal.value, circle.r.baseVal.value, 0, Math.PI * 2);
                        buffer.lineWidth = parseFloat(getComputedStyle(circle).strokeWidth);
                        buffer.stroke();
                    }
                } else if (el instanceof HTMLSelectElement) {
                    buffer.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
                    buffer.fillStyle = buffer.strokeStyle = style.color;
                    buffer.textBaseline = 'middle';
                    const pad = parseFloat(style.paddingLeft);
                    buffer.fillText(el.selectedOptions[0]?.label || '', left + pad, y + h / 2, w - pad - parseFloat(style.paddingRight));
                    buffer.translate(box.right - parseFloat(style.paddingRight) / 2, y + h / 2);
                    buffer.stroke(new Path2D('M-3 -2 L0 1 L3 -2'));
                }
                buffer.restore();
            }
        }
        function paint(layer, top) {
            let sampling = false;
            buffer.clearRect(0, 0, width, height);
            buffer.save();
            buffer.translate(0, -top);
            if (bloomObserver.takeRecords().length) syncBloom();
            // Match the Numbers fade at the leading edge of the lens.
            // Never pull petals into the clear margin from farther below.
            if (layer.contains(florals)) {
                const inset = top - layer.getBoundingClientRect().top;
                const clear = height + 12;
                if (inset > clear) {
                    buffer.save();
                    buffer.globalAlpha = Math.min(1, (inset - clear) / (125 - clear));
                    drawFlowers(layer, top);
                    buffer.restore();
                }
            } else drawFlowers(layer, top);
            drawSurfaces(layer, top);
            // The text pass skips CSS backgrounds and inline icons. Paint the
            // pill and both arrows into the same sample as their labels.
            for (const link of layer.querySelectorAll('.opening-actions a')) {
                const box = link.getBoundingClientRect();
                if (box.bottom <= top || box.top >= top + height) continue;
                const style = getComputedStyle(link);
                buffer.fillStyle = style.backgroundColor;
                buffer.beginPath();
                buffer.roundRect(box.left, box.top, box.width, box.height, parseFloat(style.borderTopLeftRadius));
                buffer.fill();
                const path = link.querySelector('svg path');
                const matrix = path?.getScreenCTM();
                if (!matrix) continue;
                buffer.save();
                buffer.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
                buffer.strokeStyle = style.color;
                buffer.lineWidth = parseFloat(getComputedStyle(path).strokeWidth);
                buffer.lineCap = buffer.lineJoin = 'round';
                buffer.stroke(new Path2D(path.getAttribute('d')));
                buffer.restore();
            }
            // The milestone timeline is pseudo elements and a scaled div,
            // so neither the text pass nor the surfaces ever painted it.
            const steps = layer.querySelector('.opening-steps');
            if (steps) {
                const box = steps.getBoundingClientRect();
                if (box.bottom > top && box.top < top + height) {
                    const buttons = [...steps.querySelectorAll('button:not([hidden])')];
                    const centers = buttons.map(b => { const r = b.getBoundingClientRect(); return r.left + r.width / 2; });
                    const lineY = box.top + 8.5;
                    buffer.fillStyle = 'rgba(255,255,255,.08)';
                    buffer.beginPath();
                    buffer.roundRect(centers[0], lineY - 3, centers.at(-1) - centers[0], 6, 3);
                    buffer.fill();
                    const progress = steps.querySelector('.opening-progress');
                    const scale = progress ? new DOMMatrixReadOnly(getComputedStyle(progress).transform).a : 0;
                    if (scale > 0) {
                        buffer.fillStyle = '#cfb68a';
                        buffer.beginPath(); buffer.roundRect(centers[0], lineY - 2, Math.max(4, (centers.at(-1) - centers[0]) * Math.min(1, scale)), 4, 2); buffer.fill();
                    }
                    buttons.forEach((button, i) => {
                        const active = button.getAttribute('aria-pressed') === 'true';
                        buffer.beginPath();
                        buffer.arc(centers[i], lineY + .5, 7, 0, Math.PI * 2);
                        buffer.fillStyle = '#050810';
                        buffer.fill();
                        buffer.beginPath();
                        buffer.arc(centers[i], lineY + .5, 3.5, 0, Math.PI * 2);
                        buffer.fillStyle = active ? '#f8d9a3' : button.classList.contains('reached') ? '#84d4b7' : '#9299a4';
                        buffer.fill();
                        if (active) {
                            buffer.beginPath();
                            buffer.arc(centers[i], lineY + .5, 7.5, 0, Math.PI * 2);
                            buffer.strokeStyle = '#d6b47c';
                            buffer.lineWidth = 1;
                            buffer.stroke();
                        }
                    });
                }
            }
            // The walkthrough phone is a live WebGL canvas now, not the old
            // iframe. Sample the frame itself, then dissolve the wrist the
            // same way the CSS mask does on the page.
            const phoneCanvas = layer.querySelector('#wt-hand');
            if (phoneCanvas) {
                const box = phoneCanvas.getBoundingClientRect();
                if (box.width && box.bottom > top && box.top < top + height) {
                    try {
                        buffer.drawImage(phoneCanvas, box.left, box.top, box.width, box.height);
                        buffer.save();
                        buffer.globalCompositeOperation = 'destination-out';
                        const fade = buffer.createLinearGradient(0, box.top + box.height * .83, 0, box.top + box.height * .93);
                        fade.addColorStop(0, 'rgba(0,0,0,0)');
                        fade.addColorStop(1, 'rgba(0,0,0,1)');
                        buffer.fillStyle = fade;
                        buffer.fillRect(box.left, box.top + box.height * .83, box.width, box.height * .2);
                        buffer.restore();
                    } catch (e) { /* a tainted or lost context just skips the frame */ }
                }
            }
            for (const item of layer.querySelectorAll('#opening-candles, #simChart, .signal-journey-frame, .founder-photo img, .opening-logo img, .clarity-hero-floral img, .ice-art')) {
                const box = item.getBoundingClientRect();
                // Start decoding before a fast scroll reaches an animated graphic.
                const lead = item instanceof HTMLImageElement ? 0 : height * 3;
                if (!box.width || box.bottom <= top - lead || box.top >= top + height + lead) continue;
                if (item instanceof HTMLImageElement) {
                    if (!item.naturalWidth || new URL(item.src).origin !== location.origin) continue;
                    if (item.closest('.clarity-hero-floral')) {
                        const parent = item.parentElement.getBoundingClientRect();
                        buffer.save();
                        buffer.beginPath();
                        buffer.rect(parent.left, parent.top, parent.width, parent.height);
                        buffer.clip();
                        buffer.globalAlpha = parseFloat(getComputedStyle(item).opacity) * .7;
                        buffer.translate(box.left, box.bottom);
                        buffer.scale(1, -1);
                        buffer.drawImage(item, 0, 0, box.width, box.height);
                        buffer.restore();
                        continue;
                    }
                    const scale = Math.max(box.width / item.naturalWidth, box.height / item.naturalHeight);
                    const w = item.naturalWidth * scale, h = item.naturalHeight * scale;
                    buffer.save();
                    buffer.beginPath();
                    buffer.rect(box.left, box.top, box.width, box.height);
                    buffer.clip();
                    buffer.drawImage(item, box.left + (box.width - w) / 2, box.top + (box.height - h) * (item.classList.contains('ice-art') ? .5 : .3), w, h);
                    buffer.restore();
                } else if (item instanceof HTMLIFrameElement) {
                    const phone = item.contentDocument?.querySelector('#journey-phone');
                    if (phone) {
                        sampling = true;
                        const screen = phone.getBoundingClientRect();
                        drawGraphic(phone, { left: box.left + screen.left, top: box.top + screen.top,
                            width: screen.width, height: screen.height });
                    }
                } else {
                    sampling = true;
                    drawGraphic(item, box);
                }
            }
            const stats = layer.querySelector('.numbers-row');
            if (stats) {
                const box = stats.getBoundingClientRect();
                if (box.top < top + height && box.bottom > top) {
                    buffer.beginPath();
                    buffer.roundRect(box.left, box.top, box.width, box.height, parseFloat(getComputedStyle(stats).borderRadius));
                    buffer.fillStyle = 'rgba(135, 155, 180, .09)';
                    buffer.fill();
                    buffer.strokeStyle = 'rgba(226, 235, 250, .55)';
                    buffer.stroke();
                    for (const stat of stats.querySelectorAll('.nr-stat + .nr-stat')) {
                        const cell = stat.getBoundingClientRect();
                        buffer.fillStyle = 'rgba(226, 207, 181, .24)';
                        buffer.fillRect(cell.left, cell.top + cell.height * .05, 1, cell.height * .9);
                    }
                }
            }
            if (!sampling && graphic) releaseGraphic();
            const walker = document.createTreeWalker(layer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
                acceptNode(node) {
                    if (node.nodeType === Node.TEXT_NODE) return node.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
                    if (node.matches('.chart-tip, [aria-hidden="true"], .ix-reveal') && getComputedStyle(node).opacity === '0') return NodeFilter.FILTER_REJECT;
                    return node.matches('svg, [hidden], select, .deck-lip, .signal-journey-fallback') ?
                        NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
                }
            });
            while (walker.nextNode()) drawText(walker.currentNode, top);
            buffer.restore();
            const samples = new Uint32Array(buffer.getImageData(0, 0, width, height).data.buffer);
            for (let i = 0; i < pixels.length; i++) pixels[i] = samples[lookup[i]];
            output.putImageData(frame, 0, 0);
        }
        function releaseGraphic() {
            observer.disconnect();
            clearTimeout(timer);
            timer = graphic = decoded = pending = null;
        }
        function refresh() {
            clearTimeout(timer);
            timer = null;
            if (strip === align && glass.isConnected) align(layers.map(layer => layer.getBoundingClientRect()));
        }
        function align(bounds, scrolling = false) {
            if (scrolling) lastScroll = performance.now();
            const index = enabled.matches && depth ? bounds.findIndex((rect, i) => {
                const edge = bounds[i + 1]?.top;
                return edge > Math.max(0, rect.top) + .5 && edge < Math.min(innerHeight, rect.bottom) - 1;
            }) : -1;
            if (index < 0) {
                if (graphic) releaseGraphic();
                glass.remove();
                return;
            }
            try {
                paint(layers[index], bounds[index + 1].top);
            } catch (error) {
                // A blocked canvas read must never interrupt sticky coverage or scrolling.
                releaseGraphic();
                glass.remove();
                bloomObserver.disconnect();
                strip = null;
                console.warn('Glass sample unavailable', error);
                return;
            }
            if (glass.parentNode !== lips[index]) lips[index].append(glass);
        }
        align.dispose = () => {
            bloomObserver.disconnect();
            releaseGraphic();
        };
        return align;
    }
    function distance(index) {
        const layer = layers[index];
        const pinned = compact.matches && layer.matches('.opening, .signal-journey');
        const view = deckGeometry();
        return view.anchors[index] - (pinned ? view.pins[index] : 0);
    }
    const journeyTitle = deck.querySelector('#signal-journey-title');
    const journeyDock = journeyTitle?.closest('.journey-dock');
    const journey = journeyDock?.closest('.signal-journey');
    const journeyFrame = journey?.querySelector('.wt-panel, .signal-journey-frame');
    let dockRoom = 0, dockTuck = 0;
    function positionDock() {
        journeyDock.style.setProperty('--journey-pill-shift', (dockTuck + dockRoom) + 'px');
    }
    function tuckJourneyTitle() {
        // Coverage asks for a tuck on every state change, and most of
        // those tucks land on the stops that were already set. The
        // cached geometry only goes when a stop, the pill shift, or
        // the phone lift actually moved, otherwise the next scroll
        // frame would pay for a fresh measure that reads the same
        // numbers back.
        const stops = () => layers.map(layer => layer.style.top).join('|')
            + (journeyDock?.style.getPropertyValue('--journey-pill-shift') || '')
            + (journey?.style.getPropertyValue('--journey-phone-lift') || '');
        const before = stops();
        tuckStops();
        if (stops() !== before) deckGeom = null;
    }
    function tuckStops() {
        if (!journeyDock) return;
        // Both pills stop centered behind the nav bar, Hamza's call on his
        // phone. The sticky top comes from measuring the pill inside its
        // section and the nav center, so the stop is exact at any viewport
        // height instead of a tuned offset that drifts in Safari. The old
        // tuck and lift shifted the dock after the stop was computed, which
        // is how the pill ended up peeking above the nav.
        if (journeyFrame?.classList.contains('wt-panel')) {
            dockTuck = 0;
            journey.style.removeProperty('--journey-phone-lift');
            journeyDock.style.setProperty('--journey-pill-shift', '0px');
            const nav = document.querySelector('.nav-premium .nav-shimmer-shell');
            const sim = deck.querySelector('.idx-sim-section');
            const founder = deck.querySelector('.founder-section');
            const stops = [[journey, journeyTitle], [sim, sim?.querySelector('.idx-sim-title')],
                [founder, founder?.querySelector('.founder-eyebrow')]];
            if (!compact.matches || !enabled.matches || !nav) {
                stops.forEach(([layer]) => layer?.style.removeProperty('top'));
                return;
            }
            const navRect = nav.getBoundingClientRect();
            const navCenter = (navRect.top + navRect.bottom) / 2;
            for (const [layer, pill] of stops) {
                if (!layer || !pill) continue;
                // Rects, minus any reveal transform still in flight: the
                // simulator head sits 8px low until it has been seen, and
                // collapsed margins make offsetTop undercount it outright.
                let offset = pill.getBoundingClientRect().top - layer.getBoundingClientRect().top
                    + pill.getBoundingClientRect().height / 2;
                for (let el = pill; el && el !== layer; el = el.parentElement) {
                    const t = getComputedStyle(el).transform;
                    if (t && t !== 'none') offset -= new DOMMatrixReadOnly(t).m42;
                }
                layer.style.top = Math.round(navCenter - offset) + 'px';
            }
            return;
        }
        const nav = compact.matches && enabled.matches ? document.querySelector('.nav-premium .nav-shimmer-shell') : null;
        if (!nav) {
            dockTuck = 0;
            journeyDock.style.removeProperty('--journey-pill-shift');
            journey.style.removeProperty('--journey-phone-lift');
            return;
        }
        const pin = parseFloat(getComputedStyle(journey).top);
        if (!Number.isFinite(pin)) return;
        const previousShift = parseFloat(journeyDock.style.getPropertyValue('--journey-pill-shift')) || 0;
        const title = journeyTitle.getBoundingClientRect();
        const navRect = nav.getBoundingClientRect();
        const sectionTop = journey.getBoundingClientRect().top;
        const titleAtStop = pin + title.top - sectionTop - previousShift + title.height / 2;
        const navCenter = (navRect.top + navRect.bottom) / 2;
        dockTuck = Math.min(0, Math.round(navCenter - titleAtStop));
        positionDock();

        // Split the space above the phone without changing its size or the tab order.
        const lift = parseFloat(journey.style.getPropertyValue('--journey-phone-lift')) || 0;
        const flowerEdge = navRect.bottom + Math.min(17, journeyDock.clientWidth * .045);
        if (!journeyFrame) return;
        const naturalPhoneTop = pin + journeyFrame.getBoundingClientRect().top - sectionTop + lift;
        const nextLift = Math.min(80, Math.max(0, Math.round((naturalPhoneTop - flowerEdge) / 2)));
        if (Math.abs(nextLift - lift) > 1) journey.style.setProperty('--journey-phone-lift', `${nextLift}px`);
    }
    const observer = new ResizeObserver(entries => {
        for (const {target} of entries) target.style.setProperty('--layer-height', target.offsetHeight + 'px');
        // A layer changed size, and --layer-height just moved its
        // sticky stop with it. Everything below it moved too.
        deckGeom = null;
        clipOpeningActions();
        // The lift changes the observed panel's padding. Apply it after resize delivery.
        requestAnimationFrame(tuckJourneyTitle);
        updateCoverage();
    });
    layers.forEach(layer => observer.observe(layer, {box: layer === journey ? 'border-box' : 'content-box'}));

    // Count only the portion of the portrait still above the incoming footer.
    const garden = deck.querySelector('.founder-garden');
    const footer = deck.querySelector('.bcs-footer');

    // Geometry is measured when it can actually change, then the
    // scroll path does arithmetic on scrollY alone. That's the
    // pattern the iPhone and the iceberg already use, and the deck
    // was the last place still reading a rect for every layer, the
    // garden, and the nav on every frame of every scroll. A rect
    // during a scroll can force the browser to flush layout inside
    // the frame that's supposed to be drawing.
    //
    // The zero-height anchor before each layer never sticks, so it
    // gives the layer's true document position even while the layer
    // itself is pinned. From there the sticky result is arithmetic
    // the browser also does: the layer travels with the page until
    // it reaches its top inset, holds there, and the deck's bottom
    // edge finally carries it away. Layers in normal flow, the
    // iceberg and the footer, just travel. The few inner elements
    // the scroll path needs keep their offset from their own layer,
    // which scrolling can't change, and the nav is fixed, so its
    // bottom edge only moves on a resize.
    //
    // The cache drops on anything that genuinely moves the
    // geometry: a layer resizing (live data, fonts, an image
    // landing), a window or visual-viewport resize (rotation, the
    // iOS toolbar changing dvh), the sticky media query flipping,
    // a tuck that actually moved a stop, load and fonts settling,
    // and a layer being entered, since live
    // content can shift things inside a fixed-height layer without resizing it.
    function measureDeck() {
        deckMeasures++;
        // An empty deck has no geometry worth touching the DOM for.
        // The wheel policy test runs this file against exactly that.
        if (!layers.length) return { deckBottom: 0, layers: [], garden: null,
            actions: null, badge: null, navBottom: null, viewY: null, view: null };
        const y = scrollY;
        const rects = layers.map(layer => layer.getBoundingClientRect());
        const deckStyle = getComputedStyle(deck);
        const within = el => {
            const index = el ? layers.findIndex(layer => layer.contains(el)) : -1;
            if (index < 0) return null;
            const rect = el.getBoundingClientRect();
            let dy = rect.top - rects[index].top;
            // Minus any reveal still in flight, the way the tuck
            // already measures pills. The founder frame sits 8px
            // low until it's been seen, and a cache that believed
            // that would keep the garden 8px low for good.
            for (let node = el; node && node !== layers[index]; node = node.parentElement) {
                if (!node.classList?.contains('ix-reveal')) continue;
                const t = getComputedStyle(node).transform;
                if (t && t !== 'none') dy -= new DOMMatrixReadOnly(t).m42;
            }
            return { index, dy, height: rect.height };
        };
        const nav = document.querySelector('.nav-premium');
        return {
            // The containing block a sticky layer can't leave is the
            // deck's content box, so padding and border come off.
            deckBottom: deck.getBoundingClientRect().bottom + y
                - (parseFloat(deckStyle.paddingBottom) || 0)
                - (parseFloat(deckStyle.borderBottomWidth) || 0),
            layers: layers.map((layer, index) => {
                const style = getComputedStyle(layer);
                const pin = parseFloat(style.top) || 0;
                return {
                    anchor: anchors[index].getBoundingClientRect().top + y,
                    height: rects[index].height,
                    sticky: style.position === 'sticky' ? pin : null,
                    pin,
                };
            }),
            garden: within(garden),
            actions: within(openingActions),
            badge: within(journeyTitle),
            navBottom: nav ? nav.getBoundingClientRect().bottom : null,
            viewY: null, view: null,
        };
    }
    function deckGeometry() {
        if (!deckGeom) deckGeom = measureDeck();
        const g = deckGeom, y = scrollY;
        if (g.viewY === y) return g.view;
        const bounds = g.layers.map(L => {
            let top = L.anchor - y;
            if (L.sticky !== null) top = Math.min(Math.max(top, L.sticky), g.deckBottom - L.height - y);
            return { top, bottom: top + L.height, height: L.height };
        });
        const place = spot => spot ? {
            top: bounds[spot.index].top + spot.dy,
            bottom: bounds[spot.index].top + spot.dy + spot.height,
            height: spot.height,
        } : null;
        g.viewY = y;
        return g.view = {
            layers, bounds,
            anchors: g.layers.map(L => L.anchor - y),
            pins: g.layers.map(L => L.pin),
            garden: place(g.garden), actions: place(g.actions), badge: place(g.badge),
            navBottom: g.navBottom, measures: deckMeasures,
        };
    }
    // The flight and the bloom read the same cache instead of keeping
    // their own sticky math, which would drift from this one. Same
    // spirit as the iceberg's test hook.
    deckGeometry.invalidate = () => { deckGeom = null; };
    deck._deckGeometry = deckGeometry;

    function updateGarden(footerTop, view) {
        if (!garden || !footer || !view.garden) return;
        const card = view.garden;
        const edge = Math.min(innerHeight, footerTop ?? view.bounds[layers.indexOf(footer)].top);
        const visible = Math.min(edge, card.bottom) - Math.max(0, card.top);
        garden.classList.toggle('open', garden.closest('.home-layer').hasAttribute('data-entered') && visible > Math.min(card.height, innerHeight) * .38);
    }

    // Sticky elements still intersect the viewport underneath the next layer.
    function updateCoverage() {
        // One view of the cached geometry for the whole frame, so a
        // coverage change can't start an animation halfway through
        // the numbers it was decided from.
        const view = deckGeometry();
        const bounds = view.bounds;
        const tops = bounds.map(rect => rect.top);
        let enteredNew = false;

        // Leave space between the moving rim and the floral crest. Return the
        // label to its measured nav position as the panel reaches its stop.
        if (journeyDock) {
            const room = compact.matches && enabled.matches && !journeyFrame?.classList.contains('wt-panel') ? Math.max(0, Math.min(40, tops[1] / 4)) : 0;
            if (dockRoom !== room) {
                dockRoom = room;
                positionDock();
            }
        }
        for (const [index, layer] of layers.entries()) {
            const gap = (tops[index + 1] ?? Infinity) - Math.max(0, tops[index]);
            const covered = enabled.matches && gap <= .5;
            // Fade the sample before the previous surface stops painting.
            const lip = lips[index];
            if (lip && depth) {
                const cover = gap < depth ? String(Math.min(1, 1 - gap / depth)) : '';
                if (lip.style.getPropertyValue('--lip-cover') !== cover) lip.style.setProperty('--lip-cover', cover);
            }
            // A tall section fills the viewport before it pins. Once revealed,
            // keep its artwork until it leaves, but pause playback on overlap.
            const rect = bounds[index];
            const inFrame = !covered && rect.top < innerHeight && rect.bottom > 0;
            const full = inFrame && (rect.bottom <= innerHeight + 4 || rect.top <= 1);
            const entered = inFrame && (full || layer.hasAttribute('data-entered'));
            const active = full && (tops[index + 1] ?? Infinity) >= Math.min(innerHeight, rect.bottom) - 1;
            if (layer.hasAttribute('data-covered') === covered &&
                layer.hasAttribute('data-entered') === entered &&
                layer.hasAttribute('data-active-panel') === active) continue;
            if (entered && !layer.hasAttribute('data-entered')) enteredNew = true;
            layer.toggleAttribute('data-covered', covered);
            layer.toggleAttribute('data-entered', entered);
            layer.toggleAttribute('data-active-panel', active);
            if (entered) {
                layer.querySelectorAll('.ix-reveal').forEach(el => el.classList.add('visible'));
                // Fonts and live data can move a pill a few pixels after the
                // first measure. Remeasure the stop once the layer is real.
                requestAnimationFrame(tuckJourneyTitle);
            }
            layer.dispatchEvent(new Event('deckvisibility'));
        }
        updateGarden(tops.at(-1), view);
        strip?.(bounds, true);
        // Entering a layer is the one scroll moment worth a fresh
        // measure, on the next frame rather than this one. Live
        // content can shift things inside a fixed-height layer
        // without the ResizeObserver ever seeing it.
        if (enteredNew) deckGeom = null;
    }
    enabled.addEventListener('change', () => { deckGeom = null; updateCoverage(); });
    window.addEventListener('resize', () => { deckGeom = null; updateCoverage(); clipOpeningActions(); tuckJourneyTitle(); });
    window.visualViewport?.addEventListener('resize', () => { deckGeom = null; tuckJourneyTitle(); });
    compact.addEventListener('change', () => { deckGeom = null; tuckJourneyTitle(); });
    enabled.addEventListener('change', () => { deckGeom = null; tuckJourneyTitle(); });
    updateCoverage();
    clipOpeningActions();
    window.addEventListener('load', () => { deckGeom = null; tuckJourneyTitle(); });
    document.fonts?.ready.then(() => { deckGeom = null; tuckJourneyTitle(); });

    let last = scrollY, start = null, timer, touching = false, skipUntil = 0;
    // Mac WebKit delivers notched wheels in large pixel steps. Animate only
    // those bursts. Leave continuous gestures and other browsers native.
    if (navigator.vendor === 'Apple Computer, Inc.' && navigator.platform.startsWith('Mac') &&
        !navigator.maxTouchPoints) {
        const motion = matchMedia('(prefers-reduced-motion: no-preference)');
        let frame = 0, goal = 0, lastY = 0, previous = 0, end = 0;
        let lastInput = -Infinity, continuous = false;

        function cancelWheel() {
            cancelAnimationFrame(frame);
            frame = 0;
        }
        function advance(now) {
            frame = 0;
            if (!motion.matches || Math.abs(scrollY - lastY) > 1) return;
            // A callback timestamp can precede the wheel event in the same frame.
            now = Math.max(previous, now);
            const remaining = Math.max(0, end - now);
            const fraction = (remaining / Math.max(1, end - previous)) ** 2;
            window.scrollTo({top: goal + (lastY - goal) * fraction, behavior: 'instant'});
            lastY = scrollY;
            previous = now;
            if (remaining && Math.round(goal) !== lastY) frame = requestAnimationFrame(advance);
        }
        function wheel(event) {
            const now = performance.now();
            const dy = event.deltaY * (event.deltaMode === 1 ? 40 : 1);
            if (now - lastInput > 180) continuous = false;
            lastInput = now;
            // Accelerated mouse wheels can report fractional pixels, starting
            // near 4 px and growing past 200 px. Keep fine gesture tails native.
            if (event.deltaX || Math.abs(dy) < 4) continuous = true;
            if (continuous || !motion.matches || !event.cancelable || event.defaultPrevented ||
                event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.deltaMode > 1 ||
                document.querySelector('dialog[open]') || document.body.style.position === 'fixed' ||
                event.target.closest?.('select,textarea,input,[contenteditable],nav')) return cancelWheel();

            const max = document.documentElement.scrollHeight - innerHeight;
            if (!frame || Math.abs(scrollY - lastY) > 1 || (goal - scrollY) * dy < 0) goal = scrollY;
            goal = Math.max(0, Math.min(max, goal + dy));
            if (goal === scrollY) return cancelWheel();
            event.preventDefault();
            // The 145 ms deck settle must not reverse a deliberate wheel step.
            skipUntil = now + 400;
            end = now + 180;
            if (!frame) {
                previous = now;
                lastY = scrollY;
                frame = requestAnimationFrame(advance);
            }
        }
        function listen(target) {
            target.addEventListener('wheel', wheel, {passive: false});
            for (const type of ['pointerdown', 'keydown', 'blur']) target.addEventListener(type, cancelWheel);
        }
        listen(window);
        journeyFrame?.addEventListener('load', () => {
            if (journeyFrame.contentDocument) listen(journeyFrame.contentWindow);
        });
    }

    // Use the same stop for the mobile CTA as for a swipe into the journey.
    document.querySelectorAll('a[href^="#"]:not(.note-ref)').forEach(link => {
        link.addEventListener('click', event => {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const href = link.getAttribute('href');
            if (href === '#') return;
            const target = document.getElementById(href.slice(1));
            if (!target) return;
            event.preventDefault();
            const index = layers.indexOf(target);
            if (target === journey && index >= 0 && compact.matches && enabled.matches) {
                skipUntil = performance.now() + 1000;
                start = null;
                window.scrollBy({top: distance(index), behavior: 'smooth'});
            } else {
                target.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
            }
        });
    });
    function settle() {
        if (touching || start === null) return;
        const from = start;
        start = null;
        if (!enabled.matches || performance.now() < skipUntil || document.querySelector('dialog[open]')) return;
        const radius = innerWidth <= 700 ? 30 : 44;
        // Keep the native page end reachable even if the footer is only slightly taller than the screen.
        if (scrollY + innerHeight >= document.documentElement.scrollHeight - 1) return;
        for (const index of anchors.keys()) {
            // The iceberg owns its scroll position on phones, which is to say
            // nobody owns it: position picks the station, and even a 13px
            // settle toward its anchor is the script moving him after a rest.
            // Round 10 clamped iOS momentum in there and trapped him for
            // 21 seconds, so this section gets no settle at all below 821px.
            if (innerWidth <= 820 && layers[index].classList.contains('iceberg-section')) continue;
            const delta = distance(index);
            if (Math.abs(delta) < 2 || Math.abs(delta) > radius || Math.abs(scrollY + delta - from) <= radius) continue;
            window.scrollBy({top: delta, behavior: 'smooth'});
            break;
        }
    }
    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(settle, 145);
    }
    // Coverage reads a rect for every layer, and a scroll event during
    // iOS momentum isn't a frame. Reading them per event made the main
    // thread flush layout while the compositor was scrolling, several
    // times over for one painted result, right when the iceberg below
    // was trying to hold a pinned stage still. One read per frame is
    // the same picture.
    let coverageFrame = 0;
    function queueCoverage() {
        if (coverageFrame) return;
        coverageFrame = requestAnimationFrame(() => {
            coverageFrame = 0;
            if (compact.matches) clipOpeningActions();
            updateCoverage();
        });
    }
    window.addEventListener('scroll', () => {
        queueCoverage();
        if (!enabled.matches) return;
        if (start === null) start = last;
        last = scrollY;
        schedule();
    }, {passive:true});
    window.addEventListener('touchstart', () => { touching = true; }, {passive:true});
    for (const type of ['touchend','touchcancel']) window.addEventListener(type, event => {
        touching = Boolean(event.touches.length);
        if (!touching) schedule();
    }, {passive:true});
    window.addEventListener('keydown', () => { skipUntil = performance.now() + 550; });
    deck.addEventListener('focusin', event => {
        if (!enabled.matches || !event.target.matches(':focus-visible')) return;
        const rect = event.target.getBoundingClientRect();
        const i = layers.findIndex(layer => layer.contains(event.target));
        if (i < 0 || !layers[i + 1]) return;
        if (rect.bottom > deckGeometry().bounds[i + 1].top) {
            window.scrollBy({top: distance(i), behavior:'instant'});
        }
    });
})();
