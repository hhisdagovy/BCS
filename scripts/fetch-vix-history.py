#!/usr/bin/env python3
"""Pull the CBOE 1-day (VIX1D) and 30-day (VIX) S&P volatility indices and write
a date,vix1d,vix CSV for the SPY premium-calculator validation.

Requires network egress to query1/query2.finance.yahoo.com (Yahoo). In a
Claude-on-the-web session that host must be in the environment's allowlist.

    python3 scripts/fetch-vix-history.py          # default Nov 2025 - Mar 2026
    python3 scripts/fetch-vix-history.py 2025-11-01 2026-03-05
"""
import sys, csv

START = sys.argv[1] if len(sys.argv) > 1 else "2025-11-01"
END = sys.argv[2] if len(sys.argv) > 2 else "2026-03-06"
OUT = "scripts/vix-history.csv"

try:
    import yfinance as yf
except ImportError:
    sys.exit("yfinance not installed: pip install yfinance")

def close_series(ticker):
    df = yf.download(ticker, start=START, end=END, progress=False)
    if df is None or len(df) == 0:
        print(f"  WARN no data for {ticker} (host blocked or symbol unavailable)")
        return {}
    s = df["Close"]
    # yfinance may return a single-column frame; squeeze to a Series.
    if hasattr(s, "columns"):
        s = s.iloc[:, 0]
    return {d.strftime("%Y-%m-%d"): float(v) for d, v in s.items()}

print(f"Fetching VIX1D / VIX  {START} -> {END}")
vix1d = close_series("^VIX1D")
vix = close_series("^VIX")
dates = sorted(set(vix1d) | set(vix))
with open(OUT, "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["date", "vix1d", "vix"])
    for d in dates:
        w.writerow([d, vix1d.get(d, ""), vix.get(d, "")])
print(f"Wrote {OUT}: {len(dates)} dates  (vix1d={len(vix1d)}, vix={len(vix)})")
