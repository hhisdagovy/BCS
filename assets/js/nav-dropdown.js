/**
 * BCS global magnetic navigation dropdown behavior.
 * Works with nav-component.js markup (.magnetic-dropdown, .magnetic-dropdown__link).
 */
(function (global) {
    'use strict';

    var MOBILE_BREAKPOINT = 768;
    var MAX_TRANSLATE_X = 8;
    var MAX_TRANSLATE_Y = 5;
    var MAGNETIC_SCALE = 1.03;
    var HOVER_CLOSE_DELAY = 240;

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
        return dropdown.querySelector('.magnetic-dropdown__menu, .nav-stocks-dropdown, .nav-about-dropdown');
    }

    function getTrigger(dropdown) {
        return dropdown.querySelector(':scope > a, :scope > button.nav-stocks-trigger, :scope > button');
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

    function closeDropdown(dropdown) {
        setExpanded(dropdown, false);
    }

    function openDropdown(dropdown) {
        setExpanded(dropdown, true);
    }

    function closeAllDropdowns(except, root) {
        var scope = root || document;
        scope.querySelectorAll('.magnetic-dropdown, .nav-stocks-item, .nav-about-item').forEach(function (dropdown) {
            if (dropdown !== except) {
                closeDropdown(dropdown);
            }
        });
    }

    function resetMagneticLink(link) {
        link.style.transform = '';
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

        link.style.transform =
            'translate3d(' + translateX + 'px, ' + (-2 + translateY) + 'px, 0) scale(' + MAGNETIC_SCALE + ')';
        link.classList.add('is-magnetic');
    }

    function initMagneticLinks(root) {
        if (prefersReducedMotion() || !isFinePointer()) {
            return;
        }

        var scope = root || document;
        scope.querySelectorAll('.magnetic-dropdown__link').forEach(function (link) {
            if (link.dataset.bcsMagneticBound === '1') return;
            link.dataset.bcsMagneticBound = '1';

            link.addEventListener('mousemove', function (event) {
                applyMagneticTransform(link, event);
            });

            link.addEventListener('mouseleave', function () {
                resetMagneticLink(link);
            });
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
                closeAllDropdowns(dropdown, root);
                setExpanded(dropdown, willOpen);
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

            function scheduleClose() {
                closeTimer = setTimeout(function () {
                    closeDropdown(dropdown);
                }, HOVER_CLOSE_DELAY);
            }

            /* Menu is absolutely positioned below the li box — bind trigger + menu
               separately so the cursor path never collapses the menu mid-travel. */
            trigger.addEventListener('mouseenter', cancelClose);
            menu.addEventListener('mouseenter', cancelClose);
            trigger.addEventListener('mouseleave', scheduleClose);
            menu.addEventListener('mouseleave', scheduleClose);
        }
    }

    function initGlobalListeners(root) {
        if (global.__bcsNavDropdownListenersBound) return;
        global.__bcsNavDropdownListenersBound = true;

        document.addEventListener('click', function (event) {
            if (isMobile() && !event.target.closest('.magnetic-dropdown, .nav-stocks-item, .nav-about-item')) {
                closeAllDropdowns(null, root);
            }
        });

        window.addEventListener('resize', function () {
            if (!isMobile()) {
                closeAllDropdowns(null, root);
            }
        });
    }

    function initBcsMagneticDropdowns(root) {
        var scope = root || document;
        scope.querySelectorAll('.magnetic-dropdown, .nav-stocks-item, .nav-about-item').forEach(function (dropdown) {
            initDropdown(dropdown, scope);
        });
        initMagneticLinks(scope);
        initGlobalListeners(scope);
    }

    global.initBcsMagneticDropdowns = initBcsMagneticDropdowns;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            initBcsMagneticDropdowns(document);
        });
    } else {
        initBcsMagneticDropdowns(document);
    }
})(window);
