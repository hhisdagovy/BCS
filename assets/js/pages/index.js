// Page interaction logic
        /* Smooth scrolling for any anchor link */
        document.querySelectorAll('a[href^="#"]').forEach(anchor => {
            anchor.addEventListener('click', function (e) {
                const href = this.getAttribute('href');
                if (!href || href === '#') return; // bare '#' is not a valid selector
                const target = document.querySelector(href);
                if (!target) return;
                e.preventDefault();
                target.scrollIntoView({ behavior: 'smooth' });
            });
        });

        /* ============================================================
           SCRUBBER DRAG — sets --split on .tape-hero
           ============================================================ */
        (function () {
            const hero    = document.getElementById('tapeHero');
            const handle  = document.getElementById('tapeHandle');
            if (!hero || !handle) return;

            const MIN = 0;
            const MAX = 100;
            const DEFAULT = 50;
            const REST = 5; // resting split: mostly "with BCS", a sliver of chaos left as a reminder

            /* Ease-in-out: ramps up from a standstill and settles back down, instead
               of snapping to full speed instantly (which read as abrupt on load). */
            function easeInOutCubic(t) {
                return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            }

            let dragging = false;
            let demoTimer = null;

            const chaosLabel   = hero.querySelector('.tape-pane-label.chaos-label');
            const clarityLabel = hero.querySelector('.tape-pane-label.clarity-label');
            const cta          = hero.querySelector('.tape-cta');
            const mqTapeMobile = window.matchMedia('(max-width: 768px)');

            /* Clip each centered label at the live divider x, so the pill only shows
               "Without" on the chaos side of the divider and "With" on the clarity
               side. Percent insets can't express this (they're relative to each
               pill's own box, not the stage), so we compute pixel insets from the
               divider's position within each label's bounding box. */
            function updateLabels(clamped) {
                const heroRect  = hero.getBoundingClientRect();
                if (!heroRect.width) return;
                const dividerX  = heroRect.left + (clamped / 100) * heroRect.width;

                if (chaosLabel) {
                    const cRect = chaosLabel.getBoundingClientRect();
                    const cLeft = Math.max(0, Math.min(cRect.width, dividerX - cRect.left));
                    // chaos reveals the portion left of the divider
                    chaosLabel.style.clipPath = 'inset(0 ' + (cRect.width - cLeft) + 'px 0 0)';
                }

                if (clarityLabel) {
                    const gRect = clarityLabel.getBoundingClientRect();
                    const gLeft = Math.max(0, Math.min(gRect.width, dividerX - gRect.left));
                    // clarity reveals the portion right of the divider
                    clarityLabel.style.clipPath = 'inset(0 0 0 ' + gLeft + 'px)';
                }

                /* The CTA belongs to the "with BCS" pitch, so it lives on the clarity side
                   of the divider only — drag the divider past it and it wipes away with the
                   rest of that pane. Desktop only: on mobile there is no divider and the CTA
                   sits in normal flow under the panes, so any clip is cleared.
                   The top/right/bottom insets bleed negative so the gold button's glow and
                   its 2px hover lift are not sheared off; only the left edge cuts. */
                if (cta) {
                    if (mqTapeMobile.matches) {
                        cta.style.clipPath = '';
                    } else {
                        const tRect = cta.getBoundingClientRect();
                        const tLeft = Math.max(0, Math.min(tRect.width, dividerX - tRect.left));
                        cta.style.clipPath = 'inset(-30px -30px -30px ' + tLeft + 'px)';
                    }
                }
            }

            function setSplit(pct) {
                const clamped = Math.max(MIN, Math.min(MAX, pct));
                hero.style.setProperty('--split', clamped + '%');
                handle.setAttribute('aria-valuenow', Math.round(clamped));
                updateLabels(clamped);
            }

            function pctFromEvent(ev) {
                const rect = hero.getBoundingClientRect();
                const x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - rect.left;
                return (x / rect.width) * 100;
            }

            function onDown(ev) {
                if (window.matchMedia('(max-width: 768px)').matches) return;
                dragging = true;
                clearTimeout(demoTimer);
                handle.style.transition = 'none';
                document.body.style.cursor = 'grabbing';
                if (ev.pointerId !== undefined) handle.setPointerCapture(ev.pointerId);
                ev.preventDefault();
            }

            function onMove(ev) {
                if (!dragging) return;
                setSplit(pctFromEvent(ev));
            }

            function onUp(ev) {
                if (!dragging) return;
                dragging = false;
                document.body.style.cursor = '';
                handle.style.transition = '';
                /* The divider stays exactly where the user released it. */
            }

            /* Pointer events (covers mouse + touch in modern browsers) */
            handle.addEventListener('pointerdown', onDown);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);

            /* Click anywhere on the hero to glide the split there — and keep it. */
            hero.addEventListener('click', function (ev) {
                if (ev.target.closest('.tape-cta')) return;
                if (ev.target === handle || ev.target.parentElement === handle) return;
                if (window.matchMedia('(max-width: 768px)').matches) return;
                const pct = pctFromEvent(ev);
                const startVal = parseFloat(getComputedStyle(hero).getPropertyValue('--split')) || DEFAULT;
                const startTs = performance.now();
                const duration = 380;
                function tick(now) {
                    const t = Math.min(1, (now - startTs) / duration);
                    setSplit(startVal + (pct - startVal) * easeInOutCubic(t));
                    if (t < 1) requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            });

            /* Keyboard support */
            handle.addEventListener('keydown', function (ev) {
                const current = parseFloat(getComputedStyle(hero).getPropertyValue('--split')) || DEFAULT;
                if (ev.key === 'ArrowLeft')  { setSplit(current - 5); ev.preventDefault(); }
                if (ev.key === 'ArrowRight') { setSplit(current + 5); ev.preventDefault(); }
                if (ev.key === 'Home')       { setSplit(MIN); ev.preventDefault(); }
                if (ev.key === 'End')        { setSplit(MAX); ev.preventDefault(); }
            });

            /* Brief demo sweep after load to teach the gesture: start (50) → full
               "without BCS" (100, held) → full "with BCS" (0) → settle at REST, a
               thin sliver of chaos left showing on the left as a reminder of what
               they're avoiding. */
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
                !window.matchMedia('(max-width: 768px)').matches) {
                demoTimer = setTimeout(function () {
                    const stops = [
                        { from: 50,  to: 100, dur: 850  },  // sweep right: life without BCS
                        { from: 100, to: 100, dur: 550  },  // hold
                        { from: 100, to: 0,   dur: 1100 },  // sweep left: life with BCS
                        { from: 0,   to: REST, dur: 700  }  // settle at rest
                    ];
                    let i = 0;
                    let startTs = performance.now();
                    function tick(now) {
                        if (dragging) return;
                        const stop = stops[i];
                        const t = Math.min(1, (now - startTs) / stop.dur);
                        setSplit(stop.from + (stop.to - stop.from) * easeInOutCubic(t));
                        if (t < 1) { requestAnimationFrame(tick); return; }
                        i++;
                        if (i < stops.length) { startTs = now; requestAnimationFrame(tick); }
                        else setSplit(REST);
                    }
                    requestAnimationFrame(tick);
                }, 1400);
            }

            /* Align the labels to the initial split on load, and re-align on resize
               (the pill boxes and hero width both change with the viewport).
               Note: a split of 0 is valid, so guard with isNaN, not `|| DEFAULT`. */
            function currentSplit() {
                const v = parseFloat(getComputedStyle(hero).getPropertyValue('--split'));
                return isNaN(v) ? DEFAULT : v;
            }
            updateLabels(currentSplit());
            window.addEventListener('resize', function () {
                updateLabels(currentSplit());
            });

            /* Mobile pane slider — opens on the left label, then glides to the right label. */
            const toggle = document.getElementById('tapeMobileToggle');
            const track  = document.getElementById('tapeTrack');
            let introTimer = null;

            function showMobilePane(target) {
                if (track) track.classList.toggle('show-clarity', target === 'clarity');
                if (toggle) {
                    toggle.querySelectorAll('.tmt-btn').forEach(function (b) {
                        b.classList.toggle('active', b.dataset.target === target);
                    });
                }
            }

            if (toggle) {
                toggle.querySelectorAll('.tmt-btn').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        if (introTimer) { clearTimeout(introTimer); introTimer = null; }
                        showMobilePane(btn.dataset.target);
                    });
                });
            }

            /* Intro on mobile: hold on the chaos side, then glide to clarity. */
            if (window.matchMedia('(max-width: 768px)').matches) {
                if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    showMobilePane('clarity');
                } else {
                    showMobilePane('chaos');
                    introTimer = setTimeout(function () {
                        showMobilePane('clarity');
                        introTimer = null;
                    }, 1900);
                }
            }
        })();

        /* ============================================================
           CHAOS MESSAGE RAIN — seamless doomscroll loops
           ============================================================ */
        (function () {
            const columns = document.querySelectorAll('.chaos-message-col');
            if (!columns.length) return;
            columns.forEach(function (column) {
                if (column.dataset.loopReady === 'true') return;
                const messages = Array.from(column.children);
                if (!messages.length) return;
                const segmentHtml = messages.map(function (node) { return node.outerHTML; }).join('');
                column.innerHTML =
                    '<div class="chaos-message-segment">' + segmentHtml + '</div>' +
                    '<div class="chaos-message-segment" aria-hidden="true">' + segmentHtml + '</div>' +
                    '<div class="chaos-message-segment" aria-hidden="true">' + segmentHtml + '</div>';
                column.dataset.loopReady = 'true';
            });
        })();

        /* ============================================================
           CHAOS DESKTOP PINGS — random non-overlapping pop-ins
           Desktop only. Replaces fixed overlapping bordered cards with
           borderless snipes that appear in free slots across the stage.
           Mobile keeps the rolodex interrupt lane (CSS owns that path).
           ============================================================ */
        (function () {
            const stage = document.querySelector('.tape-pane.chaos .chaos-stage');
            if (!stage) return;

            const mqDesktop = window.matchMedia('(min-width: 769px)');
            const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
            const items = Array.from(stage.querySelectorAll('.chaos-card, .chaos-interrupt'));
            if (!items.length) return;

            const PAD = 16;
            const MARGIN = 14;
            const MAX_VISIBLE = 5;
            const CYCLE_MS = 4400;
            const STAGGER_MS = 110;
            let cycleTimer = null;
            let staggerTimers = [];
            let sizeCache = new WeakMap();

            function clearStagger() {
                staggerTimers.forEach(function (id) { clearTimeout(id); });
                staggerTimers = [];
            }

            function measure(el) {
                const cached = sizeCache.get(el);
                if (cached) return cached;
                const prev = {
                    vis: el.style.visibility,
                    op: el.style.opacity,
                    left: el.style.left,
                    top: el.style.top,
                    transform: el.style.transform,
                    display: el.style.display
                };
                el.classList.remove('is-popped');
                el.style.visibility = 'hidden';
                el.style.opacity = '1';
                el.style.display = 'block';
                el.style.left = '0';
                el.style.top = '0';
                el.style.transform = 'none';
                const size = { w: Math.max(el.offsetWidth, 120), h: Math.max(el.offsetHeight, 40) };
                el.style.visibility = prev.vis;
                el.style.opacity = prev.op;
                el.style.left = prev.left;
                el.style.top = prev.top;
                el.style.transform = prev.transform;
                el.style.display = prev.display;
                sizeCache.set(el, size);
                return size;
            }

            function overlaps(a, b) {
                return !(
                    a.right + PAD < b.left ||
                    a.left - PAD > b.right ||
                    a.bottom + PAD < b.top ||
                    a.top - PAD > b.bottom
                );
            }

            function place(el, occupied) {
                const sw = stage.clientWidth;
                const sh = stage.clientHeight;
                if (sw < 80 || sh < 80) return null;
                const dim = measure(el);
                const maxL = Math.max(MARGIN, sw - dim.w - MARGIN);
                const maxT = Math.max(MARGIN, sh - dim.h - MARGIN);
                for (let i = 0; i < 48; i++) {
                    const left = MARGIN + Math.random() * Math.max(0, maxL - MARGIN);
                    const top = MARGIN + Math.random() * Math.max(0, maxT - MARGIN);
                    const rect = {
                        left: left,
                        top: top,
                        right: left + dim.w,
                        bottom: top + dim.h
                    };
                    var clash = false;
                    for (var j = 0; j < occupied.length; j++) {
                        if (overlaps(rect, occupied[j])) { clash = true; break; }
                    }
                    if (!clash) return rect;
                }
                return null;
            }

            function shuffle(list) {
                const arr = list.slice();
                for (let i = arr.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
                }
                return arr;
            }

            function clearInline() {
                clearStagger();
                items.forEach(function (el) {
                    el.classList.remove('is-popped');
                    el.style.left = '';
                    el.style.top = '';
                    el.style.right = '';
                    el.style.bottom = '';
                    el.style.transform = '';
                });
            }

            function cycle() {
                if (!mqDesktop.matches) {
                    clearInline();
                    return;
                }
                clearStagger();
                items.forEach(function (el) { el.classList.remove('is-popped'); });

                const order = shuffle(items);
                const occupied = [];
                let shown = 0;

                for (let i = 0; i < order.length && shown < MAX_VISIBLE; i++) {
                    const el = order[i];
                    const rect = place(el, occupied);
                    if (!rect) continue;
                    occupied.push(rect);
                    const rot = ((Math.random() * 5) - 2.5).toFixed(1);
                    el.style.left = rect.left + 'px';
                    el.style.top = rect.top + 'px';
                    el.style.right = 'auto';
                    el.style.bottom = 'auto';
                    el.style.transform = 'scale(0.92) rotate(' + rot + 'deg)';
                    (function (node, delay, r) {
                        const id = setTimeout(function () {
                            node.style.transform = 'scale(1) rotate(' + r + 'deg)';
                            node.classList.add('is-popped');
                        }, delay);
                        staggerTimers.push(id);
                    })(el, shown * STAGGER_MS, rot);
                    shown += 1;
                }
            }

            function start() {
                if (cycleTimer) { clearInterval(cycleTimer); cycleTimer = null; }
                sizeCache = new WeakMap();
                if (!mqDesktop.matches) {
                    clearInline();
                    return;
                }
                cycle();
                if (!mqReduce.matches) {
                    cycleTimer = setInterval(cycle, CYCLE_MS);
                }
            }

            if (typeof mqDesktop.addEventListener === 'function') {
                mqDesktop.addEventListener('change', start);
            } else if (typeof mqDesktop.addListener === 'function') {
                mqDesktop.addListener(start);
            }

            let resizeT = null;
            window.addEventListener('resize', function () {
                if (!mqDesktop.matches) return;
                clearTimeout(resizeT);
                resizeT = setTimeout(function () {
                    sizeCache = new WeakMap();
                    cycle();
                }, 180);
            });

            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', start);
            } else {
                start();
            }
        })();

        /* ============================================================
           THE LIFE OF A SIGNAL
           Four stages: signal sent, TP1, TP2, closed at TP3. Each callout
           owns a stage; making it current sets data-stage on the alert card
           and CSS does the rest (which log line shows, which targets are lit).
           Desktop: hover a stage to jump the card to it.
           Mobile:  the same four stages auto-advance with the tour dots.
           ============================================================ */
        (function () {
            const diagram = document.querySelector('.anatomy-diagram');
            if (!diagram) return;
            const card = diagram.querySelector('.alert-card');
            if (!card) return;

            /* Stages come from the card's own log lines. The flanking callouts
               that used to define them are gone, so the card is the single
               source of truth for how many stages exist. */
            const stages = Array.prototype.slice.call(
                card.querySelectorAll('.ac-line[data-stage]'))
                .map(function (l) { return l.getAttribute('data-stage'); });
            if (!stages.length) return;

            const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
            let tourIdx = 0;
            let tourTimer = null;

            function goToStep(i) {
                const next = (i + stages.length) % stages.length;
                const wrapped = next === 0 && tourIdx === stages.length - 1;
                tourIdx = next;
                const line = card.querySelector('.ac-line[data-stage="' + stages[tourIdx] + '"]');
                const event = line ? line.getAttribute('data-event') : '';
                card.setAttribute('data-stage', stages[tourIdx]);
                card.setAttribute('data-event', event || stages[tourIdx]);
                card.querySelectorAll('.ac-tp[data-tp]').forEach(function (chip) {
                    const target = chip.getAttribute('data-tp');
                    const reached = (event === 'tp1' && target === '1') ||
                        (event === 'tp2' && (target === '1' || target === '2')) ||
                        (event === 'tp3' && (target === '1' || target === '2' || target === '3'));
                    chip.classList.toggle('is-reached', reached);
                });
                /* The close stage has just finished showing: tell the live-data
                   module to flip the board to the next signal in its roster. */
                if (wrapped) card.dispatchEvent(new CustomEvent('bcs:signal-wrap'));
            }
            function restartTimer() {
                if (tourTimer) clearInterval(tourTimer);
                if (mqReduce.matches) return;
                tourTimer = setInterval(function () { goToStep(tourIdx + 1); }, 3600);
            }

            goToStep(0);
            restartTimer();
        })();
