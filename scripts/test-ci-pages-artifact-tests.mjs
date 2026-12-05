// The pages-artifact CI test list lives in a manifest, not in test.yml,
// so adding a test file never edits the workflow's step list (the old
// append-at-the-same-anchor collision). Asserts the manifest, the runner,
// and the workflow agree, and that the manifest is union-protected.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest } from './run-ci-pages-artifact-tests.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const manifestPath = path.join(root, 'scripts/ci-pages-artifact-tests.txt');
const workflow = read('.github/workflows/test.yml');
const gitattributes = read('.gitattributes');

// The 9 test files the pages-artifact job ran before the manifest move.
// The manifest must keep all of them; new tests are appended without
// touching this list, so adding a test is one line in the manifest only.
const MUST_INCLUDE = [
    'scripts/test-bcs-icons.mjs',
    'scripts/test-build-briefings.mjs',
    'scripts/test-darkpool-sweep.mjs',
    'scripts/test-dashboard-signal-section.mjs',
    'scripts/test-footer-markup-parity.mjs',
    'scripts/test-live-engines-lists.mjs',
    'scripts/test-nav-footer-fallback.mjs',
    'scripts/test-signal-channels-toggle.mjs',
    'scripts/test-trailing-slash-mirrors.mjs',
];

test('manifest lists the pages-artifact test files', () => {
    const listed = readManifest(manifestPath);
    assert.ok(listed.length > 0, 'manifest is empty');
    for (const f of MUST_INCLUDE) {
        assert.ok(listed.includes(f), 'manifest dropped ' + f);
    }
    for (const f of listed) {
        assert.ok(fs.existsSync(path.join(root, f)), f + ' missing on disk');
    }
    // Sorted, no duplicates.
    assert.deepEqual(listed, [...listed].sort(), 'manifest not sorted');
    assert.equal(new Set(listed).size, listed.length, 'manifest has duplicates');
});

test('runner dedupes, sorts, and skips comments and blanks', async () => {
    const tmp = path.join(root, 'scripts/.tmp-ci-manifest-test.txt');
    fs.writeFileSync(tmp, '# comment\nscripts/test-b.mjs\n\nscripts/test-a.mjs\nscripts/test-b.mjs\n');
    try {
        assert.deepEqual(readManifest(tmp), ['scripts/test-a.mjs', 'scripts/test-b.mjs']);
    } finally {
        fs.unlinkSync(tmp);
    }
});

test('test.yml runs the manifest through one step, not per-file steps', () => {
    assert.ok(workflow.includes('node scripts/run-ci-pages-artifact-tests.mjs'), 'runner step missing');
    for (const f of MUST_INCLUDE) {
        assert.ok(!workflow.includes('node --test ' + f), 'per-file step still in test.yml: ' + f);
    }
    // The generator checks and the python sweep test still run as their own steps.
    assert.ok(workflow.includes('node scripts/build-briefings.mjs --check'), 'briefings check dropped');
    assert.ok(workflow.includes('node scripts/inject-nav-footer-fallback.mjs --check'), 'nav/footer check dropped');
    assert.ok(workflow.includes('node scripts/build-trailing-slash-mirrors.mjs --check'), 'mirrors check dropped');
    assert.ok(workflow.includes('python3 scripts/test-build-darkpool-sweep-history.py'), 'dark pool history test dropped');
});

test('manifest is union-protected in .gitattributes', () => {
    assert.match(gitattributes, /scripts\/ci-pages-artifact-tests\.txt\s+merge=union/);
    // The grade/think-bank union entries are untouched.
    assert.match(gitattributes, /\.claude\/think-bank\.nodes\.jsonl\s+merge=union/);
    assert.match(gitattributes, /\.claude\/codex\/codex-self-grades\.md\s+merge=union/);
});
