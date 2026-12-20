        import { getSupabase } from '/src/lib/supabase-browser.js';
import { redirectToLogin, performSupabaseLogout } from '/assets/js/supabase-auth-check.js';
        import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
        import { unwrapMemberPayload } from '/src/lib/member-state-unwrap.js';
        import { loadingMarkup, loadingError } from '/assets/js/member-loading.mjs';
        import { holdRegion } from '/assets/js/member-loading-region.mjs';

export function startAccountPage(root, {embedded=false}={}) {
        const byId = id => root.querySelector('#'+id);
        const releaseGate = () => {
            if (!embedded) document.documentElement.classList.remove('bcs-auth-pending');
        };
        const SUPPORT_EMAIL = 'support@bcs.ad';
        const ACCOUNT_ISSUE_MESSAGE =
            `We couldn't verify your membership details. Please contact support at ${SUPPORT_EMAIL}.`;

        let supabase = null;
        let sessionUser = null;
        let memberState = null;
        let canSaveProfile = true;
        // The first read holds the whole layout, and later reads don't.
        // Saving a profile re-reads the account, and a member who just
        // typed their name shouldn't watch it turn back into a skeleton.
        let accountLoaded = false;
        let accountHold = null;
        let currentAvatarUrl = '';
        /** 0 = top of image, 100 = bottom. Default 35 favors faces. */
        let currentAvatarPosY = 35;
        let posSaveTimer = null;

        const AVATAR_BUCKET = 'member-avatars';
        const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
        const AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
        const AVATAR_POS_DEFAULT = 35;

        function clampPosY(value) {
            const n = Number(value);
            if (!Number.isFinite(n)) return AVATAR_POS_DEFAULT;
            return Math.max(0, Math.min(100, Math.round(n)));
        }

        function avatarObjectPath(userId, mime) {
            const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
            return `${userId}/avatar.${ext}`;
        }

        function setAvatarStatus(msg, kind) {
            const el = byId('avatarStatus');
            if (!el) return;
            if (!msg) {
                el.hidden = true;
                el.textContent = '';
                el.classList.remove('is-error', 'is-ok');
                return;
            }
            el.hidden = false;
            el.textContent = msg;
            el.classList.toggle('is-error', kind === 'error');
            el.classList.toggle('is-ok', kind === 'ok');
        }

        function applyAvatarObjectPosition(imgEl, posY) {
            if (!imgEl) return;
            const y = clampPosY(posY);
            imgEl.style.objectPosition = '50% ' + y + '%';
        }

        function syncAvatarMenu(firstName, email, url, posY) {
            if (typeof window.BCSUpdateMemberMenu !== 'function') return;
            const name =
                String(firstName || '').trim() ||
                (email ? email.split('@')[0] : 'Member');
            window.BCSUpdateMemberMenu({
                name,
                avatarUrl: url || '',
                avatarPosY: clampPosY(posY)
            });
        }

        function renderAvatarPreview(url, firstName, email, posY) {
            const letterEl = byId('avatarPreviewLetter');
            const imgEl = byId('avatarPreviewImg');
            const removeBtn = byId('avatarRemoveBtn');
            const previewEl = byId('avatarPreview');
            const y = clampPosY(posY != null ? posY : currentAvatarPosY);
            currentAvatarPosY = y;

            const initial = String(firstName || (email ? email.split('@')[0] : 'M') || 'M')
                .charAt(0)
                .toUpperCase();
            if (letterEl) letterEl.textContent = initial || 'M';
            if (imgEl) {
                if (url) {
                    imgEl.src = url;
                    imgEl.hidden = false;
                    applyAvatarObjectPosition(imgEl, y);
                    if (letterEl) letterEl.hidden = true;
                } else {
                    imgEl.removeAttribute('src');
                    imgEl.hidden = true;
                    imgEl.style.objectPosition = '';
                    if (letterEl) letterEl.hidden = false;
                }
            }
            if (removeBtn) removeBtn.hidden = !url;
            if (previewEl) {
                previewEl.classList.toggle('is-draggable', Boolean(url));
                previewEl.tabIndex = url ? 0 : -1;
                previewEl.setAttribute('aria-valuenow', String(y));
            }
            currentAvatarUrl = url || '';
            syncAvatarMenu(firstName, email, url, y);
        }

        async function persistAvatarMeta({ url, posY, clear }) {
            const data = {};
            if (clear) {
                data.avatar_url = '';
                data.avatar_pos_y = AVATAR_POS_DEFAULT;
            } else {
                if (url != null) data.avatar_url = url;
                if (posY != null) data.avatar_pos_y = clampPosY(posY);
            }
            const { error } = await supabase.auth.updateUser({ data });
            if (error) throw error;
            try {
                if (clear || !url) {
                    sessionStorage.removeItem('bcs_nav_avatar');
                    sessionStorage.removeItem('bcs_nav_avatar_pos_y');
                } else {
                    if (url) sessionStorage.setItem('bcs_nav_avatar', url);
                    sessionStorage.setItem(
                        'bcs_nav_avatar_pos_y',
                        String(clampPosY(posY != null ? posY : currentAvatarPosY))
                    );
                }
            } catch (_) {}
        }

        async function uploadAvatarFile(file) {
            if (!sessionUser?.id) throw new Error('Not signed in.');
            if (!AVATAR_TYPES.has(file.type)) {
                throw new Error('Use a JPG, PNG, or WebP image.');
            }
            if (file.size > AVATAR_MAX_BYTES) {
                throw new Error('Image must be 2 MB or smaller.');
            }
            const path = avatarObjectPath(sessionUser.id, file.type);
            const { error: upErr } = await supabase.storage.from(AVATAR_BUCKET).upload(path, file, {
                upsert: true,
                contentType: file.type,
                cacheControl: '3600'
            });
            if (upErr) throw upErr;
            const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
            const publicUrl = data?.publicUrl;
            if (!publicUrl) throw new Error('Could not resolve photo URL.');
            const busted = publicUrl.split('?')[0] + '?v=' + Date.now();
            /* New upload: start a bit above center so faces usually fit */
            currentAvatarPosY = AVATAR_POS_DEFAULT;
            await persistAvatarMeta({ url: busted, posY: currentAvatarPosY });
            return busted;
        }

        async function removeAvatar() {
            if (!sessionUser?.id) throw new Error('Not signed in.');
            const paths = ['jpg', 'png', 'webp'].map((ext) => `${sessionUser.id}/avatar.${ext}`);
            await supabase.storage.from(AVATAR_BUCKET).remove(paths);
            currentAvatarPosY = AVATAR_POS_DEFAULT;
            await persistAvatarMeta({ clear: true });
        }

        function schedulePosSave(posY) {
            if (posSaveTimer) clearTimeout(posSaveTimer);
            posSaveTimer = setTimeout(async () => {
                posSaveTimer = null;
                try {
                    await ensureSession();
                    if (!sessionUser || !currentAvatarUrl) return;
                    await persistAvatarMeta({ url: currentAvatarUrl, posY });
                    setAvatarStatus('Position saved.', 'ok');
                    setTimeout(() => setAvatarStatus(''), 2500);
                } catch (err) {
                    console.error('Avatar position save failed:', err);
                    setAvatarStatus(err.message || 'Could not save position.', 'error');
                }
            }, 350);
        }

        async function ensureSession() {
            if (!supabase) supabase = await getSupabase();
            const { data, error } = await supabase.auth.getSession();
            if (error || !data?.session) {
                sessionUser = null;
                redirectToLogin('login.html');
                return null;
            }
            sessionUser = data.session.user;
            return data.session;
        }

        async function invokeMember(action, payload = {}) {
            const session = await ensureSession();
            if (!session) return null;
            const { data, error } = await supabase.functions.invoke('member-onboarding', {
                headers: { Authorization: `Bearer ${session.access_token}` },
                body: { action, ...payload }
            });
            if (error) {
                const detail = await parseFunctionsHttpError(error);
                throw new Error(detail || 'Unable to load membership state.');
            }
            return unwrapMemberPayload(data);
        }

        if (!embedded) window.logout = async function () {
            await performSupabaseLogout('index.html');
        };

        byId('avatarFile')?.addEventListener('change', async function (e) {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file) return;
            await ensureSession();
            if (!sessionUser) return;
            setAvatarStatus('Uploading…');
            try {
                const url = await uploadAvatarFile(file);
                const first = byId('firstName')?.value || '';
                renderAvatarPreview(url, first, sessionUser.email || '', currentAvatarPosY);
                setAvatarStatus('Photo updated. Drag the photo to reposition it.', 'ok');
                setTimeout(() => setAvatarStatus(''), 4000);
            } catch (err) {
                console.error('Avatar upload failed:', err);
                setAvatarStatus(err.message || 'Upload failed.', 'error');
            }
        });

        byId('avatarRemoveBtn')?.addEventListener('click', async function () {
            await ensureSession();
            if (!sessionUser) return;
            setAvatarStatus('Removing…');
            try {
                await removeAvatar();
                const first = byId('firstName')?.value || '';
                renderAvatarPreview('', first, sessionUser.email || '', AVATAR_POS_DEFAULT);
                setAvatarStatus('Photo removed.', 'ok');
                setTimeout(() => setAvatarStatus(''), 3500);
            } catch (err) {
                console.error('Avatar remove failed:', err);
                setAvatarStatus(err.message || 'Could not remove photo.', 'error');
            }
        });

        /* The preview itself is the position control: drag the photo
           up or down, or focus it and use the arrow keys. It writes
           the same 0 to 100 value the old slider did, through the
           same debounced save. */
        function setAvatarPosY(value) {
            const y = clampPosY(value);
            if (y === currentAvatarPosY) return;
            currentAvatarPosY = y;
            byId('avatarPreview')?.setAttribute('aria-valuenow', String(y));
            applyAvatarObjectPosition(byId('avatarPreviewImg'), y);
            const first = byId('firstName')?.value || '';
            syncAvatarMenu(first, sessionUser?.email || '', currentAvatarUrl, y);
            schedulePosSave(y);
        }

        const avatarPreviewEl = byId('avatarPreview');
        if (avatarPreviewEl) {
            let drag = null;
            avatarPreviewEl.addEventListener('pointerdown', function (e) {
                if (!currentAvatarUrl || (e.pointerType === 'mouse' && e.button !== 0)) return;
                drag = {
                    id: e.pointerId,
                    startY: e.clientY,
                    startPos: currentAvatarPosY,
                    height: avatarPreviewEl.getBoundingClientRect().height || 1
                };
                avatarPreviewEl.setPointerCapture(e.pointerId);
                avatarPreviewEl.classList.add('is-dragging');
                e.preventDefault();
            });
            avatarPreviewEl.addEventListener('pointermove', function (e) {
                if (!drag || e.pointerId !== drag.id) return;
                /* Dragging the photo down reveals its top, so the
                   saved position moves toward 0. */
                setAvatarPosY(drag.startPos - ((e.clientY - drag.startY) / drag.height) * 100);
            });
            const endDrag = function (e) {
                if (!drag || e.pointerId !== drag.id) return;
                drag = null;
                avatarPreviewEl.classList.remove('is-dragging');
            };
            avatarPreviewEl.addEventListener('pointerup', endDrag);
            avatarPreviewEl.addEventListener('pointercancel', endDrag);
            avatarPreviewEl.addEventListener('keydown', function (e) {
                if (!currentAvatarUrl) return;
                const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
                if (step != null) {
                    setAvatarPosY(currentAvatarPosY + step);
                    e.preventDefault();
                } else if (e.key === 'Home') {
                    setAvatarPosY(0);
                    e.preventDefault();
                } else if (e.key === 'End') {
                    setAvatarPosY(100);
                    e.preventDefault();
                }
            });
        }

        function showAlert(id, msg) {
            const el = byId(id);
            if (!el) return;
            const msgEl = el.querySelector('span');
            if (msgEl && msg) msgEl.textContent = msg;
            el.classList.add('show');
        }

        function hideAlert(id) {
            const el = byId(id);
            if (el) el.classList.remove('show');
        }

        function autoHide(id, ms = 4000) {
            setTimeout(() => hideAlert(id), ms);
        }

        function formatMemberDate(raw) {
            if (!raw) return '-';
            try {
                const d = new Date(raw);
                if (Number.isNaN(d.getTime())) return '-';
                return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            } catch (_) {
                return '-';
            }
        }

        /**
         * Populate UI from member-onboarding state (aligned with dashboard.html).
         */
        function populatePage(state, authUser) {
            const profile = state?.profile || {};
            const plan = String(state?.plan || '').toLowerCase();
            const allowedTicker = String(state?.allowedTicker || '').toUpperCase();
            const entitlementStatus = String(state?.entitlementStatus || '').toLowerCase();
            const ent = state?.entitlement || {};
            const hasEntitlement = Boolean(ent && Object.keys(ent).length);
            const pendingSingle =
                plan === 'single' &&
                (state?.pendingTickerSelection || entitlementStatus === 'pending_channel_selection');

            const hasAccountIssue = !hasEntitlement || (!plan && !pendingSingle);

            byId('firstName').value = profile.firstName || '';
            byId('lastName').value = profile.lastName || '';
            byId('email').value = authUser?.email || profile.email || '';
            byId('phone').value = profile.phone || '';

            const meta = authUser?.user_metadata || {};
            const avatarUrl = String(
                profile.avatarUrl || meta.avatar_url || meta.avatarUrl || ''
            ).trim();
            let posY = clampPosY(
                profile.avatarPosY ?? meta.avatar_pos_y ?? meta.avatarPosY ?? AVATAR_POS_DEFAULT
            );
            try {
                if (sessionStorage.getItem('bcs_nav_avatar_pos_y') != null) {
                    posY = clampPosY(sessionStorage.getItem('bcs_nav_avatar_pos_y'));
                }
            } catch (_) {}
            renderAvatarPreview(
                avatarUrl,
                profile.firstName,
                authUser?.email || profile.email || '',
                posY
            );

            const issue = byId('accountIssue');
            if (issue) {
                issue.hidden = !hasAccountIssue;
                issue.textContent = hasAccountIssue ? ACCOUNT_ISSUE_MESSAGE : '';
            }

            /* member-onboarding's canonical object decides:
               state.trial = { isTrial, startedAt, endsAt, daysLeft,
               expired }, counted on the server's clock. The raw
               entitlement column only speaks when that object is absent
               entirely, an older backend, because isTrial false is an
               answer rather than a gap. */
            const trial = (() => {
                const t = state?.trial;
                if (t && typeof t === 'object') {
                    if (!t.isTrial || !t.endsAt) return null;
                    const ends = new Date(t.endsAt);
                    if (Number.isNaN(ends.getTime())) return null;
                    return {
                        daysLeft: Number.isFinite(Number(t.daysLeft))
                            ? Math.max(0, Number(t.daysLeft))
                            : Math.max(0, Math.ceil((ends.getTime() - Date.now()) / 86400000)),
                        expired: typeof t.expired === 'boolean' ? t.expired : ends.getTime() <= Date.now(),
                    };
                }
                const endsRaw = ent.trial_ends_at || state?.trial_ends_at;
                if (!endsRaw) return null;
                const ends = new Date(endsRaw);
                if (Number.isNaN(ends.getTime())) return null;
                return {
                    daysLeft: Math.max(0, Math.ceil((ends.getTime() - Date.now()) / 86400000)),
                    expired: ends.getTime() <= Date.now(),
                };
            })();

            let planText;
            if (hasAccountIssue) {
                planText = 'Membership details unavailable';
            } else if (plan === 'bundle') {
                planText = 'Signum · Six Signal Engines';
            } else if (plan === 'single' && allowedTicker) {
                planText = 'Vigil · ' + allowedTicker;
            } else if (trial) {
                // A trial rides on the full plan, but it is never Oculus.
                planText = !trial.expired
                    ? 'Trial · All eleven engines · ' + trial.daysLeft + (trial.daysLeft === 1 ? ' day left' : ' days left')
                    : 'Trial ended';
            } else if (plan === 'full' || plan === 'oculus') {
                planText = 'Oculus · Every live Signal Engine';
            } else if (plan === 'single' && pendingSingle) {
                planText = 'Vigil · Pending selection';
            } else {
                planText = 'Membership review needed';
            }

            const subPlanEl = byId('subPlan');
            if (subPlanEl) subPlanEl.textContent = planText;

            /* Plan full alone doesn't mean active any more. An ended
               trial keeps plan full and its dates on purpose, so the
               dashboard can say why the door closed, and this pill has
               to read the date and the status instead of calling a
               closed account Active. */
            const closed = Boolean(trial?.expired) || state?.accessRevoked === true
                || entitlementStatus === 'revoked';
            const statusRaw = hasAccountIssue
                ? 'needs review'
                : closed
                  ? 'closed'
                  : (plan === 'bundle' || plan === 'full' || plan === 'oculus')
                    ? 'active'
                    : entitlementStatus || 'pending review';
            const isActive =
                !hasAccountIssue && !closed &&
                (statusRaw === 'active' || (plan === 'bundle' && !statusRaw.includes('fail')));

            const statusPill = byId('statusPill');
            const statusText = byId('statusText');
            const statusLabel = hasAccountIssue ? 'Needs review'
                : trial?.expired ? 'Trial ended'
                : closed ? 'Closed'
                : isActive ? 'Active' : 'Pending review';
            const statusIcon = hasAccountIssue ? 'fa-triangle-exclamation' : isActive ? 'fa-check-circle' : 'fa-hourglass-half';

            if (statusText) statusText.textContent = statusLabel;
            if (statusPill) {
                const icon = statusPill.querySelector('i');
                if (icon) icon.className = 'fas ' + statusIcon;
                statusPill.classList.toggle('status-inactive', hasAccountIssue || !isActive);
            }
            /* Prefer entitlement dates (real membership), not another user's row (email fallback bug fixed server-side). */
            const rawSince =
                ent?.created_at ||
                ent?.updated_at ||
                profile.joinedDate ||
                profile.createdAt ||
                authUser?.created_at ||
                null;
            const sinceText = formatMemberDate(rawSince);
            const memberSinceEl = byId('memberSince');
            if (memberSinceEl) memberSinceEl.textContent = sinceText;
            document.dispatchEvent(new Event('bcs:account-profile-loaded'));

            return { hasAccountIssue };
        }

        if (!embedded) window.addEventListener('pageshow', async (e) => {
            if (!e.persisted) return;
            if (!supabase) supabase = await getSupabase();
            const { data } = await supabase.auth.getSession();
            if (!data?.session) { redirectToLogin('login.html'); return; }
        });

        async function initAccountPage() {
            // The layout goes away before the first await, not after it.
            // Embedded in the dashboard the markup is already on screen by
            // the time this runs, and standalone the auth gate used to
            // lift before the fetch, so both routes showed a profile with
            // a "Loading" email, a plan that wasn't a plan yet, and an
            // avatar letter belonging to nobody.
            if (!accountLoaded) {
                if (accountHold) accountHold.again();
                else accountHold = holdRegion(
                    [root.querySelector('.bs-settings-header'), root.querySelector('.bs-settings-layout')],
                    loadingMarkup('settings', { note: 'Your account' }));
            }
            // A skeleton carries no account, so the auth gate can lift
            // over it. Waiting for the session first left a blank page.
            releaseGate();
            try {
                if (!await ensureSession()) return false;

                const { checkPageMaintenance } = await import('/assets/js/supabase-auth-check.js');
                if (await checkPageMaintenance('account', 'maintenance.html', false)) return false;

                releaseGate();
                const state = await invokeMember('fetch_state');
                if (!state) return false;
                memberState = state;

                const { hasAccountIssue } = populatePage(state, sessionUser);

                canSaveProfile = true;
                if (!hasAccountIssue) hideAlert('profileError');
                accountLoaded = true;
                const hold = accountHold;
                accountHold = null;
                await hold?.release();
                return true;
            } catch (err) {
                releaseGate();
                console.error('Error loading account:', err);
                // A refresh that misses keeps the account that's on screen
                // and says so in the form. A first read that misses has
                // nothing honest underneath, so the card takes the layout.
                // Embedded, the shell still gets its false and owns what
                // happens to the slot from there.
                if (accountLoaded) {
                    const issue = byId('accountIssue');
                    if (issue) { issue.textContent = ACCOUNT_ISSUE_MESSAGE; issue.hidden = false; }
                    showAlert('profileError', err.message || ACCOUNT_ISSUE_MESSAGE);
                } else {
                    await accountHold?.fail(loadingError('Your account could not load.', {
                        detail: ACCOUNT_ISSUE_MESSAGE,
                        retry: 'Try again',
                    }), () => { void initAccountPage(); });
                }
                return false;
            }
        }

        byId('profileForm').addEventListener('submit', async function (e) {
            e.preventDefault();
            await ensureSession();
            if (!sessionUser) return;

            hideAlert('profileSuccess');
            hideAlert('profileError');

            const firstName = byId('firstName').value.trim();
            const lastName = byId('lastName').value.trim();
            const phone = byId('phone').value.trim();

            if (!canSaveProfile) {
                showAlert('profileError', ACCOUNT_ISSUE_MESSAGE);
                return;
            }

            if (!firstName || !lastName) {
                showAlert('profileError', 'First name and last name are required.');
                return;
            }

            const btn = byId('profileSaveBtn');
            btn.disabled = true;
            btn.setAttribute('aria-busy','true');
            btn.textContent = 'Saving…';

            try {
                const { error } = await supabase.auth.updateUser({
                    data: {
                        first_name: firstName,
                        last_name: lastName,
                        phone: phone || ''
                    }
                });
                if (error) throw error;
                showAlert('profileSuccess');
                autoHide('profileSuccess');
                await initAccountPage();
                if (embedded) {
                    const greeting = document.getElementById('welcomeName');
                    if (greeting) greeting.textContent = byId('firstName').value || 'there';
                }
            } catch (err) {
                showAlert('profileError', 'Failed to save: ' + (err.message || 'Unknown error'));
            } finally {
                btn.disabled = false;
                btn.removeAttribute('aria-busy');
                btn.textContent = 'Save changes';
                document.dispatchEvent(new Event('bcs:account-profile-finished'));
            }
        });

        byId('passwordForm').addEventListener('submit', async function (e) {
            e.preventDefault();
            await ensureSession();
            if (!sessionUser?.email) return;

            hideAlert('passwordSuccess');
            hideAlert('passwordError');

            const currentPwd = byId('currentPassword').value;
            const newPwd = byId('newPassword').value;
            const confirmPwd = byId('confirmPassword').value;

            if (!currentPwd) {
                showAlert('passwordError', 'Please enter your current password.');
                return;
            }
            if (newPwd.length < 8) {
                showAlert('passwordError', 'New password must be at least 8 characters.');
                return;
            }
            if (newPwd !== confirmPwd) {
                showAlert('passwordError', 'New passwords do not match.');
                return;
            }
            if (newPwd === currentPwd) {
                showAlert('passwordError', 'New password must be different from your current password.');
                return;
            }

            const btn = byId('passwordSaveBtn');
            btn.disabled = true;
            btn.textContent = 'Updating…';

            try {
                const { error: verifyErr } = await supabase.auth.signInWithPassword({
                    email: sessionUser.email,
                    password: currentPwd
                });
                if (verifyErr) {
                    showAlert('passwordError', 'Current password is incorrect.');
                    return;
                }

                const { error: updErr } = await supabase.auth.updateUser({ password: newPwd });
                if (updErr) throw updErr;

                showAlert('passwordSuccess');
                autoHide('passwordSuccess');
                byId('passwordForm').reset();
            } catch (err) {
                const msg = String(err?.message || '').toLowerCase();
                let friendly = 'Something went wrong. Please try again.';
                if (msg.includes('password') && msg.includes('weak')) friendly = 'Password is too weak. Choose a stronger one.';
                else if (msg.includes('rate') || msg.includes('many')) friendly = 'Too many attempts. Please wait a moment and try again.';
                showAlert('passwordError', friendly);
            } finally {
                btn.disabled = false;
                btn.textContent = 'Update password';
            }
        });

        return initAccountPage();
}
if (document.body.classList.contains('settings-account')) {
    void startAccountPage(document.querySelector('main.bs-settings'));
}
