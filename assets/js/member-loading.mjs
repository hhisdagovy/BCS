// One loading language, December 19th, 2026. Timing lives here so
// every surface waits the same way. A skeleton waits 160ms before it
// shows, because a load that lands inside that window should just
// land, and a placeholder flashing for one frame reads as a glitch.
// Once it has shown it holds 320ms, so a load finishing at 200ms
// doesn't strobe either. That hold only ever applies inside that
// narrow window, and it caps the added wait under a third of a
// second, which is cheaper than the flicker.
export const LOAD_DELAY = 160;
export const LOAD_HOLD = 320;

export function loadingGate(show) {
    let shownAt = 0, settled = false;
    const timer = setTimeout(() => { shownAt = performance.now(); show(); }, LOAD_DELAY);
    return {
        get shown() { return Boolean(shownAt); },
        async done() {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (!shownAt) return;
            const left = LOAD_HOLD - (performance.now() - shownAt);
            if (left > 0) await new Promise(resolve => setTimeout(resolve, left));
        }
    };
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sk = (cls='') => `<i class="bcs-skeleton ${cls}" aria-hidden="true"></i>`;
const rows = n => `<div class="bcs-load-rows" aria-hidden="true">${`<div class="bcs-load-row">${sk()}${sk()}${sk()}${sk()}</div>`.repeat(n)}</div>`;
const stats = n => `<div class="bcs-load-stats" aria-hidden="true">${`<div class="bcs-load-stat">${sk()}${sk()}</div>`.repeat(n)}</div>`;
const chart = () => `<div class="bcs-load-chart" aria-hidden="true">${sk().repeat(5)}</div>`;
const lines = n => `<div class="bcs-load-lines" aria-hidden="true">${sk().repeat(n)}</div>`;
const fields = n => `<div class="bcs-load-form" aria-hidden="true">${`<div class="bcs-load-field">${sk()}${sk()}</div>`.repeat(n)}</div>`;
const sheet = inner => `<div class="bcs-load-sheet">${inner}</div>`;
const head = () => `${sk('bcs-load-title')}<hr class="bcs-load-rule">`;

export const DESK_TABS = [['overview','Overview'],['trades','Trades'],['history','History'],
    ['sectors','Sectors'],['activity','Unusual Activity']];

// Shape per surface, sized to the panel it stands in for. Real chrome
// labels stay, because the tabs are known even when the data isn't.
export function loadingMarkup(kind, {note = '', active = ''} = {}) {
    // Plan and Analytics live inside real tabs, so light the tab they land in.
    active = {plan:'trades', analytics:'overview'}[active] || active;
    const tabs = `<div class="bcs-load-tabs" aria-hidden="true">${DESK_TABS.map(([id,label]) =>
        `<span class="bcs-load-tab"${id===active?' data-on':''}>${label}</span>`).join('')}</div>`;
    const bodies = {
        desk: `${tabs}${sheet(head()+stats(4)+'<div class="bcs-load-hairline"></div>'+rows(6))}`,
        deskChart: `${tabs}${sheet(head()+chart())}${sheet(rows(4))}`,
        rows: sheet(head()+rows(6)),
        chart: sheet(head()+chart()),
        statsRows: sheet(head()+stats(4)+'<div class="bcs-load-hairline"></div>'+rows(5)),
        settings: `${sk('bcs-load-title')}<div class="bcs-load-split">
            <div class="bcs-load-nav" aria-hidden="true">${['Profile','Subscription','Security','Connections']
                .map((l,i)=>`<span${i===0?' data-on':''}>${l}</span>`).join('')}</div>
            ${sheet(sk('bcs-load-avatar')+'<hr class="bcs-load-rule">'+fields(4))}</div>`,
        briefing: sheet(head()+lines(3)) + sheet(rows(5)),
        article: `<div class="bcs-load-sheet" style="width:min(720px,100%);margin-inline:auto">${head()}${lines(9)}</div>`,
        detail: sheet(head()+stats(4)+'<div class="bcs-load-hairline"></div>'+lines(3)),
    };
    return `<div class="bcs-load" data-bcs-loading="${esc(kind)}">
        ${note ? `<p class="bcs-load-note" role="status">${esc(note)}</p>` : ''}
        ${bodies[kind] || bodies.rows}</div>`;
}

export function loadingError(message, {detail = '', retry = ''} = {}) {
    return `<div class="bcs-load"><div class="bcs-load-sheet bcs-load-error" role="alert">
        <p>${esc(message)}</p>${detail ? `<small>${esc(detail)}</small>` : ''}
        ${retry ? `<button type="button" class="bcs-load-retry" data-bcs-retry>${esc(retry)}</button>` : ''}
    </div></div>`;
}
