/**
 * CRM imports panel + import modal — Phase 1b extraction.
 * Callers receive API via createImportsPanel(deps).
 */
import { getImportFieldDefinitions } from '../services/crm-data-service.js';

export function createImportsPanel(deps) {
    const {
        getState,
        escapeHtml,
        formatDateTime,
        hasPermission,
        PERMISSIONS,
        renderEmptyState,
        renderLoadingState,
        renderStatTile,
        renderEmailLink,
        renderPhoneLink
    } = deps;

    const importFields = getImportFieldDefinitions();

    function renderImportsPanel() {
        const state = getState();

        if (!hasPermission(state.session, PERMISSIONS.IMPORT_LEADS)) {
            return renderEmptyState({
                title: 'Admin access required',
                copy: 'Lead import tools are available only to admin users.',
                actions: '<button class="crm-button-ghost" data-action="set-view" data-view="clients"><i class="fa-solid fa-arrow-left"></i> Back to Leads</button>'
            });
        }

        if (state.isLoading) {
            return renderLoadingState('Loading import history...');
        }

        const latestImport = state.importHistory[0];

        return `
        <div class="imports-grid">
            <section class="crm-card">
                <div class="panel-head">
                    <div>
                        <span class="crm-kicker"><i class="fa-solid fa-file-arrow-up"></i> Import tools</span>
                        <h1 class="section-title">CSV intake with duplicate controls.</h1>
                        <p class="panel-copy">
                            Upload CSV files, map columns, review duplicates by email and phone, then import them into the workspace.
                        </p>
                    </div>
                    <div class="row-actions">
                        <button class="crm-button-secondary" data-action="open-import"><i class="fa-solid fa-upload"></i> Start import</button>
                        ${hasPermission(state.session, PERMISSIONS.EXPORT_LEADS) ? '<button class="crm-button-ghost" data-action="export-clients"><i class="fa-solid fa-file-export"></i> Export current leads</button>' : ''}
                    </div>
                </div>

                <div class="meta-grid two-up" style="margin-top: 1rem;">
                    <div class="meta-list-item">
                        <i class="fa-solid fa-clone"></i>
                        <div>
                            <strong>Duplicate actions</strong>
                            <div class="panel-subtitle">Skip duplicates, replace existing records, or merge notes and tags.</div>
                        </div>
                    </div>
                    <div class="meta-list-item">
                        <i class="fa-solid fa-gauge-high"></i>
                        <div>
                            <strong>Large-list friendly</strong>
                            <div class="panel-subtitle">Pagination keeps the leads table fast with thousands of records.</div>
                        </div>
                    </div>
                </div>
            </section>

            <section class="crm-card">
                <div class="panel-head">
                    <div>
                        <h2 class="section-title">Latest import summary</h2>
                        <p class="panel-copy">${latestImport ? `Most recent file: ${escapeHtml(latestImport.sourceFileName)}` : 'No imports yet.'}</p>
                    </div>
                </div>

                ${latestImport ? `
                    <div class="stats-strip">
                        ${renderStatTile('Imported', latestImport.importedCount)}
                        ${renderStatTile('Replaced', latestImport.replacedCount)}
                        ${renderStatTile('Merged', latestImport.mergedCount)}
                        ${renderStatTile('Skipped', latestImport.skippedCount)}
                    </div>
                    <div class="panel-subtitle" style="margin-top: 1rem;">Imported ${escapeHtml(formatDateTime(latestImport.importedAt))} using <span class="inline-code">${escapeHtml(latestImport.duplicateMode)}</span>.</div>
                ` : `
                    <div class="empty-state">
                        <div>
                            <div class="empty-copy">Import history will appear here once you upload a CSV.</div>
                        </div>
                    </div>
                `}
            </section>

            <section class="crm-card">
                <div class="panel-head">
                    <div>
                        <h2 class="section-title">Import history</h2>
                        <p class="panel-copy">A running log of CSV imports and workspace updates.</p>
                    </div>
                </div>

                ${state.importHistory.length ? `
                    <div class="history-list">
                        ${state.importHistory.map((entry) => `
                            <article class="history-card">
                                <div class="history-head">
                                    <div>
                                        <div class="history-title">${escapeHtml(entry.sourceFileName)}</div>
                                        <div class="panel-subtitle">${escapeHtml(entry.type === 'seed' ? 'System import' : 'CSV import')}</div>
                                    </div>
                                    <span class="summary-chip">${escapeHtml(formatDateTime(entry.importedAt))}</span>
                                </div>
                                <div class="history-meta">
                                    <span class="metric-chip">Imported ${entry.importedCount}</span>
                                    <span class="metric-chip">Replaced ${entry.replacedCount}</span>
                                    <span class="metric-chip">Merged ${entry.mergedCount}</span>
                                    <span class="metric-chip">Skipped ${entry.skippedCount}</span>
                                    <span class="metric-chip">Failed ${entry.failedCount}</span>
                                    <span class="metric-chip">Mode ${escapeHtml(entry.duplicateMode)}</span>
                                </div>
                            </article>
                        `).join('')}
                    </div>
                ` : renderEmptyState({
                    title: 'No import history yet',
                    copy: 'When you upload a CSV, the CRM will record an import summary here.',
                    actions: '<button class="crm-button-secondary" data-action="open-import"><i class="fa-solid fa-upload"></i> Upload CSV</button>'
                })}
            </section>
        </div>
    `;
    }

    function renderImportModal() {
        const state = getState();
        const flow = state.importFlow;

        if (!flow || flow.step === 'select') {
            return `
            <div class="crm-modal">
                <div class="modal-head">
                    <div>
                        <span class="crm-kicker"><i class="fa-solid fa-file-csv"></i> CSV Import</span>
                        <h2 class="modal-title">Upload lead data</h2>
                        <p class="panel-subtitle">Review the CSV, map the fields, and import the records into the workspace.</p>
                    </div>
                    <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
                </div>

                <div class="empty-state" style="margin-top: 1rem;">
                    <div>
                        <div class="empty-copy">Choose a CSV with lead columns like name, email, phone, tags, notes, subscription type, or time zone.</div>
                        <div class="auth-actions" style="justify-content: center; margin-top: 1rem;">
                            <label class="crm-button-secondary" for="import-file-input">
                                <i class="fa-solid fa-upload"></i> Choose CSV file
                            </label>
                            <input id="import-file-input" type="file" accept=".csv,text/csv" class="hidden">
                        </div>
                    </div>
                </div>
            </div>
        `;
        }

        if (flow.step === 'loading') {
            return `
            <div class="crm-modal">
                ${renderLoadingState('Parsing CSV and preparing the import preview...')}
            </div>
        `;
        }

        if (flow.step === 'result') {
            return `
            <div class="crm-modal">
                <div class="modal-head">
                    <div>
                        <span class="crm-kicker"><i class="fa-solid fa-circle-check"></i> Import complete</span>
                        <h2 class="modal-title">${escapeHtml(flow.fileName)}</h2>
                        <p class="panel-subtitle">The CRM data has been updated and the summary was added to import history.</p>
                    </div>
                    <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
                </div>

                <div class="stats-strip">
                    ${renderStatTile('Imported', flow.result.importedCount)}
                    ${renderStatTile('Replaced', flow.result.replacedCount)}
                    ${renderStatTile('Merged', flow.result.mergedCount)}
                    ${renderStatTile('Skipped', flow.result.skippedCount)}
                </div>
                <div class="stats-strip">
                    ${renderStatTile('Failed', flow.result.failedCount)}
                    ${renderStatTile('Rows', flow.result.totalRows)}
                    ${renderStatTile('Mode', flow.duplicateMode)}
                    ${renderStatTile('When', formatDateTime(flow.result.historyEntry.importedAt))}
                </div>

                <div class="modal-actions" style="margin-top: 1.2rem;">
                    <button class="crm-button-secondary" data-action="close-modal"><i class="fa-solid fa-check"></i> Close</button>
                    <button class="crm-button-ghost" data-action="jump-to-view" data-view="admin" data-admin-tab="imports"><i class="fa-solid fa-clock-rotate-left"></i> View history</button>
                </div>
            </div>
        `;
        }

        const preview = flow.preview;
        const mappingIssues = preview.mappingIssues.unresolvedRequiredFields;

        return `
        <div class="crm-modal">
            <div class="modal-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-wand-magic-sparkles"></i> Map and review</span>
                    <h2 class="modal-title">${escapeHtml(flow.fileName)}</h2>
                    <p class="panel-subtitle">
                        ${flow.rawRows.length.toLocaleString()} rows detected. Adjust the auto-mapping if needed, then choose how duplicates should be handled.
                    </p>
                </div>
                <button class="crm-button-ghost" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <form id="import-mapping-form">
                <div class="import-grid">
                    <section class="crm-card">
                        <h3 class="section-title">Column mapping</h3>
                        <div class="mapping-grid" style="margin-top: 1rem;">
                            ${importFields.map((field) => `
                                <div class="mapping-row">
                                    <div>
                                        <div class="mapping-label">${escapeHtml(field.label)}</div>
                                        <div class="mapping-hint">${escapeHtml(field.hint)}</div>
                                    </div>
                                    <select class="crm-select" name="map-${field.key}" data-map-field="${field.key}">
                                        <option value="">Ignore this field</option>
                                        ${flow.headers.map((header) => `
                                            <option value="${escapeHtml(header)}" ${flow.mapping[field.key] === header ? 'selected' : ''}>${escapeHtml(header)}</option>
                                        `).join('')}
                                    </select>
                                </div>
                            `).join('')}
                        </div>

                        <h3 class="section-title" style="margin-top: 1.5rem;">Duplicate handling</h3>
                        <div class="auth-actions" style="margin-top: 0.75rem;">
                            ${[
                                { value: 'skip', label: 'Skip duplicates', copy: 'Keep existing records untouched.' },
                                { value: 'replace', label: 'Replace existing', copy: 'Overwrite mapped fields on duplicates.' },
                                { value: 'merge', label: 'Merge notes and tags', copy: 'Keep the record and combine notes/tags.' }
                            ].map((option) => `
                                <label class="auth-user-card" style="flex: 1; min-width: 220px;">
                                    <div class="auth-user-head">
                                        <div>
                                            <div class="auth-user-name">${escapeHtml(option.label)}</div>
                                            <div class="panel-subtitle">${escapeHtml(option.copy)}</div>
                                        </div>
                                        <input type="radio" name="duplicate-mode" value="${option.value}" ${flow.duplicateMode === option.value ? 'checked' : ''}>
                                    </div>
                                </label>
                            `).join('')}
                        </div>
                    </section>

                    <section class="crm-card">
                        <h3 class="section-title">Preview</h3>
                        <div class="stats-strip">
                            ${renderStatTile('Rows', preview.totalRows)}
                            ${renderStatTile('Valid', preview.validCount)}
                            ${renderStatTile('Duplicates', preview.duplicateCount)}
                            ${renderStatTile('Failed', preview.failedCount)}
                        </div>
                        <div class="stats-strip">
                            ${renderStatTile('File duplicates', preview.duplicateInFileCount)}
                            ${renderStatTile('Headers', flow.headers.length)}
                            ${renderStatTile('Mode', flow.duplicateMode)}
                            ${renderStatTile('Target', 'Workspace')}
                        </div>

                        ${mappingIssues.length ? `
                            <div class="crm-alert crm-alert-error" style="margin-top: 1rem;">
                                <div>${escapeHtml(mappingIssues.join(' '))}</div>
                            </div>
                        ` : ''}

                        ${preview.duplicateSamples.length ? `
                            <ul class="mini-list">
                                ${preview.duplicateSamples.map((sample) => `
                                    <li>
                                        <div class="mini-list-main">
                                            <span class="mini-list-title">Row ${sample.rowNumber}: ${escapeHtml(sample.incomingName)}</span>
                                            <span class="mini-list-meta">Possible match: ${escapeHtml(sample.existingName)}</span>
                                        </div>
                                    </li>
                                `).join('')}
                            </ul>
                        ` : '<div class="panel-subtitle" style="margin-top: 1rem;">No duplicate samples detected in the preview.</div>'}
                    </section>
                </div>

                <table class="sample-table">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Phone</th>
                            <th>Tags</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${preview.previewRecords.map((client) => `
                            <tr>
                                <td>${escapeHtml(client.fullName || 'Unnamed lead')}</td>
                                <td>${renderEmailLink(client.email, {
                                    recipientName: client.fullName || client.firstName || client.lastName || ''
                                })}</td>
                                <td>${renderPhoneLink(client.phone)}</td>
                                <td>${escapeHtml((client.tags || []).join(', ') || '—')}</td>
                                <td>${escapeHtml(client.status || 'new')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>

                <div class="modal-actions" style="margin-top: 1rem;">
                    <button class="crm-button-ghost" type="button" data-action="reset-import"><i class="fa-solid fa-arrow-left"></i> Choose another file</button>
                    <button class="crm-button" type="button" data-action="confirm-import">
                        <i class="fa-solid fa-cloud-arrow-up"></i> Import ${preview.validCount.toLocaleString()} valid rows
                    </button>
                </div>
            </form>
        </div>
    `;
    }

    return {
        renderImportsPanel,
        renderImportModal
    };
}