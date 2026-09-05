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
const memberGenerator = component.slice(
    component.indexOf('function buildMemberFooter'),
    component.indexOf('function buildCopy')
);
const removedCopy = [
    'Ready when the bell rings',
    'See plans',
    'buildLede',
    'ff-lede-actions'
];

console.log('shared footer component\n');
assert('public generator keeps shared footer sections',
    /buildColumns\(base\)[\s\S]*buildFollow\(\)[\s\S]*buildWordmark\(\)[\s\S]*buildLegal\(base\)/.test(publicGenerator));
assert('member generator keeps compact footer shell', memberGenerator.includes("'<div class=\"footer-shell\">'"));
for (const needle of removedCopy) {
    assert('CTA removed from public/member variants: ' + needle,
        !publicGenerator.includes(needle) && !memberGenerator.includes(needle));
}
assert('CTA-specific public CSS removed',
    !/\.ff-(top|headline|sub|lede-actions|btn)(?:\b|-)/.test(css));
const platformGroup = component.slice(
    component.indexOf("title: 'Platform'"),
    component.indexOf("title: 'Equities'")
);
assert('Platform navigation keeps its other links',
    ['Track Record', 'Briefings', 'Roadmap', 'Book a Demo'].every((label) =>
        platformGroup.includes("label: '" + label + "'")));
assert('Platform navigation removes only Pricing',
    !platformGroup.includes("label: 'Pricing'"));
assert('account access still points to pricing',
    component.includes("{ label: 'Get Access',    href: 'pricing' }"));
assert('back-to-top reduced-motion rule remains', css.includes('.bcs-footer .ff-totop'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
