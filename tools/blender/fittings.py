"""What hangs on a room's walls and is too soft or too round for the game's flat shapes, curtains and neon signs, and
the arcade's printed posters.

The drawn ones are found among the walls' shapes and taken out, and the modelled ones hang where they were. A point on a
wall is `u` tiles along it, `z` art pixels up and `off` tiles out from the corner lines, which run at 1.
"""
import math

from mathutils import Vector, noise

import kit
from prints import POSTERS
from upholstery import TALL, look

# How far out from the wall's line the drawings put curtains, rods and neon, and anything hung on a wall at all.
CLOTH_OFF, ROD_OFF, HUNG = (1.049, 1.07), (1.034, 1.039), 1.1
ROD_COLOR, CLOTH_DROP = 0x4B3425, (29.5, 95.5)
# The rod runs this far past the window at each end, in tiles.
ROD_PAST = 0.26
# Folds across one curtain, and the points round and down it.
FOLDS, ACROSS, DOWN = 6, 120, 80
# The neon sign's tube, how far it stands off the bricks, and the watts each of its small lights throws on them.
TUBE, STAND, WATTS = 0.021, 1.085, 5
# A sign with more pieces than this is the heart; one with fewer is the bolt.
HEART = 14
STRIP = (4, 3.0)
# How wide and how high a drawn poster's frame is, and the least that shows of the frame round the print, in tiles.
POSTER, RIM = (0.56, 40 / TALL), 0.022


def on_wall(side, u, off, z):
    return (off, -u, z / TALL) if side == "w" else (u, -off, z / TALL)


def spread(shape):
    """A face on a wall: which wall, its span along it, how far out it reaches, and its height."""
    xs, ys, zs = ([p[k] for p in shape["pts"]] for k in range(3))
    west, north = max(xs) < HUNG, max(ys) < HUNG
    if not west and not north:
        return None, (0, 0), 0, (0, 0)
    side = "w" if west and (not north or max(ys) - min(ys) > max(xs) - min(xs)) else "n"
    along, out = (ys, xs) if side == "w" else (xs, ys)
    return side, (min(along), max(along)), max(out), (min(zs) * TALL, max(zs) * TALL)


# ---------- Curtains ----------


def hanging(side, window, s, color):
    """One curtain, gathered on the rod, pulled aside by a cord and falling loose below it; `s` is -1 or 1."""
    (u0, u1), z0, z1 = window
    edge, top, tie, foot = u0 if s < 0 else u1, z1 + 8.6, z0 + (z1 - z0) * 0.36, z0 - 13
    outer = edge + s * 0.23
    wide_top, wide_tie, wide_foot = 0.42, 0.13, 0.29
    rows = []
    for i in range(DOWN + 1):
        z = top + (foot - top) * i / DOWN
        if z >= tie:
            t = (top - z) / (top - tie)
            # Cloth bellies out over the cord before it is drawn in.
            wide = wide_top + (wide_tie - wide_top) * t ** 2.6
            deep, belly = 0.017 + 0.016 * math.sin(math.pi * min(1, t * 1.05)) - 0.004 * t, 0.045 * math.sin(math.pi * t ** 1.5)
            inset = 0.05 * t ** 2
        else:
            t = (tie - z) / (tie - foot)
            wide = wide_tie + (wide_foot - wide_tie) * (1 - (1 - t) ** 2.4)
            deep, belly = 0.013 + 0.017 * min(1, t * 1.8), 0.012 * math.sin(math.pi * t)
            inset = 0.05 * (1 - t) ** 2
        row = []
        for j in range(ACROSS + 1):
            v = j / ACROSS
            sway = 0.55 * noise.noise(Vector((v * 3 + s, z / 26, 4.0)))
            fold = math.sin(math.tau * (FOLDS * v + 0.35 * sway)) + 0.35 * math.sin(math.tau * (2 * FOLDS * v + sway + 0.2))
            lean = 0.012 * math.cos(math.tau * (FOLDS * v + 0.35 * sway))
            off = 1.105 + deep * fold + belly * math.sin(math.pi * v) ** 0.7 + 0.006 * noise.noise(Vector((v * 7, z / 9, s)))
            hem = 1.0 * noise.noise(Vector((v * 6, 9.0, s))) * (i / DOWN) ** 8
            row.append(on_wall(side, outer - s * (inset + wide * v + lean * (wide / wide_top)), max(1.012, off), z + hem))
        rows.append(row)
    parts = [kit.skin(rows, look.material(("drape", False), color), closed=False)]
    # The cord goes round the gathered cloth and back to a hook, with a tassel hanging from it.
    cord, middle = look.material(("polished", False), 0xD0A048), outer - s * (0.05 + wide_tie / 2)
    for dz, r in ((0.7, 0.011), (-0.7, 0.011)):
        parts.append(kit.tube([on_wall(side, middle + s * 0.085 * math.cos(q), 1.105 + 0.052 * math.sin(q), tie + dz + 1.6 * math.cos(q)) for q in (math.tau * k / 28 for k in range(28))], r, cord, closed=True))
    at = on_wall(side, middle - s * 0.03, 1.165, tie - 1.5)
    parts += [kit.ball(at, 0.016, cord, 2), kit.drum((at[0], at[1], at[2] - 0.05), 0.021, 0.075, look.material(("drape", False), 0xD0A048), top=0.01, sides=18)]
    return parts


def curtains(shapes):
    """The modelled curtains and the shapes that are left without the drawn ones."""
    seen = [(s, *spread(s)) for s in shapes if s["kind"] == "face"]
    rods = [(side, along) for s, side, along, off, high in seen if side and s["color"] == ROD_COLOR and ROD_OFF[0] < off < ROD_OFF[1] and high[1] - high[0] < 3]
    parts, gone = [], set()
    for side, (low, end) in rods:
        def mine(other, along, reach):
            return other == side and along[0] > low - reach and along[1] < end + reach
        cloth = [(s, high) for s, other, along, off, high in seen if mine(other, along, 0.12) and CLOTH_OFF[0] < off < CLOTH_OFF[1] and high[0] > CLOTH_DROP[0] and high[1] < CLOTH_DROP[1]]
        rod = [s for s, other, along, off, high in seen if mine(other, along, 0.14) and ROD_OFF[0] < off < ROD_OFF[1] and high[0] > 93 and high[1] < 99]
        gone |= {id(s) for s, _ in cloth} | {id(s) for s in rod}
        u0, u1 = low + ROD_PAST, end - ROD_PAST
        color = cloth[0][0]["color"]
        for s in (-1, 1):
            parts += hanging(side, ((u0, u1), 42, 86), s, color)
        wood, brass = look.material(("polished", False), 0x6A4A34), look.material(("polished", False), 0xD8A440)
        parts.append(kit.tube([on_wall(side, low - 0.05, 1.105, 96.2), on_wall(side, end + 0.05, 1.105, 96.2)], 0.019, wood, smooth=False))
        for u in (low - 0.06, end + 0.06):
            parts.append(kit.ball(on_wall(side, u, 1.105, 96.2), 0.038, brass, 3))
        for u in [u0 - 0.23 + 0.42 * k / 6 for k in range(7)] + [u1 + 0.23 - 0.42 * k / 6 for k in range(7)]:
            parts.append(kit.torus(on_wall(side, u, 1.105, 95.9), 0.027, 0.0055, brass, (90, 0, 0) if side == "w" else (0, 90, 0), 20))
    return parts, [s for s in shapes if id(s) not in gone]


# ---------- Neon ----------


def rounded(points, by=0.32):
    """A closed path with its corners bent as glass tube is bent, never cut."""
    out = []
    for i, p in enumerate(points):
        before, after = points[i - 1], points[(i + 1) % len(points)]
        a, b = ([p[k] + (q[k] - p[k]) * by for k in (0, 1)] for q in (before, after))
        out += [tuple((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * p[k] + t * t * b[k] for k in (0, 1)) for t in (j / 6 for j in range(7))]
    return out


def heart(uc, zc):
    return [(uc + 0.33 * math.sin(t) ** 3, zc + (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) * 1.08) for t in (math.tau * (k + 0.5) / 72 for k in range(72))]


def bolt(uc, zc):
    return rounded([(uc + 0.12, zc + 19), (uc - 0.23, zc - 2), (uc - 0.02, zc - 2), (uc - 0.15, zc - 20), (uc + 0.25, zc + 4.5), (uc + 0.03, zc + 4.5)], 0.16)


def bulb(at, color, watts, size):
    light = kit.lamp(at, color, watts, size)
    light.visible_camera = light.visible_glossy = False


def sign(side, path, color):
    """Glass tube along a path on the wall, held off it by clips, with its light on the bricks behind."""
    glass, clip = look.material(("neon", False), color), look.material(("polished", False), 0xC8CCD4)
    parts = [kit.tube([on_wall(side, u, STAND, z) for u, z in path], TUBE, glass, closed=True)]
    for k in range(0, len(path), max(1, len(path) // 5)):
        u, z = path[k]
        parts.append(kit.tube([on_wall(side, u, 1.0, z), on_wall(side, u, STAND, z)], 0.006, clip, smooth=False))
    for k in range(0, len(path), max(1, len(path) // 6)):
        bulb(on_wall(side, path[k][0], STAND + 0.05, path[k][1]), color, WATTS, 0.05)
    return parts


def signs(shapes):
    """The neon of an arcade: its signs, the long tubes round its walls, and the shapes left without the drawn ones."""
    seen = [(s, *spread(s)) for s in shapes if s["kind"] == "face"]
    parts, gone, groups = [], set(), []
    for s, side, along, off, high in seen:
        if not side or s["color"] != 0xFFFFFF or abs(s["alpha"] - 0.9) > 0.01 or along[1] - along[0] < 0.005:
            continue
        near = next((g for g in groups if g["side"] == side and abs(g["u"] - sum(along) / 2) < 0.5), None)
        if near is None:
            near = {"side": side, "u": sum(along) / 2, "along": [], "high": []}
            groups.append(near)
        near["along"].append(along)
        near["high"].append(high)
    for g in groups:
        u0, u1 = min(a for a, _ in g["along"]), max(b for _, b in g["along"])
        z0, z1 = min(a for a, _ in g["high"]), max(b for _, b in g["high"])
        own = [(s, along) for s, side, along, off, high in seen if side == g["side"] and off < HUNG and along[0] > u0 - 0.08 and along[1] < u1 + 0.08 and high[0] > z0 - 3 and high[1] < z1 + 3 and off > 1.028]
        color = next(s["color"] for s, _ in own if s["color"] != 0xFFFFFF)
        gone |= {id(s) for s, _ in own}
        shape = heart if len(g["along"]) > HEART else bolt
        parts += sign(g["side"], shape((u0 + u1) / 2, (z0 + z1) / 2 + (1.5 if shape is heart else 0)), color)
    for s, side, along, off, high in seen:
        long, thick = along[1] - along[0], high[1] - high[0]
        if side and long > STRIP[0] and thick > STRIP[1] and thick < 5 and 1.01 < off < 1.016 and max(s["color"] >> k & 255 for k in (16, 8, 0)) > 200:
            z = sum(high) / 2
            gone |= {id(e) for e, other, _, reach, span in seen if other == side and 1.01 < reach < 1.016 and abs(sum(span) / 2 - z) < 0.5}
            parts.append(kit.tube([on_wall(side, max(along[0], 1.02), 1.012, z), on_wall(side, along[1] - 0.03, 1.012, z)], 0.021, look.material(("neon", False), s["color"]), smooth=False))
    return parts, [s for s in shapes if id(s) not in gone]


# ---------- Posters ----------


def posters(shapes):
    """A framed print of its own for each poster drawn on the walls, and the shapes left without the drawn ones."""
    seen = [(s, *spread(s)) for s in shapes if s["kind"] == "face"]
    drawn = [(side, along, off, high) for _, side, along, off, high in seen if side and abs(along[1] - along[0] - POSTER[0]) < 0.005 and abs((high[1] - high[0]) / TALL - POSTER[1]) < 0.01]
    parts, gone, hung = [], set(), []
    for side, along, off, high in drawn:
        middle = (sum(along) / 2, sum(high) / 2)
        if any(side == s and abs(middle[0] - m[0]) < 0.2 for s, m in hung):
            continue
        gone |= {id(s) for s, other, reach, _, up in seen if other == side and reach[0] > along[0] - 0.02 and reach[1] < along[1] + 0.07 and up[0] > high[0] - 4 and up[1] < high[1] + 1}
        wide, tall = POSTER
        one = POSTERS[len(hung) % len(POSTERS)](wide - 2 * RIM, tall - 2 * RIM).parts
        kit.place(one, (0, -0.02, 0))
        one += [kit.box((0, 0.0, 0), (wide - 0.01, 0.036, tall - 0.01), look.material(("plastic", False), 0x17141C), 0.004)]
        one += [kit.box((side_ * (wide - RIM) / 2, -0.012, 0), (RIM, 0.03, tall), look.material(("steel", False), 0x5A5866), 0.005) for side_ in (-1, 1)]
        one += [kit.box((0, -0.012, side_ * (tall - RIM) / 2), (wide, 0.03, RIM), look.material(("steel", False), 0x5A5866), 0.005) for side_ in (-1, 1)]
        parts += kit.place(one, on_wall(side, middle[0], off + 0.01, middle[1]), (0, 0, 90 if side == "w" else 0))
        hung.append((side, middle))
    return parts, [s for s in shapes if id(s) not in gone]


def fit(room, shapes):
    """The modelled things on a room's walls, and the walls' shapes still to be raised."""
    parts, left = curtains(shapes)
    if room["room"] == "arcade":
        for find in (signs, posters):
            more, left = find(left)
            parts += more
    return parts, left
