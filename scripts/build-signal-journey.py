"""Render the homepage replays offline from closed signals and minute bars."""
import json
import re
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from html import escape
from itertools import groupby
from pathlib import Path
from zoneinfo import ZoneInfo

from journey_screens import screens
from journey_svg import compact_text

ROOT = Path(__file__).resolve().parents[1] / 'assets/animations/signal-journey'
ET = ZoneInfo('America/New_York')
MINUTE = 60000
REASONS = {
    'TP3 Final Target': 'TP3 hit', 'Initial Stop Hit': 'Initial stop',
    'Trailing Stop Hit': 'Trailing stop', 'Thursday Force Close': 'Thursday close',
    'SPY End Of Day Close': 'Session close'
}


def load(name):
    return json.loads((ROOT / name).read_text())


def timestamp(value):
    value = re.sub(r'\.(\d{1,5})(?=[+-])', lambda m: '.' + m[1].ljust(6, '0'), value)
    return datetime.fromisoformat(value).astimezone(ET)


def cents(price):
    if not price or price <= 0:
        raise ValueError('Missing positive price')
    # Strip binary float noise before rounding the simulated limit to cents.
    return int((Decimal(str(round(price, 8))) * 100).quantize(1, rounding=ROUND_HALF_UP))


def recorded_bars(bars, entry, at):
    if at == entry:
        selected = [b for b in bars if b[0] + MINUTE <= entry]
        interval = MINUTE
    else:
        selected = [b for b in bars if entry <= b[0] and b[0] + MINUTE <= at]
        interval = 5 * MINUTE
    if not selected or at - selected[-1][0] > MINUTE * 2:
        raise ValueError('Missing market history at event')
    for _, bucket in groupby(selected, key=lambda b: b[0] // interval):
        group = list(bucket)
        yield [group[0][0], group[-1][0], group[0][1], max(b[2] for b in group),
               min(b[3] for b in group), group[-1][4]]


def build(key, row, snapshot):
    if (row['status'] != 'Closed' or row['contract_type'] not in ('Call', 'Put')
            or not re.fullmatch('[A-Z]{1,5}', row['stock']) or row['strike'] <= 0
            or snapshot.get('record_id', row['id']) != row['id']):
        raise ValueError(key)
    bars = []
    for session in snapshot['sessions']:
        if session['symbol'] != row['stock'] or session['source'] != 'yahoo-1m':
            raise ValueError('Unexpected data source')
        bars.extend(session['bars'])
    if any(a[0] >= b[0] for a, b in zip(bars, bars[1:])):
        raise ValueError('Bars out of sequence')
    expiry = datetime.fromisoformat(row['expiration'])
    start = timestamp(row['timestamp'])
    end = timestamp(row['closed_at'])
    if end.date() > expiry.date() or end <= start:
        raise ValueError('Invalid trade dates')
    strike = f"{row['strike']:.2f}" if row['strike'] % 1 else str(int(row['strike']))
    contract = f"{row['stock']} ${strike} {row['contract_type']}"
    events = [('entry', start, row['signal_title'], row['price'], row['premium'])]
    for tp in ('tp1', 'tp2'):
        if row[tp + '_at']:
            events.append((tp, timestamp(row[tp + '_at']), tp.upper() + ' hit',
                           row[tp + '_price'], row[tp + '_premium']))
    events.append(('exit', end, REASONS[row['exit_reason']], row['exit_price'], row['exit_premium']))
    updates, summary = [], []
    for name, date, title, stock, premium in events:
        ms = int(date.timestamp() * 1000)
        if updates and ms <= updates[-1]['ms']:
            raise ValueError('Alert out of sequence')
        tick = cents(premium)
        price = cents(stock) / 100
        stamp = date.strftime('%b %-d · %-I:%M %p')
        candles = list(recorded_bars(bars, int(start.timestamp() * 1000), ms))
        updates.append(dict(id=name, stamp=stamp, title=title, ms=ms, price=price,
                            premium=premium, day=date.strftime('%B %-d'), expiry=expiry.strftime('%b %-d'),
                            fired=start.strftime('%b %d, %Y  ·  Fired %-I:%M %p ET'),
                            cents=tick, clock=date.strftime('%-I:%M'), candles=candles))
        summary.append(f'<li><time>{stamp} ET</time>{escape(title)} · Stock ${price:.2f} · Premium ${tick/100:.2f}</li>')
    debit, credit = updates[0]['cents'], updates[-1]['cents']
    result = credit - debit
    dates = start.strftime('%b %-d') + (end.strftime('–%-d') if start.date() != end.date() else '')
    record = f"{row['stock']} · {dates}, {end.year}"
    content = screens(row, contract, expiry.strftime('%b %-d, %Y'), start, updates, bars)
    phone = (ROOT / 'device.svg').read_text().replace('<!--SCREENS-->', compact_text(content))
    filename = 'index' if key == 'targets' else key
    page = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BCS · {contract} · Recorded alerts and simulated orders</title>
<link rel="stylesheet" href="journey.css?v=20261212-chain">
</head>
<body data-story="{key}" data-record="{record}">
<div class="journey-stage">{phone}</div>
<section class="static-summary">
<h3>{contract}</h3><p>Expires {expiry.strftime('%b %-d, %Y')}</p>
<p>Recorded alerts · Eastern time</p><ol>{''.join(summary)}</ol>
<h4>Simulated orders · 1 contract</h4>
<p>Buy to open for ${debit}. Sell to close for ${credit}. Position closed.</p>
<p>Simulated {'gain' if result >= 0 else 'loss'} before fees · ${abs(result)}</p>
<p>Assumes fills at rounded alert premiums. No real orders or customer returns.</p>
</section>
<script src="gsap.min.js"></script>
<script src="journey-player.js?v=20261213-motion"></script>
</body></html>
"""
    if re.search(r'\bn/a\b|\b(?:undefined|null|NaN)\b', page, re.I):
        raise ValueError('Incomplete replay ' + key)
    (ROOT / (filename + '.html')).write_text(page)
    print(record, contract, row['exit_reason'], len(updates), 'events')


target = load('crm-tp3.json')
build('targets', target['row'], target)
for case in load('exit-stories.json')['cases']:
    build(case['key'], case['record'], load('candles-' + case['key'] + '.json'))
