# Design principles

Current taste, one page. Read this before changing anything visual.
Tokens and CSS variables live in the Design System section of
`CLAUDE.md`. Component doctrine and recipes live in
`.claude/commands/design.md`. Where either conflicts with this page
on taste, this page governs. Where this page is silent, they stand.

## The look

- Minimal luxury. Way less on screen. If an element does not help
  the person decide or act, delete it before styling it.
- The member area baseline is the December 19th, 2026 glass
  dashboard. New member surfaces match it, they do not start a new
  language.
- Flat black surfaces, hairline borders, spacing does the
  separating. No hard lines carving the page into boxes, no heavy
  shadows, no decoration doing the work of hierarchy.
- Gold means primary, active, or selected. Nothing else is gold.
  A gold element that is none of those three is a bug.
- Numbers are tabular, aligned, and given room. Numbers talk;
  marketing copy stays minimal around them.
- Headings are centered. Cards and text line up in unison on a
  uniform grid. Alignment is measured in the rendered box, by the
  text itself, never eyeballed from a screenshot.
- Crafted icons, not basic emoji. Transparent backgrounds on badge
  and avatar art, no ring or shadow baked into the front.

## The verdict width

- 402px phone width is the verdict. A surface is not done because
  it looks right on desktop. Check it at 402 first, then desktop,
  and make sure nothing is cut off, overlapping, or scroll-trapped
  at either width.
- Every gesture and every wait answers back in motion tied to real
  activity. If a control can be touched and nothing visibly
  responds, it is not finished. Feedback is honest: a working
  indicator runs only while something is actually working.

## Unslop rules, short form

- Delete extra text. Plain copy, one idea per sentence.
- Badges are exceptions only, not decoration.
- No layout shift. Content lands where it will stay.
- The full row is clickable, not just the text or icon inside it.
- One loading skeleton, matching the final layout it stands in for.
- No colored left borders as decoration or status shorthand.
- Never nest modals. One sheet at a time, with a clear way out.
- No indented text blocks, no noise, no filler sections.

## Proof rules

- Real screenshots only in public slots. No generated filler
  standing in for the product.
- No fake proof ever: no invented reviews, testimonials, numbers,
  people, or vendor names. A labelled estimate with its method
  visible is the only middle ground, and it reads as an estimate.
- Public counters stay aggregate. Never a symbol, direction,
  strike, premium, or per-symbol breakdown on a public page.
- Pricing argues replacement cost with real numbers. What a member
  gives up by not having it comes before feature lists.

## How a change proves itself

- Name the surface, run its verify entry from the build toolkit,
  and cite the result with the 402 screenshot. An unrun check is
  named as unrun, with the reason.
- Build inside the existing homepage and pricing language. Borrow
  a premium element into it; never a complete redesign unasked.
- Taste changes are the owner's call. Propose with the real page
  at 402, not with a description of the page.
