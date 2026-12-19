-- Move stored bundle rows from the old six to Signum as sold today:
-- SPY, TSLA, META, AAPL, MSFT, AMZN. NVDA sits in shadow, and the call
-- on December 18th, 2026 was MSFT in its slot, not an expansion to all
-- eleven live engines.
--
-- Most of the code no longer needs this file. entitledTickers and
-- member-onboarding both read the bundle from the plan, so a stale row
-- cannot keep granting NVDA in the dashboard or on Telegram. One reader
-- still intersects the plan with the stored row on purpose:
-- trade-desk-mcp refuses to let a narrower grant expand to bundle
-- defaults, which means an old six-ticker row would quietly serve five
-- tickers there until the row itself moves. This file moves the rows.
--
-- Only rows carrying exactly the old six change. A narrower bundle grant
-- stays narrower, a single-channel NVDA row stays NVDA, and orders keep
-- recording what was bought at the time. Safe to re-run.
--
-- Run manually after review, in the SQL editor or through
-- `supabase db push`. Never auto-run (CLAUDE.md rule 7). Run it with the
-- edge function deploy, in either order; the code tolerates both shapes.

-- Section 1, read-only: what is about to change.
select plan, allowed_tickers, count(*) as rows
from public.bcs_entitlements
where allowed_tickers @> array['NVDA']::text[]
group by plan, allowed_tickers
order by plan;

-- Section 2: the swap, exact old six only.
update public.bcs_entitlements
set allowed_tickers = array['SPY','TSLA','META','AAPL','MSFT','AMZN']::text[],
    updated_at = now()
where plan = 'bundle'
  and allowed_tickers @> array['SPY','TSLA','META','AAPL','NVDA','AMZN']::text[]
  and allowed_tickers <@ array['SPY','TSLA','META','AAPL','NVDA','AMZN']::text[];

update public.bcs_channel_access ca
set telegram_channels = array['SPY','TSLA','META','AAPL','MSFT','AMZN']::text[],
    updated_at = now()
from public.bcs_entitlements e
where e.user_id = ca.user_id
  and e.plan = 'bundle'
  and ca.telegram_channels @> array['SPY','TSLA','META','AAPL','NVDA','AMZN']::text[]
  and ca.telegram_channels <@ array['SPY','TSLA','META','AAPL','NVDA','AMZN']::text[];

-- Section 3, read-only: bundle rows should now read MSFT and not NVDA.
-- A bundle row still naming NVDA here is a narrower grant someone made
-- on purpose, and it needs a human call rather than this file.
select plan, allowed_tickers, count(*) as rows
from public.bcs_entitlements
where plan = 'bundle'
group by plan, allowed_tickers;
