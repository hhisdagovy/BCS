const bundleViews = ['overview','activity','sectors','history','plan','trades','analytics','connections'];
const researchViews = ['activity','sectors'];

export function deskViewAccess(journal) {
    return {journal: Boolean(journal), views: journal ? bundleViews : researchViews};
}
export function initialDeskView(hash, access) {
    if (!hash || !bundleViews.includes(hash)) return access.views[0];
    return access.views.includes(hash) ? hash : null;
}
