/**
 * Classic-script loader — keeps every page's <script src="assets/js/nav-component.js"> unchanged.
 * Injects nav via ES module (nav-component.mjs → nav-markup.mjs).
 */
(function () {
    var placeholder = document.getElementById('nav-placeholder');
    if (!placeholder) return;
    var base = placeholder.getAttribute('data-base') || '';
    var moduleUrl = new URL(base + 'assets/js/nav-component.mjs', document.baseURI || window.location.href).href;
    import(moduleUrl).catch(function (err) {
        console.error('nav-component module failed to load', err);
    });
})();