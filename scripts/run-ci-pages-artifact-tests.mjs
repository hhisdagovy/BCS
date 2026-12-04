// Runner for the pages-artifact CI test files.
// Reads scripts/ci-pages-artifact-tests.txt (one test file per line),
// dedupes and sorts the list, then runs `node --test` over it and exits
// with the child's status. The manifest is the single source of truth for
// which unit tests the pages-artifact job runs, so adding a test file is
// one appended line in the manifest and never an edit to test.yml.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export function readManifest(manifestPath) {
    const text = readFileSync(manifestPath, 'utf8');
    const seen = new Set();
    const files = [];
    for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        if (seen.has(line)) continue;
        seen.add(line);
        files.push(line);
    }
    return files.sort();
}

export function runManifest(manifestPath, rootDir) {
    const files = readManifest(manifestPath);
    if (files.length === 0) {
        console.error('run-ci-pages-artifact-tests: manifest is empty: ' + manifestPath);
        return 1;
    }
    const missing = files.filter((f) => {
        try { readFileSync(resolve(rootDir, f)); return false; } catch { return true; }
    });
    if (missing.length > 0) {
        console.error('run-ci-pages-artifact-tests: missing test files: ' + missing.join(', '));
        return 1;
    }
    const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', cwd: rootDir });
    return result.status == null ? 1 : result.status;
}

// Run only when executed directly; importing this module (e.g. from the
// test file) exposes readManifest/runManifest without running the suite.
const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const manifest = resolve(root, 'scripts/ci-pages-artifact-tests.txt');
    process.exit(runManifest(manifest, root));
}
