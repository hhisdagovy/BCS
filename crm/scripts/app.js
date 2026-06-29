import { buildAutoMapping, parseCsvText } from './import/csv-utils.js';
import {
    CRM_STATUS_OPTIONS,
    CRM_TIME_ZONE_OPTIONS,
    getImportFieldDefinitions
} from './services/crm-data-service.js';
import { SupabaseAuthService } from './services/supabase-auth-service.js';
import { SupabaseCrmDataService } from './services/supabase-crm-data-service.js';
import {
    PERMISSIONS,
    canEditLeadField,
    canEditNoteEntry,
    canEnterLeadEditMode,
    canManageSavedFilter as canManageSavedFilterForSession,
    hasPermission,
    isAdminSession,
    isSalesWorkspaceSession,
    isSeniorRepSession
} from './services/permissions.js';
import { SupabaseSavedFilterService } from './services/supabase-saved-filter-service.js';
import {
    dedupeStrings,
    downloadTextFile,
    escapeHtml,
    extractAreaCode,
    formatDate,
    formatDateTime,
    isToday,
    normalizePhone,
    parseAreaCodes,
    parseMultiValueList,
    parseTags,
    normalizeWhitespace,
    titleCase,
    truncate
} from './utils/formatters.js';
import {
    ADMIN_TABS,
    createDefaultCalendarClientPickerState,
    createDefaultCalendarState,
    createDefaultEmailComposerState,
    createDefaultEmailWorkspaceState,
    createDefaultFilterAccordionState,
    createDefaultFilters,
    createDefaultMailboxSignatureDraftState,
    createDefaultSettingsUiState,
    createEmptyWorkspaceResult,
    createEmptyWorkspaceSummary,
    getDateKey,
    getMonthCursorValue,
    getValidAdminTab
} from './core/state-defaults.js';
import {
    createWorkspaceCache,
    visibleClientsCache
} from './core/workspace-cache.js';
import { createClientsPanel } from './panels/clients.js';
import { createLeadDetailPanel } from './panels/lead-detail.js';
import { createAdminPanel } from './panels/admin.js';
import { createImportsPanel } from './panels/imports.js';
import {
    ADVANCED_SUBSCRIPTION_TYPE_FILTER_OPTIONS,
    CALENDAR_DAY_LABELS,
    CALENDAR_EVENT_STATUS_OPTIONS,
    CALENDAR_EVENT_VISIBILITY_OPTIONS,
    CALL_PREFERENCE_OPTIONS,
    DEFAULT_LEAD_COLUMNS,
    DEFAULT_MULTI_FILTER_SECTION_KEY,
    GOOGLE_VOICE_HELP_URL,
    GOOGLE_VOICE_WEB_CALL_BASE_URL,
    LEAD_COLUMNS,
    LEAD_COLUMN_KEYS,
    LEAD_COLUMN_LOOKUP,
    MULTI_FILTER_CONFIG,
    MULTI_FILTER_LOOKUP,
    NAME_COLUMN_KEYS,
    SEARCH_SUGGESTION_DEBOUNCE_MS,
    WORKSPACE_PAGE_SIZES,
    WORKSPACE_UI_STATE_STORAGE_KEY,
    WORKSPACE_VIEWS
} from './core/constants.js';
import { createBootstrap } from './core/bootstrap.js';
import { createShell } from './core/shell.js';
import { createCrmState } from './core/state.js';
import { createWorkspaceUi } from './core/workspace-ui.js';
import { createOverviewPanel } from './panels/overview.js';
import { createSettingsPanel } from './panels/settings.js';
import { createCalendarPanel } from './panels/calendar.js';
import { createEmailPanel } from './panels/email.js';
import { createRenderPrimitives } from './render/primitives.js';
import { createSharedRender } from './render/shared.js';
import { createClickDelegation } from './events/delegation.js';

const authService = new SupabaseAuthService();
const dataService = new SupabaseCrmDataService();
const savedFilterService = new SupabaseSavedFilterService();
const importFields = getImportFieldDefinitions();

const refs = {
    authGate: document.getElementById('auth-gate'),
    shell: document.getElementById('crm-shell'),
    sidebar: document.getElementById('crm-sidebar'),
    topbar: document.getElementById('crm-topbar'),
    overviewPanel: document.getElementById('crm-overview-panel'),
    calendarPanel: document.getElementById('crm-calendar-panel'),
    emailPanel: document.getElementById('crm-email-panel'),
    clientsPanel: document.getElementById('crm-clients-panel'),
    membersPanel: document.getElementById('crm-members-panel'),
    adminPanel: document.getElementById('crm-admin-panel'),
    leadDetailPanel: document.getElementById('crm-lead-detail-panel'),
    importsPanel: document.getElementById('crm-imports-panel'),
    settingsPanel: document.getElementById('crm-settings-panel'),
    drawer: document.getElementById('crm-drawer'),
    modalLayer: document.getElementById('crm-modal-layer')
};


const state = createCrmState(authService, normalizeFilterState);

const {
    restorePersistedWorkspaceUiState,
    persistWorkspaceUiState
} = createWorkspaceUi({
    getState: () => state,
    normalizeFilterState
});

restorePersistedWorkspaceUiState();

let noticeTimer = null;
const inlineFeedbackTimers = new Map();
let workspaceRefreshTimer = null;
let searchSuggestionsTimer = null;
let searchSuggestionsRequestId = 0;
let calendarClientSuggestionsTimer = null;
let calendarClientSuggestionsRequestId = 0;
let calendarClientFocusRestorePending = false;
let emailWorkspaceAutoRefreshTimer = null;
let emailComposePreviewTimer = null;
let emailVisibilitySyncTimer = null;

let renderClientsPanel;
let getVisibleLeadColumns;
let getUnassignedLeadRows;
let isFilterFieldActive;
let renderLeadDetailPage;
let renderLeadHistoryEntries;
let renderLeadSelectField;
let renderTagPicker;
let renderTagPickerChips;

let render;
let syncShellState;
let setSidebarOpen;
let refreshData;
let bootstrap;

let renderLoadingState;
let renderEmptyState;
let renderStatTile;
let renderSidebar;
let renderTopbar;
let renderDrawer;
let renderModal;

let renderOverviewPanel;
let scheduleCountUpAnimations;
let overviewPanelRenderer;
let importsPanelRenderer;
let adminPanelRenderer;

let renderSettingsPanel;
let settingsPanelRenderer;

let renderCalendarPage;
let renderCalendarEventList;
let renderCalendarEventDrawer;
let getMonthCursorDate;
let getCalendarSelectedDate;
let getCalendarEventById;
let canManageCalendarEvent;
let parseDateKey;
let captureCalendarEventDraft;
let preserveCalendarEventDraft;
let syncCalendarClientPicker;
let syncCalendarClientPickerFromDrawerContext;
let focusCalendarClientSearchInput;
let applyCalendarClientSuggestionSelection;
let queueCalendarClientSuggestions;

let renderEmailWorkspacePage;
let renderMailboxSignatureBuilder;
let normalizeSignatureModeValue;
let normalizeSignatureTemplateDraft;
let normalizeEmailBodyForDisplay;
let buildReplyRecipientList;
let buildReplySubject;
let collectSignatureDraftFromForm;
let collectSignatureTemplateFromForm;
let getSignatureAssetFeedbackKey;
let setSignatureAssetPreview;
let setSignatureEditorMode;
let setSignatureEditorActiveTab;
let setSignatureEditorActiveSubpanel;
let setSignaturePreviewVisibility;
let updateSignatureEditorPreview;
let clearSignatureAsset;
let getSignatureModeLabel;

function shouldUseLocalWorkspaceFiltering(filters = state.filters) {
    return Array.isArray(filters?.multi?.timeZones) && filters.multi.timeZones.length > 0;
}

function isAssignedLeadsView(view = state.currentView) {
    return view === 'assigned-leads';
}

function isLeadsWorkspaceView(view = state.currentView) {
    return view === 'clients' || view === 'assigned-leads';
}

function isWorkspaceListView(view = state.currentView) {
    return isLeadsWorkspaceView(view) || view === 'members';
}

function getWorkspaceContextView(scope = getDefaultScopeForView()) {
    if (scope === 'members') {
        return 'members';
    }

    if (isLeadsWorkspaceView(state.currentView)) {
        return state.currentView;
    }

    return state.lastWorkspaceView === 'assigned-leads' ? 'assigned-leads' : 'clients';
}

function getLeadAssignmentStateForScope(scope = getDefaultScopeForView()) {
    if (scope === 'members' || !hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
        return 'all';
    }

    return getWorkspaceContextView(scope) === 'assigned-leads' ? 'assigned' : 'unassigned';
}

const {
    buildWorkspacePageCacheKey,
    getCachedWorkspacePage,
    setCachedWorkspacePage,
    clearVisibleClientsCache,
    pruneClientCache,
    clearWorkspacePageCache,
    invalidateWorkspacePageCache,
    getWorkspaceSummaryCount,
    updateWorkspaceSummaryCount,
    canUpdateWorkspaceSummaryFromActivePage
} = createWorkspaceCache({
    getState: () => state,
    getLeadAssignmentStateForScope,
    normalizeWhitespace,
    normalizeFilterState
});

function getPublicAuthMessage(message, fallback) {
    const normalized = String(message ?? '').trim();

    if (!normalized) {
        return fallback;
    }

    const lower = normalized.toLowerCase();

    if (lower.includes('invalid login credentials')) {
        return 'Invalid email or password. Please try again.';
    }

    if (lower.includes('email not confirmed')) {
        return 'Your account needs to be confirmed before you can sign in.';
    }

    if (
        lower.includes('supabase')
        || lower.includes('session')
        || lower.includes('auth user')
        || lower.includes('profile row')
        || lower.includes('rls policy')
    ) {
        return fallback;
    }

    return normalized;
}

function buildAuthRefreshKey({ session, authUser, profile }) {
    return JSON.stringify({
        sessionId: String(session?.id ?? ''),
        sessionRole: String(session?.role ?? ''),
        sessionCallPreference: String(session?.callPreference ?? ''),
        authUserId: String(authUser?.id ?? ''),
        profileId: String(profile?.id ?? ''),
        profileRole: String(profile?.role ?? ''),
        profileActive: profile?.isActive !== false,
        profileCallPreference: String(profile?.callPreference ?? '')
    });
}

function shouldRefreshWorkspaceForAuthEvent({ event, previousAuthKey, nextAuthKey }) {
    if (!state.workspaceLoaded) {
        return true;
    }

    if (!previousAuthKey || previousAuthKey !== nextAuthKey) {
        return true;
    }

    return event === 'USER_UPDATED';
}

function applyWorkspaceMetadataSnapshot({
    importHistory = [],
    allowedTags = [],
    tagDefinitions = [],
    dispositionDefinitions = [],
    mailboxSenders = [],
    workspaceSummary = createEmptyWorkspaceSummary()
} = {}) {
    state.allowedTags = allowedTags;
    state.tagDefinitions = tagDefinitions;
    state.dispositionDefinitions = dispositionDefinitions;
    state.mailboxSenders = mailboxSenders;
    state.importHistory = importHistory;
    state.emailWorkspace.mailboxes = [];
    state.emailWorkspace.syncStatus = [];
    state.emailWorkspace.initialized = false;
    state.workspaceSummary = {
        leadCount: Number(workspaceSummary.leadCount) || 0,
        memberCount: Number(workspaceSummary.memberCount) || 0
    };
    state.clientCacheMode = 'partial';
    pruneClientCache();
    clearVisibleClientsCache();
    if (normalizeWhitespace(state.filters.tag).toLowerCase() !== 'all' && !getActiveTagLabels().some((tag) => tag.toLowerCase() === state.filters.tag.toLowerCase())) {
        state.filters.tag = 'all';
    }
    if (state.editingTagDefinitionId && !state.tagDefinitions.some((definition) => definition.id === state.editingTagDefinitionId)) {
        state.editingTagDefinitionId = null;
    }
    if (state.editingDispositionDefinitionId && !state.dispositionDefinitions.some((definition) => definition.id === state.editingDispositionDefinitionId)) {
        state.editingDispositionDefinitionId = null;
    }
    state.selectedLeadIds = state.selectedLeadIds.filter((clientId) => Boolean(getAccessibleClientById(clientId)));
}

function applyFullClientDataSnapshot({
    clients = [],
    importHistory = [],
    allowedTags = [],
    tagDefinitions = [],
    dispositionDefinitions = [],
    mailboxSenders = []
} = {}) {
    state.clients = clients;
    state.allowedTags = allowedTags;
    state.tagDefinitions = tagDefinitions;
    state.dispositionDefinitions = dispositionDefinitions;
    state.mailboxSenders = mailboxSenders;
    state.importHistory = importHistory;
    state.emailWorkspace.mailboxes = [];
    state.emailWorkspace.syncStatus = [];
    state.emailWorkspace.initialized = false;
    state.workspaceSummary = {
        leadCount: clients.filter((client) => client.lifecycleType !== 'member').length,
        memberCount: clients.filter((client) => client.lifecycleType === 'member').length
    };
    state.clientCacheMode = 'full';
    clearVisibleClientsCache();
    if (normalizeWhitespace(state.filters.tag).toLowerCase() !== 'all' && !getActiveTagLabels().some((tag) => tag.toLowerCase() === state.filters.tag.toLowerCase())) {
        state.filters.tag = 'all';
    }
    if (state.editingTagDefinitionId && !state.tagDefinitions.some((definition) => definition.id === state.editingTagDefinitionId)) {
        state.editingTagDefinitionId = null;
    }
    if (state.editingDispositionDefinitionId && !state.dispositionDefinitions.some((definition) => definition.id === state.editingDispositionDefinitionId)) {
        state.editingDispositionDefinitionId = null;
    }
    state.selectedLeadIds = state.selectedLeadIds.filter((clientId) => Boolean(getAccessibleClientById(clientId)));
}

async function loadFullClientDataset() {
    if (!state.session || state.clientCacheMode === 'full') {
        return;
    }

    state.isLoading = true;
    render();

    try {
        applyFullClientDataSnapshot(await dataService.initialize());
    } catch (error) {
        flashNotice(error.message || 'Unable to load the full CRM dataset.', 'error');
    } finally {
        state.isLoading = false;
        render();
    }
}

function buildCalendarLoadRange(anchorDate = getMonthCursorDate()) {
    return {
        rangeStart: new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 12, 1, 0, 0, 0, 0).toISOString(),
        rangeEnd: new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 13, 0, 23, 59, 59, 999).toISOString()
    };
}

async function refreshCalendarEvents({ anchorDate = getMonthCursorDate(), force = false, renderWhileLoading = false } = {}) {
    if (!state.session || typeof dataService.listCalendarEvents !== 'function') {
        state.calendar.events = [];
        state.calendar.isLoading = false;
        return;
    }

    const range = buildCalendarLoadRange(anchorDate);

    if (
        !force
        && state.calendar.rangeStart === range.rangeStart
        && state.calendar.rangeEnd === range.rangeEnd
        && Array.isArray(state.calendar.events)
        && state.calendar.events.length
    ) {
        return;
    }

    state.calendar.isLoading = true;
    if (renderWhileLoading) {
        renderPanels();
    }

    try {
        state.calendar.events = await dataService.listCalendarEvents(range);
        state.calendar.rangeStart = range.rangeStart;
        state.calendar.rangeEnd = range.rangeEnd;
    } finally {
        state.calendar.isLoading = false;
        if (renderWhileLoading) {
            renderPanels();
        }
    }
}

async function ensureCalendarEventsForDate(anchorDate) {
    const date = anchorDate instanceof Date ? anchorDate : new Date(anchorDate);

    if (Number.isNaN(date.getTime())) {
        return;
    }

    const selectedTime = date.getTime();
    const rangeStartTime = Date.parse(state.calendar.rangeStart || 0);
    const rangeEndTime = Date.parse(state.calendar.rangeEnd || 0);

    if (!rangeStartTime || !rangeEndTime || selectedTime < rangeStartTime || selectedTime > rangeEndTime) {
        await refreshCalendarEvents({ anchorDate: date, force: true, renderWhileLoading: false });
    }
}

async function loadLeadCalendarEvents(leadId, { force = false } = {}) {
    const normalizedLeadId = normalizeWhitespace(leadId);

    if (!normalizedLeadId || typeof dataService.listLeadCalendarEvents !== 'function') {
        return [];
    }

    if (!force && Array.isArray(state.calendar.leadEventsByLeadId[normalizedLeadId])) {
        return state.calendar.leadEventsByLeadId[normalizedLeadId];
    }

    const events = await dataService.listLeadCalendarEvents(normalizedLeadId);
    state.calendar.leadEventsByLeadId[normalizedLeadId] = events;
    return events;
}

function renderAuthGate() {
    const isCheckingSession = !state.authResolved;
    const isAuthenticating = state.authSubmitting;

    return `
        <div class="login-wrapper">
            <div class="login-container">
                <div class="login-inner">
                    <div class="login-header">
                        <div class="login-brand">
                            <img src="../assets/images/Crest logo.png" alt="Blue Chip Signals">
                        </div>
                        <p>
                            <span>Blue Chip Signals Workspace</span>
                            <span>Employee Access Only</span>
                        </p>
                    </div>

                    ${state.notice ? `
                        <div class="${state.notice.kind === 'error' ? 'error-message' : 'success-message'}">
                            ${escapeHtml(state.notice.message)}
                        </div>
                    ` : ''}

                    <form id="login-form">
                        <div class="form-group">
                            <label for="crm-login-email">Email Address</label>
                            <input
                                type="email"
                                id="crm-login-email"
                                name="email"
                                placeholder="Enter your email"
                                autocomplete="email"
                                required
                                ${isAuthenticating ? 'disabled' : ''}
                            >
                        </div>

                        <div class="form-group">
                            <label for="crm-login-password">Password</label>
                            <div class="password-wrapper">
                                <input
                                    type="password"
                                    id="crm-login-password"
                                    name="password"
                                    placeholder="Enter your password"
                                    autocomplete="current-password"
                                    required
                                    ${isAuthenticating ? 'disabled' : ''}
                                >
                                <button
                                    type="button"
                                    class="password-toggle"
                                    data-action="toggle-auth-password"
                                    aria-label="Show password"
                                    aria-pressed="false"
                                    ${isAuthenticating ? 'disabled' : ''}
                                >
                                    <i class="fas fa-eye"></i>
                                </button>
                            </div>
                        </div>

                        <div class="login-status-row">
                            <label class="remember-me" for="crm-login-remember">
                                <input
                                    type="checkbox"
                                    id="crm-login-remember"
                                    name="remember"
                                    ${state.authRemember ? 'checked' : ''}
                                    ${isAuthenticating ? 'disabled' : ''}
                                >
                                <span>Remember me</span>
                            </label>

                            ${isCheckingSession ? `
                                <div class="login-status">
                                    <i class="fa-solid fa-spinner fa-spin"></i>
                                    <span>Checking your session...</span>
                                </div>
                            ` : ''}
                        </div>

                        <div class="auth-login-actions">
                            <button type="submit" class="login-button" ${isAuthenticating ? 'disabled' : ''}>
                                <i class="fas ${isAuthenticating ? 'fa-circle-notch fa-spin' : 'fa-sign-in-alt'}"></i>
                                ${isAuthenticating ? 'Signing In...' : 'Log In'}
                            </button>
                            <button type="button" class="crm-button-ghost auth-return-button" data-action="return-main-site" ${isAuthenticating ? 'disabled' : ''}>
                                <i class="fa-solid fa-arrow-left"></i> Back to Main Site
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    `;
}

async function handleAuthStateChange({ event, session, authUser, profile, error }) {
    const previousAuthKey = buildAuthRefreshKey({
        session: state.session,
        authUser: state.authUser,
        profile: state.profile
    });

    if (error) {
        state.session = null;
        state.authUser = null;
        state.profile = null;
        resetAuthenticatedCrmState();
        state.authResolved = true;
        flashNotice(
            getPublicAuthMessage(error.message, 'Unable to verify your CRM access right now. Please sign in again.'),
            'error'
        );
        render();
        return;
    }

    state.session = session;
    state.authUser = authUser;
    state.profile = profile;
    state.authResolved = true;
    state.authSubmitting = false;

    if (!session) {
        resetAuthenticatedCrmState();
        render();
        return;
    }

    const nextAuthKey = buildAuthRefreshKey({ session, authUser, profile });

    if (!shouldRefreshWorkspaceForAuthEvent({ event, previousAuthKey, nextAuthKey })) {
        return;
    }

    await refreshData();
}

function supportsServerWorkspacePaging() {
    return typeof dataService.listClientsPage === 'function' && !shouldUseLocalWorkspaceFiltering();
}

function getWorkspaceResult(scope) {
    return state.workspaceResults[scope === 'members' ? 'members' : 'leads'];
}

function getWorkspacePageRows(scope) {
    if (!supportsServerWorkspacePaging()) {
        return getPaginatedClients(getVisibleClients(scope));
    }

    const workspace = getWorkspaceResult(scope);
    return workspace.rows;
}

function getWorkspaceDisplayCount(scope, options = {}) {
    if (!supportsServerWorkspacePaging()) {
        return getScopedClients(scope, options).length;
    }

    const workspace = getWorkspaceResult(scope);

    if (!options.ignoreSearch && !options.ignoreFilters && (workspace.loaded || workspace.isLoading)) {
        return workspace.totalCount;
    }

    if (options.ignoreSearch || options.ignoreFilters) {
        if (state.clientCacheMode === 'full') {
            return getScopedClients(scope, options).length;
        }

        return getWorkspaceSummaryCount(scope);
    }

    return workspace.totalCount || getWorkspaceSummaryCount(scope);
}

async function refreshWorkspacePage(scope = getDefaultScopeForView(), { renderWhileLoading = true, force = false } = {}) {
    if (!state.session) {
        return;
    }

    if (!supportsServerWorkspacePaging()) {
        if (shouldUseLocalWorkspaceFiltering() && state.clientCacheMode !== 'full') {
            await loadFullClientDataset();
            return;
        }

        renderSidebar();
        renderPanels();
        return;
    }

    const normalizedScope = scope === 'members' ? 'members' : 'leads';
    const assignmentState = getLeadAssignmentStateForScope(normalizedScope);
    const workspace = getWorkspaceResult(normalizedScope);
    const activeFilterGroup = document.activeElement?.matches?.('.filter-token-input')
        ? document.activeElement.dataset.filterGroup
        : '';
    const activeSearchSurface = document.activeElement?.matches?.('.crm-search')
        ? getSearchSurfaceFromElement(document.activeElement)
        : '';
    const activeSearchCaret = document.activeElement?.matches?.('.crm-search')
        ? (document.activeElement.selectionStart ?? document.activeElement.value.length)
        : null;
    const cacheKey = buildWorkspacePageCacheKey(normalizedScope);
    const cachedPage = force ? null : getCachedWorkspacePage(cacheKey);

    if (cachedPage) {
        workspace.rows = cachedPage.clients;
        workspace.totalCount = cachedPage.totalCount;
        workspace.loaded = true;
        workspace.isLoading = false;
        workspace.cacheKey = cacheKey;
        mergeClientCache(cachedPage.clients);
        if (assignmentState === 'all' && canUpdateWorkspaceSummaryFromActivePage()) {
            updateWorkspaceSummaryCount(normalizedScope, cachedPage.totalCount);
        }
        const syncedSearchUi = activeSearchSurface
            ? syncToolbarSearchUi({ activeSurface: activeSearchSurface, caretPosition: activeSearchCaret })
            : false;
        if (!syncedSearchUi) {
            renderTopbar();
        }
        renderSidebar();
        renderPanels();

        if (activeFilterGroup) {
            focusFilterInput(activeFilterGroup);
        }
        if (activeSearchSurface && !syncedSearchUi) {
            focusToolbarSearchInput(activeSearchSurface, activeSearchCaret);
        }
        return;
    }

    const requestId = workspace.requestId + 1;

    workspace.requestId = requestId;
    workspace.isLoading = true;

    if (renderWhileLoading) {
        renderPanels();
    }

    try {
        const result = await dataService.listClientsPage({
            scope: normalizedScope,
            assignmentState,
            page: state.page,
            pageSize: state.pageSize,
            search: state.workspaceSearch,
            sort: state.sort,
            filters: state.filters,
            tagDefinitions: state.tagDefinitions
        });

        if (workspace.requestId !== requestId) {
            return;
        }

        const totalPages = Math.max(1, Math.ceil(result.totalCount / state.pageSize));

        if (result.totalCount > 0 && !result.clients.length && state.page > totalPages) {
            state.page = totalPages;
            await refreshWorkspacePage(normalizedScope, { renderWhileLoading });
            return;
        }

        workspace.rows = result.clients;
        workspace.totalCount = result.totalCount;
        workspace.loaded = true;
        workspace.cacheKey = cacheKey;
        setCachedWorkspacePage(cacheKey, {
            clients: result.clients,
            totalCount: result.totalCount
        });
        if (assignmentState === 'all' && canUpdateWorkspaceSummaryFromActivePage()) {
            updateWorkspaceSummaryCount(normalizedScope, result.totalCount);
        }
        mergeClientCache(result.clients);
    } catch (error) {
        if (workspace.requestId !== requestId) {
            return;
        }
        flashNotice(error.message || `Unable to load ${normalizedScope}.`, 'error');
    } finally {
        if (workspace.requestId !== requestId) {
            return;
        }

        workspace.isLoading = false;
        const syncedSearchUi = activeSearchSurface
            ? syncToolbarSearchUi({ activeSurface: activeSearchSurface, caretPosition: activeSearchCaret })
            : false;
        if (!syncedSearchUi) {
            renderTopbar();
        }
        renderSidebar();
        renderPanels();

        if (activeFilterGroup) {
            focusFilterInput(activeFilterGroup);
        }
        if (activeSearchSurface && !syncedSearchUi) {
            focusToolbarSearchInput(activeSearchSurface, activeSearchCaret);
        }
    }
}

function queueWorkspaceRefresh(scope = getDefaultScopeForView()) {
    if (!supportsServerWorkspacePaging()) {
        return;
    }

    window.clearTimeout(workspaceRefreshTimer);
    workspaceRefreshTimer = window.setTimeout(() => {
        refreshWorkspacePage(scope, { renderWhileLoading: false });
    }, 180);
}

function mergeClientCache(incomingClients) {
    if (!Array.isArray(incomingClients) || !incomingClients.length) {
        return;
    }

    const clientsById = new Map(state.clients.map((client) => [client.id, client]));

    incomingClients.forEach((client) => {
        clientsById.set(client.id, {
            ...clientsById.get(client.id),
            ...client
        });
    });

    state.clients = [...clientsById.values()];
}

function getPrimaryNavItems() {
    return [
        { view: 'overview', label: 'Dashboard', icon: 'fa-chart-line', badge: null },
        { view: 'calendar', label: 'Calendar', icon: 'fa-calendar-days', badge: null },
        hasPermission(state.session, PERMISSIONS.SEND_EMAIL)
            ? { view: 'email', label: 'Email', icon: 'fa-envelope-open-text', badge: null }
            : null,
        { view: 'clients', label: 'Leads', icon: 'fa-address-book', badge: getWorkspaceDisplayCount('leads').toLocaleString() },
        hasActiveAdminProfile()
            ? { view: 'admin', label: 'Admin', icon: 'fa-shield-halved', badge: null }
            : null,
        { view: 'settings', label: getSettingsNavLabel(), icon: 'fa-user', badge: null }
    ].filter(Boolean);
}

function getSettingsNavLabel() {
    const fullName = normalizeWhitespace(state.session?.name || '');

    if (!fullName) {
        return 'Settings';
    }

    const [firstName] = fullName.split(/\s+/);
    return firstName || 'Settings';
}

function getActivePrimaryNavView() {
    if (state.currentView === 'lead-detail') {
        return 'clients';
    }

    if (state.currentView === 'members') {
        return 'clients';
    }

    if (state.currentView === 'assigned-leads') {
        return 'clients';
    }

    if (state.currentView === 'calendar') {
        return 'calendar';
    }

    if (state.currentView === 'email') {
        return 'email';
    }

    if (state.currentView === 'imports') {
        return 'admin';
    }

    if (state.currentView === 'settings') {
        return 'settings';
    }

    return state.currentView;
}

function getActivePrimaryNavItem(items = getPrimaryNavItems(), activeView = getActivePrimaryNavView()) {
    return items.find((item) => item.view === activeView) || items[0] || {
        view: 'overview',
        label: 'Navigation',
        icon: 'fa-bars-staggered',
        badge: null
    };
}

function renderDesktopPrimaryNav(items = getPrimaryNavItems(), activeView = getActivePrimaryNavView()) {
    const activeItem = getActivePrimaryNavItem(items, activeView);

    return `
        <div class="crm-primary-nav" role="navigation" aria-label="CRM navigation">
            <div class="crm-desktop-nav ${state.desktopNavOpen ? 'is-open' : ''}">
                <button
                    class="crm-desktop-nav-trigger"
                    type="button"
                    data-action="toggle-desktop-nav"
                    aria-haspopup="menu"
                    aria-expanded="${state.desktopNavOpen ? 'true' : 'false'}"
                    aria-label="Toggle CRM navigation menu"
                >
                    <span class="crm-desktop-nav-trigger-icon">
                        <i class="fa-solid fa-bars-staggered"></i>
                    </span>
                    <span class="crm-desktop-nav-trigger-copy">
                        <span class="crm-desktop-nav-trigger-label">Navigation</span>
                        <span class="crm-desktop-nav-trigger-value">${escapeHtml(activeItem.label)}</span>
                    </span>
                    <span class="crm-desktop-nav-trigger-chevron">
                        <i class="fa-solid fa-chevron-down"></i>
                    </span>
                </button>

                <div class="crm-desktop-nav-panel" role="menu" aria-label="CRM navigation menu">
                    ${items.map((item, index) => `
                        <button
                            class="crm-desktop-nav-link ${activeView === item.view ? 'active' : ''}"
                            type="button"
                            data-action="set-view"
                            data-view="${item.view}"
                            style="--crm-nav-index:${index};"
                            role="menuitem"
                        >
                            <span class="crm-desktop-nav-link-icon">
                                <i class="fa-solid ${escapeHtml(item.icon || 'fa-circle')}"></i>
                            </span>
                            <span class="crm-desktop-nav-link-label">${escapeHtml(item.label)}</span>
                            ${item.badge ? `<span class="crm-desktop-nav-link-badge">${escapeHtml(item.badge)}</span>` : ''}
                        </button>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
}

function getLeadDetailNavigationContext() {
    const detailScope = state.lastWorkspaceView === 'members' ? 'members' : 'leads';
    const visibleSet = getLeadNavigationSet(detailScope);
    const currentIndex = visibleSet.findIndex((item) => item.id === state.detailClientId);
    const backLabel = state.lastWorkspaceView === 'members'
        ? 'Members'
        : (state.lastWorkspaceView === 'assigned-leads' ? 'Assigned Leads' : 'Leads');

    return {
        detailScope,
        visibleSet,
        currentIndex,
        previousLead: currentIndex > 0 ? visibleSet[currentIndex - 1] : null,
        nextLead: currentIndex >= 0 && currentIndex < visibleSet.length - 1 ? visibleSet[currentIndex + 1] : null,
        backLabel
    };
}

function isMobileNavViewport() {
    return window.matchMedia('(max-width: 768px)').matches;
}

function isWorkspaceSearchView(view = state.currentView) {
    return isWorkspaceListView(view);
}

function getToolbarSearchValue(view = state.currentView) {
    return isWorkspaceSearchView(view) ? state.workspaceSearch : state.lookupQuery;
}

function hasActiveToolbarSearch() {
    return Boolean(normalizeWhitespace(getToolbarSearchValue()));
}

function getSearchSurfaceFromElement(element) {
    return element?.hasAttribute?.('data-mobile-search-input') ? 'mobile' : 'desktop';
}

function shouldShowMobileSearch() {
    return !state.sidebarOpen && (state.mobileSearchOpen || hasActiveToolbarSearch());
}

function getClampedInputCaret(input, caretPosition = null) {
    const valueLength = input?.value?.length ?? 0;

    if (typeof caretPosition !== 'number' || Number.isNaN(caretPosition)) {
        return valueLength;
    }

    return Math.max(0, Math.min(caretPosition, valueLength));
}

function restoreInputCaret(input, caretPosition = null) {
    if (!input) {
        return null;
    }

    const caret = getClampedInputCaret(input, caretPosition);

    if (typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(caret, caret);
    }

    return caret;
}

function focusToolbarSearchInput(surface = 'mobile', caretPosition = null) {
    requestAnimationFrame(() => {
        const selector = surface === 'desktop'
            ? '[data-desktop-search-input]'
            : '[data-mobile-search-input]';
        const input = refs.topbar?.querySelector(selector);

        if (!input) {
            return;
        }

        input.focus();
        const caret = restoreInputCaret(input, caretPosition);
        state.activeSearchSurface = surface;
        state.activeSearchCaret = caret;
    });
}

function syncToolbarSearchShell(surface = 'desktop', caretPosition = null) {
    if (!refs.topbar) {
        return false;
    }

    const shellSelector = surface === 'mobile'
        ? '.crm-search-shell-mobile'
        : '.crm-search-shell-desktop';
    const shell = refs.topbar.querySelector(shellSelector);

    if (!shell) {
        return false;
    }

    const listId = surface === 'mobile' ? 'crm-mobile-search-suggestions' : 'crm-desktop-search-suggestions';
    const activeId = state.activeSuggestionIndex >= 0 ? `${listId}-${state.activeSuggestionIndex}` : '';
    const isExpanded = state.searchShellExpanded || shouldShowSearchSuggestions();
    const input = shell.querySelector('.crm-search');

    shell.classList.toggle('is-expanded', isExpanded);

    if (input) {
        const nextValue = getToolbarSearchValue();
        const isActiveInput = document.activeElement === input;
        const nextCaret = isActiveInput
            ? getClampedInputCaret(
                input,
                typeof caretPosition === 'number'
                    ? caretPosition
                    : (input.selectionStart ?? input.value.length)
            )
            : null;

        if (input.value !== nextValue) {
            input.value = nextValue;
        }

        input.setAttribute('aria-expanded', shouldShowSearchSuggestions() ? 'true' : 'false');
        input.setAttribute('aria-controls', listId);
        input.setAttribute('aria-activedescendant', activeId);

        if (isActiveInput) {
            const restoredCaret = restoreInputCaret(input, nextCaret);
            state.activeSearchSurface = surface;
            state.activeSearchCaret = restoredCaret;
        }
    }

    const currentPanel = shell.querySelector('[data-search-suggestions]');
    const nextPanelMarkup = renderToolbarSuggestionList(surface).trim();

    if (!nextPanelMarkup) {
        currentPanel?.remove();
        return true;
    }

    const template = document.createElement('template');
    template.innerHTML = nextPanelMarkup;
    const nextPanel = template.content.firstElementChild;

    if (!nextPanel) {
        currentPanel?.remove();
        return true;
    }

    if (currentPanel) {
        currentPanel.replaceWith(nextPanel);
    } else {
        shell.appendChild(nextPanel);
    }

    return true;
}

function syncToolbarSearchUi({
    activeSurface = state.activeSearchSurface,
    caretPosition = state.activeSearchCaret
} = {}) {
    const syncedDesktop = syncToolbarSearchShell('desktop', activeSurface === 'desktop' ? caretPosition : null);
    const syncedMobile = syncToolbarSearchShell('mobile', activeSurface === 'mobile' ? caretPosition : null);
    return syncedDesktop || syncedMobile;
}

function shouldShowSearchSuggestions() {
    return !state.sidebarOpen
        && state.searchSuggestionsOpen
        && Boolean(normalizeWhitespace(getToolbarSearchValue()));
}

function setSearchShellExpanded(isExpanded) {
    state.searchShellExpanded = isExpanded;
}

function resetToolbarSuggestions({ clearResults = false } = {}) {
    window.clearTimeout(searchSuggestionsTimer);
    searchSuggestionsRequestId += 1;
    state.searchSuggestionsOpen = false;
    state.searchSuggestionsLoading = false;
    state.activeSuggestionIndex = -1;
    setSearchShellExpanded(false);

    if (clearResults) {
        state.searchSuggestions = [];
        state.searchSuggestionsQuery = '';
    }
}

function queueToolbarSuggestions({ immediate = false, surface = state.activeSearchSurface } = {}) {
    const query = normalizeWhitespace(getToolbarSearchValue());

    window.clearTimeout(searchSuggestionsTimer);

    if (!query) {
        resetToolbarSuggestions({ clearResults: true });
        if (!syncToolbarSearchUi({ activeSurface: surface, caretPosition: state.activeSearchCaret })) {
            renderTopbar();
        }
        return;
    }

    const requestId = ++searchSuggestionsRequestId;
    state.searchSuggestionsOpen = true;
    state.searchSuggestionsLoading = true;
    state.searchSuggestionsQuery = query;

    const runLookup = async () => {
        try {
            const suggestions = await dataService.searchClientSuggestions({ query, limit: 10 });

            if (requestId !== searchSuggestionsRequestId || normalizeWhitespace(getToolbarSearchValue()) !== query) {
                return;
            }

            state.searchSuggestions = suggestions;
            state.activeSuggestionIndex = suggestions.length ? 0 : -1;
        } catch (error) {
            if (requestId !== searchSuggestionsRequestId) {
                return;
            }

            state.searchSuggestions = [];
            state.activeSuggestionIndex = -1;
            flashNotice(error.message || 'Unable to load search suggestions.', 'error');
        } finally {
            if (requestId !== searchSuggestionsRequestId) {
                return;
            }

            state.searchSuggestionsLoading = false;
            const syncedSearchUi = syncToolbarSearchUi({
                activeSurface: surface,
                caretPosition: state.activeSearchCaret
            });

            if (!syncedSearchUi) {
                renderTopbar();
                focusToolbarSearchInput(surface, state.activeSearchCaret);
            }
        }
    };

    if (immediate) {
        runLookup();
        return;
    }

    searchSuggestionsTimer = window.setTimeout(runLookup, SEARCH_SUGGESTION_DEBOUNCE_MS);
}

function getSearchSuggestionMeta(suggestion) {
    return [
        suggestion.phone || '',
        suggestion.email || '',
        suggestion.businessName || ''
    ].filter(Boolean).join(' · ');
}

function renderToolbarSuggestionList(surface = 'desktop') {
    if (!shouldShowSearchSuggestions()) {
        return '';
    }

    const listId = surface === 'mobile' ? 'crm-mobile-search-suggestions' : 'crm-desktop-search-suggestions';
    const activeId = state.activeSuggestionIndex >= 0 ? `${listId}-${state.activeSuggestionIndex}` : '';

    return `
        <div class="crm-search-suggestion-panel" data-search-suggestions>
            <div class="crm-search-suggestion-head">
                <span>Matches</span>
                <span>${state.searchSuggestionsLoading ? 'Searching...' : `${state.searchSuggestions.length} showing`}</span>
            </div>
            <div
                id="${listId}"
                class="crm-search-suggestion-list"
                role="listbox"
                aria-label="CRM search suggestions"
                data-active-descendant="${escapeHtml(activeId)}"
            >
                ${state.searchSuggestionsLoading ? `
                    <div class="crm-search-suggestion-empty">
                        <i class="fa-solid fa-circle-notch fa-spin"></i>
                        Looking up leads and members...
                    </div>
                ` : state.searchSuggestions.length ? state.searchSuggestions.map((suggestion, index) => `
                    <button
                        id="${listId}-${index}"
                        type="button"
                        class="crm-search-suggestion-item ${index === state.activeSuggestionIndex ? 'active' : ''}"
                        data-action="select-search-suggestion"
                        data-client-id="${escapeHtml(suggestion.id)}"
                    >
                        <span class="crm-search-suggestion-copy">
                            <span class="crm-search-suggestion-label">
                                ${escapeHtml(suggestion.fullName || 'Unnamed lead')}
                                <span class="crm-search-suggestion-type ${suggestion.lifecycleType === 'member' ? 'member' : 'lead'}">
                                    ${escapeHtml(titleCase(suggestion.lifecycleType || 'lead'))}
                                </span>
                            </span>
                            <span class="crm-search-suggestion-meta">${escapeHtml(getSearchSuggestionMeta(suggestion) || buildClientMetaLine(suggestion))}</span>
                        </span>
                    </button>
                `).join('') : `
                    <div class="crm-search-suggestion-empty">
                        <i class="fa-solid fa-magnifying-glass"></i>
                        No matching leads or members.
                    </div>
                `}
            </div>
        </div>
    `;
}

function renderPreviewField(label, value, { fullWidth = false } = {}) {
    const isRichValue = value && typeof value === 'object' && !Array.isArray(value);
    const fieldMarkup = isRichValue && typeof value.html === 'string'
        ? value.html
        : escapeHtml(isRichValue ? (value.text || '—') : (value || '—'));

    return `
        <div class="crm-search-preview-field ${fullWidth ? 'is-full' : ''}">
            <span class="crm-search-preview-field-label">${escapeHtml(label)}</span>
            <div class="crm-search-preview-field-value">${fieldMarkup}</div>
        </div>
    `;
}

function buildPhoneHref(phoneValue) {
    const displayValue = normalizeWhitespace(phoneValue);
    const digits = normalizePhone(displayValue);

    if (!displayValue || digits.length < 7) {
        return '';
    }

    if (digits.length === 10) {
        return `tel:+1${digits}`;
    }

    if (digits.length === 11) {
        return `tel:+${digits}`;
    }

    return `tel:${digits}`;
}

function buildGoogleVoicePhoneHref(phoneValue) {
    const telHref = buildPhoneHref(phoneValue);
    const dialTarget = telHref.replace(/^tel:/, '');

    if (!dialTarget) {
        return '';
    }

    return `${GOOGLE_VOICE_WEB_CALL_BASE_URL}${encodeURIComponent(dialTarget)}`;
}

function isLikelyMobileCallingDevice() {
    const userAgent = navigator.userAgent || '';
    return /android|iphone|ipad|ipod|iemobile|opera mini/i.test(userAgent);
}
function normalizeCallPreference(value) {
    return normalizeWhitespace(value).toLowerCase() === 'google_voice'
        ? 'google_voice'
        : 'system_default';
}

function getCurrentCallPreference() {
    return normalizeCallPreference(state.profile?.callPreference || state.session?.callPreference);
}

function getCallPreferenceLabel(callPreference = getCurrentCallPreference()) {
    return normalizeCallPreference(callPreference) === 'google_voice'
        ? 'Google Voice'
        : 'System default';
}

function buildPhoneCallLabel(displayValue, callPreference = getCurrentCallPreference()) {
    return normalizeCallPreference(callPreference) === 'google_voice'
        ? `Call ${displayValue} with Google Voice`
        : `Call ${displayValue}`;
}

function renderPhoneModeBadge(callPreference = getCurrentCallPreference()) {
    return normalizeCallPreference(callPreference) === 'google_voice'
        ? '<span class="crm-phone-link-badge">Voice</span>'
        : '';
}

function renderPhoneUtilityActions(displayValue, { variant = 'inline', callPreference = getCurrentCallPreference() } = {}) {
    const normalizedDisplayValue = normalizeWhitespace(displayValue);

    if (!normalizedDisplayValue) {
        return '';
    }

    const resolvedCallPreference = normalizeCallPreference(callPreference);
    const actionClassName = variant === 'field'
        ? 'crm-phone-utility-actions is-field'
        : 'crm-phone-utility-actions';
    const utilityActions = resolvedCallPreference === 'google_voice'
        ? [
            `
                <a
                    class="crm-phone-utility-button"
                    href="${buildPhoneHref(normalizedDisplayValue)}"
                    aria-label="${escapeHtml(`Call ${normalizedDisplayValue} with your system default phone app`)}"
                    title="Use system default for this call"
                >
                    <i class="fa-solid fa-mobile-screen-button" aria-hidden="true"></i>
                </a>
            `.replace(/\s+/g, ' ').trim(),
            `
                <button
                    class="crm-phone-utility-button"
                    type="button"
                    data-action="copy-phone-number"
                    data-phone="${escapeHtml(normalizedDisplayValue)}"
                    aria-label="${escapeHtml(`Copy ${normalizedDisplayValue}`)}"
                    title="Copy number"
                >
                    <i class="fa-solid fa-copy" aria-hidden="true"></i>
                </button>
            `.replace(/\s+/g, ' ').trim()
        ]
        : [
            `
                <a
                    class="crm-phone-utility-button"
                    href="${GOOGLE_VOICE_HELP_URL}"
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open Google Voice calling help"
                    title="Google Voice help"
                >
                    <i class="fa-solid fa-circle-question" aria-hidden="true"></i>
                </a>
            `.replace(/\s+/g, ' ').trim(),
            `
                <button
                    class="crm-phone-utility-button"
                    type="button"
                    data-action="copy-phone-number"
                    data-phone="${escapeHtml(normalizedDisplayValue)}"
                    aria-label="${escapeHtml(`Copy ${normalizedDisplayValue}`)}"
                    title="Copy number"
                >
                    <i class="fa-solid fa-copy" aria-hidden="true"></i>
                </button>
            `.replace(/\s+/g, ' ').trim()
        ];

    return `<span class="${actionClassName}">${utilityActions.join('')}</span>`;
}

function buildPhoneActionTarget(phoneValue, callPreference = getCurrentCallPreference()) {
    const resolvedCallPreference = normalizeCallPreference(callPreference);
    const systemDefaultHref = buildPhoneHref(phoneValue);

    if (!systemDefaultHref) {
        return {
            href: '',
            target: '',
            rel: ''
        };
    }

    if (resolvedCallPreference !== 'google_voice' || isLikelyMobileCallingDevice()) {
        return {
            href: systemDefaultHref,
            target: '',
            rel: ''
        };
    }

    const googleVoiceHref = buildGoogleVoicePhoneHref(phoneValue);

    return {
        href: googleVoiceHref || systemDefaultHref,
        target: googleVoiceHref ? '_blank' : '',
        rel: googleVoiceHref ? 'noreferrer' : ''
    };
}

function renderPhoneActionGroup(
    phoneValue,
    {
        placeholder = '—',
        className = 'crm-phone-link',
        includeIcon = false,
        variant = 'inline',
        callPreference = getCurrentCallPreference()
    } = {}
) {
    const displayValue = normalizeWhitespace(phoneValue);

    if (!displayValue) {
        return escapeHtml(placeholder);
    }

    const targetConfig = buildPhoneActionTarget(displayValue, callPreference);
    const href = targetConfig.href;

    if (!href) {
        return escapeHtml(displayValue);
    }

    const resolvedCallPreference = normalizeCallPreference(callPreference);
    const callLabel = buildPhoneCallLabel(displayValue, resolvedCallPreference);
    const title = resolvedCallPreference === 'google_voice'
        ? (isLikelyMobileCallingDevice()
            ? `${callLabel}. On mobile, CRM uses your device's normal phone flow.`
            : `${callLabel}. This opens Google Voice in a new tab if you are signed into the correct Google account.`)
        : callLabel;
    const wrapperClasses = [
        'crm-phone-action-group',
        variant === 'field' ? 'is-field' : '',
        resolvedCallPreference === 'google_voice' ? 'is-google-voice' : ''
    ].filter(Boolean).join(' ');
    const primaryClasses = [
        className,
        includeIcon || resolvedCallPreference === 'google_voice' ? 'has-icon' : '',
        resolvedCallPreference === 'google_voice' ? 'is-google-voice' : ''
    ].filter(Boolean).join(' ');
    const phoneIcon = resolvedCallPreference === 'google_voice' ? 'fa-phone-volume' : 'fa-phone';

    return `
        <span class="${wrapperClasses}">
            <a class="${primaryClasses}" href="${href}" ${targetConfig.target ? `target="${targetConfig.target}"` : ''} ${targetConfig.rel ? `rel="${targetConfig.rel}"` : ''} aria-label="${escapeHtml(callLabel)}" title="${escapeHtml(title)}">
                <span class="crm-phone-primary-copy"><span>${escapeHtml(displayValue)}</span>${renderPhoneModeBadge(resolvedCallPreference)}</span>
                ${includeIcon || resolvedCallPreference === 'google_voice' ? `<i class="fa-solid ${phoneIcon}" aria-hidden="true"></i>` : ''}
            </a>
            ${renderPhoneUtilityActions(displayValue, { variant, callPreference: resolvedCallPreference })}
        </span>
    `.replace(/\s+/g, ' ').trim();
}

async function copyTextToClipboard(value, { promptLabel = 'Copy this value:' } = {}) {
    const normalizedValue = String(value ?? '');

    if (!normalizedValue) {
        throw new Error('Nothing is available to copy right now.');
    }

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(normalizedValue);
            return 'clipboard';
        }
    } catch (_error) {
        // Fall back to a hidden textarea so copy still works in more browsers.
    }

    const textArea = document.createElement('textarea');
    textArea.value = normalizedValue;
    textArea.setAttribute('readonly', 'readonly');
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    textArea.style.pointerEvents = 'none';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    try {
        if (document.execCommand('copy')) {
            return 'clipboard';
        }
    } finally {
        document.body.removeChild(textArea);
    }

    window.prompt(promptLabel, normalizedValue);
    return 'prompt';
}

function normalizeEmailAddress(emailValue) {
    const displayValue = normalizeWhitespace(emailValue).toLowerCase();

    if (!displayValue || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(displayValue)) {
        return '';
    }

    return displayValue;
}

function renderEmailLink(
    emailValue,
    {
        placeholder = '—',
        className = 'crm-email-link',
        includeIcon = false,
        clientId = '',
        recipientName = ''
    } = {}
) {
    const displayValue = normalizeWhitespace(emailValue).toLowerCase();

    if (!displayValue) {
        return escapeHtml(placeholder);
    }

    const normalizedEmail = normalizeEmailAddress(displayValue);

    if (!normalizedEmail) {
        return escapeHtml(displayValue);
    }

    const classes = [className, 'crm-email-trigger', includeIcon ? 'has-icon' : ''].filter(Boolean).join(' ');
    const emailLabel = `Compose email to ${normalizedEmail}`;

    return `
        <button
            class="${classes}"
            type="button"
            data-action="open-email-composer"
            data-recipient-email="${escapeHtml(normalizedEmail)}"
            ${clientId ? `data-client-id="${escapeHtml(clientId)}"` : ''}
            ${recipientName ? `data-recipient-name="${escapeHtml(recipientName)}"` : ''}
            aria-label="${escapeHtml(emailLabel)}"
            title="${escapeHtml(emailLabel)}"
        >${includeIcon ? '<i class="fa-solid fa-envelope" aria-hidden="true"></i>' : ''}<span>${escapeHtml(normalizedEmail)}</span></button>
    `.replace(/\s+/g, ' ').trim();
}

function renderPhoneLink(phoneValue, { placeholder = '—', className = 'crm-phone-link', includeIcon = false } = {}) {
    return renderPhoneActionGroup(phoneValue, {
        placeholder,
        className,
        includeIcon,
        variant: 'inline'
    });
}

function renderReadOnlyPhoneField(label, name, value) {
    const displayValue = normalizeWhitespace(value);
    const href = buildPhoneHref(displayValue);
    const controlMarkup = href
        ? renderPhoneActionGroup(displayValue, {
            className: 'crm-input crm-contact-field is-callable',
            includeIcon: true,
            variant: 'field'
        })
        : `<div class="crm-input crm-contact-field is-static"><span>${escapeHtml(displayValue || '—')}</span></div>`;

    return `
        <div class="form-field">
            <span class="form-label">${escapeHtml(label)}</span>
            <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value || '')}">
            ${controlMarkup}
        </div>
    `;
}

function renderReadOnlyEmailField(label, name, value, { clientId = '', recipientName = '' } = {}) {
    const displayValue = normalizeWhitespace(value).toLowerCase();
    const normalizedEmail = normalizeEmailAddress(displayValue);
    const emailLabel = `Compose email to ${normalizedEmail}`;
    const controlMarkup = normalizedEmail
        ? `
            <button
                class="crm-input crm-contact-field crm-contact-field-button is-callable"
                type="button"
                data-action="open-email-composer"
                data-recipient-email="${escapeHtml(normalizedEmail)}"
                ${clientId ? `data-client-id="${escapeHtml(clientId)}"` : ''}
                ${recipientName ? `data-recipient-name="${escapeHtml(recipientName)}"` : ''}
                aria-label="${escapeHtml(emailLabel)}"
                title="${escapeHtml(emailLabel)}"
            ><span>${escapeHtml(normalizedEmail)}</span><i class="fa-solid fa-envelope" aria-hidden="true"></i></button>
        `.replace(/\s+/g, ' ').trim()
        : `<div class="crm-input crm-contact-field is-static"><span>${escapeHtml(displayValue || '—')}</span></div>`;

    return `
        <div class="form-field">
            <span class="form-label">${escapeHtml(label)}</span>
            <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value || '')}">
            ${controlMarkup}
        </div>
    `;
}

function renderPreviewTextPanel(title, body, meta = '') {
    return `
        <section class="crm-search-preview-section crm-search-preview-section-full crm-search-preview-section-text">
            <div class="crm-search-preview-section-head">
                <span class="crm-search-preview-section-title">${escapeHtml(title)}</span>
            </div>
            <div class="crm-search-preview-text-panel">
                <div class="crm-search-preview-copy">${escapeHtml(body || '—')}</div>
                ${meta ? `<div class="crm-search-preview-panel-meta">${escapeHtml(meta)}</div>` : ''}
            </div>
        </section>
    `;
}

function renderToolbarSearchField(surface = 'desktop') {
    const searchId = surface === 'mobile' ? 'crm-mobile-global-search' : 'crm-desktop-global-search';
    const shellClass = surface === 'mobile' ? 'crm-search-shell-mobile' : 'crm-search-shell-desktop';
    const dataAttribute = surface === 'mobile' ? 'data-mobile-search-input' : 'data-desktop-search-input';
    const listId = surface === 'mobile' ? 'crm-mobile-search-suggestions' : 'crm-desktop-search-suggestions';
    const activeId = state.activeSuggestionIndex >= 0 ? `${listId}-${state.activeSuggestionIndex}` : '';
    const isExpanded = state.searchShellExpanded || shouldShowSearchSuggestions();

    return `
        <div class="search-shell ${shellClass} ${isExpanded ? 'is-expanded' : ''}">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input
                id="${searchId}"
                class="crm-search"
                type="search"
                placeholder="Search by first name, last name, full name, email, or phone"
                value="${escapeHtml(getToolbarSearchValue())}"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded="${shouldShowSearchSuggestions() ? 'true' : 'false'}"
                aria-controls="${listId}"
                aria-activedescendant="${escapeHtml(activeId)}"
                ${dataAttribute}
            >
            ${renderToolbarSuggestionList(surface)}
        </div>
    `;
}

function getImportsPanelRenderer() {
    if (!importsPanelRenderer) {
        importsPanelRenderer = createImportsPanel({
            getState: () => state,
            escapeHtml,
            formatDateTime,
            hasPermission,
            PERMISSIONS,
            renderEmptyState,
            renderLoadingState,
            renderStatTile,
            renderEmailLink,
            renderPhoneLink
        });
    }

    return importsPanelRenderer;
}

function getAdminPanelRenderer() {
    if (!adminPanelRenderer) {
        adminPanelRenderer = createAdminPanel({
            getState: () => state,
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
            renderImportsPanel: () => getImportsPanelRenderer().renderImportsPanel()
        });
    }

    return adminPanelRenderer;
}


function getOverviewPanelRenderer() {
    if (!overviewPanelRenderer) {
        overviewPanelRenderer = createOverviewPanel({
            getState: () => state,
            escapeHtml,
            titleCase,
            formatDateTime,
            renderLoadingState,
            renderEmptyState,
            hasPermission,
            PERMISSIONS,
            getWorkspaceSummaryCount,
            getWorkspaceResult,
            getScopedClients,
            aggregateCounts,
            renderEmailLink,
            renderPhoneLink
        });
    }

    return overviewPanelRenderer;
}

function getSettingsPanelRenderer() {
    if (!settingsPanelRenderer) {
        settingsPanelRenderer = createSettingsPanel({
            getState: () => state,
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
        });
    }

    return settingsPanelRenderer;
}

function renderPanels() {
    persistWorkspaceUiState();
    const railSearchEl = document.getElementById('lead-field-search');
    const railSearchFocused = Boolean(railSearchEl) && document.activeElement === railSearchEl;
    const railSearchCaret = railSearchFocused ? (railSearchEl.selectionStart ?? null) : null;
    if (state.currentView !== 'email') {
        clearEmailWorkspaceAutoRefresh();
    }
    const shouldRestoreAdvancedMenuScroll = state.filtersPanelOpen;
    const advancedMenuScrollTop = shouldRestoreAdvancedMenuScroll
        ? (document.querySelector('.lead-history-advanced-menu-scroll')?.scrollTop || 0)
        : 0;

    const panelStates = new Map([
        [refs.overviewPanel, state.currentView === 'overview'],
        [refs.calendarPanel, state.currentView === 'calendar'],
        [refs.emailPanel, state.currentView === 'email'],
        [refs.clientsPanel, isLeadsWorkspaceView(state.currentView)],
        [refs.membersPanel, state.currentView === 'members'],
        [refs.adminPanel, state.currentView === 'admin'],
        [refs.leadDetailPanel, state.currentView === 'lead-detail'],
        [refs.importsPanel, state.currentView === 'imports'],
        [refs.settingsPanel, state.currentView === 'settings']
    ]);

    panelStates.forEach((isActive, panel) => {
        panel.classList.toggle('hidden', !isActive);

        if (!isActive && panel.innerHTML) {
            panel.innerHTML = '';
        }
    });

    if (state.currentView === 'overview') {
        const overview = getOverviewPanelRenderer();
        refs.overviewPanel.innerHTML = overview.renderOverviewPanel();
        overview.scheduleCountUpAnimations(refs.overviewPanel);
    }

    if (state.currentView === 'calendar') {
        refs.calendarPanel.innerHTML = renderCalendarPage();
    }

    if (state.currentView === 'email') {
        refs.emailPanel.innerHTML = renderEmailWorkspacePage();
    }

    if (isLeadsWorkspaceView(state.currentView)) {
        refs.clientsPanel.innerHTML = renderClientsPanel('leads');
    }

    if (state.currentView === 'members') {
        refs.membersPanel.innerHTML = renderClientsPanel('members');
    }

    if (state.currentView === 'admin') {
        refs.adminPanel.innerHTML = getAdminPanelRenderer().renderAdminPanel();
    }

    if (state.currentView === 'lead-detail') {
        refs.leadDetailPanel.innerHTML = renderLeadDetailPage();
    }

    if (state.currentView === 'imports') {
        refs.importsPanel.innerHTML = getImportsPanelRenderer().renderImportsPanel();
    }

    if (state.currentView === 'settings') {
        refs.settingsPanel.innerHTML = getSettingsPanelRenderer().renderSettingsPanel();
    }

    if (shouldRestoreAdvancedMenuScroll) {
        requestAnimationFrame(() => {
            const menuScroll = document.querySelector('.lead-history-advanced-menu-scroll');
            if (menuScroll) {
                menuScroll.scrollTop = advancedMenuScrollTop;
            }
        });
    }

    if (railSearchFocused) {
        const nextRailSearch = document.getElementById('lead-field-search');
        if (nextRailSearch) {
            nextRailSearch.focus();
            if (railSearchCaret !== null) {
                try {
                    nextRailSearch.setSelectionRange(railSearchCaret, railSearchCaret);
                } catch (_error) {
                    // Some input types reject setSelectionRange; safe to ignore.
                }
            }
        }
    }

    requestAnimationFrame(() => queueEmailComposePreviewUpdate());
}

function toggleFilterField(key) {
    if (!MULTI_FILTER_LOOKUP[key]) {
        return;
    }

    if (isFilterFieldActive(key)) {
        const hadValues = (state.filters.multi[key]?.length || 0) > 0;
        state.activeFilterFields = state.activeFilterFields.filter((fieldKey) => fieldKey !== key);
        clearFilterGroup(key);
        persistWorkspaceUiState();
        if (hadValues) {
            refreshWorkspaceChrome();
        } else {
            renderPanels();
        }
        return;
    }

    if (!state.activeFilterFields.includes(key)) {
        state.activeFilterFields.push(key);
    }
    persistWorkspaceUiState();
    renderPanels();
    requestAnimationFrame(() => {
        const control = document.querySelector(`.lead-field-row.active [data-filter-group="${key}"], .lead-field-row.active [data-filter-select-group="${key}"]`);
        if (control) {
            control.focus();
        }
    });
}

function toggleLeadColumn(key) {
    if (!LEAD_COLUMN_LOOKUP[key]) {
        return;
    }

    const current = new Set(getVisibleLeadColumns());

    if (current.has(key)) {
        if (current.size <= 1) {
            return;
        }
        current.delete(key);
    } else {
        current.add(key);
    }

    state.visibleColumns = LEAD_COLUMN_KEYS.filter((columnKey) => current.has(columnKey));
    persistWorkspaceUiState();
    renderPanels();
}

function hasActiveAdminProfile() {
    return state.profile?.role === 'admin' && state.profile?.isActive === true;
}

function getPersonalMailboxSender(userId = state.session?.id) {
    const normalizedUserId = normalizeWhitespace(userId);
    return state.mailboxSenders.find((sender) =>
        sender.kind === 'personal'
        && sender.ownerUserId === normalizedUserId
        && sender.isActive !== false
    ) || null;
}

function getSupportMailboxSender() {
    return state.mailboxSenders.find((sender) => sender.kind === 'support' && sender.isActive !== false) || null;
}

function normalizeMailboxKind(mailboxKind = 'personal') {
    return normalizeWhitespace(mailboxKind).toLowerCase() === 'support' ? 'support' : 'personal';
}

function getMailboxSignatureDraft(mailboxKind = 'personal') {
    return state.mailboxSignatureDrafts[normalizeMailboxKind(mailboxKind)] || null;
}

function setMailboxSignatureDraft(mailboxKind = 'personal', draft = null) {
    const normalizedMailboxKind = normalizeMailboxKind(mailboxKind);

    if (!draft) {
        state.mailboxSignatureDrafts[normalizedMailboxKind] = null;
        return;
    }

    state.mailboxSignatureDrafts[normalizedMailboxKind] = {
        senderName: normalizeWhitespace(draft.senderName),
        senderEmail: normalizeWhitespace(draft.senderEmail).toLowerCase(),
        signatureMode: normalizeSignatureModeValue(draft.signatureMode),
        signatureTemplate: normalizeSignatureTemplateDraft(draft.signatureTemplate, draft.senderName, draft.senderEmail),
        signatureHtmlOverride: String(draft.signatureHtmlOverride ?? ''),
        signatureText: String(draft.signatureText ?? '')
    };
}

function buildMailboxSignatureEditorSender(mailboxKind = 'personal', sender = null, senderName = '', senderEmail = '') {
    const draft = getMailboxSignatureDraft(mailboxKind);

    if (!draft) {
        return sender;
    }

    return {
        ...(sender || {}),
        senderName: draft.senderName || normalizeWhitespace(senderName) || sender?.senderName || '',
        senderEmail: draft.senderEmail || normalizeWhitespace(senderEmail).toLowerCase() || sender?.senderEmail || '',
        signatureMode: draft.signatureMode,
        signatureTemplate: normalizeSignatureTemplateDraft(draft.signatureTemplate, draft.senderName || senderName, draft.senderEmail || senderEmail),
        signatureHtmlOverride: draft.signatureHtmlOverride,
        signatureText: draft.signatureText
    };
}

function canUseSupportMailbox() {
    return state.session?.role === 'admin' || state.session?.role === 'support';
}

function getSettingsSectionDefinitions(leadCount = 0, memberCount = 0) {
    const totalRecords = Number(leadCount || 0) + Number(memberCount || 0);
    const sections = [
        {
            id: 'account',
            label: 'Account',
            icon: 'fa-user-shield',
            status: getRoleLabel(state.session?.role || 'sales')
        },
        {
            id: 'calling',
            label: 'Calling',
            icon: 'fa-phone-volume',
            status: getCallPreferenceLabel()
        },
        {
            id: 'personal_mailbox',
            label: 'My Mailbox',
            icon: 'fa-envelope-circle-check',
            status: getPersonalMailboxSender() ? 'Connected' : 'Needs setup'
        }
    ];

    if (isAdminSession(state.session)) {
        sections.push({
            id: 'support_mailbox',
            label: 'Support Mailbox',
            icon: 'fa-headset',
            status: getSupportMailboxSender() ? 'Configured' : 'Not configured'
        });
    }

    sections.push({
        id: 'workspace_tools',
        label: 'Workspace Tools',
        icon: 'fa-screwdriver-wrench',
        status: `${totalRecords.toLocaleString()} records`
    });

    return sections;
}

function getValidSettingsSection(sectionId = '') {
    const availableSections = getSettingsSectionDefinitions().map((section) => section.id);
    const normalizedSectionId = normalizeWhitespace(sectionId);
    return availableSections.includes(normalizedSectionId) ? normalizedSectionId : 'account';
}

function getValidSignatureSubpanel(subpanel = '') {
    const normalized = normalizeWhitespace(subpanel).toLowerCase();
    return ['identity', 'media', 'links'].includes(normalized) ? normalized : 'identity';
}

function formatMailboxSenderLabel(sender, fallbackName = '') {
    if (!sender) {
        return 'Not connected';
    }

    const displayName = sender.senderName || fallbackName || sender.senderEmail || 'Mailbox';
    return `${displayName} <${sender.senderEmail}>`;
}

function getEmailSenderOptions() {
    const options = [];
    const personalSender = getPersonalMailboxSender();
    const supportSender = getSupportMailboxSender();

    if (personalSender) {
        options.push({
            value: 'personal',
            label: formatMailboxSenderLabel(personalSender, state.session?.name || '')
        });
    }

    if (supportSender && canUseSupportMailbox()) {
        options.push({
            value: 'support',
            label: formatMailboxSenderLabel(supportSender, 'Support')
        });
    }

    return options;
}

function getDefaultEmailSenderMode(senderOptions = getEmailSenderOptions()) {
    return senderOptions.some((option) => option.value === 'personal')
        ? 'personal'
        : (senderOptions[0]?.value || 'personal');
}

function resolveEmailComposerSenderMode(senderMode, senderOptions = getEmailSenderOptions()) {
    const normalizedSenderMode = normalizeWhitespace(senderMode) === 'support' ? 'support' : 'personal';
    return senderOptions.some((option) => option.value === normalizedSenderMode)
        ? normalizedSenderMode
        : getDefaultEmailSenderMode(senderOptions);
}

function getEmailComposerLead() {
    const leadId = normalizeWhitespace(state.emailComposer.leadId);
    return leadId ? getAccessibleClientById(leadId) : null;
}

function syncEmailComposerDraft(form) {
    if (!form) {
        return;
    }

    const formData = new FormData(form);
    const senderOptions = getEmailSenderOptions();

    state.emailComposer = {
        ...state.emailComposer,
        leadId: normalizeWhitespace(formData.get('leadId')),
        threadId: normalizeWhitespace(formData.get('threadId')),
        inReplyTo: normalizeWhitespace(formData.get('inReplyTo')),
        references: normalizeWhitespace(formData.get('references')),
        composeMode: normalizeWhitespace(formData.get('composeMode')) || 'new',
        recipientEmail: String(formData.get('recipientEmail') ?? ''),
        senderMode: resolveEmailComposerSenderMode(formData.get('senderMode'), senderOptions),
        subject: String(formData.get('subject') ?? ''),
        bodyText: String(formData.get('bodyText') ?? ''),
        bodyHtml: String(formData.get('bodyHtml') ?? ''),
        emailFormat: normalizeWhitespace(formData.get('emailFormat')) === 'html' ? 'html' : 'plain'
    };
}

async function refreshEmailTemplates() {
    if (!hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
        state.emailTemplates = [];
        return;
    }

    try {
        state.emailTemplates = await dataService.listEmailTemplates();
    } catch (_error) {
        state.emailTemplates = [];
    }
}

function rerenderEmailComposeUi() {
    if (state.drawerMode === 'email-compose') {
        render();
    } else {
        renderPanels();
    }
}

function buildEmailTemplateControlsHtml(templates = []) {
    const options = [
        '<option value="">Apply a template…</option>',
        ...templates.map((row) => `<option value="${escapeHtml(row.id)}">${escapeHtml(row.name)}</option>`)
    ].join('');

    return `
        <div class="crm-email-template-toolbar form-field-full">
            <div class="crm-email-template-row">
                <label class="form-field crm-email-template-apply">
                    <span class="form-label">Templates</span>
                    <select class="crm-select" id="email-template-select" title="Fill subject and message from a saved template">
                        ${options}
                    </select>
                </label>
                <button type="button" class="crm-button-secondary crm-email-template-delete" data-action="delete-email-template" title="Delete the template selected above" ${templates.length ? '' : 'disabled'}>
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
            <div class="crm-email-template-save-row">
                <input type="text" class="crm-input" id="email-template-save-name" placeholder="Template name" maxlength="120" autocomplete="off" aria-label="New template name">
                <button type="button" class="crm-button-secondary" data-action="save-email-template">
                    <i class="fa-solid fa-bookmark"></i> Save template
                </button>
            </div>
            <span class="panel-subtitle">Saving stores the current subject and message (plain and HTML). Use the same name again to overwrite.</span>
        </div>
    `;
}

function sanitizeEmailPreviewHtml(html) {
    let s = String(html ?? '');
    s = s.replace(/<!--[\s\S]*?-->/g, '');
    s = s.replace(/<\s*(script|style|iframe|object|embed|form|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
    s = s.replace(/<\s*(script|style|iframe|object|embed|form|meta|link|base)\b[^>]*\/?>/gi, '');
    s = s.replace(/\s(on\w+|javascript:)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return s;
}

function buildEmailComposePreviewSrcdoc({ format = 'plain', bodyText = '', bodyHtml = '' } = {}) {
    const baseStyle = 'body{margin:0;padding:14px 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#111827;background:#f8fafc;} .bcs-preview-note{margin-top:14px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#64748b;}';
    const note = '<div class="bcs-preview-note">Signature from Settings is added below when the message is sent.</div>';

    if (format === 'html' && String(bodyHtml).trim()) {
        const safe = sanitizeEmailPreviewHtml(bodyHtml);
        return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${baseStyle}</style></head><body>${safe}${note}</body></html>`;
    }

    const escaped = escapeHtml(String(bodyText ?? '')).replace(/\n/g, '<br>');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${baseStyle}</style></head><body><div>${escaped}</div>${note}</body></html>`;
}

function queueEmailComposePreviewUpdate() {
    window.clearTimeout(emailComposePreviewTimer);
    emailComposePreviewTimer = window.setTimeout(() => {
        const iframe = document.getElementById('crm-email-compose-preview');
        const form = document.getElementById('email-compose-form');

        if (!iframe || !form) {
            return;
        }

        const fd = new FormData(form);
        const format = normalizeWhitespace(fd.get('emailFormat')) === 'html' ? 'html' : 'plain';
        iframe.srcdoc = buildEmailComposePreviewSrcdoc({
            format,
            bodyText: String(fd.get('bodyText') ?? ''),
            bodyHtml: String(fd.get('bodyHtml') ?? '')
        });
    }, 60);
}

function buildEmailComposeBodySection(draft) {
    const fmt = draft.emailFormat === 'html' ? 'html' : 'plain';

    return `
        <input type="hidden" name="emailFormat" value="${fmt}">
        <div class="crm-email-format-toggle form-field-full">
            <span class="form-label">Message format</span>
            <div class="crm-email-format-buttons">
                <button type="button" class="crm-button-secondary ${fmt === 'plain' ? 'is-active' : ''}" data-action="set-email-format" data-format="plain">Plain text</button>
                <button type="button" class="crm-button-secondary ${fmt === 'html' ? 'is-active' : ''}" data-action="set-email-format" data-format="html">HTML</button>
            </div>
        </div>
        <label class="form-field form-field-full" data-email-plain-wrap ${fmt === 'html' ? 'hidden' : ''}>
            <span class="form-label">Message</span>
            <textarea
                class="crm-textarea"
                name="bodyText"
                placeholder="Write your email here..."
                maxlength="10000"
                ${fmt === 'plain' ? 'required' : ''}
            >${escapeHtml(draft.bodyText || '')}</textarea>
        </label>
        <label class="form-field form-field-full" data-email-html-wrap ${fmt === 'plain' ? 'hidden' : ''}>
            <span class="form-label">HTML body</span>
            <textarea
                class="crm-textarea crm-textarea-mono"
                name="bodyHtml"
                placeholder="<p>Hello...</p>"
                maxlength="200000"
                ${fmt === 'html' ? 'required' : ''}
            >${escapeHtml(draft.bodyHtml || '')}</textarea>
            <span class="panel-subtitle">Allowed tags match CRM send (tables, links, basic formatting). Content is sanitized on send.</span>
        </label>
        <div class="crm-email-preview-panel form-field-full">
            <span class="form-label">Preview</span>
            <div class="crm-email-preview-shell">
                <iframe class="crm-email-preview-iframe" id="crm-email-compose-preview" title="Email preview" sandbox="" srcdoc=""></iframe>
            </div>
        </div>
        <span class="panel-subtitle">Your saved signature is added automatically when the email sends.</span>
        <span class="panel-subtitle">Delivery is handled by your mail provider after it accepts the message—recipients should check spam or Promotions if they do not see it.</span>
    `;
}

function getEmailWorkspaceMailboxes() {
    if (Array.isArray(state.emailWorkspace.mailboxes) && state.emailWorkspace.mailboxes.length) {
        return state.emailWorkspace.mailboxes;
    }

    return state.mailboxSenders.map((sender) => ({
        ...sender,
        syncState: []
    }));
}

function getEmailWorkspaceSelectedMailbox() {
    const selectedMailboxId = normalizeWhitespace(state.emailWorkspace.selectedMailboxId);
    return getEmailWorkspaceMailboxes().find((mailbox) => mailbox.id === selectedMailboxId) || null;
}

function resolveInitialEmailMailboxId(mailboxes = getEmailWorkspaceMailboxes(), preferredMailboxId = '') {
    const normalizedPreferredMailboxId = normalizeWhitespace(preferredMailboxId);

    if (normalizedPreferredMailboxId && mailboxes.some((mailbox) => mailbox.id === normalizedPreferredMailboxId)) {
        return normalizedPreferredMailboxId;
    }

    const personalSender = getPersonalMailboxSender();
    if (personalSender && mailboxes.some((mailbox) => mailbox.id === personalSender.id)) {
        return personalSender.id;
    }

    const supportSender = getSupportMailboxSender();
    if (supportSender && mailboxes.some((mailbox) => mailbox.id === supportSender.id)) {
        return supportSender.id;
    }

    return normalizeWhitespace(mailboxes[0]?.id);
}

function clearEmailWorkspaceAutoRefresh() {
    window.clearTimeout(emailWorkspaceAutoRefreshTimer);
    emailWorkspaceAutoRefreshTimer = null;
    window.clearTimeout(emailVisibilitySyncTimer);
    emailVisibilitySyncTimer = null;
}

function scheduleEmailWorkspaceAutoRefresh() {
    clearEmailWorkspaceAutoRefresh();

    if (state.currentView !== 'email' || !normalizeWhitespace(state.emailWorkspace.selectedMailboxId)) {
        return;
    }

    emailWorkspaceAutoRefreshTimer = window.setTimeout(async () => {
        try {
            await syncActiveEmailMailbox({ silent: true });
        } catch (_error) {
            // Sync errors are already surfaced inside syncActiveEmailMailbox.
        }
    }, 45000);
}

async function kickEmailWorkspaceBackgroundSync() {
    if (state.currentView !== 'email' || !normalizeWhitespace(state.emailWorkspace.selectedMailboxId)) {
        return;
    }

    if (state.emailWorkspace.isSyncing) {
        return;
    }

    try {
        await loadEmailThreads({ renderWhileLoading: false, preserveThread: true });
        renderPanels();
    } catch (error) {
        console.warn('Email workspace: could not reload threads from server.', error);
    }

    try {
        await syncActiveEmailMailbox({ silent: true });
    } catch (error) {
        console.warn('Email workspace: IMAP sync failed.', error);
    }
}

async function ensureEmailWorkspaceLoaded({ force = false, renderWhileLoading = true, preferredMailboxId = '', preserveThread = true } = {}) {
    if (!hasPermission(state.session, PERMISSIONS.SEND_EMAIL)) {
        return;
    }

    if (state.emailWorkspace.isLoading) {
        return;
    }

    const shouldReload = force || !state.emailWorkspace.initialized;

    if (!shouldReload) {
        scheduleEmailWorkspaceAutoRefresh();
        void kickEmailWorkspaceBackgroundSync();
        return;
    }

    state.emailWorkspace.isLoading = true;
    if (renderWhileLoading) {
        renderPanels();
    }

    try {
        const mailboxes = await dataService.listEmailMailboxes();
        state.emailWorkspace.mailboxes = mailboxes;
        state.emailWorkspace.syncStatus = mailboxes.flatMap((mailbox) => Array.isArray(mailbox.syncState) ? mailbox.syncState : []);
        state.emailWorkspace.selectedMailboxId = resolveInitialEmailMailboxId(mailboxes, preferredMailboxId || state.emailWorkspace.selectedMailboxId);
        state.emailWorkspace.initialized = true;
        await loadEmailThreads({ renderWhileLoading: false, preserveThread });
    } catch (error) {
        flashNotice(error.message || 'Unable to load the CRM inbox.', 'error');
    } finally {
        state.emailWorkspace.isLoading = false;
        if (renderWhileLoading) {
            renderPanels();
        }
        scheduleEmailWorkspaceAutoRefresh();
    }
}

async function loadEmailThreads({ renderWhileLoading = true, preserveThread = true } = {}) {
    const mailboxId = normalizeWhitespace(state.emailWorkspace.selectedMailboxId);

    if (!mailboxId) {
        state.emailWorkspace.threads = [];
        state.emailWorkspace.selectedThreadId = '';
        state.emailWorkspace.selectedThread = null;
        if (renderWhileLoading) {
            renderPanels();
        }
        return;
    }

    if (renderWhileLoading) {
        state.emailWorkspace.isLoading = true;
        renderPanels();
    }

    try {
        const threads = await dataService.listEmailThreads({
            mailboxId,
            folder: state.emailWorkspace.selectedFolder,
            searchQuery: state.emailWorkspace.searchQuery,
            limit: 120
        });

        state.emailWorkspace.threads = threads;

        const selectedThreadId = preserveThread && threads.some((thread) => thread.id === state.emailWorkspace.selectedThreadId)
            ? state.emailWorkspace.selectedThreadId
            : normalizeWhitespace(threads[0]?.id);

        state.emailWorkspace.selectedThreadId = selectedThreadId;

        if (selectedThreadId) {
            await loadSelectedEmailThread({ renderWhileLoading: false, markRead: true });
        } else {
            state.emailWorkspace.selectedThread = null;
        }
    } catch (error) {
        flashNotice(error.message || 'Unable to load email threads.', 'error');
    } finally {
        if (renderWhileLoading) {
            state.emailWorkspace.isLoading = false;
            renderPanels();
        }
        scheduleEmailWorkspaceAutoRefresh();
    }
}

async function loadSelectedEmailThread({ renderWhileLoading = true, markRead = false } = {}) {
    const threadId = normalizeWhitespace(state.emailWorkspace.selectedThreadId);
    const mailboxId = normalizeWhitespace(state.emailWorkspace.selectedMailboxId);

    if (!threadId || !mailboxId) {
        state.emailWorkspace.selectedThread = null;
        if (renderWhileLoading) {
            renderPanels();
        }
        return;
    }

    if (renderWhileLoading) {
        state.emailWorkspace.isLoading = true;
        renderPanels();
    }

    try {
        const thread = await dataService.getEmailThread(threadId);
        state.emailWorkspace.selectedThread = thread;

        if (thread && markRead && Number(thread.unreadCount) > 0) {
            await dataService.markEmailThreadRead({ threadId, mailboxId });
            state.emailWorkspace.threads = state.emailWorkspace.threads.map((entry) =>
                entry.id === threadId
                    ? { ...entry, unreadCount: 0 }
                    : entry
            );
            state.emailWorkspace.selectedThread = {
                ...thread,
                unreadCount: 0,
                messages: (thread.messages || []).map((message) => ({
                    ...message,
                    isRead: true
                }))
            };
        }
    } catch (error) {
        flashNotice(error.message || 'Unable to open that email thread.', 'error');
    } finally {
        if (renderWhileLoading) {
            state.emailWorkspace.isLoading = false;
            renderPanels();
        }
    }
}

async function syncActiveEmailMailbox({ silent = false, forceFullResync = false } = {}) {
    const mailboxId = normalizeWhitespace(state.emailWorkspace.selectedMailboxId);

    if (!mailboxId) {
        return;
    }

    state.emailWorkspace.isSyncing = true;
    renderPanels();

    try {
        const result = await dataService.syncEmailMailbox({
            mailboxId,
            folders: ['INBOX', 'SENT'],
            forceFullResync
        });
        state.emailWorkspace.syncStatus = Array.isArray(result.syncState) ? result.syncState : [];
        state.emailWorkspace.mailboxes = getEmailWorkspaceMailboxes().map((mailbox) =>
            mailbox.id === mailboxId
                ? { ...mailbox, syncState: state.emailWorkspace.syncStatus }
                : mailbox
        );
        await loadEmailThreads({ renderWhileLoading: false, preserveThread: true });
        if (!silent) {
            flashNotice(
                forceFullResync
                    ? `Full resync complete. ${Number(result.syncedCount || 0).toLocaleString()} messages refreshed with bodies.`
                    : `Mailbox synced. ${Number(result.syncedCount || 0).toLocaleString()} messages checked.`,
                'success'
            );
        }
    } catch (error) {
        if (!silent) {
            flashNotice(error.message || 'Unable to sync the mailbox.', 'error');
        } else {
            console.warn('Mailbox sync failed (silent):', error?.message || error);
        }
    } finally {
        state.emailWorkspace.isSyncing = false;
        renderPanels();
        scheduleEmailWorkspaceAutoRefresh();
    }
}

async function openEmailComposerDrawer(options = {}) {
    await refreshEmailTemplates();
    const lead = getAccessibleClientById(options.clientId);
    const senderOptions = getEmailSenderOptions();
    const requestedSenderMode = resolveEmailComposerSenderMode(options.senderMode, senderOptions);
    const preferredMailboxId = requestedSenderMode === 'support'
        ? getSupportMailboxSender()?.id
        : getPersonalMailboxSender()?.id;

    if (state.drawerMode) {
        closeDrawer();
    }

    if (state.modal) {
        closeModal();
    }

    state.emailComposer = {
        ...createDefaultEmailComposerState(),
        leadId: lead?.id || '',
        threadId: normalizeWhitespace(options.threadId),
        inReplyTo: normalizeWhitespace(options.inReplyTo),
        references: normalizeWhitespace(options.references),
        composeMode: normalizeWhitespace(options.composeMode) || 'new',
        recipientEmail: String(options.recipientEmail ?? lead?.email ?? ''),
        recipientName: normalizeWhitespace(options.recipientName || lead?.fullName || lead?.firstName || lead?.lastName || ''),
        senderMode: requestedSenderMode,
        subject: String(options.subject ?? ''),
        bodyText: String(options.bodyText ?? '')
    };

    const composeInDrawerOnLeadPage = state.currentView === 'lead-detail';

    if (composeInDrawerOnLeadPage) {
        state.mobileSearchOpen = false;
        state.sidebarOpen = false;
        resetToolbarSuggestions();
        openDrawer('email-compose', { clientId: lead?.id || state.detailClientId || '' });
        render();
        return;
    }

    state.currentView = 'email';
    state.mobileSearchOpen = false;
    state.sidebarOpen = false;
    state.emailWorkspace.previewMode = 'compose';
    if (normalizeWhitespace(options.threadId)) {
        state.emailWorkspace.selectedThreadId = normalizeWhitespace(options.threadId);
    }
    resetToolbarSuggestions();
    syncShellState();
    await ensureEmailWorkspaceLoaded({ preferredMailboxId, renderWhileLoading: false, preserveThread: true });
    render();
}

function canSendEmailForLead(lead) {
    if (!lead) {
        return false;
    }

    return hasPermission(state.session, PERMISSIONS.SEND_EMAIL)
        && canAccessClient(lead)
        && Boolean(normalizeEmailAddress(lead.email));
}

function getLeadEmailHistory(lead) {
    return Array.isArray(lead?.emailHistory)
        ? [...lead.emailHistory].sort((left, right) => Date.parse(right.receivedAt ?? right.sentAt ?? right.createdAt ?? 0) - Date.parse(left.receivedAt ?? left.sentAt ?? left.createdAt ?? 0))
        : [];
}

function resolveLeadEmailHistoryIndex(leadId, total) {
    const id = normalizeWhitespace(leadId);
    if (!total) {
        return 0;
    }
    if (state.leadEmailHistoryCursor.clientId !== id) {
        return 0;
    }
    return Math.max(0, Math.min(total - 1, state.leadEmailHistoryCursor.index));
}

function getLeadEmailHistoryBodyPreview(entry) {
    const text = normalizeEmailBodyForDisplay(entry?.bodyText || '');
    if (text) {
        return text;
    }
    const fromHtml = String(entry?.bodyHtml || '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (fromHtml) {
        return fromHtml;
    }
    return normalizeWhitespace(entry?.snippet || '') || 'No message body.';
}

function getMailboxSenderForKind(mailboxKind = 'personal') {
    return normalizeWhitespace(mailboxKind).toLowerCase() === 'support'
        ? getSupportMailboxSender()
        : getPersonalMailboxSender();
}

async function handleSignatureAssetUpload(fileInput) {
    const form = fileInput?.closest('form');
    const [file] = fileInput?.files ?? [];

    if (!form || !file) {
        return;
    }

    const mailboxKind = normalizeWhitespace(fileInput.dataset.mailboxKind).toLowerCase() === 'support' ? 'support' : 'personal';
    const sender = getMailboxSenderForKind(mailboxKind);
    const signatureDraft = collectSignatureDraftFromForm(form);
    const uploadResult = normalizeWhitespace(fileInput.dataset.signatureUpload) === 'banner'
        ? await dataService.uploadSignatureBanner(sender?.id, file, {
            senderKind: mailboxKind,
            ownerUserId: sender?.ownerUserId || state.session?.id || '',
            senderEmail: signatureDraft.senderEmail || sender?.senderEmail || ''
        })
        : await dataService.uploadSignatureHeadshot(sender?.id, file, {
            senderKind: mailboxKind,
            ownerUserId: sender?.ownerUserId || state.session?.id || '',
            senderEmail: signatureDraft.senderEmail || sender?.senderEmail || ''
        });

    const assetKind = normalizeWhitespace(fileInput.dataset.signatureUpload) === 'banner' ? 'banner' : 'headshot';
    const assetLabel = assetKind === 'banner' ? 'CTA banner' : 'Headshot';
    const feedbackKey = getSignatureAssetFeedbackKey(mailboxKind, assetKind);
    const hiddenInput = form.querySelector(`[data-signature-asset-path="${assetKind}"]`);
    const previewContainer = form.querySelector(`[data-signature-asset-preview="${assetKind}"]`);
    const assetCard = previewContainer?.closest('.crm-signature-asset-card');
    const assetStatusLabel = assetCard?.querySelector('.crm-signature-asset-head span');

    if (hiddenInput) {
        hiddenInput.value = uploadResult.path;
    }

    if (previewContainer) {
        const localPreviewUrl = URL.createObjectURL(file);
        setSignatureAssetPreview(previewContainer, localPreviewUrl, assetLabel);
    }

    if (assetStatusLabel) {
        assetStatusLabel.textContent = 'Uploaded';
    }

    fileInput.value = '';
    setSignatureEditorMode(form, 'template');
    showInlineActionFeedback(feedbackKey, `${assetLabel} uploaded. Save the mailbox to apply it.`, 'success');
}

async function openReplyComposer(thread, { includeAll = false } = {}) {
    if (!thread) {
        return;
    }

    await refreshEmailTemplates();

    const latestMessage = Array.isArray(thread.messages) && thread.messages.length
        ? thread.messages[thread.messages.length - 1]
        : null;
    const selectedMailbox = getEmailWorkspaceSelectedMailbox();

    state.emailComposer = {
        ...createDefaultEmailComposerState(),
        leadId: normalizeWhitespace(thread.leadId),
        threadId: normalizeWhitespace(thread.id),
        inReplyTo: normalizeWhitespace(latestMessage?.messageIdHeader),
        references: normalizeWhitespace(latestMessage?.referencesHeader || latestMessage?.messageIdHeader),
        composeMode: includeAll ? 'reply-all' : 'reply',
        recipientEmail: buildReplyRecipientList(thread, { includeAll }),
        recipientName: '',
        senderMode: selectedMailbox?.kind === 'support' ? 'support' : getDefaultEmailSenderMode(),
        subject: buildReplySubject(thread.subject),
        bodyText: '',
        bodyHtml: '',
        emailFormat: 'plain'
    };
    state.emailWorkspace.previewMode = 'compose';
    renderPanels();
}

function renderLeadEmailHistoryCard(lead) {
    const emailHistory = getLeadEmailHistory(lead);
    const canSendEmail = canSendEmailForLead(lead);
    const total = emailHistory.length;
    const pageIndex = resolveLeadEmailHistoryIndex(lead.id, total);
    const entry = total ? emailHistory[pageIndex] : null;
    const positionLabel = total ? `${pageIndex + 1} of ${total}` : '';
    const bodyPreview = entry ? getLeadEmailHistoryBodyPreview(entry) : '';

    return `
        <section class="crm-card lead-detail-side-card lead-detail-email-card">
            <div class="panel-head">
                <div>
                    <span class="lead-detail-card-label">Email</span>
                    <h2 class="section-title">Email history</h2>
                </div>
                ${canSendEmail ? `
                    <button class="crm-button-secondary lead-detail-action-button" type="button" data-action="open-email-composer" data-client-id="${escapeHtml(lead.id)}">
                        <i class="fa-solid fa-paper-plane"></i> Send Email
                    </button>
                ` : ''}
            </div>

            ${total ? `
                <div class="crm-email-history-pager">
                    <button
                        class="crm-button-ghost crm-email-history-pager-btn"
                        type="button"
                        data-action="lead-email-history-nav"
                        data-client-id="${escapeHtml(lead.id)}"
                        data-direction="-1"
                        ${pageIndex <= 0 ? 'disabled' : ''}
                        aria-label="Newer message"
                    >
                        <i class="fa-solid fa-chevron-up"></i> Newer
                    </button>
                    <span class="crm-email-history-pager-label">${escapeHtml(positionLabel)}</span>
                    <button
                        class="crm-button-ghost crm-email-history-pager-btn"
                        type="button"
                        data-action="lead-email-history-nav"
                        data-client-id="${escapeHtml(lead.id)}"
                        data-direction="1"
                        ${pageIndex >= total - 1 ? 'disabled' : ''}
                        aria-label="Older message"
                    >
                        Older <i class="fa-solid fa-chevron-down"></i>
                    </button>
                </div>
                <div class="history-list crm-email-history-list crm-email-history-list-single">
                    <article class="history-card crm-email-history-card ${escapeHtml(entry.status || 'sent')}">
                        <div class="history-head">
                            <div>
                                <div class="history-title">${escapeHtml(entry.subject || 'No subject')}</div>
                                <div class="panel-subtitle">${escapeHtml(entry.senderDisplayName || entry.senderName || 'CRM user')} · ${escapeHtml(entry.toEmail || lead.email || 'No recipient')}</div>
                            </div>
                            <span class="summary-chip ${escapeHtml(entry.status || 'sent')}">${escapeHtml(titleCase(entry.displayStatus || entry.status || 'sent'))}</span>
                        </div>
                        <div class="note-history-copy crm-email-history-body-scroll">${escapeHtml(bodyPreview)}</div>
                        <div class="crm-email-history-meta">
                            <span>${escapeHtml(formatDateTime(entry.receivedAt || entry.sentAt || entry.createdAt))}</span>
                            <span>${escapeHtml(entry.direction === 'incoming' ? 'Incoming' : (entry.senderKind === 'support' ? 'Support inbox' : 'Personal mailbox'))}</span>
                            ${entry.errorMessage ? `<span class="crm-email-history-error">${escapeHtml(entry.errorMessage)}</span>` : ''}
                        </div>
                    </article>
                </div>
            ` : '<div class="panel-subtitle lead-detail-empty-copy">No email has been logged for this record yet.</div>'}
        </section>
    `;
}

function renderEmailComposeDrawer() {
    const lead = getEmailComposerLead();
    const senderOptions = getEmailSenderOptions();
    const draft = {
        ...createDefaultEmailComposerState(),
        ...state.emailComposer,
        leadId: lead?.id || normalizeWhitespace(state.emailComposer.leadId),
        emailFormat: state.emailComposer.emailFormat === 'html' ? 'html' : 'plain',
        bodyHtml: String(state.emailComposer.bodyHtml ?? '')
    };
    const defaultSenderMode = resolveEmailComposerSenderMode(draft.senderMode, senderOptions);
    const normalizedRecipientEmail = normalizeEmailAddress(draft.recipientEmail);
    const leadEmail = normalizeEmailAddress(lead?.email);
    const titleTarget = lead?.fullName || normalizedRecipientEmail || draft.recipientName || 'recipient';
    const subtitle = lead
        ? `Send from your connected mailbox${getSupportMailboxSender() && canUseSupportMailbox() ? ' or the support inbox' : ''} without leaving CRM.`
        : `Send from your connected mailbox${getSupportMailboxSender() && canUseSupportMailbox() ? ' or the support inbox' : ''} without leaving CRM.`;

    return `
        <div class="drawer-surface">
            <div class="drawer-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-envelope"></i> Email</span>
                    <h2 class="drawer-title">${escapeHtml(lead ? `Email ${titleTarget}` : 'Compose Email')}</h2>
                    <p class="panel-subtitle">${escapeHtml(subtitle)}</p>
                </div>
                <button class="crm-button-ghost" data-action="close-drawer"><i class="fa-solid fa-xmark"></i></button>
            </div>

            ${!senderOptions.length ? `
                <div class="crm-admin-empty compact">
                    <div>Connect your mailbox in Settings before sending CRM email.</div>
                </div>
                <div class="drawer-actions">
                    <button class="crm-button-secondary" type="button" data-action="jump-to-view" data-view="settings" data-settings-section="personal_mailbox" data-mailbox-kind="personal">
                        <i class="fa-solid fa-gear"></i> Open Settings
                    </button>
                    <button class="crm-button-ghost" type="button" data-action="close-drawer">Close</button>
                </div>
            ` : `
                <form id="email-compose-form" class="crm-email-drawer-form">
                    <input type="hidden" name="leadId" value="${escapeHtml(draft.leadId || '')}">
                    <div class="form-grid">
                        <label class="form-field form-field-full">
                            <span class="form-label">To</span>
                            <input
                                class="crm-input"
                                name="recipientEmail"
                                type="email"
                                value="${escapeHtml(draft.recipientEmail || '')}"
                                placeholder="name@example.com"
                                autocomplete="email"
                                maxlength="254"
                                required
                            >
                        </label>
                        ${lead ? `
                            <div class="crm-email-drawer-note form-field-full">
                                Logged to this lead only while the recipient stays on <strong>${escapeHtml(leadEmail || 'the saved lead email')}</strong>.
                            </div>
                        ` : ''}
                        <label class="form-field">
                            <span class="form-label">From</span>
                            ${senderOptions.length > 1 ? `
                                <select class="crm-select" name="senderMode">
                                    ${senderOptions.map((option) => `
                                        <option value="${escapeHtml(option.value)}" ${option.value === defaultSenderMode ? 'selected' : ''}>${escapeHtml(option.label)}</option>
                                    `).join('')}
                                </select>
                            ` : `
                                <input type="hidden" name="senderMode" value="${escapeHtml(defaultSenderMode)}">
                                <input class="crm-input" value="${escapeHtml(senderOptions[0]?.label || 'Personal mailbox')}" readonly>
                            `}
                        </label>
                        ${buildEmailTemplateControlsHtml(state.emailTemplates)}
                        <label class="form-field form-field-full">
                            <span class="form-label">Subject</span>
                            <input
                                class="crm-input"
                                name="subject"
                                value="${escapeHtml(draft.subject || '')}"
                                placeholder="Follow-up from Blue Chip Signals"
                                maxlength="160"
                                required
                            >
                        </label>
                        ${buildEmailComposeBodySection(draft)}
                    </div>
                    <div class="drawer-actions">
                        <button class="crm-button" type="submit"><i class="fa-solid fa-paper-plane"></i> Send Email</button>
                        <button class="crm-button-ghost" type="button" data-action="close-drawer">Cancel</button>
                    </div>
                </form>
            `}
        </div>
    `;
}

function aggregateCounts(values) {
    const counts = values.reduce((map, value) => {
        const key = normalizeWhitespace(value) || 'unassigned';
        map.set(key, (map.get(key) ?? 0) + 1);
        return map;
    }, new Map());

    return [...counts.entries()].sort((left, right) => right[1] - left[1]);
}

function getVisibleClients(scope = getDefaultScopeForView()) {
    const clients = getScopedClients(scope);

    if (scope !== 'leads' || !hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)) {
        return clients;
    }

    const assignmentState = getLeadAssignmentStateForScope(scope);

    if (assignmentState === 'assigned') {
        return clients.filter((client) => normalizeWhitespace(client.assignedRepId));
    }

    if (assignmentState === 'unassigned') {
        return clients.filter((client) => !normalizeWhitespace(client.assignedRepId));
    }

    return clients;
}

function getLeadNavigationSet(scope = getDefaultScopeForView()) {
    if (supportsServerWorkspacePaging()) {
        const workspaceRows = getWorkspacePageRows(scope);

        if (workspaceRows.length) {
            return workspaceRows;
        }
    }

    return getVisibleClients(scope);
}

function getScopedClients(scope = 'leads', options = {}) {
    const ignoreSearch = options.ignoreSearch === true;
    const ignoreFilters = options.ignoreFilters === true;
    const filtersKey = JSON.stringify({
        scope,
        ignoreSearch,
        ignoreFilters,
        search: normalizeWhitespace(state.workspaceSearch).toLowerCase(),
        status: state.filters.status,
        tag: state.filters.tag,
        multi: state.filters.multi
    });
    const sortKey = `${state.sort.field}:${state.sort.direction}`;

    if (
        visibleClientsCache.clientsRef === state.clients
        && visibleClientsCache.filtersKey === filtersKey
        && visibleClientsCache.sortKey === sortKey
    ) {
        return visibleClientsCache.result;
    }

    const searchTerm = normalizeWhitespace(state.workspaceSearch).toLowerCase();
    const matchers = buildFilterMatchers();
    const result = [...state.clients]
        .filter((client) => {
            if (!canAccessClient(client)) {
                return false;
            }

            if (!matchesScope(client, scope)) {
                return false;
            }

            if (!ignoreFilters) {
                if (state.filters.status !== 'all' && client.status !== state.filters.status) {
                    return false;
                }

                if (state.filters.tag !== 'all' && !client.tags.includes(state.filters.tag)) {
                    return false;
                }

                if (!matchesMultiValueFilters(client, matchers)) {
                    return false;
                }
            }

            if (ignoreSearch || !searchTerm) {
                return true;
            }

            const searchable = [
                client.fullName,
                client.firstName,
                client.lastName,
                client.email,
                client.phone,
                client.phoneKey,
                client.businessName,
                client.tags.join(' '),
                client.notes,
                client.status,
                client.assignedTo,
                client.subscriptionType,
                client.timeZone
            ].join(' ').toLowerCase();

            return searchable.includes(searchTerm);
        })
        .sort((left, right) => compareClients(left, right, state.sort));

    visibleClientsCache.clientsRef = state.clients;
    visibleClientsCache.filtersKey = filtersKey;
    visibleClientsCache.sortKey = sortKey;
    visibleClientsCache.result = result;

    return result;
}

function matchesScope(client, scope) {
    if (scope === 'members') {
        return client.lifecycleType === 'member';
    }

    if (scope === 'all') {
        return true;
    }

    return client.lifecycleType !== 'member';
}

function canAccessClient(client) {
    if (!client) {
        return false;
    }

    if (hasPermission(state.session, PERMISSIONS.VIEW_ALL_RECORDS)) {
        return true;
    }

    return client.assignedRepId === state.session?.id;
}

function getAccessibleClientById(clientId) {
    const client = state.clients.find((item) => item.id === clientId) || null;
    return canAccessClient(client) ? client : null;
}

function buildFilterMatchers() {
    return {
        firstNames: new Set(state.filters.multi.firstNames.map((value) => value.toLowerCase())),
        lastNames: new Set(state.filters.multi.lastNames.map((value) => value.toLowerCase())),
        areaCodes: new Set(state.filters.multi.areaCodes),
        subscriptionTypes: new Set(state.filters.multi.subscriptionTypes.map((value) => value.toLowerCase())),
        timeZones: new Set(state.filters.multi.timeZones.map((value) => value.toLowerCase()))
    };
}

function matchesMultiValueFilters(client, matchers) {
    const firstName = normalizeWhitespace(client.firstName).toLowerCase();
    const lastName = normalizeWhitespace(client.lastName).toLowerCase();
    const areaCode = extractAreaCode(client.phoneKey || client.phone);
    const subscriptionType = normalizeWhitespace(client.subscriptionType).toLowerCase();
    const timeZone = normalizeWhitespace(client.timeZone).toLowerCase();

    if (matchers.firstNames.size && !matchers.firstNames.has(firstName)) {
        return false;
    }

    if (matchers.lastNames.size && !matchers.lastNames.has(lastName)) {
        return false;
    }

    if (matchers.areaCodes.size && !matchers.areaCodes.has(areaCode)) {
        return false;
    }

    if (matchers.subscriptionTypes.size && !matchers.subscriptionTypes.has(subscriptionType)) {
        return false;
    }

    if (matchers.timeZones.size && !matchers.timeZones.has(timeZone)) {
        return false;
    }

    return true;
}

function getPaginatedClients(clients) {
    const totalPages = Math.max(1, Math.ceil(clients.length / state.pageSize));

    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = (state.page - 1) * state.pageSize;
    return clients.slice(start, start + state.pageSize);
}

function compareClients(left, right, sort) {
    const direction = sort.direction === 'asc' ? 1 : -1;
    const leftValue = getComparableValue(left, sort.field);
    const rightValue = getComparableValue(right, sort.field);

    if (typeof leftValue === 'number' || typeof rightValue === 'number') {
        return ((leftValue || 0) - (rightValue || 0)) * direction;
    }

    return String(leftValue || '').localeCompare(String(rightValue || '')) * direction;
}

function getComparableValue(client, field) {
    switch (field) {
        case 'name':
            return client.fullName || '';
        case 'tags':
            return client.tags.join(', ');
        case 'notes':
            return client.notes || '';
        case 'updatedAt':
            return Date.parse(client.updatedAt || 0);
        default:
            return client[field] || '';
    }
}

function getAvailableTags() {
    return [...getActiveTagLabels()].sort((left, right) => left.localeCompare(right));
}

function dedupeAllowedTags(tags) {
    const allowedMap = buildAllowedTagMap(getActiveTagLabels());

    return parseTags(tags)
        .map((tag) => allowedMap.get(tag.toLowerCase()) || tag)
        .filter((tag, index, values) => values.findIndex((value) => value.toLowerCase() === tag.toLowerCase()) === index);
}

function buildAllowedTagMap(tags = state.allowedTags) {
    return parseTags(tags).reduce((map, tag) => {
        map.set(tag.toLowerCase(), tag);
        return map;
    }, new Map());
}

function getTagSuggestions(query, selectedTags = []) {
    const selectedKeys = new Set(parseTags(selectedTags).map((tag) => tag.toLowerCase()));
    const normalizedQuery = normalizeWhitespace(query).toLowerCase();

    return parseTags(getActiveTagLabels())
        .filter((tag) => !selectedKeys.has(tag.toLowerCase()))
        .filter((tag) => !normalizedQuery || tag.toLowerCase().includes(normalizedQuery))
        .slice(0, 8);
}

function getVisibleSavedFilters() {
    return state.savedFilters;
}

function canManageSavedFilter(filter) {
    return canManageSavedFilterForSession(state.session, filter);
}

function getActiveFilterCount() {
    return Object.values(state.filters.multi).reduce((count, values) => count + values.length, 0)
        + (state.filters.status !== 'all' ? 1 : 0)
        + (state.filters.tag !== 'all' ? 1 : 0);
}

function openFilterAccordionForActiveGroups({ includeDefault = false } = {}) {
    let hasOpenGroup = false;

    MULTI_FILTER_CONFIG.forEach((config) => {
        const hasValues = Boolean(state.filters.multi[config.key]?.length);
        if (hasValues) {
            state.filterAccordionOpen[config.key] = true;
            hasOpenGroup = true;
        }
    });

    if (!hasOpenGroup && includeDefault) {
        state.filterAccordionOpen[DEFAULT_MULTI_FILTER_SECTION_KEY] = true;
    }
}

function initializeFilterAccordionState() {
    state.filterAccordionOpen = createDefaultFilterAccordionState();
    openFilterAccordionForActiveGroups({ includeDefault: true });
    state.filterAccordionInitialized = true;
}

function toggleFilterAccordionSection(sectionKey) {
    if (!Object.prototype.hasOwnProperty.call(state.filterAccordionOpen, sectionKey)) {
        return;
    }

    state.filterAccordionOpen[sectionKey] = !state.filterAccordionOpen[sectionKey];
    state.filterAccordionInitialized = true;
}

function focusAdvancedFilterTrigger() {
    requestAnimationFrame(() => {
        document.querySelector('.lead-history-advanced-shell [data-action="open-filters"]')?.focus();
    });
}

function closeAdvancedFiltersPanel({ shouldFocusTrigger = false } = {}) {
    if (!state.filtersPanelOpen) {
        return;
    }

    state.filtersPanelOpen = false;
    renderPanels();

    if (shouldFocusTrigger) {
        focusAdvancedFilterTrigger();
    }
}

function getDefaultScopeForView() {
    return state.currentView === 'members' ? 'members' : 'leads';
}

function getSortIcon(field) {
    if (state.sort.field !== field) {
        return 'fa-sort';
    }

    return state.sort.direction === 'asc' ? 'fa-sort-up' : 'fa-sort-down';
}

const WORKSPACE_SORT_LABELS = {
    name: 'Name',
    email: 'Email',
    phone: 'Phone',
    tags: 'Tags',
    notes: 'Notes',
    status: 'Status',
    updatedAt: 'Updated'
};

function getSortLabel() {
    const field = WORKSPACE_SORT_LABELS[state.sort.field] || titleCase(state.sort.field || 'updatedAt');
    return `${field} ${state.sort.direction === 'asc' ? '↑' : '↓'}`;
}

// Deterministic per-tag hue (0-359) so the same tag always renders the same color.
// CSS turns this into a translucent dark-luxury chip via hsl/hsla(var(--tag-h) ...).
function getTagHue(tag) {
    const label = normalizeWhitespace(tag).toLowerCase();

    if (!label) {
        return 43;
    }

    let hash = 0;
    for (let index = 0; index < label.length; index += 1) {
        hash = (hash * 31 + label.charCodeAt(index)) >>> 0;
    }

    return hash % 360;
}

function isDrawerOpen() {
    return ['create', 'create-member', 'lookup-preview', 'calendar-event', 'email-compose'].includes(state.drawerMode);
}

function createBlankClient(lifecycleType = 'lead') {
    return {
        id: '',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        tags: [],
        notes: '',
        status: lifecycleType === 'member' ? 'won' : 'new',
        subscriptionType: '',
        timeZone: 'Unknown',
        timezoneOverridden: false,
        assignedRepId: state.session?.id || '',
        assignedTo: state.session?.name || '',
        lifecycleType,
        disposition: '',
        followUpAction: '',
        followUpAt: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
}

function buildClientMetaLine(client) {
    return [
        client.assignedTo || 'Unassigned',
        client.lifecycleType === 'member' ? 'Member' : 'Lead',
        client.subscriptionType || null,
        client.timeZone || null
    ].filter(Boolean).join(' · ');
}

function buildLeadDetailSummary(lead) {
    return [
        lead.phone || 'No phone',
        lead.email || 'No email',
        lead.assignedTo || 'Unassigned',
        lead.lifecycleType === 'member' ? 'Member' : 'Lead'
    ].join(' · ');
}

function toDateTimeInputValue(value) {
    if (!value) {
        return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    const pad = (part) => String(part).padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function addFilterTokens(groupKey, rawValue) {
    const config = MULTI_FILTER_LOOKUP[groupKey];

    if (!config) {
        return false;
    }

    const nextValues = config.parser(rawValue);

    if (!nextValues.length) {
        return false;
    }

    const merged = [...state.filters.multi[groupKey]];
    const existing = new Set(merged.map((value) => value.toLowerCase()));
    let changed = false;

    nextValues.forEach((value) => {
        const key = value.toLowerCase();

        if (!existing.has(key)) {
            merged.push(value);
            existing.add(key);
            changed = true;
        }
    });

    if (!changed) {
        return false;
    }

    state.filters.multi[groupKey] = merged;
    state.activeSavedFilterId = null;
    state.page = 1;
    return true;
}

function setSelectFilterValue(groupKey, rawValue) {
    const config = MULTI_FILTER_LOOKUP[groupKey];

    if (!config?.options) {
        return false;
    }

    const normalizedValue = normalizeWhitespace(rawValue);
    const canonicalValue = config.options.find((option) => option.toLowerCase() === normalizedValue.toLowerCase()) || '';
    const nextValues = canonicalValue ? [canonicalValue] : [];
    const currentValues = state.filters.multi[groupKey];

    if (currentValues.length === nextValues.length && currentValues.every((value, index) => value === nextValues[index])) {
        return false;
    }

    state.filters.multi[groupKey] = nextValues;
    state.activeSavedFilterId = null;
    state.page = 1;
    return true;
}

function removeFilterToken(groupKey, rawValue) {
    const current = state.filters.multi[groupKey];
    const valueKey = String(rawValue ?? '').toLowerCase();
    const next = current.filter((value) => value.toLowerCase() !== valueKey);

    if (next.length === current.length) {
        return;
    }

    state.filters.multi[groupKey] = next;
    state.activeSavedFilterId = null;
    state.page = 1;
}

function clearFilterGroup(groupKey) {
    state.filters.multi[groupKey] = [];
    state.activeSavedFilterId = null;
    state.page = 1;
}

function clearClientFilters() {
    state.filters = normalizeFilterState(createDefaultFilters());
    state.activeFilterFields = [];
    state.fieldSearch = '';
    state.activeSavedFilterId = null;
    state.page = 1;
}

function normalizeFilterState(filters) {
    const input = filters && typeof filters === 'object' ? filters : {};

    return {
        status: normalizeLeadStatusFilter(input.status),
        tag: typeof input.tag === 'string' && input.tag ? input.tag : 'all',
        multi: Object.fromEntries(MULTI_FILTER_CONFIG.map((config) => {
            const rawValues = Array.isArray(input.multi?.[config.key]) ? input.multi[config.key] : [];
            return [config.key, config.parser(rawValues.join('\n'))];
        }))
    };
}

function sanitizeLeadPayloadForSession(payload, existingLead = null) {
    const nextPayload = {
        ...payload
    };

    nextPayload.tags = dedupeAllowedTags(payload.tags);
    nextPayload.assignedRepId = normalizeWhitespace(nextPayload.assignedRepId || '');
    nextPayload.assignedTo = nextPayload.assignedRepId ? (getUserNameById(nextPayload.assignedRepId) || '') : '';
    nextPayload.lifecycleType = nextPayload.lifecycleType || existingLead?.lifecycleType || 'lead';
    nextPayload.status = normalizeLeadStatus(nextPayload.status || existingLead?.status || 'new');
    nextPayload.disposition = normalizeWhitespace(nextPayload.disposition || '');
    if (Object.prototype.hasOwnProperty.call(nextPayload, 'followUpAction')) {
        nextPayload.followUpAction = normalizeWhitespace(nextPayload.followUpAction || '');
    }
    if (Object.prototype.hasOwnProperty.call(nextPayload, 'followUpAt')) {
        nextPayload.followUpAt = normalizeWhitespace(nextPayload.followUpAt || '');
    }
    if (Object.prototype.hasOwnProperty.call(nextPayload, 'timeZone')) {
        nextPayload.timeZone = normalizeWhitespace(nextPayload.timeZone || '');
    }

    if (!nextPayload.assignedRepId) {
        nextPayload.assignedRepId = existingLead?.assignedRepId || state.session.id;
        nextPayload.assignedTo = getUserNameById(nextPayload.assignedRepId) || existingLead?.assignedTo || state.session.name;
    }

    if (!hasPermission(state.session, PERMISSIONS.EDIT_ADMIN_FIELDS)) {
        nextPayload.assignedRepId = existingLead ? (existingLead.assignedRepId || '') : state.session.id;
        nextPayload.assignedTo = existingLead ? (existingLead.assignedTo || '') : state.session.name;
        nextPayload.lifecycleType = existingLead?.lifecycleType || 'lead';
        nextPayload.subscriptionType = existingLead?.subscriptionType || '';

        if (!canEditLeadField(state.session, 'timeZone', existingLead, { workflowOnly: false })) {
            delete nextPayload.timeZone;
        }
    }

    if (nextPayload.disposition.toLowerCase() === 'won') {
        nextPayload.lifecycleType = 'member';
        nextPayload.status = 'won';

        if (!nextPayload.assignedRepId) {
            nextPayload.assignedRepId = state.session.id;
            nextPayload.assignedTo = state.session.name;
        }
    }

    if (isToDispositionValue(nextPayload.disposition)) {
        const seniorRep = getSeniorRepUsers().find((user) => user.id === normalizeWhitespace(payload.toSeniorRepId));

        if (!seniorRep) {
            throw new Error('Choose a senior rep before saving a TO disposition.');
        }

        nextPayload.assignedRepId = seniorRep.id;
        nextPayload.assignedTo = seniorRep.name;
        nextPayload.lifecycleType = 'lead';
    }

    if (nextPayload.lifecycleType === 'member') {
        nextPayload.status = 'won';
    } else if (nextPayload.status === 'won') {
        nextPayload.lifecycleType = 'member';

        if (!nextPayload.assignedRepId) {
            nextPayload.assignedRepId = existingLead?.assignedRepId || state.session.id;
            nextPayload.assignedTo = getUserNameById(nextPayload.assignedRepId) || existingLead?.assignedTo || state.session.name;
        }
    }

    return nextPayload;
}

function getRoleLabel(role) {
    if (role === 'admin') {
        return 'Admin';
    }

    if (role === 'support') {
        return 'Support';
    }

    if (role === 'senior') {
        return 'Senior Rep';
    }

    return 'Sales';
}

function isToDispositionValue(value) {
    return normalizeWhitespace(value).toLowerCase() === 'to';
}

function getAssignableUsers({ includeAdmin = true, includeSupport = false, salesFloorOnly = false, seniorOnly = false, includeInactive = false } = {}) {
    return state.users.filter((user) => {
        if (!includeInactive && user.isActive === false) {
            return false;
        }

        if (seniorOnly) {
            return user.role === 'senior';
        }

        if (salesFloorOnly) {
            return user.role === 'sales' || user.role === 'senior';
        }

        if (!includeAdmin && user.role === 'admin') {
            return false;
        }

        if (!includeSupport && user.role === 'support') {
            return false;
        }

        return true;
    }).sort((left, right) => left.name.localeCompare(right.name));
}

function getSalesUsers() {
    return getAssignableUsers({ includeAdmin: false, salesFloorOnly: true });
}

function getSeniorRepUsers() {
    return getAssignableUsers({ includeAdmin: false, seniorOnly: true });
}

function getUserNameById(userId) {
    return state.users.find((user) => user.id === userId)?.name || '';
}

function getActiveTagDefinitions() {
    return state.tagDefinitions.filter((definition) => definition.isArchived !== true);
}

function getActiveTagLabels() {
    return getActiveTagDefinitions().map((definition) => definition.label);
}

function getActiveDispositionDefinitions() {
    return state.dispositionDefinitions.filter((definition) => definition.isArchived !== true);
}

function getDispositionOptions(currentValue = '') {
    const activeLabels = getActiveDispositionDefinitions().map((definition) => definition.label);
    if (currentValue && !activeLabels.some((label) => label.toLowerCase() === currentValue.toLowerCase())) {
        return [currentValue, ...activeLabels];
    }

    return activeLabels;
}

function normalizeLeadStatus(status) {
    const key = normalizeWhitespace(status).toLowerCase();
    if (key === 'member') {
        return 'won';
    }

    return CRM_STATUS_OPTIONS.includes(key) ? key : 'new';
}

function normalizeLeadStatusFilter(status) {
    if (normalizeWhitespace(status).toLowerCase() === 'all') {
        return 'all';
    }

    return normalizeLeadStatus(status);
}

function canEditCurrentLead(lead) {
    return canEnterLeadEditMode(state.session, lead);
}

function canEditLeadWorkflowField(lead, fieldName) {
    return canEditLeadField(state.session, fieldName, lead, { workflowOnly: true });
}

function canAddNotesToLead(lead) {
    if (!lead) {
        return false;
    }

    if (isAdminSession(state.session)) {
        return true;
    }

    return isSalesWorkspaceSession(state.session) && lead.lifecycleType !== 'member';
}

function getLeadNoteById(lead, noteId) {
    return (lead?.noteHistory || []).find((entry) => entry.id === noteId) || null;
}

function getLeadFormSnapshot(lead) {
    return {
        firstName: lead.firstName || '',
        lastName: lead.lastName || '',
        email: lead.email || '',
        phone: lead.phone || '',
        status: lead.status || 'new',
        disposition: lead.disposition || '',
        subscriptionType: lead.subscriptionType || '',
        timeZone: lead.timezoneOverridden ? (lead.timeZone || '') : '',
        assignedRepId: lead.assignedRepId || '',
        lifecycleType: lead.lifecycleType || 'lead',
        tags: parseTags(lead.tags || []).join(', ')
    };
}

function getLeadFormState(form) {
    const formData = new FormData(form);

    return {
        firstName: normalizeWhitespace(formData.get('firstName')),
        lastName: normalizeWhitespace(formData.get('lastName')),
        email: normalizeWhitespace(formData.get('email')).toLowerCase(),
        phone: normalizeWhitespace(formData.get('phone')),
        status: normalizeLeadStatus(formData.get('status')),
        disposition: normalizeWhitespace(formData.get('disposition')),
        subscriptionType: normalizeWhitespace(formData.get('subscriptionType')),
        timeZone: normalizeWhitespace(formData.get('timeZone')),
        assignedRepId: normalizeWhitespace(formData.get('assignedRepId')),
        lifecycleType: normalizeWhitespace(formData.get('lifecycleType')) || 'lead',
        tags: parseTags(formData.get('tags')).join(', ')
    };
}

function hasUnsavedLeadEditChanges(form, lead) {
    return JSON.stringify(getLeadFormState(form)) !== JSON.stringify(getLeadFormSnapshot(lead));
}

function getLeadHistoryEntries(lead) {
    return [...(lead?.activityLog || [])]
        .sort((left, right) => Date.parse(right.changedAt ?? right.createdAt ?? 0) - Date.parse(left.changedAt ?? left.createdAt ?? 0));
}

function looksLikeCrmUserId(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalizeWhitespace(value));
}

function resolveHistoryActorName(name, userId) {
    const normalizedName = normalizeWhitespace(name);
    const normalizedUserId = normalizeWhitespace(userId);

    if (normalizedUserId) {
        const matchedUser = state.users.find((user) => user.id === normalizedUserId) || authService.getUserById(normalizedUserId);

        if (matchedUser?.role === 'admin') {
            return 'Admin';
        }

        if (matchedUser?.name) {
            return matchedUser.name;
        }
    }

    if (normalizedName && !looksLikeCrmUserId(normalizedName)) {
        return normalizedName;
    }

    if (normalizedUserId && looksLikeCrmUserId(normalizedUserId)) {
        return 'Admin';
    }

    return normalizedName || normalizedUserId || '';
}

function getLeadHistoryActorLabel(entry) {
    return resolveHistoryActorName(entry?.changedByName, entry?.changedByUserId)
        || resolveHistoryActorName(entry?.createdByName, entry?.createdByUserId)
        || 'System';
}

function getLeadDetailDispositionOptions(lead) {
    const currentValue = normalizeWhitespace(lead?.disposition || '');
    const options = getDispositionOptions(currentValue);
    return currentValue && !options.includes(currentValue) ? [currentValue, ...options] : options;
}

function openModal(modal) {
    state.modal = modal;
    renderModal();
}

function closeModal() {
    state.modal = null;
    state.importFlow = null;
    renderModal();
}

function openDrawer(mode, options = {}) {
    state.drawerMode = mode;
    state.drawerClientId = options.clientId || null;
    state.drawerEventId = options.eventId || null;
    state.drawerDate = options.date || '';
    state.calendar.formDraft = null;
    if (mode === 'calendar-event') {
        syncCalendarClientPickerFromDrawerContext();
    }
    renderDrawer();
    syncShellState();
}

function closeDrawer() {
    window.clearTimeout(calendarClientSuggestionsTimer);
    calendarClientSuggestionsRequestId += 1;
    state.drawerMode = null;
    state.drawerClientId = null;
    state.drawerEventId = null;
    state.drawerDate = '';
    state.emailComposer = createDefaultEmailComposerState();
    state.calendar.clientPicker = createDefaultCalendarClientPickerState();
    state.calendar.formDraft = null;
    syncShellState();
    renderDrawer();
}

async function openSearchPreviewDrawer(clientId) {
    if (!clientId) {
        return;
    }

    try {
        const detailedLead = await dataService.getClientById(clientId);

        if (!detailedLead || !canAccessClient(detailedLead)) {
            flashNotice('That lead is not assigned to your session.', 'error');
            return;
        }

        mergeClientCache([detailedLead]);
        setSearchShellExpanded(false);
        state.drawerMode = 'lookup-preview';
        state.drawerClientId = clientId;
        state.drawerEventId = null;
        state.drawerDate = '';
        renderDrawer();
        syncShellState();
    } catch (error) {
        flashNotice(error.message || 'Unable to load the lead preview.', 'error');
    }
}

function resetAuthenticatedCrmState() {
    clearWorkspacePageCache();
    clearVisibleClientsCache();
    window.clearTimeout(emailWorkspaceAutoRefreshTimer);
    emailWorkspaceAutoRefreshTimer = null;
    state.calendar = createDefaultCalendarState();
    state.emailComposer = createDefaultEmailComposerState();
    state.emailWorkspace = createDefaultEmailWorkspaceState();
    state.clients = [];
    state.allowedTags = [];
    state.tagDefinitions = [];
    state.dispositionDefinitions = [];
    state.users = [];
    state.mailboxSenders = [];
    state.mailboxSignatureDrafts = createDefaultMailboxSignatureDraftState();
    Object.assign(state, createDefaultSettingsUiState());
    state.savedFilters = [];
    state.importHistory = [];
    state.workspaceSummary = createEmptyWorkspaceSummary();
    state.clientCacheMode = 'partial';
    state.workspaceLoaded = false;
    state.adminTab = 'team';
    state.adminUserSearch = '';
    state.adminUserFilter = 'all';
    state.workspaceSearch = '';
    state.lookupQuery = '';
    resetToolbarSuggestions({ clearResults: true });
    state.activeSearchSurface = 'desktop';
    state.activeSearchCaret = null;
    state.searchShellExpanded = false;
    state.workspaceResults = {
        leads: createEmptyWorkspaceResult(),
        members: createEmptyWorkspaceResult()
    };
    state.mobileSearchOpen = false;
    state.filtersPanelOpen = false;
    state.filterAccordionOpen = createDefaultFilterAccordionState();
    state.filterAccordionInitialized = false;
    state.selectedLeadIds = [];
    state.bulkAssignRepId = '';
    state.detailClientId = null;
    state.leadEmailHistoryCursor = { clientId: '', index: 0 };
    state.detailEditMode = false;
    state.detailEditSnapshot = null;
    state.editingNoteId = null;
    closeDrawer();
    closeModal();
}

function formatEmailSentSuccessNotice(base, warning = '') {
    const hint = ' If the recipient does not see it, ask them to check spam or Promotions and confirm the To address matches their inbox.';
    if (normalizeWhitespace(warning)) {
        return `${base} ${warning}`;
    }
    return `${base}${hint}`;
}

function flashNotice(message, kind = 'success') {
    state.notice = { message, kind };
    render();

    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
        state.notice = null;
        render();
    }, 4200);
}

function findInlineFeedbackContainer(targetOrKey) {
    if (!targetOrKey) {
        return null;
    }

    if (typeof targetOrKey === 'string') {
        const normalizedKey = normalizeWhitespace(targetOrKey);

        if (!normalizedKey) {
            return null;
        }

        return Array.from(document.querySelectorAll('[data-inline-feedback-container]'))
            .find((node) => node.dataset.inlineFeedbackContainer === normalizedKey) || null;
    }

    if (typeof targetOrKey.closest === 'function') {
        return targetOrKey.closest('[data-inline-feedback-container]');
    }

    return null;
}

function showInlineActionFeedback(targetOrKey, message, kind = 'success', { duration = 2800 } = {}) {
    const container = findInlineFeedbackContainer(targetOrKey);
    const normalizedMessage = normalizeWhitespace(message);

    if (!container || !normalizedMessage) {
        return false;
    }

    const feedbackKey = container.dataset.inlineFeedbackContainer || normalizedMessage;
    let feedbackNode = container.querySelector('[data-inline-feedback-message]');

    if (!feedbackNode) {
        feedbackNode = document.createElement('span');
        feedbackNode.dataset.inlineFeedbackMessage = 'true';
        container.appendChild(feedbackNode);
    }

    feedbackNode.className = `crm-inline-feedback crm-inline-feedback-${kind === 'error' ? 'error' : 'success'}`;
    feedbackNode.textContent = normalizedMessage;
    feedbackNode.setAttribute('role', 'status');
    feedbackNode.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');

    clearTimeout(inlineFeedbackTimers.get(feedbackKey));
    inlineFeedbackTimers.set(feedbackKey, setTimeout(() => {
        if (feedbackNode?.isConnected) {
            feedbackNode.remove();
        }

        inlineFeedbackTimers.delete(feedbackKey);
    }, duration));

    return true;
}

function queueInlineActionFeedback(targetOrKey, message, kind = 'success', options = {}) {
    window.requestAnimationFrame(() => {
        if (!showInlineActionFeedback(targetOrKey, message, kind, options)) {
            flashNotice(message, kind);
        }
    });
}

function refreshWorkspaceChrome() {
    renderSidebar();
    renderPanels();
    syncToolbarFilterButton();

    if (isWorkspaceListView(state.currentView)) {
        if (supportsServerWorkspacePaging()) {
            queueWorkspaceRefresh(getDefaultScopeForView());
            return;
        }

        if (shouldUseLocalWorkspaceFiltering() && state.clientCacheMode !== 'full') {
            void refreshWorkspacePage(getDefaultScopeForView());
        }
    }
}

async function refreshWorkspaceAfterMutation() {
    invalidateWorkspacePageCache();
    await refreshData();
}

function buildTimeZoneBackfillSummary(result) {
    const updatedCount = Number(result?.updatedCount) || 0;
    const unchangedCount = Number(result?.unchangedCount) || 0;
    const skippedOverriddenCount = Number(result?.skippedOverriddenCount) || 0;
    const unknownCount = Number(result?.unknownCount) || 0;

    return `Time zone backfill complete: ${updatedCount.toLocaleString()} updated, ${unchangedCount.toLocaleString()} unchanged, ${skippedOverriddenCount.toLocaleString()} manual overrides skipped, ${unknownCount.toLocaleString()} set to Unknown.`;
}

function syncToolbarFilterButton() {
    const button = refs.topbar.querySelector('[data-action="open-filters"]');

    if (!button) {
        return;
    }

    const activeFilterCount = getActiveFilterCount();
    button.innerHTML = `<i class="fa-solid fa-filter"></i> Filters${activeFilterCount ? ` (${activeFilterCount})` : ''}`;
}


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

function commitFilterInput(input, overrideValue = input.value, shouldRefocus = true) {
    const groupKey = input.dataset.filterGroup;

    if (!addFilterTokens(groupKey, overrideValue)) {
        if (shouldRefocus) {
            focusFilterInput(groupKey);
        }
        return;
    }

    input.value = '';
    refreshWorkspaceChrome();

    if (shouldRefocus) {
        focusFilterInput(groupKey);
    }
}

function focusFilterInput(groupKey) {
    requestAnimationFrame(() => {
        const nextInput = document.querySelector(`.filter-token-input[data-filter-group="${groupKey}"]`);
        nextInput?.focus();
    });
}

function toggleLeadSelection(clientId) {
    if (!clientId) {
        return;
    }

    const client = getAccessibleClientById(clientId);

    if (client && normalizeWhitespace(client.assignedRepId)) {
        return;
    }

    const selectedIds = new Set(state.selectedLeadIds);

    if (selectedIds.has(clientId)) {
        selectedIds.delete(clientId);
    } else {
        selectedIds.add(clientId);
    }

    state.selectedLeadIds = [...selectedIds];
}

function getAssignableLeadPageRows() {
    return getUnassignedLeadRows(getWorkspacePageRows('leads'));
}

function togglePageLeadSelection() {
    const currentPageIds = getAssignableLeadPageRows().map((client) => client.id);
    const selectedIds = new Set(state.selectedLeadIds);
    const shouldSelectAll = currentPageIds.some((clientId) => !selectedIds.has(clientId));

    currentPageIds.forEach((clientId) => {
        if (shouldSelectAll) {
            selectedIds.add(clientId);
        } else {
            selectedIds.delete(clientId);
        }
    });

    state.selectedLeadIds = [...selectedIds];
}

function selectVisibleLeads() {
    state.selectedLeadIds = getAssignableLeadPageRows().map((client) => client.id);
}

async function handleBulkAssign(assignedRepId) {
    if (!state.selectedLeadIds.length) {
        flashNotice('Select one or more leads first.', 'error');
        return;
    }

    const assignedTo = assignedRepId ? getUserNameById(assignedRepId) : '';

    if (assignedRepId && !assignedTo) {
        flashNotice('Choose a valid sales rep before bulk assigning leads.', 'error');
        return;
    }

    try {
        const updatedLeads = await dataService.bulkAssignClients({
            clientIds: state.selectedLeadIds,
            assignedRepId,
            assignedTo,
            actor: state.session
        });

        state.selectedLeadIds = [];
        state.bulkAssignRepId = assignedRepId;
        await refreshWorkspaceAfterMutation();
        flashNotice(
            assignedRepId
                ? `${updatedLeads.length} leads assigned to ${assignedTo}.`
                : `${updatedLeads.length} leads unassigned.`,
            'success'
        );
    } catch (error) {
        flashNotice(error.message || 'Unable to update lead assignments.', 'error');
    }
}

async function findDuplicateLeadCandidate(payload) {
    const email = normalizeWhitespace(payload.email).toLowerCase();
    const phoneDigits = String(payload.phone ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');

    const localMatch = state.clients.find((client) => {
        if (payload.id && client.id === payload.id) {
            return false;
        }

        return (email && client.email?.toLowerCase() === email)
            || (phoneDigits && client.phoneKey === phoneDigits);
    }) || null;

    if (localMatch) {
        if (!canAccessClient(localMatch) && !isAdminSession(state.session)) {
            return {
                id: localMatch.id,
                restricted: true
            };
        }

        return localMatch;
    }

    if (typeof dataService.findDuplicateClientCandidate === 'function') {
        const remoteMatch = await dataService.findDuplicateClientCandidate(payload);

        if (!remoteMatch) {
            return null;
        }

        mergeClientCache([remoteMatch]);

        if (!canAccessClient(remoteMatch) && !isAdminSession(state.session)) {
            return {
                id: remoteMatch.id,
                restricted: true
            };
        }

        return remoteMatch;
    }

    return null;
}

function getMergeComparisonFields(existingLead, incomingPayload) {
    const incomingTags = parseTags(incomingPayload.tags);
    const fields = [
        { key: 'firstName', label: 'First name', existing: existingLead.firstName || '', incoming: incomingPayload.firstName || '', choices: ['existing', 'incoming'] },
        { key: 'lastName', label: 'Last name', existing: existingLead.lastName || '', incoming: incomingPayload.lastName || '', choices: ['existing', 'incoming'] },
        { key: 'email', label: 'Email', existing: existingLead.email || '', incoming: incomingPayload.email || '', choices: ['existing', 'incoming'] },
        { key: 'phone', label: 'Phone', existing: existingLead.phone || '', incoming: incomingPayload.phone || '', choices: ['existing', 'incoming'] },
        { key: 'status', label: 'Status', existing: existingLead.status || '', incoming: incomingPayload.status || '', choices: ['existing', 'incoming'] },
        { key: 'subscriptionType', label: 'Subscription type', existing: existingLead.subscriptionType || '', incoming: incomingPayload.subscriptionType || '', choices: ['existing', 'incoming'] },
        { key: 'timeZone', label: 'Time zone', existing: existingLead.timezoneOverridden ? (existingLead.timeZone || '') : '', incoming: incomingPayload.timeZone || '', choices: ['existing', 'incoming'] },
        { key: 'disposition', label: 'Disposition', existing: existingLead.disposition || '', incoming: incomingPayload.disposition || '', choices: ['existing', 'incoming'] },
        { key: 'tags', label: 'Tags', existing: (existingLead.tags || []).join(', '), incoming: incomingTags.join(', '), choices: ['existing', 'incoming', 'combine'] },
        { key: 'notes', label: 'Notes', existing: existingLead.notes || '', incoming: incomingPayload.notes || '', choices: ['existing', 'incoming', 'combine'] }
    ];

    return fields.filter((field) => normalizeWhitespace(field.incoming) && normalizeWhitespace(field.existing) !== normalizeWhitespace(field.incoming));
}

async function handleCreateLeadSubmit(clientPayload) {
    const duplicateLead = await findDuplicateLeadCandidate(clientPayload);

    if (duplicateLead) {
        if (duplicateLead.restricted) {
            throw new Error('A matching lead already exists in the CRM but is outside your current assignment scope.');
        }

        openModal({
            type: 'create-duplicate',
            duplicateLead,
            incomingPayload: clientPayload
        });
        return null;
    }

    return saveLeadPayload(clientPayload);
}

function buildResolvedMergePayload(existingLead, incomingPayload, formData) {
    const fields = getMergeComparisonFields(existingLead, incomingPayload);
    const resolved = {
        ...existingLead
    };
    let resolvedNotes = existingLead.notes || incomingPayload.notes || '';

    [
        'firstName',
        'lastName',
        'email',
        'phone',
        'status',
        'subscriptionType',
        'timeZone',
        'disposition'
    ].forEach((field) => {
        if (!normalizeWhitespace(existingLead[field]) && normalizeWhitespace(incomingPayload[field])) {
            resolved[field] = incomingPayload[field];
        }
    });

    if (!(existingLead.tags || []).length && parseTags(incomingPayload.tags).length) {
        resolved.tags = dedupeAllowedTags(incomingPayload.tags);
    }

    fields.forEach((field) => {
        const decision = String(formData.get(`resolve-${field.key}`) ?? 'existing');

        if (field.key === 'tags') {
            if (decision === 'combine') {
                resolved.tags = dedupeAllowedTags([...existingLead.tags, ...parseTags(incomingPayload.tags)]);
            } else if (decision === 'incoming') {
                resolved.tags = dedupeAllowedTags(incomingPayload.tags);
            } else {
                resolved.tags = [...existingLead.tags];
            }
            return;
        }

        if (field.key === 'notes') {
            if (decision === 'combine') {
                resolvedNotes = [existingLead.notes, incomingPayload.notes].filter(Boolean).join('\n\n');
            } else if (decision === 'incoming') {
                resolvedNotes = incomingPayload.notes || '';
            } else {
                resolvedNotes = existingLead.notes || '';
            }
            return;
        }

        resolved[field.key] = decision === 'incoming' ? incomingPayload[field.key] : existingLead[field.key];
    });

    return {
        payload: resolved,
        resolvedNotes
    };
}

function getMergeChoicePreview(field, choice) {
    if (choice === 'combine') {
        if (field.key === 'tags') {
            return dedupeAllowedTags(`${field.existing}, ${field.incoming}`).join(', ') || 'No tags';
        }

        if (field.key === 'notes') {
            return [field.existing, field.incoming].filter(Boolean).join(' / ') || 'No notes';
        }
    }

    return choice === 'incoming' ? (field.incoming || 'Blank') : (field.existing || 'Blank');
}

function getTagPickerState(picker) {
    const hiddenInput = picker.querySelector('input[type="hidden"][name="tags"]');
    const selectedTags = parseTags(hiddenInput?.value ?? '');
    return { hiddenInput, selectedTags };
}

function updateTagPicker(picker, selectedTags, query = '') {
    const { hiddenInput } = getTagPickerState(picker);
    const nextTags = dedupeAllowedTags(selectedTags);
    const chipContainer = picker.querySelector('.tag-picker-chips');
    const suggestionList = picker.querySelector('.tag-suggestion-list');
    const input = picker.querySelector('.tag-picker-input');

    if (hiddenInput) {
        hiddenInput.value = nextTags.join(', ');
    }

    if (chipContainer) {
        chipContainer.innerHTML = renderTagPickerChips(nextTags, Boolean(input));
    }

    if (input) {
        renderTagSuggestions(suggestionList, getTagSuggestions(query, nextTags));
    }
}

function renderTagSuggestions(container, suggestions) {
    if (!container) {
        return;
    }

    if (!suggestions.length) {
        container.innerHTML = '';
        container.classList.add('hidden');
        return;
    }

    container.innerHTML = suggestions.map((tag) => `
        <button type="button" class="tag-suggestion" data-action="select-tag-suggestion" data-tag="${escapeHtml(tag)}">
            ${escapeHtml(tag)}
        </button>
    `).join('');
    container.classList.remove('hidden');
}

function refreshTagSuggestions(input) {
    const picker = input.closest('[data-tag-picker]');

    if (!picker) {
        return;
    }

    const { selectedTags } = getTagPickerState(picker);
    renderTagSuggestions(picker.querySelector('.tag-suggestion-list'), getTagSuggestions(input.value, selectedTags));
}

function commitTagInput(input) {
    const picker = input.closest('[data-tag-picker]');

    if (!picker) {
        return;
    }

    const { selectedTags } = getTagPickerState(picker);
    const query = normalizeWhitespace(input.value);
    const allowedMap = buildAllowedTagMap();
    const canonicalTag = allowedMap.get(query.toLowerCase()) || getTagSuggestions(query, selectedTags)[0] || '';

    if (!canonicalTag) {
        flashNotice('Choose a tag from the admin-managed suggestions.', 'error');
        input.value = '';
        renderTagSuggestions(picker.querySelector('.tag-suggestion-list'), []);
        return;
    }

    updateTagPicker(picker, [...selectedTags, canonicalTag], '');
    input.value = '';
    input.focus();
}

function removeTagFromPicker(actionEl) {
    const picker = actionEl.closest('[data-tag-picker]');

    if (!picker) {
        return;
    }

    const { selectedTags } = getTagPickerState(picker);
    updateTagPicker(
        picker,
        selectedTags.filter((tag) => tag.toLowerCase() !== String(actionEl.dataset.tag ?? '').toLowerCase()),
        ''
    );
}

function addTagFromSuggestion(actionEl) {
    const picker = actionEl.closest('[data-tag-picker]');

    if (!picker) {
        return;
    }

    const { selectedTags } = getTagPickerState(picker);
    const input = picker.querySelector('.tag-picker-input');
    updateTagPicker(picker, [...selectedTags, actionEl.dataset.tag], '');

    if (input) {
        input.value = '';
        input.focus();
    }
}

function removeLastTagFromPicker(input) {
    const picker = input.closest('[data-tag-picker]');

    if (!picker) {
        return;
    }

    const { selectedTags } = getTagPickerState(picker);

    if (!selectedTags.length) {
        return;
    }

    updateTagPicker(picker, selectedTags.slice(0, -1), '');
}

async function saveLeadPayload(payload) {
    const existingLead = payload.id ? getAccessibleClientById(payload.id) : null;

    if (payload.id && !existingLead && !hasPermission(state.session, PERMISSIONS.VIEW_ALL_RECORDS)) {
        throw new Error('You can only update leads assigned to your session.');
    }

    if (!payload.id && !hasPermission(state.session, PERMISSIONS.CREATE_LEADS)) {
        throw new Error('This session cannot create leads.');
    }

    if (payload.id && existingLead && !canEnterLeadEditMode(state.session, existingLead)) {
        throw new Error('This session cannot edit that record.');
    }

    if (existingLead?.lifecycleType === 'member' && !isAdminSession(state.session)) {
        throw new Error('Only admin users can edit Members.');
    }

    const sanitizedPayload = sanitizeLeadPayloadForSession(payload, existingLead);
    const savedLead = await dataService.saveClient({
        ...sanitizedPayload,
        actor: state.session
    });
    const staysAccessible = hasPermission(state.session, PERMISSIONS.VIEW_ALL_RECORDS) || savedLead.assignedRepId === state.session?.id;
    state.lastWorkspaceView = savedLead.lifecycleType === 'member'
        ? 'members'
        : (normalizeWhitespace(savedLead.assignedRepId) && hasPermission(state.session, PERMISSIONS.ASSIGN_LEADS)
            ? 'assigned-leads'
            : 'clients');
    state.detailClientId = staysAccessible ? savedLead.id : null;
    state.currentView = staysAccessible ? 'lead-detail' : state.lastWorkspaceView;
    state.detailEditMode = false;
    state.detailEditSnapshot = null;
    await refreshWorkspaceAfterMutation();
    return savedLead;
}

function syncToSeniorRepFieldState(form) {
    const activeForm = form?.matches?.('#lead-detail-form') ? form : document.getElementById('lead-detail-form');

    if (!activeForm) {
        return;
    }

    const dispositionSelect = activeForm.querySelector('select[name="disposition"]');
    const toField = activeForm.querySelector('[data-to-senior-rep-field]');
    const toSelect = activeForm.querySelector('select[name="toSeniorRepId"]');

    if (!dispositionSelect || !toField || !toSelect) {
        return;
    }

    const shouldShow = isToDispositionValue(dispositionSelect.value);
    toField.classList.toggle('hidden', !shouldShow);
    toSelect.disabled = !shouldShow;

    if (!shouldShow) {
        toSelect.value = '';
    }
}

function cloneFilterPayload(filters) {
    return normalizeFilterState(JSON.parse(JSON.stringify(filters)));
}

function createSavedFilterPayload() {
    return {
        filters: cloneFilterPayload(state.filters),
        search: state.workspaceSearch,
        sort: { ...state.sort },
        pageSize: state.pageSize
    };
}

function applySavedFilter(savedFilter) {
    const payload = savedFilter.filterPayload || {};
    state.filters = normalizeFilterState(payload.filters || payload || createDefaultFilters());
    state.workspaceSearch = String(payload.search ?? '');
    state.lookupQuery = isWorkspaceSearchView() ? state.workspaceSearch : state.lookupQuery;
    state.sort = {
        field: typeof payload.sort?.field === 'string' ? payload.sort.field : 'updatedAt',
        direction: payload.sort?.direction === 'asc' ? 'asc' : 'desc'
    };
    state.pageSize = [25, 50, 100, 250].includes(Number(payload.pageSize)) ? Number(payload.pageSize) : 50;
    state.activeSavedFilterId = savedFilter.id;
    state.page = 1;
    openFilterAccordionForActiveGroups({ includeDefault: true });
    state.filterAccordionInitialized = true;
    resetToolbarSuggestions({ clearResults: true });
}

async function openLeadDetailPage(clientId, sourceView = 'clients') {
    try {
        const detailedLead = await dataService.getClientById(clientId);

        if (!detailedLead || !canAccessClient(detailedLead)) {
            flashNotice('That record is no longer available in your current CRM scope.', 'error');
            return;
        }

        mergeClientCache([detailedLead]);
        await loadLeadCalendarEvents(clientId, { force: true });
    } catch (error) {
        flashNotice(error.message || 'Unable to load the lead details.', 'error');
        return;
    }

    state.detailClientId = clientId;
    state.currentView = 'lead-detail';
    state.lastWorkspaceView = sourceView === 'members'
        ? 'members'
        : (sourceView === 'assigned-leads' ? 'assigned-leads' : 'clients');
    state.detailEditMode = false;
    state.detailEditSnapshot = null;
    state.editingNoteId = null;
    closeDrawer();
    if (state.modal) {
        closeModal();
    }
    render();
}

async function navigateLeadDetail(direction) {
    const scope = state.lastWorkspaceView === 'members' ? 'members' : 'leads';
    const visibleSet = getLeadNavigationSet(scope);
    const currentIndex = visibleSet.findIndex((item) => item.id === state.detailClientId);

    if (currentIndex < 0) {
        return;
    }

    const nextIndex = direction === 'prev' ? currentIndex - 1 : currentIndex + 1;
    const nextLead = visibleSet[nextIndex];

    if (!nextLead) {
        return;
    }

    await openLeadDetailPage(nextLead.id, state.lastWorkspaceView);
}

async function handleImportFile(file) {
    state.importFlow = { step: 'loading' };
    renderModal();

    try {
        await loadFullClientDataset();
        const text = await file.text();
        const parsed = parseCsvText(text);

        if (!parsed.headers.length || !parsed.rows.length) {
            throw new Error('The selected CSV did not contain headers and rows that could be parsed.');
        }

        const { mapping } = buildAutoMapping(parsed.headers);
        const preview = await dataService.buildImportPreview({
            fileName: file.name,
            rawRows: parsed.rows,
            mapping,
            existingClients: state.clients
        });

        state.importFlow = {
            step: 'review',
            fileName: file.name,
            headers: parsed.headers,
            rawRows: parsed.rows,
            mapping,
            duplicateMode: 'skip',
            preview
        };
        renderModal();
    } catch (error) {
        state.importFlow = { step: 'select' };
        renderModal();
        flashNotice(error.message || 'Unable to parse the selected CSV.', 'error');
    }
}

async function syncImportPreviewFromForm() {
    if (!state.importFlow || state.importFlow.step !== 'review') {
        return;
    }

    const form = document.getElementById('import-mapping-form');

    if (!form) {
        return;
    }

    const formData = new FormData(form);
    const mapping = importFields.reduce((result, field) => {
        result[field.key] = String(formData.get(`map-${field.key}`) ?? '');
        return result;
    }, {});
    const duplicateMode = String(formData.get('duplicate-mode') ?? 'skip');

    state.importFlow.mapping = mapping;
    state.importFlow.duplicateMode = duplicateMode;
    state.importFlow.preview = await dataService.buildImportPreview({
        fileName: state.importFlow.fileName,
        rawRows: state.importFlow.rawRows,
        mapping,
        existingClients: state.clients
    });
    renderModal();
}

async function handleImportConfirm() {
    if (!state.importFlow || state.importFlow.step !== 'review') {
        return;
    }

    const previewIssues = state.importFlow.preview.mappingIssues.unresolvedRequiredFields;

    if (previewIssues.length) {
        flashNotice(previewIssues.join(' '), 'error');
        return;
    }

    state.importFlow.step = 'loading';
    renderModal();

    try {
        const result = await dataService.importClients({
            fileName: state.importFlow.fileName,
            rawRows: state.importFlow.rawRows,
            mapping: state.importFlow.mapping,
            duplicateMode: state.importFlow.duplicateMode,
            session: state.session,
            existingClients: state.clients
        });

        await refreshWorkspaceAfterMutation();

        state.importFlow = {
            ...state.importFlow,
            step: 'result',
            result
        };
        state.currentView = 'clients';
        render();
        flashNotice(`Import finished for ${state.importFlow.fileName}.`, 'success');
    } catch (error) {
        state.importFlow.step = 'review';
        renderModal();
        flashNotice(error.message || 'Import failed.', 'error');
    }
}


({
    renderLoadingState,
    renderEmptyState,
    renderStatTile
} = createRenderPrimitives({ escapeHtml }));

({
    renderCalendarPage,
    renderCalendarEventList,
    renderCalendarEventDrawer,
    getMonthCursorDate,
    getCalendarSelectedDate,
    getCalendarEventById,
    canManageCalendarEvent,
    parseDateKey,
    captureCalendarEventDraft,
    preserveCalendarEventDraft,
    syncCalendarClientPicker,
    syncCalendarClientPickerFromDrawerContext,
    focusCalendarClientSearchInput,
    applyCalendarClientSuggestionSelection,
    queueCalendarClientSuggestions
} = createCalendarPanel({
    state,
    refs,
    escapeHtml,
    titleCase,
    formatDate,
    dedupeStrings,
    normalizeWhitespace,
    hasActiveAdminProfile,
    canAccessClient,
    getAccessibleClientById,
    getAssignableUsers,
    getSearchSuggestionMeta,
    buildClientMetaLine,
    toDateTimeInputValue,
    PERMISSIONS,
    hasPermission
}));

({
    renderEmailWorkspacePage,
    renderMailboxSignatureBuilder,
    normalizeSignatureModeValue,
    normalizeSignatureTemplateDraft,
    normalizeEmailBodyForDisplay,
    buildReplyRecipientList,
    buildReplySubject,
    collectSignatureDraftFromForm,
    collectSignatureTemplateFromForm,
    getSignatureAssetFeedbackKey,
    setSignatureAssetPreview,
    setSignatureEditorMode,
    setSignatureEditorActiveTab,
    setSignatureEditorActiveSubpanel,
    setSignaturePreviewVisibility,
    updateSignatureEditorPreview,
    clearSignatureAsset,
    getSignatureModeLabel
} = createEmailPanel({
    state,
    escapeHtml,
    formatDate,
    formatDateTime,
    isToday,
    normalizeWhitespace,
    truncate,
    titleCase,
    hasPermission,
    PERMISSIONS,
    getEmailWorkspaceMailboxes,
    getEmailWorkspaceSelectedMailbox,
    getPersonalMailboxSender,
    getSupportMailboxSender,
    normalizeMailboxKind,
    getMailboxSignatureDraft,
    setMailboxSignatureDraft,
    buildMailboxSignatureEditorSender,
    canUseSupportMailbox,
    renderEmailLink,
    getEmailSenderOptions,
    buildEmailTemplateControlsHtml,
    buildEmailComposeBodySection,
    sanitizeEmailPreviewHtml,
    buildEmailComposePreviewSrcdoc
}));

({
    renderClientsPanel,
    getVisibleLeadColumns,
    getUnassignedLeadRows,
    isFilterFieldActive
} = createClientsPanel({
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
}));

({
    renderLeadDetailPage,
    renderLeadHistoryEntries,
    renderLeadSelectField,
    renderTagPicker,
    renderTagPickerChips
} = createLeadDetailPanel({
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
}));

({
    renderSidebar,
    renderTopbar,
    renderDrawer,
    renderModal
} = createSharedRender({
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
}));

({
    bootstrap,
    refreshData
} = createBootstrap({
    getState: () => state,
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
}));

({
    render,
    syncShellState,
    setSidebarOpen
} = createShell({
    getState: () => state,
    refs,
    persistWorkspaceUiState,
    isMobileNavViewport,
    isDrawerOpen,
    renderAuthGate,
    renderSidebar,
    renderTopbar,
    renderPanels,
    renderDrawer,
    renderModal,
    queueEmailComposePreviewUpdate
}));

createClickDelegation({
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
})();

bootstrap();
