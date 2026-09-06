// Closed signal data — fetch real Supabase rows
        import { getSupabase } from '/src/lib/supabase-browser.js';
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
            if (row.exit_price != null) return Number(row.exit_price);
            if (row.tp2_price  != null) return Number(row.tp2_price);
            if (row.tp1_price  != null) return Number(row.tp1_price);
            return null;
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
                const cls = pnl != null && pnl >= 0 ? 'win' : 'loss';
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
        import { aggregateModeledContractEdge, runReplay, normalizeSignals, filterReplayTradesByTicker, filterUsableModeledTrades, MEASURED_ASSUMPTIONS } from '/assets/js/bcs-replay.mjs?v=20260904-contract-edge';

        const RMIN = 1, RMAX = 100000, RSTEPS = 1000, CUSTOM_CAP = 10000000;
        let _simTrades = [];
        let _simReady  = false;
        let _exitMode  = 'actual';
        let _timeframe = 'ALL';
        let _ticker    = 'ALL';
        let _lastAccount = 10000;

        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const isTouchSim = matchMedia('(hover: none) and (pointer: coarse)').matches;
        const simEl  = id => document.getElementById(id);
        const money  = n => '$' + Math.round(n).toLocaleString();
        const setText = (sel, t) => simReceipt.querySelectorAll(sel).forEach(e => e.textContent = t);

        /* ---------------- receipt ---------------- */
        const simReceipt = simEl('simReceipt');
        const BARN = 18;
        const asciiBar = r => { const f = Math.max(0, Math.min(BARN, Math.round(r * BARN))); return '█'.repeat(f) + '░'.repeat(BARN - f); };
        let _recRaf = null;
        function tween(dur, f) {
            if (_recRaf) { cancelAnimationFrame(_recRaf); _recRaf = null; }
            if (reduce) { f(1); return; }
            const t0 = performance.now();
            (function s(n) {
                let p = Math.min(1, (n - t0) / dur); p = 1 - Math.pow(1 - p, 5);
                f(p);
                if (p < 1) { _recRaf = requestAnimationFrame(s); } else { _recRaf = null; }
            })(t0);
        }
        let _recCur = { end: 0, ret: 0, gain: 0 };

        // Under 820px the controls and the curve are printed inside the receipt.
        const simCompactMQ = window.matchMedia('(max-width: 820px)');

        function replayReceiptFx() {
            // Compact layout: the slider and dials live inside the receipt, so
            // re-running the print slide on every account change would yank the
            // control the user is dragging. Numbers still count up; the paper
            // just stops re-feeding.
            if (reduce || simCompactMQ.matches) return;
            simReceipt.style.animation = 'none';
            void simReceipt.offsetHeight;
            simReceipt.style.animation = '';
            simReceipt.style.willChange = 'transform';
            const stamp = simReceipt.querySelector('.r-stamp');
            if (stamp) {
                stamp.style.animation = 'none';
                void stamp.offsetHeight;
                stamp.style.animation = '';
            }
            clearTimeout(simReceipt._wcT);
            simReceipt._wcT = setTimeout(() => { simReceipt.style.willChange = ''; }, 1200);
        }

        function renderReceipt(account, summary) {
            const total   = summary.accepted + summary.blocked;
            const ratio   = total ? summary.accepted / total : 0;
            const target  = {
                end:  summary.endingEquity,
                ret:  summary.totalReturn * 100,
                gain: summary.endingEquity - summary.startingEquity,
            };
            const from = { ..._recCur };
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
                if (value === 0) {
                    el.classList.remove('pos', 'neg');
                }
            };
            paintSign(retEl, target.ret);
            paintSign(gainEl, target.gain);
            tween(560, p => {
                const L = (a, b) => a + (b - a) * p;
                const gain = L(from.gain, target.gain);
                const ret  = L(from.ret,  target.ret);
                setText('[data-hero]', money(L(from.end, target.end)));
                setText('[data-ret]',  (ret >= 0 ? '+' : '') + ret.toFixed(1) + '%');
                setText('[data-gain]', (gain >= 0 ? '+' : '-') + '$' + Math.abs(Math.round(gain)).toLocaleString());
            });
            _recCur = target;
        }

        /* ---------------- chart ---------------- */
        // W/H track the chart box in CSS pixels and the SVG viewBox is kept in
        // sync, so preserveAspectRatio="none" maps 1:1 — circles stay round and
        // text stays crisp at every screen size (no mobile distortion).
        let W = 640, H = 300, _measW = 0, _measH = 0, _chartLocked = false;
        let padT = 34, padB = 28, padR = 14;
        // Left gutter. Y-axis labels sit on the RIGHT, so on desktop the 42px on
        // the left is breathing room; on a phone it just crowds the curve into a
        // narrow strip. Shrunk to 10 at the mobile breakpoint (matches the CSS
        // chart-svg-wrap breakout) so the line starts flush with the receipt edge.
        let padL = 42;
        // 820px, matching where placeChart() moves the chart into the receipt —
        // the printed geometry has to apply wherever the printed chart is.
        const mobileChart = () => simCompactMQ.matches;
        /* Phone: the curve runs nearly edge to edge on the left and stops short on
           the right, leaving a clear gutter for the y-axis labels instead of
           printing them over the line. Less headroom too, so the curve sits high
           in its box rather than floating below the dials. */
        function applyPads() {
            const m = mobileChart();
            padL = m ? 2 : 42;
            padR = m ? 46 : 14;
            padT = m ? 8 : 34;
            // The printed chart has no axis row under it, so the bottom reserve
            // is dead space between the curve and the slider.
            padB = m ? 4 : 28;
        }
        const plotW = () => Math.max(1, W - padL - padR);
        const plotH = () => Math.max(1, H - padT - padB);
        const chartWrap = simEl('simChartWrap');
        const svgEl = simEl('simChart');
        const lineEl = simEl('simLine'), gridEl = simEl('simGrid'),
              baseEl = simEl('simBaseline'), baseTag = simEl('simBaseTag');
        const head = simEl('simHead'), endDot = simEl('simEndDot'), endPulse = simEl('simEndPulse');
        const crossEl = simEl('simCross'), hoverDot = simEl('simHoverDot'), tip = simEl('simTip'),
              tipEq = simEl('simTipEq'), tipI = simEl('simTipI');

        let EQ = [], PTS = [], N = 0, yAt = v => v, DUR = 2100, raf = null;

        // Match the SVG coordinate space to the rendered box so scaling is 1:1.
        // clientWidth/Height are integer layout pixels; a 2px hysteresis stops
        // iOS Safari from flip-flopping the viewBox on subpixel drift.
        function measure({ force = false } = {}) {
            if (isTouchSim && _chartLocked && !force) return false;
            applyPads();
            const w = Math.max(220, chartWrap.clientWidth);
            const h = Math.max(150, chartWrap.clientHeight);
            if (!force && Math.abs(w - _measW) < 2 && Math.abs(h - _measH) < 2) return false;
            W = w; H = h; _measW = w; _measH = h;
            if (isTouchSim) _chartLocked = true;
            svgEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
            crossEl.setAttribute('y1', padT); crossEl.setAttribute('y2', H - padB);
            return true;
        }

        function syncChartPaint(account, { remeasure = true } = {}) {
            if (remeasure) measure();
            if (EQ.length) geometry(account);
        }

        /* ---------------- timeframe + date labels ---------------- */
        const toEpochLocal = v => { const p = Date.parse(String(v || '').trim().replace(' ', 'T')); return Number.isNaN(p) ? 0 : p; };
        const TF_DAYS = { '1W': 7, '1M': 30, '3M': 90, '6M': 180 };
        const MS_DAY = 86400000;

        // Window the resolved trades relative to the latest closed trade (the data
        // anchor), never wall-clock "now" — the record runs Mar–Jun 2026.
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

        const fmtMY = ms => new Date(ms).toLocaleString('en-US', { month: 'short', year: 'numeric' });
        const fmtMYShort = ms => { const d = new Date(ms); return d.toLocaleString('en-US', { month: 'short' }).toUpperCase() + " '" + String(d.getFullYear()).slice(-2); };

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
            actual: 'BALANCED RISK, ACTUAL EXITS.',
            tp1: 'BALANCED RISK, MODELED TP1 EXITS.',
            tp2: 'BALANCED RISK, MODELED TP2 EXITS.',
            scaled: 'BALANCED RISK, MODELED SCALED EXITS.',
        };
        let _rangeStartLabel = '';

        function buildEquity(account, result) {
            // REAL per-signal equity from the replay. Prepend the starting account
            // so the curve begins on the baseline if the series omits index 0.
            const pts = result.equitySeries.map(p => p.equity);
            if (!pts.length || Math.abs(pts[0] - account) > 0.5) pts.unshift(account);
            return pts;
        }

        function xAt(i) { return padL + (N > 1 ? (i / (N - 1)) * plotW() : 0); }

        function geometry(account) {
            applyPads();
            crossEl.setAttribute('y1', padT); crossEl.setAttribute('y2', H - padB);
            N = EQ.length;
            let mn = Math.min(...EQ), mx = Math.max(...EQ);
            const span = mx - mn || account * 0.02 || 1;
            const pad = span * 0.1;
            mn -= pad;
            mx += pad;
            const ph = plotH();
            yAt = v => padT + (1 - (v - mn) / (mx - mn)) * ph;
            PTS = EQ.map((v, i) => ({ x: xAt(i), y: yAt(v) }));
            const d = smooth(PTS);
            const rightX = W - padR;
            lineEl.setAttribute('d', d);
            // baseline + grid + y labels
            const by = yAt(account); baseEl.setAttribute('y1', by); baseEl.setAttribute('y2', by);
            baseEl.setAttribute('x1', padL); baseEl.setAttribute('x2', rightX);
            baseTag.setAttribute('x', padL + 3); baseTag.setAttribute('y', by - 4);
            gridEl.innerHTML = '';
            for (let g = 1; g <= 3; g++) {
                const gy = padT + (g / 4) * ph;
                const val = mn + (1 - (gy - padT) / ph) * (mx - mn);
                // Labels sit past the end of the plot on a phone (padR carves the
                // gutter), flush to the SVG edge, so they never sit over the curve.
                const labelX = mobileChart() ? W - 2 : rightX - 2;
                const labelY = mobileChart() ? gy + 3 : gy - 3;
                gridEl.innerHTML += '<line class="grid-line" x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + rightX + '" y2="' + gy.toFixed(1) + '"/>'
                    + '<text class="y-label" x="' + labelX + '" y="' + labelY.toFixed(1) + '" text-anchor="end">' + money(val) + '</text>';
            }
            simEl('simAcctTitle').textContent = money(account);
            simEl('simAxStart').textContent = 'Start ' + money(account) + (_rangeStartLabel ? ' · ' + _rangeStartLabel : '');
            simEl('simAxCount').textContent = Math.max(0, N - 1) + ' signals';
            const last = PTS[N - 1]; [endDot, endPulse].forEach(c => { c.setAttribute('cx', last.x); c.setAttribute('cy', last.y); });
        }

        function smooth(pts) {
            let d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
            for (let i = 0; i < pts.length - 1; i++) {
                const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2, t = 0.11;
                d += ' C ' + (p1.x + (p2.x - p0.x) * t).toFixed(1) + ' ' + (p1.y + (p2.y - p0.y) * t).toFixed(1) + ' '
                    + (p2.x - (p3.x - p1.x) * t).toFixed(1) + ' ' + (p2.y - (p3.y - p1.y) * t).toFixed(1) + ' '
                    + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
            }
            return d;
        }

        function finalState() {
            if (raf) { cancelAnimationFrame(raf); raf = null; }
            lineEl.style.transition = 'none'; lineEl.style.strokeDasharray = 'none'; lineEl.style.strokeDashoffset = '0';
            head.style.opacity = 0; endDot.style.opacity = 1;
            simEl('simEndEq').textContent = money(EQ[N - 1]); simEl('simEndLabel').textContent = 'Ending Equity'; simEl('simEndLabel').classList.remove('live');
        }

        function replay() {
            if (raf) { cancelAnimationFrame(raf); raf = null; }
            if (reduce) { finalState(); return; }
            let len = 0; try { len = lineEl.getTotalLength(); } catch (e) {}
            if (!len) { finalState(); return; }
            lineEl.style.transition = 'none';
            lineEl.style.strokeDasharray = len; lineEl.style.strokeDashoffset = len;
            endDot.style.opacity = 0; head.style.opacity = 1;
            simEl('simEndLabel').textContent = 'Replaying'; simEl('simEndLabel').classList.add('live');
            const t0 = performance.now();
            (function step(now) {
                try {
                    let p = Math.min(1, (now - t0) / DUR); const e = 1 - Math.pow(1 - p, 3);
                    lineEl.style.strokeDashoffset = len * (1 - e);
                    const tip2 = lineEl.getPointAtLength(len * e);
                    head.setAttribute('transform', 'translate(' + tip2.x.toFixed(1) + ',' + tip2.y.toFixed(1) + ')'); head.style.opacity = 1;
                    const k = e * (N - 1), i0 = Math.floor(k), fr = k - i0, eqP = EQ[i0] + ((EQ[Math.min(i0 + 1, N - 1)] - EQ[i0]) * fr);
                    simEl('simEndEq').textContent = money(eqP);
                    if (p < 1) { raf = requestAnimationFrame(step); } else { finalState(); }
                } catch (err) { finalState(); }
            })(t0);
        }

        chartWrap.addEventListener('pointermove', e => {
            // Touch scroll on mobile fires pointermove; skip it — hover is mouse-only.
            if (!PTS.length || e.pointerType === 'touch') return;
            const r = chartWrap.getBoundingClientRect();
            const plotLeft = padL / W * r.width;
            const plotWidth = plotW() / W * r.width;
            let i = Math.round((e.clientX - r.left - plotLeft) / plotWidth * (N - 1));
            i = Math.max(0, Math.min(N - 1, i));
            const p = PTS[i];
            crossEl.setAttribute('x1', p.x); crossEl.setAttribute('x2', p.x); crossEl.style.opacity = 1;
            hoverDot.setAttribute('cx', p.x); hoverDot.setAttribute('cy', p.y); hoverDot.style.opacity = 1;
            tip.style.opacity = 1;
            const tipX = Math.max(plotLeft + 4, Math.min(p.x / W * r.width, r.width - 4));
            tip.style.left = tipX + 'px';
            tip.style.top = Math.max((padT / H) * r.height + 2, (p.y / H) * r.height) + 'px';
            tip.style.transform = tipX < plotLeft + 70 ? 'translate(0,-135%)'
                : tipX > r.width - 70 ? 'translate(-100%,-135%)' : 'translate(-50%,-135%)';
            tipEq.textContent = money(EQ[i]);
            tipI.textContent = i === 0 ? 'Starting balance' : 'After signal ' + i + ' of ' + (N - 1);
        });
        chartWrap.addEventListener('pointerleave', () => { crossEl.style.opacity = 0; hoverDot.style.opacity = 0; tip.style.opacity = 0; });
        simEl('simReplayBtn').addEventListener('click', replay);

        /* ---------------- slider ---------------- */
        const range = simEl('simRange'), sfill = simEl('simSliderFill'), shandle = simEl('simSliderHandle'), sval = simEl('simSliderVal');
        const sliderEl = range.closest('.sim-slider');
        const cChip = simEl('simCustomChip'), cInput = simEl('simCustomInput'),
              cGo = simEl('simCustomGo'), cCancel = simEl('simCustomCancel'),
              cPill = simEl('simCustomPill'), cPillVal = simEl('simCustomPillVal'), cReset = simEl('simCustomReset');
        let _customAccount = null;

        // Linear $1..$100k across RSTEPS handle positions, snapped to a clean
        // increment so the readout always reads like money (never $43,217).
        // Account size is a pure multiplier on the modeled replay — the engine
        // math is untouched, so any value (slider or custom) stays modeled.
        function niceRound(d) { const s = d < 500 ? 10 : d < 5000 ? 100 : d < 25000 ? 250 : 1000; return Math.max(RMIN, Math.round(d / s) * s); }
        function posToDollars(pos) { return niceRound(RMIN + (pos / RSTEPS) * (RMAX - RMIN)); }

        function paintSlider() {
            const pos = +range.value, pct = pos / RSTEPS * 100;
            sfill.style.width = pct + '%'; shandle.style.left = pct + '%'; sval.style.left = pct + '%';
            // nudge the readout inward at the extremes so a long value never clips the card edge
            sval.style.transform = pct > 88 ? 'translateX(-90%)' : pct < 12 ? 'translateX(-10%)' : 'translateX(-50%)';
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
            paintSlider(); recomputeSim(true);
        }
        function resetCustom() {
            _customAccount = null;
            sliderEl.classList.remove('is-custom', 'is-editing');
            paintSlider(); recomputeSim(true);
        }

        /* ---------------- recompute ---------------- */
        function selectedAccount() { return _customAccount != null ? _customAccount : posToDollars(+range.value); }

        function recomputeSim(animate) {
            if (!_simReady) return;
            const account = selectedAccount();
            _lastAccount = account;
            const trades = filterTrades();

            // Date labels + scenario copy are derived from the windowed data set.
            const span = dataSpan(trades);
            _rangeStartLabel = span.minE ? fmtMY(span.minE) : '';
            const rangeEl = simReceipt.querySelector('[data-range]');
            if (rangeEl) rangeEl.textContent = (span.minE && span.maxC) ? (fmtMYShort(span.minE) + ' – ' + fmtMYShort(span.maxC)) : '—';
            const exitLine = simReceipt.querySelector('[data-exitline]');
            if (exitLine) exitLine.textContent = EXIT_FINE[_exitMode] || EXIT_FINE.actual;
            setText('[data-ticker]', _ticker === 'ALL' ? 'ALL 6' : _ticker + ' ONLY');
            const tickerScope = _ticker === 'ALL' ? 'all tickers' : _ticker + ' only';
            simEl('simScenario').textContent = ' · ' + tickerScope + ' · ' + (EXIT_SCENARIO[_exitMode] || EXIT_SCENARIO.actual);

            if (!trades.length) {
                // Window with no resolved trades: flat line at the account, honest counts.
                renderReceipt(account, runReplay([], { startingAccount: account, exitMode: _exitMode, contractPricing: true, timeDecay: true }).summary);
                EQ = [account, account];
                syncChartPaint(account);
                finalState();
                simEl('simAxCount').textContent = '0 signals';
                simEl('simEndEq').textContent = money(account);
                return;
            }
            // exitMode='actual' = the locked workbook behavior; the other models
            // are the hypothetical exit strategies the toggles select.
            const result = runReplay(trades, {
                ...MEASURED_ASSUMPTIONS,
                startingAccount: account,
                exitMode: _exitMode,
                contractPricing: true,
                timeDecay: true,
            });
            renderReceipt(account, result.summary);
            EQ = buildEquity(account, result);
            syncChartPaint(account);
            if (animate && !reduce) {
                replayReceiptFx();
                requestAnimationFrame(() => requestAnimationFrame(replay));
            } else {
                finalState();
            }
        }

        let _simDebounce = null;
        function recomputeSimDebounced() {
            clearTimeout(_simDebounce);
            _simDebounce = setTimeout(() => recomputeSim(true), 140);
        }

        function bindSeg(segId, apply) {
            const seg = simEl(segId);
            if (!seg) return;
            // Mobile renders each select as a dial: a circle showing the current
            // value with the native select transparent on top. Keep the face and
            // the "changed from default" ring in sync with the real control.
            const dial = document.querySelector('.sim-dial-val[data-for="' + segId + '"]');
            const wrap = seg.closest('.sim-select-wrap');
            const dflt = (seg.querySelector('option[selected]') || seg.options[0] || {}).value;
            const paintDial = () => {
                if (dial) dial.textContent = seg.value.toUpperCase();
                if (wrap) wrap.classList.toggle('is-set', seg.value !== dflt);
            };
            paintDial();
            apply(seg.value);
            seg.addEventListener('change', () => {
                paintDial();
                apply(seg.value);
                recomputeSim(true);
            });
        }

        /* On a phone the whole simulator — control deck, curve, replay row — is
           printed inside the receipt rather than stacked above it. These are live
           nodes (the SVG animates, the inputs hold state), so they are MOVED, not
           duplicated: same elements, same styling, different parent. Fully
           reversible when the viewport crosses back over 820px. */
        const receiptChartSlot = simEl('simReceiptChartSlot');
        const chartPanel = chartWrap && chartWrap.closest('.chart-panel');
        // Order inside the slot: controls, curve, replay row.
        const simParts = [
            chartPanel && chartPanel.querySelector('.chart-head'),
            chartWrap,
            chartPanel && chartPanel.querySelector('.axis-row')
        ].filter(Boolean);
        // Remember each node's original slot in the panel so the move is undoable.
        const simPartHomes = simParts.map(el => ({ el, parent: el.parentElement, next: el.nextElementSibling }));

        function placeChart() {
            if (!receiptChartSlot || !simParts.length) return;
            const wantReceipt = simCompactMQ.matches;
            if (wantReceipt === (simParts[0].parentElement === receiptChartSlot)) return;
            if (wantReceipt) {
                for (const el of simParts) receiptChartSlot.appendChild(el);
            } else {
                // Restore back-to-front: each node's original next sibling is only a
                // child of the panel again once the node after it has been put back.
                // Forward order makes insertBefore throw on a detached reference.
                for (let i = simPartHomes.length - 1; i >= 0; i--) {
                    const { el, parent, next } = simPartHomes[i];
                    parent.insertBefore(el, next && next.parentElement === parent ? next : null);
                }
            }
            if (chartPanel) chartPanel.classList.toggle('is-emptied', wantReceipt);
            // New parent means a new box: drop the touch measurement lock and repaint.
            _chartLocked = false;
            if (measure({ force: true }) && N) { geometry(_lastAccount); finalState(); }
        }

        function setupSimulator() {
            _simReady = true;
            placeChart();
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

            // Desktop: re-measure on window resize. Touch: lock chart dims after first
            // paint and only unlock on orientationchange — visualViewport resize on iOS
            // fired continuously and geometry() + viewBox writes restarted the loop.
            let _rsz = null;
            const onResize = () => {
                clearTimeout(_rsz);
                _rsz = setTimeout(() => {
                    placeChart();
                    if (!N) return;
                    if (measure()) { geometry(_lastAccount); finalState(); }
                }, 200);
            };
            // Crossing the breakpoint moves the chart between the panel and the
            // receipt even when no resize event follows (e.g. desktop devtools).
            const onChartMQ = () => { _chartLocked = false; placeChart(); };
            if (simCompactMQ.addEventListener) simCompactMQ.addEventListener('change', onChartMQ);
            else if (simCompactMQ.addListener) simCompactMQ.addListener(onChartMQ);
            if (isTouchSim) {
                window.addEventListener('orientationchange', () => { _chartLocked = false; onResize(); }, { passive: true });
            } else {
                window.addEventListener('resize', onResize, { passive: true });
            }
        }

        /* Fetch ONLY resolved signals: status=Closed AND exit_reason is not null/empty.
           No limit — the replay needs the full history in chronological order. */
        async function fetchSimData() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb
                    .from('bcs_signals')
                    .select('stock, contract_type, strike, expiration, premium, price, vwap, tp1_price, tp2_price, exit_price, exit_reason, closed_at, timestamp, tp1_at, tp2_at')
                    .eq('status', 'Closed')
                    .not('exit_reason', 'is', null)
                    .neq('exit_reason', '')
                    .order('timestamp', { ascending: true });
                if (error) throw error;
                return data || [];
            } catch (err) {
                console.error('[BCS Sim] resolved signal fetch failed', err);
                return [];
            }
        }

        /* Load the resolved-signal dataset and recompute. Re-runs on an
           interval so a newly closed trade joins the model without a reload. */
        async function loadSimData(firstRun) {
            const rows = await fetchSimData();
            if (!rows.length && _simTrades.length) return; // keep prior data on a transient empty fetch
            _simTrades = filterUsableModeledTrades(normalizeSignals(rows));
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

           Requires tp1_at, tp2_at and closed_at: the card structurally has
           four stages, and a row missing a target time cannot fill them.
           2 of 59 TP3 rows lack those timestamps. That is a completeness
           requirement, not curation — every TP3 row is a winner, so
           skipping an incomplete one hides nothing about outcomes.

           The static markup ships a real signal as the fallback, so the
           card is never empty, never shifts, and never lies if this fetch
           fails: it is labelled with its own date either way.
           ============================================================ */
        (function () {
            const card = document.getElementById('anatomyAlertCard');
            if (!card) return;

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

            /* Everything that is not a flip surface: the pill's colour class
               and the four hidden log lines with their Eastern timestamps. */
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

            /* The visible faces in the order they flip: ticker first, then the
               direction pill, then field by field down the card, badge last. */
            function faceTargets(row, isPut) {
                const bits = [];
                if (row.vwap != null) bits.push('VWAP ' + money(row.vwap));
                if (row.mfi != null) bits.push('MFI ' + Number(row.mfi));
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
            }

            /* ---- split-flap ----
               Each character becomes a tile that somersaults on its midline
               while stand-in characters tick past (digits for digits, letters
               for letters), left positions settling first. When a field's last
               tile lands, the field unwraps back to plain text so the resting
               layout is exactly what a static render produces. */
            const FLIP_TICK_MS = 90;
            const DIGITS = '0123456789';
            const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
            function standIn(ch) {
                if (DIGITS.indexOf(ch) !== -1) return DIGITS[Math.floor(Math.random() * DIGITS.length)];
                if (LETTERS.indexOf(ch.toUpperCase()) !== -1) return LETTERS[Math.floor(Math.random() * LETTERS.length)];
                return ch;
            }
            function flipTextTo(el, next) {
                if (!el || el.textContent === next) return;
                const cur = el.textContent;
                const len = Math.max(cur.length, next.length);
                el.textContent = '';
                let live = 0;
                for (let i = 0; i < len; i++) {
                    (function (i) {
                        const span = document.createElement('span');
                        span.className = 'sf-char sf-spin';
                        span.textContent = cur[i] || ' ';
                        el.appendChild(span);
                        live += 1;
                        const target = next[i] || ' ';
                        let ticks = 2 + Math.min(i, 5) + Math.floor(Math.random() * 2);
                        const iv = setInterval(function () {
                            ticks -= 1;
                            if (ticks <= 0) {
                                clearInterval(iv);
                                span.classList.remove('sf-spin');
                                span.textContent = target;
                                live -= 1;
                                if (!live) el.textContent = next;
                                return;
                            }
                            span.textContent = standIn(target === ' ' ? (cur[i] || 'A') : target);
                        }, FLIP_TICK_MS);
                    })(i);
                }
            }
            function flipRender(row) {
                const isPut = String(row.contract_type || '').toLowerCase() === 'put';
                applyMeta(row, isPut);
                faceTargets(row, isPut).forEach(function (job, i) {
                    setTimeout(function () { flipTextTo(job[0], job[1]); }, i * 160);
                });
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
                    /* Keep whatever is on screen in place across a refresh; a
                       brand-new TP3 enters the roster and appears on the next
                       flip rather than yanking the current card mid-read. */
                    const shownId = heroRows.length ? heroRows[heroIdx].id : null;
                    heroRows = data;
                    const keep = shownId ? heroRows.findIndex(function (r) { return r.id === shownId; }) : -1;
                    heroIdx = keep !== -1 ? keep : 0;
                    if (!heroHydrated) {
                        heroHydrated = true;
                        /* First paint goes straight to the latest close with no
                           flip: the fallback markup is already correct, and the
                           cold first view should not open on a shuffle. */
                        render(heroRows[0]);
                    }
                } catch (err) {
                    /* Leave the shipped fallback in place. It is a real signal
                       carrying its own date, so a failed fetch shows an older
                       trade, never a wrong or empty one. */
                    console.error('[BCS Hero] TP3 roster fetch failed', err);
                }
            }

            /* The stage tour dispatches this when the close stage has finished
               and the cycle restarts. That is the moment the board flips to the
               next of the five. */
            card.addEventListener('bcs:signal-wrap', function () {
                if (heroRows.length < 2) return;
                heroIdx = (heroIdx + 1) % heroRows.length;
                flipRender(heroRows[heroIdx]);
            });

            loadTp3Roster();
            /* Same cadence as the simulator: a TP3 that closes while the page
               is open joins the roster without a reload. */
            setInterval(loadTp3Roster, 90 * 1000);
        })();
