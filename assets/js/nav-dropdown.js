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
            stopDrop(getMenu(dropdown));
            clearDeckSettle(dropdown);
            setExpanded(dropdown, false);
            dropdown.classList.remove('is-closing');
            return;
        }

        /* The drawer goes back up the way it came down, from wherever it
           currently is. The timer only exists so a paused tab can't leave
           a closed overlay sitting on the page. */
        if (isDropDrawer(getMenu(dropdown)) && getMenu(dropdown)._bcsDrop) {
            getLinks(dropdown).forEach(resetMagneticLink);
            dropdown.classList.add('is-closing');
            var dropTrigger = getTrigger(dropdown);
            if (dropTrigger) dropTrigger.setAttribute('aria-expanded', 'false');
            if (dropTrigger && document.activeElement && dropdown.contains(document.activeElement)) {
                dropTrigger.blur();
            }
            var finishDrop = function () {
                if (!dropdown.classList.contains('is-closing')) return;
                stopDrop(getMenu(dropdown));
                dropdown.classList.remove('is-closing');
                dropdown.classList.remove('is-open');
                setClosingTimer(dropdown, null);
            };
            animateDrop(getMenu(dropdown), 0, finishDrop);
            setClosingTimer(dropdown, setTimeout(finishDrop, 700));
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
        /* Keep the whole drop under the flat part of the pill. The fillets
           reach 34px past each side, and the pill starts curving up 31px
           from its ends, so a menu clamped closer than this would hang its
           curve in open air. */
        var placed = Math.max(42, Math.min(left, shell.clientWidth - menu.offsetWidth - 42));
        menu.style.left = placed + 'px';
        /* The pill's mask and the fillets read these, so the junction lands
           correctly whatever the trigger, the width, or the page. */
        paintDrop(menu, shell, placed, shell.clientHeight - menu.offsetTop);
    }

    /* One silhouette for a menu hanging from the pill. The path's top
       corners are concave arcs that flare out along the pill's bottom
       edge, so the menu and the bar read as one piece of glass. It's
       measured from the real menu each time it opens, which is why trigger
       position, width, and page don't need their own cases. */
    var DROP_R = 34;
    var DROP_B = 24;
    var dropSeq = 0;

    /* The silhouette at a given depth. It starts at the junction, never
       behind the pill: the old skin overlapped 16px up there, and the
       pill's bottom strip across the neck took double tint and read as a
       dark rectangle inside the bar. Fillets and bottom corners shrink
       together when the drop is shallow, so the shape stays a drop at
       every depth instead of a rectangle with impossible corners. */
    function dropPaths(w, hNow, j) {
        /* The fillet tips sit exactly on the junction. A pixel higher and
           the curve visibly steps up from the pill's bottom rim, which is
           the kind of thing Hamza spots at a glance. */
        var y = Math.max(0, j - 0.33), W = w + 2 * DROP_R;
        var d = hNow - y;
        if (d < 0.75) return { skin: '', rim: '', neck: '', ret: '', r: 0 };
        var k = Math.min(1, d / (DROP_R + DROP_B));
        var r = DROP_R * k, b = DROP_B * k, h = hNow;
        var xl = DROP_R - r, xr = W - DROP_R + r;
        var filletL = 'M' + xl + ' ' + y + ' A' + r + ' ' + r + ' 0 0 1 ' + DROP_R + ' ' + (y + r);
        var filletR = 'M' + (W - DROP_R) + ' ' + (y + r) + ' A' + r + ' ' + r + ' 0 0 1 ' + xr + ' ' + y;
        var bottom = 'M' + DROP_R + ' ' + (h - b) +
            ' A' + b + ' ' + b + ' 0 0 0 ' + (DROP_R + b) + ' ' + h +
            ' L' + (W - DROP_R - b) + ' ' + h +
            ' A' + b + ' ' + b + ' 0 0 0 ' + (W - DROP_R) + ' ' + (h - b);
        /* The rim runs past each fillet tip along the junction, and the
           pill's mask cuts wider to match, with the stroke overlapping the
           mask's edge by 4px on each side. A butt joint between two
           renderers always ticks somewhere; an overlap in the same color
           at the same height doesn't. */
        var body = filletL.slice(filletL.indexOf(' A')) + ' L' + DROP_R + ' ' + (h - b) +
            bottom.slice(bottom.indexOf(' A')) +
            ' L' + (W - DROP_R) + ' ' + (y + r) +
            filletR.slice(filletR.indexOf(' A'));
        var rim = 'M' + (xl - 12) + ' ' + y + ' L' + xl + ' ' + y + body + ' L' + (xr + 12) + ' ' + y;
        /* The skin's top edge rides a little higher than the fillet tips,
           because the pill's mask cuts its last 1.5px across the neck and
           something has to be behind that cut. Without the extra strip
           there's a gap showing the page, a black line right through the
           joint. The strip carries the same sampled light, and it stops
           at the mask's edge, so it doesn't double-tint the pill. */
        var top = y - 1.8;
        return {
            skin: 'M' + (xl - 8) + ' ' + y + ' L' + xl + ' ' + y + body +
                ' L' + (xr + 8) + ' ' + y + ' L' + (xr + 8) + ' ' + top +
                ' L' + (xl - 8) + ' ' + top + ' Z',
            rim: rim,
            neck: 'M' + (xl - 12) + ' ' + y + ' L' + xl + ' ' + y +
                filletL.slice(filletL.indexOf(' A')) + ' ' + filletR + ' L' + (xr + 12) + ' ' + y,
            ret: bottom, r: r
        };
    }

    function ensureDropSkin(menu) {
        if (menu.querySelector(':scope > .nav-drop-skin')) return;
        /* The shadow is a filled path under a real blur, not a clipped box
           with a CSS filter. Clip runs after filter in CSS, so the old one
           was a hard-edged silhouette offset 18px down, and on a bright
           page you could read its whole outline. */
        var shadow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        shadow.setAttribute('class', 'nav-drop-shadow');
        shadow.innerHTML = '<defs><filter id="bcs-drop-blur-' + (dropSeq + 1) +
            '" x="-30%" y="-30%" width="160%" height="160%">' +
            '<feGaussianBlur stdDeviation="13"/></filter></defs>' +
            '<path fill="rgba(0,0,0,0.5)" filter="url(#bcs-drop-blur-' + (dropSeq + 1) + ')"/>';
        var skin = document.createElement('span');
        skin.className = 'nav-drop-skin';
        var rim = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        rim.setAttribute('class', 'nav-drop-rim');
        /* An SVG clipPath rather than clip-path: path(), because Safari
           only learned the CSS form recently and the silhouette can't be a
           Chrome-only shape. The rim is three strokes in the pill's own
           inset colors, not a diagonal gradient invented for the panel:
           the faint edge all around, the cool return on the bottom, and
           that same return on the fillets, fading down the sides, so the
           light doesn't change color or strength where the fillet meets
           the pill's bottom rim. */
        menu._bcsDropClip = 'bcs-drop-clip-' + (++dropSeq);
        rim.innerHTML = '<defs><clipPath id="' + menu._bcsDropClip + '"><path/></clipPath>' +
            '<linearGradient id="' + menu._bcsDropClip + '-neck" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="42">' +
            '<stop offset="0" stop-color="#c3d6ee" stop-opacity=".24"/>' +
            '<stop offset="1" stop-color="#c3d6ee" stop-opacity="0"/></linearGradient></defs>' +
            '<path class="rim-base"/><path class="rim-neck" stroke="url(#' + menu._bcsDropClip + '-neck)"/>' +
            '<path class="rim-return"/>';
        [shadow, skin, rim].forEach(function (el) {
            el.setAttribute('aria-hidden', 'true');
            menu.appendChild(el);
        });
        menu.classList.add('nav-drop');
    }

    /* Draw the drop at progress p. One function owns the silhouette, the
       rim, the pill's rim mask, the bottom sheen, and which rows show, so
       nothing can disagree mid-flight the way the static mask and the
       scaleX neck used to. */
    function applyDrop(menu, p) {
        var d = menu._bcsDrop;
        if (!d) return;
        menu._bcsDropP = p;
        var j0 = Math.max(0, d.j);
        var hNow = j0 + p * (d.h - j0);
        var paths = dropPaths(d.w, hNow, d.j);
        var rim = menu.querySelector(':scope > .nav-drop-rim');
        rim.querySelector('clipPath path').setAttribute('d', paths.skin);
        rim.querySelector('.rim-base').setAttribute('d', paths.rim);
        rim.querySelector('.rim-neck').setAttribute('d', paths.neck);
        rim.querySelector('.rim-return').setAttribute('d', paths.ret);
        menu.style.setProperty('--drop-hnow', hNow + 'px');
        d.shell.style.setProperty('--drop-r-now', (paths.r + 8) + 'px');
        var shadow = menu.querySelector(':scope > .nav-drop-shadow');
        if (shadow) {
            shadow.querySelector('path').setAttribute('d', paths.skin);
            shadow.style.opacity = Math.min(1, p * 1.8);
        }
        menu.style.pointerEvents = p >= 1 ? '' : 'none';
        menu.querySelectorAll(':scope > li').forEach(function (li) {
            if (p >= 1) {
                li.style.clipPath = '';
                li.style.opacity = '';
                li.style.visibility = '';
                return;
            }
            var top = li.offsetTop, bottom = top + li.offsetHeight;
            if (top >= hNow) {
                li.style.visibility = 'hidden';
                li.style.opacity = '0';
                li.style.clipPath = '';
                return;
            }
            li.style.visibility = '';
            li.style.clipPath = bottom > hNow ? 'inset(0 0 ' + (bottom - hNow) + 'px 0)' : '';
            /* A row settles in as the bottom passes it, over 36px of
               travel. No stagger timers, so reversing the drop reverses
               the rows with it. */
            li.style.opacity = Math.max(0, Math.min(1, (hNow - top) / 36));
        });
    }

    /* One critically damped spring on the drop's depth, and nothing else
       animates. Keyframes couldn't do this job: closing mid-open
       restarted from fully open and reopening mid-close restarted from
       zero, so going back and forth jumped. The spring carries its
       velocity through a reversal, it just turns around from wherever it
       is. No bounce, because a menu that overshoots is a toy, and the
       close is a touch stiffer so leaving feels quicker than arriving. */
    function animateDrop(menu, target, onDone) {
        var omega = target ? 26 : 30;
        if (menu._bcsDropRaf) cancelAnimationFrame(menu._bcsDropRaf);
        var last = null;
        function step(t) {
            if (last === null) last = t;
            var dt = Math.min(0.12, (t - last) / 1000);
            last = t;
            var p = menu._bcsDropP || 0, v = menu._bcsDropV || 0;
            /* Substeps, so a dropped frame doesn't stretch the whole
               motion out or make the integration wobble. */
            while (dt > 0) {
                var h = Math.min(dt, 0.004);
                v += (omega * omega * (target - p) - 2 * omega * v) * h;
                p += v * h;
                dt -= h;
            }
            if (p < 0) { p = 0; v = Math.max(0, v); }
            if (p > 1) { p = 1; v = Math.min(0, v); }
            menu._bcsDropV = v;
            if (Math.abs(target - p) < 0.004 && Math.abs(v) < 0.15) {
                menu._bcsDropRaf = null;
                menu._bcsDropV = 0;
                applyDrop(menu, target);
                if (onDone) onDone();
                return;
            }
            applyDrop(menu, p);
            menu._bcsDropRaf = requestAnimationFrame(step);
        }
        menu._bcsDropRaf = requestAnimationFrame(step);
    }

    function stopDrop(menu) {
        if (!menu) return;
        if (menu._bcsDropRaf) cancelAnimationFrame(menu._bcsDropRaf);
        menu._bcsDropRaf = null;
        menu._bcsDropV = 0;
        menu._bcsDropP = 0;
        menu.style.pointerEvents = '';
        menu.querySelectorAll(':scope > li').forEach(function (li) {
            li.style.clipPath = '';
            li.style.opacity = '';
            li.style.visibility = '';
        });
    }

    function isDropDrawer(menu) {
        return !!menu && menu.classList.contains('magnetic-dropdown--drawer') &&
            window.matchMedia('(min-width: 769px)').matches;
    }

    /* x and junction are in shell coordinates: where the neck sits, and how
       far the pill's bottom edge is from the menu's top. */
    function paintDrop(menu, shell, x, junction) {
        if (!menu || !shell || !menu.offsetWidth) return;
        ensureDropSkin(menu);
        var w = menu.offsetWidth, h = menu.offsetHeight;
        var rim = menu.querySelector(':scope > .nav-drop-rim');
        var clip = 'url(#' + menu._bcsDropClip + ')';
        menu.querySelector(':scope > .nav-drop-skin').style.clipPath = clip;
        var shadowEl = menu.querySelector(':scope > .nav-drop-shadow');
        shadowEl.setAttribute('viewBox', '-44 0 ' + (w + 2 * DROP_R + 88) + ' ' + (h + 72));
        shadowEl.setAttribute('preserveAspectRatio', 'none');
        rim.setAttribute('viewBox', '0 0 ' + (w + 2 * DROP_R) + ' ' + h);
        rim.setAttribute('preserveAspectRatio', 'none');
        var neck = rim.querySelector('linearGradient');
        neck.setAttribute('y1', Math.max(0, junction - 1));
        neck.setAttribute('y2', Math.max(0, junction - 1) + 44);
        /* The skin samples the pill's light in shell coordinates, so it
           needs the shell's size and its own origin inside the shell. The
           stylesheet positions the pill's exact gradients at the negative
           of that origin, which means the panel simply shows the part of
           the one light that falls below the bar. */
        menu.style.setProperty('--drop-sw', shell.clientWidth + 'px');
        menu.style.setProperty('--drop-sh', shell.clientHeight + 'px');
        menu.style.setProperty('--drop-lx', (x - DROP_R) + 'px');
        menu.style.setProperty('--drop-ly', (shell.clientHeight - junction) + 'px');
        menu.style.setProperty('--drop-j', junction + 'px');
        shell.style.setProperty('--drop-x', x + 'px');
        shell.style.setProperty('--drop-w', w + 'px');
        menu._bcsDrop = { shell: shell, x: x, j: junction, w: w, h: h };
        applyDrop(menu, menu._bcsDropP == null ? 1 : menu._bcsDropP);
        if (!menu._bcsDropObserved && window.ResizeObserver) {
            menu._bcsDropObserved = true;
            new ResizeObserver(function () {
                var d = menu._bcsDrop;
                if (d && menu.offsetWidth && (menu.offsetWidth !== d.w || menu.offsetHeight !== d.h)) {
                    paintDrop(menu, d.shell, d.x, d.j);
                }
            }).observe(menu);
        }
    }

    /* The member menu hangs from the same pill, so it gets the same drop.
       The workspace tray is excepted: it already slides through its own
       mask inside a different shell. */
    function initMemberDrop(root) {
        root.querySelectorAll('details.nav-member-menu').forEach(function (details) {
            if (details.dataset.bcsDropBound === '1' || details.closest('.nav-workspace')) return;
            details.dataset.bcsDropBound = '1';
            details.addEventListener('toggle', function () {
                if (!details.open || !window.matchMedia('(min-width: 769px)').matches) return;
                var menu = details.querySelector('.nav-member-dropdown');
                var shell = details.closest('.nav-shell-inner');
                if (!menu || !shell) return;
                paintDrop(menu, shell,
                    details.offsetLeft + menu.offsetLeft,
                    shell.clientHeight - details.offsetTop - menu.offsetTop);
            });
        });
    }

    function openDropdown(dropdown) {
        var wasOpen = dropdown.classList.contains('is-open');
        cancelClosing(dropdown);
        var menu = getMenu(dropdown);
        if (isDropDrawer(menu)) {
            /* Reopening mid-close keeps the current depth and velocity;
               a fresh open starts from the junction. The first frame is
               drawn synchronously, before paint, so the full panel never
               flashes. */
            if (!wasOpen) { menu._bcsDropP = 0; menu._bcsDropV = 0; }
            setExpanded(dropdown, true);
            placeDrawer(dropdown);
            if (!menu._bcsDrop) { settleDeckForMagnetic(dropdown); return; }
            if (prefersReducedMotion()) applyDrop(menu, 1);
            else animateDrop(menu, 1);
            return;
        }
        clearDeckSettle(dropdown);
        if (!wasOpen) {
            resetDeckAnimation(menu);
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
        initMemberDrop(root);
        initMagneticLinks(root);
        initGlobalListeners();
    }

    global.initBcsMagneticDropdowns = initBcsMagneticDropdowns;
})(window);
