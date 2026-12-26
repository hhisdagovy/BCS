# CRM redesign plan

**Planning only · 26 December 2026**

A rep returning to a lead should be able to identify the person, review the last contact and choose the next action in under a minute. The redesign should make that easier while keeping every existing staff workflow intact.

## What changes visually

Use the [BCS design principles](design-principles.md) and the [member dashboard](../dashboard.html) as the reference. The dashboard already shows how to carry the homepage style into a working application.

- **Remove competing emphasis.** The [overview](../crm/scripts/panels/overview.js) shows the same value under “Active Leads” and “Total Leads”. Keep one “Total Leads” count. Use the space for Recently Updated and Pipeline Snapshot. Keep the existing calculations and other distinct metrics.
- **Make records easy to scan.** Use flat black rows, fine neutral dividers, aligned numbers and compact labels. Reserve gold for primary actions and active or selected items. Replace decorative glows, heavy shadows and repeated gold frames with spacing.
- **Use the website's typography and controls.** Match the dashboard's centered Newsreader headings, system text, tabular figures and glass controls. Limit blur to controls that content scrolls under. Keep tables flat. Match the dashboard's 44 px mobile toolbar targets.
- **Keep important actions in reach.** On phones, lead with the name, status and contact options. Keep the remaining fields accessible. On desktop, preserve column choices and the number of visible records. Keep form actions reachable with the keyboard open.

## Work in order

Finish each row and record its evidence before moving to the next. Review the design at the end of Phase 2. Implementation begins only after the preview is accepted.

| Phase | Work | Ready to move on when |
| --- | --- | --- |
| 1. Baseline | Confirm which source publishes the CRM. Map the 10 workspace views, staff sign-in, menus, drawers, dialogs and role differences. Capture the current screens with private data removed. | The preview matches the current CRM. Each workflow has a before screenshot and a repeatable test. |
| 2. Design preview | Show the same filtered lead list, open record and return to the list at 402 px and desktop width. Use private test records and the existing controls. Compare both versions beside the member dashboard. | The owner can judge the navigation, row density, typography, contact actions and phone layout together. Agree on one direction before applying it elsewhere. |
| 3. Shared controls and Dashboard | Style staff sign-in, desktop and phone navigation, search, fields, buttons, notices, overlays and loading states. Apply those styles to the CRM overview first. | Sign-in states and role menus match the baseline. Dashboard stays inside CRM. BCS Signals remains a separate exit. The lead count appears once. |
| 4. Lists | Style Leads, Assigned Leads and Members together. They share [one renderer](../crm/scripts/panels/clients.js). Group search, filters, saved views, column choices, pagination and bulk actions. | The same filters and sort produce the same rows and counts. Check server paging, local time-zone filtering, selection and assignment. Phone and email controls stay independent of opening a record. |
| 5. Records | Apply the preview to lead and member detail, creation and editing. Group owner, status and disposition with contact actions. Bring notes, history and upcoming follow-ups forward. | Previous, next and back preserve the same list context. Test save, cancel and validation. Read-only fields stay read-only. |
| 6. Calendar | Restyle week and month views, the selected day's events and the event drawer. Prioritize the time and linked contact. | Dates, time zones, overlapping events, visibility filters and status actions match the baseline. |
| 7. Email | Work through mailbox selection, conversation list, thread, then compose and reply, including the lead drawer. | Drafts, recipients, sender, signatures and refresh behavior match. Simulate sends and failures without delivering email. |
| 8. Admin and imports | Finish team management, tags, dispositions and activity. Then cover CSV mapping, duplicate decisions, preview, summary and history inside Admin. | Every role sees the same controls as before. Test import previews, exports and destructive confirmations with fixtures only. |
| 9. Settings | Apply the same forms to account, calling, personal and support mailboxes, signatures and workspace tools. Separate destructive actions visually. | Existing validation, disabled states, confirmations and cancel paths hold. No real settings or mailbox connections change during tests. |
| 10. Final review | Repeat the full journey from search through follow-up and back. Review every view side by side at phone, tablet and desktop widths. | A rep can find the last contact and choose a next action in under a minute. All role and workflow checks pass. Share screenshots, results and rollback steps. Flag any untested path before release. |

## How the backend stays untouched

**Scope.** Start with [CRM styles](../crm/styles.css). Use CRM-scoped rules and only the necessary presentation markup in the existing renderers. Leave shared site styles, authentication, role checks, event handlers, state, caches, service calls, database, functions and deployment configuration unchanged. Preserve IDs, form names, hidden fields, action attributes and startup order. Log any behavior issue separately.

**Evidence for each change.** Check 402 px first, then 768 px and 1440 px. Compare admin, senior, sales and support access against the baseline. Check loading, empty, error, populated and disabled states, keyboard focus, long content, scrolling and console errors. Replay identical test data and compare action targets, request methods, payloads and call counts. Block live writes, calls and sends. Stop on any difference in behavior.

**Release.** Keep one implementation phase in review at a time. Use an isolated branch from current main and a human-reviewed PR for each change. Recheck the completed screens after shared style changes. Leave merging and release to the owner. If a regression appears, pause and revert the affected frontend change through review. No database rollback is part of this plan.

## Source check

On 26 December, [the website entry](../crm/index.html) redirected to [crm.bcs.ad](https://crm.bcs.ad/). The public stylesheet, workspace constants and all eight panel scripts matched BCS revision `ae0d600f` byte for byte. The entry script differed on the sign-in logo line. Confirm the publishing source in Phase 1 before editing. A website PR alone does not establish that the CRM will update.

This review covered source and public frontend files. Signed-in screenshots, workflow tests and the timed staff walkthrough are still ahead.
