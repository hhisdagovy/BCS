# BCS alerts app: implementation notes

December 20th, 2026. The real shell, built by transforming the approved iOS prototype rather than redesigning it. Nothing here is deployed, and no production system was touched or queried while building it.

## Files

- `index.html`: the shell. Prototype CSS carried over as-is, plus the auth root state and the empty, error, and demo states the prototype did not have. Rooms and tab bar stay hidden and unfilled until the server answers.
- `config.js`: deploy-filled Supabase placeholders, the dashboard's convention, plus the API, dashboard, and demo URLs.
- `bcs-client.js`: the data client and the test seam.
- `app.js`: the login decision, event derivation, rendering, gestures, deep link, polling.
- `sw.js`: shell cache plus push handlers.
- `crest.webp`, `icons/`, `manifest.webmanifest`: copied from the prototype. The dead flower header, the static brief hero, and every prototype snapshot file stayed behind.

## The client, and why there is no CDN

The dashboard loads supabase-js from esm.sh, so there is no locally vendored copy to reuse. Instead of adding a CDN to an app that made no external requests at all, `bcs-client.js` is a small REST client covering exactly what the app needs: password grant, token refresh, local sign-out, the `bcs_my_signal_tickers()` RPC, PostgREST reads, and the password-reset edge function. Same Supabase project, same account, same row-level security as dashboard.bcs.ad.

Config placeholders are `%%VITE_SUPABASE_URL%%` and `%%VITE_SUPABASE_PUBLISHABLE_KEY%%` in `config.js`, matching `src/lib/supabase-browser.js`. If either survives to the phone, the app shows a plain "Not configured yet" screen naming the missing field. It never presents a login form that cannot work.

Sessions follow remember-me, which defaults on. Remembered tokens live in localStorage, unremembered ones in sessionStorage, and storing one clears the other copy. The client refreshes shortly before expiry, refreshes once and retries on a 401, and treats only an answer from the auth server as an ended session. A network drop keeps the session and surfaces as a refresh problem, because asking for a password is not the fix for a subway.

## Interfaces the app depends on

| Call | Shape |
|---|---|
| `POST /auth/v1/token?grant_type=password` | `{email, password}`, returns the session |
| `POST /auth/v1/token?grant_type=refresh_token` | `{refresh_token}` |
| `POST /auth/v1/logout?scope=local` | App sign-out never revokes the dashboard session |
| `POST /functions/v1/send-password-reset` | `{email, redirectTo}`. The function ignores the redirect and emails a dashboard link, and the copy says so |
| `GET /rest/v1/bcs_entitlements` | By `user_id` first, normalized email second, the dashboard login's exact order |
| `POST /rest/v1/rpc/bcs_my_signal_tickers` | The only source for which engines are unlocked |
| `GET /rest/v1/bcs_signals` | Two reads, open and closed, both scoped to entitled engines in the query itself. Explicit column list, never `select=*` |
| `GET /rest/v1/editorial_briefings` | Newest published edition |
| `POST {apiBase}/api/push/unsubscribe` | Sign-out only, this origin's endpoint only |

The login decision ports `login-app.js` without copying the file. Entitled goes to Alerts. A pending channel selection, an unpicked Vigil, or unfinished setup gets a screen that sends the member to the dashboard's welcome setup, where Telegram linking and the engine pick already live. A blocked status signs the account back out with the inactive notice. Staff are recognized by the SQL function's own answer, the whole channel set with NVDA included, which no member plan can produce, so a staff account without an entitlement row does not land on the setup screen.

An account with no plan is the one deliberate difference from the dashboard, per Canon: locked engines plus a demo route, not onboarding for a purchase that never happened. The app makes no signal query at all in that state.

## How the feed stays honest

- The database decides access on every query. The app asks only for entitled engines, and a client-side check on the way in can only ever narrow what came back.
- Closed rows are the public track record, eleven live engines plus legacy NVDA per Aegis. History queries entitled engines so locked history never dresses up as the member's, and no copy claims closed trades are hidden.
- Locked engines show symbol, name, and carrier. No last-alert date, no counts, no trade ids. A Signum engine a Vigil member does not hold names Signum and Oculus both, since both carry it.
- Events derive from the trade row the way the approved push copy does, with the dollar delta carried as a number beside the words. Nothing parses money out of prose.
- Contract counts are keyed by account id, cleared on sign-out, and figures read "illustrated" whenever the count is not one. Nothing totals them into a balance.
- Open trades sit under their own heading in Alerts, closed trades under theirs in History. An open detail shows the live trailing stop when there is one, and a TP3 close reads its own exit as the touch.
- Canon's wording is verbatim where he ruled it: the locked sheet, the contracts explanation, the History header, Signum named in full, Oculus as every live engine, and the recorded-premiums line.
- `LIVE_NOTE` in `app.js` is the single freshness constant. A real market session verified live data on December 21st, 2026, so it now carries Canon's live wording: "Live alerts for your plan, with Telegram as the primary channel."

Polling runs every 30 seconds while visible, plus refetches on visibility return and on reconnect. Pull to refresh works in all four rooms, Brief included, and desktop gets a refresh button and the R key. A failed refresh keeps the last good data and names the time it was good. An empty feed, a quiet engine, and a missing brief all render real states instead of crashing or going blank.

## The Brief body

The dashboard's renderer passes staff-authored HTML through. This app does not. An HTML body gets reduced to its text first, then every line is escaped before a small markdown pass handles section headers, bullets, and bold, building only markup the app wrote itself. If an edition changes shape, the failure mode is plain paragraphs. The ticker array stays off screen on purpose, because ingest tags the same six names on every edition and the app should not present that as the engines a brief covers. There is no per-edition hero column in the query, so the app does not invent one from a static image.

## Push: a clean seam, not enrollment

The receiving half exists and the asking half does not, deliberately. `sw.js` handles `push`, `notificationclick`, and subscription rotation, lifted from the dashboard worker with this app's icon and route. It keeps taps on this origin and translates a dashboard deep link into the app's own `?alert=&symbol=` route, since the dispatcher still builds dashboard URLs and translating in the worker is smaller than touching the sender.

The app captures the alert id before the auth check and holds it in sessionStorage, so a tap that has to pass through a fresh sign-in still lands on the trade. Only the id rides in the URL. The trade itself comes through auth, scoped to entitled engines in the query, because a closed row is public and the id alone must not unlock it here.

Enrollment is not built: no toggles, no install coaching, and therefore none of Canon's push opt-in copy, since that copy belongs beside real toggles. The dispatcher stays off. Sign-out still forgets this origin's subscription on the server while the token works, then drops the local subscription, so a phone cannot buzz the next person with someone else's alerts. It never touches the dashboard's subscription. Which surface owns push, and whether a `surface` column lands first, stays his call, and nothing here prunes anything.

## Service worker and sign-out

The cache holds the shell by allowlist, network first, with the cache as the offline floor. Cross-origin requests pass through untouched, and so does any path matching the data pattern (`/api/`, `/auth/`, `/rest/`, `/functions/`, `/realtime/`, `/storage/`). The explicit pattern stays even though the allowlist already excludes those paths, so whoever adds offline support later has to delete a rule rather than forget one. Cache name is new, so phones that opened the preview do not keep its shell.

Sign-out runs in order: push unsubscribe while the token works, account-scoped storage cleared, member data cleared from memory and the DOM, caches deleted, session ended. A session that expires mid-use clears member data first, then presents sign-in over an empty shell and returns the member to their room afterward.

## Test seam

`window.__BCS_TEST__`, injected before the app scripts run. The client honors it only on `localhost`, `127.0.0.1`, `::1`, `*.localhost`, or `file:`. On any other host, app.bcs.ad included, the object is ignored completely, so the seam cannot become a back door. In test mode there is no network at all, config placeholders do not block the app, and the self-update check stays off.

Every field may be a value or a function returning one, which lets a harness change its answer between refreshes. `failures` keys are `signIn`, `refresh`, `restore`, `entitlement`, `tickers`, `signals`, `signalById`, `brief`, and `reset`. A failure is `"offline"`, `"session_expired"`, or `{status, message, code?, kind?}`, and the client maps status and code to the same error kinds the real REST path produces.

A session stored during the test wins over the fixture, so a fresh sign-in behaves like the real app. `signInSession` is what a successful sign-in returns, defaulting to `session`.

```js
window.__BCS_TEST__ = {
  config: { apiBase: "https://api.bcs.ad" },        // optional overrides
  session: {                                         // null means signed out
    access_token: "test", refresh_token: "test", expires_at: 9999999999,
    user: { id: "u1", email: "m@example.com",
            user_metadata: { setup_completed: true } }
  },
  signInSession: null,                               // optional, for sign-in flows
  entitlement: { entitlement_status: "active", plan: "single",
                 allowed_ticker: "SPY", allowed_tickers: ["SPY"] },
  tickers: ["SPY"],                                  // what the RPC would return
  signals: [ /* raw bcs_signals rows, any engines: the app narrows */ ],
  brief: { slug: "x", edition: "Morning", title: "...", dek: "...",
           body: "**Theme**\n\nText.", read_minutes: 4,
           published_at: "2026-12-19T12:00:00Z" },
  failures: { brief: "offline" },
  delayMs: 0
};
```

Plan keys are the storage ones: `single` Vigil, `bundle` Signum, `full` or `oculus` Oculus. Staff is a `tickers` list holding all eleven live engines plus NVDA. A legacy Vigil pick is simply `tickers: ["NVDA"]`, and NVDA then joins the fleet for that member only.

## Unproven, plainly

- Aegis's market-hours check passed December 21st, 2026: five live rows, Vigil saw only its engine, Signum only its three, no-plan none. The freshness note now carries Canon's live line.
- History has not been compared row by row against the public track record and the simulator ledger. Canon asked for that sample proof before members see it, and it needs real data this build deliberately did not fetch.
- The keyboard is the hard part and it is unproven on a real phone. The auth column scrolls on its own and follows the visual viewport, but this is the first input in a fixed-body shell, and only his phone settles it.
- Cross-subdomain Keychain autofill is untested. The form carries real semantics and the right autocomplete attributes, so iOS can offer the dashboard password, and the app never claims to provide biometric sign-in itself.
- Supabase project session settings are still unconfirmed: single-session, time-box, and inactivity timeout all need to be off, and only project access can say.
- The explicit signal column list assumes the columns the backend writes, including `tp3_price`. If one does not exist in production, PostgREST refuses the whole read and the feed shows its error state, so the first real sign-in will surface it immediately rather than quietly.
- Brief parsing is proven against the markdown shape the dashboard renderer documents, not against a stack of real editions. An edition that changes shape degrades to plain paragraphs.
- Push has never received a real notification on this origin. Enrollment, install coaching, the surface decision, and lag measurement against Telegram all stay open, with the dispatcher off.
- Install coaching does not exist yet, so nothing tells a member to add the app to the home screen. That belongs with push, where installation is the thing that makes notifications possible.
- app.bcs.ad still needs its own host class in the dashboard's `member-origin.js`, and the deploy has to fill `config.js`. Both sit outside this directory.

## Checks run while building

Syntax checks on every script, grep for the removed prototype pieces and for em dashes in member copy, and a headless Chromium pass over mock fixtures: Vigil with a locked row in the fixture (it reached neither Alerts nor History), an open trade beside a closed one, a deep link landing on its trade, no plan, setup incomplete, empty feed, feed and brief failures, a fresh sign-in, and surviving config placeholders. No page errors, no horizontal overflow, and a script tag in a brief title rendered as text.
