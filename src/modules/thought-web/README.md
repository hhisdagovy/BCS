# Connections · Daily Thought Web

Standalone React/Vite MVP for turning a pasted daily briefing into a
deduplicated relationship graph.

## Run locally

```bash
npm install
npm run dev
```

The standalone preview uses versioned browser storage so the full
extract → preview → save → reload workflow works without production route or
authentication changes.

## Verify

```bash
npm test
npm run build
```

## Future BCS host integration

The recommended route remains `/agents/thought-web/`. The production host
should provide the existing BCS shell, staff gate, and Supabase client rather
than creating another client inside this module.

```tsx
import { getSupabase } from '../../../lib/supabase-browser.js'
import {
  ThoughtWebPage,
  createSupabaseThoughtWebApi,
} from '../../../modules/thought-web'

const graphApi = createSupabaseThoughtWebApi(getSupabase)

export function ThoughtWebRoute() {
  return <ThoughtWebPage graphApi={graphApi} />
}
```

Before enabling Supabase persistence:

1. Review and apply the two `thought_web` migrations in order.
2. Confirm the authenticated user passes `public.bcs_is_staff_user()`.
3. Mount the component inside the existing BCS Agents/dashboard shell.
4. Keep navigation, auth redirects, theme loading, and page chrome owned by
   that host.

No production route, auth flow, billing, public sharing, AI provider,
automation, Telegram ingestion, or trade analytics is added by this MVP.
