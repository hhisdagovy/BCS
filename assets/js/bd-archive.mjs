/* The Briefing Desk - shared archive renderer.
   Used by briefings.html (browser) and scripts/build-briefings.mjs (static
   generation). Pure functions: data in, HTML strings out. The browser keeps
   its filter/pagination state and re-renders on interaction; the generator
   renders the initial "all issues" state once. Links point at the clean
   /briefings/<slug> URLs. */

import { esc, fmtDate, EDITION_LABEL } from './bd-render.mjs';
import { heroSvg } from './bd-hero.mjs';

export { EDITION_LABEL };
export const INITIAL_ARCHIVE_COUNT = 6;
export const ARCHIVE_STEP = 8;

/* Card art: a real photo when the issue has one, else the generated SVG.
   The static build attaches hero_image to rows whose photo file exists; the
   browser fetch does not, so the card also tries the conventional repo path
   and falls back to the SVG when the file is missing. The img removes
   itself on error, and the stylesheet hides the SVG behind a present img,
   so a failed attempt shows the SVG and a loaded photo covers it. */
function cardArtHtml(b, height, loading) {
    const svg = heroSvg(b, { height });
    const alt = b.hero_alt || b.title || '';
    if (b.hero_image) {
        return '<img src="' + esc(b.hero_image) + '" alt="' + esc(alt)
            + '" loading="' + (loading || 'lazy') + '">';
    }
    return '<img src="' + esc('/assets/images/brief-heroes/' + b.slug + '.jpg')
        + '" alt="' + esc(alt) + '" loading="' + (loading || 'lazy') + '"'
        + ' onerror="this.remove()"> ' + svg;
}

export function cardMetaHtml(b) {
    const date = fmtDate(b.published_at, { month: 'short', day: 'numeric', year: 'numeric' });
    return '<div class="bd-meta-line">'
        + '<span class="bd-edition-tag">' + esc(EDITION_LABEL[b.edition] || b.edition) + '</span>'
        + '<span>' + esc(date) + '</span>'
        + (b.read_minutes ? '<span>&middot; ' + esc(b.read_minutes) + ' min read</span>' : '')
        + '</div>';
}

export function frontHtml(lead, side) {
    if (!lead) return '';
    const sideCards = (side || []).map(b => `
                <a class="bd-card" href="/briefings/${encodeURIComponent(b.slug)}/">
                    <div class="bd-card-art">${cardArtHtml(b, 560, 'lazy')}</div>
                    <h3 class="bd-card-title">${esc(b.title)}</h3>
                    <div class="bd-card-by">By <span>The BCS Desk</span> &middot; ${esc(EDITION_LABEL[b.edition] || b.edition)}</div>
                </a>`).join('');
    return `
                <div class="bd-front">
                    <a class="bd-card" href="/briefings/${encodeURIComponent(lead.slug)}/">
                        <div class="bd-card-art">${cardArtHtml(lead, 560, 'eager')}</div>
                        ${cardMetaHtml(lead)}
                        <h2 class="bd-lead-title">${esc(lead.title)}</h2>
                        <p class="bd-lead-dek">${esc(lead.dek || '')}</p>
                        <div class="bd-card-by">By <span>The BCS Desk</span></div>
                    </a>
                    ${sideCards.length ? '<div class="bd-side">' + sideCards + '</div>' : ''}
                </div>`;
}

export function archiveRowsHtml(rows) {
    return (rows || []).map(b => {
        const date = fmtDate(b.published_at, { month: 'short', day: 'numeric' });
        return `<a class="bd-row" href="/briefings/${encodeURIComponent(b.slug)}/">
                    <span class="bd-row-thumb">${cardArtHtml(b, 675, 'lazy')}</span>
                    <span class="bd-row-mid">
                        <h3 class="bd-row-title">${esc(b.title)}</h3>
                        <div class="bd-row-edition">${esc(EDITION_LABEL[b.edition] || b.edition)} &middot; ${esc(date)}</div>
                    </span>
                    ${b.read_minutes ? '<span class="bd-row-read">' + esc(b.read_minutes) + ' min</span>' : ''}
                </a>`;
    }).join('');
}

export function archiveCountText(visible, total) {
    return 'Showing ' + visible + ' of ' + total + (total === 1 ? ' issue' : ' issues');
}

/* Props for the "Show more" button given how many rows remain hidden. */
export function moreButtonProps(remaining) {
    if (remaining <= 0) return { hidden: true, text: '', ariaLabel: '' };
    const nextCount = Math.min(ARCHIVE_STEP, remaining);
    return {
        hidden: false,
        text: 'Show ' + nextCount + ' older ' + (nextCount === 1 ? 'issue' : 'issues') + ' · ' + remaining + ' remaining',
        ariaLabel: 'Show ' + nextCount + ' older briefings. ' + remaining + ' remain.'
    };
}

/* Initial "all issues" state, the same HTML the browser renders on load:
   lead + 2 side cards, then the first archive rows with the count and the
   more button. The browser re-renders from here on interaction. */
export function initialArchiveHtml(all) {
    const rows = (all || []).slice();
    const lead = rows[0] || null;
    const side = rows.slice(1, 3);
    const archive = rows.slice(3);
    const visible = archive.slice(0, INITIAL_ARCHIVE_COUNT);
    const remaining = archive.length - visible.length;
    const props = moreButtonProps(remaining);
    return {
        leadHtml: frontHtml(lead, side),
        archiveHtml: archive.length
            ? archiveRowsHtml(visible)
            : '<div class="bd-state">No further briefings in this edition yet.</div>',
        countText: archive.length ? archiveCountText(visible.length, archive.length) : '',
        moreButton: props
    };
}
