// History archive P&L provenance (December 25th, 2026).
// Four December rows showed an estimate mark on both premiums and a dash for
// P&L. The entry premium was real recorded (midpoint, live quote);
// only the exit fell back to the model. The engine nulls the _real
// pair unless both legs are real, and the archive labelled legs from
// the pair-level premium_modeled flag, so a real entry read as
// estimated. Legs now label from their own source fields, P&L shows
// the premium arithmetic labelled est. when a leg is modeled (same
// rule as the dashboard alerts list, December 23rd), and a missing
// premium is named instead of a bare dash. Totals still count only
// realized_pnl rows. December 25th, later that night: the tilde
// itself came off at his word. Modeled legs show the exact figure
// with a small est. word, recorded legs stay bare, and no tilde
// survives anywhere in the History premium cells or the CSV.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appJs = fs.readFileSync(path.join(root, 'assets/js/pages/signal-history-app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/css/pages/trade-desk-history.css'), 'utf8');

// Extract the pure helpers and run them against the real December rows.
const start = appJs.indexOf('function premiumNumber');
const end = appJs.indexOf('function isArchivePremiumColumn');
assert.ok(start > 0 && end > start, 'archive premium helpers not found');
const helpers = new Function(appJs.slice(start, end) + '; return { archivePremiums };')();

const dec = (premium, exitPremium) => ({
    status: 'Closed', premium, exitPremium,
    entryPremiumReal: null, exitPremiumReal: null, realizedPnl: null,
    entryPremiumSource: 'midpoint', entryPremiumOrigin: 'moomoo_live',
    exitPremiumSource: 'bs_model', exitPremiumOrigin: 'moomoo_live',
    premiumModeled: true, premiumSource: 'modeled',
});

test('real entry beside modeled exit: est. only on the exit', () => {
    for (const [entry, exit] of [[1.87, 2.9983], [2.63, 4.5324], [2.15, 0.2119], [2.885, 2.595]]) {
        const r = helpers.archivePremiums(dec(entry, exit));
        assert.equal(r.archiveEntryPremium, entry);
        assert.equal(r.archiveExitPremium, exit);
        assert.equal(r.estimatedEntry, false, 'real entry must not read estimated');
        assert.equal(r.estimatedExit, true, 'modeled exit keeps its est. label');
        assert.equal(r.entryKind, 'real');
        assert.equal(r.exitKind, 'modeled');
    }
});

test('both legs real: neither reads estimated', () => {
    const r = helpers.archivePremiums({
        status: 'Closed', premium: 2, exitPremium: 3,
        entryPremiumReal: 2, exitPremiumReal: 3,
        entryPremiumSource: 'midpoint', entryPremiumOrigin: 'moomoo_live',
        exitPremiumSource: 'midpoint', exitPremiumOrigin: 'moomoo_live',
        premiumModeled: false, premiumSource: null,
    });
    assert.equal(r.estimatedEntry, false);
    assert.equal(r.estimatedExit, false);
});

test('pre-capture row with no provenance: no estimate invented', () => {
    const r = helpers.archivePremiums({
        status: 'Closed', premium: 2, exitPremium: null,
        entryPremiumReal: null, exitPremiumReal: null,
        entryPremiumSource: null, entryPremiumOrigin: null,
        exitPremiumSource: null, exitPremiumOrigin: null,
        premiumModeled: null, premiumSource: null,
    });
    assert.equal(r.estimatedEntry, false);
    assert.equal(r.archiveExitPremium, null);
});

test('P&L cell: est. label, missing premium named, totals untouched', () => {
    assert.ok(appJs.includes("'<span class=\"hist-pnl-note\">est.</span>'"), 'est. label missing');
    assert.ok(appJs.includes("'No exit premium'"), 'missing exit premium not named');
    assert.ok(appJs.includes('r.realized_pnl != null'), 'totals must still count only recorded rows');
    assert.ok(css.includes('.hist-pnl-note'), 'pnl note style missing');
});

test('display: exact figure plus est. word, no tilde anywhere', () => {
    assert.ok(!appJs.includes("'~'"), 'tilde still in History premium display or CSV');
    assert.ok(appJs.includes('<span class="hist-prem-note">est.</span>'), 'est. word missing beside modeled premium');
    assert.ok(appJs.includes('Estimated premium, recorded quote unavailable at exit'), 'exit tooltip not plain');
    assert.ok(appJs.includes('Estimated premium, recorded quote unavailable at entry'), 'entry tooltip not plain');
    assert.ok(appJs.includes("value + (estimated ? ' est.' : '')"), 'CSV premium not plain-word labelled');
    assert.ok(css.includes('.hist-prem-note'), 'premium note style missing');
});
