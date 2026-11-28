// Login page standalone: no nav, no footer, no subtitle line.
//
// The login page is a standalone card: the crest, the form, nothing else.
// Static checks on login.html only. Assertions use plain-string includes,
// never regexes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlSrc = fs.readFileSync(path.join(root, 'login.html'), 'utf8');

test('no nav, no footer', () => {
    assert.ok(!htmlSrc.includes('nav-placeholder'), 'nav placeholder still in login.html');
    assert.ok(!htmlSrc.includes('footer-placeholder'), 'footer placeholder still in login.html');
    assert.ok(!htmlSrc.includes('nav-component.js'), 'nav component script still in login.html');
    assert.ok(!htmlSrc.includes('footer-component.js'), 'footer component script still in login.html');
    assert.ok(!htmlSrc.includes('<nav'), 'nav markup still in login.html');
    assert.ok(!htmlSrc.includes('<footer'), 'footer markup still in login.html');
    assert.ok(!htmlSrc.includes('footer {'), 'footer CSS rule still in login.html');
});

test('no subtitle, no nav clearance', () => {
    assert.ok(!htmlSrc.includes('Log in to access your Blue Chip Signals account'), 'subtitle still in login.html');
    assert.ok(!htmlSrc.includes('84px'), 'nav-clearance floor still in login.html');
    assert.ok(!htmlSrc.includes('.login-header p'), 'subtitle CSS rule still in login.html');
    assert.ok(htmlSrc.includes('padding: clamp(1rem, 3vh, 4rem) 2rem clamp(1rem, 3vh, 4rem);'), 'wrapper top padding still clears a nav that is gone');
});

test('login still stands', () => {
    assert.ok(htmlSrc.includes('id="loginForm"'), 'login form missing');
    assert.ok(htmlSrc.includes('id="email"'), 'email input missing');
    assert.ok(htmlSrc.includes('id="password"'), 'password input missing');
    assert.ok(htmlSrc.includes('class="login-button"'), 'submit button missing');
    assert.ok(htmlSrc.includes('login-header-logo'), 'crest logo missing');
    assert.ok(htmlSrc.includes('id="googleLogin"'), 'Google sign-in button missing');
    assert.ok(htmlSrc.includes('fa-google'), 'Google icon missing (icons allowlist entry)');
    assert.ok(htmlSrc.includes('id="fpEmail"'), 'forgot-password email input missing');
});
