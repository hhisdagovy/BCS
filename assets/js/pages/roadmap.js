    (function () {
        'use strict';

        /* ================================================================
           1. ANIMATED HERO COUNTERS
        ================================================================ */
        function animateCounter(el) {
            var target   = parseInt(el.getAttribute('data-target'), 10);
            var duration = target >= 1000 ? 1600 : 1000;
            var start    = null;

            function ease(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }

            function step(timestamp) {
                if (!start) start = timestamp;
                var progress = Math.min((timestamp - start) / duration, 1);
                var val = Math.round(ease(progress) * target);
                el.textContent = el.hasAttribute('data-no-format') ? val : val.toLocaleString();
                if (progress < 1) requestAnimationFrame(step);
                else el.textContent = el.hasAttribute('data-no-format') ? target : target.toLocaleString();
            }

            requestAnimationFrame(step);
        }

        /* Expose for the Supabase roadmap module to re-trigger on dynamic updates */
        window._bcsAnimateCounter = animateCounter;

        setTimeout(function () {
            document.querySelectorAll('.rm-stat-num[data-target]').forEach(animateCounter);
        }, 700);

        /* ================================================================
           2. DECK CARD ENTRANCE — stagger animation delays
        ================================================================ */
        document.querySelectorAll('.rm-deck-card').forEach(function (card, i) {
            card.style.animationDelay = (i * 0.07) + 's';
        });

        /* ================================================================
           3. PROGRESS BAR — driven by Supabase module script above
        ================================================================ */

        /* ================================================================
           4. DECK CARDS — click to pop out feature cards in overlay
        ================================================================ */
        var popoutPanel  = document.getElementById('rm-popout-panel');
        var popoutClose  = document.getElementById('rm-popout-close');
        var backdrop     = document.getElementById('rm-overlay-backdrop');
        var fanGrid      = document.getElementById('rm-fan-grid');
        var fanHeader    = document.getElementById('rm-fan-quarter-header');
        var openCard     = null;
        var closingTimer = null;

        function closeFan() {
            if (!openCard) return;
            openCard.classList.remove('is-open');
            openCard = null;

            /* Animate out */
            popoutPanel.classList.add('is-closing');
            backdrop.classList.remove('is-open');

            clearTimeout(closingTimer);
            closingTimer = setTimeout(function () {
                popoutPanel.className = 'rm-popout-panel';
                fanGrid.innerHTML = '';
                fanHeader.innerHTML = '';
            }, 220);
        }

        function openFan(card) {
            /* Toggle closed if already open */
            if (openCard === card) { closeFan(); return; }

            /* If something else is open, close it instantly before re-opening */
            if (openCard) {
                openCard.classList.remove('is-open');
                clearTimeout(closingTimer);
                popoutPanel.className = 'rm-popout-panel';
                fanGrid.innerHTML = '';
                fanHeader.innerHTML = '';
            }

            openCard = card;
            card.classList.add('is-open');

            /* Determine status class for colour theming */
            var status = 'planned';
            ['completed', 'inprogress', 'soon', 'planned'].forEach(function (s) {
                if (card.classList.contains(s)) status = s;
            });

            /* Show overlay */
            backdrop.classList.add('is-open');
            popoutPanel.className = 'rm-popout-panel is-open ' + status;

            /* Build header */
            var labelEl = card.querySelector('.rm-deck-label');
            var badgeEl = card.querySelector('.rm-status-badge');
            fanHeader.innerHTML =
                '<span class="rm-fan-quarter-label">' + (labelEl ? labelEl.textContent : '') + '</span>' +
                (badgeEl ? badgeEl.outerHTML : '');

            /* Clone feature cards from the hidden pool into the fan grid */
            var pool   = card.querySelector('.rm-deck-features-pool');
            var source = pool ? Array.from(pool.querySelectorAll('.rm-feature-card')) : [];
            fanGrid.innerHTML = '';

            var clones = source.map(function (fc) {
                var clone = fc.cloneNode(true);
                clone.classList.remove('fan-visible', 'expanded');
                fanGrid.appendChild(clone);
                return clone;
            });

            /* Staggered "dealing" entrance — each card 80ms after the previous */
            clones.forEach(function (clone, i) {
                setTimeout(function () {
                    clone.classList.add('fan-visible');
                }, i * 80);
            });

            /* Click-to-expand detail panel on each fanned card */
            clones.forEach(function (clone) {
                clone.addEventListener('click', function (e) {
                    e.stopPropagation();
                    var wasExpanded = clone.classList.contains('expanded');
                    clones.forEach(function (c) { c.classList.remove('expanded'); });
                    if (!wasExpanded) clone.classList.add('expanded');
                });
            });
        }

        /* Close via X button */
        popoutClose.addEventListener('click', function (e) {
            e.stopPropagation();
            closeFan();
        });

        /* Close via backdrop click */
        backdrop.addEventListener('click', closeFan);

        /* Close via Escape key */
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeFan();
        });

        /* Event delegation — works for both hardcoded and Supabase-rendered cards */
        document.addEventListener('click', function (e) {
            /* Ignore clicks inside the popout panel itself */
            if (e.target.closest('#rm-popout-panel')) return;
            var card = e.target.closest('.rm-deck-card');
            if (!card || card.classList.contains('rm-hidden')) return;
            openFan(card);
        });

        /* ================================================================
           5. FILTER TABS
        ================================================================ */
        var filterBtns = document.querySelectorAll('.rm-filter-btn');

        filterBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var filter = btn.getAttribute('data-filter');

                filterBtns.forEach(function (b) { b.className = 'rm-filter-btn'; });
                btn.classList.add('active-' + filter);

                document.querySelectorAll('.rm-deck-card').forEach(function (card) {
                    var match = filter === 'all' || card.getAttribute('data-filter') === filter;
                    if (match) {
                        card.classList.remove('rm-hidden');
                    } else {
                        card.classList.add('rm-hidden');
                        if (card === openCard) closeFan();
                    }
                });
            });
        });

    })();
