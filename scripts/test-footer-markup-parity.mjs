// Footer mirror parity: footer-component.js (runtime) must produce the
// same HTML as footer-markup.mjs (Node mirror) for the same base, so the
// raw-HTML fallback injected from the mirror can never drift from what
// the browser renders. Mirrors the vm pattern in verify-nav-premium.mjs.
//
//   node scripts/test-footer-markup-parity.mjs

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { buildPublicFooter, buildMemberFooter } from '../assets/js/footer-markup.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const componentSrc = fs.readFileSync(path.join(root, 'assets/js/footer-component.js'), 'utf8');

let passed = 0;
let failed = 0;

function assert(label, condition) {
    if (condition) passed += 1;
    else {
        failed += 1;
        console.log('  FAIL ' + label);
    }
}

function elStub(tag) {
    const attrs = {};
    const el = {
        tagName: String(tag || 'div').toUpperCase(),
        className: '',
        innerHTML: '',
        style: {},
        setAttribute(name, value) { attrs[name] = String(value); },
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
        },
        addEventListener() {},
        appendChild() {},
        querySelector() { return { addEventListener() {} }; },
        querySelectorAll() { return []; },
    };
    return el;
}

function runComponent({ type, scope, base, hostname = 'bcs.ad' }) {
    let captured = null;
    const placeholder = {
        getAttribute(name) {
            if (name === 'data-footer-type') return type;
            if (name === 'data-footer-scope') return scope;
            if (name === 'data-base') return base;
            return null;
        },
        parentNode: {
            replaceChild(child) { captured = child; },
        },
    };
    const sandbox = {
        window: {},
        document: {
            getElementById: (id) => (id === 'footer-placeholder' ? placeholder : null),
            querySelector: () => null,
            createElement: (tag) => elStub(tag),
            head: { appendChild() {} },
            body: {},
        },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        setTimeout(fn) { fn(); },
        requestAnimationFrame(fn) { fn(); },
        addEventListener() {},
        location: { href: 'https://' + hostname + '/index.html', hostname },
    };
    sandbox.window = sandbox;
    vm.runInContext(componentSrc, vm.createContext(sandbox));
    return captured ? captured.innerHTML : null;
}

console.log('footer mirror parity\n');

for (const base of ['', '../../', 'https://bcs.ad/']) {
    const runtime = runComponent({ type: 'standard-social', scope: 'public', base });
    const mirror = buildPublicFooter(base);
    assert(`public footer matches runtime (base=${JSON.stringify(base)})`, runtime === mirror);
    if (runtime !== mirror) {
        console.log('  runtime len ' + (runtime || '').length + ' mirror len ' + mirror.length);
    }
}

/* A preview keeps its account links relative, and the mirror produces
   the same footer when it is handed those hrefs. The builders differ by
   input, never by drift. */
{
    const runtime = runComponent({ type: 'standard-social', scope: 'public', base: '../../', hostname: '100.126.92.122' });
    const mirror = buildPublicFooter('../../', { loginHref: '../../login', dashboardHref: '../../dashboard' });
    assert('preview footer matches runtime with relative account links', runtime === mirror);
}

for (const type of ['standard-social', 'back-to-home']) {
    const runtime = runComponent({ type, scope: 'member', base: '' });
    const mirror = buildMemberFooter(type, '');
    assert(`member footer matches runtime (type=${type})`, runtime === mirror);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
