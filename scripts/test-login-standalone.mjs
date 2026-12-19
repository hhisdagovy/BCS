// Login page standalone: no nav, no footer, no subtitle line.
//
// The login page is a standalone card: the crest, the form, nothing else.
// Split page (assets/css/pages/login.css + assets/js/pages/login.js +
// assets/js/pages/login-app.js): the markup stays in login.html, the
// styles and the login logic live in their own files, so a styling change
// and a behavior change no longer collide in one inline file.
// Static checks only. Assertions use plain-string includes, never regexes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlSrc = fs.readFileSync(path.join(root, 'login.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'assets/css/pages/login.css'), 'utf8');
const jsSrc = fs.readFileSync(path.join(root, 'assets/js/pages/login.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'assets/js/pages/login-app.js'), 'utf8');

test('no nav, no footer', () => {
    assert.ok(!htmlSrc.includes('nav-placeholder'), 'nav placeholder still in login.html');
    assert.ok(!htmlSrc.includes('footer-placeholder'), 'footer placeholder still in login.html');
    assert.ok(!htmlSrc.includes('nav-component.js'), 'nav component script still in login.html');
    assert.ok(!htmlSrc.includes('footer-component.js'), 'footer component script still in login.html');
    assert.ok(!htmlSrc.includes('<nav'), 'nav markup still in login.html');
    assert.ok(!htmlSrc.includes('<footer'), 'footer markup still in login.html');
    assert.ok(!cssSrc.includes('footer {'), 'footer CSS rule still present');
});

test('no subtitle, no nav clearance', () => {
    assert.ok(!htmlSrc.includes('Log in to access your Blue Chip Signals account'), 'subtitle still in login.html');
    assert.ok(!cssSrc.includes('84px'), 'nav-clearance floor still present');
    assert.ok(!cssSrc.includes('.login-header p'), 'subtitle CSS rule still present');
    assert.ok(cssSrc.includes('padding: clamp(1rem, 3vh, 4rem) 2rem clamp(1rem, 3vh, 4rem);'), 'wrapper top padding moved or lost');
});

test('login still stands', () => {
    assert.ok(htmlSrc.includes('id="loginForm"'), 'login form missing');
    assert.ok(htmlSrc.includes('id="email"'), 'email input missing');
    assert.ok(htmlSrc.includes('id="password"'), 'password input missing');
    assert.ok(htmlSrc.includes('class="login-button"'), 'submit button missing');
    assert.ok(htmlSrc.includes('login-header-logo'), 'crest logo missing');
    assert.ok(!htmlSrc.includes('id="googleLogin"'), 'Google sign-in button still in login.html');
    assert.ok(!htmlSrc.includes('id="employeeLogin"'), 'Employee Login button still in login.html');
    assert.ok(!htmlSrc.includes('class="divider"'), 'OR divider still in login.html');
    assert.ok(appSrc.includes("showError('Your Session Ended')"), 'session-ended wording missing');
    assert.ok(htmlSrc.includes('id="fpEmail"'), 'forgot-password email input missing');
});

test('split is wired: styles and logic live in their own files', () => {
    // login.html carries markup only: no inline style block, no inline login script.
    assert.ok(!htmlSrc.includes('<style>'), 'inline style block still in login.html');
    assert.ok(!htmlSrc.includes('togglePassword.addEventListener'), 'password toggle still inline');
    assert.ok(!htmlSrc.includes('getSupabase'), 'login module still inline');
    // And it loads the split files.
    assert.ok(htmlSrc.includes('href="assets/css/pages/login.css"'), 'login.css not linked');
    assert.ok(htmlSrc.includes('src="assets/js/pages/login.js"'), 'login.js not loaded');
    assert.ok(htmlSrc.includes('src="assets/js/pages/login-app.js"'), 'login-app.js not loaded');
    // The moved pieces are intact in their new homes.
    assert.ok(cssSrc.includes('.login-button'), 'button styles lost from login.css');
    assert.ok(cssSrc.includes('.login-header-logo'), 'crest styles lost from login.css');
    assert.ok(jsSrc.includes('togglePassword'), 'password toggle lost from login.js');
    assert.ok(appSrc.includes('loginForm'), 'form logic lost from login-app.js');
    assert.ok(appSrc.includes('getSupabase'), 'supabase import lost from login-app.js');
    assert.ok(appSrc.includes('/src/lib/supabase-browser.js'), 'supabase import not root-absolute');
    assert.ok(!appSrc.includes("from './src/lib/"), 'page-relative import left in login-app.js');
});
