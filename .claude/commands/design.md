# /design — Premium component & layout design for Blue Chip Signals

Design anything new on the BCS platform so it lands **premium, on-brand, and distinctive** on the first pass. This skill is the single source of truth for how a BCS surface should look and feel. Invoke it whenever you are building or restyling a section, card, hero, control, or page and want it to match the house aesthetic without guessing.

It is opinionated on purpose. The point is that you do not re-derive the look every time — you compose from a known vocabulary and finish with one signature detail.

## When to use /design vs the others

| Use /design | Use something else |
|-------------|--------------------|
| "Build/restyle this so it looks premium" | Small copy/value tweak → **/quick** |
| Net-new visual component or section | Whole new feature across many files → **/ship** |
| "These cards look generic, make them ours" | "This section is cluttered, what should it become?" → **/refine** (plan first, then come back here to build) |

/refine decides *what survives*. /design decides *how the survivors look*. Run /refine first when the problem is clutter; run /design when the problem is that something works but looks flat or off-brand.

## Usage

```
/design the closed-trade cards on track-record
/design a comparison block for the pricing tiers
/design an empty state for the trading journal
/design the member dashboard stat header
```

## The aesthetic in one line

> **Dark luxury: a near-black field, restrained gold, real depth, and a single point of light per component.** Premium comes from restraint and craft, not from adding more.

### The five principles

1. **Depth over flat.** A premium surface is layered — a gradient base, a faint inner top-highlight, and a soft drop shadow. A flat fill reads cheap. Never ship `background: #111`.
2. **Gold is an accent, not a coat.** Gold is the most expensive ink on the page. Use it for one thing per component: a wordmark, a hairline, a spine, a CTA. Gold everywhere reads gaudy, the opposite of luxury.
3. **One point of light.** Each component earns exactly one glow, gradient-text, or accent line — the thing the eye lands on. Two competing highlights cancel out.
4. **Tabular, confident numbers.** This is a trading product; numbers are the content. `font-variant-numeric: tabular-nums`, heavy weight, tight tracking, and let them be large.
5. **Quiet motion.** Subtle, slow, optional. Pulse dots, shimmer sweeps, scroll reveals. Always gate behind `prefers-reduced-motion`. Nothing bounces.

## Design tokens (canonical — defined in `assets/css/global.css`)

Use these variables, never raw hex that duplicates them.

```css
--primary-gold:   #b3a17d   /* primary accent, borders, wordmarks */
--secondary-gold: #E2CFB5   /* lighter end of every gold gradient */
--dark-bg:        #080B0F   /* page field */
--darker-bg:      #050810   /* deepest panels, CTA text on gold */
--light-text:     #FFFFFF
--gray-text:      #A0A0A0
--field-bg:       rgba(26,31,46,0.7)   /* inputs */
--success-green:  #2a571f
--danger-red:     #FF3B3B
```

Outcome semantics (not tokens, but house-standard — keep consistent):
- Win text `#7adf85`, win glow `rgba(122,223,133,…)`
- Loss text `#ff8a8a`, loss glow `rgba(255,138,138,…)`
- Surface tint `rgba(201,176,55,0.04–0.07)`, gold hairline `rgba(201,176,55,0.12–0.3)`

> Note: gold accent rgbas across the site use `201,176,55` (a warmer gold) for glows/borders while the solid token is `#b3a17d`. Match the surrounding file — most premium surfaces use the `201,176,55` rgba family for borders and glows.

## The premium vocabulary (compose from these)

Every BCS component is built from this kit. Reach for these before inventing anything.

- **Layered surface** — gradient base + inner highlight + drop shadow. The default panel.
- **Gold-gradient wordmark** — `linear-gradient(135deg, gold, secondary-gold)` clipped to text. For tickers, headline `<em>`, section titles.
- **Top hairline accent** — a 2px gold gradient line across the top edge of a panel (`transparent → gold → transparent`).
- **Accent / verdict spine** — a 3px vertical gradient bar on the left edge, colored to mean something (win/loss, category).
- **Inset data tile** — a small rounded cell, faint gold or white fill, label over value. The unit of any data grid.
- **Icon / monogram tile** — a 40px rounded square with a glow fill holding an icon or initials.
- **Pill** — outline or filled rounded chip for badges, filters, directions.
- **Glow CTA** — gold-gradient fill, dark text, gold drop shadow that lifts on hover.
- **Scanline / dot texture** — a fixed, very low-opacity repeating pattern behind the field for richness.
- **Scroll reveal** — fade-up on enter, `.sp-reveal` → `.sp-visible`.

These already exist in `assets/css/signal-style.css` (`.sp-signal-card`, `.sp-data-cell`, `.sp-cta-btn`, `.sp-phone`, the marquee) and `global.css`. **Read the closest existing component first and reuse its classes when the new thing is a variant.**

## The premium test (this is the whole skill)

Before shipping any component, check it against the line that separates generic from BCS. The track-record card redesign is the worked example:

| Generic (reject) | Premium (ship) |
|------------------|----------------|
| Flat single-color fill | Layered gradient + inner highlight + shadow |
| 1px grey border all around | Gold hairline + a meaningful accent edge |
| Plain bold ticker text | Gold-gradient wordmark |
| Numbers same size as labels | Hero number, glow, tabular, labels demoted |
| Generic "label: value" rows | Inset data tiles with their own surface |
| Nothing tells you the outcome at a glance | A verdict spine + badge keyed to win/loss |
| Looks like every dashboard | One signature detail that is unmistakably ours |

If a component would look at home in a default Bootstrap admin theme, it is not done.

## The signature-detail rule

Every component gets **exactly one** detail that no generic version would have — and only one. Examples that shipped:
- Track-record card: the **win/loss verdict spine + badge**.
- Signal pages: the **Telegram phone mockup** with a live-looking signal card.
- Hero numbers: the **giant gold-gradient value** with a soft text-shadow.

Pick the one detail that serves the component's job (a proof card proves → show the verdict). Do not stack three flourishes; that is back to noise.

## Mobile-first and responsive

Judge every design at **375px first**, then scale up. Most BCS clutter and sizing failures are mobile failures.

- **Dense tables become stacked cards on mobile**, never a horizontal squeeze. Visually hide `<thead>`, move column names onto each cell via `data-label` + `::before`, reflow the row into a card with CSS grid and `order`. (See the track-record card block for the reference implementation.)
- **`overflow-x: clip`, never `overflow: hidden`** — hidden breaks `position: sticky` (CLAUDE.md rule 8).
- Touch targets ≥ 40px. Let pill rows scroll horizontally rather than wrap into chaos.
- Lead with the answer. On a phone the hero number/verdict must be reachable without scrolling past a wall of secondary stats.

## Copy & trust rules (these constrain design)

- Numbers beat adjectives. Short declarative sentences. **No em dashes** (—) anywhere, including code comments — use a comma, period, or semicolon.
- No fabricated proof, fake testimonials, or guaranteed-return language (CLAUDE.md rules 2, 10).
- On proof surfaces (track-record, homepage stats), **never add a control that lets the visitor invent the outcome.** Modeled figures must be clearly fenced and labeled "Modeled". Measured leads, modeled supports.
- Never call the channels "bots" — always the **Algo**.

## The process (run in this order)

1. **Anchor.** One sentence: "This component exists so a visitor can ____." Everything serves that.
2. **Reuse.** Open the nearest existing component and reuse its classes/structure if the new thing is a variant. Do not spin up a parallel style.
3. **Compose.** Build from the vocabulary above — layered surface, then hierarchy (hero vs supporting), then tiles/pills for data.
4. **One signature detail.** Add the single flourish that serves the anchor.
5. **Mobile pass.** Verify at 375px and 360px. Reflow tables to cards. Confirm the answer is reachable first.
6. **Token & rule check.** Variables not raw hex, `overflow-x: clip`, no em dashes, no new framework/library, no broken auth/secret placeholders.

## Recipes (copy-paste primitives, real BCS values)

**Layered surface (the default premium panel)**
```css
background:
  radial-gradient(130% 80% at 100% 0%, rgba(201,176,55,0.07), transparent 55%),
  linear-gradient(158deg, rgba(21,25,38,0.92) 0%, rgba(10,13,20,0.95) 72%);
border: 1px solid rgba(201,176,55,0.16);
border-radius: 16px;
box-shadow: 0 12px 30px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.045);
```

**Gold-gradient wordmark**
```css
background: linear-gradient(135deg, var(--primary-gold) 18%, var(--secondary-gold) 82%);
-webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
```

**Top hairline accent**
```css
.panel::before {
  content:''; position:absolute; top:0; left:0; right:0; height:2px;
  background: linear-gradient(90deg, transparent, var(--primary-gold), var(--secondary-gold), var(--primary-gold), transparent);
}
```

**Accent / verdict spine + badge** (state class on the element: `.win` / `.loss`)
```css
.card::before { content:''; position:absolute; left:0; top:0; bottom:0; width:3px;
  background: linear-gradient(180deg, rgba(201,176,55,0.7), rgba(201,176,55,0.12)); }
.card.win::before  { background: linear-gradient(180deg, #7adf85, rgba(122,223,133,0.12)); }
.card.loss::before { background: linear-gradient(180deg, #ff8a8a, rgba(255,138,138,0.12)); }
.card.win::after   { content:'Win'; position:absolute; top:.95rem; right:1.1rem;
  font-size:.52rem; font-weight:800; letter-spacing:.16em; text-transform:uppercase;
  padding:.22rem .55rem; border-radius:999px;
  color:#7adf85; background:rgba(122,223,133,.1); border:1px solid rgba(122,223,133,.3); }
```

**Inset data tile**
```css
.tile { padding:.6rem .7rem; border-radius:11px;
  background:rgba(255,255,255,.025); border:1px solid rgba(255,255,255,.05); }
.tile.gold { background:rgba(201,176,55,.05); border-color:rgba(201,176,55,.16); } /* for modeled/fenced data */
.tile label { display:block; font-size:.5rem; font-weight:800; letter-spacing:.16em;
  text-transform:uppercase; color:rgba(201,176,55,.55); margin-bottom:.3rem; }
.tile strong { font-size:1rem; font-weight:800; font-variant-numeric:tabular-nums; }
```

**Glow CTA button**
```css
background: linear-gradient(135deg, var(--primary-gold), var(--secondary-gold));
color: var(--darker-bg); border-radius:999px; padding:.85rem 1.85rem; font-weight:700;
box-shadow: 0 10px 26px rgba(201,176,55,0.32);
transition: transform .25s, box-shadow .25s;
/* :hover → translateY(-2px); box-shadow: 0 14px 34px rgba(201,176,55,0.45); */
```

**Table → card reflow (mobile)**
```css
@media (max-width:640px){
  table thead { position:absolute; width:1px; height:1px; margin:-1px;
    overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }      /* visually hide header */
  table, tbody, tr, td { display:block; width:100%; }
  tr { display:grid; grid-template-columns:1fr 1fr; gap:.7rem; }    /* card */
  td[data-label]::before { content:attr(data-label); display:block; } /* label from data */
  /* use `order` + `grid-column:1/-1` to promote the hero cell and pair the rest */
}
```
Add the matching `data-label="…"` to each `<td>` in the JS that renders rows.

**Scroll reveal** (JS toggles `.sp-visible` via IntersectionObserver; gate on reduced motion)
```css
.reveal { opacity:0; transform:translateY(18px); transition:opacity .6s ease, transform .6s ease; }
.reveal.visible { opacity:1; transform:none; }
```

## Hard rules (never break)

1. Design tokens / the `201,176,55` rgba family — never random new hex.
2. No new CSS framework or JS library (CLAUDE.md rule 5).
3. `overflow-x: clip`, never `overflow: hidden`.
4. No em dashes, anywhere, including comments.
5. Never hardcode nav or footer — they are JS components.
6. Never weaken an auth guard or replace a `%%PLACEHOLDER%%` secret while restyling.
7. On proof surfaces: measured leads, modeled is fenced and labeled, visitor can never fabricate the result.
8. One signature detail per component. Restraint is the brand.

## Anti-patterns (reject on sight)

- Flat fills, pure-grey borders, default shadows.
- Gold on every element; multiple competing glows.
- Labels and values at the same weight/size (no hierarchy).
- A squeezed multi-column table on a phone.
- A generic component that could belong to any SaaS dashboard.
- Decorative motion with no off-switch for reduced-motion users.

## Definition of done

The component uses a layered surface, a clear hero/supporting hierarchy, design tokens only, exactly one signature detail, reads cleanly at 375px, breaks no hard rule, and would be recognizably Blue Chip Signals with the logo cropped out.
