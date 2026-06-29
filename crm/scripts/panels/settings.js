import { CALL_PREFERENCE_OPTIONS, GOOGLE_VOICE_HELP_URL } from '../core/constants.js';

export function createSettingsPanel(deps) {
    const {
        getState,
        escapeHtml,
        formatDateTime,
        hasPermission,
        PERMISSIONS,
        isAdminSession,
        getWorkspaceDisplayCount,
        getSettingsSectionDefinitions,
        getValidSettingsSection,
        getRoleLabel,
        getCurrentCallPreference,
        normalizeCallPreference,
        getCallPreferenceLabel,
        getPersonalMailboxSender,
        getSupportMailboxSender,
        buildMailboxSignatureEditorSender,
        normalizeMailboxKind,
        getSignatureModeLabel,
        renderMailboxSignatureBuilder
    } = deps;

    function renderCallPreferenceSettingsCard() {
        const currentPreference = getCurrentCallPreference();
        const isGoogleVoice = normalizeCallPreference(currentPreference) === 'google_voice';

        return `
        <div class="crm-settings-stage-grid crm-settings-stage-grid-two">
            <section class="crm-settings-card crm-settings-card-compact">
                <div class="crm-settings-card-head">
                    <div class="crm-settings-card-title">
                        <span class="crm-settings-card-icon"><i class="fa-solid fa-phone-volume"></i></span>
                        <div><h2>Calling overview</h2></div>
                    </div>
                </div>

                <div class="crm-settings-quick-stats crm-settings-quick-stats-compact">
                    <div class="crm-settings-quick-stat">
                        <span>Default mode</span>
                        <strong>${escapeHtml(getCallPreferenceLabel(currentPreference))}</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Desktop support</span>
                        <strong>Chrome, Edge, Firefox</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Mobile</span>
                        <strong>Native phone flow</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Browser handoff</span>
                        <strong>${escapeHtml(isGoogleVoice ? 'Google Voice web' : 'System tel links')}</strong>
                    </div>
                </div>

                <div class="crm-settings-support-note">Google Voice remains desktop-first. On mobile, the CRM keeps using your device's normal calling behavior and your phone app settings decide whether Google Voice or your carrier handles the call.</div>
            </section>

            <section class="crm-settings-card crm-settings-card-compact">
                <div class="crm-settings-subcard-head">
                    <div>
                        <strong>Default call routing</strong>
                        <span>Update the behavior without leaving Settings.</span>
                    </div>
                </div>
                <form id="call-preference-form" class="crm-mailbox-form crm-settings-inline-form">
                    <div class="crm-settings-field-grid crm-settings-field-grid-compact">
                        <label class="crm-settings-field crm-settings-field-full">
                            <span class="form-label">Call routing</span>
                            <select class="crm-select" name="callPreference">
                                ${CALL_PREFERENCE_OPTIONS.map((option) => `
                                    <option value="${escapeHtml(option.value)}" ${option.value === currentPreference ? 'selected' : ''}>${escapeHtml(option.label)}</option>
                                `).join('')}
                            </select>
                            <span class="panel-subtitle">Google Voice mode opens Google Voice directly on desktop, so make sure the correct Google account is already signed in inside your browser.</span>
                        </label>
                    </div>

                    <div class="settings-actions crm-settings-action-row crm-settings-inline-actions" data-inline-feedback-container="call-preference-form">
                        <button class="crm-button-secondary" type="submit">
                            <i class="fa-solid fa-phone"></i> Save calling preference
                        </button>
                        <a class="crm-button-ghost" href="${GOOGLE_VOICE_HELP_URL}" target="_blank" rel="noreferrer">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i> Google Voice setup
                        </a>
                    </div>
                </form>
            </section>
        </div>
    `;
    }

    function renderMailboxSettingsSection({
        mailboxKind = 'personal',
        title = 'Mailbox',
        icon = 'fa-envelope',
        sender = null,
        editorSender = null,
        formId = '',
        senderNameLabel = 'Sender name',
        senderNameValue = '',
        senderEmailLabel = 'Sender email',
        senderEmailValue = '',
        senderEmailReadOnly = false,
        senderEmailHint = '',
        smtpUsernameValue = '',
        saveButtonLabel = 'Save mailbox',
        supportNote = '',
        emptyStatusLabel = 'Not connected'
    } = {}) {
        const state = getState();
        const normalizedMailboxKind = normalizeMailboxKind(mailboxKind);
        const isExpanded = state.expandedMailboxEditorKind === normalizedMailboxKind;
        const statusLabel = sender ? (normalizedMailboxKind === 'support' ? 'Configured' : 'Connected') : emptyStatusLabel;
        const editorDisplayName = editorSender?.senderName || senderNameValue;
        const editorDisplayEmail = editorSender?.senderEmail || senderEmailValue;

        return `
        <div class="crm-settings-stage-stack">
            <section class="crm-settings-card crm-settings-card-compact crm-settings-mailbox-summary">
                <div class="crm-settings-card-head">
                    <div class="crm-settings-card-title">
                        <span class="crm-settings-card-icon"><i class="fa-solid ${escapeHtml(icon)}"></i></span>
                        <div><h2>${escapeHtml(title)}</h2></div>
                    </div>
                    <button
                        class="crm-button-secondary crm-settings-card-toggle"
                        type="button"
                        data-action="toggle-mailbox-editor"
                        data-mailbox-kind="${escapeHtml(normalizedMailboxKind)}"
                    >
                        <i class="fa-solid ${isExpanded ? 'fa-chevron-up' : (sender ? 'fa-pen-to-square' : 'fa-plug-circle-check')}"></i>
                        ${escapeHtml(isExpanded ? 'Collapse editor' : (sender ? 'Edit mailbox' : 'Connect mailbox'))}
                    </button>
                </div>

                <div class="crm-settings-quick-stats crm-settings-quick-stats-compact">
                    <div class="crm-settings-quick-stat">
                        <span>Status</span>
                        <strong>${escapeHtml(statusLabel)}</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Sender</span>
                        <strong>${escapeHtml(sender?.senderEmail || senderEmailValue || 'Not available')}</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Last verified</span>
                        <strong>${escapeHtml(sender?.lastVerifiedAt ? formatDateTime(sender.lastVerifiedAt) : 'Not yet')}</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Signature</span>
                        <strong>${escapeHtml(sender ? getSignatureModeLabel(sender.signatureMode || 'template') : 'Not set')}</strong>
                    </div>
                </div>

                ${supportNote ? `<div class="crm-settings-support-note">${escapeHtml(supportNote)}</div>` : ''}
            </section>

            ${isExpanded ? `
                <section class="crm-settings-card crm-settings-card-compact crm-settings-mailbox-editor-card">
                    <form id="${escapeHtml(formId)}" class="crm-mailbox-form crm-settings-mailbox-form">
                        <div class="crm-mailbox-editor-layout">
                            <section class="crm-settings-subcard">
                                <div class="crm-settings-subcard-head">
                                    <div>
                                        <strong>Mailbox credentials</strong>
                                        <span>Stored securely and verified before the mailbox is saved.</span>
                                    </div>
                                </div>

                                <div class="crm-settings-field-grid crm-settings-field-grid-compact">
                                    <label class="crm-settings-field">
                                        <span class="form-label">${escapeHtml(senderNameLabel)}</span>
                                        <input class="crm-input" name="senderName" value="${escapeHtml(senderNameValue)}" placeholder="Your full name" required>
                                    </label>
                                    <label class="crm-settings-field">
                                        <span class="form-label">${escapeHtml(senderEmailLabel)}</span>
                                        <input
                                            class="crm-input"
                                            name="${senderEmailReadOnly ? 'senderEmailDisplay' : 'senderEmail'}"
                                            type="${senderEmailReadOnly ? 'text' : 'email'}"
                                            value="${escapeHtml(senderEmailValue)}"
                                            placeholder="support@company.com"
                                            ${senderEmailReadOnly ? 'readonly' : 'required'}
                                        >
                                        ${senderEmailHint ? `<span class="panel-subtitle">${escapeHtml(senderEmailHint)}</span>` : ''}
                                    </label>
                                    <label class="crm-settings-field">
                                        <span class="form-label">SMTP username</span>
                                        <input class="crm-input" name="smtpUsername" value="${escapeHtml(smtpUsernameValue)}" placeholder="your.name@company.com" required>
                                    </label>
                                    <label class="crm-settings-field">
                                        <span class="form-label">Mailbox password</span>
                                        <input class="crm-input" name="smtpPassword" type="password" placeholder="${sender ? 'Leave blank to keep current password' : 'Enter mailbox password'}" ${sender ? '' : 'required'}>
                                        <span class="panel-subtitle">Leave blank to keep the current secret. We re-verify the mailbox whenever you update it.</span>
                                    </label>
                                </div>
                            </section>

                            <section class="crm-settings-subcard crm-settings-subcard-signature">
                                <div class="crm-settings-subcard-head">
                                    <div>
                                        <strong>Email signature</strong>
                                        <span>Compact builder with grouped fields, thumbnail assets, and a bounded live preview.</span>
                                    </div>
                                </div>
                                ${renderMailboxSignatureBuilder({
                                    mailboxKind: normalizedMailboxKind,
                                    sender: editorSender,
                                    senderName: editorDisplayName,
                                    senderEmail: editorDisplayEmail
                                })}
                            </section>
                        </div>

                        <div class="settings-actions crm-settings-action-row crm-settings-editor-footer" data-inline-feedback-container="${escapeHtml(formId)}">
                            <button class="crm-button-secondary" type="submit">
                                <i class="fa-solid ${normalizedMailboxKind === 'support' ? 'fa-shield-heart' : 'fa-plug-circle-check'}"></i> ${escapeHtml(saveButtonLabel)}
                            </button>
                            <button class="crm-button-ghost" type="button" data-action="toggle-mailbox-editor" data-mailbox-kind="${escapeHtml(normalizedMailboxKind)}">
                                Close editor
                            </button>
                        </div>
                    </form>
                </section>
            ` : ''}
        </div>
    `;
    }

    function renderPersonalMailboxSettingsCard() {
        const state = getState();
        const personalSender = getPersonalMailboxSender();
        const personalEditorSender = buildMailboxSignatureEditorSender(
            'personal',
            personalSender,
            personalSender?.senderName || state.session.name || '',
            personalSender?.senderEmail || state.session.email || ''
        );

        return renderMailboxSettingsSection({
            mailboxKind: 'personal',
            title: 'My mailbox',
            icon: 'fa-envelope-circle-check',
            sender: personalSender,
            editorSender: personalEditorSender,
            formId: 'personal-mailbox-form',
            senderNameLabel: 'Sender name',
            senderNameValue: personalEditorSender?.senderName || personalSender?.senderName || state.session.name || '',
            senderEmailLabel: 'Sender email',
            senderEmailValue: state.session.email || '',
            senderEmailReadOnly: true,
            senderEmailHint: 'Personal mailbox sends are locked to your CRM profile email.',
            smtpUsernameValue: personalSender?.senderEmail || state.session.email || '',
            saveButtonLabel: personalSender ? 'Update mailbox' : 'Connect mailbox',
            supportNote: 'Your saved signature is added automatically to outgoing email from this mailbox.'
        });
    }

    function renderSupportMailboxSettingsCard() {
        const state = getState();

        if (!isAdminSession(state.session)) {
            return '';
        }

        const supportSender = getSupportMailboxSender();
        const supportEditorSender = buildMailboxSignatureEditorSender(
            'support',
            supportSender,
            supportSender?.senderName || 'Support Team',
            supportSender?.senderEmail || ''
        );

        return renderMailboxSettingsSection({
            mailboxKind: 'support',
            title: 'Support mailbox',
            icon: 'fa-headset',
            sender: supportSender,
            editorSender: supportEditorSender,
            formId: 'support-mailbox-form',
            senderNameLabel: 'Support sender name',
            senderNameValue: supportEditorSender?.senderName || supportSender?.senderName || 'Support Team',
            senderEmailLabel: 'Support sender email',
            senderEmailValue: supportEditorSender?.senderEmail || supportSender?.senderEmail || '',
            senderEmailReadOnly: false,
            senderEmailHint: 'Support users can send from this inbox after an admin configures it.',
            smtpUsernameValue: supportSender?.senderEmail || '',
            saveButtonLabel: supportSender ? 'Update support inbox' : 'Connect support inbox',
            supportNote: 'Only admin users can update the support mailbox. Support users can send from it once it is configured.',
            emptyStatusLabel: 'Not configured'
        });
    }

    function renderSettingsAccountSection({ leadCount = 0, memberCount = 0 } = {}) {
        const state = getState();

        return `
        <section class="crm-settings-card crm-settings-card-compact">
            <div class="crm-settings-card-head">
                <div class="crm-settings-card-title">
                    <span class="crm-settings-card-icon"><i class="fa-solid fa-user-shield"></i></span>
                    <div><h2>Account</h2></div>
                </div>
            </div>

            <div class="crm-settings-quick-stats crm-settings-quick-stats-compact">
                <div class="crm-settings-quick-stat">
                    <span>Signed in as</span>
                    <strong>${escapeHtml(state.session.name)}</strong>
                </div>
                <div class="crm-settings-quick-stat">
                    <span>Access level</span>
                    <strong>${escapeHtml(getRoleLabel(state.session.role))}</strong>
                </div>
                <div class="crm-settings-quick-stat">
                    <span>Lead inventory</span>
                    <strong>${leadCount.toLocaleString()}</strong>
                </div>
                <div class="crm-settings-quick-stat">
                    <span>Member inventory</span>
                    <strong>${memberCount.toLocaleString()}</strong>
                </div>
            </div>

            <div class="crm-settings-field-grid crm-settings-field-grid-compact">
                <label class="crm-settings-field">
                    <span class="form-label">Email</span>
                    <div class="crm-settings-field-value">${escapeHtml(state.session.email || 'Not available')}</div>
                </label>
                <label class="crm-settings-field">
                    <span class="form-label">Workspace session</span>
                    <div class="crm-settings-field-value">${escapeHtml(isAdminSession(state.session) ? 'Admin maintenance enabled' : 'Sales workspace session')}</div>
                </label>
            </div>

            <div class="settings-actions crm-settings-action-row crm-settings-inline-actions">
                <button class="crm-button" data-action="logout"><i class="fa-solid fa-right-from-bracket"></i> Logout</button>
            </div>
        </section>
    `;
    }

    function renderWorkspaceToolsSettingsSection({ leadCount = 0, memberCount = 0, canManageSettings = false, canExport = false } = {}) {
        return `
        <div class="crm-settings-stage-grid crm-settings-stage-grid-two">
            <section class="crm-settings-card crm-settings-card-compact">
                <div class="crm-settings-card-head">
                    <div class="crm-settings-card-title">
                        <span class="crm-settings-card-icon"><i class="fa-solid fa-file-export"></i></span>
                        <div><h2>Exports</h2></div>
                    </div>
                </div>

                <div class="crm-settings-quick-stats crm-settings-quick-stats-compact">
                    <div class="crm-settings-quick-stat">
                        <span>Lead inventory</span>
                        <strong>${leadCount.toLocaleString()}</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Member inventory</span>
                        <strong>${memberCount.toLocaleString()}</strong>
                    </div>
                </div>

                <div class="settings-actions crm-settings-action-row crm-settings-inline-actions">
                    ${canExport ? '<button class="crm-button-secondary" data-action="export-clients"><i class="fa-solid fa-file-export"></i> Export CSV</button>' : ''}
                </div>
                <div class="crm-settings-support-note">${canExport ? 'Exports mirror the current CRM workspace so your team can work from the latest snapshot.' : 'Export access is reserved for admin sessions.'}</div>
            </section>

            <section class="crm-settings-card crm-settings-card-compact">
                <div class="crm-settings-card-head">
                    <div class="crm-settings-card-title">
                        <span class="crm-settings-card-icon"><i class="fa-solid fa-globe"></i></span>
                        <div><h2>Time zone automation</h2></div>
                    </div>
                </div>

                <div class="crm-settings-quick-stats crm-settings-quick-stats-compact">
                    <div class="crm-settings-quick-stat">
                        <span>Lead inventory</span>
                        <strong>${leadCount.toLocaleString()}</strong>
                    </div>
                    <div class="crm-settings-quick-stat">
                        <span>Mode</span>
                        <strong>Auto + manual</strong>
                    </div>
                </div>

                <div class="settings-actions crm-settings-action-row crm-settings-inline-actions">
                    ${canManageSettings ? '<button class="crm-button-secondary" data-action="backfill-time-zones"><i class="fa-solid fa-rotate"></i> Backfill time zones</button>' : ''}
                </div>
                <div class="crm-settings-support-note">${canManageSettings ? 'Manual overrides stay untouched. Non-overridden leads are normalized to the shared CRM time zone labels.' : 'Only admin users can run the time zone backfill.'}</div>
            </section>

            <section class="crm-settings-card crm-settings-card-compact crm-settings-card-danger crm-settings-card-full">
                <div class="crm-settings-card-head">
                    <div class="crm-settings-card-title">
                        <span class="crm-settings-card-icon"><i class="fa-solid fa-triangle-exclamation"></i></span>
                        <div><h2>Danger zone</h2></div>
                    </div>
                </div>

                <div class="settings-actions crm-settings-action-row crm-settings-inline-actions">
                    ${canManageSettings ? `
                        <button class="crm-button-danger" data-action="open-clear-confirm">
                            <i class="fa-solid fa-trash"></i> Clear all data
                        </button>
                    ` : ''}
                </div>
                <div class="crm-settings-support-note">${canManageSettings ? 'You will need to type CLEAR in the confirmation step before the reset can proceed.' : 'Only admin users can reset the workspace.'}</div>
            </section>
        </div>
    `;
    }

    function renderSettingsStageContent(sectionId, context = {}) {
        if (sectionId === 'calling') {
            return renderCallPreferenceSettingsCard();
        }

        if (sectionId === 'personal_mailbox') {
            return renderPersonalMailboxSettingsCard();
        }

        if (sectionId === 'support_mailbox') {
            return renderSupportMailboxSettingsCard();
        }

        if (sectionId === 'workspace_tools') {
            return renderWorkspaceToolsSettingsSection(context);
        }

        return renderSettingsAccountSection(context);
    }

    function renderSettingsPanel() {
        const state = getState();
        const leadCount = getWorkspaceDisplayCount('leads', { ignoreSearch: true, ignoreFilters: true });
        const memberCount = getWorkspaceDisplayCount('members', { ignoreSearch: true, ignoreFilters: true });
        const canManageSettings = hasPermission(state.session, PERMISSIONS.MANAGE_SETTINGS);
        const canExport = hasPermission(state.session, PERMISSIONS.EXPORT_LEADS);
        const settingsSections = getSettingsSectionDefinitions(leadCount, memberCount);
        const selectedSection = getValidSettingsSection(state.selectedSettingsSection);
        state.selectedSettingsSection = selectedSection;
        const activeSection = settingsSections.find((section) => section.id === selectedSection) || settingsSections[0];

        return `
        <div class="settings-grid crm-settings-page">
            <div class="crm-settings-shell">
                <aside class="crm-settings-rail">
                    <nav class="crm-settings-nav-card" aria-label="Settings sections">
                        ${settingsSections.map((section) => {
                            const isActive = section.id === selectedSection;
                            return `
                                <button
                                    class="crm-settings-nav-button ${isActive ? 'is-active' : ''}"
                                    type="button"
                                    data-action="select-settings-section"
                                    data-settings-section="${escapeHtml(section.id)}"
                                >
                                    <span class="crm-settings-nav-button-copy">
                                        <strong>${escapeHtml(section.label)}</strong>
                                    </span>
                                </button>
                            `;
                        }).join('')}
                    </nav>
                </aside>

                <section class="crm-settings-main">
                    <section class="crm-settings-mobile-nav" aria-label="Settings section selector">
                        <label class="crm-settings-mobile-nav-label" for="crm-settings-section-select">Section</label>
                        <select
                            id="crm-settings-section-select"
                            class="crm-select crm-settings-section-select"
                            data-settings-section-select
                            aria-label="Choose settings section"
                        >
                            ${settingsSections.map((section) => `
                                <option value="${escapeHtml(section.id)}" ${section.id === selectedSection ? 'selected' : ''}>${escapeHtml(section.label)}</option>
                            `).join('')}
                        </select>
                    </section>

                    <section class="crm-settings-stage-header">
                        <h2>${escapeHtml(activeSection?.label || 'Settings')}</h2>
                    </section>

                    <div class="crm-settings-stage-body">
                        ${renderSettingsStageContent(selectedSection, {
                            leadCount,
                            memberCount,
                            canManageSettings,
                            canExport
                        })}
                    </div>
                </section>
            </div>
        </div>
    `;
    }

    return {
        renderSettingsPanel
    };
}