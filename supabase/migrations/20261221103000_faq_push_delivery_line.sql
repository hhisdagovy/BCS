-- The FAQ loader replaces faq.html's copy whenever bcs_faq_items has rows,
-- so Canon's push delivery line has to land in the table too, or the live
-- page keeps saying Telegram only. One row, targeted by its question.
-- No timing number: Telegram stays primary, push is the opt-in second.

begin;

update public.bcs_faq_items
set answer = 'Alerts reach you in private Telegram channels, and members can also turn on dashboard push notifications for the engines in their plan. Telegram stays primary, because phones sometimes hold notifications to save battery. The dashboard holds the same signals on record, so nothing depends on catching a notification.'
where question = 'How are the signals delivered?';

commit;
