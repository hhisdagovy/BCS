(function () {
    var placeholder = document.getElementById('footer-placeholder');
    if (!placeholder) return;

    var type = placeholder.getAttribute('data-footer-type') || 'standard-social';
    var base = placeholder.getAttribute('data-base') || '';

    var footer = document.createElement('footer');
    footer.innerHTML = buildFooter(type, base);
    placeholder.parentNode.replaceChild(footer, placeholder);

    function buildFooter(type, base) {
        var copy = buildCopy(type, base);
        var actions = buildActions();

        return '<div class="footer-shell">' + copy + actions + '</div>';
    }

    function buildCopy(type, base) {
        var parts = [
            '<span>&copy; 2026 Blue Chip Signals. All rights reserved.</span>',
            '<a href="' + base + 'legal">Terms &amp; Legal</a>'
        ];

        if (type === 'back-to-home') {
            parts.push('<a href="' + base + 'index">Back to Home</a>');
        }

        return '<div class="footer-copy">' +
            parts.join('<span class="footer-separator" aria-hidden="true">|</span>') +
        '</div>';
    }

    function buildActions() {
        var svgOpen = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="width:1em;height:1em;display:inline-block;vertical-align:-0.125em;">';
        var social = '<div class="footer-social">' +
            '<a href="https://www.tiktok.com/@bluechip.signals" target="_blank" aria-label="TikTok">' +
                svgOpen +
                    '<path fill="currentColor" d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"></path>' +
                '</svg>' +
            '</a>' +
            '<a href="https://www.instagram.com/bluechip.signals/" target="_blank" aria-label="Instagram">' +
                svgOpen +
                    '<path fill="currentColor" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163C8.741 0 8.332.014 7.052.072 2.695.272.273 2.69.073 7.052.014 8.332 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.332 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"></path>' +
                '</svg>' +
            '</a>' +
            '<a href="https://x.com/BCSignalsHQ" target="_blank" aria-label="X">' +
                svgOpen +
                    '<path fill="currentColor" d="M18.244 2.25h3.308L14.325 10.51 22.823 21.75h-6.653l-5.21-6.817-5.964 6.817H1.687l7.73-8.835L1.25 2.25h6.822l4.71 6.231zm-1.161 17.52h1.833L7.082 4.126H5.115z"></path>' +
                '</svg>' +
            '</a>' +
            '<a href="https://www.linkedin.com/company/blue-chip-signals" target="_blank" aria-label="LinkedIn">' +
                svgOpen +
                    '<path fill="currentColor" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z"></path>' +
                '</svg>' +
            '</a>' +
        '</div>';
        var trust = '<div class="footer-trust">' +
            '<a class="footer-trust-link" href="https://www.trustpilot.com/review/bluechipsignals.online" target="_blank" rel="noopener" aria-label="Trustpilot reviews">' +
                '<span class="footer-trust-icon footer-trustpilot-icon" aria-hidden="true">' +
                    '<svg viewBox="0 0 24 24" focusable="false">' +
                        '<path fill="currentColor" d="M12 2.25l2.938 5.953 6.562.954-4.75 4.63 1.121 6.535L12 17.232l-5.871 3.09 1.121-6.535-4.75-4.63 6.562-.954L12 2.25z"></path>' +
                    '</svg>' +
                '</span>' +
                '<span>Trustpilot</span>' +
            '</a>' +
            '<div class="footer-badge">' +
                '<a href="https://saasbrowser.com/en/saas/1222483/blue-chip-signals" target="_blank" rel="noopener" aria-label="Found on SaaS Browser">' +
                    '<img src="https://static-files.saasbrowser.com/saas-browser-badge-16.svg" alt="Blue Chip Signals - SaaS Browser" width="156" height="20" loading="lazy" decoding="async">' +
                '</a>' +
            '</div>' +
        '</div>';

        return '<div class="footer-actions">' + social + trust + '</div>';
    }
})();
