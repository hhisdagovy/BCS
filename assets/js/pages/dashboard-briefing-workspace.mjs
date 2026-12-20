import {getSupabase} from '/src/lib/supabase-browser.js';
import {composeBriefingHtml, fetchRelated} from '../bd-render.mjs';
import {loadingGate, loadingMarkup, loadingError} from '../member-loading.mjs';

const validSlug = /^[a-z0-9][a-z0-9-]{0,100}$/;
let readerStyle, archivePromise;

export function briefingDestination(url) {
    const path = url.pathname.replace(/\/$/,'');
    if (/^\/briefings(?:\.html)?$/.test(path)) return {slug:null};
    const slug = path === '/briefing' || path === '/briefing.html'
        ? url.searchParams.get('slug') : path.match(/^\/briefings\/([a-z0-9-]+)$/)?.[1];
    return validSlug.test(slug || '') ? {slug} : null;
}

function node(tag, className, content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (content) el.textContent = content;
    return el;
}

function prepareReaderStyle() {
    return readerStyle ||= fetch('/assets/css/pages/briefing.css',{signal:AbortSignal.timeout(8000)})
        .then(async response=>{
            if (!response.ok) throw new Error('Briefing stylesheet unavailable');
            const css = (await response.text()).replace(':root {', ':scope {');
            const style = node('style');
            style.textContent = '@scope (#dd-briefing-view) {\n' + css + '\n}';
            document.head.append(style);
        }).catch(error=>{readerStyle=null;throw error;});
}

async function loadArticle(slug) {
    try {
        const sb = await getSupabase();
        const {data,error} = await sb.from('editorial_briefings')
            .select('slug,edition,issue_no,title,dek,body,tickers,read_minutes,published_at')
            .eq('slug',slug).eq('status','published').lte('published_at',new Date().toISOString())
            .abortSignal(AbortSignal.timeout(8000)).maybeSingle();
        if (error || !data?.body?.trim()) throw new Error('Briefing unavailable');
        const related = await fetchRelated(sb,slug).catch(()=>[]);
        const content = node('article','bd-wrap dd-briefing-article');
        content.innerHTML = composeBriefingHtml(data,related);
        return content;
    } catch {
        // Use the current published page, the same output as the reader.
        const response = await fetch('/briefings/'+encodeURIComponent(slug)+'/',{signal:AbortSignal.timeout(8000)});
        if (!response.ok) throw new Error('Briefing unavailable');
        const page = new DOMParser().parseFromString(await response.text(),'text/html');
        const content = page.querySelector('#bd-wrap[data-static-slug]');
        if (content?.dataset.staticSlug !== slug) throw new Error('Briefing unavailable');
        content.querySelectorAll('script').forEach(el=>el.remove());
        content.removeAttribute('id');
        content.classList.add('dd-briefing-article');
        return content;
    }
}

function prepareArchive() {
    return archivePromise ||= Promise.all([
        fetch('/briefings.html',{signal:AbortSignal.timeout(8000)}),
        import('./briefings-archive-app.mjs?v=full-archive')
    ]).then(async ([response,app])=>{
        if (!response.ok) throw new Error('Archive unavailable');
        const page = new DOMParser().parseFromString(await response.text(),'text/html');
        const archive = page.getElementById('bd-archive-page');
        const sourceStyle = page.getElementById('bd-archive-style');
        if (!archive || !sourceStyle) throw new Error('Archive markup unavailable');
        const fonts = page.querySelector('[data-bd-archive-fonts]');
        if (fonts && !document.querySelector('[data-bd-archive-fonts]')) {
            document.head.append(document.importNode(fonts,true));
        }
        const style = node('style');
        style.textContent = '@scope (.dd-briefing-full) {\n' + sourceStyle.textContent.replace(':root {',':scope {') + '\n}';
        document.head.append(style);
        const surface = node('div','dd-briefing-full');
        archive.querySelectorAll('script').forEach(el=>el.remove());
        surface.append(archive);
        app.bindBriefingsArchive(archive);
        return surface;
    }).catch(error=>{archivePromise=null;throw error;});
}

// The wait takes the width of the thing it's standing in for: the
// archive's column under its toolbar, the article's narrower measure.
// A failure settles into the same sheet, with a retry that runs the
// whole load again (the archive and reader-style caches clear
// themselves on failure, and an article still tries the database
// first and the published page second) and the public page kept
// beside it. No skeleton gets to breathe forever.
function briefingError(root, width, message, fallbackLabel, fallbackHref, retry) {
    const wrap = node('div');
    wrap.style.cssText = `width:${width};margin-inline:auto`;
    wrap.innerHTML = loadingError(message,
        {detail: retry ? 'Nothing is lost. Try again here, or read it on the public Briefing Desk.'
                       : 'The public Briefing Desk has every issue.',
         retry: retry ? 'Try again' : ''});
    const fallback = node('a','dd-link',fallbackLabel);
    fallback.href = fallbackHref;
    fallback.dataset.briefingFallback = '';
    wrap.querySelector('.bcs-load-error').append(fallback);
    if (retry) wrap.querySelector('[data-bcs-retry]')?.addEventListener('click', retry, {once:true});
    root.replaceChildren(wrap);
}

export async function renderWorkspaceBriefing(root, slug, isCurrent) {
    const archive = !slug;
    const width = archive ? 'min(var(--briefing-width),100%)' : 'min(720px,100%)';
    if (slug && !validSlug.test(slug)) {
        // A mangled issue link used to leave the previous briefing
        // sitting there as if it were the one asked for.
        if (isCurrent()) briefingError(root, width, 'This briefing link isn’t valid.',
            'Open the public archive', '/briefings', null);
        return;
    }
    root.replaceChildren();
    const gate = loadingGate(() => {
        if (!isCurrent()) return;
        const wrap = node('div');
        wrap.style.cssText = `width:${width};margin-inline:auto`;
        wrap.innerHTML = loadingMarkup(archive ? 'briefing' : 'article',
            {note: archive ? 'Loading the Briefing Desk…' : 'Loading briefing…'});
        root.replaceChildren(wrap);
    });
    let content;
    try {
        if (archive) {
            content = await prepareArchive();
        } else {
            const [,article] = await Promise.all([prepareReaderStyle(),loadArticle(slug)]);
            article.querySelector('.bd-back')?.remove();
            article.querySelectorAll('.bd-reveal,.bd-reveal-child').forEach(el=>el.classList.add('bd-visible'));
            content = article;
        }
    } catch {
        await gate.done();
        if (!isCurrent()) return;
        briefingError(root, width,
            archive ? 'The archive couldn’t load here.' : 'This briefing couldn’t load here.',
            archive ? 'Open the public archive' : 'Open full briefing ↗',
            archive ? '/briefings' : '/briefings/'+encodeURIComponent(slug)+'/',
            () => { if (isCurrent()) void renderWorkspaceBriefing(root, slug, isCurrent); });
        return;
    }
    await gate.done();
    if (isCurrent()) root.replaceChildren(content);
}
