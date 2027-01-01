"""Painted wood: cut-out boards with a bare edge, a worn coat of paint and
brush strokes, all drawn as shapes. Every part of morshed's starter character is
made with it.

    from morshed.wood import wood, dab
    'head': wood('M10 10 ... Z', '#7E1220', seed=8, angle=30)
"""
import math
import random

from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon

from .vec import fill, line, poly_d, sample


def mix(a, b, t):
    p = lambda c: [int(c[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join('%02X' % round(u + (v - u) * t) for u, v in zip(p(a), p(b)))


def big(g):
    """The largest piece of a shape."""
    gs = [x for x in getattr(g, 'geoms', [g]) if x.geom_type == 'Polygon']
    return max(gs, key=lambda x: x.area) if gs else Polygon()


def flat(d, color, alpha=1):
    return f'<path d="{d}" fill="{color}"' + (f' opacity="{alpha}"' if alpha != 1 else '') + '/>'


def strokes(lines, color, width, alpha):
    d = ' '.join('M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in l.simplify(.4).coords) for l in lines)
    return line(d, width, color).replace('/>', f' opacity="{alpha}"/>') if d else None


def wood(d, color, seed, angle=0, bow=0, wear=1.0, grain=1.0, rim='#C67B3B', outline=2.2, rings=False, soft=1.0):
    """One painted board. angle: the way the brush went, in degrees; bow: how
    much the strokes curve; wear: how much paint is gone at the edge; rings:
    strokes that follow the board's own outline; soft: how strong they are."""
    r = random.Random(seed)
    board = big(Polygon(sample(d, 2)[0]).buffer(0))
    # The coat of paint: the board, with its edge eaten in by a wandering depth.
    n = max(24, int(board.length / 2.6)); ring = board.exterior
    if not ring.is_ccw: ring = ring.reverse()
    waves = [(r.uniform(.5, 1), r.randint(2, 9), r.uniform(0, 7)) for _ in range(4)]
    pts = []
    for i in range(n):
        t = i / n; a, b = ring.interpolate(t, normalized=True), ring.interpolate((t + .003) % 1, normalized=True)
        k = math.hypot(b.x - a.x, b.y - a.y) or 1
        w = sum(m * math.sin(f * 2 * math.pi * t + q) for m, f, q in waves) / 2.2
        low = max(0, (a.y - board.bounds[1]) / max(1, board.bounds[3] - board.bounds[1]) - .55)  # more wear at the bottom
        deep = wear * (1.3 + 4.2 * max(0, w) ** 2 + 5 * low + (r.random() ** 3) * 4 * (w > -.1))
        pts.append((a.x - (b.y - a.y) / k * deep, a.y + (b.x - a.x) / k * deep))
    paint = big(Polygon(pts).buffer(0)).intersection(board)
    paint = big(paint)
    out = [fill(d, rim, outline > 0, outline), flat(poly_d(paint), color)]
    # Light from the upper left: a dark lower right side, a light upper left one.
    s, smooth = min(9, math.sqrt(board.area) / 9), board.buffer(-2)
    for k, a in ((1, .16), (.5, .16)):
        out.append(flat(poly_d(paint.difference(translate(smooth, -s * k, -s * k))), mix(color, '#120400', .8), a))
    out.append(flat(poly_d(paint.difference(translate(smooth, s * .7, s * .8))), mix(color, '#FFE2C8', .5), .13))
    # Brush strokes, clipped to the paint.
    x0, y0, x1, y1 = paint.bounds; ca, sa = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    inner, sets = paint.buffer(-2), ([], [], [])
    for i in range(int(grain * (10 + board.area / 330))):
        if rings:  # an arc of the outline, moved inwards
            g = big(board.buffer(-r.uniform(4, math.sqrt(board.area) * .48)))
            if g.is_empty: continue
            e, L = g.exterior, r.uniform(14, 60); at0 = r.uniform(0, e.length)
            c = [(p.x, p.y) for p in (e.interpolate((at0 + L * j / 6) % e.length) for j in range(7))]
        else:
            px, py, L, tilt = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(18, 75), r.uniform(-.08, .08)
            c = [(px + u * ca - v * sa, py + u * sa + v * ca) for u, v in ((u, bow * (u / 40) ** 2 + tilt * u) for u in (L * (j / 6 - .5) for j in range(7)))]
        cut = LineString(c).intersection(inner)
        sets[i % 3].extend(g for g in getattr(cut, 'geoms', [cut]) if g.geom_type == 'LineString' and g.length > 7)
    out.append(strokes(sets[2], mix(color, '#FFC9A0', .22), 3.4, .22 * soft))
    out.append(strokes(sets[0], mix(color, '#120400', .7), 1.5, .34 * soft))
    out.append(strokes(sets[1], mix(color, '#FFD9C0', .45), 1.1, .3 * soft))
    # A few chips where the wood shows through, near the edge.
    band, chips = paint.buffer(-3).difference(paint.buffer(-13)), []
    for _ in range(int(wear * board.length / 95)):
        q = Point(r.uniform(x0, x1), r.uniform(y0, y1))
        if band.contains(q): chips.append(poly_d(Polygon([(q.x + r.uniform(1, 3.2) * math.cos(a) * 1.3, q.y + r.uniform(1, 2.4) * math.sin(a)) for a in (0, 1.1, 2.2, 3.4, 4.5, 5.4)]).buffer(0)))
    if chips: out.append(flat(' '.join(chips), rim))
    return out


def dab(d, color, seed, angle=0, grain=1.0):
    """A shape painted on a board: no edge of its own, a few strokes."""
    r = random.Random(seed); g = big(Polygon(sample(d, 1.5)[0]).buffer(0)); x0, y0, x1, y1 = g.bounds
    a, ls = math.radians(angle), []
    for _ in range(int(grain * (3 + g.area / 260))):
        px, py, L = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(8, 26)
        c = LineString([(px - L * math.cos(a), py - L * math.sin(a)), (px, py + 1.5), (px + L * math.cos(a), py + L * math.sin(a))]).intersection(g.buffer(-1.5))
        ls.extend(q for q in getattr(c, 'geoms', [c]) if q.geom_type == 'LineString' and q.length > 4)
    return [flat(d, color), strokes(ls, mix(color, '#6B3A20', .5), 1.1, .35)]
