import { getSupabase } from '/src/lib/supabase-browser.js';
import { composeBriefingHtml, fetchRelated } from '../bd-render.mjs';

const wrap = document.getElementById('bd-wrap');

/* Pure rendering lives in ../bd-render.mjs, shared with the static
   generator (scripts/build-briefings.mjs). This file keeps only the DOM
   entry points: load, reveal wiring, and the subscribe form. */

        async function loadBriefing(slug, deps) {
            deps = deps || {};
            const setHtml = deps.setHtml || function(h) { wrap.innerHTML = h; };
            const setTitle = deps.setTitle || function(t) { document.title = t; };
            const showCta = deps.showCta || function() {
                const el = document.getElementById('bd-end-cta');
                if (el) el.style.display = '';
            };
            const getSupabaseFn = deps.getSupabase;
            const fetchRelatedFn = deps.fetchRelated || fetchRelated;

            if (!slug) {
                setHtml('<div class="bd-state">No briefing specified. <a href="/briefings">Back to The Briefing Desk</a></div>');
                return { ok: false, reason: 'no-slug' };
            }
            try {
                const supabase = await getSupabaseFn();
                const { data, error } = await supabase
                    .from('editorial_briefings')
                    .select('slug, edition, issue_no, title, dek, body, tickers, read_minutes, published_at')
                    .eq('slug', slug)
                    .eq('status', 'published')
                    .maybeSingle();
                if (error) throw error;
                if (!data) {
                    setHtml('<div class="bd-state">This briefing was not found. <a href="/briefings">Back to The Briefing Desk</a></div>');
                    return { ok: false, reason: 'not-found' };
                }
                const related = await fetchRelatedFn(supabase, slug);
                setTitle(data.title + ' - The Briefing Desk - Blue Chip Signals');
                setHtml(composeBriefingHtml(data, related));
                initBriefingReveals(wrap);
                showCta();
                return { ok: true, data, related };
            } catch (_) {
                setHtml('<div class="bd-state">Could not load this briefing. <a href="/briefings">Back to The Briefing Desk</a></div>');
                return { ok: false, reason: 'error' };
            }
        }

        function initBriefingReveals(root) {
            root = root || wrap;
            if (!root || !window.IntersectionObserver) {
                if (root) root.querySelectorAll('.bd-reveal').forEach(el => el.classList.add('bd-visible'));
                return;
            }
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                root.querySelectorAll('.bd-reveal, .bd-reveal-child').forEach(el => el.classList.add('bd-visible'));
                return;
            }

            /* Arm the hidden state only now that an observer exists to
               undo it. Without this class the CSS hides nothing, so the
               article still reads when the script never runs. */
            document.documentElement.classList.add('bd-reveal-armed');
            const io = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    const el = entry.target;
                    el.classList.add('bd-visible');
                    if (el.classList.contains('bd-reveal--stagger')) {
                        Array.from(el.querySelectorAll(':scope > .bd-reveal-child')).forEach((child, i) => {
                            child.style.transitionDelay = (i * 90) + 'ms';
                            child.classList.add('bd-visible');
                        });
                    }
                    io.unobserve(el);
                });
            }, { threshold: 0.07, rootMargin: '0px 0px -3% 0px' });

            root.querySelectorAll('.bd-reveal').forEach(el => io.observe(el));
        }

        function render(b, related = []) {
            document.title = b.title + ' - The Briefing Desk - Blue Chip Signals';
            wrap.innerHTML = composeBriefingHtml(b, related);
            initBriefingReveals(wrap);
            document.getElementById('bd-end-cta').style.display = '';
        }

        /* Point the old /briefing?slug= URL at its clean canonical once the
           issue loads, and move the browser address bar there too. */
        function setBriefingCanonical(slug) {
            const href = 'https://bcs.ad/briefings/' + encodeURIComponent(slug);
            let link = document.querySelector('link[rel="canonical"]');
            if (!link) {
                link = document.createElement('link');
                link.setAttribute('rel', 'canonical');
                document.head.appendChild(link);
            }
            link.setAttribute('href', href);
        }

        async function load() {
            /* Statically generated page (/briefings/<slug>): the article is
               already in the raw HTML. Skip the Supabase fetch, just wire the
               scroll reveals and show the subscribe CTA. */
            if (wrap && wrap.dataset.staticSlug) {
                initBriefingReveals(wrap);
                document.getElementById('bd-end-cta').style.display = '';
                return;
            }
            const slug = new URLSearchParams(location.search).get('slug');
            const res = await loadBriefing(slug, { getSupabase: getSupabase });
            if (res.ok && res.data) {
                setBriefingCanonical(res.data.slug);
                try { history.replaceState(null, '', '/briefings/' + encodeURIComponent(res.data.slug)); } catch (_) {}
            }
        }

        load();

        /* ── Subscribe ── */
        const form = document.getElementById('bd-subscribe-form');
        const emailInput = document.getElementById('bd-email');
        const submitBtn = document.getElementById('bd-submit');
        const msg = document.getElementById('bd-form-msg');
        function setMsg(text, kind) { msg.textContent = text; msg.className = 'bd-form-msg' + (kind ? ' ' + kind : ''); }

        form.addEventListener('submit', async e => {
            e.preventDefault();
            const email = emailInput.value.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setMsg('Enter a valid email address.', 'err'); return; }
            submitBtn.disabled = true;
            setMsg('Adding you to the desk...', '');
            try {
                const supabase = await getSupabase();
                const { error } = await supabase.from('briefing_desk_subscribers').insert({ email, source: 'briefing_article' });
                if (error) {
                    if (error.code === '23505' || /duplicate/i.test(error.message || '')) {
                        setMsg("You're already on the list.", 'ok'); form.reset();
                    } else { throw error; }
                } else {
                    setMsg("You're in. The next briefing lands in your inbox.", 'ok'); form.reset();
                }
            } catch (_) {
                setMsg('Something went wrong. Try again in a moment.', 'err');
            } finally { submitBtn.disabled = false; }
        });
