"""Light brokerage UI for the simulated single-contract walkthrough."""
from datetime import date, timedelta
import json

from journey_svg import icon, layer, rect, text

INK, GRAY, LINE = '#0c0d0f', '#68737a', '#e2e6e8'
GREEN, LEAF, LOSS = '#00c805', '#009b06', '#db4b18'
PAPER = '#fff'
CANVAS = rect(0, 45, 310, 622, PAPER)


def label(x, y, value, size=14, color=INK, weight=450, anchor='start', attrs=''):
    return text(x, y, value, size, color, weight, anchor, attrs)


def center(y, value, size=14, color=INK, weight=550):
    return label(155, y, value, size, color, weight, 'middle')


def right(y, value, size=14, color=INK, weight=480, attrs=''):
    return label(282, y, value, size, color, weight, 'end', attrs)


def rule(y):
    return rect(27, y, 256, .8, LINE)


def pill(name, title, x, y, w=254, h=38):
    return (f'<g id="{name}">' + rect(x, y, w, h, GREEN, h/2)
            + label(x+w/2, y+h/2+5, title, 14, PAPER, 660, 'middle') + '</g>')


def glyph(x, y, path, color=INK, width=1.7):
    return (f'<path transform="translate({x} {y})" d="{path}" fill="none" stroke="{color}" '
            f'stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>')


SEARCH = 'M-1 -8a7 7 0 1 1-.01 0M4 4l5 5'
BELL = 'M-8 5h16q-2-2-2-8a6 6 0 0 0-12 0q0 6-2 8M-2 8q2 3 4 0'
BACK = 'M4 -7l-7 7 7 7'
CROSS = 'M-6 -6L6 6M-6 6L6 -6'
INVEST = 'M-8 2l5-5 4 4 7-8M-8 8l5-5 4 4 7-8v9H-8Z'
NAV = (rule(588) + glyph(43, 611, INVEST, INK, 2.4)
       + glyph(99, 611, 'M6-5a8 8 0 1 0 0 10M1-3a3 3 0 1 0 0 6a3 3 0 1 0 0-6', '#989da0', 2.4)
       + glyph(155, 611, SEARCH, '#989da0', 2.4)
       + glyph(211, 611, 'M-8-6H8V6H-8ZM-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0', '#989da0', 2.2)
       + '<path d="M259 619a8 8 0 0 1 16 0ZM267 602a4 4 0 1 0 .1 0" fill="#989da0"/>')


def ranges(y, color):
    items = rect(26, y-14, 28, 20, color, 5)
    for i, name in enumerate(('1D', '1W', '1M', '3M', 'YTD', '1Y', 'ALL')):
        items += label(40+i*36, y, name, 10, color if i else PAPER, 650, 'middle')
    return items + glyph(283, y-4, 'M-5-3H5M-5 3H5M-2-5V-1M2 1V5', color)


def keyboard(digits=False):
    name = 'digits' if digits else 'letters'
    rows = ['123', '456', '789', '.0←'] if digits else ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
    pitch = 87 if digits else 28.5
    body = rect(0, 429, 310, 237, PAPER if digits else '#d4d8df')
    for j, row in enumerate(rows):
        for i, key in enumerate(row):
            x, y = round(155+(i-len(row)/2)*pitch, 2), 438+j*48
            code = 'point' if key == '.' else key
            if not digits:
                body += rect(x+2, y+1, pitch-4, 40, '#9299a3', 5)
            body += rect(x+2, y, pitch-4, 40, PAPER, 5, f'id="{name}-{code}"')
            body += label(x+pitch/2, y+27, key, 23 if digits else 16, GREEN if digits else INK, 550 if digits else 450, 'middle')
    if not digits:
        for x, w, title in [(15, 57, '123'), (76, 143, 'space'), (223, 72, 'Search')]:
            body += rect(x, 582, w, 41, '#1978eb' if x>220 else PAPER, 5)
            body += label(x+w/2, 608, title, 14, PAPER if x>220 else INK, 480, 'middle')
    return layer(name, body)


def stock_views(row, event):
    stock = row['stock']
    name = dict(CRM='Salesforce', AMZN='Amazon', AAPL='Apple', SPY='SPDR S&P 500',
                GOOGL='Alphabet', TSLA='Tesla')[stock]
    price = event['price']
    series = [b[-1] for b in event['candles']] + [price]
    first = event['candles'][0][2]
    low, high = min(series), max(series)
    diff = price - first
    color = GREEN if diff >= 0 else '#ff5100'
    move = ('▲' if diff >= 0 else '▼') + f' ${abs(diff):.2f} ({abs(diff)/first:.2%})'
    points = ' '.join(f'{285*i/(len(series)-1):.1f},{(high-v)*173/max(.01, high-low):.1f}' for i, v in enumerate(series))
    # The watchlist and detail screen share only prices known at the alert.
    plot = (f'<defs><g id="day-line"><path d="M0 174H285" stroke="#abb5bb" stroke-dasharray="1 3"/>'
            f'<polyline points="{points}" stroke="{color}" stroke-width="1.3" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/>'
            f'<circle cx="285" cy="{points.split(",")[-1]}" r="2.5" fill="{color}"/></g></defs>')
    home = ('<g id="investing">' + CANVAS + glyph(241, 66, SEARCH) + glyph(275, 66, BELL)
            + label(27, 111, 'Investing', 24, INK, 480) + label(27, 143, '$••••••', 24, INK, 550)
            + glyph(133, 136, 'M-9 0Q0-11 9 0Q0 11-9 0M-8-7L8 7', GRAY)
            + label(27, 177, f'{stock}  ${price:.2f}', 14, INK, 600) + right(177, 'Watchlist', 12, GRAY)
            + '<use href="#day-line" transform="translate(12 201) scale(1 .84)"/>'
            + ranges(378, color) + rule(403) + label(27, 434, 'Buying power') + right(434, '$••••   ›')
            + rule(456) + label(27, 496, 'Stocks & ETFs', 19, INK, 540)
            + label(27, 539, stock, 15, INK, 600) + label(27, 557, name, 12, GRAY)
            + right(548, f'${price:.2f}', 15) + NAV + '</g>')
    search = layer('search', CANVAS, label(26, 85, 'Search', 25, INK, 550),
                   rect(25, 109, 205, 36, '#eef0f2', 10), glyph(43, 127, SEARCH, GRAY),
                   label(59, 133, '', 16, INK, 480, attrs='id="query"'),
                   rect(59, 116, 2, 21, GREEN, 1, 'id="caret"'), right(132, 'Cancel', 13, LEAF),
                   layer('result', label(27, 191, 'Stocks & ETFs', 17, INK, 580), rule(211),
                         label(27, 244, stock, 16, INK, 600), label(27, 266, name, 14, GRAY),
                         right(253, f'${price:.2f}', 15), rule(286)))
    detail = layer('stock', CANVAS, glyph(32, 68, BACK, GREEN), glyph(243, 66, BELL, GREEN),
                   glyph(275, 66, 'M0-9a9 9 0 1 0 .1 0M-4 0l3 3 5-6', GREEN),
                   label(27, 108, stock, 12, INK, 650), label(27, 139, name, 24, INK, 480),
                   label(27, 171, f'${price:.2f}', 26, INK, 480),
                   label(27, 198, move, 13, color, 600), label(163, 198, 'Since open', 12),
                   '<use href="#day-line" transform="translate(12 226)"/>',
                   ranges(435, color), rule(462), label(27, 502, 'About '+name, 18, INK, 550),
                   glyph(36, 553, INVEST), label(54, 558, 'Individual', 13, INK, 570) + glyph(125, 553, 'M-4-2L0 2L4-2'),
                   pill('trade', 'Trade', 160, 534, 123), NAV,
                   layer('trade-menu', rect(0, 0, 310, 666, '#000', attrs='opacity=".90"'),
                         pill('trade-options', 'Trade options', 146, 378, 137),
                         pill('stock-sell', 'Sell', 146, 430, 137), pill('stock-buy', 'Buy', 146, 482, 137),
                         rect(146, 534, 137, 38, '#101010', 19, 'stroke="#00c805"'), glyph(214, 553, CROSS, GREEN)))
    return plot + home + search + detail + keyboard()


def chain(row, event):
    stock = row['stock']
    expiry = date.fromisoformat(row['expiration'])
    call = row['contract_type'] == 'Call'
    dates = [expiry + timedelta(days=i if stock == 'SPY' else i*7) for i in range(3)]
    # The weekly expiry falls on Thursday in Christmas week.
    dates = [day - timedelta(days=1) if day == date(2026, 12, 25) else day for day in dates]
    header = (CANVAS + glyph(33, 66, CROSS, GREEN) + center(66, stock, 15)
              + center(83, 'Individual account', 11, GRAY, 420))
    tabs = label(25, 117, 'Builder', 12, LEAF, 620)
    for i, day in enumerate(dates):
        tabs += label(110+i*69, 117, day.strftime('%b %-d'), 12, LEAF, 600, 'middle')
    builder = tabs + rect(20, 100, 56, 24, GREEN, 5) + label(26, 117, 'Builder', 12, PAPER, 600)
    builder += (center(177, f"{stock} is at ${event['price']:.2f}", 13, LEAF)
                + center(213, 'Options Strategy', 20) + center(239, 'Builder', 20)
                + label(26, 295, 'Single Leg', 20, INK, 550)
                + label(26, 319, 'Buy or sell calls and puts.', 13))
    for i, title in enumerate(['Long Call', 'Covered Call', 'Long Put', 'Cash-Secured Put']):
        x, y = 24+i%2*135, 346+i//2*130
        gain, loss = [
            ('M80 42L126 4V42Z', 'M0 42V56H63L80 42Z'),
            ('M33 42L64 12H126V42Z', 'M0 42V73L33 42Z'),
            ('M0 42V5L46 42Z', 'M46 42L64 56H126V42Z'),
            ('M41 42L62 24H126V42Z', 'M0 42V76L41 42Z')
        ][i]
        builder += (rect(x, y, 126, 116, PAPER, 6, 'stroke="#d4d9db"')
                    + f'<g transform="translate({x} {y})"><path d="{gain}" fill="#94cd00"/>'
                    + f'<path d="{loss}" fill="#ff8050"/></g>'
                    + rect(x, y+42, 126, .8, INK) + label(x+7, y+91, title, 12, INK, 540)
                    + label(x+7, y+107, 'Bearish' if i==2 else 'Bullish', 11, GRAY))
    expiry_tab = (rect(80, 100, 60, 24, GREEN, 5)
                  + label(110, 117, event['expiry'], 12, PAPER, 630, 'middle'))
    side = 'Call' if call else 'Put'
    rows = ''
    # Surrounding strikes are navigation context. Only the recorded leg has a quote.
    step = 1 if stock=='SPY' else 2.5
    for i in range(5):
        strike = row['strike'] + (2-i)*step
        at = 232 + i*70
        distance = (strike/event['price']-1)*100
        caption = ('At share price' if not distance else
                   f'{abs(distance):.2f}% {"above" if distance>0 else "below"}')
        row_view = (rule(at) + label(27, at+28, f'${strike:.2f} {side}' if strike % 1 else f'${strike:g} {side}', 16, INK, 550)
                    + label(27, at+48, caption, 12, GRAY))
        if i == 2:
            row_view += pill('choose-contract', f"${event['cents']/100:.2f}", 205, at+16, 78)
        else:
            row_view += glyph(265, at+33, 'M-6 0H6M0-6V6', LEAF)
        rows += row_view
    picker = (header + tabs + expiry_tab + rule(140)
              + label(27, 171, 'Buy', 16, INK, 580) + label(91, 171, 'Sell', 15, GRAY)
              + rect(158, 150, 125, 30, '#eef0f2', 7)
              + label(189, 170, 'Call', 14, GRAY, 500, 'middle')
              + label(252, 170, 'Put', 14, GRAY, 500, 'middle')
              + layer('right-selected', rect(160 if call else 222, 152, 59, 26, PAPER, 6),
                      label(189 if call else 252, 170, side, 14, INK, 620, 'middle'))
              + center(212, f"Share price  ${event['price']:.2f}", 13)
              + layer('strikes', rows, rule(582), center(611, 'Simulated chain · Alert premium', 12, GRAY)))
    return layer('chain', header, builder, layer('pick', picker, attrs=f'data-side="{side}"'))


def order(side, contract, expiry, event, entry):
    buy = side == 'open'
    action, flow = ('Buy to Open', 'cost') if buy else ('Sell to Close', 'credit')
    total = event['cents']
    price = f'${total/100:.2f}'
    title = ('Buy ' if buy else 'Sell ') + contract
    header = (center(72, f"{contract.split()[0]}   ${event['price']:.2f}", 12, INK, 500)
              + label(26, 119, title, 18, INK, 480)
              + label(26, 143, f"{event['expiry']}  ·  {action}", 13, GRAY)
              + label(26, 203, 'Contracts') + label(26, 222, '× 100 shares', 12, GRAY)
              + rule(239) + label(26, 270, 'Limit price') + rule(289)
              + label(26, 320, 'Estimated '+flow, 14, INK, 620) + rule(340))
    ticket = layer('ticket-'+side, CANVAS, header, glyph(33, 68, CROSS, GREEN),
                   layer('quantity-'+side, right(211, '1', 17)),
                   rect(284, 194, 1.5, 21, GREEN, 0, f'id="cursor-{side}"'),
                   right(270, '', 17, INK, 520, f'id="limit-{side}" data-price="{price}"'),
                   layer('amount-'+side, right(320, f'${total}.00', 15, INK, 650)),
                   pill('review-'+side, 'Review', 27, 369, 256))
    sheet = (rect(0, -20, 310, 568, PAPER, 19) + label(26, 72, 'Edit', 14, LEAF)
             + header + right(211, '1', 16) + right(270, price, 16)
             + right(320, f'${total}.00', 15, INK, 650)
             + label(26, 409, 'Order summary', 14, INK, 650)
             + label(26, 435, ('Buy' if buy else 'Sell')+' 1 contract at a limit of '+price+'.', 13)
             + label(26, 456, f'Estimated {flow} of ${total} before fees.', 13)
             + label(26, 484, 'Simulated order only.', 12, GRAY)
             + glyph(155, 524, 'M-7 3l7-7 7 7'))
    summary = layer('summary-'+side, rect(0, 0, 310, 666, GREEN),
                    center(593, 'Swipe up to Submit', 15, PAPER, 650),
                    f'<g id="sheet-{side}">{sheet}</g>')
    delta = total-entry
    receipt = (rect(10, 139, 290, 411, PAPER, 17) + label(27, 187, 'Order filled', 22, INK, 550)
               + label(27, 219, contract, 17, INK, 550) + label(27, 242, expiry+' · '+action, 13, GRAY)
               + label(27, 298, 'Contracts') + right(298, '1 × 100', 14) + rule(313)
               + label(27, 343, 'Simulated fill') + right(343, price, 14, INK, 600) + rule(358)
               + label(27, 388, 'Total '+flow) + right(388, f'${total}.00', 15, INK, 650)
               + pill('done-'+side, 'Done', 27, 471, 256))
    if not buy:
        receipt += (label(27, 421, 'Simulated P&L', 14, INK, 600)
                    + right(421, ('+' if delta>=0 else '−')+f'${abs(delta)}', 16, LEAF if delta>=0 else LOSS, 650))
    status = layer('status-'+side, rect(0, 0, 310, 666, GREEN),
                   layer('pending-'+side, center(298, 'Order submitted', 20, PAPER), center(327, contract, 16, PAPER),
                         center(354, action+' · 1 at '+price, 14, PAPER),
                         f'<path id="spin-{side}" d="M155 212a18 18 0 1 1-18 18" stroke="white" stroke-width="3" fill="none"/>'),
                   layer('filled-'+side, receipt, center(451, 'Before fees · Simulated order', 12, GRAY),
                         center(594, 'Position open · 1 contract' if buy else 'Position closed · 0 contracts', 14, PAPER)))
    return ticket + summary + status


def position(row, contract, expiry, events, bars):
    first, last = events[0], events[-1]
    points = [[first['ms'], first['price']]]
    banners = ''
    for event in events[1:]:
        points.extend([b[0]+60000, b[4]] for b in bars
                      if points[-1][0] <= b[0] and b[0]+60000 < event['ms'])
        points.append([event['ms'], event['price']])
        percent = 100 * (event['premium']/first['premium'] - 1)
        banners += layer('banner-'+event['id'], rect(17, 49, 276, 105, '#283342', 21),
                         icon(47, 98), text(77, 77, row['stock']+' | BCS', 14, weight=650),
                         text(276, 77, 'now', 12, '#d4d6de', 450, 'end'),
                         text(77, 99, event['title'], 16, weight=640), text(77, 120, contract, 13),
                         text(77, 140, f"Premium: ${event['cents']/100:.2f}", 13),
                         attrs=f'data-premium="{event["cents"]}" data-percent="{percent:+.1f}"')
    quotes = json.dumps(points, separators=(',', ':'))
    monitor = layer('monitor', rect(0, 0, 310, 666, PAPER),
                    label(43, 36, first['clock'], 13, INK, 600, attrs='id="market-clock"'),
                    glyph(32, 66, BACK, GREEN), glyph(270, 66, BELL, GREEN),
                    label(27, 110, contract, 21, INK, 540), label(27, 134, expiry+' · 1 contract', 13, GRAY),
                    label(27, 184, row['stock']+' share price', 13, INK, 600),
                    label(27, 217, '', 25, INK, 550, attrs='id="quote"'),
                    label(27, 239, '', 12, GRAY, attrs='id="asof"'),
                    '<path d="M12 373H298" stroke="#a9adb0" stroke-dasharray="1 3"/>',
                    f'<path id="history" data-points="{quotes}" fill="none" stroke-width="1.4" stroke-linejoin="round"/>',
                    '<circle id="point" r="3.4"/>', rule(397), label(27, 431, 'Your position', 19, INK, 560),
                    label(27, 460, 'Average cost', 12, GRAY), label(162, 460, 'Alert premium', 12, GRAY),
                    label(27, 483, f"${first['cents']/100:.2f}", 16, INK, 540),
                    label(162, 483, '', 16, INK, 540, attrs='id="mark"'),
                    label(27, 521, 'Alert change', 14), right(521, '', 15, INK, 600, 'id="change"'),
                    rule(538), center(569, 'Simulated position', 13, GRAY), NAV, banners)
    close = (glyph(32, 66, BACK, GREEN) + center(72, 'Individual') + label(27, 127, contract, 20, INK, 540)
             + label(27, 151, expiry, 14, GRAY) + label(27, 204, f"${last['cents']/100:.2f}", 29, INK, 540)
             + label(27, 231, 'Exit alert premium', 13, GRAY) + rule(273)
             + label(27, 315, 'Your position', 19, INK, 550) + label(27, 363, 'Contracts') + right(363, '1')
             + rule(379) + label(27, 409, 'Average cost') + right(409, f"${first['cents']/100:.2f}") + rule(425)
             + label(27, 468, last['title']+' · BCS signal closed', 14, INK, 550)
             + label(27, 493, 'Simulated position still open', 13, GRAY)
             + pill('start-close', 'Sell to Close', 27, 537, 256) + NAV)
    return monitor, close


def brokerage(row, contract, expiry, events, bars):
    monitor, close = position(row, contract, expiry, events, bars)
    parts = []
    for side, event in [('open', events[0]), ('close', events[-1])]:
        content = stock_views(row, event) + chain(row, event) if side == 'open' else close
        parts.append(layer('order-'+side, rect(0, 0, 310, 666, PAPER), content,
                           order(side, contract, expiry, event, events[0]['cents']),
                           layer('swipe-mask-'+side, rect(0, 0, 310, 46, PAPER)),
                           label(43, 36, event['clock'], 13, INK, 600, attrs=f'id="time-{side}"')))
    return (''.join(parts) + keyboard(True) + monitor
            + '<circle id="touch" opacity="0" r="13" fill="#777" fill-opacity=".25" stroke="#888" stroke-opacity=".45"/>')
