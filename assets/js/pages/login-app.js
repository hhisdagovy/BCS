import { getSupabase, setSupabaseRememberPreference } from '/src/lib/supabase-browser.js';
        import { parseFunctionsHttpError } from '/src/lib/parse-functions-http-error.js';
        import { isEntitlementBlocked } from '/assets/js/supabase-member-access.js';
        import {
            INACTIVE_ACCOUNT_REASON,
            redirectIfLoggedIn,
            safeLoginNext,
            writeMemberHint
        } from '/assets/js/supabase-auth-check.js';

        // The button carries every wait on this page. The form itself
        // never collapses or trades places with a placeholder, because
        // the member already filled it in and the composition holding
        // still is what says their sign-in is being handled. Working
        // means disabled, aria-busy, the loading mark the reset button
        // already uses, and one quiet pass of light in login.css.
        const loginForm = document.getElementById('loginForm');
        const loginButton = loginForm.querySelector('.login-button');
        const loginButtonRest = loginButton.innerHTML;
        const loginFields = [document.getElementById('email'), document.getElementById('password')];
        let loginBusy = false;

        function setLoginWorking(label, lockFields) {
            loginBusy = true;
            loginButton.disabled = true;
            loginButton.setAttribute('aria-busy', 'true');
            loginForm.setAttribute('aria-busy', 'true');
            loginButton.innerHTML = '<img class="bcs-icon bcs-icon-spin" src="/assets/icons/loading.svg" width="16" height="16" alt="" aria-hidden="true"> ' + label;
            if (lockFields) loginFields.forEach(field => { field.readOnly = true; });
        }

        function clearLoginWorking() {
            loginBusy = false;
            loginButton.disabled = false;
            loginButton.removeAttribute('aria-busy');
            loginForm.removeAttribute('aria-busy');
            loginButton.innerHTML = loginButtonRest;
            loginFields.forEach(field => { field.readOnly = false; });
        }

        // A member with a live session shouldn't get a usable form for a
        // second and then get jumped to the Dashboard. The stored token
        // is the tell, and it's readable right now: no token means
        // signed out, so the form is simply the form and nobody waits on
        // a check that can't change anything. A token holds the button
        // while the check runs, the fields stay typeable in case the
        // token turns out stale, and the button comes back the moment
        // the session doesn't. A real session always navigates away,
        // to the destination or to the inactive notice, so the hold
        // stays up until the page leaves, with a failsafe in case that
        // check hangs on the network.
        function holdForSessionCheck() {
            let stored = false;
            try {
                stored = [localStorage, sessionStorage].some(store => {
                    for (let i = 0; i < store.length; i += 1) {
                        const key = store.key(i);
                        if (key && key.indexOf('sb-') === 0 && key.indexOf('auth-token') !== -1) return true;
                    }
                    return false;
                });
            } catch (_e) {}
            if (!stored) {
                clearLoginWorking();
                return;
            }
            setLoginWorking('Checking your session…', false);
            const failsafe = setTimeout(clearLoginWorking, 12000);
            getSupabase()
                .then(supabase => supabase.auth.getSession())
                .then(({ data }) => {
                    if (!data?.session) {
                        clearTimeout(failsafe);
                        clearLoginWorking();
                    }
                })
                .catch(() => {
                    clearTimeout(failsafe);
                    clearLoginWorking();
                });
        }
        holdForSessionCheck();
        // Coming back through the browser cache reruns the redirect
        // check, so the button has to be honest again too, not stuck on
        // whatever it said when the member left.
        window.addEventListener('pageshow', (e) => {
            if (e.persisted) holdForSessionCheck();
        });

        // Real Supabase session: leave login. Stale bluechip_* flags alone stay
        // on this page until redirectIfLoggedIn clears them (no session path).
        // A gate sent this browser here with a next path, so an existing
        // session lands on the guide it asked for, not on the dashboard.
        // The stored next only clears once the redirect is real, because a
        // signed-out member still needs it after the form succeeds.
        function pendingLoginNext() {
            try {
                const fromUrl = safeLoginNext(new URLSearchParams(window.location.search).get('next'));
                if (fromUrl) return fromUrl;
            } catch (_e) {}
            try { return safeLoginNext(sessionStorage.getItem('bcs-login-next')); } catch (_e) { return null; }
        }
        redirectIfLoggedIn(pendingLoginNext() || 'dashboard.html', {
            beforeRedirect() {
                try { sessionStorage.removeItem('bcs-login-next'); } catch (_e) {}
            }
        });

        const errorMessage = document.getElementById('errorMessage');
        const successMessage = document.getElementById('successMessage');
        errorMessage.setAttribute('role', 'alert');
        const fpBackdrop = document.getElementById('fpBackdrop');
        const fpClose = document.getElementById('fpClose');
        const fpSubmit = document.getElementById('fpSubmit');
        const fpEmail = document.getElementById('fpEmail');
        const fpFeedback = document.getElementById('fpFeedback');
        const googleLoginBtn = document.getElementById('googleLogin');

        function hideMessages() {
            errorMessage.style.display = 'none';
            successMessage.style.display = 'none';
        }

        function showError(message) {
            errorMessage.textContent = message;
            errorMessage.style.display = 'block';
        }

        function clearStoredLoginState() {
            localStorage.removeItem('bluechip_logged_in');
            localStorage.removeItem('bluechip_user_email');
            sessionStorage.removeItem('bluechip_logged_in');
            sessionStorage.removeItem('bluechip_user_email');
        }

        function persistLoginState(email, rememberMe) {
            clearStoredLoginState();
            const storage = rememberMe ? localStorage : sessionStorage;
            storage.setItem('bluechip_logged_in', 'true');
            storage.setItem('bluechip_user_email', email || '');
            // The public site cannot read this origin's storage. The hint
            // cookie is how it learns a member is signed in.
            writeMemberHint('1', { remember: rememberMe });
        }

        async function resolveLoginDestination(supabase, authUser) {
            const normalizedEmail = String(authUser?.email || '').trim().toLowerCase();
            const metadata = authUser?.user_metadata || {};
            const setupCompleted = metadata.setup_completed === true;

            let entitlement = null;
            const byUser = await supabase
                .from('bcs_entitlements')
                .select('entitlement_status, plan, user_id, email, allowed_ticker, allowed_tickers')
                .eq('user_id', authUser.id)
                .maybeSingle();

            if (!byUser.error && byUser.data) {
                entitlement = byUser.data;
            } else if (normalizedEmail) {
                const byEmail = await supabase
                    .from('bcs_entitlements')
                    .select('entitlement_status, plan, user_id, email, allowed_ticker, allowed_tickers')
                    .eq('email', normalizedEmail)
                    .maybeSingle();

                if (!byEmail.error && byEmail.data) {
                    entitlement = byEmail.data;
                }
            }

            if (!entitlement) {
                try { sessionStorage.removeItem('bcs_nav_plan'); } catch (_) {}
                return 'welcome-setup.html';
            }

            const status = String(entitlement.entitlement_status || '').toLowerCase();
            const plan = String(entitlement.plan || entitlement.plan_key || '').toLowerCase();
            try {
                sessionStorage.setItem('bcs_nav_plan', plan || '');
            } catch (_) {}
            const allowed = String(entitlement.allowed_ticker || '').trim();
            const list = Array.isArray(entitlement.allowed_tickers)
                ? entitlement.allowed_tickers.filter(Boolean)
                : [];
            const singleNeedsChannel =
                plan === 'single' && !allowed && list.length === 0;

            if (
                status === 'pending_channel_selection' ||
                singleNeedsChannel ||
                !setupCompleted
            ) {
                return 'welcome-setup.html';
            }

            if (isEntitlementBlocked(status)) {
                return null;
            }

            try {
                const next = safeLoginNext(sessionStorage.getItem('bcs-login-next'));
                if (next) {
                    sessionStorage.removeItem('bcs-login-next');
                    return next;
                }
            } catch (_e) {}
            return 'dashboard.html';
        }

        (function showLoginReasonFromUrl() {
            try {
                const reason = new URLSearchParams(window.location.search).get('reason') || '';
                if (reason === INACTIVE_ACCOUNT_REASON) {
                    showError('This account is inactive. Contact support@bcs.ad if you need help.');
                } else if (reason === 'session') {
                    showError('Your Session Ended');
                }
            } catch (_e) {
                // Ignore malformed query strings.
            }
        })();

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            // One sign-in at a time. Enter during the session hold or a
            // double tap shouldn't stack attempts.
            if (loginBusy) return;
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            const rememberMe = document.getElementById('remember').checked;
            hideMessages();
            setLoginWorking('Signing you in…', true);

            try {
                setSupabaseRememberPreference(rememberMe);
                // Session-only login: drop any prior localStorage Supabase tokens so
                // this tab is not dual-homed with an old "remember me" session.
                if (!rememberMe) {
                    try {
                        for (let i = localStorage.length - 1; i >= 0; i -= 1) {
                            const key = localStorage.key(i);
                            if (key && key.indexOf('sb-') === 0) localStorage.removeItem(key);
                        }
                    } catch (_e) {}
                }
                const supabase = await getSupabase();
                const { data, error } = await supabase.auth.signInWithPassword({ email, password });

                if (error || !data?.user) {
                    throw error || new Error('Invalid email or password.');
                }

                persistLoginState(data.user.email, rememberMe);
                /* Stale flag from legacy Firebase flows made the member nav show ADMIN. */
                try {
                    localStorage.removeItem('bluechip_is_admin');
                } catch (_e) {}

                const destination = await resolveLoginDestination(supabase, data.user);
                if (!destination) {
                    await supabase.auth.signOut();
                    clearStoredLoginState();
                    writeMemberHint('0');
                    clearLoginWorking();
                    showError('This account is inactive. Contact support@bcs.ad if you need help.');
                    return;
                }
                // The destination check is done, so the page goes now.
                // The old success banner plus a 900ms timer made a
                // finished sign-in feel like another wait, and the
                // banner shoved the form down right before leaving.
                setLoginWorking('Welcome back', true);
                window.location.href = destination;
            } catch (error) {
                const msg = String(error?.message || '').toLowerCase();
                let errorMsg = 'Invalid email or password. Please try again.';

                if (msg.includes('invalid login credentials')) {
                    errorMsg = 'Invalid email or password. Please try again.';
                } else if (msg.includes('email')) {
                    errorMsg = 'Please enter a valid email address.';
                } else if (msg.includes('too many')) {
                    errorMsg = 'Too many attempts. Please wait and try again.';
                }

                clearLoginWorking();
                showError(errorMsg);
                console.error('Supabase login error:', error);
            }
        });

        if (googleLoginBtn) {
            googleLoginBtn.addEventListener('click', async () => {
                hideMessages();
                showError('Google Sign-In is temporarily disabled during auth migration. Use email login.');
            });
        }

        function openFpModal() {
            fpBackdrop.classList.add('active');
            fpFeedback.style.display = 'none';
            fpEmail.value = document.getElementById('email').value || '';
            fpSubmit.disabled = false;
            fpSubmit.innerHTML = '<img class="bcs-icon" src="/assets/icons/send.svg" width="24" height="24" alt="" aria-hidden="true"> Send Reset Link';
            setTimeout(() => fpEmail.focus(), 80);
        }

        function closeFpModal() {
            fpBackdrop.classList.remove('active');
        }

        document.getElementById('forgotPasswordLink').addEventListener('click', (e) => {
            e.preventDefault();
            openFpModal();
        });

        fpClose.addEventListener('click', closeFpModal);
        fpBackdrop.addEventListener('click', (e) => {
            if (e.target === fpBackdrop) closeFpModal();
        });
        fpEmail.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') fpSubmit.click();
        });

        fpSubmit.addEventListener('click', async () => {
            const email = fpEmail.value.trim();
            fpFeedback.style.display = 'none';

            if (!email) {
                fpFeedback.textContent = 'Please enter your email address.';
                fpFeedback.className = 'fp-feedback error';
                fpFeedback.style.display = 'block';
                fpEmail.focus();
                return;
            }

            fpSubmit.disabled = true;
            fpSubmit.innerHTML = '<img class="bcs-icon bcs-icon-spin" src="/assets/icons/loading.svg" width="24" height="24" alt="" aria-hidden="true"> Sending…';

            try {
                const supabase = await getSupabase();
                const redirectTo = `${window.location.origin}/reset-password.html`;
                const { data, error } = await supabase.functions.invoke('send-password-reset', {
                    body: { email, redirectTo },
                });

                if (error) {
                    const detail = await parseFunctionsHttpError(error);
                    throw new Error(detail || error.message || 'Unable to send reset email.');
                }
                if (data && data.error) throw new Error(data.error);

                fpFeedback.textContent = data?.message || 'If an account exists for that email, a reset link has been sent.';
                fpFeedback.className = 'fp-feedback success';
                fpFeedback.style.display = 'block';
                fpSubmit.innerHTML = '<img class="bcs-icon" src="/assets/icons/win.svg" width="24" height="24" alt="" aria-hidden="true"> Email Sent';
            } catch (err) {
                fpFeedback.textContent = 'Something went wrong. Please try again.';
                fpFeedback.className = 'fp-feedback error';
                fpFeedback.style.display = 'block';
                fpSubmit.disabled = false;
                fpSubmit.innerHTML = '<img class="bcs-icon" src="/assets/icons/send.svg" width="24" height="24" alt="" aria-hidden="true"> Send Reset Link';
                console.error('Supabase password reset error:', err);
            }
        });
