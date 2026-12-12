// Closed signal data — fetch real Supabase rows
        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { createHeroPlay, preparePlay } from './index-play.mjs';
        import {
            deriveBucket,
            MEASURED_ASSUMPTIONS,
            normalizeSignals,
            resolveModeledReturn
        } from '/assets/js/bcs-replay.mjs';

        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        /* ---- Utilities ---- */
        function fmtMoney(v) {
            if (v == null || isNaN(v)) return '—';
            return '$' + Number(v).toFixed(2);
        }
        function pnlPct(entry, exit) {
            if (entry == null || exit == null || entry <= 0) return null;
            return ((exit - entry) / entry) * 100;
        }
        function fmtPnl(p) {
            if (p == null) return '—';
            const sign = p >= 0 ? '+' : '';
            return sign + p.toFixed(1) + '%';
        }
        function fmtSignedMoney(v) {
            if (v == null || !Number.isFinite(v)) return '—';
            return (v >= 0 ? '+$' : '−$') + Math.abs(v).toFixed(2);
        }
        function animateStatText(id, target, formatter) {
            const el = document.getElementById(id);
            const value = Number(target);
            if (!el || !Number.isFinite(value)) return;

            const format = typeof formatter === 'function'
                ? formatter
                : v => Math.round(v).toLocaleString();
            const finalText = format(value);

            if (el._numStatFrame) cancelAnimationFrame(el._numStatFrame);
            if (reduceMotion || value === 0) {
                el.textContent = finalText;
                return;
            }

            // On refresh: start from whatever is already displayed, not from 0
            const currentRaw = parseFloat((el.textContent || '').replace(/[^0-9.]/g, ''));
            const startValue = Number.isFinite(currentRaw) ? currentRaw : 0;

            // Nothing changed — skip
            if (Math.abs(startValue - value) < 0.5) {
                el.textContent = finalText;
                return;
            }

            // First render gets the full 2.4s count-up; refreshes get a fast 600ms nudge
            const duration = startValue === 0 ? 2400 : 600;
            const startTime = performance.now();

            function ease(t) {
                return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
            }

            function step(now) {
                const progress = Math.min((now - startTime) / duration, 1);
                const current = startValue + (value - startValue) * ease(progress);
                el.textContent = progress < 1 ? format(current) : finalText;
                if (progress < 1) {
                    el._numStatFrame = requestAnimationFrame(step);
                } else {
                    el._numStatFrame = null;
                }
            }

            el.textContent = format(startValue);
            el._numStatFrame = requestAnimationFrame(step);
        }
        function setStatText(id, text) {
            const el = document.getElementById(id);
            if (!el) return;
            if (el._numStatFrame) cancelAnimationFrame(el._numStatFrame);
            el._numStatFrame = null;
            el.textContent = text;
        }
        function relTime(iso) {
            if (!iso) return null;
            const then = new Date(iso).getTime();
            if (isNaN(then)) return null;
            const diff = Math.max(0, Date.now() - then);
            const s = Math.floor(diff / 1000);
            if (s < 60)    return s + 's ago';
            const m = Math.floor(s / 60);
            if (m < 60)    return m + 'm ago';
            const h = Math.floor(m / 60);
            if (h < 24)    return h + 'h ago';
            const d = Math.floor(h / 24);
            if (d < 7)     return d + 'd ago';
            return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        }
        function escapeHtml(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }
        function fmtVolume(v) {
            if (v == null || isNaN(v)) return '—';
            return Number(v).toLocaleString();
        }
        function fmtMetric(v, decimals = 2) {
            if (v == null || isNaN(v)) return '—';
            return Number(v).toFixed(decimals);
        }
        const ET_CLOCK_FORMATTER = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        });
        const ET_DISPLAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            timeZoneName: 'short'
        });
        function etMinutes(iso) {
            if (!iso) return null;
            const date = new Date(iso);
            if (isNaN(date.getTime())) return null;
            const parts = ET_CLOCK_FORMATTER.formatToParts(date);
            const hour = Number(parts.find(part => part.type === 'hour')?.value);
            const minute = Number(parts.find(part => part.type === 'minute')?.value);
            if (isNaN(hour) || isNaN(minute)) return null;
            return hour * 60 + minute;
        }
        function formatEtTime(iso) {
            if (!iso) return 'After 10:00 AM ET';
            const date = new Date(iso);
            if (isNaN(date.getTime())) return 'After 10:00 AM ET';
            return ET_DISPLAY_FORMATTER.format(date);
        }

        /* Pick the most reliable exit STOCK price for a row.
           These are underlying-asset prices, not option premiums. */
        function chooseExit(row) {
            const entry = Number(row.price);
            const rawExit = row.exit_price ?? row.tp2_price ?? row.tp1_price;
            const exit = rawExit != null ? Number(rawExit) : null;
            // Match the track-record guard: option exit premiums stored in
            // exit_price cannot be used as underlying prices in tape or audit.
            if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(exit)
                || exit < entry * 0.5 || exit > entry * 2) return null;
            return exit;
        }
        /* Best available "closed at" timestamp. */
        function chooseClosedAt(row) {
            return row.closed_at || row.tp2_at || row.tp1_at || row.timestamp || null;
        }

        /* Stock-movement P/L. The entry is the underlying stock price at signal
           time (`price`), the exit is the underlying stock price at trade close
           (`exit_price`). Sign is flipped for puts so a downward stock move
           reads as a positive P/L for the position. */
        function stockPnl(row) {
            const entry = row.price != null ? Number(row.price) : null;
            const exit  = chooseExit(row);
            if (entry == null || exit == null || entry <= 0) return null;
            const isCall = (row.contract_type || 'Call').toLowerCase() === 'call';
            return isCall
                ? ((exit  - entry) / entry) * 100
                : ((entry - exit ) / entry) * 100;
        }

        /* Contract return uses the shared replay's contract-pricing path, never
           the direction-adjusted stock move shown elsewhere on the homepage.
           The dollar figure is the modeled return on one standard 100-share
           options contract at the recorded entry premium. */
        function oneContractOutcome(row) {
            const [trade] = normalizeSignals([row]);
            if (!trade || !(Number(trade.premium) > 0)) return null;
            const result = resolveModeledReturn(trade, deriveBucket(trade), {
                ...MEASURED_ASSUMPTIONS,
                contractPricing: true,
                timeDecay: true
            });
            if (!result || !Number.isFinite(result.return)) return null;
            return {
                percent: result.return * 100,
                dollars: Number(trade.premium) * 100 * result.return
            };
        }

        /* ---- Fetch closed signals only (NEVER open).
               Proof surfaces show live rows or an unavailable state. ---- */
        const CLOSED_ROWS_PER_PAGE = 1000;
        const CLOSED_MAX_PAGES = 25;

        async function fetchClosed() {
            try {
                const sb = await getSupabase();
                const rows = [];
                let total = null;
                for (let page = 0; page < CLOSED_MAX_PAGES; page += 1) {
                    const from = page * CLOSED_ROWS_PER_PAGE;
                    const { data, error, count } = await sb
                        .from('bcs_signals')
                        .select('id, stock, contract_type, signal_title, status, strike, expiration, premium, price, vwap, mfi, volume, tp1_price, tp2_price, tp1_at, tp2_at, exit_price, exit_reason, closed_at, timestamp', { count: 'exact' })
                        .eq('status', 'Closed')
                        .order('closed_at', { ascending: false, nullsFirst: false })
                        .order('id', { ascending: true })
                        .range(from, from + CLOSED_ROWS_PER_PAGE - 1);
                    if (error) throw error;
                    const batch = data || [];
                    rows.push(...batch);
                    if (total == null && typeof count === 'number') total = count;
                    if (!batch.length || (total != null && rows.length >= total)) break;
                }
                if (total != null && rows.length < total) {
                    console.warn('[BCS Home] fetched ' + rows.length + ' of ' + total + ' closed signals');
                }
                return { rows, isLive: true };
            } catch (err) {
                console.warn('[BCS Home] closed signal fetch failed', err);
                return { rows: [], isLive: false };
            }
        }

        /* Marketing stats RPC — single source of truth for the scoreboard.
           Returns a jsonb with total_alerts, profit_factor, win_loss_ratio,
           best_win, best_streak, and the rate/count fields. The RPC's legacy
           per_signal_edge is a stock-move metric; the displayed edge below is
           calculated from the same BS-only contract model as track-record. */
        async function fetchMarketingStats() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb.rpc('bcs_signals_marketing_stats');
                if (error) throw error;
                return data || null;
            } catch (err) {
                console.warn('[BCS Home] marketing stats fetch failed', err);
                return null;
            }
        }

        /* Build the trade-chart line for the clarity card.
           - Y-axis is centered on the midline; entry sits at center, exit lands
             at a vertical offset proportional to the P/L magnitude.
           - Even a tiny ±1% move registers visually because we clamp magnitude
             to a minimum (otherwise sparklines for small wins/losses look flat).
           - The line carries realistic price-action chop (multi-frequency
             sine + deterministic noise), damped near the endpoints so the
             entry and exit dots sit cleanly on the line. */

        /* ---- Render: bottom live tape strip.
               renderTapeStrip ONLY swaps DOM + re-measures. The scroll loop
               (startTapeLoopOnce) starts on first call and then runs forever —
               position is preserved across 90s refresh cycles so the tape
               doesn't visibly snap back to the start each time. ---- */
        function renderTapeStrip(rows) {
            const track = document.getElementById('closedTapeTrack');
            if (!track) return;
            if (!rows.length) {
                track.innerHTML = '<div class="ct-tape-empty">Recent closed signals are unavailable.</div>';
                _tapeHalfWidth = 0;
                return;
            }
            const html = rows.map(r => {
                const pnl = stockPnl(r);
                const dir = (r.contract_type || 'Call').toLowerCase();
                const rel = relTime(chooseClosedAt(r));
                const cls = pnl == null ? '' : pnl >= 0 ? 'win' : 'loss';
                return '<div class="ct-tape-item">'
                    + '<span class="cti-tkr">' + (r.stock || '—') + '</span>'
                    + '<span class="cti-dir ' + dir + '">' + dir.toUpperCase() + '</span>'
                    + '<span class="cti-pnl ' + cls + '">' + fmtPnl(pnl) + '</span>'
                    + (rel ? '<span class="cti-time">· ' + rel + '</span>' : '')
                    + '</div>';
            }).join('');
            /* duplicate for seamless wrap */
            track.innerHTML = html + html;
            measureTapeWidth(track);
            if (!_tapeLoopStarted) {
                _tapeLoopStarted = true;
                startTapeLoopOnce(track);
            }
        }

        /* JS-driven scroll loop for the closed-tape strip.
           - Measures the first set's exact pixel width into _tapeHalfWidth
           - Translates the track one frame at a time using _tapePos
           - When we cross -_tapeHalfWidth we add _tapeHalfWidth back, which
             jumps invisibly because the second set is pixel-identical
           - The rAF loop runs ONCE for the page lifetime; subsequent re-renders
             update DOM and re-measure but never restart the loop. */
        let _tapePos = 0;
        let _tapeHalfWidth = 0;
        let _tapePaused = false;
        let _tapeLoopStarted = false;

        function measureTapeWidth(track) {
            const items = track.querySelectorAll('.ct-tape-item');
            if (items.length < 2) { _tapeHalfWidth = 0; return; }
            const halfCount = items.length / 2;
            let totalPx = 0;
            for (let i = 0; i < halfCount; i++) {
                const item = items[i];
                const style = window.getComputedStyle(item);
                totalPx += item.offsetWidth
                         + parseFloat(style.marginLeft  || 0)
                         + parseFloat(style.marginRight || 0);
            }
            if (!totalPx) return;
            _tapeHalfWidth = totalPx;
            /* Normalize position in case the new width is smaller than the
               accumulated scroll (rare, but possible on resize/content change). */
            if (_tapePos <= -_tapeHalfWidth) {
                _tapePos = _tapePos % _tapeHalfWidth;
            }
        }

        function startTapeLoopOnce(track) {
            track.onmouseenter = () => { _tapePaused = true;  };
            track.onmouseleave = () => { _tapePaused = false; };

            const PX_PER_SEC = 55;
            let lastT = performance.now();

            function step(now) {
                const dt = Math.min(0.05, (now - lastT) / 1000); /* clamp tab-switch jumps */
                lastT = now;
                if (!_tapePaused && _tapeHalfWidth > 0) {
                    _tapePos -= PX_PER_SEC * dt;
                    if (_tapePos <= -_tapeHalfWidth) _tapePos += _tapeHalfWidth;
                    track.style.transform = 'translate3d(' + _tapePos.toFixed(2) + 'px, 0, 0)';
                }
                requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        }

        window.addEventListener('resize', () => {
            clearTimeout(window.__bcsTapeResize);
            window.__bcsTapeResize = setTimeout(() => {
                const track = document.getElementById('closedTapeTrack');
                if (track) measureTapeWidth(track);
            }, 200);
        });

        /* ---- Render: editorial "Numbers" scoreboard.
               The HTML starts at 0 while the RPC is pending. If the RPC failed
               (stats === null) or the database has no resolved signals yet,
               every supporting tile shows '—' so we never publish unbacked
               numbers. ---- */
        function renderStats(stats, rows) {
            const statIds = ['numHero', 'numPF', 'numWlRatio'];
            if (!stats) statIds.forEach(id => setStatText(id, '—'));

            const headline = stats && stats.total_alerts != null
                ? Number(stats.total_alerts)
                : null;
            if (headline != null && Number.isFinite(headline)) {
                animateStatText('numHero', headline, v => Math.round(v).toLocaleString());
            } else {
                setStatText('numHero', '—');
            }

            const get = key =>
                (stats && stats[key] != null && Number.isFinite(Number(stats[key])))
                    ? Number(stats[key])
                    : null;
            const render = (id, key, formatter) => {
                const value = get(key);
                if (value == null) {
                    setStatText(id, '—');
                    return;
                }
                animateStatText(id, value, formatter);
            };

            if (stats) {
                render('numPF',      'profit_factor',   v => v.toFixed(2));
                render('numWlRatio', 'win_loss_ratio',  v => v.toFixed(1) + '×');
            }

            const resolvedRows = (Array.isArray(rows) ? rows : [])
                .filter(row => row.exit_reason != null && String(row.exit_reason).trim() !== '');
            const edgeSummary = aggregateModeledContractEdge(normalizeSignals(resolvedRows));
            if (edgeSummary.edge == null) {
                setStatText('numEdge', '—');
                setStatText('numEdgeScope', 'Contract return · unavailable');
            } else {
                animateStatText('numEdge', edgeSummary.edge * 100,
                    v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%');
                setStatText('numEdgeScope', 'Contract return · '
                    + edgeSummary.modeledCount + ' priced of ' + resolvedRows.length + ' resolved');
            }
        }

        /* ---- Render: closed-signal audit.
               Uses only live closed rows with signal timestamps at/after
               10:00 AM ET. Fallback rows are intentionally not shown here. ---- */
        const auditState = {
            cases: [],
            index: 0,
            revealed: false,
            selected: null,
            hasInteracted: false
        };
        const AUDIT_SESSION_KEY = 'bcs_home_audit_cases_v1';
        const AUDIT_COPY = {
            take: "You chose to act. Here's how the logged trade resolved.",
            wait: "Waiting changes your fill. Here's the logged result.",
            skip: "Skipping is valid. Here's what the setup did."
        };
        function auditEl(id) {
            return document.getElementById(id);
        }
        function setAuditText(id, value) {
            const el = auditEl(id);
            if (el) el.textContent = value;
        }
        function isAuditEligible(row) {
            const minutes = etMinutes(row.timestamp);
            return minutes != null && minutes >= 10 * 60;
        }
        function auditStorage() {
            try {
                return window.sessionStorage || null;
            } catch (err) {
                return null;
            }
        }
        function auditRowKey(row) {
            if (!row) return '';
            if (row.id != null) return 'id:' + String(row.id);
            return [
                'row',
                row.stock,
                row.contract_type,
                row.strike,
                row.expiration,
                row.timestamp,
                row.closed_at
            ].map(value => String(value == null ? '' : value)).join('|');
        }
        function readAuditSessionKeys() {
            const storage = auditStorage();
            if (!storage) return [];
            try {
                const parsed = JSON.parse(storage.getItem(AUDIT_SESSION_KEY) || '[]');
                return Array.isArray(parsed)
                    ? parsed.map(key => String(key)).filter(Boolean)
                    : [];
            } catch (err) {
                storage.removeItem(AUDIT_SESSION_KEY);
                return [];
            }
        }
        function writeAuditSessionKeys(keys) {
            const storage = auditStorage();
            if (!storage) return;
            if (!keys.length) {
                storage.removeItem(AUDIT_SESSION_KEY);
                return;
            }
            storage.setItem(AUDIT_SESSION_KEY, JSON.stringify(keys));
        }
        function shuffledRows(rows) {
            const copy = rows.slice();
            for (let i = copy.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
        }
        function pickSessionAuditCases(rows, excludeRows = [], count = 5) {
            const eligible = rows.filter(isAuditEligible);
            if (!eligible.length) {
                return [];
            }

            const byKey = new Map();
            eligible.forEach(row => {
                const key = auditRowKey(row);
                if (key && !byKey.has(key)) byKey.set(key, row);
            });

            const storedRows = readAuditSessionKeys()
                .map(key => byKey.get(key))
                .filter(Boolean);
            const targetCount = Math.min(count, eligible.length);
            if (storedRows.length >= targetCount) {
                return storedRows.slice(0, targetCount);
            }

            const selected = storedRows.slice();
            const selectedKeys = new Set(selected.map(auditRowKey));
            const excludedKeys = new Set(excludeRows.map(auditRowKey).filter(Boolean));
            const candidates = eligible.filter(row => {
                const key = auditRowKey(row);
                return key && !selectedKeys.has(key) && !excludedKeys.has(key);
            });
            const fallbackCandidates = eligible.filter(row => {
                const key = auditRowKey(row);
                return key && !selectedKeys.has(key) && excludedKeys.has(key);
            });

            [...shuffledRows(candidates), ...shuffledRows(fallbackCandidates)].some(row => {
                selected.push(row);
                selectedKeys.add(auditRowKey(row));
                return selected.length >= targetCount;
            });

            writeAuditSessionKeys(selected.map(auditRowKey));
            return selected;
        }
        function buildSetupText(row) {
            if (row.signal_title) return row.signal_title;
            const dir = (row.contract_type || 'Call').toUpperCase();
            return `${row.stock || 'This ticker'} ${dir} setup logged after 10:00 AM ET. Review the contract, entry, and context before seeing the result.`;
        }
        function renderAuditVisibility(hasCases) {
            const empty = auditEl('auditEmpty');
            const experience = auditEl('auditExperience');
            if (empty) empty.hidden = hasCases;
            if (experience) experience.hidden = !hasCases;
        }
        function renderAuditCase() {
            const row = auditState.cases[auditState.index];
            renderAuditVisibility(Boolean(row));
            if (!row) return;

            const dir = row.contract_type || 'Call';
            const isCall = dir.toLowerCase() === 'call';
            const exit = chooseExit(row);
            const contractOutcome = oneContractOutcome(row);
            const closedAt = chooseClosedAt(row);
            const shell = auditEl('auditExperience');
            const resultEl = auditEl('auditResult');
            const nextBtn = auditEl('auditNextCase');
            const caseLabel = `Case ${auditState.index + 1} of ${auditState.cases.length}`;

            setAuditText('auditCaseCount', caseLabel);
            setAuditText('auditOutcomeCase', caseLabel);
            setAuditText('auditOutcomeTicker', row.stock || '—');
            setAuditText('auditSignalTime', `Signal sent ${formatEtTime(row.timestamp)}`);
            setAuditText('auditTicker', row.stock || '—');
            setAuditText('auditSetupText', buildSetupText(row));
            setAuditText('auditEntry', fmtMoney(row.price));
            setAuditText('auditStrike', row.strike != null ? '$' + Number(row.strike).toFixed(2) : '—');
            setAuditText('auditExpiry', row.expiration || '—');
            setAuditText('auditPremium', fmtMoney(row.premium));
            setAuditText('auditVwap', fmtMoney(row.vwap));
            setAuditText('auditMfi', fmtMetric(row.mfi, 1));
            setAuditText('auditVolume', fmtVolume(row.volume));
            setAuditText('auditExit', fmtMoney(exit));
            setAuditText('auditClosed', closedAt ? formatEtTime(closedAt) : 'Recently closed');
            setAuditText('auditReason', row.exit_reason || 'Trade closed.');
            setAuditText('auditChoiceCopy', auditState.revealed && auditState.selected
                ? AUDIT_COPY[auditState.selected]
                : 'Make your decision first.');

            ['auditDir', 'auditOutcomeDir'].forEach((id) => {
                const dirEl = auditEl(id);
                if (!dirEl) return;
                dirEl.textContent = isCall ? 'CALL' : 'PUT';
                dirEl.classList.toggle('call', isCall);
                dirEl.classList.toggle('put', !isCall);
            });

            if (resultEl) {
                const returnText = fmtPnl(contractOutcome?.percent);
                const amountText = fmtSignedMoney(contractOutcome?.dollars);
                resultEl.innerHTML = '<span class="audit-result-return">' + escapeHtml(returnText) + '</span>'
                    + '<span>contract return</span>'
                    + '<span class="audit-result-amount">' + escapeHtml(amountText) + ' on 1 contract</span>';
                resultEl.classList.toggle('win', auditState.revealed && contractOutcome != null && contractOutcome.percent >= 0);
                resultEl.classList.toggle('loss', auditState.revealed && contractOutcome != null && contractOutcome.percent < 0);
                if (!auditState.revealed) {
                    resultEl.innerHTML = '<span class="audit-result-return">—</span>'
                        + '<span>contract return</span>'
                        + '<span class="audit-result-amount">— on 1 contract</span>';
                    resultEl.classList.remove('win', 'loss');
                }
            }
            const outcome = auditEl('auditOutcome');
            if (outcome) outcome.classList.toggle('is-locked', !auditState.revealed);
            if (shell) shell.classList.toggle('is-revealed', auditState.revealed);

            document.querySelectorAll('[data-audit-choice]').forEach((button) => {
                const isActive = auditState.revealed && button.dataset.auditChoice === auditState.selected;
                button.classList.toggle('active', isActive);
                button.disabled = auditState.revealed;
            });

            if (nextBtn) {
                nextBtn.disabled = !auditState.revealed;
                nextBtn.textContent = !auditState.revealed
                    ? 'Choose first'
                    : (auditState.index === auditState.cases.length - 1 ? 'See Full Track Record' : 'Next Case');
            }
        }
        function renderAuditCases(rows, options = {}) {
            if (options.preserveActive && auditState.hasInteracted) return;
            const excludeRows = Array.isArray(options.excludeRows) ? options.excludeRows : [];
            auditState.cases = pickSessionAuditCases(rows, excludeRows, 5);
            auditState.index = 0;
            auditState.revealed = false;
            auditState.selected = null;
            renderAuditCase();
        }
        function setupAuditEvents() {
            const choices = auditEl('auditChoices');
            const nextBtn = auditEl('auditNextCase');
            if (choices) {
                choices.addEventListener('click', (event) => {
                    const button = event.target.closest('[data-audit-choice]');
                    if (!button || auditState.revealed) return;
                    auditState.selected = button.dataset.auditChoice;
                    auditState.revealed = true;
                    auditState.hasInteracted = true;
                    renderAuditCase();
                });
            }
            if (nextBtn) {
                nextBtn.addEventListener('click', () => {
                    if (!auditState.revealed) return;
                    auditState.hasInteracted = true;
                    if (auditState.index >= auditState.cases.length - 1) {
                        window.location.href = 'track-record';
                        return;
                    }
                    auditState.index += 1;
                    auditState.revealed = false;
                    auditState.selected = null;
                    renderAuditCase();
                });
            }
        }
        setupAuditEvents();

        /* ---- Boot.
               Renders once on load, then re-fetches every 90s so the page stays
               dynamic — as new signals close, the stats / tape / rotator update
               without a hard reload. ---- */
        async function loadAndRender(firstRun) {
            const [result, stats] = await Promise.all([
                fetchClosed(),
                fetchMarketingStats()
            ]);
            const { rows } = result;
            renderTapeStrip(rows.slice(0, 24));
            renderStats(stats, rows);
            renderAuditCases(result.isLive ? rows : [], {
                preserveActive: !firstRun,
            });
        }
        loadAndRender(true);
        setInterval(() => loadAndRender(false), 90 * 1000);

// Risk Simulator — receipt + equity-chart modeled replay of resolved signals
// (getSupabase import shared with the section above)
        import { aggregateModeledContractEdge, runReplay, filterReplayTradesByTicker, filterUsableModeledTrades } from '/assets/js/bcs-replay.mjs?v=20260904-contract-edge';

        const RMIN = 1, RMAX = 100000, RSTEPS = 1000, CUSTOM_CAP = 10000000;
        let _simTrades = [];
        let _exitMode  = 'actual';
        let _timeframe = 'ALL';
        let _ticker    = 'ALL';
        const simEl  = id => document.getElementById(id);
        const money  = n => '$' + Math.round(n).toLocaleString();
        const setText = (sel, t) => simReceipt.querySelectorAll(sel).forEach(e => e.textContent = t);

        /* ---------------- receipt ---------------- */
        const simReceipt = simEl('simReceipt');
        const BARN = 18;
        const asciiBar = r => { const f = Math.max(0, Math.min(BARN, Math.round(r * BARN))); return '█'.repeat(f) + '░'.repeat(BARN - f); };
        function renderReceipt(account, summary) {
            const total   = summary.accepted + summary.blocked;
            const ratio   = total ? summary.accepted / total : 0;
            const target  = {
                end:  summary.endingEquity,
                ret:  summary.totalReturn * 100,
                gain: summary.endingEquity - summary.startingEquity,
            };
            setText('[data-acct]', money(account));
            setText('[data-acc]', summary.accepted + ' / ' + total);
            setText('[data-bar]', asciiBar(ratio));
            setText('[data-pct]', Math.round(ratio * 100) + '%');
            /* Color by sign — losses must not stay green from the static pos class */
            const retEl = simReceipt.querySelector('[data-ret]');
            const gainEl = simReceipt.querySelector('[data-gain]');
            const paintSign = (el, value) => {
                if (!el) return;
                el.classList.toggle('pos', value > 0);
                el.classList.toggle('neg', value < 0);
            };
            paintSign(retEl, target.ret);
            paintSign(gainEl, target.gain);
            setText('[data-hero]', money(target.end));
            setText('[data-ret]', (target.ret > 0 ? '+' : '') + target.ret.toFixed(1) + '%');
            setText('[data-gain]', (target.gain >= 0 ? '+' : '-') + money(Math.abs(target.gain)));
            function metric(id, text, n) {
                const node = simEl(id);
                node.textContent = text;
                node.classList.toggle('long-value', text.length > 9);
                paintSign(node, n);
            }
            metric('simAcctTitle', money(account), 0);
            metric('simEndEq', money(target.end), 0);
            metric('simReturn', retEl.textContent, target.ret);
            metric('simDrawdown', pctLabel(summary.maxDrawdown), summary.maxDrawdown);
        }

        /* ---------------- timeframe + date labels ---------------- */
        const toEpochLocal = v => { const p = Date.parse(String(v || '').trim().replace(' ', 'T')); return Number.isNaN(p) ? 0 : p; };
        const TF_DAYS = { '1W': 7, '1M': 30, '3M': 90, '6M': 180 };
        const MS_DAY = 86400000;

        // Window the resolved trades relative to the latest closed trade (the data
        // anchor), never wall-clock "now".
        function filterTrades() {
            const tickerTrades = filterReplayTradesByTicker(_simTrades, _ticker);
            if (_timeframe === 'ALL' || !tickerTrades.length) return tickerTrades;
            const days = TF_DAYS[_timeframe];
            if (!days) return tickerTrades;
            let anchor = 0;
            for (const t of tickerTrades) { const e = toEpochLocal(t.closed_at) || toEpochLocal(t.entry_at); if (e > anchor) anchor = e; }
            const cutoff = anchor - days * MS_DAY;
            return tickerTrades.filter(t => (toEpochLocal(t.entry_at) || toEpochLocal(t.closed_at)) >= cutoff);
        }

        const fmtMY = ms => new Date(ms).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'America/New_York' });
        const fmtMYShort = ms => fmtMY(ms).slice(0, 3).toUpperCase() + " '" + fmtMY(ms).slice(-2);

        // First entry / last close actually present in the windowed set. Labels are
        // derived from real data, never hardcoded — closing data starts Mar 2026.
        function dataSpan(trades) {
            let minE = Infinity, maxC = -Infinity;
            for (const t of trades) {
                const e = toEpochLocal(t.entry_at), c = toEpochLocal(t.closed_at) || e;
                if (e && e < minE) minE = e;
                if (c && c > maxC) maxC = c;
            }
            return { minE: Number.isFinite(minE) ? minE : null, maxC: Number.isFinite(maxC) ? maxC : null };
        }

        const EXIT_SCENARIO = {
            actual: 'priced resolved signals',
            tp1: 'winners exited at TP1',
            tp2: 'trades held for TP2',
            scaled: 'scaled 50 / 25 / 25',
        };
        const EXIT_FINE = {
            actual: 'BALANCED RISK, RECORDED EXITS.',
            tp1: 'BALANCED RISK, MODELED TP1 EXITS.',
            tp2: 'BALANCED RISK, MODELED TP2 EXITS.',
            scaled: 'BALANCED RISK, MODELED SCALED EXITS.',
        };
        // One point per accepted signal. The x-axis follows entry order, not elapsed time.
        const chartWrap = simEl('simChartWrap'), svgEl = simEl('simChart');
        const grid = simEl('simGrid'), notes = simEl('simNotes'), dot = simEl('simEndDot');
        const clip = simEl('simReveal'), inspect = simEl('simInspect'), tip = simEl('simTip');
        const replayButton = simEl('simReplayBtn'), motion = matchMedia('(prefers-reduced-motion: reduce)');
        const stage = simReceipt.parentElement;
        const fmtEntry = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
        const fmtMonth = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short' });
        const pctLabel = n => (n * 100).toFixed(1) + '%';
        let points = [], frame = 0, series = [], replaySummary, width, height;

        function mark(parent, tag, attrs, label) {
            const el = document.createElementNS(svgEl.namespaceURI, tag);
            for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
            if (label) el.textContent = label;
            parent.append(el);
        }

        function setPoint(el, p) {
            el.setAttribute('cx', p.x);
            el.setAttribute('cy', p.y);
        }

        function drawChart() {
            if (!series.length) return;
            width = chartWrap.clientWidth;
            height = chartWrap.clientHeight;
            svgEl.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
            const small = width < 560;
            const { startingEquity, peakEquity, lowestEquity, maxDrawdown, endingEquity } = replaySummary;
            const last = series.length - 1;
            const left = 5, right = width - (small ? 59 : 82);
            const top = 39, bottom = height - 56;
            const span = peakEquity - lowestEquity;
            const x = i => left + (right - left) * i / (last || 1);
            const y = v => span ? top + (bottom - top) * (peakEquity - v) / span : (top + bottom) / 2;
            points = series.map((p, i) => ({ x: x(i), y: y(p.equity) }));
            const baseline = simEl('simBaseline');
            baseline.setAttribute('x1', left);
            baseline.setAttribute('x2', right);
            baseline.setAttribute('y1', y(startingEquity));
            baseline.setAttribute('y2', y(startingEquity));
            grid.replaceChildren();
            notes.replaceChildren();
            const endY = y(endingEquity);
            const compactMoney = n => Math.abs(n) >= 1e6 ? '$' + +(n / 1e6).toFixed(2) + 'M' :
                Math.abs(n) >= 100000 ? '$' + +(n / 1000).toFixed(1) + 'k' : money(n);
            if (span > 0) {
                const interval = span / (small ? 4.5 : 5);
                const unit = 10 ** Math.floor(Math.log10(interval));
                const step = [1, 2, 2.5, 5, 10].find(k => k * unit >= interval) * unit;
                for (let n = Math.ceil(lowestEquity / step) * step; n <= peakEquity; n += step) {
                    const gy = y(n);
                    if (Math.abs(gy - y(startingEquity)) > 8) {
                        mark(grid, 'line', { x1: left, x2: right, y1: gy, y2: gy });
                    }
                    if (Math.abs(gy - endY) > 19) {
                        mark(grid, 'text', { x: width - 1, y: gy + 4, 'text-anchor': 'end' }, compactMoney(n));
                    }
                }
            }
            // Tick positions use the first included signal each month (or day on short windows).
            const dates = series.slice(1).map(p => new Date(toEpochLocal(p.entry_at)));
            const fmt = dates.length && dates.at(-1) - dates[0] < 80 * MS_DAY ? fmtEntry : fmtMonth;
            const ticks = new Map();
            dates.forEach((date, i) => {
                const label = fmt.format(date);
                if (!ticks.has(label)) ticks.set(label, x(i + 1));
            });
            const gap = fmt === fmtEntry ? 56 : 40;
            let nextX = left;
            const lastTick = [...ticks.values()].at(-1);
            for (const [label, tx] of ticks) {
                if (tx < nextX || (tx !== lastTick && tx > lastTick - gap)) continue;
                mark(grid, 'text', { x: tx, y: height - 6 }, label);
                nextX = tx + gap;
            }
            if (!last) {
                const reason = replaySummary.blocked ? 'No signals fit this account and period.' : 'No priced signals in this period.';
                mark(grid, 'text', { x: width / 2, y: endY - 24, 'text-anchor': 'middle' }, reason);
            }
            simEl('simLine').setAttribute('d', 'M' + points.map(p => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' L'));
            mark(notes, 'text', { x: width - 1, y: endY + 4, 'text-anchor': 'end' }, compactMoney(endingEquity));
            function labelAt(index, label, isLoss) {
                const p = points[index], ty = isLoss ? bottom + 20 : top - 15;
                const tx = Math.max(69, Math.min(right - 60, p.x));
                mark(notes, 'line', { x1: p.x, x2: p.x, y1: p.y, y2: isLoss ? ty - 11 : ty + 5, stroke: isLoss ? '#ad7874' : '#b3a17d', 'stroke-dasharray': '2 2' });
                mark(notes, 'circle', { cx: p.x, cy: p.y, r: 4, class: isLoss ? 'loss' : '' });
                mark(notes, 'text', { x: tx, y: ty, 'text-anchor': 'middle', class: isLoss ? 'loss' : '' }, label);
            }
            if (span) labelAt(series.findIndex(p => p.equity === peakEquity), 'Peak ' + money(peakEquity), false);
            if (maxDrawdown < 0) labelAt(series.findIndex(p => p.drawdown === maxDrawdown), pctLabel(maxDrawdown) + ' drawdown', true);
            inspect.max = last;
            inspect.disabled = !last;
            replayButton.disabled = !last;
            finalState();
            inspectPoint(last, document.activeElement === inspect);
        }

        function finalState() {
            cancelAnimationFrame(frame);
            frame = 0;
            clip.setAttribute('width', '100%');
            notes.style.opacity = 1;
            if (points.length) setPoint(dot, points.at(-1));
            dot.style.opacity = 1;
            stage.style.clipPath = '';
            replayButton.removeAttribute('aria-busy');
        }

        // Reveal existing points, never interpolate a balance. Print the total at the last point.
        function replay() {
            if (points.length < 2 || motion.matches) return;
            finalState();
            hideInspection();
            const started = performance.now();
            const duration = Math.min(3000, 1200 + points.length * 6);
            const totalRow = simReceipt.querySelector('.r-total');
            const cut = totalRow.offsetTop / simReceipt.offsetHeight;
            const header = (simReceipt.querySelector('.r-meta').offsetTop - 8) / simReceipt.offsetHeight;
            notes.style.opacity = 0;
            replayButton.setAttribute('aria-busy', 'true');
            function step(now) {
                const t = Math.max(0, (now - started) / duration);
                const i = Math.floor(Math.min(t, 1) * (points.length - 1));
                const p = points[i];
                clip.setAttribute('width', p.x);
                setPoint(dot, p);
                const printed = t < 1 ? header + (cut - header) * t : cut + (1 - cut) * (t - 1) * duration / 380;
                stage.style.clipPath = 'inset(0 0 ' + Math.max(0, (1 - printed) * 100) + '% 0)';
                if (t >= 1) notes.style.opacity = 1;
                if (printed < 1) frame = requestAnimationFrame(step);
                else finalState();
            }
            step(started);
        }
        replayButton.addEventListener('click', replay);
        motion.addEventListener('change', () => { if (motion.matches && frame) finalState(); });

        function hideInspection() {
            tip.style.opacity = simEl('simCross').style.opacity = simEl('simHoverDot').style.opacity = 0;
        }
        function inspectPoint(i, show = true) {
            const point = points[i], sample = series[i];
            if (!point) return;
            const label = i ? fmtEntry.format(toEpochLocal(sample.entry_at)) + ' · Signal ' + i : 'Starting balance';
            const value = money(sample.equity) + ' · ' + pctLabel(sample.drawdown) + ' drawdown';
            inspect.value = i;
            inspect.setAttribute('aria-valuetext', label + ', ' + value);
            if (!show) return hideInspection();
            if (frame) finalState();
            const cross = simEl('simCross');
            cross.setAttribute('x1', point.x);
            cross.setAttribute('x2', point.x);
            cross.setAttribute('y1', 32);
            cross.setAttribute('y2', height - 45);
            setPoint(simEl('simHoverDot'), point);
            simEl('simTipEq').textContent = value;
            simEl('simTipI').textContent = label;
            tip.style.left = Math.max(0, Math.min(point.x - tip.offsetWidth / 2, width - tip.offsetWidth)) + 'px';
            tip.style.top = (point.y < 86 ? point.y + 14 : point.y - tip.offsetHeight - 14) + 'px';
            tip.style.opacity = cross.style.opacity = simEl('simHoverDot').style.opacity = 1;
        }
        // The transparent native range supports arrow keys, touch and assistive technology.
        function inspectPointer(e) {
            if (points.length < 2 || (frame && e.type === 'pointermove') || (e.pointerType === 'touch' && e.type === 'pointermove' && !e.buttons)) return;
            const fraction = (e.clientX - chartWrap.getBoundingClientRect().left - points[0].x) / (points.at(-1).x - points[0].x);
            inspectPoint(Math.round(Math.min(1, Math.max(0, fraction)) * +inspect.max));
        }
        inspect.addEventListener('input', () => inspectPoint(+inspect.value));
        inspect.addEventListener('focus', () => inspectPoint(+inspect.value));
        inspect.addEventListener('blur', hideInspection);
        chartWrap.addEventListener('pointerdown', inspectPointer);
        chartWrap.addEventListener('pointermove', inspectPointer);
        document.addEventListener('pointerdown', e => { if (!chartWrap.contains(e.target)) hideInspection(); });
        chartWrap.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hideInspection(); });
        chartWrap.addEventListener('pointercancel', hideInspection);
        new ResizeObserver(() => {
            if (width !== chartWrap.clientWidth || height !== chartWrap.clientHeight) drawChart();
        }).observe(chartWrap);

        /* ---------------- account size ---------------- */
        const range = simEl('simRange'), sfill = simEl('simSliderFill'), shandle = simEl('simSliderHandle'), sval = simEl('simSliderVal');
        const sliderEl = range.closest('.sim-slider');
        const cChip = simEl('simCustomChip'), cInput = simEl('simCustomInput'),
              cGo = simEl('simCustomGo'), cCancel = simEl('simCustomCancel'),
              cPill = simEl('simCustomPill'), cPillVal = simEl('simCustomPillVal'), cReset = simEl('simCustomReset');
        let _customAccount = null;

        // Linear $1..$100k across RSTEPS handle positions, snapped to a clean
        // increment so the readout always reads like money (never $43,217).
        function niceRound(d) { const s = d < 500 ? 10 : d < 5000 ? 100 : d < 25000 ? 250 : 1000; return Math.max(RMIN, Math.round(d / s) * s); }
        function posToDollars(pos) { return niceRound(RMIN + (pos / RSTEPS) * (RMAX - RMIN)); }

        function paintSlider() {
            const pos = +range.value, pct = pos / RSTEPS * 100;
            sfill.style.width = pct + '%'; shandle.style.left = pct + '%';
            sliderEl.classList.toggle('is-max', pos >= RSTEPS && _customAccount == null);
            const acct = _customAccount != null ? _customAccount : posToDollars(pos);
            sval.textContent = money(acct);
            range.setAttribute('aria-valuetext', money(acct));
        }

        /* custom escape hatch: type any amount above the $100k ceiling */
        function openCustom() {
            sliderEl.classList.add('is-editing');
            cInput.value = _customAccount != null ? _customAccount.toLocaleString() : '';
            requestAnimationFrame(() => cInput.focus());
        }
        function closeCustom() { sliderEl.classList.remove('is-editing'); }
        function commitCustom() {
            const n = parseInt(String(cInput.value).replace(/[^0-9]/g, ''), 10);
            if (!n || n < RMIN) { closeCustom(); return; }
            _customAccount = Math.min(CUSTOM_CAP, n);
            range.value = RSTEPS;
            cPillVal.textContent = money(_customAccount);
            sliderEl.classList.remove('is-editing', 'is-max');
            sliderEl.classList.add('is-custom');
            paintSlider(); recomputeSim();
        }
        function resetCustom() {
            _customAccount = null;
            sliderEl.classList.remove('is-custom', 'is-editing');
            paintSlider(); recomputeSim();
        }

        /* ---------------- recompute ---------------- */
        function selectedAccount() { return _customAccount != null ? _customAccount : posToDollars(+range.value); }

        let initialReplay = null;
        function recomputeSim(animate = false) {
            if (!_simTrades.length) return;
            initialReplay?.disconnect();
            const account = selectedAccount();
            const trades = filterTrades();
            const span = dataSpan(trades);
            const period = span.minE && span.maxC ? [fmtMY(span.minE), fmtMY(span.maxC)] : [];
            simEl('simPeriod').textContent = [...new Set(period)].join(' – ');
            setText('[data-range]', period.length ? [...new Set([fmtMYShort(span.minE), fmtMYShort(span.maxC)])].join(' – ') : '—');
            setText('[data-exitline]', EXIT_FINE[_exitMode]);
            setText('[data-ticker]', _ticker === 'ALL' ? 'ALL ' + (simEl('simTickerSeg').options.length - 1) : _ticker + ' ONLY');
            const result = runReplay(trades, {
                ...MEASURED_ASSUMPTIONS,
                startingAccount: account,
                exitMode: _exitMode,
                contractPricing: true,
                timeDecay: true,
            });
            series = result.equitySeries;
            replaySummary = result.summary;
            const count = replaySummary.accepted;
            simEl('simAxCount').textContent = count + (count === 1 ? ' signal' : ' signals');
            chartWrap.setAttribute('aria-label', 'Modeled equity · ' + EXIT_SCENARIO[_exitMode]);
            renderReceipt(account, replaySummary);
            drawChart();
            if (animate && count && !motion.matches) {
                initialReplay = new IntersectionObserver(([entry]) => {
                    if (entry.intersectionRatio < 0.35) return;
                    initialReplay.disconnect();
                    replay();
                }, {threshold: 0.35});
                initialReplay.observe(chartWrap);
            }
        }

        let _simDebounce = null;
        function recomputeSimDebounced() {
            clearTimeout(_simDebounce);
            _simDebounce = setTimeout(() => recomputeSim(), 140);
        }

        function bindSeg(segId, apply) {
            const seg = simEl(segId);
            apply(seg.value);
            seg.addEventListener('change', () => {
                apply(seg.value);
                recomputeSim();
            });
        }

        function setupSimulator() {
            paintSlider();
            range.addEventListener('input', () => {
                if (_customAccount != null) { _customAccount = null; sliderEl.classList.remove('is-custom'); }
                paintSlider(); recomputeSimDebounced();
            });
            range.addEventListener('pointerdown', () => sliderEl.classList.add('is-dragging'));
            range.addEventListener('keydown', () => sliderEl.classList.add('is-dragging'));
            window.addEventListener('pointerup', () => sliderEl.classList.remove('is-dragging'));
            range.addEventListener('blur', () => sliderEl.classList.remove('is-dragging'));
            cChip.addEventListener('click', openCustom);
            cPill.addEventListener('click', openCustom);
            cReset.addEventListener('click', e => { e.stopPropagation(); resetCustom(); });
            cGo.addEventListener('click', commitCustom);
            cCancel.addEventListener('click', closeCustom);
            cInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitCustom(); } else if (e.key === 'Escape') { closeCustom(); } });
            cInput.addEventListener('input', () => { const d = cInput.value.replace(/[^0-9]/g, ''); cInput.value = d ? (+d).toLocaleString() : ''; });
            bindSeg('simTfSeg', v => { _timeframe = v; });
            bindSeg('simExitSeg', v => { _exitMode = v; });
            bindSeg('simTickerSeg', v => { _ticker = v; });
        }

        // Page the resolved history in stable order so new tickers cannot fall
        // beyond the public API's row limit as the archive grows.
        async function fetchSimData() {
            try {
                const sb = await getSupabase();
                const rows = [];
                while (true) {
                    const { data, error, count } = await sb
                        .from('bcs_signals')
                        .select('stock, contract_type, strike, expiration, premium, price, vwap, tp1_price, tp2_price, exit_price, exit_reason, closed_at, timestamp, tp1_at, tp2_at', { count: 'exact' })
                        .eq('status', 'Closed')
                        .not('exit_reason', 'is', null)
                        .neq('exit_reason', '')
                        .order('timestamp', { ascending: true })
                        .order('id', { ascending: true })
                        .range(rows.length, rows.length + CLOSED_ROWS_PER_PAGE - 1);
                    if (error) throw error;
                    rows.push(...data);
                    if (rows.length >= count) return rows;
                    if (!data.length) throw new Error('Incomplete replay history');
                }
            } catch (err) {
                console.error('[BCS Sim] resolved signal fetch failed', err);
                return [];
            }
        }

        /* Load the resolved-signal dataset and recompute. Re-runs on an
           interval so a newly closed trade joins the model without a reload. */
        async function loadSimData(firstRun) {
            const rows = await fetchSimData();
            if (!rows.length) {
                if (!_simTrades.length) simEl('simAxCount').textContent = 'Replay unavailable';
                return;
            }
            _simTrades = filterUsableModeledTrades(normalizeSignals(rows));
            // The selector and receipt describe the full eligible universe,
            // even when the chosen window has no accepted trades for a symbol.
            const tickers = [...new Set(_simTrades.map(t => String(t.ticker || '').trim().toUpperCase()).filter(Boolean))].sort();
            const select = simEl('simTickerSeg');
            if (tickers.join(',') !== Array.from(select.options).slice(1).map(o => o.value).join(',')) {
                select.replaceChildren(new Option('All tickers', 'ALL'), ...tickers.map(t => new Option(t, t)));
                if (!tickers.includes(_ticker)) _ticker = 'ALL';
                select.value = _ticker;
            }
            recomputeSim(firstRun);
        }

        setupSimulator();
        loadSimData(true);
        setInterval(() => loadSimData(false), 90 * 1000);

        /* ============================================================
           HERO: THE LATEST TP3 CLOSE
           The clarity hero tells the life of one real signal. Keep it on
           the most recent complete TP3 close instead of a trade frozen at
           build time, so a new TP3 takes the slot on its own.

           Requires ordered recorded times and positive prices for all four
           stages. Featured TP3 closes keep the existing homepage use case;
           the linked full track record includes losses.

           The static markup ships a real signal as the fallback, so the
           card is never empty, never shifts, and never lies if this fetch
           fails: it is labelled with its own date either way.
           ============================================================ */
        (function () {
            const card = document.getElementById('anatomyAlertCard');
            if (!card) return;
            const play = createHeroPlay(card, advanceSignal);
            /* The shipped real signal has its exact logged timestamps. It can
               still show its event timeline if the live roster is unavailable. */
            play.start(JSON.parse(card.querySelector('.ac-play').dataset.recordedPlay));

            /* Signal times are Eastern. Formatting in the viewer's zone would
               show a London reader 3:30 PM for a 10:30 AM alert. */
            const ET = 'America/New_York';
            const fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: ET, hour: 'numeric', minute: '2-digit' });
            const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: ET, day: 'numeric', month: 'short' });
            const fmtFull = new Intl.DateTimeFormat('en-GB', { timeZone: ET, day: 'numeric', month: 'short', year: 'numeric' });

            function money(n) {
                const v = Number(n);
                if (!isFinite(v)) return '';
                return '$' + v.toLocaleString('en-US', {
                    minimumFractionDigits: v % 1 === 0 ? 0 : 2,
                    maximumFractionDigits: 2
                });
            }

            /* expiration is a date-only string. new Date('2026-07-24') parses
               as UTC midnight, which renders as 23 Jul in Eastern — so read
               the parts directly rather than round-tripping through a Date. */
            const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            function fmtExpiry(s) {
                const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
                if (!m) return String(s || '');
                return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
            }

            /* A stage on a later day than the entry needs its date, or a
               multi-day trade reads as though it closed within the hour. */
            function stamp(iso, entryIso) {
                const d = new Date(iso);
                if (isNaN(d)) return '';
                const e = new Date(entryIso);
                const sameDay = !isNaN(e) && fmtDay.format(d) === fmtDay.format(e);
                return sameDay ? fmtClock.format(d) : fmtDay.format(d) + ', ' + fmtClock.format(d);
            }

            /* textContent throughout: these values come from the database and
               are never interpolated as markup. */
            function setLine(stage, when, prefix, price) {
                const line = card.querySelector('.ac-line[data-stage="' + stage + '"]');
                if (!line) return;
                line.querySelector('.acl-time').textContent = when;
                const text = line.querySelector('.acl-text');
                text.textContent = prefix;
                if (price != null && price !== '') {
                    const b = document.createElement('b');
                    b.textContent = money(price);
                    text.appendChild(b);
                }
            }
            function setCell(index, value) {
                const cell = card.querySelectorAll('.ac-cell')[index];
                if (cell) cell.querySelector('.v').textContent = value;
            }
            function cellV(index) {
                const cell = card.querySelectorAll('.ac-cell')[index];
                return cell ? cell.querySelector('.v') : null;
            }

            /* Direction colour and the four log lines with Eastern times. */
            function applyMeta(row, isPut) {
                const entry = row.timestamp;
                const dir = card.querySelector('.ac-dir');
                dir.classList.toggle('put', isPut);
                dir.classList.toggle('call', !isPut);

                setLine(1, stamp(entry, entry), 'Signal sent to the channel');
                setLine(2, stamp(row.tp1_at, entry), 'TP1 reached at ', row.tp1_price);
                setLine(3, stamp(row.tp2_at, entry), 'TP2 reached at ', row.tp2_price);
                setLine(4, stamp(row.closed_at, entry), 'Closed on TP3 Final Target at ', row.exit_price);
            }

            /* Keep the current trade's fields together when the chart resets. */
            function faceTargets(row, isPut) {
                const bits = [];
                if (row.vwap != null) bits.push('VWAP ' + money(row.vwap));
                if (row.mfi != null) bits.push('MFI ' + Number(row.mfi).toFixed(2));
                if (row.volume != null) bits.push('Volume ' + Number(row.volume).toLocaleString('en-US'));
                return [
                    [card.querySelector('.ac-ticker'), row.stock],
                    [card.querySelector('.ac-dir'), isPut ? 'PUT' : 'CALL'],
                    [cellV(0), money(row.price)],
                    [cellV(1), money(row.strike) + (isPut ? ' P' : ' C')],
                    [cellV(2), money(row.premium)],
                    [cellV(3), fmtExpiry(row.expiration)],
                    [card.querySelector('.ac-context'), bits.join(' · ')],
                    [card.querySelector('.alert-verified'), 'Real signal · ' + fmtFull.format(new Date(row.timestamp))]
                ];
            }

            function render(row) {
                const isPut = String(row.contract_type || '').toLowerCase() === 'put';
                applyMeta(row, isPut);
                faceTargets(row, isPut).forEach(function (job) {
                    if (job[0]) job[0].textContent = job[1];
                });
                play.start(row);
            }

            /* ---- roster: the five most recent complete TP3 closes ---- */
            let heroRows = [];
            let heroIdx = 0;
            let heroHydrated = false;

            async function loadTp3Roster() {
                try {
                    const sb = await getSupabase();
                    const { data, error } = await sb
                        .from('bcs_signals')
                        .select('id, stock, contract_type, price, premium, strike, expiration, timestamp, vwap, mfi, volume, tp1_at, tp1_price, tp2_at, tp2_price, closed_at, exit_price')
                        .eq('status', 'Closed')
                        .eq('exit_reason', 'TP3 Final Target')
                        .not('tp1_at', 'is', null)
                        .not('tp2_at', 'is', null)
                        .not('closed_at', 'is', null)
                        .order('closed_at', { ascending: false })
                        .limit(5);
                    if (error) throw error;
                    if (!data || !data.length) return;
                    const completeRows = data.filter(row => {
                        try { preparePlay(row, []); return true; } catch { return false; }
                    });
                    if (!completeRows.length) return;
                    /* Keep whatever is on screen in place across a refresh; a
                       brand-new TP3 enters the roster and appears on the next
                       transition rather than replacing the current card mid-read. */
                    const shownId = heroRows.length ? heroRows[heroIdx].id : null;
                    const shownRow = heroRows[heroIdx];
                    heroRows = completeRows;
                    /* Finish an evicted row before advancing. Never replace the
                       roster underneath a chart that is still playing it. */
                    if (shownRow && !heroRows.some(r => r.id === shownId)) heroRows.push(shownRow);
                    const keep = shownId ? heroRows.findIndex(function (r) { return r.id === shownId; }) : -1;
                    heroIdx = keep !== -1 ? keep : 0;
                    if (!heroHydrated) {
                        heroHydrated = true;
                        /* First paint goes straight to the latest close with no
                           animation: the fallback markup is already correct. */
                        render(heroRows[0]);
                    }
                } catch (err) {
                    /* Leave the shipped fallback in place. It is a real signal
                       carrying its own date, so a failed fetch shows an older
                       trade, never a wrong or empty one. */
                    console.error('[BCS Hero] TP3 roster fetch failed', err);
                }
            }

            /* One clock owns the chart, milestones and next-trade transition. */
            function advanceSignal() {
                if (!heroRows.length) return;
                heroIdx = (heroIdx + 1) % heroRows.length;
                render(heroRows[heroIdx]);
            }

            loadTp3Roster();
            /* Same cadence as the simulator: a TP3 that closes while the page
               is open joins the roster without a reload. */
            setInterval(loadTp3Roster, 90 * 1000);
        })();
