// A small immutable-by-convention record of what a BCS signal showed when
// a member started a plan. These are reference marks, not order instructions.
export function normalizeSignalId(value) {
    const id = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : null;
}

function validDate(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function nonnegative(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
}

export function captureSignalSource(signal, now = new Date()) {
    const id = normalizeSignalId(signal?.id);
    const ticker = typeof signal?.stock === 'string' ? signal.stock.toUpperCase() : '';
    const issuedAt = validDate(signal?.timestamp);
    const type = typeof signal?.contractType === 'string' ? signal.contractType.toLowerCase() : '';
    if (!id || !issuedAt || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker) || !['call', 'put'].includes(type)) return null;
    const expiry = typeof signal.expiration === 'string' ? signal.expiration.slice(0, 10) : '';
    return {
        version: 1, id, ticker, issuedAt, capturedAt: now.toISOString(),
        optionType: type === 'call' ? 'Call' : 'Put',
        strike: nonnegative(signal.strike),
        expiration: validDate(expiry)?.slice(0, 10) === expiry ? expiry : null,
        underlyingEntry: nonnegative(signal.playEntry ?? signal.price),
        underlyingTargets: [signal.playTp1, signal.playTp2, signal.playTp3].map(nonnegative),
        underlyingStop: nonnegative(signal.playStop),
        recordedEntryPremium: nonnegative(signal.entryPremiumReal)
    };
}

export function signalHistoryHref(id) {
    const safe = normalizeSignalId(id);
    return safe ? '/trade-desk.html?historySignal=' + encodeURIComponent(safe) + '#history' : null;
}
