"""Pictures as art: any SVG as shapes that can be edited, pixels as a picture
that stays sharp, and pixels turned into shapes.

    svg_art(text, x, y, w, h)      an SVG, filling the box, as morshed art
    picture_art(data, ext, ...)    a pixel picture, kept as it is
    traced_art(data, ...)          a pixel picture, drawn again in flat shapes

Art is what the rest of morshed draws: <path> tags with absolute M, L, C and Z,
and for a picture an <image> followed by the empty path that is its box.

An SVG's shapes, groups, transforms, styles and re-used symbols all become
plain paths. What morshed has no shape for (a gradient, a filter, text, a mask)
stays exactly as drawn, as a picture of just that piece, in its place between
the shapes. So nothing changes looks, and the rest can be edited.

As a program (js/lib/pictures.js):
    python3 pictures.py X Y W H --as auto|shapes|picture --ext png --colors 8 < file
prints {"art": [...], "shapes": n, "pictures": n, "notes": [...]}.
"""
import base64
import copy
import io
import math
import re
import xml.etree.ElementTree as ET

SVG = 'http://www.w3.org/2000/svg'
XLINK = 'http://www.w3.org/1999/xlink'
INKSCAPE = 'http://www.inkscape.org/namespaces/inkscape'
ET.register_namespace('', SVG)
ET.register_namespace('xlink', XLINK)

NUM = re.compile(r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?')
INHERIT = ('fill', 'stroke', 'stroke-width', 'fill-rule', 'fill-opacity', 'stroke-opacity', 'color', 'visibility', 'stroke-dasharray')
OWN = ('opacity', 'display', 'filter', 'mask', 'clip-path', 'mix-blend-mode', 'marker', 'marker-start', 'marker-mid', 'marker-end', 'transform', 'paint-order', 'vector-effect')
SKIP = {'defs', 'title', 'desc', 'metadata', 'style', 'script', 'symbol', 'linearGradient', 'radialGradient', 'pattern', 'clipPath', 'mask', 'filter', 'marker', 'namedview', 'foreignObject'}
SHAPES = {'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'}


def local(tag):
    return tag.rsplit('}', 1)[-1] if isinstance(tag, str) else ''


# ---- matrices: (a, b, c, d, e, f) ---------------------------------------------
def mul(m, n):
    return (m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
            m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5])


def at(m, p):
    return (m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5])


def transform(text):
    m = (1, 0, 0, 1, 0, 0)
    for kind, args in re.findall(r'(\w+)\s*\(([^)]*)\)', text or ''):
        v = [float(x) for x in NUM.findall(args)]
        if kind == 'matrix' and len(v) == 6: t = tuple(v)
        elif kind == 'translate' and v: t = (1, 0, 0, 1, v[0], v[1] if len(v) > 1 else 0)
        elif kind == 'scale' and v: t = (v[0], 0, 0, v[1] if len(v) > 1 else v[0], 0, 0)
        elif kind == 'rotate' and v:
            r = math.radians(v[0]); c, s = math.cos(r), math.sin(r)
            t = (c, s, -s, c, 0, 0)
            if len(v) > 2: t = mul(mul((1, 0, 0, 1, v[1], v[2]), t), (1, 0, 0, 1, -v[1], -v[2]))
        elif kind == 'skewX' and v: t = (1, 0, math.tan(math.radians(v[0])), 1, 0, 0)
        elif kind == 'skewY' and v: t = (1, math.tan(math.radians(v[0])), 0, 1, 0, 0)
        else: raise ValueError('a transform morshed can\'t read')
        m = mul(m, t)
    return m


# ---- outlines: [{closed, pts: [(x, y)], segs: [('L', p) | ('C', c1, c2, p)]}] ----
def arc(p, rx, ry, phi, large, sweep, q):
    if p == q: return []
    if not rx or not ry: return [('L', q)]
    rx, ry, phi = abs(rx), abs(ry), math.radians(phi)
    cs, sn = math.cos(phi), math.sin(phi)
    dx, dy = (p[0] - q[0]) / 2, (p[1] - q[1]) / 2
    x1, y1 = cs * dx + sn * dy, -sn * dx + cs * dy
    lam = (x1 / rx) ** 2 + (y1 / ry) ** 2
    if lam > 1: rx *= math.sqrt(lam); ry *= math.sqrt(lam)
    num = max(0, rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1)
    co = math.sqrt(num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)) * (-1 if large == sweep else 1)
    cx1, cy1 = co * rx * y1 / ry, -co * ry * x1 / rx
    cx, cy = cs * cx1 - sn * cy1 + (p[0] + q[0]) / 2, sn * cx1 + cs * cy1 + (p[1] + q[1]) / 2
    t1 = math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx)
    dt = math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - t1
    if sweep and dt < 0: dt += 2 * math.pi
    if not sweep and dt > 0: dt -= 2 * math.pi
    n = max(1, math.ceil(abs(dt) / (math.pi / 2) - 1e-9)); h = dt / n; k = 4 / 3 * math.tan(h / 4)
    pt = lambda a: (cx + rx * math.cos(a) * cs - ry * math.sin(a) * sn, cy + rx * math.cos(a) * sn + ry * math.sin(a) * cs)
    d = lambda a: (-rx * math.sin(a) * cs - ry * math.cos(a) * sn, -rx * math.sin(a) * sn + ry * math.cos(a) * cs)
    out = []
    for j in range(n):
        a0, a1 = t1 + h * j, t1 + h * (j + 1)
        p0, p1, d0, d1 = pt(a0), pt(a1), d(a0), d(a1)
        out.append(('C', (p0[0] + k * d0[0], p0[1] + k * d0[1]), (p1[0] - k * d1[0], p1[1] - k * d1[1]), q if j == n - 1 else p1))
    return out


def outline(d):
    """SVG path data of any kind, as absolute lines and curves."""
    subs, cur, i, cmd = [], None, 0, ''
    x = y = sx = sy = 0.0
    last = None  # ('C' | 'Q', the last control point), for S and T
    space = re.compile(r'[\s,]*')

    def num():
        nonlocal i
        i = space.match(d, i).end()
        m = NUM.match(d, i)
        if not m: raise ValueError('path data morshed can\'t read')
        i = m.end()
        return float(m.group(0))

    def flag():
        nonlocal i
        i = space.match(d, i).end()
        if i >= len(d) or d[i] not in '01': raise ValueError('path data morshed can\'t read')
        i += 1
        return d[i - 1] == '1'

    while True:
        i = space.match(d, i).end()
        if i >= len(d): break
        if d[i].isalpha(): cmd = d[i]; i += 1
        elif cmd in 'Zz': raise ValueError('path data morshed can\'t read')
        rel, C = cmd.islower(), cmd.upper()
        ox, oy = (x, y) if rel else (0, 0)
        if C == 'Z':
            if cur: cur['closed'] = True
            x, y, cur, last = sx, sy, None, None
            continue
        if C == 'M':
            x, y = num() + ox, num() + oy
            sx, sy = x, y
            cur = {'closed': False, 'start': (x, y), 'segs': []}; subs.append(cur)
            cmd, last = 'l' if rel else 'L', None
            continue
        if C not in 'LHVCSQTA' or not subs: raise ValueError('path data morshed can\'t read')
        if cur is None: cur = {'closed': False, 'start': (x, y), 'segs': []}; subs.append(cur)
        p = (x, y)
        if C in 'LHV':
            if C == 'L': x, y = num() + ox, num() + oy
            elif C == 'H': x = num() + ox
            else: y = num() + oy
            cur['segs'].append(('L', (x, y))); last = None
        elif C in 'CS':
            if C == 'C': c1 = (num() + ox, num() + oy)
            else: c1 = (2 * x - last[1][0], 2 * y - last[1][1]) if last and last[0] == 'C' else p
            c2 = (num() + ox, num() + oy); x, y = num() + ox, num() + oy
            cur['segs'].append(('C', c1, c2, (x, y))); last = ('C', c2)
        elif C in 'QT':
            if C == 'Q': q = (num() + ox, num() + oy)
            else: q = (2 * x - last[1][0], 2 * y - last[1][1]) if last and last[0] == 'Q' else p
            x, y = num() + ox, num() + oy
            cur['segs'].append(('C', tuple(p[k] + 2 / 3 * (q[k] - p[k]) for k in (0, 1)), tuple((x, y)[k] + 2 / 3 * (q[k] - (x, y)[k]) for k in (0, 1)), (x, y))); last = ('Q', q)
        else:
            rx, ry, phi = num(), num(), num()
            large, sweep = flag(), flag()
            x, y = num() + ox, num() + oy
            cur['segs'].extend(arc(p, rx, ry, phi, large, sweep, (x, y))); last = None
    return [s for s in subs if s['segs'] or s['closed']]


def ellipse(cx, cy, rx, ry):
    k = 0.5522847498
    return [{'closed': True, 'start': (cx + rx, cy), 'segs': [
        ('C', (cx + rx, cy + k * ry), (cx + k * rx, cy + ry), (cx, cy + ry)), ('C', (cx - k * rx, cy + ry), (cx - rx, cy + k * ry), (cx - rx, cy)),
        ('C', (cx - rx, cy - k * ry), (cx - k * rx, cy - ry), (cx, cy - ry)), ('C', (cx + k * rx, cy - ry), (cx + rx, cy - k * ry), (cx + rx, cy))]}]


def moved(subs, m):
    return [{'closed': s['closed'], 'start': at(m, s['start']), 'segs': [(g[0],) + tuple(at(m, p) for p in g[1:]) for g in s['segs']]} for s in subs]


def points(s):
    """A sub-path as a polygon, curves sampled."""
    out, p = [s['start']], s['start']
    for g in s['segs']:
        if g[0] == 'L': out.append(g[1])
        else:
            for t in (.125, .25, .375, .5, .625, .75, .875, 1):
                u = 1 - t
                out.append(tuple(u ** 3 * p[k] + 3 * u * u * t * g[1][k] + 3 * u * t * t * g[2][k] + t ** 3 * g[3][k] for k in (0, 1)))
        p = g[-1]
    return out


def area(pts):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2


def within(p, poly):
    hit = False
    for a, b in zip(poly, poly[1:] + poly[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: hit = not hit
    return hit


def backwards(s):
    ps = [s['start']] + [g[-1] for g in s['segs']]
    segs = [(('L', ps[i]) if g[0] == 'L' else ('C', g[2], g[1], ps[i])) for i, g in reversed(list(enumerate(s['segs'])))]
    return {'closed': s['closed'], 'start': ps[-1], 'segs': segs}


def holes_wound(subs):
    """An even-odd outline whose holes run the other way, so it's the same shape
    under the winding rule morshed fills with."""
    polys = [points(s) for s in subs]
    out = []
    for i, s in enumerate(subs):
        depth = sum(1 for j, q in enumerate(polys) if j != i and abs(area(q)) > abs(area(polys[i])) and within(polys[i][0], q))
        out.append(s if (area(polys[i]) > 0) == (depth % 2 == 0) else backwards(s))
    return out


def path_tag(subs, fill=None, stroke=None, width=0, alpha=1, name=None):
    p = lambda q: f'{q[0]:.2f} {q[1]:.2f}'
    d = ' '.join('M' + p(s['start']) + ''.join(('L' + p(g[1])) if g[0] == 'L' else f'C{p(g[1])} {p(g[2])} {p(g[3])}' for g in s['segs']) + (' Z' if s['closed'] else '') for s in subs)
    line = f' stroke="{stroke}" stroke-width="{width:.2f}" stroke-linecap="round" stroke-linejoin="round"' if stroke else ''
    return (f'<path d="{d}" fill="{fill or "none"}"{line}' + (f' opacity="{alpha:.3g}"' if alpha < .999 else '')
            + (f' data-name="{name}"' if name else '') + '/>')


def picture_tag(href, quad, crisp=False):
    """A picture drawn into a box given by its corners (top left, top right, bottom right, bottom left)."""
    a, b, _, d = quad
    n = lambda v: f'{v:.3f}'.rstrip('0').rstrip('.')
    m = ' '.join(n(v) for v in (b[0] - a[0], b[1] - a[1], d[0] - a[0], d[1] - a[1], a[0], a[1]))
    return (f'<image width="1" height="1" preserveAspectRatio="none" transform="matrix({m})"' + (' style="image-rendering:pixelated"' if crisp else '') + f' href="{href}"/>'
            f'<path d="M{" L".join(f"{n(p[0])} {n(p[1])}" for p in quad)} Z" fill="none" data-picture="{"pixels" if crisp else "1"}"/>')


# ---- an SVG --------------------------------------------------------------------
class CantBe(Exception):
    """A piece morshed has no shape for: kept as a picture."""


def colour(value, current='#000000'):
    v = (value or '').strip()
    if v.lower() in ('none', 'transparent', ''): return None, 1
    if v.lower() == 'currentcolor': v = current or '#000000'
    if v.startswith('url('): raise CantBe('gradient')
    if re.match(r'#[0-9a-fA-F]{6}$', v): return v, 1
    from PIL import ImageColor
    m = re.match(r'rgba?\(([^)]*)\)$', v, re.I)
    if m:
        c = [float(x) * (2.55 if '%' in t else 1) for t in re.split(r'[\s,/]+', m.group(1).strip()) for x in NUM.findall(t)]
        if len(c) < 3: raise CantBe('colour')
        a = c[3] / 2.55 if len(c) > 3 and '%' in m.group(1).split()[-1] else c[3] if len(c) > 3 else 1
        return '#%02x%02x%02x' % tuple(max(0, min(255, round(x))) for x in c[:3]), min(1, a)
    try: c = ImageColor.getrgb(v)
    except ValueError: raise CantBe('colour')
    return '#%02x%02x%02x' % c[:3], c[3] / 255 if len(c) > 3 else 1


class Svg:
    def __init__(self, text, flat=False):
        if re.search(r'<!ENTITY', text, re.I): raise ValueError('that SVG can\'t be read')
        self.root = ET.fromstring(text.lstrip('\ufeff \n\r\t'))
        if local(self.root.tag) != 'svg': raise ValueError('that isn\'t an SVG')
        self.flat, self.notes = flat, []
        self.ids = {e.get('id'): e for e in self.root.iter() if e.get('id')}
        self.parent = {c: p for p in self.root.iter() for c in p}
        self.rules = self._css()
        vb = [float(v) for v in NUM.findall(self.root.get('viewBox') or '')]
        size = [float(m.group(0)) if m and '%' not in (self.root.get(k) or '') else None for k in ('width', 'height') for m in [NUM.match((self.root.get(k) or '').strip())]]
        self.box = vb if len(vb) == 4 and vb[2] > 0 and vb[3] > 0 else [0, 0, size[0] or 100, size[1] or 100]

    def _css(self):
        rules = []
        for e in self.root.iter():
            if local(e.tag) != 'style': continue
            text = re.sub(r'/\*.*?\*/|<!--|-->', '', e.text or '', flags=re.S)
            if '@' in text: raise CantBe('styles')
            for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', text):
                for s in sel.split(','):
                    m = re.match(r'^(\*|[\w-]+)?(#[\w-]+)?((?:\.[\w-]+)*)$', s.strip())
                    if not m or not s.strip(): raise CantBe('styles')
                    cls = set(filter(None, m.group(3).split('.')))
                    rules.append(((bool(m.group(2)), len(cls), bool(m.group(1) and m.group(1) != '*')), len(rules), m.group(1), m.group(2), cls, self._decl(body)))
        return sorted(rules, key=lambda r: (r[0], r[1]))

    @staticmethod
    def _decl(text):
        return {k.strip().lower(): v.replace('!important', '').strip() for k, _, v in (d.partition(':') for d in (text or '').split(';')) if v.strip()}

    def props(self, e):
        out = {k: e.get(k) for k in INHERIT + OWN if e.get(k) is not None}
        cls = set((e.get('class') or '').split())
        for _, _, tag, ident, want, decl in self.rules:
            if (tag in (None, '*') or tag == local(e.tag)) and (not ident or ident[1:] == e.get('id')) and want <= cls:
                out.update({k: v for k, v in decl.items() if k in INHERIT + OWN})
        out.update({k: v for k, v in self._decl(e.get('style')).items() if k in INHERIT + OWN})
        return out

    # The outline of a basic shape, in its own units.
    def shape(self, e):
        tag = local(e.tag)

        def n(k, dflt=0.0, of=None):
            v = (e.get(k) or '').strip()
            m = NUM.match(v)
            if not m: return dflt
            unit = v[m.end():].strip()
            if unit == '%': return float(m.group(0)) / 100 * self.box[2 if of == 'x' else 3]
            if unit not in ('', 'px'): raise CantBe('units')
            return float(m.group(0))
        if tag == 'path': return outline(e.get('d') or '')
        if tag == 'rect':
            x, y, w, h = n('x', of='x'), n('y', of='y'), n('width', of='x'), n('height', of='y')
            if w <= 0 or h <= 0: return []
            rx, ry = n('rx', None, 'x'), n('ry', None, 'y')
            rx, ry = (rx if rx is not None else ry or 0), (ry if ry is not None else rx or 0)
            rx, ry = min(rx, w / 2), min(ry, h / 2)
            if not rx or not ry: return outline(f'M{x} {y}H{x + w}V{y + h}H{x}Z')
            a = f'A{rx} {ry} 0 0 1 '
            return outline(f'M{x + rx} {y}H{x + w - rx}{a}{x + w} {y + ry}V{y + h - ry}{a}{x + w - rx} {y + h}H{x + rx}{a}{x} {y + h - ry}V{y + ry}{a}{x + rx} {y}Z')
        if tag == 'circle': r = n('r', of='x'); return ellipse(n('cx', of='x'), n('cy', of='y'), r, r) if r > 0 else []
        if tag == 'ellipse':
            rx, ry = n('rx', of='x'), n('ry', of='y')
            return ellipse(n('cx', of='x'), n('cy', of='y'), rx, ry) if rx > 0 and ry > 0 else []
        if tag == 'line': return [{'closed': False, 'start': (n('x1', of='x'), n('y1', of='y')), 'segs': [('L', (n('x2', of='x'), n('y2', of='y')))]}]
        v = [float(x) for x in NUM.findall(e.get('points') or '')]
        ps = list(zip(v[::2], v[1::2]))
        return [{'closed': tag == 'polygon', 'start': ps[0], 'segs': [('L', p) for p in ps[1:]]}] if len(ps) > 1 else []

    def flat_colour(self, value):
        """A gradient's colour on average, for a flat drawing."""
        e, seen = self.ids.get((re.findall(r'#([^)"\']+)', value or '') or [''])[0]), set()
        while e is not None and id(e) not in seen:
            seen.add(id(e))
            stops = [s for s in e if local(s.tag) == 'stop']
            if stops:
                cs = []
                for s in stops:
                    st = {**{k: s.get(k) for k in ('stop-color', 'stop-opacity') if s.get(k)}, **self._decl(s.get('style'))}
                    cs.append((colour(st.get('stop-color', '#000'))[0] or '#000000', float(st.get('stop-opacity', 1))))
                rgb = [round(sum(int(c[k:k + 2], 16) for c, _ in cs) / len(cs)) for k in (1, 3, 5)]
                return '#%02x%02x%02x' % tuple(rgb), sum(a for _, a in cs) / len(cs)
            e = self.ids.get((e.get('href') or e.get(f'{{{XLINK}}}href') or '#')[1:])
        raise CantBe('pattern')

    def paint(self, value, st):
        if self.flat and (value or '').startswith('url('): return self.flat_colour(value)
        return colour(value, st.get('color'))

    # What an element points at, all the way down.
    def needs(self, e, got):
        for x in e.iter():
            for v in list(x.attrib.values()) + ([x.text] if local(x.tag) == 'style' and x.text else []):
                for i in re.findall(r'url\(\s*["\']?#([^)"\']+)', v) + ([v[1:]] if v.startswith('#') and v[1:] in self.ids else []):
                    if i in self.ids and i not in got: got[i] = self.ids[i]; self.needs(self.ids[i], got)
        return got

    # One element exactly as drawn, as a picture of its own.
    def piece(self, e, box=None):
        chain, p = [], self.parent.get(e)
        while p is not None and p is not self.root: chain.append(p); p = self.parent.get(p)
        inner = copy.deepcopy(e); inner.tail = None
        for a in chain:
            g = ET.Element(a.tag, {k: v for k, v in a.attrib.items() if k != 'id'}); g.append(inner); inner = g
        x, y, w, h = box or self.box
        root = ET.Element(f'{{{SVG}}}svg', {**{k: v for k, v in self.root.attrib.items() if k not in ('id', 'width', 'height', 'viewBox', 'x', 'y')},
                                            'viewBox': f'{x:g} {y:g} {w:g} {h:g}', 'width': f'{w:g}', 'height': f'{h:g}', 'preserveAspectRatio': 'none'})
        got = self.needs(e, {})
        for a in chain: self.needs(ET.Element(a.tag, a.attrib), got)
        root.extend([copy.deepcopy(s) for s in self.root.iter() if local(s.tag) == 'style'])
        if got:
            d = ET.SubElement(root, f'{{{SVG}}}defs')
            d.extend([copy.deepcopy(g) for g in got.values() if g is not e and g not in chain])
        root.append(inner)
        href = 'data:image/svg+xml;base64,' + base64.b64encode(ET.tostring(root)).decode()
        return href, [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]

    def items(self):
        """[('path', subs, paint) | ('picture', href, quad)], in the drawing's units."""
        out = []

        def visit(e, m, st, fade, uses=0):
            tag = local(e.tag)
            if not tag or tag in SKIP: return
            own = self.props(e)
            if own.get('display') == 'none': return
            st = {**st, **{k: v for k, v in own.items() if k in INHERIT and v != 'inherit'}}
            pct = lambda v: float(NUM.match(v.strip()).group(0)) / (100 if '%' in v else 1)
            mark, box = len(out), None
            try:
                try: m2 = mul(m, transform(own.get('transform')))
                except ValueError: raise CantBe('transform')
                for k in ('filter', 'mask', 'clip-path', 'marker', 'marker-start', 'marker-mid', 'marker-end'):
                    if own.get(k, 'none') != 'none' and not (self.flat and k == 'filter'): raise CantBe({'clip-path': 'clip'}.get(k, k.split('-')[0]))
                if own.get('mix-blend-mode', 'normal') != 'normal' or own.get('vector-effect', 'none') != 'none': raise CantBe('blend')
                f2 = fade * pct(own['opacity']) if own.get('opacity') else fade
                if f2 <= 0: return
                if tag in ('g', 'a', 'svg', 'switch'):
                    if tag == 'svg' and e is not self.root: raise CantBe('nested drawing')
                    if tag == 'switch': raise CantBe('switch')
                    if f2 != fade and len([c for c in e.iter() if local(c.tag) in SHAPES]) > 1 and not self.flat: raise CantBe('see-through group')
                    for c in e: visit(c, m2, st, f2, uses)
                    return
                if tag == 'use':
                    t = self.ids.get((e.get('href') or e.get(f'{{{XLINK}}}href') or '#')[1:])
                    if t is None: return
                    if uses > 8 or local(t.tag) in ('symbol', 'svg'): raise CantBe('symbol')
                    x, y = (float((NUM.match(e.get(k) or '0') or NUM.match('0')).group(0)) for k in ('x', 'y'))
                    return visit(t, mul(m2, (1, 0, 0, 1, x, y)), st, f2, uses + 1)
                if tag == 'image':
                    href = e.get('href') or e.get(f'{{{XLINK}}}href') or ''
                    if not href.startswith('data:'):
                        self.notes.append('a picture it links to elsewhere was left out')
                        return
                    raise CantBe('picture')
                if tag not in SHAPES: raise CantBe(tag)
                if st.get('visibility') in ('hidden', 'collapse'): return
                subs = moved(self.shape(e), m2)
                if not subs: return
                sw = st.get('stroke-width', '1')
                if not NUM.match(sw.strip()) or re.search(r'%|em', sw): raise CantBe('units')
                width = float(NUM.match(sw.strip()).group(0)) * math.sqrt(abs(m2[0] * m2[3] - m2[1] * m2[2]))
                ps = [p for s in subs for p in points(s)]
                pad = width * 2 + 1
                x0, y0, x1, y1 = min(p[0] for p in ps) - pad, min(p[1] for p in ps) - pad, max(p[0] for p in ps) + pad, max(p[1] for p in ps) + pad
                if not uses: box = [x0, y0, x1 - x0, y1 - y0]
                fill, fa = self.paint(st.get('fill', '#000'), st)
                stroke, sa = self.paint(st.get('stroke', 'none'), st)
                if width <= 0: stroke = None
                if stroke and st.get('stroke-dasharray', 'none') not in ('none', '0') and not self.flat: raise CantBe('dashes')
                fa, sa = fa * pct(st.get('fill-opacity', '1')), sa * pct(st.get('stroke-opacity', '1'))
                if not fa: fill = None
                if not sa: stroke = None
                if not fill and not stroke: return
                if fill and st.get('fill-rule') == 'evenodd' and len(subs) > 1: subs = holes_wound(subs)
                name = e.get(f'{{{INKSCAPE}}}label') or e.get('data-name') or e.get('id') or ''
                name = name if re.match(r'^[A-Za-z][\w -]{0,40}$', name) and not re.match(r'^(path|rect|circle|ellipse|polygon|polyline|line|g|use|Vector|SVGID)[\W_\d]*\w{0,4}$', name) else None
                if fill and stroke and abs(fa - sa) > .001:
                    out.append(('path', subs, dict(fill=fill, alpha=fa * f2, name=name)))
                    out.append(('path', subs, dict(stroke=stroke, width=width, alpha=sa * f2)))
                else: out.append(('path', subs, dict(fill=fill, stroke=stroke, width=width if stroke else 0, alpha=(fa if fill else sa) * f2, name=name)))
            except CantBe as why:
                if uses: raise
                del out[mark:]
                href, quad = self.piece(e, box)
                out.append(('picture', href, quad, str(why)))

        visit(self.root, (1, 0, 0, 1, 0, 0), {}, 1)
        return out


def svg_art(text, x, y, w, h, flat=False):
    """-> (art: [tags], notes)"""
    raw = text.encode()
    whole = lambda: [picture_tag('data:image/svg+xml;base64,' + base64.b64encode(raw).decode(), [(x, y), (x + w, y), (x + w, y + h), (x, y + h)])]
    try:
        s = Svg(text, flat)
        items = s.items()
    except (CantBe, ValueError, ET.ParseError, RecursionError, AttributeError):
        ET.fromstring(text.lstrip('\ufeff \n\r\t'))  # not an SVG at all: say so
        return whole(), ['this drawing is kept as one picture: it has styles morshed can\'t take apart']
    kept = [i for i in items if i[0] == 'picture']
    if len(kept) > 60: return whole(), ['this drawing is kept as one picture: too much of it has no plain shape']
    bx, by, bw, bh = s.box
    kx, ky = w / bw, h / bh
    m = (kx, 0, 0, ky, x - bx * kx, y - by * ky)
    out = []
    for i in items:
        if i[0] == 'picture': out.append(picture_tag(i[1], [at(m, p) for p in i[2]]))
        else: out.append(path_tag(moved(i[1], m), **{**i[2], 'width': i[2].get('width', 0) * (kx + ky) / 2}))
    if kept and len(kept) < len(items) or len(kept) > 1:
        s.notes.append(f'{len(kept)} piece{"s" if len(kept) > 1 else ""} stayed a picture ({", ".join(sorted({k[3] for k in kept}))}); the rest are shapes')
    return out or whole(), s.notes


# ---- pixels ---------------------------------------------------------------------
def opened(data):
    from PIL import Image, ImageOps
    im = Image.open(io.BytesIO(data))
    im.seek(0)
    return ImageOps.exif_transpose(im)


def is_pixel_art(im):
    """Small, in few colours: drawn pixel by pixel, so it's shown with hard edges."""
    return max(im.size) <= 128 and im.convert('RGBA').getcolors(64) is not None


def picture_art(data, ext, x, y, w, h, largest=1400):
    mime, crisp = {'jpg': 'jpeg'}.get(ext, ext), False
    try:
        from PIL import Image
    except ImportError:
        Image = None
    if Image:
        im = opened(data)
        crisp = is_pixel_art(im)
        if max(im.size) > largest:
            kind = im.format or 'PNG'
            im.thumbnail((largest, largest), Image.LANCZOS)
            b = io.BytesIO(); im.save(b, kind); data = b.getvalue(); mime = kind.lower()
    return [picture_tag(f'data:image/{mime};base64,' + base64.b64encode(data).decode(), [(x, y), (x + w, y), (x + w, y + h), (x, y + h)], crisp)]


def _regions(lab):
    """Touching pixels of one colour, numbered. -> (numbers, [(colour, area)])"""
    import numpy as np
    H, W = lab.shape
    up, runs, prev = [], [], []

    def find(a):
        while up[a] != a: up[a] = up[up[a]]; a = up[a]
        return a
    for y in range(H):
        row = lab[y]
        cut = [0, *(np.flatnonzero(row[1:] != row[:-1]) + 1).tolist(), W]
        cur, j = [], 0
        for a, b in zip(cut, cut[1:]):
            c = int(row[a]); i = len(up); up.append(i)
            while j < len(prev) and prev[j][1] <= a: j += 1
            k = j
            while k < len(prev) and prev[k][0] < b:
                if prev[k][2] == c: up[find(i)] = find(prev[k][3])
                k += 1
            cur.append((a, b, c, i))
        runs.append(cur); prev = cur
    ids, info, out = {}, [], np.empty((H, W), dtype=np.int32)
    for y, cur in enumerate(runs):
        for a, b, c, i in cur:
            r = find(i)
            if r not in ids: ids[r] = len(info); info.append([c, 0])
            out[y, a:b] = ids[r]; info[ids[r]][1] += b - a
    return out, info


def _loops(mask):
    """A region's edges as closed loops of whole-pixel corners; holes run the other way."""
    import numpy as np
    M = np.pad(mask, 1)
    nxt = {}
    I = M[1:-1, 1:-1]
    for dy, dx, a, b in ((-1, 0, (0, 0), (1, 0)), (0, 1, (1, 0), (1, 1)), (1, 0, (1, 1), (0, 1)), (0, -1, (0, 1), (0, 0))):
        edge = I & ~M[1 + dy:M.shape[0] - 1 + dy, 1 + dx:M.shape[1] - 1 + dx]
        for y, x in np.argwhere(edge).tolist(): nxt.setdefault((x + a[0], y + a[1]), []).append((x + b[0], y + b[1]))
    out = []
    while nxt:
        p = start = next(iter(nxt)); d, loop = None, []
        while True:
            opts = nxt[p]
            # Where two corners touch, turn right: the pieces stay apart.
            q = opts[0] if len(opts) == 1 or d is None else max(opts, key=lambda o: d[0] * (o[1] - p[1]) - d[1] * (o[0] - p[0]))
            opts.remove(q)
            if not opts: del nxt[p]
            e = (q[0] - p[0], q[1] - p[1])
            if e != d: loop.append(p)
            d, p = e, q
            if p == start: break
        if len(loop) > 2 and (loop[0][0] - loop[-1][0], loop[0][1] - loop[-1][1]) != (0, 0):
            a, b, c = loop[-1], loop[0], loop[1]
            if (b[0] - a[0]) * (c[1] - b[1]) == (b[1] - a[1]) * (c[0] - b[0]): loop = loop[1:]
        out.append(loop)
    return out


def traced_art(data, x, y, w, h, colors=8, largest=480):
    """-> (art, notes). Pixel art keeps its exact pixels; anything else is drawn
    again in `colors` flat colours with smooth edges."""
    import numpy as np
    from PIL import Image, ImageFilter
    im = opened(data).convert('RGBA')
    sharp = is_pixel_art(im)
    if not sharp and max(im.size) > largest: im.thumbnail((largest, largest), Image.LANCZOS)
    A = np.asarray(im)
    seen = A[..., 3] >= 128
    if not seen.any(): raise ValueError('that picture is empty')
    if sharp:
        rgb = A[..., 0].astype(np.int64) << 16 | A[..., 1].astype(np.int64) << 8 | A[..., 2]
        vals, lab = np.unique(rgb, return_inverse=True)
        lab, pal = lab.reshape(rgb.shape).astype(np.int32), ['#%06x' % v for v in vals.tolist()]
    else:
        base = Image.new('RGB', im.size, tuple(int(v) for v in np.median(A[seen][:, :3], axis=0)))
        base.paste(im.convert('RGB'), mask=Image.fromarray((seen * 255).astype('uint8')))
        q = base.filter(ImageFilter.MedianFilter(3)).quantize(max(2, min(32, int(colors))), method=Image.Quantize.MEDIANCUT, kmeans=3, dither=Image.Dither.NONE)
        lab = np.asarray(q).astype(np.int32).copy()
        p = q.getpalette()
        pal = ['#%02x%02x%02x' % tuple(p[i * 3:i * 3 + 3]) for i in range(len(p) // 3)]
    lab = np.where(seen, lab, -1)
    H, W = lab.shape
    num, info = _regions(lab)
    if not sharp:
        # Specks join what's around them.
        least = max(6, W * H // 9000)
        for _ in range(3):
            small = [i for i, (c, n) in enumerate(info) if n < least]
            if not small: break
            pad = np.pad(lab, 1, constant_values=-2)
            for i in small:
                yy, xx = np.nonzero(num == i)
                near = np.concatenate([pad[yy + 1 + dy, xx + 1 + dx] for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1))])
                near = near[(near != info[i][0]) & (near != -2)]
                if len(near): v, k = np.unique(near, return_counts=True); lab[yy, xx] = v[k.argmax()]
            num, info = _regions(lab)
    order = sorted((i for i in range(len(info)) if info[i][0] >= 0), key=lambda i: -info[i][1])
    if len(order) > 400:
        # Too many pieces to pick from one by one: one shape per colour.
        num, info = lab, [[c, int((lab == c).sum())] for c in range(len(pal))]
        order = sorted((c for c in range(len(pal)) if info[c][1]), key=lambda c: -info[c][1])
    kx, ky = w / W, h / H
    m = (kx, 0, 0, ky, x, y)
    out = []
    for i in order:
        yy, xx = np.nonzero(num == i)
        oy, ox = int(yy.min()), int(xx.min())
        loops = [[(px + ox, py + oy) for px, py in l] for l in _loops(num[oy:yy.max() + 1, ox:xx.max() + 1] == i)]
        if sharp: subs = [{'closed': True, 'start': l[0], 'segs': [('L', p) for p in l[1:]]} for l in loops]
        else: subs = _smooth(loops)
        if subs: out.append(path_tag(moved(subs, m), fill=pal[info[i][0]]))
    if not out: raise ValueError('no shapes were found in that picture')
    notes = []
    if not sharp and ((A[..., 3] > 0) & (A[..., 3] < 250)).mean() > .1: notes.append('its see-through parts became solid or were left out')
    return out, notes


def _smooth(loops):
    """Pixel edges as smooth outlines: sharp where they really turn, curves fitted between."""
    import numpy as np
    subs = []
    for l in loops:
        pts = []  # the middle of every pixel's edge
        for a, b in zip(l, l[1:] + l[:1]):
            n = abs(b[0] - a[0]) + abs(b[1] - a[1])
            pts += [(a[0] + (b[0] - a[0]) * (k + .5) / n, a[1] + (b[1] - a[1]) * (k + .5) / n) for k in range(n)]
        P = np.array(pts, float); n = len(P)
        if n < 8: continue

        def soft(Q, sigma):
            k = np.arange(-int(3 * sigma), int(3 * sigma) + 1); g = np.exp(-(k / sigma) ** 2 / 2); g /= g.sum()
            return sum(w * np.roll(Q, -int(i), axis=0) for i, w in zip(k, g))
        k = max(2, min(7, n // 8))
        S = soft(P, 1.0 if n > 24 else .6)
        u, v = S - np.roll(S, k, axis=0), np.roll(S, -k, axis=0) - S
        turn = np.abs(np.arctan2(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0], (u * v).sum(1)))
        corners = [i for i in range(n) if turn[i] > 1.0 and turn[i] >= max(turn[(i + j) % n] for j in range(-k, k + 1))]
        corners = [c for q, c in enumerate(corners) if not q or c - corners[q - 1] > k // 2]
        Q = soft(P, min(2.2, n / 20))
        for c in corners:  # near a corner, as drawn: smoothing would round it
            for j in range(-3, 4): Q[(c + j) % n] = S[(c + j) % n] if j else P[c]
        # A little bigger than it is, so neighbours leave no gap between them.
        T = np.roll(Q, -2, axis=0) - np.roll(Q, 2, axis=0)
        T /= np.maximum(np.hypot(T[:, 0], T[:, 1]), 1e-9)[:, None]
        Q = Q + .5 * np.stack([T[:, 1], -T[:, 0]], axis=1)
        cuts = corners or [0, n // 2]
        ring = not corners
        segs = []
        for q, c in enumerate(cuts):
            e = cuts[(q + 1) % len(cuts)]
            span = np.array([Q[(c + j) % n] for j in range(((e - c) % n or n) + 1)])
            t0 = t1 = None
            if ring: t0, t1 = T[c], -T[e]
            segs += _fit(span, t0, t1, .55)
        subs.append({'closed': True, 'start': tuple(Q[cuts[0]]), 'segs': segs})
    return subs


def _fit(P, t0, t1, slack, depth=0):
    """Curves through a run of points, as few as stay within `slack` of it (Schneider's method)."""
    import numpy as np
    n = len(P)
    a, b = P[0], P[-1]
    if n < 3: return [('L', tuple(b))]
    d = b - a; L = math.hypot(*d) or 1e-9
    if np.abs((P[:, 0] - a[0]) * d[1] - (P[:, 1] - a[1]) * d[0]).max() / L < slack * .8 and (t0 is None or t0 @ d / L > .985) and (t1 is None or -t1 @ d / L > .985): return [('L', tuple(b))]
    r = min(4, n - 1)
    unit = lambda v: v / (math.hypot(*v) or 1)
    t0 = unit(P[r] - a) if t0 is None else t0
    t1 = unit(P[-1 - r] - b) if t1 is None else t1
    s = np.concatenate([[0], np.cumsum(np.hypot(*(np.diff(P, axis=0).T)))]); u = s / s[-1]
    for _ in range(4):
        B = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3]
        A0, A1 = B[1][:, None] * t0, B[2][:, None] * t1
        R = P - (B[0] + B[1])[:, None] * a - (B[2] + B[3])[:, None] * b
        c00, c01, c11, x0, x1 = (A0 * A0).sum(), (A0 * A1).sum(), (A1 * A1).sum(), (A0 * R).sum(), (A1 * R).sum()
        det = c00 * c11 - c01 * c01
        l0, l1 = ((x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det) if abs(det) > 1e-9 else (0, 0)
        if l0 < L * .01 or l1 < L * .01 or l0 > 4 * L or l1 > 4 * L: l0 = l1 = L / 3
        c = np.array([a, a + t0 * l0, b + t1 * l1, b])
        X = sum(B[i][:, None] * c[i] for i in range(4)) - P
        e = np.hypot(X[:, 0], X[:, 1]); w = int(e.argmax())
        if e[w] < slack: return [('C', tuple(c[1]), tuple(c[2]), tuple(b))]
        D1 = 3 * ((1 - u) ** 2)[:, None] * (c[1] - c[0]) + 6 * (u * (1 - u))[:, None] * (c[2] - c[1]) + 3 * (u * u)[:, None] * (c[3] - c[2])
        D2 = 6 * (1 - u)[:, None] * (c[2] - 2 * c[1] + c[0]) + 6 * u[:, None] * (c[3] - 2 * c[2] + c[1])
        den = (D1 * D1).sum(1) + (X * D2).sum(1)
        u = np.clip(np.where(np.abs(den) > 1e-9, u - (X * D1).sum(1) / np.where(den == 0, 1, den), u), 0, 1)
    w = max(2, min(n - 3, w)) if n > 5 else n // 2
    m = unit(P[max(0, w - 3)] - P[min(n - 1, w + 3)])
    if depth > 24: return [('L', tuple(b))]
    return _fit(P[:w + 1], t0, m, slack, depth + 1) + _fit(P[w:], -m, t1, slack, depth + 1)


def art(data, ext, x, y, w, h, how='auto', colors=8):
    """-> {'art', 'shapes', 'pictures', 'notes'}. how: auto (vectors as shapes,
    pixels as a picture), shapes (both as shapes) or picture (both as a picture)."""
    ext = ext.lower().lstrip('.')
    notes = []
    if ext == 'svg':
        text = data.decode('utf-8', 'replace')
        if how == 'picture':
            ET.fromstring(text.lstrip('\ufeff \n\r\t'))
            tags = [picture_tag('data:image/svg+xml;base64,' + base64.b64encode(data).decode(), [(x, y), (x + w, y), (x + w, y + h), (x, y + h)])]
        else: tags, notes = svg_art(text, x, y, w, h, flat=how == 'shapes')
    elif how == 'shapes': tags, notes = traced_art(data, x, y, w, h, colors)
    else: tags = picture_art(data, ext, x, y, w, h)
    pics = sum(t.startswith('<image') for t in tags)
    return {'art': tags, 'shapes': len(tags) - pics, 'pictures': pics, 'notes': notes}


if __name__ == '__main__':
    import argparse
    import json
    import sys
    a = argparse.ArgumentParser()
    a.add_argument('box', type=float, nargs=4)
    a.add_argument('--as', dest='how', choices=['auto', 'shapes', 'picture'], default='auto')
    a.add_argument('--ext', default='png')
    a.add_argument('--colors', type=int, default=8)
    o = a.parse_args()
    try:
        print(json.dumps(art(sys.stdin.buffer.read(), o.ext, *o.box, how=o.how, colors=o.colors)))
    except ImportError as e:
        sys.exit(f'this needs the Python packages in the README ({e.name} is missing)')
    except Exception as e:  # said in the studio, so no trace
        sys.exit(str(e) if isinstance(e, ValueError) and 'pixel' not in str(e) else f"that picture can't be read ({type(e).__name__})")
