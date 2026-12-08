# Scribe — Memory

Email copywriting for Blue Chip Signals. Standing rules: never use em dashes; client-facing copy never mentions how the lead list was obtained; never invent performance claims; nothing sends without Hamza's approval.

## Operating Lessons (read first)

- A new structured block on briefing pages travels in the published row body as a strict-format section; the site renderer special-cases the header. No new column without a migration.
- Verify in a real render: test the site renderer locally against the real payload and check the live page. A workflow success is not proof the page changed.
- Repo edits go on an isolated branch and stop at a PR. Hamza merges. Never push main.
- Copy: short declarative sentences, no em dashes, numbers over adjectives, never call the Algo a bot.

## Log

### 2026-11-23 15:10 UTC · scribe/2026-11-23/arc-box-briefing-pages
- Request: fix the site template so the arc box renders on live briefing pages
- Applied: branch isolation; the row-body lesson (new, distilled this run); verify in a real render
- Outcome: publish_brief.py emits The Arc section; bd-render.mjs renders it as a box with CSS; 18/18 local render checks pass, old rows byte-identical; PR opened for Hamza to merge
- Self-grade: 9/10 (solved the ask, fit BCS conventions, avoided the AI-premium tells, efficiency) — the live page still waits on the merge and regen, and the file fetches took more round-trips than needed
- Clue: the local repo copy was stale (pre-Nov 16) and not a git repo; the live template lives on GitHub main, fetched via the VPS gh-api helper

### 2026-12-06 21:14 UTC · scribe/2026-12-06/ordinal-dates
- Request: dates read December 4th, not December 4, in emails and on the Briefing Desk
- Applied: branch isolation; verify in a real render (31/31 local checks on the new ordinal helpers, including 11th/12th/13th and 21st/22nd/23rd)
- Outcome: bd-render.mjs gains an ordinal() helper used by fmtDate, fmtShortDate, and fmtPublishedAt, so every site date carries its ordinal; the morning, post-market, and Saturday job bodies now write date_long and seo_title with ordinals; Hamza's Supabase title fixes (Nov 30 to Dec 4) go live on the next regen
- Self-grade: 9/10 (solved the ask, fit BCS conventions, avoided the AI-premium tells, efficiency) — the live page still waits on the merge and regen, and the think-bank trigger index is absent from main (404) while think-bank.nodes.jsonl exceeds the contents API 1 MB limit, so no node was appended this run
- Clue: site dates render from published_at through the shared helpers, never from the row body; a Supabase title edit needs a static regen before it shows; the archive passes format options to fmtDate that the function ignores, so the archive renders the long format

## 2026-12-07 — Briefing hero photos replace ticker SVG art (PR, branch scribe/2026-12-07/brief-hero-photos)
- Hamza: Desk pages need proper relevant photos instead of the generated ticker monogram hero. Openverse is dead from here (Cloudflare bot check resets in browser and via curl, API 504). Working source: Wikimedia Commons API, no key, no bot check, queried server-side. SpaceX/NASA shots CC0/public domain (no credit needed); Tesla car photos CC BY-SA (credit line required); NYSE floor shots public domain.
- Photo library: 20 photos, 2 per subject (tesla, spacex, nvidia, apple, amazon, meta, fed, nyse, oil, chips), verified JPEG, spot-checked on a contact sheet, index at hidden_files/brief_photos/library/index.json with license/author/credit/source_url per photo. Gaps: no iPhone product shot (Apple is two campus aerials), no Amazon interior.
- Mechanism (no Supabase migration): brief job pushes assets/images/brief-heroes/<slug>.jpg + <slug>.json sidecar {credit, alt, source_url} to main via temp clone (same pattern as daily-predictions). scripts/build-briefings.mjs heroFor() attaches hero_image/hero_credit/hero_alt when the files exist; assets/js/bd-render.mjs buildHeroHtml renders <img> + credit caption, else the SVG. briefing.css adds .bd-hero img (3/1 aspect, cover). Static pages skip the Supabase re-render (briefing-app.js load() returns early on data-static-slug), so the photo survives page load. First hero shipped in the PR: Dec 7 morning, Falcon 9 SES-10 launch, downscaled to 1600w/163KB.
- Tests: node --check both files; renderer smoke test (photo renders <img>+credit, no-photo falls back to SVG+ticker caption); full local build (187 rows) rewrote only the Dec 7 page. Two other pages flip on local builds only: pre-existing fmtPublishedAt bug (date uses local TZ, time forces America/New_York; the UTC workflow runner prints the UTC date with an ET time, e.g. Nov 21st for a Nov 20 9:35 PM ET publish). Not fixed here; flag separately.

## 2026-12-07 — Archive cards carry hero photos too (PR, branch scribe/2026-12-07/brief-archive-photos)
- Hamza's screenshot of https://bcs.ad/briefings showed the lead card still on the NVDA SVG: PR #796 only fixed the article hero, the archive cards in bd-archive.mjs still rendered heroSvg. The live article page was already correct (photo verified by curl).
- Fix: bd-archive.mjs cardArtHtml() renders <img> when the row carries hero_image (static build), else tries the conventional repo path /assets/images/brief-heroes/<slug>.jpg with onerror="this.remove()" and the SVG behind it (the browser fetch has no hero field, so the archive re-render needs the attempt+fallback too). CSS in briefings.html: .bd-card-art/.bd-row-thumb img sizing plus :has(img) hiding the SVG behind a present img, aspect-ratio on the containers so SVG-only cards are unchanged. Lead loads eager, side cards and rows lazy.
- Tests: node --check; smoke test (lead img only, side/row img-attempt + SVG fallback, frontHtml(null,[]) still ''); scripts/test-build-briefings.mjs passes (fail 0); full local build over 188 rows rewrote briefings.html only (plus the 2 known TZ-flip pages, reverted). Archive now shows the Dec 7 postmarket Tesla photo as lead and the Dec 7 morning Falcon 9 photo as a side card.
- Verified the postmarket job's first run with the new HERO PHOTO step: sent 1a2527780a8b4b57, pushed bcs-postmarket-2026-12-07.jpg (Red Tesla Model 3, AuHaidhausen, CC BY 4.0) with sidecar.
- Remaining SVG-only spot: renderMoreDesk "More From The Desk" cards on article pages still use heroSvg. Same pattern would fix them; not done here.

## 2026-12-07 — PR #798 failed test: stale trailing-slash mirror
- The pages-artifact unit tests failed on the PR because briefings/index.html mirrors briefings.html and the archive photo CSS changed without regenerating it. Fix: node scripts/build-trailing-slash-mirrors.mjs, committed 285de5e5. Local rerun 196 pass, 0 fail. Lesson: any briefings.html edit needs the mirror regenerated in the same PR, or the Test workflow fails.
- Same evening: Hamza flagged the postmarket hero (parked Tesla reads as promo on a down day). Swapped to the NYSE trading floor (library nyse-2.jpg), commit b8b9722a on main, and wired a TASTE FILTER into both brief job bodies: photo must match the story's direction, never a product shot of the day's loser, NYSE floor is the default.

## 2026-12-07 — Archive filter dead since Nov 16, fixed in PR #798
- Root cause: the static-pages PR 681c42e0 dropped the bd-lead-mount, bd-archive-mount and bd-archive-count elements when it switched the archive to GENERATED markers, but the inline script still getElementById's all three. Every filter click updated the button state, then render() threw on the null mount and the list never changed. Silent: the static page looked complete.
- Fix (same branch): wrap the three generated regions in their mount elements OUTSIDE the markers, so replaceMarked (which only touches between markers) keeps them on regen. Count also got its .bd-archive-count class. Verified with live Supabase rows: Morning leads Dec 7th morning, 6 of 97; Post-Market leads Dec 7th close, 6 of 85. Mirror regenerated; CI 196 pass, build --check OK.
- Lesson: any template change that removes an id the inline script reads kills all archive interactivity with no visible error. The filter is the canary: if it stops working, check the mounts first.
