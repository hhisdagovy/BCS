# Perf Fix — Footer Ornament Byte Weight (2026-08-04)

**Ticket origin:** `/distill-lessons` 2026-08-04, think-bank node
`repeated-observation-needs-a-ticket-or-silence`. The daily perf cycle logged the same
observation on 8 consecutive sections (2026-07-27 → 2026-08-04) without ever producing an
action. This report closes it.

**Status:** FIXED. Not deferred, not accepted.

---

## The observation, restated

Total page bytes on the public pages grew from ~141.7KB to ~526.1KB. Commit `8b992d2`
(dark-luxury florals) introduced `assets/images/ornaments/wrapped-flower-2-h.webp` and wired
it into `footer-component.js`, so it now loads on every public page. Every perf cycle passed
its targets (perf 98–99, LCP < 900ms, TBT 0ms), so no cycle ever triggered a fix.

The asset was **370.6KB — 70% of the page weight of a signal page.**

## Diagnosis

The ornament is fine engraved botanical line art, 1400×427 RGBA. Its weight is almost
entirely the **alpha channel**, which libwebp stores losslessly by default. Measured
breakdown:

| | |
|---|---|
| Fully transparent pixels | 59.3% |
| Partial-alpha pixels (the engraving's anti-aliased strokes) | 35.5% |
| RGB plane re-encoded alone, q85 | 153KB |
| Whole asset as shipped | 370.6KB |

Two facts made a large reduction safe:

1. **It renders at `opacity: 0.21`** (`.ff-floral img` / `.bcs-top-floral img` in `global.css`;
   0.16 on phone footers). Any encode error is scaled down ~5× before a viewer sees it.
2. **Its layout width is capped at `min(1400px, 160%)`**, so it never renders above 1400 CSS px
   and already accepts sub-1× density on retina.

So the encode was chosen by measuring error **as actually painted** (composited over
`--dark-bg` at 0.21 opacity, with a downscaled candidate scaled back up so it is charged for
the browser's upscaling blur), not at full opacity.

Alternatives measured and rejected:

- **Lossless-alpha re-encode at higher quality** — floor is ~230KB at 1400px. Real but small.
- **Alpha posterization (64/32/16 levels)** — no gain; lossy alpha already does the equivalent.
- **Flat-colour + remapped alpha** — the artwork has a genuine luminance ramp tied to alpha
  (low-alpha strokes are lighter gold). Flattening it only composites correctly over one exact
  background. Too fragile.
- **AVIF** — better, but only ~248KB vs WebP's 348KB at matched error, and it would require a
  `<picture>` fallback in 25 HTML files plus `footer-component.js`. Not worth the churn.

## The fix

Re-encoded from the PNG master (not the shipped WebP, avoiding generation loss) at
**1200×366, quality 80, alpha quality 70** — lossy alpha is the whole win.

Added `scripts/encode-ornament.py` so the asset is reproducible and the rationale is
executable rather than folklore. `--check` reports any shipped ornament against its master.

**Same filename, so all 25 call sites benefit with zero markup change.** The aspect ratio is
bit-exact (1400×427 and 1200×366 both = 512400 cross-product), so the declared `width`/`height`
attributes remain valid CLS hints and no HTML was touched.

| | before | after |
|---|---|---|
| `wrapped-flower-2-h.webp` | 370.6KB | **189.5KB (−48%)** |
| Rendered RMS vs PNG master, at 0.21 opacity | 0.425 / 255 | 0.760 / 255 |

Both error figures are far below any perceptible threshold. Visual check at 3.5× brightness
and 2× zoom showed no distinguishable difference in the engraving.

## Measured effect (local harness, Lighthouse desktop, median of 3 both sides)

Page: `/pages/signals/spy-signal.html`

| metric | before | after | delta |
|---|---|---|---|
| Performance score | 96 | 96 | 0 |
| FCP | 811ms | 816ms | +5ms |
| LCP | 1285ms | 1315ms | +30ms |
| TBT | 0ms | 0ms | 0 |
| CLS | 0.0002 | 0.0002 | 0 |
| **Total bytes** | **694.7KB** | **522.3KB** | **−172.4KB** |

**Reported honestly: this is a byte-weight win, not a speed win.** LCP and FCP are flat —
the +30ms is inside the before-run spread (1272 / 1285 / 1362ms). A repeat under simulated
5Mbps / 80ms RTT throttling also showed LCP flat (2415ms → 2437ms). On an unthrottled local
server 370KB downloads effectively instantly, so bytes were never the binding constraint on
these metrics. That is consistent with the original finding, which was explicitly
non-LCP-affecting. The win is 172KB less transferred per uncached visitor on every public
page — which matters on metered mobile, not on a Lighthouse desktop run.

Local totals are higher than the prod numbers in `perf-2026-08-04.md` (694.7KB vs 526.5KB)
because the local server serves uncompressed and injects config; the before/after comparison
is same-harness and therefore valid.

## Correction to the standing record

The perf cycle recorded this ornament as a **"below-fold / non-LCP element"**
(see `baselines.pricing.note`). On the signal pages that is wrong: the same image is *also*
placed at the top of the hero via `.bcs-top-floral`, and Lighthouse identifies it as the
**LCP element** on `/pages/signals/spy-signal`.

This matters, because the obvious-looking half of this ticket — "lazy-load the footer
ornament" — would have been a regression. The footer copy is already `loading="lazy"`. The
top copy is the LCP element, and adding `loading="lazy"` to it would have delayed LCP. It was
left eager deliberately. Re-encoding was the only lever that helps without that trade-off.

## Not done (deliberately out of scope)

The other ornaments (`lily.webp` 334KB, `orchid.webp` 449KB, `chrysanthemum.webp` 425KB,
`magnolia.webp` 382KB, `anemone.webp` 355KB, `wrapped-flower-3-h.webp` 213KB) have the same
lossless-alpha problem, but they load only on `index.html`, below the fold and lazily.
`scripts/encode-ornament.py` now makes that a one-command follow-up if a future `home` cycle
flags it.
