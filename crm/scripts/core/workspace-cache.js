/**
 * CRM workspace page cache + visible-clients memo — Phase 1b extraction.
 * Module-private Maps; callers receive API via createWorkspaceCache(deps).
 */
import { createEmptyWorkspaceResult } from './state-defaults.js';

export const WORKSPACE_PAGE_CACHE_TTL_MS = 2 * 60 * 1000;
export const WORKSPACE_PAGE_CACHE_MAX_ENTRIES = 24;

const workspacePageCache = new Map();

/** Shared memo used by getVisibleClients() in app.js */
export const visibleClientsCache = {
    clientsRef: null,
    filtersKey: '',
    sortKey: '',
    result: []
};

export function createWorkspaceCache(deps) {
    const {
        getState,
        getLeadAssignmentStateForScope,
        normalizeWhitespace,
        normalizeFilterState
    } = deps;

    function buildWorkspacePageCacheKey(scope) {
        const state = getState();
        return JSON.stringify({
            scope: scope === 'members' ? 'members' : 'leads',
            assignmentState: getLeadAssignmentStateForScope(scope),
            page: state.page,
            pageSize: state.pageSize,
            search: normalizeWhitespace(state.workspaceSearch),
            filters: normalizeFilterState(state.filters),
            sort: {
                field: state.sort.field,
                direction: state.sort.direction
            }
        });
    }

    function getCachedWorkspacePage(cacheKey) {
        const cachedEntry = workspacePageCache.get(cacheKey);

        if (!cachedEntry) {
            return null;
        }

        if ((Date.now() - cachedEntry.cachedAt) > WORKSPACE_PAGE_CACHE_TTL_MS) {
            workspacePageCache.delete(cacheKey);
            return null;
        }

        return cachedEntry.value;
    }

    function setCachedWorkspacePage(cacheKey, value) {
        workspacePageCache.set(cacheKey, {
            cachedAt: Date.now(),
            value
        });

        while (workspacePageCache.size > WORKSPACE_PAGE_CACHE_MAX_ENTRIES) {
            const oldestKey = workspacePageCache.keys().next().value;
            workspacePageCache.delete(oldestKey);
        }
    }

    function clearVisibleClientsCache() {
        visibleClientsCache.clientsRef = null;
        visibleClientsCache.filtersKey = '';
        visibleClientsCache.sortKey = '';
        visibleClientsCache.result = [];
    }

    function pruneClientCache() {
        const state = getState();
        const keepIds = new Set([
            state.detailClientId,
            state.drawerClientId,
            ...state.workspaceResults.leads.rows.map((client) => client.id),
            ...state.workspaceResults.members.rows.map((client) => client.id)
        ].filter(Boolean));

        if (!keepIds.size) {
            state.clients = [];
            return;
        }

        state.clients = state.clients.filter((client) => keepIds.has(client.id));
    }

    function clearWorkspacePageCache() {
        workspacePageCache.clear();
    }

    function invalidateWorkspacePageCache() {
        clearWorkspacePageCache();
        const state = getState();
        state.workspaceResults = {
            leads: createEmptyWorkspaceResult(),
            members: createEmptyWorkspaceResult()
        };
        state.clientCacheMode = 'partial';
        pruneClientCache();
        clearVisibleClientsCache();
    }

    function getWorkspaceSummaryCount(scope = 'leads') {
        const state = getState();
        return scope === 'members'
            ? (state.workspaceSummary.memberCount || 0)
            : (state.workspaceSummary.leadCount || 0);
    }

    function updateWorkspaceSummaryCount(scope, totalCount) {
        const state = getState();
        if (scope === 'members') {
            state.workspaceSummary.memberCount = totalCount;
            return;
        }

        state.workspaceSummary.leadCount = totalCount;
    }

    function canUpdateWorkspaceSummaryFromActivePage() {
        const state = getState();
        return !normalizeWhitespace(state.workspaceSearch)
            && state.filters.status === 'all'
            && state.filters.tag === 'all'
            && Object.values(state.filters.multi).every((values) => values.length === 0);
    }

    return {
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
    };
}