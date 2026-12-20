        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { isStaffUser, redirectToLogin, performSupabaseLogout } from '/assets/js/supabase-auth-check.js';
        import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
        import { LIVE_TICKERS, SIGNUM_TICKERS } from '/assets/js/tickers.js';

        let supabase = null;

        /* ── State ── */
        let allUsers        = [];
        let currentFilter   = 'all';
        let pendingDeleteId = null;

        /* Server-side pagination for the entitlements table.
           Rows are fetched a page at a time and appended to allUsers; the existing
           client-side search/filter continues to run over the accumulated set. */
        const USERS_PAGE_SIZE = 50;
        let usersPageOffset   = 0;   // next .range() start index
        let usersHasMore      = true;
        let usersTotalCount   = null; // exact total from a head-only count query
        let usersLoadingMore  = false;
        // Explicit column list: exactly the fields loadUsers()/renderTable()/the edit
        // and update paths read, plus the primary key. Kept deliberately wider than
        // strictly proven (created_at/updated_at) since the render reads a joined date.
        const USERS_SELECT_COLS = 'id,user_id,email,plan,plan_key,allowed_ticker,entitlement_status,fulfillment_status,created_at,updated_at';
        const TELEGRAM_LINKS_SELECT_COLS = 'id,user_id,email,telegram_user_id,telegram_username,status,linked_at,created_at,updated_at';
        const TELEGRAM_PAGE_SIZE = 50;

        let telegramLinkByUserId = new Map();
        let telegramLinkByEmail = new Map();
        let allTelegramLinks = [];
        let telegramPageOffset = 0;
        let telegramHasMore = true;
        let telegramLoadingMore = false;
        let telegramFilter = 'all';
        let telegramLinksLoaded = false;

        async function ensureSupabase() {
            if (!supabase) supabase = await getSupabase();
            return supabase;
        }

        async function guardAdmin() {
            await ensureSupabase();
            const { data: sess } = await supabase.auth.getSession();
            if (!sess?.session) {
                redirectToLogin('login.html');
                return false;
            }
            const ok = await isStaffUser(supabase);
            if (!ok) {
                alert('Access denied. Your user must be in public.bcs_site_staff.');
                await performSupabaseLogout('login.html');
                return false;
            }
            return true;
        }

        (async function initAdmin() {
            if (!(await guardAdmin())) return;
            // Auth passed — reveal the panel hidden by the synchronous gate in <head>.
            // Redirect paths in guardAdmin() navigate away with content still hidden,
            // so the admin skeleton never paints for a non-staff visitor.
            document.documentElement.classList.remove('bcs-auth-pending');
            loadUsers();
            loadAllSettings();
            loadRoadmapMilestones();
            loadFAQItems();
            loadBriefingsAdmin();
        })();

        /* ─────────────────────────────────────────────
           THE BRIEFING DESK — author / publish briefings
        ───────────────────────────────────────────── */
        const bfEditionLabel = { morning: 'Morning', postmarket: 'Post-Market' };
        const bfEscape = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
        ));
        function bfSlugify(s) {
            return String(s || '').toLowerCase().trim()
                .replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 80);
        }
        function bfExtractTickerBiases(body) {
            const text = String(body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            const out = {};
            const re = /-?\s*([A-Z]{2,6})\s*:\s*(Bullish|Bearish|Neutral)\s*[—–-]\s*([^-]+?)(?=\s*-?\s*[A-Z]{2,6}\s*:|$)/gi;
            let m;
            while ((m = re.exec(text)) !== null) {
                out[m[1].toUpperCase()] = {
                    bias: m[2].charAt(0).toUpperCase() + m[2].slice(1).toLowerCase(),
                    note: m[3].trim()
                };
            }
            return out;
        }
        function bfSetMsg(text, ok) {
            const el = document.getElementById('bfMsg');
            el.textContent = text || '';
            el.style.color = ok ? 'var(--success-green, #6fbf52)' : 'var(--danger-red)';
            el.style.display = text ? 'block' : 'none';
        }
        function bfOpenEditor(row) {
            document.getElementById('bfEditorCard').style.display = 'block';
            document.getElementById('bfEditorTitle').textContent = row ? 'Edit Briefing' : 'New Briefing';
            document.getElementById('bfId').value      = row ? row.id : '';
            document.getElementById('bfTitle').value    = row ? (row.title || '') : '';
            document.getElementById('bfEdition').value  = row ? (row.edition || 'morning') : 'morning';
            document.getElementById('bfIssue').value    = row && row.issue_no != null ? row.issue_no : '';
            document.getElementById('bfRead').value     = row && row.read_minutes != null ? row.read_minutes : '';
            document.getElementById('bfTickers').value  = row && row.tickers ? row.tickers.join(', ') : '';
            document.getElementById('bfSlug').value     = row ? (row.slug || '') : '';
            document.getElementById('bfDek').value      = row ? (row.dek || '') : '';
            document.getElementById('bfBody').value     = row ? (row.body || '') : '';
            document.getElementById('bfStatus').value   = row ? (row.status || 'draft') : 'draft';
            bfSetMsg('');
            document.getElementById('bfEditorCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        function bfCloseEditor() {
            document.getElementById('bfEditorCard').style.display = 'none';
            document.getElementById('bfForm').reset();
            document.getElementById('bfId').value = '';
        }

        async function loadBriefingsAdmin() {
            const list = document.getElementById('bfList');
            try {
                await ensureSupabase();
                const { data, error } = await supabase
                    .from('briefing_desk')
                    .select('id, slug, edition, issue_no, title, dek, body, tickers, read_minutes, status, published_at, sent_at, recipients_count')
                    .order('published_at', { ascending: false, nullsFirst: false })
                    .order('created_at', { ascending: false });
                if (error) throw error;
                if (!data || !data.length) {
                    list.innerHTML = '<p style="color:rgba(255,255,255,0.35);font-size:0.85rem;">No briefings yet. Click <strong>New Briefing</strong> to write the first one.</p>';
                    return;
                }
                list.innerHTML = data.map(b => {
                    const date = b.published_at ? new Date(b.published_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
                    const live = b.status === 'published';
                    return `<div style="display:flex;align-items:center;gap:0.9rem;padding:0.8rem 0;border-bottom:1px solid rgba(255,255,255,0.06);flex-wrap:wrap;">
                        <span style="font-family:'IBM Plex Mono',monospace;font-size:0.62rem;letter-spacing:0.06em;padding:2px 8px;border-radius:4px;text-transform:uppercase;${live ? 'color:#6fbf52;border:1px solid rgba(111,191,82,0.4);' : 'color:#9aa0aa;border:1px solid rgba(255,255,255,0.15);'}">${live ? 'Live' : 'Draft'}</span>
                        <span style="flex:1;min-width:200px;">
                            <span style="display:block;color:#fff;font-weight:600;font-size:0.92rem;">${bfEscape(b.title)}</span>
                            <span style="font-size:0.72rem;color:rgba(255,255,255,0.4);">${bfEscape(bfEditionLabel[b.edition] || b.edition)} &middot; ${date}${b.issue_no ? ' &middot; No. ' + bfEscape(b.issue_no) : ''}</span>
                        </span>
                        <button type="button" class="filter-pill bf-edit" data-id="${bfEscape(b.id)}"><i class="fas fa-pen"></i> Edit</button>
                        ${live
                            ? `<button type="button" class="filter-pill bf-toggle" data-id="${bfEscape(b.id)}" data-to="draft">Unpublish</button>`
                            : `<button type="button" class="filter-pill bf-toggle" data-id="${bfEscape(b.id)}" data-to="published">Publish</button>`}
                        ${live
                            ? (b.sent_at
                                ? `<button type="button" class="filter-pill bf-send" data-id="${bfEscape(b.id)}" data-slug="${bfEscape(b.slug)}" data-resend="1"><i class="fas fa-check" style="color:#6fbf52;"></i> Sent${b.recipients_count != null ? ' (' + bfEscape(b.recipients_count) + ')' : ''} &middot; Resend</button>`
                                : `<button type="button" class="filter-pill bf-send" data-id="${bfEscape(b.id)}" data-slug="${bfEscape(b.slug)}"><i class="fas fa-paper-plane"></i> Send to subscribers</button>`)
                            : ''}
                        <button type="button" class="filter-pill bf-del" data-id="${bfEscape(b.id)}" style="color:var(--danger-red);"><i class="fas fa-trash"></i></button>
                    </div>`;
                }).join('');
                list._rows = data;
            } catch (err) {
                list.innerHTML = '<p style="color:var(--danger-red);font-size:0.85rem;">Could not load briefings. The migration may not be applied yet.</p>';
            }
        }

        document.getElementById('bfNewBtn').addEventListener('click', () => bfOpenEditor(null));
        document.getElementById('bfCancelBtn').addEventListener('click', bfCloseEditor);

        document.getElementById('bfList').addEventListener('click', async (e) => {
            const editBtn = e.target.closest('.bf-edit');
            const toggleBtn = e.target.closest('.bf-toggle');
            const sendBtn = e.target.closest('.bf-send');
            const delBtn = e.target.closest('.bf-del');
            const rows = document.getElementById('bfList')._rows || [];
            if (editBtn) {
                const row = rows.find(r => String(r.id) === editBtn.dataset.id);
                if (row) bfOpenEditor(row);
            } else if (sendBtn) {
                const slug = sendBtn.dataset.slug;
                const resend = sendBtn.dataset.resend === '1';
                if (!confirm(resend
                    ? 'This briefing was already emailed. Re-send it to all active subscribers now?'
                    : 'Email this briefing to all active subscribers now?')) return;
                const label = sendBtn.innerHTML;
                sendBtn.disabled = true;
                sendBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending…';
                try {
                    await ensureSupabase();
                    const { data, error } = await supabase.functions.invoke('briefing-desk-send', {
                        body: resend ? { slug, force: true } : { slug }
                    });
                    if (error) throw error;
                    if (data && data.ok) {
                        alert(data.recipients === 0
                            ? 'Sent — but there are no active subscribers for this edition yet.'
                            : 'Sent to ' + data.recipients + ' subscriber' + (data.recipients === 1 ? '' : 's') + '.'
                              + (data.failed ? ' ' + data.failed + ' failed.' : ''));
                    } else if (data && data.skipped) {
                        alert('Already sent on ' + new Date(data.sent_at).toLocaleString() + '.');
                    } else {
                        throw new Error((data && (data.error || (data.errors && data.errors.join('; ')))) || 'Send failed.');
                    }
                    loadBriefingsAdmin();
                } catch (err) {
                    alert('Could not send: ' + (err.message || err));
                    sendBtn.disabled = false;
                    sendBtn.innerHTML = label;
                }
            } else if (toggleBtn) {
                const to = toggleBtn.dataset.to;
                toggleBtn.disabled = true;
                try {
                    await ensureSupabase();
                    const patch = { status: to };
                    if (to === 'published') {
                        const row = rows.find(r => String(r.id) === toggleBtn.dataset.id);
                        if (!row || !row.published_at) patch.published_at = new Date().toISOString();
                    }
                    const { error } = await supabase.from('briefing_desk').update(patch).eq('id', toggleBtn.dataset.id);
                    if (error) throw error;
                    loadBriefingsAdmin();
                } catch (err) { alert('Could not update: ' + (err.message || err)); toggleBtn.disabled = false; }
            } else if (delBtn) {
                if (!confirm('Delete this briefing permanently?')) return;
                try {
                    await ensureSupabase();
                    const { error } = await supabase.from('briefing_desk').delete().eq('id', delBtn.dataset.id);
                    if (error) throw error;
                    loadBriefingsAdmin();
                } catch (err) { alert('Could not delete: ' + (err.message || err)); }
            }
        });

        document.getElementById('bfForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const saveBtn = document.getElementById('bfSaveBtn');
            const title = document.getElementById('bfTitle').value.trim();
            if (!title) { bfSetMsg('Title is required.'); return; }
            let slug = document.getElementById('bfSlug').value.trim();
            if (!slug) slug = bfSlugify(title);
            const status = document.getElementById('bfStatus').value;
            const issue = document.getElementById('bfIssue').value;
            const read = document.getElementById('bfRead').value;
            const tickers = document.getElementById('bfTickers').value
                .split(',').map(t => t.trim().toUpperCase()).filter(Boolean);
            const bodyRaw = document.getElementById('bfBody').value || null;
            const payload = {
                slug,
                edition: document.getElementById('bfEdition').value,
                issue_no: issue ? parseInt(issue, 10) : null,
                read_minutes: read ? parseInt(read, 10) : null,
                title,
                dek: document.getElementById('bfDek').value.trim() || null,
                body: bodyRaw,
                tickers,
                ticker_biases: bfExtractTickerBiases(bodyRaw),
                status
            };
            const id = document.getElementById('bfId').value;
            saveBtn.disabled = true;
            bfSetMsg('Saving…', true);
            try {
                await ensureSupabase();
                let error;
                if (id) {
                    if (status === 'published') {
                        const prev = (document.getElementById('bfList')._rows || []).find(r => String(r.id) === id);
                        if (!prev || !prev.published_at) payload.published_at = new Date().toISOString();
                    }
                    ({ error } = await supabase.from('briefing_desk').update(payload).eq('id', id));
                } else {
                    if (status === 'published') payload.published_at = new Date().toISOString();
                    ({ error } = await supabase.from('briefing_desk').insert(payload));
                }
                if (error) {
                    if (error.code === '23505') { bfSetMsg('That slug is already used. Choose a different one.'); }
                    else { throw error; }
                } else {
                    bfSetMsg('Saved.', true);
                    bfCloseEditor();
                    loadBriefingsAdmin();
                }
            } catch (err) {
                bfSetMsg('Could not save: ' + (err.message || err));
            } finally {
                saveBtn.disabled = false;
            }
        });

        window.logout = async function () {
            await performSupabaseLogout('index.html');
        };

        window.addEventListener('pageshow', async (e) => {
            if (!e.persisted) return;
            await ensureSupabase();
            const { data } = await supabase.auth.getSession();
            if (!data?.session) { redirectToLogin('login.html'); return; }
        });

        /* ── Tabs ── */
        document.querySelectorAll('.admin-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
                document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById('panel-' + btn.dataset.tab).classList.add('active');
                if (btn.dataset.tab === 'telegram' && !telegramLinksLoaded) {
                    loadTelegramLinks();
                }
            });
        });

        /* ─────────────────────────────────────────────
           LOAD USERS
        ───────────────────────────────────────────── */
        /* DB check constraint allows: active, pending_channel_selection, provisioning_failed, revoked */
        function formatSubscriptionStatus(dbStatus) {
            const s = String(dbStatus || '').toLowerCase();
            if (s === 'active') return 'Premium Active';
            if (s === 'pending_channel_selection') return 'Pending';
            return 'Inactive';
        }
        function subscriptionStatusToDb(uiLabel) {
            // Exact labels. "Inactive" contains "active", so the old
            // substring check saved every member active and admin could
            // not revoke anybody from this form at all.
            const raw = String(uiLabel || '').trim().toLowerCase();
            if (raw === 'premium active' || raw === 'active') return 'active';
            if (raw === 'pending') return 'pending_channel_selection';
            return 'revoked';
        }

        function normalizeAdminEmail(value) {
            return String(value || '').trim().toLowerCase();
        }

        function formatTelegramAdminDisplay(link) {
            if (!link) {
                return {
                    label: 'Not connected',
                    chipClass: 'tg-none',
                    sub: '',
                };
            }
            const status = String(link.status || '').toLowerCase();
            const hasId = link.telegram_user_id != null && link.telegram_user_id !== '';
            const username = String(link.telegram_username || '').trim();

            if (status === 'linked' && hasId) {
                if (username) {
                    return {
                        label: '@' + username,
                        chipClass: 'tg-linked',
                        sub: 'Linked',
                    };
                }
                return {
                    label: 'Linked, no username',
                    chipClass: 'tg-linked',
                    sub: 'ID ' + String(link.telegram_user_id),
                };
            }
            if (status === 'pending' || !hasId) {
                return {
                    label: 'Pending',
                    chipClass: 'tg-pending',
                    sub: 'Awaiting Connect Telegram',
                };
            }
            return {
                label: 'Not connected',
                chipClass: 'tg-none',
                sub: '',
            };
        }

        function resolveTelegramLinkForUser(user) {
            if (!user) return null;
            if (user.userId && telegramLinkByUserId.has(user.userId)) {
                return telegramLinkByUserId.get(user.userId);
            }
            const email = normalizeAdminEmail(user.email);
            if (email && telegramLinkByEmail.has(email)) {
                return telegramLinkByEmail.get(email);
            }
            return null;
        }

        function rebuildTelegramLinkIndex(rows) {
            telegramLinkByUserId = new Map();
            telegramLinkByEmail = new Map();
            (rows || []).forEach((row) => {
                if (row.user_id) telegramLinkByUserId.set(row.user_id, row);
                const email = normalizeAdminEmail(row.email);
                if (email) telegramLinkByEmail.set(email, row);
            });
        }

        async function fetchTelegramLinksPage(offset) {
            await ensureSupabase();
            const { data: rows, error } = await supabase
                .from('bcs_telegram_links')
                .select(TELEGRAM_LINKS_SELECT_COLS)
                .order('updated_at', { ascending: false })
                .range(offset, offset + TELEGRAM_PAGE_SIZE - 1);
            if (error) throw error;
            return rows || [];
        }

        async function refreshTelegramLinkIndex() {
            await ensureSupabase();
            const { data: rows, error } = await supabase
                .from('bcs_telegram_links')
                .select(TELEGRAM_LINKS_SELECT_COLS)
                .order('updated_at', { ascending: false });
            if (error) throw error;
            rebuildTelegramLinkIndex(rows || []);
            return rows || [];
        }

        function mapEntitlementRow(r) {
            const dbStatus = r.entitlement_status || r.fulfillment_status || 'active';
            return {
                id: r.user_id || r.id,
                entitlementId: r.id || null,
                userId: r.user_id || null,
                email: r.email || '',
                firstName: (r.email || '').split('@')[0] || '-',
                displayName: (r.email || '').split('@')[0] || '-',
                plan: r.plan || r.plan_key || '',
                allowedTicker: r.allowed_ticker || '',
                subscriptionStatus: formatSubscriptionStatus(dbStatus),
                createdAt: r.created_at || null,
                role: 'user'
            };
        }

        // Fetch one page of entitlements. Ordered by user_id so .range() pages are
        // stable and never silently drop or duplicate a row across loads.
        async function fetchUsersPage(offset) {
            await ensureSupabase();
            const { data: rows, error } = await supabase
                .from('bcs_entitlements')
                .select(USERS_SELECT_COLS)
                .order('user_id', { ascending: true })
                .range(offset, offset + USERS_PAGE_SIZE - 1);
            if (error) throw error;
            return rows || [];
        }

        // Exact total-member count, fetched once via a head-only count query so
        // the headline stat stays accurate even though rows are now paginated.
        async function fetchUsersTotal() {
            await ensureSupabase();
            const { count, error } = await supabase
                .from('bcs_entitlements')
                .select('user_id', { count: 'exact', head: true });
            if (error) throw error;
            return count;
        }

        async function loadUsers() {
            setTableState('loading');
            allUsers        = [];
            usersPageOffset = 0;
            usersHasMore    = true;
            usersTotalCount = null;
            try {
                const rows = await fetchUsersPage(0);
                allUsers = rows.map(mapEntitlementRow);
                usersPageOffset = rows.length;
                usersHasMore    = rows.length === USERS_PAGE_SIZE;
                fetchUsersTotal()
                    .then(c => { usersTotalCount = c; computeStats(); })
                    .catch(() => {});
                refreshTelegramLinkIndex()
                    .then(() => renderTable())
                    .catch(() => renderTable());
                computeStats();
            } catch (e) {
                console.error('loadUsers error:', e);
                setTableState('empty');
            }
        }

        async function loadMoreUsers() {
            if (usersLoadingMore || !usersHasMore) return;
            usersLoadingMore = true;
            const btn = document.getElementById('usersLoadMoreBtn');
            if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading…'; }
            try {
                const rows = await fetchUsersPage(usersPageOffset);
                allUsers = allUsers.concat(rows.map(mapEntitlementRow));
                usersPageOffset += rows.length;
                usersHasMore     = rows.length === USERS_PAGE_SIZE;
                computeStats();
                renderTable();
            } catch (e) {
                console.error('loadMoreUsers error:', e);
            } finally {
                usersLoadingMore = false;
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-angles-down"></i> Load more'; }
            }
        }

        function computeStats() {
            let bundle = 0, single = 0, full = 0, active = 0;
            allUsers.forEach(u => {
                const plan = (u.plan || '').toLowerCase();
                if (plan === 'bundle') bundle++;
                if (plan === 'single') single++;
                if (plan === 'full' || plan === 'oculus') full++;
                if ((u.subscriptionStatus || '') === 'Premium Active') active++;
            });
            document.getElementById('statTotal').textContent  = (usersTotalCount != null ? usersTotalCount : allUsers.length);
            document.getElementById('statBundle').textContent = bundle;
            document.getElementById('statSingle').textContent = single;
            document.getElementById('statFull').textContent = full;
            document.getElementById('statActive').textContent = active;
        }

        function renderTable() {
            const query    = document.getElementById('searchInput').value.toLowerCase().trim();
            const filtered = allUsers.filter(u => {
                const tgLink = resolveTelegramLinkForUser(u);
                const tgHay = String(tgLink?.telegram_username || '').toLowerCase();
                const matchSearch = !query ||
                    (u.email       || '').toLowerCase().includes(query) ||
                    (u.firstName   || '').toLowerCase().includes(query) ||
                    (u.displayName || '').toLowerCase().includes(query) ||
                    tgHay.includes(query);
                const plan = (u.plan || '').toLowerCase();
                const matchFilter =
                    currentFilter === 'all'    ||
                    (currentFilter === 'bundle' && plan === 'bundle') ||
                    (currentFilter === 'single' && plan === 'single') ||
                    (currentFilter === 'full' && (plan === 'full' || plan === 'oculus')) ||
                    (currentFilter === 'none'   && !plan);
                return matchSearch && matchFilter;
            });

            // No matches in the loaded pages but more rows exist on the server:
            // keep the table shell visible so "Load more" stays reachable rather
            // than showing an empty state that hides the only way to fetch them.
            if (filtered.length === 0 && !usersHasMore) { setTableState('empty'); return; }

            setTableState('table');
            updateLoadMore();
            document.getElementById('usersTableBody').innerHTML = filtered.map(u => {
                const plan     = (u.plan || '').toLowerCase();
                const ticker   = (u.allowedTicker || '').toUpperCase();
                const status   = u.subscriptionStatus || '-';
                const isActive = status === 'Premium Active';
                const name     = u.firstName || u.displayName || '-';
                const initial  = name.charAt(0).toUpperCase();
                const joined   = formatDate(u.joinedDate || u.createdAt);

                const planBadge =
                    plan === 'bundle' ? `<span class="plan-badge plan-bundle"><i class="fas fa-crown"></i> Signum</span>` :
                    plan === 'single' ? `<span class="plan-badge plan-single"><i class="fas fa-satellite-dish"></i> Vigil</span>` :
                    (plan === 'full' || plan === 'oculus') ? `<span class="plan-badge plan-full"><i class="fas fa-eye"></i> Oculus</span>` :
                                        `<span class="plan-badge plan-none">-</span>`;

                const statusBadge = `<span class="status-chip ${isActive ? 'status-active' : 'status-inactive'}">
                    <i class="fas fa-circle" style="font-size:0.42rem;"></i> ${isActive ? 'Active' : status}
                </span>`;

                const tg = formatTelegramAdminDisplay(resolveTelegramLinkForUser(u));
                const telegramBadge = `<span class="tg-admin-chip ${tg.chipClass}"><i class="fab fa-telegram"></i> ${esc(tg.label)}</span>`
                    + (tg.sub ? `<span class="tg-admin-sub">${esc(tg.sub)}</span>` : '');

                return `<tr>
                    <td>
                        <div class="user-cell">
                            <div class="user-avatar">${initial}</div>
                            <div>
                                <div class="user-name">${esc(name)}</div>
                                <div class="user-email-sub">${esc(u.email || '-')}</div>
                            </div>
                        </div>
                    </td>
                    <td>${planBadge}</td>
                    <td style="font-size:0.8rem;color:rgba(255,255,255,0.5);font-weight:600;">${ticker || '-'}</td>
                    <td>${statusBadge}</td>
                    <td>${telegramBadge}</td>
                    <td style="font-size:0.77rem;color:rgba(255,255,255,0.38);">${joined}</td>
                    <td>
                        <div class="row-actions">
                            <button class="row-btn row-btn-edit" onclick="openEditModal('${u.id}')">
                                <i class="fas fa-pen"></i> Edit
                            </button>
                            <button class="row-btn row-btn-delete" onclick="confirmDelete('${u.id}','${esc(u.email || 'this user')}')">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>`;
            }).join('');
        }

        function setTableState(state) {
            document.getElementById('tableLoading').style.display = state === 'loading' ? 'block' : 'none';
            document.getElementById('tableEmpty').style.display   = state === 'empty'   ? 'block' : 'none';
            document.getElementById('tableWrap').style.display    = state === 'table'   ? 'block' : 'none';
            if (state !== 'table') updateLoadMore();
        }

        function updateLoadMore() {
            const wrap = document.getElementById('usersLoadMoreWrap');
            if (!wrap) return;
            const tableVisible = document.getElementById('tableWrap').style.display !== 'none';
            wrap.style.display = (usersHasMore && tableVisible) ? 'block' : 'none';
        }

        function setTelegramTableState(state) {
            document.getElementById('telegramTableLoading').style.display = state === 'loading' ? 'block' : 'none';
            document.getElementById('telegramTableEmpty').style.display   = state === 'empty'   ? 'block' : 'none';
            document.getElementById('telegramTableWrap').style.display    = state === 'table'   ? 'block' : 'none';
            updateTelegramLoadMore();
        }

        function updateTelegramLoadMore() {
            const wrap = document.getElementById('telegramLoadMoreWrap');
            if (!wrap) return;
            const tableVisible = document.getElementById('telegramTableWrap').style.display !== 'none';
            wrap.style.display = (telegramHasMore && tableVisible) ? 'block' : 'none';
        }

        function renderTelegramTable() {
            const query = document.getElementById('telegramSearchInput').value.toLowerCase().trim();
            const filtered = allTelegramLinks.filter((row) => {
                const status = String(row.status || '').toLowerCase();
                const matchFilter =
                    telegramFilter === 'all' ||
                    (telegramFilter === 'linked' && status === 'linked') ||
                    (telegramFilter === 'pending' && status !== 'linked');
                if (!matchFilter) return false;
                if (!query) return true;
                const hay = [
                    row.email,
                    row.telegram_username,
                    row.user_id,
                    row.telegram_user_id,
                ].map(v => String(v || '').toLowerCase()).join(' ');
                return hay.includes(query);
            });

            if (filtered.length === 0 && !telegramHasMore) {
                setTelegramTableState('empty');
                return;
            }

            setTelegramTableState('table');
            document.getElementById('telegramTableBody').innerHTML = filtered.map((row) => {
                const tg = formatTelegramAdminDisplay(row);
                const email = row.email || '-';
                const userId = row.user_id || '-';
                const usernameCell = esc(tg.label);
                const isLinked = String(row.status || '').toLowerCase() === 'linked' && row.telegram_user_id != null;
                const statusBadge = `<span class="tg-admin-chip ${isLinked ? 'tg-linked' : 'tg-pending'}">${isLinked ? 'Linked' : 'Pending'}</span>`;

                return `<tr>
                    <td>
                        <div class="user-name">${esc(email)}</div>
                        <div class="user-email-sub">${esc(String(userId).slice(0, 8))}${userId !== '-' ? '…' : ''}</div>
                    </td>
                    <td>${statusBadge}</td>
                    <td style="font-size:0.8rem;font-weight:600;">${usernameCell}</td>
                    <td style="font-size:0.77rem;color:rgba(255,255,255,0.45);">${row.telegram_user_id != null ? esc(String(row.telegram_user_id)) : '-'}</td>
                    <td style="font-size:0.77rem;color:rgba(255,255,255,0.38);">${formatDate(row.linked_at)}</td>
                    <td style="font-size:0.77rem;color:rgba(255,255,255,0.38);">${formatDate(row.updated_at)}</td>
                </tr>`;
            }).join('');
        }

        async function loadTelegramLinks() {
            setTelegramTableState('loading');
            allTelegramLinks = [];
            telegramPageOffset = 0;
            telegramHasMore = true;
            try {
                const rows = await fetchTelegramLinksPage(0);
                allTelegramLinks = rows;
                telegramPageOffset = rows.length;
                telegramHasMore = rows.length === TELEGRAM_PAGE_SIZE;
                telegramLinksLoaded = true;
                await refreshTelegramLinkIndex();
                renderTelegramTable();
            } catch (e) {
                console.error('loadTelegramLinks error:', e);
                setTelegramTableState('empty');
            }
        }

        async function loadMoreTelegramLinks() {
            if (telegramLoadingMore || !telegramHasMore) return;
            telegramLoadingMore = true;
            const btn = document.getElementById('telegramLoadMoreBtn');
            if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading…'; }
            try {
                const rows = await fetchTelegramLinksPage(telegramPageOffset);
                allTelegramLinks = allTelegramLinks.concat(rows);
                telegramPageOffset += rows.length;
                telegramHasMore = rows.length === TELEGRAM_PAGE_SIZE;
                await refreshTelegramLinkIndex();
                renderTelegramTable();
            } catch (e) {
                console.error('loadMoreTelegramLinks error:', e);
            } finally {
                telegramLoadingMore = false;
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-angles-down"></i> Load more'; }
            }
        }

        /* ── Search & filter ── */
        document.getElementById('searchInput').addEventListener('input', renderTable);
        document.getElementById('usersLoadMoreBtn').addEventListener('click', loadMoreUsers);
        document.getElementById('telegramSearchInput').addEventListener('input', renderTelegramTable);
        document.getElementById('telegramLoadMoreBtn').addEventListener('click', loadMoreTelegramLinks);

        document.querySelectorAll('#panel-users .filter-pill[data-filter]').forEach(pill => {
            pill.addEventListener('click', () => {
                document.querySelectorAll('#panel-users .filter-pill[data-filter]').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                currentFilter = pill.dataset.filter;
                renderTable();
            });
        });

        document.querySelectorAll('#panel-telegram .filter-pill[data-tg-filter]').forEach(pill => {
            pill.addEventListener('click', () => {
                document.querySelectorAll('#panel-telegram .filter-pill[data-tg-filter]').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                telegramFilter = pill.dataset.tgFilter;
                renderTelegramTable();
            });
        });

        /* ─────────────────────────────────────────────
           EDIT MODAL
        ───────────────────────────────────────────── */
        window.openEditModal = function (userId) {
            const u = allUsers.find(x => x.id === userId);
            if (!u) return;

            document.getElementById('editUserId').value    = userId;
            document.getElementById('editFirstName').value = u.firstName || u.displayName || '';
            document.getElementById('editRole').value      = (u.role || 'user').toLowerCase();
            document.getElementById('editPlan').value      = (u.plan || '').toLowerCase();
            document.getElementById('editTicker').value    = (u.allowedTicker || '').toUpperCase();
            document.getElementById('editStatus').value    = u.subscriptionStatus || 'Premium Active';

            document.getElementById('modalAvatar').textContent = (u.firstName || u.displayName || '?').charAt(0).toUpperCase();
            document.getElementById('modalName').textContent   = u.firstName || u.displayName || '-';
            document.getElementById('modalEmail').textContent  = u.email || '-';
            const modalTg = formatTelegramAdminDisplay(resolveTelegramLinkForUser(u));
            document.getElementById('modalTelegram').innerHTML =
                '<span class="tg-admin-chip ' + modalTg.chipClass + '"><i class="fab fa-telegram"></i> '
                + esc(modalTg.label) + (modalTg.sub ? ' · ' + esc(modalTg.sub) : '') + '</span>';

            syncTickerVisibility('editPlan', 'editTickerField');
            clearMsg('editMsg');
            document.getElementById('editModalOverlay').classList.add('open');
        };

        document.getElementById('editModalClose').addEventListener('click', closeEditModal);
        document.getElementById('editModalOverlay').addEventListener('click', e => {
            if (e.target === document.getElementById('editModalOverlay')) closeEditModal();
        });

        function closeEditModal() {
            document.getElementById('editModalOverlay').classList.remove('open');
        }

        document.getElementById('editPlan').addEventListener('change', () => {
            syncTickerVisibility('editPlan', 'editTickerField');
        });

        document.getElementById('editSendResetBtn').addEventListener('click', async () => {
            const email = String(document.getElementById('modalEmail').textContent || '').trim();
            const btn = document.getElementById('editSendResetBtn');
            if (!email || !email.includes('@')) {
                showMsg('editMsg', 'No email on file for this user.', 'error');
                return;
            }
            btn.disabled = true;
            const label = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending…';
            try {
                await ensureSupabase();
                const { data, error } = await supabase.functions.invoke('send-password-reset', {
                    body: {
                        email,
                        redirectTo: `${window.location.origin}/reset-password.html`,
                    },
                });
                if (error) {
                    const detail = await parseFunctionsHttpError(error);
                    throw new Error(detail || error.message || 'Edge function error');
                }
                if (data && data.error) throw new Error(data.error);
                showMsg('editMsg', data?.message || 'Password reset email sent.', 'success');
            } catch (err) {
                showMsg('editMsg', 'Error: ' + (err.message || String(err)), 'error');
            } finally {
                btn.disabled = false;
                btn.innerHTML = label;
            }
        });

        document.getElementById('editUserForm').addEventListener('submit', async e => {
            e.preventDefault();
            const uid = document.getElementById('editUserId').value;
            const btn = document.getElementById('editSubmitBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';

            const plan   = document.getElementById('editPlan').value;
            const ticker = plan === 'single' ? document.getElementById('editTicker').value.toUpperCase() : '';

            try {
                await ensureSupabase();
                const updates = {
                    firstName:          document.getElementById('editFirstName').value.trim(),
                    plan,
                    allowedTicker:      ticker,
                    subscriptionStatus: document.getElementById('editStatus').value,
                    role:               document.getElementById('editRole').value
                };
                const entStatus = subscriptionStatusToDb(document.getElementById('editStatus').value);
                const member = allUsers.find(x => x.id === uid);
                const patch = {
                    plan,
                    plan_key: plan,
                    allowed_ticker: ticker || null,
                    allowed_tickers: plan === 'full' ? [...LIVE_TICKERS] : plan === 'bundle' ? [...SIGNUM_TICKERS] : (ticker ? [ticker] : []),
                    entitlement_status: entStatus,
                    fulfillment_status: entStatus,
                    updated_at: new Date().toISOString()
                };
                let updatedRow = null;

                if (member?.userId) {
                    const { data, error } = await supabase
                        .from('bcs_entitlements')
                        .update(patch)
                        .eq('user_id', member.userId)
                        .select('id,user_id')
                        .maybeSingle();
                    if (error) throw error;
                    updatedRow = data;
                }
                if (!updatedRow && member?.entitlementId) {
                    const { data, error } = await supabase
                        .from('bcs_entitlements')
                        .update(patch)
                        .eq('id', member.entitlementId)
                        .select('id,user_id')
                        .maybeSingle();
                    if (error) throw error;
                    updatedRow = data;
                }
                if (!updatedRow && member?.email) {
                    const { data, error } = await supabase
                        .from('bcs_entitlements')
                        .update(patch)
                        .eq('email', member.email)
                        .select('id,user_id')
                        .maybeSingle();
                    if (error) throw error;
                    updatedRow = data;
                }
                if (!updatedRow) {
                    throw new Error('No matching member record was updated. Refresh the table and try again.');
                }

                // Pending leaves channel access alone on purpose: the old
                // engine stays on the row so member-onboarding knows which
                // Telegram channel to kick when the member re-picks.
                const channelUserId = updatedRow.user_id || member?.userId || null;
                if (channelUserId) {
                    if (entStatus === 'revoked') {
                        const { error: accessErr } = await supabase
                            .from('bcs_channel_access')
                            .update({
                                entitlement_status: 'revoked',
                                telegram_channels: [],
                                updated_at: new Date().toISOString()
                            })
                            .eq('user_id', channelUserId);
                        if (accessErr) throw new Error('Member saved, but Telegram channel access did not update: ' + accessErr.message);
                    } else if (entStatus === 'active') {
                        const channels = plan === 'full'
                            ? [...LIVE_TICKERS]
                            : plan === 'bundle'
                                ? [...SIGNUM_TICKERS]
                                : (ticker ? [ticker] : []);
                        const { error: accessErr } = await supabase
                            .from('bcs_channel_access')
                            .upsert({
                                user_id: channelUserId,
                                entitlement_status: 'active',
                                telegram_channels: channels,
                                updated_at: new Date().toISOString()
                            }, { onConflict: 'user_id' });
                        if (accessErr) throw new Error('Member saved, but Telegram channel access did not update: ' + accessErr.message);
                    }
                }

                const idx = allUsers.findIndex(x => x.id === uid);
                if (idx !== -1) Object.assign(allUsers[idx], updates);

                computeStats();
                renderTable();
                showMsg('editMsg', 'Changes saved successfully.', 'success');
                setTimeout(closeEditModal, 1300);
            } catch (err) {
                showMsg('editMsg', 'Error: ' + err.message, 'error');
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-check"></i> Save Changes';
            }
        });

        /* ─────────────────────────────────────────────
           DELETE USER
        ───────────────────────────────────────────── */
        window.confirmDelete = function (userId, email) {
            pendingDeleteId = userId;
            document.getElementById('confirmBody').textContent =
                'Permanently delete ' + email + '? This removes their Supabase Auth account and member data.';
            document.getElementById('confirmOverlay').classList.add('open');
        };

        document.getElementById('confirmCancel').addEventListener('click', () => {
            pendingDeleteId = null;
            document.getElementById('confirmOverlay').classList.remove('open');
        });

        document.getElementById('confirmDelete').addEventListener('click', async () => {
            if (!pendingDeleteId) return;
            const uid = pendingDeleteId;
            pendingDeleteId = null;
            document.getElementById('confirmOverlay').classList.remove('open');
            try {
                await ensureSupabase();
                const { data: sess } = await supabase.auth.getSession();
                if (!sess?.session?.access_token) {
                    alert('Your session expired. Sign in again.');
                    return;
                }
                const { data, error } = await supabase.functions.invoke('admin-delete-member', {
                    headers: { Authorization: `Bearer ${sess.session.access_token}` },
                    body: { userId: uid }
                });
                if (error) {
                    const detail = await parseFunctionsHttpError(error);
                    throw new Error(detail || error.message || 'Edge function error');
                }
                const payload = data && typeof data === 'object' ? data : {};
                if (payload.error) {
                    throw new Error(payload.error);
                }
                allUsers = allUsers.filter(u => u.id !== uid);
                // Keep the server-page cursor aligned after a delete so the next
                // "Load more" does not skip the row that shifts into the gap.
                if (usersPageOffset > 0) usersPageOffset -= 1;
                computeStats();
                renderTable();
            } catch (err) {
                const msg = err.message || String(err);
                alert(
                    'Delete failed: ' + msg +
                    (msg.includes('Failed to fetch') || msg.includes('404')
                        ? '\n\nDeploy: supabase functions deploy admin-delete-member'
                        : '')
                );
            }
        });

        /* ─────────────────────────────────────────────
           ADD USER (Edge Function)
        ───────────────────────────────────────────── */
        document.getElementById('addPlan').addEventListener('change', () => {
            syncTickerVisibility('addPlan', 'addTickerField');
        });

        document.getElementById('addUserForm').addEventListener('submit', async e => {
            e.preventDefault();
            const btn = document.getElementById('addSubmitBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating…';
            clearMsg('addMsg');

            const email     = document.getElementById('addEmail').value.trim();
            const password  = document.getElementById('addPassword').value;
            const firstName = document.getElementById('addFirstName').value.trim();
            const lastName  = document.getElementById('addLastName').value.trim();
            const plan      = document.getElementById('addPlan').value;
            const ticker    = plan === 'single' ? document.getElementById('addTicker').value.toUpperCase() : '';
            const status    = document.getElementById('addStatus').value;

            if (plan === 'single' && !ticker) {
                showMsg('addMsg', 'Please pick the Signal Engine for Vigil.', 'error');
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-user-plus"></i> Create User';
                return;
            }

            try {
                await ensureSupabase();
                const { data: sess } = await supabase.auth.getSession();
                if (!sess?.session?.access_token) {
                    showMsg('addMsg', 'Your session expired. Refresh and sign in again.', 'error');
                    return;
                }
                const entStatus = subscriptionStatusToDb(status) === 'active' ? 'Premium Active' : 'Inactive';
                const { data, error } = await supabase.functions.invoke('admin-create-member', {
                    headers: { Authorization: `Bearer ${sess.session.access_token}` },
                    body: {
                        email,
                        password,
                        firstName,
                        lastName,
                        plan,
                        ticker: plan === 'single' ? ticker : undefined,
                        subscriptionStatus: entStatus
                    }
                });
                if (error) {
                    const detail = await parseFunctionsHttpError(error);
                    throw new Error(detail || error.message || 'Edge function error');
                }
                const payload = data && typeof data === 'object' ? data : {};
                if (payload.error) {
                    throw new Error(payload.error);
                }
                showMsg('addMsg', payload.message || 'User created successfully.', 'success');
                document.getElementById('addUserForm').reset();
                loadUsers();
            } catch (err) {
                showMsg(
                    'addMsg',
                    'Error: ' + (err.message || String(err)) +
                        (String(err.message || '').includes('Failed to fetch') || String(err.message || '').includes('404')
                            ? ' — Deploy `supabase/functions/admin-create-member` and set verify_jwt false (see config.toml).'
                            : ''),
                    'error'
                );
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-user-plus"></i> Create User';
            }
        });

        document.getElementById('testWelcomeForm').addEventListener('submit', async e => {
            e.preventDefault();
            const btn = document.getElementById('testWelcomeSubmitBtn');
            const email = document.getElementById('testWelcomeEmail').value.trim();
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending…';
            clearMsg('testWelcomeMsg');

            try {
                await ensureSupabase();
                const { data: sess } = await supabase.auth.getSession();
                if (!sess?.session?.access_token) {
                    showMsg('testWelcomeMsg', 'Your session expired. Refresh and sign in again.', 'error');
                    return;
                }
                const { data, error } = await supabase.functions.invoke('send-test-welcome-email', {
                    headers: { Authorization: `Bearer ${sess.session.access_token}` },
                    body: { email }
                });
                if (error) {
                    const detail = await parseFunctionsHttpError(error);
                    throw new Error(detail || error.message || 'Edge function error');
                }
                const payload = data && typeof data === 'object' ? data : {};
                if (payload.error) throw new Error(payload.error);
                showMsg('testWelcomeMsg', payload.message || 'Test welcome email sent.', 'success');
            } catch (err) {
                showMsg(
                    'testWelcomeMsg',
                    'Error: ' + (err.message || String(err)) +
                        (String(err.message || '').includes('Failed to fetch') || String(err.message || '').includes('404')
                            ? ' — Deploy `supabase/functions/send-test-welcome-email` and set verify_jwt false (see config.toml).'
                            : ''),
                    'error'
                );
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Test Welcome Email';
            }
        });

        /* ── Helpers ── */
        function syncTickerVisibility(planId, tickerFieldId) {
            const show = document.getElementById(planId).value === 'single';
            document.getElementById(tickerFieldId).style.display = show ? 'flex' : 'none';
        }

        function showMsg(id, msg, type) {
            const el = document.getElementById(id);
            if (!el) return;
            el.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i> ${msg}`;
            el.className = `form-msg ${type} show`;
            el.style.display = 'flex';
            setTimeout(() => {
                el.classList.remove('show');
                el.style.display = '';
            }, 6000);
        }

        function clearMsg(id) {
            const el = document.getElementById(id);
            if (!el) return;
            el.className = 'form-msg';
            el.innerHTML = '';
            el.style.display = 'none';
        }

        function formatDate(raw) {
            if (!raw) return '-';
            try {
                const d = raw.toDate ? raw.toDate() : new Date(raw);
                return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            } catch (_) { return '-'; }
        }

        function esc(str) {
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        /* ── Site Settings & Channels ── */

        const MAINTENANCE_PAGES = [
            { id: 'dashboard', label: 'Dashboard', group: 'Core' },
            { id: 'signal-history', label: 'Signal History', group: 'Core' },
            { id: 'trading-journal', label: 'Trading Journal', group: 'Core' },
            { id: 'trade-planner', label: 'Trade Planner', group: 'Core' },
            { id: 'account', label: 'Account', group: 'Core' },
            { id: 'roadmap', label: 'Roadmap', group: 'Core' },
            { id: 'upgrade', label: 'Upgrade', group: 'Core' },
            { id: 'welcome-setup', label: 'Welcome Setup', group: 'Core' },
            { id: 'pages/guides/tsla-delivery-production', label: 'TSLA: Delivery & Production', group: 'Guides' },
            { id: 'pages/guides/tsla-trend-following', label: 'TSLA: Trend Following', group: 'Guides' },
            { id: 'pages/guides/nvda-earnings-history', label: 'NVDA: Earnings History', group: 'Guides' },
            { id: 'pages/guides/nvda-ai-sector-news', label: 'NVDA: AI Sector News', group: 'Guides' },
            { id: 'pages/guides/nvda-parabolic-moves', label: 'NVDA: Parabolic Moves', group: 'Guides' },
            { id: 'pages/guides/meta-earnings-trading', label: 'META: Earnings Trading', group: 'Guides' },
            { id: 'pages/guides/meta-regulatory-news', label: 'META: Regulatory News', group: 'Guides' },
            { id: 'pages/guides/meta-ad-revenue-growth', label: 'META: Ad Revenue Growth', group: 'Guides' },
            { id: 'pages/guides/aapl-product-cycles', label: 'AAPL: Product Cycles', group: 'Guides' },
            { id: 'pages/guides/aapl-options-volume', label: 'AAPL: Options Volume', group: 'Guides' },
            { id: 'pages/guides/aapl-orderly-pullbacks', label: 'AAPL: Orderly Pullbacks', group: 'Guides' },
            { id: 'pages/guides/amzn-prime-day', label: 'AMZN: Prime Day', group: 'Guides' },
            { id: 'pages/guides/amzn-aws-news', label: 'AMZN: AWS News', group: 'Guides' },
            { id: 'pages/guides/amzn-support-resistance', label: 'AMZN: Support & Resistance', group: 'Guides' },
            { id: 'pages/guides/spy-support-resistance', label: 'SPY: Support & Resistance', group: 'Guides' },
            { id: 'pages/guides/spy-vix', label: 'SPY: VIX', group: 'Guides' },
            { id: 'pages/guides/spy-economic-data', label: 'SPY: Economic Data', group: 'Guides' },
            { id: 'pages/signals/spy-signal', label: 'SPY Signal', group: 'Signals' },
            { id: 'pages/signals/aapl-signal', label: 'AAPL Signal', group: 'Signals' },
            { id: 'pages/signals/nvda-signal', label: 'NVDA Signal', group: 'Signals' },
            { id: 'pages/signals/meta-signal', label: 'META Signal', group: 'Signals' },
            { id: 'pages/signals/tsla-signal', label: 'TSLA Signal', group: 'Signals' },
            { id: 'pages/signals/amzn-signal', label: 'AMZN Signal', group: 'Signals' },
        ];

        function renderMaintenancePagesList() {
            const container = document.getElementById('maintenancePagesList');
            if (!container) return;
            const groups = {};
            MAINTENANCE_PAGES.forEach(p => { if (!groups[p.group]) groups[p.group] = []; groups[p.group].push(p); });
            container.innerHTML = Object.entries(groups).map(([groupName, pages]) => `
                <div class="maintenance-page-group">
                    <div class="maintenance-page-group-title">${esc(groupName)}</div>
                    ${pages.map(p => `
                        <div class="maintenance-page-row" data-page-id="${esc(p.id)}">
                            <span class="maintenance-page-label">${esc(p.label)}</span>
                            <input type="text" class="maintenance-page-msg" data-page-id="${esc(p.id)}" placeholder="Optional message">
                            <label class="toggle-switch">
                                <input type="checkbox" class="maintenance-page-toggle" data-page-id="${esc(p.id)}">
                                <span class="toggle-slider"></span>
                            </label>
                        </div>
                    `).join('')}
                </div>
            `).join('');
        }

        async function loadAllSettings() {
            try {
                await ensureSupabase();
                renderMaintenancePagesList();
                const { data: siteRow } = await supabase
                    .from('bcs_site_documents')
                    .select('data')
                    .eq('id', 'site')
                    .maybeSingle();
                if (siteRow?.data) populateSiteSettings(siteRow.data);

                const { data: sigRow } = await supabase
                    .from('bcs_site_documents')
                    .select('data')
                    .eq('id', 'signals')
                    .maybeSingle();
                if (sigRow?.data) populateChannels(sigRow.data);
            } catch (e) {
                console.error('loadAllSettings:', e);
            }
        }

        function populateSiteSettings(data) {
            const chk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
            const val = (id, v)   => { const el = document.getElementById(id); if (el) el.value  = v || ''; };
            chk('announcementActive',  data.announcementActive);
            val('announcementText',    data.announcementText);
            val('announcementType',    data.announcementType || 'info');
            chk('maintenanceMode',     data.maintenanceMode);
            val('maintenanceMessage',  data.maintenanceMessage);
            const pages = data.maintenancePages || {};
            document.querySelectorAll('.maintenance-page-toggle').forEach(el => {
                const entry = pages[el.dataset.pageId];
                el.checked = !!(entry && entry.enabled);
            });
            document.querySelectorAll('.maintenance-page-msg').forEach(el => {
                const entry = pages[el.dataset.pageId];
                el.value = (entry && entry.message) || '';
            });
        }

        function populateChannels(data) {
            document.querySelectorAll('.channel-toggle').forEach(toggle => {
                toggle.checked = data[toggle.dataset.channel] !== false;
            });
        }

        const saveSettingsBtn = document.getElementById('saveSettingsBtn');
        if (saveSettingsBtn) {
            saveSettingsBtn.addEventListener('click', async () => {
                const btn = document.getElementById('saveSettingsBtn');
                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';
                clearMsg('settingsMsg');
                try {
                    const maintenancePages = {};
                    document.querySelectorAll('.maintenance-page-toggle').forEach(el => {
                        const pageId = el.dataset.pageId;
                        const msgEl = el.closest('.maintenance-page-row')?.querySelector('.maintenance-page-msg');
                        const msg = msgEl ? msgEl.value.trim() : '';
                        maintenancePages[pageId] = { enabled: el.checked };
                        if (msg) maintenancePages[pageId].message = msg;
                    });
                    await ensureSupabase();
                    const sitePayload = {
                        announcementActive: document.getElementById('announcementActive').checked,
                        announcementText: document.getElementById('announcementText').value.trim(),
                        announcementType: document.getElementById('announcementType').value,
                        maintenanceMode: document.getElementById('maintenanceMode').checked,
                        maintenanceMessage: document.getElementById('maintenanceMessage').value.trim(),
                        maintenancePages
                    };
                    const { error: siteErr } = await supabase.from('bcs_site_documents').upsert(
                        { id: 'site', data: sitePayload, updated_at: new Date().toISOString() },
                        { onConflict: 'id' }
                    );
                    if (siteErr) throw siteErr;
                showMsg('settingsMsg', 'Site settings saved successfully.', 'success');
            } catch (e) {
                console.error('Save settings error:', e);
                showMsg('settingsMsg', 'Error: ' + (e.message || String(e)), 'error');
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save Settings';
            }
        });
        }

        const saveChannelsBtn = document.getElementById('saveChannelsBtn');
        if (saveChannelsBtn) {
            saveChannelsBtn.addEventListener('click', async () => {
                const btn = document.getElementById('saveChannelsBtn');
                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';
                clearMsg('channelsMsg');
                try {
                    const data = {};
                    document.querySelectorAll('.channel-toggle').forEach(t => {
                        data[t.dataset.channel] = t.checked;
                    });
                    await ensureSupabase();
                    const { error: sigErr } = await supabase.from('bcs_site_documents').upsert(
                        { id: 'signals', data, updated_at: new Date().toISOString() },
                        { onConflict: 'id' }
                    );
                    if (sigErr) throw sigErr;
                    showMsg('channelsMsg', 'Channel settings saved successfully.', 'success');
                } catch (e) {
                    console.error('Save channels error:', e);
                    showMsg('channelsMsg', 'Error: ' + (e.message || String(e)), 'error');
                } finally {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save Channel Status';
                }
            });
        }

        /* ══════════════════════════════════════════════════════
           ROADMAP MILESTONES
        ══════════════════════════════════════════════════════ */

        const RM_STATUS_BADGE = {
            completed:  'Completed',
            inprogress: 'In Progress',
            soon:       'Coming Soon',
            planned:    'Planned'
        };

        let _rmMilestones    = [];   // sorted by order, {id, ...data}
        let _editingMilestoneId = null;

        function isRoadmapFeatureDone(feature, milestoneStatus = 'planned') {
            if (typeof feature?.done === 'boolean') return feature.done;
            return milestoneStatus === 'completed';
        }

        function getRoadmapFeatureProgress(milestone) {
            const features = Array.isArray(milestone?.features) ? milestone.features : [];
            const completed = features.reduce((count, feature) => (
                count + (isRoadmapFeatureDone(feature, milestone?.status) ? 1 : 0)
            ), 0);
            return { completed, total: features.length };
        }

        /* ── Load & render milestone list ── */
        async function loadRoadmapMilestones() {
            const listEl   = document.getElementById('rm-milestones-list');
            const seedCard = document.getElementById('rm-seed-card');
            if (!listEl) return;
            try {
                await ensureSupabase();
                const { data: rows, error } = await supabase
                    .from('bcs_roadmap_milestones')
                    .select('id, label, status, features, sort_order')
                    .order('sort_order', { ascending: true });
                if (error) throw error;

                _rmMilestones = (rows || []).map((r) => ({
                    id: r.id,
                    label: r.label,
                    status: r.status,
                    features: r.features || [],
                    order: r.sort_order
                }));

                const empty = !_rmMilestones.length;
                if (seedCard) seedCard.style.display = empty ? 'block' : 'none';

                if (empty) {
                    listEl.innerHTML = '<p style="color:rgba(255,255,255,0.35);font-size:0.85rem;">No milestones yet - click "Initialize Defaults" above to seed from the hardcoded roadmap.</p>';
                    return;
                }

                listEl.innerHTML = _rmMilestones.map((m, idx) => {
                    const progress = getRoadmapFeatureProgress(m);
                    const featurePills = (m.features || []).map(f => {
                        const isDone = isRoadmapFeatureDone(f, m.status);
                        return `
                            <span style="
                                display:inline-flex;
                                align-items:center;
                                gap:0.35rem;
                                font-size:0.7rem;
                                color:${isDone ? '#dcfce7' : 'rgba(255,255,255,0.58)'};
                                background:${isDone ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.05)'};
                                border:1px solid ${isDone ? 'rgba(74,222,128,0.28)' : 'rgba(255,255,255,0.06)'};
                                border-radius:999px;
                                padding:0.18rem 0.5rem;
                            ">
                                ${isDone ? '<i class="fas fa-check" style="font-size:0.6rem;"></i>' : ''}
                                <span>${esc(f.name || 'Untitled feature')}</span>
                            </span>
                        `;
                    }).join(' ');
                    const isFirst = idx === 0;
                    const isLast  = idx === _rmMilestones.length - 1;
                    return `
                    <div style="display:flex;align-items:flex-start;gap:0.5rem;padding:0.85rem 1rem;border:1px solid rgba(255,255,255,0.07);border-radius:10px;margin-bottom:0.6rem;">
                        <div style="display:flex;flex-direction:column;gap:0.25rem;flex-shrink:0;">
                            <button onclick="reorderMilestone('${m.id}','up')" ${isFirst ? 'disabled' : ''} style="width:26px;height:26px;border-radius:5px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:rgba(255,255,255,${isFirst?'0.2':'0.6'});cursor:${isFirst?'default':'pointer'};font-size:0.7rem;display:flex;align-items:center;justify-content:center;">↑</button>
                            <button onclick="reorderMilestone('${m.id}','down')" ${isLast ? 'disabled' : ''} style="width:26px;height:26px;border-radius:5px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:rgba(255,255,255,${isLast?'0.2':'0.6'});cursor:${isLast?'default':'pointer'};font-size:0.7rem;display:flex;align-items:center;justify-content:center;">↓</button>
                        </div>
                        <div style="flex:1;min-width:0;">
                            <div style="font-weight:700;color:#fff;margin-bottom:0.3rem;">${m.label}
                                <span style="font-size:0.63rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;padding:0.12rem 0.45rem;border-radius:20px;margin-left:0.4rem;background:rgba(201,176,55,0.12);color:var(--gold);">${RM_STATUS_BADGE[m.status] || m.status}</span>
                            </div>
                            <div style="font-size:0.72rem;font-weight:700;color:rgba(255,255,255,0.42);margin-bottom:0.45rem;text-transform:uppercase;letter-spacing:0.08em;">
                                ${progress.total > 0
                                    ? `${progress.completed} / ${progress.total} features complete`
                                    : 'No features added yet'}
                            </div>
                            <div style="display:flex;flex-wrap:wrap;gap:0.25rem;">${featurePills || '<span style="font-size:0.7rem;color:rgba(255,255,255,0.25);">No features</span>'}</div>
                        </div>
                        <div style="display:flex;gap:0.4rem;flex-shrink:0;">
                            <button onclick="editMilestone('${m.id}')" style="padding:0.32rem 0.65rem;border-radius:6px;border:1px solid rgba(201,176,55,0.3);background:rgba(201,176,55,0.08);color:var(--gold);font-size:0.72rem;font-weight:700;cursor:pointer;"><i class="fas fa-pen"></i></button>
                            <button onclick="deleteMilestone('${m.id}')" style="padding:0.32rem 0.65rem;border-radius:6px;border:1px solid rgba(239,68,68,0.3);background:rgba(239,68,68,0.08);color:#ef4444;font-size:0.72rem;font-weight:700;cursor:pointer;"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>`;
                }).join('');
            } catch (e) {
                listEl.innerHTML = `<p style="color:#ef4444;font-size:0.85rem;">Error: ${e.message}</p>`;
            }
        }

        /* ── Add a feature row ── */
        let featureRowCount = 0;
        function addFeatureRow(prefill) {
            featureRowCount++;
            const n   = featureRowCount;
            const row = document.createElement('div');
            row.className    = 'rm-feature-row';
            row.dataset.row  = n;
            row.style.cssText = 'border:1px solid rgba(255,255,255,0.07);border-radius:8px;padding:0.75rem;margin-bottom:0.6rem;position:relative;';
            const iconCls   = prefill?.icon || 'fas fa-star';
            const iconLabel = iconCls.replace(/^fa[bsrlt]?\s+fa-/, '').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
            const isDone    = isRoadmapFeatureDone(prefill, prefill?._milestoneStatus);
            row.innerHTML = `
                <button type="button" onclick="this.closest('.rm-feature-row').remove()" style="position:absolute;top:0.5rem;right:0.5rem;width:22px;height:22px;border-radius:50%;border:none;background:rgba(239,68,68,0.15);color:#ef4444;font-size:0.65rem;cursor:pointer;display:flex;align-items:center;justify-content:center;"><i class="fas fa-xmark"></i></button>
                <div style="display:grid;grid-template-columns:150px 1fr auto;gap:0.75rem;margin-bottom:0.6rem;align-items:end;">
                    <div class="form-group" style="margin:0;">
                        <label class="form-label" style="font-size:0.65rem;">Icon</label>
                        <input type="hidden" name="feature-icon-${n}" value="${iconCls}">
                        <button type="button" class="icon-picker-trigger" id="icon-trigger-${n}">
                            <i class="${iconCls}"></i>
                            <span>${iconLabel}</span>
                        </button>
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label class="form-label" style="font-size:0.65rem;">Feature Name <span style="color:#ef4444">*</span></label>
                        <input type="text" name="feature-name-${n}" class="form-input" placeholder="e.g. AI Signal Assistant" value="${prefill?.name||''}" required style="font-size:0.8rem;">
                    </div>
                    <label style="display:inline-flex;align-items:center;gap:0.45rem;font-size:0.74rem;font-weight:700;color:rgba(255,255,255,0.72);padding:0.75rem 0 0;">
                        <input type="checkbox" name="feature-done-${n}" ${isDone ? 'checked' : ''} style="accent-color:#22c55e;">
                        Complete
                    </label>
                </div>
                <div class="form-group" style="margin:0 0 0.6rem;">
                    <label class="form-label" style="font-size:0.65rem;">Short Description</label>
                    <input type="text" name="feature-desc-${n}" class="form-input" placeholder="One-line summary" value="${(prefill?.desc||'').replace(/"/g,'&quot;')}" style="font-size:0.8rem;">
                </div>
                <div class="form-group" style="margin:0;">
                    <label class="form-label" style="font-size:0.65rem;">Detail (shown on expand)</label>
                    <textarea name="feature-detail-${n}" class="form-input" rows="2" placeholder="Longer explanation" style="font-size:0.8rem;resize:vertical;">${prefill?.detail||''}</textarea>
                </div>`;
            document.getElementById('rm-features-list').appendChild(row);

            // Wire the icon picker trigger for this row
            const trigger = row.querySelector(`#icon-trigger-${n}`);
            const hidden  = row.querySelector(`[name="feature-icon-${n}"]`);
            if (trigger && hidden) {
                trigger.addEventListener('click', function() {
                    window.openIconPicker(hidden, trigger);
                });
            }
        }

        document.getElementById('addFeatureRowBtn').addEventListener('click', () => addFeatureRow());

        /* ── Close roadmap modal & reset form ── */
        function closeRoadmapModal() {
            document.getElementById('roadmapModalOverlay').classList.remove('open');
            _editingMilestoneId = null;
            document.getElementById('editMilestoneId').value = '';
            document.getElementById('addMilestoneForm').reset();
            document.getElementById('rm-features-list').innerHTML = '';
            featureRowCount = 0;
            addFeatureRow();
            document.getElementById('roadmapModalTitle').innerHTML = '<i class="fas fa-plus-circle"></i> Add New Milestone';
            document.getElementById('saveMilestoneBtn').innerHTML = '<i class="fas fa-floppy-disk"></i> Save Milestone';
            clearMsg('roadmapMsg');
        }

        /* ── Open modal for adding new milestone ── */
        document.getElementById('openAddMilestoneBtn').addEventListener('click', () => {
            closeRoadmapModal();
            document.getElementById('roadmapModalOverlay').classList.add('open');
        });

        document.getElementById('roadmapModalClose').addEventListener('click', closeRoadmapModal);
        document.getElementById('cancelEditBtn').addEventListener('click', closeRoadmapModal);
        document.getElementById('roadmapModalOverlay').addEventListener('click', (e) => {
            if (e.target === document.getElementById('roadmapModalOverlay')) closeRoadmapModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && document.getElementById('roadmapModalOverlay').classList.contains('open')) {
                if (document.getElementById('rm-icon-picker')?.classList.contains('open')) return;
                closeRoadmapModal();
            }
        });

        /* ── Edit milestone (populate form & open modal) ── */
        window.editMilestone = function(id) {
            const m = _rmMilestones.find(x => x.id === id);
            if (!m) return;
            _editingMilestoneId = id;
            document.getElementById('editMilestoneId').value = id;
            document.getElementById('rm-label').value  = m.label  || '';
            document.getElementById('rm-status').value = m.status || '';
            document.getElementById('rm-features-list').innerHTML = '';
            featureRowCount = 0;
            (m.features || []).forEach(f => addFeatureRow({ ...f, _milestoneStatus: m.status }));
            if (!m.features?.length) addFeatureRow();
            document.getElementById('roadmapModalTitle').innerHTML = '<i class="fas fa-pen"></i> Edit Milestone: ' + (m.label || 'Untitled');
            document.getElementById('saveMilestoneBtn').innerHTML = '<i class="fas fa-floppy-disk"></i> Update Milestone';
            clearMsg('roadmapMsg');
            document.getElementById('roadmapModalOverlay').classList.add('open');
        };

        /* ── Save / update milestone ── */
        document.getElementById('addMilestoneForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn  = document.getElementById('saveMilestoneBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';
            clearMsg('roadmapMsg');

            const editId = document.getElementById('editMilestoneId').value;
            const label  = document.getElementById('rm-label').value.trim();
            const status = document.getElementById('rm-status').value;

            const features = [];
            document.querySelectorAll('.rm-feature-row').forEach(row => {
                const n    = row.dataset.row;
                const name = (row.querySelector(`[name="feature-name-${n}"]`)?.value || '').trim();
                if (!name) return;
                features.push({
                    icon:   (row.querySelector(`[name="feature-icon-${n}"]`)?.value || '').trim() || 'fas fa-star',
                    name,
                    desc:   (row.querySelector(`[name="feature-desc-${n}"]`)?.value || '').trim(),
                    detail: (row.querySelector(`[name="feature-detail-${n}"]`)?.value || '').trim(),
                    done:   !!row.querySelector(`[name="feature-done-${n}"]`)?.checked
                });
            });

            try {
                await ensureSupabase();
                if (editId) {
                    const { error } = await supabase
                        .from('bcs_roadmap_milestones')
                        .update({
                            label,
                            status,
                            features,
                            updated_at: new Date().toISOString()
                        })
                        .eq('id', editId);
                    if (error) throw error;
                    showMsg('roadmapMsg', `"${label}" updated.`, 'success');
                    loadRoadmapMilestones();
                    setTimeout(() => closeRoadmapModal(), 600);
                } else {
                    const nextOrder =
                        _rmMilestones.length > 0 ? Math.max(..._rmMilestones.map((m) => m.order ?? 0)) + 1 : 0;
                    const { error } = await supabase.from('bcs_roadmap_milestones').insert({
                        label,
                        status,
                        features,
                        sort_order: nextOrder
                    });
                    if (error) throw error;
                    showMsg('roadmapMsg', `"${label}" added.`, 'success');
                    loadRoadmapMilestones();
                    setTimeout(() => closeRoadmapModal(), 600);
                }
                btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save Milestone';
            } catch (err) {
                showMsg('roadmapMsg', 'Error: ' + err.message, 'error');
                btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save Milestone';
            } finally {
                btn.disabled = false;
            }
        });

        /* ── Reorder (swap order values with neighbour) ── */
        window.reorderMilestone = async function(id, direction) {
            const idx = _rmMilestones.findIndex(m => m.id === id);
            if (idx < 0) return;
            const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (swapIdx < 0 || swapIdx >= _rmMilestones.length) return;

            const a = _rmMilestones[idx];
            const b = _rmMilestones[swapIdx];
            const aOrder = a.order ?? idx;
            const bOrder = b.order ?? swapIdx;

            try {
                await ensureSupabase();
                await Promise.all([
                    supabase.from('bcs_roadmap_milestones').update({ sort_order: bOrder }).eq('id', a.id),
                    supabase.from('bcs_roadmap_milestones').update({ sort_order: aOrder }).eq('id', b.id)
                ]);
                loadRoadmapMilestones();
            } catch (e) {
                alert('Reorder failed: ' + e.message);
            }
        };

        /* ── Delete milestone ── */
        window.deleteMilestone = async function(id) {
            if (!confirm('Delete this milestone from the roadmap?')) return;
            try {
                await ensureSupabase();
                const { error } = await supabase.from('bcs_roadmap_milestones').delete().eq('id', id);
                if (error) throw error;
                loadRoadmapMilestones();
            } catch (e) {
                alert('Error: ' + e.message);
            }
        };

        /* ── Seed default milestones ── */
        document.getElementById('seedDefaultsBtn').addEventListener('click', async () => {
            if (!confirm('This will add the 7 default milestones to Supabase. Continue?')) return;
            const btn = document.getElementById('seedDefaultsBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Seeding…';

            const defaults = [
                { order: 0, label: 'Launched', status: 'completed', features: [
                    { icon: 'fas fa-chart-line',    name: '6 Live Signal Channels',  desc: 'SPY, AAPL, TSLA, META, NVDA & AMZN with entry & exit signals.',          detail: 'Covers 6 of the most traded US equities. Each channel provides daily analysis, key price levels, and specific entry/exit zones based on our proprietary methodology.' },
                    { icon: 'fas fa-book',          name: 'Trading Journal',         desc: 'Full P/L tracking with open & closed trade logging.',                      detail: 'Log trades with entry price, exit price, quantity, and notes. Automatically calculates P/L, win rate, and running totals across all positions.' },
                    { icon: 'fas fa-crosshairs',    name: 'Trade Idea Planner',      desc: 'Plan entries, targets & stops before pulling the trigger.',                detail: 'Set up trade plans before the market opens. Define your entry, stop-loss, and target with automatic R:R ratio calculation to validate every setup.' },
                    { icon: 'fas fa-graduation-cap',name: '13 Educational Guides',   desc: 'Deep-dive strategy guides for every supported ticker.',                    detail: 'Covers earnings cycles, trend following, support/resistance, options volume, and macroeconomic catalysts - one guide per stock plus cross-market strategy guides.' },
                    { icon: 'fas fa-gauge-high',    name: 'Member Dashboard',        desc: 'Portfolio overview, Fear & Greed gauge & live economic indicators.',       detail: 'Real-time Fear & Greed gauge, live CPI/PPI economic data from the BLS API, and a full portfolio overview with win rate and P/L stats - all in one place.' }
                ]},
                { order: 1, label: 'Q1 2026', status: 'inprogress', features: [
                    { icon: 'fas fa-calendar-days', name: 'Trading Activity Heatmap',         desc: 'See your full year of trading activity at a glance on the dashboard.',     detail: 'A calendar heatmap showing every day you logged a trade this year. Includes streak tracking, most-active day, longest streak, and current streak stats.' },
                    { icon: 'fas fa-chart-bar',     name: 'Live Economic Indicators',         desc: 'Real-time CPI, PPI & Fed Funds Rate on your dashboard.',                  detail: 'Pulls CPI and PPI data directly from the BLS public API. Fed Funds Rate updates automatically after each FOMC meeting - no manual refreshing needed.' },
                    { icon: 'fas fa-mobile-screen', name: 'Mobile Responsive Improvements',  desc: 'Polished layouts across all pages for phones & tablets.',                  detail: 'A full audit and redesign of every page for touch screens - optimized tap targets, readable fonts, and smooth scrolling across iOS and Android browsers.' }
                ]},
                { order: 2, label: 'Q2 2026', status: 'soon', features: [
                    { icon: 'fas fa-bell',       name: 'Automated Sell Signal Alerts', desc: 'Get notified the moment a position hits its exit target or stop-loss level.', detail: 'When your position approaches its target or stop-loss, you\'ll get a push notification before the signal triggers - giving you time to act, not react.' },
                    { icon: 'fas fa-envelope',   name: 'Email & SMS Notifications',   desc: 'Never miss a signal - receive alerts directly to your phone or inbox.',        detail: 'Choose your preferred channel - email, SMS, or both. Set quiet hours and choose which signal channels you want to receive alerts for.' },
                    { icon: 'fas fa-chart-pie',  name: 'Journal Analytics',           desc: 'Visual P/L charts, win-rate trends & performance breakdowns over time.',      detail: 'Visual charts showing P/L by ticker, by month, and by trade type. See your win rate trend over time and identify which setups perform best for you.' }
                ]},
                { order: 3, label: 'Q3 2026', status: 'planned', features: [
                    { icon: 'fas fa-water',        name: 'Options Flow Integration', desc: 'Track unusual options activity across all 6 covered tickers.',                  detail: 'Identify when large institutions are making unusual bets through the options market - often a leading indicator of significant price moves before they happen.' },
                    { icon: 'fas fa-calendar-check',name: 'Earnings Calendar',       desc: 'Pre-earnings signal recommendations with historical context.',                  detail: 'Know exactly when each covered stock reports and get pre-built signal scenarios for earnings plays - both bullish and bearish setups with historical win rates.' },
                    { icon: 'fas fa-book-open',    name: 'Expanded Guide Library',   desc: '10+ new strategy guides covering advanced setups and market conditions.',      detail: 'New guides covering scalping, swing trading on earnings, macro-driven setups, and sector rotation - expanding well beyond the current 13-guide library.' }
                ]},
                { order: 4, label: 'Q4 2026', status: 'planned', features: [
                    { icon: 'fas fa-brain',           name: 'AI Signal Confidence Scoring', desc: 'Each signal gets an AI-generated confidence score based on market conditions.', detail: 'Our model evaluates trend strength, volume confirmation, macro backdrop, and historical pattern similarity to produce a 1–10 confidence score for every signal.' },
                    { icon: 'fas fa-scale-balanced',  name: 'Portfolio Benchmarking',       desc: 'Compare your returns against SPY and see exactly where you\'re winning.',       detail: 'See your cumulative P/L plotted against SPY\'s performance over the same period. Know at a glance whether you\'re outperforming the market.' },
                    { icon: 'fas fa-users',           name: 'Member Community Hub',         desc: 'Private Discord integration and early-access forum for Signum members.',        detail: 'A private Discord server for Signum members only, plus an in-app discussion board for sharing trade ideas, asking questions, and peer feedback.' }
                ]},
                { order: 5, label: 'Q1 2027', status: 'planned', features: [
                    { icon: 'fas fa-link',    name: 'Brokerage API Integrations', desc: 'Connect your broker for paper trading and one-click order execution.',          detail: 'Connect TD Ameritrade, Schwab, or Interactive Brokers. Execute paper trades directly from the planner with one click, and go live when you\'re confident.' },
                    { icon: 'fas fa-flask',   name: 'Backtesting Tool',           desc: 'Validate your strategy against years of historical data before going live.',   detail: 'Run any signal strategy against up to 10 years of historical data. See win rate, max drawdown, and Sharpe ratio before risking real capital.' },
                    { icon: 'fas fa-sliders', name: 'Custom Watchlist & Alerts',  desc: 'Build personal watchlists with custom price & indicator alert thresholds.',   detail: 'Add any ticker and set price alerts, RSI thresholds, or moving average crossover triggers. Get notified instantly when your conditions are met.' }
                ]},
                { order: 6, label: 'Q2 2027', status: 'planned', features: [
                    { icon: 'fab fa-apple',   name: 'iOS Application',            desc: 'Full Blue Chip Signals experience on iPhone - signals, journal & dashboard.', detail: 'Built natively for iPhone. Receive push notifications, view your dashboard, log trades, and check signals - the full platform from your pocket.' },
                    { icon: 'fab fa-android', name: 'Android Application',        desc: 'Complete feature parity on Android devices at launch.',                       detail: 'Full feature parity with iOS at launch - available on the Google Play Store with the same native performance and real-time signal delivery.' },
                    { icon: 'fas fa-crown',   name: 'Signum Early Access', desc: 'Signum members get priority beta access to both apps before public release.', detail: 'Signum members get private beta access 60 days before the public launch. Help shape the final product and be the first to trade with both apps.' }
                ]}
            ];

            try {
                await ensureSupabase();
                const inserts = defaults.map((m) => ({
                    label: m.label,
                    status: m.status,
                    features: m.features,
                    sort_order: m.order
                }));
                const { error } = await supabase.from('bcs_roadmap_milestones').insert(inserts);
                if (error) throw error;
                loadRoadmapMilestones();
            } catch (e) {
                alert('Seed failed: ' + e.message);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-seedling"></i> Initialize Defaults';
            }
        });

        /* ══════════════════════════════════════════════════════
           FAQ ITEMS
        ══════════════════════════════════════════════════════ */

        const FAQ_CATEGORY_LABELS = {
            general: 'General',
            signals: 'Signals',
            subscription: 'Subscription',
            technical: 'Getting Started',
            duediligence: 'Risk & Due Diligence'
        };

        let _faqItems = [];

        async function loadFAQItems() {
            const listEl   = document.getElementById('faq-items-list');
            const seedCard = document.getElementById('faq-seed-card');
            if (!listEl) return;
            try {
                await ensureSupabase();
                const { data: rows, error } = await supabase
                    .from('bcs_faq_items')
                    .select('id, category, question, answer, sort_order')
                    .order('sort_order', { ascending: true });
                if (error) throw error;

                _faqItems = (rows || []).map((r) => ({
                    id: r.id,
                    category: r.category,
                    question: r.question,
                    answer: r.answer,
                    order: r.sort_order
                }));

                const empty = !_faqItems.length;
                if (seedCard) seedCard.style.display = empty ? 'block' : 'none';

                if (empty) {
                    listEl.innerHTML = '<p style="color:rgba(255,255,255,0.35);font-size:0.85rem;">No FAQ items yet - click "Initialize Defaults" above to seed from the current faq.html content.</p>';
                    return;
                }

                const byCat = {};
                _faqItems.forEach(item => {
                    const c = item.category || 'general';
                    if (!byCat[c]) byCat[c] = [];
                    byCat[c].push(item);
                });

                const catOrder = ['general', 'signals', 'subscription', 'technical'];
                let html = '';
                catOrder.forEach(cat => {
                    const items = byCat[cat] || [];
                    if (items.length === 0) return;
                    const label = FAQ_CATEGORY_LABELS[cat] || cat;
                    html += `<div style="margin-bottom:1.5rem;"><div style="font-size:0.72rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.4);margin-bottom:0.6rem;">${label}</div>`;
                    items.forEach((item, idx) => {
                        const isFirst = idx === 0;
                        const isLast  = idx === items.length - 1;
                        const qEsc = (item.question || '').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                        const qShort = qEsc.length > 60 ? qEsc.slice(0,57) + '...' : qEsc;
                        html += `
                        <div style="display:flex;align-items:flex-start;gap:0.5rem;padding:0.85rem 1rem;border:1px solid rgba(255,255,255,0.07);border-radius:10px;margin-bottom:0.6rem;">
                            <div style="display:flex;flex-direction:column;gap:0.25rem;flex-shrink:0;">
                                <button onclick="reorderFAQItem('${item.id}','up','${cat}')" ${isFirst ? 'disabled' : ''} style="width:26px;height:26px;border-radius:5px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:rgba(255,255,255,${isFirst?'0.2':'0.6'});cursor:${isFirst?'default':'pointer'};font-size:0.7rem;display:flex;align-items:center;justify-content:center;">↑</button>
                                <button onclick="reorderFAQItem('${item.id}','down','${cat}')" ${isLast ? 'disabled' : ''} style="width:26px;height:26px;border-radius:5px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:rgba(255,255,255,${isLast?'0.2':'0.6'});cursor:${isLast?'default':'pointer'};font-size:0.7rem;display:flex;align-items:center;justify-content:center;">↓</button>
                            </div>
                            <div style="flex:1;min-width:0;">
                                <div style="font-weight:600;color:#fff;font-size:0.88rem;">${qShort}</div>
                            </div>
                            <div style="display:flex;gap:0.4rem;flex-shrink:0;">
                                <button onclick="editFAQItem('${item.id}')" style="padding:0.32rem 0.65rem;border-radius:6px;border:1px solid rgba(201,176,55,0.3);background:rgba(201,176,55,0.08);color:var(--gold);font-size:0.72rem;font-weight:700;cursor:pointer;"><i class="fas fa-pen"></i></button>
                                <button onclick="deleteFAQItem('${item.id}')" style="padding:0.32rem 0.65rem;border-radius:6px;border:1px solid rgba(239,68,68,0.3);background:rgba(239,68,68,0.08);color:#ef4444;font-size:0.72rem;font-weight:700;cursor:pointer;"><i class="fas fa-trash"></i></button>
                            </div>
                        </div>`;
                    });
                    html += '</div>';
                });
                listEl.innerHTML = html || '<p style="color:rgba(255,255,255,0.35);font-size:0.85rem;">No FAQ items.</p>';
            } catch (e) {
                listEl.innerHTML = `<p style="color:#ef4444;font-size:0.85rem;">Error: ${e.message}</p>`;
            }
        }

        function closeFAQModal() {
            document.getElementById('faqModalOverlay').classList.remove('open');
            document.getElementById('faqEditId').value = '';
            document.getElementById('faqItemForm').reset();
            document.getElementById('faqModalTitle').innerHTML = '<i class="fas fa-plus-circle"></i> Add FAQ Item';
            document.getElementById('faqSaveBtn').innerHTML = '<i class="fas fa-floppy-disk"></i> Save FAQ Item';
            clearMsg('faqMsg');
        }

        document.getElementById('faqOpenAddBtn').addEventListener('click', () => {
            closeFAQModal();
            document.getElementById('faqModalOverlay').classList.add('open');
        });

        document.getElementById('faqModalClose').addEventListener('click', closeFAQModal);
        document.getElementById('faqCancelBtn').addEventListener('click', closeFAQModal);
        document.getElementById('faqModalOverlay').addEventListener('click', (e) => {
            if (e.target === document.getElementById('faqModalOverlay')) closeFAQModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && document.getElementById('faqModalOverlay').classList.contains('open')) {
                closeFAQModal();
            }
        });

        window.editFAQItem = function(id) {
            const item = _faqItems.find(x => x.id === id);
            if (!item) return;
            document.getElementById('faqEditId').value = id;
            document.getElementById('faq-question').value = item.question || '';
            document.getElementById('faq-answer').value = item.answer || '';
            document.getElementById('faq-category').value = item.category || 'general';
            document.getElementById('faqModalTitle').innerHTML = '<i class="fas fa-pen"></i> Edit FAQ Item';
            document.getElementById('faqSaveBtn').innerHTML = '<i class="fas fa-floppy-disk"></i> Update FAQ Item';
            clearMsg('faqMsg');
            document.getElementById('faqModalOverlay').classList.add('open');
        };

        document.getElementById('faqItemForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn   = document.getElementById('faqSaveBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';
            clearMsg('faqMsg');

            const editId  = document.getElementById('faqEditId').value;
            const question = document.getElementById('faq-question').value.trim();
            const answer   = document.getElementById('faq-answer').value.trim();
            const category = document.getElementById('faq-category').value;

            try {
                await ensureSupabase();
                if (editId) {
                    const { error } = await supabase
                        .from('bcs_faq_items')
                        .update({ question, answer, category })
                        .eq('id', editId);
                    if (error) throw error;
                    showMsg('faqMsg', 'FAQ item updated.', 'success');
                    loadFAQItems();
                    setTimeout(() => closeFAQModal(), 600);
                } else {
                    const nextOrder =
                        _faqItems.length > 0 ? Math.max(..._faqItems.map((i) => i.order ?? 0)) + 1 : 0;
                    const { error } = await supabase.from('bcs_faq_items').insert({
                        question,
                        answer,
                        category,
                        sort_order: nextOrder
                    });
                    if (error) throw error;
                    showMsg('faqMsg', 'FAQ item added.', 'success');
                    loadFAQItems();
                    setTimeout(() => closeFAQModal(), 600);
                }
                btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save FAQ Item';
            } catch (err) {
                showMsg('faqMsg', 'Error: ' + err.message, 'error');
                btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save FAQ Item';
            } finally {
                btn.disabled = false;
            }
        });

        window.reorderFAQItem = async function(id, direction, category) {
            const catItems = _faqItems.filter(i => (i.category || 'general') === category).sort((a,b) => (a.order ?? 0) - (b.order ?? 0));
            const idx = catItems.findIndex(m => m.id === id);
            if (idx < 0) return;
            const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (swapIdx < 0 || swapIdx >= catItems.length) return;

            const a = catItems[idx];
            const b = catItems[swapIdx];
            const aOrder = a.order ?? idx;
            const bOrder = b.order ?? swapIdx;

            try {
                await ensureSupabase();
                await Promise.all([
                    supabase.from('bcs_faq_items').update({ sort_order: bOrder }).eq('id', a.id),
                    supabase.from('bcs_faq_items').update({ sort_order: aOrder }).eq('id', b.id)
                ]);
                loadFAQItems();
            } catch (e) {
                alert('Reorder failed: ' + e.message);
            }
        };

        window.deleteFAQItem = async function(id) {
            if (!confirm('Delete this FAQ item?')) return;
            try {
                await ensureSupabase();
                const { error } = await supabase.from('bcs_faq_items').delete().eq('id', id);
                if (error) throw error;
                loadFAQItems();
            } catch (e) {
                alert('Error: ' + e.message);
            }
        };

        document.getElementById('faqSeedDefaultsBtn').addEventListener('click', async () => {
            if (!confirm('This will add the 19 default FAQ items to Supabase. Continue?')) return;
            const btn = document.getElementById('faqSeedDefaultsBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Seeding…';

            /* Plain text, because the FAQ loader escapes HTML. This seed only
               ever runs on an empty table, and it inserts rather than replaces,
               so it isn't the way to change live copy. The trial answer matches
               faq.html as of December 20th, 2026. The plan and lifetime answers
               below still predate Oculus going on sale, so read the whole list
               before seeding anything. */
            const defaults = [
                { category: 'general', order: 0, question: 'What is Blue Chip Signals?', answer: 'A signal service for large-cap options. Each Signal Engine watches one ticker through the trading day and sends an alert when its setup appears. Signum covers SPY, AAPL, TSLA, META, MSFT, and AMZN.' },
                { category: 'general', order: 1, question: 'How does Blue Chip Signals work?', answer: 'The engines read live market data all session: price action, volume, momentum, and the chart around them. Most scans end in nothing, on purpose. When a setup clears the engine\'s own rules, the alert goes out with the entry, the targets, and the stop.' },
                { category: 'general', order: 2, question: 'How are the signals delivered?', answer: 'On Telegram, in a private channel for each engine in your membership. The dashboard holds the same signals on record, so nothing depends on catching a notification.' },
                { category: 'signals', order: 3, question: 'How many signals can I expect per day?', answer: 'There\'s no quota. An engine only fires when its setup appears, so some days bring several alerts and some bring none. A quiet day is the engine doing its job, not missing it.' },
                { category: 'signals', order: 4, question: 'What information do the signals include?', answer: 'The ticker, call or put, the strike, the expiration, the premium at the alert, and the plan for the trade: entry, targets, and stop. You shouldn\'t have to guess what the alert means.' },
                { category: 'signals', order: 5, question: 'Which tickers are covered?', answer: 'Signum covers six: SPY, AAPL, TSLA, META, MSFT, and AMZN. Vigil is one Signal Engine of your choosing, so confirm your ticker with us before you buy. Engines that haven\'t earned a live place run in shadow and aren\'t sold.' },
                { category: 'signals', order: 6, question: 'Where can I see the results?', answer: 'On the track record. Every closed signal stays there, wins and losses, from the same ledger the dashboard reads. We don\'t publish a win rate here because a single number hides more than it shows.' },
                { category: 'subscription', order: 7, question: 'What plans are available?', answer: 'Vigil is one Signal Engine for $1,995. Signum is the six blue chips with every member tool for $4,995. Oculus, twelve engines, is planned and not for sale yet. The pricing page lays out exactly what\'s in each.' },
                { category: 'subscription', order: 8, question: 'What does lifetime access cover?', answer: 'The first 100 memberships pay once and never renew. One payment covers your membership and every improvement, for the life of the service. After the founding 100, Vigil becomes $2,995 a year and Signum $9,995 a year.' },
                { category: 'subscription', order: 9, question: 'Is there a free trial?', answer: 'Yes. Seven days with all eleven live Signal Engines on Telegram and the full dashboard, and no card is required, so the trial can\'t turn into a charge. When the seven days end, the channels and dashboard close on their own unless you\'ve checked out for a founding plan. One trial per person, and it starts on the pricing page. If you\'d rather see it with a person first, the free 30-minute demo still books right on this site.' },
                { category: 'subscription', order: 10, question: 'Can I cancel?', answer: 'Founding memberships don\'t renew, so there\'s nothing to cancel. If you\'re on an annual plan, email support@bcs.ad at least 72 hours before the billing date and the renewal stops. Access runs to the end of the term you paid for.' },
                { category: 'subscription', order: 11, question: 'What about refunds?', answer: 'Payments are final once access is provisioned, and refund requests get reviewed case by case rather than promised. That\'s exactly why the demo exists: see the whole thing first, then decide.' },
                { category: 'technical', order: 12, question: 'Do I need any trading experience?', answer: 'You need to understand options well enough to place an order and size it, because an option can go to zero. The alerts themselves are written plainly, with the entry and the stop stated, and the demo walks through one end to end.' },
                { category: 'technical', order: 13, question: 'What do I need to get started?', answer: 'A brokerage account approved for options, Telegram on your phone, and a membership. That\'s the whole list.' },
                { category: 'technical', order: 14, question: 'How quickly do I get access after paying?', answer: 'Once payment clears, your welcome email carries a link to set your password. Sign in to the dashboard, connect Telegram there, and your engines\' channels open to you. PayPal memberships we set up by hand, so keep your receipt.' },
                { category: 'duediligence', order: 15, question: 'Why does it cost what it costs?', answer: 'You\'re paying for engines built and tuned one ticker at a time, live market data through every session, and a record we don\'t edit. Whether that\'s worth it depends on what you trade and how often. The demo is where you judge it, without pressure either way.' },
                { category: 'duediligence', order: 16, question: 'What happens if I lose money on these alerts?', answer: 'You will have losing trades. Options can lose their entire premium, and no signal service changes that. We don\'t guarantee profitability, every trade is your decision with your capital, and you should only trade money you can afford to lose.' },
                { category: 'duediligence', order: 17, question: 'Is this financial advice?', answer: 'No. Blue Chip Signals isn\'t a registered investment adviser or broker-dealer, and the alerts are educational market ideas, not personalized advice or a recommendation to buy or sell anything. All trading decisions are yours.' },
                { category: 'duediligence', order: 18, question: 'Does Blue Chip Signals manage funds or execute trades?', answer: 'No. We don\'t manage capital, touch your brokerage account, or place trades for you. The alert arrives, and what happens next is entirely yours.' }
            ];

            try {
                await ensureSupabase();
                const inserts = defaults.map((item) => ({
                    category: item.category,
                    question: item.question,
                    answer: item.answer,
                    sort_order: item.order
                }));
                const { error } = await supabase.from('bcs_faq_items').insert(inserts);
                if (error) throw error;
                loadFAQItems();
            } catch (e) {
                alert('Seed failed: ' + e.message);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-seedling"></i> Initialize Defaults';
            }
        });
