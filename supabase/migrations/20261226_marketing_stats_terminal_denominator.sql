-- Align bcs_signals_marketing_stats denominator with the site.
-- Rates/PF now count terminal exits only, the same set as track-record
-- win rate, edge scope and per-ticker cards. Previously any exit_reason
-- counted, so headline PF and per-ticker PF disagreed by construction.
-- Deploy manually in the Supabase SQL editor after review. Never auto-run.
-- NOTE: bcs_signals has no lane/mode column, so this RPC still cannot
-- exclude a shadow/variant row if one is ever written there; the public
-- client filters explicit markers and pre-flip paper entries.

create or replace function public.bcs_signals_marketing_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
    v_total_alerts   int := 0;
    v_resolved       int := 0;
    v_winners        int := 0;
    v_losers         int := 0;
    v_tp1_hits       int := 0;
    v_sum_win        numeric := 0;   -- sum of positive P/L %
    v_sum_loss       numeric := 0;   -- sum of |negative P/L %|
    v_total_pnl      numeric := 0;
    v_best_win       numeric := null;
    v_best_streak    int := 0;
    v_current_streak int := 0;
    r                record;
    v_pnl            numeric;
    v_is_call        boolean;
    v_exit_price     numeric;
begin
    -- Total alerts (open + closed). Anon users can't count opens directly
    -- under the closed-only RLS policy, so we expose the headline here.
    select count(*) into v_total_alerts from public.bcs_signals;

    -- Walk resolved signals in chronological order so the streak detection works.
    for r in
        select id,
               contract_type,
               price,
               exit_price,
               tp1_price,
               tp2_price,
               tp1_at,
               tp2_at,
               exit_reason
        from public.bcs_signals
        where status = 'Closed'
          -- One denominator with the site: terminal exits only (win rate,
          -- PF, edge scope, per-ticker cards). Any-exit_reason rows inflated
          -- resolved and moved PF on non-terminal closes.
          and lower(trim(exit_reason)) in (
              'tp3 final target', 'tp2 hit', 'tp1 hit', 'initial stop hit',
              'next-day continuation failed', 'thursday force close',
              'spy end of day close', 'trailing stop hit')
        order by coalesce(closed_at, tp2_at, tp1_at, timestamp) asc nulls last
    loop
        v_is_call    := lower(coalesce(r.contract_type, 'Call')) = 'call';
        v_exit_price := coalesce(r.exit_price, r.tp2_price, r.tp1_price);

        -- Skip rows where we can't compute a stock-movement P/L, or where the
        -- exit price is implausible as an underlying price (option premium
        -- stored in exit_price by mistake).
        if r.price is null or r.price <= 0 or v_exit_price is null
           or v_exit_price < r.price * 0.5 or v_exit_price > r.price * 2 then
            continue;
        end if;

        v_pnl := case
            when v_is_call then ((v_exit_price - r.price) / r.price) * 100
            else                 ((r.price - v_exit_price) / r.price) * 100
        end;

        v_resolved  := v_resolved + 1;
        v_total_pnl := v_total_pnl + v_pnl;

        -- TP1 hit = a corroborated TP stamp (touch time + touch price) or a
        -- TP exit reason, and never on a failed-setup close verdict.
        if r.exit_reason not in ('Initial Stop Hit', 'Next-Day Continuation Failed')
           and (   (r.tp1_at is not null and r.tp1_price is not null)
                or (r.tp2_at is not null and r.tp2_price is not null)
                or r.exit_reason in ('TP1 hit', 'TP2 hit', 'TP3 Final Target')) then
            v_tp1_hits := v_tp1_hits + 1;
        end if;

        if v_pnl > 0 then
            v_winners        := v_winners + 1;
            v_sum_win        := v_sum_win + v_pnl;
            v_current_streak := v_current_streak + 1;
            if v_current_streak > v_best_streak then
                v_best_streak := v_current_streak;
            end if;
            if v_best_win is null or v_pnl > v_best_win then
                v_best_win := v_pnl;
            end if;
        else
            v_losers         := v_losers + 1;
            v_sum_loss       := v_sum_loss + abs(v_pnl);
            v_current_streak := 0;
        end if;
    end loop;

    return jsonb_build_object(
        'total_alerts',    v_total_alerts,
        'resolved',        v_resolved,
        'winners',         v_winners,
        'losers',          v_losers,
        'tp1_hit_rate',    case when v_resolved > 0 then round((v_tp1_hits::numeric / v_resolved) * 100, 0) else null end,
        'win_rate',        case when v_resolved > 0 then round((v_winners::numeric  / v_resolved) * 100, 0) else null end,
        'best_win',        case when v_best_win is not null then round(v_best_win, 0) else null end,
        'avg_win',         case when v_winners > 0 then round(v_sum_win  / v_winners, 1) else null end,
        'avg_loss',        case when v_losers  > 0 then round(v_sum_loss / v_losers,  1) else null end,
        'profit_factor',   case when v_sum_loss > 0 then round(v_sum_win / v_sum_loss, 2) else null end,
        'win_loss_ratio',  case
            when v_winners > 0 and v_losers > 0
                then round((v_sum_win / v_winners) / (v_sum_loss / v_losers), 1)
            else null
        end,
        'per_signal_edge', case when v_resolved > 0 then round(v_total_pnl / v_resolved, 2) else null end,
        'best_streak',     v_best_streak
    );
end;
$$;

revoke all on function public.bcs_signals_marketing_stats() from public;
grant execute on function public.bcs_signals_marketing_stats() to anon, authenticated;

comment on function public.bcs_signals_marketing_stats() is
  'Aggregate marketing stats for the public homepage and track-record page. Returns edge-focused metrics (profit factor, win/loss ratio, per-signal edge, best streak, etc.) plus headline counts. Only signals with status=Closed AND a terminal exit_reason (same set as the site win-rate denominator) AND computable stock-move P/L count toward the rates. Profit factor is stock-move based, per the site footnote. Rows whose exit price is implausible as an underlying price (option premium stored in exit_price) are excluded from P/L. TP1 hits require a corroborated stamp (touch time + price) or TP exit reason, and never count on a failed-setup close (Initial Stop Hit, Next-Day Continuation Failed).';
