import {
    LEAD_COLUMN_KEYS,
    MULTI_FILTER_LOOKUP,
    WORKSPACE_PAGE_SIZES,
    WORKSPACE_UI_STATE_STORAGE_KEY,
    WORKSPACE_VIEWS
} from './constants.js';

export { WORKSPACE_UI_STATE_STORAGE_KEY };

export function createWorkspaceUi(deps) {
    const { getState, normalizeFilterState } = deps;

    function getSessionStorage() {
        try {
            return window.sessionStorage;
        } catch (_error) {
            return null;
        }
    }

    function restorePersistedWorkspaceUiState() {
        const storage = getSessionStorage();
        const state = getState();

        if (!storage) {
            return;
        }

        try {
            const rawValue = storage.getItem(WORKSPACE_UI_STATE_STORAGE_KEY);

            if (!rawValue) {
                return;
            }

            const persisted = JSON.parse(rawValue);
            const restoredCurrentView = WORKSPACE_VIEWS.has(persisted.currentView) ? persisted.currentView : state.currentView;
            const restoredLastWorkspaceView = ['members', 'assigned-leads'].includes(persisted.lastWorkspaceView)
                ? persisted.lastWorkspaceView
                : 'clients';

            state.currentView = restoredCurrentView === 'imports' ? 'admin' : restoredCurrentView;
            state.lastWorkspaceView = restoredLastWorkspaceView;
            if (restoredCurrentView === 'imports') {
                state.adminTab = 'imports';
            }
            state.page = Math.max(1, Number(persisted.page) || 1);
            state.pageSize = WORKSPACE_PAGE_SIZES.includes(Number(persisted.pageSize)) ? Number(persisted.pageSize) : state.pageSize;
            state.workspaceSearch = typeof persisted.workspaceSearch === 'string'
                ? persisted.workspaceSearch
                : (typeof persisted.search === 'string' ? persisted.search : state.workspaceSearch);
            state.filters = normalizeFilterState(persisted.filters || state.filters);
            state.sort = {
                field: typeof persisted.sort?.field === 'string' ? persisted.sort.field : state.sort.field,
                direction: persisted.sort?.direction === 'asc' ? 'asc' : 'desc'
            };
            if (typeof persisted.filterRailOpen === 'boolean') {
                state.filterRailOpen = persisted.filterRailOpen;
            }
            if (typeof persisted.fieldsSectionOpen === 'boolean') {
                state.fieldsSectionOpen = persisted.fieldsSectionOpen;
            }
            if (Array.isArray(persisted.activeFilterFields)) {
                state.activeFilterFields = persisted.activeFilterFields.filter((key) => MULTI_FILTER_LOOKUP[key]);
            }
            if (Array.isArray(persisted.visibleColumns)) {
                const validColumns = persisted.visibleColumns.filter((key) => LEAD_COLUMN_KEYS.includes(key));
                if (validColumns.length) {
                    state.visibleColumns = validColumns;
                }
            }
            state.detailClientId = typeof persisted.detailClientId === 'string' ? persisted.detailClientId : null;

            if (state.currentView === 'lead-detail' && !state.detailClientId) {
                state.currentView = state.lastWorkspaceView;
            }
        } catch (_error) {
            storage.removeItem(WORKSPACE_UI_STATE_STORAGE_KEY);
        }
    }

    function persistWorkspaceUiState() {
        const storage = getSessionStorage();
        const state = getState();

        if (!storage) {
            return;
        }

        try {
            storage.setItem(WORKSPACE_UI_STATE_STORAGE_KEY, JSON.stringify({
                currentView: state.currentView,
                lastWorkspaceView: state.lastWorkspaceView,
                page: state.page,
                pageSize: state.pageSize,
                workspaceSearch: state.workspaceSearch,
                filters: state.filters,
                sort: state.sort,
                filterRailOpen: state.filterRailOpen,
                fieldsSectionOpen: state.fieldsSectionOpen,
                activeFilterFields: state.activeFilterFields,
                visibleColumns: state.visibleColumns,
                detailClientId: state.detailClientId || ''
            }));
        } catch (_error) {
            // Ignore sessionStorage write failures so CRM rendering never blocks on persistence.
        }
    }

    return {
        getSessionStorage,
        restorePersistedWorkspaceUiState,
        persistWorkspaceUiState
    };
}