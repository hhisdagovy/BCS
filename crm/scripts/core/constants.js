import { CRM_TIME_ZONE_OPTIONS } from '../services/crm-data-service.js';
import { parseAreaCodes, parseMultiValueList } from '../utils/formatters.js';

export const ADVANCED_SUBSCRIPTION_TYPE_FILTER_OPTIONS = ['Single channel', 'Full Bundle'];

export const MULTI_FILTER_CONFIG = [
    {
        key: 'areaCodes',
        label: 'Area code',
        placeholder: '305, 786, 212',
        hint: 'Type or paste comma/newline separated area codes.',
        parser: parseAreaCodes
    },
    {
        key: 'firstNames',
        label: 'First name',
        placeholder: 'John, Bill, Bob',
        hint: 'Matches normalized first names using OR logic within the group.',
        parser: parseMultiValueList
    },
    {
        key: 'lastNames',
        label: 'Last name',
        placeholder: 'Smith, Patel, Grant',
        hint: 'Matches normalized last names using OR logic within the group.',
        parser: parseMultiValueList
    },
    {
        key: 'subscriptionTypes',
        label: 'Subscription type',
        hint: 'Choose one of the supported subscription bundles.',
        parser: parseMultiValueList,
        control: 'select',
        options: ADVANCED_SUBSCRIPTION_TYPE_FILTER_OPTIONS
    },
    {
        key: 'timeZones',
        label: 'Time zone',
        hint: 'Choose from the supported CRM time zone labels.',
        parser: parseMultiValueList,
        control: 'select',
        options: CRM_TIME_ZONE_OPTIONS
    }
];

export const MULTI_FILTER_LOOKUP = Object.fromEntries(MULTI_FILTER_CONFIG.map((config) => [config.key, config]));
export const DEFAULT_MULTI_FILTER_SECTION_KEY = MULTI_FILTER_CONFIG[0]?.key || 'savedViews';

export const LEAD_COLUMNS = [
    { key: 'fullName', label: 'Full Name', sortField: 'name' },
    { key: 'firstName', label: 'First Name', sortField: null },
    { key: 'lastName', label: 'Last Name', sortField: null },
    { key: 'email', label: 'Email', sortField: 'email' },
    { key: 'phone', label: 'Phone', sortField: 'phone' },
    { key: 'tags', label: 'Tags', sortField: null },
    { key: 'notes', label: 'Notes preview', sortField: null },
    { key: 'status', label: 'Status', sortField: 'status' },
    { key: 'updatedAt', label: 'Updated', sortField: 'updatedAt' }
];

export const LEAD_COLUMN_LOOKUP = Object.fromEntries(LEAD_COLUMNS.map((column) => [column.key, column]));
export const LEAD_COLUMN_KEYS = LEAD_COLUMNS.map((column) => column.key);
export const DEFAULT_LEAD_COLUMNS = ['fullName', 'email', 'phone', 'tags', 'status', 'updatedAt'];
export const NAME_COLUMN_KEYS = ['fullName', 'firstName', 'lastName'];

export const WORKSPACE_UI_STATE_STORAGE_KEY = 'crm:workspace-ui-state';
export const SEARCH_SUGGESTION_DEBOUNCE_MS = 180;
export const WORKSPACE_VIEWS = new Set(['overview', 'calendar', 'email', 'clients', 'assigned-leads', 'members', 'admin', 'lead-detail', 'imports', 'settings']);
export const WORKSPACE_PAGE_SIZES = [25, 50, 100, 250];

export const CALENDAR_EVENT_STATUS_OPTIONS = ['scheduled', 'completed', 'canceled', 'missed'];
export const CALENDAR_EVENT_VISIBILITY_OPTIONS = ['private', 'shared'];
export const CALENDAR_DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const CALL_PREFERENCE_OPTIONS = Object.freeze([
    { value: 'system_default', label: 'System default' },
    { value: 'google_voice', label: 'Google Voice' }
]);

export const GOOGLE_VOICE_HELP_URL = 'https://support.google.com/voice/answer/3379129?hl=en';
export const GOOGLE_VOICE_WEB_CALL_BASE_URL = 'https://voice.google.com/u/0/calls?a=nc,';