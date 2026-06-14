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
