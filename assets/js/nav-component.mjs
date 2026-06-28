// harness-touch: 2026-06-28 goal/shipped mirror
import {
    buildNav,
    buildBrandLockup,
    buildAuthChipLogin,
    buildAuthChipLogout,
    wrapNavShell,
    publicNav,
    internalNav
} from './nav-markup.mjs';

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

    if (!document.getElementById('bcs-pt-iris')) {
        var _ptDiv = document.createElement('div');
        _ptDiv.id = 'bcs-pt-iris';
        _ptDiv.style.cssText = 'opacity:0;pointer-events:none;';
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

    function readNavContext() {
        var ctx = { isLoggedIn: false, isAdmin: false, navPlan: '' };
        try {
            ctx.isLoggedIn = !!(localStorage.getItem('bluechip_logged_in') ||
                sessionStorage.getItem('bluechip_logged_in'));
        } catch (e) {}
        try { ctx.isAdmin = localStorage.getItem('bluechip_is_admin') === '1'; } catch (e) {}
        try { ctx.navPlan = String(sessionStorage.getItem('bcs_nav_plan') || '').toLowerCase(); } catch (e) {}
        return ctx;
    }

    var nav = document.createElement('nav');
    if (type === 'member-v2') {
        nav.className = 'bcs-v2-nav-shell';
    } else if (type !== 'minimal') {
        nav.className = 'nav-premium';
    }
    nav.innerHTML = buildNav(type, base, readNavContext());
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
            if (typeof window.initBcsMagneticDropdowns === 'function') boot();
            else existing.addEventListener('load', boot, { once: true });
            return;
        }
        var dropdownScript = document.createElement('script');
        dropdownScript.id = scriptId;
        dropdownScript.src = base + 'assets/js/nav-dropdown.js?v=2';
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
            if (isOpen) lockBodyScroll();
            else {
                if (subPanelEl) subPanelEl.classList.remove('active');
                if (aboutSubPanelEl) aboutSubPanelEl.classList.remove('active');
                navLinks.classList.remove('stocks-open');
                navLinks.classList.remove('about-open');
                unlockBodyScroll();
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

    window.addEventListener('adminConfirmed', function () {
        var links = nav.querySelector('.nav-links');
        if (!links) {
            var v2StaffLinks = nav.querySelector('.bcs-v2-nav-staff') || document.querySelector('.bcs-v2-nav-staff');
            if (v2StaffLinks) v2StaffLinks.hidden = false;
            return;
        }
        var logoutLi = links.querySelector('li:last-child');
        if (!links.querySelector('.agents-nav-link')) {
            var agentsLi = document.createElement('li');
            agentsLi.innerHTML = '<a href="' + base + 'agents" class="agents-nav-link" style="color:var(--primary-gold);font-weight:700;">AGENTS</a>';
            links.insertBefore(agentsLi, logoutLi);
        }
        if (!links.querySelector('.admin-nav-link')) {
            var adminLi = document.createElement('li');
            adminLi.innerHTML = '<a href="' + base + 'admin" class="admin-nav-link" style="color:var(--primary-gold);font-weight:700;">ADMIN</a>';
            links.insertBefore(adminLi, logoutLi);
        }
    });

    window.__bcsNavBuilders = {
        buildBrandLockup: function (href) { return buildBrandLockup(href, base); },
        buildAuthChipLogin: function () { return buildAuthChipLogin(base); },
        buildAuthChipLogout: buildAuthChipLogout,
        wrapNavShell: wrapNavShell,
        publicNav: function () { return publicNav(base); },
        internalNav: function () { return internalNav(base, readNavContext()); }
    };

    window.__bcsNavInjected = true;
    window.__bcsNavLoaderChain = 'classic-script→nav-component.mjs→nav-markup.mjs';

    if (type === 'internal' || (type === 'public' && readNavContext().isLoggedIn)) {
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