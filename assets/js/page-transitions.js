(function () {
    var iris = document.getElementById('bcs-pt-iris');
    if (!iris) return;

    var EXIT_MS = 240;

    /* Clean dark fade, no gold. The ENTER fade (revealing a page you navigated to)
       is driven purely in CSS via the .bcs-pt-entering class that nav-component.js
       adds before first paint — so a slow or failed load of this script can never
       trap the page under the overlay. JS here only drives the EXIT fade on a
       same-origin link click. A cold refresh or direct visit shows no overlay. */

    /* Bfcache restore — back/forward from cache: make sure the overlay is clear. */
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
            iris.classList.remove('bcs-pt-entering');
            iris.style.transition = 'none';
            iris.style.opacity = '0';
            iris.style.pointerEvents = 'none';
        }
    });

    /* ── Exit: fade the dark overlay in, then navigate ───────────────── */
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

        /* Flag the next page so it plays the dark enter-fade (consumed in
           nav-component.js). Cleared on read, so a later refresh won't replay it. */
        try { sessionStorage.setItem('bcs-pt-nav', '1'); } catch (_) {}

        iris.classList.remove('bcs-pt-entering');
        iris.style.transition    = 'opacity ' + EXIT_MS + 'ms ease';
        iris.style.opacity       = '1';
        iris.style.pointerEvents = 'all';

        /* Navigate once the overlay is fully opaque */
        var navigated = false;
        function navigate() {
            if (!navigated) { navigated = true; window.location.href = href; }
        }
        setTimeout(navigate, EXIT_MS + 20);
    }, false);

})();
