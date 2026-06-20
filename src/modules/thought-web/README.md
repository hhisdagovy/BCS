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

## Production (GitHub Pages)

After merge to `main`, deploy builds this module and serves it at:

**https://bluechipsignals.online/agents/thought-web/**

Staff-only. Uses the shared BCS nav, footer, auth gate, and Supabase client.
Persistence requires the two `thought_web` migrations (manual `supabase db push`).

Local dev still uses `npm run dev` on port 4178 with browser storage.

## Host integration (reference)

Production wiring lives in `index.prod.html` and `prod-main.tsx`. The Vite
build copies output to `agents/thought-web/`.
