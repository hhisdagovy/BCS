/**
 * Which Signal Engines a member gets on the dashboard, and which ones
 * show locked. December 19th, 2026.
 *
 * The call was plain: Signum six on the dashboard too, other five locked.
 * Before this, the module cleared a stale nine live channels for the
 * bundle, missing TSM and AMD, so it matched neither the six that were
 * sold nor all eleven. Worse, the alert feed never consulted it at all:
 * a bundle member initialized with no ticker filter, so every engine's
 * alerts rendered in the clear. The list lived here, the feed lived
 * elsewhere, and nothing connected them.
 *
 * Now one function decides, and every surface reads its answer:
 * - Signum (bundle): the six, from the generated roster. The other five
 *   live engines show locked.
 * - Vigil (single): their one pick. Everything else locked.
 * - Oculus (full): every live engine, eleven today. On sale through
 *   checkout since December 19th, 2026, and still grantable in admin.
 * - Staff: the live fleet plus NVDA, because the shadow history is work
 *   product, not a member surface.
 * - No plan, or a Vigil member who has not picked: nothing entitled.
 *   The feed stays blocked upstream; the tape shows the fleet locked.
 *
 * Staff may also ask to view the dashboard as a member (?view=signum or
 * ?view=vigil). The preview is only worth looking at if the locks are
 * the ones a member feels, and a staff account has none. View-as is
 * honored for staff alone and it only ever narrows access.
 *
 * This is the UI half of the gate. The security half landed the same
 * day: row-level security scopes live rows to the engines a plan covers
 * (20261219000000_bcs_signals_entitlement_rls.sql), the open backend
 * latest-signals route retired, and the quote route asks the database
 * before it answers. Filtering here still matters, because the
 * dashboard should not query for or hint at locked rows, but a member
 * who calls the API directly now gets the same answer the locks show.
 * Keep the two in step: a roster change moves tickers.ts and that SQL
 * function together, and a backend test fails when they drift.
 *
 * Locked means locked. No blurred numbers, because a blur over a real
 * number still ships the number, and a blur over an invented one is
 * fake proof. A locked engine shows its name, its public price chart,
 * and the honest way to get it.
 */

import { CHANNEL_TICKERS, LIVE_TICKERS, SIGNUM_TICKERS } from './tickers.js';

export { CHANNEL_TICKERS, LIVE_TICKERS, SIGNUM_TICKERS };

const PLAN_LABELS = {
    bundle: 'Signum',
    single: 'Vigil',
    full: 'Oculus',
    oculus: 'Oculus',
};

function cleanTicker(value, allowed) {
    const ticker = String(value || '').trim().toUpperCase();
    return allowed.includes(ticker) ? ticker : '';
}

/**
 * The one answer every dashboard surface shares.
 * access: { isStaff, plan, allowedTicker, viewAs }
 * Returns { plan, label, isStaff, viewAs, display, entitled, locked }
 * where display is the tape order, and entitled and locked split it.
 */
export function dashboardAccess(access) {
    access = access || {};
    const isStaff = Boolean(access.isStaff);
    let plan = String(access.plan || '').trim().toLowerCase();
    let allowedTicker = cleanTicker(access.allowedTicker, CHANNEL_TICKERS);
    let viewAs = '';

    if (isStaff && (access.viewAs === 'signum' || access.viewAs === 'vigil')) {
        viewAs = access.viewAs;
        plan = viewAs === 'signum' ? 'bundle' : 'single';
        if (plan === 'single') allowedTicker = allowedTicker || 'SPY';
    } else if (isStaff) {
        const display = CHANNEL_TICKERS.slice();
        return { plan, label: 'Staff', isStaff, viewAs, display, entitled: display.slice(), locked: [] };
    }

    let entitled = [];
    if (plan === 'bundle') entitled = SIGNUM_TICKERS.slice();
    else if (plan === 'full' || plan === 'oculus') entitled = LIVE_TICKERS.slice();
    else if (plan === 'single' && allowedTicker) entitled = [allowedTicker];

    // The tape is the live fleet. A legacy NVDA pick keeps its engine on
    // the tape rather than vanishing, and nobody else sees a shadow name
    // offered as if it were for sale.
    const fleet = LIVE_TICKERS.slice();
    for (const ticker of entitled) if (!fleet.includes(ticker)) fleet.push(ticker);
    const mine = fleet.filter((t) => entitled.includes(t));
    const locked = fleet.filter((t) => !entitled.includes(t));

    return {
        plan,
        label: PLAN_LABELS[plan] || '',
        isStaff,
        viewAs,
        // Your engines first, then the locked ones. A member checking
        // the tape during market hours should not have to read past
        // locks to find what they paid for.
        display: [...mine, ...locked],
        entitled: mine,
        locked,
    };
}

/** The engines whose signal rows this viewer may read, in tape order. */
export function visibleChannelTickers(access) {
    return dashboardAccess(access).entitled;
}

/**
 * What a locked engine honestly offers this member. Every plan is on
 * sale now, so the offer names the cheapest plan that actually carries
 * the engine: Signum for its six, Oculus for the rest of the live fleet.
 */
export function lockedEngineOffer(symbol, access) {
    const inSignum = SIGNUM_TICKERS.includes(symbol);
    if (access && access.plan === 'single' && inSignum) {
        return {
            line: symbol + ' is one of the six Signum covers.',
            action: 'See Signum',
            href: 'https://pricing.bcs.ad/#bundle',
        };
    }
    if (access && (access.plan === 'bundle' || access.plan === 'single')) {
        return {
            line: (access.plan === 'bundle' ? 'Signum stops at the six blue chips. ' : '')
                + symbol + ' sits in Oculus, every live Signal Engine.',
            action: 'See Oculus',
            href: 'https://pricing.bcs.ad/#oculus',
        };
    }
    return {
        line: symbol + ' runs live, and it is not in your plan.',
        action: 'Ask about ' + symbol,
        href: '/contact.html',
    };
}
