# Engine Weather

Engine Weather orders the dashboard's existing Signal Channels by the sum of recorded closed R in the latest 20 NYSE trading sessions. Best results appear first. Equal totals share a rank and use ticker order to keep their placement stable. Channels without usable results remain visible and unranked.

R comes only from `exit_r_multiple` in the canonical engine trade log. The engine records direction-adjusted underlying stock movement divided by the original stop risk. The report never reconstructs R from prices, flips PUT results, or uses simulated options returns. It is an engine performance measure, not a member's fill or return.

## Source and deployment

The Flask process needs read access to canonical CSV logs. Set `BCS_ENGINE_LOG_DIR` to the log directory, which defaults to `/opt/signal-engine/screeners`. Each ticker's file is `<ticker-lowercase>/<ticker-lowercase>_trade_log.csv` below that directory. The report does not write logs or change any trading behavior.

Deploy the Flask change on the host serving `api.bluechipsignals.online`. If it shares the engine host, give the Flask service read access to the canonical logs. If it runs separately, make the files available through a read-only mount or an operationally maintained replica, and point the environment variable at that replica. Until the actual logs are readable, clients see unavailable data instead of an invented ranking. Replication is an operator deployment step; this feature does not create a remote filesystem connection. Production filesystem access has not been verified by this change.

Set `BCS_WEATHER_ENGINES` to a comma-separated list of the agreed live engines. The supported roster is `SPY,TSLA,META,AAPL,NVDA,AMZN`. The default preserves all six currently enabled dashboard channels. To show the requested five, set the variable to those five after the owner identifies the excluded channel. Unknown tickers and an empty roster are rejected.

The aggregate weather endpoint should return `Cache-Control: no-store`. It exposes engine summaries rather than individual trade logs or source paths. Every request reads a fresh snapshot; the dashboard refresh interval is 30 seconds. Newly recorded exits update the next successful fetch. No cron job is needed. A Sunday visit uses the latest Friday's window unless Friday was a full market closure, when it uses the prior trading session. The calendar observes NYSE full holidays, including Good Friday and Juneteenth, plus known extraordinary closures. Half days count. Add future extraordinary closures when announced.

## Member explanation

- Hot means the window's closed R is positive. Cold means it is negative. Flat means it is zero.
- The streak counts the latest consecutive wins, losses, or flat closed trades, independently of the 20-session total.
- Zero R is a valid flat result. Open trades and exits in the future are excluded.
- The window uses exit dates in Eastern Time. On a trading day, today's closed exits count as they arrive.
- Missing R or invalid closed records make the engine incomplete and unranked. No partial total competes with complete results. Coverage reports the number of recorded, missing, and invalid records.
- No closed trades means no data. An absent, unreadable, or incompatible log means unavailable.
- Duplicate trade IDs count once. The last record in the log is authoritative.
- Wrong tickers, invalid directions, and explicitly marked test, shadow, paper, or backtest rows are excluded. Engine names containing TEST or SHADOW are excluded.
- Totals use six decimal places of precision. Equal reported totals share a rank; subprecision differences do not create a hot or cold label.

The report describes recent history. It does not forecast returns or prescribe a position size. Trade count should remain visible so members can recognize a small sample. A valid CSV cannot prove that its history or a remote replica is exhaustive; deployment must supply the complete canonical log for the reporting window.

## Validation

From the repository root, run `python -m unittest discover -s backend/tests -p 'test_engine_weather.py' -v`. Fixtures cover recorded PUT R, zero R, missing and nonfinite R, deduplication, future/open/out-of-window exits, timezone boundaries, trading holidays, ties, streaks, source failures, exclusions, and fresh reads.
