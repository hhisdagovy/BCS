/**
 * Pure nav markup builders — verify-only (Node import). Runtime uses sync nav-component.js.
 * harness-touch: 2026-06-28 verify-only — runtime parity checked via vm.runInContext(nav-component.js)
 */

export function buildBrandLockup(href, base) {
    return '<a class="nav-brand-lockup" href="' + href + '">' +
        '<picture class="nav-brand-crest">' +
            '<source srcset="' + base + 'assets/images/crest-logo.webp" type="image/webp">' +
            '<img src="' + base + 'assets/images/Crest logo.png" alt="" width="52" height="52">' +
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

export function buildAuthChipLogin(base) {
    return '<a href="' + base + 'login" class="nav-auth-chip">' +
        '<i class="fas fa-key" aria-hidden="true"></i><span>Login</span>' +
    '</a>';
}

export function buildMemberMenu(base, opts) {
    opts = opts || {};
    var adminMenu = opts.isAdmin
        ? '<details class="nav-member-admin"><summary>Admin</summary>' +
            '<a href="' + base + 'admin">Admin Panel</a>' +
            '<a href="' + base + 'agents">Agents</a>' +
            '<a href="' + base + 'agents/thought-web">Connections</a>' +
            '<a href="' + base + 'think-bank">Think Bank</a>' +
          '</details>'
        : '';
    return '<details class="nav-member-menu">' +
        '<summary class="nav-member-avatar" aria-label="Open member menu"><span data-member-avatar>M</span></summary>' +
        '<div class="nav-member-dropdown">' +
            '<div class="nav-member-identity">' +
                '<strong data-member-name>Member</strong>' +
                '<span data-member-telegram>Telegram not linked</span>' +
                '<span class="nav-member-plan" data-member-plan>Membership</span>' +
                adminMenu +
            '</div>' +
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

export function publicNav(base) {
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
                '<li><a href="' + base + 'roadmap">ROADMAP</a></li>' +
                '<li class="nav-about-item magnetic-dropdown">' +
                    '<a href="#" class="nav-about-trigger" role="button" aria-haspopup="true" aria-expanded="false">COMPANY <span class="stocks-caret">&#9660;</span></a>' +
                    '<ul class="nav-about-dropdown magnetic-dropdown__menu magnetic-dropdown--deck" role="menu">' +
                        '<li role="none"><a href="' + base + 'about" class="magnetic-dropdown__link" role="menuitem">Our Story</a></li>' +
                        '<li role="none"><a href="' + base + 'about/due-diligence" class="magnetic-dropdown__link" role="menuitem">Due Diligence</a></li>' +
                        '<li role="none"><a href="' + base + 'faq" class="magnetic-dropdown__link" role="menuitem">FAQ</a></li>' +
                        '<li role="none"><a href="' + base + 'contact" class="magnetic-dropdown__link" role="menuitem">Contact</a></li>' +
                    '</ul>' +
                '</li>' +
                '<li class="nav-about-mobile-li"><button class="nav-about-mobile-btn">COMPANY <span>&#8250;</span></button></li>' +
                '<li class="nav-auth-gap" aria-hidden="true"></li>' +
                '<li>' + buildAuthChipLogin(base) + '</li>' +
            '</ul>' +
            '<div class="nav-sub-panel">' +
                '<button class="sub-panel-back">&#8592; Back</button>' +
                '<ul class="sub-panel-list">' + mobileSubPanelItems + '</ul>' +
            '</div>' +
            '<div class="nav-sub-panel nav-about-sub-panel">' +
                '<button class="sub-panel-back sub-panel-about-back">&#8592; Back</button>' +
                '<ul class="sub-panel-list">' +
                    '<li role="none"><a href="' + base + 'about" class="magnetic-dropdown__link sub-panel-link" role="menuitem">Our Story</a></li>' +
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
    var isAdmin = !!opts.isAdmin;
    var navPlan = String(opts.navPlan || '').toLowerCase();

    var memberLinks = [
        { label: 'HISTORY', href: 'signal-history', hideWhenPlan: 'single' },
        { label: 'BRIEFINGS', href: 'briefings' }
    ].filter(function (link) {
        return !(link.hideWhenPlan && link.hideWhenPlan === navPlan);
    }).map(function (link) {
        return '<li><a href="' + base + link.href + '">' + link.label + '</a></li>';
    }).join('');
    var toolsLinks = [
        { label: 'Journal', href: 'trading-journal' },
        { label: 'Planner', href: 'trade-planner' },
        { label: 'Earnings', href: 'earnings-calendar' }
    ];
    var toolsDesktopItems = toolsLinks.map(function (link) {
        return '<li role="none"><a href="' + base + link.href + '" class="magnetic-dropdown__link" role="menuitem">' + link.label + '</a></li>';
    }).join('');
    var toolsMobileItems = toolsLinks.map(function (link) {
        return '<li role="none"><a href="' + base + link.href + '" class="magnetic-dropdown__link sub-panel-link" role="menuitem">' + link.label + '</a></li>';
    }).join('');

    var adminLinks = [
        { label: 'Admin Panel', href: 'admin' },
        { label: 'Agents', href: 'agents' },
        { label: 'Connections', href: 'agents/thought-web' },
        { label: 'Think Bank', href: 'think-bank' }
    ];
    var gold = 'color:var(--primary-gold);font-weight:700;';
    var adminDesktopItems = adminLinks.map(function (link) {
        var cls = link.href === 'agents' ? 'agents-nav-link' : link.href === 'admin' ? 'admin-nav-link' : '';
        return '<li role="none"><a href="' + base + link.href + '" class="magnetic-dropdown__link' + (cls ? ' ' + cls : '') + '" role="menuitem">' + link.label + '</a></li>';
    }).join('');
    var adminMobileItems = adminLinks.map(function (link) {
        var cls = link.href === 'agents' ? 'agents-nav-link' : link.href === 'admin' ? 'admin-nav-link' : '';
        return '<li role="none"><a href="' + base + link.href + '" class="magnetic-dropdown__link sub-panel-link' + (cls ? ' ' + cls : '') + '" role="menuitem">' + link.label + '</a></li>';
    }).join('');
    var adminBlock = isAdmin
        ? '<li class="nav-admin-item magnetic-dropdown">' +
            '<a href="#" class="nav-admin-trigger" role="button" aria-haspopup="true" aria-expanded="false" style="' + gold + '">ADMIN <span class="stocks-caret">&#9660;</span></a>' +
            '<ul class="nav-admin-dropdown magnetic-dropdown__menu magnetic-dropdown--deck" role="menu">' + adminDesktopItems + '</ul>' +
          '</li>' +
          ''
        : '';
    var adminSubPanel = isAdmin
        ? '<div class="nav-sub-panel nav-admin-sub-panel">' +
            '<button class="sub-panel-back sub-panel-admin-back">&#8592; Back</button>' +
            '<ul class="sub-panel-list">' + adminMobileItems + '</ul>' +
          '</div>'
        : '';

    return wrapNavShell(
        '<div class="nav-container">' +
            '<div class="logo">' + buildBrandLockup(base + 'dashboard', base) + '</div>' +
            '<button class="hamburger-menu" aria-label="Toggle menu">' +
                '<span class="bar"></span><span class="bar"></span><span class="bar"></span>' +
            '</button>' +
            '<ul class="nav-links">' +
                memberLinks +
                '<li class="nav-about-item magnetic-dropdown">' +
                    '<a href="#" class="nav-about-trigger" role="button" aria-haspopup="true" aria-expanded="false">TOOLS <span class="stocks-caret">&#9660;</span></a>' +
                    '<ul class="nav-about-dropdown magnetic-dropdown__menu magnetic-dropdown--deck" role="menu">' + toolsDesktopItems + '</ul>' +
                '</li>' +
                '<li class="nav-about-mobile-li"><button class="nav-about-mobile-btn">TOOLS <span>&#8250;</span></button></li>' +
                '<li><a href="' + base + 'roadmap">ROADMAP</a></li>' +
                adminBlock +
            '</ul>' +
            buildMemberMenu(base, opts) +
            '<div class="nav-sub-panel nav-about-sub-panel">' +
                '<button class="sub-panel-back sub-panel-about-back">&#8592; Back</button>' +
                '<ul class="sub-panel-list">' + toolsMobileItems + '</ul>' +
            '</div>' +
            adminSubPanel +
        '</div>'
    );
}

export function memberV2Nav(base) {
    var tabs = [
        { view: 'command',  icon: 'fa-crosshairs',     label: 'Command' },
        { view: 'signals',  icon: 'fa-satellite-dish', label: 'Signals' },
        { view: 'planner',  icon: 'fa-calendar-check', label: 'Planner' },
        { view: 'journal',  icon: 'fa-book-open',      label: 'Journal' },
        { view: 'briefing', icon: 'fa-file-lines',     label: 'Briefing' },
        { view: 'account',  icon: 'fa-user',           label: 'Account' }
    ];

    var items = tabs.map(function (tab) {
        return '<button type="button" class="bcs-v2-nav-item" data-bcs-v2-nav data-view="' + tab.view + '">' +
            '<i class="fas ' + tab.icon + '" aria-hidden="true"></i>' +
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
            return opts.isLoggedIn ? internalNav(base, opts) : publicNav(base);
    }
}
