"""Shared, inert SVG views. Coordinates use the 310 x 666 device artboard."""
from html import escape

WHITE, MUTED, GOLD = '#f3f6fa', '#a2afbc', '#e2cfb5'
DARK, PANEL, MINT, RED = '#0c1015', '#161e26', '#85e3c5', '#ff8b86'


def text(x, y, value, size=15, color=WHITE, weight=450, anchor='start', attrs=''):
    return (f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}" '
            f'text-anchor="{anchor}" {attrs}>{escape(str(value))}</text>')


def mid(y, value, size=15, color=WHITE, weight=550):
    return text(155, y, value, size, color, weight, 'middle')


def rect(x, y, w, h, color, radius=0, attrs=''):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{color}" rx="{radius}" {attrs}/>'


def layer(name, *parts, attrs=''):
    return f'\n<g id="{name}" opacity="0" {attrs}>' + ''.join(parts) + '</g>\n'


def icon(x, y):
    return (f'<circle cx="{x}" cy="{y}" r="19" fill="#0b121c"/>'
            f'<image href="crest.webp" x="{x-17}" y="{y-17}" width="34" height="34"/>'
            f'<g transform="translate({x+13} {y+13})"><circle r="9" fill="#229ed9"/>'
            '<path d="M-6 -1L6 -6L3 5L-1 2L-3 4L-2 0L4 -4L-3 0Z" fill="white"/></g>')


def button(name, y, label):
    return (f'<g id="{name}">' + rect(28, y, 254, 45, MINT, 23)
            + mid(y+28, label, 16, DARK, 650) + '</g>')


def fields(y, pairs, height=46):
    return ''.join(rect(30, at, 250, 1, '#29323d') + text(30, at+height*.62, label, 14, MUTED)
                   + text(280, at+height*.62, val, 15, WHITE, 580, 'end')
                   for (label, val), at in zip(pairs, range(y, y+height*len(pairs), height)))


def chart(event):
    bars = event['candles']
    low = min(b[4] for b in bars)
    high = max(b[3] for b in bars)
    pitch = 220 / len(bars)

    def ordinate(v):
        return 311 - 102 * (v-low) / max(.01, high-low)

    paths = []
    for i, (start, end, o, h, l, c) in enumerate(bars):
        x = round(44+(i+.5)*pitch, 2)
        width = min(4, pitch*.33)
        top, bottom = ordinate(max(o, c)), ordinate(min(o, c))
        paths.append(f'<path data-first="{start}" data-last="{end}" data-ohlc="{o},{h},{l},{c}" '
                     f'd="M{x} {ordinate(h):.2f}V{ordinate(l):.2f} M{x-width:.2f} {top:.2f}h{2*width:.2f}V{bottom:.2f}h{-2*width:.2f}Z" '
                     f'class="{"up" if c >= o else "down"}"/>')
    return f'<g id="plot-{event["id"]}">' + ''.join(paths) + '</g>'


def post(stock, contract, expiry, event, entry):
    name, title = event['id'], event['title']
    change = (event['cents'] / entry - 1) * 100
    detail = 'Entry premium' if name == 'entry' else 'Alert premium'
    bubble = (rect(21, 142, 268, 446, '#1b2b3b', 18)
              + text(36, 167, stock+' | BCS', 14, '#78c9ff', 650)
              + rect(33, 179, 244, 165, '#0c151e', 10)
              + text(44, 198, stock+' stock', 12, WHITE, 600)
              + text(265, 198, '1 min' if name == 'entry' else '5 min', 12, MUTED, 450, 'end')
              + ''.join(rect(44, y, 220, .6, '#25303b') for y in [211, 261, 311])
              + chart(event) + text(44, 333, event['stamp']+' ET', 12, MUTED)
              + '<g class="caption">' + text(36, 376, title, 21, WHITE, 680)
              + text(36, 401, contract, 16) + text(36, 422, 'Expires '+expiry, 14, MUTED)
              + fields(437, [('Stock price', f"${event['price']:.2f}"),
                             (detail, f"${event['cents']/100:.2f}")], 37))
    if name != 'entry':
        bubble += text(36, 535, f'Premium change   {change:+.1f}%', 14, MINT if change >= 0 else RED, 580)
    else:
        bubble += text(36, 535, 'Blue Chip Signals', 14, GOLD, 580)
    return (f'<g id="{name}" data-event="{event["ms"]}" opacity="{int(name=="entry")}">'
            + bubble + '</g>' + text(273, 571, event['stamp'].split(' · ')[1], 12, MUTED, 450,
                                    'end', 'class="message-time"') + '</g>')


def keyboard(name, rows):
    body = rect(0, 430, 310, 236, '#292d33')
    for j, row in enumerate(rows):
        pitch = 95 if name == 'digits' else 28.5
        left = 155 - len(row)*pitch/2
        for i, key in enumerate(row):
            x, y = round(left+i*pitch, 2), 439+j*48
            code = 'point' if key == '.' else key
            body += rect(x+2, y+1, pitch-4, 41, '#15171c', 5)
            body += rect(x+2, y, pitch-4, 41, '#494e55', 5, f'id="{name}-{code}"')
            body += text(x+pitch/2, y+27, key, 19 if pitch > 30 else 16, WHITE, 450, 'middle')
    if name == 'letters':
        for x, width, label in [(15, 57, '123'), (76, 143, 'space'), (223, 72, 'Search')]:
            body += rect(x, 583, width, 41, '#474c53' if x<220 else '#1978eb', 5)
            body += text(x+width/2, 609, label, 14, WHITE, 500, 'middle')
    return layer(name, body)


def search(row, contract, expiry, entry):
    stock = row['stock']
    company = dict(CRM='Salesforce', AMZN='Amazon', AAPL='Apple', SPY='SPDR S&P 500',
                   GOOGL='Alphabet', TSLA='Tesla')[stock]
    call = row['contract_type'] == 'Call'
    return (layer('search', text(28, 132, 'Search', 30, WHITE, 680),
                  rect(28, 152, 254, 40, PANEL, 12),
                  '<circle cx="46" cy="170" r="6" stroke="#a2afbc" fill="none" stroke-width="2"/>'
                  '<path d="M50 175l5 5" stroke="#a2afbc" stroke-width="2"/>',
                  text(64, 178, '', 17, WHITE, 500, attrs='id="query"'),
                  rect(65, 161, 2, 22, MINT, 1, 'id="caret"'),
                  layer('result', text(29, 231, 'Options', 16, WHITE, 650),
                        text(29, 278, stock, 19, MINT, 600), text(29, 300, company, 14, MUTED),
                        text(278, 289, '›', 25, MUTED, 500, 'end'), rect(29, 316, 252, 1, PANEL)))
            + layer('pick', rect(0, 89, 310, 577, DARK), text(28, 134, stock+' options', 25, WHITE, 650),
                    rect(28, 159, 254, 40, PANEL, 11), rect(31 if call else 155, 162, 124, 34, '#35414c', 9),
                    text(93, 185, 'Calls', 15, WHITE if call else MUTED, 550, 'middle'),
                    text(217, 185, 'Puts', 15, MUTED if call else WHITE, 550, 'middle'),
                    fields(225, [('Expiration', expiry)]), text(30, 318, 'Selected contract', 14, MUTED),
                    rect(28, 332, 254, 92, PANEL, 16), text(43, 367, contract, 18, WHITE, 630),
                    text(43, 396, f"Alert premium   ${entry/100:.2f}", 14, MUTED),
                    button('choose-contract', 562, 'Buy to open'))
            + keyboard('letters', ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']))


def order(side, contract, expiry, event, entry):
    buy = side == 'open'
    action, flow = ('Buy to Open', 'debit') if buy else ('Sell to Close', 'credit')
    total = event['cents']
    price = f'${total/100:.2f}'
    sheet = rect(0, 88, 310, 578, PANEL, 22) + rect(136, 98, 38, 4, '#657382', 2)
    ticket = layer('ticket-'+side, sheet, mid(137, 'Limit order', 17),
                   text(30, 178, action, 22, WHITE, 650), text(30, 205, contract, 16),
                   fields(224, [('Contracts', '1')], 40), text(30, 290, 'Limit price', 14, MUTED),
                   text(280, 291, '', 18, MINT, 600, 'end', f'id="limit-{side}" data-price="{price}"'),
                   layer('amount-'+side, fields(306, [('Estimated '+flow, f'${total}')], 40)),
                   button('review-'+side, 369, 'Review'))
    summary = layer('summary-'+side, sheet, text(30, 155, 'Review order', 25, WHITE, 660),
                    text(30, 195, contract, 18), text(30, 218, expiry, 14, MUTED),
                    fields(246, [('Action', action), ('Quantity', '1 contract'), ('Limit price', price),
                                 ('Estimated '+flow, f'${total}')], 48),
                    text(30, 469, price+' × 100 shares · Before fees', 13, MUTED),
                    button('submit-'+side, 562, 'Submit order'), mid(630, 'No real order will be sent.', 12, MUTED))
    delta = total - entry
    result = '' if buy else (mid(410, 'Simulated P&L before fees', 14, MUTED)
                             + mid(450, ('+' if delta >= 0 else '−')+f'${abs(delta)}',
                                   32, MINT if delta >= 0 else RED, 650)
                             + mid(501, event['title']+' · '+event['stamp'].split(' · ')[1]+' ET', 14))
    status = layer('status-'+side, rect(0, 88, 310, 578, DARK),
                   '<circle cx="155" cy="171" r="24" fill="none" stroke="#34454c" stroke-width="2"/>',
                   layer('pending-'+side, mid(235, 'Order submitted', 22), mid(262, 'Awaiting simulated fill', 14, MUTED),
                         mid(335, contract, 18), mid(362, action+' · 1 at '+price, 15, MUTED),
                         f'<path id="spin-{side}" d="M155 147a24 24 0 0 1 24 24" fill="none" stroke="{MINT}" stroke-width="3"/>'),
                   layer('filled-'+side, '<path d="M144 171l8 8 15-17" fill="none" stroke="#85e3c5" stroke-width="3"/>',
                         mid(234, 'Position open' if buy else 'Position closed', 25, WHITE, 650),
                         mid(262, contract, 17), mid(285, expiry, 14, MUTED),
                         fields(310, [('Quantity', '1 contract' if buy else '0 contracts'),
                                      ('Simulated '+flow, f'${total}')], 37), result,
                         mid(561, 'Simulated fill at '+price, 15, GOLD),
                         mid(586, 'Assumes execution at the limit.', 13, MUTED)))
    return ticket + summary + status


def monitor(stock, contract, expiry, events, bars):
    first, last = events[0], events[-1]
    points = [[first['ms'], first['price']]]
    for event in events[1:]:
        points.extend([b[0]+60000, b[4]] for b in bars
                      if points[-1][0] <= b[0] and b[0]+60000 < event['ms'])
        points.append([event['ms'], event['price']])
    updates = ''
    for event in events[1:]:
        change = event['cents'] - first['cents']
        updates += layer('banner-'+event['id'], rect(18, 50, 274, 106, '#253344', 21),
                         icon(47, 98), text(77, 77, stock+' | BCS', 14, WHITE, 650),
                         text(276, 77, 'now', 12, MUTED, 450, 'end'),
                         text(77, 99, event['title'], 16, WHITE, 640),
                         text(77, 120, contract, 13, MUTED),
                         text(77, 140, f"Alert premium  ${event['cents']/100:.2f}", 13),
                         attrs=f'data-change="{change}"')
    return layer('monitor', rect(0, 0, 310, 666, DARK),
                 text(43, 36, first['clock'], 13, WHITE, 600, attrs='id="market-clock"'),
                 mid(75, 'Simulated position', 14, GOLD), text(29, 119, contract, 21, WHITE, 650),
                 text(30, 144, '1 contract · '+expiry, 14, MUTED),
                 rect(22, 168, 266, 254, PANEL, 19), text(37, 196, stock+' stock', 14, MUTED),
                 text(37, 234, '', 28, WHITE, 620, attrs='id="quote"'),
                 ''.join(rect(37, y, 236, .7, '#34414c') for y in [257, 309, 361]),
                 f'<path id="history" data-points="{points}" fill="none" stroke="{MINT}" stroke-width="2" stroke-linejoin="round"/>',
                 '<circle id="point" r="4" fill="#fff"/>',
                 text(37, 400, '', 13, MUTED, attrs='id="asof"'),
                 text(30, 462, 'Entry premium', 14, MUTED),
                 text(280, 462, f"${first['cents']/100:.2f}", 16, WHITE, 550, 'end'),
                 rect(30, 477, 250, 1, PANEL), text(30, 506, 'Last BCS premium', 14, MUTED),
                 text(280, 506, '', 16, WHITE, 550, 'end', 'id="mark"'),
                 text(30, 550, 'Change since entry', 14, MUTED),
                 text(280, 550, '', 17, WHITE, 600, 'end', 'id="change"'),
                 mid(610, 'Recorded alerts · No live quotes', 13, MUTED), updates)


def screens(row, contract, expiry, start, events, bars):
    stock = row['stock']
    first, last = events[0], events[-1]
    lock = ('<g id="lock"><circle cx="60" cy="599" r="22" fill="#080b12" fill-opacity=".65"/>'
            '<circle cx="250" cy="599" r="22" fill="#080b12" fill-opacity=".65"/>'
            '<path fill="white" d="M53 588h14v3H53Zm0 5h14l-4 5v11h-6v-11Z"/>'
            '<rect x="239" y="592" width="22" height="15" rx="4" fill="white"/>'
            '<path d="M244 593l3-4h6l3 4" fill="white"/><circle cx="250" cy="599" r="5" fill="#11161f"/>'
            + mid(97, start.strftime('%A, %-d %B'), 16) + mid(174, first['clock'], 78)
            + layer('notification-entry', rect(21, 210, 268, 123, 'url(#frost)', 24),
                    icon(53, 243), text(82, 241, stock+' | BCS', 16, WHITE, 650),
                    text(82, 260, 'Telegram', 14, MUTED), text(273, 242, 'now', 13, MUTED, 450, 'end'),
                    text(37, 290, first['title'], 17, WHITE, 630),
                    text(37, 312, f"Stock price  ${first['price']:.2f}")) + '</g>')
    thread = ''.join(post(stock, contract, expiry, e, first['cents']) for e in events)
    channel = layer('channel', rect(0, 0, 310, 666, '#0e1924'), rect(0, 0, 310, 666, 'url(#paper)'),
                    '<g id="thread">'+thread+'</g>', rect(0, 0, 310, 105, '#192431'),
                    text(43, 36, first['clock'], 13, WHITE, 600, attrs='id="chat-clock"'),
                    text(27, 82, '‹', 32, '#79caff'), mid(72, stock+' | BCS', 16, WHITE, 640),
                    mid(91, 'channel', 12, MUTED), icon(262, 73),
                    rect(0, 602, 310, 64, '#192431'), mid(628, 'Mute', 15, '#79caff'))
    close = (text(29, 134, 'Positions', 26, WHITE, 650) + text(29, 182, contract, 19)
             + text(29, 207, expiry, 14, MUTED)
             + fields(241, [('Open quantity', '1 contract'), ('Entry premium', f"${first['cents']/100:.2f}"),
                            ('Exit alert premium', f"${last['cents']/100:.2f}")])
             + mid(435, last['title'], 19) + mid(466, 'The BCS signal has closed.', 14, MUTED)
             + mid(488, 'The simulated position is still open.', 14, MUTED)
             + button('start-close', 562, 'Close position'))
    parts = [lock, channel]
    for side, event in [('open', first), ('close', last)]:
        parts.append(layer('order-'+side, rect(0, 0, 310, 666, DARK),
                           text(43, 36, event['clock'], 13, WHITE, 600), mid(73, 'Simulated order', 14, GOLD),
                           rect(19, 88, 272, 1, PANEL),
                           search(row, contract, expiry, first["cents"]) if side == 'open' else close,
                           order(side, contract, expiry, event, first['cents'])))
    parts += [keyboard('digits', ['123','456','789','.0⌫']), monitor(stock, contract, expiry, events, bars),
              '<circle id="touch" opacity="0" r="13" fill="white" fill-opacity=".23" stroke="white" stroke-opacity=".45"/>']
    return ''.join(parts)
