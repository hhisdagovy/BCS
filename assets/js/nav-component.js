/**
 * Classic-script loader — keeps every page's <script src="assets/js/nav-component.js"> unchanged.
 * Inserts <script type="module" src="nav-component.mjs"> (not dynamic import) and exposes
 * window.__bcsNavLoadPromise so injection is awaitable, not fire-and-forget.
 */
(function () {
    var placeholder = document.getElementById('nav-placeholder');
    if (!placeholder) return;

    var base = placeholder.getAttribute('data-base') || '';
    var moduleUrl = new URL(base + 'assets/js/nav-component.mjs', document.baseURI || window.location.href).href;

    var script = document.createElement('script');
    script.type = 'module';
    script.src = moduleUrl;
    script.setAttribute('data-bcs-nav-loader', 'classic');
    placeholder.insertAdjacentElement('afterend', script);

    window.__bcsNavLoadPromise = new Promise(function (resolve, reject) {
        script.addEventListener('load', function () {
            var deadline = Date.now() + 5000;
            (function poll() {
                if (window.__bcsNavInjected) {
                    resolve({
                        injected: true,
                        chain: window.__bcsNavLoaderChain || ''
                    });
                    return;
                }
                if (Date.now() > deadline) {
                    reject(new Error('nav-component.mjs loaded but __bcsNavInjected not set'));
                    return;
                }
                requestAnimationFrame(poll);
            })();
        });
        script.addEventListener('error', function (e) {
            reject(e.error || new Error('nav-component.mjs failed to load'));
        });
    });
})();