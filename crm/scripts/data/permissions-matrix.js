/** Capability matrix — JSON source: permissions-matrix.json (keep in sync). */
export default {
    permissions: {
        CREATE_LEADS: 'create_leads',
        VIEW_ADMIN: 'view_admin',
        VIEW_ALL_RECORDS: 'view_all_records',
        IMPORT_LEADS: 'import_leads',
        EXPORT_LEADS: 'export_leads',
        MANAGE_SETTINGS: 'manage_settings',
        MANAGE_USERS: 'manage_users',
        MANAGE_TAGS: 'manage_tags',
        MANAGE_DISPOSITIONS: 'manage_dispositions',
        ASSIGN_LEADS: 'assign_leads',
        MOVE_TO_MEMBERS: 'move_to_members',
        DELETE_ANY_LEAD: 'delete_any_lead',
        MANAGE_SAVED_FILTERS_ANY: 'manage_saved_filters_any',
        EDIT_ADMIN_FIELDS: 'edit_admin_fields',
        EDIT_MEMBERS: 'edit_members',
        EDIT_ANY_NOTE: 'edit_any_note',
        SEND_EMAIL: 'send_email'
    },
    rolePermissions: {
        admin: [
            'create_leads', 'view_admin', 'view_all_records', 'import_leads', 'export_leads',
            'manage_settings', 'manage_users', 'manage_tags', 'manage_dispositions',
            'assign_leads', 'move_to_members', 'delete_any_lead', 'manage_saved_filters_any',
            'edit_admin_fields', 'edit_members', 'edit_any_note', 'send_email'
        ],
        sales: ['create_leads', 'send_email'],
        senior: ['create_leads', 'send_email'],
        support: ['view_all_records', 'send_email']
    },
    workflowFields: ['status', 'disposition', 'followUpAction', 'followUpAt', 'tags'],
    salesEditFields: [
        'firstName', 'lastName', 'email', 'phone', 'tags', 'timeZone',
        'status', 'disposition', 'followUpAction', 'followUpAt'
    ]
};