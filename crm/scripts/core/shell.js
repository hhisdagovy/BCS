export function createShell(deps) {
    const {
        getState,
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
    } = deps;

    function syncShellState() {
        const state = getState();
        const shouldLockBodyScroll = state.sidebarOpen && isMobileNavViewport();
        document.body.classList.toggle('crm-nav-open', shouldLockBodyScroll);

        if (!refs.shell) {
            return;
        }

        refs.shell.classList.toggle('sidebar-open', state.sidebarOpen);
        refs.shell.classList.toggle('drawer-open', isDrawerOpen());
    }

    function setSidebarOpen(isOpen) {
        getState().sidebarOpen = isOpen;
        syncShellState();
    }

    function render() {
        persistWorkspaceUiState();
        const state = getState();

        if (!state.authResolved) {
            refs.authGate.classList.remove('hidden');
            refs.shell.classList.add('hidden');
            refs.authGate.innerHTML = renderAuthGate();
            refs.drawer.classList.add('hidden');
            refs.modalLayer.classList.add('hidden');
            document.body.classList.remove('crm-nav-open');
            refs.shell.classList.remove('drawer-open', 'sidebar-open');
            return;
        }

        if (!state.session) {
            refs.authGate.classList.remove('hidden');
            refs.shell.classList.add('hidden');
            refs.authGate.innerHTML = renderAuthGate();
            refs.drawer.classList.add('hidden');
            refs.modalLayer.classList.add('hidden');
            document.body.classList.remove('crm-nav-open');
            refs.shell.classList.remove('drawer-open', 'sidebar-open');
            return;
        }

        refs.authGate.classList.add('hidden');
        refs.shell.classList.remove('hidden');
        syncShellState();

        renderSidebar();
        renderTopbar();
        renderPanels();
        renderDrawer();
        renderModal();
        requestAnimationFrame(() => queueEmailComposePreviewUpdate());
    }

    return {
        syncShellState,
        setSidebarOpen,
        render
    };
}