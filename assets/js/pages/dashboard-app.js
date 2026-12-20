// Live Ticker Bar
    import { FINNHUB_API } from '/assets/js/config.js';
    (function () {
        const TICKERS     = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'GOOGL', 'MSFT', 'AVGO', 'BRK.B', 'CRM', 'SPCX', 'TSM', 'AMD'];

        async function fetchQuotes() {
            const results = await Promise.all(
                TICKERS.map(sym =>
                    fetch('https://finnhub.io/api/v1/quote?symbol=' + sym + '&token=' + FINNHUB_API, { signal: AbortSignal.timeout(12000) })
                        .then(function (r) { return r.json(); })
                        .then(function (d) { return { sym: sym, price: typeof d.c === 'number' && d.c > 0 ? d.c : null, change: d.dp, asOf: d.t }; })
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
            window.bcsDashboardQuotes = quotes;
            document.dispatchEvent(new CustomEvent('bcs:dashboard-quotes',{detail:quotes}));
            window.bcsDashboardSpyQuote=quotes.find(q=>q.sym==='SPY') || null;
            document.dispatchEvent(new CustomEvent('bcs:spy-quote',{detail:window.bcsDashboardSpyQuote}));

            /* Additive broadcast. Anything that wants these quotes listens for
             * the event. Latest values also parked on window.bcsLiveQuotes for
             * listeners that mount after a tick has fired. */
            window.bcsLiveQuotes = quotes.reduce(function (map, q) {
                if (q.price != null) map[q.sym] = q.price;
                return map;
            }, {});
            document.dispatchEvent(new CustomEvent('bcs:quotes', { detail: window.bcsLiveQuotes }));
        }

        // Let the member request finish before the 14 market quote requests.
        document.addEventListener('bcs:dashboard-ready', function () {
            refresh();
            setInterval(refresh, 60000);
        }, { once: true });
    })();

// Member dashboard auth/state
        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
        import { unwrapMemberPayload } from '/src/lib/member-state-unwrap.js';
        import { isEntitlementBlocked, isStaffUser } from '/assets/js/supabase-member-access.js';
        import { dashboardAccess } from '/assets/js/channel-access.js?v=20261219-lockedcard';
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
                } else {
                    document.dispatchEvent(new CustomEvent('bcs:dashboard-alerts',{detail:{rows:[],unavailable:true}}));
                }
            };
            if (typeof window.bcsWhenLazyWidgetReady === 'function') {
                window.bcsWhenLazyWidgetReady('signal-stack', run);
            } else {
                run();
            }
        }


        /* The trial, December 20th, 2026. A trial rides on plan 'full'
           with trial dates beside it, so every access gate already lets
           it through and only the labels have to learn the word Trial.

           member-onboarding answers with one canonical object,
           state.trial = { isTrial, startedAt, endsAt, daysLeft, expired },
           and that object decides here, including the day count and
           whether the trial is over. The server's clock is the one the
           date gate runs on, so a member whose laptop clock is wrong
           still reads the truth. The raw entitlement columns only get a
           say when state.trial is absent entirely, which means an older
           backend, because a trial object that says isTrial false is an
           answer, not a gap to guess around. */
        function trialInfo(state) {
            const t = state?.trial;
            let endsRaw = '', startedRaw = '', daysLeft = null, ended = null;
            if (t && typeof t === 'object') {
                if (!t.isTrial) return null;
                endsRaw = t.endsAt || '';
                startedRaw = t.startedAt || '';
                if (Number.isFinite(Number(t.daysLeft))) daysLeft = Math.max(0, Number(t.daysLeft));
                if (typeof t.expired === 'boolean') ended = t.expired;
            } else {
                const ent = state?.entitlement || {};
                endsRaw = ent.trial_ends_at || state?.trial_ends_at || '';
                startedRaw = ent.trial_started_at || state?.trial_started_at || '';
            }
            const ends = endsRaw ? new Date(endsRaw) : null;
            if (!ends || Number.isNaN(ends.getTime())) return null;
            const started = startedRaw ? new Date(startedRaw) : null;
            const msLeft = ends.getTime() - Date.now();
            return {
                ends,
                started: started && !Number.isNaN(started.getTime()) ? started : null,
                daysLeft: daysLeft ?? Math.max(0, Math.ceil(msLeft / 86400000)),
                ended: ended ?? (msLeft <= 0),
            };
        }
        function formatTrialEnd(date) {
            const parts = new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/New_York', weekday: 'long', month: 'long',
                day: 'numeric', hour: 'numeric', minute: '2-digit',
            }).formatToParts(date);
            const get = (t) => parts.find((x) => x.type === t)?.value || '';
            const day = Number(get('day'));
            const suffix = day % 10 === 1 && day !== 11 ? 'st'
                : day % 10 === 2 && day !== 12 ? 'nd'
                : day % 10 === 3 && day !== 13 ? 'rd' : 'th';
            return `${get('weekday')}, ${get('month')} ${day}${suffix} at ${get('hour')}:${get('minute')} ${get('dayPeriod')} Eastern`;
        }
        function pricingHref(state) {
            const email = String(state?.profile?.email || '').trim().toLowerCase();
            return 'https://pricing.bcs.ad/' + (email ? '?email=' + encodeURIComponent(email) : '');
        }
        function renderTrialRow(state) {
            const row = document.getElementById('dd-trial-row');
            const trial = trialInfo(state);
            if (!row || !trial || trial.ended) { if (row) row.hidden = true; return trial; }
            const total = trial.started
                ? Math.max(1, trial.ends.getTime() - trial.started.getTime()) : 7 * 86400000;
            const left = Math.max(0, Math.min(1, (trial.ends.getTime() - Date.now()) / total));
            const lastDay = trial.daysLeft <= 1;
            row.innerHTML = '';
            const days = document.createElement('div');
            days.className = 'dd-trial-days'; days.setAttribute('aria-hidden', 'true');
            days.innerHTML = `<strong>${trial.daysLeft}</strong><span>${trial.daysLeft === 1 ? 'Day left' : 'Days left'}</span>`;
            const copy = document.createElement('div');
            copy.className = 'dd-trial-copy';
            const h = document.createElement('h2');
            h.textContent = lastDay
                ? 'Your trial ends within a day.'
                : `Trial · all eleven engines, ${trial.daysLeft} days left`;
            const p = document.createElement('p');
            p.textContent = `Free until ${formatTrialEnd(trial.ends)}. Nothing charges you. The channels and dashboard close then unless you check out.`;
            const bar = document.createElement('div');
            bar.className = 'dd-trial-bar'; bar.setAttribute('aria-hidden', 'true');
            const fill = document.createElement('i');
            fill.style.width = '100%';
            bar.append(fill);
            copy.append(h, p, bar);
            const action = document.createElement('a');
            action.className = 'dd-trial-action';
            action.href = pricingHref(state);
            action.textContent = 'Keep it · founding plans';
            row.classList.toggle('is-last-day', lastDay);
            row.append(days, copy, action);
            row.hidden = false;
            /* The liquid settles to what's really left, once, so the
               member sees time rather than a static decoration. */
            requestAnimationFrame(() => requestAnimationFrame(() => {
                fill.style.width = `calc(${(left * 100).toFixed(1)}% - 2px)`;
            }));
            return trial;
        }
        function renderTrialEnded(state, trial) {
            document.querySelector('.dd-deck')?.setAttribute('hidden', '');
            const box = document.getElementById('dd-trial-ended');
            if (!box) return;
            box.innerHTML = '';
            const h = document.createElement('h2');
            h.textContent = 'Your seven days are up.';
            const p = document.createElement('p');
            p.textContent = `The trial ended ${formatTrialEnd(trial.ends)}, so the Telegram channels and this dashboard have closed. Nothing was charged, because we never had a card. Your account is still here, and checking out for a founding plan opens it right back up, with the bot walking you into your channels again.`;
            const action = document.createElement('a');
            action.className = 'dd-trial-action';
            action.href = pricingHref(state);
            action.textContent = 'See the founding plans';
            const out = document.createElement('button');
            out.type = 'button'; out.className = 'dd-ended-quiet';
            out.textContent = 'Sign out';
            out.addEventListener('click', () => performSupabaseLogout('login.html'));
            box.append(h, p, action, out);
            box.hidden = false;
        }

        function updateDashboard(state, isStaff) {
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

            /* One access answer for the tape, the feed, and the locks.
             * Signum gets its six and the other five show locked, Vigil
             * gets their pick, staff get the fleet. Staff can add
             * ?view=signum or ?view=vigil to feel the member locks; the
             * module ignores that parameter for everyone else. */
            const access = dashboardAccess({
                isStaff: Boolean(isStaff),
                plan: plan,
                allowedTicker: state.allowedTicker,
                viewAs: new URLSearchParams(location.search).get('view') || ''
            });
            const trial = trialInfo(state);
            if (trial && !trial.ended && !access.isStaff) access.label = 'Trial';
            window.bcsDashboardAccess = access;
            document.dispatchEvent(new CustomEvent('bcs:dashboard-access', { detail: access }));

            const chMap = typeof window.__bcsSignalsChannelMap !== 'undefined' ? window.__bcsSignalsChannelMap : null;
            if (access.isStaff && !access.viewAs) {
                planLabel = plan === 'bundle' ? 'Signum' : plan === 'single' ? 'Vigil' : 'Staff';
                initBcsSignals({ supabase, tickerFilter: null, channelEnabled: chMap });
            } else if (access.plan === 'single' && (state.pendingTickerSelection && !access.viewAs || !access.entitled.length)) {
                planLabel = 'Vigil · Pending selection';
                initBcsSignals({ supabase, tickerFilter: '__NO_ACCESS__', channelEnabled: chMap });
            } else if (access.entitled.length) {
                planLabel = access.plan === 'single' ? `Vigil · ${access.entitled[0]}`
                    : trial && !trial.ended && !access.isStaff
                        ? `Trial · ${trial.daysLeft} ${trial.daysLeft === 1 ? 'day' : 'days'} left`
                        : access.label;
                initBcsSignals({
                    supabase,
                    tickerFilter: access.plan === 'single' ? access.entitled[0] : null,
                    tickerFilters: access.entitled,
                    channelEnabled: chMap
                });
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
            const hide = () => { row.hidden = true; row.innerHTML = ''; };
            if (state.accessRevoked || state.pendingTickerSelection || !state.plan) { hide(); return; }
            try {
                const info = extractTelegramConnect(await invokeMember('get_telegram_link'));
                if (!info || !info.deepLink) { hide(); return; }
                if (info.linked && typeof window.sc2SetTelegramUser === 'function') {
                    window.sc2SetTelegramUser(info.username);
                }
                const trial = trialInfo(state);
                row.classList.toggle('is-linked', Boolean(info.linked));
                row.innerHTML = '';
                const mark = document.createElement('span');
                mark.className = 'dd-tg-mark'; mark.setAttribute('aria-hidden', 'true');
                mark.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M23.91 3.79 20.3 20.84c-.25 1.21-.98 1.5-2 .94l-5.5-4.07-2.66 2.57c-.3.3-.55.56-1.1.56-.72 0-.6-.27-.84-.95L6.3 13.7l-5.45-1.7c-1.18-.35-1.19-1.16.26-1.75l21.26-8.2c.97-.43 1.9.24 1.53 1.73z"/></svg>';
                const copy = document.createElement('div');
                copy.className = 'dd-trial-copy';
                const h = document.createElement('h2');
                const p = document.createElement('p');
                if (info.linked) {
                    /* Linked used to mean hidden, which left a member who
                       missed a channel, or came back after a trial, with
                       no way back in. The bot is the way back in. */
                    h.textContent = info.username ? `Telegram connected · @${String(info.username).replace(/^@/, '')}` : 'Telegram connected';
                    p.textContent = 'Missed a channel, or need a fresh invite? Open the bot and it picks up where you left off, one channel at a time.';
                } else {
                    h.textContent = trial && !trial.ended
                        ? 'Connect Telegram. That is where your eleven engines talk.'
                        : 'Connect Telegram. That is where your alerts land.';
                    p.textContent = 'The bot already knows your account. It walks you into each channel one at a time and checks you off as you join, so there is no pile of links to sort through.';
                }
                copy.append(h, p);
                const action = document.createElement('a');
                action.className = 'dd-tg-action';
                action.href = info.deepLink;
                action.target = '_blank'; action.rel = 'noopener';
                action.textContent = info.linked ? 'Open the bot · rejoin channels' : 'Connect Telegram';
                row.append(mark, copy, action);
                row.hidden = false;
            } catch (_) { hide(); }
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
            const tickers = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD'];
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
                if (!await ensureSession()) return;

                document.getElementById('dd-auth-status').textContent = 'Verifying dashboard access…';
                // Public site settings and channel toggles do not decide
                // access. Start them in parallel, but don't make them block
                // the surface after membership is confirmed.
                const siteDocuments = Promise.all([
                    supabase.from('bcs_site_documents').select('data').eq('id', 'site').abortSignal(AbortSignal.timeout(14000)).maybeSingle(),
                    supabase.from('bcs_site_documents').select('data').eq('id', 'signals').abortSignal(AbortSignal.timeout(14000)).maybeSingle(),
                ]).catch(error => {
                    console.warn('Site documents fetch:', error);
                    return [];
                });
                const [state, staff] = await Promise.all([
                    invokeMember('fetch_state'),
                    isStaffUser(supabase).catch(() => false),
                ]);
                if (!state) throw new Error('Missing membership state.');
                memberState = state;

                const trialAtLoad = trialInfo(state);
                /* The ended screen is only for a trial whose date has
                   passed. The expiry job revokes after that same date, so
                   expired covers both orders, while a trial revoked by
                   hand mid-week falls through to the inactive account
                   path below instead of being told its seven days are up
                   on day three. */
                if (!staff && trialAtLoad && trialAtLoad.ended) {
                    /* An ended trial gets an explanation and the way back,
                       not a silent logout to a login page that says
                       nothing. No signal feed starts, and RLS has already
                       closed the data either way. */
                    const nameEl = document.getElementById('welcomeName');
                    if (nameEl) nameEl.textContent = state.profile?.firstName || 'there';
                    try { sessionStorage.setItem('bcs_nav_plan_label', 'Trial ended'); } catch (_) {}
                    window.BCSUpdateMemberMenu?.({ plan: 'Trial ended' });
                    document.querySelector('nav.nav-premium')?.removeAttribute('inert');
                    document.documentElement.classList.remove('bcs-auth-pending');
                    renderTrialEnded(state, trialAtLoad);
                    return;
                }
                if (!staff && (state.accessRevoked || isEntitlementBlocked(state.entitlementStatus))) {
                    await redirectToInactiveAccount('login.html');
                    return;
                }

                if (shouldSendToWelcomeSetup(state)) {
                    window.location.href = 'welcome-setup.html';
                    return;
                }

                if (staff) {
                    localStorage.setItem('bluechip_is_admin', '1');
                    window.BCSUpdateMemberMenu?.({ showBeta: true });
                    window.dispatchEvent(new Event('adminConfirmed'));
                } else {
                    localStorage.removeItem('bluechip_is_admin');
                    window.BCSUpdateMemberMenu?.({ showBeta: false });
                }

                const name = document.getElementById('welcomeName');
                if (name) name.textContent = state.profile?.firstName || 'there';
                document.querySelector('nav.nav-premium')?.removeAttribute('inert');
                document.documentElement.classList.remove('bcs-auth-pending');
                document.dispatchEvent(new Event('bcs:dashboard-ready'));
                loadSectorFlowPreview();

                const [siteRes, sigRes] = await siteDocuments;
                if (siteRes && !siteRes.error && siteRes.data?.data) {
                    applyAnnouncementBanner(siteRes.data.data);
                }
                window.__bcsSignalsChannelMap = sigRes && !sigRes.error ? sigRes.data?.data || null : null;
                updateDashboard(state, staff);
                if (!staff) renderTrialRow(state);
                renderTelegramConnect(state);
            } catch (error) {
                console.error('Unable to load dashboard:', error);
                const root = document.documentElement;
                if (root.classList.contains('bcs-auth-pending')) {
                    const status = document.getElementById('dd-auth-status');
                    if (status) status.textContent = 'Unable to load your membership. Please refresh.';
                    document.getElementById('dd-auth-heading')?.setAttribute('hidden','');
                    document.getElementById('dd-auth-preview')?.setAttribute('hidden','');
                } else {
                    const banner = document.getElementById('dd-member-error');
                    if (banner) {
                        banner.textContent = 'Could not finish loading the Dashboard. Please refresh.';
                        banner.hidden = false;
                    }
                }
            }
        }

        // Sector Rotation preview card. Read-only, session timeframe, never
        // blocks dashboard init: any error (including tables not provisioned
        // yet) degrades to an honest "Not available" state — no fake data.
        async function loadSectorFlowPreview() {
            const stateEl = document.getElementById('sfp-state');
            const updatedEl = document.getElementById('sfp-updated');
            const rotationEl = document.getElementById('sfp-rotation');

            const fail = (message) => {
                if (stateEl) {stateEl.textContent = message;stateEl.hidden = false;}
                document.dispatchEvent(new CustomEvent('bcs:dashboard-sectors',{detail:{rows:[]}}));
                if (rotationEl) rotationEl.hidden = true;
            };
            try {
                const latest = await supabase
                    .from('sector_flow_snapshots')
                    .select('captured_at')
                    .eq('timeframe', 'session')
                    .order('captured_at', { ascending: false })
                    .limit(1).abortSignal(AbortSignal.timeout(12000));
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
                    .select('sector_name,etf,heat_score,captured_at,data_status,relative_return_pct,market_date')
                    .eq('timeframe', 'session')
                    .eq('captured_at', capturedAt)
                    .limit(PREVIEW_ROW_CAP).abortSignal(AbortSignal.timeout(12000));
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
                if (stateEl) stateEl.hidden = true;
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


        function renderPreviewRotation(rows, capturedAt) {
            const wrap = document.getElementById('sfp-rotation');
            window.bcsDashboardSectorCapture = { rows, capturedAt };
            document.dispatchEvent(new CustomEvent('bcs:dashboard-sectors',{detail:window.bcsDashboardSectorCapture}));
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
                    const el = document.createElement('button');
                    el.type = 'button';
                    el.className = `sfp-dot sfp-dot-${dot.tone}`;
                    el.style.left = `${dot.pct}%`;
                    el.setAttribute('data-sector', dot.sector_name);
                    el.setAttribute('data-heat', String(dot.heat));
                    el.setAttribute('data-tone', dot.tone);
                    el.setAttribute('data-pct', String(dot.pct));
                    el.setAttribute('aria-label', `${dot.sector_name}: ${signedHeatLabel(dot.heat)}, ${dot.tone === 'pos' ? 'Inflow' : dot.tone === 'neg' ? 'Outflow' : 'Quiet'}`);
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


            wrap.hidden = false;
        }

        /* Sector strip tooltip: one shared pill follows the hovered or
         * focused dot. Delegated on the track so dots added by a refresh
         * need no rewiring; a tap focuses the dot and shows the pill. */
        function sfpToneWord(tone) {
            return tone === 'pos' ? 'Inflow' : tone === 'neg' ? 'Outflow' : 'Quiet';
        }

        function attachSfpTooltip() {
            const dotsEl = document.getElementById('sfp-scale-dots');
            const tipEl = document.getElementById('sfp-tip');
            if (!dotsEl || !tipEl) return;
            const showTip = (dot) => {
                const sector = dot.getAttribute('data-sector');
                const heat = Number(dot.getAttribute('data-heat'));
                const tone = dot.getAttribute('data-tone');
                const pct = Number(dot.getAttribute('data-pct'));
                if (!sector || !Number.isFinite(heat) || !Number.isFinite(pct)) return;
                tipEl.textContent = `${sector} · ${signedHeatLabel(heat)} · ${sfpToneWord(tone)}`;
                tipEl.style.left = `${pct}%`;
                tipEl.classList.remove('sfp-tip-left', 'sfp-tip-right');
                if (pct < 8) tipEl.classList.add('sfp-tip-left');
                else if (pct > 92) tipEl.classList.add('sfp-tip-right');
                tipEl.hidden = false;
            };
            const hideTip = () => { tipEl.hidden = true; };
            const dotFromEvent = (e) => (e.target && e.target.closest ? e.target.closest('.sfp-dot') : null);
            dotsEl.addEventListener('mouseover', (e) => {
                const dot = dotFromEvent(e);
                if (dot) showTip(dot);
            });
            dotsEl.addEventListener('mouseout', (e) => {
                if (dotFromEvent(e)) hideTip();
            });
            dotsEl.addEventListener('focusin', (e) => {
                const dot = dotFromEvent(e);
                if (dot) showTip(dot);
            });
            dotsEl.addEventListener('focusout', () => hideTip());
        }

        window.logout = async function () {
            await performSupabaseLogout('index.html');
        };

        window.addEventListener('pageshow', async (e) => {
            if (e.persisted) {
                await ensureSession();
            }
        });

        initDashboard();
