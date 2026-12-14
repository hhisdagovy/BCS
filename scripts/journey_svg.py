"""Shared phone artwork. The screen uses a 310 x 666 coordinate system."""
from html import escape

WHITE, MUTED = '#f3f6fa', '#a2afbc'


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


def compact_text(svg):
    """Share common SVG text styles inside each static document."""
    import re
    from collections import Counter
    styles = re.compile(r'font-size="([.0-9]+)" fill="(#[a-zA-Z0-9]+)" font-weight="(\d+)" text-anchor="(\w+)" >')
    rules = []
    for style, count in Counter(styles.findall(svg)).items():
        if count < 2:
            continue
        size, color, weight, anchor = style
        name = f't{len(rules)}'
        rules.append(f'.{name}{{font-size:{size}px;fill:{color};font-weight:{weight};text-anchor:{anchor}}}')
        svg = svg.replace(f'font-size="{size}" fill="{color}" font-weight="{weight}" text-anchor="{anchor}" >',
                          f'class="{name}">')
    # Start alignment is already the default in these standalone SVG screens.
    svg = svg.replace(' text-anchor="start"', '')
    return '<style>' + ''.join(rules).replace(';text-anchor:start', '') + '</style>' + svg
