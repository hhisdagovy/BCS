(function () {
    var placeholder = document.getElementById('footer-placeholder');
    if (!placeholder) return;

    var type = placeholder.getAttribute('data-footer-type') || 'standard-social';
    var scope = placeholder.getAttribute('data-footer-scope') || 'public';
    var base = placeholder.getAttribute('data-base') || '';

    var SOCIAL = [
        {
            label: 'TikTok',
            handle: '@bluechip.signals',
            href: 'https://www.tiktok.com/@bluechip.signals',
            path: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z'
        },
        {
            label: 'Instagram',
            handle: '@bluechip.signals',
            href: 'https://www.instagram.com/bluechip.signals/',
            path: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163C8.741 0 8.332.014 7.052.072 2.695.272.273 2.69.073 7.052.014 8.332 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.332 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z'
        },
        {
            label: 'X',
            handle: '@BCSignalsHQ',
            href: 'https://x.com/BCSignalsHQ',
            path: 'M18.244 2.25h3.308L14.325 10.51 22.823 21.75h-6.653l-5.21-6.817-5.964 6.817H1.687l7.73-8.835L1.25 2.25h6.822l4.71 6.231zm-1.161 17.52h1.833L7.082 4.126H5.115z'
        },
        {
            label: 'LinkedIn',
            handle: '/blue-chip-signals',
            href: 'https://www.linkedin.com/company/blue-chip-signals',
            path: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z'
        }
    ];

    var TELEGRAM_SUPPORT = {
        label: 'Support on Telegram',
        handle: '@BCSSupport',
        href: 'https://t.me/BCSSupport',
        path: 'M23.91 3.79L20.3 20.84c-.25 1.21-.98 1.5-2 .94l-5.5-4.07-2.66 2.57c-.3.3-.55.56-1.1.56-.72 0-.6-.27-.84-.95L6.3 13.7l-5.45-1.7c-1.18-.35-1.19-1.16.26-1.75l21.26-8.2c.97-.43 1.9.24 1.53 1.73z'
    };

    var SUPPORT_PHONE = { label: 'Support phone', display: '+1 (323) 405-7388', href: 'tel:+13234057388' };

    var FALLBACK_TICKERS = [
        { sym: 'SPY',  path: 'pages/signals/spy-signal'  },
        { sym: 'META', path: 'pages/signals/meta-signal' },
        { sym: 'AAPL', path: 'pages/signals/aapl-signal' },
        { sym: 'TSLA', path: 'pages/signals/tsla-signal' },
        { sym: 'NVDA', path: 'pages/signals/nvda-signal' },
        { sym: 'AMZN', path: 'pages/signals/amzn-signal' }
    ];

    var footer = document.createElement('footer');

    if (scope === 'member') {
        footer.innerHTML = buildMemberFooter(type, base);
        placeholder.parentNode.replaceChild(footer, placeholder);
        return;
    }

    footer.className = 'bcs-footer';
    footer.innerHTML = buildPublicFooter(base);
    placeholder.parentNode.replaceChild(footer, placeholder);
    wirePublicFooter(footer);

    /* ── Public footer ─────────────────────────────────────────────────── */

    function buildPublicFooter(base) {
        return '<div class="ff-inner">' +
            buildLede(base) +
            buildColumns(base) +
            buildFollow() +
            buildWordmark() +
            buildLegal(base) +
        '</div>' +
        /* Wrapped Flower 2 — horizontal, half clipped under the footer edge */
        '<div class="ff-floral" aria-hidden="true">' +
            '<img src="' + base + 'assets/images/ornaments/wrapped-flower-2-h.webp" ' +
                'alt="" width="1400" height="427" decoding="async" loading="lazy">' +
        '</div>';
    }

    function buildLede(base) {
        var lede = '<div class="ff-lede">' +
            '<h2 class="ff-headline">Ready when the bell rings.</h2>' +
            '<p class="ff-sub">Real-time options signals on 6 large-cap tickers, sent to Telegram the moment the Algo confirms them. The full track record, the risk tools, and every entry we have ever posted.</p>' +
            '<div class="ff-lede-actions">' +
                '<a class="ff-btn" href="' + base + 'pricing">See plans</a>' +
                '<a class="ff-btn ff-btn-quiet" href="' + base + 'track-record">Track record</a>' +
            '</div>' +
        '</div>';

        // briefings.html already carries a full subscribe section. Do not repeat it.
        if (document.getElementById('bd-subscribe-form')) {
            return '<div class="ff-top ff-top-solo">' + lede + '</div>';
        }

        var news = '<form class="ff-news" id="ff-news-form" novalidate>' +
            '<span class="ff-eyebrow">Briefing Desk</span>' +
            '<p class="ff-news-copy">One email each trading day. The morning setup and the post-market read, written by the desk.</p>' +
            '<div class="ff-news-row">' +
                '<input type="email" id="ff-news-email" placeholder="you@email.com" autocomplete="email" required aria-label="Email address">' +
                '<button type="submit" id="ff-news-submit">Join</button>' +
            '</div>' +
            '<p class="ff-news-msg" id="ff-news-msg" role="status" aria-live="polite"></p>' +
            '<p class="ff-news-note">Free. Unsubscribe anytime. Educational market context, not personalized investment advice.</p>' +
        '</form>';

        return '<div class="ff-top">' + lede + news + '</div>';
    }

    function buildColumns(base) {
        var manifest = (typeof window !== 'undefined' && window.BCS_NAV_MANIFEST) ||
            (typeof getNavManifest === 'function' ? getNavManifest() : null);
        var tickers = (manifest && manifest.stocks) || FALLBACK_TICKERS;

        var groups = [
            {
                title: 'Platform',
                links: [
                    { label: 'Track Record',  href: 'track-record' },
                    { label: 'Briefings',     href: 'briefings' },
                    { label: 'Pricing',       href: 'pricing' },
                    { label: 'Roadmap',       href: 'roadmap' },
                    { label: 'Book a Demo',   href: 'book-demo' }
                ]
            },
            {
                title: 'Equities',
                links: tickers.map(function (s) {
                    return { label: s.sym, href: s.path };
                })
            },
            {
                title: 'Company',
                links: [
                    { label: 'Our Story',     href: 'about' },
                    { label: 'Due Diligence', href: 'about/due-diligence' },
                    { label: 'FAQ',           href: 'faq' },
                    { label: 'Contact',       href: 'contact' }
                ]
            },
            {
                title: 'Account',
                links: [
                    { label: 'Sign In',       href: 'login' },
                    { label: 'Get Access',    href: 'pricing' },
                    { label: 'Dashboard',     href: 'dashboard' }
                ]
            },
            {
                title: 'Legal',
                links: [
                    { label: 'Risk Disclaimer', href: 'disclaimer' },
                    { label: 'Terms',           href: 'terms' },
                    { label: 'Privacy',         href: 'privacy' },
                    { label: 'Refund Policy',   href: 'refund' },
                    { label: 'Cancellation',    href: 'cancellation' }
                ]
            }
        ];

        var cols = groups.map(function (group) {
            var items = group.links.map(function (link) {
                return '<li><a href="' + base + link.href + '">' + link.label + '</a></li>';
            }).join('');
            return '<div class="ff-col">' +
                '<span class="ff-eyebrow">' + group.title + '</span>' +
                '<ul>' + items + '</ul>' +
            '</div>';
        }).join('');

        // Not a <nav> element: global.css styles bare `nav` as the fixed site bar.
        return '<div class="ff-cols" role="navigation" aria-label="Footer">' + cols + '</div>';
    }

    function buildFollow() {
        var links = SOCIAL.map(function (s) {
            return '<a class="ff-social" href="' + s.href + '" target="_blank" rel="noopener" aria-label="' + s.label + '">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="' + s.path + '"></path></svg>' +
                '<span>' + s.handle + '</span>' +
            '</a>';
        }).join('');

        var trust = '<div class="ff-trust">' +
            '<a class="ff-trust-link" href="https://www.trustpilot.com/review/bluechipsignals.online" target="_blank" rel="noopener">Trustpilot reviews</a>' +
            '<a class="ff-badge" href="https://saasbrowser.com/en/saas/1222483/blue-chip-signals" target="_blank" rel="noopener" aria-label="Found on SaaS Browser">' +
                '<img src="https://static-files.saasbrowser.com/saas-browser-badge-16.svg" alt="Blue Chip Signals on SaaS Browser" width="156" height="20" loading="lazy" decoding="async">' +
            '</a>' +
        '</div>';

        var support = '<div class="ff-support">' +
            '<span class="ff-eyebrow">Support</span>' +
            '<div class="ff-social-row">' +
                '<a class="ff-social" href="' + TELEGRAM_SUPPORT.href + '" target="_blank" rel="noopener" aria-label="' + TELEGRAM_SUPPORT.label + '">' +
                    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="' + TELEGRAM_SUPPORT.path + '"></path></svg>' +
                    '<span>' + TELEGRAM_SUPPORT.handle + '</span>' +
                '</a>' +
                '<a class="ff-social" href="' + SUPPORT_PHONE.href + '" aria-label="' + SUPPORT_PHONE.label + '">' +
                    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.24.2 2.45.57 3.57a1 1 0 01-.25 1.02l-2.2 2.2z"></path></svg>' +
                    '<span>' + SUPPORT_PHONE.display + '</span>' +
                '</a>' +
            '</div>' +
        '</div>';

        return '<div class="ff-follow">' +
            '<span class="ff-eyebrow">Follow</span>' +
            '<div class="ff-social-row">' + links + '</div>' +
            support +
            trust +
        '</div>';
    }

    function buildWordmark() {
        return '<div class="ff-mark">' +
            '<span class="ff-mark-text" aria-hidden="true">BLUE CHIP SIGNALS</span>' +
            '<button type="button" class="ff-totop" id="ff-totop" aria-label="Back to top">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
                    '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0l-6 6m6-6l6 6"></path>' +
                '</svg>' +
            '</button>' +
        '</div>';
    }

    function buildLegal(base) {
        return '<div class="ff-legal">' +
            '<p>Blue Chip Signals LLC is not registered with the SEC, FINRA, or CFTC as an investment adviser or broker-dealer, and is not a fiduciary. Signals and guides are educational market ideas, not personalized investment advice. Options trading involves substantial risk, including the possible loss of your entire invested capital. Past performance is not an indicator of future results. Read the full <a href="' + base + 'disclaimer">Risk Disclaimer</a>.</p>' +
            '<div class="ff-base">' +
                '<span>&copy; 2026 Blue Chip Signals LLC</span>' +
                '<a href="' + base + 'legal">Legal Center</a>' +
            '</div>' +
        '</div>';
    }

    /* ── Behavior ──────────────────────────────────────────────────────── */

    function wirePublicFooter(root) {
        var toTop = root.querySelector('#ff-totop');
        if (toTop) {
            toTop.addEventListener('click', function () {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        var form = root.querySelector('#ff-news-form');
        if (!form) return;

        var email = form.querySelector('#ff-news-email');
        var submit = form.querySelector('#ff-news-submit');
        var msg = form.querySelector('#ff-news-msg');

        function setMsg(text, kind) {
            msg.textContent = text;
            msg.className = 'ff-news-msg' + (kind ? ' ' + kind : '');
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var value = email.value.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                setMsg('Enter a valid email address.', 'err');
                return;
            }
            submit.disabled = true;
            setMsg('Adding you to the desk...', '');

            import('/src/lib/supabase-browser.js').then(function (mod) {
                return mod.getSupabase();
            }).then(function (supabase) {
                return supabase.from('briefing_desk_subscribers')
                    .insert({ email: value, source: 'site_footer' });
            }).then(function (res) {
                var error = res && res.error;
                if (error) {
                    // 23505 = unique violation: already subscribed.
                    if (error.code === '23505' || /duplicate/i.test(error.message || '')) {
                        setMsg("You are already on the list. See you at the open.", 'ok');
                        form.reset();
                        return;
                    }
                    throw error;
                }
                setMsg('You are in. The next briefing lands in your inbox.', 'ok');
                form.reset();
            }).catch(function () {
                setMsg('Something went wrong. Try again in a moment.', 'err');
            }).then(function () {
                submit.disabled = false;
            });
        });
    }

    /* ── Member footer (unchanged compact bar) ─────────────────────────── */

    function buildMemberFooter(type, base) {
        return '<div class="footer-shell">' + buildCopy(type, base) + buildActions() + '</div>';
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
        var social = '<div class="footer-social">' + SOCIAL.map(function (s) {
            return '<a href="' + s.href + '" target="_blank" rel="noopener" aria-label="' + s.label + '">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="width:1em;height:1em;display:inline-block;vertical-align:-0.125em;">' +
                    '<path fill="currentColor" d="' + s.path + '"></path>' +
                '</svg>' +
            '</a>';
        }).join('') +
            '<a href="' + TELEGRAM_SUPPORT.href + '" target="_blank" rel="noopener" aria-label="' + TELEGRAM_SUPPORT.label + '">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="width:1em;height:1em;display:inline-block;vertical-align:-0.125em;">' +
                    '<path fill="currentColor" d="' + TELEGRAM_SUPPORT.path + '"></path>' +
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
