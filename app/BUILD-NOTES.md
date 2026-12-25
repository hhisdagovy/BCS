# BCS alerts app: build notes (December 20th, 2026)

The real shell for app.bcs.ad, built by transforming the approved iOS prototype rather than redesigning it. It carries no alert data at all: no snapshot, no brief file, nothing a stranger could read off the host. Nothing is deployed, production wasn't touched or queried during the build, and the prototype stays where it was.

Detail lives in IMPLEMENTATION.md. This file is the honest ledger: what's proven, what isn't, and what has to happen before a member sees it.

## What the app does

- Sign-in is the same email and password as dashboard.bcs.ad, against the same Supabase project. The dashboard loads supabase-js from a CDN and there was no local copy to vendor, so `bcs-client.js` is a small REST client covering password grant, refresh, local sign-out, the tickers RPC, PostgREST reads, and the reset function. Still no external requests.
- Login is the root state in the prototype's iOS language, with rooms hidden and unfilled until the server answers. States covered: checking session, signed out, wrong password against offline against rate-limited, unconfirmed email, mid-use expiry, no plan, setup incomplete, blocked, and a failed plan lookup that refuses to guess. Remember-me defaults on, the form is real with the right autocomplete attributes, and the app never claims Face ID it can't offer.
- `bcs_my_signal_tickers()` decides the locks, the feed asks only for what it returned, and an account with no plan makes no signal query at all. The plan switch, "Feel it as a member", and trial are gone entirely. Locked engines show symbol, name, and carrier, with no last-alert date, because that date alone says when an engine someone doesn't pay for fired.
- Open and closed trades come as two reads under separate headings. Deltas travel as numbers, never parsed out of prose, figures read "illustrated" whenever the contract count isn't one, and nothing totals into a balance. Contracts are keyed by account id.
- Polling runs every 30 seconds while visible, plus visibility return and reconnect. Pull to refresh works in all four rooms, Brief included, and a failed refresh keeps the last good data while naming when it was good.
- The Brief body gets reduced to text if it's HTML, then escaped before a small markdown pass. The dashboard passes staff HTML through; this app doesn't, and that's deliberate.
- Canon's wording is verbatim. `LIVE_NOTE` is the single freshness constant. Aegis's market-hours check passed December 21st, 2026 (five live rows, Vigil saw only its engine, Signum only its three, no-plan none), so it now carries Canon's live line: "Live alerts for your plan, with Telegram as the primary channel." Service worker cache is v3. Supabase single-session, timebox, and inactivity timeout are all off.
- The service worker caches the shell by allowlist and refuses API, auth, and cross-origin paths by pattern. Sign-out unsubscribes this origin's push while the token works, clears account storage, empties memory and the DOM, deletes caches, then ends the session locally so the dashboard stays signed in.

## Push: seam, not enrollment

The receiving half exists and the asking half doesn't, on purpose. The worker handles push, clicks, and subscription rotation, keeps taps on this origin, and translates the dispatcher's dashboard deep links into the app's own `?alert=&symbol=` route. The alert id is captured before the auth check, so a tap that passes through a fresh sign-in still lands on the trade, and the trade itself comes through auth scoped to entitled engines.

No toggles and no install coaching yet, which also means none of Canon's push opt-in copy, since that copy belongs beside real toggles. The dispatcher stays off, nothing prunes dashboard subscriptions, and which surface owns push remains an open call.

## Proven, with evidence

246 of 246 checks pass in `tests/run.mjs`, against mocks on loopback with the browser aborting anything that isn't the local server. Rerun with `node ~/workspace/bcs-alerts-app/tests/run.mjs`.

- A Vigil fixture planted locked TSLA and AMD rows with loud markers. After visiting all four rooms, none appeared in DOM text, DOM HTML, localStorage, sessionStorage, or caches. Aegis already proved the server won't send those rows; this proves the client wouldn't keep them if it did.
- Open beside closed, empty rooms, missing brief, mid-use fetch failure keeping last-good data byte for byte, session expiry emptying every room before sign-in appears, and a deep link to a locked engine's id missing honestly instead of leaking a public closed row.
- Surviving config placeholders show "Not configured yet" and offer no login form. The test seam was proven inert at runtime on a fake non-localhost host mapped to loopback, not just by reading code.
- Script tags in a brief title and body, an onerror image, and a markdown link all render as visible text. Nothing executed.
- Static: no data files in the build, no trial or plan-switch strings, no em dashes in member copy, syntax clean, and the worker's own cache gate run in a VM against shell, API, auth, cross-origin, and traversal paths.

The harness caught one real bug. `new Date(null)` is the 1970 epoch rather than an invalid date, and PostgREST sends null for a target never hit, so every open trade grew a phantom TP2 event dated December 31st, 1969. Fixtures with explicit nulls exposed it where omitted fields hadn't. One guard in `when()` covers targets, closes, and the brief date. Two smaller fixes rode along, square corners on a lone alert row and a no-plan line that named the wrong room. I also dropped the engine count from the Alerts subtitle, since a derived count beside "Oculus" still reads as the fixed count Canon ruled out, then reran the full suite green.

## Unproven, plainly

1. **No live session has run through this code.** The column list (including `tp3_price`), entitlement lookup order, and RPC shape are assumptions the first real sign-in tests. If a column doesn't exist, PostgREST refuses the whole read and the feed shows its error state rather than quietly showing less.
2. **Market-hours live scoping.** Aegis proved the policies and the Vigil function in production, but no non-closed rows existed Sunday night. Positive live-row scoping still wants one check when open trades exist, and "nothing here is live" stays until then.
3. **History against the ledger.** Canon asked for a sample proved against the public track record and the simulator ledger before members see it. That needs real data this build deliberately didn't fetch.
4. **The signal id format.** The deep link matches `id=eq.<id>` exactly while the push route treats the id as text. Nobody has verified the column type against what the dispatcher emits, and drift would softly land taps on the feed instead of the trade. Check before push enrollment.
5. **The phone.** The keyboard is the first input in a fixed-body shell, cross-subdomain Keychain autofill is untested, iOS install and session survival are untested, and the service worker has never registered over https or received a real push on this origin. Headless Chromium can't answer any of those.
6. **Project and deploy settings.** Supabase single-session, time-box, and inactivity timeout need confirming off, since single-session would make the app and dashboard log each other out. app.bcs.ad still needs its host class in the dashboard's `member-origin.js`, and the deploy has to fill `config.js`.

## Judgment calls left open

Recent alerts is an event stream under its own heading, so a trailing close and an entry can share a day group while open trades keep their heading above and History stays closed only. That reads naturally, but it deserves a conscious yes. The Latest card can also repeat the top open trade on a quiet day, redundant there and probably fine on a busy one.

## Candidate think-bank lessons

- A null timestamp isn't an invalid date, it's 1969. PostgREST sends null for unhit targets, `new Date(null)` parses as the epoch, and fixtures that omit fields hide it because undefined does fail. Guard null before Date, and write fixtures with explicit nulls in every column. Triggers: phantom target event, 1969 alert, new Date null epoch.
- Plant the locked rows in the fixture. Proving the server won't send them and proving the client wouldn't keep them are different claims, and markers checked across DOM, storage, and caches settle the second one cheaply. Triggers: locked data in DOM, entitlement client test, fixture bait.
- A test seam needs its host gate proven at runtime. Mapping a fake public host to loopback inside Chromium showed the seam inert where members will actually be, which reading the condition never proves. Triggers: test seam back door, mock mode production, localhost gate.
- A push subscription belongs to an origin, not a member, so a second installed app double-buzzes unless something suppresses it. Triggers: double notifications two apps, push subscription origin.
- Money shouldn't be parsed out of notification copy. The delta travels as a number beside the words, or one copy change silently misstates a member's dollars. Triggers: regex dollar amounts, illustrated dollars wrong.

## December 21st feed fixes and Canon's premium ruling

Sign-in worked on the live shell and the feed didn't, exactly as the unproven list warned: the column list asked for a TP3 timestamp and price that production doesn't have, so PostgREST refused the whole read. HISTORY-SAMPLE.md carries the sample proof and the clean rerun; this is the short version of what changed in code.

- The select now carries only columns probed in production, plus the premium source fields the public ledger itself selects. A static test holds the list to that evidence, so an invented column can't quietly return.
- Closed means resolved. The query requires a non-empty exit reason, the same test the stats and simulator use, orders `closed_at.desc.nullslast`, and the client still drops a whitespace-only reason the SQL can't see. Open trades keep their own read and heading.
- Premium provenance follows the ledger's definition leg by leg, with Canon's exact lines in one `PREMIUM_COPY` block in app.js. Estimated figures appear only as labelled premiums, pre-recorded trades say so on the row, missing legs read "Not recorded" including hit targets, and the weakest leg governs the whole trade, so only a trade recorded end to end shows a dollar change. The old "Recorded premiums only" line is gone, because the app reaches deeper than the public table and the line wasn't true. The rerun found every modeled leg in current data predates November 30th, so the estimated label is fixture-proven for now.
- Rounding is the track record's plain `toFixed(2)`, and the History subtitle admits the window: "From the latest 100 closed trades on your engines."
- The approved sign-in centering from Wes's fast lane is folded into the existing `.auth-col h1` and `.auth-col .lead` rules in index.html, not pasted as an override. Preview job b-mxx7gmdg-gqcdn4 closes once the preview serves this source without the live patch, which needs Goldberg's deploy; there's no SSH in this chat.
- The service worker cache moved to v2. `_shell/` was rebuilt clean from source after all of the above, with no data files, tests, or notes in it.

Deploy still needs a chat with server access: Goldberg or Oracle copies `_shell/` to a new release, fills config.js the way the preview deploy does, flips the release, and verifies the served copy. The preview needs the same treatment so the centering job can close. Nothing here touched production writes, and the live checks were anonymous reads of public closed rows.
