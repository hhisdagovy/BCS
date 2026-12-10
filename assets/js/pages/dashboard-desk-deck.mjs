// Use the same native document scroll and settle controller as Dashboard.
// Move existing sections into layers; don't clone their controls or charts.
const sections = [
    ['#tab-history .main-content', '#desk-history-insights,.hist-table-card'],
    ['#tab-activity .dp-wrap', '.dp-trend,.dp-summary,.dp-workspace'],
    ['#tab-sectors', '#desk-sector-research,#sdr-analysis'],
];

export function layerDeskSections(root) {
    for (const [parentSelector,cardSelector] of sections) {
        const parent = root.querySelector(parentSelector);
        if (!parent) continue;
        const targets = [...parent.children].filter(el=>el.matches(cardSelector));
        if (targets.length<2) continue;
        parent.dataset.deskDeck='';
        parent.classList.add('dd-deck');
        for (const target of targets) {
            const anchor = document.createElement('div');
            anchor.className='dd-deck-anchor';
            anchor.setAttribute('aria-hidden','true');
            const card = document.createElement('div');
            card.className='dd-deck-card dd-desk-card';
            target.before(anchor,card);
            card.append(target);
        }
    }
}
