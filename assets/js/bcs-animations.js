(function () {
    

    
    function stagger(container, opts) {
        if (!container) return;
        opts     = opts || {};
        var step = opts.step !== undefined ? opts.step : 55;
        var dur  = opts.dur  !== undefined ? opts.dur  : 380;
        var dy   = opts.dy   !== undefined ? opts.dy   : 14;
        var items = Array.prototype.slice.call(container.children);

        items.forEach(function (el, i) {
            el.style.opacity         = '0';
            el.style.transform       = 'translateY(' + dy + 'px)';
            el.style.transition      = 'opacity ' + dur + 'ms ease, transform ' + dur + 'ms ease';
            el.style.transitionDelay = (i * step) + 'ms';
        });

        
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                items.forEach(function (el) {
                    el.style.opacity   = '1';
                    el.style.transform = 'translateY(0)';
                });
            });
        });
    }

    
    function slideIn(el, delay) {
        if (!el) return;
        delay = delay || 0;
        el.style.opacity    = '0';
        el.style.transform  = 'translateY(18px)';
        el.style.transition = 'opacity 420ms ease ' + delay + 'ms, transform 420ms ease ' + delay + 'ms';
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                el.style.opacity   = '1';
                el.style.transform = 'translateY(0)';
            });
        });
    }

    
    function countUp(el, target, prefix, suffix, duration) {
        if (!el) return;
        prefix   = prefix   !== undefined ? prefix   : '';
        suffix   = suffix   !== undefined ? suffix   : '';
        duration = duration !== undefined ? duration : 900;
        var isInt = (target % 1 === 0);
        var start = null;

        function step(ts) {
            if (!start) start = ts;
            var progress = Math.min((ts - start) / duration, 1);
            var eased    = 1 - Math.pow(1 - progress, 3);
            var value    = target * eased;
            el.textContent = prefix + (isInt ? Math.round(value) : parseFloat(value.toFixed(1))) + suffix;
            if (progress < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    
    function initScrollReveals() {
        var els = document.querySelectorAll('[data-bcs-animate]');
        if (!els.length) return;

        
        Array.prototype.forEach.call(els, function (el) {
            var type = el.dataset.bcsAnimate;
            if (type === 'stagger') {
                Array.prototype.forEach.call(el.children, function (child) {
                    child.style.opacity   = '0';
                    child.style.transform = 'translateY(14px)';
                });
            } else if (type === 'slide-in') {
                el.style.opacity   = '0';
                el.style.transform = 'translateY(18px)';
            }
        });

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var el   = entry.target;
                var type = el.dataset.bcsAnimate;
                if (type === 'stagger')  stagger(el);
                else if (type === 'slide-in') slideIn(el);
                io.unobserve(el);
            });
        }, { threshold: 0.08 });

        Array.prototype.forEach.call(els, function (el) { io.observe(el); });
    }

    window.bcsAnimate = { stagger: stagger, slideIn: slideIn, countUp: countUp };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initScrollReveals);
    } else {
        initScrollReveals();
    }
})();
