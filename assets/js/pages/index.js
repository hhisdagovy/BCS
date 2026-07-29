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

            const dotsWrap = document.getElementById('anatomyTourDots');
            const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
            let tourIdx = 0;
            let tourTimer = null;

            function goToStep(i) {
                tourIdx = (i + stages.length) % stages.length;
                card.setAttribute('data-stage', stages[tourIdx]);
                if (dotsWrap) {
                    Array.prototype.forEach.call(dotsWrap.children, function (dot, n) {
                        dot.classList.toggle('active', n === tourIdx);
                        dot.setAttribute('aria-current', n === tourIdx ? 'true' : 'false');
                    });
                }
            }
            function restartTimer() {
                if (tourTimer) clearInterval(tourTimer);
                if (mqReduce.matches) return;
                tourTimer = setInterval(function () { goToStep(tourIdx + 1); }, 3600);
            }

            /* Stage names, not the log text. These dots are built from the
               shipped markup before the live TP3 row hydrates the card, so
               copying prices out of the card would bake in the fallback
               signal's numbers and then never update. */
            const STAGE_NAMES = ['Signal sent', 'TP1 reached', 'TP2 reached', 'Closed at TP3'];

            if (dotsWrap && !dotsWrap.children.length) {
                stages.forEach(function (stage, i) {
                    const dot = document.createElement('button');
                    dot.type = 'button';
                    dot.className = 'atd-dot';
                    dot.setAttribute('aria-label', STAGE_NAMES[i] || 'Signal stage ' + (i + 1));
                    dot.addEventListener('click', function () {
                        goToStep(i);
                        restartTimer();
                    });
                    dotsWrap.appendChild(dot);
                });
            }

            /* Pausing on the card lets someone read a stage without it moving */
            card.addEventListener('mouseenter', function () {
                if (tourTimer) { clearInterval(tourTimer); tourTimer = null; }
            });
            card.addEventListener('mouseleave', restartTimer);

            goToStep(0);
            restartTimer();
        })();

