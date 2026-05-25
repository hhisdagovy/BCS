# /new-guide — Scaffold a new guide page

Creates a new educational guide page following the exact content-section pattern of existing guide pages. Faster and more accurate than /ship for guide page creation.

## Usage

```
/new-guide googl options-volume "GOOGL Options Volume" "How to Read Alphabet's Options Flow"
```

Arguments (in order):
1. Ticker slug — lowercase (e.g., googl, spy, nvda)
2. Topic slug — lowercase, hyphenated (e.g., options-volume, earnings-history, support-resistance)
3. Page title — quoted (e.g., "GOOGL Options Volume")
4. Subtitle — quoted, one sentence (e.g., "How to Read Alphabet's Options Flow")

If you skip arguments, Claude Code will ask for them before starting.

## What Gets Created

```
pages/guides/{ticker-slug}-{topic-slug}.html
```

Scaffolded from the closest existing guide page for that ticker (or `pages/guides/aapl-options-volume.html` as fallback).

The new page will have:
- Correct `<title>` and `<meta name="description">` for the guide
- `.guide-hero` with `.guide-badge`, `.guide-title`, `.guide-subtitle`
- `.back-button` linking back to the signal page for that ticker
- 4–5 `.content-section` cards with placeholder headings (Hamza fills in real content)
- `.guide-highlight-box` for key takeaways
- `.alert-box` for risk warning (standard BCS disclaimer)
- CTA section linking to pricing or the relevant signal page
- Correct stylesheets: `signal-style.css` + `guide-style.css`
- `guide-nav.js` loaded
- `data-nav-type="public"`
- Scroll reveal on content sections (`.gp-reveal` + IntersectionObserver)

## Guide Topic Conventions

Match existing topic slugs when possible:
- `options-volume` — reading options flow for that ticker
- `earnings-history` — how to trade earnings on that ticker
- `support-resistance` — key S/R levels for that ticker
- `trend-following` — trend signals for that ticker
- `parabolic-moves` — how to handle parabolic runs

New topics are fine — just use a clear, hyphenated slug.

## Existing Guide Pages (for reference)

```
pages/guides/
  aapl-options-volume.html
  aapl-orderly-pullbacks.html
  aapl-product-cycles.html
  amzn-aws-news.html
  amzn-prime-day.html
  amzn-support-resistance.html
  meta-ad-revenue-growth.html
  meta-earnings-trading.html
  meta-regulatory-news.html
  nvda-ai-sector-news.html
  nvda-earnings-history.html
  nvda-parabolic-moves.html
  spy-economic-data.html
  spy-support-resistance.html
  spy-vix.html
  tsla-delivery-production.html
  tsla-trend-following.html
```

## After Creation

1. Review scaffold and fill in real educational content
2. Add the guide link to the relevant signal page's `.sp-tools-grid`
3. Commit the guide page first, then the signal page update as a separate commit

Command commits: `feat: scaffold {ticker}-{topic} guide page`
