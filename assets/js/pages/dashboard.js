// Guide Picker Modal Logic
    (function () {
        var GUIDES = {
            SPY: {
                color: 'rgba(179,161,125,0.15)',
                textColor: 'var(--primary-gold)',
                signalPage: 'pages/signals/spy-signal.html',
                guides: [
                    { icon: 'pie-chart.svg',    title: 'Economic Data Monitor',   desc: 'CPI, PPI, Fed decisions & GDP -  get ahead of market-moving releases.',    path: 'pages/guides/spy-economic-data.html' },
                    { icon: 'health.svg',    title: 'Fear & Greed / VIX',      desc: 'Monitor the VIX and sentiment index to time your SPY entries.',             path: 'pages/guides/spy-vix.html' },
                    { icon: 'calculator.svg',   title: 'S/R Level Calculator',    desc: 'Key support and resistance zones using pivot points and Fibonacci.',         path: 'pages/guides/spy-support-resistance.html' }
                ]
            },
            TSLA: {
                color: 'rgba(255,102,102,0.12)',
                textColor: '#ff6666',
                signalPage: 'pages/signals/tsla-signal.html',
                guides: [
                    { icon: 'trend-chart.svg',   title: 'Quarterly Financials',     desc: 'Tesla\'s quarterly earnings -  revenue, EPS, and margins -  the biggest recurring catalyst.', path: 'pages/guides/tsla-delivery-production.html' },
                    { icon: 'trend-chart.svg',   title: 'Trend Analyzer',           desc: 'Identify TSLA\'s trend direction and manage volatility in winning trades.',  path: 'pages/guides/tsla-trend-following.html' }
                ]
            },
            META: {
                color: 'rgba(91,158,255,0.12)',
                textColor: '#5b9eff',
                signalPage: 'pages/signals/meta-signal.html',
                guides: [
                    { icon: 'advertising.svg',           title: 'Ad Revenue Tracker',       desc: 'Quarterly ad revenue trends and seasonal patterns that drive big moves.',    path: 'pages/guides/meta-ad-revenue-growth.html' },
                    { icon: 'area-chart.svg',   title: 'Earnings Trading Guide',   desc: 'Position before and after META earnings + the four critical gap levels.',   path: 'pages/guides/meta-earnings-trading.html' },
                    { icon: 'gavel.svg',        title: 'Regulatory News Monitor',  desc: 'EU privacy rulings, antitrust cases & FTC actions that move META.',          path: 'pages/guides/meta-regulatory-news.html' }
                ]
            },
            AAPL: {
                color: 'rgba(179,179,179,0.12)',
                textColor: '#b3b3b3',
                signalPage: 'pages/signals/aapl-signal.html',
                guides: [
                    { icon: 'industry.svg',     title: 'Product Cycles & Suppliers', desc: 'iPhone cycle playbook and key supply-chain signals from TSMC & Foxconn.',  path: 'pages/guides/aapl-product-cycles.html' },
                    { icon: 'trend-chart.svg',   title: 'Orderly Pullbacks Guide',    desc: 'Identify high-probability bounce entries within AAPL\'s structured trends.', path: 'pages/guides/aapl-orderly-pullbacks.html' },
                    { icon: 'eye.svg',          title: 'Options Volume Monitor',     desc: 'Track unusual options activity to spot institutional positioning early.',    path: 'pages/guides/aapl-options-volume.html' }
                ]
            },
            NVDA: {
                color: 'rgba(143,219,47,0.12)',
                textColor: '#8fdb2f',
                signalPage: 'pages/signals/nvda-signal.html',
                guides: [
                    { icon: 'robot.svg',        title: 'AI & Sector Tracker',      desc: 'AI news, compute demand, NVIDIA partnerships & SMH sector correlation.',    path: 'pages/guides/nvda-ai-sector-news.html' },
                    { icon: 'calendar.svg', title: 'Earnings Calendar',        desc: 'NVDA earnings history and typical post-earnings move size.',                  path: 'pages/guides/nvda-earnings-history.html' },
                    { icon: 'area-chart.svg',   title: 'Parabolic Move Guide',     desc: 'Manage entries and exits during NVDA\'s characteristic parabolic phases.',   path: 'pages/guides/nvda-parabolic-moves.html' }
                ]
            },
            AMZN: {
                color: 'rgba(255,170,51,0.12)',
                textColor: '#ffaa33',
                signalPage: 'pages/signals/amzn-signal.html',
                guides: [
                    { icon: 'cloud.svg',        title: 'AWS News Tracker',         desc: 'Monitor AWS announcements and cloud revenue trends driving AMZN moves.',     path: 'pages/guides/amzn-aws-news.html' },
                    { icon: 'cart.svg', title: 'Prime Day Calendar',      desc: 'Annual Prime Day history and typical AMZN price behaviour around events.',   path: 'pages/guides/amzn-prime-day.html' },
                    { icon: 'layers.svg',  title: 'Support/Resistance Zones', desc: 'Key structural price zones where AMZN consistently finds buyers or sellers.', path: 'pages/guides/amzn-support-resistance.html' }
                ]
            }
        };

        window.openGuideModal = function (ticker) {
            var data   = GUIDES[ticker];
            if (!data) return;
            // Badge
            var badge = document.getElementById('guideModalBadge');
            badge.textContent        = ticker;
            badge.style.background   = data.color;
            badge.style.color        = data.textColor;

            // Guide rows
            var list = document.getElementById('guideModalList');
            list.innerHTML = data.guides.map(function (g) {
                return '<a class="guide-modal-item" href="' + g.path + '">' +
                    '<div class="guide-modal-icon"><img class="bcs-icon" src="/assets/icons/' + g.icon + '" width="24" height="24" alt="" aria-hidden="true"></div>' +
                    '<div class="guide-modal-info">' +
                        '<strong>' + g.title + '</strong>' +
                        '<span>' + g.desc + '</span>' +
                    '</div>' +
                    '<img class="bcs-icon guide-modal-arrow" src="/assets/icons/chevron-right.svg" width="24" height="24" alt="" aria-hidden="true">' +
                '</a>';
            }).join('');

            // Footer signal-page link
            document.getElementById('guideModalSignalLink').href = data.signalPage;

            // Show
            document.getElementById('guideModal').classList.add('open');
            document.body.style.overflow = 'hidden';
        };

        /* Guides exist for the original six only. The channel carousel hides
           its View Guide button on channels with no guides. */
        window.channelHasGuides = function (ticker) {
            return !!GUIDES[ticker];
        };

        window.closeGuideModal = function () {
            document.getElementById('guideModal').classList.remove('open');
            document.body.style.overflow = '';
        };

        window.handleBackdropClick = function (e) {
            if (e.target === document.getElementById('guideModal')) {
                closeGuideModal();
            }
        };

        // Close on Escape key
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeGuideModal();
        });
    })();

// Hero meta: date, greeting, US equity session (NYSE regular hours, ET)
    (function () {
        var searchMenu = document.querySelector('.sig-search-menu');
        if (!searchMenu || !window.matchMedia) return;
        var searchTrigger = searchMenu.querySelector('.sig-search-trigger');
        var mobileSearch = window.matchMedia('(max-width: 520px)');
        function syncSearchDisclosure() {
            searchMenu.classList.remove('is-open');
            if (searchTrigger) searchTrigger.setAttribute('aria-expanded', 'false');
        }
        syncSearchDisclosure();
        if (searchTrigger) {
            searchTrigger.addEventListener('click', function () {
                if (!mobileSearch.matches) return;
                var isOpen = searchMenu.classList.toggle('is-open');
                searchTrigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                if (isOpen) {
                    var input = searchMenu.querySelector('input');
                    if (input) input.focus();
                }
            });
        }
        if (mobileSearch.addEventListener) mobileSearch.addEventListener('change', syncSearchDisclosure);
        else if (mobileSearch.addListener) mobileSearch.addListener(syncSearchDisclosure);
    })();

// Hero meta: date, greeting, US equity session (NYSE regular hours, ET)
    (function () {
        var TZ = 'America/New_York';

        function nyWeekdayAndMinutes(d) {
            var wd = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(d);
            var parts = new Intl.DateTimeFormat('en-US', {
                timeZone: TZ,
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(d);
            var H = 0, M = 0;
            for (var i = 0; i < parts.length; i++) {
                if (parts[i].type === 'hour') H = parseInt(parts[i].value, 10);
                if (parts[i].type === 'minute') M = parseInt(parts[i].value, 10);
            }
            return { wd: wd, mins: H * 60 + M };
        }

        function nyseSessionCountdown(d) {
            var x = nyWeekdayAndMinutes(d);
            var weekend = x.wd === 'Sat' || x.wd === 'Sun';
            var openM  = 9 * 60 + 30;
            var powerM = 15 * 60;
            var closeM = 16 * 60;
            function fmt(m) { var h = Math.floor(m / 60), mm = m % 60; return h > 0 ? h + 'h ' + mm + 'm' : mm + 'm'; }
            if (weekend)           return { text: 'Weekend · Closed', color: '' };
            if (x.mins < openM)    return { text: 'Opens in ' + fmt(openM - x.mins), color: '' };
            if (x.mins >= closeM)  return { text: 'After Hours', color: '' };
            if (x.mins >= powerM)  return { text: 'Power Hour · ' + fmt(closeM - x.mins) + ' left', color: '#f97316' };
            return { text: 'Closes in ' + fmt(closeM - x.mins), color: '#4ade80' };
        }

        function nyseSessionState(d) {
            var x = nyWeekdayAndMinutes(d);
            var weekend = x.wd === 'Sat' || x.wd === 'Sun';
            var openM = 9 * 60 + 30;
            var closeM = 16 * 60;
            if (weekend)          return { code: 'weekend', label: 'Weekend', mins: x.mins };
            if (x.mins < openM)   return { code: 'pre', label: 'Pre-market', mins: x.mins };
            if (x.mins >= closeM) return { code: 'after', label: 'After Hours', mins: x.mins };
            return { code: 'open', label: 'Market Open', mins: x.mins };
        }

        /* Maps ET minutes onto the rail. The five marks are evenly spaced, so each
           real-time segment (4:00-9:30, 9:30-12:45, 12:45-3:00, 3:00-4:00) maps to
           an even 25% of the width to keep the cursor aligned with the labels. */
        function sessRailPct(mins) {
            var pts = [4 * 60, 9 * 60 + 30, 12 * 60 + 45, 15 * 60, 16 * 60];
            if (mins <= pts[0]) return 0;
            if (mins >= pts[4]) return 100;
            for (var i = 0; i < 4; i++) {
                if (mins < pts[i + 1]) {
                    return (i + (mins - pts[i]) / (pts[i + 1] - pts[i])) * 25;
                }
            }
            return 100;
        }

        function paintHeroMeta() {
            var now = new Date();
            var dashDate = document.getElementById('dashDate');
            var marketLabel = document.getElementById('marketLabel');
            var marketDot = document.getElementById('marketDot');
            var greetingText = document.getElementById('greetingText');

            if (dashDate) {
                dashDate.textContent = now.toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                });
            }

            var h = now.getHours();
            if (greetingText) {
                if (h < 12) greetingText.textContent = 'Good Morning';
                else if (h < 17) greetingText.textContent = 'Good Afternoon';
                else greetingText.textContent = 'Good Evening';
            }

            /* Session chip */
            var st = nyseSessionState(now);
            var stateColors = {
                pre: '#e8c66a',
                open: '#7adf85',
                after: 'rgba(255,255,255,0.6)',
                weekend: 'rgba(255,255,255,0.6)'
            };
            if (marketLabel) {
                marketLabel.textContent = st.label;
                marketLabel.style.color = stateColors[st.code];
            }
            if (marketDot) {
                marketDot.classList.remove('open', 'closed', 'pre');
                marketDot.classList.add(st.code === 'open' ? 'open' : (st.code === 'pre' ? 'pre' : 'closed'));
            }

            var countdown = nyseSessionCountdown(now);
            /* Session rail: fill, cursor, and active mark */
            var railWrap = document.getElementById('sessRailWrap');
            if (railWrap) {
                var fill = document.getElementById('sessRailFill');
                var cursor = document.getElementById('sessRailCursor');
                var marks = document.querySelectorAll('#sessRailMarks .dmc-session-mark');
                var isWeekend = st.code === 'weekend';
                railWrap.classList.toggle('closed', isWeekend);
                var pct = isWeekend ? 0 : sessRailPct(st.mins);
                if (fill) fill.style.width = pct + '%';
                if (cursor) cursor.style.left = pct + '%';
                var openM = 9 * 60 + 30, midM = 12 * 60 + 45, powM = 15 * 60, closeM = 16 * 60;
                var idx = isWeekend ? -1
                    : st.mins < openM ? 0
                    : st.mins < midM ? 1
                    : st.mins < powM ? 2
                    : st.mins < closeM ? 3 : 4;
                for (var i = 0; i < marks.length; i++) marks[i].classList.toggle('now', i === idx);
            }

            /* Populate market countdown in quick-stats strip */
            var qstatSince = document.getElementById('qstatSince');
            if (qstatSince) {
                qstatSince.textContent = countdown.text;
                qstatSince.style.color = countdown.color || 'rgba(255,255,255,0.72)';
            }
            var qstatSinceMobile = document.getElementById('qstatSinceMobile');
            if (qstatSinceMobile) {
                qstatSinceMobile.textContent = countdown.text;
                qstatSinceMobile.style.color = countdown.color || 'rgba(255,255,255,0.72)';
            }
        }

        /* ─── Signal Channels: per-ticker week count, win rate, recent signals ─── */
        var SC_CHANNELS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'BABA', 'NFLX', 'AMD', 'QQQ', 'AVGO', 'PLTR', 'COIN', 'JPM', 'ORCL'];

        function scParseTs(ts) {
            if (!ts) return null;
            var d = new Date(ts + (typeof ts === 'string' && ts.length === 19 ? 'Z' : ''));
            return isNaN(d.getTime()) ? null : d;
        }

        function scDir(s) {
            var t = (s.contract && s.contract.type ? s.contract.type : 'call').toLowerCase();
            return t.indexOf('put') !== -1 ? 'put' : 'call';
        }

        /* A TP stamp only counts when its touch price was recorded with it, and
           never when the trade's own close verdict says the setup failed before
           a target was banked. Same rule as track-record-app.js and
           signal-history-app.js — keep the three in sync. */
        function scFailedSetupExit(s) {
            var reason = String(s.exit_reason || '').trim().toLowerCase();
            return reason === 'initial stop hit' || reason === 'next-day continuation failed';
        }
        function scTpHit(s) {
            if (scFailedSetupExit(s)) return false;
            var lower = String(s.status || 'Open').toLowerCase();
            return (!!s.tp1_at && s.tp1_price != null)
                || (!!s.tp2_at && s.tp2_price != null)
                || lower.indexOf('tp') !== -1;
        }

        /* Outcome: TP hit or favorable exit = win, stop or unfavorable exit = loss */
        function scStatusInfo(s) {
            var lower   = String(s.status || 'Open').toLowerCase();
            var entry   = parseFloat(s.price);
            var exit    = s.exit_price != null ? parseFloat(s.exit_price) : null;
            var dir     = scDir(s);
            var tpHit   = scTpHit(s);
            var stopped = lower.indexOf('stop') !== -1;
            var closed  = lower === 'closed' || s.closed_at != null || exit != null;
            var terminal = tpHit || stopped || closed;
            var win = null;
            if (tpHit) win = true;
            else if (stopped) win = false;
            else if (exit != null && !isNaN(entry)) win = (dir === 'put') ? exit < entry : exit > entry;
            var label, cls;
            if (!terminal)        { label = 'Open';   cls = 'open'; }
            else if (win === true)  {
                var reasonLower = String(s.exit_reason || '').toLowerCase();
                /* TP3 is the close itself, so the engine never stamps a
                 * tp3_at: the exit reason "TP3 Final Target" is the only
                 * record of it. Without this branch every TP3 close
                 * reads as TP2 Hit, because tp2_at is set. */
                var tp3Confirmed = !scFailedSetupExit(s) && (reasonLower.indexOf('tp3') !== -1 || !!s.tp3_at);
                var tp2Confirmed = !scFailedSetupExit(s) && !!s.tp2_at && s.tp2_price != null;
                label = tp3Confirmed ? 'TP3 Hit' : tp2Confirmed ? 'TP2 Hit' : (tpHit ? 'TP1 Hit' : 'Closed +');
                cls = 'win';
            }
            else if (win === false) { label = stopped ? 'Stopped' : 'Closed −'; cls = 'loss'; }
            else                    { label = 'Closed'; cls = ''; }
            return { terminal: terminal, win: win, label: label, cls: cls };
        }

        /* ── Recent-trade rows: real trade info + expandable entry/exit reasoning ── */
        var _scOpenTrades = {};   // signal id → true (reason panel expanded, survives re-renders)

        function scEsc(v) {
            return String(v == null ? '' : v)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }

        function scMoney(v) {
            var n = parseFloat(v);
            return isNaN(n) ? '' : '$' + n.toFixed(2);
        }

        function scContractLabel(s) {
            var c = s.contract || {};
            var side = scDir(s) === 'put' ? 'Put' : 'Call';
            if (c.strike == null) return side;
            return '$' + parseFloat(c.strike) + ' ' + side;
        }

        function scExpLabel(exp) {
            if (!exp) return '';
            var d = new Date(exp + 'T12:00:00');
            return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }

        function scTradeRow(s) {
            var dir = scDir(s);
            var info = scStatusInfo(s);
            var d = scParseTs(s.timestamp);
            var dateStr = d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
            var c = s.contract || {};
            var bits = [];
            if (scMoney(c.premium)) bits.push(scMoney(c.premium) + ' prem');
            if (scExpLabel(c.expiration)) bits.push('Exp ' + scExpLabel(c.expiration));
            if (s.exit_price != null && scMoney(s.exit_price)) bits.push('Exit ' + scMoney(s.exit_price));
            var sid = s.id != null ? String(s.id) : '';
            var open = !!(sid && _scOpenTrades[sid]);

            var story = window.BCSSignalStory || null;
            var entry = story ? story.entry(s) : null;
            var exit  = story ? story.exit(s) : null;

            var entryHtml = entry
                ? '<p class="sc-trade-story">' + scEsc(entry.text) + '</p>' +
                  '<span class="sc-trade-fence">' + (entry.ai
                      ? 'AI-generated context · may contain inaccuracies'
                      : 'Derived from the signal&#8217;s logged entry data') + '</span>'
                : '<p class="sc-trade-story muted">Entry context is not available for this signal.</p>';
            var exitHtml = exit
                ? '<p class="sc-trade-story">' + scEsc(exit.text) + '</p>' +
                  '<span class="sc-trade-fence">Derived from the Algo&#8217;s logged exit data</span>'
                : '<p class="sc-trade-story muted">Position is still open. The exit reasoning appears here once the Algo closes it.</p>';

            return '<div class="sc-trade' + (open ? ' expanded' : '') + '" data-sid="' + scEsc(sid) + '">' +
                '<button type="button" class="sc-trade-head" aria-expanded="' + (open ? 'true' : 'false') + '">' +
                    '<span class="sc-recent-dir ' + dir + '">' + dir.toUpperCase() + '</span>' +
                    '<span class="sc-trade-contract">' + scEsc(scContractLabel(s)) + '</span>' +
                    '<span class="sc-trade-meta">' + scEsc(bits.join(' · ')) + '</span>' +
                    '<span class="sc-recent-status ' + info.cls + '">' + scEsc(info.label) + '</span>' +
                    '<span class="sc-recent-date">' + scEsc(dateStr) + '</span>' +
                    '<img class="bcs-icon sc-trade-chev" src="/assets/icons/chevron-down.svg" width="24" height="24" alt="" aria-hidden="true">' +
                '</button>' +
                '<div class="sc-trade-expand">' +
                    '<div class="sc-trade-reason">' +
                        '<div class="sc-trade-reason-label">Why we entered</div>' + entryHtml +
                    '</div>' +
                    '<div class="sc-trade-reason">' +
                        '<div class="sc-trade-reason-label">Why we exited</div>' + exitHtml +
                    '</div>' +
                '</div>' +
            '</div>';
        }

        /* Detail panel for the selected carousel channel lives in .sc2-detail-slot, not inside .stock-row */
        function scChannelDetailScope(tk) {
            var row = document.querySelector('.stock-row[data-ticker="' + tk + '"]');
            if (!row) return null;
            if (row.classList.contains('sc2-selected')) {
                var slot = document.querySelector('.sc2-detail-slot');
                if (slot && slot.firstElementChild) return slot;
            }
            return row.querySelector('.stock-row-detail') || row;
        }

        /* Called by backend-signals.js on every signal refresh (window.renderHeroSignals hook) */
        window.renderHeroSignals = function (signals) {
            signals = signals || [];
            var now = new Date();
            var weekStart = new Date(now);
            weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
            weekStart.setHours(0, 0, 0, 0);

            SC_CHANNELS.forEach(function (tk) {
                var scope = scChannelDetailScope(tk);
                if (!scope) return;
                var mine = signals.filter(function (s) { return String(s.stock || '').toUpperCase() === tk; });

                var week = mine.filter(function (s) { var d = scParseTs(s.timestamp); return d && d >= weekStart; }).length;

                var terminal = 0, wins = 0;
                mine.forEach(function (s) {
                    var i = scStatusInfo(s);
                    if (i.terminal && i.win !== null) { terminal++; if (i.win) wins++; }
                });
                var wr = terminal ? Math.round(wins / terminal * 100) : null;

                var recent = mine.slice().sort(function (a, b) {
                    var da = scParseTs(a.timestamp), db = scParseTs(b.timestamp);
                    return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
                }).slice(0, 3);

                var weekEl = scope.querySelector('[data-week]');
                if (weekEl) weekEl.textContent = week;

                var wrEl  = scope.querySelector('[data-winrate]');
                var wrSub = scope.querySelector('[data-winsub]');
                if (wrEl) {
                    wrEl.textContent = wr != null ? wr + '%' : '—';
                    wrEl.className = 'sc-stat-val' + (wr != null ? (wr >= 50 ? ' pos' : ' neg') : '');
                }
                if (wrSub) wrSub.textContent = terminal ? (wins + ' / ' + terminal + ' closed') : 'No closed trades';

                var recentEl = scope.querySelector('[data-recent]');
                if (recentEl) {
                    if (!recent.length) {
                        recentEl.innerHTML = '<div class="sc-recent-empty">No signals yet for ' + tk + '</div>';
                    } else {
                        recentEl.innerHTML = recent.map(scTradeRow).join('');
                    }
                }
            });
        };

        /* Expand/collapse a channel row (ignore clicks on its action buttons).
           Routes through sc2SelectChannel so the View Guide button follows
           the row that was just opened: on mobile the guide button otherwise
           stays stuck on the first channel, since tapping a row never
           selects it. Falls back to a plain toggle if the channels script
           is not loaded. */
        document.addEventListener('click', function (e) {
            var main = e.target.closest('.stock-row-main');
            if (!main) return;
            if (e.target.closest('button, a, [data-telegram-button]')) return;
            var row = main.closest('.stock-row');
            if (row && !row.classList.contains('row-locked')) {
                if (typeof window.sc2SelectChannel === 'function') window.sc2SelectChannel(row.dataset.ticker);
                else row.classList.toggle('expanded');
            }
        });

        /* View Guide button inside a channel's detail (under Recent Signals).
           Delegated, so it works wherever the detail lives: in the row on
           mobile, or reparented into the slot on desktop. The row handler
           above already ignores clicks on buttons, so this never toggles
           the row. */
        document.addEventListener('click', function (e) {
            var btn = e.target.closest('.sc-guide-btn');
            if (!btn) return;
            if (typeof window.openGuideModal === 'function') window.openGuideModal(btn.dataset.ticker);
        });

        /* Expand/collapse a recent-trade row (delegated: the detail panel is
           reparented into .sc2-detail-slot when a channel is selected) */
        document.addEventListener('click', function (e) {
            var head = e.target.closest('.sc-trade-head');
            if (!head) return;
            var trade = head.closest('.sc-trade');
            if (!trade) return;
            var nowOpen = !trade.classList.contains('expanded');
            trade.classList.toggle('expanded', nowOpen);
            head.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
            var sid = trade.getAttribute('data-sid');
            if (sid) {
                if (nowOpen) _scOpenTrades[sid] = true;
                else delete _scOpenTrades[sid];
            }
        });

        document.addEventListener('DOMContentLoaded', function () {
            paintHeroMeta();
            setInterval(paintHeroMeta, 60 * 1000);
        });
    })();
