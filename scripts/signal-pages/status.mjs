/* Production status, plus the narrow display overrides the pages may need.
 *
 * The generator and the validator both read effective mode from here, so a
 * hand-run validation can't pass copy the build would reject.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/* Display overrides, for when the production mode and the record disagree.
 *
 * status.json stays exactly what production said. Falsifying the snapshot
 * would hide the discrepancy from the next person, and fetch-status.mjs
 * would overwrite the edit anyway. data/status-overrides.json carries the
 * narrower claim instead: how the pages may describe a symbol, why, and
 * when someone checked. BABA is the case that forced this. Production says
 * demoted, Forge found no demotion on record and no closed live row on
 * December 18th, 2026, so the pages read shadow under observation while
 * the source value stays visible in the file it came from.
 *
 * An override only applies to the source value it was written for. If
 * production moves, the build stops and asks for a review, because an
 * override that outlives its fact is just a second wrong source. */
export function loadStatusOverrides(path = join(here, 'data', 'status-overrides.json')) {
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
}

export function applyStatusOverrides(status, overrides) {
    const modeByTicker = { ...status.modeByTicker };
    const discrepancies = [];
    for (const [ticker, o] of Object.entries(overrides?.byTicker || {})) {
        if (!['live', 'demoted', 'shadow_only'].includes(o.displayMode)) {
            throw new Error(`${ticker}: status override displayMode "${o.displayMode}" isn't a mode`);
        }
        if (modeByTicker[ticker] !== o.sourceMode) {
            throw new Error(`${ticker}: the status override was written for production mode "${o.sourceMode}" and production now says "${modeByTicker[ticker]}". Review data/status-overrides.json before building. Nothing written.`);
        }
        if (!String(o.reason || '').trim() || !o.checkedAt) {
            throw new Error(`${ticker}: a status override needs a reason and a checkedAt date, or it's just an opinion with a filename`);
        }
        modeByTicker[ticker] = o.displayMode;
        discrepancies.push({ ticker, sourceMode: o.sourceMode, displayMode: o.displayMode, checkedAt: o.checkedAt });
    }
    return { ...status, modeByTicker, discrepancies };
}

