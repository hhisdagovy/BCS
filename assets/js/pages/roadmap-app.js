        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { checkPageMaintenance, isStaffUser } from '/assets/js/supabase-auth-check.js';

        const STATUS_BADGE = {
            completed:  'Completed',
            inprogress: 'In Progress',
            soon:       'Coming Soon',
            planned:    'Planned'
        };

        function resolveIcon(raw) {
            if (!raw) return 'fas fa-star';
            if (/^fa[bsrlt] /.test(raw)) return raw;
            return 'fas ' + raw.replace(/^fa[bsrlt]?\s*/, '');
        }

        function isFeatureDone(feature, milestoneStatus = 'planned') {
            if (typeof feature?.done === 'boolean') return feature.done;
            return milestoneStatus === 'completed';
        }

        function getMilestoneFeatureProgress(milestone) {
            const features = Array.isArray(milestone?.features) ? milestone.features : [];
            const completed = features.reduce((count, feature) => (
                count + (isFeatureDone(feature, milestone?.status) ? 1 : 0)
            ), 0);
            return { completed, total: features.length };
        }

        function buildMilestoneHTML(m) {
            const statusClass = m.status || 'planned';
            const badge       = STATUS_BADGE[statusClass] || 'Planned';
            const progress    = getMilestoneFeatureProgress(m);
            const count       = progress.total;

            const featureCards = (m.features || []).map(f => {
                const iconClass = resolveIcon(f.icon);
                const isDone    = isFeatureDone(f, statusClass);
                const detail    = f.detail
                    ? `<div class="rm-card-detail"><div class="rm-card-detail-inner">${f.detail}</div></div>`
                    : '';
                return `
                <div class="rm-feature-card${isDone ? ' is-done' : ''}">
                    <div class="rm-card-top">
                        <div class="rm-feature-icon"><i class="${iconClass}"></i></div>
                        <i class="fas fa-chevron-down rm-card-chevron"></i>
                    </div>
                    <div class="rm-feature-name">${f.name || ''}</div>
                    <div class="rm-feature-desc">${f.desc || ''}</div>
                    ${detail}
                </div>`;
            }).join('');

            return `
            <div class="rm-deck-card ${statusClass}" data-filter="${statusClass}">
                <div class="rm-deck-dot"></div>
                <span class="rm-deck-label">${m.label || 'Milestone'}</span>
                <span class="rm-status-badge">${badge}</span>
                <div class="rm-deck-footer">
                    <span class="rm-deck-count">${count > 0 ? `${progress.completed} / ${count} complete` : 'No features yet'}</span>
                    <i class="fas fa-chevron-down rm-deck-chevron"></i>
                </div>
                <div class="rm-deck-features-pool">${featureCards}</div>
            </div>`;
        }

        function bindSupabaseCards(container) {
            /* Re-apply active filter if one is set */
            const activeBtn = document.querySelector('.rm-filter-btn[class*="active-"]');
            if (activeBtn) {
                const f = activeBtn.getAttribute('data-filter');
                if (f && f !== 'all') {
                    container.querySelectorAll('.rm-deck-card').forEach(function (card) {
                        if (card.getAttribute('data-filter') !== f) card.classList.add('rm-hidden');
                    });
                }
            }
        }

        /* Update a hero stat counter with a new value and re-animate */
        function updateHeroStat(id, value) {
            const el = document.getElementById(id);
            if (!el) return;
            el.setAttribute('data-target', value);
            el.textContent = '0';
            /* Trigger the counter animation — defined in the inline script below */
            if (window._bcsAnimateCounter) window._bcsAnimateCounter(el);
        }

        async function loadSiteStats() {
            try {
                const supabase = await getSupabase();
                const { data: row, error } = await supabase
                    .from('bcs_site_documents')
                    .select('data')
                    .eq('id', 'stats')
                    .maybeSingle();
                if (error || !row?.data) return;
                const data = row.data;
                if (data.signalChannels)    updateHeroStat('stat-signal-channels',    data.signalChannels);
                if (data.educationalGuides) updateHeroStat('stat-educational-guides', data.educationalGuides);
            } catch (e) {
                console.warn('[BCS Roadmap] Could not load site stats:', e);
            }
        }

        async function loadSupabaseMilestones() {
            try {
                const supabase = await getSupabase();
                const { data: rows, error } = await supabase
                    .from('bcs_roadmap_milestones')
                    .select('id, label, status, features, sort_order')
                    .order('sort_order', { ascending: true });
                if (error || !rows?.length) return;
                const milestones = rows.map((r) => ({
                    label: r.label,
                    status: r.status,
                    features: r.features || []
                }));

                const hardcoded = document.getElementById('rm-hardcoded-milestones');
                const container = document.getElementById('rm-supabase-milestones');
                if (!container) return;

                if (hardcoded) hardcoded.style.display = 'none';
                container.innerHTML = milestones.map(buildMilestoneHTML).join('');
                bindSupabaseCards(container);

                /* Update Roadmap Phases hero stat from real data */
                updateHeroStat('stat-roadmap-phases', milestones.length);

                /* Update progress bar from individual feature completion when available */
                const featureTotals = milestones.reduce((totals, milestone) => {
                    const progress = getMilestoneFeatureProgress(milestone);
                    totals.completed += progress.completed;
                    totals.total += progress.total;
                    return totals;
                }, { completed: 0, total: 0 });
                const totalPhases     = milestones.length;
                const completedPhases = milestones.filter(m => m.status === 'completed').length;
                const remainingPhases = Math.max(totalPhases - completedPhases, 0);
                const totalUnits      = featureTotals.total || totalPhases;
                const completedUnits  = featureTotals.total ? featureTotals.completed : completedPhases;
                const remainingUnits  = Math.max(totalUnits - completedUnits, 0);
                const pct             = totalUnits > 0 ? Math.round((completedUnits / totalUnits) * 100) : 0;

                const fillEl     = document.getElementById('rm-progress-fill');
                const pctEl      = document.getElementById('rm-progress-pct');
                const subText    = document.getElementById('rm-progress-sub-text');
                const complLabel = document.getElementById('rm-progress-complete-label');
                const remLabel   = document.getElementById('rm-progress-remaining-label');

                if (fillEl)     fillEl.style.width    = pct + '%';
                if (pctEl)      pctEl.textContent      = pct + '%';
                if (complLabel) {
                    complLabel.textContent = featureTotals.total
                        ? completedUnits + (completedUnits === 1 ? ' feature complete' : ' features complete')
                        : completedPhases + (completedPhases === 1 ? ' phase complete' : ' phases complete');
                }
                if (remLabel) {
                    remLabel.textContent = featureTotals.total
                        ? remainingUnits + (remainingUnits === 1 ? ' feature remaining' : ' features remaining')
                        : remainingPhases + (remainingPhases === 1 ? ' phase remaining' : ' phases remaining');
                }
                if (subText) {
                    subText.textContent = featureTotals.total
                        ? (remainingUnits > 0
                            ? `${completedUnits} of ${totalUnits} roadmap features shipped`
                            : 'All roadmap features shipped')
                        : (totalPhases === 0
                            ? 'Roadmap milestones coming soon'
                            : (remainingPhases > 0
                                ? `Phase ${Math.min(completedPhases + 1, totalPhases)} of ${totalPhases} active`
                                : 'All roadmap phases complete'));
                }

            } catch (e) {
                console.warn('[BCS Roadmap] Could not load milestones:', e);
            }
        }

        async function initRoadmapRemote() {
            const isLocalPreview = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
            if (isLocalPreview) return;

            try {
                const supabase = await getSupabase();
                let staff = false;
                try {
                    staff = await isStaffUser(supabase);
                } catch (_) {}
                if (await checkPageMaintenance('roadmap', 'maintenance.html', staff)) return;

                /* Legacy deck markup can still opt into managed roadmap data. */
                if (document.getElementById('rm-supabase-milestones')) {
                    await loadSupabaseMilestones();
                    await loadSiteStats();
                }
            } catch (error) {
                console.warn('[BCS Roadmap] Maintenance check unavailable:', error);
            }
        }

        initRoadmapRemote();
        window.addEventListener('pageshow', (e) => {
            if (e.persisted) initRoadmapRemote();
        });
