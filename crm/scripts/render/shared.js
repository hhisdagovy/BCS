export function createSharedRender(deps) {
    const {
        state,
        refs,
        escapeHtml,
        getPrimaryNavItems,
        getActivePrimaryNavView,
        shouldShowMobileSearch,
        renderToolbarSearchField,
        renderDesktopPrimaryNav,
        shouldShowSearchSuggestions,
        isDrawerOpen,
        getAccessibleClientById,
        titleCase,
        truncate,
        formatDateTime,
        renderEmailComposeDrawer,
        renderCalendarEventDrawer,
        createBlankClient,
        hasPermission,
        PERMISSIONS,
        isSalesWorkspaceSession,
        getAssignableUsers,
        renderLeadSelectField,
        renderTagPicker,
        CRM_STATUS_OPTIONS,
        CRM_TIME_ZONE_OPTIONS,
        renderPreviewField,
        renderPreviewTextPanel,
        renderReadOnlyEmailField,
        renderReadOnlyPhoneField,
        renderPhoneLink,
        buildClientMetaLine,
        getTagHue,
        getImportsPanelRenderer,
        getAdminPanelRenderer,
        ADMIN_TABS,
        getRoleLabel,
        normalizeWhitespace,
        getUserNameById,
        getSalesUsers,
        getSeniorRepUsers,
        isAdminSession,
        importFields
    } = deps;




function renderSidebar() {
    refs.sidebar.innerHTML = '';
}

function renderTopbar() {
    const items = getPrimaryNavItems();
    const activeView = getActivePrimaryNavView();
    const mobileSearchVisible = shouldShowMobileSearch();

    refs.topbar.innerHTML = `
        <div class="crm-toolbar">
            <div class="crm-toolbar-row">
                <button
                    class="crm-mobile-toggle ${state.sidebarOpen ? 'is-open' : ''}"
                    data-action="toggle-sidebar"
                    aria-label="Toggle CRM navigation"
                    aria-expanded="${state.sidebarOpen ? 'true' : 'false'}"
                >
                    <span class="crm-mobile-toggle-bar"></span>
                    <span class="crm-mobile-toggle-bar"></span>
                    <span class="crm-mobile-toggle-bar"></span>
                </button>

                <div class="crm-toolbar-left">
                    <button class="crm-toolbar-brand" type="button" data-action="set-view" data-view="overview" aria-label="Go to CRM overview">
                        <img src="../assets/images/Crest logo.png" alt="Blue Chip Signals logo">
                    </button>

                    ${renderToolbarSearchField('desktop')}
                </div>

                <div class="crm-toolbar-right">
                    ${renderDesktopPrimaryNav(items, activeView)}
                </div>

                <button
                    class="crm-mobile-search-toggle ${mobileSearchVisible ? 'active' : ''}"
                    data-action="toggle-mobile-search"
                    aria-label="Toggle search"
                    aria-expanded="${mobileSearchVisible ? 'true' : 'false'}"
                >
                    <i class="fa-solid fa-magnifying-glass"></i>
                </button>
            </div>

            <div class="crm-mobile-search-row ${mobileSearchVisible ? 'active' : ''}">
                ${renderToolbarSearchField('mobile')}
            </div>

            <div
                class="crm-mobile-menu-panel ${state.sidebarOpen ? 'active' : ''}"
                role="dialog"
                aria-modal="true"
                aria-label="CRM navigation"
                aria-hidden="${state.sidebarOpen ? 'false' : 'true'}"
            >
                <div class="crm-mobile-menu-links" role="navigation" aria-label="CRM navigation">
                    ${items.map((item, index) => {
                        const label = escapeHtml(item.label);
                        if (item.href) {
                            return `
                        <a
                            class="crm-mobile-menu-link crm-mobile-menu-link-external"
                            href="${escapeHtml(item.href)}"
                            style="--crm-menu-index:${index};"
                        >
                            <span>${label}</span>
                        </a>`;
                        }
                        return `
                        <button
                            class="crm-mobile-menu-link ${activeView === item.view ? 'active' : ''}"
                            data-action="set-view"
                            data-view="${escapeHtml(item.view)}"
                            style="--crm-menu-index:${index};"
                        >
                            <span>${label}</span>
                        </button>`;
                    }).join('')}
                </div>
            </div>
        </div>

        ${state.notice ? `
            <div class="crm-alert crm-alert-${state.notice.kind}">
                <div>${escapeHtml(state.notice.message)}</div>
                <button class="crm-button-ghost crm-alert-dismiss" data-action="dismiss-notice">
                    Dismiss
                </button>
            </div>
        ` : ''}
    `;
}

function renderLookupPreviewDrawer(client) {
    const latestNote = Array.isArray(client.noteHistory) && client.noteHistory.length
        ? [...client.noteHistory].sort((left, right) => Date.parse(right.createdAt ?? 0) - Date.parse(left.createdAt ?? 0))[0]
        : null;
    const latestActivity = getLeadHistoryEntries(client)[0] || null;
    const headerSummary = [
        client.phone || '',
        client.email || ''
    ].filter(Boolean).join(' · ');
    const tagsMarkup = client.tags?.length
        ? client.tags.map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join('')
        : '<div class="panel-subtitle">No tags on this record yet.</div>';

    return `
        <div class="drawer-surface crm-search-preview-drawer">
            <div class="crm-search-preview-shell">
                <div class="crm-search-preview-shell-head">
                    <div class="crm-search-preview-header">
                        <span class="crm-kicker"><i class="fa-solid fa-magnifying-glass"></i> Quick view</span>
                        <h2 class="drawer-title">${escapeHtml(client.fullName || 'Unnamed lead')}</h2>
                        <p class="crm-search-preview-subtitle">${escapeHtml(headerSummary || buildClientMetaLine(client))}</p>
                    </div>
                    <button class="crm-search-preview-close" data-action="close-drawer" aria-label="Close quick view">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div class="crm-search-preview-meta">
                    <div class="row-actions crm-search-preview-pills">
                        <span class="summary-chip"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(titleCase(client.lifecycleType || 'lead'))}</span>
                        <span class="summary-chip"><i class="fa-solid fa-signal"></i> ${escapeHtml(titleCase(client.status || 'new'))}</span>
                        <span class="summary-chip"><i class="fa-solid fa-user-check"></i> ${escapeHtml(client.assignedTo || 'Unassigned')}</span>
                        <span class="summary-chip"><i class="fa-solid fa-clock"></i> ${escapeHtml(client.timeZone || 'Unknown')}</span>
                        <span class="summary-chip"><i class="fa-solid fa-star"></i> ${escapeHtml(client.subscriptionType || 'No subscription')}</span>
                    </div>
                </div>

                <div class="crm-search-preview-grid">
                    <section class="crm-search-preview-section">
                        <div class="crm-search-preview-section-head">
                            <span class="crm-search-preview-section-title">Contact</span>
                            <p class="crm-search-preview-section-copy">Primary ways to reach this record.</p>
                        </div>
                        <div class="crm-search-preview-field-grid">
                            ${renderPreviewField('Phone', {
                                html: renderPhoneLink(client.phone, {
                                    className: 'crm-phone-link crm-search-preview-phone-link',
                                    includeIcon: true
                                })
                            })}
                            ${renderPreviewField('Email', {
                                html: renderEmailLink(client.email, {
                                    className: 'crm-email-link crm-search-preview-email-link',
                                    includeIcon: true,
                                    clientId: client.id,
                                    recipientName: client.fullName || client.firstName || client.lastName || ''
                                })
                            }, { fullWidth: true })}
                            ${renderPreviewField('Business', client.businessName || '—', { fullWidth: true })}
                        </div>
                    </section>

                    <section class="crm-search-preview-section">
                        <div class="crm-search-preview-section-head">
                            <span class="crm-search-preview-section-title">Workspace</span>
                            <p class="crm-search-preview-section-copy">Team assignment and lifecycle context.</p>
                        </div>
                        <div class="crm-search-preview-field-grid">
                            ${renderPreviewField('Assigned rep', client.assignedTo || 'Unassigned', { fullWidth: true })}
                            ${renderPreviewField('Status', titleCase(client.status || 'new'))}
                            ${renderPreviewField('Subscription', client.subscriptionType || '—')}
                            ${renderPreviewField('Time zone', client.timeZone || 'Unknown')}
                            ${renderPreviewField('Updated', formatDateTime(client.updatedAt || client.createdAt), { fullWidth: true })}
                        </div>
                    </section>
                </div>

                <section class="crm-search-preview-section crm-search-preview-section-full">
                    <div class="crm-search-preview-section-head">
                        <span class="crm-search-preview-section-title">Tags</span>
                    </div>
                    <div class="tag-cloud crm-search-preview-chip-wrap">
                        ${tagsMarkup}
                    </div>
                </section>

                ${renderPreviewTextPanel(
                    'Latest note',
                    latestNote ? truncate(latestNote.content || '', 220) || 'No note content.' : 'No notes have been saved yet.',
                    latestNote ? formatDateTime(latestNote.updatedAt || latestNote.createdAt) : ''
                )}

                ${renderPreviewTextPanel(
                    'Recent activity',
                    latestActivity ? truncate(latestActivity.message || 'Recent activity is available on the full record.', 220) : 'No recent activity is available for this record.',
                    latestActivity ? formatDateTime(latestActivity.changedAt || latestActivity.createdAt) : ''
                )}

                <div class="drawer-actions crm-search-preview-actions">
                    <button class="crm-button-secondary" type="button" data-action="open-search-result-detail" data-client-id="${escapeHtml(client.id)}">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> Open full details
                    </button>
                    <button class="crm-button-ghost" type="button" data-action="close-drawer">Close</button>
                </div>
            </div>
        </div>
    `;
}


function renderDrawer() {
    if (!isDrawerOpen()) {
        refs.drawer.classList.add('hidden');
        refs.drawer.classList.remove('crm-drawer-preview', 'crm-drawer-email-compose');
        refs.drawer.innerHTML = '';
        return;
    }

    refs.drawer.classList.remove('hidden');
    refs.drawer.classList.toggle('crm-drawer-preview', state.drawerMode === 'lookup-preview');
    refs.drawer.classList.toggle('crm-drawer-email-compose', state.drawerMode === 'email-compose');

    if (state.drawerMode === 'lookup-preview') {
        const previewClient = getAccessibleClientById(state.drawerClientId);
        refs.drawer.innerHTML = previewClient
            ? renderLookupPreviewDrawer(previewClient)
            : `
                <div class="drawer-surface crm-search-preview-drawer">
                    <div class="drawer-head">
                        <div>
                            <span class="crm-kicker"><i class="fa-solid fa-magnifying-glass"></i> Quick view</span>
                            <h2 class="drawer-title">Lead unavailable</h2>
                            <p class="panel-subtitle">This record is no longer accessible in the current session.</p>
                        </div>
                        <button class="crm-button-ghost" data-action="close-drawer"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="drawer-actions">
                        <button class="crm-button-ghost" type="button" data-action="close-drawer">Close</button>
                    </div>
                </div>
            `;
        return;
    }

    if (state.drawerMode === 'email-compose') {
        refs.drawer.innerHTML = renderEmailComposeDrawer();
        return;
    }

    if (state.drawerMode === 'calendar-event') {
        refs.drawer.innerHTML = renderCalendarEventDrawer();
        return;
    }

    const isCreatingMember = state.drawerMode === 'create-member';
    const client = createBlankClient(isCreatingMember ? 'member' : 'lead');

    if (!client) {
        refs.drawer.innerHTML = '';
        return;
    }

    const canAdminEdit = hasPermission(state.session, PERMISSIONS.EDIT_ADMIN_FIELDS);
    const assigneeOptions = getAssignableUsers({ includeAdmin: true });
    const entityLabel = isCreatingMember ? 'member' : 'lead';
    const title = isCreatingMember ? 'Create member' : 'Create lead';
    const subtitle = isCreatingMember
        ? 'Add a new member manually. Successful saves open directly in the member detail workflow.'
        : 'Add a new lead manually. Duplicate checks run before saving, and successful creates open directly in the lead detail workflow.';

    refs.drawer.innerHTML = `
        <div class="drawer-surface">
            <div class="drawer-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-user-pen"></i> New ${entityLabel}</span>
                    <h2 class="drawer-title">${escapeHtml(title)}</h2>
                    <p class="panel-subtitle">${escapeHtml(subtitle)}</p>
                </div>
                <button class="crm-button-ghost" data-action="close-drawer"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <form id="client-form">
                <input type="hidden" name="id" value="${escapeHtml(client.id || '')}">
                <input type="hidden" name="lifecycleType" value="${escapeHtml(client.lifecycleType || 'lead')}">
                ${canAdminEdit ? '' : `
                    <input type="hidden" name="assignedRepId" value="${escapeHtml(client.assignedRepId || state.session.id)}">
                    <input type="hidden" name="assignedTo" value="${escapeHtml(client.assignedTo || state.session.name)}">
                `}

                <div class="form-grid">
                    <label class="form-field">
                        <span class="form-label">First name</span>
                        <input class="crm-input" name="firstName" value="${escapeHtml(client.firstName || '')}" placeholder="Jordan" required>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Last name</span>
                        <input class="crm-input" name="lastName" value="${escapeHtml(client.lastName || '')}" placeholder="Hale" required>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Email</span>
                        <input class="crm-input" name="email" type="email" value="${escapeHtml(client.email || '')}" placeholder="prospect@example.com" required>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Phone</span>
                        <input class="crm-input" name="phone" value="${escapeHtml(client.phone || '')}" placeholder="(555) 123-4567" required>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Status</span>
                        <select class="crm-select" name="status">
                            ${CRM_STATUS_OPTIONS.map((status) => `
                                <option value="${status}" ${client.status === status ? 'selected' : ''}>${titleCase(status)}</option>
                            `).join('')}
                        </select>
                    </label>
                    ${canAdminEdit ? renderLeadSelectField('Assigned rep', 'assignedRepId', assigneeOptions.map((user) => user.id), client.assignedRepId || '', true, assigneeOptions, { emptyLabel: 'Unassigned' }) : ''}
                    ${canAdminEdit ? `
                        <label class="form-field">
                            <span class="form-label">Subscription type</span>
                            <input class="crm-input" name="subscriptionType" value="${escapeHtml(client.subscriptionType || '')}" placeholder="Premium, Trial, Enterprise">
                        </label>
                    ` : ''}
                    ${(canAdminEdit || isSalesWorkspaceSession(state.session)) ? `
                        <label class="form-field">
                            <span class="form-label">Time zone override</span>
                            <select class="crm-select" name="timeZone">
                                <option value="">Auto detect (Unknown)</option>
                                ${CRM_TIME_ZONE_OPTIONS.map((timeZone) => `
                                    <option value="${escapeHtml(timeZone)}">${escapeHtml(timeZone)}</option>
                                `).join('')}
                            </select>
                        </label>
                    ` : ''}
                    <label class="form-field form-field-full">
                        <span class="form-label">Tags</span>
                        ${renderTagPicker({
                            name: 'tags',
                            selectedTags: client.tags || [],
                            editable: true
                        })}
                    </label>
                    <label class="form-field form-field-full">
                        <span class="form-label">Initial note</span>
                        <textarea class="crm-textarea" name="notes" placeholder="Capture context, next steps, or objections...">${escapeHtml(client.notes || '')}</textarea>
                    </label>
                </div>

                <div class="drawer-actions">
                    <button class="crm-button" type="submit"><i class="fa-solid fa-floppy-disk"></i> Save ${entityLabel}</button>
                    <button class="crm-button-ghost" type="button" data-action="close-drawer">Cancel</button>
                </div>
            </form>
        </div>
    `;
}


function renderModal() {
    if (!state.modal) {
        refs.modalLayer.classList.add('hidden');
        refs.modalLayer.classList.remove('crm-modal-layer-history');
        refs.modalLayer.innerHTML = '';
        return;
    }

    refs.modalLayer.classList.remove('hidden');
    refs.modalLayer.classList.toggle('crm-modal-layer-history', state.modal.type === 'lead-history');

    if (state.modal.type === 'import') {
        refs.modalLayer.innerHTML = getImportsPanelRenderer().renderImportModal();
        return;
    }

    if (state.modal.type === 'user-form') {
        refs.modalLayer.innerHTML = renderUserFormModal();
        return;
    }

    if (state.modal.type === 'create-user-form') {
        refs.modalLayer.innerHTML = renderCreateUserFormModal();
        return;
    }

    if (state.modal.type === 'create-duplicate') {
        refs.modalLayer.innerHTML = renderCreateDuplicateModal();
        return;
    }

    if (state.modal.type === 'duplicate-merge') {
        refs.modalLayer.innerHTML = renderDuplicateMergeModal();
        return;
    }

    if (state.modal.type === 'confirm-delete') {
        refs.modalLayer.innerHTML = `
            <div class="crm-modal">
                <div class="modal-head">
                    <div>
                        <span class="crm-kicker"><i class="fa-solid fa-triangle-exclamation"></i> Confirm delete</span>
                        <h2 class="modal-title">Delete this lead record?</h2>
                        <p class="panel-subtitle">This removes the lead from this workspace.</p>
                    </div>
                    <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="modal-actions" style="margin-top: 1.2rem;">
                    <button class="crm-button-danger" data-action="confirm-delete" data-client-id="${escapeHtml(state.modal.clientId)}">
                        <i class="fa-solid fa-trash"></i> Delete lead
                    </button>
                    <button class="crm-button-ghost" data-action="close-modal">Cancel</button>
                </div>
            </div>
        `;
        return;
    }

    if (state.modal.type === 'confirm-clear') {
        refs.modalLayer.innerHTML = `
            <div class="crm-modal">
                <div class="modal-head">
                    <div>
                        <span class="crm-kicker"><i class="fa-solid fa-skull-crossbones"></i> Danger</span>
                        <h2 class="modal-title">Clear all CRM data?</h2>
                        <p class="panel-subtitle">Type <span class="inline-code">CLEAR</span> to remove all leads, members, and import history from this workspace.</p>
                    </div>
                    <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
                </div>

                <form id="clear-data-form" style="margin-top: 1rem;">
                    <label class="form-field">
                        <span class="form-label">Confirmation text</span>
                        <input class="crm-input" name="confirmation" placeholder="Type CLEAR">
                    </label>
                    <div class="modal-actions" style="margin-top: 1rem;">
                        <button class="crm-button-danger" type="submit"><i class="fa-solid fa-trash"></i> Clear data</button>
                        <button class="crm-button-ghost" type="button" data-action="close-modal">Cancel</button>
                    </div>
                </form>
            </div>
        `;
        return;
    }

    if (state.modal.type === 'lead-history') {
        refs.modalLayer.innerHTML = renderLeadHistoryModal();
    }
}


function renderLeadHistoryModal() {
    const lead = getAccessibleClientById(state.modal?.clientId || state.detailClientId);

    if (!lead) {
        return `
            <div class="crm-modal crm-history-modal" role="dialog" aria-modal="true" aria-labelledby="crm-history-modal-title">
                <div class="crm-history-modal-head">
                    <div class="crm-history-modal-copy">
                        <span class="crm-kicker">Lead history</span>
                        <h2 id="crm-history-modal-title" class="modal-title">History unavailable</h2>
                        <p class="panel-subtitle">This record is no longer available in the current workspace view.</p>
                    </div>
                    <button class="crm-button-ghost" data-action="close-modal" aria-label="Close lead history">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>
        `;
    }

    const entityLabel = lead.lifecycleType === 'member' ? 'Member' : 'Lead';
    const detailName = lead.fullName || `Unnamed ${entityLabel.toLowerCase()}`;
    const leadHistoryEntries = getLeadHistoryEntries(lead);
    const latestEntry = leadHistoryEntries[0];

    return `
        <div class="crm-modal crm-history-modal" role="dialog" aria-modal="true" aria-labelledby="crm-history-modal-title">
            <div class="crm-history-modal-head">
                <div class="crm-history-modal-copy">
                    <span class="crm-kicker">${escapeHtml(entityLabel)} history</span>
                    <h2 id="crm-history-modal-title" class="modal-title">${escapeHtml(detailName)}</h2>
                    <div class="crm-history-modal-meta">
                        <span class="summary-chip"><i class="fa-solid fa-clock-rotate-left"></i> ${leadHistoryEntries.length.toLocaleString()} updates</span>
                        <span class="summary-chip"><i class="fa-solid fa-user-check"></i> ${escapeHtml(lead.assignedTo || 'Unassigned')}</span>
                        <span class="summary-chip"><i class="fa-solid fa-bolt"></i> ${escapeHtml(titleCase(lead.status || 'new'))}</span>
                        <span class="summary-chip"><i class="fa-solid fa-calendar-days"></i> ${escapeHtml(latestEntry ? `Latest ${formatDateTime(latestEntry.changedAt || latestEntry.createdAt)}` : 'No history yet')}</span>
                    </div>
                </div>
                <button class="crm-button-ghost" data-action="close-modal" aria-label="Close lead history">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div class="crm-history-modal-body">
                <div class="crm-history-modal-scroll">
                    ${renderLeadHistoryEntries(leadHistoryEntries)}
                </div>
            </div>
        </div>
    `;
}


function renderCreateDuplicateModal() {
    const duplicateLead = state.modal?.duplicateLead;
    const incomingPayload = state.modal?.incomingPayload;

    if (!duplicateLead || !incomingPayload) {
        return '';
    }

    return `
        <div class="crm-modal">
            <div class="modal-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-clone"></i> Duplicate detected</span>
                    <h2 class="modal-title">A lead with the same phone or email already exists.</h2>
                    <p class="panel-subtitle">Choose whether to open the existing lead, merge field by field, or cancel the create flow.</p>
                </div>
                <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <div class="overview-grid" style="margin-top: 1rem;">
                <section class="crm-card">
                    <h3 class="section-title">Existing lead</h3>
                    <ul class="mini-list">
                        <li><span class="mini-list-title">Name</span><span class="mini-list-meta">${escapeHtml(duplicateLead.fullName || 'Unnamed lead')}</span></li>
                        <li><span class="mini-list-title">Email</span><span class="mini-list-meta">${renderEmailLink(duplicateLead.email, {
                            clientId: duplicateLead.id,
                            recipientName: duplicateLead.fullName || duplicateLead.firstName || duplicateLead.lastName || ''
                        })}</span></li>
                        <li><span class="mini-list-title">Phone</span><span class="mini-list-meta">${renderPhoneLink(duplicateLead.phone)}</span></li>
                        <li><span class="mini-list-title">Assigned rep</span><span class="mini-list-meta">${escapeHtml(duplicateLead.assignedTo || 'Unassigned')}</span></li>
                    </ul>
                </section>
                <section class="crm-card">
                    <h3 class="section-title">Incoming lead</h3>
                    <ul class="mini-list">
                        <li><span class="mini-list-title">Name</span><span class="mini-list-meta">${escapeHtml(`${incomingPayload.firstName || ''} ${incomingPayload.lastName || ''}`.trim() || 'Unnamed lead')}</span></li>
                        <li><span class="mini-list-title">Email</span><span class="mini-list-meta">${renderEmailLink(incomingPayload.email, {
                            recipientName: incomingPayload.fullName || incomingPayload.firstName || incomingPayload.lastName || ''
                        })}</span></li>
                        <li><span class="mini-list-title">Phone</span><span class="mini-list-meta">${renderPhoneLink(incomingPayload.phone)}</span></li>
                        <li><span class="mini-list-title">Status</span><span class="mini-list-meta">${escapeHtml(titleCase(incomingPayload.status || 'new'))}</span></li>
                    </ul>
                </section>
            </div>

            <div class="modal-actions" style="margin-top: 1.2rem;">
                <button class="crm-button-secondary" data-action="open-duplicate-existing"><i class="fa-solid fa-arrow-up-right-from-square"></i> Open existing lead</button>
                <button class="crm-button" data-action="show-duplicate-merge"><i class="fa-solid fa-code-merge"></i> Merge into existing</button>
                <button class="crm-button-ghost" data-action="close-modal">Cancel</button>
            </div>
        </div>
    `;
}


function renderDuplicateMergeModal() {
    const duplicateLead = state.modal?.duplicateLead;
    const incomingPayload = state.modal?.incomingPayload;
    const fields = duplicateLead && incomingPayload ? getMergeComparisonFields(duplicateLead, incomingPayload) : [];

    if (!duplicateLead || !incomingPayload) {
        return '';
    }

    return `
        <div class="crm-modal">
            <div class="modal-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-code-merge"></i> Resolve merge</span>
                    <h2 class="modal-title">Choose the winning value for each conflicting field.</h2>
                    <p class="panel-subtitle">Nothing is guessed globally. Each field is resolved independently before the existing lead is updated.</p>
                </div>
                <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <form id="duplicate-merge-form" style="margin-top: 1rem;">
                <input type="hidden" name="existingLeadId" value="${escapeHtml(duplicateLead.id)}">
                ${fields.length ? `
                    <div class="history-list">
                        ${fields.map((field) => `
                            <article class="history-card">
                                <div class="history-head">
                                    <div>
                                        <div class="history-title">${escapeHtml(field.label)}</div>
                                    </div>
                                </div>
                                <div class="merge-resolution-grid">
                                    ${field.choices.map((choice) => `
                                        <label class="merge-choice-card">
                                            <input type="radio" name="resolve-${field.key}" value="${choice}" ${choice === 'existing' ? 'checked' : ''}>
                                            <strong>${escapeHtml(choice === 'combine' ? 'Combine' : titleCase(choice))}</strong>
                                            <div class="panel-subtitle">${escapeHtml(getMergeChoicePreview(field, choice))}</div>
                                        </label>
                                    `).join('')}
                                </div>
                            </article>
                        `).join('')}
                    </div>
                ` : '<div class="panel-subtitle">No conflicting fields were found. You can merge directly.</div>'}
                <div class="modal-actions" style="margin-top: 1rem;">
                    <button class="crm-button" type="submit"><i class="fa-solid fa-code-merge"></i> Merge lead</button>
                    <button class="crm-button-ghost" type="button" data-action="close-modal">Cancel</button>
                </div>
            </form>
        </div>
    `;
}


function renderCreateUserFormModal() {
    return `
        <div class="crm-modal">
            <div class="modal-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-user-plus"></i> CRM account</span>
                    <h2 class="modal-title">Add employee</h2>
                    <p class="panel-subtitle">Create a Supabase Auth account and CRM profile for a new teammate.</p>
                </div>
                <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <form id="create-user-form" style="margin-top: 1rem;">
                <div class="form-grid">
                    <label class="form-field">
                        <span class="form-label">Name</span>
                        <input class="crm-input" name="name" placeholder="Bill Carter" required>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Email</span>
                        <input class="crm-input" name="email" type="email" placeholder="employee@example.com" required>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Temporary password</span>
                        <input class="crm-input" name="password" type="password" minlength="6" autocomplete="new-password" required>
                        <span class="panel-subtitle">They can change this after signing in.</span>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Role</span>
                        <select class="crm-select" name="role">
                            <option value="sales">Sales rep</option>
                            <option value="senior">Senior rep</option>
                            <option value="support">Support</option>
                        </select>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Status</span>
                        <select class="crm-select" name="isActive">
                            <option value="true">Active</option>
                            <option value="false">Inactive</option>
                        </select>
                    </label>
                </div>

                <div class="modal-actions" style="margin-top: 1rem;">
                    <button class="crm-button" type="submit"><i class="fa-solid fa-user-plus"></i> Create employee</button>
                    <button class="crm-button-ghost" type="button" data-action="close-modal">Cancel</button>
                </div>
            </form>
        </div>
    `;
}


function renderUserFormModal() {
    const user = state.modal?.userId ? authService.getUserById(state.modal.userId) : null;

    if (!user) {
        return `
            <div class="crm-modal">
                <div class="modal-head">
                    <div>
                        <span class="crm-kicker"><i class="fa-solid fa-user-shield"></i> CRM account</span>
                        <h2 class="modal-title">Account required</h2>
                        <p class="panel-subtitle">Create the user account first, then return here to edit their CRM profile.</p>
                    </div>
                    <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="modal-actions" style="margin-top: 1rem;">
                    <button class="crm-button-ghost" type="button" data-action="close-modal">Close</button>
                </div>
            </div>
        `;
    }

    return `
        <div class="crm-modal">
            <div class="modal-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-user-shield"></i> CRM account</span>
                    <h2 class="modal-title">Edit CRM account</h2>
                    <p class="panel-subtitle">Update the CRM profile for this teammate. Email and password changes should be managed from account administration.</p>
                </div>
                <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <form id="user-form" style="margin-top: 1rem;">
                <input type="hidden" name="id" value="${escapeHtml(user?.id || '')}">
                <div class="form-grid">
                    <label class="form-field">
                        <span class="form-label">Name</span>
                        <input class="crm-input" name="name" value="${escapeHtml(user?.name || '')}" placeholder="Bill Carter">
                    </label>
                    <label class="form-field">
                        <span class="form-label">Email</span>
                        <input class="crm-input" name="email" type="email" value="${escapeHtml(user?.email || '')}" readonly>
                        <span class="panel-subtitle">Managed in account administration.</span>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Role</span>
                        <select class="crm-select" name="role">
                            <option value="sales" ${user?.role === 'sales' ? 'selected' : ''}>Sales rep</option>
                            <option value="senior" ${user?.role === 'senior' ? 'selected' : ''}>Senior rep</option>
                            <option value="support" ${user?.role === 'support' ? 'selected' : ''}>Support</option>
                        </select>
                    </label>
                    <label class="form-field">
                        <span class="form-label">Status</span>
                        <select class="crm-select" name="isActive">
                            <option value="true" ${user?.isActive !== false ? 'selected' : ''}>Active</option>
                            <option value="false" ${user?.isActive === false ? 'selected' : ''}>Inactive</option>
                        </select>
                    </label>
                </div>

                <div class="modal-actions" style="margin-top: 1rem;">
                    <button class="crm-button" type="submit"><i class="fa-solid fa-floppy-disk"></i> Save account</button>
                    <button class="crm-button-ghost" type="button" data-action="close-modal">Cancel</button>
                </div>
            </form>
        </div>
    `;
}


    return {
        renderSidebar,
        renderTopbar,
        renderLookupPreviewDrawer,
        renderDrawer,
        renderModal,
        renderLeadHistoryModal,
        renderCreateDuplicateModal,
        renderDuplicateMergeModal,
        renderCreateUserFormModal,
        renderUserFormModal
    };
}
