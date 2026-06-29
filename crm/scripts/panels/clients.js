import {
    CRM_STATUS_OPTIONS
} from '../services/crm-data-service.js';

export function createClientsPanel(deps) {
    const {
        state,
        PERMISSIONS,
        hasPermission,
        escapeHtml,
        truncate,
        titleCase,
        normalizeWhitespace,
        formatDateTime,
        WORKSPACE_PAGE_SIZES,
        MULTI_FILTER_CONFIG,
        LEAD_COLUMNS,
        LEAD_COLUMN_LOOKUP,
        LEAD_COLUMN_KEYS,
        DEFAULT_LEAD_COLUMNS,
        NAME_COLUMN_KEYS,
        getWorkspaceResult,
        supportsServerWorkspacePaging,
        isAssignedLeadsView,
        getVisibleClients,
        getPaginatedClients,
        getActiveFilterCount,
        getVisibleSavedFilters,
        getAvailableTags,
        canManageSavedFilter,
        getSalesUsers,
        getSortLabel,
        getSortIcon,
        renderLoadingState,
        renderEmailLink,
        renderPhoneLink,
        buildClientMetaLine,
        getTagHue
    } = deps;

function renderClientsPanel(scope = 'leads') {
    const workspace = getWorkspaceResult(scope);
    const usingServerPaging = supportsServerWorkspacePaging();
    const loadingLabel = scope === 'members'
        ? 'members'
        : (isAssignedLeadsView() ? 'assigned leads' : (hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS) ? 'unassigned leads' : 'leads'));

    if (state.isLoading || (usingServerPaging && workspace.isLoading && !workspace.loaded)) {
        return renderLoadingState(`Loading ${loadingLabel}...`);
    }

    const visibleClients = usingServerPaging ? workspace.rows : getVisibleClients(scope);
    const paginatedClients = usingServerPaging ? workspace.rows : getPaginatedClients(visibleClients);
    const totalVisibleCount = usingServerPaging ? workspace.totalCount : visibleClients.length;
    const totalPages = Math.max(1, Math.ceil(totalVisibleCount / state.pageSize));
    const pageStart = totalVisibleCount && paginatedClients.length ? ((state.page - 1) * state.pageSize) + 1 : 0;
    const pageEnd = totalVisibleCount && paginatedClients.length ? Math.min((state.page - 1) * state.pageSize + paginatedClients.length, totalVisibleCount) : 0;
    const activeFilterCount = getActiveFilterCount();
    const savedFilters = getVisibleSavedFilters();
    const activeSavedFilter = state.savedFilters.find((filter) => filter.id === state.activeSavedFilterId) || null;
    const canBulkAssign = scope === 'leads'
        && hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)
        && !isAssignedLeadsView();
    const selectableClients = canBulkAssign ? getUnassignedLeadRows(paginatedClients) : paginatedClients;
    const selectedLeadIds = new Set(state.selectedLeadIds);
    const allPageSelected = canBulkAssign
        && Boolean(selectableClients.length)
        && selectableClients.every((client) => selectedLeadIds.has(client.id));
    const selectedCount = state.selectedLeadIds.length;

    return renderLeadHistoryPanel({
        scope,
        paginatedClients,
        totalVisibleCount,
        totalPages,
        pageStart,
        pageEnd,
        activeFilterCount,
        savedFilters,
        activeSavedFilter,
        canBulkAssign,
        selectedLeadIds,
        allPageSelected,
        selectedCount
    });
}


function renderLeadHistoryPanel({
    scope = 'leads',
    paginatedClients,
    totalVisibleCount,
    totalPages,
    pageStart,
    pageEnd,
    activeFilterCount,
    savedFilters,
    activeSavedFilter,
    canBulkAssign,
    selectedLeadIds,
    allPageSelected,
    selectedCount
}) {
    const isMembers = scope === 'members';
    const isAssignedLeadsPage = scope === 'leads' && isAssignedLeadsView();
    const workspaceLabel = isMembers
        ? 'Members'
        : (isAssignedLeadsPage ? 'Already Assigned Leads' : (hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS) ? 'Unassigned Leads' : 'Leads'));
    const workspaceLabelLower = workspaceLabel.toLowerCase();
    const singularLabel = isMembers ? 'member' : 'lead';
    const assignmentViewAction = renderLeadAssignmentViewAction(scope);
    const emptyCreateAction = renderWorkspaceCreateAction(scope, 'empty');
    const tableDescription = isAssignedLeadsPage
        ? 'Reference view for leads that already belong to a rep. Open any record from here when you need to review ownership.'
        : (hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)
            ? 'Only unassigned leads stay in this queue so assignment stays clean and intentional.'
            : '');
    const railOpen = state.filterRailOpen;
    const savedViewLabel = activeSavedFilter ? truncate(activeSavedFilter.name, 26) : `All ${workspaceLabel}`;

    return `
        <div class="lead-workspace ${railOpen ? 'rail-open' : 'rail-collapsed'}">
            <header class="lead-workspace-toolbar">
                <div class="lead-toolbar-left">
                    <button
                        class="lead-toolbar-icon-btn lead-toolbar-rail-toggle ${railOpen ? 'active' : ''}"
                        data-action="toggle-filter-rail"
                        aria-pressed="${railOpen ? 'true' : 'false'}"
                        aria-label="${railOpen ? 'Hide filter panel' : 'Show filter panel'}"
                        title="${railOpen ? 'Hide filters' : 'Show filters'}"
                    >
                        <i class="fa-solid fa-sliders"></i>
                    </button>

                    <div class="lead-views-menu-shell ${state.savedViewsMenuOpen ? 'open' : ''}">
                        <button
                            class="lead-views-trigger"
                            data-action="toggle-saved-views-menu"
                            aria-haspopup="true"
                            aria-expanded="${state.savedViewsMenuOpen ? 'true' : 'false'}"
                        >
                            ${activeSavedFilter ? '<i class="fa-solid fa-bookmark lead-views-trigger-icon"></i>' : ''}
                            <span class="lead-views-trigger-label">${escapeHtml(savedViewLabel)}</span>
                            <i class="fa-solid fa-chevron-down lead-views-trigger-caret"></i>
                        </button>
                        ${state.savedViewsMenuOpen ? renderSavedViewsMenu(savedFilters, activeSavedFilter, scope, workspaceLabel) : ''}
                    </div>

                    <div class="lead-scope-switch" role="tablist" aria-label="CRM workspace">
                        <button
                            class="lead-scope-btn ${isMembers ? '' : 'active'}"
                            data-action="set-view"
                            data-view="clients"
                            aria-pressed="${isMembers ? 'false' : 'true'}"
                        >Leads</button>
                        <button
                            class="lead-scope-btn ${isMembers ? 'active' : ''}"
                            data-action="set-view"
                            data-view="members"
                            aria-pressed="${isMembers ? 'true' : 'false'}"
                        >Members</button>
                    </div>

                    <div class="lead-toolbar-meta">
                        <span class="lead-toolbar-total"><strong>${totalVisibleCount.toLocaleString()}</strong> ${escapeHtml(workspaceLabelLower)}</span>
                        <span class="lead-toolbar-dot" aria-hidden="true">·</span>
                        <span class="lead-toolbar-sort">Sort: ${escapeHtml(getSortLabel())}</span>
                        ${activeFilterCount ? `<span class="lead-toolbar-dot" aria-hidden="true">·</span><span class="lead-toolbar-filtercount">${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'}</span>` : ''}
                    </div>
                </div>

                <div class="lead-toolbar-right">
                    <label class="lead-toolbar-pagesize">
                        <select id="page-size" class="lead-history-select lead-history-page-size-select" aria-label="Records per page">
                            ${WORKSPACE_PAGE_SIZES.map((size) => `
                                <option value="${size}" ${state.pageSize === size ? 'selected' : ''}>${size} / page</option>
                            `).join('')}
                        </select>
                    </label>

                    <div class="lead-toolbar-pager">
                        <button class="lead-toolbar-icon-btn" data-action="prev-page" ${state.page === 1 ? 'disabled' : ''} aria-label="Previous page">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <span class="lead-toolbar-pager-copy">${pageStart ? `${pageStart.toLocaleString()}-${pageEnd.toLocaleString()}` : '0'} of ${totalVisibleCount.toLocaleString()}</span>
                        <button class="lead-toolbar-icon-btn" data-action="next-page" ${state.page >= totalPages ? 'disabled' : ''} aria-label="Next page">
                            <i class="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>

                    ${renderLeadColumnsMenu()}
                    ${renderWorkspaceCreateAction(scope, 'toolbar')}
                    ${renderLeadActionsMenu({ scope, canBulkAssign, selectedCount, paginatedClients })}
                </div>
            </header>

            <div class="lead-workspace-body">
                ${railOpen ? renderLeadFilterRail({
                    scope,
                    workspaceLabel,
                    workspaceLabelLower,
                    savedFilters,
                    activeSavedFilter,
                    activeFilterCount
                }) : ''}

                <section class="lead-workspace-main">
                    ${(assignmentViewAction || tableDescription) ? `
                        <div class="lead-workspace-subbar">
                            ${assignmentViewAction}
                            ${tableDescription ? `<p class="lead-workspace-desc">${escapeHtml(tableDescription)}</p>` : ''}
                        </div>
                    ` : ''}

                    ${canBulkAssign && selectedCount ? `
                        <div class="lead-history-bulk-bar">
                            <span class="lead-history-meta-chip"><i class="fa-solid fa-check-double"></i> ${selectedCount} selected</span>
                            <button class="lead-history-mini-btn" data-action="select-visible-leads" ${paginatedClients.length ? '' : 'disabled'}>
                                <i class="fa-solid fa-layer-group"></i> Select visible
                            </button>
                            <button class="lead-history-mini-btn" data-action="clear-lead-selection">
                                <i class="fa-solid fa-xmark"></i> Clear selection
                            </button>
                            <span class="lead-history-bulk-hint">Use <strong>Actions</strong> to transfer selected ${workspaceLabelLower}.</span>
                        </div>
                    ` : ''}

                    ${paginatedClients.length ? `
                        ${renderLeadHistoryTableSection({
                            clients: paginatedClients,
                            singularLabel,
                            count: totalVisibleCount,
                            canBulkAssign,
                            selectedLeadIds,
                            allPageSelected,
                            emptyMessage: `No ${workspaceLabelLower} found for this filter.`,
                            withTopSpacing: false,
                            showHeader: false
                        })}

                        <div class="lead-history-pagination">
                            <div class="lead-history-pagination-copy">
                                Showing ${pageStart ? `${pageStart.toLocaleString()}-${pageEnd.toLocaleString()}` : '0'} of ${totalVisibleCount.toLocaleString()} ${escapeHtml(workspaceLabelLower)}.
                            </div>
                            <div class="row-actions">
                                <button class="crm-button-ghost" data-action="prev-page" ${state.page === 1 ? 'disabled' : ''}>
                                    <i class="fa-solid fa-arrow-left"></i> Previous
                                </button>
                                <span class="lead-history-meta-chip">Page ${state.page} of ${totalPages}</span>
                                <button class="crm-button-ghost" data-action="next-page" ${state.page >= totalPages ? 'disabled' : ''}>
                                    Next <i class="fa-solid fa-arrow-right"></i>
                                </button>
                            </div>
                        </div>
                    ` : `
                        <div class="lead-history-state">
                            <i class="fa-solid fa-satellite-dish"></i>
                            <div>No ${escapeHtml(workspaceLabelLower)} found for this filter.</div>
                            <div class="auth-actions" style="justify-content: center; margin-top: 1rem;">
                                <button class="crm-button-ghost" data-action="clear-client-filters"><i class="fa-solid fa-rotate-left"></i> Clear all filters</button>
                                ${emptyCreateAction}
                            </div>
                        </div>
                    `}
                </section>
            </div>
        </div>
    `;
}


function renderLeadFilterRail({ scope, workspaceLabel, savedFilters, activeSavedFilter, activeFilterCount }) {
    const statusOptions = CRM_STATUS_OPTIONS;
    const availableTags = getAvailableTags();
    const fieldQuery = normalizeWhitespace(state.fieldSearch).toLowerCase();
    const matchedFields = MULTI_FILTER_CONFIG.filter((config) => !fieldQuery || config.label.toLowerCase().includes(fieldQuery));
    const fieldsOpen = state.fieldsSectionOpen;

    return `
        <aside class="lead-filter-rail">
            <div class="lead-filter-rail-head">
                <span class="lead-filter-rail-title">Filter ${escapeHtml(workspaceLabel)} by</span>
                ${activeFilterCount ? `
                    <button class="lead-filter-rail-clear" data-action="clear-client-filters">Clear (${activeFilterCount})</button>
                ` : ''}
            </div>

            <div class="lead-filter-rail-search">
                <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <input
                    id="lead-field-search"
                    type="search"
                    class="lead-filter-rail-search-input"
                    placeholder="Search filters..."
                    value="${escapeHtml(state.fieldSearch)}"
                    autocomplete="off"
                    spellcheck="false"
                    aria-label="Search filter fields"
                >
            </div>

            <div class="lead-filter-rail-scroll">
                <section class="lead-filter-section">
                    <div class="lead-filter-section-title">Quick Filters</div>
                    <label class="lead-filter-field">
                        <span class="lead-filter-field-label">Status</span>
                        <select id="status-filter" class="crm-select lead-filter-field-select">
                            <option value="all">All statuses</option>
                            ${statusOptions.map((status) => `
                                <option value="${status}" ${state.filters.status === status ? 'selected' : ''}>${escapeHtml(titleCase(status))}</option>
                            `).join('')}
                        </select>
                    </label>
                    <label class="lead-filter-field">
                        <span class="lead-filter-field-label">Tag</span>
                        <select id="tag-filter" class="crm-select lead-filter-field-select">
                            <option value="all">All tags</option>
                            ${availableTags.map((tag) => `
                                <option value="${escapeHtml(tag)}" ${state.filters.tag === tag ? 'selected' : ''}>${escapeHtml(tag)}</option>
                            `).join('')}
                        </select>
                    </label>
                </section>

                <section class="lead-filter-section">
                    <button
                        type="button"
                        class="lead-filter-section-toggle"
                        data-action="toggle-fields-section"
                        aria-expanded="${fieldsOpen ? 'true' : 'false'}"
                    >
                        <span>Filter By Fields</span>
                        <i class="fa-solid fa-chevron-down lead-filter-section-caret ${fieldsOpen ? 'open' : ''}"></i>
                    </button>
                    ${fieldsOpen ? `
                        <div class="lead-field-list">
                            ${matchedFields.length
                                ? matchedFields.map((config) => renderFilterFieldRow(config)).join('')
                                : '<p class="lead-field-empty">No fields match your search.</p>'}
                        </div>
                    ` : ''}
                </section>

                <section class="lead-filter-section lead-filter-section-saved">
                    ${renderSavedViewsAccordionSection(savedFilters, activeSavedFilter, scope)}
                </section>
            </div>
        </aside>
    `;
}


function renderFilterFieldRow(config) {
    const active = isFilterFieldActive(config.key);
    const count = state.filters.multi[config.key]?.length || 0;

    return `
        <div class="lead-field-row ${active ? 'active' : ''}">
            <label class="lead-field-check">
                <input
                    type="checkbox"
                    class="crm-checkbox"
                    data-field-toggle="${config.key}"
                    ${active ? 'checked' : ''}
                    aria-label="${escapeHtml(config.label)} filter"
                >
                <span class="lead-field-name">${escapeHtml(config.label)}</span>
                ${count ? `<span class="lead-field-count">${count}</span>` : ''}
            </label>
            ${active ? `<div class="lead-field-control">${renderFilterFieldControl(config)}</div>` : ''}
        </div>
    `;
}


function renderFilterFieldControl(config) {
    const values = state.filters.multi[config.key] || [];

    if (config.control === 'select') {
        return `
            <select class="crm-select lead-field-control-select" data-filter-select-group="${config.key}" aria-label="${escapeHtml(config.label)} value">
                <option value="">All ${escapeHtml(config.label.toLowerCase())}s</option>
                ${(config.options || []).map((option) => `
                    <option value="${escapeHtml(option)}" ${values[0] === option ? 'selected' : ''}>${escapeHtml(option)}</option>
                `).join('')}
            </select>
        `;
    }

    return `
        <div class="multi-filter-shell lead-field-control-tokens">
            ${values.map((value) => `
                <span class="filter-token">
                    <span>${escapeHtml(value)}</span>
                    <button type="button" class="filter-token-remove" data-action="remove-filter-token" data-group="${config.key}" data-value="${escapeHtml(value)}" aria-label="Remove ${escapeHtml(value)}">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </span>
            `).join('')}
            <input class="filter-token-input" data-filter-group="${config.key}" placeholder="${escapeHtml(config.placeholder || '')}" aria-label="${escapeHtml(config.label)} values">
        </div>
    `;
}


function isFilterFieldActive(key) {
    return state.activeFilterFields.includes(key) || (state.filters.multi[key]?.length > 0);
}


function renderSavedViewsMenu(savedFilters, activeSavedFilter, scope, workspaceLabel) {
    const sharedViews = savedFilters.filter((filter) => filter.visibility === 'shared');
    const privateViews = savedFilters.filter((filter) => filter.visibility !== 'shared');

    const renderViewRow = (filter) => `
        <div class="lead-views-item-row ${state.activeSavedFilterId === filter.id ? 'active' : ''}">
            <button class="lead-views-item" data-action="load-saved-filter" data-filter-id="${filter.id}">
                <span class="lead-views-item-name">${escapeHtml(filter.name)}</span>
                <span class="lead-views-item-meta">${escapeHtml(filter.createdByName || 'CRM user')}</span>
            </button>
            ${canManageSavedFilter(filter) ? `
                <button class="lead-views-item-action" data-action="edit-saved-filter" data-filter-id="${filter.id}" aria-label="Edit ${escapeHtml(filter.name)}" title="Edit view"><i class="fa-solid fa-pen"></i></button>
                <button class="lead-views-item-action danger" data-action="delete-saved-filter" data-filter-id="${filter.id}" aria-label="Delete ${escapeHtml(filter.name)}" title="Delete view"><i class="fa-solid fa-trash"></i></button>
            ` : ''}
        </div>
    `;

    return `
        <div class="lead-views-menu" role="menu">
            <div class="lead-views-menu-head">
                <span class="lead-views-menu-title">Views</span>
                <button class="lead-views-new" data-action="new-custom-view"><i class="fa-solid fa-plus"></i> New Custom View</button>
            </div>
            <div class="lead-views-menu-scroll">
                <button class="lead-views-item lead-views-item-all ${!state.activeSavedFilterId ? 'active' : ''}" data-action="clear-client-filters">
                    <span class="lead-views-item-name">All ${escapeHtml(workspaceLabel)}</span>
                    <span class="lead-views-item-meta">No saved filters applied</span>
                </button>
                ${savedFilters.length ? '' : '<p class="lead-views-empty">No saved views yet. Set filters in the panel, then choose “New Custom View”.</p>'}
                ${privateViews.length ? `
                    <div class="lead-views-group">
                        <div class="lead-views-group-label">Private Views</div>
                        ${privateViews.map(renderViewRow).join('')}
                    </div>
                ` : ''}
                ${sharedViews.length ? `
                    <div class="lead-views-group">
                        <div class="lead-views-group-label">Shared Views</div>
                        ${sharedViews.map(renderViewRow).join('')}
                    </div>
                ` : ''}
            </div>
        </div>
    `;
}


function renderLeadActionsMenu({ scope, canBulkAssign, selectedCount, paginatedClients }) {
    const canExport = hasPermission(state.session, PERMISSIONS.EXPORT_LEADS);

    if (!canBulkAssign && !canExport) {
        return '';
    }

    const isOpen = state.actionsMenuOpen;
    const noSelection = !selectedCount;
    const scopeWord = scope === 'members' ? 'members' : 'leads';

    return `
        <div class="lead-actions-menu-shell ${isOpen ? 'open' : ''}">
            <button
                class="lead-actions-trigger"
                data-action="toggle-actions-menu"
                aria-haspopup="true"
                aria-expanded="${isOpen ? 'true' : 'false'}"
            >
                <span>Actions</span>
                ${selectedCount ? `<span class="lead-actions-count">${selectedCount}</span>` : ''}
                <i class="fa-solid fa-chevron-down"></i>
            </button>
            ${isOpen ? `
                <div class="lead-actions-menu" role="menu">
                    ${canBulkAssign ? `
                        <div class="lead-actions-group">
                            <div class="lead-actions-group-label">Mass transfer${selectedCount ? ` · ${selectedCount} selected` : ''}</div>
                            ${noSelection ? '<p class="lead-actions-hint">Select leads in the table to enable transfer.</p>' : ''}
                            <div class="lead-actions-assign-row">
                                <select id="bulk-assignee" class="lead-history-select lead-history-bulk-select" ${noSelection ? 'disabled' : ''}>
                                    <option value="">Choose sales rep</option>
                                    ${getSalesUsers().map((user) => `
                                        <option value="${escapeHtml(user.id)}" ${state.bulkAssignRepId === user.id ? 'selected' : ''}>${escapeHtml(user.name)}</option>
                                    `).join('')}
                                </select>
                                <button class="lead-history-mini-btn primary" data-action="bulk-assign-selected" ${selectedCount && state.bulkAssignRepId ? '' : 'disabled'}>
                                    <i class="fa-solid fa-user-check"></i> Assign
                                </button>
                            </div>
                            <button class="lead-actions-item" data-action="bulk-unassign-selected" ${noSelection ? 'disabled' : ''}>
                                <i class="fa-solid fa-user-slash"></i> Unassign selected
                            </button>
                            <button class="lead-actions-item" data-action="select-visible-leads" ${paginatedClients.length ? '' : 'disabled'}>
                                <i class="fa-solid fa-layer-group"></i> Select visible
                            </button>
                            ${selectedCount ? '<button class="lead-actions-item" data-action="clear-lead-selection"><i class="fa-solid fa-xmark"></i> Clear selection</button>' : ''}
                        </div>
                    ` : ''}
                    ${canExport ? `
                        <div class="lead-actions-group">
                            <button class="lead-actions-item" data-action="export-clients">
                                <i class="fa-solid fa-file-export"></i> Export ${scopeWord} (CSV)
                            </button>
                        </div>
                    ` : ''}
                </div>
            ` : ''}
        </div>
    `;
}


function renderLeadColumnsMenu() {
    const isOpen = state.columnsMenuOpen;
    const visible = new Set(getVisibleLeadColumns());

    return `
        <div class="lead-columns-menu-shell ${isOpen ? 'open' : ''}">
            <button
                class="lead-toolbar-icon-btn ${isOpen ? 'active' : ''}"
                data-action="toggle-columns-menu"
                aria-haspopup="true"
                aria-expanded="${isOpen ? 'true' : 'false'}"
                aria-label="Choose columns"
                title="Columns"
            >
                <i class="fa-solid fa-table-columns"></i>
            </button>
            ${isOpen ? `
                <div class="lead-columns-menu" role="menu">
                    <div class="lead-columns-menu-head">
                        <span class="lead-columns-menu-title">Columns</span>
                        <button class="lead-columns-reset" data-action="reset-columns">Reset</button>
                    </div>
                    <div class="lead-columns-menu-list">
                        ${LEAD_COLUMNS.map((column) => `
                            <label class="lead-columns-item">
                                <input type="checkbox" class="crm-checkbox" data-column-toggle="${column.key}" ${visible.has(column.key) ? 'checked' : ''}>
                                <span>${escapeHtml(column.label)}</span>
                            </label>
                        `).join('')}
                    </div>
                </div>
            ` : ''}
        </div>
    `;
}


function getUnassignedLeadRows(clients = []) {
    return (clients || []).filter((client) => !normalizeWhitespace(client?.assignedRepId));
}


function renderLeadAssignmentViewAction(scope = 'leads') {
    if (scope !== 'leads' || !hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
        return '';
    }

    if (isAssignedLeadsView()) {
        return `
            <button class="lead-history-clear-btn" data-action="set-view" data-view="clients">
                <i class="fa-solid fa-arrow-left"></i> Back to Unassigned Leads
            </button>
        `;
    }

    return `
        <button class="lead-history-clear-btn" data-action="set-view" data-view="assigned-leads">
            <i class="fa-solid fa-user-check"></i> Already Assigned Leads
        </button>
    `;
}


function renderLeadHistoryTableSection({
    clients = [],
    singularLabel = 'lead',
    count = 0,
    canBulkAssign = false,
    selectedLeadIds = new Set(),
    allPageSelected = false,
    emptyMessage = '',
    withTopSpacing = true,
    showHeader = true,
    title = '',
    description = ''
}) {
    return `
        <div class="lead-history-table-section" style="${withTopSpacing ? 'margin-top: 1.35rem;' : ''}">
            ${showHeader ? `
                <div class="lead-history-section-head" style="margin-bottom: 0.85rem;">
                    <div>
                        <span class="lead-history-section-title">${escapeHtml(title)}</span>
                        ${description ? `<p class="lead-history-section-copy">${escapeHtml(description)}</p>` : ''}
                    </div>
                    <span class="lead-history-count-badge">${Number(count || 0).toLocaleString()}</span>
                </div>
            ` : ''}

            ${clients.length ? `
                <div class="lead-history-table-scroll">
                    <table class="crm-table lead-history-table">
                        <thead>
                            <tr>
                                ${renderTableHeaders({ canBulkAssign, allPageSelected })}
                            </tr>
                        </thead>
                        <tbody>
                            ${renderLeadHistoryTableRows({
                                clients,
                                singularLabel,
                                canBulkAssign,
                                selectedLeadIds
                            })}
                        </tbody>
                    </table>
                </div>
            ` : `
                <div class="crm-admin-empty compact">
                    <div>${escapeHtml(emptyMessage || `No ${singularLabel}s found.`)}</div>
                </div>
            `}
        </div>
    `;
}


function getVisibleLeadColumns() {
    const selected = new Set((state.visibleColumns || []).filter((key) => LEAD_COLUMN_LOOKUP[key]));
    const ordered = LEAD_COLUMN_KEYS.filter((key) => selected.has(key));
    return ordered.length ? ordered : [...DEFAULT_LEAD_COLUMNS];
}


function renderLeadHistoryTableRows({
    clients = [],
    singularLabel = 'lead',
    canBulkAssign = false,
    selectedLeadIds = new Set()
}) {
    const columns = getVisibleLeadColumns();
    const primaryNameKey = columns.find((key) => NAME_COLUMN_KEYS.includes(key)) || null;

    return clients.map((client) => `
        <tr>
            ${canBulkAssign ? `
                <td class="selection-cell">
                    <input
                        type="checkbox"
                        class="crm-checkbox"
                        data-action="toggle-select-lead"
                        data-client-id="${client.id}"
                        ${selectedLeadIds.has(client.id) ? 'checked' : ''}
                    >
                </td>
            ` : ''}
            ${columns.map((key) => renderLeadCell(key, client, { singularLabel, showSubmeta: key === primaryNameKey })).join('')}
        </tr>
    `).join('');
}


function renderLeadNameCell(client, label, showSubmeta) {
    return `
        <td class="lead-history-name-cell">
            <button class="lead-link-button" data-action="open-lead-page" data-client-id="${client.id}">${escapeHtml(label)}</button>
            ${showSubmeta ? `<span class="lead-history-submeta">${escapeHtml(buildClientMetaLine(client))}</span>` : ''}
        </td>
    `;
}


function renderLeadCell(columnKey, client, { singularLabel = 'lead', showSubmeta = false } = {}) {
    switch (columnKey) {
        case 'fullName':
            return renderLeadNameCell(client, client.fullName || `Unnamed ${singularLabel}`, showSubmeta);
        case 'firstName':
            return renderLeadNameCell(client, client.firstName || '—', showSubmeta);
        case 'lastName':
            return renderLeadNameCell(client, client.lastName || '—', showSubmeta);
        case 'email':
            return `<td>${renderEmailLink(client.email, {
                clientId: client.id,
                recipientName: client.fullName || client.firstName || client.lastName || ''
            })}</td>`;
        case 'phone':
            return `<td>${renderPhoneLink(client.phone)}</td>`;
        case 'tags':
            return `<td class="lead-history-tags-cell">${client.tags.length ? `${client.tags.slice(0, 3).map((tag) => `<span class="lead-history-tag" style="--tag-h: ${getTagHue(tag)};">${escapeHtml(tag)}</span>`).join('')}${client.tags.length > 3 ? `<span class="lead-history-tag lead-history-tag-more">+${client.tags.length - 3}</span>` : ''}` : '<span class="lead-history-muted">—</span>'}</td>`;
        case 'notes':
            return `<td class="lead-history-notes-cell"><div class="lead-history-notes-preview">${escapeHtml(truncate(client.notes || 'No notes yet.', 96))}</div></td>`;
        case 'status':
            return `<td><span class="status-pill ${escapeHtml(client.status)}">${escapeHtml(client.status)}</span></td>`;
        case 'updatedAt':
            return `<td>${escapeHtml(formatDateTime(client.updatedAt))}</td>`;
        default:
            return '<td></td>';
    }
}


function renderWorkspaceCreateAction(scope, variant = 'toolbar') {
    const isMembers = scope === 'members';

    if (isMembers && !hasPermission(state.session, PERMISSIONS.MOVE_TO_MEMBERS)) {
        return '';
    }

    const buttonClass = variant === 'empty' ? 'crm-button-secondary' : 'lead-history-clear-btn';
    const action = isMembers ? 'new-member' : 'new-client';
    const label = isMembers
        ? (variant === 'empty' ? 'Add member' : 'New Member')
        : (variant === 'empty' ? 'Add lead' : 'New Lead');

    return `
        <button class="${buttonClass}" data-action="${action}">
            <i class="fa-solid fa-user-plus"></i> ${label}
        </button>
    `;
}


function renderSavedViewsAccordionSection(savedFilters, activeSavedFilter, scope = 'leads') {
    const isMembers = scope === 'members';
    const isOpen = Boolean(state.filterAccordionOpen.savedViews);
    const savedViewPlaceholder = isMembers ? 'Active member renewals' : 'Morning follow-up list';
    const savedViewsSummary = activeSavedFilter
        ? `Editing ${activeSavedFilter.name}`
        : `${savedFilters.length} saved`;

    return `
        <section class="multi-filter-group ${isOpen ? 'open' : ''}">
            <button
                type="button"
                class="multi-filter-toggle"
                data-action="toggle-filter-section"
                data-section="savedViews"
                aria-expanded="${isOpen ? 'true' : 'false'}"
            >
                <span class="multi-filter-toggle-copy">
                    <span class="mapping-label">Saved Views</span>
                    <span class="mapping-hint">${escapeHtml(savedViewsSummary)}</span>
                </span>
                <span class="multi-filter-toggle-meta">
                    <span class="summary-chip">${activeSavedFilter ? 'Editing' : `${savedFilters.length} saved`}</span>
                    <i class="fa-solid fa-chevron-down multi-filter-toggle-icon"></i>
                </span>
            </button>

            <div class="multi-filter-panel">
                <div class="multi-filter-panel-head">
                    <p class="mapping-hint">Save the current ${isMembers ? 'member' : 'lead'} view for yourself or share it with the floor.</p>
                </div>

                <form id="saved-filter-form" class="lead-history-save-form compact">
                    <input type="hidden" name="id" value="${escapeHtml(state.activeSavedFilterId || '')}">
                    <div class="form-grid single-column-grid">
                        <label class="form-field">
                            <span class="form-label">Filter name</span>
                            <input class="crm-input" name="name" placeholder="${savedViewPlaceholder}" value="${escapeHtml(activeSavedFilter?.name || '')}">
                        </label>
                        <label class="form-field">
                            <span class="form-label">Visibility</span>
                            <select class="crm-select" name="visibility">
                                <option value="private">Private</option>
                                <option value="shared" ${activeSavedFilter?.visibility === 'shared' ? 'selected' : ''}>Shared</option>
                            </select>
                        </label>
                    </div>
                    <div class="modal-actions lead-history-saved-form-actions">
                        <button class="crm-button" type="submit"><i class="fa-solid fa-bookmark"></i> ${state.activeSavedFilterId ? 'Update' : 'Save'}</button>
                        ${state.activeSavedFilterId ? '<button class="crm-button-ghost" type="button" data-action="clear-active-saved-filter">New</button>' : ''}
                    </div>
                </form>

                <div class="history-list compact-history lead-history-saved-list">
                    ${savedFilters.length ? savedFilters.map((filter) => `
                        <article class="history-card lead-history-saved-card">
                            <div class="history-head">
                                <div>
                                    <div class="history-title">${escapeHtml(filter.name)}</div>
                                    <div class="panel-subtitle">${escapeHtml(filter.visibility === 'shared'
                                        ? `Shared by ${filter.createdByName || filter.createdByUserId || 'CRM user'}`
                                        : `Private to ${filter.createdByName || filter.createdByUserId || 'CRM user'}`)}</div>
                                </div>
                            </div>
                            <div class="modal-actions lead-history-saved-card-actions">
                                <button class="crm-button-secondary" data-action="load-saved-filter" data-filter-id="${filter.id}">
                                    <i class="fa-solid fa-bolt"></i> Load
                                </button>
                                ${canManageSavedFilter(filter) ? `
                                    <button class="crm-button-ghost" data-action="edit-saved-filter" data-filter-id="${filter.id}">
                                        <i class="fa-solid fa-pen"></i> Edit
                                    </button>
                                    <button class="crm-button-danger" data-action="delete-saved-filter" data-filter-id="${filter.id}">
                                        <i class="fa-solid fa-trash"></i> Delete
                                    </button>
                                ` : ''}
                            </div>
                        </article>
                    `).join('') : '<div class="lead-history-empty-state">Save the current filter set to reuse it later.</div>'}
                </div>
            </div>
        </section>
    `;
}


function renderMultiValueFilterGroup(config) {
    const values = state.filters.multi[config.key];
    const isOpen = Boolean(state.filterAccordionOpen[config.key]);
    const isSelectControl = config.control === 'select';
    const summaryCopy = isSelectControl
        ? (values[0] || 'No selection')
        : (values.length ? `${values.length} active value${values.length === 1 ? '' : 's'}` : 'No values selected');
    const summaryChip = isSelectControl
        ? (values[0] ? 'Selected' : 'Any')
        : `${values.length} active`;

    return `
        <section class="multi-filter-group ${isOpen ? 'open' : ''}">
            <button
                type="button"
                class="multi-filter-toggle"
                data-action="toggle-filter-section"
                data-section="${config.key}"
                aria-expanded="${isOpen ? 'true' : 'false'}"
            >
                <span class="multi-filter-toggle-copy">
                    <span class="mapping-label">${escapeHtml(config.label)}</span>
                    <span class="mapping-hint">${escapeHtml(summaryCopy)}</span>
                </span>
                <span class="multi-filter-toggle-meta">
                    <span class="summary-chip">${escapeHtml(summaryChip)}</span>
                    <i class="fa-solid fa-chevron-down multi-filter-toggle-icon"></i>
                </span>
            </button>

            <div class="multi-filter-panel">
                <div class="multi-filter-panel-head">
                    <p class="mapping-hint">${escapeHtml(config.hint)}</p>
                    ${values.length ? `
                        <button class="lead-history-clear-btn" data-action="clear-filter-group" data-group="${config.key}">
                            Clear
                        </button>
                    ` : ''}
                </div>

                ${isSelectControl ? `
                    <label class="multi-filter-select-shell">
                        <select
                            class="crm-select multi-filter-select"
                            data-filter-select-group="${config.key}"
                            aria-label="${escapeHtml(config.label)} filter"
                        >
                            <option value="">All ${escapeHtml(config.label.toLowerCase())}s</option>
                            ${(config.options || []).map((option) => `
                                <option value="${escapeHtml(option)}" ${values[0] === option ? 'selected' : ''}>${escapeHtml(option)}</option>
                            `).join('')}
                        </select>
                    </label>
                ` : `
                    <div class="multi-filter-shell">
                        ${values.map((value) => `
                            <span class="filter-token">
                                <span>${escapeHtml(value)}</span>
                                <button
                                    type="button"
                                    class="filter-token-remove"
                                    data-action="remove-filter-token"
                                    data-group="${config.key}"
                                    data-value="${escapeHtml(value)}"
                                    aria-label="Remove ${escapeHtml(value)}"
                                >
                                    <i class="fa-solid fa-xmark"></i>
                                </button>
                            </span>
                        `).join('')}
                        <input
                            class="filter-token-input"
                            data-filter-group="${config.key}"
                            placeholder="${escapeHtml(config.placeholder || '')}"
                            aria-label="${escapeHtml(config.label)} filter values"
                        >
                    </div>
                `}
            </div>
        </section>
    `;
}


function renderTableHeaders({ canBulkAssign = false, allPageSelected = false } = {}) {
    const columns = getVisibleLeadColumns();

    return `
        ${canBulkAssign ? `
            <th class="selection-cell">
                <input
                    type="checkbox"
                    class="crm-checkbox"
                    data-action="toggle-select-page"
                    ${allPageSelected ? 'checked' : ''}
                    aria-label="Select current page"
                >
            </th>
        ` : ''}
        ${columns.map((key) => {
            const column = LEAD_COLUMN_LOOKUP[key];
            const sortField = column.sortField;

            return `
        <th>
            ${sortField ? `
                <button class="sort-button ${state.sort.field === sortField ? 'active' : ''}" data-action="sort-table" data-field="${sortField}">
                    ${escapeHtml(column.label)}
                    <i class="fa-solid ${getSortIcon(sortField)}"></i>
                </button>
            ` : `
                <span class="sort-button disabled" aria-disabled="true">${escapeHtml(column.label)}</span>
            `}
        </th>
    `;
        }).join('')}
    `;
}
    return {
        renderClientsPanel,
        renderLeadHistoryPanel,
        renderLeadFilterRail,
        renderFilterFieldRow,
        renderFilterFieldControl,
        renderSavedViewsMenu,
        renderLeadActionsMenu,
        renderLeadColumnsMenu,
        renderLeadAssignmentViewAction,
        renderLeadHistoryTableSection,
        renderLeadHistoryTableRows,
        renderLeadNameCell,
        renderLeadCell,
        renderWorkspaceCreateAction,
        renderSavedViewsAccordionSection,
        renderMultiValueFilterGroup,
        getVisibleLeadColumns,
        getUnassignedLeadRows,
        isFilterFieldActive
    };
}
