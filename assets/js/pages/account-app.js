        import { getSupabase } from '/src/lib/supabase-browser.js';
import { redirectToLogin } from '/assets/js/supabase-auth-check.js';
        import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
        import { unwrapMemberPayload } from '/src/lib/member-state-unwrap.js';

        const SUPPORT_EMAIL = 'support@bluechipsignals.online';
        const ACCOUNT_ISSUE_MESSAGE =
            `We couldn't verify your membership details. Please contact support at ${SUPPORT_EMAIL}.`;

        let supabase = null;
        let sessionUser = null;
        let memberState = null;
        let canSaveProfile = true;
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
            const el = document.getElementById('avatarStatus');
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
            const letterEl = document.getElementById('avatarPreviewLetter');
            const imgEl = document.getElementById('avatarPreviewImg');
            const removeBtn = document.getElementById('avatarRemoveBtn');
            const posWrap = document.getElementById('avatarPositionWrap');
            const posInput = document.getElementById('avatarPosY');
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
            if (posWrap) posWrap.hidden = !url;
            if (posInput) {
                posInput.value = String(y);
                posInput.setAttribute('aria-valuenow', String(y));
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

        window.logout = async function () {
            try {
                await ensureSession();
                await supabase.auth.signOut();
            } catch (_) {}
            localStorage.removeItem('bluechip_logged_in');
            localStorage.removeItem('bluechip_user_email');
            localStorage.removeItem('bluechip_is_admin');
            sessionStorage.removeItem('bluechip_logged_in');
            sessionStorage.removeItem('bluechip_user_email');
            sessionStorage.removeItem('bcs_post_setup');
            sessionStorage.removeItem('bcs_nav_avatar');
            sessionStorage.removeItem('bcs_nav_avatar_pos_y');
            window.location.replace('login.html');
        };

        document.getElementById('avatarFile')?.addEventListener('change', async function (e) {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file) return;
            await ensureSession();
            if (!sessionUser) return;
            setAvatarStatus('Uploading…');
            try {
                const url = await uploadAvatarFile(file);
                const first = document.getElementById('firstName')?.value || '';
                renderAvatarPreview(url, first, sessionUser.email || '', currentAvatarPosY);
                setAvatarStatus('Photo updated. Adjust position if needed.', 'ok');
                setTimeout(() => setAvatarStatus(''), 4000);
            } catch (err) {
                console.error('Avatar upload failed:', err);
                setAvatarStatus(err.message || 'Upload failed.', 'error');
            }
        });

        document.getElementById('avatarRemoveBtn')?.addEventListener('click', async function () {
            await ensureSession();
            if (!sessionUser) return;
            setAvatarStatus('Removing…');
            try {
                await removeAvatar();
                const first = document.getElementById('firstName')?.value || '';
                renderAvatarPreview('', first, sessionUser.email || '', AVATAR_POS_DEFAULT);
                setAvatarStatus('Photo removed.', 'ok');
                setTimeout(() => setAvatarStatus(''), 3500);
            } catch (err) {
                console.error('Avatar remove failed:', err);
                setAvatarStatus(err.message || 'Could not remove photo.', 'error');
            }
        });

        document.getElementById('avatarPosY')?.addEventListener('input', function (e) {
            const y = clampPosY(e.target.value);
            currentAvatarPosY = y;
            e.target.setAttribute('aria-valuenow', String(y));
            const imgEl = document.getElementById('avatarPreviewImg');
            applyAvatarObjectPosition(imgEl, y);
            const first = document.getElementById('firstName')?.value || '';
            syncAvatarMenu(first, sessionUser?.email || '', currentAvatarUrl, y);
            schedulePosSave(y);
        });

        function showAlert(id, msg) {
            const el = document.getElementById(id);
            if (!el) return;
            const msgEl = el.querySelector('span');
            if (msgEl && msg) msgEl.textContent = msg;
            el.classList.add('show');
        }

        function hideAlert(id) {
            const el = document.getElementById(id);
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

            document.getElementById('firstName').value = profile.firstName || '';
            document.getElementById('lastName').value = profile.lastName || '';
            document.getElementById('email').value = authUser?.email || profile.email || '';
            document.getElementById('phone').value = profile.phone || '';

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

            const heroDesc = document.getElementById('heroDesc');
            const greetName = profile.firstName || (authUser?.email ? authUser.email.split('@')[0] : '');
            if (heroDesc && hasAccountIssue) {
                heroDesc.textContent = `We need to review your membership details. Please contact support at ${SUPPORT_EMAIL}.`;
            } else if (heroDesc && greetName) {
                heroDesc.textContent =
                    'Welcome back, ' + greetName + '. Manage your profile, security, and subscription.';
            }

            let planText;
            if (hasAccountIssue) {
                planText = 'Membership details unavailable';
            } else if (plan === 'bundle') {
                planText = 'Full Bundle — All channels';
            } else if (plan === 'single' && allowedTicker) {
                planText = 'Single channel · ' + allowedTicker;
            } else if (plan === 'single' && pendingSingle) {
                planText = 'Single channel · Pending selection';
            } else {
                planText = 'Membership review needed';
            }

            const subPlanEl = document.getElementById('subPlan');
            if (subPlanEl) subPlanEl.textContent = planText;
            const heroPlanEl = document.getElementById('heroPlan');
            if (heroPlanEl) heroPlanEl.textContent = planText;

            const statusRaw = hasAccountIssue
                ? 'needs review'
                : plan === 'bundle'
                  ? 'active'
                  : entitlementStatus || 'pending review';
            const isActive =
                !hasAccountIssue &&
                (statusRaw.includes('active') || (plan === 'bundle' && !statusRaw.includes('fail')));

            const statusPill = document.getElementById('statusPill');
            const statusText = document.getElementById('statusText');
            const heroChip = document.getElementById('heroStatusChip');
            const heroChipText = document.getElementById('heroStatusText');
            const statusLabel = hasAccountIssue ? 'Needs review' : isActive ? 'Active' : 'Pending review';
            const statusIcon = hasAccountIssue ? 'fa-triangle-exclamation' : isActive ? 'fa-check-circle' : 'fa-hourglass-half';

            if (statusText) statusText.textContent = statusLabel;
            if (heroChipText) heroChipText.textContent = statusLabel;
            if (statusPill) {
                const icon = statusPill.querySelector('i');
                if (icon) icon.className = 'fas ' + statusIcon;
                statusPill.classList.toggle('status-inactive', hasAccountIssue || !isActive);
            }
            if (heroChip) {
                const icon = heroChip.querySelector('i');
                if (icon) icon.className = 'fas ' + statusIcon;
                heroChip.classList.toggle('status-inactive', hasAccountIssue || !isActive);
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
            const memberSinceEl = document.getElementById('memberSince');
            if (memberSinceEl) memberSinceEl.textContent = sinceText;
            const heroSinceEl = document.getElementById('heroSince');
            if (heroSinceEl) heroSinceEl.textContent = sinceText;

            return { hasAccountIssue };
        }

        window.addEventListener('pageshow', async (e) => {
            if (!e.persisted) return;
            if (!supabase) supabase = await getSupabase();
            const { data } = await supabase.auth.getSession();
            if (!data?.session) { redirectToLogin('login.html'); return; }
        });

        async function initAccountPage() {
            try {
                await ensureSession();
                if (!sessionUser) return;

                const { checkPageMaintenance } = await import('/assets/js/supabase-auth-check.js');
                if (await checkPageMaintenance('account', 'maintenance.html', false)) return;

                document.documentElement.classList.remove('bcs-auth-pending');
                const state = await invokeMember('fetch_state');
                if (!state) return;
                memberState = state;

                const { hasAccountIssue } = populatePage(state, sessionUser);

                canSaveProfile = true;
                if (hasAccountIssue) {
                    showAlert('profileError', ACCOUNT_ISSUE_MESSAGE);
                } else {
                    hideAlert('profileError');
                }
            } catch (err) {
                document.documentElement.classList.remove('bcs-auth-pending');
                console.error('Error loading account:', err);
                showAlert('profileError', err.message || ACCOUNT_ISSUE_MESSAGE);
            }
        }

        initAccountPage();

        document.getElementById('profileForm').addEventListener('submit', async function (e) {
            e.preventDefault();
            await ensureSession();
            if (!sessionUser) return;

            hideAlert('profileSuccess');
            hideAlert('profileError');

            const firstName = document.getElementById('firstName').value.trim();
            const lastName = document.getElementById('lastName').value.trim();
            const phone = document.getElementById('phone').value.trim();

            if (!canSaveProfile) {
                showAlert('profileError', ACCOUNT_ISSUE_MESSAGE);
                return;
            }

            if (!firstName || !lastName) {
                showAlert('profileError', 'First name and last name are required.');
                return;
            }

            const btn = document.getElementById('profileSaveBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…';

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
            } catch (err) {
                showAlert('profileError', 'Failed to save: ' + (err.message || 'Unknown error'));
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-save"></i> Save Changes';
            }
        });

        document.getElementById('passwordForm').addEventListener('submit', async function (e) {
            e.preventDefault();
            await ensureSession();
            if (!sessionUser?.email) return;

            hideAlert('passwordSuccess');
            hideAlert('passwordError');

            const currentPwd = document.getElementById('currentPassword').value;
            const newPwd = document.getElementById('newPassword').value;
            const confirmPwd = document.getElementById('confirmPassword').value;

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

            const btn = document.getElementById('passwordSaveBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Updating…';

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
                document.getElementById('passwordForm').reset();
            } catch (err) {
                const msg = String(err?.message || '').toLowerCase();
                let friendly = 'Something went wrong. Please try again.';
                if (msg.includes('password') && msg.includes('weak')) friendly = 'Password is too weak. Choose a stronger one.';
                else if (msg.includes('rate') || msg.includes('many')) friendly = 'Too many attempts. Please wait a moment and try again.';
                showAlert('passwordError', friendly);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-key"></i> Change Password';
            }
        });
