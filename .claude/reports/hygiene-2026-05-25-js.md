# Code Hygiene Report — JS — 2026-05-25
**Section scanned:** assets/js/ (21 files)
**Files read:** 21
**Scanned at:** 20:30 EDT

---

## Summary
| Priority | Count |
|----------|-------|
| CRITICAL | 1     |
| HIGH     | 1     |
| MEDIUM   | 0     |
| **Total**| **2** |

---

## Issues

### [CRITICAL-001] Hardcoded Finnhub API key committed to source

**File:** `assets/js/tsla-trend.js:3`
**Problem:** A real Finnhub API secret is committed directly in source with no `%%PLACEHOLDER%%` wrapper:
```javascript
const FINNHUB_TOKEN = 'ctrlh6hr01qhlbactc50ctrlh6hr01qhlbactc5g';
```
Used at line 74 in a live API call: `https://finnhub.io/api/v1/quote?symbol=TSLA&token=${FINNHUB_TOKEN}`.

**Impact:** Key is public in the GitHub repository. Any actor can scrape, exhaust the free-tier rate limit, or abuse the account. Finnhub may suspend the key or the account.

**Fix:**
1. Revoke the existing key immediately in the Finnhub dashboard and issue a new one.
2. Replace the hardcoded value with a placeholder token:
   ```javascript
   const FINNHUB_TOKEN = '%%FINNHUB_API%%';
   ```
   Note: `FINNHUB_API` is already defined in `assets/js/config.js` and replaced by GitHub Actions — reuse that existing placeholder rather than creating a new one. Alternatively, import from config.js:
   ```javascript
   import { FINNHUB_API } from './config.js';
   // then use FINNHUB_API instead of FINNHUB_TOKEN
   ```
3. Confirm `%%FINNHUB_API%%` is in the `sed` step in `.github/workflows/deploy.yml` (it should be — it already covers `config.js`). If not, add a sed step for `tsla-trend.js` too.

---

### [HIGH-001] `overflow: hidden` set on `document.body` in guide-nav.js (modal scroll-lock)

**File:** `assets/js/guide-nav.js:200,204`
**Problem:** The modal open/close functions use the forbidden pattern:
```javascript
// line 200
document.body.style.overflow = 'hidden';
// line 204
document.body.style.overflow = '';
```
CLAUDE.md rule: "Never use `overflow: hidden` — always `overflow-x: clip` (hidden breaks position:sticky)". Setting `overflow:hidden` on `<body>` suppresses all scroll, which breaks any `position:sticky` element (e.g. sticky nav) while the guide switcher modal is open.

**Impact:** On guide pages with sticky elements, opening the guide-switcher modal may cause sticky headers to collapse or misbehave until the modal closes.

**Fix:** Replace with the `position: fixed` scroll-lock technique already used in `nav-component.js` (`lockBodyScroll` / `unlockBodyScroll`). Either inline it or extract to a shared utility:
```javascript
function openModal() {
    const scrollY = window.scrollY;
    backdrop.classList.add('open');
    document.body.style.position = 'fixed';
    document.body.style.top = '-' + scrollY + 'px';
    document.body.style.width = '100%';
    document.body.dataset.gnScrollY = scrollY;
}

function closeModal() {
    const savedY = parseInt(document.body.dataset.gnScrollY || '0', 10);
    backdrop.classList.remove('open');
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    delete document.body.dataset.gnScrollY;
    window.scrollTo(0, savedY);
}
```

---

## Investigated, Not Flagged

| Symbol / File | Verdict | Evidence |
|---|---|---|
| `config.js` | Clean — all `%%PLACEHOLDER%%` tokens | All 5 keys confirmed as placeholders |
| `trend-strength.js:3` | Clean — uses `%%POLYGON_API_KEY%%` placeholder | No real key |
| `power-hour-momentum.js:4` | Clean — uses `%%POLYGON_API_KEY%%` placeholder | No real key |
| `bls-data.js` | Clean — imports from config.js | No inline keys |
| `stock-prices.js` | Clean — imports from config.js | No inline keys |
| `market-pulse.js` | Clean — imports TWELVE_DATA_API from config.js | No inline keys |
| `earnings-calendar.js` | Clean — imports FINNHUB_API from config.js | No inline keys |
| `loggedinNav()` in `nav-component.js:227-229` | Dead code but only 3 lines | Below 20-line threshold — not flagged |
| `isAdminUser` in `supabase-member-access.js:39` | Alive — referenced in `signal-history.html:3238` | grep confirmed |
| `supabase-auth-check.js` + `supabase-member-access.js` | Auth guards intact | `requireAuth`, `requireMember`, `requirePlan` all functional |

---

## Next Scan
Tuesday 2026-05-26 → **crm** section (`crm/scripts/app.js` + `crm/styles.css`)
