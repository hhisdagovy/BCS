export function createClickDelegation(deps) {
    const {
        DEFAULT_LEAD_COLUMNS,
        PERMISSIONS,
        addTagFromSuggestion,
        applyCalendarClientSuggestionSelection,
        applySavedFilter,
        authService,
        backfillLeadTimeZones,
        buildTimeZoneBackfillSummary,
        canEditNoteEntry,
        canEnterLeadEditMode,
        canManageCalendarEvent,
        clearClientFilters,
        clearFilterGroup,
        clearSignatureAsset,
        closeAdvancedFiltersPanel,
        closeDrawer,
        closeModal,
        copyTextToClipboard,
        dataService,
        deleteClient,
        deleteDispositionDefinition,
        deleteEmailTemplate,
        deleteEmailThread,
        deleteFilter,
        deleteTagDefinition,
        deleteUser,
        downloadTextFile,
        ensureCalendarEventsForDate,
        ensureEmailWorkspaceLoaded,
        exportClientsToCsv,
        flashNotice,
        focusCalendarClientSearchInput,
        focusFilterInput,
        focusToolbarSearchInput,
        getAccessibleClientById,
        getCalendarEventById,
        getCalendarSelectedDate,
        getDateKey,
        getDefaultScopeForView,
        getLeadEmailHistory,
        getLeadFormSnapshot,
        getLeadNoteById,
        getMonthCursorDate,
        getMonthCursorValue,
        getSearchSurfaceFromElement,
        getUserById,
        getValidAdminTab,
        getValidSettingsSection,
        getVisibleClients,
        getWorkspaceDisplayCount,
        handleBulkAssign,
        handleImportConfirm,
        hasActiveAdminProfile,
        hasActiveToolbarSearch,
        hasPermission,
        hasUnsavedLeadEditChanges,
        initializeFilterAccordionState,
        isAssignedLeadsView,
        isWorkspaceListView,
        loadEmailThreads,
        loadFullClientDataset,
        loadSelectedEmailThread,
        logout,
        navigateLeadDetail,
        normalizeEmailAddress,
        normalizeMailboxKind,
        normalizeSignatureModeValue,
        normalizeWhitespace,
        openDrawer,
        openEmailComposerDrawer,
        openLeadDetailPage,
        openModal,
        openReplyComposer,
        openSearchPreviewDrawer,
        parseDateKey,
        parseTags,
        persistWorkspaceUiState,
        preserveCalendarEventDraft,
        quickLogin,
        reassignClientsFromUser,
        refreshCalendarEvents,
        refreshData,
        refreshEmailTemplates,
        refreshWorkspaceAfterMutation,
        refreshWorkspaceChrome,
        refreshWorkspacePage,
        removeFilterToken,
        removeTagFromPicker,
        render,
        renderDrawer,
        renderModal,
        renderPanels,
        renderTopbar,
        rerenderEmailComposeUi,
        resetToolbarSuggestions,
        resolveLeadEmailHistoryIndex,
        restoreSampleData,
        saveDispositionDefinition,
        saveEmailTemplate,
        saveLeadPayload,
        saveTagDefinition,
        savedFilterService,
        selectVisibleLeads,
        setSearchShellExpanded,
        setSidebarOpen,
        setSignatureEditorActiveSubpanel,
        setSignatureEditorActiveTab,
        setSignatureEditorMode,
        setSignaturePreviewVisibility,
        shouldShowMobileSearch,
        shouldShowSearchSuggestions,
        state,
        syncActiveEmailMailbox,
        syncEmailComposerDraft,
        toggleEmailThreadStar,
        toggleFilterAccordionSection,
        toggleLeadSelection,
        togglePageLeadSelection,
        updateSignatureEditorPreview
    } = deps;

    return function registerClickDelegation() {
        document.addEventListener('click', async (event) => {
            
            
                if (event.target.matches('.crm-search')) {
                    state.activeSearchSurface = getSearchSurfaceFromElement(event.target);
                    state.activeSearchCaret = event.target.selectionStart ?? event.target.value.length;
                }
            
                const signatureTabButton = event.target.closest('[data-signature-tab-button]');
                if (signatureTabButton) {
                    const form = signatureTabButton.closest('form');
                    const nextTab = signatureTabButton.dataset.signatureTab;
            
                    if (form) {
                        setSignatureEditorActiveTab(form, nextTab);
            
                        if (nextTab === 'template') {
                            setSignatureEditorMode(form, 'template', { activateTab: false });
                        } else if (nextTab === 'html') {
                            setSignatureEditorMode(form, 'html_override', { activateTab: false });
                        } else {
                            updateSignatureEditorPreview(form, {
                                preservePlainText: normalizeSignatureModeValue(form.querySelector('[data-signature-mode-input]')?.value) === 'plain_text'
                            });
                        }
                    }
            
                    return;
                }
            
                const signatureGroupButton = event.target.closest('[data-signature-group-button]');
                if (signatureGroupButton) {
                    setSignatureEditorActiveSubpanel(signatureGroupButton.closest('form'), signatureGroupButton.dataset.signatureGroup);
                    return;
                }
            
                const signaturePreviewToggle = event.target.closest('[data-signature-preview-toggle]');
                if (signaturePreviewToggle) {
                    const form = signaturePreviewToggle.closest('form');
                    const templateShell = form?.querySelector('[data-signature-template-shell]');
                    const isCurrentlyVisible = templateShell ? !templateShell.classList.contains('is-preview-hidden-mobile') : state.showSignaturePreview;
                    setSignaturePreviewVisibility(form, !isCurrentlyVisible);
                    return;
                }
            
                const setPlainTextButton = event.target.closest('[data-signature-set-mode]');
                if (setPlainTextButton) {
                    const form = setPlainTextButton.closest('form');
            
                    if (form) {
                        setSignatureEditorMode(form, setPlainTextButton.dataset.signatureSetMode);
                    }
            
                    return;
                }
            
                const clearSignatureAssetButton = event.target.closest('[data-signature-clear-asset]');
                if (clearSignatureAssetButton) {
                    clearSignatureAsset(clearSignatureAssetButton.closest('form'), clearSignatureAssetButton.dataset.signatureClearAsset);
                    return;
                }
            
                const actionEl = event.target.closest('[data-action]');
                const clickedInsideAdvancedFilters = event.target.closest('.lead-history-advanced-shell');
                const clickedInsideDesktopNav = event.target.closest('.crm-primary-nav');
            
                if (!actionEl) {
                    if (state.filtersPanelOpen && !clickedInsideAdvancedFilters) {
                        closeAdvancedFiltersPanel();
                        return;
                    }
            
                    if ((state.savedViewsMenuOpen && !event.target.closest('.lead-views-menu-shell'))
                        || (state.actionsMenuOpen && !event.target.closest('.lead-actions-menu-shell'))
                        || (state.columnsMenuOpen && !event.target.closest('.lead-columns-menu-shell'))) {
                        state.savedViewsMenuOpen = false;
                        state.actionsMenuOpen = false;
                        state.columnsMenuOpen = false;
                        renderPanels();
                        return;
                    }
            
                    let shouldRefreshTopbar = false;
            
                    if (state.desktopNavOpen && !clickedInsideDesktopNav) {
                        state.desktopNavOpen = false;
                        shouldRefreshTopbar = true;
                    }
            
                    if (shouldShowSearchSuggestions() && !event.target.closest('.search-shell')) {
                        resetToolbarSuggestions();
                        shouldRefreshTopbar = true;
                    }
            
                    if (shouldRefreshTopbar) {
                        renderTopbar();
                    }
                    return;
                }
            
                const { action } = actionEl.dataset;
            
                if (state.desktopNavOpen && action !== 'toggle-desktop-nav' && !clickedInsideDesktopNav) {
                    state.desktopNavOpen = false;
                }
            
                if (state.searchSuggestionsOpen && action !== 'select-search-suggestion' && !actionEl.closest('.search-shell')) {
                    resetToolbarSuggestions();
                    renderTopbar();
                }
            
                if (state.filtersPanelOpen && action !== 'open-filters' && !actionEl.closest('.lead-history-advanced-shell')) {
                    state.filtersPanelOpen = false;
                }
            
                if (state.savedViewsMenuOpen && action !== 'toggle-saved-views-menu' && !actionEl.closest('.lead-views-menu-shell')) {
                    state.savedViewsMenuOpen = false;
                }
            
                if (state.actionsMenuOpen && action !== 'toggle-actions-menu' && !actionEl.closest('.lead-actions-menu-shell')) {
                    state.actionsMenuOpen = false;
                }
            
                if (state.columnsMenuOpen && action !== 'toggle-columns-menu' && action !== 'reset-columns' && !actionEl.closest('.lead-columns-menu-shell')) {
                    state.columnsMenuOpen = false;
                }
            
                if (action === 'quick-login') {
                    try {
                        state.session = await authService.quickLogin(actionEl.dataset.userId);
                        flashNotice(`Logged in as ${state.session.name}.`, 'success');
                        await refreshData();
                    } catch (error) {
                        flashNotice(error.message, 'error');
                    }
                    return;
                }
            
                if (action === 'logout') {
                    try {
                        await authService.logout();
                    } catch (error) {
                        flashNotice(error.message || 'Unable to sign out of the CRM.', 'error');
                        return;
                    }
                    return;
                }
            
                if (action === 'return-main-site') {
                    window.location.href = '../';
                    return;
                }
            
                if (action === 'dismiss-notice') {
                    state.notice = null;
                    render();
                    return;
                }
            
                if (action === 'toggle-auth-password') {
                    const input = document.getElementById('crm-login-password');
                    const icon = actionEl.querySelector('i');
            
                    if (!input || !icon) {
                        return;
                    }
            
                    const showPassword = input.type === 'password';
                    input.type = showPassword ? 'text' : 'password';
                    icon.classList.toggle('fa-eye', !showPassword);
                    icon.classList.toggle('fa-eye-slash', showPassword);
                    actionEl.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
                    actionEl.setAttribute('aria-pressed', showPassword ? 'true' : 'false');
                    return;
                }
            
                if (action === 'toggle-sidebar') {
                    const nextIsOpen = !state.sidebarOpen;
                    state.desktopNavOpen = false;
                    state.mobileSearchOpen = false;
                    resetToolbarSuggestions();
                    setSidebarOpen(nextIsOpen);
                    renderTopbar();
                    return;
                }
            
                if (action === 'toggle-desktop-nav') {
                    if (state.searchSuggestionsOpen) {
                        resetToolbarSuggestions();
                    }
                    state.desktopNavOpen = !state.desktopNavOpen;
                    renderTopbar();
                    return;
                }
            
                if (action === 'toggle-mobile-search') {
                    if (state.sidebarOpen) {
                        setSidebarOpen(false);
                    }
            
                    state.desktopNavOpen = false;
            
                    if (shouldShowMobileSearch() && !hasActiveToolbarSearch()) {
                        state.mobileSearchOpen = false;
                        setSearchShellExpanded(false);
                        renderTopbar();
                        return;
                    }
            
                    state.mobileSearchOpen = true;
                    renderTopbar();
                    focusToolbarSearchInput('mobile');
                    return;
                }
            
                if (action === 'select-search-suggestion') {
                    state.desktopNavOpen = false;
                    resetToolbarSuggestions();
                    renderTopbar();
                    await openSearchPreviewDrawer(actionEl.dataset.clientId);
                    return;
                }
            
                if (action === 'open-search-result-detail') {
                    const previewLead = getAccessibleClientById(actionEl.dataset.clientId);
                    await openLeadDetailPage(
                        actionEl.dataset.clientId,
                        previewLead?.lifecycleType === 'member'
                            ? 'members'
                            : (isAssignedLeadsView() ? 'assigned-leads' : 'clients')
                    );
                    return;
                }
            
                if (action === 'select-settings-section') {
                    state.selectedSettingsSection = getValidSettingsSection(actionEl.dataset.settingsSection);
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-mailbox-editor') {
                    const mailboxKind = normalizeMailboxKind(actionEl.dataset.mailboxKind);
                    state.expandedMailboxEditorKind = state.expandedMailboxEditorKind === mailboxKind ? '' : mailboxKind;
            
                    if (state.expandedMailboxEditorKind) {
                        state.selectedSettingsSection = mailboxKind === 'support' ? 'support_mailbox' : 'personal_mailbox';
                    }
            
                    renderPanels();
                    return;
                }
            
                if (action === 'set-view' || action === 'jump-to-view') {
                    const targetView = actionEl.dataset.view;
            
                    if (targetView === 'admin' && !hasActiveAdminProfile()) {
                        flashNotice('Admin access is required for that section.', 'error');
                        return;
                    }
            
                    if (targetView === 'assigned-leads' && !hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
                        flashNotice('Only admin users can open assigned leads.', 'error');
                        return;
                    }
            
                    if (targetView === 'imports' && !hasPermission(state.session, PERMISSIONS.IMPORT_LEADS)) {
                        flashNotice('Only admin users can import leads.', 'error');
                        return;
                    }
            
                    if (targetView === 'email' && !hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
                        flashNotice('Email access is not enabled for this CRM session.', 'error');
                        return;
                    }
            
                    if (targetView === 'settings') {
                        state.selectedSettingsSection = getValidSettingsSection(actionEl.dataset.settingsSection || state.selectedSettingsSection);
            
                        if (actionEl.dataset.mailboxKind) {
                            state.expandedMailboxEditorKind = normalizeMailboxKind(actionEl.dataset.mailboxKind);
                        }
                    }
            
                    if (action === 'jump-to-view' && state.drawerMode) {
                        closeDrawer();
                    }
            
                    if (targetView === 'admin' && actionEl.dataset.adminTab) {
                        state.adminTab = getValidAdminTab(actionEl.dataset.adminTab);
                    }
            
                    state.desktopNavOpen = false;
                    state.currentView = targetView === 'imports' ? 'admin' : targetView;
                    if (targetView === 'imports') {
                        state.adminTab = 'imports';
                    }
                    state.mobileSearchOpen = false;
                    resetToolbarSuggestions();
                    setSidebarOpen(false);
                    state.detailEditMode = false;
                    state.detailEditSnapshot = null;
                    state.editingNoteId = null;
                    if (state.modal) {
                        closeModal();
                    }
                    if (isWorkspaceListView(targetView)) {
                        state.lastWorkspaceView = targetView;
                        await refreshWorkspacePage(targetView === 'members' ? 'members' : 'leads');
                        return;
                    }
                    if (targetView === 'admin') {
                        await loadFullClientDataset();
                        await refreshCalendarEvents({ force: true, renderWhileLoading: false });
                        render();
                        return;
                    }
                    if (targetView === 'calendar') {
                        await refreshCalendarEvents({ anchorDate: getMonthCursorDate(), force: true, renderWhileLoading: false });
                        render();
                        return;
                    }
                    if (targetView === 'email') {
                        await ensureEmailWorkspaceLoaded({ renderWhileLoading: false, preserveThread: true });
                        render();
                        return;
                    }
                    if (targetView === 'imports') {
                        await loadFullClientDataset();
                        render();
                        return;
                    }
                    render();
                    return;
                }
            
                if (action === 'new-client') {
                    openDrawer('create');
                    return;
                }
            
                if (action === 'new-member') {
                    openDrawer('create-member');
                    return;
                }
            
                if (action === 'open-calendar-event-drawer') {
                    openDrawer('calendar-event', {
                        clientId: actionEl.dataset.clientId || '',
                        eventId: actionEl.dataset.eventId || '',
                        date: actionEl.dataset.date || ''
                    });
                    return;
                }
            
                if (action === 'select-calendar-client-suggestion') {
                    const suggestion = state.calendar.clientPicker.suggestions.find((entry) => entry.id === actionEl.dataset.clientId);
            
                    if (!suggestion) {
                        return;
                    }
            
                    preserveCalendarEventDraft();
                    applyCalendarClientSuggestionSelection(suggestion);
                    renderDrawer();
                    focusCalendarClientSearchInput();
                    return;
                }
            
                if (action === 'set-calendar-filter') {
                    const nextFilter = actionEl.dataset.filter || 'mine';
                    if (nextFilter === 'all' && !hasActiveAdminProfile()) {
                        state.calendar.filter = 'mine';
                    } else {
                        state.calendar.filter = nextFilter;
                    }
                    renderPanels();
                    return;
                }
            
                if (action === 'select-calendar-date') {
                    const nextDate = parseDateKey(actionEl.dataset.date || state.calendar.selectedDate);
                    state.calendar.selectedDate = getDateKey(nextDate);
                    state.calendar.monthCursor = getMonthCursorValue(nextDate);
                    await ensureCalendarEventsForDate(nextDate);
                    renderPanels();
                    return;
                }
            
                if (action === 'set-calendar-view') {
                    state.calendar.view = actionEl.dataset.view === 'month' ? 'month' : 'week';
                    await ensureCalendarEventsForDate(getCalendarSelectedDate());
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-prev-period') {
                    const currentDate = getCalendarSelectedDate();
                    const previousDate = state.calendar.view === 'month'
                        ? new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1, 12)
                        : new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 7, 12);
                    state.calendar.selectedDate = getDateKey(previousDate);
                    state.calendar.monthCursor = getMonthCursorValue(previousDate);
                    await ensureCalendarEventsForDate(previousDate);
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-next-period') {
                    const currentDate = getCalendarSelectedDate();
                    const nextDate = state.calendar.view === 'month'
                        ? new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1, 12)
                        : new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 7, 12);
                    state.calendar.selectedDate = getDateKey(nextDate);
                    state.calendar.monthCursor = getMonthCursorValue(nextDate);
                    await ensureCalendarEventsForDate(nextDate);
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-prev-mini-month') {
                    const previousMonth = new Date(getMonthCursorDate().getFullYear(), getMonthCursorDate().getMonth() - 1, 1, 12);
                    state.calendar.monthCursor = getMonthCursorValue(previousMonth);
                    if (state.calendar.view === 'month') {
                        state.calendar.selectedDate = getDateKey(previousMonth);
                    }
                    await ensureCalendarEventsForDate(previousMonth);
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-next-mini-month') {
                    const nextMonth = new Date(getMonthCursorDate().getFullYear(), getMonthCursorDate().getMonth() + 1, 1, 12);
                    state.calendar.monthCursor = getMonthCursorValue(nextMonth);
                    if (state.calendar.view === 'month') {
                        state.calendar.selectedDate = getDateKey(nextMonth);
                    }
                    await ensureCalendarEventsForDate(nextMonth);
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-prev-month') {
                    const previousMonth = new Date(getMonthCursorDate().getFullYear(), getMonthCursorDate().getMonth() - 1, 1, 12);
                    state.calendar.monthCursor = getMonthCursorValue(previousMonth);
                    state.calendar.selectedDate = getDateKey(previousMonth);
                    await refreshCalendarEvents({ anchorDate: previousMonth, force: true, renderWhileLoading: false });
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-next-month') {
                    const nextMonth = new Date(getMonthCursorDate().getFullYear(), getMonthCursorDate().getMonth() + 1, 1, 12);
                    state.calendar.monthCursor = getMonthCursorValue(nextMonth);
                    state.calendar.selectedDate = getDateKey(nextMonth);
                    await refreshCalendarEvents({ anchorDate: nextMonth, force: true, renderWhileLoading: false });
                    renderPanels();
                    return;
                }
            
                if (action === 'calendar-today') {
                    const today = new Date();
                    state.calendar.monthCursor = getMonthCursorValue(today);
                    state.calendar.selectedDate = getDateKey(today);
                    await ensureCalendarEventsForDate(today);
                    renderPanels();
                    return;
                }
            
                if (action === 'set-calendar-event-status') {
                    try {
                        const eventRecord = getCalendarEventById(actionEl.dataset.eventId);
            
                        if (!eventRecord || !canManageCalendarEvent(eventRecord)) {
                            throw new Error('Only the event owner or an admin can update follow-up statuses.');
                        }
            
                        await dataService.updateCalendarEventStatus(actionEl.dataset.eventId, actionEl.dataset.status);
                        await refreshWorkspaceAfterMutation();
                        flashNotice('Follow-up status updated.', 'success');
                    } catch (error) {
                        flashNotice(error.message || 'Unable to update the follow-up status.', 'error');
                    }
                    return;
                }
            
                if (action === 'set-admin-tab') {
                    state.adminTab = getValidAdminTab(actionEl.dataset.adminTab);
                    renderPanels();
                    return;
                }
            
                if (action === 'set-admin-user-filter') {
                    state.adminUserFilter = actionEl.dataset.filterValue || 'all';
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-filter-rail') {
                    if (!isWorkspaceListView(state.currentView)) {
                        state.currentView = state.lastWorkspaceView || 'clients';
                    }
                    state.filterRailOpen = !state.filterRailOpen;
                    persistWorkspaceUiState();
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-fields-section') {
                    state.fieldsSectionOpen = !state.fieldsSectionOpen;
                    persistWorkspaceUiState();
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-saved-views-menu') {
                    state.savedViewsMenuOpen = !state.savedViewsMenuOpen;
                    state.actionsMenuOpen = false;
                    state.columnsMenuOpen = false;
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-actions-menu') {
                    state.actionsMenuOpen = !state.actionsMenuOpen;
                    state.savedViewsMenuOpen = false;
                    state.columnsMenuOpen = false;
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-columns-menu') {
                    state.columnsMenuOpen = !state.columnsMenuOpen;
                    state.savedViewsMenuOpen = false;
                    state.actionsMenuOpen = false;
                    renderPanels();
                    return;
                }
            
                if (action === 'reset-columns') {
                    state.visibleColumns = [...DEFAULT_LEAD_COLUMNS];
                    persistWorkspaceUiState();
                    renderPanels();
                    return;
                }
            
                if (action === 'new-custom-view') {
                    state.activeSavedFilterId = null;
                    state.savedViewsMenuOpen = false;
                    state.filterRailOpen = true;
                    state.filterAccordionOpen.savedViews = true;
                    state.filterAccordionInitialized = true;
                    persistWorkspaceUiState();
                    renderPanels();
                    requestAnimationFrame(() => {
                        const nameInput = document.querySelector('#saved-filter-form [name="name"]');
                        if (nameInput) {
                            nameInput.focus();
                            nameInput.scrollIntoView({ block: 'nearest' });
                        }
                    });
                    return;
                }
            
                if (action === 'open-filters') {
                    if (!isWorkspaceListView(state.currentView)) {
                        state.currentView = state.lastWorkspaceView || 'clients';
                    }
            
                    state.filtersPanelOpen = !state.filtersPanelOpen;
                    if (state.filtersPanelOpen && !state.filterAccordionInitialized) {
                        initializeFilterAccordionState();
                    }
                    render();
                    return;
                }
            
                if (action === 'toggle-filter-section') {
                    toggleFilterAccordionSection(actionEl.dataset.section);
                    renderPanels();
                    return;
                }
            
                if (action === 'clear-active-saved-filter') {
                    state.activeSavedFilterId = null;
                    state.filterAccordionOpen.savedViews = true;
                    renderPanels();
                    return;
                }
            
                if (action === 'set-status-filter') {
                    state.filters.status = actionEl.dataset.status || 'all';
                    state.activeSavedFilterId = null;
                    state.page = 1;
                    refreshWorkspaceChrome();
                    return;
                }
            
                if (action === 'load-saved-filter') {
                    const filter = state.savedFilters.find((item) => item.id === actionEl.dataset.filterId);
            
                    if (!filter) {
                        flashNotice('That saved filter is not available in this session.', 'error');
                        return;
                    }
            
                    applySavedFilter(filter);
                    state.savedViewsMenuOpen = false;
                    if (!isWorkspaceListView(state.currentView) && state.currentView !== 'lead-detail') {
                        state.currentView = state.lastWorkspaceView || 'clients';
                    }
                    flashNotice(`Loaded saved filter "${filter.name}".`, 'success');
                    renderTopbar();
                    await refreshWorkspacePage((state.currentView === 'members' || state.lastWorkspaceView === 'members') ? 'members' : 'leads');
                    return;
                }
            
                if (action === 'edit-saved-filter') {
                    state.activeSavedFilterId = actionEl.dataset.filterId;
                    state.savedViewsMenuOpen = false;
                    state.filterRailOpen = true;
                    state.filterAccordionOpen.savedViews = true;
                    state.filterAccordionInitialized = true;
                    persistWorkspaceUiState();
                    renderPanels();
                    return;
                }
            
                if (action === 'delete-saved-filter') {
                    try {
                        await savedFilterService.deleteFilter(state.session, actionEl.dataset.filterId);
                        if (state.activeSavedFilterId === actionEl.dataset.filterId) {
                            state.activeSavedFilterId = null;
                        }
                        state.savedFilters = await savedFilterService.listVisible(state.session);
                        flashNotice('Saved filter deleted.', 'success');
                        refreshWorkspaceChrome();
                    } catch (error) {
                        flashNotice(error.message, 'error');
                    }
                    return;
                }
            
                if (action === 'toggle-select-lead') {
                    toggleLeadSelection(actionEl.dataset.clientId);
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-select-page') {
                    togglePageLeadSelection();
                    renderPanels();
                    return;
                }
            
                if (action === 'select-visible-leads') {
                    selectVisibleLeads();
                    renderPanels();
                    return;
                }
            
                if (action === 'clear-lead-selection') {
                    state.selectedLeadIds = [];
                    renderPanels();
                    return;
                }
            
                if (action === 'bulk-assign-selected') {
                    if (!hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
                        flashNotice('Only admin users can bulk assign leads.', 'error');
                        return;
                    }
            
                    await handleBulkAssign(state.bulkAssignRepId);
                    return;
                }
            
                if (action === 'bulk-unassign-selected') {
                    if (!hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
                        flashNotice('Only admin users can bulk assign leads.', 'error');
                        return;
                    }
            
                    await handleBulkAssign('');
                    return;
                }
            
                if (action === 'open-lead-page') {
                    await openLeadDetailPage(
                        actionEl.dataset.clientId,
                        state.currentView === 'members'
                            ? 'members'
                            : (isAssignedLeadsView() ? 'assigned-leads' : 'clients')
                    );
                    return;
                }
            
                if (action === 'toggle-lead-edit') {
                    const lead = getAccessibleClientById(state.detailClientId);
            
                    if (!lead || !canEnterLeadEditMode(state.session, lead)) {
                        flashNotice('This record cannot be edited in the current session.', 'error');
                        return;
                    }
            
                    state.detailEditMode = true;
                    state.detailEditSnapshot = getLeadFormSnapshot(lead);
                    state.editingNoteId = null;
                    renderPanels();
                    return;
                }
            
                if (action === 'cancel-lead-edit') {
                    const lead = getAccessibleClientById(state.detailClientId);
                    const form = document.getElementById('lead-detail-form');
            
                    if (lead && form && hasUnsavedLeadEditChanges(form, lead) && !window.confirm('Discard unsaved lead changes?')) {
                        return;
                    }
            
                    state.detailEditMode = false;
                    state.detailEditSnapshot = null;
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-lead-history') {
                    const isLeadHistoryOpen = state.modal?.type === 'lead-history' && state.modal?.clientId === state.detailClientId;
            
                    if (isLeadHistoryOpen) {
                        closeModal();
                        return;
                    }
            
                    openModal({ type: 'lead-history', clientId: state.detailClientId });
                    return;
                }
            
                if (action === 'lead-email-history-nav') {
                    const clientId = normalizeWhitespace(actionEl.dataset.clientId);
                    const lead = getAccessibleClientById(clientId);
                    const dir = Number(actionEl.dataset.direction);
            
                    if (!lead || !Number.isFinite(dir) || dir === 0) {
                        return;
                    }
            
                    const list = getLeadEmailHistory(lead);
            
                    if (!list.length) {
                        return;
                    }
            
                    let idx = resolveLeadEmailHistoryIndex(lead.id, list.length);
                    idx += dir;
                    idx = Math.max(0, Math.min(list.length - 1, idx));
                    state.leadEmailHistoryCursor = { clientId: lead.id, index: idx };
                    renderPanels();
                    return;
                }
            
                if (action === 'open-email-composer') {
                    if (!hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
                        flashNotice('This session cannot send CRM email.', 'error');
                        return;
                    }
            
                    const lead = getAccessibleClientById(actionEl.dataset.clientId);
                    const recipientEmail = normalizeWhitespace(actionEl.dataset.recipientEmail);
                    const recipientName = normalizeWhitespace(actionEl.dataset.recipientName || lead?.fullName || '');
            
                    if (actionEl.dataset.clientId && !lead && !normalizeEmailAddress(recipientEmail)) {
                        flashNotice('This record is not available for CRM email.', 'error');
                        return;
                    }
            
                    await openEmailComposerDrawer({
                        clientId: lead?.id || '',
                        recipientEmail: recipientEmail || lead?.email || '',
                        recipientName
                    });
                    return;
                }
            
                if (action === 'set-email-format') {
                    const form = actionEl.closest('#email-compose-form');
            
                    if (form) {
                        syncEmailComposerDraft(form);
                    }
            
                    state.emailComposer.emailFormat = normalizeWhitespace(actionEl.dataset.format) === 'html' ? 'html' : 'plain';
                    rerenderEmailComposeUi();
                    return;
                }
            
                if (action === 'save-email-template') {
                    if (!hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
                        flashNotice('This session cannot send CRM email.', 'error');
                        return;
                    }
            
                    const form = actionEl.closest('#email-compose-form');
            
                    if (form) {
                        syncEmailComposerDraft(form);
                    }
            
                    const nameInput = document.getElementById('email-template-save-name');
                    const name = nameInput?.value?.trim() || '';
            
                    if (!name) {
                        flashNotice('Enter a name for this template.', 'error');
                        return;
                    }
            
                    const syncSubject = state.emailComposer.subject;
                    const syncBody = state.emailComposer.bodyText;
                    const syncHtml = state.emailComposer.bodyHtml;
            
                    if (!syncSubject && !syncBody && !String(syncHtml || '').trim()) {
                        flashNotice('Add a subject or message before saving a template.', 'error');
                        return;
                    }
            
                    try {
                        const result = await dataService.saveEmailTemplate({
                            name,
                            subject: syncSubject,
                            bodyText: syncBody,
                            bodyHtml: syncHtml
                        });
                        await refreshEmailTemplates();
            
                        if (nameInput) {
                            nameInput.value = '';
                        }
            
                        flashNotice(result?.updated ? 'Template updated.' : 'Template saved.', 'success');
                        rerenderEmailComposeUi();
                    } catch (error) {
                        flashNotice(error.message || 'Unable to save template.', 'error');
                    }
            
                    return;
                }
            
                if (action === 'delete-email-template') {
                    if (!hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
                        flashNotice('This session cannot send CRM email.', 'error');
                        return;
                    }
            
                    const select = document.getElementById('email-template-select');
                    const id = normalizeWhitespace(select?.value);
            
                    if (!id) {
                        flashNotice('Select a template to delete.', 'error');
                        return;
                    }
            
                    const template = state.emailTemplates.find((row) => row.id === id);
            
                    if (!confirm(`Delete template "${template?.name || 'this template'}"?`)) {
                        return;
                    }
            
                    try {
                        await dataService.deleteEmailTemplate(id);
                        await refreshEmailTemplates();
            
                        if (select) {
                            select.selectedIndex = 0;
                        }
            
                        flashNotice('Template deleted.', 'success');
                        rerenderEmailComposeUi();
                    } catch (error) {
                        flashNotice(error.message || 'Unable to delete template.', 'error');
                    }
            
                    return;
                }
            
                if (action === 'copy-phone-number') {
                    try {
                        const phoneValue = normalizeWhitespace(actionEl.dataset.phone);
                        const copyResult = await copyTextToClipboard(phoneValue, { promptLabel: 'Copy this phone number:' });
                        flashNotice(copyResult === 'prompt' ? 'Phone number ready to copy.' : 'Phone number copied.', 'success');
                    } catch (error) {
                        flashNotice(error.message || 'Unable to copy that phone number.', 'error');
                    }
                    return;
                }
            
                if (action === 'use-system-default-call') {
                    try {
                        const phoneValue = normalizeWhitespace(actionEl.dataset.phone);
                        const copyResult = await copyTextToClipboard(phoneValue, { promptLabel: 'Copy this phone number for your system phone app:' });
                        flashNotice(
                            copyResult === 'prompt'
                                ? 'Open your system phone app and place the call using the number shown.'
                                : 'Phone number copied. Open your system phone app to place this call.',
                            'success'
                        );
                    } catch (error) {
                        flashNotice(error.message || 'Unable to prepare that system-default call.', 'error');
                    }
                    return;
                }
                if (action === 'sync-email-mailbox') {
                    await syncActiveEmailMailbox({ forceFullResync: actionEl?.dataset?.forceFullResync === 'true' });
                    return;
                }
            
                if (action === 'select-email-folder') {
                    state.emailWorkspace.selectedFolder = normalizeWhitespace(actionEl.dataset.folder).toUpperCase() || 'INBOX';
                    state.emailWorkspace.previewMode = 'thread';
                    await loadEmailThreads({ renderWhileLoading: true, preserveThread: false });
                    return;
                }
            
                if (action === 'open-email-thread') {
                    state.emailWorkspace.selectedThreadId = normalizeWhitespace(actionEl.dataset.threadId);
                    state.emailWorkspace.previewMode = 'thread';
                    await loadSelectedEmailThread({ renderWhileLoading: true, markRead: true });
                    return;
                }
            
                if (action === 'toggle-email-thread-star') {
                    const threadId = normalizeWhitespace(actionEl.dataset.threadId);
                    const mailboxId = normalizeWhitespace(state.emailWorkspace.selectedMailboxId);
                    const currentThread = state.emailWorkspace.threads.find((thread) => thread.id === threadId);
            
                    if (!threadId || !mailboxId || !currentThread) {
                        return;
                    }
            
                    try {
                        await dataService.toggleEmailThreadStar({
                            threadId,
                            mailboxId,
                            isStarred: !currentThread.isStarred
                        });
            
                        state.emailWorkspace.threads = state.emailWorkspace.threads.map((thread) =>
                            thread.id === threadId
                                ? { ...thread, isStarred: !thread.isStarred }
                                : thread
                        );
            
                        if (state.emailWorkspace.selectedThread?.id === threadId) {
                            state.emailWorkspace.selectedThread = {
                                ...state.emailWorkspace.selectedThread,
                                isStarred: !state.emailWorkspace.selectedThread.isStarred
                            };
                        }
            
                        renderPanels();
                    } catch (error) {
                        flashNotice(error.message || 'Unable to update the thread star.', 'error');
                    }
                    return;
                }
            
                if (action === 'delete-email-thread') {
                    const threadId = normalizeWhitespace(actionEl.dataset.threadId);
                    const mailboxId = normalizeWhitespace(state.emailWorkspace.selectedMailboxId);
            
                    if (!threadId || !mailboxId) {
                        return;
                    }
            
                    if (!confirm('Delete this conversation? Messages will be permanently removed from the CRM.')) {
                        return;
                    }
            
                    try {
                        await dataService.deleteEmailThread({ threadId, mailboxId });
                        state.emailWorkspace.selectedThreadId = '';
                        state.emailWorkspace.selectedThread = null;
                        state.emailWorkspace.previewMode = 'thread';
                        await loadEmailThreads({ renderWhileLoading: true, preserveThread: false });
                        flashNotice('Conversation deleted.', 'success');
                    } catch (error) {
                        flashNotice(error.message || 'Unable to delete the conversation.', 'error');
                    }
                    return;
                }
            
                if (action === 'reply-email-thread') {
                    await openReplyComposer(state.emailWorkspace.selectedThread, { includeAll: false });
                    return;
                }
            
                if (action === 'reply-all-email-thread') {
                    await openReplyComposer(state.emailWorkspace.selectedThread, { includeAll: true });
                    return;
                }
            
                if (action === 'close-email-compose') {
                    state.emailWorkspace.previewMode = 'thread';
                    renderPanels();
                    return;
                }
            
                if (action === 'edit-note-entry') {
                    const lead = getAccessibleClientById(state.detailClientId);
                    const note = getLeadNoteById(lead, actionEl.dataset.noteId);
            
                    if (!lead || !note || !canEditNoteEntry(state.session, lead, note)) {
                        flashNotice('You can only edit notes you own unless you are admin.', 'error');
                        return;
                    }
            
                    state.editingNoteId = note.id;
                    renderPanels();
                    return;
                }
            
                if (action === 'cancel-note-edit') {
                    state.editingNoteId = null;
                    renderPanels();
                    return;
                }
            
                if (action === 'remove-tag-token') {
                    removeTagFromPicker(actionEl);
                    return;
                }
            
                if (action === 'select-tag-suggestion') {
                    addTagFromSuggestion(actionEl);
                    return;
                }
            
                if (action === 'back-to-list') {
                    state.currentView = state.lastWorkspaceView || 'clients';
                    state.detailClientId = null;
                    state.detailEditMode = false;
                    state.detailEditSnapshot = null;
                    state.editingNoteId = null;
                    if (state.modal) {
                        closeModal();
                    }
                    render();
                    return;
                }
            
                if (action === 'navigate-lead') {
                    await navigateLeadDetail(actionEl.dataset.direction);
                    return;
                }
            
                if (action === 'close-drawer') {
                    closeDrawer();
                    return;
                }
            
                if (action === 'open-delete-confirm') {
                    if (!hasPermission(state.session, PERMISSIONS.DELETE_ANY_LEAD)) {
                        flashNotice('Only admin users can delete leads.', 'error');
                        return;
                    }
                    openModal({ type: 'confirm-delete', clientId: actionEl.dataset.clientId });
                    return;
                }
            
                if (action === 'confirm-delete') {
                    if (!hasPermission(state.session, PERMISSIONS.DELETE_ANY_LEAD)) {
                        flashNotice('Only admin users can delete leads.', 'error');
                        return;
                    }
                    await dataService.deleteClient(actionEl.dataset.clientId);
                    closeModal();
                    closeDrawer();
                    state.currentView = state.lastWorkspaceView || 'clients';
                    state.detailClientId = null;
                    flashNotice('Lead deleted from the CRM.', 'success');
                    await refreshWorkspaceAfterMutation();
                    return;
                }
            
                if (action === 'open-clear-confirm') {
                    if (!hasPermission(state.session, PERMISSIONS.MANAGE_SETTINGS)) {
                        flashNotice('Only admin users can clear CRM data.', 'error');
                        return;
                    }
                    openModal({ type: 'confirm-clear' });
                    return;
                }
            
                if (action === 'close-modal') {
                    closeModal();
                    return;
                }
            
                if (action === 'open-duplicate-existing') {
                    const duplicateLead = state.modal?.duplicateLead;
            
                    if (!duplicateLead) {
                        closeModal();
                        return;
                    }
            
                    closeModal();
                    closeDrawer();
                    await openLeadDetailPage(duplicateLead.id, duplicateLead.lifecycleType === 'member' ? 'members' : 'clients');
                    return;
                }
            
                if (action === 'show-duplicate-merge') {
                    if (state.modal?.duplicateLead && state.modal?.incomingPayload) {
                        state.modal = {
                            type: 'duplicate-merge',
                            duplicateLead: state.modal.duplicateLead,
                            incomingPayload: state.modal.incomingPayload
                        };
                        renderModal();
                    }
                    return;
                }
            
                if (action === 'open-import') {
                    if (!hasPermission(state.session, PERMISSIONS.IMPORT_LEADS)) {
                        flashNotice('Only admin users can import leads.', 'error');
                        return;
                    }
                    state.importFlow = { step: 'select' };
                    openModal({ type: 'import' });
                    return;
                }
            
                if (action === 'reset-import') {
                    state.importFlow = { step: 'select' };
                    renderModal();
                    return;
                }
            
                if (action === 'confirm-import') {
                    await handleImportConfirm();
                    return;
                }
            
                if (action === 'prev-page') {
                    state.page = Math.max(1, state.page - 1);
                    await refreshWorkspacePage(getDefaultScopeForView());
                    return;
                }
            
                if (action === 'next-page') {
                    const totalPages = Math.max(1, Math.ceil(getWorkspaceDisplayCount(getDefaultScopeForView()) / state.pageSize));
                    state.page = Math.min(totalPages, state.page + 1);
                    await refreshWorkspacePage(getDefaultScopeForView());
                    return;
                }
            
                if (action === 'sort-table') {
                    const field = actionEl.dataset.field;
            
                    if (state.sort.field === field) {
                        state.sort.direction = state.sort.direction === 'asc' ? 'desc' : 'asc';
                    } else {
                        state.sort.field = field;
                        state.sort.direction = field === 'updatedAt' ? 'desc' : 'asc';
                    }
            
                    state.activeSavedFilterId = null;
                    await refreshWorkspacePage(getDefaultScopeForView());
                    return;
                }
            
                if (action === 'remove-filter-token') {
                    removeFilterToken(actionEl.dataset.group, actionEl.dataset.value);
                    refreshWorkspaceChrome();
                    focusFilterInput(actionEl.dataset.group);
                    return;
                }
            
                if (action === 'clear-filter-group') {
                    clearFilterGroup(actionEl.dataset.group);
                    refreshWorkspaceChrome();
                    focusFilterInput(actionEl.dataset.group);
                    return;
                }
            
                if (action === 'clear-client-filters') {
                    state.savedViewsMenuOpen = false;
                    clearClientFilters();
                    refreshWorkspaceChrome();
                    return;
                }
            
                if (action === 'export-clients') {
                    if (!hasPermission(state.session, PERMISSIONS.EXPORT_LEADS)) {
                        flashNotice('Only admin users can export leads.', 'error');
                        return;
                    }
            
                    if (state.clientCacheMode !== 'full') {
                        await loadFullClientDataset();
                        if (state.clientCacheMode !== 'full') {
                            return;
                        }
                    }
            
                    const visibleClients = getVisibleClients(getDefaultScopeForView());
                    const clientsToExport = visibleClients.length ? visibleClients : state.clients;
                    const csv = dataService.exportClientsToCsv(clientsToExport);
                    downloadTextFile(`bluechip-crm-leads-export-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
                    flashNotice(`Exported ${clientsToExport.length.toLocaleString()} leads to CSV.`, 'success');
                    return;
                }
            
                if (action === 'restore-sample-data') {
                    if (!hasPermission(state.session, PERMISSIONS.MANAGE_SETTINGS)) {
                        flashNotice('Only admin users can restore workspace starter records.', 'error');
                        return;
                    }
                    await dataService.restoreSampleData();
                    flashNotice('Workspace starter records were restored when no records were present.', 'success');
                    await refreshWorkspaceAfterMutation();
                    return;
                }
            
                if (action === 'backfill-time-zones') {
                    if (!hasPermission(state.session, PERMISSIONS.MANAGE_SETTINGS)) {
                        flashNotice('Only admin users can backfill lead time zones.', 'error');
                        return;
                    }
            
                    const result = await dataService.backfillLeadTimeZones();
                    flashNotice(buildTimeZoneBackfillSummary(result), 'success');
                    await refreshWorkspaceAfterMutation();
                    return;
                }
            
                if (action === 'toggle-member-state') {
                    if (!hasPermission(state.session, PERMISSIONS.MOVE_TO_MEMBERS)) {
                        flashNotice('Only admin users can move leads into Members.', 'error');
                        return;
                    }
            
                    const lead = state.clients.find((client) => client.id === actionEl.dataset.clientId);
            
                    if (!lead) {
                        return;
                    }
            
                    await saveLeadPayload({
                        ...lead,
                        lifecycleType: lead.lifecycleType === 'member' ? 'lead' : 'member',
                        status: lead.lifecycleType === 'member'
                            ? (lead.status === 'won' ? 'contacted' : lead.status)
                            : 'won'
                    });
                    flashNotice(lead.lifecycleType === 'member' ? 'Lead moved back into Leads.' : 'Lead moved into Members.', 'success');
                    return;
                }
            
                if (action === 'open-user-form') {
                    if (!hasPermission(state.session, PERMISSIONS.MANAGE_USERS)) {
                        flashNotice('Only admin users can manage sales rep accounts.', 'error');
                        return;
                    }
            
                    if (!actionEl.dataset.userId) {
                        flashNotice('Create the user account first, then edit their CRM profile here.', 'error');
                        return;
                    }
            
                    openModal({ type: 'user-form', userId: actionEl.dataset.userId || '' });
                    return;
                }
            
                if (action === 'open-create-user-form') {
                    if (!hasPermission(state.session, PERMISSIONS.MANAGE_USERS)) {
                        flashNotice('Only admin users can manage sales rep accounts.', 'error');
                        return;
                    }
            
                    openModal({ type: 'create-user-form' });
                    return;
                }
            
                if (action === 'delete-user-account') {
                    if (!hasPermission(state.session, PERMISSIONS.MANAGE_USERS)) {
                        flashNotice('Only admin users can manage sales rep accounts.', 'error');
                        return;
                    }
            
                    const user = authService.getUserById(actionEl.dataset.userId);
            
                    if (!user) {
                        return;
                    }
            
                    if (!window.confirm(`Delete ${user.name}'s CRM profile? This removes the profile and reassigns their leads to you.`)) {
                        return;
                    }
            
                    if (user.isActive !== false) {
                        await dataService.reassignClientsFromUser(user.id, state.session.id, state.session.name);
                    }
            
                    await authService.deleteUser(user.id);
                    flashNotice(`${user.name}'s CRM profile was deleted.`, 'success');
                    await refreshWorkspaceAfterMutation();
                    if (state.modal?.type === 'user-form') {
                        closeModal();
                    }
                    return;
                }
            
                if (action === 'edit-tag-definition') {
                    if (!hasActiveAdminProfile()) {
                        flashNotice('Only active admin users can manage tags.', 'error');
                        return;
                    }
            
                    state.adminTab = 'tags';
                    state.editingTagDefinitionId = actionEl.dataset.definitionId;
                    renderPanels();
                    return;
                }
            
                if (action === 'clear-tag-definition-edit') {
                    state.adminTab = 'tags';
                    state.editingTagDefinitionId = null;
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-tag-archive') {
                    if (!hasActiveAdminProfile()) {
                        flashNotice('Only active admin users can manage tags.', 'error');
                        return;
                    }
            
                    const definition = state.tagDefinitions.find((item) => item.id === actionEl.dataset.definitionId);
            
                    if (!definition) {
                        return;
                    }
            
                    await dataService.saveTagDefinition({
                        ...definition,
                        isArchived: definition.isArchived !== true
                    });
                    state.editingTagDefinitionId = null;
                    flashNotice(`Tag ${definition.isArchived ? 'restored' : 'archived'}.`, 'success');
                    await refreshWorkspaceAfterMutation();
                    return;
                }
            
                if (action === 'delete-tag-definition') {
                    if (!hasActiveAdminProfile()) {
                        flashNotice('Only active admin users can manage tags.', 'error');
                        return;
                    }
            
                    const definition = state.tagDefinitions.find((item) => item.id === actionEl.dataset.definitionId);
            
                    if (!definition) {
                        return;
                    }
            
                    const replacementInput = window.prompt(
                        `Delete "${definition.label}". Enter replacement tags separated by commas, or leave blank to remove it from affected leads.`
                    );
            
                    if (replacementInput === null) {
                        return;
                    }
            
                    const validReplacementLabels = parseTags(replacementInput).filter((label) =>
                        state.tagDefinitions.some((definitionItem) =>
                            definitionItem.id !== definition.id
                            && definitionItem.label.toLowerCase() === label.toLowerCase()
                        )
                    );
            
                    if (normalizeWhitespace(replacementInput) && !validReplacementLabels.length) {
                        flashNotice('Choose replacement tags from the current admin-managed catalog.', 'error');
                        return;
                    }
            
                    await dataService.deleteTagDefinition(definition.id, {
                        replacementLabels: validReplacementLabels,
                        actor: state.session
                    });
                    state.editingTagDefinitionId = null;
                    flashNotice(`Tag "${definition.label}" deleted.`, 'success');
                    await refreshWorkspaceAfterMutation();
                    return;
                }
            
                if (action === 'edit-disposition-definition') {
                    if (!hasActiveAdminProfile()) {
                        flashNotice('Only active admin users can manage dispositions.', 'error');
                        return;
                    }
            
                    state.adminTab = 'dispositions';
                    state.editingDispositionDefinitionId = actionEl.dataset.definitionId;
                    renderPanels();
                    return;
                }
            
                if (action === 'clear-disposition-definition-edit') {
                    state.adminTab = 'dispositions';
                    state.editingDispositionDefinitionId = null;
                    renderPanels();
                    return;
                }
            
                if (action === 'toggle-disposition-archive') {
                    if (!hasActiveAdminProfile()) {
                        flashNotice('Only active admin users can manage dispositions.', 'error');
                        return;
                    }
            
                    const definition = state.dispositionDefinitions.find((item) => item.id === actionEl.dataset.definitionId);
            
                    if (!definition) {
                        return;
                    }
            
                    await dataService.saveDispositionDefinition({
                        ...definition,
                        isArchived: definition.isArchived !== true
                    });
                    state.editingDispositionDefinitionId = null;
                    flashNotice(`Disposition ${definition.isArchived ? 'restored' : 'archived'}.`, 'success');
                    await refreshWorkspaceAfterMutation();
                    return;
                }
            
                if (action === 'delete-disposition-definition') {
                    if (!hasActiveAdminProfile()) {
                        flashNotice('Only active admin users can manage dispositions.', 'error');
                        return;
                    }
            
                    const definition = state.dispositionDefinitions.find((item) => item.id === actionEl.dataset.definitionId);
            
                    if (!definition) {
                        return;
                    }
            
                    await dataService.deleteDispositionDefinition(definition.id);
                    state.editingDispositionDefinitionId = null;
                    flashNotice(`Disposition "${definition.label}" deleted.`, 'success');
                    await refreshWorkspaceAfterMutation();
                }
        });
    };
}
