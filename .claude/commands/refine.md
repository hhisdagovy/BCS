# /refine — First-principles teardown of a feature or section

Strip an existing feature down to the one job it has to do, delete everything that is not earning its place, then simplify what survives. This is the "build rockets" mindset: the most common design mistake is polishing or optimizing a part that should not exist at all.

Use this when something works but feels bloated, confusing, or junky, and you want a sharp plan to make it more usable and more refined before writing any code.

## When to use /refine vs /quick vs /ship

- **/refine** — "This section is cluttered or hard to understand, what should it become?" Produces a critique and a prioritized plan. It does not rebuild on its own.
- **/quick** — you already know the small change to make.
- **/ship** — you already know the feature to build from scratch.

/refine is the step *before* /quick or /ship, for when the right move is not obvious yet.

## Usage

```
/refine the Risk Simulator on index.html
/refine the pricing page tiers
/refine the trade-planner inputs
/refine the navigation bar
```

## The algorithm (run it in this order, never skip ahead)

This is Musk's five-step design process, adapted for BCS pages. The order is the whole point: deleting before simplifying is what separates this from a normal polish pass.

1. **Question every requirement.** For each control, card, number, and line of copy, ask "what is this for, and who decided it had to be here?" A requirement with no name attached is a guess. The cleverest engineering is wasted on a part that should not exist.

2. **Delete the part.** Remove anything that does not directly serve the section's one job. If you do not later add back roughly 10% of what you cut, you did not cut enough. Be most suspicious of:
   - controls only the team understands (expert knobs exposed to visitors)
   - inputs that let a visitor fabricate the result (this kills trust on a proof page)
   - metrics that are inside-baseball rather than decision-relevant
   - two things on screen competing to be "the answer"

3. **Simplify what survives.** Only now. Collapse many controls into one meaningful choice. Lead with the answer, not the inputs. State the result in one plain-English sentence before any chart or tile.

4. **Accelerate the loop.** Make it react instantly (debounced recompute), make the default state already show the answer, and kill loading dead-ends.

5. **Automate and wire last.** Shared data fetch, shared engine, no duplicate math living in the page.

## The one question that anchors everything

Before any of the above, write one sentence: **"A visitor uses this to learn ____."** Everything that does not serve that sentence is mass. For the Risk Simulator the sentence was "what my account would have done following these signals," so account size became the hero input and ending equity the hero number, and the 12 outcome inputs, three expert sliders, and three inside-baseball tiles were all junk.

## The order to think in (run before the tiers, every time)

Reason in this fixed order. It keeps deletion in service of comprehension, not novelty.

1. **Usability and ease of understanding first.** What is the one thing a visitor must grasp here, and what is currently making that harder? Judge the section at a phone width (375px) before you judge it on desktop — clutter and bad sizing hurt most on mobile, and a section that reads well on a narrow screen almost always reads well on a wide one. The complaint "there is a lot of information" is a comprehension problem, not a styling one: fix the hierarchy and the order things are read in, not just the spacing.
2. **Then fit — how this sits with what we already have.** Before inventing anything, check what the page and the site already do. Reuse the existing design tokens, components, and layout patterns (cards, pills, stat grids) rather than spinning up a parallel style. The best version of a section usually already has its building blocks elsewhere on the site.
3. **Then adjustments — what makes it better.** Only after the first two, list the concrete changes, smallest-risk and highest-impact first. A responsive reflow that reuses existing markup beats a from-scratch rebuild.

## The overlap test — for navigation and multi-page information architecture

/refine is not only for a single on-page section. It applies to the nav and to any set of pages or links that seem to do overlapping jobs. The anchor sentence still holds, just retargeted: **"A visitor uses the nav to find ____."** When two items look redundant, do not eyeball it and do not trust the gut claim that one "covers" the other. Run the test:

1. **Name the use case behind each item.** What is the visitor trying to do when they reach for this one? An item with no distinct use case is mass.
2. **Measure the overlap honestly.** In how many real situations would a visitor be served equally well by either item? If the use cases barely overlap, both stay — they only look similar.
3. **Test the superset claim against the actual files, not your assumption.** If item A seems able to absorb item B, open both and count what each actually contains. A is a true superset of B only if a B-seeker is fully served by A. A claim that is true for one slice is often false overall. (Worked example: the Due Diligence page feels like it could absorb the FAQ, and "DD covers FAQ but FAQ can't cover DD" sounds airtight. Open the files: `faq.html` carries ~20 operational questions while the DD page embeds only 6 trust-oriented ones. DD is a superset of the *trust* questions, not of the whole FAQ. Folding FAQ into DD would silently drop ~14 answers. The superset was real for one slice and false overall.)
4. **If A genuinely contains B:** the superset becomes the hub and survives; the subset is folded into it or kept only as a low-friction entry point that links in. The subset never stays as a competing top-level peer.
5. **Separate "subset of content" from "different intent."** Two items can overlap in wording yet serve different intents (evaluate-us vs operate-the-product). Different intent means keep both — the fix is grouping, not deletion.
6. **Weigh label recognizability against coverage.** Coverage is not the only axis. A subset label like "FAQ" earns its place because visitors look for that exact word when they have a quick question. Re-homing it (into a dropdown or a renamed hub) usually beats deleting it.
7. **The finish line:** every nav item maps to one distinct intent, and no two items make the visitor guess which one answers their question. Fewer top-level items, each unambiguous, is the win — not the largest possible deletion. Often the real defect is not a redundant item but a scattered one: a single job split across a top-level link and a buried dropdown. Group it into one hub.

When refining the nav specifically: edit `assets/js/nav-component.js` only (it renders the nav on every page), keep the desktop dropdown and the mobile sub-panel in sync, verify the matching CSS classes before renaming anything, and never remove an auth-gated link or the login/logout control while restructuring.

## BCS-specific lenses

- **Trust is the product.** On track-record and proof surfaces, never ship a control that lets the visitor invent the outcome. Lock modeled assumptions to validated defaults.
- **Copy rules still apply.** Numbers beat adjectives, short declarative sentences, no em dashes in site copy, no guarantees about returns (CLAUDE.md).
- **Design tokens only.** No new frameworks, `overflow-x: clip` never `overflow: hidden`.
- **Do not touch the math.** If the section runs on an engine (for example `assets/js/bcs-replay.mjs`), refine the surface only and keep `node scripts/test-replay.mjs` at 54/54.

## Output format

Deliver the teardown in this shape:

1. **The one job** — the single sentence.
2. **Delete** — a bullet list of what to cut, each with a one-line reason it is junk.
3. **Simplify** — what the survivors become.
4. **Tiered plan** — Tier 1 (deletion and clarity, low risk), Tier 2 (layout and chart), Tier 3 (polish). Most impact and least risk first.
5. **Recommendation and one question** — recommend the first tier and ask whether to build it or mock it first. Do not start the large rebuild until the user picks a direction.

## Rules

- Critique first, build second. The default deliverable of /refine is the plan, not a diff.
- Delete before you simplify. Never polish a part you have not first tried to remove.
- One concrete, explicitly-requested change can be made immediately (for example "also remove the header"). The broader rebuild waits for a go-ahead.
- Never break an auth guard, a secret placeholder, or the engine test suite while refining a surface.
