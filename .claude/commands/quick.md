# /quick — Fast edits without the full pipeline

Use this for small, well-defined changes that don't need research or a spec. The full /ship pipeline is overkill for copy tweaks, CSS adjustments, single-section additions, and minor bug fixes.

## When to use /quick vs /ship

| Use /quick | Use /ship |
|-----------|-----------|
| Fix a typo or copy change | New page |
| Adjust a CSS value or color | New feature touching multiple files |
| Add one paragraph to an existing section | Anything requiring a database migration |
| Fix a broken link | Anything requiring a new JS module |
| Update a price or date | Anything requiring a new backend endpoint |
| Minor layout tweak | Auth flow changes |

**Rule of thumb:** If you can describe the change in one sentence and it touches ≤ 2 files, use /quick.

## Usage

```
/quick Fix the typo "recieve" → "receive" on pricing.html
```
```
/quick Change the CTA button text on index.html from "Get Access" to "Join Now"
```
```
/quick Add a legal disclaimer paragraph to the bottom of the refund section on refund.html
```
```
/quick The signal log table on track-record.html has wrong border color — should be --primary-gold not white
```

## What Happens

1. Claude Code reads CLAUDE.md and the target file(s)
2. Makes the change
3. Runs the validator's quick checklist (secrets, nav, auth guards — the critical checks only)
4. Commits with a descriptive message

No researcher. No spec. No full validation suite. Just read → change → check → commit.

## Quick Checklist (always runs)

Before committing any /quick change, verify:
- [ ] config.js and supabase-browser.js still have only %%PLACEHOLDER%% tokens (if touched)
- [ ] No nav or footer HTML hardcoded
- [ ] Auth guards still present on member pages (if touched)
- [ ] No em dashes or fake social proof introduced in copy changes
- [ ] overflow-x: clip not overflow: hidden (if CSS touched)

## What /quick Will NOT Do

- Create new pages
- Add new JavaScript modules
- Touch the database
- Touch Edge Functions
- Modify nav-component.js or footer-component.js (use /ship for nav changes)
- Make changes to more than 3 files

If the task scope creeps past these limits mid-execution, stop and tell Hamza to use /ship instead.
