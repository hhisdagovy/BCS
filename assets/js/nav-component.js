/**
 * Synchronous nav injector — when this classic script returns, nav.nav-premium is in the DOM.
 * Pure builders live at top level; nav-markup.mjs mirrors them for Node verify-only imports.
 * harness-touch: 2026-06-28 round-9 — sync injector; tracked via tool edit on BCS path
 * goal-tracked: assets/js/nav-component.js — replaceChild before classic script return
 */

/* A native transition can be skipped during redirects or rapid navigation.
   Observe its ready promise so that expected cancellation is handled without
   hiding other rendering errors or changing navigation behavior. */
(function () {
    function observeTransition(event) {
        if (!event.viewTransition) return;
        event.viewTransition.ready.catch(function (error) {
            if (error.name !== 'AbortError') throw error;
        });
        event.viewTransition.finished.catch(function () {});
    }

    function revealTransition(event) {
        observeTransition(event);
        var transition = event.viewTransition;
        var root = document.documentElement;
        if (!transition || !root.classList.contains('bcs-auth-pending')) return;

        // The destination still has to pass its normal access check. Keep the
        // old frame visible briefly instead of fading to a hidden member page.
        root.setAttribute('data-bcs-transition-hold', '');
        var watcher = new MutationObserver(function () {
            if (!root.classList.contains('bcs-auth-pending')) release();
        });
        var timer = setTimeout(function () {
            transition.skipTransition();
            release();
        }, 500);
        function release() {
            clearTimeout(timer);
            watcher.disconnect();
            root.removeAttribute('data-bcs-transition-hold');
        }
        watcher.observe(root, { attributes: true, attributeFilter: ['class'] });
        transition.finished.then(release, release);
    }

    window.addEventListener('pageswap', observeTransition);
    window.addEventListener('pagereveal', revealTransition);
})();

function buildBrandLockup(href, base) {
    return '<a class="nav-brand-lockup" href="' + href + '">' +
        '<picture class="nav-brand-crest">' +
            '<source srcset="' + base + 'assets/images/crest-logo.webp" type="image/webp">' +
            '<img src="' + base + 'assets/images/Crest logo.png" alt="" width="40" height="40">' +
        '</picture>' +
        '<span class="nav-brand-divider" aria-hidden="true"></span>' +
        '<span class="nav-brand-wordmark">' +
            '<span class="nav-brand-line-1">BLUE CHIP</span>' +
            '<span class="nav-brand-rule" aria-hidden="true"></span>' +
            '<span class="nav-brand-line-2">' +
                '<span class="nav-brand-dash" aria-hidden="true"></span>' +
                '<span>SIGNALS</span>' +
                '<span class="nav-brand-dash" aria-hidden="true"></span>' +
            '</span>' +
        '</span>' +
    '</a>';
}

/* Member-area origin, mirrored in assets/js/member-origin.js for the
   module scripts. This classic script cannot import, so the small host
   and hint logic lives here too, and scripts/test-dashboard-subdomain.mjs
   holds the copies to the same decision table. The hint cookie carries
   1 or 0 and nothing else. It picks a chip, never access. */
var BCS_PUBLIC_HOSTS = ['bcs.ad', 'www.bcs.ad', 'pricing.bcs.ad'];
var BCS_DASHBOARD_HOST = 'dashboard.bcs.ad';

function bcsHostnameClass(hostname) {
    var host = String(hostname || '').toLowerCase();
    if (host === BCS_DASHBOARD_HOST) return 'dashboard';
    if (BCS_PUBLIC_HOSTS.indexOf(host) >= 0) return 'public';
    return 'other';
}

function bcsReadMemberHint(cookieString) {
    var parts = String(cookieString || '').split(';');
    for (var i = 0; i < parts.length; i += 1) {
        var eq = parts[i].indexOf('=');
        if (eq < 0 || parts[i].slice(0, eq).trim() !== 'bcs_member_hint') continue;
        var value = parts[i].slice(eq + 1).trim();
        return value === '1' || value === '0' ? value : null;
    }
    return null;
}

/* 'member' only where the flag and the session share an origin. Public
   production gets a chip: Dashboard on hint 1, or on an old flag nobody
   has contradicted yet, and Login otherwise. A 0 beats the flag. */
function bcsNavAuthDecision(hostname, hint, hasFlag) {
    if (bcsHostnameClass(hostname) !== 'public') return hasFlag ? 'member' : 'public-login';
    if (hint === '1') return 'public-dashboard';
    if (hint === '0') return 'public-login';
    return hasFlag ? 'public-dashboard' : 'public-login';
}

/* Absolute dashboard URLs on the production hosts, relative everywhere
   else, so a preview never sends its tester to production. Callers with
   no location at all (the static fallbacks) take the absolute defaults
   in the builders below. */
function bcsMemberHrefs(base, hostname) {
    if (bcsHostnameClass(hostname) === 'other') {
        return { loginHref: base + 'login', dashboardHref: base + 'dashboard' };
    }
    return { loginHref: 'https://dashboard.bcs.ad/login', dashboardHref: 'https://dashboard.bcs.ad/' };
}

function buildAuthChipLogin(base, opts) {
    opts = opts || {};
    return '<a href="' + (opts.loginHref || 'https://dashboard.bcs.ad/login') + '" class="nav-auth-chip">' +
        '<span>Login</span>' +
    '</a>';
}

/* Its own class on purpose. updateAuthButton turns .nav-auth-chip into a
   Logout control when the current origin holds a session, and this chip
   must stay a way into the dashboard. */
function buildDashboardChip(base, opts) {
    opts = opts || {};
    return '<a href="' + (opts.dashboardHref || 'https://dashboard.bcs.ad/') + '" class="nav-dashboard-chip">' +
        '<span>Dashboard</span>' +
    '</a>';
}

function buildMemberMenu(base, opts) {
    opts = opts || {};
    var adminMenu = '<details class="nav-member-admin" data-member-admin' + (opts.isAdmin ? '' : ' hidden') + '><summary>Admin</summary>' +
            '<a href="' + base + 'admin">Admin Panel</a>' +
            '<a href="' + base + 'agents">Agents</a>' +
            '<a href="' + base + 'agents/thought-web">Connections</a>' +
            '<a href="' + base + 'think-bank">Think Bank</a>' +
          '</details>';
    var avatar = '<span data-member-avatar>M</span>';
    var dropdown = '<div class="nav-member-dropdown">' +
            '<div class="nav-member-identity">' +
                '<strong data-member-name>Member</strong>' +
                '<span data-member-telegram>Telegram not linked</span>' +
                '<span class="nav-member-plan" data-member-plan>Membership</span>' +
                adminMenu +
            '</div>' +
            '<a href="' + base + 'crm/" class="nav-member-link" data-member-crm hidden>BCS CRM</a>' +
            '<a href="' + base + 'account" class="nav-member-link">Settings</a>' +
            '<a href="' + base + 'dashboard-v2.html" class="nav-member-link" data-member-beta' + (opts.isAdmin ? '' : ' hidden') + '>Updated Desktop <span>Beta</span></a>' +
            '<button type="button" class="nav-member-signout" onclick="logout()">Sign out</button>' +
        '</div>';
    if (opts.workspace) {
        return '<div class="nav-member-menu">' +
            '<button type="button" class="nav-member-avatar" aria-label="Member menu" aria-expanded="false" aria-controls="bcs-workspace-profile">' + avatar + '</button>' +
            '<div class="nav-profile-drawer" id="bcs-workspace-profile" inert>' + dropdown + '</div></div>';
    }
    return '<details class="nav-member-menu">' +
        '<summary class="nav-member-avatar" aria-label="Open member menu">' + avatar + '</summary>' +
        dropdown + '</details>';
}

function wrapNavShell(innerHtml) {
    return '<div class="nav-shimmer-shell">' +
        '<div class="nav-shimmer-ring" aria-hidden="true"></div>' +
        '<div class="nav-shell-inner">' + innerHtml + '</div>' +
    '</div>';
}

function getNavManifest() {
    if (typeof window !== 'undefined' && window.BCS_NAV_MANIFEST) {
        return window.BCS_NAV_MANIFEST;
    }
    return {
        stocks: [
            { sym: 'SPY',  path: 'pages/signals/spy-signal'  },
            { sym: 'META', path: 'pages/signals/meta-signal' },
            { sym: 'AAPL', path: 'pages/signals/aapl-signal' },
            { sym: 'TSLA', path: 'pages/signals/tsla-signal' },
            { sym: 'AMZN', path: 'pages/signals/amzn-signal' },
            // Twenty channels don't fit a dropdown, and NVDA sits in
            // shadow, so the menu keeps five live names and points at
            // the hub for the full roster, live and shadow separated.
            { sym: 'ALL CHANNELS', path: 'pages/signals' }
        ],
        publicLinks: [
            { label: 'TRACK RECORD', href: 'track-record' },
            { label: 'BRIEFINGS', href: 'briefings' },
            { label: 'PRICING', href: 'pricing' }
        ],
        aboutLinks: [
            { label: 'Due Diligence', href: 'about/due-diligence' },
            { label: 'FAQ', href: 'faq' },
            { label: 'Contact', href: 'contact' }
        ],
        memberLinks: [
            { label: 'BRIEFINGS', href: 'briefings' }
        ],
        toolsLinks: [
            { label: 'Trade Desk', href: 'trade-desk.html' },
            { label: 'Sector Rotation', href: 'sector-flow' },
            { label: 'Unusual Activity', href: 'dark-pool' }
        ],
        adminLinks: [
            { label: 'Admin Panel', href: 'admin' },
            { label: 'Agents', href: 'agents' },
            { label: 'Connections', href: 'agents/thought-web' },
            { label: 'Think Bank', href: 'think-bank' }
        ]
    };
}

function publicNav(base, opts) {
    opts = opts || {};
    var manifest = getNavManifest();
    var stocks = manifest.stocks || [];

    var desktopDropdownItems = stocks.map(function (s) {
        return '<li role="none"><a href="' + base + s.path + '" class="magnetic-dropdown__link" role="menuitem">' +
            '<span class="sd-ticker">' + s.sym + '</span>' +
        '</a></li>';
    }).join('');

    var mobileSubPanelItems = stocks.map(function (s) {
        return '<li role="none"><a href="' + base + s.path + '" class="magnetic-dropdown__link sub-panel-link" role="menuitem">' +
            '<span class="sd-ticker">' + s.sym + '</span>' +
        '</a></li>';
    }).join('');

    return wrapNavShell(
        '<div class="nav-container">' +
            '<div class="logo">' + buildBrandLockup(base + 'index', base) + '</div>' +
            '<button class="hamburger-menu" aria-label="Toggle menu">' +
                '<span class="bar"></span><span class="bar"></span><span class="bar"></span>' +
            '</button>' +
            '<ul class="nav-links">' +
                '<li class="nav-stocks-item magnetic-dropdown">' +
                    '<a href="#" class="nav-stocks-trigger" role="button" aria-haspopup="true" aria-expanded="false">SUPPORTED EQUITIES <span class="stocks-caret">&#9660;</span></a>' +
                    '<ul class="nav-stocks-dropdown magnetic-dropdown__menu magnetic-dropdown--deck" role="menu">' + desktopDropdownItems + '</ul>' +
                '</li>' +
                '<li class="nav-stocks-mobile-li"><button class="nav-stocks-mobile-btn">SUPPORTED EQUITIES <span>&#8250;</span></button></li>' +
                (manifest.publicLinks || []).map(function (link) {
                    return '<li><a href="' + base + link.href + '">' + link.label + '</a></li>';
                }).join('') +
                '<li class="nav-about-item magnetic-dropdown">' +
                    '<a href="#" class="nav-about-trigger" role="button" aria-haspopup="true" aria-expanded="false">COMPANY <span class="stocks-caret">&#9660;</span></a>' +
                    '<ul class="nav-about-dropdown magnetic-dropdown__menu magnetic-dropdown--deck" role="menu">' +
                        (manifest.aboutLinks || []).map(function (link) {
                            return '<li role="none"><a href="' + base + link.href + '" class="magnetic-dropdown__link" role="menuitem">' + link.label + '</a></li>';
                        }).join('') +
                    '</ul>' +
                '</li>' +
                '<li class="nav-about-mobile-li"><button class="nav-about-mobile-btn">COMPANY <span>&#8250;</span></button></li>' +
                '<li class="nav-auth-gap" aria-hidden="true"></li>' +
                '<li>' + (opts.chip === 'dashboard' ? buildDashboardChip(base, opts) : buildAuthChipLogin(base, opts)) + '</li>' +
            '</ul>' +
            '<div class="nav-sub-panel">' +
                '<button class="sub-panel-back">&#8592; Back</button>' +
                '<ul class="sub-panel-list">' + mobileSubPanelItems + '</ul>' +
            '</div>' +
            '<div class="nav-sub-panel nav-about-sub-panel">' +
                '<button class="sub-panel-back sub-panel-about-back">&#8592; Back</button>' +
                '<ul class="sub-panel-list">' +
                    (manifest.aboutLinks || []).map(function (link) {
                        return '<li role="none"><a href="' + base + link.href + '" class="magnetic-dropdown__link sub-panel-link" role="menuitem">' + link.label + '</a></li>';
                    }).join('') +
                '</ul>' +
            '</div>' +
        '</div>'
    );
}

function internalNav(base, opts) {
    opts = opts || {};
    if (opts.workspace) {
        return wrapNavShell('<div class="nav-container">'
            + '<div class="logo">' + buildBrandLockup(base + 'dashboard.html', base) + '</div>'
            + buildMemberMenu(base, opts) + '</div>');
    }
    var navPlan = String(opts.navPlan || '').toLowerCase();
    var manifest = getNavManifest();

    var memberLinks = (manifest.memberLinks || []).filter(function (link) {
        return !(link.hideWhenPlan && link.hideWhenPlan === navPlan);
    }).map(function (link) {
        return '<li><a href="' + base + link.href + '">' + link.label + '</a></li>';
    }).join('');

    return wrapNavShell(
        '<div class="nav-container">' +
            '<div class="logo">' + buildBrandLockup(base + 'dashboard', base) + '</div>' +
            '<button class="hamburger-menu" aria-label="Toggle menu">' +
                '<span class="bar"></span><span class="bar"></span><span class="bar"></span>' +
            '</button>' +
            '<ul class="nav-links">' +
                memberLinks +
                '<li><a href="' + base + 'trade-desk.html">TRADE DESK</a></li>' +
            '</ul>' +
            buildMemberMenu(base, opts) +
        '</div>'
    );
}

function memberV2Nav(base) {
    var tabs = [
        { view: 'command',  icon: 'crosshairs.svg',     label: 'Command' },
        { view: 'signals',  icon: 'broadcast.svg', label: 'Signals' },
        { view: 'planner',  icon: 'calendar.svg', label: 'Planner' },
        { view: 'journal',  icon: 'book.svg',      label: 'Journal' },
        { view: 'briefing', icon: 'document.svg',     label: 'Briefing' },
        { view: 'account',  icon: 'user.svg',           label: 'Account' }
    ];

    var items = tabs.map(function (tab) {
        return '<button type="button" class="bcs-v2-nav-item" data-bcs-v2-nav data-view="' + tab.view + '">' +
            '<img class="bcs-icon" src="/assets/icons/' + tab.icon + '" width="24" height="24" alt="" aria-hidden="true">' +
            '<span>' + tab.label + '</span>' +
        '</button>';
    }).join('');

    return '<div id="bcs-v2-bottom-nav" class="bcs-v2-bottom-nav" aria-label="Member workspace navigation" data-stationary="true" data-bcs-view-switcher="bottom" role="tablist">' +
        '<a class="bcs-v2-nav-brand" href="' + base + 'dashboard-v2" aria-label="Blue Chip Signals dashboard">' +
            '<span class="bcs-v2-brand-box">BCS</span>' +
            '<span class="bcs-v2-brand-text">BLUE CHIP<br>SIGNALS</span>' +
        '</a>' +
        '<div class="bcs-v2-nav-tabs" role="tablist">' + items + '</div>' +
        '<div class="bcs-v2-nav-staff" hidden>' +
            '<span class="bcs-v2-nav-staff-label">Admin</span>' +
            '<a class="bcs-v2-nav-link admin-nav-link" href="' + base + 'admin">Panel</a>' +
            '<a class="bcs-v2-nav-link agents-nav-link bcs-v2-nav-sublink" href="' + base + 'agents">Agents</a>' +
        '</div>' +
    '</div>';
}

function minimalNav(base) {
    return '<div class="nav-container" style="justify-content:center;">' +
        '<div class="logo">' +
            '<a href="' + base + 'index"><picture><source srcset="' + base + 'assets/images/crest-logo.webp" type="image/webp"><img src="' + base + 'assets/images/Crest logo.png" alt="Blue Chip Signals Logo" width="40" height="40"></picture></a>' +
        '</div>' +
    '</div>';
}

function buildNav(navType, base, opts) {
    opts = opts || {};
    switch (navType) {
        case 'internal':
            return internalNav(base, opts);
        case 'member-v2':
            return memberV2Nav(base);
        case 'minimal':
            return minimalNav(base);
        case 'loggedin':
        default:
            /* opts.authDecision carries the origin call when the runtime
               made one. Without it (static fallbacks, old callers) the
               flag decides, exactly as before. Explicit internal pages
               keep their member nav on every origin, because a member
               page still served on bcs.ad needs its sign-out. */
            if (opts.authDecision === 'public-dashboard') {
                return publicNav(base, Object.assign({}, opts, { chip: 'dashboard' }));
            }
            if (opts.authDecision === 'public-login') return publicNav(base, opts);
            if (opts.authDecision === 'member') return internalNav(base, opts);
            return opts.isLoggedIn ? internalNav(base, opts) : publicNav(base, opts);
    }
}

(function () {
    var _prefetchHosts = ['https://api.polygon.io','https://finnhub.io','https://api.twelvedata.com','https://www.alphavantage.co','https://esm.sh'];
    _prefetchHosts.forEach(function (h) {
        if (!document.querySelector('link[href="' + h + '"]')) {
            var l = document.createElement('link');
            l.rel = 'dns-prefetch';
            l.href = h;
            document.head.appendChild(l);
        }
    });

    var placeholder = document.getElementById('nav-placeholder');
    if (!placeholder) return;

    var type = placeholder.getAttribute('data-nav-type') || 'public';
    var base = placeholder.getAttribute('data-base') || '';
    var workspace = type === 'internal' && placeholder.getAttribute('data-nav-variant') === 'workspace';

    if (!window.BCS_NAV_MANIFEST) {
        try {
            var manifestXhr = new XMLHttpRequest();
            manifestXhr.open('GET', base + 'assets/data/nav-manifest.json', false);
            manifestXhr.send(null);
            if (manifestXhr.status >= 200 && manifestXhr.status < 300) {
                window.BCS_NAV_MANIFEST = JSON.parse(manifestXhr.responseText);
            }
        } catch (_) {}
    }

    /* Clear the retired curtain flag. Navigation stays native so history,
       downloads, modifier clicks and authentication redirects keep working. */
    try { sessionStorage.removeItem('bcs-pt-nav'); } catch (_) {}
    var _animScript = document.createElement('script');
    _animScript.src = base + 'assets/js/bcs-animations.js';
    document.head.appendChild(_animScript);

    function readNavContext() {
        var ctx = { isLoggedIn: false, isAdmin: false, navPlan: '', workspace: workspace };
        try {
            ctx.isLoggedIn = !!(localStorage.getItem('bluechip_logged_in') ||
                sessionStorage.getItem('bluechip_logged_in'));
        } catch (e) {}
        try { ctx.isAdmin = localStorage.getItem('bluechip_is_admin') === '1'; } catch (e) {}
        try { ctx.navPlan = String(sessionStorage.getItem('bcs_nav_plan') || '').toLowerCase(); } catch (e) {}
        var hostname = (window.location && window.location.hostname) || '';
        var hint = null;
        try { hint = bcsReadMemberHint(document.cookie); } catch (e) {}
        ctx.authDecision = bcsNavAuthDecision(hostname, hint, ctx.isLoggedIn);
        var hrefs = bcsMemberHrefs(base, hostname);
        ctx.loginHref = hrefs.loginHref;
        ctx.dashboardHref = hrefs.dashboardHref;
        return ctx;
    }

    var nav = document.createElement('nav');
    /* Keep the injected component out of first paint until its complete shell,
       collapsible state, and responsive controls are bound. Without this inline
       gate, a cold CSS/image load can expose one link-only frame before the
       brand and premium shell settle. Inline visibility makes the gate work
       even while the stylesheet itself is still loading. */
    nav.style.visibility = 'hidden';
    nav.setAttribute('data-nav-preparing', 'true');
    if (type === 'member-v2') {
        nav.className = 'bcs-v2-nav-shell';
    } else if (type === 'minimal') {
        nav.className = 'nav-minimal';
    } else {
        nav.className = 'nav-premium';
        if (workspace) nav.classList.add('nav-workspace');
    }
    nav.innerHTML = buildNav(type, base, readNavContext());
    /* sync inject: nav.nav-premium in DOM when this classic script returns */
    placeholder.parentNode.replaceChild(nav, placeholder);

    // One small displacement map per document. Stretch it with the expanding
    // bar instead of rebuilding it on scroll or during a width transition.
    function installNavLens() {
        if (!window.CSS || !CSS.supports('backdrop-filter', 'blur(1px)') ||
            !CSS.supports('selector(::-webkit-scrollbar)') ||
            CSS.supports('-webkit-touch-callout', 'none') || navigator.vendor === 'Apple Computer, Inc.') return;
        const canvas = document.createElement('canvas');
        const w = canvas.width = 360;
        const h = canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const map = ctx.createImageData(w, h);
        const radius = h / 2;
        for (let y = 0; y < h; y++) {
            const dy = y + .5 - radius;
            for (let x = 0; x < w; x++) {
                const dx = x + .5 - Math.max(radius, Math.min(w - radius, x + .5));
                const distance = Math.hypot(dx, dy);
                const inset = Math.max(0, 1 - distance / radius);
                const bend = 100 * Math.sin(Math.PI * inset ** .55) / distance;
                const i = (y * w + x) * 4;
                map.data[i] = 128 - dx * bend;
                map.data[i + 1] = 128 - dy * bend;
                map.data[i + 3] = 255;
            }
        }
        ctx.putImageData(map, 0, 0);
        nav.insertAdjacentHTML('afterend', `
            <svg width="0" height="0" aria-hidden="true" style="position:absolute">
                <defs>
                    <filter id="bcs-nav-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
                        <feImage href="${canvas.toDataURL()}" preserveAspectRatio="none" result="rays"/>
                        <feGaussianBlur in="SourceGraphic" stdDeviation=".65" result="surface"/>
                        <feDisplacementMap in="surface" in2="rays" xChannelSelector="R" yChannelSelector="G" scale="38"/>
                    </filter>
                </defs>
            </svg>`);
        document.documentElement.classList.add('has-nav-lens');
    }
    try { installNavLens(); } catch {
        // Keep the CSS blur and all menu behavior if canvas export is blocked.
    }

    if (workspace) {
        var workspaceProfileButton = nav.querySelector('.nav-member-avatar');
        var profileDrawer = nav.querySelector('.nav-profile-drawer');
        // Keep the moving surface below the stationary, opaque pill in paint order.
        nav.append(profileDrawer);
        nav.setAttribute('data-nav-expanded', 'true');
        function setWorkspaceProfile(open) {
            workspaceProfileButton.setAttribute('aria-expanded', String(open));
            profileDrawer.inert = !open;
            nav.toggleAttribute('data-profile-open', open);
        }
        workspaceProfileButton.addEventListener('click', function () {
            setWorkspaceProfile(!nav.hasAttribute('data-profile-open'));
        });
        document.addEventListener('click', function (event) {
            if (!nav.contains(event.target)) setWorkspaceProfile(false);
        });
        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || event.defaultPrevented || !nav.hasAttribute('data-profile-open')) return;
            setWorkspaceProfile(false);
            workspaceProfileButton.focus({ preventScroll:true });
        });
    }

    /**
     * Site-wide desktop nav: crest + wordmark resting pill, expands L→R on brand click.
     * Applies to public marketing and internal member shells (nav.nav-premium).
     * Mobile hamburger (≤768px) and member-v2 / minimal shells are unchanged.
     * Width animates in measured px so the pill hugs brand padding.
     */
    function initCollapsibleNav(rootNav) {
        if (!rootNav || !rootNav.classList.contains('nav-premium')) return;
        var tray = rootNav.querySelector('.nav-links');
        if (!rootNav.querySelector('.nav-brand-lockup') || !tray) return;
        if (rootNav.getAttribute('data-bcs-collapsible-bound') === '1') return;
        rootNav.setAttribute('data-bcs-collapsible-bound', '1');
        rootNav.classList.add('nav-collapsible');
        rootNav.setAttribute('data-nav-collapsible', 'true');

        var brand = rootNav.querySelector('.nav-brand-lockup');
        if (!brand) return;

        var brandHomeLabel = 'Blue Chip Signals home';
        try {
            var href = brand.getAttribute('href') || '';
            if (/dashboard/i.test(href)) brandHomeLabel = 'Blue Chip Signals dashboard';
        } catch (_) {}

        var linksEl = tray;
        if (linksEl && !linksEl.id) {
            linksEl.id = 'bcs-nav-expand-tray';
        }

        var ANIM_MS = 140;
        var ANIM_EASE = 'cubic-bezier(0.2, 0.9, 0.15, 1)';
        var animTimer = null;
        var reducedMotion = false;
        try {
            reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {}

        function isDesktopCollapsible() {
            return window.matchMedia('(min-width: 769px)').matches;
        }

        function expandedWidthPx() {
            return Math.min(1120, Math.max(320, window.innerWidth - 32));
        }

        /** Brand, disclosure chevron and tight shell padding. */
        function measureCollapsedWidthPx() {
            var shell = rootNav.querySelector('.nav-shell-inner');
            var brandRect = brand.getBoundingClientRect();
            var padX = 0.55 * 16 * 2;
            if (shell) {
                var cs = window.getComputedStyle(shell);
                var pl = parseFloat(cs.paddingLeft);
                var pr = parseFloat(cs.paddingRight);
                if (isFinite(pl) && isFinite(pr)) padX = pl + pr;
            }
            /* +2px for the 1px shimmer ring margin each side */
            return Math.ceil(brandRect.width + padX + 2);
        }

        function restingWidthPx() {
            return measureCollapsedWidthPx();
        }

        function clearAnimTimer() {
            if (animTimer) {
                clearTimeout(animTimer);
                animTimer = null;
            }
        }

        function finishWidthAnim() {
            rootNav.classList.remove('is-nav-animating');
            rootNav.style.transition = '';
            if (rootNav.classList.contains('is-nav-expanded')) {
                rootNav.style.width = '';
            } else if (isDesktopCollapsible()) {
                rootNav.style.width = restingWidthPx() + 'px';
            } else {
                rootNav.style.width = '';
            }
        }

        function runWidthAnim(fromPx, toPx) {
            clearAnimTimer();
            if (!isDesktopCollapsible() || reducedMotion || Math.abs(fromPx - toPx) < 1) {
                rootNav.style.transition = '';
                rootNav.style.width = Math.round(toPx) + 'px';
                rootNav.classList.remove('is-nav-animating');
                if (rootNav.classList.contains('is-nav-expanded')) rootNav.style.width = '';
                return;
            }
            rootNav.classList.add('is-nav-animating');
            rootNav.style.transition = 'none';
            rootNav.style.width = Math.round(fromPx) + 'px';
            void rootNav.offsetWidth;
            rootNav.style.transition = 'width ' + ANIM_MS + 'ms ' + ANIM_EASE;
            rootNav.style.width = Math.round(toPx) + 'px';
            animTimer = setTimeout(finishWidthAnim, ANIM_MS + 16);
        }

        function syncBrandDisclosure(expanded) {
            if (!isDesktopCollapsible() || expanded) {
                brand.removeAttribute('role');
                brand.removeAttribute('aria-controls');
                brand.removeAttribute('aria-expanded');
                brand.setAttribute('aria-label', brandHomeLabel);
                return;
            }
            brand.setAttribute('role', 'button');
            brand.setAttribute('aria-controls', linksEl.id);
            brand.setAttribute('aria-expanded', 'false');
            brand.setAttribute('aria-label', 'Open navigation');
        }

        function setNavExpanded(open) {
            var next = !!open && isDesktopCollapsible();
            var wasExpanded = rootNav.classList.contains('is-nav-expanded');

            if (!isDesktopCollapsible()) {
                clearAnimTimer();
                rootNav.classList.remove('is-nav-expanded', 'is-nav-animating');
                rootNav.style.width = '';
                rootNav.style.transition = '';
                rootNav.setAttribute('data-nav-expanded', 'false');
                syncBrandDisclosure(false);
                return;
            }

            if (next === wasExpanded) {
                if (!next) {
                    var collapsedWidth = measureCollapsedWidthPx() + 'px';
                    rootNav.style.width = collapsedWidth;
                }
                rootNav.setAttribute('data-nav-expanded', next ? 'true' : 'false');
                syncBrandDisclosure(next);
                return;
            }

            rootNav.setAttribute('data-nav-expanded', next ? 'true' : 'false');
            syncBrandDisclosure(next);

            if (next) {
                var fromOpen = rootNav.getBoundingClientRect().width;
                rootNav.style.transition = 'none';
                rootNav.style.width = Math.round(fromOpen) + 'px';
                rootNav.classList.add('is-nav-expanded');
                void rootNav.offsetWidth;
                runWidthAnim(fromOpen, expandedWidthPx());
            } else {
                var mm = rootNav.querySelector('.nav-member-menu');
                if (mm) mm.open = false;
                rootNav.querySelectorAll('.magnetic-dropdown.is-open, .magnetic-dropdown.is-closing').forEach(function (dd) {
                    dd.classList.remove('is-open', 'is-closing');
                    var trigger = dd.querySelector('[aria-haspopup="true"]');
                    if (trigger) trigger.setAttribute('aria-expanded', 'false');
                });
                var fromClose = rootNav.getBoundingClientRect().width;
                rootNav.style.transition = 'none';
                rootNav.style.width = Math.round(fromClose) + 'px';
                rootNav.classList.remove('is-nav-expanded');
                void rootNav.offsetWidth;
                runWidthAnim(fromClose, restingWidthPx());
            }
        }

        // Each page starts compact. Only an explicit action opens the desktop
        // tray, so scroll restoration cannot expand it during navigation.
        setNavExpanded(false);

        // That first measurement runs during parsing, before the Playfair
        // webfont has swapped in, and Safari can also resolve the shell's
        // intrinsic width differently on the first pass. The px width it
        // locks in is therefore a first guess, not the final size. Once the
        // font is real, measure the brand again and let the pill hug it.
        // The brand itself never wraps or shrinks, so this read is the full
        // lockup even when the pill around it started too narrow.
        function settleCollapsedWidth() {
            if (!isDesktopCollapsible() ||
                rootNav.classList.contains('is-nav-expanded') ||
                rootNav.classList.contains('is-nav-animating')) return;
            rootNav.style.width = restingWidthPx() + 'px';
        }
        try {
            if (document.fonts && document.fonts.load) {
                document.fonts.load('700 16px "Playfair Display"').then(settleCollapsedWidth, settleCollapsedWidth);
            }
        } catch (_) {}
        window.addEventListener('load', settleCollapsedWidth);
        window.addEventListener('pageshow', settleCollapsedWidth);

        brand.addEventListener('click', function (event) {
            if (!isDesktopCollapsible() || rootNav.classList.contains('is-nav-expanded')) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            setNavExpanded(true);
            linksEl.querySelector('a, button')?.focus({ preventScroll: true });
        }, true);

        brand.addEventListener('keydown', function (event) {
            if (event.key !== ' ' || !isDesktopCollapsible() || rootNav.classList.contains('is-nav-expanded')) return;
            event.preventDefault();
            brand.click();
        });

        document.addEventListener('click', function (event) {
            if (!rootNav.classList.contains('is-nav-expanded')) return;
            if (!isDesktopCollapsible()) return;
            if (rootNav.contains(event.target)) return;
            setNavExpanded(false);
        });

        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if (!rootNav.classList.contains('is-nav-expanded')) return;
            setNavExpanded(false);
            brand.focus();
        });

        window.addEventListener('resize', function () {
            if (!isDesktopCollapsible()) {
                setNavExpanded(false);
                return;
            }
            if (!rootNav.classList.contains('is-nav-expanded') &&
                !rootNav.classList.contains('is-nav-animating')) setNavExpanded(false);
        });

        window.__bcsSetNavExpanded = setNavExpanded;
        window.__bcsIsNavExpanded = function () {
            return rootNav.classList.contains('is-nav-expanded');
        };
    }

    if (!workspace) initCollapsibleNav(nav);

    var memberMenu = nav.querySelector('.nav-member-menu');
    if (memberMenu) {
        var memberMenuContent = workspace ? nav : memberMenu;
        window.BCSUpdateMemberMenu = function (details) {
            details = details || {};
            var avatar = memberMenuContent.querySelector('[data-member-avatar]');
            var nameEl = memberMenuContent.querySelector('[data-member-name]');
            var telegramEl = memberMenuContent.querySelector('[data-member-telegram]');
            var planEl = memberMenuContent.querySelector('[data-member-plan]');
            var betaEl = memberMenuContent.querySelector('[data-member-beta]');
            var adminEl = memberMenuContent.querySelector('[data-member-admin]');
            var displayName = (nameEl && nameEl.textContent) ? nameEl.textContent : 'Member';

            if (Object.prototype.hasOwnProperty.call(details, 'name')) {
                displayName = String(details.name || '').trim() || 'Member';
                if (nameEl) nameEl.textContent = displayName;
            }

            /* Avatar photo or letter initial (+ vertical focus for crop) */
            if (avatar) {
                var hasAvatarKey = Object.prototype.hasOwnProperty.call(details, 'avatarUrl');
                var hasPosKey = Object.prototype.hasOwnProperty.call(details, 'avatarPosY');
                var avatarUrl = hasAvatarKey
                    ? String(details.avatarUrl || '').trim()
                    : (avatar.getAttribute('data-photo-url') || '');
                var posY = 35;
                if (hasPosKey) {
                    posY = Number(details.avatarPosY);
                    if (!isFinite(posY)) posY = 35;
                    posY = Math.max(0, Math.min(100, Math.round(posY)));
                } else {
                    try {
                        var storedPos = sessionStorage.getItem('bcs_nav_avatar_pos_y');
                        if (storedPos != null && storedPos !== '') {
                            posY = Math.max(0, Math.min(100, Math.round(Number(storedPos))));
                            if (!isFinite(posY)) posY = 35;
                        }
                    } catch (_) {}
                }

                if (hasAvatarKey) {
                    if (avatarUrl) {
                        try { sessionStorage.setItem('bcs_nav_avatar', avatarUrl); } catch (_) {}
                    } else {
                        try {
                            sessionStorage.removeItem('bcs_nav_avatar');
                            sessionStorage.removeItem('bcs_nav_avatar_pos_y');
                        } catch (_) {}
                    }
                } else if (!avatarUrl) {
                    try { avatarUrl = sessionStorage.getItem('bcs_nav_avatar') || ''; } catch (_) {}
                }
                if (hasPosKey && avatarUrl) {
                    try { sessionStorage.setItem('bcs_nav_avatar_pos_y', String(posY)); } catch (_) {}
                }

                if (avatarUrl) {
                    avatar.setAttribute('data-photo-url', avatarUrl);
                    avatar.setAttribute('data-photo-pos-y', String(posY));
                    avatar.textContent = '';
                    var img = document.createElement('img');
                    img.src = avatarUrl;
                    img.alt = '';
                    img.decoding = 'async';
                    img.referrerPolicy = 'no-referrer';
                    img.style.objectPosition = '50% ' + posY + '%';
                    avatar.appendChild(img);
                } else {
                    avatar.removeAttribute('data-photo-url');
                    avatar.removeAttribute('data-photo-pos-y');
                    avatar.textContent = String(displayName || 'M').charAt(0).toUpperCase();
                }
            }

            if (Object.prototype.hasOwnProperty.call(details, 'telegram')) {
                var telegram = String(details.telegram || '').trim().replace(/^@/, '');
                if (telegramEl) telegramEl.textContent = telegram ? '@' + telegram : 'Telegram not linked';
            }
            if (Object.prototype.hasOwnProperty.call(details, 'plan')) {
                var plan = String(details.plan || '').trim() || 'Membership';
                if (planEl) planEl.textContent = plan;
            }
            if (betaEl && typeof details.showBeta === 'boolean') betaEl.hidden = !details.showBeta;
            if (adminEl && typeof details.showAdmin === 'boolean') adminEl.hidden = !details.showAdmin;
            var crmEl = memberMenuContent.querySelector('[data-member-crm]');
            if (crmEl && typeof details.showCrm === 'boolean') crmEl.hidden = !details.showCrm;
        };
        try {
            var storedEmail = localStorage.getItem('bluechip_user_email') || sessionStorage.getItem('bluechip_user_email') || '';
            var storedTelegram = sessionStorage.getItem('bcs_nav_telegram') || '';
            var storedPlan = sessionStorage.getItem('bcs_nav_plan_label') || sessionStorage.getItem('bcs_nav_plan') || '';
            var storedAvatar = sessionStorage.getItem('bcs_nav_avatar') || '';
            var storedPosY = sessionStorage.getItem('bcs_nav_avatar_pos_y');
            window.BCSUpdateMemberMenu({
                name: storedEmail ? storedEmail.split('@')[0] : 'Member',
                telegram: storedTelegram,
                plan: storedPlan,
                avatarUrl: storedAvatar,
                avatarPosY: storedPosY != null && storedPosY !== '' ? Number(storedPosY) : 35,
                showBeta: readNavContext().isAdmin,
                showAdmin: readNavContext().isAdmin
            });
        } catch (_) {}
        if (!workspace) {
            document.addEventListener('click', function (event) {
                if (memberMenu.open && !memberMenu.contains(event.target)) memberMenu.open = false;
            });
            document.addEventListener('keydown', function (event) {
                if (event.key === 'Escape') memberMenu.open = false;
            });
        }
    }

    (function loadMagneticDropdowns() {
        var scriptId = 'bcs-nav-dropdown-js';
        function boot() {
            if (typeof window.initBcsMagneticDropdowns === 'function') {
                window.initBcsMagneticDropdowns(nav);
            }
        }
        var existing = document.getElementById(scriptId);
        if (existing) {
            if (typeof window.initBcsMagneticDropdowns === 'function') boot();
            else existing.addEventListener('load', boot, { once: true });
            return;
        }
        var dropdownScript = document.createElement('script');
        dropdownScript.id = scriptId;
        dropdownScript.src = base + 'assets/js/nav-dropdown.js?v=23';
        dropdownScript.onload = boot;
        document.head.appendChild(dropdownScript);
    })();

    if (type === 'member-v2') {
        try {
            var v2Bar = nav.querySelector('#bcs-v2-bottom-nav') || nav.querySelector('.bcs-v2-bottom-nav');
            if (v2Bar) {
                if (v2Bar.parentNode) v2Bar.parentNode.removeChild(v2Bar);
                function mountV2Bar() {
                    var anchor = document.querySelector('.v2-app');
                    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(v2Bar, anchor.nextSibling);
                    else document.body.appendChild(v2Bar);
                    v2Bar.setAttribute('data-bcs-stationary', 'true');
                    v2Bar.setAttribute('data-bcs-view-switcher', 'bottom');
                    setTimeout(function () {
                        try { window.dispatchEvent(new CustomEvent('bcs-v2-nav-ready', { detail: { stationary: true } })); } catch (_) {}
                    }, 0);
                }
                if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountV2Bar);
                else mountV2Bar();
            }
        } catch (_) {}
    }

    function lockBodyScroll() {
        var scrollY = window.scrollY;
        document.body.style.position = 'fixed';
        document.body.style.top = '-' + scrollY + 'px';
        document.body.style.width = '100%';
        document.body.dataset.navScrollY = scrollY;
    }

    function unlockBodyScroll() {
        var savedY = parseInt(document.body.dataset.navScrollY || '0', 10);
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        delete document.body.dataset.navScrollY;
        window.scrollTo(0, savedY);
    }

    var hamburger = nav.querySelector('.hamburger-menu');
    var navLinks = nav.querySelector('.nav-links');
    var subPanelEl = nav.querySelector('.nav-sub-panel');
    var aboutSubPanelEl = nav.querySelector('.nav-about-sub-panel');

    var menuCloseTimer = null;
    /* The frost needs its backdrop alive while it clears. Restoring the
       shell's isolation the instant the menu closes killed the blur in
       one frame, a jump cut. menu-closing holds the backdrop open until
       the defrost finishes. */
    function holdFrostForClose() {
        /* Nothing about the page or the nav changes until the glass has
           finished clearing. Unlocking the body or dropping menu-open at
           the start of the close made iOS throw the whole backdrop away
           in one frame, however the frost itself was animated, while the
           rows kept fading over a sharp page. Cleanup waits for the end. */
        nav.classList.add('menu-closing');
        clearTimeout(menuCloseTimer);
        menuCloseTimer = setTimeout(function () {
            nav.classList.remove('menu-closing', 'menu-open');
            unlockBodyScroll();
        }, 980);
    }

    /* Frame-driven frost, see the .nav-frost note in nav-premium.css. */
    var frostEl = null, frostT = 0, frostRaf = null;
    if (navLinks) {
        frostEl = document.createElement('div');
        frostEl.className = 'nav-frost';
        frostEl.setAttribute('aria-hidden', 'true');
        navLinks.prepend(frostEl);
    }
    function paintFrost(t) {
        frostT = t;
        if (!frostEl) return;
        var f = 'blur(' + (36 * t).toFixed(2) + 'px) saturate(' + (100 + 70 * t).toFixed(1) + '%) brightness(' + (1 - .22 * t).toFixed(3) + ')';
        frostEl.style.webkitBackdropFilter = t > 0.001 ? f : '';
        frostEl.style.backdropFilter = t > 0.001 ? f : '';
        frostEl.style.background = 'rgb(5 8 16 / ' + (76 * t).toFixed(2) + '%)';
        frostEl.style.setProperty('--frost-t', t.toFixed(3));
    }
    function animateFrost(to, ms) {
        cancelAnimationFrame(frostRaf);
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { paintFrost(to); return; }
        var from = frostT, t0 = performance.now();
        var dur = Math.max(120, ms * Math.abs(to - from));
        function frame(now) {
            var p = Math.min(1, (now - t0) / dur);
            var e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            paintFrost(from + (to - from) * e);
            if (p < 1) frostRaf = requestAnimationFrame(frame);
        }
        frostRaf = requestAnimationFrame(frame);
    }

    function closeMenu() {
        if (navLinks && navLinks.classList.contains('active')) {
            navLinks.classList.remove('active');
            navLinks.classList.remove('stocks-open');
            navLinks.classList.remove('about-open');
            hamburger.classList.remove('is-open');
            holdFrostForClose();
            animateFrost(0, 900);
            if (subPanelEl) subPanelEl.classList.remove('active');
            if (aboutSubPanelEl) aboutSubPanelEl.classList.remove('active');
        }
    }

    if (hamburger && navLinks) {
        hamburger.addEventListener('click', function () {
            var isOpen = navLinks.classList.toggle('active');
            hamburger.classList.toggle('is-open', isOpen);
            if (isOpen) nav.classList.add('menu-open');
            if (isOpen) { clearTimeout(menuCloseTimer); nav.classList.remove('menu-closing'); if (!document.body.dataset.navScrollY) lockBodyScroll(); animateFrost(1, 1100); }
            else {
                holdFrostForClose();
                animateFrost(0, 900);
                if (subPanelEl) subPanelEl.classList.remove('active');
                if (aboutSubPanelEl) aboutSubPanelEl.classList.remove('active');
                navLinks.classList.remove('stocks-open');
                navLinks.classList.remove('about-open');
            }
        });
        navLinks.addEventListener('click', function (e) {
            if (e.target.tagName === 'A' && window.innerWidth <= 768) closeMenu();
        });
    }

    var mobileStocksBtn = nav.querySelector('.nav-stocks-mobile-btn');
    var subPanelBack = nav.querySelector('.sub-panel-back');
    if (mobileStocksBtn && subPanelEl) {
        mobileStocksBtn.addEventListener('click', function () {
            subPanelEl.classList.add('active');
            navLinks.classList.add('stocks-open');
        });
    }
    if (subPanelBack && subPanelEl) {
        subPanelBack.addEventListener('click', function () {
            subPanelEl.classList.remove('active');
            navLinks.classList.remove('stocks-open');
        });
    }

    var mobileAboutBtn = nav.querySelector('.nav-about-mobile-btn');
    var subPanelAboutBack = nav.querySelector('.sub-panel-about-back');
    if (mobileAboutBtn && aboutSubPanelEl) {
        mobileAboutBtn.addEventListener('click', function () {
            aboutSubPanelEl.classList.add('active');
            navLinks.classList.add('about-open');
        });
    }
    if (subPanelAboutBack && aboutSubPanelEl) {
        subPanelAboutBack.addEventListener('click', function () {
            aboutSubPanelEl.classList.remove('active');
            navLinks.classList.remove('about-open');
        });
    }

    if (typeof window.logout === 'undefined') {
        window.logout = function () {
            var loginPath = base + 'index.html';
            import('/assets/js/supabase-auth-check.js').then(function (m) {
                if (m && typeof m.performSupabaseLogout === 'function') {
                    return m.performSupabaseLogout(loginPath);
                }
                window.location.replace(loginPath);
            }).catch(function () {
                window.location.replace(loginPath);
            });
        };
    }

    window.addEventListener('adminConfirmed', function () {
        var links = nav.querySelector('.nav-links');
        if (!links) {
            var v2StaffLinks = nav.querySelector('.bcs-v2-nav-staff') || document.querySelector('.bcs-v2-nav-staff');
            if (v2StaffLinks) v2StaffLinks.hidden = false;
            return;
        }
        if (typeof window.BCSUpdateMemberMenu === 'function') {
            window.BCSUpdateMemberMenu({ showAdmin: true, showBeta: true });
        }
    });

    window.__bcsNavBuilders = {
        buildBrandLockup: function (href) { return buildBrandLockup(href, base); },
        buildAuthChipLogin: function () { return buildAuthChipLogin(base, readNavContext()); },
        buildDashboardChip: function () { return buildDashboardChip(base, readNavContext()); },
        buildMemberMenu: function () { return buildMemberMenu(base, readNavContext()); },
        wrapNavShell: wrapNavShell,
        publicNav: function () { return publicNav(base, readNavContext()); },
        internalNav: function () { return internalNav(base, readNavContext()); }
    };

    function revealPreparedNav() {
        nav.style.visibility = '';
        nav.removeAttribute('data-nav-preparing');
        nav.setAttribute('data-nav-ready', 'true');
    }

    /* Two animation frames guarantee that the browser has resolved the
       injected markup and its imported premium styles before revealing it.
       The timer is a fail-open path for background tabs where rAF may pause. */
    var navRevealTimer = setTimeout(revealPreparedNav, 250);
    if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(function () {
            window.requestAnimationFrame(function () {
                if (typeof clearTimeout === 'function') clearTimeout(navRevealTimer);
                revealPreparedNav();
            });
        });
    } else {
        if (typeof clearTimeout === 'function') clearTimeout(navRevealTimer);
        revealPreparedNav();
    }

    // Book a Demo opens the Calendly calendar in a modal on every page.
    (function () {
        var cal = document.createElement('script');
        cal.src = base + 'assets/js/calendly-modal.js?v=20261218h';
        cal.defer = true;
        document.head.appendChild(cal);
    })();

    /* The staff bootstrap syncs a member menu, so it only runs where one
       can render. On public production the public nav has a chip instead,
       and asking Supabase about a session that origin no longer owns
       would only clear flags the hint already outranks. */
    if (type === 'internal' || (type === 'public' && readNavContext().authDecision === 'member')) {
        setTimeout(function () {
            try {
                var href = new URL(base + 'assets/js/staff-nav-bootstrap.mjs', window.location.href).href;
                import(href).then(function (m) {
                    if (typeof m.syncStaffAdminNav === 'function') return m.syncStaffAdminNav();
                }).catch(function (e) {
                    console.warn('Staff nav bootstrap failed', e);
                });
            } catch (e) {
                console.warn('Staff nav bootstrap failed', e);
            }
        }, 0);
    }
})();
