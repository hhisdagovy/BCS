# /design — Premium component & layout design for Blue Chip Signals

Design anything new on the BCS platform so it lands **premium, on-brand, and indistinguishable from what is already there**. This skill carries a working model of the site's current design so a pattern built in one area drops cleanly into another. Invoke it whenever you build or restyle a section, card, hero, control, or page.

## The doctrine: premium is execution, not flash

The most common failure, and the one to actively resist, is reaching for **flash** to signal premium: glows, gradient spines, gradient-filled text on data, neon badges, layered radial backgrounds. That is what generic AI produces, and it looks it. Real premium on this site comes from **restraint, spacing, hierarchy, and fitting the environment so well the thing looks like it was always there.** A merged-PR panel on GitHub looks expensive because of execution and cohesion, not because it is flashy. It is barely styled at all.

**Before adding any visual treatment, ask the question:**

> *Does the premium feeling come from spacing, type hierarchy, and matching the component next to it — or from an effect I bolted on? Would this look at home dropped beside the existing UI, or does it announce itself as new and AI-made?*

If the answer is "it needs the glow/gradient/badge to look good," the layout and hierarchy are not done yet. Fix those first. Decoration is the last 5%, used once, only when it carries meaning.

### What separates premium from flashy here

| Flashy (reject) | Premium (ship) |
|-----------------|----------------|
| Gold glow on a resting card | House shadow `0 10px 28px rgba(0,0,0,.3)` + faint inner highlight |
| Gradient-filled text on data/numbers | Plain weight + color; gradient text reserved for hero display type |
| Colored accent spine + badge to label a state | The value's own color carries the state (win green, loss red) |
| Layered radial gradient background | One flat glass tint that matches neighboring panels |
| Three accents competing | One quiet point of interest, often none |
| A new component vocabulary | The exact surface, border, radius, and labels already used nearby |

The track-record cards are the worked example: v1 added a gradient spine, glowing number, gradient ticker, and Win/Loss badge — rejected as generic. v2 reuses the table's own glass surface and house shadow, lets the green/red number be the only outcome signal, and reads as part of the table it replaced. Same job, far more premium, less code.

## When to use /design vs the others

| Use /design | Use something else |
|-------------|--------------------|
| "Build/restyle this so it fits and looks premium" | Small copy/value tweak → **/quick** |
| Net-new visual component or section | Whole feature across many files → **/ship** |
| "Port this pattern to another page" | "This is cluttered, what should it become?" → **/refine** (plan), then /design (build) |

## Usage

```
/design the closed-trade cards on track-record
/design an empty state for the trading journal
/design the member dashboard stat header
/design: port the track-record card style to signal-history
```

---

## The environment map (the site's current design)

This is the actual, observed language of the codebase. **Fit into it; do not invent beside it.** Values are the recurring ones across `global.css`, `signal-style.css`, and the page inline styles. When restyling, match the *nearest existing component's* exact values over these defaults.

### Tokens (defined in `assets/css/global.css`)
```css
--primary-gold:#b3a17d;  --secondary-gold:#E2CFB5;
--dark-bg:#080B0F;       --darker-bg:#050810;
--light-text:#FFFFFF;    --gray-text:#A0A0A0;
--field-bg:rgba(26,31,46,0.7);  --success-green:#2a571f;  --danger-red:#FF3B3B;
```
Gold accents/borders/glows across the site use the warmer **`rgba(201,176,55,a)`** family. Use it for hairlines and tints; use the solid token for fills.

### Surfaces (what a panel is made of)
- **Dark glass panel:** `background: rgba(10,14,22,0.6–0.65)` — the default card/table surface.
- **Faint tint inset:** `rgba(255,255,255,0.025–0.05)` (neutral) or `rgba(201,176,55,0.04–0.08)` (gold-tinted, for fenced/highlighted data).
- **Page field:** `--dark-bg`, usually with a fixed `body::before` radial gold wash + `body::after` scanline (`repeating-linear-gradient` at ~0.025 opacity). Reuse, do not re-create per page.

### Borders & radius
- **Prominent hairline:** `1px solid rgba(201,176,55,0.18–0.28)`.
- **Quiet divider:** `1px solid rgba(255,255,255,0.05–0.08)`.
- **Radius:** cards 12–16px · small chips 6–10px · pills/round buttons 999px · nav 50–60px.

### Shadows (this is where flash sneaks in — be strict)
- **Resting card (default):** `0 10px 28px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.03)`.
- **Elevated panel:** `0 18px 40px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.04)`.
- **Gold glow — RESERVED for CTAs and focus only:** `0 10px 26px rgba(201,176,55,0.32)`; focus ring `0 0 0 3px rgba(201,176,55,0.15)`. Never on a resting card.

### Type & numbers
- Font: system stack site-wide (`-apple-system…`); guide pages use Inter.
- **Micro-label:** uppercase · `0.5–0.62rem` · weight `700–800` · `letter-spacing:0.14–0.18em` · color `rgba(255,255,255,0.38–0.45)`. Gold-tint the label (`rgba(201,176,55,0.6)`) only to fence a special value (e.g. "Modeled").
- **Numbers:** `font-variant-numeric:tabular-nums`, weight `800–900`, tight tracking, sized up as the focal element.
- **Outcome color is meaning:** win `#7adf85`, loss `#ff8a8a`. Let color signal state instead of badges.

### Components already built (reuse, don't rebuild)
- **Pills:** rest `background:rgba(255,255,255,0.035)`, muted text, transparent border; active `rgba(201,176,55,0.16)` bg + `rgba(201,176,55,0.45)` border + gold text. (filters, badges, directions)
- **Buttons:** primary = gold-gradient fill + `--darker-bg` text + reserved gold glow; ghost = transparent + `1.5px` gold border + gold text.
- **Section header:** eyebrow pill (pulse dot + uppercase micro) → `h2` with one `<em>` gradient word → muted subtitle. Used on every marketing section.
- **Data grid:** `.sp-data-cell` / `.sp-contract-row` — label-over-value, faint surface. The unit for any stat group.
- **Gradient text:** `linear-gradient(135deg, var(--primary-gold), var(--secondary-gold))` clipped to text — **reserved for hero display headings and large ticker symbols, never data rows or body.**
- **Nav & footer:** JS components (`nav-component.js`, `footer-component.js`). Never hardcode.

---

## Layout & spacing (where most cards actually fail)

Premium is felt in the layout before any color is applied. Get these right with zero effects:

- **Use the whole width.** A full-width row whose content only fills the left half leaves a dead right column and reads cheap. If a block has two kinds of data (identity + money, label + value), make it a real two-column layout: identity reads down the **left** edge, numbers read down the **right** edge, both edge-aligned. Think bank statement or trade receipt, not a stack of left-aligned lines.
- **Lead the eye to the result.** On a trade/proof card the outcome is the hero. Place it top-right of the headline row, larger and colored, so identity-left / result-right is the first read.
- **Zone with type, not lines.** Three distinct type treatments (headline / data / muted meta) separate zones more cleanly than divider rules. Reach for spacing and hierarchy first.
- **Dividers do not cross grid gaps.** A `border-bottom` on two side-by-side grid cells breaks at the `column-gap` and looks unfinished. If you truly need a full-bleed divider, set `column-gap: 0` and use internal padding, or skip the line and use spacing (the better default).
- **Density is a feature here.** Tight, balanced, information-rich beats tall and sparse. Collapse wasted vertical space; a card that is mostly padding reads unfinished, not luxurious.

## Fit-first process (and porting across areas)

1. **Anchor.** One sentence: "This exists so a visitor can ____." Everything serves it.
2. **Find the neighbor.** Open the closest existing component on the same page (or the page you are porting from). Read its real surface, border, radius, shadow, label, and number styles. That is your spec.
3. **Reuse the shell.** Build the new thing on the neighbor's exact values and classes. If you are reflowing a table to cards, the card should wear the table's own surface and shadow so it reads as the table, restacked.
4. **Hierarchy before decoration.** Get spacing, alignment, and the focal element right with zero effects. View it plain. If it already looks premium plain, you are done.
5. **At most one earned detail.** Add a single accent only if it carries meaning and matches the environment (a gold-tinted label to fence a modeled value; a hairline divider for rhythm). Resist the second.
6. **Mobile pass.** Verify at 375px and 360px. Dense tables → stacked cards (hide `<thead>`, `data-label` + `::before`, grid + `order`). `overflow-x:clip`, never `hidden`.
7. **Token & rule check.** Variables not raw hex, reserved glows kept reserved, no em dashes, no new framework, no broken auth/secret placeholders.

### Porting a pattern from one page to another
When a pattern is refined in one area and you want it elsewhere (e.g. "carry the track-record card to signal-history):
- Lift the **values and structure**, not a screenshot of the vibe. Copy the surface/border/shadow/label rules and the `data-label` reflow approach.
- Re-anchor to the **new page's data**: relabel cells, drop columns that page does not have, keep the same hierarchy (focal value large, meta quiet).
- Keep it CSS-light: prefer reusing shared classes and the documented values over a fresh block. Less new CSS is the sustainable, plug-and-play win.
- Verify the ported component sits flush with that page's existing neighbors, not just that it works in isolation.

---

## Recipes (restrained defaults, real BCS values)

**Default card surface (dissolve a table into cards, or any panel)**
```css
background: rgba(10,14,22,0.6);
border: 1px solid rgba(201,176,55,0.18);
border-radius: 14px;
box-shadow: 0 10px 28px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.03);
```

**Micro-label over value**
```css
.cell::before { content:attr(data-label); display:block;
  font-size:.54rem; font-weight:800; letter-spacing:.16em; text-transform:uppercase;
  color:rgba(255,255,255,.38); margin-bottom:.28rem; }
.cell strong { font-weight:800; font-variant-numeric:tabular-nums; }
.cell.fenced::before { color:rgba(201,176,55,.6); }   /* the one cue for a special value */
```

**Outcome value (color is the signal — no glow, no badge)**
```css
.pnl.win  { color:#7adf85; }
.pnl.loss { color:#ff8a8a; }
.pnl { font-weight:800; font-variant-numeric:tabular-nums; }
```

**Table → card reflow (mobile)**
```css
@media (max-width:640px){
  table thead { position:absolute; width:1px; height:1px; margin:-1px;
    overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
  table, tbody, tr, td { display:block; width:100%; }
  tr { display:grid; grid-template-columns:1fr 1fr; gap:.6rem 1rem; }
  td[data-label]::before { content:attr(data-label); display:block; }
  /* `order` + `grid-column:1/-1` promote the focal cell, pair the rest */
}
```

**Pill (rest / active)** and **CTA button** — reuse `.tr-pill`, `.sp-cta-btn`, `.tr-btn` rather than re-declaring. Gold glow lives on the CTA, nowhere else.

---

## Reserved effects (use rarely, and only as documented)
- **Gold glow / gradient-fill background:** CTAs and focus states only.
- **Gradient-clipped text:** hero display headings and large ticker symbols only.
- **Accent spine / colored badge:** only when a state genuinely needs a non-color signal that color cannot carry, and it matches a sibling that already does this. Default to letting value-color do the work.
- **Motion (pulse, shimmer, reveal):** subtle, slow, and always gated behind `prefers-reduced-motion`.

## Hard rules (never break)
1. Design tokens / the `rgba(201,176,55,a)` family — never random new hex.
2. No new CSS framework or JS library.
3. `overflow-x: clip`, never `overflow: hidden`.
4. No em dashes anywhere, including comments — use a comma, period, or semicolon.
5. Never hardcode nav or footer — they are JS components.
6. Never weaken an auth guard or replace a `%%PLACEHOLDER%%` secret while restyling.
7. Proof surfaces: measured leads, modeled is fenced and labeled, the visitor can never fabricate the result.
8. Reserved effects stay reserved. Restraint is the brand.

## Anti-patterns (the AI-premium tells — reject on sight)
- Gold glow or layered radial gradient on a normal card.
- Gradient text or text-shadow on numbers/data.
- A colored spine + badge to say what a color already says.
- A component that looks new next to its neighbors instead of matching them.
- Decorative motion with no reduced-motion off-switch.
- New CSS where an existing class or documented value would do.

## Definition of done
The component reuses the nearest neighbor's surface and values, has a clear focal element achieved through hierarchy and spacing (not effects), uses tokens only, keeps every reserved effect reserved, reads cleanly at 375px, breaks no hard rule, and would be mistaken for part of the existing page with the logo cropped out.
