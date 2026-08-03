export function createOverviewPanel(deps) {
    const {
        getState,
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
    } = deps;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastOverviewMetricsCountUpSignature = '';

    function formatCountUpNumber(value, {
        decimals = 0,
        prefix = '',
        suffix = '',
        useGrouping = true
    } = {}) {
        const number = Number(value);
        const safeNumber = Number.isFinite(number) ? number : 0;
        const safeDecimals = Math.max(0, Number(decimals) || 0);
        const formatted = new Intl.NumberFormat(undefined, {
            minimumFractionDigits: safeDecimals,
            maximumFractionDigits: safeDecimals,
            useGrouping: Boolean(useGrouping)
        }).format(safeNumber);

        return `${prefix}${formatted}${suffix}`;
    }

    function renderCountUpValue(value, options = {}, shouldAnimate = false) {
        const target = Number(value);
        const safeTarget = Number.isFinite(target) ? target : 0;
        const normalizedOptions = {
            decimals: 0,
            prefix: '',
            suffix: '',
            useGrouping: true,
            ...options
        };
        const finalText = formatCountUpNumber(safeTarget, normalizedOptions);

        if (!shouldAnimate || prefersReducedMotion.matches) {
            return escapeHtml(finalText);
        }

        return `
        <span
            class="crm-countup-number"
            data-countup-target="${escapeHtml(String(safeTarget))}"
            data-countup-decimals="${escapeHtml(String(normalizedOptions.decimals))}"
            data-countup-prefix="${escapeHtml(normalizedOptions.prefix)}"
            data-countup-suffix="${escapeHtml(normalizedOptions.suffix)}"
            data-countup-use-grouping="${normalizedOptions.useGrouping ? '1' : '0'}"
        >${escapeHtml(formatCountUpNumber(0, normalizedOptions))}</span>
    `;
    }

    function getOverviewMetricsCountUpSignature(metrics) {
        return [
            metrics.totalLeads,
            metrics.totalMembers,
            metrics.topStatus.count,
            metrics.topTag.count,
            metrics.memberShare,
            metrics.statusCounts.length,
            metrics.taggedLeadCount
        ].map((value) => Number(value) || 0).join('|');
    }

    function shouldAnimateOverviewMetrics(metrics) {
        const signature = getOverviewMetricsCountUpSignature(metrics);
        if (signature === lastOverviewMetricsCountUpSignature) {
            return false;
        }

        lastOverviewMetricsCountUpSignature = signature;
        return true;
    }

    function animateCountUpElement(el) {
        if (!el) return;

        const target = Number(el.dataset.countupTarget);
        if (!Number.isFinite(target)) return;

        const options = {
            decimals: Number(el.dataset.countupDecimals) || 0,
            prefix: el.dataset.countupPrefix || '',
            suffix: el.dataset.countupSuffix || '',
            useGrouping: el.dataset.countupUseGrouping !== '0'
        };
        const finalText = formatCountUpNumber(target, options);

        if (el._crmCountUpFrame) cancelAnimationFrame(el._crmCountUpFrame);
        if (prefersReducedMotion.matches || target === 0) {
            el.textContent = finalText;
            return;
        }

        const duration = 4000;
        const startTime = performance.now();

        function ease(t) {
            return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
        }

        function step(now) {
            const progress = Math.min((now - startTime) / duration, 1);
            const current = target * ease(progress);
            el.textContent = progress < 1 ? formatCountUpNumber(current, options) : finalText;
            if (progress < 1) {
                el._crmCountUpFrame = requestAnimationFrame(step);
            } else {
                el._crmCountUpFrame = null;
            }
        }

        el.textContent = formatCountUpNumber(0, options);
        el._crmCountUpFrame = requestAnimationFrame(step);
    }

    function scheduleCountUpAnimations(root) {
        if (!root) return;

        requestAnimationFrame(() => {
            root.querySelectorAll('[data-countup-target]').forEach(animateCountUpElement);
        });
    }

    function getDashboardMetrics() {
        const state = getState();

        if (state.clientCacheMode !== 'full') {
            const leads = getWorkspaceResult('leads').rows;
            const members = getWorkspaceResult('members').rows;
            const totalLeads = getWorkspaceSummaryCount('leads');
            const totalMembers = getWorkspaceSummaryCount('members');
            const totalRecords = totalLeads + totalMembers;

            return {
                totalLeads,
                totalMembers,
                tagCounts: [],
                statusCounts: [],
                taggedLeadCount: 0,
                recentlyUpdated: [...leads, ...members]
                    .sort((left, right) => Date.parse(right.updatedAt || 0) - Date.parse(left.updatedAt || 0))
                    .slice(0, 5),
                memberShare: totalRecords ? Math.round((totalMembers / totalRecords) * 100) : 0,
                topTag: { label: '', count: 0 },
                topStatus: { label: '', count: 0 }
            };
        }

        const leads = getScopedClients('leads', { ignoreSearch: true, ignoreFilters: true });
        const members = getScopedClients('members', { ignoreSearch: true, ignoreFilters: true });
        const tagCounts = aggregateCounts(leads.flatMap((client) => client.tags));
        const statusCounts = aggregateCounts(leads.map((client) => client.status || 'new'));
        const taggedLeadCount = leads.filter((client) => Array.isArray(client.tags) && client.tags.length).length;
        const recentlyUpdated = [...leads]
            .sort((left, right) => Date.parse(right.updatedAt || 0) - Date.parse(left.updatedAt || 0))
            .slice(0, 5);
        const totalRecords = leads.length + members.length;

        return {
            totalLeads: leads.length,
            totalMembers: members.length,
            tagCounts,
            statusCounts,
            taggedLeadCount,
            recentlyUpdated,
            memberShare: totalRecords ? Math.round((members.length / totalRecords) * 100) : 0,
            topTag: tagCounts[0] ? { label: tagCounts[0][0], count: tagCounts[0][1] } : { label: '', count: 0 },
            topStatus: statusCounts[0] ? { label: titleCase(statusCounts[0][0]), count: statusCounts[0][1] } : { label: '', count: 0 }
        };
    }

    function renderOverviewPanel() {
        const state = getState();

        if (state.isLoading) {
            return renderLoadingState('Loading workspace overview...');
        }

        if (!state.clients.length && !getWorkspaceSummaryCount('leads') && !getWorkspaceSummaryCount('members')) {
            return renderEmptyState({
                title: 'No leads yet',
                copy: 'Upload a CSV or create a lead manually to start filling the workspace.',
                actions: `
                ${hasPermission(state.session, PERMISSIONS.IMPORT_LEADS) ? '<button class="crm-button-secondary" data-action="open-import"><i class="fa-solid fa-file-arrow-up"></i> Upload Leads</button>' : ''}
                <button class="crm-button-ghost" data-action="new-client"><i class="fa-solid fa-user-plus"></i> New Lead</button>
            `
            });
        }

        const metrics = getDashboardMetrics();
        const shouldAnimateMetrics = shouldAnimateOverviewMetrics(metrics);

        return `
        <div class="ov-page">
            <section class="ov-hero">
                <div class="ov-hero-inner">
                    <span class="ov-hero-label">Workspace Overview</span>
                    <h1>CRM <em>Overview</em></h1>
                    <div class="ov-feature">
                        <span class="ov-feature-label">Active Leads</span>
                        <div class="ov-feature-number">${renderCountUpValue(metrics.totalLeads, {}, shouldAnimateMetrics)}</div>
                    </div>
                </div>
            </section>

            <hr class="ov-divider">

            <div class="ov-container">
                <div class="ov-stat-grid">
                    <article class="ov-stat-tile" id="ov-stat-leads">
                        <div class="ov-stat-tile-label">Total Leads</div>
                        <div class="ov-stat-tile-value">${renderCountUpValue(metrics.totalLeads, {}, shouldAnimateMetrics)}</div>
                    </article>
                    <article class="ov-stat-tile" id="ov-stat-members">
                        <div class="ov-stat-tile-label">Members</div>
                        <div class="ov-stat-tile-value">${renderCountUpValue(metrics.totalMembers, {}, shouldAnimateMetrics)}</div>
                    </article>
                    <article class="ov-stat-tile" id="ov-stat-status">
                        <div class="ov-stat-tile-label">Top Status</div>
                        <div class="ov-stat-tile-value">${renderCountUpValue(metrics.topStatus.count, {}, shouldAnimateMetrics)}</div>
                        ${metrics.topStatus.label ? `<div class="ov-stat-tile-sub">${escapeHtml(metrics.topStatus.label)}</div>` : ''}
                    </article>
                    <article class="ov-stat-tile" id="ov-stat-tag">
                        <div class="ov-stat-tile-label">Top Tag</div>
                        <div class="ov-stat-tile-value">${renderCountUpValue(metrics.topTag.count, {}, shouldAnimateMetrics)}</div>
                        ${metrics.topTag.label ? `<div class="ov-stat-tile-sub">${escapeHtml(metrics.topTag.label)}</div>` : ''}
                    </article>
                </div>

                <div class="ov-insight-row">
                    <div class="ov-insight-mini">
                        <div class="ov-insight-label">Member Share</div>
                        <div class="ov-insight-value">${renderCountUpValue(metrics.memberShare, { suffix: '%' }, shouldAnimateMetrics)}</div>
                        <div class="ov-progress-track"><span class="ov-progress-fill" style="width:${metrics.memberShare}%"></span></div>
                    </div>
                    <div class="ov-insight-mini">
                        <div class="ov-insight-label">Statuses Tracked</div>
                        <div class="ov-insight-value">${renderCountUpValue(metrics.statusCounts.length, {}, shouldAnimateMetrics)}</div>
                    </div>
                    <div class="ov-insight-mini">
                        <div class="ov-insight-label">Tagged Leads</div>
                        <div class="ov-insight-value">${renderCountUpValue(metrics.taggedLeadCount, {}, shouldAnimateMetrics)}</div>
                    </div>
                </div>

                <div class="ov-card-grid">
                    <section class="ov-card">
                        <h3 class="ov-card-title"><i class="fa-solid fa-chart-simple"></i> Pipeline Snapshot</h3>
                        <ul class="ov-status-list">
                            ${metrics.statusCounts.map(([status, count]) => `
                                <li>
                                    <span class="status-pill ${escapeHtml(status)}">${escapeHtml(titleCase(status))}</span>
                                    <strong>${count.toLocaleString()}</strong>
                                </li>
                            `).join('')}
                        </ul>
                    </section>

                    <section class="ov-card">
                        <h3 class="ov-card-title"><i class="fa-solid fa-clock-rotate-left"></i> Recently Updated</h3>
                        ${metrics.recentlyUpdated.length ? `
                            <ul class="ov-activity-list">
                                ${metrics.recentlyUpdated.map((client) => `
                                    <li>
                                        <div class="ov-activity-main">
                                            <span class="ov-activity-title">${escapeHtml(client.fullName || 'Unnamed lead')}</span>
                                            <span class="ov-activity-meta">${client.email ? renderEmailLink(client.email, {
                                                placeholder: 'No contact info',
                                                clientId: client.id,
                                                recipientName: client.fullName || client.firstName || client.lastName || ''
                                            }) : renderPhoneLink(client.phone, { placeholder: 'No contact info' })}</span>
                                        </div>
                                        <span class="ov-meta-chip">${escapeHtml(formatDateTime(client.updatedAt))}</span>
                                    </li>
                                `).join('')}
                            </ul>
                        ` : '<div class="ov-card-empty">No recent lead activity yet.</div>'}
                    </section>

                    <section class="ov-card ov-card-wide">
                        <h3 class="ov-card-title"><i class="fa-solid fa-tags"></i> Tags In Rotation</h3>
                        <div class="ov-tag-cloud">
                            ${metrics.tagCounts.slice(0, 10).map(([tag, count]) => `
                                <span class="ov-tag-chip"><strong>${escapeHtml(tag)}</strong> ${count.toLocaleString()}</span>
                            `).join('') || '<span class="ov-card-empty">Tag data will appear here.</span>'}
                        </div>
                    </section>
                </div>
            </div>
        </div>
    `;
    }

    return {
        renderOverviewPanel,
        scheduleCountUpAnimations
    };
}