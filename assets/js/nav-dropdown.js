/**
 * BCS global magnetic navigation dropdown behavior.
 * Works with nav-component.js markup (.magnetic-dropdown, .magnetic-dropdown__link).
 */
(function (global) {
    'use strict';

    var MOBILE_BREAKPOINT = 768;
    var MAX_TRANSLATE_X = 8;
    var MAX_TRANSLATE_Y = 5;
    var MAGNETIC_SCALE = 1.04;
    var HOVER_CLOSE_DELAY = 380;
    var DECK_REVEAL_DURATION_MS = 220;
    var DECK_REVEAL_STEP_MS = 70;

    var closingTimers = typeof WeakMap === 'function' ? new WeakMap() : null;
    var closingTimersFallback = {};

    function isMobile() {
        return window.innerWidth <= MOBILE_BREAKPOINT;
    }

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
        menu.querySelectorAll('.magnetic-dropdown--deck > li').forEach(function (item) {
            item.style.animation = 'none';
            void item.offsetHeight;
            item.style.animation = '';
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

    function getDeckCloseDuration(dropdown) {
        var menu = getMenu(dropdown);
        if (!menu || !menu.classList.contains('magnetic-dropdown--deck')) {
            return 0;
        }
        var count = menu.children.length;
        if (count <= 0) {
            return 0;
        }
        return ((count - 1) * DECK_REVEAL_STEP_MS) + DECK_REVEAL_DURATION_MS;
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

        if (!dropdown.classList.contains('is-open')) {
            dropdown.classList.remove('is-closing');
            setExpanded(dropdown, false);
            return;
        }

        if (!shouldAnimateClose(dropdown, immediate)) {
            getLinks(dropdown).forEach(resetMagneticLink);
            setExpanded(dropdown, false);
            dropdown.classList.remove('is-closing');
            return;
        }

        getLinks(dropdown).forEach(resetMagneticLink);
        dropdown.classList.add('is-closing');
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
            setClosingTimer(dropdown, null);
        }, getDeckCloseDuration(dropdown));
        setClosingTimer(dropdown, timer);
    }

    function openDropdown(dropdown) {
        var wasOpen = dropdown.classList.contains('is-open');
        cancelClosing(dropdown);
        if (!wasOpen) {
            resetDeckAnimation(getMenu(dropdown));
        }
        setExpanded(dropdown, true);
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
            applyMagneticTransform(link, event);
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

        if (menu.classList.contains('magnetic-dropdown--deck')) {
            var deckCount = menu.children.length;
            menu.style.setProperty('--deck-max', Math.max(0, deckCount - 1));
            menu.style.setProperty('--deck-panel-duration', getDeckCloseDuration(dropdown) + 'ms');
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

        trigger.addEventListener('click', function (event) {
            if (trigger.getAttribute('href') === '#') {
                event.preventDefault();
            }
            if (isMobile()) {
                var willOpen = !dropdown.classList.contains('is-open');
                closeAllDropdowns(dropdown, root, true);
                if (willOpen) {
                    openDropdown(dropdown);
                } else {
                    closeDropdown(dropdown, true);
                }
            }
        });

        trigger.addEventListener('keydown', function (event) {
            var links = getLinks(dropdown);
            var focusedIndex = links.indexOf(document.activeElement);

            if (event.key === 'Escape') {
                closeDropdown(dropdown);
                trigger.focus();
                return;
            }

            if (event.key === 'ArrowDown') {
                event.preventDefault();
                openDropdown(dropdown);
                if (links.length) {
                    links[0].focus();
                }
                return;
            }

            if (event.key === 'ArrowUp' && document.activeElement === trigger) {
                event.preventDefault();
                openDropdown(dropdown);
                if (links.length) {
                    links[links.length - 1].focus();
                }
                return;
            }

            if (!links.length) return;

            if (event.key === 'ArrowDown' && focusedIndex >= 0) {
                event.preventDefault();
                links[Math.min(focusedIndex + 1, links.length - 1)].focus();
            }

            if (event.key === 'ArrowUp' && focusedIndex >= 0) {
                event.preventDefault();
                if (focusedIndex === 0) {
                    closeDropdown(dropdown);
                    trigger.focus();
                } else {
                    links[focusedIndex - 1].focus();
                }
            }
        });

        menu.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                closeDropdown(dropdown);
                trigger.focus();
            }
        });

        if (isFinePointer()) {
            var closeTimer = null;

            function cancelClose() {
                if (closeTimer) {
                    clearTimeout(closeTimer);
                    closeTimer = null;
                }
                openDropdown(dropdown);
            }

            function isMovingWithinDropdown(event) {
                var related = event.relatedTarget;
                if (!related) return false;
                if (dropdown === related || dropdown.contains(related)) return true;
                var parentUl = dropdown.parentElement;
                return !!(parentUl && parentUl === related);
            }

            function scheduleClose(event) {
                if (event && isMovingWithinDropdown(event)) {
                    return;
                }
                closeTimer = setTimeout(function () {
                    closeDropdown(dropdown);
                }, HOVER_CLOSE_DELAY);
            }

            dropdown.addEventListener('mouseenter', cancelClose);
            dropdown.addEventListener('mouseleave', scheduleClose);
            menu.addEventListener('mouseenter', cancelClose);
            menu.addEventListener('mouseleave', scheduleClose);

            trigger.addEventListener('focus', cancelClose);
            dropdown.addEventListener('focusin', cancelClose);
            dropdown.addEventListener('focusout', function (event) {
                if (event.relatedTarget && dropdown.contains(event.relatedTarget)) {
                    return;
                }
                scheduleClose(event);
            });
        }
    }

    function initGlobalListeners() {
        if (global.__bcsNavDropdownListenersBound) return;
        global.__bcsNavDropdownListenersBound = true;

        document.addEventListener('click', function (event) {
            if (isMobile() && !event.target.closest('.magnetic-dropdown')) {
                closeAllDropdowns(null, null, true);
            }
        });

        window.addEventListener('resize', function () {
            if (!isMobile()) {
                closeAllDropdowns(null, null, true);
            }
        });
    }

    function initBcsMagneticDropdowns(root) {
        if (!root) return;

        root.querySelectorAll('.magnetic-dropdown').forEach(function (dropdown) {
            initDropdown(dropdown, root);
        });
        initMagneticLinks(root);
        initGlobalListeners();
    }

    global.initBcsMagneticDropdowns = initBcsMagneticDropdowns;
})(window);
