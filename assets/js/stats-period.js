/**
 * Converts a named stats period (1D, 1W, 1M, YTD, 1Y, ALL) to a
 * { from: Date|null, to: Date|null } range for Supabase queries.
 */
export function statsPeriodToDates(period) {
    const now   = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === 'ALL') return { from: null, to: null };
    if (period === '1D')  return { from: new Date(today), to: null };
    if (period === '1W') {
        const f = new Date(today); f.setDate(today.getDate() - 6);
        return { from: f, to: null };
    }
    if (period === '1M') {
        const f = new Date(today); f.setMonth(today.getMonth() - 1);
        return { from: f, to: null };
    }
    if (period === 'YTD') {
        return { from: new Date(today.getFullYear(), 0, 1), to: null };
    }
    if (period === '1Y') {
        const f = new Date(today); f.setFullYear(today.getFullYear() - 1);
        return { from: f, to: null };
    }
    return { from: null, to: null };
}
