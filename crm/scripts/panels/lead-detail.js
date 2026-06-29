import {
    CRM_STATUS_OPTIONS,
    CRM_TIME_ZONE_OPTIONS
} from '../services/crm-data-service.js';
import {
    PERMISSIONS,
    canEditLeadField,
    canEditNoteEntry,
    hasPermission,
    isSalesWorkspaceSession
} from '../services/permissions.js';
import {
    escapeHtml,
    formatDateTime,
    titleCase
} from '../utils/formatters.js';

export function createLeadDetailPanel(deps) {
    const {
        state,
        getAccessibleClientById,
        renderEmptyState,
        canEditCurrentLead,
        getAssignableUsers,
        getSeniorRepUsers,
        canAddNotesToLead,
        getLeadNoteById,
        canSendEmailForLead,
        getLeadDetailDispositionOptions,
        isToDispositionValue,
        buildLeadDetailSummary,
        canEditLeadWorkflowField,
        renderCalendarEventList,
        renderLeadEmailHistoryCard,
        dedupeAllowedTags,
        renderReadOnlyEmailField,
        renderReadOnlyPhoneField,
        toDateTimeInputValue,
        getLeadHistoryActorLabel,
        getLeadDetailNavigationContext
    } = deps;

function renderLeadDetailUtilityRow() {
    if (state.currentView !== 'lead-detail') {
        return '';
    }

    const { previousLead, nextLead, backLabel } = getLeadDetailNavigationContext();

    return `
        <div class="crm-detail-utility">
            <div class="crm-detail-utility-left">
                <button class="crm-button-ghost crm-detail-floating-button" data-action="back-to-list">
                    <span class="crm-detail-floating-icon"><i class="fa-solid fa-arrow-left"></i></span>
                    <span>Back to ${escapeHtml(backLabel)}</span>
                </button>
            </div>

            <div class="crm-detail-utility-right">
                <button class="crm-button-ghost crm-detail-floating-button" data-action="navigate-lead" data-direction="prev" ${previousLead ? '' : 'disabled'}>
                    <span class="crm-detail-floating-icon"><i class="fa-solid fa-chevron-left"></i></span>
                    <span>Previous</span>
                </button>
                <button class="crm-button-ghost crm-detail-floating-button" data-action="navigate-lead" data-direction="next" ${nextLead ? '' : 'disabled'}>
                    <span>Next</span>
                    <span class="crm-detail-floating-icon"><i class="fa-solid fa-chevron-right"></i></span>
                </button>
            </div>
        </div>
    `;
}


function renderLeadDetailPage() {
    const lead = getAccessibleClientById(state.detailClientId);

    if (!lead) {
        return renderEmptyState({
            title: 'Lead not found',
            copy: hasPermission(state.session, PERMISSIONS.VIEW_ALL_RECORDS)
                ? 'The selected lead is no longer available in the current workspace dataset.'
                : 'That lead is not assigned to your session or is no longer available.',
            actions: '<button class="crm-button-ghost" data-action="back-to-list"><i class="fa-solid fa-arrow-left"></i> Back to list</button>'
        });
    }

    const canAdminEdit = hasPermission(state.session, PERMISSIONS.EDIT_ADMIN_FIELDS);
    const canOpenEditMode = canEditCurrentLead(lead) || canAdminEdit;
    const isEditing = state.detailEditMode && canOpenEditMode;
    const isMember = lead.lifecycleType === 'member';
    const canSaveWorkflow = canAdminEdit || (!isMember && isSalesWorkspaceSession(state.session));
    const assigneeOptions = getAssignableUsers({ includeAdmin: true });
    const seniorRepOptions = getSeniorRepUsers();
    const canSaveNotes = canAddNotesToLead(lead);
    const editableNote = getLeadNoteById(lead, state.editingNoteId);
    const statusOptions = CRM_STATUS_OPTIONS;
    const canSendEmail = canSendEmailForLead(lead);
    const noteHistory = Array.isArray(lead.noteHistory)
        ? [...lead.noteHistory].sort((left, right) => Date.parse(right.createdAt ?? 0) - Date.parse(left.createdAt ?? 0))
        : [];
    const leadCalendarEvents = [...(state.calendar.leadEventsByLeadId[lead.id] || [])]
        .sort((left, right) => Date.parse(left.startAt || 0) - Date.parse(right.startAt || 0));
    const dispositionOptions = getLeadDetailDispositionOptions(lead);
    const showToSeniorRepField = isToDispositionValue(lead.disposition);
    const selectedToSeniorRepId = showToSeniorRepField && seniorRepOptions.some((user) => user.id === lead.assignedRepId)
        ? lead.assignedRepId
        : '';
    const entityLabel = isMember ? 'Member' : 'Lead';
    const detailName = lead.fullName || `Unnamed ${entityLabel.toLowerCase()}`;
    const heroSummary = buildLeadDetailSummary(lead);
    const autoTimeZoneLabel = lead.autoTimeZone || 'Unknown';

    return `
        <div class="lead-detail-page">
            <section class="lead-detail-hero">
                ${renderLeadDetailUtilityRow()}
                <div class="lead-detail-hero-inner">
                    <span class="lead-detail-hero-label">
                        <i class="fa-solid fa-user-large"></i> ${entityLabel} Detail
                    </span>
                    <h1>${escapeHtml(detailName)}</h1>
                    <p class="lead-detail-hero-summary">${escapeHtml(heroSummary)}</p>

                    <div class="lead-detail-hero-meta">
                        <span class="summary-chip"><i class="fa-solid fa-user-check"></i> ${escapeHtml(lead.assignedTo || 'Unassigned')}</span>
                        <span class="summary-chip"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(titleCase(lead.lifecycleType || 'lead'))}</span>
                        <span class="summary-chip"><i class="fa-solid fa-signal"></i> ${escapeHtml(lead.subscriptionType || 'No subscription')}</span>
                        <span class="summary-chip"><i class="fa-solid fa-clock"></i> ${escapeHtml(lead.timeZone || 'Unknown')}</span>
                        <span class="summary-chip"><i class="fa-solid fa-bolt"></i> ${escapeHtml(titleCase(lead.status || 'new'))}</span>
                        ${lead.timezoneOverridden ? '<span class="summary-chip"><i class="fa-solid fa-wand-magic-sparkles"></i> Manual override</span>' : ''}
                    </div>
                </div>
            </section>

            <div class="lead-detail-content">
                <section class="crm-card lead-detail-contact-card">
                    <div class="lead-detail-card-head">
                        <div class="lead-detail-card-head-copy">
                            <span class="lead-detail-card-label">Contact & workflow</span>
                        </div>
                        <div class="lead-detail-card-head-actions">
                            ${canSendEmail ? `
                                <button class="crm-button-secondary lead-detail-action-button" data-action="open-email-composer" data-client-id="${lead.id}">
                                    <i class="fa-solid fa-paper-plane"></i> Send Email
                                </button>
                            ` : ''}
                            ${canOpenEditMode ? `
                                <button class="crm-button-ghost lead-detail-action-button" data-action="${isEditing ? 'cancel-lead-edit' : 'toggle-lead-edit'}">
                                    <i class="fa-solid ${isEditing ? 'fa-xmark' : 'fa-pen'}"></i> ${isEditing ? 'Cancel Edit' : 'Edit'}
                                </button>
                            ` : ''}
                            <button class="crm-button-ghost lead-detail-action-button" data-action="toggle-lead-history">
                                Lead History
                            </button>
                        </div>
                    </div>

                    <form id="lead-detail-form" class="lead-detail-form">
                        <input type="hidden" name="id" value="${escapeHtml(lead.id)}">
                        ${isEditing && canAdminEdit ? '' : `<input type="hidden" name="assignedRepId" value="${escapeHtml(lead.assignedRepId || '')}">`}
                        <input type="hidden" name="assignedTo" value="${escapeHtml(lead.assignedTo || '')}">
                        <input type="hidden" name="lifecycleType" value="${escapeHtml(lead.lifecycleType || 'lead')}">

                        <div class="form-grid lead-detail-form-grid">
                            ${renderLeadField('First name', 'firstName', lead.firstName, isEditing && canEditLeadField(state.session, 'firstName', lead), 'text')}
                            ${renderLeadField('Last name', 'lastName', lead.lastName, isEditing && canEditLeadField(state.session, 'lastName', lead), 'text')}
                            ${renderLeadField('Email', 'email', lead.email, isEditing && canEditLeadField(state.session, 'email', lead), 'email', {
                                clientId: lead.id,
                                recipientName: lead.fullName || lead.firstName || lead.lastName || ''
                            })}
                            ${renderLeadField('Phone', 'phone', lead.phone, isEditing && canEditLeadField(state.session, 'phone', lead), 'text')}
                            ${renderLeadSelectField('Status', 'status', statusOptions, lead.status, canEditLeadWorkflowField(lead, 'status') || (isEditing && canEditLeadField(state.session, 'status', lead)))}
                            ${renderLeadSelectField('Disposition', 'disposition', dispositionOptions, lead.disposition || '', canEditLeadWorkflowField(lead, 'disposition') || (isEditing && canEditLeadField(state.session, 'disposition', lead)), null, { emptyLabel: 'No disposition' })}
                            ${renderLeadField('Subscription type', 'subscriptionType', lead.subscriptionType, isEditing && canAdminEdit)}
                            <label class="form-field">
                                <span class="form-label">Time zone</span>
                                <select class="crm-select" name="timeZone" ${(isEditing && (canAdminEdit || canEditLeadField(state.session, 'timeZone', lead))) ? '' : 'disabled'}>
                                    <option value="">Auto detect (${escapeHtml(autoTimeZoneLabel)})</option>
                                    ${CRM_TIME_ZONE_OPTIONS.map((timeZone) => `
                                        <option value="${escapeHtml(timeZone)}" ${lead.timezoneOverridden && lead.timeZone === timeZone ? 'selected' : ''}>${escapeHtml(timeZone)}</option>
                                    `).join('')}
                                </select>
                            </label>
                            ${renderLeadSelectField('Assigned rep', 'assignedRepId', assigneeOptions.map((user) => user.id), lead.assignedRepId || '', isEditing && canAdminEdit, assigneeOptions, { emptyLabel: 'Unassigned' })}
                            ${renderLeadField('Lifecycle', 'lifecycleTypeDisplay', titleCase(lead.lifecycleType || 'lead'), false)}
                            ${canSaveWorkflow ? `
                                <label class="form-field ${showToSeniorRepField ? '' : 'hidden'}" data-to-senior-rep-field>
                                    <span class="form-label">TO senior rep</span>
                                    <select class="crm-select" name="toSeniorRepId" ${showToSeniorRepField ? '' : 'disabled'}>
                                        <option value="">Required when disposition is TO</option>
                                        ${seniorRepOptions.map((user) => `
                                            <option value="${escapeHtml(user.id)}" ${selectedToSeniorRepId === user.id ? 'selected' : ''}>${escapeHtml(user.name)}</option>
                                        `).join('')}
                                    </select>
                                    <span class="panel-subtitle">Only senior reps appear here for TO handoffs.</span>
                                </label>
                            ` : ''}
                            <label class="form-field form-field-full">
                                <span class="form-label">Tags</span>
                                ${renderTagPicker({
                                    name: 'tags',
                                    selectedTags: lead.tags || [],
                                    editable: canEditLeadWorkflowField(lead, 'tags') || (isEditing && canEditLeadField(state.session, 'tags', lead))
                                })}
                            </label>
                        </div>

                        <div class="drawer-actions lead-detail-form-actions">
                            ${canSaveWorkflow ? `
                                <button class="crm-button lead-detail-action-button" type="submit">
                                    Save
                                </button>
                            ` : ''}
                            ${isEditing ? `
                                <button class="crm-button-ghost" type="button" data-action="cancel-lead-edit">
                                    <i class="fa-solid fa-rotate-left"></i> Cancel
                                </button>
                            ` : ''}
                            ${canAdminEdit ? `
                                <button class="crm-button-secondary" type="button" data-action="toggle-member-state" data-client-id="${lead.id}">
                                    <i class="fa-solid fa-arrow-right-arrow-left"></i> ${lead.lifecycleType === 'member' ? 'Move Back to Leads' : 'Convert to Member'}
                                </button>
                            ` : ''}
                            ${hasPermission(state.session, PERMISSIONS.DELETE_ANY_LEAD) ? `
                                <button class="crm-button-danger" type="button" data-action="open-delete-confirm" data-client-id="${lead.id}">
                                    <i class="fa-solid fa-trash"></i> Delete lead
                                </button>
                            ` : ''}
                        </div>
                    </form>
                </section>

                <aside class="lead-detail-sidebar">
                    <section class="crm-card lead-detail-side-card lead-detail-calendar-card">
                        <div class="panel-head">
                            <div>
                                <span class="lead-detail-card-label">Follow-ups</span>
                                <h2 class="section-title">Upcoming follow-ups</h2>
                            </div>
                            <button class="crm-button-secondary lead-detail-action-button" type="button" data-action="open-calendar-event-drawer" data-client-id="${escapeHtml(lead.id)}">
                                <i class="fa-solid fa-plus"></i> Schedule
                            </button>
                        </div>

                        ${leadCalendarEvents.length
                            ? renderCalendarEventList(leadCalendarEvents.slice(0, 6), {
                                emptyCopy: 'No scheduled follow-ups yet for this client.',
                                showLeadName: false
                            })
                            : (lead.followUpAt
                                ? `<div class="calendar-empty-state">Legacy follow-up detected for ${escapeHtml(formatDateTime(lead.followUpAt))}. Run the Supabase calendar backfill to bring older callbacks into this new calendar.</div>`
                                : '<div class="calendar-empty-state">No scheduled follow-ups yet for this client.</div>')}
                    </section>

                    ${renderLeadEmailHistoryCard(lead)}

                    <section class="crm-card lead-detail-side-card lead-detail-notes-card">
                        <div class="panel-head">
                            <div>
                                <span class="lead-detail-card-label">Conversation</span>
                            </div>
                        </div>

                        ${canSaveNotes ? `
                            <form id="lead-note-form" class="lead-detail-note-form">
                                <input type="hidden" name="leadId" value="${escapeHtml(lead.id)}">
                                <input type="hidden" name="noteId" value="${escapeHtml(editableNote?.id || '')}">
                                <label class="form-field form-field-full">
                                    <span class="form-label">${editableNote ? 'Edit note' : 'New note'}</span>
                                    <textarea class="crm-textarea" name="noteEntry" placeholder="Add the latest call summary, objection, or follow-up context...">${escapeHtml(editableNote?.content || '')}</textarea>
                                </label>
                                <div class="drawer-actions lead-detail-form-actions">
                                    <button class="crm-button-secondary lead-detail-action-button" type="submit">Save Notes</button>
                                    ${editableNote ? `
                                        <button class="crm-button-ghost" type="button" data-action="cancel-note-edit">
                                            <i class="fa-solid fa-xmark"></i> Cancel note edit
                                        </button>
                                    ` : ''}
                                </div>
                            </form>
                        ` : '<div class="panel-subtitle lead-detail-empty-copy">This session can view note history but cannot add new entries.</div>'}

                        ${noteHistory.length ? `
                            <div class="history-list">
                                ${noteHistory.map((entry) => `
                                    <article class="history-card">
                                        <div class="history-head">
                                            <div>
                                                <div class="history-title">${escapeHtml(entry.createdByName || entry.createdByUserId || 'CRM user')}</div>
                                                <div class="panel-subtitle">${escapeHtml(formatDateTime(entry.createdAt))}</div>
                                            </div>
                                            ${canEditNoteEntry(state.session, lead, entry) ? `
                                                <button class="crm-button-ghost" type="button" data-action="edit-note-entry" data-note-id="${entry.id}">
                                                    <i class="fa-solid fa-pen"></i> Edit
                                                </button>
                                            ` : ''}
                                        </div>
                                        <div class="note-history-copy">${escapeHtml(entry.content)}</div>
                                        ${entry.updatedAt ? `<div class="panel-subtitle" style="margin-top: 0.75rem;">Last edited ${escapeHtml(formatDateTime(entry.updatedAt))} by ${escapeHtml(entry.updatedByName || entry.updatedByUserId || 'CRM user')}</div>` : ''}
                                        ${entry.versions?.length ? `
                                            <div class="history-sublist">
                                                <div class="panel-subtitle">Prior versions</div>
                                                ${entry.versions.map((version) => `
                                                    <div class="history-version">
                                                        <div class="history-version-meta">${escapeHtml(formatDateTime(version.changedAt))} · ${escapeHtml(version.changedByName || version.changedByUserId || 'CRM user')}</div>
                                                        <div class="note-history-copy">${escapeHtml(version.content)}</div>
                                                    </div>
                                                `).join('')}
                                            </div>
                                        ` : ''}
                                    </article>
                                `).join('')}
                            </div>
                        ` : '<div class="panel-subtitle lead-detail-empty-copy">No saved note history yet for this record.</div>'}
                    </section>
                </aside>
            </div>
        </div>
    `;
}


function renderLeadHistoryEntries(entries) {
    if (!entries.length) {
        return '<div class="crm-history-modal-empty">No history entries exist for this record yet.</div>';
    }

    return `
        <div class="history-list crm-history-entry-list">
            ${entries.map((entry) => `
                <article class="history-card">
                    <div class="history-head">
                        <div>
                            <div class="history-title">${escapeHtml(entry.fieldLabel || entry.fieldName || 'Unknown field')}</div>
                            <div class="panel-subtitle">Changed by ${escapeHtml(getLeadHistoryActorLabel(entry))}</div>
                        </div>
                        <span class="summary-chip">${escapeHtml(formatDateTime(entry.changedAt || entry.createdAt))}</span>
                    </div>
                    <div class="history-audit-grid">
                        <div>
                            <div class="panel-subtitle">Old value</div>
                            <div class="note-history-copy">${escapeHtml(entry.oldValue || entry.previousValue || '—')}</div>
                        </div>
                        <div>
                            <div class="panel-subtitle">New value</div>
                            <div class="note-history-copy">${escapeHtml(entry.newValue || entry.nextValue || '—')}</div>
                        </div>
                    </div>
                </article>
            `).join('')}
        </div>
    `;
}


function renderLeadField(label, name, value, editable, type = 'text', options = {}) {
    if (!editable && name === 'email') {
        return renderReadOnlyEmailField(label, name, value, options);
    }

    if (!editable && name === 'phone') {
        return renderReadOnlyPhoneField(label, name, value);
    }

    return `
        <label class="form-field">
            <span class="form-label">${escapeHtml(label)}</span>
            <input class="crm-input" name="${escapeHtml(name)}" type="${type}" value="${escapeHtml(type === 'datetime-local' ? toDateTimeInputValue(value) : value || '')}" ${editable ? '' : 'readonly'}>
        </label>
    `;
}


function renderLeadSelectField(label, name, options, selectedValue, editable, userOptions = null, config = {}) {
    const emptyLabel = config.emptyLabel || (name === 'assignedRepId' ? 'Unassigned' : 'Select an option');

    return `
        <label class="form-field">
            <span class="form-label">${escapeHtml(label)}</span>
            <select class="crm-select" name="${escapeHtml(name)}" ${editable ? '' : 'disabled'}>
                <option value="">${escapeHtml(emptyLabel)}</option>
                ${options.map((option) => {
                    const value = typeof option === 'string' ? option : option.value;
                    const labelValue = userOptions
                        ? (userOptions.find((user) => user.id === value)?.name || value)
                        : (String(value) === String(value).toUpperCase() ? value : titleCase(value));
                    return `<option value="${escapeHtml(value)}" ${selectedValue === value ? 'selected' : ''}>${escapeHtml(labelValue)}</option>`;
                }).join('')}
            </select>
        </label>
    `;
}


function renderTagPicker({ name, selectedTags = [], editable = true }) {
    const normalizedTags = dedupeAllowedTags(selectedTags);

    return `
        <div class="tag-picker" data-tag-picker>
            <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(normalizedTags.join(', '))}">
            <div class="tag-picker-shell ${editable ? '' : 'readonly'}">
                <div class="tag-picker-chips">${renderTagPickerChips(normalizedTags, editable)}</div>
                ${editable ? `
                    <input
                        class="tag-picker-input"
                        type="text"
                        placeholder="${state.allowedTags.length ? 'Search tags...' : 'No admin tags configured'}"
                        autocomplete="off"
                        ${state.allowedTags.length ? '' : 'disabled'}
                    >
                ` : ''}
            </div>
            ${editable ? '<div class="tag-suggestion-list hidden"></div>' : ''}
        </div>
    `;
}


function renderTagPickerChips(tags, editable) {
    if (!tags.length) {
        return '<span class="panel-subtitle">No tags selected.</span>';
    }

    return tags.map((tag) => `
        <span class="filter-token">
            <span>${escapeHtml(tag)}</span>
            ${editable ? `
                <button
                    type="button"
                    class="filter-token-remove"
                    data-action="remove-tag-token"
                    data-tag="${escapeHtml(tag)}"
                    aria-label="Remove ${escapeHtml(tag)}"
                >
                    <i class="fa-solid fa-xmark"></i>
                </button>
            ` : ''}
        </span>
    `).join('');
}
    return {
        renderLeadDetailPage,
        renderLeadHistoryEntries,
        renderLeadField,
        renderLeadSelectField,
        renderTagPicker,
        renderTagPickerChips,
        renderLeadDetailUtilityRow
    };
}
