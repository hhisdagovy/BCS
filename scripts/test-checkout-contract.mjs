// The checkout contract, checked from source so CI can guard it without a
// browser or live credentials. The browser sends a plan id and terms
// acceptance, the server decides every price and product key, fulfillment
// waits for money, and nothing from the prototype survives on the page.
// Behavior lives in scripts/smoke-e2e.mjs (stubbed Stripe) and
// supabase/functions/_shared/checkout_test.ts (the pure money logic).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const page = read('pricing.html');
const mirror = read('pricing/index.html');
const shared = read('supabase/functions/_shared/checkout.ts');
const create = read('supabase/functions/create-checkout-session/index.ts');
const fulfillment = read('supabase/functions/stripe-checkout-fulfillment/index.ts');

test('the page carries no prototype and no card fields of our own', () => {
    for (const [rel, html] of [['pricing.html', page], ['pricing/index.html', mirror]]) {
        assert.doesNotMatch(html, /4242|test card|you@example\.com|checkout-trust-badge|buy\.stripe\.com/i, rel);
        assert.doesNotMatch(html, /PROTOTYPE|Prototype only|SIMULATED/, rel);
        assert.doesNotMatch(html, /id="co-(number|expiry|cvc|email|phone|name)"/, rel);
        // The terms checkbox is the only input in the sheet.
        const sheet = html.slice(html.indexOf('id="co-overlay"'));
        const inputs = [...sheet.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
        assert.equal(inputs.length, 1, `${rel}: ${inputs.join(' ')}`);
        assert.match(inputs[0], /type="checkbox"/, rel);
        assert.match(html, /https:\/\/js\.stripe\.com\/v3\//, rel);
        assert.match(html, /id="co-stripe"/, rel);
    }
    assert.equal(fs.existsSync(path.join(root, 'assets/images/checkout-trust-badge.jpg')), false,
        'the mismatched badge strip stays deleted');
});

test('the browser sends a plan id and terms, never a price', () => {
    assert.match(page, /body: JSON\.stringify\(\{ plan: planId, terms_accepted: true \}\)/);
    assert.doesNotMatch(page, /price_|STRIPE_|client_secret|sk_(live|test)_|pk_(live|test)_/);
    // Absolute import, or the /pricing/ mirror breaks one level down.
    assert.match(page, /import\('\/assets\/js\/checkout-config\.js'\)/);
    assert.match(mirror, /import\('\/assets\/js\/checkout-config\.js'\)/);
    assert.match(page, /\/functions\/v1\/create-checkout-session/);
    // Terms gate the session, and unchecking takes the form away again.
    assert.match(page, /if \(agree\.checked\) startCheckout\(\);\s*\n\s*else resetCheckout\(\);/);
    // The return landing asks the server; complete alone isn't success.
    assert.match(page, /data\.status === 'complete' && paid/);
    assert.match(page, /Your payment is settling\./);
});

test('the server maps plans to secrets and fails closed', () => {
    assert.match(shared, /single_channel/);
    assert.match(shared, /STRIPE_PRICE_SINGLE_CHANNEL/);
    assert.match(shared, /STRIPE_PRICE_FULL_BUNDLE/);
    assert.match(shared, /STRIPE_PRICE_OCULUS/);
    assert.match(shared, /productKey: "oculus"/);
    assert.match(shared, /ui_mode: "embedded"/);
    assert.match(shared, /terms_accepted_at: now/);
    assert.match(shared, /Unexpected fields/);
    assert.doesNotMatch(shared, /consent_collection:/);
    assert.match(create, /missing_secret: name/);
    assert.match(create, /apiVersion: "2024-06-20"/);
    // Status answers only for sessions the sheet created, status only.
    assert.match(create, /session\.metadata\?\.source !== "pricing_sheet"/);
    assert.doesNotMatch(create, /customer_details|customer_email|amount_total/);
    assert.match(read('supabase/config.toml'), /\[functions\.create-checkout-session\]\nverify_jwt = false/);
});

test('fulfillment waits for money and never reduces access', () => {
    assert.match(shared, /checkout\.session\.async_payment_succeeded/);
    assert.match(shared, /checkout\.session\.async_payment_failed/);
    assert.match(fulfillment, /paymentGate\(event\.type, session\.payment_status\)/);
    assert.match(fulfillment, /shouldKeepExistingEntitlement\(existingEntitlement, entitlement\)/);
    // The welcome email goes out before the idempotency row, or one email
    // failure means no welcome email ever.
    const emailAt = fulfillment.indexOf('await sendFulfillmentEmail({');
    const eventAt = fulfillment.indexOf('.insert(eventRow)');
    assert.ok(emailAt > 0 && eventAt > emailAt, 'email precedes the provisioning event insert');
});

test('the welcome email sells what we actually sell', () => {
    const sources = [
        fulfillment,
        read('supabase/functions/stripe-checkout-fulfillment/welcome-invoice-email.ts'),
        read('supabase/functions/stripe-checkout-fulfillment/welcome-invoice-email.html'),
    ];
    for (const src of sources) {
        assert.doesNotMatch(src, /Single Channel|Full Bundle|renews unless canceled|bluechipsignals\.online|2-4 algorithmic|2 to 4 algorithmic/);
        assert.match(src, /Lifetime founding|planDisplayName|PLAN_NAME/);
    }
    assert.match(shared, /displayName: "Vigil"/);
    assert.match(shared, /displayName: "Signum"/);
});

test('config injection covers the checkout URL everywhere it must', () => {
    assert.match(read('assets/js/checkout-config.js'), /%%VITE_SUPABASE_URL%%/);
    assert.doesNotMatch(read('assets/js/checkout-config.js'), /PUBLISHABLE|SECRET|KEY%%/);
    for (const rel of ['scripts/inject-config.mjs', 'scripts/build-pages-artifact.mjs', 'scripts/serve-local.mjs']) {
        assert.match(read(rel), /assets\/js\/checkout-config\.js/, rel);
    }
});
