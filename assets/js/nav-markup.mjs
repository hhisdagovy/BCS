/**
 * Pure nav markup builders — verify-only (Node import). Runtime uses sync nav-component.js.
 * harness-touch: 2026-06-28 verify-only — runtime parity checked via vm.runInContext(nav-component.js)
 */

export function buildBrandLockup(href, base) {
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
export var BCS_PUBLIC_HOSTS = ['bcs.ad', 'www.bcs.ad', 'pricing.bcs.ad'];
export var BCS_DASHBOARD_HOST = 'dashboard.bcs.ad';

export function bcsHostnameClass(hostname) {
    var host = String(hostname || '').toLowerCase();
    if (host === BCS_DASHBOARD_HOST) return 'dashboard';
    if (BCS_PUBLIC_HOSTS.indexOf(host) >= 0) return 'public';
    return 'other';
}

export function bcsReadMemberHint(cookieString) {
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
export function bcsNavAuthDecision(hostname, hint, hasFlag) {
    if (bcsHostnameClass(hostname) !== 'public') return hasFlag ? 'member' : 'public-login';
    if (hint === '1') return 'public-dashboard';
    if (hint === '0') return 'public-login';
    return hasFlag ? 'public-dashboard' : 'public-login';
}

/* Absolute dashboard URLs on the production hosts, relative everywhere
   else, so a preview never sends its tester to production. Callers with
   no location at all (the static fallbacks) take the absolute defaults
   in the builders below. */
export function bcsMemberHrefs(base, hostname) {
    if (bcsHostnameClass(hostname) === 'other') {
        return { loginHref: base + 'login', dashboardHref: base + 'dashboard' };
    }
    return { loginHref: 'https://dashboard.bcs.ad/login', dashboardHref: 'https://dashboard.bcs.ad/' };
}

export function buildAuthChipLogin(base, opts) {
    opts = opts || {};
    return '<a href="' + (opts.loginHref || 'https://dashboard.bcs.ad/login') + '" class="nav-auth-chip">' +
        '<span>Login</span>' +
    '</a>';
}

/* Its own class on purpose. updateAuthButton turns .nav-auth-chip into a
   Logout control when the current origin holds a session, and this chip
   must stay a way into the dashboard. */
export function buildDashboardChip(base, opts) {
    opts = opts || {};
    return '<a href="' + (opts.dashboardHref || 'https://dashboard.bcs.ad/') + '" class="nav-dashboard-chip">' +
        '<span>Dashboard</span>' +
    '</a>';
}

export function buildMemberMenu(base, opts) {
    opts = opts || {};
    var adminMenu = '<details class="nav-member-admin" data-member-admin' + (opts.isAdmin ? '' : ' hidden') + '><summary>Admin</summary>' +
            '<a href="' + base + 'admin">Admin Panel</a>' +
            '<a href="' + base + 'agents">Agents</a>' +
            '<a href="' + base + 'agents/thought-web">Connections</a>' +
            '<a href="' + base + 'think-bank">Think Bank</a>' +
          '</details>';
    return '<details class="nav-member-menu">' +
        '<summary class="nav-member-avatar" aria-label="Open member menu"><span data-member-avatar>M</span></summary>' +
        '<div class="nav-member-dropdown">' +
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
        '</div>' +
    '</details>';
}

export function wrapNavShell(innerHtml) {
    return '<div class="nav-shimmer-shell">' +
        '<div class="nav-shimmer-ring" aria-hidden="true"></div>' +
        '<div class="nav-shell-inner">' + innerHtml + '</div>' +
    '</div>';
}

export function publicNav(base, opts) {
    opts = opts || {};
    var stocks = [
        { sym: 'SPY',  path: 'pages/signals/spy-signal'  },
        { sym: 'META', path: 'pages/signals/meta-signal' },
        { sym: 'AAPL', path: 'pages/signals/aapl-signal' },
        { sym: 'TSLA', path: 'pages/signals/tsla-signal' },
        { sym: 'NVDA', path: 'pages/signals/nvda-signal' },
        { sym: 'AMZN', path: 'pages/signals/amzn-signal' }
    ];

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
                '<li><a href="' + base + 'track-record">TRACK RECORD</a></li>' +
                '<li><a href="' + base + 'briefings">BRIEFINGS</a></li>' +
                '<li><a href="' + base + 'pricing">PRICING</a></li>' +
                '<li class="nav-about-item magnetic-dropdown">' +
                    '<a href="#" class="nav-about-trigger" role="button" aria-haspopup="true" aria-expanded="false">COMPANY <span class="stocks-caret">&#9660;</span></a>' +
                    '<ul class="nav-about-dropdown magnetic-dropdown__menu magnetic-dropdown--deck" role="menu">' +
                        '<li role="none"><a href="' + base + 'about/due-diligence" class="magnetic-dropdown__link" role="menuitem">Due Diligence</a></li>' +
                        '<li role="none"><a href="' + base + 'faq" class="magnetic-dropdown__link" role="menuitem">FAQ</a></li>' +
                        '<li role="none"><a href="' + base + 'contact" class="magnetic-dropdown__link" role="menuitem">Contact</a></li>' +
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
                    '<li role="none"><a href="' + base + 'about/due-diligence" class="magnetic-dropdown__link sub-panel-link" role="menuitem">Due Diligence</a></li>' +
                    '<li role="none"><a href="' + base + 'faq" class="magnetic-dropdown__link sub-panel-link" role="menuitem">FAQ</a></li>' +
                    '<li role="none"><a href="' + base + 'contact" class="magnetic-dropdown__link sub-panel-link" role="menuitem">Contact</a></li>' +
                '</ul>' +
            '</div>' +
        '</div>'
    );
}

export function internalNav(base, opts) {
    opts = opts || {};
    var navPlan = String(opts.navPlan || '').toLowerCase();

    var memberLinks = [
        { label: 'BRIEFINGS', href: 'briefings' }
    ].filter(function (link) {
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

export function memberV2Nav(base) {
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

export function minimalNav(base) {
    return '<div class="nav-container" style="justify-content:center;">' +
        '<div class="logo">' +
            '<a href="' + base + 'index"><picture><source srcset="' + base + 'assets/images/crest-logo.webp" type="image/webp"><img src="' + base + 'assets/images/Crest logo.png" alt="Blue Chip Signals Logo" width="62" height="62"></picture></a>' +
        '</div>' +
    '</div>';
}

export function buildNav(navType, base, opts) {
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
