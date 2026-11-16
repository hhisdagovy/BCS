// Raw-HTML nav/footer fallback (library, no I/O).
//
// The site nav and footer are JavaScript components injected at runtime,
// so crawlers that do not run JavaScript see almost no internal links.
// This module generates the fallback markup that lives inside the
// #nav-placeholder / #footer-placeholder divs in the raw HTML. The
// components replace the whole placeholder on load
// (placeholder.parentNode.replaceChild), so the fallback is never painted
// and never duplicates the live nav.
//
// Single source of truth: the markup comes from the same builders the
// runtime uses (assets/js/nav-markup.mjs, assets/js/footer-markup.mjs),
// called with the absolute site origin. Never hand-write fallback markup:
// change the component or its mirror, then re-run the injector.
//
//   node scripts/inject-nav-footer-fallback.mjs        # inject into pages
//   node scripts/inject-nav-footer-fallback.mjs --check # verify, exit 1 on drift

import { publicNav } from '../assets/js/nav-markup.mjs';
import { buildPublicFooter } from '../assets/js/footer-markup.mjs';

export const SITE_ORIGIN = 'https://bcs.ad';
export const NAV_START = '<!--nav-fallback-start-->';
export const NAV_END = '<!--nav-fallback-end-->';
export const FOOTER_START = '<!--footer-fallback-start-->';
export const FOOTER_END = '<!--footer-fallback-end-->';

/* Tracked HTML that must never carry the public fallback: internal
   tooling pages and test fixtures. Member/internal pages are excluded by
   their placeholder type/scope, not by path; these paths are excluded
   outright because they are not public pages at all. */
const SKIP_PATH_PREFIXES = ['.claude/', 'scripts/fixtures/', 'src/modules/thought-web/'];

export function isSkippedPath(relPath) {
    return SKIP_PATH_PREFIXES.some((p) => relPath.startsWith(p));
}

export function navFallbackHtml() {
    // The runtime wraps the builders in <nav class="nav-premium">; the
    // fallback must carry the same wrapper or the scoped nav styles do
    // not apply to the raw HTML.
    return NAV_START + '<nav class="nav-premium">' + publicNav(SITE_ORIGIN + '/') + '</nav>' + NAV_END;
}

export function footerFallbackHtml() {
    // Same: the runtime wraps the footer builders in
    // <footer class="bcs-footer">.
    return FOOTER_START + '<footer class="bcs-footer">' + buildPublicFooter(SITE_ORIGIN + '/') + '</footer>' + FOOTER_END;
}

function attrValue(attrs, name) {
    const m = attrs.match(new RegExp(name + '\\s*=\\s*"([^"]*)"'));
    return m ? m[1] : null;
}

/* Inject the nav fallback into one HTML document. Returns
   { html, changed, injected, skipped } where skipped names the reason
   the placeholder was left alone (absent, non-public type, or already
   holding non-fallback content). Idempotent: a placeholder that already
   holds the current fallback is refreshed in place. */
export function injectNavFallback(html) {
    const re = /<div id="nav-placeholder"([^>]*)>(?:\s*<!--nav-fallback-start-->[\s\S]*?<!--nav-fallback-end-->\s*)?<\/div>/;
    const m = html.match(re);
    if (!m) {
        if (/<div id="nav-placeholder"/.test(html)) {
            return { html, changed: false, injected: false, skipped: 'non-empty placeholder' };
        }
        return { html, changed: false, injected: false, skipped: 'no placeholder' };
    }
    const type = attrValue(m[1], 'data-nav-type') || 'public';
    if (type !== 'public' && type !== 'loggedin') {
        return { html, changed: false, injected: false, skipped: 'nav-type ' + type };
    }
    const next = html.replace(re, `<div id="nav-placeholder"${m[1]}>${navFallbackHtml()}</div>`);
    return { html: next, changed: next !== html, injected: true, skipped: null };
}

export function injectFooterFallback(html) {
    const re = /<div id="footer-placeholder"([^>]*)>(?:\s*<!--footer-fallback-start-->[\s\S]*?<!--footer-fallback-end-->\s*)?<\/div>/;
    const m = html.match(re);
    if (!m) {
        if (/<div id="footer-placeholder"/.test(html)) {
            return { html, changed: false, injected: false, skipped: 'non-empty placeholder' };
        }
        return { html, changed: false, injected: false, skipped: 'no placeholder' };
    }
    const scope = attrValue(m[1], 'data-footer-scope') || 'public';
    if (scope === 'member') {
        return { html, changed: false, injected: false, skipped: 'footer-scope member' };
    }
    const next = html.replace(re, `<div id="footer-placeholder"${m[1]}>${footerFallbackHtml()}</div>`);
    return { html: next, changed: next !== html, injected: true, skipped: null };
}

/* Inject both fallbacks. Pure; the CLI owns file I/O. */
export function injectPlaceholders(html) {
    const nav = injectNavFallback(html);
    const footer = injectFooterFallback(nav.html);
    return {
        html: footer.html,
        changed: nav.changed || footer.changed,
        nav: nav.injected,
        footer: footer.injected,
        skipped: [nav.skipped, footer.skipped].filter(Boolean),
    };
}

/* True when every eligible placeholder in the document already holds the
   current fallback (used by --check). Files with no eligible placeholder
   trivially pass. */
export function hasCurrentFallback(html) {
    const navRe = /<div id="nav-placeholder"([^>]*)>(?:\s*<!--nav-fallback-start-->[\s\S]*?<!--nav-fallback-end-->\s*)?<\/div>/;
    const footerRe = /<div id="footer-placeholder"([^>]*)>(?:\s*<!--footer-fallback-start-->[\s\S]*?<!--footer-fallback-end-->\s*)?<\/div>/;
    const navM = html.match(navRe);
    const footerM = html.match(footerRe);
    const navEligible = navM && ['public', 'loggedin'].includes(attrValue(navM[1], 'data-nav-type') || 'public');
    const footerEligible = footerM && (attrValue(footerM[1], 'data-footer-scope') || 'public') !== 'member';
    if (!navEligible && !footerEligible) return true;
    const out = injectPlaceholders(html);
    return !out.changed;
}
