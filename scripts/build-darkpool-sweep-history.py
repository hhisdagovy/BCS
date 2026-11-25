#!/usr/bin/env python3
"""Build the dark-pool sweep history file for the member page date picker.

Reads the per-symbol per-day aggregates written by the sweep backfill
(sweep_raw_s*.json in the raw dir) and writes one history JSON with the
last 30 trading days per symbol: date, dark shares, and activity pct vs
the trailing 20-trading-day mean of prior days. The math mirrors
dp_build.py hist30 exactly: activity is null until 10 prior days exist.

The file is served by /api/darkpool/sweep-history and fetched lazily,
only when the history tab opens, so the daily page load stays lean.

Run on the VPS after the sweep metric step:
  python3 build-darkpool-sweep-history.py
Defaults read /home/opc/darkpool and write
/opt/mission-control/data/darkpool_sweep_history.json.
Use --dry-run to print counts without writing.
"""
import argparse
import glob
import json
import os
import sys
import time

DEFAULT_RAW_DIR = "/home/opc/darkpool"
DEFAULT_OUT = "/opt/mission-control/data/darkpool_sweep_history.json"
HISTORY_DAYS = 30
MIN_PRIOR_DAYS = 10
TRAILING_WINDOW = 20

METHOD = (
    "Off-exchange FINRA/TRF prints (x=D) from SIP tape, "
    "sub-penny retail internalization excluded. "
    "Activity = dark shares vs trailing 20-trading-day mean. "
    "Estimate, not true venue attribution."
)


def trailing_avg(vals):
    return sum(vals) / len(vals) if vals else None


def build_history(raw, days=HISTORY_DAYS):
    """raw: {symbol: {date: {dark_shares, ...}}}. Returns {symbol: [day, ...]}."""
    out = {}
    for sym, by_date in raw.items():
        dates = sorted(by_date.keys())
        vals = [by_date[d]["dark_shares"] for d in dates]
        entries = []
        for j in range(max(0, len(dates) - days), len(dates)):
            prior = vals[max(0, j - TRAILING_WINDOW):j]
            avg = trailing_avg(prior) if len(prior) >= MIN_PRIOR_DAYS else None
            activity = (
                round((vals[j] / avg - 1) * 100, 2)
                if avg
                else None
            )
            entries.append(
                {
                    "date": dates[j],
                    "dark_shares": vals[j],
                    "dark_pool_activity_pct": activity,
                }
            )
        if entries:
            out[sym] = entries
    return out


def load_raw(raw_dir):
    raw = {}
    paths = sorted(glob.glob(os.path.join(raw_dir, "sweep_raw_s*.json")))
    if not paths:
        raise SystemExit(f"no sweep_raw_s*.json found in {raw_dir}")
    for p in paths:
        with open(p) as f:
            for sym, days in json.load(f).items():
                raw.setdefault(sym, {}).update(days)
    return raw


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", default=DEFAULT_RAW_DIR)
    parser.add_argument("--out", default=DEFAULT_OUT)
    parser.add_argument("--days", type=int, default=HISTORY_DAYS)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    raw = load_raw(args.raw_dir)
    history = build_history(raw, days=args.days)
    total_days = sum(len(v) for v in history.values())
    all_dates = sorted(
        {e["date"] for v in history.values() for e in v}
    )
    print(
        f"history: {len(history)} symbols, {total_days} symbol-days, "
        f"{all_dates[0] if all_dates else '-'}..{all_dates[-1] if all_dates else '-'}",
        flush=True,
    )
    if args.dry_run:
        return 0
    payload = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "method": METHOD,
        "days": args.days,
        "symbols": history,
    }
    with open(args.out, "w") as f:
        json.dump(payload, f)
    print(f"wrote {args.out}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
