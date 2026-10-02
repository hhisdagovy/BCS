// Live Ticker Bar
    import { FINNHUB_API } from '/assets/js/config.js';
    (function () {
        const TICKERS     = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'GOOGL', 'MSFT', 'AVGO', 'BRK.B'];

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
                row.innerHTML = '<span class="tg-status-chip tg-revoked"><i class="fas fa-circle-exclamation"></i> Access revoked — <a href="mailto:support@bluechipsignals.online" style="color:inherit;text-decoration:underline;font-weight:700;">contact support</a></span>';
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
                sigHeading.innerHTML = `<i class="fas fa-satellite-dish"></i> Your ${allowedTicker} Signals `;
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
                    stocksCard.insertAdjacentHTML('afterbegin', `<div class="info-note" data-pending-selection-note style="margin-bottom:1rem;"><i class="fas fa-hourglass-half"></i> Your payment was received. Choose your single-channel ticker in <a href="welcome-setup.html" style="color:var(--primary-gold);text-decoration:underline;">welcome setup</a> to unlock Telegram access.</div>`);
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
            const tickers = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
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
                        btn.innerHTML = '<span class="offline-badge"><i class="fas fa-plug-circle-xmark"></i> Offline</span>';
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
                banner.innerHTML = `<i class="fas fa-circle-exclamation"></i> ${error.message || 'Unable to load your membership. Please refresh.'}`;
                const main = document.querySelector('.main-content');
                if (main) main.insertBefore(banner, main.firstChild);
            }
        }

        // Same daily feed and ranking as the full Unusual Activity screener.
        // Missing activity readings cannot enter the top five.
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
                    .slice(0, 5);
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
            const rowsEl = document.getElementById('sfp-rows');
            const updatedEl = document.getElementById('sfp-updated');
            const tapeEl = document.getElementById('sfp-tape');
            if (!stateEl || !rowsEl) return;
            const fail = (message) => {
                stateEl.textContent = message;
                stateEl.hidden = false;
                rowsEl.hidden = true;
                if (tapeEl) tapeEl.hidden = true;
            };
            try {
                const latest = await supabase
                    .from('sector_flow_snapshots')
                    .select('captured_at,market_date')
                    .eq('timeframe', 'session')
                    .order('captured_at', { ascending: false })
                    .limit(1);
                if (latest.error) throw latest.error;
                if (!latest.data || !latest.data.length) {
                    fail('No rotation snapshot yet. Data publishes during market hours.');
                    return;
                }
                const capturedAt = latest.data[0].captured_at;
                const marketDate = latest.data[0].market_date;

                // One query feeds both the three summary rows and the heat tape.
                // Newest capture first so the row cap can only ever trim the far
                // end of the session, never the capture the summary reads.
                let snapQuery = supabase
                    .from('sector_flow_snapshots')
                    .select('sector_name,etf,heat_score,captured_at,data_status')
                    .eq('timeframe', 'session')
                    .order('captured_at', { ascending: false })
                    .limit(TAPE_ROW_CAP);
                snapQuery = marketDate
                    ? snapQuery.eq('market_date', marketDate)
                    : snapQuery.eq('captured_at', capturedAt);
                const snap = await snapQuery;
                if (snap.error) throw snap.error;
                const sessionRows = (snap.data || []).filter(
                    (r) => r && Number.isFinite(Number(r.heat_score))
                );
                const rows = sessionRows.filter((r) => r.captured_at === capturedAt);
                if (!rows.length) {
                    fail('No rotation snapshot yet. Data publishes during market hours.');
                    return;
                }
                const sorted = [...rows].sort((a, b) => Number(b.heat_score) - Number(a.heat_score));
                const top = sorted[0];
                const bottom = sorted[sorted.length - 1];
                const fmt = (r) =>
                    `${r.sector_name} ${Number(r.heat_score) > 0 ? '+' : ''}${Math.round(Number(r.heat_score))}`;
                const strongPos = rows.filter((r) => Number(r.heat_score) > 15).length;
                const strongNeg = rows.filter((r) => Number(r.heat_score) < -15).length;
                let regime = 'Neutral / quiet';
                if (strongPos >= 2 && strongNeg >= 2) regime = 'Active rotation';
                else if (strongPos >= 2) regime = 'Broad inflow tilt';
                else if (strongNeg >= 2) regime = 'Broad outflow tilt';
                else if (strongPos === 1 && strongNeg === 1) regime = 'Narrow rotation';

                document.getElementById('sfp-inflow').textContent =
                    Number(top.heat_score) > 15 ? fmt(top) : 'None above threshold';
                document.getElementById('sfp-outflow').textContent =
                    Number(bottom.heat_score) < -15 ? fmt(bottom) : 'None below threshold';
                document.getElementById('sfp-regime').textContent = regime;

                const ageMin = Math.floor((Date.now() - new Date(capturedAt).getTime()) / 60000);
                if (updatedEl) {
                    updatedEl.textContent =
                        ageMin < 1 ? 'updated <1m ago'
                        : ageMin < 60 ? `updated ${ageMin}m ago`
                        : ageMin < 60 * 24 ? `updated ${Math.floor(ageMin / 60)}h ago`
                        : `updated ${Math.floor(ageMin / (60 * 24))}d ago`;
                }
                stateEl.hidden = true;
                rowsEl.hidden = false;
                tapeRows = sessionRows;
                renderPreviewTape(sessionRows);
            } catch (error) {
                console.warn('Sector flow preview:', error?.message || error);
                fail('Not available yet.');
            }
        }

        /* ── Sector heat tape (dashboard preview) ─────────────────────────
           A compact read of the most recent session: every sector, every
           capture, ranked by the newest column. It answers the question the
           three summary rows cannot — has today's leader led all session, or
           did it flip in the last hour — without leaving the dashboard.

           Deliberately self-contained. The full tape on sector-flow.html is
           drawn by that page's own modules, and page modules are never shared
           across pages, so the tier thresholds below mirror heatTier() in
           assets/js/pages/sector-flow-core.mjs. Keep the two in step. */

        // ~11 sectors per capture, so this holds a full session (roughly 90
        // captures) while staying under the PostgREST row ceiling.
        const TAPE_ROW_CAP = 990;
        // Geometry is in SVG user units and the strip is drawn at the card's own
        // width, so one unit is one pixel and the labels and heat numbers hold a
        // fixed size instead of shrinking with the card.
        const TAPE_GEO = { minWidth: 260, maxWidth: 520, labelW: 32, valueW: 34, gutter: 6, rowH: 13, rowGap: 3 };
        const TAPE_ET_TIME = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit',
        });

        function tapeHeatTier(heatScore) {
            const h = Number(heatScore) || 0;
            const magnitude = Math.abs(h) >= 60 ? 3 : Math.abs(h) >= 30 ? 2 : Math.abs(h) > 15 ? 1 : 0;
            if (magnitude === 0) return 'neutral';
            return `${h > 0 ? 'pos' : 'neg'}-${magnitude}`;
        }

        function tapeHeatLabel(heatScore) {
            const h = Math.round(Number(heatScore) || 0);
            return h > 0 ? `+${h}` : String(h);
        }

        function tapePressureLabel(heatScore) {
            const h = Number(heatScore) || 0;
            if (h > 15) return 'inflow pressure';
            if (h < -15) return 'outflow pressure';
            return 'neutral rotation';
        }

        /** Groups snapshot rows into a sectors-by-capture grid, oldest column first. */
        function buildPreviewTape(rows) {
            const columns = new Set();
            const byEtf = new Map();
            for (const row of rows) {
                if (!row || !row.etf || !row.captured_at) continue;
                const heat = Number(row.heat_score);
                if (!Number.isFinite(heat)) continue;
                columns.add(row.captured_at);
                let entry = byEtf.get(row.etf);
                if (!entry) {
                    entry = { etf: row.etf, sector_name: row.sector_name || row.etf, byKey: new Map() };
                    byEtf.set(row.etf, entry);
                }
                entry.byKey.set(row.captured_at, {
                    heat,
                    tier: tapeHeatTier(heat),
                    degraded: Boolean(row.data_status) && row.data_status !== 'ok',
                });
            }
            const keys = [...columns].sort((a, b) => new Date(a) - new Date(b));
            const sectors = [...byEtf.values()].map((entry) => {
                const cells = keys.map((key) => entry.byKey.get(key) || null);
                const present = cells.filter(Boolean);
                return {
                    etf: entry.etf,
                    sector_name: entry.sector_name,
                    cells,
                    filled: present.length,
                    closeHeat: present.length ? present[present.length - 1].heat : null,
                };
            });
            // Ranked by the newest capture, so the tape reads like the live map.
            sectors.sort((a, b) => {
                const av = a.closeHeat;
                const bv = b.closeHeat;
                if (av == null && bv == null) return a.etf.localeCompare(b.etf);
                if (av == null) return 1;
                if (bv == null) return -1;
                return bv - av;
            });
            return { keys, sectors };
        }

        function svgNode(name, attrs) {
            const el = document.createElementNS('http://www.w3.org/2000/svg', name);
            for (const [key, value] of Object.entries(attrs || {})) el.setAttribute(key, value);
            return el;
        }

        function renderPreviewTape(sessionRows) {
            const wrap = document.getElementById('sfp-tape');
            const svg = document.getElementById('sfp-tape-svg');
            const metaEl = document.getElementById('sfp-tape-meta');
            const descEl = document.getElementById('sfp-tape-desc');
            if (!wrap || !svg) return;
            svg.textContent = '';

            const tape = buildPreviewTape(sessionRows);
            // A single-column tape is just the summary rows again. Not worth the
            // pixels, so the card keeps the three rows and drops the strip.
            if (tape.keys.length < 2 || !tape.sectors.length) {
                wrap.hidden = true;
                return;
            }

            const geo = TAPE_GEO;
            const measured = svg.parentElement ? svg.parentElement.clientWidth : 0;
            const width = Math.round(Math.min(geo.maxWidth, Math.max(geo.minWidth, measured || geo.maxWidth)));
            const gridLeft = geo.labelW + geo.gutter;
            const gridWidth = width - gridLeft - geo.valueW - geo.gutter;
            const cellWidth = gridWidth / tape.keys.length;
            const height = tape.sectors.length * geo.rowH
                + Math.max(0, tape.sectors.length - 1) * geo.rowGap;
            svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

            tape.sectors.forEach((sector, index) => {
                const y = index * (geo.rowH + geo.rowGap);
                const row = svgNode('g', { class: 'sfp-tape-row' });

                const label = svgNode('text', {
                    class: 'sfp-tape-label', x: 0, y: y + geo.rowH / 2 + 3.4,
                });
                label.textContent = sector.etf;
                row.appendChild(label);

                sector.cells.forEach((cell, col) => {
                    row.appendChild(svgNode('rect', {
                        class: cell
                            ? `sfp-tape-cell sfp-tape-${cell.tier}${cell.degraded ? ' sfp-tape-degraded' : ''}`
                            : 'sfp-tape-cell sfp-tape-gap',
                        x: (gridLeft + col * cellWidth).toFixed(2),
                        y,
                        width: Math.max(cellWidth, 0.6).toFixed(2),
                        height: geo.rowH,
                    }));
                });

                // The heat number is printed on every row, so the tape is never
                // read by color alone.
                const value = svgNode('text', {
                    class: `sfp-tape-value sfp-tape-value-${tapeHeatTier(sector.closeHeat).split('-')[0]}`,
                    // Inset by 2 units: flush against the viewBox edge, the last
                    // glyph gets clipped by the SVG bounds.
                    x: width - 2, y: y + geo.rowH / 2 + 3.4, 'text-anchor': 'end',
                });
                value.textContent = sector.closeHeat == null ? '—' : tapeHeatLabel(sector.closeHeat);
                row.appendChild(value);

                const title = svgNode('title', {});
                title.textContent = `${sector.etf} ${sector.sector_name}: `
                    + `${tapeHeatLabel(sector.closeHeat)} on the newest capture, `
                    + `${tapePressureLabel(sector.closeHeat)}, ${sector.filled} captures.`;
                row.appendChild(title);

                svg.appendChild(row);
            });

            const first = TAPE_ET_TIME.format(new Date(tape.keys[0]));
            const last = TAPE_ET_TIME.format(new Date(tape.keys[tape.keys.length - 1]));
            if (metaEl) metaEl.textContent = `${first} to ${last} ET`;
            if (descEl) {
                descEl.textContent = `${tape.sectors.length} sectors across `
                    + `${tape.keys.length} captures, ${first} to ${last} ET. `
                    + 'Rows are ranked by the newest capture.';
            }
            wrap.hidden = false;
        }

        // The strip is drawn at the card's measured width, so a resize or an
        // orientation change has to redraw it. Debounced, and only when the
        // width actually moved.
        let tapeRows = null;
        let tapeWidth = 0;
        let tapeResizeTimer = null;
        window.addEventListener('resize', () => {
            if (!tapeRows) return;
            const wrap = document.querySelector('#sfp-tape .sfp-tape-wrap');
            if (!wrap || wrap.clientWidth === tapeWidth) return;
            tapeWidth = wrap.clientWidth;
            clearTimeout(tapeResizeTimer);
            tapeResizeTimer = setTimeout(() => renderPreviewTape(tapeRows), 180);
        });

        window.logout = async function () {
            await performSupabaseLogout('login.html');
        };

        window.addEventListener('pageshow', async (e) => {
            if (e.persisted) {
                await ensureSession();
            }
        });

        initDashboard();
