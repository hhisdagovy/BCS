/**
 * BCS global magnetic navigation dropdown behavior.
 * Works with nav-component.js markup (.magnetic-dropdown, .magnetic-dropdown__link).
 * Desktop and mobile: click/tap to open and close (no hover-open).
 */
(function (global) {
    'use strict';

    var MAX_TRANSLATE_X = 8;
    var MAX_TRANSLATE_Y = 5;
    var MAGNETIC_SCALE = 1.04;
    var DECK_REVEAL_DURATION_MS = 220;
    var DECK_REVEAL_STEP_MS = 70;
    /* Keep in sync with --deck-panel-duration in global.css */
    var DECK_PANEL_DURATION_MS = 420;
    var DRAWER_DURATION_MS = 300;
    var DRAWER_CLOSE_DURATION_MS = 240;

    var closingTimers = typeof WeakMap === 'function' ? new WeakMap() : null;
    var closingTimersFallback = {};
    var settleTimers = typeof WeakMap === 'function' ? new WeakMap() : null;

    function prefersReducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function isFinePointer() {
        return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    }

    function getMenu(dropdown) {
        return dropdown.querySelector(
            '.magnetic-dropdown__menu, .nav-stocks-dropdown, .nav-about-dropdown, .nav-admin-dropdown'
        );
    }

    function getTrigger(dropdown) {
        return dropdown.querySelector(
            ':scope > .nav-stocks-trigger, :scope > .nav-about-trigger, :scope > .nav-admin-trigger, :scope > [aria-haspopup="true"]'
        );
    }

    function resetDeckAnimation(menu) {
        if (!menu) {
            return;
        }
        menu.style.animation = '';
        menu.style.clipPath = '';
        menu.style.transform = '';
        menu.querySelectorAll('.magnetic-dropdown--deck > li, :scope > li').forEach(function (item) {
            item.style.animation = 'none';
            item.style.opacity = '';
            item.style.transform = '';
            item.style.pointerEvents = '';
            void item.offsetHeight;
            item.style.animation = '';
        });
    }

    /* After the open cascade finishes, drop animation fill so magnetic
       transform on each link is free to follow the cursor. */
    function settleDeckForMagnetic(dropdown) {
        var menu = getMenu(dropdown);
        if (!menu || !menu.classList.contains('magnetic-dropdown--deck')) {
            return;
        }
        if (settleTimers) {
            var prior = settleTimers.get(dropdown);
            if (prior) {
                clearTimeout(prior);
            }
        }
        var wait = getDeckOpenDuration(dropdown) + 40;
        var timer = setTimeout(function () {
            if (!dropdown.classList.contains('is-open') || dropdown.classList.contains('is-closing')) {
                return;
            }
            menu.style.animation = 'none';
            menu.style.clipPath = menu.classList.contains('magnetic-dropdown--drawer') ? 'none' : 'inset(0 0 0 0)';
            menu.style.transform = 'none';
            menu.querySelectorAll(':scope > li').forEach(function (item) {
                item.style.animation = 'none';
                item.style.opacity = '1';
                item.style.transform = 'none';
                item.style.pointerEvents = 'auto';
            });
            if (settleTimers) {
                settleTimers.delete(dropdown);
            }
        }, wait);
        if (settleTimers) {
            settleTimers.set(dropdown, timer);
        }
    }

    function clearDeckSettle(dropdown) {
        if (settleTimers) {
            var prior = settleTimers.get(dropdown);
            if (prior) {
                clearTimeout(prior);
                settleTimers.delete(dropdown);
            }
        }
        var menu = getMenu(dropdown);
        if (!menu) {
            return;
        }
        menu.style.animation = '';
        menu.style.clipPath = '';
        menu.style.transform = '';
        menu.querySelectorAll(':scope > li').forEach(function (item) {
            item.style.animation = '';
            item.style.opacity = '';
            item.style.transform = '';
            item.style.pointerEvents = '';
        });
    }

    function getLinks(dropdown) {
        var menu = getMenu(dropdown);
        if (!menu) return [];
        return Array.prototype.slice.call(menu.querySelectorAll('.magnetic-dropdown__link, a'));
    }

    function setExpanded(dropdown, expanded) {
        var trigger = getTrigger(dropdown);
        if (trigger) {
            trigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        }
        dropdown.classList.toggle('is-open', expanded);
    }

    function getClosingTimer(dropdown) {
        if (closingTimers) {
            return closingTimers.get(dropdown);
        }
        return closingTimersFallback[dropdown.dataset.bcsDropdownId || ''];
    }

    function setClosingTimer(dropdown, timer) {
        if (closingTimers) {
            if (timer) {
                closingTimers.set(dropdown, timer);
            } else {
                closingTimers.delete(dropdown);
            }
            return;
        }
        var key = dropdown.dataset.bcsDropdownId;
        if (!key) {
            key = 'dd-' + Math.random().toString(36).slice(2);
            dropdown.dataset.bcsDropdownId = key;
        }
        if (timer) {
            closingTimersFallback[key] = timer;
        } else {
            delete closingTimersFallback[key];
        }
    }

    function cancelClosing(dropdown) {
        var timer = getClosingTimer(dropdown);
        if (timer) {
            clearTimeout(timer);
            setClosingTimer(dropdown, null);
        }
        dropdown.classList.remove('is-closing');
    }

    function getDeckOpenDuration(dropdown) {
        var menu = getMenu(dropdown);
        if (menu && menu.classList.contains('magnetic-dropdown--drawer')) return DRAWER_DURATION_MS;
        if (!menu || !menu.classList.contains('magnetic-dropdown--deck')) {
            return DECK_PANEL_DURATION_MS;
        }
        var count = menu.children.length;
        if (count <= 0) {
            return DECK_PANEL_DURATION_MS;
        }
        var itemDuration = ((count - 1) * DECK_REVEAL_STEP_MS) + DECK_REVEAL_DURATION_MS;
        return Math.max(itemDuration, DECK_PANEL_DURATION_MS);
    }

    function getDeckCloseDuration(dropdown) {
        var menu = getMenu(dropdown);
        if (menu && menu.classList.contains('magnetic-dropdown--drawer')) return DRAWER_CLOSE_DURATION_MS;
        return getDeckOpenDuration(dropdown);
    }

    function shouldAnimateClose(dropdown, immediate) {
        return !immediate &&
            !prefersReducedMotion() &&
            getDeckCloseDuration(dropdown) > 0 &&
            (dropdown.classList.contains('is-open') || dropdown.classList.contains('is-closing'));
    }

    function closeDropdown(dropdown, immediate) {
        if (!dropdown) {
            return;
        }

        cancelClosing(dropdown);

        if (!dropdown.classList.contains('is-open') && !dropdown.classList.contains('is-closing')) {
            dropdown.classList.remove('is-closing');
            setExpanded(dropdown, false);
            return;
        }

        if (!shouldAnimateClose(dropdown, immediate)) {
            getLinks(dropdown).forEach(resetMagneticLink);
            clearDeckSettle(dropdown);
            setExpanded(dropdown, false);
            dropdown.classList.remove('is-closing');
            return;
        }

        getLinks(dropdown).forEach(resetMagneticLink);
        /* Drop settled inline styles so the CSS slide-up cascade can run. */
        clearDeckSettle(dropdown);
        var menu = getMenu(dropdown);
        if (menu) {
            void menu.offsetHeight;
        }
        dropdown.classList.add('is-closing');
        if (menu) {
            /* Retrigger panel close animation after settle clear. */
            menu.style.animation = 'none';
            void menu.offsetHeight;
            menu.style.animation = '';
            menu.querySelectorAll(':scope > li').forEach(function (item) {
                item.style.animation = 'none';
                void item.offsetHeight;
                item.style.animation = '';
            });
        }
        var trigger = getTrigger(dropdown);
        if (trigger) {
            trigger.setAttribute('aria-expanded', 'false');
        }
        if (trigger && document.activeElement && dropdown.contains(document.activeElement)) {
            trigger.blur();
        }

        var timer = setTimeout(function () {
            dropdown.classList.remove('is-closing');
            dropdown.classList.remove('is-open');
            clearDeckSettle(dropdown);
            setClosingTimer(dropdown, null);
        }, getDeckCloseDuration(dropdown));
        setClosingTimer(dropdown, timer);
    }

    function placeDrawer(dropdown) {
        var menu = getMenu(dropdown);
        var trigger = getTrigger(dropdown);
        if (!menu || !trigger || !menu.classList.contains('magnetic-dropdown--drawer')) return;
        if (!window.matchMedia('(min-width: 769px)').matches) return;
        var shell = menu.offsetParent;
        if (!shell) return;
        var shellRect = shell.getBoundingClientRect();
        var triggerRect = trigger.getBoundingClientRect();
        var left = triggerRect.left + triggerRect.width / 2 - shellRect.left - menu.offsetWidth / 2;
        menu.style.left = Math.max(16, Math.min(left, shell.clientWidth - menu.offsetWidth - 16)) + 'px';
    }

    function openDropdown(dropdown) {
        var wasOpen = dropdown.classList.contains('is-open');
        cancelClosing(dropdown);
        clearDeckSettle(dropdown);
        if (!wasOpen) {
            resetDeckAnimation(getMenu(dropdown));
        }
        setExpanded(dropdown, true);
        placeDrawer(dropdown);
        settleDeckForMagnetic(dropdown);
    }

    function closeAllDropdowns(except, root, immediate) {
        var scope = root || document;
        scope.querySelectorAll('.magnetic-dropdown').forEach(function (dropdown) {
            if (dropdown !== except) {
                closeDropdown(dropdown, immediate);
            }
        });
    }

    function resetMagneticLink(link) {
        if (!link) return;
        link.style.transform = '';
        link.style.removeProperty('--magnetic-shadow-x');
        link.style.removeProperty('--magnetic-shadow-y');
        link.classList.remove('is-magnetic');
    }

    function applyMagneticTransform(link, event) {
        var rect = link.getBoundingClientRect();
        var centerX = rect.left + rect.width / 2;
        var centerY = rect.top + rect.height / 2;
        var ratioX = (event.clientX - centerX) / (rect.width / 2 || 1);
        var ratioY = (event.clientY - centerY) / (rect.height / 2 || 1);
        var translateX = Math.max(-MAX_TRANSLATE_X, Math.min(MAX_TRANSLATE_X, ratioX * MAX_TRANSLATE_X));
        var translateY = Math.max(-MAX_TRANSLATE_Y, Math.min(MAX_TRANSLATE_Y, ratioY * MAX_TRANSLATE_Y));

        link.style.setProperty('--magnetic-shadow-x', (-translateX * 0.7).toFixed(2) + 'px');
        link.style.setProperty('--magnetic-shadow-y', (6 + translateY * 0.45).toFixed(2) + 'px');
        link.style.transform =
            'translate3d(' + translateX + 'px, ' + (-2 + translateY) + 'px, 0) scale(' + MAGNETIC_SCALE + ')';
        link.classList.add('is-magnetic');
    }

    function initMagneticLinks(root) {
        if (prefersReducedMotion() || !isFinePointer() || !root) {
            return;
        }

        if (root.dataset.bcsMagneticDelegate === '1') {
            return;
        }
        root.dataset.bcsMagneticDelegate = '1';

        var activeLink = null;

        root.addEventListener('mousemove', function (event) {
            var link = event.target.closest('.magnetic-dropdown__link');
            if (!link || !root.contains(link)) {
                if (activeLink) {
                    resetMagneticLink(activeLink);
                    activeLink = null;
                }
                return;
            }

            if (activeLink && activeLink !== link) {
                resetMagneticLink(activeLink);
            }

            activeLink = link;
            if (link.closest('.magnetic-dropdown--drawer')) {
                /* Drawer rows don't chase the cursor; the light under them does. */
                resetMagneticLink(link);
                var rect = link.getBoundingClientRect();
                link.style.setProperty('--mx', (event.clientX - rect.left) + 'px');
                link.style.setProperty('--my', (event.clientY - rect.top) + 'px');
            } else applyMagneticTransform(link, event);
        });

        root.addEventListener('mouseleave', function () {
            if (activeLink) {
                resetMagneticLink(activeLink);
                activeLink = null;
            }
        });
    }

    function initDropdown(dropdown, root) {
        var trigger = getTrigger(dropdown);
        var menu = getMenu(dropdown);
        if (!trigger || !menu) return;

        if (dropdown.dataset.bcsDropdownBound === '1') return;
        dropdown.dataset.bcsDropdownBound = '1';

        if (!trigger.hasAttribute('role')) {
            trigger.setAttribute('role', 'button');
        }
        if (!trigger.hasAttribute('aria-haspopup')) {
            trigger.setAttribute('aria-haspopup', 'true');
        }
        if (!trigger.hasAttribute('aria-expanded')) {
            trigger.setAttribute('aria-expanded', 'false');
        }
        if (!menu.hasAttribute('role')) {
            menu.setAttribute('role', 'menu');
        }

        if (menu.closest('nav.nav-premium')) menu.classList.add('magnetic-dropdown--drawer');

        if (menu.classList.contains('magnetic-dropdown--deck')) {
            var deckCount = menu.children.length;
            menu.style.setProperty('--deck-max', Math.max(0, deckCount - 1));
            menu.style.setProperty('--deck-panel-duration', DECK_PANEL_DURATION_MS + 'ms');
        }

        getLinks(dropdown).forEach(function (link) {
            if (!link.classList.contains('magnetic-dropdown__link')) {
                link.classList.add('magnetic-dropdown__link');
            }
            if (!link.hasAttribute('role')) {
                link.setAttribute('role', 'menuitem');
            }
            if (link.parentElement) {
                link.parentElement.setAttribute('role', 'none');
            }
        });

        function toggleDropdown(event) {
            if (event) {
                if (trigger.getAttribute('href') === '#') {
                    event.preventDefault();
                }
                event.stopPropagation();
            }
            var isOpen = dropdown.classList.contains('is-open') &&
                !dropdown.classList.contains('is-closing');
            /* Close siblings immediately so only one panel animates. */
            closeAllDropdowns(dropdown, root, true);
            if (!isOpen) {
                openDropdown(dropdown);
            } else {
                /* Self-close slides up — do not snap shut. */
                closeDropdown(dropdown, false);
            }
        }

        trigger.addEventListener('click', toggleDropdown);

        trigger.addEventListener('keydown', function (event) {
            var links = getLinks(dropdown);
            var focusedIndex = links.indexOf(document.activeElement);
            var key = event.key;

            if (key === 'Escape') {
                closeDropdown(dropdown, false);
                trigger.focus();
                return;
            }

            /* Space activates role=button triggers. Enter falls through to the native click. */
            if (key === ' ' || key === 'Spacebar') {
                event.preventDefault();
                toggleDropdown(event);
                return;
            }

            if (key === 'ArrowDown') {
                event.preventDefault();
                if (!dropdown.classList.contains('is-open')) {
                    closeAllDropdowns(dropdown, root, true);
                    openDropdown(dropdown);
                }
                if (links.length) {
                    links[0].focus();
                }
                return;
            }

            if (key === 'ArrowUp' && document.activeElement === trigger) {
                event.preventDefault();
                if (!dropdown.classList.contains('is-open')) {
                    closeAllDropdowns(dropdown, root, true);
                    openDropdown(dropdown);
                }
                if (links.length) {
                    links[links.length - 1].focus();
                }
                return;
            }

            if (!links.length) return;

            if (key === 'ArrowDown' && focusedIndex >= 0) {
                event.preventDefault();
                links[Math.min(focusedIndex + 1, links.length - 1)].focus();
            }

            if (key === 'ArrowUp' && focusedIndex >= 0) {
                event.preventDefault();
                if (focusedIndex === 0) {
                    closeDropdown(dropdown, false);
                    trigger.focus();
                } else {
                    links[focusedIndex - 1].focus();
                }
            }
        });

        menu.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                closeDropdown(dropdown, false);
                trigger.focus();
            }
        });
    }

    function initGlobalListeners() {
        if (global.__bcsNavDropdownListenersBound) return;
        global.__bcsNavDropdownListenersBound = true;

        document.addEventListener('click', function (event) {
            if (!event.target.closest('.magnetic-dropdown')) {
                /* Click-away must slide up, not snap shut. */
                closeAllDropdowns(null, null, false);
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                closeAllDropdowns(null, null, false);
            }
        });

        window.addEventListener('resize', function () {
            closeAllDropdowns(null, null, true);
        });
    }

    /* Ticker logos are decoration the crawler fallback doesn't need, so
       they arrive at runtime rather than rewriting every page's raw nav.
       The root comes from the link itself, which keeps preview and nested
       pages honest. A missing mark simply leaves the ticker alone. */
    var LOGO_EXT = { SPY: 'png', NVDA: 'png', AMZN: 'png' };
    function addTickerLogos(root) {
        root.querySelectorAll('.sd-ticker').forEach(function (ticker) {
            var link = ticker.closest('a');
            if (!link || link.querySelector('.sd-logo')) return;
            var sym = ticker.textContent.trim();
            if (!/^[A-Z]{1,6}$/.test(sym)) return;
            var img = document.createElement('img');
            img.className = 'sd-logo' + (sym === 'AAPL' ? ' sd-logo--dark' : sym === 'SPY' ? ' sd-logo--native' : '');
            img.alt = '';
            img.setAttribute('aria-hidden', 'true');
            img.width = 21; img.height = 21;
            img.loading = 'lazy';
            img.onerror = function () { img.remove(); };
            img.src = link.href.replace(/pages\/signals\/.*$/, '') +
                'assets/logos/' + sym + '.' + (LOGO_EXT[sym] || 'svg');
            link.insertBefore(img, ticker);
        });
    }

    function initBcsMagneticDropdowns(root) {
        if (!root) return;

        root.querySelectorAll('.magnetic-dropdown').forEach(function (dropdown) {
            initDropdown(dropdown, root);
        });
        addTickerLogos(root);
        initMagneticLinks(root);
        initGlobalListeners();
    }

    global.initBcsMagneticDropdowns = initBcsMagneticDropdowns;
})(window);
