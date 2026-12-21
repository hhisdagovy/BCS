/* The Briefing Desk - shared pure renderer.
   Used by assets/js/pages/briefing-app.js (browser) and scripts/build-briefings.mjs
   (static generation). No DOM, no fetch: every function here takes plain data and
   returns HTML strings, so the browser and the generator render byte-identical
   articles from the same code. Extracted verbatim from briefing-app.js 2026-11-16;
   keep it pure. */

import { heroSvg, leadTicker } from './bd-hero.mjs';
        const EDITION_LABEL = { morning: 'Morning Edition', postmarket: 'Post-Market Edition' };

/* Tickers with a per-symbol page link there; others stay plain chips. */
const PER_SYMBOL_PAGES = { SPY: 'spy-signal', AAPL: 'aapl-signal', AMZN: 'amzn-signal', META: 'meta-signal', NVDA: 'nvda-signal', TSLA: 'tsla-signal' };
function tickerChipHtml(t) {
    const page = PER_SYMBOL_PAGES[String(t).toUpperCase()];
    if (page) return '<a class="bd-chip" href="/pages/signals/' + page + '">' + esc(t) + '</a>';
    return '<span class="bd-chip">' + esc(t) + '</span>';
}
        /* ── HTML escape ── */
        function esc(s) {
            return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
                {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]
            ));
        }
        function ordinal(n) {
            const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
            return n + (s[(v - 20) % 10] || s[v] || s[0]);
        }
        function fmtDate(iso) {
            if (!iso) return '';
            try {
                const d = new Date(iso);
                const weekday = d.toLocaleDateString('en-US', { weekday: 'long' });
                const month = d.toLocaleDateString('en-US', { month: 'long' });
                return weekday + ', ' + month + ' ' + ordinal(d.getDate()) + ', ' + d.getFullYear();
            } catch (_) { return ''; }
        }
        function fmtShortDate(iso) {
            if (!iso) return '';
            try {
                const d = new Date(iso);
                const month = d.toLocaleDateString('en-US', { month: 'short' });
                return month + ' ' + ordinal(d.getDate()) + ', ' + d.getFullYear();
            } catch (_) { return ''; }
        }

        /* Inline link rules, shared by every surface that renders a payload.
           Signal pages live at lowercase paths and GitHub Pages is case
           sensitive, so a past payload carrying NVDA-signal 404s while
           nvda-signal returns 200. Scribe fixed future briefs at the
           writer; normalizing here repairs the payloads already saved,
           on the dynamic page and on every static regeneration alike.
           Internal links stay in the same tab, because sending a reader
           to a new tab for our own signal page loses the briefing. */
        function normalizeInlineUrl(url) {
            return String(url || '').replace(
                /(https?:\/\/(?:www\.)?bcs\.ad\/pages\/signals\/|\/pages\/signals\/)([A-Za-z0-9]+)(-signal\b)/i,
                (m, pre, ticker, suf) => pre + ticker.toLowerCase() + suf.toLowerCase());
        }
        function isInternalUrl(url) {
            return /^https?:\/\/(?:www\.)?bcs\.ad(?:[/?#]|$)/i.test(url) || /^\/(?!\/)/.test(url);
        }
        function linkAttrs(url) {
            return isInternalUrl(url) ? '' : ' target="_blank" rel="noopener noreferrer"';
        }

        /* ── Safe inline markdown (bold, italic, links) ── */
        function formatInline(raw) {
            if (!raw) return '';
            const s = String(raw);
            const tokens = [];
            const re = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|(?<!\*)\*([^*]+)\*(?!\*)/g;
            let last = 0;
            let m;
            while ((m = re.exec(s)) !== null) {
                if (m.index > last) tokens.push({ t: 'text', v: s.slice(last, m.index) });
                if (m[1] !== undefined) {
                    const url = normalizeInlineUrl(m[2].trim());
                    if (/^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url)) tokens.push({ t: 'link', text: m[1], url });
                    else tokens.push({ t: 'text', v: m[0] });
                } else if (m[3]) tokens.push({ t: 'strong', v: m[3] });
                else if (m[4]) tokens.push({ t: 'em', v: m[4] });
                last = re.lastIndex;
            }
            if (last < s.length) tokens.push({ t: 'text', v: s.slice(last) });
            return tokens.map(tok => {
                if (tok.t === 'text') return esc(tok.v);
                if (tok.t === 'strong') return '<strong>' + esc(tok.v) + '</strong>';
                if (tok.t === 'em') return '<em>' + esc(tok.v) + '</em>';
                if (tok.t === 'link') {
                    return '<a href="' + esc(tok.url) + '"' + linkAttrs(tok.url) + '>'
                        + esc(tok.text) + '</a>';
                }
                return '';
            }).join('');
        }

        function formatParagraph(text, cls) {
            const extra = cls ? ' class="' + cls + '"' : '';
            return '<p' + extra + '>' + formatInline(text.trim()) + '</p>\n';
        }

        /* Split prose on sentence boundaries without breaking decimals (-0.03%, $1.23, +1.28%). */
        function splitSentences(text) {
            const sentences = [];
            let buf = '';
            for (let i = 0; i < text.length; i++) {
                const ch = text[i];
                buf += ch;
                if (ch !== '.' && ch !== '!' && ch !== '?') continue;

                if (ch === '.' && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1])) continue;
                if (ch === '.' && /\d/.test(text[i - 1]) && text[i + 1] === '%') continue;

                const tail = text.slice(i + 1);
                if (tail.length && !/^\s*['"]?\s*(?:[A-Z"(]|$)/.test(tail)) continue;
                if (ch === '.' && /\b(?:U\.S|vs|etc|approx|Q[1-4]|No|St|Dr|Mr|Mrs|Ms)\.$/i.test(buf.trim())) continue;

                sentences.push(buf.trim());
                buf = '';
            }
            const rest = buf.trim();
            if (rest) sentences.push(rest);
            return sentences.length ? sentences : [text.trim()];
        }

        function groupSentencesIntoParagraphs(sentences, targetSize) {
            targetSize = targetSize || 3;
            const groups = [];
            let batch = [];
            let chars = 0;
            sentences.forEach(s => {
                batch.push(s);
                chars += s.length;
                if (batch.length >= targetSize || chars >= 420) {
                    groups.push(batch.join(' ').trim());
                    batch = [];
                    chars = 0;
                }
            });
            if (batch.length) groups.push(batch.join(' ').trim());
            return groups;
        }

        function isTakeawayHeader(label) {
            return /^market\s+takeaway$/i.test(String(label || '').trim());
        }

        function isArcHeader(label) {
            return /^the\s+arc$/i.test(String(label || '').trim());
        }

        /* The Arc box: one line per row in the strict form the publisher emits —
           "Label: text | grade" (see publish_brief.py build_body). Split on the
           first colon (labels never contain one) and the last " | " (thesis copy
           never uses pipes). Lines that do not match are skipped; zero parsed
           rows returns null and the caller falls back to plain prose. */
        function parseArcRows(body) {
            const rows = [];
            for (const line of String(body || '').split('\n')) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                const colon = trimmed.indexOf(':');
                if (colon <= 0) continue;
                const label = trimmed.slice(0, colon).trim();
                let rest = trimmed.slice(colon + 1).trim();
                if (!label || !rest) continue;
                let grade = '';
                const pipe = rest.lastIndexOf(' | ');
                if (pipe !== -1) {
                    grade = rest.slice(pipe + 3).trim();
                    rest = rest.slice(0, pipe).trim();
                }
                if (!rest) continue;
                rows.push({ label, text: rest, grade });
            }
            return rows.length ? rows : null;
        }

        /* The simple Arc (2026-12-20, "just a simple ticker and arrow"):
           publish_brief.py emits "Today: **SPY ▼**" with the grade mark
           (✓ ✗ ½) riding inside the bold text after the arrow. When every
           row matches that pattern, the Desk renders the same strip the
           email does: horizon label over ticker and colored arrow, cells
           split by hairlines. Colors live in briefing.css and match the
           email's snapshot green, red, muted, and gold. A legacy row with
           sentences keeps the inscription layout below. */
        function renderArcStrip(rows) {
            const arrows = { '▲': 'up', '▼': 'down', '▬': 'flat' };
            const marks = { '✓': 'confirmed', '✗': 'broken', '½': 'split' };
            const cells = [];
            for (const row of rows) {
                const m = /^\*\*([A-Z0-9.\-]{1,12})\s+([▲▼▬])(?:\s+([✓✗½]))?\*\*$/.exec(row.text.trim());
                if (!m || row.grade) return null;
                cells.push({ label: row.label, ticker: m[1], dir: arrows[m[2]], arrow: m[2],
                             grade: m[3] ? marks[m[3]] : 'pending', mark: m[3] || '○' });
            }
            if (!cells.length) return null;
            let html = '<div class="bd-arc-strip' + (cells.length >= 4 ? ' bd-arc-strip--wide' : '') + '" style="--bd-arc-cells:' + cells.length + '">\n';
            for (const c of cells) {
                html += '<div class="bd-arc-cell">'
                    + '<div class="bd-arc-cell-label">' + esc(c.label) + '</div>'
                    + '<div class="bd-arc-cell-call"><span class="bd-arc-ticker">' + esc(c.ticker) + '</span>'
                    + '<span class="bd-arc-arrow bd-arc-' + c.dir + '" aria-label="' + c.dir + '">' + c.arrow + '</span>'
                    + (c.mark ? '<span class="bd-arc-mark bd-arc-' + c.grade + '">' + c.mark + '</span>' : '')
                    + '</div></div>\n';
            }
            return html + '</div>\n';
        }

        function renderArcBoxSection(body) {
            const rows = parseArcRows(body);
            if (!rows) return renderSegment(body);
            const strip = renderArcStrip(rows);
            if (strip) {
                return '<section class="bd-arc-box bd-reveal" aria-label="The arc">\n'
                    + '<div class="bd-arc-kicker">The Arc</div>\n' + strip + '</section>\n';
            }
            let html = '<section class="bd-arc-box bd-reveal" aria-label="The arc">\n'
                + '<div class="bd-arc-kicker">The Arc</div>\n';
            for (const row of rows) {
                html += '<div class="bd-arc-row">\n'
                    + '<div class="bd-arc-label">' + esc(row.label) + '</div>\n'
                    + '<div class="bd-arc-text">' + formatInline(row.text) + '</div>\n'
                    + (row.grade ? '<div class="bd-arc-grade">' + esc(row.grade) + '</div>\n' : '')
                    + '</div>\n';
            }
            html += '</section>\n';
            return html;
        }

        function parseQuotedPassage(text) {
            const trimmed = String(text || '').trim();
            if (!trimmed) return null;

            const inline = trimmed.match(/^(.*?)[\u201C\u201D"']([^\u201C\u201D"']+)[\u201C\u201D"']\s*(?:[—–-]\s*(.+?))?\s*$/s);
            if (inline) {
                return {
                    intro: inline[1].trim(),
                    quote: inline[2].trim(),
                    attr: (inline[3] || 'Blue Chip Signals').replace(/^[—–-]\s*/, '').trim()
                };
            }

            const block = trimmed.match(/^(.*?)\n+[\u201C\u201D"']([^\u201C\u201D"']+)[\u201C\u201D"']\s*(?:\n+\s*[—–-]\s*(.+?))?\s*$/s);
            if (block) {
                return {
                    intro: block[1].trim(),
                    quote: block[2].trim(),
                    attr: (block[3] || 'Blue Chip Signals').replace(/^[—–-]\s*/, '').trim()
                };
            }
            return null;
        }

        function renderQuoteCard(quote, attr, animate) {
            if (!quote) return '';
            const who = attr || 'Blue Chip Signals';
            const animCls = animate !== false ? ' bd-reveal' : '';
            return '<figure class="bd-quote-card' + animCls + '" aria-label="Editorial quote">'
                + '<blockquote class="bd-quote-text">' + formatInline(quote) + '</blockquote>'
                + '<figcaption class="bd-quote-attr">\u2014 ' + esc(who) + '</figcaption>'
                + '</figure>\n';
        }

        function renderTakeawaySection(body) {
            const parsed = parseQuotedPassage(body);
            let html = '<section class="bd-takeaway bd-reveal bd-reveal--stagger" aria-label="Market takeaway">\n'
                + '<div class="bd-takeaway-label bd-reveal-child">Market Takeaway</div>\n';

            if (parsed && parsed.intro) {
                html += formatParagraph(parsed.intro, 'bd-takeaway-intro bd-reveal-child');
            } else if (parsed && parsed.quote) {
                /* quote-only body */
            } else {
                html += renderProse(body, 'bd-takeaway-intro bd-reveal-child');
            }

            const quoteText = parsed ? parsed.quote : '';
            const quoteAttr = parsed ? parsed.attr : '';
            if (quoteText) {
                html += '<div class="bd-reveal-child">' + renderQuoteCard(quoteText, quoteAttr, false) + '</div>';
            } else {
                html += '<div class="bd-reveal-child">' + renderQuoteCard(
                    'The best traders don\u2019t predict. They prepare. We prepare so you can execute.',
                    'Blue Chip Signals',
                    false
                ) + '</div>';
            }
            html += '</section>\n';
            return html;
        }

        function renderProse(text, paraCls) {
            const trimmed = text.trim();
            if (!trimmed) return '';

            const quoted = parseQuotedPassage(trimmed);
            if (quoted && quoted.intro && quoted.quote) {
                let html = formatParagraph(quoted.intro, paraCls || 'bd-reveal');
                html += renderQuoteCard(quoted.quote, quoted.attr);
                return html;
            }

            const blocks = trimmed.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
            if (blocks.length > 1) {
                return blocks.map(b => renderProse(b, paraCls)).join('');
            }

            const sentences = splitSentences(trimmed);
            if (sentences.length < 2) return formatParagraph(trimmed, paraCls || 'bd-reveal');

            const cls = paraCls || 'bd-reveal';
            return groupSentencesIntoParagraphs(sentences).map(p => formatParagraph(p, cls)).join('');
        }

        /* Split text into { header, body } sections at standalone **Header** or ## lines */
        function splitMarkdownSections(text) {
            const lines = String(text || '').split('\n');
            const sections = [];
            let current = { header: null, body: [] };
            for (const line of lines) {
                const trimmed = line.trim();
                const m = trimmed.match(/^\*\*([^*]+)\*\*\s*:?\s*$/) || trimmed.match(/^#{1,3}\s+(.+)$/);
                if (m) {
                    if (current.header || current.body.join('').trim()) sections.push(current);
                    current = { header: m[1].trim(), body: [] };
                } else {
                    current.body.push(line);
                }
            }
            if (current.header || current.body.join('').trim()) sections.push(current);
            return sections
                .map(s => ({ header: s.header, body: s.body.join('\n').trim() }))
                .filter(s => s.header || s.body);
        }

        function peelMarkdownHeader(text) {
            const lines = text.split('\n');
            const headers = [];
            const body = [];
            for (const line of lines) {
                const trimmed = line.trim();
                const mdBold = trimmed.match(/^\*\*([^*]+)\*\*\s*:?\s*$/);
                const mdHash = trimmed.match(/^#{1,3}\s+(.+)$/);
                const mdBoldInline = trimmed.match(/^\*\*([^*]+)\*\*\s*:?\s+(.+)$/);
                if (mdBold) { headers.push(mdBold[1].trim()); continue; }
                if (mdHash) { headers.push(mdHash[1].trim()); continue; }
                if (mdBoldInline) {
                    headers.push(mdBoldInline[1].trim());
                    body.push(mdBoldInline[2]);
                    continue;
                }
                body.push(line);
            }
            return { headers, text: body.join('\n').trim() };
        }

        /* ══════════════════════════════════════════════════════════════════
           BODY PARSER — converts plain-text briefing to structured HTML.
           Called only when body has no HTML tags; staff-authored HTML passes through.
        ══════════════════════════════════════════════════════════════════ */

        function parseBody(raw) {
            const empty = { html: '<p>This briefing has no content yet.</p>', sources: [], meta: {} };
            if (!raw || !raw.trim()) return empty;

            /* Already structured HTML — render directly */
            if (/<(p|h[1-6]|ul|ol|div)\b/i.test(raw)) {
                return { html: raw, sources: [], meta: extractMeta(raw, null) };
            }

            let text = raw.trim();
            text = text.replace(/^BCS\s+Briefing[^]*?20\d{2}\s+/, '');

            let sources = [];
            const srcStart = findCitationsStart(text);
            if (srcStart !== -1) {
                sources = parseSources(text.slice(srcStart));
                text = text.slice(0, srcStart).trim();
            }

            /* Clean markdown sections: standalone **Header** lines split the body */
            const mdSections = splitMarkdownSections(text);
            if (mdSections.length >= 2) {
                let html = '';
                for (const section of mdSections) {
                    if (section.header) {
                        if (isTakeawayHeader(section.header)) {
                            if (section.body) html += renderTakeawaySection(section.body);
                            continue;
                        }
                        if (isArcHeader(section.header)) {
                            if (section.body) html += renderArcBoxSection(section.body);
                            continue;
                        }
                        html += '<h2 class="bd-reveal">' + esc(section.header) + '</h2>\n';
                    }
                    if (section.body) html += renderSegment(section.body);
                }
                return { html, sources, meta: extractMeta(text, sources) };
            }

            const peeled = peelMarkdownHeader(text);
            text = peeled.text;

            const HSPLIT = /([.!?])\s+([A-Z][A-Za-z-]+(?:\s+(?:&|[A-Z][A-Za-z-]+)){1,7})[.:]\s+(?=[A-Z\-])/g;
            const segments = [];
            let lastIdx = 0;
            let pendingHeader = peeled.headers[0] || null;

            const startM = text.match(/^([A-Z][A-Za-z-]+(?:\s+(?:&|[A-Z][A-Za-z-]+)){1,7})[.:]\s+(?=[A-Z])/);
            if (startM && !pendingHeader) {
                pendingHeader = startM[1];
                lastIdx = startM[0].length;
                HSPLIT.lastIndex = lastIdx;
            }

            let m;
            while ((m = HSPLIT.exec(text)) !== null) {
                const endPrev = m.index + 1;
                const prevText = text.slice(lastIdx, endPrev).trim();
                segments.push({ header: pendingHeader, body: prevText });
                pendingHeader = m[2];
                lastIdx = m.index + m[0].length;
            }
            segments.push({ header: pendingHeader, body: text.slice(lastIdx).trim() });

            let html = '';
            for (let i = 0; i < peeled.headers.length && !segments[0]?.header; i++) {
                const h = peeled.headers[i];
                if (isTakeawayHeader(h)) continue;
                if (isArcHeader(h)) continue;
                html += '<h2 class="bd-reveal">' + esc(h) + '</h2>\n';
            }
            for (const { header, body } of segments) {
                if (header) {
                    if (isTakeawayHeader(header)) {
                        if (body) html += renderTakeawaySection(body);
                        continue;
                    }
                    if (isArcHeader(header)) {
                        if (body) html += renderArcBoxSection(body);
                        continue;
                    }
                    html += '<h2 class="bd-reveal">' + esc(header) + '</h2>\n';
                }
                if (body) {
                    let segBody = body;
                    const inlineHdr = segBody.match(/^\*\*([^*]+)\*\*\s*:?\s*/);
                    if (inlineHdr) {
                        if (isTakeawayHeader(inlineHdr[1])) {
                            segBody = segBody.slice(inlineHdr[0].length);
                            if (segBody.trim()) html += renderTakeawaySection(segBody);
                            continue;
                        }
                        if (isArcHeader(inlineHdr[1])) {
                            segBody = segBody.slice(inlineHdr[0].length);
                            if (segBody.trim()) html += renderArcBoxSection(segBody);
                            continue;
                        }
                        html += '<h3 class="bd-reveal">' + esc(inlineHdr[1]) + '</h3>\n';
                        segBody = segBody.slice(inlineHdr[0].length);
                    }
                    const sub = peelMarkdownHeader(segBody);
                    for (const h of sub.headers) {
                        if (isTakeawayHeader(h)) continue;
                        if (isArcHeader(h)) continue;
                        html += '<h3 class="bd-reveal">' + esc(h) + '</h3>\n';
                    }
                    if (sub.text) {
                        if (isTakeawayHeader(sub.headers[sub.headers.length - 1])) {
                            html += renderTakeawaySection(sub.text);
                        } else {
                            html += renderSegment(sub.text);
                        }
                    }
                }
            }

            const meta = extractMeta(text, sources);
            return { html: html || formatParagraph(text), sources, meta };
        }

        /* Count how many " - TICKER: " bias items are in a text block */
        function countBiasItems(text) {
            return (text.match(/ - [A-Z]{2,6}[:-] /g) || []).length;
        }

        function renderSegment(text) {
            if (!text.trim()) return '';

            /* Ticker bias format: " - AAPL: Neutral — ... - AMZN: Bullish — ..." */
            if (countBiasItems(text) >= 2) {
                return renderBiasGrid(text);
            }

            /* Ticker bias as markdown bullets: "- AAPL: Neutral. ..." one per line */
            const biasLines = text.split('\n').filter(l => /^\s*[-*•]\s+[A-Z]{2,6}\s*:/.test(l));
            if (biasLines.length >= 3) {
                const intro = text.split('\n').filter(l => !/^\s*[-*•]\s+/.test(l)).join(' ').trim();
                let html = intro.length > 20 ? formatParagraph(intro) : '';
                html += '<div class="bd-bias-grid bd-reveal bd-reveal--stagger">\n';
                biasLines.forEach(item => {
                    html += biasCardHtml(item.replace(/^\s*[-*•]\s+/, ''));
                });
                html += '</div>\n';
                return html;
            }

            /* Markdown bullet list */
            const mdBullets = text.split('\n').filter(l => /^\s*[-*•]\s+/.test(l));
            if (mdBullets.length >= 2) {
                let html = '';
                const nonBullet = text.split('\n').filter(l => !/^\s*[-*•]\s+/.test(l)).join(' ').trim();
                if (nonBullet.length > 20) html += formatParagraph(nonBullet);
                html += '<ul class="bd-bullets bd-reveal">\n';
                mdBullets.forEach(item => {
                    const clean = item.replace(/^\s*[-*•]\s+/, '').trim();
                    if (clean) html += '<li>' + formatInline(clean) + '</li>\n';
                });
                html += '</ul>\n';
                return html;
            }

            /* Generic bullet list: multiple " - Label: " items */
            const genericBullets = text.split(/ - (?=[A-Z][A-Za-z]+[: ])/);
            if (genericBullets.length >= 3) {
                let html = '';
                const intro = genericBullets[0].trim();
                if (intro.length > 20) html += formatParagraph(intro);
                html += '<ul class="bd-bullets bd-reveal">\n';
                genericBullets.slice(1).forEach(item => {
                    const clean = item.replace(/^-\s+/, '').trim();
                    if (clean) html += '<li>' + formatInline(clean) + '</li>\n';
                });
                html += '</ul>\n';
                return html;
            }

            return renderProse(text);
        }

        function renderBiasGrid(text) {
            /* Split on " - TICKER:" pattern */
            const items = text.split(/ - (?=[A-Z]{2,6}[: ])/).filter(Boolean);
            let html = '';

            /* If the first item is a lead-in sentence, keep it as prose */
            const first = items[0].trim();
            if (!first.match(/^[A-Z]{2,6}[: ]/) && first.length > 20) {
                html += formatParagraph(first);
                items.shift();
            }
            if (!items.length) return html || formatParagraph(text);

            html += '<div class="bd-bias-grid bd-reveal bd-reveal--stagger">\n';
            items.forEach(item => { html += biasCardHtml(item); });
            html += '</div>\n';
            return html;
        }

        function biasCardHtml(item) {
            const colonIdx = item.search(/[: ]/);
            if (colonIdx === -1) {
                return '<div class="bd-bias-card bd-reveal-child"><p class="bd-bias-note">' + formatInline(item) + '</p></div>\n';
            }
            const ticker = item.slice(0, colonIdx).replace(/[-:]$/, '').trim();
            const rest = item.slice(colonIdx + 1).replace(/^\s*/, '');

            const dirM = rest.match(/^((?:Lean\s+)?(?:Bullish|Bearish|Cautious|Constructive)(?:\s+lean)?|Neutral(?:[- ]to[- ](?:Bearish|Bullish))?)/i);
            const direction = dirM ? dirM[1] : '';
            const note = direction ? rest.slice(direction.length).replace(/^[.\s]*[—\-–]?\s*/, '') : rest;
            const dirClass = /bull|constructive/i.test(direction) ? 'bullish'
                : /bear|cautious/i.test(direction) ? 'bearish' : 'neutral';

            return '<div class="bd-bias-card bd-reveal-child">\n'
                + '  <div class="bd-bias-ticker">' + esc(ticker) + '</div>\n'
                + (direction ? '  <div class="bd-bias-dir ' + dirClass + '">' + esc(direction) + '</div>\n' : '')
                + '  <div class="bd-bias-note">' + formatInline(note.trim()) + '</div>\n'
                + '</div>\n';
        }

        function findCitationsStart(text) {
            /* "Sources & Context", "Sources & Context:", "**Sources & Context:**" */
            const headerM = text.match(/(?:^|\n)\s*(?:#+\s*)?(?:\*\*)?Sources?\s*(?:&|and)\s*Context\s*:?\s*(?:\*\*)?\s*:?\s*(?:\n|$)/i);
            if (headerM) return headerM.index;

            /* Publisher (Date) — … — URL lines without bullet prefix */
            const pubLine = text.match(/(?:^|\n)\s*[A-Z][A-Za-z\s./&]+\s*\([A-Za-z]+[\s,]*\d{1,2}[^)]*\)\s*[—–-]/);
            if (pubLine && pubLine.index >= Math.floor(text.length * 0.35)) return pubLine.index;

            /* Inline or list citations: "- Publisher (Mon DD)" in the latter ~45% of text */
            const threshold = Math.floor(text.length * 0.45);
            const re = /(?:^|\n)\s*-\s+[A-Z][A-Za-z\s./&]+\s*\([A-Za-z]+[\s,]*\d{1,2}|\s-\s+[A-Z][A-Za-z\s.]+\s*\([A-Za-z]+ \d{1,2}/g;
            let m;
            let best = -1;
            while ((m = re.exec(text)) !== null) {
                if (m.index >= threshold) {
                    const boundary = text.lastIndexOf('. ', m.index);
                    best = boundary > Math.floor(threshold / 2) ? boundary + 2 : m.index;
                    break;
                }
            }
            return best;
        }

        function inferSourceType(name, supports, url) {
            const blob = (name + ' ' + supports + ' ' + url).toLowerCase();
            if (/price|quote|level|close|open|high|low/.test(blob)) return 'Price Reference';
            if (/ticker|symbol|earnings|guidance|sec filing/.test(blob)) return 'Ticker Reference';
            if (/cpi|fed|macro|gdp|inflation|treasury|yield|jobs/.test(blob)) return 'Macro Context';
            if (/market|index|s&p|nasdaq|dow|vix|futures/.test(blob)) return 'Market Data';
            return '';
        }

        function parseSources(srcBlock) {
            if (!srcBlock || !srcBlock.trim()) return [];
            const sources = [];
            const lines = srcBlock.split('\n').map(l => l.trim()).filter(Boolean);

            for (const line of lines) {
                const bareLine = line.replace(/^\*+|\*+$/g, '').replace(/^#+\s*/, '').replace(/:?\s*\*+$/, '').trim();
                if (/^sources?\s*(?:&|and)\s*context\s*:?\s*$/i.test(bareLine)) continue;

                const fullRe = /^[-•*]?\s*(.+?)\s*\(([^)]+)\)\s*[—–-]\s*(?:supports?\s+)?(.+?)\s*[—–-]\s*(https?:\/\/\S+)/i;
                const medRe = /^[-•*]?\s*(.+?)\s*\(([^)]+)\)\s*[—–-]\s*(https?:\/\/\S+)/i;
                const simpleRe = /^[-•*]?\s*(.+?)\s*[—–-]\s*(https?:\/\/\S+)/i;
                const urlOnly = line.match(/(https?:\/\/\S+)/);

                let name = '', date = '', supports = '', url = '';
                let fm = line.match(fullRe);
                if (fm) {
                    name = fm[1].trim();
                    date = fm[2].trim();
                    supports = fm[3].trim();
                    url = fm[4].trim();
                } else if ((fm = line.match(medRe))) {
                    name = fm[1].trim();
                    date = fm[2].trim();
                    url = fm[3].trim();
                } else if ((fm = line.match(simpleRe))) {
                    name = fm[1].trim();
                    url = fm[2].trim();
                } else if (urlOnly) {
                    url = urlOnly[1];
                    try { name = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { name = 'Source'; }
                } else continue;

                name = name.replace(/^\*+|\*+$/g, '').trim();
                sources.push({
                    name,
                    date,
                    supports,
                    url,
                    type: inferSourceType(name, supports, url)
                });
                if (sources.length >= 20) break;
            }

            if (!sources.length) {
                const urls = [...new Set(srcBlock.match(/https?:\/\/[^\s\n"<>]+/g) || [])].slice(0, 15);
                for (const url of urls) {
                    try {
                        sources.push({
                            name: new URL(url).hostname.replace(/^www\./, ''),
                            date: '',
                            supports: '',
                            url,
                            type: inferSourceType('', '', url)
                        });
                    } catch (_) { /* skip */ }
                }
            }
            return sources;
        }

        /* Compact source links at the article footer — Forbes-style attribution */
        function renderSourcesFooter(sources) {
            if (!sources.length) return '';
            const links = sources.map(src => {
                const when = src.date
                    ? '<span class="bd-src-when">' + esc(src.date) + '</span>' : '';
                return '<li><a href="' + esc(normalizeInlineUrl(src.url)) + '"' + linkAttrs(src.url)
                    + (src.supports ? ' title="' + esc(src.supports) + '"' : '') + '>'
                    + esc(src.name) + when + '</a></li>';
            }).join('');
            return '<div class="bd-src-foot bd-reveal">'
                + '<div class="bd-src-foot-hd">Sources</div>'
                + '<ul class="bd-src-list">' + links + '</ul></div>';
        }

        function extractMeta(bodyText, sources) {
            const meta = { alertCount: 0, marketBias: '', alerts: [] };
            if (!bodyText) return meta;

            const alertSection = bodyText.match(/(?:alerts?|watchlist)\s*(?:mentioned)?[.:]?\s*([\s\S]{0,800})/i);
            if (alertSection) {
                const bullets = alertSection[1].match(/[-•]\s+[^\n]+/g) || [];
                meta.alerts = bullets.map(b => b.replace(/^[-•]\s+/, '').trim()).slice(0, 8);
                meta.alertCount = meta.alerts.length;
            }
            if (!meta.alertCount) {
                const alertMentions = (bodyText.match(/\balert\b/gi) || []).length;
                if (alertMentions) meta.alertCount = alertMentions;
            }

            const biasItems = bodyText.match(/[A-Z]{2,6}\s*[:]\s*(Bullish|Bearish|Neutral)/gi) || [];
            if (biasItems.length) {
                let bull = 0, bear = 0, neut = 0;
                biasItems.forEach(item => {
                    if (/bull/i.test(item)) bull++;
                    else if (/bear/i.test(item)) bear++;
                    else neut++;
                });
                if (bull > bear && bull > neut) meta.marketBias = 'Bullish lean';
                else if (bear > bull && bear > neut) meta.marketBias = 'Bearish lean';
                else if (bull || bear || neut) meta.marketBias = 'Mixed bias';
            }
            return meta;
        }

        function buildIntelBarItems(b, meta) {
            const items = [];
            const editionLabel = EDITION_LABEL[b.edition] || b.edition;
            if (editionLabel) items.push({ label: 'Edition', value: editionLabel, cls: 'gold' });

            const dateStr = fmtDate(b.published_at);
            if (dateStr) items.push({ label: 'Date', value: dateStr });

            if (b.read_minutes) items.push({ label: 'Read', value: b.read_minutes + ' min' });

            const tickers = b.tickers || [];
            if (tickers.length) items.push({ label: 'Tickers', value: tickers.length + ' covered' });

            if (meta.alertCount > 0) items.push({ label: 'Alerts', value: String(meta.alertCount) });

            if (meta.marketBias) {
                const cls = /bull/i.test(meta.marketBias) ? 'bull' : /bear/i.test(meta.marketBias) ? 'bear' : '';
                items.push({ label: 'Bias', value: meta.marketBias, cls });
            }

            const sessionLabel = b.edition === 'morning' ? 'Pre-Market Session'
                : b.edition === 'postmarket' ? 'Post-Close Session' : '';
            if (sessionLabel) items.push({ label: 'Session', value: sessionLabel });

            return items;
        }

        function buildIntelBarHtml(items) {
            if (!items.length) return '';
            return '<div class="bd-intel-bar" role="group" aria-label="Briefing metadata">'
                + items.map((it, i) => {
                    const sep = i > 0 ? '<span class="bd-intel-sep" aria-hidden="true"></span>' : '';
                    const cls = it.cls ? ' bd-intel-val ' + it.cls : ' bd-intel-val';
                    return sep + '<span class="bd-intel-item"><span>' + esc(it.label) + '</span>'
                        + '<span class="' + cls.trim() + '">' + esc(it.value) + '</span></span>';
                }).join('')
                + '</div>';
        }

        /* Single metadata planner — masthead vs intel bar ownership is fixed here */
        function planBriefingChrome(b, meta) {
            const issueChip = b.issue_no
                ? '<span class="bd-edition-pill">Issue ' + esc(b.issue_no) + '</span>' : '';
            const mastheadHtml = '<div class="bd-masthead" role="banner">'
                + '<div class="bd-mast-rules"><span></span><span></span></div>'
                + '<div class="bd-mast-nameplate">The Briefing Desk</div>'
                + (issueChip ? '<div class="bd-mast-dateline">' + issueChip + '</div>' : '')
                + '</div>';
            const intelBarHtml = buildIntelBarHtml(buildIntelBarItems(b, meta));
            return { mastheadHtml, intelBarHtml };
        }

        function fmtPublishedAt(iso) {
            if (!iso) return '';
            try {
                const d = new Date(iso);
                const month = d.toLocaleDateString('en-US', { month: 'short' });
                const day = month + ' ' + ordinal(d.getDate()) + ', ' + d.getFullYear();
                const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
                return 'Published ' + day + ', ' + time + ' ET';
            } catch (_) { return ''; }
        }

        function buildBylineHtml(b) {
            const editionLabel = EDITION_LABEL[b.edition] || b.edition || '';
            return '<div class="bd-byline">'
                + '<div class="bd-byline-avatar" aria-hidden="true"><img src="/assets/images/crest-logo.webp" alt="" loading="lazy"></div>'
                + '<div><div class="bd-byline-who">The BCS Desk'
                + '<span class="bd-byline-role"> &middot; ' + esc(editionLabel) + '</span></div>'
                + '<div class="bd-byline-when">' + esc(fmtPublishedAt(b.published_at)) + '</div>'
                + '</div></div>';
        }

        function buildHeroHtml(b) {
            if (b.hero_image) {
                const credit = b.hero_credit || 'Briefing Desk photo';
                const alt = b.hero_alt || credit;
                return '<figure class="bd-hero"><img src="' + esc(b.hero_image)
                    + '" alt="' + esc(alt) + '" loading="eager"></figure>'
                    + '<div class="bd-hero-caption">' + esc(credit) + '</div>';
            }
            const tk = leadTicker(b);
            return '<figure class="bd-hero">' + heroSvg(b, { height: 400 }) + '</figure>'
                + '<div class="bd-hero-caption">' + esc(tk)
                + ' &middot; Desk artwork, generated per issue</div>';
        }

        function renderMoreDesk(related) {
            if (!related || !related.length) return '';
            const cards = related.map(r => {
                const ed = EDITION_LABEL[r.edition] || r.edition || '';
                const dt = fmtShortDate(r.published_at);
                return '<a class="bd-more-card" href="/briefings/' + encodeURIComponent(r.slug) + '/">'
                    + '<div class="bd-more-art">' + heroSvg(r, { height: 300 }) + '</div>'
                    + '<h3 class="bd-more-title">' + esc(r.title) + '</h3>'
                    + '<div class="bd-more-meta">' + esc([ed, dt].filter(Boolean).join(' · ')) + '</div>'
                    + '</a>';
            }).join('');
            return '<section class="bd-more" aria-label="More from The Briefing Desk">'
                + '<h2 class="bd-more-hd">More From The Desk</h2>'
                + '<div class="bd-more-grid">' + cards + '</div></section>';
        }

        function composeBriefingHtml(b, related = []) {
            const parsed = parseBody(b.body);
            /* A chip promises a card. Older payloads sometimes list a
               ticker the Names section never wrote up (December 17th,
               2026: SPY chip, no SPY card), and nobody invents the
               missing note, so the chip goes instead. Pages with no
               card section at all keep their chips: there the chip is
               the coverage list, not a promise the page breaks. */
            const cardTickers = [...parsed.html.matchAll(/bd-bias-ticker">([^<]+)<\/div>/g)]
                .map(m => m[1].trim().toUpperCase());
            const tickers = cardTickers.length
                ? (b.tickers || []).filter(t => cardTickers.includes(String(t).trim().toUpperCase()))
                : (b.tickers || []);
            const fullMeta = { ...parsed.meta, ...extractMeta(b.body, parsed.sources) };
            const chrome = planBriefingChrome({ ...b, tickers }, fullMeta);

            return '<a class="bd-back" href="/briefings"><i class="fas fa-arrow-left"></i> The Briefing Desk</a>'
                + chrome.mastheadHtml
                + '<article><div class="bd-article-col">'
                + '<h1 class="bd-art-title">' + esc(b.title) + '</h1>'
                + (b.dek ? '<p class="bd-art-dek">' + esc(b.dek) + '</p>' : '')
                + buildBylineHtml(b)
                + buildHeroHtml(b)
                + chrome.intelBarHtml
                + (tickers.length ? '<div class="bd-art-tickers">' + tickers.map(t => tickerChipHtml(t)).join('') + '</div>' : '')
                + '<div class="bd-layout"><div class="bd-main">'
                + '<div class="bd-body">' + parsed.html + '</div>'
                + renderSourcesFooter(parsed.sources)
                + '<div class="bd-disclaimer">'
                + 'The Briefing Desk is educational market commentary from Blue Chip Signals. It is not personalized investment advice and not a recommendation to buy or sell any security or option. Options trading involves substantial risk, including possible total loss. Review our <a href="/disclaimer">Risk Disclaimer</a> and <a href="/terms">Terms</a>.'
                + '</div></div></div>'
                + '</div></article>'
                + renderMoreDesk(related);
        }

        async function fetchRelated(supabase, slug) {
            try {
                const { data } = await supabase
                    .from('editorial_briefings')
                    .select('slug, title, edition, published_at, tickers')
                    .eq('status', 'published')
                    .neq('slug', slug)
                    .order('published_at', { ascending: false })
                    .limit(4);
                return data || [];
            } catch (_) { return []; }
        }

export { EDITION_LABEL, esc, fmtDate, fmtShortDate, formatInline, formatParagraph, splitSentences, groupSentencesIntoParagraphs, isTakeawayHeader, isArcHeader, parseArcRows, renderArcBoxSection, parseQuotedPassage, renderQuoteCard, renderTakeawaySection, renderProse, splitMarkdownSections, peelMarkdownHeader, parseBody, countBiasItems, renderSegment, renderBiasGrid, biasCardHtml, findCitationsStart, inferSourceType, parseSources, renderSourcesFooter, extractMeta, buildIntelBarItems, buildIntelBarHtml, planBriefingChrome, fmtPublishedAt, buildBylineHtml, buildHeroHtml, renderMoreDesk, composeBriefingHtml, fetchRelated, tickerChipHtml };
