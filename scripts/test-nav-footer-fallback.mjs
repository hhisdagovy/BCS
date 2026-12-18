// Unit tests for the raw-HTML nav/footer fallback injector.
// No network, no file I/O: pure functions only.
//
//   node --test scripts/test-nav-footer-fallback.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import {
    injectPlaceholders,
    injectNavFallback,
    injectFooterFallback,
    hasCurrentFallback,
    isSkippedPath,
    navFallbackHtml,
    footerFallbackHtml,
} from './nav-footer-fallback.mjs';

const NAV_EMPTY = '<div id="nav-placeholder" data-nav-type="public"></div>';
const NAV_INTERNAL = '<div id="nav-placeholder" data-nav-type="internal"></div>';
const NAV_MINIMAL = '<div id="nav-placeholder" data-nav-type="minimal"></div>';
const FOOTER_EMPTY = '<div id="footer-placeholder"></div>';
const FOOTER_MEMBER = '<div id="footer-placeholder" data-footer-scope="member"></div>';
const PAGE = `<!DOCTYPE html><html><body>\n${NAV_EMPTY}\n<main>x</main>\n${FOOTER_EMPTY}\n</body></html>`;

const KEY_PAGES = [
    'https://bcs.ad/index',
    'https://bcs.ad/briefings',
    'https://bcs.ad/pages/signals/spy-signal',
    'https://bcs.ad/pages/signals/aapl-signal',
    'https://bcs.ad/pages/signals/amzn-signal',
    'https://bcs.ad/pages/signals/meta-signal',
    'https://bcs.ad/pages/signals/nvda-signal',
    'https://bcs.ad/pages/signals/tsla-signal',
    'https://bcs.ad/track-record',
    'https://bcs.ad/faq',
    'https://bcs.ad/contact',
];

test('nav fallback injects into an empty public placeholder', () => {
    const out = injectNavFallback(NAV_EMPTY);
    assert.equal(out.injected, true);
    assert.equal(out.changed, true);
    assert.equal(out.skipped, null);
    assert.match(out.html, /<!--nav-fallback-start-->/);
    assert.match(out.html, /<!--nav-fallback-end-->/);
    assert.match(out.html, /<div id="nav-placeholder" data-nav-type="public">/);
});

test('footer fallback injects into an empty public placeholder', () => {
    const out = injectFooterFallback(FOOTER_EMPTY);
    assert.equal(out.injected, true);
    assert.equal(out.changed, true);
    assert.match(out.html, /<!--footer-fallback-start-->/);
    assert.match(out.html, /class="bcs-footer"/);
});

test('injection is idempotent', () => {
    const once = injectPlaceholders(PAGE);
    assert.equal(once.changed, true);
    const twice = injectPlaceholders(once.html);
    assert.equal(twice.changed, false);
    assert.equal(twice.html, once.html);
});

test('non-public nav types and member footers are left alone', () => {
    assert.equal(injectNavFallback(NAV_INTERNAL).injected, false);
    assert.equal(injectNavFallback(NAV_MINIMAL).injected, false);
    assert.equal(injectFooterFallback(FOOTER_MEMBER).injected, false);
});

test('a placeholder holding non-fallback content is left alone', () => {
    const out = injectNavFallback('<div id="nav-placeholder" data-nav-type="public">hand-written</div>');
    assert.equal(out.injected, false);
    assert.equal(out.skipped, 'non-empty placeholder');
    assert.match(out.html, /hand-written/);
});

test('fallback links the key pages with absolute bcs.ad URLs', () => {
    const combined = navFallbackHtml() + footerFallbackHtml();
    for (const url of KEY_PAGES) {
        assert.ok(combined.includes(`href="${url}"`), `missing ${url}`);
    }
    const hrefs = [...combined.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    const internal = hrefs.filter((h) => !h.startsWith('#') && !h.startsWith('http'));
    assert.deepEqual(internal, [], 'fallback must not contain relative hrefs');
    assert.ok(hrefs.every((h) => h.startsWith('#') || h.startsWith('https://bcs.ad/') || h.startsWith('https://') && !h.includes('bluechipsignals.online')), 'no old-domain hrefs');
});

test('public nav includes pricing once and keeps playbook and about out of the fallback', () => {
    const combined = navFallbackHtml() + footerFallbackHtml();
    assert.equal(navFallbackHtml().split('href="https://bcs.ad/pricing">PRICING</a>').length - 1, 1);
    assert.ok(!combined.includes('href="https://bcs.ad/playbook/"'), 'playbook must not appear');
    assert.ok(!combined.includes('href="https://bcs.ad/about"'), 'about must not appear');
    // The demo sheet replaced the demo page on December 18th, 2026. The
    // footer points at Calendly itself: calendly-modal.js turns the click
    // into the sheet, and without JavaScript the link still books.
    assert.ok(combined.includes('href="https://calendly.com/bluechipsignals/30min"'), 'footer demo link must point at Calendly');
    assert.ok(!combined.includes('book-demo'), 'the removed demo page must not appear');
});

test('hasCurrentFallback tracks injection state', () => {
    assert.equal(hasCurrentFallback(PAGE), false);
    assert.equal(hasCurrentFallback(injectPlaceholders(PAGE).html), true);
    assert.equal(hasCurrentFallback('<html><body>no placeholders</body></html>'), true);
});

test('internal tooling paths are skipped', () => {
    assert.equal(isSkippedPath('.claude/think-bank.html'), true);
    assert.equal(isSkippedPath('scripts/fixtures/collapsible-nav-preview.html'), true);
    assert.equal(isSkippedPath('src/modules/thought-web/index.prod.html'), true);
    assert.equal(isSkippedPath('index.html'), false);
    assert.equal(isSkippedPath('briefings/bcs-morning-2026-11-16/index.html'), false);
});
