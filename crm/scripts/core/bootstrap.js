export function createBootstrap(deps) {
    const {
        getState,
        authService,
        dataService,
        savedFilterService,
        render,
        handleAuthStateChange,
        flashNotice,
        getPublicAuthMessage,
        resetAuthenticatedCrmState,
        hasActiveAdminProfile,
        hasPermission,
        PERMISSIONS,
        shouldUseLocalWorkspaceFiltering,
        applyFullClientDataSnapshot,
        applyWorkspaceMetadataSnapshot,
        refreshCalendarEvents,
        ensureEmailWorkspaceLoaded,
        clearEmailWorkspaceAutoRefresh,
        supportsServerWorkspacePaging,
        refreshWorkspacePage,
        mergeClientCache,
        canAccessClient,
        loadLeadCalendarEvents,
        getAccessibleClientById
    } = deps;

    let refreshDataPromise = null;

    async function bootstrap() {
        render();

        try {
            await authService.bindAuthListener(handleAuthStateChange);
            const state = getState();
            state.session = await authService.initialize();
            state.authUser = authService.getAuthUser();
            state.profile = authService.getProfile();
        } catch (error) {
            const state = getState();
            state.session = null;
            state.authUser = null;
            state.profile = null;
            flashNotice(
                getPublicAuthMessage(error.message, 'Unable to open the CRM sign-in page right now. Please refresh and try again.'),
                'error'
            );
        } finally {
            getState().authResolved = true;
        }

        render();

        if (getState().session) {
            await refreshData();
        }
    }

    async function refreshData() {
        if (refreshDataPromise) {
            return refreshDataPromise;
        }

        refreshDataPromise = (async () => {
            const state = getState();

            if (!state.session) {
                state.isLoading = false;
                render();
                return;
            }

            state.isLoading = true;
            render();

            try {
                const refreshedSession = await authService.updateSessionFromUser(state.session?.id);

                if (state.session && !refreshedSession) {
                    await authService.logout();
                    state.session = null;
                    state.authUser = null;
                    state.profile = null;
                    state.isLoading = false;
                    resetAuthenticatedCrmState();
                    flashNotice('Your CRM session is no longer active.', 'error');
                    return;
                }

                state.authUser = authService.getAuthUser();
                state.profile = authService.getProfile();
                if (state.currentView === 'admin' && !hasActiveAdminProfile()) {
                    state.currentView = state.lastWorkspaceView || 'clients';
                }
                if (state.currentView === 'assigned-leads' && !hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
                    state.currentView = 'clients';
                }
                if (state.lastWorkspaceView === 'assigned-leads' && !hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
                    state.lastWorkspaceView = 'clients';
                }
                const usersPromise = authService.listUsers();
                state.session = refreshedSession || state.session;
                const savedFiltersPromise = savedFilterService.listVisible(state.session);

                if (state.currentView === 'admin' || shouldUseLocalWorkspaceFiltering()) {
                    applyFullClientDataSnapshot(await dataService.initialize());
                } else {
                    applyWorkspaceMetadataSnapshot(await dataService.initializeWorkspace());
                }
                [state.users, state.savedFilters] = await Promise.all([usersPromise, savedFiltersPromise]);

                if (state.calendar.filter === 'all' && !hasActiveAdminProfile()) {
                    state.calendar.filter = 'mine';
                }
                await refreshCalendarEvents({ force: true, renderWhileLoading: false });
                if (state.currentView === 'email' && hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
                    await ensureEmailWorkspaceLoaded({ force: true, renderWhileLoading: false, preserveThread: true });
                } else {
                    clearEmailWorkspaceAutoRefresh();
                }

                if (supportsServerWorkspacePaging() && state.currentView !== 'admin') {
                    const workspaceScope = state.lastWorkspaceView === 'members' ? 'members' : 'leads';
                    await refreshWorkspacePage(workspaceScope, { renderWhileLoading: false });
                }

                if (state.detailClientId) {
                    const detailedLead = await dataService.getClientById(state.detailClientId);

                    if (detailedLead && canAccessClient(detailedLead)) {
                        mergeClientCache([detailedLead]);
                        await loadLeadCalendarEvents(state.detailClientId, { force: true });
                    }
                }

                if (state.detailClientId && !getAccessibleClientById(state.detailClientId)) {
                    state.detailClientId = null;
                    state.detailEditMode = false;
                    state.editingNoteId = null;
                    if (state.currentView === 'lead-detail') {
                        state.currentView = state.lastWorkspaceView || 'clients';
                    }
                }

                state.workspaceLoaded = true;
            } catch (error) {
                flashNotice(error.message || 'Unable to load the CRM workspace.', 'error');
            } finally {
                state.isLoading = false;
                render();
            }
        })();

        try {
            return await refreshDataPromise;
        } finally {
            refreshDataPromise = null;
        }
    }

    return {
        bootstrap,
        refreshData
    };
}