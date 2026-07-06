export function createRenderPrimitives({ escapeHtml }) {
    function renderLoadingState(message) {
        return `
        <div class="loading-state">
            <div>
                <div class="loading-spinner"></div>
                <div class="empty-copy">${escapeHtml(message)}</div>
            </div>
        </div>
    `;
    }

    function renderEmptyState({ title, copy, actions }) {
        return `
        <div class="empty-state">
            <div>
                <h3 class="section-title">${escapeHtml(title)}</h3>
                <p class="empty-copy">${escapeHtml(copy)}</p>
                <div class="auth-actions" style="justify-content: center; margin-top: 1rem;">${actions}</div>
            </div>
        </div>
    `;
    }

    function renderStatTile(label, value) {
        return `
        <div class="stat-tile">
            <div class="stat-tile-label">${escapeHtml(String(label))}</div>
            <div class="stat-tile-value">${escapeHtml(String(value))}</div>
        </div>
    `;
    }

    return {
        renderLoadingState,
        renderEmptyState,
        renderStatTile
    };
}