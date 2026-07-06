/**
 * CRM state factory defaults — Phase 1a extraction.
 * Pure functions only; no live state object or DOM access.
 */

export const ADMIN_TABS = Object.freeze([
    { id: 'team', icon: 'fa-users', label: 'Team' },
    { id: 'tags', icon: 'fa-tags', label: 'Tags' },
    { id: 'dispositions', icon: 'fa-list-check', label: 'Dispositions' },
    { id: 'activity', icon: 'fa-chart-column', label: 'Activity' },
    { id: 'imports', icon: 'fa-file-arrow-up', label: 'Imports' }
]);

const MULTI_FILTER_ACCORDION_KEYS = ['areaCodes', 'firstNames', 'lastNames', 'subscriptionTypes', 'timeZones'];

export function getMonthCursorValue(value = new Date()) {
    const monthDate = value instanceof Date ? value : new Date(value);
    return new Date(monthDate.getFullYear(), monthDate.getMonth(), 1, 12).toISOString();
}

export function getDateKey(value) {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')
    ].join('-');
}

export function createDefaultMultiFilters() {
    return {
        areaCodes: [],
        firstNames: [],
        lastNames: [],
        subscriptionTypes: [],
        timeZones: []
    };
}

export function createDefaultFilterAccordionState() {
    return Object.fromEntries([
        ...MULTI_FILTER_ACCORDION_KEYS.map((key) => [key, false]),
        ['savedViews', false]
    ]);
}

export function createDefaultFilters() {
    return {
        status: 'all',
        tag: 'all',
        multi: createDefaultMultiFilters()
    };
}

export function createEmptyWorkspaceResult() {
    return {
        rows: [],
        totalCount: 0,
        isLoading: false,
        loaded: false,
        requestId: 0,
        cacheKey: ''
    };
}

export function createEmptyWorkspaceSummary() {
    return {
        leadCount: 0,
        memberCount: 0
    };
}

export function createDefaultCalendarClientPickerState() {
    return {
        query: '',
        selectedLeadId: '',
        selectedLeadName: '',
        selectedLeadMeta: '',
        suggestions: [],
        isOpen: false,
        isLoading: false,
        activeIndex: -1,
        lastQuery: ''
    };
}

export function createDefaultCalendarState() {
    return {
        monthCursor: getMonthCursorValue(new Date()),
        selectedDate: getDateKey(new Date()),
        view: 'week',
        filter: 'mine',
        events: [],
        leadEventsByLeadId: {},
        isLoading: false,
        rangeStart: '',
        rangeEnd: '',
        clientPicker: createDefaultCalendarClientPickerState(),
        formDraft: null
    };
}

export function createDefaultEmailComposerState() {
    return {
        leadId: '',
        threadId: '',
        inReplyTo: '',
        references: '',
        composeMode: 'new',
        recipientEmail: '',
        recipientName: '',
        senderMode: 'personal',
        subject: '',
        bodyText: '',
        bodyHtml: '',
        emailFormat: 'plain'
    };
}

export function createDefaultEmailWorkspaceState() {
    return {
        initialized: false,
        isLoading: false,
        isSyncing: false,
        selectedMailboxId: '',
        selectedFolder: 'INBOX',
        selectedThreadId: '',
        selectedThread: null,
        threads: [],
        mailboxes: [],
        searchQuery: '',
        previewMode: 'thread',
        syncStatus: []
    };
}

export function createDefaultMailboxSignatureDraftState() {
    return {
        personal: null,
        support: null
    };
}

function shouldShowSignaturePreviewByDefault() {
    return typeof window === 'undefined' ? true : window.innerWidth >= 1100;
}

export function createDefaultSettingsUiState() {
    return {
        selectedSettingsSection: 'account',
        expandedMailboxEditorKind: '',
        expandedSignatureSubpanel: 'identity',
        showSignaturePreview: shouldShowSignaturePreviewByDefault()
    };
}

export function getValidAdminTab(tabId) {
    return ADMIN_TABS.some((tab) => tab.id === tabId) ? tabId : 'team';
}