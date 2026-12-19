/**
 * Defer below-fold dashboard widgets until their container nears the viewport.
 * Reuses dynamic script injection (same pattern as trading-journal chart libs).
 */
(function () {
    'use strict';

    const loaded = new Set();
    const readyGroups = new Set();

    function loadScript(src, options) {
        if (loaded.has(src)) {
            return Promise.resolve();
        }
        loaded.add(src);
        return new Promise((resolve, reject) => {
            const tag = document.createElement('script');
            tag.src = src;
            if (options && options.type) {
                tag.type = options.type;
            }
            if (options && options.defer) {
                tag.defer = true;
            }
            const timer = setTimeout(() => {
                tag.remove();
                reject(new Error('Timed out loading ' + src));
            }, 15000);
            tag.onload = () => { clearTimeout(timer); resolve(); };
            tag.onerror = () => { clearTimeout(timer); reject(new Error('Failed to load ' + src)); };
            document.head.appendChild(tag);
        });
    }

    function loadScriptChain(specs) {
        return specs.reduce((chain, spec) => {
            return chain.then(() => loadScript(spec.src, spec));
        }, Promise.resolve());
    }

    const widgets = [
        // Dark Pool section (top of dashboard): loads after first paint, never blocks it.
        { root: '#dash-darkpool', src: 'assets/js/pages/dark-pool-section.js?v=compact-market-summary', type: 'module' },
        { root: '#pulse-chart', src: 'assets/js/market-pulse.js', type: 'module' },
        {
            root: '#fg-gauge',
            group: 'fear-greed',
            scripts: [
                { src: 'assets/js/gauge.js', defer: true },
                { src: 'assets/js/fear-greed.js', defer: true }
            ]
        },
        { root: '#earnings-row', src: 'assets/js/earnings-calendar.js', type: 'module' },
        {
            root: '.card-econ',
            group: 'econ-monitor',
            scripts: [
                { src: 'assets/js/bls-data.js?v=20261130-econ-graph', type: 'module' }
            ]
        },
        {
            root: '#dd-alert-list, .sig-command-center',
            group: 'signal-stack',
            scripts: [
                { src: 'assets/js/backend-signals-dots.js?v=20261207-alert-targets', defer: true },
                { src: 'assets/js/backend-signals-pnl.js?v=20261203-merge-split', defer: true },
                { src: 'assets/js/backend-signals.js?v=20261219-dashboard', defer: true }
            ]
        }
    ];

    function markReady(group) {
        if (!group || readyGroups.has(group)) {
            return;
        }
        readyGroups.add(group);
        window.dispatchEvent(new CustomEvent('bcs-lazy-widget-ready', { detail: { group: group } }));
    }

    function loadWidget(spec) {
        const loadPromise = spec.scripts
            ? loadScriptChain(spec.scripts)
            : loadScript(spec.src, { type: spec.type, defer: spec.defer });

        return loadPromise
            .then(() => {
                if (spec.group) {
                    markReady(spec.group);
                }
            })
            .catch(() => {
                if (spec.group === 'signal-stack') {
                    document.dispatchEvent(new CustomEvent('bcs:dashboard-alerts',{detail:{rows:[],unavailable:true}}));
                } else if (spec.root === '#dash-darkpool') {
                    const loading=document.getElementById('ddp-loading'), error=document.getElementById('ddp-error');
                    if (loading && error) { loading.hidden=true; error.hidden=false; }
                }
            });
    }

    function observe() {
        if (!('IntersectionObserver' in window)) {
            widgets.forEach((w) => loadWidget(w));
            return;
        }

        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const spec = widgets.find((w) => entry.target.matches(w.root));
                if (!spec) return;
                io.unobserve(entry.target);
                loadWidget(spec);
            });
        }, { rootMargin: '240px 0px', threshold: 0.01 });

        widgets.forEach((w) => {
            const el = document.querySelector(w.root);
            if (el) io.observe(el);
        });
    }

    window.bcsLazyWidgetReady = function (group) {
        return readyGroups.has(group);
    };

    window.bcsWhenLazyWidgetReady = function (group, callback) {
        if (readyGroups.has(group)) {
            callback();
            return;
        }
        window.addEventListener('bcs-lazy-widget-ready', function handler(event) {
            if (event.detail && event.detail.group === group) {
                window.removeEventListener('bcs-lazy-widget-ready', handler);
                callback();
            }
        });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', observe);
    } else {
        observe();
    }
})();
