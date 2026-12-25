// Public Supabase coordinates for read-only REST calls, with no client
// library attached. The homepage simulator and hero used to reach this
// data through supabase-browser.js, whose static import of the client
// from esm.sh made a third-party CDN a single point of failure for the
// whole proof section: when that import died in a visitor's browser,
// the curve showed "Replay unavailable" while every number served from
// our own API loaded fine. These are the publishable values the deploy
// already fills into supabase-browser.js for anyone to read; the
// placeholders are replaced by scripts/inject-config.mjs at deploy and
// verified by scripts/build-pages-artifact.mjs.
export const SUPABASE_URL = '%%VITE_SUPABASE_URL%%';
export const SUPABASE_PUBLISHABLE_KEY = '%%VITE_SUPABASE_PUBLISHABLE_KEY%%';

export function supabaseRestReady() {
    return SUPABASE_URL.startsWith('https://') && !SUPABASE_URL.includes('%%')
        && SUPABASE_PUBLISHABLE_KEY.length > 20 && !SUPABASE_PUBLISHABLE_KEY.includes('%%');
}
