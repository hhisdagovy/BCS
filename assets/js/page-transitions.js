(function () {
    var iris = document.getElementById('bcs-pt-iris');
    if (!iris) return;

    
    var SCALE    = 50;
    
    var EXIT_MS  = 240;
    var ENTER_MS = 460;
    
    var EASE_IN  = 'cubic-bezier(0.7, 0, 1, 0.4)';
    var EASE_OUT = 'cubic-bezier(0.12, 1, 0.28, 1)';

    
    function revealPage() {
        
        iris.style.cssText = 'top:50%;left:50%;transform:translate(-50%,-50%) scale(' + SCALE + ');pointer-events:all;';

        
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                iris.style.transition    = 'transform ' + ENTER_MS + 'ms ' + EASE_OUT;
                iris.style.transform     = 'translate(-50%,-50%) scale(0)';
                iris.style.pointerEvents = 'none';
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
        });
    } else {
        requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
    }

    
    window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
            iris.style.cssText = 'top:50%;left:50%;transform:translate(-50%,-50%) scale(0);pointer-events:none;';
        }
    });

    
    document.addEventListener('click', function (e) {
        var anchor = e.target.closest('a[href]');
        if (!anchor) return;

        var href = anchor.getAttribute('href');
        if (!href) return;

        
        if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
        if (anchor.target === '_blank') return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        
        try {
            var url = new URL(href, window.location.href);
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname &&
                url.search   === window.location.search) return;
        } catch (_) { return; }

        e.preventDefault();

        
        iris.style.cssText = 'top:' + e.clientY + 'px;left:' + e.clientX +
                             'px;transform:translate(-50%,-50%) scale(0);pointer-events:none;';

        
        iris.getBoundingClientRect();

        
        iris.style.transition    = 'transform ' + EXIT_MS + 'ms ' + EASE_IN;
        iris.style.transform     = 'translate(-50%,-50%) scale(' + SCALE + ')';
        iris.style.pointerEvents = 'all';

        
        var navigated = false;
        function navigate() {
            if (!navigated) { navigated = true; window.location.href = href; }
        }
        setTimeout(navigate, EXIT_MS + 20);
    }, false);

})();
