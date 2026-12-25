# App launch: deploy prerequisites (December 20th, 2026)

Companion to BUILD-NOTES.md. The tailnet preview hasn't gone up yet, because the agent that wrote this doesn't have SSH access to the VPS, so the toolkit deploy script needs to run from a chat that does. Everything below is ready for that run.

## Preview deploy, exact command

The toolkit script fits a plain folder fine. It wants a directory with index.html, it doesn't care whether the directory is a git worktree, and the missing branch and commit only mean the preview carries no commit stamp, which the pet treats as saying nothing rather than claiming staleness.

```
OWNER_CHAT=2f7a83d4-d6a2-44ee-ab76-d32afcacfac5 OWNER_NAME="Xander Goldberg" \
  ~/workspace/agents/goldberg/scripts/toolkit/preview-deploy.sh \
  ~/workspace/bcs-alerts-app bcs-app <free 81xx port> --go
```

Two things to check before running it. The script rsyncs the whole folder, so BUILD-NOTES.md, IMPLEMENTATION.md, this file, and tests/ would ride along into the served copy. Nothing in them is alert data or a secret, but tests/ is mock fixtures and screenshots, and a member-facing preview shouldn't carry them. Copy the shell to a staging folder first, or add the exclusions at the rsync step: the shell is index.html, config.js, bcs-client.js, app.js, sw.js, manifest.webmanifest, crest.webp, and icons/. Second, pick a free port, since the script refuses a busy one rather than guessing.

Config needs no hand work. `preview-fill-config.py` already runs inside the deploy on the served copy, it reads the public Supabase URL and publishable key from production's own supabase-browser.js, and our placeholders are exactly the names it treats as critical (`%%VITE_SUPABASE_URL%%`, `%%VITE_SUPABASE_PUBLISHABLE_KEY%%`), so it exits nonzero rather than serving a preview that can't sign in. The source folder stays unfilled, which is the point.

After the deploy, verify the served copy rather than the source: login screen loads with no "Not configured yet", no placeholder survives in the served config.js, no JS errors, signed-out state shows empty rooms, and both the HTTPS desktop address and the plain tailnet IP answer. Nobody can sign in except him, with his own dashboard account.

One preview-only caveat worth telling him up front: the tailnet origin isn't a bcs.ad host, so the member hint cookie won't stick there and iCloud Keychain won't offer his dashboard password. That's expected on a preview and says nothing about app.bcs.ad.

## member-origin.js: honest finding, plus the patch

The audit said app.bcs.ad needs its own host class in the dashboard's `assets/js/member-origin.js`, and that was right about the file but not about the app. The app doesn't import that module. Its own hint-cookie writer in bcs-client.js already accepts any bcs.ad host, so app.bcs.ad works today, and its login, logout, and setup-incomplete destinations are decided in app code rather than borrowed. Nothing in the app is blocked on this patch.

The patch is still worth landing whenever someone's in that file next, because the module's comments claim to describe every member origin and app.bcs.ad quietly falls into the preview bucket. If dashboard files ever get served from the app host, or the app starts sharing this module, the preview path would be the wrong behavior in production. In `assets/js/member-origin.js`:

```js
const PUBLIC_HOSTS = ['bcs.ad', 'www.bcs.ad', 'pricing.bcs.ad'];
const DASHBOARD_HOST = 'dashboard.bcs.ad';
const APP_HOST = 'app.bcs.ad';

/* 'public' for the marketing origins, 'dashboard' and 'app' for the
   two member origins, 'other' for previews and anything else. */
export function hostnameClass(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (host === DASHBOARD_HOST) return 'dashboard';
    if (host === APP_HOST) return 'app';
    if (PUBLIC_HOSTS.indexOf(host) >= 0) return 'public';
    return 'other';
}
```

The rest of the module needs no change for that class to be safe. `resolveAuthPage` only bounces public hosts to the dashboard, so the app keeps login same-origin, which is what we want. `resolveSignedInDestination` also only rewrites public hosts. `resolveLogoutDestination` rewrites the dashboard alone, and the app's own sign-out never calls it. `navAuthDecision` treats anything non-public as session-bearing, which is true of the app. The preview origin deliberately stays 'other', since previews keeping same-origin behavior is the existing design.

One caller outside the module is worth a look in the same pass: `supabase-auth-check.js` only clears the shared member hint on the dashboard origin. The app clears its own hint on sign-out, so this is tidiness rather than a bug.

## Supabase session settings: needs project access

The repo can't answer this one. `supabase/config.toml` carries `[auth.sessions]` commented out, with timebox and inactivity_timeout as template examples, and that file describes local development anyway rather than the hosted project. Single-session-per-user doesn't appear in the repo at all.

Whoever holds Supabase project access should check Authentication settings in the hosted project and confirm three things are off: single session per user, session timebox, and inactivity timeout. Single-session is the one that would bite immediately, since signing into the app would log the dashboard out and the reverse, which would look like the app is broken rather than like a setting. This isn't something to infer from behavior on a preview either, because a timebox longer than the test session looks exactly like no timebox.

## Signal id: verified and fixed

`bcs_signals.id` is a uuid, declared in 20260324_bcs_public_site_tables.sql and never retyped by a later migration. The dispatcher in backend/services/push.py emits that id as text in the tap URL, so the app's `id=eq.` match is the right shape and push taps won't quietly land on the feed.

The gap was malformed input. A non-uuid alert id makes PostgREST refuse the read outright instead of returning nothing, so signalById now checks the uuid shape first and returns an honest miss without a request. Test fixtures moved from synthetic string ids to uuids at the same time, since the old fixtures couldn't have caught this, and a malformed-id scenario joined the deep-link tests. Suite is 213 of 213.

## Remaining gates for the first real launch

- His sign-in on the preview, which is the client half of Oracle's proof. Aegis already covered the server half: a Vigil test account got only its own engine, with zero live rows for locked engines.
- Supabase session settings confirmed off by someone with project access.
- Market-hours check of positive live-row scoping: passed December 21st, 2026 (Aegis). Live line swapped in, cache v3, awaiting release flip.
- History sampled against the public track record and simulator ledger, per Canon.
- The phone questions a preview can start answering: keyboard in a fixed-body shell, iOS install, and whether the session survives iOS killing the process. Keychain autofill can only be tested on the real bcs.ad origin.
- Push enrollment stays a seam, the dispatcher stays off, and which surface owns push is still his call.
