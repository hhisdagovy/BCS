-- The FAQ page's own copy isn't what visitors read. A loader in faq.html
-- replaces it whenever bcs_faq_items has rows, and on December 18th, 2026
-- the table held 12 rows from before Signum existed: NVDA listed as
-- covered, one to two signals per channel per day promised, TD Ameritrade
-- named as a broker, and the whole risk category missing, so the live page
-- never said this isn't financial advice. This reseed makes the table say
-- exactly what faq.html says. Apply it in the same breath as the merge, or
-- the redesign ships with the old answers inside it.
--
-- Answers are plain text here on purpose: the loader escapes HTML, so the
-- page's links can't travel through the table. Each answer still names the
-- page it points at.

begin;

delete from public.bcs_faq_items;

insert into public.bcs_faq_items (category, question, answer, sort_order) values
    ('general', 'What is Blue Chip Signals?', 'A signal service for large-cap options. Each Signal Engine watches one ticker through the trading day and sends an alert when its setup appears. Signum covers SPY, AAPL, TSLA, META, MSFT, and AMZN.', 0),
    ('general', 'How does Blue Chip Signals work?', 'The engines read live market data all session: price action, volume, momentum, and the chart around them. Most scans end in nothing, on purpose. When a setup clears the engine''s own rules, the alert goes out with the entry, the targets, and the stop.', 1),
    ('general', 'How are the signals delivered?', 'On Telegram, in a private channel for each engine in your membership. The dashboard holds the same signals on record, so nothing depends on catching a notification.', 2),
    ('signals', 'How many signals can I expect per day?', 'There''s no quota. An engine only fires when its setup appears, so some days bring several alerts and some bring none. A quiet day is the engine doing its job, not missing it.', 3),
    ('signals', 'What information do the signals include?', 'The ticker, call or put, the strike, the expiration, the premium at the alert, and the plan for the trade: entry, targets, and stop. You shouldn''t have to guess what the alert means.', 4),
    ('signals', 'Which tickers are covered?', 'Signum covers six: SPY, AAPL, TSLA, META, MSFT, and AMZN. Vigil is one Signal Engine of your choosing, so confirm your ticker with us before you buy. Engines that haven''t earned a live place run in shadow and aren''t sold.', 5),
    ('signals', 'Where can I see the results?', 'On the track record. Every closed signal stays there, wins and losses, from the same ledger the dashboard reads. We don''t publish a win rate here because a single number hides more than it shows.', 6),
    ('subscription', 'What plans are available?', 'Vigil is one Signal Engine for $1,995. Signum is the six blue chips with every member tool for $4,995. Oculus, twelve engines, is planned and not for sale yet. The pricing page lays out exactly what''s in each.', 7),
    ('subscription', 'What does lifetime access cover?', 'The first 100 memberships pay once and never renew. One payment covers your membership and every improvement, for the life of the service. After the founding 100, Vigil becomes $2,995 a year and Signum $9,995 a year.', 8),
    ('subscription', 'Is there a free trial?', 'No. There''s a free 30-minute demo instead, where you see the engines, a real alert, and the dashboard, and ask whatever you want before you decide. It books right on this site.', 9),
    ('subscription', 'Can I cancel?', 'Founding memberships don''t renew, so there''s nothing to cancel. If you''re on an annual plan, email support@bcs.ad at least 72 hours before the billing date and the renewal stops. Access runs to the end of the term you paid for.', 10),
    ('subscription', 'What about refunds?', 'Payments are final once access is provisioned, and refund requests get reviewed case by case rather than promised. That''s exactly why the demo exists: see the whole thing first, then decide.', 11),
    ('technical', 'Do I need any trading experience?', 'You need to understand options well enough to place an order and size it, because an option can go to zero. The alerts themselves are written plainly, with the entry and the stop stated, and the demo walks through one end to end.', 12),
    ('technical', 'What do I need to get started?', 'A brokerage account approved for options, Telegram on your phone, and a membership. That''s the whole list.', 13),
    ('technical', 'How quickly do I get access after paying?', 'Once payment clears, your welcome email carries a link to set your password. Sign in to the dashboard, connect Telegram there, and your engines'' channels open to you. PayPal memberships we set up by hand, so keep your receipt.', 14),
    ('duediligence', 'Why does it cost what it costs?', 'You''re paying for engines built and tuned one ticker at a time, live market data through every session, and a record we don''t edit. Whether that''s worth it depends on what you trade and how often. The demo is where you judge it, without pressure either way.', 15),
    ('duediligence', 'What happens if I lose money on these alerts?', 'You will have losing trades. Options can lose their entire premium, and no signal service changes that. We don''t guarantee profitability, every trade is your decision with your capital, and you should only trade money you can afford to lose.', 16),
    ('duediligence', 'Is this financial advice?', 'No. Blue Chip Signals isn''t a registered investment adviser or broker-dealer, and the alerts are educational market ideas, not personalized advice or a recommendation to buy or sell anything. All trading decisions are yours.', 17),
    ('duediligence', 'Does Blue Chip Signals manage funds or execute trades?', 'No. We don''t manage capital, touch your brokerage account, or place trades for you. The alert arrives, and what happens next is entirely yours.', 18);

commit;
