import matrix from '../data/permissions-matrix.js';

export const PERMISSIONS = matrix.permissions;

const ROLE_PERMISSIONS = Object.fromEntries(
    Object.entries(matrix.rolePermissions).map(([role, values]) => [role, new Set(values)])
);

const DEFAULT_WORKFLOW_FIELDS = new Set(matrix.workflowFields);
const SALES_EDIT_FIELDS = new Set(matrix.salesEditFields);

export function isAdminSession(session) {
    return session?.role === 'admin';
}

export function isSeniorRepSession(session) {
    return session?.role === 'senior';
}

export function isSupportSession(session) {
    return session?.role === 'support';
}

export function isSalesWorkspaceSession(session) {
    return session?.role === 'sales' || session?.role === 'senior';
}

export function hasPermission(session, permission) {
    if (!session) {
        return false;
    }

    return ROLE_PERMISSIONS[session.role]?.has(permission) ?? false;
}

export function canEditLeadField(session, fieldName, client = null, options = {}) {
    if (!session) {
        return false;
    }

    if (isAdminSession(session)) {
        return true;
    }

    if (!isSalesWorkspaceSession(session)) {
        return false;
    }

    if (client?.lifecycleType === 'member') {
        return false;
    }

    if (options.workflowOnly) {
        return DEFAULT_WORKFLOW_FIELDS.has(fieldName);
    }

    return SALES_EDIT_FIELDS.has(fieldName);
}

export function canEnterLeadEditMode(session, client) {
    if (!session || !client) {
        return false;
    }

    if (isAdminSession(session)) {
        return true;
    }

    return isSalesWorkspaceSession(session) && client.lifecycleType !== 'member';
}

export function canEditNoteEntry(session, client, noteEntry) {
    if (!session || !client || !noteEntry) {
        return false;
    }

    if (hasPermission(session, PERMISSIONS.EDIT_ANY_NOTE)) {
        return true;
    }

    if (!isSalesWorkspaceSession(session) || client.lifecycleType === 'member') {
        return false;
    }

    return noteEntry.createdByUserId === session.id;
}

export function canManageSavedFilter(session, filter) {
    if (!session || !filter) {
        return false;
    }

    return hasPermission(session, PERMISSIONS.MANAGE_SAVED_FILTERS_ANY) || filter.createdByUserId === session.id;
}

export function isLeadActionAllowed(session, actionName) {
    if (!session) {
        return false;
    }

    if (isAdminSession(session)) {
        return true;
    }

    const allowedSalesActions = new Set([
        'create',
        'view',
        'edit',
        'save',
        'save_filter',
        'load_filter'
    ]);

    return allowedSalesActions.has(actionName);
}

/** Exported for admin docs and capability-matrix displays. */
export function getPermissionsMatrix() {
    return matrix;
}