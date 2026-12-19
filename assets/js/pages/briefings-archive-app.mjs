import {getSupabase} from '/src/lib/supabase-browser.js';
import {
    EDITION_LABEL, INITIAL_ARCHIVE_COUNT, ARCHIVE_STEP,
    frontHtml, archiveRowsHtml, archiveCountText, moreButtonProps
} from '../bd-archive.mjs';

const PAGE_SIZE = 250;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,100}$/;

async function loadPublishedIssues() {
    const sb = await getSupabase();
    const asOf = new Date().toISOString();
    const issues = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
        const {data,error} = await sb.from('editorial_briefings')
            .select('slug,edition,issue_no,title,dek,tickers,read_minutes,published_at')
            .eq('status','published').lte('published_at',asOf)
            .order('published_at',{ascending:false}).order('slug',{ascending:true})
            .range(offset,offset + PAGE_SIZE - 1).abortSignal(AbortSignal.timeout(9000));
        if (error) throw error;
        issues.push(...(data || []).filter(issue=>slugPattern.test(issue.slug || '')));
        if ((data?.length ?? 0) < PAGE_SIZE) return issues;
    }
}

export function bindBriefingsArchive(root) {
    const lead = root.querySelector('#bd-lead-mount');
    const archive = root.querySelector('#bd-archive-mount');
    const count = root.querySelector('#bd-archive-count');
    const more = root.querySelector('#bd-more-btn');
    const filters = root.querySelector('#bd-filter');
    const status = root.querySelector('#bd-archive-status');
    if (!lead || !archive || !count || !more || !filters || !status) return;
    let issues, edition = 'all', visible = INITIAL_ARCHIVE_COUNT;
    const controls = [...filters.querySelectorAll('button[data-edition]')];

    function render() {
        const filtered = edition === 'all' ? issues : issues.filter(issue=>issue.edition===edition);
        lead.innerHTML = frontHtml(filtered[0], filtered.slice(1,3));
        if (!filtered.length) {
            const empty = document.createElement('p');
            empty.className = 'bd-state';
            empty.textContent = edition === 'all' ? 'No briefings have been published yet.' : 'No ' + EDITION_LABEL[edition] + ' briefings published yet.';
            lead.append(empty);
        }
        const older = filtered.slice(3);
        archive.innerHTML = older.length ? archiveRowsHtml(older.slice(0,visible))
            : '<div class="bd-state">No further briefings in this edition yet.</div>';
        count.textContent = older.length ? archiveCountText(Math.min(visible,older.length),older.length) : '';
        const props = moreButtonProps(older.length-visible);
        more.hidden = props.hidden;
        more.textContent = props.text;
        more.setAttribute('aria-label',props.ariaLabel);
    }

    filters.addEventListener('click',event=>{
        const button = event.target.closest('button[data-edition]');
        if (!issues || !controls.includes(button) || button.dataset.edition===edition) return;
        edition = button.dataset.edition;
        visible = INITIAL_ARCHIVE_COUNT;
        controls.forEach(control=>{
            control.classList.toggle('active',control===button);
            control.setAttribute('aria-pressed',String(control===button));
        });
        render();
    });
    more.addEventListener('click',()=>{
        if (!issues) return;
        visible += ARCHIVE_STEP;
        render();
    });

    controls.forEach(button=>{button.disabled=true;});
    more.disabled = true;
    root.setAttribute('aria-busy','true');
    status.textContent = 'Loading the full archive…';
    void loadPublishedIssues().then(data=>{
        issues = data;
        render();
        controls.forEach(button=>{button.disabled=false;});
        more.disabled = false;
        status.textContent = '';
    }).catch(()=>{
        // The pre-rendered front page stands on its own when the fetch
        // fails, so take the controls away rather than leave a capsule
        // and a button that do nothing under a gold error line. Filtering
        // only the nine static issues would misstate the archive, since
        // the counts on the page describe the full run.
        filters.hidden = true;
        more.hidden = true;
        status.textContent = '';
    }).finally(()=>root.removeAttribute('aria-busy'));
}
