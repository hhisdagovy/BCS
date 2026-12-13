"""Original BCS Telegram post layout and shared 310 x 666 phone primitives."""
import json
from journey_svg import WHITE, MUTED, icon, text, rect, layer, mid
from journey_broker import brokerage


def headline(row, event):
    if event['id'] == 'entry':
        symbol = '♦️' if row['contract_type'] == 'Put' else '❇️'
        return f"{symbol} {row['signal_title'].upper()} {symbol}"
    title = event['title'].upper()
    if title in ('THURSDAY CLOSE', 'SESSION CLOSE'):
        title = 'EOD CLOSE'
    symbol = '🎯' if title.startswith('TP') else '🚨'
    # Telegram uses the unrounded signal premium, independently of the demo limit.
    percent = 100 * (event['premium'] / row['premium'] - 1)
    return f'{symbol} {title} | ({percent:+.1f}%) {symbol}'


def attachment(row, events, index):
    stock, first, current = row['stock'], events[0], events[index]
    suffix = 'png' if stock in ('SPY', 'AMZN') else 'svg'
    expiry = row['expiration'][5:].replace('-', '/')
    strike = format_strike(row['strike'])
    levels = {'ENTRY': first}
    for item in events[1:index+1]:
        name = item['title'].split()[0].upper()
        if item['id'] == 'exit' and name != 'TP3':
            name = 'STOP' if 'stop' in item['title'] else 'CLOSE'
        levels[name] = item
    footer = 'CLOSE' if 'CLOSE' in levels else 'STOP'
    table = text(18, 219, 'TRADE LEVELS', 7.5, '#c9b037', 700)
    for i, label in enumerate(['ENTRY', 'TP1', 'TP2', 'TP3', footer]):
        at = 237 + i*20
        item = levels.get(label)
        color = '#22c55e' if label.startswith('TP') else '#ff6666' if label == 'STOP' else WHITE
        if item and label != 'ENTRY':
            table += rect(18, at-12, 222, 17, '#622222' if label == 'STOP' else '#165236', 2)
        table += text(22, at, item['title'].upper() if item and label in ('STOP','CLOSE') else label, 7.5, '#bfc8d1', 650)
        if item:
            table += text(128, at, item['stamp'].replace(' · ', ', '), 7.5, WHITE, 450, 'middle')
        table += text(236, at, f"{item['price']:.2f}" if item else '—', 11, color, 680, 'end')
        table += rect(18, at+6, 222, .55, '#263344')
    data = json.dumps(current['candles'], separators=(',', ':'))
    ticks = ','.join(f'{name}:{item["price"]}' for name, item in levels.items())
    return ('<g transform="translate(25 24) scale(.847 .81)">' + rect(0, 0, 258, 330, '#050810', 5)
            + rect(6, 6, 26, 20, 'white', 4)
            + f'<image href="../../logos/{stock}.{suffix}" x="9" y="8" width="20" height="16"/>'
            + text(129, 16, f"{strike} {row['contract_type'].upper()} | {expiry}", 11, WHITE, 700, 'middle')
            + text(129, 27, first['fired'], 7, MUTED, 450, 'middle')
            + '<image href="crest.webp" x="226" y="3" width="26" height="26"/>'
            + '<rect x="18" y="33" width="222" height="165" fill="#080b0f" stroke="#c9b037" stroke-width=".5"/>'
            + '<path d="M18 74H240M18 115H240M18 156H240M62 33V198M106 33V198M151 33V198M195 33V198" stroke="#29313a" stroke-width=".6"/>'
            + f'<g id="plot-{current["id"]}" data-bars="{data}" data-levels="{ticks}"></g>' + table + '</g>')


def format_strike(value):
    return f'${value:.2f}' if value % 1 else f'${value:.0f}'


def telegram(row, events):
    stock = row['stock']
    thread = ''
    top = 0
    for i, event in enumerate(events):
        new_day = not i or event['day'] != events[i-1]['day']
        closing = event['id'] == 'exit'
        height = 490 if closing else 470
        if new_day:
            top += 29
        post = ''
        if new_day:
            post += rect(97, -29, 116, 21, '#1b2938', 11) + mid(-14, event['day'], 12)
        post += (f'<path d="M31 0H238Q251 0 251 13V{height-13}q0 13-13 13H30q-6 0-17 1q5-5 5-15V13Q18 0 31 0Z" fill="#1c2c3d"/>'
                 + text(27, 18, stock+' | BCS', 13.5, '#72c0fa', 600) + attachment(row, events, i))
        caption = ''
        if closing:
            title = '💸 POSITION CLOSED 💸' if event['title']=='TP3 hit' else '❗️POSITION CLOSED❗️'
            caption += text(27, 313, title, 14.5, WHITE, 700)
        label = headline(row, event)
        caption += text(27, height-147, label, 12.7 if len(label)>25 else 14.5, WHITE, 700)
        for offset, line in [(118, f"Stock Price: ${event['price']:.2f}"), (89, 'Stock: '+stock),
                             (72, 'Strike: '+format_strike(row['strike'])), (55, 'Exp: '+event['expiry']),
                             (38, f"Premium: ${event['cents']/100:.2f}"), (9, 'Blue Chip Signals')]:
            caption += text(27, height-offset, line, 14.5)
        post += '<g class="caption">'+caption+'</g>'
        post += text(242, height-9, event['stamp'].split(' · ')[1], 10.5, MUTED, 450, 'end', 'class="message-time"')
        thread += (f'<g id="{event["id"]}" data-event="{event["ms"]}" data-bottom="{top+height}" '
                   f'opacity="{int(i==0)}" transform="translate(0 {top})">{post}</g>')
        top += height+7
    return layer('channel', rect(0, 0, 310, 666, '#0c1520'), rect(0, 0, 310, 666, 'url(#paper)'),
                 '<g id="thread">'+thread+'</g>', rect(0, 635, 310, 31, '#0c1520'),
                 rect(0, 0, 310, 98, '#172433'),
                 text(43, 36, events[0]['clock'], 13, WHITE, 600, attrs='id="chat-clock"'),
                 '<path d="M36 63L27 72L36 81" fill="none" stroke="#58adf4" stroke-width="2.8" stroke-linecap="round"/>',
                 mid(78, stock+' | BCS', 17, WHITE, 650), '<circle cx="266" cy="72" r="18" fill="#0a1019"/>',
                 '<image href="crest.webp" x="250" y="56" width="32" height="32"/>')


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
                    text(37, 290, headline(row, first), 15.5, WHITE, 630),
                    text(37, 312, f"Stock Price: ${first['price']:.2f}")) + '</g>')
    return lock + telegram(row, events) + brokerage(row, contract, expiry, events, bars)
