// Render + flow check for the WorkOS-style login rebuild (dark, email-first):
// no nav, no card, no Google, no Employee Login, no Remember me checkbox.
// The two-step split is presentation only: one sign-in submit on step 2,
// the same Supabase call, sessions always persisting as they did when the
// old Remember me box was checked.
//
// Drives the real inline scripts from login.html in a vm with a stub DOM
// and a stubbed Supabase client. No network, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlSrc = fs.readFileSync(path.join(root, 'login.html'), 'utf8');

const classicMatch = htmlSrc.match(/<script>\n([\s\S]*?)<\/script>/);
const moduleMatch = htmlSrc.match(/<script type="module">\n([\s\S]*?)<\/script>/);
assert.ok(classicMatch, 'login.html has an inline classic script');
assert.ok(moduleMatch, 'login.html has an inline module script');
const classicSrc = classicMatch[1];
const moduleSrc = moduleMatch[1].replace(/^[ \t]*import\s*\{[^}]*\}\s*from\s*'[^']*';/gm, '');

// --- Minimal DOM stub: only what the login scripts touch. ---

function makeEl(id) {
    const el = {
        id,
        style: {},
        hidden: false,
        value: '',
        textContent: '',
        innerHTML: '',
        disabled: false,
        _attrs: {},
        _listeners: {},
        _classes: new Set(),
        _focused: false,
        _reported: 0,
        classList: {
            add: (...c) => c.forEach((x) => el._classes.add(x)),
            remove: (...c) => c.forEach((x) => el._classes.delete(x)),
            toggle: (c, force) => {
                const on = force !== undefined ? force : !el._classes.has(c);
                if (on) el._classes.add(c);
                else el._classes.delete(c);
                return on;
            },
            contains: (c) => el._classes.has(c),
        },
        setAttribute: (name, value) => { el._attrs[name] = String(value); },
        getAttribute: (name) => el._attrs[name] ?? null,
        addEventListener: (type, fn) => { (el._listeners[type] ||= []).push(fn); },
        dispatch: (type, event = {}) => {
            for (const fn of el._listeners[type] || []) fn({ target: el, preventDefault() {}, ...event });
        },
        click: () => el.dispatch('click'),
        focus: () => { el._focused = true; },
        checkValidity: () => true,
        reportValidity: () => { el._reported += 1; return el.checkValidity(); },
    };
    return el;
}

function makeStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
        key: (i) => [...map.keys()][i] ?? null,
        get length() { return map.size; },
        _map: map,
    };
}

function loadPage({ signInResult, entitlement = { data: null, error: null } } = {}) {
    const els = {};
    const documentStub = {
        getElementById: (id) => {
            if (!els[id]) els[id] = makeEl(id);
            return els[id];
        },
    };
    // Mirror the markup: step 2 starts hidden, step 1 starts shown.
    documentStub.getElementById('stepPassword').hidden = true;
    // The email field validates like a real type=email input.
    const emailEl = documentStub.getElementById('email');
    emailEl.checkValidity = () => {
        const v = emailEl.value.trim();
        return v !== '' && /.+@.+\..+/.test(v);
    };

    const calls = {
        rememberPreference: [],
        redirectIfLoggedIn: [],
        signInWithPassword: [],
        signOut: 0,
        timeouts: [],
    };
    const supabaseStub = {
        auth: {
            signInWithPassword: async (args) => {
                calls.signInWithPassword.push(args);
                return signInResult || {
                    data: { user: { id: 'u1', email: 'member@example.com', user_metadata: {} } },
                    error: null,
                };
            },
            signOut: async () => { calls.signOut += 1; },
        },
        from: () => ({
            select: () => ({
                eq: () => ({ maybeSingle: async () => entitlement }),
            }),
        }),
        functions: {
            invoke: async () => ({ data: { message: 'ok' }, error: null }),
        },
    };

    const localStorageStub = makeStorage();
    const sessionStorageStub = makeStorage();
    const locationStub = { search: '', origin: 'https://bcs.ad', href: '' };
    const sandbox = {
        document: documentStub,
        window: { location: locationStub },
        localStorage: localStorageStub,
        sessionStorage: sessionStorageStub,
        console,
        URLSearchParams,
        setTimeout: (fn, ms) => { calls.timeouts.push(ms); fn(); return 0; },
        __stubs: {
            supabaseBrowser: {
                getSupabase: async () => supabaseStub,
                setSupabaseRememberPreference: (v) => { calls.rememberPreference.push(v); },
            },
            parseError: { parseFunctionsHttpError: async () => null },
            memberAccess: { isEntitlementBlocked: () => false },
            authCheck: {
                INACTIVE_ACCOUNT_REASON: 'inactive_account',
                redirectIfLoggedIn: (dest) => { calls.redirectIfLoggedIn.push(dest); },
            },
        },
    };
    const preamble = [
        'const { getSupabase, setSupabaseRememberPreference } = __stubs.supabaseBrowser;',
        'const { parseFunctionsHttpError } = __stubs.parseError;',
        'const { isEntitlementBlocked } = __stubs.memberAccess;',
        'const { INACTIVE_ACCOUNT_REASON, redirectIfLoggedIn } = __stubs.authCheck;',
    ].join('\n');
    const ctx = vm.createContext(sandbox);
    vm.runInContext(classicSrc, ctx);
    vm.runInContext(preamble + '\n' + moduleSrc, ctx);

    const tick = () => new Promise((resolve) => setImmediate(resolve));
    return {
        els,
        calls,
        localStorage: localStorageStub,
        sessionStorage: sessionStorageStub,
        location: locationStub,
        settle: async () => { for (let i = 0; i < 12; i += 1) await tick(); },
    };
}

// --- Markup: the WorkOS structure, dark BCS brand. ---

test('heading is the WorkOS line, crest is the real logo', () => {
    assert.ok(htmlSrc.includes('<h1>Sign in to Blue Chip Signals</h1>'));
    assert.ok(htmlSrc.includes('assets/images/crest-logo.webp'));
    assert.ok(htmlSrc.includes('assets/images/Crest logo.png'));
    assert.ok(!htmlSrc.includes('Log in to access your Blue Chip Signals account'));
});

test('no Google anywhere on the page', () => {
    assert.ok(!htmlSrc.includes('googleLogin'));
    assert.ok(!htmlSrc.includes('Google'));
    assert.ok(!htmlSrc.includes('signInWithOAuth'));
    assert.ok(!htmlSrc.includes('Continue with Google'));
});

test('no OR divider', () => {
    assert.ok(!htmlSrc.includes('class="divider"'));
    assert.ok(!htmlSrc.includes('>OR<'));
});

test('no Employee Login anywhere on the page', () => {
    assert.ok(!htmlSrc.includes('employeeLogin'));
    assert.ok(!htmlSrc.includes('Employee Login'));
    assert.ok(!htmlSrc.includes('bluechipsignals.online/crm'));
});

test('no Remember me checkbox', () => {
    assert.ok(!htmlSrc.includes('id="remember"'));
    assert.ok(!htmlSrc.includes('Remember me'));
    assert.ok(!htmlSrc.includes('remember-me'));
});

test('no nav, footer, or floral components on this page', () => {
    assert.ok(!htmlSrc.includes('nav-placeholder'));
    assert.ok(!htmlSrc.includes('nav-component.js'));
    assert.ok(!htmlSrc.includes('footer-placeholder'));
    assert.ok(!htmlSrc.includes('footer-component.js'));
    assert.ok(!htmlSrc.includes('bcs-top-floral'));
    assert.ok(!htmlSrc.includes('login-container'));
});

test('Book a Demo and the minimal legal footer survive', () => {
    assert.ok(htmlSrc.includes('https://calendly.com/bluechipsignals/30min'));
    assert.ok(htmlSrc.includes("Don't have an account?"));
    assert.ok(htmlSrc.includes('https://bcs.ad/terms'));
    assert.ok(htmlSrc.includes('https://bcs.ad/privacy'));
    assert.ok(htmlSrc.includes('Terms of Service'));
    assert.ok(htmlSrc.includes('Privacy Policy'));
});

test('two-step structure: email step, hidden password step, back control', () => {
    assert.ok(htmlSrc.includes('id="stepEmail"'));
    assert.ok(htmlSrc.includes('id="stepPassword" hidden'));
    assert.ok(htmlSrc.includes('id="continueEmailBtn">Continue with email</button>'));
    assert.ok(htmlSrc.includes('id="backToEmailBtn"'));
    assert.ok(htmlSrc.includes('id="stepEmailDisplay"'));
    assert.ok(htmlSrc.includes('id="togglePassword"'));
    assert.ok(htmlSrc.includes('placeholder="Your email address"'));
    assert.ok(htmlSrc.includes('placeholder="Enter your password"'));
});

test('auth call is unchanged and remember always persists', () => {
    assert.ok(htmlSrc.includes('signInWithPassword({ email, password })'));
    assert.ok(htmlSrc.includes('setSupabaseRememberPreference(true)'));
    assert.ok(!htmlSrc.includes("getElementById('remember')"));
    assert.ok(!htmlSrc.includes('setSupabaseRememberPreference(rememberMe)'));
    assert.ok(htmlSrc.includes("redirectIfLoggedIn('dashboard.html')"));
    assert.ok(htmlSrc.includes("invoke('send-password-reset'"));
    assert.ok(htmlSrc.includes('Invalid email or password. Please try again.'));
});

test('copy rules: no em dashes, no overflow hidden', () => {
    assert.ok(!htmlSrc.includes('\u2014'));
    const style = htmlSrc.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.ok(!style.includes('overflow: hidden'));
});

// --- Flow: the inline scripts in a vm. ---

test('load redirects a logged-in session away', () => {
    const page = loadPage();
    assert.deepEqual(page.calls.redirectIfLoggedIn, ['dashboard.html']);
});

test('step 1 shows the email field only', () => {
    const page = loadPage();
    assert.equal(page.els.stepEmail.hidden, false);
    assert.equal(page.els.stepPassword.hidden, true);
});

test('Continue with an empty email stays on step 1', () => {
    const page = loadPage();
    page.els.email.value = '';
    page.els.continueEmailBtn.click();
    assert.equal(page.els.stepEmail.hidden, false);
    assert.equal(page.els.stepPassword.hidden, true);
    assert.equal(page.els.email._reported, 1);
});

test('Continue with a valid email shows step 2 with the email', () => {
    const page = loadPage();
    page.els.email.value = 'member@example.com';
    page.els.continueEmailBtn.click();
    assert.equal(page.els.stepEmail.hidden, true);
    assert.equal(page.els.stepPassword.hidden, false);
    assert.equal(page.els.stepEmailDisplay.textContent, 'member@example.com');
    assert.equal(page.els.password._focused, true);
});

test('Change returns to step 1 with the email kept', () => {
    const page = loadPage();
    page.els.email.value = 'member@example.com';
    page.els.continueEmailBtn.click();
    page.els.backToEmailBtn.click();
    assert.equal(page.els.stepEmail.hidden, false);
    assert.equal(page.els.stepPassword.hidden, true);
    assert.equal(page.els.email.value, 'member@example.com');
    assert.equal(page.els.email._focused, true);
});

test('Enter on step 1 advances instead of signing in', async () => {
    const page = loadPage();
    page.els.email.value = 'member@example.com';
    page.els.loginForm.dispatch('submit');
    await page.settle();
    assert.equal(page.calls.signInWithPassword.length, 0);
    assert.equal(page.els.stepPassword.hidden, false);
});

test('submit on step 2 signs in with the same call and remembers', async () => {
    const page = loadPage();
    page.els.email.value = 'member@example.com';
    page.els.password.value = 'correct horse battery staple';
    page.els.continueEmailBtn.click();
    page.els.loginForm.dispatch('submit');
    await page.settle();
    assert.equal(page.calls.signInWithPassword.length, 1);
    // Field compare, not deepEqual: the args object is built inside the vm
    // realm, so its prototype differs from this realm's Object.
    assert.equal(page.calls.signInWithPassword[0].email, 'member@example.com');
    assert.equal(page.calls.signInWithPassword[0].password, 'correct horse battery staple');
    assert.deepEqual(page.calls.rememberPreference, [true]);
    assert.equal(page.localStorage.getItem('bluechip_logged_in'), 'true');
    assert.equal(page.localStorage.getItem('bluechip_user_email'), 'member@example.com');
    assert.equal(page.els.successMessage.style.display, 'block');
    assert.equal(page.location.href, 'welcome-setup.html');
});

test('failed sign-in shows the generic error and stays put', async () => {
    const page = loadPage({
        signInResult: { data: null, error: { message: 'Invalid login credentials' } },
    });
    page.els.email.value = 'member@example.com';
    page.els.password.value = 'wrong';
    page.els.continueEmailBtn.click();
    page.els.loginForm.dispatch('submit');
    await page.settle();
    assert.equal(page.calls.signInWithPassword.length, 1);
    assert.equal(page.els.errorMessage.style.display, 'block');
    assert.equal(page.els.errorMessage.textContent, 'Invalid email or password. Please try again.');
    assert.equal(page.location.href, '');
});

test('password toggle flips type and icon', () => {
    const page = loadPage();
    page.els.password.setAttribute('type', 'password');
    page.els.togglePassword.classList.add('fa-eye');
    page.els.togglePassword.click();
    assert.equal(page.els.password.getAttribute('type'), 'text');
    assert.equal(page.els.togglePassword.classList.contains('fa-eye-slash'), true);
    page.els.togglePassword.click();
    assert.equal(page.els.password.getAttribute('type'), 'password');
    assert.equal(page.els.togglePassword.classList.contains('fa-eye'), true);
});

test('forgot-password modal prefills from the email field', () => {
    const page = loadPage();
    page.els.email.value = 'member@example.com';
    page.els.forgotPasswordLink.click();
    assert.equal(page.els.fpBackdrop.classList.contains('active'), true);
    assert.equal(page.els.fpEmail.value, 'member@example.com');
});
