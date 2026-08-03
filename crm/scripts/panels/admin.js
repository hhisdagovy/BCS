/**
 * CRM admin panel — Phase 1b extraction.
 * Callers receive API via createAdminPanel(deps).
 */
export function createAdminPanel(deps) {
    const {
        getState,
        escapeHtml,
        formatDateTime,
        titleCase,
        normalizeWhitespace,
        hasActiveAdminProfile,
        getAssignableUsers,
        getRoleLabel,
        getScopedClients,
        aggregateCounts,
        getUserNameById,
        ADMIN_TABS,
        renderEmptyState,
        renderImportsPanel
    } = deps;

    function getAdminWorkspaceUsers() {
        return getAssignableUsers({ includeAdmin: false, includeSupport: true, includeInactive: true });
    }

    function getVisibleAdminUsers(users = getAdminWorkspaceUsers()) {
        const state = getState();
        const searchTerm = normalizeWhitespace(state.adminUserSearch).toLowerCase();

        return users.filter((user) => {
            if (state.adminUserFilter === 'active' && user.isActive === false) {
                return false;
            }

            if (state.adminUserFilter === 'inactive' && user.isActive !== false) {
                return false;
            }

            if (state.adminUserFilter === 'senior' && user.role !== 'senior') {
                return false;
            }

            if (state.adminUserFilter === 'sales' && user.role !== 'sales') {
                return false;
            }

            if (state.adminUserFilter === 'support' && user.role !== 'support') {
                return false;
            }

            if (!searchTerm) {
                return true;
            }

            const haystack = [
                user.name,
                user.email,
                user.title,
                getRoleLabel(user.role)
            ].join(' ').toLowerCase();

            return haystack.includes(searchTerm);
        });
    }

    function getUserInitials(name = '') {
        return normalizeWhitespace(name)
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join('') || 'U';
    }

    function getAdminMetrics() {
        const state = getState();
        const leads = getScopedClients('leads', { ignoreSearch: true, ignoreFilters: true });
        const members = getScopedClients('members', { ignoreSearch: true, ignoreFilters: true });
        const calendarEvents = [...(state.calendar.events || [])];
        const reps = getAdminWorkspaceUsers();
        const assignedLeads = leads.filter((lead) => lead.assignedRepId).length;
        const unassignedLeads = leads.length - assignedLeads;
        const leadsByRepMap = leads.reduce((map, lead) => {
            const name = lead.assignedTo || 'Unassigned';
            map.set(name, (map.get(name) ?? 0) + 1);
            return map;
        }, new Map());
        const membersByRepMap = members.reduce((map, member) => {
            const name = member.assignedTo || 'Unassigned';
            map.set(name, (map.get(name) ?? 0) + 1);
            return map;
        }, new Map());
        const leadsByRep = [...leadsByRepMap.entries()].sort((left, right) => right[1] - left[1]);
        const leadsByStatus = aggregateCounts(leads.map((lead) => lead.status || 'new'));
        const activityEntries = state.clients.flatMap((lead) =>
            (lead.activityLog || []).map((entry) => ({
                ...entry,
                leadName: lead.fullName || 'Unnamed lead'
            }))
        ).sort((left, right) => Date.parse(right.createdAt ?? 0) - Date.parse(left.createdAt ?? 0));
        const recentAssignments = activityEntries.filter((entry) => entry.type === 'assignment').slice(0, 5);
        const recentActivity = activityEntries.slice(0, 6);
        const noteEntriesByRep = aggregateCounts(
            state.clients.flatMap((lead) => (lead.noteHistory || []).map((entry) => entry.createdByName || entry.createdByUserId || 'Local user'))
        );
        const leadsTouchedByRep = aggregateCounts(activityEntries.map((entry) => entry.createdByName || entry.createdByUserId || 'Local user'));
        const dispositionChangesByRep = aggregateCounts(
            activityEntries.filter((entry) => entry.type === 'disposition').map((entry) => entry.createdByName || entry.createdByUserId || 'Local user')
        );
        const followUpsByRep = aggregateCounts(
            calendarEvents.map((event) => event.ownerName || getUserNameById(event.ownerUserId) || 'Local user')
        );
        const followUpsDue = calendarEvents.filter((event) =>
            event.status === 'scheduled' && Date.parse(event.startAt || 0) <= Date.now()
        ).length;

        return {
            totalReps: reps.length,
            activeReps: reps.filter((user) => user.isActive !== false).length,
            totalLeads: leads.length,
            totalMembers: members.length,
            assignedLeads,
            unassignedLeads,
            leadsByRep,
            leadsByRepMap,
            membersByRepMap,
            leadsByStatus,
            recentAssignments,
            recentActivity,
            noteEntriesByRep,
            leadsTouchedByRep,
            dispositionChangesByRep,
            followUpsByRep,
            followUpsDue
        };
    }

    function renderAdminPanel() {
        if (!hasActiveAdminProfile()) {
            return renderEmptyState({
                title: 'Admin access required',
                copy: 'This control area is available only to active admin profiles.',
                actions: '<button class="crm-button-ghost" data-action="set-view" data-view="clients"><i class="fa-solid fa-arrow-left"></i> Back to Leads</button>'
            });
        }

        const state = getState();
        const adminMetrics = getAdminMetrics();
        const adminUsers = getAdminWorkspaceUsers();
        const visibleAdminUsers = getVisibleAdminUsers(adminUsers);
        const editingTagDefinition = state.tagDefinitions.find((definition) => definition.id === state.editingTagDefinitionId) || null;
        const editingDispositionDefinition = state.dispositionDefinitions.find((definition) => definition.id === state.editingDispositionDefinitionId) || null;

        return `
        <div class="crm-admin-wrapper">
            <section class="crm-admin-hero">
                <div class="crm-admin-hero-glow"></div>
                <div class="crm-admin-hero-body">
                    <div>
                        <div class="crm-admin-label-pill"><i class="fa-solid fa-shield-halved"></i> Admin Panel</div>
                        <h1 class="crm-admin-hero-title">Control Center</h1>
                        <p class="crm-admin-hero-sub">Manage CRM users, pipeline rules, and workspace activity from one focused control center.</p>
                    </div>
                    <button class="crm-admin-back-btn" data-action="set-view" data-view="clients">
                        <i class="fa-solid fa-arrow-left"></i> Leads
                    </button>
                </div>
            </section>

            <div class="crm-admin-stats-grid">
                <article class="crm-admin-stat-card">
                    <div class="crm-admin-stat-icon"><i class="fa-solid fa-users"></i></div>
                    <div>
                        <div class="crm-admin-stat-value">${adminMetrics.totalReps.toLocaleString()}</div>
                        <div class="crm-admin-stat-label">Total Users</div>
                    </div>
                </article>
                <article class="crm-admin-stat-card">
                    <div class="crm-admin-stat-icon"><i class="fa-solid fa-user-check"></i></div>
                    <div>
                        <div class="crm-admin-stat-value">${adminMetrics.activeReps.toLocaleString()}</div>
                        <div class="crm-admin-stat-label">Active Users</div>
                    </div>
                </article>
                <article class="crm-admin-stat-card">
                    <div class="crm-admin-stat-icon"><i class="fa-solid fa-address-book"></i></div>
                    <div>
                        <div class="crm-admin-stat-value">${adminMetrics.totalLeads.toLocaleString()}</div>
                        <div class="crm-admin-stat-label">Total Leads</div>
                    </div>
                </article>
                <article class="crm-admin-stat-card">
                    <div class="crm-admin-stat-icon"><i class="fa-solid fa-user-group"></i></div>
                    <div>
                        <div class="crm-admin-stat-value">${adminMetrics.totalMembers.toLocaleString()}</div>
                        <div class="crm-admin-stat-label">Total Members</div>
                    </div>
                </article>
            </div>

            <div class="crm-admin-tabs">
                ${ADMIN_TABS.map((tab) => `
                    <button
                        class="crm-admin-tab ${state.adminTab === tab.id ? 'active' : ''}"
                        data-action="set-admin-tab"
                        data-admin-tab="${tab.id}"
                    >
                        <i class="fa-solid ${tab.icon}"></i> ${tab.label}
                    </button>
                `).join('')}
            </div>

            <section class="crm-admin-panel ${state.adminTab === 'team' ? 'active' : ''}">
                <div class="crm-admin-card">
                    <div class="crm-admin-controls">
                        <button class="crm-button" data-action="open-create-user-form">
                            <i class="fa-solid fa-user-plus"></i> Add Employee
                        </button>
                        <div class="crm-admin-search-wrap">
                            <i class="fa-solid fa-magnifying-glass"></i>
                            <input
                                type="text"
                                id="admin-user-search"
                                class="crm-admin-search-input"
                                placeholder="Search by name or email..."
                                value="${escapeHtml(state.adminUserSearch)}"
                            >
                        </div>
                        <div class="crm-admin-filter-pills">
                            ${[
                                ['all', 'All'],
                                ['active', 'Active'],
                                ['inactive', 'Inactive'],
                                ['senior', 'Senior'],
                                ['sales', 'Sales'],
                                ['support', 'Support']
                            ].map(([value, label]) => `
                                <button
                                    class="crm-admin-filter-pill ${state.adminUserFilter === value ? 'active' : ''}"
                                    data-action="set-admin-user-filter"
                                    data-filter-value="${value}"
                                >
                                    ${label}
                                </button>
                            `).join('')}
                        </div>
                    </div>

                    ${visibleAdminUsers.length ? `
                        <div class="crm-admin-table-wrap">
                            <table class="crm-admin-table">
                                <thead>
                                    <tr>
                                        <th>User</th>
                                        <th>Role</th>
                                        <th>Status</th>
                                        <th>Assigned Leads</th>
                                        <th>Members</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${visibleAdminUsers.map((user) => `
                                        <tr>
                                            <td>
                                                <div class="crm-admin-user-cell">
                                                    <div class="crm-admin-user-avatar">${escapeHtml(getUserInitials(user.name))}</div>
                                                    <div>
                                                        <div class="crm-admin-user-name">${escapeHtml(user.name)}</div>
                                                        <div class="crm-admin-user-email">${escapeHtml(user.email)}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <span class="crm-admin-role-badge ${escapeHtml(user.role)}">${escapeHtml(getRoleLabel(user.role))}</span>
                                            </td>
                                            <td>
                                                <span class="crm-admin-status-chip ${user.isActive === false ? 'inactive' : 'active'}">
                                                    ${user.isActive === false ? 'Inactive' : 'Active'}
                                                </span>
                                            </td>
                                            <td>${(adminMetrics.leadsByRepMap.get(user.name) || 0).toLocaleString()}</td>
                                            <td>${(adminMetrics.membersByRepMap.get(user.name) || 0).toLocaleString()}</td>
                                            <td>
                                                <div class="crm-admin-row-actions">
                                                    <button class="crm-admin-row-btn edit" data-action="open-user-form" data-user-id="${user.id}">
                                                        <i class="fa-solid fa-pen"></i> Edit
                                                    </button>
                                                    <button class="crm-admin-row-btn delete" data-action="delete-user-account" data-user-id="${user.id}">
                                                        <i class="fa-solid fa-trash"></i> Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : `
                        <div class="crm-admin-empty">
                            <i class="fa-solid fa-users-slash"></i>
                            <div>No users match the current search.</div>
                        </div>
                    `}
                </div>
            </section>

            <section class="crm-admin-panel ${state.adminTab === 'tags' ? 'active' : ''}">
                <div class="crm-admin-section-grid">
                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-tags"></i> Tag Catalog</div>
                        <p class="crm-admin-card-copy">Manage the tags reps can apply across the CRM workspace.</p>

                        <form id="tag-definition-form" class="crm-admin-form-stack">
                            <input type="hidden" name="id" value="${escapeHtml(editingTagDefinition?.id || '')}">
                            <div class="crm-admin-form-grid">
                                <label class="form-field">
                                    <span class="form-label">Tag label</span>
                                    <input class="crm-input" name="label" value="${escapeHtml(editingTagDefinition?.label || '')}" placeholder="Do Not Call">
                                </label>
                                <label class="form-field">
                                    <span class="form-label">State</span>
                                    <select class="crm-select" name="isArchived">
                                        <option value="false" ${editingTagDefinition?.isArchived !== true ? 'selected' : ''}>Active</option>
                                        <option value="true" ${editingTagDefinition?.isArchived === true ? 'selected' : ''}>Archived</option>
                                    </select>
                                </label>
                            </div>
                            <div class="crm-admin-form-actions">
                                <button class="crm-button" type="submit"><i class="fa-solid fa-tags"></i> ${editingTagDefinition ? 'Update tag' : 'Add tag'}</button>
                                ${editingTagDefinition ? '<button class="crm-button-ghost" type="button" data-action="clear-tag-definition-edit">New tag</button>' : ''}
                            </div>
                        </form>
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-table-list"></i> Current Tags</div>
                        <div class="crm-admin-table-wrap">
                            <table class="crm-admin-table">
                                <thead>
                                    <tr>
                                        <th>Tag</th>
                                        <th>Status</th>
                                        <th>Records</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${state.tagDefinitions.length ? state.tagDefinitions.map((definition) => `
                                        <tr>
                                            <td>${escapeHtml(definition.label)}</td>
                                            <td>
                                                <span class="crm-admin-status-chip ${definition.isArchived ? 'inactive' : 'active'}">
                                                    ${definition.isArchived ? 'Archived' : 'Active'}
                                                </span>
                                            </td>
                                            <td>${state.clients.filter((client) => client.tags.some((tag) => tag.toLowerCase() === definition.label.toLowerCase())).length.toLocaleString()}</td>
                                            <td>
                                                <div class="crm-admin-row-actions">
                                                    <button class="crm-admin-row-btn edit" data-action="edit-tag-definition" data-definition-id="${definition.id}">
                                                        <i class="fa-solid fa-pen"></i> Edit
                                                    </button>
                                                    <button class="crm-admin-row-btn edit" data-action="toggle-tag-archive" data-definition-id="${definition.id}">
                                                        <i class="fa-solid fa-box-archive"></i> ${definition.isArchived ? 'Restore' : 'Archive'}
                                                    </button>
                                                    <button class="crm-admin-row-btn delete" data-action="delete-tag-definition" data-definition-id="${definition.id}">
                                                        <i class="fa-solid fa-trash"></i> Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    `).join('') : `
                                        <tr>
                                            <td colspan="4">
                                                <div class="crm-admin-empty compact">
                                                    <div>No tags configured yet.</div>
                                                </div>
                                            </td>
                                        </tr>
                                    `}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>
            </section>

            <section class="crm-admin-panel ${state.adminTab === 'dispositions' ? 'active' : ''}">
                <div class="crm-admin-section-grid">
                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-list-check"></i> Disposition Catalog</div>
                        <p class="crm-admin-card-copy">Control the approved dispositions available in lead workflows.</p>

                        <form id="disposition-definition-form" class="crm-admin-form-stack">
                            <input type="hidden" name="id" value="${escapeHtml(editingDispositionDefinition?.id || '')}">
                            <div class="crm-admin-form-grid">
                                <label class="form-field">
                                    <span class="form-label">Disposition label</span>
                                    <input class="crm-input" name="label" value="${escapeHtml(editingDispositionDefinition?.label || '')}" placeholder="TO">
                                </label>
                                <label class="form-field">
                                    <span class="form-label">State</span>
                                    <select class="crm-select" name="isArchived">
                                        <option value="false" ${editingDispositionDefinition?.isArchived !== true ? 'selected' : ''}>Active</option>
                                        <option value="true" ${editingDispositionDefinition?.isArchived === true ? 'selected' : ''}>Archived</option>
                                    </select>
                                </label>
                            </div>
                            <div class="crm-admin-form-actions">
                                <button class="crm-button" type="submit"><i class="fa-solid fa-list-check"></i> ${editingDispositionDefinition ? 'Update disposition' : 'Add disposition'}</button>
                                ${editingDispositionDefinition ? '<button class="crm-button-ghost" type="button" data-action="clear-disposition-definition-edit">New disposition</button>' : ''}
                            </div>
                        </form>
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-table-list"></i> Current Dispositions</div>
                        <div class="crm-admin-table-wrap">
                            <table class="crm-admin-table">
                                <thead>
                                    <tr>
                                        <th>Disposition</th>
                                        <th>Status</th>
                                        <th>Records</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${state.dispositionDefinitions.length ? state.dispositionDefinitions.map((definition) => `
                                        <tr>
                                            <td>${escapeHtml(definition.label)}</td>
                                            <td>
                                                <span class="crm-admin-status-chip ${definition.isArchived ? 'inactive' : 'active'}">
                                                    ${definition.isArchived ? 'Archived' : 'Active'}
                                                </span>
                                            </td>
                                            <td>${state.clients.filter((client) => normalizeWhitespace(client.disposition).toLowerCase() === definition.label.toLowerCase()).length.toLocaleString()}</td>
                                            <td>
                                                <div class="crm-admin-row-actions">
                                                    <button class="crm-admin-row-btn edit" data-action="edit-disposition-definition" data-definition-id="${definition.id}">
                                                        <i class="fa-solid fa-pen"></i> Edit
                                                    </button>
                                                    <button class="crm-admin-row-btn edit" data-action="toggle-disposition-archive" data-definition-id="${definition.id}">
                                                        <i class="fa-solid fa-box-archive"></i> ${definition.isArchived ? 'Restore' : 'Archive'}
                                                    </button>
                                                    <button class="crm-admin-row-btn delete" data-action="delete-disposition-definition" data-definition-id="${definition.id}">
                                                        <i class="fa-solid fa-trash"></i> Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    `).join('') : `
                                        <tr>
                                            <td colspan="4">
                                                <div class="crm-admin-empty compact">
                                                    <div>No dispositions configured yet.</div>
                                                </div>
                                            </td>
                                        </tr>
                                    `}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>
            </section>

            <section class="crm-admin-panel ${state.adminTab === 'activity' ? 'active' : ''}">
                <div class="crm-admin-activity-grid">
                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-chart-pie"></i> Pipeline Status</div>
                        <ul class="crm-admin-mini-list">
                            ${adminMetrics.leadsByStatus.map(([status, count]) => `
                                <li>
                                    <span class="status-pill ${escapeHtml(status)}">${escapeHtml(titleCase(status))}</span>
                                    <strong>${count.toLocaleString()}</strong>
                                </li>
                            `).join('') || '<li><span>No pipeline data yet.</span><strong>0</strong></li>'}
                        </ul>
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-chart-bar"></i> Leads by Rep</div>
                        <ul class="crm-admin-mini-list">
                            ${adminMetrics.leadsByRep.slice(0, 6).map(([repName, count]) => `
                                <li>
                                    <span>${escapeHtml(repName)}</span>
                                    <strong>${count.toLocaleString()}</strong>
                                </li>
                            `).join('') || '<li><span>No rep activity yet.</span><strong>0</strong></li>'}
                        </ul>
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-arrow-right-arrow-left"></i> Recent Assignments</div>
                        ${adminMetrics.recentAssignments.length ? `
                            <div class="history-list compact-history">
                                ${adminMetrics.recentAssignments.map((entry) => `
                                    <article class="history-card">
                                        <div class="history-head">
                                            <div>
                                                <div class="history-title">${escapeHtml(entry.leadName)}</div>
                                                <div class="panel-subtitle">${escapeHtml(entry.message)}</div>
                                            </div>
                                            <span class="summary-chip">${escapeHtml(formatDateTime(entry.createdAt))}</span>
                                        </div>
                                    </article>
                                `).join('')}
                            </div>
                        ` : '<div class="crm-admin-empty compact"><div>No assignment activity yet.</div></div>'}
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-clock-rotate-left"></i> Recent Activity</div>
                        ${adminMetrics.recentActivity.length ? `
                            <div class="history-list compact-history">
                                ${adminMetrics.recentActivity.map((entry) => `
                                    <article class="history-card">
                                        <div class="history-head">
                                            <div>
                                                <div class="history-title">${escapeHtml(entry.leadName)}</div>
                                                <div class="panel-subtitle">${escapeHtml(entry.message)}</div>
                                            </div>
                                            <span class="summary-chip">${escapeHtml(formatDateTime(entry.createdAt))}</span>
                                        </div>
                                    </article>
                                `).join('')}
                            </div>
                        ` : '<div class="crm-admin-empty compact"><div>No recent activity yet.</div></div>'}
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-phone-volume"></i> Calling Activity</div>
                        <div class="crm-admin-substats-grid">
                            <article class="crm-admin-substat">
                                <div class="crm-admin-substat-value">${adminMetrics.followUpsDue.toLocaleString()}</div>
                                <div class="crm-admin-substat-label">Follow-Ups Due</div>
                            </article>
                            <article class="crm-admin-substat">
                                <div class="crm-admin-substat-value">${adminMetrics.noteEntriesByRep[0]?.[1]?.toLocaleString() || '0'}</div>
                                <div class="crm-admin-substat-label">Top Note Volume</div>
                            </article>
                            <article class="crm-admin-substat">
                                <div class="crm-admin-substat-value">${adminMetrics.dispositionChangesByRep[0]?.[1]?.toLocaleString() || '0'}</div>
                                <div class="crm-admin-substat-label">Top Dispositions</div>
                            </article>
                            <article class="crm-admin-substat">
                                <div class="crm-admin-substat-value">${adminMetrics.followUpsByRep[0]?.[1]?.toLocaleString() || '0'}</div>
                                <div class="crm-admin-substat-label">Top Follow-Ups</div>
                            </article>
                        </div>
                    </section>

                    <section class="crm-admin-card">
                        <div class="crm-admin-card-title"><i class="fa-solid fa-wave-square"></i> Rep Touches</div>
                        <ul class="crm-admin-mini-list">
                            ${adminMetrics.leadsTouchedByRep.slice(0, 6).map(([name, count]) => `
                                <li>
                                    <span>${escapeHtml(name)}</span>
                                    <strong>${count.toLocaleString()}</strong>
                                </li>
                            `).join('') || '<li><span>No touches recorded yet.</span><strong>0</strong></li>'}
                        </ul>
                    </section>
                </div>
            </section>

            <section class="crm-admin-panel ${state.adminTab === 'imports' ? 'active' : ''}">
                ${renderImportsPanel()}
            </section>
        </div>
    `;
    }

    return {
        renderAdminPanel
    };
}