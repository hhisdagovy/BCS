(function () {
    var overlay = document.getElementById('bcs-pt-overlay');
    if (!overlay) return;

    var EXIT_MS  = 380;
    var ENTER_MS = 540;
    var EASE_IN  = 'cubic-bezier(0.55, 0, 0.9, 0.4)';  /* exit: accelerates, feels decisive */
    var EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';    /* enter: decelerates, feels like a reveal */

    /* ── Enter: iris contracts from full-screen to nothing ─────────── */
    function revealPage() {
        overlay.style.background = 'radial-gradient(circle at 50% 50%, rgba(179,161,125,0.12) 0%, #050810 45%)';
        overlay.style.transition = 'clip-path ' + ENTER_MS + 'ms ' + EASE_OUT;
        overlay.style.clipPath   = 'circle(0px at 50% 50%)';
        overlay.style.pointerEvents = 'none';
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
        });
    } else {
        requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
    }

    /* Bfcache restore (browser back / forward) */
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
            overlay.style.transition  = 'none';
            overlay.style.clipPath    = 'circle(0px at 50% 50%)';
            overlay.style.pointerEvents = 'none';
        }
    });

    /* ── Exit: iris expands from the cursor position ────────────────── */
    document.addEventListener('click', function (e) {
        var anchor = e.target.closest('a[href]');
        if (!anchor) return;

        var href = anchor.getAttribute('href');
        if (!href) return;

        if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
        if (anchor.target === '_blank') return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        try {
            var url = new URL(href, window.location.href);
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname &&
                url.search   === window.location.search) return;
        } catch (_) { return; }

        e.preventDefault();

        var cx = e.clientX + 'px';
        var cy = e.clientY + 'px';

        /* Snap origin to cursor (invisible), then expand in next frame */
        overlay.style.transition  = 'none';
        overlay.style.clipPath    = 'circle(0px at ' + cx + ' ' + cy + ')';
        overlay.style.background  = 'radial-gradient(circle at ' + cx + ' ' + cy +
                                     ', rgba(179,161,125,0.12) 0%, #050810 40%)';

        requestAnimationFrame(function () {
            overlay.style.transition  = 'clip-path ' + EXIT_MS + 'ms ' + EASE_IN;
            overlay.style.clipPath    = 'circle(150vmax at ' + cx + ' ' + cy + ')';
            overlay.style.pointerEvents = 'all';
        });

        var navigated = false;
        function navigate() {
            if (!navigated) { navigated = true; window.location.href = href; }
        }
        setTimeout(navigate, EXIT_MS + 30);
    }, false);

})();
