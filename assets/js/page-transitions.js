(function () {
    var overlay = document.getElementById('bcs-pt-overlay');
    if (!overlay) return;

    var EXIT_MS  = 240;
    var ENTER_MS = 380;
    var EASE     = 'cubic-bezier(0.22,1,0.36,1)';

    /* ── Enter: fade the curtain out + trigger gold scan line ──────── */
    function revealPage() {
        overlay.classList.add('bcs-pt-revealing');
        overlay.style.transition = 'opacity ' + ENTER_MS + 'ms ' + EASE;
        overlay.style.opacity = '0';
        overlay.style.pointerEvents = 'none';
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
        });
    } else {
        requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
    }

    /* Bfcache restore (browser back / forward button) */
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
            overlay.style.transition = 'none';
            overlay.style.opacity = '0';
            overlay.style.pointerEvents = 'none';
        }
    });

    /* ── Exit: fade the curtain in, then navigate ───────────────────── */
    document.addEventListener('click', function (e) {
        var anchor = e.target.closest('a[href]');
        if (!anchor) return;

        var href = anchor.getAttribute('href');
        if (!href) return;

        /* Skip: hash-only, javascript:, modifier-key combos, new-tab */
        if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
        if (anchor.target === '_blank') return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        /* Skip external links and same-page URL changes */
        try {
            var url = new URL(href, window.location.href);
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname &&
                url.search  === window.location.search) return;
        } catch (_) { return; }

        e.preventDefault();

        var navigated = false;
        function navigate() {
            if (!navigated) { navigated = true; window.location.href = href; }
        }

        overlay.classList.remove('bcs-pt-revealing');
        overlay.style.transition = 'opacity ' + EXIT_MS + 'ms ' + EASE;
        overlay.style.opacity = '1';
        overlay.style.pointerEvents = 'all';

        /* Navigate after the exit curtain is fully opaque */
        setTimeout(navigate, EXIT_MS + 30);
    }, false);

})();
