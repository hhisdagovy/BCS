import { CALENDAR_DAY_LABELS, CALENDAR_EVENT_VISIBILITY_OPTIONS, SEARCH_SUGGESTION_DEBOUNCE_MS } from '../core/constants.js';
import { CRM_TIME_ZONE_OPTIONS } from '../services/crm-data-service.js';
import { getDateKey } from '../core/state-defaults.js';

export function createCalendarPanel(deps) {
    const {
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
        hasPermission,
        flashNotice
    } = deps;

function renderCalendarPage() {
    const filteredEvents = getVisibleCalendarEvents();
    const selectedDate = getCalendarSelectedDate();
    const selectedDateKey = getDateKey(selectedDate);
    const monthDate = getMonthCursorDate();
    const selectedDateEvents = getCalendarEventsForDate(selectedDateKey, filteredEvents);
    const calendarTitle = state.calendar.view === 'month'
        ? formatCalendarStageMonthLabel(monthDate)
        : formatCalendarWeekRangeLabel(selectedDate);
    const inlineFilterButtons = [
        renderCalendarFilterButton('mine', 'Mine'),
        renderCalendarFilterButton('shared', 'Shared'),
        hasActiveAdminProfile() ? renderCalendarFilterButton('all', 'All') : ''
    ].filter(Boolean).join('');

    return `
        <div class="calendar-shell">
            <aside class="calendar-sidebar-rail">
                <button class="calendar-compose-button" type="button" data-action="open-calendar-event-drawer">
                    <i class="fa-solid fa-plus"></i>
                    <span>Schedule</span>
                </button>

                <div class="calendar-mini-card">
                    <div class="calendar-mini-toolbar">
                        <button class="calendar-mini-nav" type="button" data-action="calendar-prev-mini-month" aria-label="Previous mini month">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <div class="calendar-mini-label">${escapeHtml(formatCalendarMonthLabel(monthDate))}</div>
                        <button class="calendar-mini-nav" type="button" data-action="calendar-next-mini-month" aria-label="Next mini month">
                            <i class="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>
                    <div class="calendar-mini-weekdays">
                        ${CALENDAR_DAY_LABELS.map((label) => `<span>${escapeHtml(label.slice(0, 1))}</span>`).join('')}
                    </div>
                    <div class="calendar-mini-grid">
                        ${buildCalendarGridDates(monthDate).map((day) => renderCalendarMiniDayCell(day, monthDate, filteredEvents)).join('')}
                    </div>
                </div>

                <div class="calendar-sidebar-events">
                    ${selectedDateEvents.length
                        ? selectedDateEvents.slice(0, 5).map((event) => renderCalendarCompactEvent(event)).join('')
                        : `
                            <button
                                class="calendar-empty-chip"
                                type="button"
                                data-action="open-calendar-event-drawer"
                                data-date="${escapeHtml(selectedDateKey)}"
                            >
                                <i class="fa-solid fa-calendar-plus"></i>
                                <span>${escapeHtml(formatCalendarFullDate(selectedDate))}</span>
                            </button>
                        `}
                </div>
            </aside>

            <section class="calendar-stage">
                <div class="calendar-stage-toolbar">
                    <div class="calendar-stage-toolbar-left">
                        <button class="calendar-toolbar-button" type="button" data-action="calendar-today">Today</button>
                        <div class="calendar-period-nav">
                            <button class="calendar-icon-button" type="button" data-action="calendar-prev-period" aria-label="Previous">
                                <i class="fa-solid fa-chevron-left"></i>
                            </button>
                            <button class="calendar-icon-button" type="button" data-action="calendar-next-period" aria-label="Next">
                                <i class="fa-solid fa-chevron-right"></i>
                            </button>
                        </div>
                        <div class="calendar-stage-title">${escapeHtml(calendarTitle)}</div>
                    </div>

                    <div class="calendar-stage-toolbar-right">
                        <div class="calendar-inline-filters" role="tablist" aria-label="Calendar visibility filter">
                            ${inlineFilterButtons}
                        </div>
                        <div class="calendar-view-switch" role="tablist" aria-label="Calendar view">
                            <button class="calendar-view-button ${state.calendar.view === 'week' ? 'active' : ''}" type="button" data-action="set-calendar-view" data-view="week">Week</button>
                            <button class="calendar-view-button ${state.calendar.view === 'month' ? 'active' : ''}" type="button" data-action="set-calendar-view" data-view="month">Month</button>
                        </div>
                    </div>
                </div>

                ${state.calendar.isLoading && !filteredEvents.length
                    ? renderLoadingState('Loading calendar events...')
                    : (state.calendar.view === 'month'
                        ? renderCalendarMonthStage(monthDate, filteredEvents)
                        : renderCalendarWeekView(selectedDate, filteredEvents))}
            </section>
        </div>
    `;
}


function renderCalendarFilterButton(filterValue, label) {
    const isActive = state.calendar.filter === filterValue;
    return `
        <button
            class="calendar-filter-chip ${isActive ? 'active' : ''}"
            type="button"
            data-action="set-calendar-filter"
            data-filter="${escapeHtml(filterValue)}"
            aria-pressed="${isActive ? 'true' : 'false'}"
        >
            ${escapeHtml(label)}
        </button>
    `;
}


function renderCalendarDayCell(day, monthDate, events = []) {
    const dateKey = getDateKey(day);
    const dayEvents = getCalendarEventsForDate(dateKey, events);
    const hiddenCount = Math.max(dayEvents.length - 3, 0);
    const isTodayCell = getDateKey(new Date()) === dateKey;
    const isSelected = state.calendar.selectedDate === dateKey;
    const isOutsideMonth = day.getMonth() !== monthDate.getMonth();

    return `
        <div
            class="calendar-day-cell ${isTodayCell ? 'today' : ''} ${isSelected ? 'selected' : ''} ${isOutsideMonth ? 'outside-month' : ''}"
            data-action="select-calendar-date"
            data-date="${escapeHtml(dateKey)}"
        >
            <div class="calendar-day-head">
                <span class="calendar-day-number">${day.getDate()}</span>
                <span class="calendar-day-count">${dayEvents.length ? `${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}` : ''}</span>
            </div>

            <div class="calendar-day-events">
                ${dayEvents.slice(0, 3).map((event) => `
                    <button
                        class="calendar-day-event ${escapeHtml(event.status)}"
                        type="button"
                        data-action="open-calendar-event-drawer"
                        data-event-id="${escapeHtml(event.id)}"
                    >
                        <span>${escapeHtml(formatCalendarTime(event.startAt))}</span>
                        <strong>${escapeHtml(truncate(event.title, 28))}</strong>
                    </button>
                `).join('')}
                ${hiddenCount ? `<div class="calendar-day-more">+${hiddenCount} more</div>` : ''}
            </div>
        </div>
    `;
}


function renderCalendarEventList(events = [], { emptyCopy = 'No follow-ups available.', showLeadName = true } = {}) {
    if (!events.length) {
        return `<div class="calendar-empty-state">${escapeHtml(emptyCopy)}</div>`;
    }

    return `
        <div class="calendar-event-list">
            ${events.map((event) => renderCalendarEventCard(event, { showLeadName })).join('')}
        </div>
    `;
}


function renderCalendarEventCard(event, { showLeadName = true } = {}) {
    const canManage = canManageCalendarEvent(event);
    const accessibleLead = getAccessibleClientById(event.leadId);
    const detailLine = [
        formatCalendarEventStamp(event),
        event.eventTimeZone || 'Unknown',
        event.ownerName ? `Owner: ${event.ownerName}` : '',
        event.visibility === 'shared'
            ? `Shared${event.sharedWithUsers?.length ? ` with ${event.sharedWithUsers.length}` : ''}`
            : 'Private'
    ].filter(Boolean).join(' · ');
    const summaryCopy = normalizeWhitespace(event.actionText || event.notes || '');

    return `
        <article class="calendar-event-card ${escapeHtml(event.status)}">
            <div class="calendar-event-head">
                <div>
                    <div class="calendar-event-badges">
                        <span class="calendar-status-pill ${escapeHtml(event.status)}">${escapeHtml(titleCase(event.status))}</span>
                        <span class="calendar-visibility-pill ${escapeHtml(event.visibility)}">${escapeHtml(titleCase(event.visibility))}</span>
                    </div>
                    <h3>${escapeHtml(event.title)}</h3>
                    ${showLeadName && event.leadName ? `<div class="calendar-event-lead">${escapeHtml(event.leadName)}</div>` : ''}
                    ${summaryCopy ? `<p>${escapeHtml(truncate(summaryCopy, 160))}</p>` : ''}
                </div>
                <button
                    class="crm-button-ghost"
                    type="button"
                    data-action="open-calendar-event-drawer"
                    data-event-id="${escapeHtml(event.id)}"
                >
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> Open
                </button>
            </div>

            <div class="calendar-event-meta">${escapeHtml(detailLine)}</div>

            <div class="calendar-event-actions">
                ${accessibleLead ? `
                    <button
                        class="crm-button-ghost"
                        type="button"
                        data-action="open-lead-page"
                        data-client-id="${escapeHtml(accessibleLead.id)}"
                    >
                        <i class="fa-solid fa-user-large"></i> Open Client
                    </button>
                ` : ''}
                ${renderCalendarStatusActions(event, canManage)}
            </div>
        </article>
    `;
}


function renderCalendarStatusActions(event, canManage) {
    if (!canManage) {
        return '';
    }

    if (event.status === 'scheduled') {
        return `
            <button class="crm-button-secondary" type="button" data-action="set-calendar-event-status" data-event-id="${escapeHtml(event.id)}" data-status="completed">
                <i class="fa-solid fa-check"></i> Complete
            </button>
            <button class="crm-button-ghost" type="button" data-action="set-calendar-event-status" data-event-id="${escapeHtml(event.id)}" data-status="canceled">
                <i class="fa-solid fa-ban"></i> Cancel
            </button>
            ${Date.parse(event.startAt || 0) < Date.now() ? `
                <button class="crm-button-ghost" type="button" data-action="set-calendar-event-status" data-event-id="${escapeHtml(event.id)}" data-status="missed">
                    <i class="fa-solid fa-clock-rotate-left"></i> Mark Missed
                </button>
            ` : ''}
        `;
    }

    return `
        <button class="crm-button-secondary" type="button" data-action="open-calendar-event-drawer" data-event-id="${escapeHtml(event.id)}">
            <i class="fa-solid fa-pen"></i> Edit
        </button>
        <button class="crm-button-ghost" type="button" data-action="set-calendar-event-status" data-event-id="${escapeHtml(event.id)}" data-status="scheduled">
            <i class="fa-solid fa-rotate-right"></i> Reopen
        </button>
    `;
}


function renderCalendarCompactEvent(event) {
    return `
        <button
            class="calendar-sidebar-event ${escapeHtml(event.status)}"
            type="button"
            data-action="open-calendar-event-drawer"
            data-event-id="${escapeHtml(event.id)}"
        >
            <span>${escapeHtml(formatCalendarTime(event.startAt))}</span>
            <strong>${escapeHtml(truncate(event.title, 32))}</strong>
            ${event.leadName ? `<small>${escapeHtml(truncate(event.leadName, 30))}</small>` : ''}
        </button>
    `;
}


function renderCalendarMiniDayCell(day, monthDate, events = []) {
    const dateKey = getDateKey(day);
    const dayEvents = getCalendarEventsForDate(dateKey, events);
    const isSelected = state.calendar.selectedDate === dateKey;
    const isTodayCell = getDateKey(new Date()) === dateKey;
    const isOutsideMonth = day.getMonth() !== monthDate.getMonth();

    return `
        <button
            class="calendar-mini-day ${isSelected ? 'selected' : ''} ${isTodayCell ? 'today' : ''} ${isOutsideMonth ? 'outside-month' : ''}"
            type="button"
            data-action="select-calendar-date"
            data-date="${escapeHtml(dateKey)}"
            aria-label="${escapeHtml(formatCalendarFullDate(day))}"
        >
            <span>${day.getDate()}</span>
            ${dayEvents.length ? '<i class="calendar-mini-day-dot"></i>' : ''}
        </button>
    `;
}


function renderCalendarWeekView(selectedDate, events = []) {
    const weekDates = buildCalendarWeekDates(selectedDate);

    return `
        <div class="calendar-week-shell">
            <div class="calendar-week-head">
                <div class="calendar-week-offset">${escapeHtml(formatCalendarUtcOffset())}</div>
                ${weekDates.map((day) => {
                    const dateKey = getDateKey(day);
                    const isSelected = state.calendar.selectedDate === dateKey;
                    return `
                        <button
                            class="calendar-week-day ${isSelected ? 'selected' : ''}"
                            type="button"
                            data-action="select-calendar-date"
                            data-date="${escapeHtml(dateKey)}"
                        >
                            <span>${escapeHtml(new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(day).toUpperCase())}</span>
                            <strong>${day.getDate()}</strong>
                        </button>
                    `;
                }).join('')}
            </div>

            <div class="calendar-week-body">
                <div class="calendar-week-hours">
                    ${Array.from({ length: 24 }, (_value, hour) => `
                        <div class="calendar-hour-label">${escapeHtml(formatCalendarHourLabel(hour))}</div>
                    `).join('')}
                </div>

                <div class="calendar-week-columns">
                    ${weekDates.map((day) => renderCalendarWeekColumn(day, getCalendarEventsForDate(getDateKey(day), events))).join('')}
                </div>
            </div>
        </div>
    `;
}


function renderCalendarWeekColumn(day, events = []) {
    const layouts = buildCalendarWeekEventLayouts(events);
    const isTodayColumn = getDateKey(new Date()) === getDateKey(day);

    return `
        <div class="calendar-week-column ${isTodayColumn ? 'today' : ''}">
            ${Array.from({ length: 24 }, () => '<div class="calendar-week-slot"></div>').join('')}
            ${layouts.map((layout) => renderCalendarWeekEventBlock(layout)).join('')}
        </div>
    `;
}


function renderCalendarWeekEventBlock(layout) {
    const width = 100 / Math.max(layout.columnCount, 1);
    const left = layout.columnIndex * width;
    return `
        <button
            class="calendar-week-event ${escapeHtml(layout.event.status)}"
            type="button"
            data-action="open-calendar-event-drawer"
            data-event-id="${escapeHtml(layout.event.id)}"
            style="--calendar-event-top:${layout.top}px; --calendar-event-height:${layout.height}px; --calendar-event-left:${left}%; --calendar-event-width:${width}%;"
        >
            <span>${escapeHtml(formatCalendarTime(layout.event.startAt))}</span>
            <strong>${escapeHtml(truncate(layout.event.title, 24))}</strong>
            ${layout.event.leadName ? `<small>${escapeHtml(truncate(layout.event.leadName, 22))}</small>` : ''}
        </button>
    `;
}


function renderCalendarMonthStage(monthDate, events = []) {
    return `
        <div class="calendar-month-stage">
            ${CALENDAR_DAY_LABELS.map((label) => `<div class="calendar-month-weekday">${escapeHtml(label)}</div>`).join('')}
            ${buildCalendarGridDates(monthDate).map((day) => renderCalendarMonthCell(day, monthDate, events)).join('')}
        </div>
    `;
}


function renderCalendarMonthCell(day, monthDate, events = []) {
    const dateKey = getDateKey(day);
    const dayEvents = getCalendarEventsForDate(dateKey, events);
    const isSelected = state.calendar.selectedDate === dateKey;
    const isTodayCell = getDateKey(new Date()) === dateKey;
    const isOutsideMonth = day.getMonth() !== monthDate.getMonth();

    return `
        <div
            class="calendar-month-cell ${isSelected ? 'selected' : ''} ${isTodayCell ? 'today' : ''} ${isOutsideMonth ? 'outside-month' : ''}"
            data-action="select-calendar-date"
            data-date="${escapeHtml(dateKey)}"
        >
            <div class="calendar-month-number">${day.getDate()}</div>
            <div class="calendar-month-events">
                ${dayEvents.slice(0, 4).map((event) => `
                    <button
                        class="calendar-month-event ${escapeHtml(event.status)}"
                        type="button"
                        data-action="open-calendar-event-drawer"
                        data-event-id="${escapeHtml(event.id)}"
                    >
                        <span>${escapeHtml(formatCalendarTime(event.startAt))}</span>
                        <strong>${escapeHtml(truncate(event.title, 24))}</strong>
                    </button>
                `).join('')}
                ${dayEvents.length > 4 ? `<div class="calendar-month-more">+${dayEvents.length - 4}</div>` : ''}
            </div>
        </div>
    `;
}


function getCalendarSelectedDate() {
    return parseDateKey(state.calendar.selectedDate || getDateKey(new Date()));
}


function buildCalendarWeekDates(anchorDate = getCalendarSelectedDate()) {
    const selectedDate = anchorDate instanceof Date ? anchorDate : new Date(anchorDate);
    const weekStart = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate() - selectedDate.getDay(), 12);
    return Array.from({ length: 7 }, (_value, index) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + index, 12));
}


function formatCalendarWeekRangeLabel(anchorDate = getCalendarSelectedDate()) {
    const weekDates = buildCalendarWeekDates(anchorDate);
    const firstDay = weekDates[0];
    const lastDay = weekDates[weekDates.length - 1];

    if (firstDay.getMonth() === lastDay.getMonth()) {
        return `${new Intl.DateTimeFormat('en-US', { month: 'long' }).format(firstDay)} ${firstDay.getDate()}-${lastDay.getDate()}`;
    }

    return `${new Intl.DateTimeFormat('en-US', { month: 'short' }).format(firstDay)} ${firstDay.getDate()} - ${new Intl.DateTimeFormat('en-US', { month: 'short' }).format(lastDay)} ${lastDay.getDate()}`;
}


function formatCalendarHourLabel(hour) {
    const date = new Date(2026, 0, 1, hour, 0, 0, 0);
    return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric'
    }).format(date);
}


function formatCalendarUtcOffset() {
    const offsetMinutes = -new Date().getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const hours = String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, '0');
    const minutes = String(Math.abs(offsetMinutes) % 60).padStart(2, '0');
    return `GMT${sign}${hours}${minutes === '00' ? '' : `:${minutes}`}`;
}


function getCalendarEventStartMinutes(event) {
    const startDate = new Date(event.startAt);

    if (Number.isNaN(startDate.getTime())) {
        return 0;
    }

    return (startDate.getHours() * 60) + startDate.getMinutes();
}


function getCalendarEventEndMinutes(event) {
    const endDate = new Date(event.endAt || '');

    if (!Number.isNaN(endDate.getTime())) {
        return (endDate.getHours() * 60) + endDate.getMinutes();
    }

    return Math.min(getCalendarEventStartMinutes(event) + 45, 24 * 60);
}


function buildCalendarWeekEventLayouts(events = []) {
    const hourHeight = 56;
    const layouts = [];
    const activeLayouts = [];

    [...events]
        .filter((event) => normalizeWhitespace(event.status) !== 'canceled')
        .sort((left, right) => Date.parse(left.startAt || 0) - Date.parse(right.startAt || 0))
        .forEach((event) => {
            const startMinutes = getCalendarEventStartMinutes(event);
            const endMinutes = Math.max(getCalendarEventEndMinutes(event), startMinutes + 30);

            for (let index = activeLayouts.length - 1; index >= 0; index -= 1) {
                if (activeLayouts[index].endMinutes <= startMinutes) {
                    activeLayouts.splice(index, 1);
                }
            }

            const usedColumns = new Set(activeLayouts.map((layout) => layout.columnIndex));
            let columnIndex = 0;
            while (usedColumns.has(columnIndex)) {
                columnIndex += 1;
            }

            const layout = {
                event,
                startMinutes,
                endMinutes,
                columnIndex,
                columnCount: 1,
                top: (startMinutes / 60) * hourHeight,
                height: Math.max(((endMinutes - startMinutes) / 60) * hourHeight, 28)
            };

            activeLayouts.push(layout);
            layouts.push(layout);
        });

    layouts.forEach((layout) => {
        const overlappingLayouts = layouts.filter((candidate) =>
            candidate.startMinutes < layout.endMinutes && candidate.endMinutes > layout.startMinutes
        );
        layout.columnCount = Math.max(1, ...overlappingLayouts.map((candidate) => candidate.columnIndex + 1));
    });

    return layouts;
}


function getVisibleCalendarEvents() {
    const allEvents = Array.isArray(state.calendar.events) ? [...state.calendar.events] : [];

    return allEvents
        .filter((event) => {
            if (state.calendar.filter === 'mine') {
                return event.ownerUserId === state.session?.id;
            }

            if (state.calendar.filter === 'shared') {
                return event.ownerUserId !== state.session?.id && Array.isArray(event.sharedWithUserIds)
                    && event.sharedWithUserIds.includes(state.session?.id);
            }

            return true;
        })
        .sort((left, right) => Date.parse(left.startAt || 0) - Date.parse(right.startAt || 0));
}


function getCalendarEventsForDate(dateKey, events = getVisibleCalendarEvents()) {
    return [...(events || [])]
        .filter((event) => getDateKey(event.startAt) === dateKey)
        .sort((left, right) => Date.parse(left.startAt || 0) - Date.parse(right.startAt || 0));
}


function getCalendarFilterLabel(filterValue) {
    if (filterValue === 'shared') {
        return 'Shared with me';
    }

    if (filterValue === 'all') {
        return 'All visible events';
    }

    return 'My follow-ups';
}


function getCalendarEventById(eventId) {
    const normalizedEventId = normalizeWhitespace(eventId);

    if (!normalizedEventId) {
        return null;
    }

    const leadEventCollections = Object.values(state.calendar.leadEventsByLeadId || {});
    return [...(state.calendar.events || []), ...leadEventCollections.flat()]
        .find((event) => event.id === normalizedEventId) || null;
}


function canManageCalendarEvent(event) {
    if (!event) {
        return false;
    }

    return hasActiveAdminProfile() || event.ownerUserId === state.session?.id;
}


function buildCalendarGridDates(monthDate) {
    const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1, 12);
    const lastDay = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 12);
    const gridStart = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() - firstDay.getDay(), 12);
    const trailingDays = 6 - lastDay.getDay();
    const gridEnd = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate() + trailingDays, 12);
    const days = [];

    for (let cursor = new Date(gridStart); cursor <= gridEnd; cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 12)) {
        days.push(new Date(cursor));
    }

    return days;
}


function getMonthCursorDate(value = state.calendar.monthCursor) {
    const cursor = value ? new Date(value) : new Date();

    if (Number.isNaN(cursor.getTime())) {
        return new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12);
    }

    return new Date(cursor.getFullYear(), cursor.getMonth(), 1, 12);
}


function parseDateKey(dateKey) {
    const [year, month, day] = String(dateKey || '').split('-').map((part) => Number(part));

    if (!year || !month || !day) {
        return new Date();
    }

    return new Date(year, month - 1, day, 12);
}


function isSameCalendarMonth(value, monthDate) {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        return false;
    }

    return date.getFullYear() === monthDate.getFullYear() && date.getMonth() === monthDate.getMonth();
}


function formatCalendarMonthLabel(value) {
    return new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric'
    }).format(value instanceof Date ? value : new Date(value));
}


function formatCalendarStageMonthLabel(value) {
    return new Intl.DateTimeFormat('en-US', {
        month: 'long'
    }).format(value instanceof Date ? value : new Date(value));
}


function formatCalendarFullDate(value) {
    return new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    }).format(value instanceof Date ? value : new Date(value));
}


function formatCalendarTime(value) {
    return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit'
    }).format(new Date(value));
}


function formatCalendarEventStamp(event) {
    const startAt = Date.parse(event.startAt || 0);
    const endAt = Date.parse(event.endAt || 0);

    if (!startAt) {
        return 'Time unavailable';
    }

    if (!endAt) {
        return `${formatDate(event.startAt)} · ${formatCalendarTime(event.startAt)}`;
    }

    return `${formatDate(event.startAt)} · ${formatCalendarTime(event.startAt)}-${formatCalendarTime(event.endAt)}`;
}


function formatCalendarShortStamp(value) {
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
    }).format(new Date(value));
}


function getCalendarLeadOptions() {
    return [...state.clients]
        .filter((client) => canAccessClient(client))
        .sort((left, right) => (left.fullName || '').localeCompare(right.fullName || ''));
}


function buildDefaultCalendarStartValue(dateKey = state.drawerDate || state.calendar.selectedDate) {
    if (dateKey) {
        const parsedDate = parseDateKey(dateKey);
        return toDateTimeInputValue(new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate(), 10, 0, 0, 0));
    }

    const now = new Date();
    const roundedMinutes = now.getMinutes() > 30 ? 60 : 30;
    const suggested = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), roundedMinutes, 0, 0);
    return toDateTimeInputValue(suggested);
}


function buildCalendarClientMeta(client = {}) {
    return getSearchSuggestionMeta(client) || buildClientMetaLine(client);
}


function captureCalendarEventDraft() {
    const form = refs.drawer?.querySelector('#calendar-event-form');

    if (!form) {
        return state.calendar.formDraft;
    }

    const formData = new FormData(form);
    return {
        eventId: normalizeWhitespace(formData.get('eventId')),
        title: String(formData.get('title') ?? ''),
        actionText: String(formData.get('actionText') ?? ''),
        notes: String(formData.get('notes') ?? ''),
        startAt: String(formData.get('startAt') ?? ''),
        endAt: String(formData.get('endAt') ?? ''),
        eventTimeZone: String(formData.get('eventTimeZone') ?? ''),
        visibility: String(formData.get('visibility') ?? ''),
        sharedWithUserIds: formData.getAll('sharedWithUserIds').map((value) => normalizeWhitespace(value)).filter(Boolean)
    };
}


function preserveCalendarEventDraft() {
    state.calendar.formDraft = captureCalendarEventDraft();
}


function syncCalendarClientPicker({ leadId = '', name = '', meta = '' } = {}) {
    state.calendar.clientPicker = {
        ...createDefaultCalendarClientPickerState(),
        query: name || '',
        selectedLeadId: leadId || '',
        selectedLeadName: name || '',
        selectedLeadMeta: meta || ''
    };
}


function syncCalendarClientPickerFromDrawerContext() {
    const eventRecord = getCalendarEventById(state.drawerEventId);
    const clientId = normalizeWhitespace(state.drawerClientId || eventRecord?.leadId);
    const selectedLead = getAccessibleClientById(clientId);
    const fallbackName = selectedLead?.fullName || eventRecord?.leadName || '';
    const fallbackMeta = selectedLead
        ? buildCalendarClientMeta(selectedLead)
        : [eventRecord?.leadPhone, eventRecord?.leadEmail, eventRecord?.leadLifecycleType ? titleCase(eventRecord.leadLifecycleType) : ''].filter(Boolean).join(' · ');

    syncCalendarClientPicker({
        leadId: clientId,
        name: fallbackName,
        meta: fallbackMeta
    });
}


function focusCalendarClientSearchInput(caret = null) {
    const input = refs.drawer?.querySelector('.calendar-client-search-input');

    if (!input) {
        return;
    }

    calendarClientFocusRestorePending = true;
    input.focus();
    const position = typeof caret === 'number' ? caret : input.value.length;
    input.setSelectionRange(position, position);
}


function applyCalendarClientSuggestionSelection(suggestion) {
    if (!suggestion) {
        return;
    }

    if (!state.drawerEventId && state.calendar.formDraft) {
        const previousSuggestedTitle = `Follow-up with ${state.calendar.clientPicker.selectedLeadName || 'Client'}`;
        if (normalizeWhitespace(state.calendar.formDraft.title).toLowerCase() === normalizeWhitespace(previousSuggestedTitle).toLowerCase()) {
            state.calendar.formDraft.title = '';
        }
    }

    state.calendar.clientPicker = {
        ...createDefaultCalendarClientPickerState(),
        query: suggestion.fullName || '',
        selectedLeadId: suggestion.id,
        selectedLeadName: suggestion.fullName || '',
        selectedLeadMeta: getSearchSuggestionMeta(suggestion) || buildClientMetaLine(suggestion)
    };
}


function renderCalendarClientSuggestionList() {
    const picker = state.calendar.clientPicker;

    if (!picker.isOpen) {
        return '';
    }

    return `
        <div class="crm-search-suggestion-panel calendar-client-suggestion-panel">
            <div class="crm-search-suggestion-head">
                <span>Matches</span>
                <span>${picker.isLoading ? 'Searching...' : `${picker.suggestions.length} showing`}</span>
            </div>
            <div class="crm-search-suggestion-list" role="listbox" aria-label="Calendar client suggestions">
                ${picker.isLoading ? `
                    <div class="crm-search-suggestion-empty">
                        <i class="fa-solid fa-circle-notch fa-spin"></i>
                        Looking up clients...
                    </div>
                ` : picker.suggestions.length ? picker.suggestions.map((suggestion, index) => `
                    <button
                        type="button"
                        class="crm-search-suggestion-item ${index === picker.activeIndex ? 'active' : ''}"
                        data-action="select-calendar-client-suggestion"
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


function queueCalendarClientSuggestions({ immediate = false, caret = null } = {}) {
    const query = normalizeWhitespace(state.calendar.clientPicker.query);

    preserveCalendarEventDraft();
    window.clearTimeout(calendarClientSuggestionsTimer);
    calendarClientSuggestionsRequestId += 1;

    if (!query) {
        state.calendar.clientPicker.suggestions = [];
        state.calendar.clientPicker.isLoading = false;
        state.calendar.clientPicker.isOpen = false;
        state.calendar.clientPicker.activeIndex = -1;
        state.calendar.clientPicker.lastQuery = '';
        renderDrawer();
        focusCalendarClientSearchInput(caret);
        return;
    }

    const requestId = calendarClientSuggestionsRequestId;
    const runLookup = async () => {
        try {
            const suggestions = await dataService.searchClientSuggestions({ query, limit: 5 });

            if (requestId !== calendarClientSuggestionsRequestId || normalizeWhitespace(state.calendar.clientPicker.query) !== query) {
                return;
            }

            state.calendar.clientPicker.suggestions = suggestions;
            state.calendar.clientPicker.activeIndex = suggestions.length ? 0 : -1;
        } catch (error) {
            if (requestId !== calendarClientSuggestionsRequestId) {
                return;
            }

            state.calendar.clientPicker.suggestions = [];
            state.calendar.clientPicker.activeIndex = -1;
            flashNotice(error.message || 'Unable to load client suggestions.', 'error');
        } finally {
            if (requestId !== calendarClientSuggestionsRequestId) {
                return;
            }

            state.calendar.clientPicker.isLoading = false;
            state.calendar.clientPicker.isOpen = true;
            state.calendar.clientPicker.lastQuery = query;
            renderDrawer();
            focusCalendarClientSearchInput(caret);
        }
    };

    state.calendar.clientPicker.isLoading = true;
    state.calendar.clientPicker.isOpen = true;
    renderDrawer();
    focusCalendarClientSearchInput(caret);

    if (immediate) {
        runLookup();
        return;
    }

    calendarClientSuggestionsTimer = window.setTimeout(runLookup, SEARCH_SUGGESTION_DEBOUNCE_MS);
}


function renderCalendarEventDrawer() {
    const eventRecord = getCalendarEventById(state.drawerEventId);
    const canManage = !eventRecord || canManageCalendarEvent(eventRecord);
    const picker = state.calendar.clientPicker;
    const draft = state.calendar.formDraft || {};
    const selectedLeadId = normalizeWhitespace(picker.selectedLeadId || state.drawerClientId || eventRecord?.leadId);
    const selectedLead = getAccessibleClientById(selectedLeadId);
    const selectedLeadName = picker.selectedLeadName || selectedLead?.fullName || eventRecord?.leadName || '';
    const selectedLeadMeta = picker.selectedLeadMeta || (
        selectedLead
            ? buildCalendarClientMeta(selectedLead)
            : [eventRecord?.leadPhone, eventRecord?.leadEmail, eventRecord?.leadLifecycleType ? titleCase(eventRecord.leadLifecycleType) : ''].filter(Boolean).join(' · ')
    );
    const suggestedTitle = `Follow-up with ${selectedLeadName || 'Client'}`;
    const titleValue = !eventRecord && (!normalizeWhitespace(draft.title) || normalizeWhitespace(draft.title).toLowerCase() === 'follow-up with client')
        ? suggestedTitle
        : (draft.title ?? eventRecord?.title ?? suggestedTitle);
    const startAtValue = draft.startAt ?? (eventRecord ? toDateTimeInputValue(eventRecord.startAt) : buildDefaultCalendarStartValue());
    const endAtValue = draft.endAt ?? toDateTimeInputValue(eventRecord?.endAt || '');
    const actionTextValue = draft.actionText ?? eventRecord?.actionText ?? '';
    const notesValue = draft.notes ?? eventRecord?.notes ?? '';
    const eventTimeZoneOptions = dedupeStrings([
        draft.eventTimeZone,
        eventRecord?.eventTimeZone,
        selectedLead?.timeZone,
        eventRecord?.leadTimeZone,
        ...CRM_TIME_ZONE_OPTIONS
    ]).filter(Boolean);
    const shareableUsers = getAssignableUsers({ includeAdmin: true })
        .filter((user) => user.id !== (eventRecord?.ownerUserId || state.session?.id));
    const selectedShareIds = new Set(draft.sharedWithUserIds?.length ? draft.sharedWithUserIds : (eventRecord?.sharedWithUserIds || []));
    const visibility = draft.visibility || eventRecord?.visibility || 'private';

    if (eventRecord && !canManage) {
        return `
            <div class="drawer-surface calendar-event-drawer">
                <div class="drawer-head">
                    <div>
                        <h2 class="drawer-title">${escapeHtml(eventRecord.title)}</h2>
                    </div>
                    <button class="crm-button-ghost" data-action="close-drawer"><i class="fa-solid fa-xmark"></i></button>
                </div>

                <div class="calendar-drawer-readonly">
                    <div class="calendar-event-badges">
                        <span class="calendar-status-pill ${escapeHtml(eventRecord.status)}">${escapeHtml(titleCase(eventRecord.status))}</span>
                        <span class="calendar-visibility-pill ${escapeHtml(eventRecord.visibility)}">${escapeHtml(titleCase(eventRecord.visibility))}</span>
                    </div>
                    ${eventRecord.leadName ? `<div class="calendar-readonly-line"><strong>Client:</strong> ${escapeHtml(eventRecord.leadName)}</div>` : ''}
                    ${eventRecord.ownerName ? `<div class="calendar-readonly-line"><strong>Owner:</strong> ${escapeHtml(eventRecord.ownerName)}</div>` : ''}
                    <div class="calendar-readonly-line"><strong>When:</strong> ${escapeHtml(formatCalendarEventStamp(eventRecord))} · ${escapeHtml(eventRecord.eventTimeZone || 'Unknown')}</div>
                    ${eventRecord.actionText ? `<div class="calendar-readonly-line"><strong>Action:</strong> ${escapeHtml(eventRecord.actionText)}</div>` : ''}
                    ${eventRecord.notes ? `<div class="calendar-readonly-copy">${escapeHtml(eventRecord.notes)}</div>` : ''}
                    <div class="drawer-actions">
                        ${getAccessibleClientById(eventRecord.leadId) ? `
                            <button class="crm-button-secondary" type="button" data-action="open-lead-page" data-client-id="${escapeHtml(eventRecord.leadId)}">
                                <i class="fa-solid fa-user-large"></i> Open Client
                            </button>
                        ` : ''}
                        <button class="crm-button-ghost" type="button" data-action="close-drawer">Close</button>
                    </div>
                </div>
            </div>
        `;
    }

    const actionLabel = eventRecord ? 'Save follow-up changes' : 'Schedule follow-up';
    const canSubmit = Boolean(selectedLeadId);

    return `
        <div class="drawer-surface calendar-event-drawer">
            <div class="drawer-head">
                <div>
                    <h2 class="drawer-title">${escapeHtml(titleValue)}</h2>
                </div>
                <button class="crm-button-ghost" data-action="close-drawer"><i class="fa-solid fa-xmark"></i></button>
            </div>

            ${eventRecord ? `
                <div class="calendar-drawer-status-row">
                    <div class="calendar-event-badges">
                        <span class="calendar-status-pill ${escapeHtml(eventRecord.status)}">${escapeHtml(titleCase(eventRecord.status))}</span>
                        <span class="calendar-visibility-pill ${escapeHtml(eventRecord.visibility)}">${escapeHtml(titleCase(eventRecord.visibility))}</span>
                    </div>
                    <div class="calendar-event-actions">
                        ${renderCalendarStatusActions(eventRecord, true)}
                    </div>
                </div>
            ` : ''}

            <form id="calendar-event-form" class="calendar-event-form">
                <input type="hidden" name="eventId" value="${escapeHtml(eventRecord?.id || '')}">
                <input type="hidden" name="leadId" value="${escapeHtml(selectedLeadId)}">

                <div class="form-grid">
                    <label class="form-field form-field-full">
                        <span class="form-label">Client</span>
                        <div class="search-shell calendar-client-search-shell ${picker.isOpen ? 'is-expanded' : ''}">
                            <i class="fa-solid fa-magnifying-glass"></i>
                            <input
                                class="calendar-client-search-input"
                                type="search"
                                value="${escapeHtml(picker.query)}"
                                placeholder="Search by name, email, or phone"
                                autocomplete="off"
                                role="combobox"
                                aria-autocomplete="list"
                                aria-expanded="${picker.isOpen ? 'true' : 'false'}"
                            >
                            ${renderCalendarClientSuggestionList()}
                        </div>
                        ${selectedLeadId ? `
                            <div class="calendar-client-selection">
                                <strong>${escapeHtml(selectedLeadName || 'Client selected')}</strong>
                                ${selectedLeadMeta ? `<span>${escapeHtml(selectedLeadMeta)}</span>` : ''}
                            </div>
                        ` : '<div class="calendar-client-selection empty">Pick a client before saving.</div>'}
                    </label>

                    <label class="form-field">
                        <span class="form-label">Title</span>
                        <input class="crm-input" name="title" value="${escapeHtml(titleValue)}" placeholder="Follow-up with client" required>
                    </label>

                    <label class="form-field">
                        <span class="form-label">Start time</span>
                        <input class="crm-input" name="startAt" type="datetime-local" value="${escapeHtml(startAtValue)}" required>
                    </label>

                    <label class="form-field">
                        <span class="form-label">End time</span>
                        <input class="crm-input" name="endAt" type="datetime-local" value="${escapeHtml(endAtValue)}">
                    </label>

                    <label class="form-field">
                        <span class="form-label">Event time zone</span>
                        <select class="crm-select" name="eventTimeZone">
                            ${eventTimeZoneOptions.map((timeZone) => `
                                <option value="${escapeHtml(timeZone)}" ${(draft.eventTimeZone || eventRecord?.eventTimeZone || selectedLead?.timeZone || eventRecord?.leadTimeZone || 'Unknown') === timeZone ? 'selected' : ''}>
                                    ${escapeHtml(timeZone)}
                                </option>
                            `).join('')}
                        </select>
                    </label>

                    <label class="form-field">
                        <span class="form-label">Visibility</span>
                        <select class="crm-select" name="visibility">
                            ${CALENDAR_EVENT_VISIBILITY_OPTIONS.map((option) => `
                                <option value="${escapeHtml(option)}" ${visibility === option ? 'selected' : ''}>${escapeHtml(titleCase(option))}</option>
                            `).join('')}
                        </select>
                    </label>

                    <label class="form-field form-field-full">
                        <span class="form-label">Action text</span>
                        <input class="crm-input" name="actionText" value="${escapeHtml(actionTextValue)}" placeholder="Review objection, confirm payment, final onboarding call">
                    </label>

                    <label class="form-field form-field-full">
                        <span class="form-label">Notes</span>
                        <textarea class="crm-textarea" name="notes" placeholder="Add extra context the next rep or shared teammate should see...">${escapeHtml(notesValue)}</textarea>
                    </label>

                    <fieldset class="form-field form-field-full calendar-share-fieldset">
                        <span class="form-label">Share with teammates</span>
                        <div class="calendar-share-grid">
                            ${shareableUsers.length ? shareableUsers.map((user) => `
                                <label class="calendar-share-option">
                                    <input
                                        type="checkbox"
                                        name="sharedWithUserIds"
                                        value="${escapeHtml(user.id)}"
                                        ${selectedShareIds.has(user.id) ? 'checked' : ''}
                                    >
                                    <span>${escapeHtml(user.name)}</span>
                                </label>
                            `).join('') : '<div class="panel-subtitle">No additional teammates are available to share with.</div>'}
                        </div>
                        <span class="panel-subtitle">Shares apply only when visibility is set to Shared.</span>
                    </fieldset>
                </div>

                <div class="drawer-actions">
                    <button class="crm-button" type="submit" ${canSubmit ? '' : 'disabled'}>
                        <i class="fa-solid fa-floppy-disk"></i> ${escapeHtml(actionLabel)}
                    </button>
                    <button class="crm-button-ghost" type="button" data-action="close-drawer">Cancel</button>
                </div>
            </form>
        </div>
    `;
}


    return {
        renderCalendarPage,
        renderCalendarFilterButton,
        renderCalendarDayCell,
        renderCalendarEventList,
        renderCalendarEventCard,
        renderCalendarStatusActions,
        renderCalendarCompactEvent,
        renderCalendarMiniDayCell,
        renderCalendarWeekView,
        renderCalendarWeekColumn,
        renderCalendarWeekEventBlock,
        renderCalendarMonthStage,
        renderCalendarMonthCell,
        getCalendarSelectedDate,
        buildCalendarWeekDates,
        formatCalendarWeekRangeLabel,
        formatCalendarHourLabel,
        formatCalendarUtcOffset,
        getCalendarEventStartMinutes,
        getCalendarEventEndMinutes,
        buildCalendarWeekEventLayouts,
        getVisibleCalendarEvents,
        getCalendarEventsForDate,
        getCalendarFilterLabel,
        getCalendarEventById,
        canManageCalendarEvent,
        buildCalendarGridDates,
        getMonthCursorDate,
        parseDateKey,
        isSameCalendarMonth,
        formatCalendarMonthLabel,
        formatCalendarStageMonthLabel,
        formatCalendarFullDate,
        formatCalendarTime,
        formatCalendarEventStamp,
        formatCalendarShortStamp,
        getCalendarLeadOptions,
        buildDefaultCalendarStartValue,
        buildCalendarClientMeta,
        captureCalendarEventDraft,
        preserveCalendarEventDraft,
        syncCalendarClientPicker,
        syncCalendarClientPickerFromDrawerContext,
        focusCalendarClientSearchInput,
        applyCalendarClientSuggestionSelection,
        renderCalendarClientSuggestionList,
        queueCalendarClientSuggestions,
        renderCalendarEventDrawer
    };
}
