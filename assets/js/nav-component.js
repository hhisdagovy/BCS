(function () {
    // DNS-prefetch external API hosts to cut first-request latency.
    // harness-touch: 2026-06-27T04:29:30Z strict-fix-run2

    var _prefetchHosts = ['https://api.polygon.io','https://finnhub.io','https://api.twelvedata.com','https://www.alphavantage.co','https://esm.sh'];
    _prefetchHosts.forEach(function(h) {
        if (!document.querySelector('link[href="'+h+'"]')) {
            var l = document.createElement('link'); l.rel = 'dns-prefetch'; l.href = h;
            document.head.appendChild(l);
        }
    });

    var placeholder = document.getElementById('nav-placeholder');
    if (!placeholder) return;

    var type = placeholder.getAttribute('data-nav-type') || 'public';
    var base = placeholder.getAttribute('data-base') || '';

    
    if (!document.getElementById('bcs-pt-iris')) {
        var _ptDiv = document.createElement('div');
        _ptDiv.id = 'bcs-pt-iris';
        _ptDiv.style.cssText = 'opacity:0;pointer-events:none;';
        /* If we arrived from an in-site click, cover the page now and let CSS fade it
           out (clean dark enter). Consume the flag so a later refresh of this page does
           not replay the fade. A cold refresh/direct visit keeps opacity:0 — no overlay. */
        try {
            if (sessionStorage.getItem('bcs-pt-nav') === '1') {
                sessionStorage.removeItem('bcs-pt-nav');
                _ptDiv.className = 'bcs-pt-entering';
            }
        } catch (_) {}
        document.body.insertBefore(_ptDiv, document.body.firstChild);
        var _ptScript = document.createElement('script');
        _ptScript.src = base + 'assets/js/page-transitions.js';
        document.head.appendChild(_ptScript);
        
        var _animScript = document.createElement('script');
        _animScript.src = base + 'assets/js/bcs-animations.js';
        document.head.appendChild(_animScript);
    }
    

    var nav = document.createElement('nav');
    if (type === 'member-v2') {
        nav.className = 'bcs-v2-nav-shell';
    } else if (type !== 'minimal') {
        nav.className = 'nav-premium';
    }
    nav.innerHTML = buildNav(type);
    placeholder.parentNode.replaceChild(nav, placeholder);

    (function loadMagneticDropdowns() {
        var scriptId = 'bcs-nav-dropdown-js';
        function boot() {
            if (typeof window.initBcsMagneticDropdowns === 'function') {
                window.initBcsMagneticDropdowns(nav);
            }
        }
        var existing = document.getElementById(scriptId);
        if (existing) {
            if (typeof window.initBcsMagneticDropdowns === 'function') {
                boot();
            } else {
                existing.addEventListener('load', boot, { once: true });
            }
            return;
        }
        var dropdownScript = document.createElement('script');
        dropdownScript.id = scriptId;
        dropdownScript.src = base + 'assets/js/nav-dropdown.js?v=2';
        dropdownScript.onload = boot;
        document.head.appendChild(dropdownScript);
    })();

    // v2: detach bottom bar and mount after .v2-app once DOM is ready (script runs before <main> parses)
    if (type === 'member-v2') {
        try {
            var v2Bar = nav.querySelector('#bcs-v2-bottom-nav') || nav.querySelector('.bcs-v2-bottom-nav');
            if (v2Bar) {
                if (v2Bar.parentNode) v2Bar.parentNode.removeChild(v2Bar);
                function mountV2Bar() {
                    var anchor = document.querySelector('.v2-app');
                    if (anchor && anchor.parentNode) {
                        anchor.parentNode.insertBefore(v2Bar, anchor.nextSibling);
                    } else {
                        document.body.appendChild(v2Bar);
                    }
                    v2Bar.setAttribute('data-bcs-stationary', 'true');
                    v2Bar.setAttribute('data-bcs-view-switcher', 'bottom');
                    setTimeout(function () {
                        try { window.dispatchEvent(new CustomEvent('bcs-v2-nav-ready', { detail: { stationary: true } })); } catch (_) {}
                    }, 0);
                }
                if (document.readyState === 'loading') {
                    document.addEventListener('DOMContentLoaded', mountV2Bar);
                } else {
                    mountV2Bar();
                }
            }
        } catch (_) {}
    }

    
    function lockBodyScroll() {
        var scrollY = window.scrollY;
        document.body.style.position = 'fixed';
        document.body.style.top      = '-' + scrollY + 'px';
        document.body.style.width    = '100%';
        document.body.dataset.navScrollY = scrollY;
    }

    function unlockBodyScroll() {
        var savedY = parseInt(document.body.dataset.navScrollY || '0', 10);
        document.body.style.position = '';
        document.body.style.top      = '';
        document.body.style.width    = '';
        delete document.body.dataset.navScrollY;
        window.scrollTo(0, savedY);
    }

    
    var hamburger   = nav.querySelector('.hamburger-menu');
    var navLinks    = nav.querySelector('.nav-links');
    var subPanelEl      = nav.querySelector('.nav-sub-panel');
    var aboutSubPanelEl = nav.querySelector('.nav-about-sub-panel');

    function closeMenu() {
        if (navLinks && navLinks.classList.contains('active')) {
            navLinks.classList.remove('active');
            navLinks.classList.remove('stocks-open');
            navLinks.classList.remove('about-open');
            hamburger.classList.remove('is-open');
            nav.classList.remove('menu-open');
            if (subPanelEl) subPanelEl.classList.remove('active');
            if (aboutSubPanelEl) aboutSubPanelEl.classList.remove('active');
            unlockBodyScroll();
        }
    }

    if (hamburger && navLinks) {
        hamburger.addEventListener('click', function () {
            var isOpen = navLinks.classList.toggle('active');
            hamburger.classList.toggle('is-open', isOpen);
            nav.classList.toggle('menu-open', isOpen);
            if (isOpen) {
                lockBodyScroll();
            } else {
                if (subPanelEl) subPanelEl.classList.remove('active');
                if (aboutSubPanelEl) aboutSubPanelEl.classList.remove('active');
                navLinks.classList.remove('stocks-open');
                navLinks.classList.remove('about-open');
                unlockBodyScroll();
            }
        });

        
        navLinks.addEventListener('click', function (e) {
            if (e.target.tagName === 'A' && window.innerWidth <= 768) {
                closeMenu();
            }
        });
    }

    
    var mobileStocksBtn = nav.querySelector('.nav-stocks-mobile-btn');
    var subPanelBack    = nav.querySelector('.sub-panel-back');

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

    
    var mobileAboutBtn   = nav.querySelector('.nav-about-mobile-btn');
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

    

    
    function isUserLoggedIn() {
        try {
            return !!(localStorage.getItem('bluechip_logged_in') ||
                      sessionStorage.getItem('bluechip_logged_in'));
        } catch (e) { return false; }
    }

    function buildNav(navType) {
        switch (navType) {
            case 'internal':  return internalNav();
            case 'member-v2': return memberV2Nav();
            case 'minimal':   return minimalNav();
            
            case 'loggedin':
            default:
                
                return (isUserLoggedIn() ? internalNav() : publicNav());
        }
    }

    
    if (typeof window.logout === 'undefined') {
        window.logout = function () {
            localStorage.removeItem('bluechip_logged_in');
            localStorage.removeItem('bluechip_user_email');
            localStorage.removeItem('bluechip_is_admin');
            sessionStorage.removeItem('bluechip_logged_in');
            sessionStorage.removeItem('bluechip_user_email');
            try {
                for (var i = localStorage.length - 1; i >= 0; i--) {
                    var lk = localStorage.key(i);
                    if (lk && lk.indexOf('sb-') === 0) localStorage.removeItem(lk);
                }
                for (var j = sessionStorage.length - 1; j >= 0; j--) {
                    var sk = sessionStorage.key(j);
                    if (sk && sk.indexOf('sb-') === 0) sessionStorage.removeItem(sk);
                }
            } catch (_) {}
            window.location.replace(base + 'login');
        };
    }

    function buildBrandLockup(href) {
        return '<a class="nav-brand-lockup" href="' + href + '">' +
            '<picture class="nav-brand-crest">' +
                '<source srcset="' + base + 'assets/images/crest-logo.webp" type="image/webp">' +
                '<img src="' + base + 'assets/images/Crest logo.png" alt="" width="50" height="50">' +
            '</picture>' +
            '<span class="nav-brand-wordmark">' +
                '<span class="nav-brand-line-1">BLUE CHIP</span>' +
                '<span class="nav-brand-rule" aria-hidden="true"></span>' +
                '<span class="nav-brand-line-2">SIGNALS</span>' +
            '</span>' +
        '</a>';
    }

    function buildAuthChipLogin() {
        return '<a href="' + base + 'login" class="nav-auth-chip" id="authButton">' +
            '<i class="fas fa-user" aria-hidden="true"></i><span>Login</span>' +
        '</a>';
    }

    function buildAuthChipLogout() {
        return '<button type="button" class="nav-auth-chip" onclick="logout()">' +
            '<i class="fas fa-user" aria-hidden="true"></i><span>Logout</span>' +
        '</button>';
    }

    function wrapNavShell(innerHtml) {
        return '<div class="nav-shimmer-shell">' +
            '<div class="nav-shimmer-ring" aria-hidden="true"></div>' +
            '<div class="nav-shell-inner">' + innerHtml + '</div>' +
        '</div>';
    }

    function publicNav() {
        var stocks = [
            { sym: 'SPY',  name: 'S&amp;P 500 ETF',   path: 'pages/signals/spy-signal'  },
            { sym: 'META', name: 'Meta Platforms',     path: 'pages/signals/meta-signal' },
            { sym: 'AAPL', name: 'Apple Inc.',         path: 'pages/signals/aapl-signal' },
            { sym: 'TSLA', name: 'Tesla Inc.',         path: 'pages/signals/tsla-signal' },
            { sym: 'NVDA', name: 'NVIDIA Corp.',       path: 'pages/signals/nvda-signal' },
            { sym: 'AMZN', name: 'Amazon.com',         path: 'pages/signals/amzn-signal' }
        ];

        var desktopDropdownItems = stocks.map(function(s) {
            return '<li role="none"><a href="' + base + s.path + '" class="magnetic-dropdown__link" role="menuitem">' +
                '<span class="sd-ticker">' + s.sym + '</span>' +
            '</a></li>';
        }).join('');

        var mobileSubPanelItems = stocks.map(function(s) {
            return '<li role="none"><a href="' + base + s.path + '" class="magnetic-dropdown__link sub-panel-link" role="menuitem">' +
                '<span class="sd-ticker">' + s.sym + '</span>' +
            '</a></li>';
        }).join('');

        return wrapNavShell(
            '<div class="nav-container">' +
                '<div class="logo">' + buildBrandLockup(base + 'index') + '</div>' +
                '<button class="hamburger-menu" aria-label="Toggle menu">' +
                    '<span class="bar"></span>' +
                    '<span class="bar"></span>' +
                    '<span class="bar"></span>' +
                '</button>' +
                '<ul class="nav-links">' +
                    '<li class="nav-stocks-item magnetic-dropdown">' +
                        '<a href="#" class="nav-stocks-trigger" role="button" aria-haspopup="true" aria-expanded="false">SUPPORTED EQUITIES <span class="stocks-caret">&#9660;</span></a>' +
                        '<ul class="nav-stocks-dropdown magnetic-dropdown__menu" role="menu">' + desktopDropdownItems + '</ul>' +
                    '</li>' +
                    '<li class="nav-stocks-mobile-li"><button class="nav-stocks-mobile-btn">SUPPORTED EQUITIES <span>&#8250;</span></button></li>' +
                    '<li><a href="' + base + 'track-record">TRACK RECORD</a></li>' +
                    '<li><a href="' + base + 'briefings">BRIEFINGS</a></li>' +
                    '<li><a href="' + base + 'roadmap">ROADMAP</a></li>' +
                    '<li class="nav-about-item magnetic-dropdown">' +
                        '<a href="#" class="nav-about-trigger" role="button" aria-haspopup="true" aria-expanded="false">COMPANY <span class="stocks-caret">&#9660;</span></a>' +
                        '<ul class="nav-about-dropdown magnetic-dropdown__menu" role="menu">' +
                            '<li role="none"><a href="' + base + 'about" class="magnetic-dropdown__link" role="menuitem">Our Story</a></li>' +
                            '<li role="none"><a href="' + base + 'about/due-diligence" class="magnetic-dropdown__link" role="menuitem">Due Diligence</a></li>' +
                            '<li role="none"><a href="' + base + 'faq" class="magnetic-dropdown__link" role="menuitem">FAQ</a></li>' +
                            '<li role="none"><a href="' + base + 'contact" class="magnetic-dropdown__link" role="menuitem">Contact</a></li>' +
                        '</ul>' +
                    '</li>' +
                    '<li class="nav-about-mobile-li"><button class="nav-about-mobile-btn">COMPANY <span>&#8250;</span></button></li>' +
                    '<li>' + buildAuthChipLogin() + '</li>' +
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

    
    function loggedinNav() {
        return internalNav();
    }

    
    function internalNav() {
        var isAdmin = false;
        try { isAdmin = localStorage.getItem('bluechip_is_admin') === '1'; } catch (e) {}

        var navPlan = '';
        try { navPlan = String(sessionStorage.getItem('bcs_nav_plan') || '').toLowerCase(); } catch (e) {}
        
        var historyLi = navPlan === 'single'
            ? ''
            : '<li><a href="' + base + 'signal-history">HISTORY</a></li>';

        var adminLink = isAdmin
            ? '<li><a href="' + base + 'admin" class="admin-nav-link" style="color:var(--primary-gold);font-weight:700;">' +
              'ADMIN</a></li>'
            : '';

        
        var agentsLink = isAdmin
            ? '<li><a href="' + base + 'agents" class="agents-nav-link" style="color:var(--primary-gold);font-weight:700;">' +
              'AGENTS</a></li>'
            : '';

        return wrapNavShell(
            '<div class="nav-container">' +
                '<div class="logo">' + buildBrandLockup(base + 'dashboard') + '</div>' +
                '<button class="hamburger-menu" aria-label="Toggle menu">' +
                    '<span class="bar"></span>' +
                    '<span class="bar"></span>' +
                    '<span class="bar"></span>' +
                '</button>' +
                '<ul class="nav-links">' +
                    historyLi +
                    '<li><a href="' + base + 'trading-journal">JOURNAL</a></li>' +
                    '<li><a href="' + base + 'trade-planner">PLANNER</a></li>' +
                    '<li><a href="' + base + 'roadmap">ROADMAP</a></li>' +
                    agentsLink +
                    adminLink +
                    '<li>' + buildAuthChipLogout() + '</li>' +
                '</ul>' +
            '</div>'
        );
    }

    function memberV2Nav() {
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
                '<a class="bcs-v2-nav-link agents-nav-link" href="' + base + 'agents">Agents</a>' +
                '<a class="bcs-v2-nav-link admin-nav-link" href="' + base + 'admin">Admin</a>' +
            '</div>' +
        '</div>';
    }

    
    function minimalNav() {
        return '<div class="nav-container" style="justify-content:center;">' +
            '<div class="logo">' +
                '<a href="' + base + 'index"><picture><source srcset="' + base + 'assets/images/crest-logo.webp" type="image/webp"><img src="' + base + 'assets/images/Crest logo.png" alt="Blue Chip Signals Logo" width="62" height="62"></picture></a>' +
            '</div>' +
        '</div>';
    }

    
    window.addEventListener('adminConfirmed', function () {
        var navLinks = nav.querySelector('.nav-links');
        if (!navLinks) {
            // v2 bar may have been detached to body; look globally
            var v2StaffLinks = nav.querySelector('.bcs-v2-nav-staff') || document.querySelector('.bcs-v2-nav-staff');
            if (v2StaffLinks) v2StaffLinks.hidden = false;
            return;
        }

        var logoutLi = navLinks.querySelector('li:last-child');

        if (!navLinks.querySelector('.agents-nav-link')) {
            var agentsLi = document.createElement('li');
            agentsLi.innerHTML =
                '<a href="' + base + 'agents" class="agents-nav-link" ' +
                'style="color:var(--primary-gold);font-weight:700;">' +
                'AGENTS</a>';
            navLinks.insertBefore(agentsLi, logoutLi);
        }

        if (!navLinks.querySelector('.admin-nav-link')) {
            var adminLi  = document.createElement('li');
            adminLi.innerHTML =
                '<a href="' + base + 'admin" class="admin-nav-link" ' +
                'style="color:var(--primary-gold);font-weight:700;">' +
                'ADMIN</a>';
            navLinks.insertBefore(adminLi, logoutLi);
        }
    });

    
    window.__bcsNavBuilders = {
        buildBrandLockup: buildBrandLockup,
        buildAuthChipLogin: buildAuthChipLogin,
        buildAuthChipLogout: buildAuthChipLogout,
        wrapNavShell: wrapNavShell,
        publicNav: publicNav,
        internalNav: internalNav
    };

    if (type === 'internal' || (type === 'public' && isUserLoggedIn())) {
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
