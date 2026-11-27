// Live Ticker Bar
    import { FINNHUB_API } from '/assets/js/config.js';
    (function () {
        const TICKERS     = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'GOOGL', 'MSFT', 'AVGO', 'BRK.B', 'CRM', 'SPCX'];

        async function fetchQuotes() {
            const results = await Promise.all(
                TICKERS.map(sym =>
                    fetch('https://finnhub.io/api/v1/quote?symbol=' + sym + '&token=' + FINNHUB_API)
                        .then(function (r) { return r.json(); })
                        .then(function (d) { return { sym: sym, price: d.c, change: d.dp }; })
                        .catch(function ()  { return { sym: sym, price: null, change: null }; })
                )
            );
            return results;
        }

        function updateChannelQuotes(quotes) {
            quotes.forEach(function (q) {
                var row = document.querySelector('.stock-row[data-ticker="' + q.sym + '"]');
                if (!row) return;
                var dir   = (q.change == null || q.change >= 0) ? 'up' : 'down';
                var sign  = (q.change != null && q.change >= 0) ? '+' : '';
                var price = q.price  != null ? '$' + q.price.toFixed(2)         : '—';
                var chg   = q.change != null ? sign + q.change.toFixed(2) + '%' : '—';

                row.querySelectorAll('[data-quote]').forEach(function (quoteEl) {
                    quoteEl.classList.remove('loading');
                    var pEl = quoteEl.querySelector('.sc-price');
                    var cEl = quoteEl.querySelector('.sc-change');
                    if (pEl) pEl.textContent = price;
                    if (cEl) { cEl.textContent = chg; cEl.className = 'sc-change ' + dir; }
                });
                /* Mirror into the expanded detail "Day Change" stat */
                /* Card View reparents the selected ticker's detail panel into the
                 * shared slot. SPY is selected before the first quote arrives, so
                 * searching only inside its original row left Day Change blank. */
                var detailScope = row;
                if (row.classList.contains('sc2-selected')) {
                    detailScope = document.querySelector('.sc2-detail-slot') || row;
                }
                var dayChg = detailScope.querySelector('[data-daychg]');
                if (dayChg) { dayChg.textContent = chg; dayChg.className = 'sc-stat-val ' + (dir === 'up' ? 'pos' : 'neg'); }
                var dayPrice = detailScope.querySelector('[data-dayprice]');
                if (dayPrice) dayPrice.textContent = price;
            });
        }

        async function refresh() {
            var quotes = await fetchQuotes();
            updateChannelQuotes(quotes);
            if (typeof window.sc2OnQuotesUpdate === 'function') window.sc2OnQuotesUpdate(quotes);

            /* Additive broadcast. sc2OnQuotesUpdate is a single-owner hook (claimed by
             * signal-channels.js), so anything else that wants these quotes listens for
             * the event instead of taking the hook. Latest values also parked on
             * window.bcsLiveQuotes for listeners that mount after a tick has fired. */
            window.bcsLiveQuotes = quotes.reduce(function (map, q) {
                if (q.price != null) map[q.sym] = q.price;
                return map;
            }, {});
            document.dispatchEvent(new CustomEvent('bcs:quotes', { detail: window.bcsLiveQuotes }));
        }

        document.addEventListener('DOMContentLoaded', function () {
            refresh();
            setInterval(refresh, 60000);
        });
    })();

// Member dashboard auth/state
        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
        import { unwrapMemberPayload } from '/src/lib/member-state-unwrap.js';
        import { isEntitlementBlocked, isStaffUser } from '/assets/js/supabase-member-access.js';
        import { redirectToInactiveAccount, redirectToLogin, performSupabaseLogout } from '/assets/js/supabase-auth-check.js';

        let supabase = null;
        let sessionToken = '';
        let memberState = null;

        async function ensureSession() {
            if (!supabase) supabase = await getSupabase();
            const { data, error } = await supabase.auth.getSession();
            if (error || !data?.session) {
                redirectToLogin('login.html');
                return null;
            }
            sessionToken = data.session.access_token;
            return data.session;
        }

        async function invokeMember(action, payload = {}) {
            await ensureSession();
            if (!sessionToken) return null;
            const { data, error } = await supabase.functions.invoke('member-onboarding', {
                headers: { Authorization: `Bearer ${sessionToken}` },
                body: { action, ...payload }
            });
            if (error) {
                const detail = await parseFunctionsHttpError(error);
                console.error('member-onboarding invoke error:', error, detail);
                throw new Error(detail || 'Unable to load membership state.');
            }
            return unwrapMemberPayload(data);
        }


        function initBcsSignals(options) {
            const run = function () {
                if (window.BCSSignals) {
                    window.BCSSignals.init(options);
                }
            };
            if (typeof window.bcsWhenLazyWidgetReady === 'function') {
                window.bcsWhenLazyWidgetReady('signal-stack', run);
            } else {
                run();
            }
        }

        function updateDashboard(state) {
            try {
                const p = String(state?.plan || '').toLowerCase();
                if (p) sessionStorage.setItem('bcs_nav_plan', p);
            } catch (_) { /* ignore */ }
            const profile = state.profile || {};
            const plan = state.plan || '';
            const firstName = profile.firstName || 'there';
            const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || firstName;

            const welcomeName = document.getElementById('welcomeName');
            if (welcomeName) welcomeName.textContent = firstName;

            let planLabel = 'Membership review needed';

            const chMap = typeof window.__bcsSignalsChannelMap !== 'undefined' ? window.__bcsSignalsChannelMap : null;
            if (plan === 'bundle') {
                planLabel = 'Full Bundle';
                initBcsSignals({ supabase, tickerFilter: null, channelEnabled: chMap });
            } else if (plan === 'single') {
                const ticker = (state.allowedTicker || '').toUpperCase();
                if (state.pendingTickerSelection || !ticker) {
                    planLabel = 'Single Channel · Pending selection';
                    initBcsSignals({ supabase, tickerFilter: '__NO_ACCESS__', channelEnabled: chMap });
                } else {
                    planLabel = `Single Channel · ${ticker}`;
                    initBcsSignals({ supabase, tickerFilter: ticker, channelEnabled: chMap });
                    applyPlanRestrictions(ticker, state);
                }
            } else {
                initBcsSignals({ supabase, tickerFilter: '__NO_ACCESS__', channelEnabled: chMap });
            }

            try { sessionStorage.setItem('bcs_nav_plan_label', planLabel); } catch (_) {}
            let avatarUrl = String(profile.avatarUrl || '').trim();
            let avatarPosY = Number(profile.avatarPosY);
            if (!Number.isFinite(avatarPosY)) avatarPosY = 35;
            avatarPosY = Math.max(0, Math.min(100, Math.round(avatarPosY)));
            if (!avatarUrl) {
                try { avatarUrl = String(sessionStorage.getItem('bcs_nav_avatar') || '').trim(); } catch (_) {}
            }
            try {
                const storedPos = sessionStorage.getItem('bcs_nav_avatar_pos_y');
                if (storedPos != null && storedPos !== '') {
                    const n = Number(storedPos);
                    if (Number.isFinite(n)) avatarPosY = Math.max(0, Math.min(100, Math.round(n)));
                }
            } catch (_) {}
            if (avatarUrl) {
                try {
                    sessionStorage.setItem('bcs_nav_avatar', avatarUrl);
                    sessionStorage.setItem('bcs_nav_avatar_pos_y', String(avatarPosY));
                } catch (_) {}
            }
            if (typeof window.BCSUpdateMemberMenu === 'function') {
                window.BCSUpdateMemberMenu({
                    name: fullName,
                    plan: planLabel,
                    avatarUrl: avatarUrl,
                    avatarPosY: avatarPosY
                });
            }

            /* qstatStatus and qstatSince are now owned by backend-signals.js (signal counts)
               and paintHeroMeta (market countdown) respectively — no writes here */

            renderTelegramConnect(state);
            renderPortfolioStats([], []);
        }

        /* Pull telegramConnect out of whatever shape invoke returns (the member
           unwrap helper only normalizes member-state objects). */
        function extractTelegramConnect(res) {
            let cur = res;
            for (let i = 0; i < 6 && cur && typeof cur === 'object'; i += 1) {
                if (cur.telegramConnect) return cur.telegramConnect;
                cur = cur.data;
            }
            return null;
        }

        async function renderTelegramConnect(state = {}) {
            const row = document.getElementById('tgConnectRow');
            if (!row) return;

            if (state.accessRevoked) {
                row.classList.add('is-visible');
                row.style.display = '';
                row.innerHTML = '<span class="tg-status-chip tg-revoked"><img class="bcs-icon" src="/assets/icons/alert.svg" width="24" height="24" alt="" aria-hidden="true"> Access revoked — <a href="mailto:support@bluechipsignals.online" style="color:inherit;text-decoration:underline;font-weight:700;">contact support</a></span>';
                return;
            }

            if (state.pendingTickerSelection || !state.plan) {
                row.classList.remove('is-visible');
                row.style.display = 'none';
                return;
            }

            try {
                const info = extractTelegramConnect(await invokeMember('get_telegram_link'));
                if (!info) {
                    row.classList.remove('is-visible');
                    row.style.display = 'none';
                    return;
                }

                if (info.linked) {
                    if (typeof window.sc2SetTelegramUser === 'function') {
                        window.sc2SetTelegramUser(info.username);
                    }
                    row.classList.remove('is-visible');
                    row.style.display = 'none';
                    row.innerHTML = '';
                    return;
                }

                if (!info.deepLink) {
                    row.classList.remove('is-visible');
                    row.style.display = 'none';
                    return;
                }
                row.classList.add('is-visible');
                row.style.display = '';
                row.innerHTML = '<div class="tg-connect-bar"><span class="tg-connect-bar-text"><i class="fab fa-telegram"></i>Connect Telegram to receive signals and manage your channel access.</span>'
                    + '<a class="tg-connect-btn" href="' + info.deepLink + '" target="_blank" rel="noopener"><i class="fab fa-telegram"></i> Connect</a></div>';
            } catch (_) {
                row.classList.remove('is-visible');
                row.style.display = 'none';
            }
        }

        function applyPlanRestrictions(allowedTicker, state = {}) {
            const sigHeading = document.querySelector('.signals-section-title');
            if (sigHeading) {
                const countBadge = sigHeading.querySelector('#latest-signals-count');
                sigHeading.innerHTML = `<img class="bcs-icon" src="/assets/icons/broadcast.svg" width="24" height="24" alt="" aria-hidden="true"> Your ${allowedTicker} Signals `;
                if (countBadge) sigHeading.appendChild(countBadge);
            }

            document.querySelectorAll('.stock-row[data-ticker]').forEach(row => {
                if (row.dataset.ticker !== allowedTicker) {
                    row.classList.add('row-locked');
                }
            });

            if (state.pendingTickerSelection) {
                const stocksCard = document.querySelector('.card-stocks');
                if (stocksCard && !stocksCard.querySelector('[data-pending-selection-note]')) {
                    stocksCard.insertAdjacentHTML('afterbegin', `<div class="info-note" data-pending-selection-note style="margin-bottom:1rem;"><img class="bcs-icon" src="/assets/icons/time.svg" width="24" height="24" alt="" aria-hidden="true"> Your payment was received. Choose your single-channel ticker in <a href="welcome-setup.html" style="color:var(--primary-gold);text-decoration:underline;">welcome setup</a> to unlock Telegram access.</div>`);
                }
            }
        }

        function renderPortfolioStats(trades, plans) {
            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice);
            const totalPnL = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
            const winningTrades = closedTrades.filter(t => t.pnl > 0);
            const openCount = trades.filter(t => t.status === 'Open').length;

            const hasClosed = closedTrades.length > 0;
            const pnlStr = hasClosed
                ? `${totalPnL >= 0 ? '+' : '−'}$${Math.abs(totalPnL).toFixed(2)}`
                : '—';
            const pnlColor = hasClosed ? (totalPnL >= 0 ? '#22c55e' : '#ef4444') : '';
            const winRate = hasClosed ? (winningTrades.length / closedTrades.length * 100) : null;
            const wrStr = winRate !== null ? `${winRate.toFixed(0)}%` : '—';

            /* Stats panel (if present) */
            document.querySelectorAll('[data-portfolio-value="pnl"]').forEach((el) => {
                el.textContent = pnlStr;
                el.style.color = pnlColor;
            });
            document.querySelectorAll('[data-portfolio-value="winrate"]').forEach((el) => {
                el.textContent = wrStr;
            });

            const tradesVal = document.getElementById('stats-trades-val');
            if (tradesVal) tradesVal.textContent = trades.length || '0';
            const openVal = document.getElementById('stats-open-val');
            if (openVal) openVal.textContent = openCount;
            const plansCount = document.getElementById('stats-plans-count');
            if (plansCount) plansCount.textContent = (plans || []).length || '0';
        }

        async function loadJournalStats() {
            try {
                if (!supabase) return;
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;
                const { data, error } = await supabase
                    .from('bcs_member_app_state')
                    .select('journal_trades')
                    .eq('user_id', user.id)
                    .maybeSingle();
                if (error || !data?.journal_trades) return;
                const trades = Array.isArray(data.journal_trades) ? data.journal_trades : [];
                renderPortfolioStats(trades, []);
            } catch (e) {
                console.warn('Journal stats load failed:', e);
            }
        }

        const POST_SETUP_GRACE_MS = 5 * 60 * 1000;

        function isSetupFlagDone(state) {
            const v = state?.setupCompleted;
            return v === true || v === 'true' || v === 1 || v === '1';
        }

        /** Avoid dashboard ↔ welcome loop when JWT lags behind Auth DB after setup. */
        function shouldSendToWelcomeSetup(state) {
            if (!state) return true;
            const entStatus = String(state.entitlementStatus || '').toLowerCase();
            const needsTicker =
                state.pendingTickerSelection ||
                entStatus === 'pending_channel_selection' ||
                (String(state.plan || '').toLowerCase() === 'single' &&
                    !(state.allowedTicker || '').trim() &&
                    !(Array.isArray(state.allowedTickers) && state.allowedTickers.length));
            if (needsTicker) return true;
            if (isSetupFlagDone(state)) return false;
            const profile = state.profile || {};
            if (profile.firstName && profile.lastName) return false;
            const raw = sessionStorage.getItem('bcs_post_setup');
            const t = raw ? Number(raw) : 0;
            if (t && !Number.isNaN(t) && Date.now() - t < POST_SETUP_GRACE_MS) return false;
            return true;
        }

        function applyAnnouncementBanner(siteData) {
            const el = document.getElementById('announcement-banner');
            const textEl = document.getElementById('announcement-banner-text');
            if (!el || !textEl) return;
            el.classList.remove('ann-visible', 'ann-info', 'ann-warning', 'ann-success');
            const text = String(siteData?.announcementText || '').trim();
            if (!siteData?.announcementActive || !text) {
                el.style.display = 'none';
                return;
            }
            const dismissed = sessionStorage.getItem('bcs_ann_dismissed');
            if (dismissed && dismissed === text) {
                el.style.display = 'none';
                return;
            }
            const typeRaw = String(siteData.announcementType || 'info').toLowerCase();
            const typeClass = typeRaw === 'warning' || typeRaw === 'success' ? typeRaw : 'info';
            el.classList.add('ann-visible', 'ann-' + typeClass);
            el.style.display = 'flex';
            textEl.textContent = text;
        }

        function applyChannelAvailability(signalsMap) {
            const tickers = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL'];
            let activeCount = 0;
            tickers.forEach((t) => {
                const on = !signalsMap || typeof signalsMap !== 'object' || signalsMap[t] !== false;
                if (on) activeCount++;
                const row = document.querySelector(`.stock-row[data-ticker="${t}"]`);
                if (!row) return;
                const btn = row.querySelector('[data-telegram-button]');
                if (!on) {
                    row.classList.add('row-offline');
                    if (btn) {
                        btn.disabled = true;
                        btn.classList.add('row-locked');
                        btn.innerHTML = '<span class="offline-badge"><img class="bcs-icon" src="/assets/icons/loss.svg" width="24" height="24" alt="" aria-hidden="true"> Offline</span>';
                        btn.onclick = null;
                    }
                } else {
                    row.classList.remove('row-offline');
                }
            });
            // qstatChannels is now owned by backend-signals.js (_updateSignalStats)
        }

        document.getElementById('announcement-banner-close')?.addEventListener('click', () => {
            const textEl = document.getElementById('announcement-banner-text');
            const t = textEl ? String(textEl.textContent || '').trim() : '';
            if (t) sessionStorage.setItem('bcs_ann_dismissed', t);
            const el = document.getElementById('announcement-banner');
            if (el) {
                el.classList.remove('ann-visible', 'ann-info', 'ann-warning', 'ann-success');
                el.style.display = 'none';
            }
        });

        async function initDashboard() {
            try {
                await ensureSession();
                if (!supabase) return;
                document.documentElement.classList.remove('bcs-auth-pending');

                window.__bcsSignalsChannelMap = null;
                try {
                    const [siteRes, sigRes] = await Promise.all([
                        supabase.from('bcs_site_documents').select('data').eq('id', 'site').maybeSingle(),
                        supabase.from('bcs_site_documents').select('data').eq('id', 'signals').maybeSingle(),
                    ]);
                    if (!siteRes.error && siteRes.data?.data) {
                        applyAnnouncementBanner(siteRes.data.data);
                    }
                    if (!sigRes.error) {
                        window.__bcsSignalsChannelMap = sigRes.data?.data || null;
                    }
                } catch (e) {
                    console.warn('Site documents fetch:', e);
                }

                try {
                    const staff = await isStaffUser(supabase);
                    if (staff) {
                        localStorage.setItem('bluechip_is_admin', '1');
                        if (typeof window.BCSUpdateMemberMenu === 'function') window.BCSUpdateMemberMenu({ showBeta: true });
                        window.dispatchEvent(new Event('adminConfirmed'));
                    } else {
                        localStorage.removeItem('bluechip_is_admin');
                        if (typeof window.BCSUpdateMemberMenu === 'function') window.BCSUpdateMemberMenu({ showBeta: false });
                    }
                } catch (_) {
                    localStorage.removeItem('bluechip_is_admin');
                    if (typeof window.BCSUpdateMemberMenu === 'function') window.BCSUpdateMemberMenu({ showBeta: false });
                }

                const state = await invokeMember('fetch_state');
                if (!state) return;
                memberState = state;

                if (
                    !await isStaffUser(supabase) &&
                    (state.accessRevoked || isEntitlementBlocked(state.entitlementStatus))
                ) {
                    await redirectToInactiveAccount('login.html');
                    return;
                }

                if (shouldSendToWelcomeSetup(state)) {
                    window.location.href = 'welcome-setup.html';
                    return;
                }

                updateDashboard(state);
                loadJournalStats();
                loadSectorFlowPreview();
                loadUnusualActivityPreview();
                try {
                    applyChannelAvailability(window.__bcsSignalsChannelMap);
                } catch (e) {
                    console.warn('applyChannelAvailability:', e);
                }
            } catch (error) {
                console.error('Unable to load dashboard:', error);
                const banner = document.createElement('div');
                banner.className = 'info-note';
                banner.style.marginTop = '1rem';
                banner.innerHTML = `<img class="bcs-icon" src="/assets/icons/alert.svg" width="24" height="24" alt="" aria-hidden="true"> ${error.message || 'Unable to load your membership. Please refresh.'}`;
                const main = document.querySelector('.main-content');
                if (main) main.insertBefore(banner, main.firstChild);
            }
        }

        // Same daily feed and ranking as the full Unusual Activity screener.
        // Missing activity readings cannot enter the top three.
        async function loadUnusualActivityPreview() {
            const stateEl = document.getElementById('uap-state');
            const table = document.getElementById('uap-table');
            const body = document.getElementById('uap-rows');
            const dateEl = document.getElementById('uap-date');
            if (!stateEl || !table || !body) return;
            try {
                const response = await fetch('https://api.bluechipsignals.online/api/darkpool', {
                    cache: 'no-store', signal: AbortSignal.timeout(15000),
                });
                if (!response.ok) throw new Error('Activity feed unavailable');
                const feed = await response.json();
                const rows = Object.entries(feed.symbols || {})
                    .filter(([symbol, data]) => /^[A-Z0-9.\-]{1,12}$/.test(symbol) &&
                        Number.isFinite(data?.dark_pool_activity_pct))
                    .sort(([a, x], [b, y]) => y.dark_pool_activity_pct - x.dark_pool_activity_pct || a.localeCompare(b))
                    .slice(0, 3);
                if (!rows.length) {
                    stateEl.textContent = 'No activity readings available yet.';
                    return;
                }
                const fragment = document.createDocumentFragment();
                rows.forEach(([symbol, data]) => {
                    const row = document.createElement('tr');
                    const ticker = document.createElement('th');
                    ticker.scope = 'row';
                    ticker.textContent = symbol;
                    const price = document.createElement('td');
                    price.textContent = Number.isFinite(data.price) && data.price > 0
                        ? '$' + data.price.toFixed(2) : '—';
                    const activity = document.createElement('td');
                    activity.className = 'uap-activity';
                    const value = data.dark_pool_activity_pct;
                    activity.textContent = (value > 0 ? '+' : '') + value.toFixed(2) + '%';
                    row.append(ticker, price, activity);
                    fragment.append(row);
                });
                body.replaceChildren(fragment);
                const dates = [...new Set(rows.map(([, data]) => data.as_of))];
                if (dates.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(dates[0])) {
                    const date = new Date(dates[0] + 'T12:00:00Z');
                    if (Number.isFinite(date.getTime())) {
                        dateEl.textContent = new Intl.DateTimeFormat('en-US', {
                            month: 'short', day: 'numeric', timeZone: 'UTC',
                        }).format(date);
                        dateEl.title = 'Snapshot: ' + dates[0];
                    }
                } else {
                    dateEl.textContent = 'Mixed dates';
                }
                stateEl.hidden = true;
                table.hidden = false;
            } catch (_) {
                stateEl.textContent = 'Activity unavailable. Open the full page to retry.';
            }
        }

        // Sector Rotation preview card. Read-only, session timeframe, never
        // blocks dashboard init: any error (including tables not provisioned
        // yet) degrades to an honest "Not available" state — no fake data.
        async function loadSectorFlowPreview() {
            const stateEl = document.getElementById('sfp-state');
            const updatedEl = document.getElementById('sfp-updated');
            const rotationEl = document.getElementById('sfp-rotation');
            if (!stateEl || !rotationEl) return;
            const fail = (message) => {
                stateEl.textContent = message;
                stateEl.hidden = false;
                if (rotationEl) rotationEl.hidden = true;
            };
            try {
                const latest = await supabase
                    .from('sector_flow_snapshots')
                    .select('captured_at')
                    .eq('timeframe', 'session')
                    .order('captured_at', { ascending: false })
                    .limit(1);
                if (latest.error) throw latest.error;
                if (!latest.data || !latest.data.length) {
                    fail('No rotation snapshot yet. Data publishes during market hours.');
                    return;
                }
                const capturedAt = latest.data[0].captured_at;

                // The card reads the newest capture only: one row per sector,
                // eleven rows at most, so the cap is headroom, not a session.
                const snap = await supabase
                    .from('sector_flow_snapshots')
                    .select('sector_name,etf,heat_score,captured_at,data_status')
                    .eq('timeframe', 'session')
                    .eq('captured_at', capturedAt)
                    .limit(PREVIEW_ROW_CAP);
                if (snap.error) throw snap.error;
                const rows = (snap.data || []).filter(
                    (r) => r && Number.isFinite(Number(r.heat_score))
                );
                if (!rows.length) {
                    fail('No rotation snapshot yet. Data publishes during market hours.');
                    return;
                }
                // Header carries the session date; the freshness line in the
                // card body carries the age. Both derive from this capture.
                if (updatedEl) updatedEl.textContent = formatEtShortDate(capturedAt);
                stateEl.hidden = true;
                renderPreviewRotation(rows, capturedAt);
            } catch (error) {
                console.warn('Sector flow preview:', error?.message || error);
                fail('Not available yet.');
            }
        }

        /* ── Sector rotation preview (dashboard card, 3A-3B) ─────────────
           A readable summary of the newest session capture: a one-line
           story, a dot-plot scale, money-in / money-out groups, the quiet
           sectors, and a freshness line. It answers in seconds where money
           is rotating, without ticker codes or unexplained numbers.

           Deliberately self-contained. The full tape on sector-flow.html is
           drawn by that page's own modules, and page modules are never
           shared across pages, so the helpers below mirror
           buildPreviewRotation() and friends in
           assets/js/pages/sector-flow-core.mjs. Keep the two in step:
           same thresholds, same -70 to +70 dot range, same story rules,
           same freshness rule. Nothing here is hardcoded to a session:
           every name, score, and date comes from the snapshot rows. */

        // One row per sector in a capture, so this is headroom, not a cap
        // that trims real data.
        const PREVIEW_ROW_CAP = 20;
        const SECTOR_DOT_MIN = -70;
        const SECTOR_DOT_MAX = 70;
        const SFP_ET_SHORT_DATE = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York', month: 'short', day: 'numeric',
        });

        function tapeHeatTier(heatScore) {
            const h = Number(heatScore) || 0;
            const magnitude = Math.abs(h) >= 60 ? 3 : Math.abs(h) >= 30 ? 2 : Math.abs(h) > 15 ? 1 : 0;
            if (magnitude === 0) return 'neutral';
            return `${h > 0 ? 'pos' : 'neg'}-${magnitude}`;
        }

        /** Session date in ET, e.g. "Sep 11". */
        function formatEtShortDate(ms) {
            const t = new Date(ms).getTime();
            if (!Number.isFinite(t) || !SFP_ET_SHORT_DATE) return '—';
            return SFP_ET_SHORT_DATE.format(new Date(t));
        }

        /** Splits rows into inflow (> +15), outflow (< -15), and quiet groups. */
        function groupSectorRows(rows) {
            const list = (Array.isArray(rows) ? rows : []).filter(
                (r) => r && Number.isFinite(Number(r.heat_score)));
            const desc = (a, b) => Number(b.heat_score) - Number(a.heat_score);
            return {
                inflow: list.filter((r) => Number(r.heat_score) > 15).sort(desc),
                outflow: list.filter((r) => Number(r.heat_score) < -15).sort(desc).reverse(),
                quiet: list.filter((r) => Math.abs(Number(r.heat_score)) <= 15).sort(desc),
            };
        }

        // The story reads like plain English, so it uses the full sector name
        // lowercased, with one spoken exception: "tech", not "Technology".
        const STORY_SHORT_NAMES = { Technology: 'tech' };

        function storySectorName(row) {
            const full = String(row.sector_name || row.etf || '');
            const short = STORY_SHORT_NAMES[full] || full;
            return short.toLowerCase();
        }

        function joinStoryNames(names) {
            return names.length === 2 ? `${names[0]} and ${names[1]}` : names[0];
        }

        /**
         * One-line rotation story from the top two inflow and top two outflow
         * sectors. Degenerate sessions get a plain fallback, never a faked sector.
         */
        function sectorStory(rows) {
            const { inflow, outflow } = groupSectorRows(rows);
            const inNames = inflow.slice(0, 2).map(storySectorName);
            const outNames = outflow.slice(0, 2).map(storySectorName);
            if (inNames.length && outNames.length) {
                return `Money is rotating into ${joinStoryNames(inNames)}, and out of ${joinStoryNames(outNames)}.`;
            }
            if (inNames.length) {
                return `Money is rotating into ${joinStoryNames(inNames)}. Nothing is flowing out today.`;
            }
            if (outNames.length) {
                return `No sectors are pulling money in today. Money is flowing out of ${joinStoryNames(outNames)}.`;
            }
            return 'Flows are quiet today. No sector is pulling money in or pushing it out.';
        }

        /**
         * One dot per sector, positioned by heat on the fixed -70 to +70 range and
         * clamped at the ends. Dots that would land on top of each other are nudged
         * apart by 2 points each, keeping the group centered on its true position.
         */
        function sectorDotPositions(rows) {
            const list = (Array.isArray(rows) ? rows : []).filter(
                (r) => r && Number.isFinite(Number(r.heat_score)));
            const dots = list.map((r) => {
                const heat = Math.round(Number(r.heat_score));
                const clamped = Math.max(SECTOR_DOT_MIN, Math.min(SECTOR_DOT_MAX, heat));
                const pct = Math.round(((clamped - SECTOR_DOT_MIN)
                    / (SECTOR_DOT_MAX - SECTOR_DOT_MIN)) * 1000) / 10;
                return {
                    etf: r.etf,
                    sector_name: r.sector_name || r.etf,
                    heat,
                    pct,
                    tone: tapeHeatTier(heat).split('-')[0],
                };
            });
            const sorted = [...dots].sort((a, b) => a.pct - b.pct);
            for (let i = 0; i < sorted.length;) {
                let j = i + 1;
                while (j < sorted.length && sorted[j].pct - sorted[i].pct < 2) j += 1;
                const group = sorted.slice(i, j);
                if (group.length > 1) {
                    group.forEach((dot, k) => {
                        dot.pct = Math.round(Math.min(100, Math.max(0,
                            dot.pct + (k - (group.length - 1) / 2) * 2)) * 10) / 10;
                    });
                }
                i = j;
            }
            return dots;
        }

        /**
         * Freshness line for the preview card. The date is the capture's ET date,
         * never a hardcoded session; the stale suffix appears only when the capture
         * is more than a day old.
         */
        function previewFreshnessLine(capturedAtMs, nowMs) {
            const date = formatEtShortDate(capturedAtMs);
            // Date.parse, not Number(): the loader passes the Supabase ISO
            // timestamp straight through, and Number() of that string is NaN.
            const age = Math.max(0, new Date(nowMs).getTime() - new Date(capturedAtMs).getTime());
            if (age > 24 * 60 * 60 * 1000) {
                return `Last updated ${date}. Live data publishes during market hours.`;
            }
            return `Last updated ${date}.`;
        }

        /** Whole preview model: story, dots, groups, scale extremes, freshness. */
        function buildPreviewRotation(rows, capturedAtMs, nowMs) {
            const groups = groupSectorRows(rows);
            const heats = (Array.isArray(rows) ? rows : [])
                .map((r) => Number(r.heat_score)).filter(Number.isFinite);
            return {
                story: sectorStory(rows),
                dots: sectorDotPositions(rows),
                inflow: groups.inflow,
                outflow: groups.outflow,
                quiet: groups.quiet,
                scaleMin: heats.length ? Math.min(...heats) : null,
                scaleMax: heats.length ? Math.max(...heats) : null,
                sessionDate: formatEtShortDate(capturedAtMs),
                freshLine: previewFreshnessLine(capturedAtMs, nowMs),
            };
        }

        function signedHeatLabel(heatScore) {
            const h = Math.round(Number(heatScore) || 0);
            return h > 0 ? `+${h}` : String(h);
        }

        function renderPreviewGroup(listEl, rows, emptyText) {
            if (!listEl) return;
            listEl.textContent = '';
            if (!rows.length) {
                const empty = document.createElement('li');
                empty.className = 'sfp-empty';
                empty.textContent = emptyText;
                listEl.appendChild(empty);
                return;
            }
            rows.forEach((row) => {
                const heat = Number(row.heat_score);
                const item = document.createElement('li');
                item.className = 'sfp-row';
                const name = document.createElement('span');
                name.className = 'sfp-label';
                name.textContent = row.sector_name || row.etf;
                const value = document.createElement('span');
                value.className = `sfp-value ${heat > 0 ? 'sfp-pos' : 'sfp-neg'}`;
                value.textContent = signedHeatLabel(heat);
                item.appendChild(name);
                item.appendChild(value);
                listEl.appendChild(item);
            });
        }

        function renderPreviewRotation(rows, capturedAt) {
            const wrap = document.getElementById('sfp-rotation');
            if (!wrap) return;
            const model = buildPreviewRotation(rows, capturedAt, Date.now());
            if (!model.dots.length) {
                wrap.hidden = true;
                return;
            }

            const storyEl = document.getElementById('sfp-story');
            if (storyEl) storyEl.textContent = model.story;

            const scaleEl = document.getElementById('sfp-scale');
            const dotsEl = document.getElementById('sfp-scale-dots');
            if (scaleEl && dotsEl) {
                dotsEl.textContent = '';
                model.dots.forEach((dot) => {
                    const el = document.createElement('span');
                    el.className = `sfp-dot sfp-dot-${dot.tone}`;
                    el.style.left = `${dot.pct}%`;
                    el.title = `${dot.sector_name}: ${signedHeatLabel(dot.heat)}`;
                    dotsEl.appendChild(el);
                });
                scaleEl.setAttribute('aria-label',
                    `Sector heat scale, ${signedHeatLabel(model.scaleMin)} outflow to `
                    + `${signedHeatLabel(model.scaleMax)} inflow. ${model.dots.length} sectors plotted.`);
            }
            const minEl = document.getElementById('sfp-scale-min');
            if (minEl) minEl.textContent = `${signedHeatLabel(model.scaleMin)} outflow`;
            const maxEl = document.getElementById('sfp-scale-max');
            if (maxEl) maxEl.textContent = `${signedHeatLabel(model.scaleMax)} inflow`;

            renderPreviewGroup(
                document.getElementById('sfp-inflow-rows'), model.inflow,
                'No sectors flowing in right now.');
            renderPreviewGroup(
                document.getElementById('sfp-outflow-rows'), model.outflow,
                'No sectors flowing out right now.');

            const quietEl = document.getElementById('sfp-quiet');
            if (quietEl) {
                if (!model.quiet.length) {
                    quietEl.hidden = true;
                } else {
                    quietEl.hidden = false;
                    quietEl.textContent = 'Quiet today: ' + model.quiet.map(
                        (r) => `${r.sector_name || r.etf} ${signedHeatLabel(r.heat_score)}`
                    ).join(', ') + '.';
                }
            }

            const freshEl = document.getElementById('sfp-fresh');
            if (freshEl) freshEl.textContent = model.freshLine;

            wrap.hidden = false;
        }

        window.logout = async function () {
            await performSupabaseLogout('login.html');
        };

        window.addEventListener('pageshow', async (e) => {
            if (e.persisted) {
                await ensureSession();
            }
        });

        initDashboard();
