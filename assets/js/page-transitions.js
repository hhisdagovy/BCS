(function () {
    var iris = document.getElementById('bcs-pt-iris');
    if (!iris) return;

    /* 150% radius covers the full diagonal of any viewport from its center.
       clip-path:circle() is GPU-composited and does not cause CLS,
       unlike the previous transform:scale(50) approach. */
    var RADIUS   = '150%';
    var EXIT_MS  = 240;
    var ENTER_MS = 460;
    /* Exit accelerates hard (shutter snap); enter decelerates gradually (lens opening) */
    var EASE_IN  = 'cubic-bezier(0.7, 0, 1, 0.4)';
    var EASE_OUT = 'cubic-bezier(0.12, 1, 0.28, 1)';

    /* ── Enter: shrink from full-screen to nothing ───────────────────── */
    function revealPage() {
        /* Ensure iris covers the viewport before starting the open animation */
        iris.style.cssText = 'clip-path:circle(' + RADIUS + ' at 50% 50%);pointer-events:all;';

        /* Two rAF frames: first commits the full-coverage state to the GPU,
           second kicks off the transition so the browser doesn't skip it. */
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                iris.style.transition    = 'clip-path ' + ENTER_MS + 'ms ' + EASE_OUT;
                iris.style.clipPath      = 'circle(0% at 50% 50%)';
                iris.style.pointerEvents = 'none';
            });
        });
    }

    /* Only play the reveal on a real in-site navigation (a link click set the flag
       below before navigating). A cold refresh or direct visit has no flag, so the
       iris stays hidden at circle(0%) — no gold ring on refresh. */
    function maybeReveal() {
        var fromNav = false;
        try { fromNav = sessionStorage.getItem('bcs-pt-nav') === '1'; } catch (_) {}
        if (!fromNav) return;
        try { sessionStorage.removeItem('bcs-pt-nav'); } catch (_) {}
        revealPage();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            requestAnimationFrame(function () { requestAnimationFrame(maybeReveal); });
        });
    } else {
        requestAnimationFrame(function () { requestAnimationFrame(maybeReveal); });
    }

    /* Bfcache restore — browser back/forward from cache */
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
            iris.style.cssText = 'clip-path:circle(0% at 50% 50%);pointer-events:none;';
        }
    });

    /* ── Exit: expand from cursor outward ───────────────────────────── */
    document.addEventListener('click', function (e) {
        var anchor = e.target.closest('a[href]');
        if (!anchor) return;

        var href = anchor.getAttribute('href');
        if (!href) return;

        /* Skip: hash, javascript:, new-tab, modifier-key combos */
        if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
        if (anchor.target === '_blank') return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        /* Skip external links and same-URL navigations */
        try {
            var url = new URL(href, window.location.href);
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname &&
                url.search   === window.location.search) return;
        } catch (_) { return; }

        e.preventDefault();

        /* 1. Snap iris to cursor at closed state — no transition yet */
        iris.style.cssText = 'clip-path:circle(0% at ' + e.clientX + 'px ' + e.clientY + 'px);pointer-events:none;';

        /* 2. Force reflow so the browser registers the snap before we animate */
        iris.getBoundingClientRect();

        /* 3. Expand to full coverage from cursor */
        iris.style.transition    = 'clip-path ' + EXIT_MS + 'ms ' + EASE_IN;
        iris.style.clipPath      = 'circle(200% at ' + e.clientX + 'px ' + e.clientY + 'px)';
        iris.style.pointerEvents = 'all';

        /* Mark this as an in-site navigation so the next page plays the reveal wipe.
           Cleared as soon as it is consumed, so a later refresh won't replay it. */
        try { sessionStorage.setItem('bcs-pt-nav', '1'); } catch (_) {}

        /* 4. Navigate once the iris is fully opaque */
        var navigated = false;
        function navigate() {
            if (!navigated) { navigated = true; window.location.href = href; }
        }
        setTimeout(navigate, EXIT_MS + 20);
    }, false);

})();
