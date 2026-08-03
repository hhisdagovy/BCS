/* ─── Scroll-driven clarity ──────────── */
        (function() {
            var chaos = document.getElementById('chaos');
            if (!chaos) return;

            var reducedMotion = window.matchMedia
                && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (reducedMotion) {
                document.documentElement.style.setProperty('--clarity', 1);
                return;
            }

            var ticking = false;
            function updateClarity() {
                var rect = chaos.getBoundingClientRect();
                var total = chaos.offsetHeight - window.innerHeight;
                var scrolled = -rect.top;
                var raw = Math.max(0, Math.min(1, scrolled / total));
                /* reach full clarity at ~65% of section scroll, then hold */
                var pct = Math.min(1, raw / 0.65);
                document.documentElement.style.setProperty('--clarity', pct);
                ticking = false;
            }

            window.addEventListener('scroll', function() {
                if (!ticking) {
                    window.requestAnimationFrame(updateClarity);
                    ticking = true;
                }
            }, { passive: true });

            window.addEventListener('resize', updateClarity);
            updateClarity();
        })();

        /* ─── Reveal on scroll ───────────────── */
        var io = new IntersectionObserver(function(entries) {
            entries.forEach(function(entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        document.querySelectorAll('.reveal').forEach(function(el) { io.observe(el); });
