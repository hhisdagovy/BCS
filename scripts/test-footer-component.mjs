// Focused structural guard for the shared public and member footer generators.
//
//   node scripts/test-footer-component.mjs

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const component = fs.readFileSync(path.join(root, 'assets/js/footer-component.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/css/global.css'), 'utf8');
let passed = 0;
let failed = 0;

function assert(label, condition) {
    if (condition) passed += 1;
    else {
        failed += 1;
        console.log('  FAIL ' + label);
    }
}

const publicGenerator = component.slice(
    component.indexOf('function buildPublicFooter'),
    component.indexOf('function buildColumns')
);
const columnsGenerator = component.slice(
    component.indexOf('function buildColumns'),
    component.indexOf('function buildFollow')
);
const memberGenerator = component.slice(
    component.indexOf('function buildMemberFooter'),
    component.indexOf('function buildCopy')
);
const platformGroup = columnsGenerator.slice(
    columnsGenerator.indexOf("title: 'Platform'"),
    columnsGenerator.indexOf("title: 'Equities'")
);
const removedCopy = [
    'Ready when the bell rings',
    'See plans',
    'buildLede',
    'ff-lede',
    'ff-top'
];

console.log('shared footer component\n');
assert('public generator keeps shared footer sections',
    /buildColumns\(base\)[\s\S]*buildFollow\(\)[\s\S]*buildWordmark\(\)[\s\S]*buildLegal\(base\)/.test(publicGenerator));
assert('member generator keeps compact footer shell', memberGenerator.includes("'<div class=\"footer-shell\">'"));
assert('Platform keeps Track Record link', platformGroup.includes("label: 'Track Record'"));
assert('Platform removes Pricing link', !platformGroup.includes("label: 'Pricing'"));
for (const needle of removedCopy) {
    assert('CTA removed from shared generator: ' + needle,
        !component.includes(needle));
}
assert('CTA-specific public CSS removed',
    !/\.ff-(top|headline|sub|lede-actions|btn)(?:\b|-)/.test(css));
assert('footer reserve is retuned after CTA removal',
    css.includes('min-height: 780px') &&
    css.includes('min-height: 930px') &&
    css.includes('calc(1892px - 192vw)'));
assert('back-to-top reduced-motion rule remains', css.includes('.bcs-footer .ff-totop'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
