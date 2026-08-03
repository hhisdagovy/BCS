export function createDomHandlers(deps) {
    const {
        PERMISSIONS,
        applyCalendarClientSuggestionSelection,
        authService,
        buildResolvedMergePayload,
        calendarClientFocusRestorePending,
        canAddNotesToLead,
        canEditNoteEntry,
        canManageCalendarEvent,
        closeAdvancedFiltersPanel,
        closeDrawer,
        closeModal,
        collectSignatureDraftFromForm,
        commitFilterInput,
        commitTagInput,
        createDefaultEmailComposerState,
        createSavedFilterPayload,
        dataService,
        emailVisibilitySyncTimer,
        ensureEmailWorkspaceLoaded,
        flashNotice,
        focusCalendarClientSearchInput,
        focusToolbarSearchInput,
        formatEmailSentSuccessNotice,
        getAccessibleClientById,
        getCalendarEventById,
        getDefaultScopeForView,
        getLeadNoteById,
        getPublicAuthMessage,
        getSearchSurfaceFromElement,
        getSignatureAssetFeedbackKey,
        getToolbarSearchValue,
        getUserNameById,
        getValidSettingsSection,
        handleCreateLeadSubmit,
        handleImportFile,
        handleSignatureAssetUpload,
        hasActiveAdminProfile,
        hasPermission,
        isDrawerOpen,
        isMobileNavViewport,
        isToDispositionValue,
        isWorkspaceSearchView,
        kickEmailWorkspaceBackgroundSync,
        loadEmailThreads,
        loadSelectedEmailThread,
        mergeClientCache,
        normalizeSignatureModeValue,
        normalizeWhitespace,
        openSearchPreviewDrawer,
        preserveCalendarEventDraft,
        queueCalendarClientSuggestions,
        queueEmailComposePreviewUpdate,
        queueInlineActionFeedback,
        queueToolbarSuggestions,
        queueWorkspaceRefresh,
        refreshData,
        refreshTagSuggestions,
        refreshWorkspaceAfterMutation,
        refreshWorkspaceChrome,
        refreshWorkspacePage,
        refs,
        removeLastTagFromPicker,
        render,
        renderDrawer,
        renderPanels,
        renderSidebar,
        renderTopbar,
        rerenderEmailComposeUi,
        resetToolbarSuggestions,
        restoreInputCaret,
        saveLeadPayload,
        savedFilterService,
        setMailboxSignatureDraft,
        setSearchShellExpanded,
        setSelectFilterValue,
        shouldShowSearchSuggestions,
        showInlineActionFeedback,
        state,
        syncEmailComposerDraft,
        syncImportPreviewFromForm,
        syncToSeniorRepFieldState,
        syncToolbarSearchUi,
        toggleFilterField,
        toggleLeadColumn,
        updateSignatureEditorPreview
    } = deps;

    return function registerDomHandlers() {
document.addEventListener('change', (event) => {
    if (event.target?.id === 'crm-login-remember') {
        state.authRemember = event.target.checked;
    }
});

document.addEventListener('submit', async (event) => {
    const formElement = event.target;
    const formId = typeof event.target?.getAttribute === 'function'
        ? event.target.getAttribute('id')
        : event.target?.id;

    if (formId === 'login-form') {
        event.preventDefault();
        const formData = new FormData(event.target);
        state.authRemember = formData.get('remember') === 'on';
        state.authSubmitting = true;
        state.authResolved = true;
        render();

        try {
            state.session = await authService.login({
                email: formData.get('email'),
                password: formData.get('password'),
                remember: state.authRemember
            });
            state.authUser = authService.getAuthUser();
            state.profile = authService.getProfile();
            flashNotice(`Logged in as ${state.session.name}.`, 'success');
            await refreshData();
        } catch (error) {
            flashNotice(
                getPublicAuthMessage(error.message, 'Unable to sign in right now. Please try again.'),
                'error'
            );
        } finally {
            state.authSubmitting = false;
            render();
        }
        return;
    }

    if (formId === 'client-form') {
        event.preventDefault();
        try {
            const formData = new FormData(event.target);
            const savedClient = await handleCreateLeadSubmit(Object.fromEntries(formData.entries()));

            if (!savedClient) {
                return;
            }

            flashNotice(`${savedClient.fullName || 'Lead'} saved.`, 'success');
            closeDrawer();
        } catch (error) {
            flashNotice(error.message || 'Unable to save the lead.', 'error');
        }
        return;
    }

    if (formId === 'call-preference-form') {
        event.preventDefault();

        try {
            const formData = new FormData(formElement);
            await dataService.saveCallPreference(formData.get('callPreference'));
            await refreshData();
            queueInlineActionFeedback(formId, 'Saved.');
        } catch (error) {
            if (!showInlineActionFeedback(formId, error.message || 'Unable to save your calling preference.', 'error')) {
                flashNotice(error.message || 'Unable to save your calling preference.', 'error');
            }
        }
        return;
    }

    if (formId === 'personal-mailbox-form') {
        event.preventDefault();

        try {
            const formData = new FormData(formElement);
            const signatureDraft = collectSignatureDraftFromForm(formElement);
            await dataService.savePersonalMailboxConnection({
                senderName: formData.get('senderName'),
                signatureMode: signatureDraft.signatureMode,
                signatureTemplate: signatureDraft.signatureTemplate,
                signatureHtmlOverride: signatureDraft.signatureHtmlOverride,
                signatureText: signatureDraft.signatureText,
                smtpUsername: formData.get('smtpUsername'),
                smtpPassword: formData.get('smtpPassword')
            });
            setMailboxSignatureDraft('personal', null);
            await refreshData();
            queueInlineActionFeedback(formId, 'Mailbox updated.');
        } catch (error) {
            if (!showInlineActionFeedback(formId, error.message || 'Unable to save your mailbox connection.', 'error')) {
                flashNotice(error.message || 'Unable to save your mailbox connection.', 'error');
            }
        }
        return;
    }

    if (formId === 'support-mailbox-form') {
        event.preventDefault();

        try {
            const formData = new FormData(formElement);
            const signatureDraft = collectSignatureDraftFromForm(formElement);
            await dataService.saveSupportMailboxConnection({
                senderEmail: formData.get('senderEmail'),
                senderName: formData.get('senderName'),
                signatureMode: signatureDraft.signatureMode,
                signatureTemplate: signatureDraft.signatureTemplate,
                signatureHtmlOverride: signatureDraft.signatureHtmlOverride,
                signatureText: signatureDraft.signatureText,
                smtpUsername: formData.get('smtpUsername'),
                smtpPassword: formData.get('smtpPassword')
            });
            setMailboxSignatureDraft('support', null);
            await refreshData();
            queueInlineActionFeedback(formId, 'Support mailbox updated.');
        } catch (error) {
            if (!showInlineActionFeedback(formId, error.message || 'Unable to save the support mailbox.', 'error')) {
                flashNotice(error.message || 'Unable to save the support mailbox.', 'error');
            }
        }
        return;
    }

    if (formId === 'email-compose-form') {
        event.preventDefault();

        const sentFromLeadDrawer = state.drawerMode === 'email-compose' && state.currentView === 'lead-detail';

        try {
            const formData = new FormData(event.target);
            const message = await dataService.sendEmail({
                leadId: formData.get('leadId'),
                recipientEmail: formData.get('recipientEmail'),
                threadId: formData.get('threadId'),
                inReplyTo: formData.get('inReplyTo'),
                references: formData.get('references'),
                senderMode: formData.get('senderMode'),
                subject: formData.get('subject'),
                bodyText: formData.get('bodyText'),
                bodyHtml: formData.get('bodyHtml')
            });

            if (sentFromLeadDrawer) {
                closeDrawer();
                if (message.loggedToLead && message.leadId) {
                    const refreshedLead = await dataService.getClientById(message.leadId).catch(() => null);
                    if (refreshedLead) {
                        mergeClientCache([refreshedLead]);
                    }
                    flashNotice(
                        formatEmailSentSuccessNotice('Email sent and logged to this lead.', message.warning),
                        message.warning ? 'error' : 'success'
                    );
                } else if (normalizeWhitespace(formData.get('leadId'))) {
                    flashNotice(
                        formatEmailSentSuccessNotice('Email sent. Because the recipient changed, it was not logged to the lead.', message.warning),
                        message.warning ? 'error' : 'success'
                    );
                } else {
                    flashNotice(formatEmailSentSuccessNotice('Email sent.', message.warning), message.warning ? 'error' : 'success');
                }
                render();
                return;
            }

            state.emailWorkspace.previewMode = 'thread';
            state.emailComposer = createDefaultEmailComposerState();
            await ensureEmailWorkspaceLoaded({ force: true, renderWhileLoading: false, preserveThread: true });

            if (normalizeWhitespace(message.threadId)) {
                state.emailWorkspace.selectedThreadId = normalizeWhitespace(message.threadId);
                await loadSelectedEmailThread({ renderWhileLoading: false, markRead: false });
            }

            if (message.loggedToLead && message.leadId) {
                const refreshedLead = await dataService.getClientById(message.leadId).catch(() => null);
                if (refreshedLead) {
                    mergeClientCache([refreshedLead]);
                }
                flashNotice(
                    formatEmailSentSuccessNotice('Email sent and logged to this lead.', message.warning),
                    message.warning ? 'error' : 'success'
                );
            } else if (normalizeWhitespace(formData.get('leadId'))) {
                flashNotice(
                    formatEmailSentSuccessNotice('Email sent. Because the recipient changed, it was not logged to the lead.', message.warning),
                    message.warning ? 'error' : 'success'
                );
            } else {
                flashNotice(formatEmailSentSuccessNotice('Email sent.', message.warning), message.warning ? 'error' : 'success');
            }

            renderPanels();
        } catch (error) {
            flashNotice(error.message || 'Unable to send the email.', 'error');
        }
        return;
    }

    if (formId === 'lead-detail-form') {
        event.preventDefault();
        try {
            const formData = new FormData(event.target);
            const payload = Object.fromEntries(formData.entries());
            payload.assignedTo = getUserNameById(payload.assignedRepId) || '';
            const savedLead = await saveLeadPayload(payload);
            state.detailEditMode = false;
            state.detailEditSnapshot = null;
            flashNotice(
                isToDispositionValue(payload.disposition) && savedLead.assignedRepId !== state.session.id
                    ? `Lead handed off to ${savedLead.assignedTo || 'the selected senior rep'} with disposition TO.`
                    : 'Lead updated.',
                'success'
            );
        } catch (error) {
            flashNotice(error.message || 'Unable to update the lead.', 'error');
        }
        return;
    }

    if (formId === 'calendar-event-form') {
        event.preventDefault();

        try {
            const formData = new FormData(event.target);
            const eventId = normalizeWhitespace(formData.get('eventId'));
            const payload = {
                leadId: normalizeWhitespace(formData.get('leadId')),
                title: normalizeWhitespace(formData.get('title')),
                actionText: normalizeWhitespace(formData.get('actionText')),
                notes: String(formData.get('notes') ?? ''),
                startAt: normalizeWhitespace(formData.get('startAt')),
                endAt: normalizeWhitespace(formData.get('endAt')),
                eventTimeZone: normalizeWhitespace(formData.get('eventTimeZone')),
                visibility: normalizeWhitespace(formData.get('visibility')) || 'private',
                sharedWithUserIds: formData.getAll('sharedWithUserIds').map((value) => normalizeWhitespace(value))
            };

            if (eventId) {
                const existingEvent = getCalendarEventById(eventId);

                if (!existingEvent || !canManageCalendarEvent(existingEvent)) {
                    throw new Error('Only the event owner or an admin can edit this follow-up.');
                }

                await dataService.updateCalendarEvent(eventId, payload);
            } else {
                await dataService.createCalendarEvent(payload);
            }

            closeDrawer();
            await refreshWorkspaceAfterMutation();
            flashNotice(eventId ? 'Follow-up updated.' : 'Follow-up scheduled.', 'success');
        } catch (error) {
            flashNotice(error.message || 'Unable to save the follow-up.', 'error');
        }
        return;
    }

    if (formId === 'lead-note-form') {
        event.preventDefault();

        try {
            const lead = getAccessibleClientById(state.detailClientId);

            if (!lead || !canAddNotesToLead(lead)) {
                throw new Error('This session cannot save note entries.');
            }

            const formData = new FormData(event.target);
            const noteId = String(formData.get('noteId') ?? '').trim();

            if (noteId) {
                const note = getLeadNoteById(lead, noteId);

                if (!note || !canEditNoteEntry(state.session, lead, note)) {
                    throw new Error('You can only edit your own notes unless you are admin.');
                }

                await dataService.updateClientNote({
                    clientId: formData.get('leadId'),
                    noteId,
                    content: formData.get('noteEntry'),
                    actor: state.session
                });
            } else {
                await dataService.appendClientNote({
                    clientId: formData.get('leadId'),
                    content: formData.get('noteEntry'),
                    actor: state.session
                });
            }
            await refreshWorkspaceAfterMutation();
            state.currentView = 'lead-detail';
            state.editingNoteId = null;
            flashNotice(noteId ? 'Note updated with version history.' : 'Note saved to lead history.', 'success');
        } catch (error) {
            flashNotice(error.message || 'Unable to save the note entry.', 'error');
        }
        return;
    }

    if (formId === 'saved-filter-form') {
        event.preventDefault();

        try {
            const formData = new FormData(event.target);
            const isEditing = Boolean(String(formData.get('id') ?? '').trim());
            const savedFilter = await savedFilterService.saveFilter(state.session, {
                id: formData.get('id'),
                name: formData.get('name'),
                visibility: formData.get('visibility'),
                filterPayload: createSavedFilterPayload()
            });
            state.savedFilters = await savedFilterService.listVisible(state.session);
            state.activeSavedFilterId = savedFilter.id;
            flashNotice(`Saved filter "${savedFilter.name}" ${isEditing ? 'updated' : 'created'}.`, 'success');
            refreshWorkspaceChrome();
        } catch (error) {
            flashNotice(error.message, 'error');
        }
        return;
    }

    if (formId === 'duplicate-merge-form') {
        event.preventDefault();

        try {
            const duplicateLead = state.modal?.duplicateLead;
            const incomingPayload = state.modal?.incomingPayload;

            if (!duplicateLead || !incomingPayload) {
                throw new Error('The duplicate merge data is no longer available.');
            }

            const formData = new FormData(event.target);
            const { payload, resolvedNotes } = buildResolvedMergePayload(duplicateLead, incomingPayload, formData);
            const savedLead = await saveLeadPayload({
                ...incomingPayload,
                ...payload,
                id: duplicateLead.id,
                tags: payload.tags,
                notes: duplicateLead.notes
            });

            if (normalizeWhitespace(resolvedNotes) && normalizeWhitespace(resolvedNotes) !== normalizeWhitespace(duplicateLead.notes)) {
                await dataService.appendClientNote({
                    clientId: savedLead.id,
                    content: resolvedNotes,
                    actor: state.session
                });
                await refreshWorkspaceAfterMutation();
            }

            closeModal();
            closeDrawer();
            flashNotice(`Merged into ${savedLead.fullName || 'the existing lead'}.`, 'success');
        } catch (error) {
            flashNotice(error.message || 'Unable to merge the duplicate lead.', 'error');
        }
        return;
    }

    if (formId === 'user-form') {
        event.preventDefault();

        try {
            if (!hasPermission(state.session, PERMISSIONS.MANAGE_USERS)) {
                throw new Error('Only admin users can manage sales rep accounts.');
            }

            const formData = new FormData(event.target);
            await authService.saveUser({
                id: formData.get('id'),
                name: formData.get('name'),
                email: formData.get('email'),
                role: formData.get('role'),
                isActive: formData.get('isActive') === 'true'
            });
            flashNotice('CRM account saved.', 'success');
            closeModal();
            await refreshWorkspaceAfterMutation();
        } catch (error) {
            flashNotice(error.message, 'error');
        }
        return;
    }

    if (formId === 'create-user-form') {
        event.preventDefault();

        try {
            if (!hasPermission(state.session, PERMISSIONS.MANAGE_USERS)) {
                throw new Error('Only admin users can manage sales rep accounts.');
            }

            const formData = new FormData(event.target);
            const user = await authService.createUser({
                name: formData.get('name'),
                email: formData.get('email'),
                password: formData.get('password'),
                role: formData.get('role'),
                isActive: formData.get('isActive') === 'true'
            });
            flashNotice(`${user.name || 'Employee'} was added to the CRM.`, 'success');
            closeModal();
            state.adminTab = 'team';
            await refreshWorkspaceAfterMutation();
        } catch (error) {
            flashNotice(error.message, 'error');
        }
        return;
    }

    if (formId === 'tag-definition-form') {
        event.preventDefault();

        if (!hasActiveAdminProfile()) {
            flashNotice('Only active admin users can manage the master tag list.', 'error');
            return;
        }

        const formData = new FormData(event.target);
        await dataService.saveTagDefinition({
            id: formData.get('id'),
            label: formData.get('label'),
            isArchived: formData.get('isArchived') === 'true'
        });
        state.editingTagDefinitionId = null;
        flashNotice('Tag catalog updated.', 'success');
        await refreshWorkspaceAfterMutation();
        return;
    }

    if (formId === 'disposition-definition-form') {
        event.preventDefault();

        if (!hasActiveAdminProfile()) {
            flashNotice('Only active admin users can manage dispositions.', 'error');
            return;
        }

        const formData = new FormData(event.target);
        await dataService.saveDispositionDefinition({
            id: formData.get('id'),
            label: formData.get('label'),
            isArchived: formData.get('isArchived') === 'true'
        });
        state.editingDispositionDefinitionId = null;
        flashNotice('Disposition catalog updated.', 'success');
        await refreshWorkspaceAfterMutation();
        return;
    }

    if (formId === 'clear-data-form') {
        event.preventDefault();
        const formData = new FormData(event.target);

        if (!hasPermission(state.session, PERMISSIONS.MANAGE_SETTINGS)) {
            flashNotice('Only admin users can clear CRM data.', 'error');
            return;
        }

        if (String(formData.get('confirmation') ?? '').trim() !== 'CLEAR') {
            flashNotice('Type CLEAR to confirm the destructive action.', 'error');
            return;
        }

        await dataService.clearAllData();
        closeModal();
        closeDrawer();
        flashNotice('CRM data cleared from the workspace.', 'success');
        await refreshWorkspaceAfterMutation();
    }
});

document.addEventListener('change', (event) => {
    if (event.target.matches('#lead-detail-form select[name="disposition"]')) {
        syncToSeniorRepFieldState(event.target.closest('form'));
    }
});

document.addEventListener('input', (event) => {
    if (event.target.closest?.('.crm-signature-editor')) {
        const form = event.target.closest('form');
        const isPlainTextEdit = event.target.matches('[data-signature-plain-textarea]')
            && normalizeSignatureModeValue(form?.querySelector('[data-signature-mode-input]')?.value) === 'plain_text';

        if (form && event.target.closest('[data-signature-panel="template"]')) {
            const currentMode = normalizeSignatureModeValue(form.querySelector('[data-signature-mode-input]')?.value);

            if (currentMode !== 'template') {
                form.querySelector('[data-signature-mode-input]').value = 'template';
            }
        }

        if (form && event.target.closest('[data-signature-panel="html"]') && event.target.name === 'signatureHtmlOverride') {
            form.querySelector('[data-signature-mode-input]').value = 'html_override';
        }

        updateSignatureEditorPreview(form, { preservePlainText: isPlainTextEdit });
        return;
    }

    if (event.target.closest?.('#email-compose-form')) {
        syncEmailComposerDraft(event.target.closest('form'));

        if (event.target.name === 'bodyText' || event.target.name === 'bodyHtml') {
            queueEmailComposePreviewUpdate();
        }

        return;
    }

    if (event.target.id === 'crm-email-search') {
        state.emailWorkspace.searchQuery = event.target.value;
        void loadEmailThreads({ renderWhileLoading: true, preserveThread: false });
        return;
    }

    if (event.target.matches('.tag-picker-input')) {
        refreshTagSuggestions(event.target);
        return;
    }

    if (event.target.id === 'admin-user-search') {
        const caretPosition = event.target.selectionStart ?? event.target.value.length;
        state.adminUserSearch = event.target.value;
        renderPanels();
        requestAnimationFrame(() => {
            const input = document.getElementById('admin-user-search');
            input?.focus();
            restoreInputCaret(input, caretPosition);
        });
        return;
    }

    if (
        event.target.matches('#lead-detail-form input[name="phone"]')
        || event.target.matches('#client-form input[name="phone"]')
    ) {
        const form = event.target.closest('form');
        const timeZoneSelect = form?.querySelector('select[name="timeZone"]');

        if (timeZoneSelect) {
            timeZoneSelect.value = '';
        }
        return;
    }

    if (event.target.matches('.calendar-client-search-input')) {
        const caretPosition = event.target.selectionStart ?? event.target.value.length;
        const nextValue = event.target.value;
        const normalizedValue = normalizeWhitespace(nextValue);
        const selectedLeadMatchesQuery = normalizeWhitespace(state.calendar.clientPicker.selectedLeadName).toLowerCase() === normalizedValue.toLowerCase();

        preserveCalendarEventDraft();
        state.calendar.clientPicker.query = nextValue;
        state.calendar.clientPicker.isOpen = Boolean(normalizedValue);
        state.calendar.clientPicker.isLoading = Boolean(normalizedValue);
        state.calendar.clientPicker.activeIndex = 0;

        if (!selectedLeadMatchesQuery) {
            state.calendar.clientPicker.selectedLeadId = '';
            state.calendar.clientPicker.selectedLeadName = '';
            state.calendar.clientPicker.selectedLeadMeta = '';
        }

        if (!normalizedValue) {
            state.calendar.clientPicker.suggestions = [];
            state.calendar.clientPicker.isOpen = false;
            state.calendar.clientPicker.isLoading = false;
            state.calendar.clientPicker.activeIndex = -1;
            state.calendar.clientPicker.lastQuery = '';
            renderDrawer();
            focusCalendarClientSearchInput(caretPosition);
            return;
        }

        renderDrawer();
        focusCalendarClientSearchInput(caretPosition);
        queueCalendarClientSuggestions({ caret: caretPosition });
        return;
    }

    if (event.target.id === 'lead-field-search') {
        state.fieldSearch = event.target.value;
        renderPanels();
        return;
    }

    if (event.target.matches('.crm-search')) {
        const searchSurface = getSearchSurfaceFromElement(event.target);
        const caretPosition = event.target.selectionStart ?? event.target.value.length;
        const nextValue = event.target.value;
        const inWorkspaceSearchView = isWorkspaceSearchView();

        state.activeSearchSurface = searchSurface;
        state.activeSearchCaret = caretPosition;

        if (event.target.hasAttribute('data-mobile-search-input')) {
            state.mobileSearchOpen = true;
        }
        setSearchShellExpanded(true);

        if (inWorkspaceSearchView) {
            state.workspaceSearch = nextValue;
            state.lookupQuery = nextValue;
            state.activeSavedFilterId = null;
            state.page = 1;
        } else {
            state.lookupQuery = nextValue;
        }

        if (normalizeWhitespace(nextValue)) {
            state.searchSuggestionsOpen = true;
            state.searchSuggestionsLoading = true;
            state.searchSuggestionsQuery = normalizeWhitespace(nextValue);
        } else {
            resetToolbarSuggestions({ clearResults: true });
        }

        const syncedSearchUi = syncToolbarSearchUi({
            activeSurface: searchSurface,
            caretPosition
        });

        if (!syncedSearchUi) {
            renderTopbar();
        }

        if (inWorkspaceSearchView) {
            renderSidebar();
            renderPanels();
            queueWorkspaceRefresh(getDefaultScopeForView());
        }

        if (!syncedSearchUi) {
            focusToolbarSearchInput(searchSurface, caretPosition);
        }

        if (normalizeWhitespace(nextValue)) {
            queueToolbarSuggestions({ surface: searchSurface });
        }
    }
});

window.addEventListener('resize', () => {
    if (!state.session) {
        return;
    }

    let shouldRefreshChrome = false;

    if (isMobileNavViewport()) {
        if (state.desktopNavOpen) {
            state.desktopNavOpen = false;
            shouldRefreshChrome = true;
        }

        if (shouldRefreshChrome) {
            renderTopbar();
        }
        return;
    }

    if (state.sidebarOpen) {
        setSidebarOpen(false);
        shouldRefreshChrome = true;
    }

    if (state.mobileSearchOpen) {
        state.mobileSearchOpen = false;
        shouldRefreshChrome = true;
    }

    if (state.desktopNavOpen) {
        state.desktopNavOpen = false;
        shouldRefreshChrome = true;
    }

    if (state.searchSuggestionsOpen) {
        resetToolbarSuggestions();
        shouldRefreshChrome = true;
    }

    if (shouldRefreshChrome) {
        renderTopbar();
        renderSidebar();
    }
});

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !state.session) {
        return;
    }

    if (state.currentView !== 'email' || !hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
        return;
    }

    window.clearTimeout(emailVisibilitySyncTimer);
    emailVisibilitySyncTimer = window.setTimeout(() => {
        emailVisibilitySyncTimer = null;
        void kickEmailWorkspaceBackgroundSync();
    }, 1500);
});

document.addEventListener('paste', (event) => {
    if (!event.target.matches('.filter-token-input')) {
        return;
    }

    const pastedText = event.clipboardData?.getData('text') ?? '';

    if (!normalizeWhitespace(pastedText)) {
        return;
    }

    event.preventDefault();
    commitFilterInput(event.target, pastedText);
});

document.addEventListener('change', async (event) => {
    if (event.target.id === 'email-template-select') {
        const id = normalizeWhitespace(event.target.value);

        if (!id) {
            return;
        }

        const template = state.emailTemplates.find((row) => row.id === id);

        if (!template) {
            return;
        }

        state.emailComposer.subject = template.subject;
        state.emailComposer.bodyText = template.bodyText;
        state.emailComposer.bodyHtml = template.bodyHtml || '';
        state.emailComposer.emailFormat = String(template.bodyHtml || '').trim() ? 'html' : 'plain';
        event.target.selectedIndex = 0;
        rerenderEmailComposeUi();
        return;
    }

    if (event.target.matches('[data-signature-upload]')) {
        try {
            await handleSignatureAssetUpload(event.target);
        } catch (error) {
            const mailboxKind = normalizeWhitespace(event.target.dataset.mailboxKind).toLowerCase() === 'support' ? 'support' : 'personal';
            const assetKind = normalizeWhitespace(event.target.dataset.signatureUpload).toLowerCase() === 'banner' ? 'banner' : 'headshot';

            if (!showInlineActionFeedback(
                getSignatureAssetFeedbackKey(mailboxKind, assetKind),
                error.message || 'Unable to upload that signature image.',
                'error',
                { duration: 3600 }
            )) {
                flashNotice(error.message || 'Unable to upload that signature image.', 'error');
            }
        }
        return;
    }

    if (event.target.matches('select[data-settings-section-select]')) {
        state.selectedSettingsSection = getValidSettingsSection(event.target.value);
        renderPanels();
        return;
    }

    if (event.target.closest?.('#email-compose-form')) {
        syncEmailComposerDraft(event.target.closest('form'));
        return;
    }

    if (event.target.matches('select[data-action="select-email-mailbox"]')) {
        state.emailWorkspace.selectedMailboxId = normalizeWhitespace(event.target.value);
        state.emailWorkspace.previewMode = 'thread';
        await loadEmailThreads({ renderWhileLoading: true, preserveThread: false });
        return;
    }

    if (event.target.id === 'bulk-assignee') {
        state.bulkAssignRepId = event.target.value;
        renderPanels();
        return;
    }

    if (event.target.matches('[data-field-toggle]')) {
        toggleFilterField(event.target.dataset.fieldToggle);
        return;
    }

    if (event.target.matches('[data-column-toggle]')) {
        toggleLeadColumn(event.target.dataset.columnToggle);
        return;
    }

    if (event.target.matches('[data-filter-select-group]')) {
        if (setSelectFilterValue(event.target.dataset.filterSelectGroup, event.target.value)) {
            refreshWorkspaceChrome();
        }
        return;
    }

    if (event.target.id === 'status-filter') {
        state.filters.status = event.target.value;
        state.activeSavedFilterId = null;
        state.page = 1;
        refreshWorkspaceChrome();
        return;
    }

    if (event.target.id === 'tag-filter') {
        state.filters.tag = event.target.value;
        state.activeSavedFilterId = null;
        state.page = 1;
        refreshWorkspaceChrome();
        return;
    }

    if (event.target.id === 'page-size') {
        state.pageSize = Number(event.target.value);
        state.activeSavedFilterId = null;
        state.page = 1;
        await refreshWorkspacePage(getDefaultScopeForView());
        return;
    }

    if (event.target.id === 'import-file-input') {
        const [file] = event.target.files ?? [];

        if (file) {
            await handleImportFile(file);
        }
        return;
    }

    if (event.target.closest('#import-mapping-form')) {
        await syncImportPreviewFromForm();
    }
});

document.addEventListener('keydown', (event) => {
    if (event.target.matches('.calendar-client-search-input')) {
        const picker = state.calendar.clientPicker;

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const visibleQuery = normalizeWhitespace(picker.query);

            if (!visibleQuery) {
                return;
            }

            event.preventDefault();

            if (!picker.isOpen) {
                preserveCalendarEventDraft();
                state.calendar.clientPicker.isOpen = true;
                renderDrawer();
                focusCalendarClientSearchInput();
                queueCalendarClientSuggestions({ immediate: true });
                return;
            }

            if (!picker.suggestions.length) {
                return;
            }

            const direction = event.key === 'ArrowDown' ? 1 : -1;
            const nextIndex = picker.activeIndex < 0
                ? 0
                : (picker.activeIndex + direction + picker.suggestions.length) % picker.suggestions.length;
            state.calendar.clientPicker.activeIndex = nextIndex;
            preserveCalendarEventDraft();
            renderDrawer();
            focusCalendarClientSearchInput();
            return;
        }

        if (event.key === 'Enter' && picker.isOpen && picker.activeIndex >= 0) {
            const suggestion = picker.suggestions[picker.activeIndex];

            if (!suggestion) {
                return;
            }

            event.preventDefault();
            preserveCalendarEventDraft();
            applyCalendarClientSuggestionSelection(suggestion);
            renderDrawer();
            focusCalendarClientSearchInput();
            return;
        }

        if (event.key === 'Escape' && picker.isOpen) {
            event.preventDefault();
            preserveCalendarEventDraft();
            state.calendar.clientPicker.isOpen = false;
            state.calendar.clientPicker.isLoading = false;
            state.calendar.clientPicker.activeIndex = -1;
            renderDrawer();
            focusCalendarClientSearchInput();
            return;
        }
    }

    if (event.target.matches('.crm-search')) {
        const searchSurface = getSearchSurfaceFromElement(event.target);
        state.activeSearchSurface = searchSurface;
        state.activeSearchCaret = event.target.selectionStart ?? event.target.value.length;

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const visibleQuery = normalizeWhitespace(getToolbarSearchValue());

            if (!visibleQuery) {
                return;
            }

            event.preventDefault();

            if (!shouldShowSearchSuggestions()) {
                state.searchSuggestionsOpen = true;
                const syncedSearchUi = syncToolbarSearchUi({
                    activeSurface: searchSurface,
                    caretPosition: state.activeSearchCaret
                });

                if (!syncedSearchUi) {
                    renderTopbar();
                    focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
                }

                if (!state.searchSuggestions.length && !state.searchSuggestionsLoading) {
                    state.searchSuggestionsLoading = true;
                    const syncedLoadingUi = syncToolbarSearchUi({
                        activeSurface: searchSurface,
                        caretPosition: state.activeSearchCaret
                    });

                    if (!syncedLoadingUi) {
                        renderTopbar();
                        focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
                    }
                    queueToolbarSuggestions({ immediate: true, surface: searchSurface });
                }
                return;
            }

            if (!state.searchSuggestions.length) {
                return;
            }

            const direction = event.key === 'ArrowDown' ? 1 : -1;
            const nextIndex = state.activeSuggestionIndex < 0
                ? 0
                : (state.activeSuggestionIndex + direction + state.searchSuggestions.length) % state.searchSuggestions.length;

            state.activeSuggestionIndex = nextIndex;
            const syncedSearchUi = syncToolbarSearchUi({
                activeSurface: searchSurface,
                caretPosition: state.activeSearchCaret
            });

            if (!syncedSearchUi) {
                renderTopbar();
                focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
            }
            return;
        }

        if (event.key === 'Enter' && shouldShowSearchSuggestions() && state.activeSuggestionIndex >= 0) {
            const suggestion = state.searchSuggestions[state.activeSuggestionIndex];

            if (!suggestion) {
                return;
            }

            event.preventDefault();
            resetToolbarSuggestions();
            renderTopbar();
            openSearchPreviewDrawer(suggestion.id);
            return;
        }

        if (event.key === 'Escape' && shouldShowSearchSuggestions()) {
            event.preventDefault();
            resetToolbarSuggestions();
            const syncedSearchUi = syncToolbarSearchUi({
                activeSurface: searchSurface,
                caretPosition: state.activeSearchCaret
            });

            if (!syncedSearchUi) {
                renderTopbar();
                focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
            }
            return;
        }
    }

    if (event.target.matches('.tag-picker-input')) {
        if (event.key === 'Enter' || event.key === ',' || event.key === 'Tab') {
            event.preventDefault();
            commitTagInput(event.target);
            return;
        }

        if (event.key === 'Backspace' && !normalizeWhitespace(event.target.value)) {
            removeLastTagFromPicker(event.target);
        }

        return;
    }

    if (event.target.matches('.filter-token-input')) {
        if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            commitFilterInput(event.target);
            return;
        }

        if (event.key !== 'Escape') {
            return;
        }
    }

    if (event.key !== 'Escape') {
        return;
    }

    if (state.desktopNavOpen) {
        state.desktopNavOpen = false;
        renderTopbar();
        return;
    }

    if (state.modal) {
        closeModal();
        return;
    }

    if (state.filtersPanelOpen) {
        closeAdvancedFiltersPanel({ shouldFocusTrigger: true });
        return;
    }

    if (isDrawerOpen()) {
        closeDrawer();
    }
});

document.addEventListener('focusout', (event) => {
    if (event.target.matches('.calendar-client-search-input')) {
        window.setTimeout(() => {
            if (!document.activeElement?.closest('.calendar-client-search-shell')) {
                preserveCalendarEventDraft();
                state.calendar.clientPicker.isOpen = false;
                state.calendar.clientPicker.isLoading = false;
                state.calendar.clientPicker.activeIndex = -1;
                renderDrawer();
            }
        }, 120);
        return;
    }

    if (event.target.matches('.crm-search')) {
        window.setTimeout(() => {
            if (!document.activeElement?.closest('.search-shell')) {
                const searchSurface = getSearchSurfaceFromElement(event.target);
                resetToolbarSuggestions();
                setSearchShellExpanded(false);
                if (!syncToolbarSearchUi({
                    activeSurface: searchSurface,
                    caretPosition: state.activeSearchCaret
                })) {
                    renderTopbar();
                }
            }
        }, 120);
        return;
    }

    if (event.target.matches('.tag-picker-input')) {
        window.setTimeout(() => {
            const picker = event.target.closest('[data-tag-picker]');
            picker?.querySelector('.tag-suggestion-list')?.classList.add('hidden');
        }, 120);
        return;
    }

    if (!event.target.matches('.filter-token-input')) {
        return;
    }

    commitFilterInput(event.target, event.target.value, false);
});

refs.modalLayer.addEventListener('click', (event) => {
    if (event.target === refs.modalLayer) {
        closeModal();
    }
});

document.addEventListener('focusin', (event) => {
    if (event.target.matches('.calendar-client-search-input')) {
        if (calendarClientFocusRestorePending) {
            calendarClientFocusRestorePending = false;
            return;
        }

        const visibleQuery = normalizeWhitespace(state.calendar.clientPicker.query);

        if (!visibleQuery) {
            return;
        }

        preserveCalendarEventDraft();
        state.calendar.clientPicker.isOpen = true;

        if (state.calendar.clientPicker.lastQuery === visibleQuery && (state.calendar.clientPicker.suggestions.length || !state.calendar.clientPicker.isLoading)) {
            renderDrawer();
            focusCalendarClientSearchInput(event.target.selectionStart ?? event.target.value.length);
            return;
        }

        state.calendar.clientPicker.isLoading = true;
        renderDrawer();
        focusCalendarClientSearchInput(event.target.selectionStart ?? event.target.value.length);
        queueCalendarClientSuggestions({ immediate: true, caret: event.target.selectionStart ?? event.target.value.length });
        return;
    }

    if (event.target.matches('.crm-search')) {
        const searchSurface = getSearchSurfaceFromElement(event.target);
        const visibleQuery = normalizeWhitespace(getToolbarSearchValue());

        state.activeSearchSurface = searchSurface;
        state.activeSearchCaret = event.target.selectionStart ?? event.target.value.length;
        if (!state.searchShellExpanded) {
            setSearchShellExpanded(true);
            const syncedSearchUi = syncToolbarSearchUi({
                activeSurface: searchSurface,
                caretPosition: state.activeSearchCaret
            });

            if (!syncedSearchUi) {
                renderTopbar();
                focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
            }
            return;
        }

        if (!visibleQuery) {
            return;
        }

        if (state.searchSuggestionsOpen && state.searchSuggestionsQuery === visibleQuery) {
            return;
        }

        state.searchSuggestionsOpen = true;

        if (state.searchSuggestionsQuery === visibleQuery && (state.searchSuggestions.length || !state.searchSuggestionsLoading)) {
            const syncedSearchUi = syncToolbarSearchUi({
                activeSurface: searchSurface,
                caretPosition: state.activeSearchCaret
            });

            if (!syncedSearchUi) {
                renderTopbar();
                focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
            }
            return;
        }

        state.searchSuggestionsLoading = true;
        state.searchSuggestionsQuery = visibleQuery;
        const syncedSearchUi = syncToolbarSearchUi({
            activeSurface: searchSurface,
            caretPosition: state.activeSearchCaret
        });

        if (!syncedSearchUi) {
            renderTopbar();
            focusToolbarSearchInput(searchSurface, state.activeSearchCaret);
        }
        queueToolbarSuggestions({ immediate: true, surface: searchSurface });
        return;
    }

    if (event.target.matches('.tag-picker-input')) {
        refreshTagSuggestions(event.target);
    }
});
    };
}
