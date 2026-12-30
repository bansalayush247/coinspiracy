"""Beach Town's seven market stalls, each a design of its own that suits what it sells.

A stall is two tiles square with its north-west corner at the origin, and sells over a counter on its south side. The
keeper is drawn by the game between a stall's two halves, so each stall is a pair of builders: what stands behind the
keeper, and what stands in front. Heights follow the client's beachArt.ts, in art units of `U` tiles.
"""
import math
import random

import numpy as np
from mathutils import Vector

from goods import folded
from harbour import barrel, bricks, crate, rods
from island_props import U, limbs, turned
from kit import ball, blend, box, drum, glass, natural, paint, place, skin, slab, solid, torus, tube
from nature import leaves
from solids import Made

FLOOR, TOP, EAVE = 10 * U, 40 * U, 84 * U
# The outer edge of the counter, and the line its wares stand on. Goods are handed over at x = 1, so that stays bare.
FRONT, WARES = -1.95, -1.68
WHITE, IRON, STEEL, BRASS, OAK = 0xF6EFE0, 0x3A363C, 0xB8BCC0, 0xD8A440, 0x9A6B42


# ---------- What every stall is made of ----------

def cloth(color, rough=0.88):
    return paint(color, rough, kind="cloth")


def wood(color, way="wood"):
    """Boards along x, or upright ones with `way` set to post."""
    return paint(color, 0.78, kind=way)


def iron(color=IRON):
    return paint(color, 0.42, 0.8)


def brass():
    return paint(BRASS, 0.28, 0.9)


def deck(color, rng, trim=None):
    """A raised floor of worn boards on a skirt."""
    tones = [wood(blend(color, 0x5A4434, rng.uniform(0, 0.3))) for _ in range(3)]
    for k in range(12):
        box((1 + rng.uniform(-0.012, 0.012), -0.085 - k * 0.1665, FLOOR - 0.022), (1.98, 0.158, 0.04), rng.choice(tones), 0.007)
    skirt = wood(trim or blend(color, 0x3A2A22, 0.35))
    bricks([((1, -1.975, FLOOR / 2 - 0.03), (1.94, 0.03, FLOOR - 0.09)), ((1.975, -1, FLOOR / 2 - 0.03), (0.03, 1.94, FLOOR - 0.09)), ((1, -0.02, FLOOR / 2 - 0.03), (1.94, 0.03, FLOOR - 0.09))], skirt, 0.006)


def boarded(color, rng, top=EAVE, y=-0.1, tones=3, wide=0.12):
    """A back wall of upright boards."""
    shades = [[] for _ in range(tones)]
    n = round(1.84 / wide)
    for k in range(n):
        shades[rng.randrange(tones)].append(((0.08 + (k + 0.5) * 1.84 / n, y + rng.uniform(-0.006, 0.006), (FLOOR + top) / 2), (1.84 / n - 0.008, 0.03, top - FLOOR)))
    for i, entries in enumerate(shades):
        if entries:
            bricks(entries, wood(blend(color, 0x6A5848, i * 0.13), "post"), 0.005)


def shelf(z, x0, x1, color=OAK, y=-0.23, deep=0.2):
    box(((x0 + x1) / 2, y, z), (x1 - x0, deep, 0.028), wood(color), 0.005)
    bricks([((x, y + 0.03, z - 0.05), (0.025, deep - 0.06, 0.07)) for x in (x0 + 0.08, x1 - 0.08)], wood(blend(color, 0x3A2A22, 0.3)), 0.004)


def between(line, t):
    """The place `t` of the way along a bent line of (y, z) points."""
    spans = [math.dist(a, b) for a, b in zip(line, line[1:])]
    left = t * sum(spans)
    for a, b, span in zip(line, line[1:], spans):
        if left <= span or b is line[-1]:
            f = min(1.0, left / span)
            return a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
        left -= span
    return line[-1]


CUTS = {
    "scallop": lambda u: 0.58 + 0.42 * math.sin(math.pi * u) ** 0.7,
    "points": lambda u: 0.42 + 0.58 * (1 - abs(2 * u - 1)),
    "straight": lambda u: 1.0,
    "waves": lambda u: 0.78 + 0.22 * math.sin(math.tau * u),
    "swallow": lambda u: 0.55 + 0.45 * abs(2 * u - 1),
}


def flap(a, b, drop, made, cut="scallop", out=(0, 0, 0), columns=11, seed=0.0):
    """One piece of cloth hanging from the edge a-b, its foot cut to a shape and lifted a little `out` by the wind."""
    a, b, out = Vector(a), Vector(b), Vector(out)
    rows = []
    for v in np.linspace(0, 1, 6):
        row = []
        for u in np.linspace(0, 1, columns):
            p = a.lerp(b, u) + out * v * (0.6 + 0.4 * math.sin(u * 5 + seed * 2.1)) * v
            row.append((p.x, p.y, p.z - drop * v * CUTS[cut](u)))
        rows.append(row)
    return skin(rows, made, closed=False)


def canopy(line, colors, count, hem=0.19, cut="scallop", x0=-0.07, x1=2.07, sag=0.035, seed=0, edge=None):
    """Striped cloth stretched from the back to the front over a line of (y, z) points, with a cut hem along what is seen."""
    rng, wide = random.Random(seed), (x1 - x0) / count
    made = [cloth(c) for c in colors]
    ripple = [rng.uniform(0.6, 1.4) for _ in range(count)]

    def at(x, t):
        y, z = between(line, t)
        u = (x - x0) / (x1 - x0)
        return x, y, z - sag * math.sin(math.pi * t) * (0.55 + 0.45 * math.sin(math.pi * u)) - 0.006 * math.sin(t * 19 + u * 7)
    for k in range(count):
        xs = np.linspace(x0 + k * wide, x0 + (k + 1) * wide, 7)
        rows = [[(x, y, z - 0.012 * ripple[k] * math.sin(math.pi * i / 6)) for i, (x, y, z) in enumerate(at(x, t) for x in xs)] for t in np.linspace(0, 1, 22)]
        skin(rows, made[k % len(made)], closed=False)
        flap(at(xs[0], 1), at(xs[-1], 1), hem * rng.uniform(0.94, 1.06), made[k % len(made)], cut, (0, -0.03 * ripple[k], 0), seed=k + seed)
    sides = max(4, round(sum(math.dist(a, b) for a, b in zip(line, line[1:])) / wide))
    for k in range(sides):
        flap(at(x1, k / sides), at(x1, (k + 1) / sides), hem * 0.9, made[(k + 1) % len(made)], cut, (0.03 * ripple[k % count], 0, 0), seed=k + 40)
    if edge is not None:
        tube([at(x, 1) for x in np.linspace(x0, x1, 9)], 0.012, edge)
        tube([at(x1, t) for t in np.linspace(0, 1, 12)], 0.012, edge)
    return at


def frame(made, top=EAVE, back=EAVE, thick=0.034, round_=False, rail=True, low=FLOOR):
    """Four corner posts and the rails between them."""
    corners = [(x, y, back if y > -1 else top) for x in (0.06, 1.94) for y in (-0.06, -1.94)]
    if round_:
        limbs([((x, y, low), (x, y, z), thick * 1.1, thick) for x, y, z in corners], made, 12)
        if rail:
            limbs([((0.02, y, z - 0.03), (1.98, y, z - 0.03), thick * 0.8, thick * 0.8) for y, z in ((-0.06, back), (-1.94, top))] + [((x, 0.0, back - 0.03), (x, -1.98, top - 0.03), thick * 0.8, thick * 0.8) for x in (0.06, 1.94)], made, 12)
    else:
        bricks([((x, y, (z + low) / 2), (thick * 2, thick * 2, z - low)) for x, y, z in corners], made, 0.01)
        if rail:
            bricks([((1, y, z - 0.035), (1.9, 0.05, 0.07)) for y, z in ((-0.06, back), (-1.94, top))], made, 0.008)


def bottle(at, color, size=1.0, cap=0xF0E6D0):
    body = turned([(0.034, 0), (0.037, 0.02), (0.037, 0.11), (0.014, 0.15), (0.013, 0.18)], paint(color, 0.12, kind="varnish"), 18)
    lid = drum((0, 0, 0.19), 0.016, 0.03, paint(cap, 0.4), sides=14)
    place([body, lid], at, scale=size)


def jar(at, color, size=1.0, lid=0xB98A54):
    place([turned([(0.05, 0), (0.056, 0.015), (0.056, 0.12), (0.045, 0.135)], paint(color, 0.15, kind="varnish"), 22), drum((0, 0, 0.145), 0.05, 0.022, paint(lid, 0.6), sides=20)], at, scale=size)


def cup(at, color, size=1.0, full=None):
    """A cup on its saucer, its handle to the right."""
    clay = paint(color, 0.22, kind="varnish")
    parts = [turned([(0.02, 0.012), (0.036, 0.03), (0.042, 0.07), (0.038, 0.07), (0.033, 0.035), (0.0, 0.03)], clay, 22), torus((0.05, 0, 0.045), 0.016, 0.005, clay, (90, 0, 0), 14), turned([(0.0, 0.004), (0.03, 0.004), (0.06, 0.012), (0.06, 0.016), (0.0, 0.01)], clay, 24)]
    if full is not None:
        parts.append(drum((0, 0, 0.06), 0.037, 0.004, paint(full, 0.3), sides=18))
    place(parts, at, scale=size)


def bulbs(a, b, count, drop, color=0xFFE2A0, glow=3.2):
    """A string of lit bulbs hung between two points."""
    a, b = Vector(a), Vector(b)
    line = [a.lerp(b, t) - Vector((0, 0, drop * math.sin(math.pi * t))) for t in np.linspace(0, 1, 17)]
    tube([tuple(p) for p in line], 0.005, paint(0x2E2A2A, 0.7))
    lit, holder = paint(color, 0.4, 0, glow), paint(0x2E2A2A, 0.6)
    for k in range(count):
        t = (k + 0.5) / count
        p = a.lerp(b, t) - Vector((0, 0, drop * math.sin(math.pi * t)))
        ball((p.x, p.y, p.z - 0.045), 0.024, lit, 2, (1, 1, 1.25))
        drum((p.x, p.y, p.z - 0.014), 0.011, 0.026, holder, sides=8)


def bamboo(rows, tone=0xC9A860, thick=0.034):
    """Canes from (start, end) pairs, ringed at their joints."""
    cane, joint = paint(tone, 0.42, kind="post"), paint(blend(tone, 0x5A4020, 0.45), 0.6)
    for k, (a, b) in enumerate(rows):
        a, b = Vector(a), Vector(b)
        limbs([(a, b, thick, thick * 0.92)], cane, 12)
        turn = (b - a).to_track_quat("Z", "Y").to_euler()
        n = max(2, round((b - a).length / 0.3))
        for i in range(1, n):
            p = a.lerp(b, (i + 0.25 * math.sin(k * 3 + i)) / n)
            torus(tuple(p), thick * 0.97, 0.006, joint, tuple(math.degrees(v) for v in turn), 16)


def lashing(at, size=0.05, turn=(0, 0, 0)):
    """Cord wound round a joint."""
    cord = paint(0xB89868, 0.95, kind="cloth")
    for k in range(5):
        torus(tuple(Vector(at) + Vector((0, 0, (k - 2) * 0.012))), size, 0.0075, cord, turn, 18)


def thatch(eave, low, ridge, high, count, seed, tones, long=0.24, wide=0.007, shag=1.0):
    """A hipped roof of overlapping strands: `eave` is (x0, y0, x1, y1), `ridge` its two ends."""
    pick = np.random.default_rng(seed)
    x0, y0, x1, y1 = eave
    corners = [Vector((x0, y0, low)), Vector((x1, y0, low)), Vector((x1, y1, low)), Vector((x0, y1, low))]
    ends = [Vector((*p, high)) for p in ridge]
    sides = [(corners[0], corners[1], ends[1], ends[0]), (corners[1], corners[2], ends[1], ends[1]), (corners[2], corners[3], ends[0], ends[1]), (corners[3], corners[0], ends[0], ends[0])]
    under = paint(blend(tones[0], 0x5A4424, 0.45), 0.95)
    for a, b, c, d in sides:
        solid([a, b, c, d] if c != d else [a, b, c], [(0, 1, 2, 3)] if c != d else [(0, 1, 2)], under)
    areas = np.array([(b - a).length + (c - d).length for a, b, c, d in sides])
    heaps = [([], []) for _ in tones]
    for _ in range(count):
        a, b, c, d = sides[pick.choice(4, p=areas / areas.sum())]
        u, t = pick.uniform(), pick.uniform(0, 1) ** 1.25
        if pick.uniform() > ((b - a).length * (1 - t) + (c - d).length * t) / (b - a).length + 0.15:
            continue
        out = (b - a).cross(d - a).normalized()
        out = out if out.z > 0 else -out
        top = a.lerp(b, u).lerp(d.lerp(c, u), t)
        down = (a.lerp(b, u) - d.lerp(c, u)).normalized()
        side = (b - a).normalized()
        reach = long * pick.uniform(0.7, 1.25)
        lift = 0.012 + 0.03 * pick.uniform() * shag
        foot = top + down * reach + side * pick.normal(0, 0.02 * shag) + out * (lift - 0.03 * max(0, reach / long - 1))
        top = top + out * lift
        verts, faces = heaps[pick.integers(len(heaps))]
        k = len(verts)
        verts += [top - side * wide, top + side * wide, foot + side * wide * 0.35, foot - side * wide * 0.35]
        faces.append((k, k + 1, k + 2, k + 3))
    for tone, (verts, faces) in zip(tones, heaps):
        solid(verts, faces, paint(tone, 0.85, kind="leaf"))
    # A tied roll along the ridge keeps the rain out.
    a, b = ends[0] + (ends[0] - ends[1]).normalized() * 0.1, ends[1] + (ends[1] - ends[0]).normalized() * 0.1
    tube([a + Vector((0, 0, 0.0)), a.lerp(b, 0.3) + Vector((0, 0, 0.025)), a.lerp(b, 0.7) + Vector((0, 0, 0.02)), b], 0.062, paint(blend(tones[-1], 0x8A6838, 0.3), 0.95, kind="cloth"))
    for t in np.linspace(0.08, 0.92, 6):
        p = a.lerp(b, t)
        torus((p.x, p.y, p.z + 0.012), 0.068, 0.008, paint(0x6A4C28, 0.9), (0, 90, math.degrees(math.atan2((b - a).y, (b - a).x))), 18)


def painted_tiles(x0, x1, z0, z1, y, colors, seed, across=9, seam=0xEFE6D6):
    """Glazed square tiles, each hand-painted with a diamond or a flower in one of the other colours."""
    rng, size = random.Random(seed), (x1 - x0) / across
    rows = max(1, round((z1 - z0) / size))
    high = (z1 - z0) / rows
    box(((x0 + x1) / 2, y + 0.012, (z0 + z1) / 2), (x1 - x0, 0.02, z1 - z0), paint(seam, 0.9, kind="plaster"), 0)
    for r in range(rows):
        for c in range(across):
            x, z = x0 + (c + 0.5) * size, z0 + (r + 0.5) * high
            base = colors[(r + c) % 2]
            mark = colors[2 + (r * 2 + c) % (len(colors) - 2)]
            box((x, y - 0.004, z), (size * 0.93, 0.018, high * 0.93), paint(blend(base, 0xFFFFFF, rng.uniform(0, 0.12)), 0.14, kind="varnish"), 0.004)
            ink, w = paint(mark, 0.16, kind="varnish"), min(size, high)
            if (r + c) % 2:
                slab_at = slab([(w * 0.34 * math.cos(a), w * 0.34 * math.sin(a)) for a in np.linspace(0, math.tau, 4, endpoint=False)], 0.004, ink)
                place([slab_at], (x, y - 0.015, z))
            else:
                petals = [(w * (0.2 + 0.16 * math.cos(4 * a)) * math.cos(a), w * (0.2 + 0.16 * math.cos(4 * a)) * math.sin(a)) for a in np.linspace(0, math.tau, 40, endpoint=False)]
                place([slab(petals, 0.004, ink)], (x, y - 0.015, z))


def rusty(color):
    """Chalked tin, rust breaking through in blooms and running down the slope from them."""
    m = Made("tin")
    tone = m.vary(m.mix(natural(color), natural(0xE8E6DC), m.noise(3, 7, (1, 0.25, 1))), m.noise(1.2, 6), 0.16)
    bloom = m.sums("ADD", m.noise(2.4, 9), m.sums("MULTIPLY", m.noise(9, 6, (1, 0.07, 1)), 0.55))
    eaten = m.sums("MULTIPLY", m.sums("SUBTRACT", bloom, 0.88), 7.0, True)
    rust = m.mix((0.16, 0.055, 0.025, 1), (0.36, 0.15, 0.06, 1), m.noise(14, 8))
    return m.finish(m.mix(tone, rust, m.sums("MULTIPLY", eaten, 0.85)), m.sums("ADD", 0.5, m.sums("MULTIPLY", eaten, 0.4)), m.sums("ADD", m.noise(30, 5), eaten), 0.006, 0.5)


def corrugated(line, x0, x1, color, seed):
    """Sheets of rippled tin over a slope of (y, z) points, laid side by side."""
    rng, sheets = random.Random(seed), 4
    for s in range(sheets):
        a, b = x0 + (x1 - x0) * s / sheets - 0.02, x0 + (x1 - x0) * (s + 1) / sheets + 0.02
        slip, lift = rng.uniform(-0.02, 0.03), 0.004 * (s % 2)
        rows = []
        for t in np.linspace(0, 1, 9):
            y, z = between(line, t)
            rows.append([(x, y - slip, z + lift + 0.017 * math.sin((x - x0) * 74) + 0.004 * math.sin(t * 9 + s)) for x in np.linspace(a, b, 74)])
        skin(rows, rusty(blend(color, 0xF0E8DC, rng.uniform(0, 0.2))), closed=False)


# ---------- Tailor: violet striped canvas, bolts of cloth, a dress form and a sewing machine ----------

ROBES = (0xA983FF, 0xE8705C, 0x3FA7B5, 0xF2C14E, 0x5FAF6E, 0xF6EFE0, 0xD85A8A, 0x4A5AA8)


def bolt(at, color, long=0.26, radius=0.045, turn=(0, 90, 0)):
    """A roll of cloth on its card tube, with a loose end."""
    made = cloth(color)
    spiral = [[(radius * (0.8 + 0.2 * a / math.tau / 1.2) * math.cos(a), radius * (0.8 + 0.2 * a / math.tau / 1.2) * math.sin(a), z) for a in np.linspace(0, math.tau * 1.2, 40)] for z in np.linspace(-long / 2, long / 2, 4)]
    place([skin(spiral, made, closed=False), drum((0, 0, 0), radius * 0.8, long, made, sides=22), drum((0, 0, 0), radius * 0.3, long + 0.03, paint(0xC8A878, 0.9, kind="paper"), sides=12)], at, turn)


def hung(at, color, long, wide, seed, turn=0.0):
    """A robe on a hanger: shoulders, sleeves and a skirt that falls in folds."""
    rng, made = random.Random(seed), cloth(color)
    rows = []
    for v in np.linspace(0, 1, 16):
        half = wide * (0.16 + 0.34 * min(1, v / 0.1) ** 0.6 + 0.1 * v)
        folds = 0.02 * v
        rows.append([(half * math.cos(a) * (1 + folds * math.sin(a * 9 + seed)), (0.045 + 0.03 * v) * math.sin(a) * (1 + 0.35 * v * math.sin(a * 7 + seed)), -long * v) for a in np.linspace(0, math.tau, 48, endpoint=False)])
    parts = [skin(rows, made)]
    for s in (-1, 1):
        parts.append(skin([[(s * (wide * 0.46 + 0.1 * v) + 0.045 * math.cos(a) * (1 + v * 0.5), 0.04 * math.sin(a), -0.05 - 0.36 * long * v + 0.02 * math.cos(a) * s) for a in np.linspace(0, math.tau, 18, endpoint=False)] for v in np.linspace(0, 1, 8)], made))
    parts.append(tube([(wide * 0.47 * math.cos(a), 0.068 * math.sin(a), -long * 0.42) for a in np.linspace(0, math.tau, 24, endpoint=False)], 0.012, cloth(rng.choice((0xF2D9A0, 0xF6EFE0))), closed=True))
    parts.append(tube([(0, 0, 0), (0, 0, 0.05), (0.02, 0, 0.075), (0.0, 0, 0.09)], 0.005, iron(STEEL)))
    place(parts, at, (0, 0, turn))


def tailor_back():
    rng = random.Random(41)
    deck(0xA98A6E, rng, 0x6E5A8A)
    boarded(0xE8DCEC, rng, EAVE + 0.12)
    for z, count in ((0.62, 7), (1.0, 6), (1.36, 7)):
        shelf(z, 0.85, 1.92, 0xC9A27A)
        for k in range(count):
            bolt((0.93 + k * 0.145, -0.23, z + 0.062), ROBES[(k * 3 + round(z * 10)) % 8], 0.2, 0.05 + 0.008 * math.sin(k * 5), (90, 0, 0))
        for k in range(count - 2):
            bolt((1.0 + k * 0.145, -0.23, z + 0.145), ROBES[(k * 5 + 2 + round(z * 10)) % 8], 0.2, 0.046, (90, 0, 0))
    # Finished robes on a brass rail, end on to the shopper.
    tube([(1.68, -0.42, 0.26), (1.68, -0.42, 1.72), (1.68, -0.95, 1.72), (1.68, -0.95, 0.26)], 0.014, brass(), smooth=False)
    for k, color in enumerate((0x3FA7B5, 0xF2C14E, 0xE8705C, 0x4A5AA8)):
        hung((1.68, -0.5 - k * 0.13, 1.63), color, 0.95, 0.42, k + 3, 0)
    # The dress form, in the violet robe being fitted.
    form = [turned([(0.1, 0.0), (0.09, 0.02), (0.02, 0.05), (0.018, 0.5)], wood(0x7A5236, "post"), 20)]
    form.append(turned([(0.001, 1.2), (0.03, 1.19), (0.035, 1.12), (0.1, 1.07), (0.135, 1.0), (0.13, 0.9), (0.1, 0.76), (0.13, 0.62), (0.15, 0.52), (0.06, 0.48)], cloth(0xE6D6BC), 32))
    skirt = [[((0.105 + 0.16 * v) * (1 + 0.09 * v * math.sin(a * 8)) * math.cos(a), (0.095 + 0.14 * v) * (1 + 0.09 * v * math.sin(a * 8)) * math.sin(a), 0.76 - 0.6 * v) for a in np.linspace(0, math.tau, 72, endpoint=False)] for v in np.linspace(0, 1, 14)]
    form.append(skin(skirt, cloth(0xA983FF)))
    form.append(turned([(0.108, 0.76), (0.138, 0.9), (0.143, 1.0), (0.108, 1.06)], cloth(0xA983FF), 36))
    form.append(torus((0, 0, 0.765), 0.112, 0.014, cloth(0xF2C14E), sides=30))
    form.append(tube([(-0.1, -0.09, 0.72), (-0.09, -0.12, 0.98), (-0.05, -0.05, 1.11), (0.05, -0.04, 1.11), (0.09, -0.12, 0.96), (0.1, -0.12, 0.62)], 0.009, paint(0xF6E27A, 0.7)))
    place(form, (1.4, -1.36, FLOOR), (0, 0, 20))
    rug = [[(1.42 + 0.33 * r * math.cos(a), -1.36 + 0.3 * r * math.sin(a), FLOOR + 0.006) for a in np.linspace(0, math.tau, 40, endpoint=False)] for r in (0.02, 1)]
    skin(rug, cloth(0x6E4E9A))
    torus((1.42, -1.36, FLOOR + 0.008), 0.29, 0.012, cloth(0xF2D9A0), sides=44)


def tailor_front():
    rng = random.Random(42)
    top = wood(0xB07E52)
    box((1, -1.76, TOP - 0.025), (1.96, 0.42, 0.05), top, 0.012)
    box((1, -1.73, (TOP + FLOOR) / 2 - 0.02), (1.88, 0.34, TOP - FLOOR - 0.06), wood(0x7C5A8E, "post"), 0.01)
    # Violet cloth swagged along the counter, caught up with brass buttons.
    for k in range(5):
        x0, x1 = 0.06 + k * 0.376, 0.06 + (k + 1) * 0.376
        rows = []
        for v in np.linspace(0, 1, 9):
            rows.append([(x0 + (x1 - x0) * u, -1.95 - 0.03 * math.sin(v * math.pi) - 0.012 * math.sin(v * 21), TOP - 0.07 - (0.05 + 0.3 * math.sin(math.pi * u) ** 0.8) * v) for u in np.linspace(0, 1, 15)])
        skin(rows, cloth(0xA983FF if k % 2 == 0 else 0x8E68E0), closed=False)
    for k in range(6):
        ball((0.06 + k * 0.376, -1.965, TOP - 0.08), 0.022, brass(), 3)
        flap((0.035 + k * 0.376, -1.96, TOP - 0.1), (0.085 + k * 0.376, -1.96, TOP - 0.1), 0.36, cloth(0xF2D9A0), "points")
    for y in np.linspace(-1.9, -1.62, 3):
        flap((1.955, y - 0.045, TOP - 0.06), (1.955, y + 0.045, TOP - 0.06), 0.4, cloth(0xA983FF), "scallop")
    # The black sewing machine with its brass wheel, a hem under the needle.
    black = paint(0x1E1C22, 0.12, kind="varnish")
    machine = [box((0, 0, 0.02), (0.34, 0.15, 0.04), wood(0x8A5A34), 0.008), box((0, 0, 0.05), (0.3, 0.11, 0.024), black, 0.008), box((0.1, 0, 0.13), (0.06, 0.07, 0.16), black, 0.022), box((-0.01, 0, 0.205), (0.27, 0.06, 0.06), black, 0.026), box((-0.12, 0, 0.15), (0.045, 0.05, 0.1), black, 0.014)]
    machine += [drum((0.155, 0, 0.19), 0.052, 0.018, brass(), sides=28, turn=(0, 90, 0)), drum((-0.12, 0, 0.09), 0.006, 0.06, iron(STEEL), sides=8), drum((0.05, 0, 0.255), 0.018, 0.05, cloth(0xE8705C), sides=14), box((-0.03, -0.032, 0.205), (0.13, 0.004, 0.018), brass(), 0.001)]
    place(machine, (0.4, WARES - 0.02, TOP), (0, 0, 12))
    skin([[(0.28 + 0.2 * u, -1.79 - 0.18 * v, TOP + 0.045 - 0.05 * v - 0.4 * max(0, v - 0.62) + 0.008 * math.sin(u * 17)) for u in np.linspace(0, 1, 18)] for v in np.linspace(0, 1, 12)], cloth(0xF2C14E), closed=False)
    for k, color in enumerate((0xE8705C, 0x3FA7B5, 0xF2C14E, 0x5FAF6E, 0xD85A8A)):
        x, y = 1.36 + (k % 3) * 0.07, WARES + 0.05 - (k // 3) * 0.075
        drum((x, y, TOP + 0.035), 0.021, 0.055, cloth(color), sides=16)
        for z in (0.006, 0.066):
            drum((x, y, TOP + z), 0.027, 0.01, wood(0xD8B888), sides=16)
    for k, color in enumerate((0x4A5AA8, 0xF6EFE0, 0xD85A8A)):
        place([folded(color, "linen", 0.0, 0.045, 0.1, 0.12, k)], (1.72, WARES - 0.03, TOP + k * 0.046), (0, 0, rng.uniform(-8, 8)))
    shears = [slab([(0, 0), (0.012, 0.0), (0.004, 0.13), (0, 0.13)], 0.004, iron(STEEL)), slab([(0, 0), (-0.012, 0.0), (-0.004, 0.13), (0, 0.13)], 0.004, iron(STEEL)), torus((0.018, 0, -0.03), 0.02, 0.006, paint(0xD0403A, 0.4), (90, 0, 0), 16), torus((-0.018, 0, -0.03), 0.02, 0.006, paint(0xD0403A, 0.4), (90, 0, 0), 16)]
    place(shears, (1.5, -1.83, TOP + 0.008), (90, 0, 40))
    frame(wood(0x6E5088, "post"))
    canopy([(0.03, EAVE + 0.3), (-0.7, EAVE + 0.37), (-2.07, EAVE + 0.03)], (0xA983FF, 0xF3ECDD), 9, 0.2, "points", seed=4, edge=cloth(0x6E4E9A))
    # A great wooden spool of thread and its needle ride on the roof.
    spool = [turned([(0.17, 0), (0.17, 0.035), (0.1, 0.075), (0.1, 0.3), (0.17, 0.34), (0.17, 0.375), (0.03, 0.375)], wood(0xD2A874, "post"), 40)]
    spool += [torus((0, 0, 0.085 + k * 0.0125), 0.112 + 0.004 * math.sin(k * 1.7), 0.0085, cloth(0xE8705C), sides=36) for k in range(17)]
    spool.append(tube([(0.11, -0.03, 0.2), (0.2, -0.14, 0.12), (0.17, -0.34, 0.03), (-0.02, -0.5, -0.0)], 0.0075, cloth(0xE8705C)))
    needle = [limbs([((0, 0, 0), (0, 0, 0.56), 0.004, 0.013)], iron(0xD8DCE0), 10), torus((0, 0, 0.585), 0.018, 0.006, iron(0xD8DCE0), (90, 0, 0), 14)]
    spool += place(needle, (-0.16, -0.12, 0.02), (0, 38, 30))
    place(spool, (1.5, -0.52, EAVE + 0.31), (0, 0, 0), 1.0)


# ---------- Barber: a pink barrel roof, a ring-lit mirror and a red leather chair ----------

def pole(at, high=0.62, radius=0.055, turns=3.0):
    """The turning red, white and blue pole between its chrome caps."""
    parts = []
    bands = (0xC8303A, 0xF8F4EC, 0x2F4E9E, 0xF8F4EC)
    for b, color in enumerate(bands):
        a0 = b * math.tau / 4
        rows = [[(radius * math.cos(a0 + a + z * turns * math.tau / high / 2), radius * math.sin(a0 + a + z * turns * math.tau / high / 2), z) for a in np.linspace(0, math.tau / 4, 8)] for z in np.linspace(0, high, 40)]
        parts.append(skin(rows, paint(color, 0.15, kind="varnish"), closed=False))
    chrome = iron(0xD8DCE0)
    for z, s in ((0, -1), (high, 1)):
        parts.append(turned([(radius * 1.25, z), (radius * 1.25, z + s * 0.04), (radius * 0.8, z + s * 0.075), (0.001, z + s * 0.1)], chrome, 28))
    parts.append(ball((0, 0, high + 0.13), 0.04, paint(0xFFF3DC, 0.4, 0, 1.6), 3))
    return place(parts, at)


def barber_back():
    rng = random.Random(51)
    tiles = [[], []]
    n = 9
    for r in range(n):
        for c in range(n):
            tiles[(r + c) % 2].append(((0.03 + (c + 0.5) * 1.94 / n, -0.03 - (r + 0.5) * 1.94 / n, FLOOR - 0.01), (1.94 / n - 0.006, 1.94 / n - 0.006, 0.03)))
    bricks(tiles[0], paint(0xF4EFE6, 0.14, kind="varnish"), 0.003)
    bricks(tiles[1], paint(0x35323A, 0.14, kind="varnish"), 0.003)
    box((1, -1, FLOOR / 2 - 0.02), (1.96, 1.96, FLOOR - 0.03), paint(0xE7C6CC, 0.85, kind="plaster"), 0.01)
    box((1, -0.08, (FLOOR + EAVE) / 2), (1.86, 0.05, EAVE - FLOOR), paint(0xFBE6E8, 0.8, kind="plaster"), 0.01)
    size = 1.86 / 14
    glazed = [[], [], []]
    for r in range(8):
        for c in range(14):
            pick = 0 if r == 7 else (1 if (r + c) % 9 == 0 else 2)
            glazed[pick].append(((0.07 + (c + 0.5 * (1 + r % 2) - 0.25) * size, -0.112, FLOOR + (r + 0.5) * 0.115), (size - 0.009, 0.014, 0.106)))
    for entries, color in zip(glazed, (0xE86A9C, 0xFFB4D0, 0xF8F1EC)):
        bricks(entries, paint(color, 0.1, kind="varnish"), 0.004)
    # The mirror, silvered glass in a pink frame ringed by bulbs.
    mirror = [drum((0, 0, 0), 0.27, 0.03, paint(0xE86A9C, 0.3, kind="varnish"), sides=48, turn=(90, 0, 0)), drum((0, -0.018, 0), 0.225, 0.008, paint(0xC4D4D8, 0.06, 0.95), sides=48, turn=(90, 0, 0))]
    mirror += [ball((0.247 * math.cos(a), -0.028, 0.247 * math.sin(a)), 0.02, paint(0xFFE9C0, 0.4, 0, 4.0), 2) for a in np.linspace(0, math.tau, 14, endpoint=False)]
    place(mirror, (1.3, -0.13, 1.38))
    shelf(1.0, 0.9, 1.88, 0xF4EFE6, -0.21, 0.17)
    for k, color in enumerate((0x3F8FA8, 0xE8B04A, 0x6FAF7A, 0xC8506A, 0xF0E4D0, 0x4A5AA8, 0xE8B04A)):
        bottle((0.96 + k * 0.135, -0.21 + rng.uniform(-0.02, 0.02), 1.015), color, rng.uniform(0.8, 1.05), 0xD8DCE0)
    # Towels, rolled and stacked under the shelf.
    shelf(0.68, 1.0, 1.88, 0xF4EFE6, -0.22, 0.2)
    for r in range(2):
        for k in range(6 - r):
            bolt((1.08 + k * 0.135 + r * 0.067, -0.22, 0.75 + r * 0.095), (0xF8F4EC, 0xFFB4D0, 0xBFE0E4)[(k + r) % 3], 0.18, 0.048, (90, 0, 0))
    red, chrome = paint(0xB8262E, 0.32, kind="leather"), iron(0xD8DCE0)
    seat = [turned([(0.2, 0), (0.2, 0.02), (0.13, 0.045), (0.045, 0.06), (0.045, 0.26), (0.1, 0.28)], chrome, 36), box((0, 0, 0.33), (0.36, 0.36, 0.1), red, 0.045), torus((0, 0, 0.29), 0.165, 0.014, chrome, sides=36)]
    seat += place([box((0, 0, 0.2), (0.34, 0.08, 0.42), red, 0.038), box((0, 0.012, 0.47), (0.2, 0.07, 0.12), red, 0.034), box((0, 0.045, 0.2), (0.3, 0.012, 0.36), chrome, 0.004)] + [box((x, -0.043, 0.2), (0.008, 0.004, 0.36), paint(0x8A1A22, 0.5), 0) for x in (-0.09, 0, 0.09)], (0, 0.19, 0.36), (-14, 0, 0))
    for s in (-1, 1):
        seat += [box((s * 0.205, -0.01, 0.47), (0.05, 0.3, 0.035), red, 0.016), tube([(s * 0.205, 0.12, 0.45), (s * 0.205, 0.12, 0.33), (s * 0.17, 0.1, 0.3)], 0.012, chrome), tube([(s * 0.205, -0.12, 0.45), (s * 0.205, -0.13, 0.33), (s * 0.17, -0.1, 0.3)], 0.012, chrome)]
    seat += [tube([(-0.09, -0.17, 0.29), (-0.09, -0.27, 0.16), (-0.09, -0.32, 0.12)], 0.011, chrome), tube([(0.09, -0.17, 0.29), (0.09, -0.27, 0.16), (0.09, -0.32, 0.12)], 0.011, chrome), box((0, -0.33, 0.12), (0.24, 0.08, 0.018), chrome, 0.006)]
    place(seat, (1.42, -0.95, FLOOR), (0, 0, 52), 1.08)


def barber_front():
    pink, cream = wood(0xF08AB4, "post"), wood(0xFBEFE6, "post")
    box((1, -1.73, (TOP + FLOOR) / 2 - 0.03), (1.88, 0.36, TOP - FLOOR - 0.05), pink, 0.01)
    for k in range(5):
        x = 0.06 + (k + 0.5) * 0.376
        box((x, -1.915, (TOP + FLOOR) / 2 - 0.03), (0.32, 0.02, 0.56), cream, 0.008)
        box((x, -1.926, (TOP + FLOOR) / 2 - 0.03), (0.25, 0.018, 0.48), pink, 0.012)
    box((1.945, -1.73, (TOP + FLOOR) / 2 - 0.03), (0.02, 0.28, 0.54), cream, 0.008)
    box((1, -1.76, TOP - 0.02), (1.96, 0.44, 0.045), paint(0xECE8E4, 0.12, kind="stone"), 0.014)
    # Combs standing in blue water, a shaving bowl with its brush, and the scissors.
    jar_ = [drum((0, 0, 0.075), 0.048, 0.15, paint(0x4AA8D8, 0.08, kind="varnish"), sides=24), drum((0, 0, 0.155), 0.052, 0.014, iron(0xD8DCE0), sides=24)]
    jar_ += [box((x, y, 0.2), (0.022, 0.008, 0.12), paint(c, 0.4), 0.003, (0, t, 0)) for x, y, c, t in ((-0.02, 0.01, 0x2E2A32, -8), (0.005, -0.012, 0xE8D8B0, 5), (0.026, 0.012, 0xC8303A, 12))]
    place(jar_, (0.3, WARES, TOP + 0.002))
    turned_bowl = turned([(0.03, 0), (0.035, 0.01), (0.062, 0.045), (0.068, 0.06), (0.06, 0.06), (0.03, 0.025), (0.001, 0.022)], paint(0xF4F0E8, 0.12, kind="varnish"), 28)
    foam_ = ball((0, 0, 0.055), 0.05, paint(0xFFFFFF, 0.8), 3, (1, 1, 0.45))
    brush = [turned([(0.016, 0), (0.02, 0.03), (0.012, 0.05), (0.02, 0.065), (0.024, 0.1), (0.012, 0.115)], paint(0xE6D2AC, 0.7), 18)]
    place([turned_bowl, foam_] + place(brush, (0.02, 0, 0.055), (0, 52, 30)), (1.5, WARES - 0.02, TOP + 0.002), scale=1.15)
    for x, z, color in ((1.66, 0.045, 0xF8F4EC), (1.755, 0.045, 0xFFB4D0), (1.708, 0.125, 0xF8F4EC)):
        bolt((x, WARES, TOP + z), color, 0.24, 0.045, (90, 0, 8))
    for k, color in enumerate((0x3F8FA8, 0xE8B04A)):
        bottle((0.46 + k * 0.1, WARES + 0.03, TOP + 0.002), color, 1.1, 0xD8DCE0)
    snips = [slab([(0, 0), (0.01, 0.0), (0.003, 0.11), (0, 0.11)], 0.004, iron(0xD8DCE0)), slab([(0, 0), (-0.01, 0.0), (-0.003, 0.11), (0, 0.11)], 0.004, iron(0xD8DCE0)), torus((0.017, 0, -0.026), 0.018, 0.0045, iron(0xD8DCE0), (90, 0, 0), 16), torus((-0.017, 0, -0.026), 0.018, 0.0045, iron(0xD8DCE0), (90, 0, 0), 16)]
    place(snips, (1.36, -1.86, TOP + 0.008), (90, 0, -35))
    posts = paint(0xFBF2EA, 0.35, kind="varnish")
    limbs([((x, y, FLOOR), (x, y, EAVE), 0.036, 0.036) for x in (0.06, 1.94) for y in (-0.06, -1.94)], posts, 16)
    for x in (0.06, 1.94):
        for z in (FLOOR + 0.05, TOP + 0.1, EAVE - 0.08):
            torus((x, -1.94, z), 0.04, 0.01, brass(), sides=20)
    # The vault: striped cloth bent over hoops, with half-round ends.
    line = [(-1 + 1.06 * math.cos(a), EAVE + 0.46 * math.sin(a)) for a in np.linspace(0, math.pi, 25)]
    canopy(line, (0xF78CB8, 0xFBF3EA), 11, 0.17, "scallop", sag=0.0, seed=9)
    end = [[(2.05, -1 + 1.04 * s * math.cos(a), EAVE + 0.45 * s * math.sin(a)) for a in np.linspace(0, math.pi, 25)] for s in (0.02, 0.5, 1)]
    skin(end, cloth(0xFBF3EA), closed=False)
    for k in range(5):
        a = math.pi * (k + 0.5) / 5
        fan = [[(2.056, -1 + 1.0 * s * math.cos(a + d), EAVE + 0.43 * s * math.sin(a + d)) for d in np.linspace(-0.16, 0.16, 5)] for s in (0.24, 0.95)]
        skin(fan, cloth(0xF78CB8), closed=False)
    drum((2.066, -1, EAVE + 0.1), 0.085, 0.02, brass(), sides=30, turn=(0, 90, 0))
    for x in np.linspace(-0.05, 2.05, 5):
        tube([(x, y, z + 0.012) for y, z in line], 0.011, cloth(0xE86A9C))
    pole((1.97, -2.06, 1.16), 0.56, 0.058)
    box((1.96, -2.0, 1.46), (0.03, 0.09, 0.05), iron(0xD8DCE0), 0.008)


# ---------- Hats: a mint tent over a wall of straw ----------

def hat(at, kind, color, band, turn=(0, 0, 0), size=1.0):
    """A straw or felt hat with its crown up: sun hat, boater, fedora, bucket, bowler or cone."""
    made = paint(color, 0.9, kind="cloth")
    if kind == "sun":
        brim = [[((0.09 + 0.15 * v) * math.cos(a), (0.09 + 0.15 * v) * math.sin(a), 0.02 - 0.028 * v ** 2 + 0.013 * v * math.sin(a * 5)) for a in np.linspace(0, math.tau, 64, endpoint=False)] for v in np.linspace(0, 1, 9)]
        parts = [skin(brim, made), turned([(0.092, 0.018), (0.088, 0.07), (0.07, 0.105), (0.03, 0.12), (0.001, 0.122)], made, 40)]
    elif kind == "boater":
        parts = [turned([(0.0, 0.012), (0.18, 0.012), (0.18, 0.0), (0.09, 0.0), (0.09, 0.085), (0.001, 0.088)], made, 44)]
    elif kind == "fedora":
        brim = [[((0.08 + 0.085 * v) * math.cos(a) * 1.1, (0.08 + 0.085 * v) * math.sin(a), 0.016 + 0.022 * v * abs(math.cos(a)) ** 3 - 0.014 * v * max(0, -math.sin(a))) for a in np.linspace(0, math.tau, 48, endpoint=False)] for v in np.linspace(0, 1, 6)]
        crown = [[(r * math.cos(a) * 1.12, r * math.sin(a), z - 0.026 * math.exp(-(math.sin(a) * r / 0.03) ** 2) * top) for a in np.linspace(0, math.tau, 48, endpoint=False)] for r, z, top in ((0.082, 0.012, 0), (0.078, 0.06, 0), (0.07, 0.1, 0.1), (0.05, 0.118, 0.8), (0.02, 0.118, 1), (0.001, 0.118, 1))]
        parts = [skin(brim, made), skin(crown, made)]
    elif kind == "bucket":
        parts = [turned([(0.15, -0.045), (0.098, 0.02), (0.085, 0.1), (0.07, 0.112), (0.001, 0.114)], made, 40)]
        parts += [torus((0, 0, z), r, 0.0025, paint(blend(color, 0x2A2A2A, 0.4), 0.9), sides=36) for z, r in ((-0.03, 0.14), (-0.012, 0.126), (0.006, 0.112))]
    elif kind == "bowler":
        parts = [turned([(0.13, 0.03), (0.138, 0.036), (0.13, 0.014), (0.088, 0.004), (0.088, 0.05), (0.075, 0.095), (0.04, 0.118), (0.001, 0.123)], made, 40)]
    else:
        parts = [turned([(0.2, 0.0), (0.1, 0.075), (0.001, 0.16)], made, 40)]
        parts += [torus((0, 0, 0.16 * (1 - r / 0.2) ** 1.05), r, 0.003, paint(blend(color, 0x6A4A20, 0.4), 0.9), sides=36) for r in np.linspace(0.03, 0.19, 9)]
    if band is not None and kind != "cone":
        parts.append(turned([(0.0925 if kind != "fedora" else 0.09, 0.018), (0.0925 if kind != "fedora" else 0.088, 0.045)], cloth(band), 40))
    return place(parts, at, turn, size)


def hats_back():
    rng = random.Random(61)
    deck(0xC2A680, rng)
    wall = [((0.1 + k * 0.0465, -0.09, FLOOR), (0.1 + k * 0.0465, -0.09, EAVE)) for k in range(40)]
    for i, tone in enumerate((0xD6B772, 0xC6A25C, 0xE0C688)):
        rods(wall[i::3], 0.022, paint(tone, 0.5, kind="post"), 8)
    for z in (0.62, 1.28, 1.92):
        tube([(0.08, -0.12, z), (1.0, -0.12, z + 0.005), (1.94, -0.12, z)], 0.012, paint(0xB89868, 0.9, kind="cloth"))
    kinds = (("sun", 0xE8CD8C, 0x5FD3B0), ("fedora", 0x8A6A4A, 0x2E2A2A), ("boater", 0xEAD9A4, 0x2F4E9E), ("bucket", 0xE8705C, None), ("cone", 0xD9BC78, None), ("bowler", 0x3A3440, 0x5FD3B0), ("sun", 0xF4ECD8, 0xE8705C), ("fedora", 0xEADCC0, 0x4A7A5A))
    for k, (kind, color, band) in enumerate(kinds):
        x, z = 0.72 + (k % 4) * 0.35, (1.52, 1.02)[k // 4]
        drum((x, -0.13, z + 0.06), 0.01, 0.12, wood(0x7A5A3A), sides=8, turn=(90, 0, 0))
        hat((x + rng.uniform(-0.02, 0.02), -0.145, z), kind, color, band, (62, 0, rng.uniform(-7, 7)), 0.98)
    # A tall mirror leaning on its stand, to see oneself in.
    glassy = [box((0, 0, 0.55), (0.42, 0.03, 1.06), wood(0xA8764A, "post"), 0.016), box((0, -0.018, 0.55), (0.35, 0.008, 0.98), paint(0xC4D4D8, 0.05, 0.95), 0.002), limbs([((x, 0.03, 0.95), (x * 1.1, 0.3, 0.0), 0.014, 0.014) for x in (-0.17, 0.17)], wood(0x8A5E3A, "post"))]
    place(glassy, (1.5, -0.72, FLOOR), (-7, 0, 38))
    # Hat boxes, stacked.
    z = FLOOR
    for r, h, c in ((0.17, 0.15, 0x5FD3B0), (0.145, 0.13, 0xF6EFE0), (0.12, 0.12, 0xF2B8A0)):
        drum((1.72, -1.32, z + h / 2), r, h, paint(c, 0.8, kind="paper"), sides=36, bevel=0.005)
        drum((1.72, -1.32, z + h - 0.01), r + 0.008, 0.045, paint(blend(c, 0x3A5A50, 0.25), 0.8, kind="paper"), sides=36, bevel=0.005)
        tube([(1.72 - r, -1.32, z + h + 0.016), (1.72, -1.32, z + h + 0.018), (1.72 + r, -1.32, z + h + 0.016)], 0.008, cloth(0xE8705C))
        z += h
    hat((1.72, -1.32, z + 0.02), "boater", 0xEAD9A4, 0xE8705C)


def hats_front():
    rng = random.Random(62)
    for x in (0.28, 1.0, 1.72):
        barrel((x, -1.74, 0.54))
        drum((x, -1.74, (FLOOR + 0.54) / 2), 0.17, 0.54 - FLOOR, paint(0x9A8E84, 0.9, kind="stone"), sides=26, bevel=0.012)
    top = [[(x, -1.755 + s * (0.225 + 0.02 * math.sin(x * 5 + s) + 0.012 * math.sin(x * 13)), TOP - 0.05 + 0.006 * math.sin(x * 7)) for x in np.linspace(0.02, 1.98, 40)] for s in (-1, -0.4, 0.3, 1)]
    board = skin(top, wood(0xC2A888), closed=False)
    thick = board.modifiers.new("thick", "SOLIDIFY")
    thick.thickness, thick.offset = 0.065, 1
    # Bleached driftwood nailed across the front, no two pieces alike.
    for z in np.linspace(0.34, 0.86, 5):
        a, b = 0.06 + rng.uniform(-0.03, 0.05), 1.94 + rng.uniform(-0.05, 0.03)
        h = rng.uniform(0.075, 0.1)
        rows = [[(a + (b - a) * u, -1.945 - 0.012 * math.sin(u * 9 + z * 7), z + 0.02 * math.sin(u * 4 + z * 20) + v * h / 2 * (1 - 0.35 * abs(2 * u - 1) ** 6)) for u in np.linspace(0, 1, 30)] for v in (-1, -0.5, 0, 0.5, 1)]
        plank = skin(rows, wood(blend(0xCBB69C, 0x8E8478, rng.uniform(0, 0.6))), closed=False)
        plank.modifiers.new("thick", "SOLIDIFY").thickness = 0.026
    bricks([((1.96, -1.9 + k * 0.105, 0.6), (0.026, 0.085, rng.uniform(0.5, 0.62))) for k in range(4)], wood(0xBFAA90, "post"), 0.008)
    # The tree of sunglasses.
    drum((0.32, WARES, TOP + 0.012), 0.085, 0.02, wood(0x7A5236), sides=28, bevel=0.004)
    drum((0.32, WARES, TOP + 0.2), 0.013, 0.38, wood(0x7A5236, "post"), sides=12)
    for k in range(5):
        z, a = TOP + 0.1 + k * 0.068, math.radians(-38 + 9 * math.sin(k * 4))
        shade, rim = paint((0x2A2430, 0x2E6E6A, 0x8A3A2A, 0x2A2430, 0x3A4A8A)[k], 0.05, kind="varnish"), paint((0xE8705C, 0x2A2430, 0xF2C14E, 0x5FD3B0, 0xF6EFE0)[k], 0.3)
        pair = [torus((s * 0.036, 0, 0), 0.026, 0.0055, rim, (90, 0, 0), 20) for s in (-1, 1)] + [drum((s * 0.036, 0, 0), 0.026, 0.005, shade, sides=20, turn=(90, 0, 0)) for s in (-1, 1)]
        pair += [tube([(-0.012, 0, 0.004), (0, -0.004, 0.012), (0.012, 0, 0.004)], 0.004, rim)] + [tube([(s * 0.062, 0, 0.004), (s * 0.066, 0.05, 0.002)], 0.0035, rim) for s in (-1, 1)]
        place(pair, (0.32 + 0.05 * math.cos(a - math.pi / 2), WARES + 0.05 * math.sin(a - math.pi / 2), z), (0, 0, math.degrees(a) + 38))
    for x, kind, color, band in ((0.6, "bowler", 0x4A3A34, 0xD8A440), (1.42, "sun", 0xEBD39A, 0xE8705C), (1.77, "fedora", 0x5E7A8A, 0x2A2430)):
        turned_ = turned([(0.055, 0), (0.05, 0.014), (0.016, 0.03), (0.016, 0.08), (0.06, 0.1), (0.07, 0.14)], wood(0xB98A58, "post"), 26)
        place([turned_], (x, WARES + 0.01, TOP + 0.004))
        hat((x, WARES + 0.01, TOP + 0.12), kind, color, band, (0, 0, rng.uniform(-30, 30)), 0.95)
    limbs([((x, y, FLOOR), (x, y, EAVE + 0.02), 0.04, 0.034) for x in (0.06, 1.94) for y in (-0.06, -1.94)], wood(0xBFA78C, "post"), 9)
    # The tent: eight gores drawn up to a pole, sagging between their ropes.
    peak, half = Vector((1, -1, EAVE + 0.62)), 1.08
    rim = [Vector((1 + half * x, -1 + half * y, EAVE + 0.02 * abs(x * y))) for x, y in ((-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0))]
    gores = []
    for a, b in zip(rim, rim[1:] + rim[:1]):
        gores += [(a, a.lerp(b, 0.5)), (a.lerp(b, 0.5), b)]
    for k, (a, b) in enumerate(gores):
        made = cloth(0x5FD3B0 if k % 2 == 0 else 0xF6F0E0)
        rows = []
        for t in np.linspace(0.015, 1, 20):
            row = []
            for u in np.linspace(0, 1, 8):
                foot = a.lerp(b, u)
                p = peak.lerp(foot, t)
                row.append((p.x, p.y, peak.z + (foot.z - peak.z) * t ** 0.68 - 0.02 * math.sin(math.pi * u) * t))
            rows.append(row)
        skin(rows, made, closed=False)
        out = Vector((a.x + b.x - 2, a.y + b.y + 2, 0)).normalized() * 0.03
        flap(a, b, 0.17, made, "scallop", out, seed=k)
    tube([tuple(p) for p in rim] + [tuple(rim[0])], 0.013, cloth(0xE8705C), smooth=False)
    limbs([(tuple(peak - Vector((0, 0, 0.1))), tuple(peak + Vector((0, 0, 0.28))), 0.02, 0.014)], wood(0x9A6B42, "post"))
    ball(tuple(peak + Vector((0, 0, 0.3))), 0.03, brass(), 3)
    wave = [[(1 + 0.02 + 0.32 * u, -1 - 0.32 * u * 0.35 + 0.03 * math.sin(u * 8), peak.z + 0.25 - v * 0.16 * (1 - u) - 0.05 * u) for u in np.linspace(0, 1, 16)] for v in np.linspace(0, 1, 6)]
    skin(wave, cloth(0xE8705C), closed=False)


# ---------- Surf: a blue plank shack under a tin roof, with a board tied on top ----------

def surfboard(long, wide, color, stripe, fins=1, nose=0.62):
    """A board standing on its tail, deck to the south: foam and glass with a stringer and a painted band."""
    outline, thick = [], 0.032
    for v in np.linspace(0, 1, 34):
        half = wide / 2 * (math.sin(math.pi * v ** nose) ** 0.55 if 0 < v < 1 else 0.0) * (1.0 if v > 0.08 else 0.62 + 0.38 * v / 0.08)
        outline.append((max(half, 0.012 if v < 0.02 else 0.003), v * long, 0.05 * (max(0, v - 0.75) / 0.25) ** 2 * long / 1.6))
    rows = [[(half * math.cos(a), -thick * math.sin(a) * (0.45 + 0.55 * math.sin(math.pi * min(1, 0.12 + 0.85 * z / long))) - lift, z) for a in np.linspace(0, math.tau, 26, endpoint=False)] for half, z, lift in outline]
    parts = [skin(rows, paint(color, 0.14, kind="varnish"), caps=True)]
    band = [[(half * 0.965 * u, -thick * math.sqrt(max(0, 1 - (0.965 * u) ** 2)) * (0.45 + 0.55 * math.sin(math.pi * min(1, 0.12 + 0.85 * z / long))) - lift - 0.0025, z) for u in np.linspace(-1, 1, 15)] for half, z, lift in outline]
    parts.append(skin([band[i] for i in range(19, 25)], paint(stripe, 0.14, kind="varnish"), closed=False))
    parts.append(skin([band[i] for i in range(7, 10)], paint(stripe, 0.14, kind="varnish"), closed=False))
    parts.append(tube([(0, -thick * (0.45 + 0.55 * math.sin(math.pi * min(1, 0.12 + 0.85 * z / long))) - lift - 0.002, z) for _, z, lift in outline[1:-1:3]], 0.0035, paint(0x6A4A2A, 0.4)))
    for k in range(fins):
        x = 0 if fins == 1 else (k - (fins - 1) / 2) * wide * 0.3
        parts.append(place([slab([(0, 0), (0.09, 0.02), (0.03, 0.12)], 0.008, paint(0x2A2A30, 0.3), 0.002)], (x, 0.03, 0.1), (0, 0, 90))[0])
    return parts


def surf_back():
    rng = random.Random(71)
    deck(0x9A9088, rng)
    boarded(0x5F9FB0, rng, EAVE + 0.16, wide=0.155)
    # Boards for hire in their rack, in the colours the shop sells.
    rack = wood(0x8E6E50)
    bricks([((1.32, -0.3, 0.33), (1.1, 0.24, 0.05)), ((1.32, -0.2, 1.32), (1.1, 0.05, 0.05))], rack, 0.008)
    for k, (color, stripe, long, wide, fins) in enumerate(((0xB6E35A, 0x2E5A3A, 1.46, 0.27, 3), (0xF0813E, 0xF8D25A, 1.62, 0.3, 1), (0x2F7FB8, 0xF6EFE0, 1.38, 0.28, 3), (0xF6EFE0, 0xD0403A, 1.54, 0.26, 1))):
        place(surfboard(long, wide, color, stripe, fins), (0.94 + k * 0.265, -0.33, 0.35), (-6, rng.uniform(-3, 3), rng.uniform(-10, 10)))
    # A wetsuit dripping dry on a rail.
    limbs([((1.8, -0.75, FLOOR), (1.8, -0.75, 1.7), 0.018, 0.016), ((1.8, -1.35, FLOOR), (1.8, -1.35, 1.7), 0.018, 0.016), ((1.8, -0.7, 1.68), (1.8, -1.4, 1.68), 0.016, 0.016)], wood(0x8E6E50, "post"))
    suit, trim_ = paint(0x26283A, 0.5, kind="leather"), paint(0x3FA7B5, 0.5, kind="leather")
    body = [skin([[(w * math.cos(a), 0.05 * math.sin(a), z) for a in np.linspace(0, math.tau, 24, endpoint=False)] for w, z in ((0.05, 0), (0.15, -0.04), (0.16, -0.12), (0.125, -0.3), (0.13, -0.44), (0.135, -0.5))], suit)]
    for s in (-1, 1):
        body.append(limbs([((s * 0.13, 0, -0.06), (s * 0.24, 0, -0.42), 0.05, 0.032)], suit, 14))
        body.append(limbs([((s * 0.07, 0, -0.46), (s * 0.09, 0.0, -0.98), 0.066, 0.038)], suit, 14))
        body.append(limbs([((s * 0.135, -0.004, -0.06), (s * 0.128, -0.004, -0.46), 0.026, 0.026)], trim_, 8))
    place(body, (1.8, -1.05, 1.66), (0, 0, 78))
    for k, color in enumerate((0xF0813E, 0xF6EFE0, 0x3FA7B5)):
        place([folded(color, "linen", 0, 0.06, 0.13, 0.16, k + 9)], (1.62, -0.5, FLOOR + 0.02 + k * 0.062), (0, 0, k * 7))


def surf_front():
    rng = random.Random(72)
    # A counter knocked up from fish crates.
    for k in range(4):
        x = 0.27 + k * 0.487
        for z in (0.44, 0.76):
            crate((x, -1.74, z), 0.44 if z < 0.5 else 0.43, rng.uniform(-3, 3))
    for k in range(4):
        box((0.27 + k * 0.487, -1.74, 0.6), (0.42, 0.4, 0.75), 0x2E2620, 0)
    for y in (-1.87, -1.735, -1.6):
        box((1 + rng.uniform(-0.02, 0.02), y, TOP - 0.02), (1.99, 0.128, 0.04), wood(rng.choice((0x7FA8AE, 0xA8B4AC, 0x8E9A98))), 0.007)
    rope = paint(0xE0CFA8, 0.95, kind="cloth")
    tube([(0.04, -1.98, 0.62), (0.4, -2.0, 0.52), (0.95, -2.0, 0.6), (1.4, -2.0, 0.5), (1.97, -1.98, 0.62)], 0.017, rope)
    for x, c in ((0.42, 0xE8705C), (0.95, 0xF6EFE0), (1.45, 0xF2C14E)):
        ball((x, -2.02, 0.5), 0.07, paint(c, 0.35, kind="varnish"), 3, (0.85, 0.85, 1.15))
    # Wax, fins, a leash and a shaper's model board.
    for k, (c, x, y) in enumerate(((0xF6B8C8, 1.36, 0.03), (0xBFE0B0, 1.44, -0.04), (0xF6E6B0, 1.4, 0.0))):
        drum((x, WARES + y, TOP + 0.02 + 0.035 * (k == 2)), 0.042, 0.035, paint(c, 0.5, kind="wax"), sides=26, bevel=0.007)
    for k, c in enumerate((0x2A2A30, 0xF0813E, 0x3FA7B5)):
        place([slab([(0, 0), (0.11, 0.0), (0.12, 0.03), (0.055, 0.14), (0.035, 0.14)], 0.01, paint(c, 0.2, kind="varnish"), 0.003)], (0.56 + k * 0.055, WARES + 0.03, TOP), (0, 0, 24))
    for k in range(4):
        torus((1.62 + k * 0.004, WARES - 0.01, TOP + 0.012 + k * 0.016), 0.065 - k * 0.004, 0.009, paint(0x2F7FB8, 0.4), sides=30)
    place(surfboard(0.46, 0.12, 0xE8C48A, 0xA83A2E), (0.12, WARES + 0.02, TOP + 0.055), (0, 90, 8))
    limbs([((0.2, WARES, TOP), (0.2, WARES, TOP + 0.03), 0.03, 0.03), ((0.44, WARES + 0.03, TOP), (0.44, WARES + 0.03, TOP + 0.03), 0.03, 0.03)], wood(0x6A4A30), 8)
    turned_ = turned([(0.001, 0), (0.06, 0.005), (0.075, 0.03), (0.06, 0.055), (0.02, 0.07), (0.0, 0.07)], paint(0xF0DCC0, 0.3, kind="wax"), 28)
    place([turned_], (1.84, WARES, TOP + 0.002), (0, 0, 0), 1.1)
    frame(wood(0x6E8E96, "post"), EAVE, EAVE + 0.2, 0.04)
    corrugated([(0.1, EAVE + 0.34), (-2.12, EAVE + 0.05)], -0.08, 2.08, 0x9FC0C4, 7)
    # Faded cloth pegged along the front edge and round the corner.
    for k in range(9):
        a, b = -0.06 + k * 0.236, -0.06 + (k + 1) * 0.236
        flap((a, -2.09, EAVE + 0.045), (b, -2.09, EAVE + 0.045), 0.21, cloth(0x4E9FB4 if k % 2 == 0 else 0xF1ECDF), "waves", (0, -0.04, 0), seed=k)
    for k in range(8):
        y0, y1 = 0.06 - k * 0.27, 0.06 - (k + 1) * 0.27
        flap((2.07, y0, EAVE + 0.33 - k * 0.0348), (2.07, y1, EAVE + 0.33 - (k + 1) * 0.0348), 0.17, cloth(0xF1ECDF if k % 2 == 0 else 0x4E9FB4), "waves", (0.04, 0, 0), seed=k + 20)
    # The old wooden longboard lashed to the roof.
    slope = math.degrees(math.atan2(0.29, 2.22))
    board = surfboard(1.75, 0.42, 0xC98A4E, 0xF3E9D2, 0, 0.7)
    place(board, (0, 0, 0), (-90, 0, 0))
    place(board, (0, 0, 0), (0, 0, 72))
    place(board, (0.22, -0.92, EAVE + 0.26), (slope, 0, 0))
    for x in (0.55, 1.45):
        tube([(x, -0.35, EAVE + 0.27), (x - 0.04, -0.62, EAVE + 0.3), (x - 0.1, -0.9, EAVE + 0.24), (x - 0.13, -1.12, EAVE + 0.17)], 0.011, rope)


# ---------- Lightning Café: pouring blue awning, copper machine, neon bolt ----------

BOLT = ((0.05, 0.5), (-0.2, 0.19), (-0.035, 0.19), (-0.1, -0.08), (0.2, 0.28), (0.035, 0.28), (0.13, 0.5))


def cafe_back():
    rng = random.Random(81)
    deck(0x8E6A50, rng, 0x4F7E96)
    boarded(0xF2E8D6, rng, EAVE + 0.08, wide=0.1)
    # A slate with the day's drinks chalked up as little pictures.
    slate = [box((0, 0, 0), (0.5, 0.025, 0.4), paint(0x2E3638, 0.8, kind="stone"), 0.004)]
    slate += [box((0, -0.005, s * 0.21), (0.54, 0.035, 0.03), wood(0xB98A58), 0.005) for s in (-1, 1)] + [box((s * 0.26, -0.005, 0), (0.03, 0.035, 0.44), wood(0xB98A58, "post"), 0.005) for s in (-1, 1)]
    chalk = paint(0xF4F0E4, 0.95, kind="paper")
    for k, z in enumerate((0.11, 0.0, -0.11)):
        slate.append(tube([(-0.19, -0.016, z + 0.03), (-0.185, -0.016, z - 0.02), (-0.145, -0.016, z - 0.02), (-0.14, -0.016, z + 0.03), (-0.19, -0.016, z + 0.03)], 0.0035, chalk))
        slate.append(tube([(-0.08 + 0.02 * i, -0.016, z + 0.012 * math.sin(i * 2.3 + k)) for i in range(9)], 0.003, chalk))
        slate.append(tube([(0.14, -0.016, z), (0.17, -0.016, z + 0.02), (0.2, -0.016, z)], 0.0035, chalk))
    place(slate, (1.0, -0.14, 1.52))
    for z in (0.98, 1.32):
        shelf(z, 1.32, 1.92, 0x8A5E3C)
        for k in range(4):
            if (k + round(z * 10)) % 3:
                cup((1.4 + k * 0.145, -0.23, z + 0.014), (0x7FD8FF, 0xF6EFE0, 0xF2C14E, 0xE8705C)[(k + round(z)) % 4], 1.15)
            else:
                jar((1.4 + k * 0.145, -0.23, z + 0.014), (0x4A2E20, 0x7A4A2A)[k % 2], 1.05)
    box((1.62, -0.24, 0.62), (0.58, 0.28, 0.68), wood(0x5F9FB8, "post"), 0.012)
    # Sacks of beans, one open.
    for x, y, r, turn in ((1.55, -0.86, 0.19, 0), (1.76, -1.2, 0.175, 50), (1.42, -1.22, 0.16, 110)):
        opened = turn == 50
        rows = [[(r * w * (math.cos(a) + 0.12 * math.cos(3 * a + turn)), r * w * (math.sin(a) + 0.12 * math.sin(3 * a)), z) for a in np.linspace(0, math.tau, 40, endpoint=False)] for w, z in ((0.75, 0), (1.05, 0.05), (1.1, 0.17), (0.98, 0.31), (0.85, 0.38) if opened else (0.5, 0.39), (0.98, 0.42) if opened else (0.2, 0.43), (0.88, 0.37) if opened else (0.3, 0.5), (0.7, 0.36) if opened else (0.02, 0.52))]
        place([skin(rows, paint(0xC2A070, 0.95, kind="cloth"))], (x, y, FLOOR))
        if opened:
            drum((x, y, FLOOR + 0.36), r * 0.9, 0.02, paint(0x4A2E20, 0.6), sides=26)
            spots = [(rng.uniform(0, math.tau), r * 0.86 * math.sqrt(rng.random())) for _ in range(90)]
            for a, d in spots:
                ball((x + d * math.cos(a), y + d * math.sin(a), FLOOR + 0.375 + 0.03 * (1 - d / r)), 0.017, paint(rng.choice((0x4A2E20, 0x5E3A26, 0x3A2218)), 0.35), 1, (1, 0.7, 0.6))


def cafe_front():
    blue = wood(0x4E9CC4, "post")
    bricks([((0.085 + k * 0.0763, -1.915, (TOP + FLOOR) / 2 - 0.03), (0.07, 0.03, TOP - FLOOR - 0.07)) for k in range(25)], blue, 0.009)
    bricks([((1.935, -1.88 + k * 0.0763, (TOP + FLOOR) / 2 - 0.03), (0.03, 0.07, TOP - FLOOR - 0.07)) for k in range(5)], blue, 0.009)
    box((1, -1.73, (TOP + FLOOR) / 2 - 0.03), (1.84, 0.34, TOP - FLOOR - 0.08), 0x2E4A5A, 0)
    box((1, -1.925, FLOOR + 0.04), (1.9, 0.04, 0.09), wood(0x2F6E92), 0.01)
    box((1, -1.76, TOP - 0.018), (1.96, 0.44, 0.04), paint(0xA8B0B4, 0.36, 0.75), 0.014)
    tube([(0.08, -1.96, 0.42), (0.08, -2.02, 0.44), (1.0, -2.02, 0.44), (1.92, -2.02, 0.44), (1.92, -1.96, 0.42)], 0.018, brass(), smooth=False)
    # The copper espresso machine: a domed boiler under an eagle's perch of brass, two spouts and a steam pipe.
    copper = paint(0xC87848, 0.22, 0.9)
    machine = [box((0, 0, 0.03), (0.36, 0.24, 0.05), iron(0xB8BCC0), 0.012), turned([(0.12, 0.06), (0.125, 0.08), (0.12, 0.3), (0.105, 0.36), (0.06, 0.405), (0.02, 0.42), (0.03, 0.44), (0.001, 0.47)], copper, 44)]
    machine += [torus((0, 0, z), 0.124, 0.009, brass(), sides=44) for z in (0.09, 0.2, 0.3)]
    for s in (-1, 1):
        machine += [drum((s * 0.075, -0.13, 0.19), 0.03, 0.05, iron(0xD8DCE0), sides=20), tube([(s * 0.075, -0.13, 0.18), (s * 0.09, -0.21, 0.175)], 0.011, paint(0x2A2420, 0.4)), drum((s * 0.075, -0.13, 0.15), 0.01, 0.03, iron(0xD8DCE0), sides=10)]
    machine += [drum((0, -0.125, 0.29), 0.03, 0.016, paint(0xF6EFE0, 0.2, kind="varnish"), sides=22, turn=(90, 0, 0)), torus((0, -0.134, 0.29), 0.031, 0.005, brass(), (90, 0, 0), 22), tube([(0.13, -0.02, 0.22), (0.18, -0.07, 0.25), (0.185, -0.09, 0.1)], 0.008, iron(0xD8DCE0))]
    place(machine, (0.42, WARES + 0.05, TOP), (0, 0, 0), 0.98)
    cup((0.36, WARES - 0.1, TOP + 0.052), 0xF6EFE0, 0.8, 0x4A2818)
    # Pastries under their dome, and two cups poured and waiting.
    turned_ = turned([(0.05, 0), (0.05, 0.01), (0.015, 0.03), (0.015, 0.07), (0.15, 0.085), (0.15, 0.095), (0.0, 0.095)], paint(0xF6EFE0, 0.15, kind="varnish"), 40)
    parts = [turned_, turned([(0.135, 0.097), (0.135, 0.17), (0.11, 0.235), (0.05, 0.27), (0.001, 0.275)], glass(0xEAF6F8, 0.02), 40), ball((0, 0, 0.29), 0.016, brass(), 3)]
    for k in range(6):
        a = k * math.tau / 6
        x, y = (0.08 * math.cos(a), 0.08 * math.sin(a))
        parts.append(tube([(x - 0.032, y - 0.01, 0.105), (x - 0.012, y + 0.014, 0.122), (x + 0.012, y + 0.014, 0.122), (x + 0.032, y - 0.01, 0.105)], 0.02 if k % 2 else 0.016, paint((0xC98A40, 0xB87430)[k % 2], 0.6, kind="wax")))
    parts.append(ball((0, 0, 0.13), 0.04, paint(0x6A3A22, 0.6, kind="wax"), 3, (1, 1, 0.7)))
    place(parts, (1.72, WARES, TOP + 0.003), scale=1.0)
    for x, y in ((1.36, 0.02), (1.47, -0.09)):
        cup((x, WARES + y, TOP + 0.003), 0x7FD8FF, 1.05, 0xB07A4A)
    frame(wood(0x3E7FA2, "post"), EAVE + 0.02, EAVE + 0.02, 0.04)
    # A flat roof behind a cornice, and the awning that pours out from under it.
    box((1, -0.72, EAVE + 0.13), (2.04, 1.5, 0.05), paint(0xD9CDB8, 0.9, kind="plaster"), 0.01)
    box((1, -1.48, EAVE + 0.2), (2.12, 0.06, 0.2), wood(0xF2E8D6), 0.014)
    box((2.03, -0.72, EAVE + 0.2), (0.06, 1.5, 0.2), wood(0xF2E8D6), 0.014)
    box((1, 0.03, EAVE + 0.2), (2.12, 0.05, 0.2), wood(0xF2E8D6), 0.014)
    box((-0.03, -0.72, EAVE + 0.2), (0.05, 1.5, 0.2), wood(0xF2E8D6), 0.014)
    bricks([((-0.04 + k * 0.106, -1.515, EAVE + 0.265), (0.05, 0.03, 0.04)) for k in range(20)] + [((2.065, 0.0 - k * 0.106, EAVE + 0.265), (0.03, 0.05, 0.04)) for k in range(15)], wood(0x4E9CC4), 0.004)
    n = 12
    for k in range(n):
        x0, x1 = -0.06 + k * 2.12 / n, -0.06 + (k + 1) * 2.12 / n
        made = cloth(0x84CFEC if k % 2 == 0 else 0xF8F1E2)
        curve = [(-1.51 - 0.56 * math.sin(t * math.pi / 2), EAVE + 0.17 - 0.155 * (1 - math.cos(t * math.pi / 2)) ** 1.1) for t in np.linspace(0, 1, 12)]
        skin([[(x, y, z - 0.008 * math.sin(math.pi * i / 6)) for i, x in enumerate(np.linspace(x0, x1, 7))] for y, z in curve], made, closed=False)
        flap((x0, *curve[-1]), (x1, *curve[-1]), 0.15, made, "scallop", (0, -0.02, 0), seed=k)
    side = [[(2.06, -1.51 - 0.56 * s * math.sin(t * math.pi / 2), EAVE + 0.17 - 0.155 * (1 - math.cos(t * math.pi / 2)) ** 1.1 - 0.12 * (1 - s)) for t in np.linspace(0, 1, 10)] for s in (1.0, 0.0)]
    skin(side, cloth(0x84CFEC), closed=False)
    bulbs((-0.02, -2.02, EAVE - 0.05), (2.02, -2.02, EAVE - 0.05), 8, 0.07)
    bulbs((2.02, -2.02, EAVE - 0.05), (2.02, -0.05, EAVE - 0.02), 7, 0.08)
    # The neon bolt over the roof, on its iron frame.
    sign = [slab(BOLT, 0.05, paint(0x2A4A5E, 0.4, kind="varnish"), 0.01)]
    rim = [(x * 0.86 + 0.002, -0.034, 0.21 + (z - 0.21) * 0.88) for x, z in BOLT]
    sign.append(tube([p for a, b in zip(rim, rim[1:] + rim[:1]) for p in (a, tuple((Vector(a) + Vector(b)) / 2))], 0.012, paint(0x8FE4FF, 0.4, 0, 5.0), closed=True, smooth=False))
    sign.append(slab([(x * 0.6, 0.21 + (z - 0.21) * 0.64) for x, z in BOLT], 0.058, paint(0xF6D24A, 0.3, 0, 1.6)))
    sign.append(limbs([((x, 0.02, -0.16), (x, 0.02, 0.24), 0.012, 0.012) for x in (-0.09, 0.09)] + [((x, 0.02, 0.2), (x, 0.34, -0.14), 0.009, 0.009) for x in (-0.09, 0.09)], iron()))
    place(sign, (1.46, -0.56, EAVE + 0.32), (0, 0, 40), 1.15)


# ---------- Pupusas: a plastered, tiled oven stall with a hot griddle ----------

def clay_pot(at, size, color=0xB8643C, band=0xF0DCB8, turn=(0, 0, 0)):
    parts = [turned([(0.05, 0), (0.1, 0.05), (0.115, 0.12), (0.085, 0.19), (0.055, 0.21), (0.072, 0.24), (0.06, 0.24), (0.045, 0.21), (0.0, 0.2)], paint(color, 0.8, kind="tile"), 34)]
    parts += [torus((0, 0, z), r, 0.006, paint(band, 0.85, kind="plaster"), sides=34) for z, r in ((0.1, 0.113), (0.135, 0.112))]
    return place(parts, at, turn, size)


def pupusa_back():
    rng = random.Random(91)
    box((1, -1, FLOOR / 2 - 0.015), (1.97, 1.97, FLOOR - 0.03), paint(0xF0B48A, 0.9, kind="plaster"), 0.03)
    tones = [[], [], []]
    for r in range(8):
        for c in range(8):
            tones[rng.randrange(3)].append(((0.03 + (c + 0.5) * 0.2425, -0.03 - (r + 0.5) * 0.2425, FLOOR - 0.01), (0.228, 0.228, 0.03)))
    for entries, color in zip(tones, (0xC0673F, 0xB0583A, 0xCC7A50)):
        bricks(entries, paint(color, 0.8, kind="tile"), 0.008)
    wall = slab([(-0.93, FLOOR), (0.93, FLOOR), (0.93, EAVE - 0.05), (0.6, EAVE + 0.06), (0.0, EAVE + 0.02), (-0.6, EAVE + 0.06), (-0.93, EAVE - 0.05)], 0.12, paint(0x4FB3A8, 0.9, kind="plaster"), 0.02)
    place([wall], (1, -0.09, 0))
    box((1, -0.155, FLOOR + 0.24), (1.87, 0.02, 0.48), paint(0xE8793F, 0.9, kind="plaster"), 0.006)
    painted_tiles(0.07, 1.93, FLOOR + 0.48, FLOOR + 0.63, -0.16, (0xF6EFE0, 0xF6EFE0, 0x2F5FA8, 0xE8793F, 0xF2C14E), 5, 12)
    shelf(1.12, 0.95, 1.9, 0x7A5236, -0.26, 0.22)
    for k, (s, c, b) in enumerate(((0.95, 0xB8643C, 0xF0DCB8), (0.75, 0x8E4A2E, 0xF2C14E), (0.9, 0xC87A4C, 0x3E8E86))):
        clay_pot((1.08 + k * 0.28, -0.26, 1.135), s, c, b)
    jar((1.84, -0.24, 1.135), 0xC8402E, 0.95)
    # Plaits of dried maize and chillies hung under the roof.
    for x, c in ((1.1, 0xF0C050), (1.32, 0xE09A38), (1.54, 0xC8302A), (1.74, 0xF0C050)):
        for k in range(7):
            for s in (-1, 1):
                ball((x + s * 0.028, -0.2, 1.95 - k * 0.062), 0.024, paint(blend(c, 0x9A5A20, rng.uniform(0, 0.3)), 0.4, kind="wax"), 2, (0.8, 0.8, 1.9 if c != 0xC8302A else 1.5))
        leaves([((x, -0.2, 2.0), (rng.uniform(-1, 1), -0.4, 0.6)) for _ in range(14)], 0.05, 0xD9C48A, 3)
    # A basket of maize flour cobs and the sack of masa.
    weave = paint(0xC49A5C, 0.9, kind="cloth")
    basket = [turned([(0.13, 0), (0.17, 0.1), (0.19, 0.2), (0.175, 0.2), (0.15, 0.08), (0.0, 0.06)], weave, 36)] + [torus((0, 0, z), r, 0.011, weave, sides=36) for z, r in ((0.02, 0.138), (0.06, 0.155), (0.1, 0.171), (0.14, 0.18), (0.2, 0.185))]
    basket += [ball((0.11 * math.cos(a) * d, 0.11 * math.sin(a) * d, 0.2), 0.036, paint(0xF0C050, 0.45, kind="wax"), 3, (1, 1, 2.3)) for a, d in ((0, 0.5), (1.4, 0.9), (2.9, 0.8), (4.2, 0.95), (5.4, 0.8))]
    place(basket, (1.66, -0.78, FLOOR), scale=1.1)
    clay_pot((1.42, -1.18, FLOOR), 1.75, 0xA8583A, 0xF0DCB8)
    clay_pot((1.76, -1.3, FLOOR), 1.2, 0xC87A4C, 0x3E8E86)


def pupusa_front():
    rng = random.Random(92)
    box((1, -1.73, (TOP + FLOOR) / 2 - 0.03), (1.9, 0.38, TOP - FLOOR - 0.05), paint(0xF7E9D0, 0.9, kind="plaster"), 0.025)
    painted_tiles(0.09, 1.02, FLOOR + 0.06, TOP - 0.09, -1.925, (0xF6EFE0, 0xF9D58A, 0x2F5FA8, 0xE8793F, 0x3E8E86), 6, 6)
    painted_tiles(1.66, 1.91, FLOOR + 0.06, TOP - 0.09, -1.925, (0xF6EFE0, 0xF9D58A, 0x2F5FA8, 0xE8793F, 0x3E8E86), 7, 2)
    # The oven's mouth, an arch of brick with embers behind it.
    arch = [(0.23 * math.cos(a), 0.12 + 0.26 * math.sin(a)) for a in np.linspace(0, math.pi, 17)]
    place([slab([(-0.23, -0.12)] + [(0.23, -0.12)] + arch, 0.03, paint(0x1E1412, 0.95))], (1.34, -1.93, FLOOR + 0.24))
    for a in np.linspace(0.08, math.pi - 0.08, 9):
        box((1.34 + 0.255 * math.cos(a), -1.94, FLOOR + 0.36 + 0.285 * math.sin(a)), (0.07, 0.05, 0.085), paint(rng.choice((0xB0583A, 0xA04A30, 0xC0673F)), 0.9, kind="tile"), 0.008, (0, 90 - math.degrees(a), 0))
    for k in range(9):
        ball((1.2 + rng.uniform(0, 0.28), -1.95, FLOOR + 0.14 + rng.uniform(0, 0.05)), rng.uniform(0.022, 0.04), paint(rng.choice((0xFF6A1E, 0xFFA038, 0xE8401A)), 0.6, 0, rng.uniform(2.0, 5.0)), 2)
    limbs([((1.2, -1.96, FLOOR + 0.14), (1.46, -1.97, FLOOR + 0.17), 0.022, 0.018), ((1.48, -1.96, FLOOR + 0.13), (1.26, -1.98, FLOOR + 0.2), 0.02, 0.016)], paint(0x3A2820, 0.95, kind="rock"), 8)
    box((1, -1.76, TOP - 0.02), (1.97, 0.45, 0.045), paint(0xC87A4C, 0.75, kind="tile"), 0.016)
    # The iron griddle with four pupusas browning on it.
    drum((1.56, WARES - 0.02, TOP + 0.022), 0.26, 0.03, paint(0x26242A, 0.42, 0.6), sides=48, bevel=0.008)
    torus((1.56, WARES - 0.02, TOP + 0.036), 0.255, 0.009, paint(0x2E2C32, 0.42, 0.7), sides=48)
    for k, (x, y) in enumerate(((-0.1, 0.09), (0.09, 0.1), (-0.11, -0.09), (0.09, -0.1))):
        disc = turned([(0.001, 0), (0.078, 0.002), (0.083, 0.014), (0.07, 0.026), (0.001, 0.03)], paint((0xE8C078, 0xDDAE62, 0xF0D090, 0xE2B46A)[k], 0.8, kind="wax"), 30)
        place([disc], (1.56 + x, WARES - 0.02 + y, TOP + 0.038), (0, 0, k * 40))
        for _ in range(9):
            a, d = rng.uniform(0, math.tau), 0.06 * math.sqrt(rng.random())
            ball((1.56 + x + d * math.cos(a), WARES - 0.02 + y + d * math.sin(a), TOP + 0.066), rng.uniform(0.007, 0.015), paint(0x8A5426, 0.9), 2, (1, 1, 0.16))
    # Slaw in its crock, red sauce, and a plate ready to go.
    place([turned([(0.055, 0), (0.075, 0.03), (0.08, 0.1), (0.07, 0.1), (0.05, 0.07), (0.0, 0.065)], paint(0x3E8E86, 0.2, kind="varnish"), 30)], (0.28, WARES + 0.02, TOP + 0.003), scale=1.2)
    leaves([((0.28 + rng.gauss(0, 0.032), WARES + 0.02 + rng.gauss(0, 0.032), TOP + 0.105 + rng.uniform(0, 0.025)), (0, 0, 1)) for _ in range(120)], 0.017, 0xE6E2A8, 4)
    leaves([((0.28 + rng.gauss(0, 0.032), WARES + 0.02 + rng.gauss(0, 0.032), TOP + 0.11 + rng.uniform(0, 0.025)), (0, 0, 1)) for _ in range(35)], 0.016, 0xE88040, 5)
    bottle((0.46, WARES + 0.05, TOP + 0.003), 0xC8301E, 1.15, 0xF6EFE0)
    bottle((0.13, WARES - 0.04, TOP + 0.003), 0x5E8E3A, 1.0, 0xF6EFE0)
    place([turned([(0.05, 0), (0.09, 0.008), (0.115, 0.022), (0.112, 0.026), (0.08, 0.014), (0.0, 0.01)], paint(0xF6EFE0, 0.15, kind="varnish"), 36), torus((0, 0, 0.0235), 0.107, 0.004, paint(0x2F5FA8, 0.2, kind="varnish"), sides=36)], (0.6, WARES - 0.1, TOP + 0.003))
    place([turned([(0.001, 0), (0.07, 0.002), (0.075, 0.013), (0.06, 0.024), (0.001, 0.028)], paint(0xE2B46A, 0.8, kind="wax"), 28)], (0.6, WARES - 0.1, TOP + 0.02))
    frame(wood(0x8A4E30, "post"), EAVE, EAVE + 0.02, 0.042)
    canopy([(0.05, EAVE + 0.2), (-0.95, EAVE + 0.34), (-2.08, EAVE + 0.03)], (0xF0813E, 0xF9EBCF, 0xC8402E, 0xF9EBCF), 14, 0.13, "straight", seed=12, sag=0.05, edge=cloth(0xC8402E))
    # Cut-paper flags strung along the front.
    for k in range(8):
        x = 0.02 + k * 0.25
        color = (0xE84A7A, 0x3FA7B5, 0xF2C14E, 0x6FBF6A)[k % 4]
        z = EAVE - 0.1 - 0.05 * math.sin(math.pi * ((k + 0.5) / 8))
        paper = flap((x + 0.015, -2.1, z), (x + 0.225, -2.1, z), 0.15, paint(color, 0.9, kind="paper"), "swallow", (0, -0.03, 0), seed=k)
        paper.name = "flag"
        for i in range(3):
            drum((x + 0.06 + i * 0.06, -2.112, z - 0.05), 0.014, 0.004, paint(blend(color, 0x2A1A1A, 0.55), 0.9), sides=4 + i, turn=(90, 0, 0))
    # The stove pipe, its rain cap askew.
    pipe = iron(0x5A5450)
    drum((1.52, -0.42, EAVE + 0.42), 0.055, 0.5, pipe, sides=22)
    for z in (0.3, 0.52):
        torus((1.52, -0.42, EAVE + z), 0.057, 0.009, pipe, sides=22)
    drum((1.52, -0.42, EAVE + 0.72), 0.1, 0.07, pipe, 0.012, sides=22, turn=(5, 7, 0))
    rods([((1.52 + 0.05 * math.cos(a), -0.42 + 0.05 * math.sin(a), EAVE + 0.64), (1.52 + 0.06 * math.cos(a), -0.42 + 0.06 * math.sin(a), EAVE + 0.72)) for a in (0, 2.1, 4.2)], 0.005, pipe)


# ---------- Coconuts: bamboo and palm thatch ----------

def coconut(at, color, size=0.095, opened=False, turn=(0, 0, 0), straw=None):
    """A nut with its three-sided husk; opened ones show white flesh and take a straw."""
    rows = []
    for v in np.linspace(0, 1, 16):
        r = math.sin(math.pi * min(v, 0.86 if opened else 1)) ** 0.75
        z = -math.cos(math.pi * min(v, 0.86 if opened else 1)) * 1.18
        rows.append([(size * r * math.cos(a) * (1 + 0.05 * math.cos(3 * a)), size * r * math.sin(a) * (1 + 0.05 * math.cos(3 * a)), size * z) for a in np.linspace(0, math.tau, 30, endpoint=False)])
    parts = [skin(rows, paint(color, 0.5, kind="leather"))]
    if opened:
        z = size * 1.18 * -math.cos(math.pi * 0.86)
        parts += [drum((0, 0, z), size * 0.5, 0.012, paint(0xF8F4E8, 0.5, kind="wax"), sides=24), drum((0, 0, z + 0.006), size * 0.24, 0.006, paint(0xA9B8A0, 0.15), sides=18)]
        if straw is not None:
            parts.append(tube([(0, 0, z), (0.02, -0.01, z + 0.1), (0.055, -0.03, z + 0.13)], 0.0065, paint(straw, 0.4), smooth=False))
    else:
        parts.append(turned([(0.03, size * 1.1), (0.022, size * 1.2), (0.008, size * 1.26)], paint(0x8A6A3A, 0.9), 12))
    return place(parts, at, turn)


def coconut_back():
    rng = random.Random(101)
    deck(0xB89A70, rng, 0x8A6A44)
    # Split-cane matting on the floor and a plaited palm screen behind.
    for k in range(16):
        box((0.95 + (k + 0.5) * 0.06, -0.95, FLOOR + 0.004), (0.054, 1.1, 0.006), paint((0xD8BE84, 0xC8A868)[k % 2], 0.85, kind="cloth"), 0.002)
    for r in range(13):
        for c in range(15):
            box((0.12 + c * 0.126, -0.1 - 0.008 * ((r + c) % 2), FLOOR + 0.07 + r * 0.136), (0.15 if (r + c) % 2 else 0.112, 0.012, 0.112 if (r + c) % 2 else 0.15), paint((0xB9A25C, 0x9C8E4C, 0xCBB470)[(r * 5 + c * 3) % 3], 0.8, kind="cloth"), 0.003)
    # The heap of nuts, green at the bottom and brown on top.
    heap = [(1.62, -0.62, 0), (1.44, -0.52, 0), (1.8, -0.5, 0), (1.46, -0.75, 0), (1.66, -0.84, 0), (1.82, -0.72, 0), (1.55, -0.6, 1), (1.72, -0.66, 1), (1.6, -0.76, 1), (1.64, -0.67, 2)]
    for k, (x, y, level) in enumerate(heap):
        coconut((x, y, FLOOR + 0.1 + level * 0.145), rng.choice((0x86A84A, 0x9AB050, 0x7C9A40)) if level < 2 and k % 4 else rng.choice((0x8E6238, 0x7A5030)), 0.1, False, (rng.uniform(-70, 70), rng.uniform(-70, 70), rng.uniform(0, 360)))
    # A hand of bananas on a hook.
    tube([(1.5, -0.16, 1.95), (1.5, -0.24, 1.92), (1.5, -0.24, 1.72)], 0.012, paint(0x7A6A3A, 0.9))
    for t in range(3):
        for k in range(7):
            a = k * math.tau / 7 + t * 0.4
            r = 0.05 + 0.012 * t
            x, y, z = 1.5 + r * math.cos(a), -0.25 + r * math.sin(a), 1.72 - t * 0.11
            tube([(1.5, -0.25, z + 0.02), (x, y, z - 0.01), (x + 0.045 * math.cos(a), y + 0.045 * math.sin(a), z + 0.05), (x + 0.05 * math.cos(a), y + 0.05 * math.sin(a), z + 0.11)], 0.017, paint((0xF0CC48, 0xE8C040, 0xC8C850)[(k + t) % 3], 0.5, kind="wax"))
    for x, y, c in ((1.72, -1.3, 0xF0A83C), (1.52, -1.28, 0xE8C048)):
        fruit = [ball((0, 0, 0.12), 0.085, paint(c, 0.75, kind="rock"), 3, (1, 1, 1.4))]
        fruit += [torus((0, 0, 0.03 + k * 0.03), 0.085 * math.sin(math.pi * (k + 1.2) / 8.4) ** 0.6, 0.006, paint(blend(c, 0x6A4A1A, 0.5), 0.8), sides=24) for k in range(7)]
        fruit.append(leaves([((0, 0, 0.24), (math.cos(a) * 0.6, math.sin(a) * 0.6, 1)) for a in np.linspace(0, 12, 22)], 0.07, 0x6E9446, 3, 2.4))
        place(fruit, (x, y, FLOOR))


def coconut_front():
    rng = random.Random(102)
    bamboo([((0.08 + k * 0.1, -1.9, FLOOR - 0.05), (0.08 + k * 0.1, -1.9, TOP - 0.05)) for k in range(19)], 0xC4A862, 0.046)
    bamboo([((1.92, -1.84 + k * 0.1, FLOOR - 0.05), (1.92, -1.84 + k * 0.1, TOP - 0.05)) for k in range(4)], 0xBBA05A, 0.046)
    for z in (0.42, 0.84):
        tube([(0.04, -1.95, z), (1.0, -1.955, z), (1.97, -1.95, z)], 0.013, paint(0xB89868, 0.95, kind="cloth"))
    for k, y in enumerate((-1.91, -1.83, -1.75, -1.67, -1.59)):
        bamboo([((0.0, y, TOP - 0.035), (2.0, y + rng.uniform(-0.01, 0.01), TOP - 0.035))], (0xD6BC74, 0xCDB068)[k % 2], 0.04)
    # Opened nuts with straws, the block and blade, straws in a glass.
    for x, y, c, s in ((1.42, 0.02, 0x9AB050, 0xE8705C), (1.6, -0.1, 0x86A84A, 0xF6EFE0), (0.24, -0.06, 0x9AB050, 0x3FA7B5)):
        coconut((x, WARES + y, TOP + 0.11), c, 0.092, True, (rng.uniform(-6, 6), 0, rng.uniform(0, 90)), s)
    drum((1.81, WARES, TOP + 0.055), 0.11, 0.11, paint(0x9A7048, 0.9, kind="post"), sides=26, bevel=0.012)
    blade_ = [slab([(0, 0), (0.24, -0.01), (0.27, 0.03), (0.24, 0.075), (0, 0.045)], 0.006, iron(0xC8CCD0), 0.001), box((-0.06, 0, 0.022), (0.13, 0.022, 0.032), wood(0x5A3A24), 0.008)]
    place(blade_, (1.8, WARES - 0.02, TOP + 0.09), (0, 22, 34))
    coconut((0.45, WARES + 0.05, TOP + 0.085), 0x8E6238, 0.08, False, (80, 20, 0))
    glassy = [drum((0, 0, 0.055), 0.04, 0.11, glass(0xDDF0F0, 0.03), 0.046, 22)] + [tube([(0.01 * math.cos(a), 0.01 * math.sin(a), 0.01), (0.035 * math.cos(a), 0.035 * math.sin(a), 0.2)], 0.006, paint(c, 0.4)) for a, c in ((0, 0xE8705C), (1.3, 0xF6EFE0), (2.6, 0x3FA7B5), (3.9, 0xF2C14E), (5.1, 0xF6EFE0))]
    place(glassy, (0.6, WARES + 0.0, TOP + 0.003))
    bamboo([((x, y, FLOOR), (x, y, EAVE + 0.03)) for x in (0.06, 1.94) for y in (-0.06, -1.94)], 0xC9A860, 0.044)
    bamboo([((-0.06, -1.94, EAVE - 0.04), (2.06, -1.94, EAVE - 0.04)), ((1.94, 0.04, EAVE - 0.04), (1.94, -2.06, EAVE - 0.04)), ((-0.06, -0.06, EAVE - 0.04), (2.06, -0.06, EAVE - 0.04)), ((0.06, 0.04, EAVE - 0.04), (0.06, -2.06, EAVE - 0.04))], 0xBFA058, 0.034)
    for x, y in ((0.06, -1.94), (1.94, -1.94), (1.94, -0.06)):
        lashing((x, y, EAVE - 0.05), 0.056)
    thatch((-0.14, -2.14, 2.14, 0.14), EAVE - 0.02, ((0.62, -1.0), (1.38, -1.0)), EAVE + 0.62, 9000, 14, (0xA99A52, 0xC4AC60, 0x8E8A48, 0xD2BC74), 0.34, 0.012, 1.5)
    for k in range(10):
        a, b = -0.08 + k * 0.216, -0.08 + (k + 1) * 0.216
        flap((a, -2.0, EAVE - 0.03), (b, -2.0, EAVE - 0.03), 0.17, cloth(0xA8DDA0 if k % 2 == 0 else 0xF4EEDD), "points", (0, -0.02, 0), seed=k)
    for k in range(9):
        a, b = 0.0 - k * 0.222, -(k + 1) * 0.222
        flap((2.0, a, EAVE - 0.03), (2.0, b, EAVE - 0.03), 0.17, cloth(0xF4EEDD if k % 2 == 0 else 0xA8DDA0), "points", (0.02, 0, 0), seed=k + 30)
    # Two nuts and a palm leaf crown the ridge.
    coconut((1.44, -1.0, EAVE + 0.74), 0x8E6238, 0.1, False, (30, 0, 0))
    coconut((1.24, -1.02, EAVE + 0.73), 0x9AB050, 0.092, False, (-40, 20, 0))
    leaves([((1.34 + rng.uniform(-0.14, 0.14), -1.0, EAVE + 0.7), (rng.uniform(-1, 1), rng.uniform(-1, 1), 0.7)) for _ in range(26)], 0.11, 0x7E9E4A, 6, 2.6)


STALLS = {
    "tailor": (tailor_back, tailor_front),
    "barber": (barber_back, barber_front),
    "hats": (hats_back, hats_front),
    "surf": (surf_back, surf_front),
    "cafe": (cafe_back, cafe_front),
    "pupusa-stand": (pupusa_back, pupusa_front),
    "coconut-stand": (coconut_back, coconut_front),
}
