const bundleViews = ['overview','trades','history','sectors','activity','connections'];
const viewAliases = {plan:'trades', analytics:'overview'};
const researchViews = ['activity','sectors'];

export function deskViewAccess(journal) {
    return {journal: Boolean(journal), views: journal ? bundleViews : researchViews};
}
export function initialDeskView(hash, access) {
    const view = viewAliases[hash] || hash;
    if (!view || !bundleViews.includes(view)) return access.views[0];
    return access.views.includes(view) ? view : null;
}
