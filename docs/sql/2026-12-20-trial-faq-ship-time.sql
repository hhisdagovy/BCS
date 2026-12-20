-- The trial FAQ answer, live copy. December 20th, 2026.
--
-- DO NOT RUN until the trial preview is approved and the trial itself is
-- live. This file lives in docs/sql rather than supabase/migrations on
-- purpose: bcs_faq_items is what visitors actually read on bcs.ad/faq,
-- because the loader in faq.html replaces the page's own copy whenever
-- the table has rows. Running this early would promise a trial on the
-- public site while the pricing page still can't start one, and a
-- migration sitting in the usual folder invites exactly that mistake.
--
-- Ship order:
--   1. Apply 20261220120000_trial_member_path.sql alone, in one
--      transaction, the way its header says.
--   2. Deploy the edge functions, trial-signup and trial-lifecycle
--      included, and prove a signup end to end.
--   3. Merge the frontend, which carries the new faq.html answer, the
--      regenerated faq/index.html mirror, and the loader that reads the
--      table only on bcs.ad and www.bcs.ad. Verify the trial starts
--      from the live pricing page.
--   4. Run this file. Until you do, the live FAQ still says there is no
--      trial, because the table wins over the merged page.
--   5. Read bcs.ad/faq and bcs.ad/faq/ as a visitor. The trial answer
--      should start with "Yes." Add ?faq=static to compare the page's
--      own copy against the rows.
--
-- Plain text on purpose: the loader escapes HTML, so faq.html's links
-- can't travel through the table. The answer still names the pricing
-- page, which is the same trade the December 18th, 2026 reseed made.
-- The JSON-LD in faq.html carries no trial question, so nothing there
-- needs a matching edit. The admin seed default in
-- assets/js/pages/admin-app.js already matches this text, though that
-- seed inserts into an empty table and is never the way to change live
-- copy.

begin;

do $$
declare changed integer;
begin
  update public.bcs_faq_items
     set answer = 'Yes. Seven days with all eleven live Signal Engines on Telegram and the full dashboard, and no card is required, so the trial can''t turn into a charge. When the seven days end, the channels and dashboard close on their own unless you''ve checked out for a founding plan. One trial per person, and it starts on the pricing page. If you''d rather see it with a person first, the free 30-minute demo still books right on this site.'
   where question = 'Is there a free trial?';
  get diagnostics changed = row_count;
  if changed <> 1 then
    raise exception 'expected exactly one trial FAQ row, updated %. Read the table before guessing.', changed;
  end if;
end $$;

commit;

-- Verification. One row, and it should start with "Yes."
select category, sort_order, question, left(answer, 80) as answer_start
from public.bcs_faq_items
where question = 'Is there a free trial?';
