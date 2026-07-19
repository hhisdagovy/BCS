// Live Ticker Bar
    import { FINNHUB_API } from '/assets/js/config.js';
    (function () {
        const TICKERS     = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'GOOGL', 'MSFT', 'AVGO', 'BRK.B'];
        const GUIDE_PATHS = {
            SPY:   'pages/signals/spy-signal.html',
            TSLA:  'pages/signals/tsla-signal.html',
            META:  'pages/signals/meta-signal.html',
            AAPL:  'pages/signals/aapl-signal.html',
            NVDA:  'pages/signals/nvda-signal.html',
            AMZN:  'pages/signals/amzn-signal.html',
            GOOGL: '#',
            MSFT:  '#',
            AVGO:  '#',
            'BRK.B': '#'
        };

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

        function buildHTML(quotes) {
            var items = quotes.map(function (q) {
                var dir   = (q.change == null || q.change >= 0) ? 'up' : 'down';
                var sign  = (q.change != null && q.change >= 0) ? '+' : '';
                var price = q.price  != null ? '$' + q.price.toFixed(2)         : '-';
                var chg   = q.change != null ? sign + q.change.toFixed(2) + '%' : '-';
                var href  = GUIDE_PATHS[q.sym] || '#';
                return '<a class="ticker-item" href="' + href + '">' +
                    '<span class="ticker-dot ' + dir + '"></span>' +
                    '<span class="ticker-sym">'                     + q.sym  + '</span>' +
                    '<span class="ticker-price">'                   + price  + '</span>' +
                    '<span class="ticker-change ' + dir + '">'      + chg    + '</span>' +
                '</a>';
            }).join('');
            return items + items; /* duplicate for seamless loop */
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
                var dayChg = row.querySelector('[data-daychg]');
                if (dayChg) { dayChg.textContent = chg; dayChg.className = 'sc-stat-val ' + (dir === 'up' ? 'pos' : 'neg'); }
                var dayPrice = row.querySelector('[data-dayprice]');
                if (dayPrice) dayPrice.textContent = price;
            });
        }

        async function refresh() {
            var quotes = await fetchQuotes();
            var track  = document.getElementById('tickerTrack');
            if (track) track.innerHTML = buildHTML(quotes);
            updateChannelQuotes(quotes);
            if (typeof window.sc2OnQuotesUpdate === 'function') window.sc2OnQuotesUpdate(quotes);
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
        import { redirectToInactiveAccount, redirectToLogin } from '/assets/js/supabase-auth-check.js';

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

        // Sector Rotation preview card. Read-only, session timeframe, never
        // blocks dashboard init: any error (including tables not provisioned
        // yet) degrades to an honest "Not available" state — no fake data.
        async function loadSectorFlowPreview() {
            const stateEl = document.getElementById('sfp-state');
            const rowsEl = document.getElementById('sfp-rows');
            const updatedEl = document.getElementById('sfp-updated');
            if (!stateEl || !rowsEl) return;
            const fail = (message) => {
                stateEl.textContent = message;
                stateEl.hidden = false;
                rowsEl.hidden = true;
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
                const snap = await supabase
                    .from('sector_flow_snapshots')
                    .select('sector_name,etf,heat_score,captured_at')
                    .eq('timeframe', 'session')
                    .eq('captured_at', capturedAt);
                if (snap.error) throw snap.error;
                const rows = (snap.data || []).filter(
                    (r) => r && r.captured_at === capturedAt && Number.isFinite(Number(r.heat_score))
                );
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
            } catch (error) {
                console.warn('Sector flow preview:', error?.message || error);
                fail('Not available yet.');
            }
        }

        window.logout = async function () {
            try {
                await ensureSession();
                await supabase.auth.signOut();
                localStorage.removeItem('bluechip_logged_in');
                localStorage.removeItem('bluechip_user_email');
                sessionStorage.removeItem('bluechip_logged_in');
                sessionStorage.removeItem('bluechip_user_email');
                sessionStorage.removeItem('bcs_post_setup');
                sessionStorage.removeItem('bcs_nav_avatar');
                sessionStorage.removeItem('bcs_nav_avatar_pos_y');
                window.location.replace('login.html');
            } catch (error) {
                console.error('Sign out error:', error);
                alert('Error logging out. Please try again.');
            }
        };

        window.addEventListener('pageshow', async (e) => {
            if (e.persisted) {
                await ensureSession();
            }
        });

        initDashboard();
