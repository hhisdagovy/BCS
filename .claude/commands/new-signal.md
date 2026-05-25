# /new-signal — Scaffold a new signal page

Creates a complete new signal page following the exact sp-* component pattern of existing signal pages. Faster and more accurate than describing the task to /ship.

## Usage

```
/new-signal GOOGL "Alphabet Inc." #4285F4 rgba(66,133,244,0.15)
```

Arguments (in order):
1. Ticker symbol — uppercase (e.g., GOOGL)
2. Company name — quoted (e.g., "Alphabet Inc.")
3. Signal accent color — hex (e.g., #4285F4) — used for --signal-accent
4. Signal glow color — rgba (e.g., rgba(66,133,244,0.15)) — used for --signal-glow

If you skip arguments, Claude Code will ask for them before starting.

## What Gets Created

```
pages/signals/{ticker-lowercase}-signal.html
```

Scaffolded from the closest existing signal page (currently `pages/signals/aapl-signal.html`).

The new page will have:
- Correct `<title>` and `<meta name="description">` for the ticker
- Per-ticker CSS variables: `--signal-accent` and `--signal-glow`
- `.sp-hero` with ticker-specific content (symbol, company name, subtitle)
- `.sp-phone` mockup wired to the ticker
- `.sp-strat-ribbon` with placeholder strategy data (Hamza fills in real values)
- `.sp-why` marquee with placeholder cards
- `.sp-strategy-grid` with placeholder strategy cards
- `.sp-tools-grid` linking to relevant guide pages
- `.sp-cta-section` with correct ticker references
- Correct nav type: `data-nav-type="public"`
- Auth check for the member CTA section
- Footer

## What Hamza Does After

The scaffold gives you the structure. You fill in:
- Real strategy description (sp-strat-ribbon values)
- Real "why trade this ticker" cards (sp-why-card content)
- Real strategy breakdown (sp-strategy-card content)
- Real tool links (if guide pages exist for this ticker)
- Ticker logo image (add to assets/images/ and update the page)

## After Creation

The command will:
1. Create the page file
2. Run the quick checklist (secrets, nav, auth)
3. Commit: `feat: scaffold [TICKER] signal page`
4. Remind you to update nav-component.js to add the new ticker to the dropdown

**Note:** The nav dropdown update is a separate /quick task — do it after reviewing the scaffold.

## Existing Signal Pages (reference order)

Current coverage: AAPL, AMZN, META, NVDA, SPY, TSLA
Template to copy from: `pages/signals/aapl-signal.html` (most complete)
