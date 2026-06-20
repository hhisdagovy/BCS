(function () {
    var iris = document.getElementById('bcs-pt-iris');
    if (!iris) return;

    /* 100px element × scale(50) = 5000px diameter.
       Covers the full diagonal of any 4K display, even from a corner click. */
    var SCALE    = 50;
    /* Exit: decisive — user tapped, page should respond immediately.
       Enter: cinematic — gold ring sweeps inward, page breathes into view. */
    var EXIT_MS  = 240;
    var ENTER_MS = 460;
    /* Exit accelerates hard (shutter snap); enter decelerates gradually (lens opening) */
    var EASE_IN  = 'cubic-bezier(0.7, 0, 1, 0.4)';
    var EASE_OUT = 'cubic-bezier(0.12, 1, 0.28, 1)';

    /* ── Enter: shrink from full-screen to nothing ───────────────────── */
    function revealPage() {
        /* Ensure iris is centred and full-size before starting the shrink */
        iris.style.cssText = 'top:50%;left:50%;transform:translate(-50%,-50%) scale(' + SCALE + ');pointer-events:all;';

        /* Two rAF frames: first commits the full-scale state to the GPU,
           second kicks off the transition so the browser doesn't skip it. */
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                iris.style.transition    = 'transform ' + ENTER_MS + 'ms ' + EASE_OUT;
                iris.style.transform     = 'translate(-50%,-50%) scale(0)';
                iris.style.pointerEvents = 'none';
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
        });
    } else {
        requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
    }

    /* Bfcache restore — browser back/forward from cache */
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
            iris.style.cssText = 'top:50%;left:50%;transform:translate(-50%,-50%) scale(0);pointer-events:none;';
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

        /* 1. Snap iris to cursor at scale(0) — no transition yet */
        iris.style.cssText = 'top:' + e.clientY + 'px;left:' + e.clientX +
                             'px;transform:translate(-50%,-50%) scale(0);pointer-events:none;';

        /* 2. Force reflow so the browser registers the snap before we animate */
        iris.getBoundingClientRect();

        /* 3. Expand to full coverage */
        iris.style.transition    = 'transform ' + EXIT_MS + 'ms ' + EASE_IN;
        iris.style.transform     = 'translate(-50%,-50%) scale(' + SCALE + ')';
        iris.style.pointerEvents = 'all';

        /* 4. Navigate once the iris is fully opaque */
        var navigated = false;
        function navigate() {
            if (!navigated) { navigated = true; window.location.href = href; }
        }
        setTimeout(navigate, EXIT_MS + 20);
    }, false);

})();
