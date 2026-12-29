"""Port Concord at golden hour, for the menu's open-city card: the town on its hill, the lighthouse and the ferry."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector, noise

from council import fluted
from kit import ball, blend, box, camera, daylight, drum, glass, guardian, lamp, linear, loft, paint, place, ring, skin, slab, solid, stone, sun, torus, tube
from nature import broadleaf, cypress_tree, grass, leaves, roof_tiles, sea

WALLS = (0xF6E2BE, 0xEBAA78, 0xC9DCC8, 0xDE8464, 0xE8D3A0, 0xF2C878, 0xEBBBA8, 0xEADFCB)
ROOFS = (0xC8694A, 0xB95A40, 0xD07F58, 0xA8543E, 0xC4744E)
SHUTTERS = (0x3F7F78, 0x8E3A30, 0x4A6494, 0x5E7A46, 0x7A5A3C, 0xD8D2C0)
DOORS = (0x7A3E2E, 0x2F5F62, 0x4A3A6A, 0x6A4A2A, 0x2E4A74)
LIT = (0xFFB55A, 0xFFC878, 0xFF9E48)
TRIM = 0xEFE2C8
IRON = 0x2C2830
STONE = 0xCDB18C

# How far the town climbs: each street's distance back, height, and the stretch it fills.
STREETS = ((2.6, 0.7, -11.5, 6.2), (5.6, 1.9, -11.5, 5.0), (8.6, 3.2, -11.0, 3.6), (11.6, 4.6, -10.0, 2.0))


def rods(lines, radius, color, sides=6):
    """Many thin straight bars as one mesh: railings, rigging, glazing."""
    verts, faces = [], []
    for a, b in lines:
        a, b = Vector(a), Vector(b)
        way = (b - a).normalized()
        across = way.orthogonal().normalized()
        up = way.cross(across)
        k = len(verts)
        for p in (a, b):
            verts += [tuple(p + across * radius * math.cos(i * math.tau / sides) + up * radius * math.sin(i * math.tau / sides)) for i in range(sides)]
        faces += [(k + i, k + (i + 1) % sides, k + sides + (i + 1) % sides, k + sides + i) for i in range(sides)]
        faces += [tuple(range(k, k + sides))[::-1], tuple(range(k + sides, k + 2 * sides))]
    return solid(verts, faces, color)


def bricks(entries, color, bevel=0.01):
    """Many boxes, each (middle, size), as one mesh."""
    verts, faces = [], []
    for (x, y, z), (w, d, h) in entries:
        k = len(verts)
        verts += [(x + sx * w / 2, y + sy * d / 2, z + sz * h / 2) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        faces += [tuple(k + i for i in f) for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    return solid(verts, faces, color, bevel)


def masonry(x0, x1, z0, z1, y, seed, course=0.2, color=STONE):
    """A wall of cut blocks facing the sea, no two the same length."""
    rng = random.Random(seed)
    parts, tones = [], [[], [], []]
    z = z0
    while z < z1 - 0.02:
        high = min(course * rng.uniform(0.85, 1.15), z1 - z)
        x = x0 - rng.uniform(0, 0.3)
        while x < x1:
            wide = course * rng.uniform(1.3, 2.9)
            tones[rng.randrange(3)].append(((x + wide / 2, y + rng.uniform(-0.018, 0.018), z + high / 2), (wide - 0.018, 0.2, high - 0.018)))
            x += wide
        z += high
    for entries, shade in zip(tones, (color, blend(color, 0x7E6250, 0.32), blend(color, 0xF0E2C4, 0.3))):
        if entries:
            parts.append(bricks(entries, paint(shade, 0.92, kind="stone"), 0.014))
    parts.append(box(((x0 + x1) / 2, y + 0.06, (z0 + z1) / 2), (x1 - x0, 0.2, z1 - z0), paint(0x6A5444, 0.95, kind="stone"), 0))
    return parts


def facade(wide, low, high, holes, deep, color):
    """A front wall on y = 0 with real openings, each (left, right, bottom, top), and the thickness seen in them."""
    xs = sorted({-wide / 2, wide / 2, *(v for h in holes for v in h[:2])})
    zs = sorted({low, high, *(v for h in holes for v in h[2:])})
    verts, faces = [], []

    def quad(*points):
        k = len(verts)
        verts.extend(points)
        faces.append((k, k + 1, k + 2, k + 3))

    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
            if not any(a < cx < b and c < cz < d for a, b, c, d in holes):
                quad((x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1))
    for a, b, c, d in holes:
        quad((a, 0, c), (a, deep, c), (a, deep, d), (a, 0, d))
        quad((b, deep, c), (b, 0, c), (b, 0, d), (b, deep, d))
        quad((a, 0, d), (a, deep, d), (b, deep, d), (b, 0, d))
        quad((a, deep, c), (a, 0, c), (b, 0, c), (b, deep, c))
    return solid(verts, faces, color)


def shutter(w, h, color):
    """One louvred leaf, hinged on the z axis and lying along +x."""
    slats = max(5, round(h / 0.05))
    entries = [((0.02, 0, 0), (0.035, 0.03, h)), ((w - 0.02, 0, 0), (0.035, 0.03, h)), ((w / 2, 0, h / 2 - 0.02), (w, 0.03, 0.04)), ((w / 2, 0, -h / 2 + 0.02), (w, 0.03, 0.04)), ((w / 2, 0, 0), (w, 0.03, 0.035))]
    entries += [((w / 2, 0.004, -h / 2 + 0.05 + i * (h - 0.09) / slats), (w - 0.05, 0.016, (h - 0.09) / slats * 0.62)) for i in range(slats)]
    return bricks(entries, paint(color, 0.65, kind="post"), 0.003)


def window(rng, x, z, w, h, deep, shutters):
    """What fills an opening: glazing bars, a lit room or dark glass, a curtain, a sill and shutters."""
    lit = rng.random() < 0.5
    back = paint(rng.choice(LIT), 0.6, 0, rng.uniform(0.7, 1.5)) if lit else paint(0x26343A, 0.08, kind="varnish")
    parts = [box((x, deep, z), (w, 0.01, h), back, 0)]
    frame = paint(TRIM, 0.6, kind="post")
    bars = [((x - w / 2 + 0.014, deep - 0.02, z), (0.028, 0.03, h)), ((x + w / 2 - 0.014, deep - 0.02, z), (0.028, 0.03, h)), ((x, deep - 0.02, z), (0.022, 0.03, h)), ((x, deep - 0.02, z + h / 2 - 0.014), (w, 0.03, 0.028)), ((x, deep - 0.02, z - h / 2 + 0.014), (w, 0.03, 0.028)), ((x, deep - 0.02, z + h * 0.16), (w, 0.024, 0.014))]
    parts.append(bricks(bars, frame, 0.002))
    if lit and rng.random() < 0.6:
        for s in (-1, 1):
            fold = [[(x + s * (w / 2 - w * 0.3 * k / 10 * (0.8 + 0.4 * (0.5 - v))), deep - 0.008 - 0.004 * math.sin(k * 2.4), z + h * (0.5 - v)) for k in range(11)] for v in (0, 0.5, 1)]
            parts.append(skin(fold, paint(0xF0DCC0, 0.9, kind="cloth"), closed=False))
    parts.append(box((x, -0.02, z - h / 2 - 0.025), (w + 0.1, 0.12, 0.05), paint(TRIM, 0.85, kind="stone"), 0.008))
    if shutters is not None:
        for s in (-1, 1):
            # Closed, thrown wide, or left at whatever angle the wind chose.
            swing = rng.choice((176, 172, 178, 150, 128, 6 if not lit else 174))
            leaf = place([shutter(w / 2, h, shutters)], turn=(0, 0, -swing if s < 0 else swing + 180), scale=1)
            parts += place(leaf, (x + s * w / 2, -0.018 if swing > 160 else -0.012, z))
    return parts


def flower_box(rng, x, z, w, y=-0.1):
    bloom = rng.choice((0xD8404A, 0xE8709A, 0xF2B03C, 0xB45AC0))
    spots = [((x + rng.uniform(-w / 2, w / 2), y + rng.uniform(-0.04, 0.04), z + rng.uniform(0.04, 0.12)), (rng.uniform(-0.5, 0.5), -0.6, 0.6)) for _ in range(90)]
    return [box((x, y, z), (w, 0.1, 0.09), paint(0xA85A3C, 0.85, kind="tile"), 0.01), leaves(spots[:60], 0.035, 0x5A7A3A, rng.randrange(99)), leaves(spots[60:], 0.03, bloom, rng.randrange(99), 1.1)]


def balcony(rng, x, z, w):
    """A stone shelf on brackets, a wrought rail, and somebody's plants."""
    marble, iron = paint(TRIM, 0.85, kind="stone"), paint(IRON, 0.55, 0.6)
    deep = 0.34
    parts = [box((x, -deep / 2, z), (w, deep, 0.055), marble, 0.01)]
    parts += [slab_side(x + s * w * 0.36, z - 0.03, marble) for s in (-1, 1)]
    n = max(6, round(w / 0.075))
    lines = [((x - w / 2 + 0.02 + i * (w - 0.04) / n, -deep + 0.02, z), (x - w / 2 + 0.02 + i * (w - 0.04) / n, -deep + 0.02, z + 0.36)) for i in range(n + 1)]
    lines += [((x + s * (w / 2 - 0.02), -deep + 0.02 + k * 0.075, z), (x + s * (w / 2 - 0.02), -deep + 0.02 + k * 0.075, z + 0.36)) for s in (-1, 1) for k in range(1, 5)]
    parts.append(rods(lines, 0.006, iron))
    top = [((x - w / 2 + 0.02, -deep + 0.02, z + 0.36), (x + w / 2 - 0.02, -deep + 0.02, z + 0.36))] + [((x + s * (w / 2 - 0.02), -deep + 0.02, z + 0.36), (x + s * (w / 2 - 0.02), 0, z + 0.36)) for s in (-1, 1)]
    parts.append(rods(top, 0.012, iron))
    if rng.random() < 0.7:
        parts += flower_box(rng, x + rng.uniform(-0.1, 0.1), z + 0.08, w * 0.5, -deep + 0.1)
    return parts


def slab_side(x, z, color):
    """A scrolled bracket under a balcony."""
    outline = [(0, 0), (-0.28, 0), (-0.27, -0.05), (-0.16, -0.08), (-0.07, -0.15), (-0.05, -0.24), (0, -0.25)]
    verts = [(x + s * 0.035, y, z + dz) for s in (-1, 1) for y, dz in outline]
    n = len(outline)
    return solid(verts, [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], color, 0.006)


def awning(rng, x, z, w, stripe):
    """A canvas awning, sagging between its arms."""
    parts = []
    n = max(6, 2 * round(w / 0.26))
    white = paint(0xF2E6D0, 0.9, kind="cloth")
    dyed = paint(stripe, 0.9, kind="cloth")
    for i in range(n):
        grid = []
        for v in np.linspace(0, 1, 9):
            row = []
            for u in np.linspace(i / n, (i + 1) / n, 5):
                droop = 0.035 * math.sin(v * math.pi) + 0.012 * math.sin(u * 9)
                row.append((x - w / 2 + w * u, -0.46 * v, z - 0.24 * v - droop))
            grid.append(row)
        lip = [(p[0], p[1] - 0.004, p[2] - 0.085 - 0.02 * math.sin(k / 4 * math.pi)) for k, p in enumerate(grid[-1])]
        parts.append(skin(grid + [lip], white if i % 2 else dyed, closed=False))
    parts.append(rods([((x + s * w / 2, 0, z - 0.3), (x + s * w / 2, -0.45, z - 0.26)) for s in (-1, 1)] + [((x - w / 2, -0.455, z - 0.25), (x + w / 2, -0.455, z - 0.25))], 0.009, paint(IRON, 0.5, 0.6)))
    return parts


def door(x, w, h, color, deep):
    """A panelled door under a stone arch."""
    marble = paint(TRIM, 0.85, kind="stone")
    parts = [box((x, deep, h / 2), (w, 0.03, h), paint(color, 0.55, kind="post"), 0)]
    parts.append(bricks([((x + s * w * 0.23, deep - 0.025, zz), (w * 0.34, 0.025, hh)) for s in (-1, 1) for zz, hh in ((h * 0.24, h * 0.34), (h * 0.66, h * 0.4))], paint(blend(color, 0xFFFFFF, 0.08), 0.5, kind="post"), 0.01))
    parts += [box((x + s * (w / 2 + 0.035), -0.015, h / 2), (0.08, 0.07, h), marble, 0.01) for s in (-1, 1)]
    parts += [box((x, -0.02, h + 0.045), (w + 0.2, 0.09, 0.1), marble, 0.012), box((x, -0.06, 0.02), (w + 0.16, 0.2, 0.06), marble, 0.012)]
    parts.append(ball((x + w * 0.12, deep - 0.055, h * 0.48), 0.018, paint(0xD9A440, 0.3, 0.9), 2))
    return parts


def house(rng, wide, high, wall, roof, shop):
    """A house with its front on y = 0, standing at x = 0."""
    deep, inset = 2.0, 0.085
    plaster = paint(blend(wall, 0xFFF2DC, rng.uniform(0, 0.08)), 0.93, kind="plaster")
    marble = paint(TRIM, 0.85, kind="stone")
    columns = 2 if wide < 1.95 else 3
    storeys = max(1, round((high - 0.95) / 0.82))
    step = (high - 0.98) / storeys
    side = rng.choice((-1, 1)) * wide * 0.27
    w, h = rng.uniform(0.25, 0.31), min(rng.uniform(0.42, 0.54), step * 0.72)
    door_w, door_h = 0.36, 0.76
    holes = [(side - door_w / 2, side + door_w / 2, 0.0, door_h)]
    glazed = []
    if shop:
        span = wide * 0.44
        holes.append((-side - span / 2, -side + span / 2, 0.2, 0.74))
    else:
        glazed.append((-side * 0.9, 0.52, w, min(h, 0.44)))
    for storey in range(storeys):
        for c in range(columns):
            glazed.append(((c - (columns - 1) / 2) * wide / columns * 0.95, 1.0 + step * (storey + 0.47), w, h))
    # A bricked-up opening here and there, as in any old street.
    kept = [g for i, g in enumerate(glazed) if i < 2 or rng.random() > 0.08]
    holes += [(x - ww / 2, x + ww / 2, z - hh / 2, z + hh / 2) for x, z, ww, hh in kept]
    parts = [facade(wide, -0.7, high, holes, inset, plaster), box((0, deep / 2 + inset / 2, high / 2 - 0.35), (wide, deep - inset, high + 0.7), plaster, 0)]
    if rng.random() < 0.75:
        parts.append(box((0, -0.012, 0.09), (wide + 0.02, 0.05, 0.2), marble, 0.01))
    if rng.random() < 0.6:
        parts.append(box((0, -0.012, 0.97), (wide + 0.03, 0.05, 0.05), marble, 0.01))
    if rng.random() < 0.45:
        parts.append(bricks([((s * (wide / 2 - (0.06 if k % 2 else 0.085)), -0.008, 0.1 + k * 0.17), (0.12 if k % 2 else 0.17, 0.035, 0.155)) for s in (-1, 1) for k in range(int((high - 0.1) / 0.17))], marble, 0.008))
    shade = rng.choice(SHUTTERS) if rng.random() < 0.72 else None
    balconies = rng.random() < 0.45 and storeys > 0
    for i, (x, z, ww, hh) in enumerate(kept):
        parts += window(rng, x, z, ww, hh, inset, shade if z > 0.9 else None)
        if balconies and i == len(kept) - 1 - columns // 2:
            parts += balcony(rng, x, z - hh / 2 - 0.05, ww + 0.36)
        elif z > 0.9 and rng.random() < 0.22:
            parts += flower_box(rng, x, z - hh / 2 - 0.0, ww)
    parts += door(side, door_w, door_h, rng.choice(DOORS), inset)
    if shop:
        parts += [box((-side, inset, 0.47), (span, 0.01, 0.54), paint(rng.choice(LIT), 0.5, 0, 1.7), 0), box((-side, -0.03, 0.17), (span + 0.1, 0.12, 0.06), marble, 0.01)]
        parts.append(rods([((-side - span / 2 + span * k / 4, inset - 0.02, 0.2), (-side - span / 2 + span * k / 4, inset - 0.02, 0.74)) for k in range(5)], 0.012, paint(rng.choice(DOORS), 0.5, kind="post")))
        shelf = [((-side + rng.uniform(-span / 2, span / 2) * 0.85, inset - 0.015, 0.24 + rng.choice((0, 0.2))), (rng.uniform(0.03, 0.09), 0.02, rng.uniform(0.05, 0.13))) for _ in range(12)]
        parts.append(bricks(shelf, paint(0x7A3E26, 0.8), 0.003))
        parts += awning(rng, -side, 0.99, span + 0.22, rng.choice((0xC0453A, 0x2F7F74, 0x44689E, 0xC98A34)))
        parts += [box((side, -0.05, 1.08), (0.5, 0.05, 0.16), paint(rng.choice(DOORS), 0.5, kind="wood"), 0.01)]
    # The roof: ridge along the street, a gable to the sea, or hipped.
    peak, over = rng.uniform(0.42, 0.66), 0.13
    x, y0, y1 = wide / 2 + over * 0.7, -over, deep + over
    seed = rng.randrange(9999)
    pick = rng.random()
    if pick < 0.5:
        mid = deep / 2
        parts += roof_tiles(((-x, y0, high - 0.02), (x, y0, high - 0.02), (x, mid, high + peak), (-x, mid, high + peak)), roof, seed)
        parts += roof_tiles(((x, y1, high - 0.02), (-x, y1, high - 0.02), (-x, mid, high + peak), (x, mid, high + peak)), roof, seed + 1, 0.2)
        parts.append(solid([(s * wide / 2, y, z) for s in (-1, 1) for y, z in ((0, high - 0.01), (deep, high - 0.01), (mid, high + peak - 0.06))], [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)], plaster))
        ridge_ = ((-x, mid, high + peak + 0.03), (x, mid, high + peak + 0.03))
    elif pick < 0.75:
        parts += roof_tiles(((-x, y1, high - 0.05), (-x, y0, high - 0.05), (0, y0, high + peak), (0, y1, high + peak)), roof, seed)
        parts += roof_tiles(((x, y0, high - 0.05), (x, y1, high - 0.05), (0, y1, high + peak), (0, y0, high + peak)), roof, seed + 1)
        parts.append(solid([(px, y, z) for y in (0, deep) for px, z in ((-wide / 2, high - 0.01), (wide / 2, high - 0.01), (0, high + peak - 0.05))], [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)], plaster))
        parts += [drum((0, -0.01, high + peak * 0.36), 0.1, 0.05, marble, sides=24, turn=(90, 0, 0)), drum((0, -0.03, high + peak * 0.36), 0.075, 0.04, paint(0x26343A, 0.1, kind="varnish"), sides=24, turn=(90, 0, 0))]
        ridge_ = ((0, y0, high + peak + 0.03), (0, y1, high + peak + 0.03))
    else:
        cut, mid = wide * 0.24, deep / 2
        parts += roof_tiles(((-x, y0, high - 0.02), (x, y0, high - 0.02), (cut, mid, high + peak), (-cut, mid, high + peak)), roof, seed)
        for a, b, c, d in (((x, y0), (x, y1), (cut, mid), (cut, mid)), ((-x, y1), (-x, y0), (-cut, mid), (-cut, mid)), ((x, y1), (-x, y1), (-cut, mid), (cut, mid))):
            parts += roof_tiles(((*a, high - 0.02), (*b, high - 0.02), (*c, high + peak), (*d, high + peak)), roof, seed + 1, 0.16)
        parts += [rods([((s * x, y0, high + 0.03), (s * cut, mid, high + peak + 0.02))], 0.05, paint(roof, 0.85, kind="tile"), 10) for s in (-1, 1)]
        ridge_ = ((-cut, mid, high + peak + 0.03), (cut, mid, high + peak + 0.03))
    a, b = Vector(ridge_[0]), Vector(ridge_[1])
    n = max(2, round((b - a).length / 0.24))
    parts.append(rods([(a.lerp(b, i / n), a.lerp(b, (i + 1.12) / n) + Vector((0, 0, 0.012 * (i % 2)))) for i in range(n)], 0.055, paint(roof, 0.85, kind="tile"), 10))
    parts += [box((0, -0.05, high - 0.05), (wide + 0.06, 0.1, 0.07), marble, 0.012)]
    if rng.random() < 0.7:
        cx, cz = wide * rng.choice((-0.28, 0.28)), high + peak * 0.7
        parts += [box((cx, deep * 0.62, cz), (0.24, 0.28, 0.75), plaster, 0.012), box((cx, deep * 0.62, cz + 0.39), (0.32, 0.36, 0.06), marble, 0.01)]
        parts += [drum((cx + s * 0.06, deep * 0.62, cz + 0.49), 0.045, 0.16, paint(0xB8623F, 0.85, kind="tile"), top=0.036, sides=14) for s in (-1, 1)]
    if rng.random() < 0.5:
        s = rng.choice((-1, 1))
        parts.append(rods([((s * (wide / 2 - 0.05), -0.035, 0.1), (s * (wide / 2 - 0.05), -0.035, high - 0.1))], 0.018, paint(0x7A6A58, 0.6, 0.6), 8))
    if rng.random() < 0.3:
        s = rng.choice((-1, 1))
        climb = []
        for _ in range(800):
            t = rng.random()
            climb.append(((s * (wide / 2 - abs(rng.gauss(0, 0.16 + 0.12 * t))), -0.03 - rng.random() * 0.05, t * high * 0.95), (rng.uniform(-0.3, 0.3), -1, 0.1)))
        parts.append(leaves(climb[:560], 0.05, 0x587A3A, rng.randrange(999), 1.4))
        if rng.random() < 0.6:
            parts.append(leaves(climb[560:], 0.045, 0xC8407A, rng.randrange(999), 1.1))
    if shop:
        parts += [box((side + 0.02, -0.34, 0.11), (0.3, 0.24, 0.2), paint(0xA8764A, 0.8, kind="wood"), 0.01)]
        parts += [ball((side - 0.09 + 0.06 * k, -0.34 + 0.05 * (k % 2), 0.23), 0.035, paint((0xE08A2C, 0xC83E34, 0xE8C040)[seed % 3], 0.5), 2) for k in range(4)]
    return parts


def city_hall():
    """The hall over the town: columns, a copper dome gone green, and a clock."""
    marble = paint(0xEBDCC0, 0.85, kind="stone")
    copper = paint(0x6FA592, 0.7, kind="stone")
    parts = [box((0, 1.7, 1.0), (4.6, 2.9, 3.0), marble, 0.03), box((0, 1.4, 2.6), (5.0, 3.5, 0.16), marble, 0.02), box((0, 1.4, 2.74), (5.16, 3.66, 0.1), marble, 0.02)]
    parts.append(bricks([((-2.45 + i * 0.14, -0.36, 2.48), (0.07, 0.08, 0.08)) for i in range(36)], marble, 0.004))
    parts += [slab([(-1.9, 2.79), (1.9, 2.79), (0, 3.5)], 0.6, marble, 0.015), slab([(-1.45, 2.88), (1.45, 2.88), (0, 3.36)], 0.62, paint(0xD8C4A4, 0.9, kind="stone"))]
    parts += roof_tiles(((-2.05, 0.35, 2.8), (-2.05, -0.4, 2.8), (0, -0.4, 3.56), (0, 0.35, 3.56)), 0xB95A40, 3) + roof_tiles(((2.05, -0.4, 2.8), (2.05, 0.35, 2.8), (0, 0.35, 3.56), (0, -0.4, 3.56)), 0xB95A40, 4)
    for i, x in enumerate((-1.6, -0.96, -0.32, 0.32, 0.96, 1.6)):
        parts += place(fluted(2.32, 0.145, seed=i, worn=0.3), (x, -0.12, 0.08))
    parts += [box((0, -0.3 - 0.14 * i, 0.04 - 0.1 * i), (4.4 + 0.24 * i, 0.9, 0.1), marble, 0.012) for i in range(4)]
    for x in (-1.28, -0.64, 0, 0.64, 1.28):
        arch = [(-0.17, 0.25), (0.17, 0.25)] + [(0.17 * math.cos(a), 1.6 + 0.17 * math.sin(a)) for a in np.linspace(0, math.pi, 12)]
        parts += place([slab(arch, 0.03, paint(0xFFBE66, 0.5, 0, 1.7)), rods([((0, -0.03, 0.25), (0, -0.03, 1.76)), ((-0.17, -0.03, 1.0), (0.17, -0.03, 1.0)), ((-0.17, -0.03, 1.55), (0.17, -0.03, 1.55))], 0.013, paint(0x4A3A30, 0.6, kind="post"))], (x, 0.24, 0))
    turn = np.linspace(0, math.tau, 96, endpoint=False)

    def lathe(profile, color, rib=0.0):
        rows = [np.stack([r * (1 + rib * np.maximum(0, np.cos(turn * 16)) ** 12) * np.cos(turn), r * (1 + rib * np.maximum(0, np.cos(turn * 16)) ** 12) * np.sin(turn), np.full(96, z)], -1) for r, z in profile]
        return place([skin(np.stack(rows), color)], (0, 1.6, 0))

    parts += lathe(((1.25, 2.7), (1.25, 2.95), (1.1, 3.0), (1.1, 4.3), (1.18, 4.34), (1.28, 4.42), (1.28, 4.52), (1.1, 4.56)), marble)
    for k in range(16):
        a = (k + 0.5) * math.tau / 16
        parts += [box((1.12 * math.cos(a), 1.6 + 1.12 * math.sin(a), 3.7), (0.05, 0.2, 0.85), paint(0xFFB95E, 0.5, 0, 1.2) if k % 3 else paint(0x26343A, 0.1, kind="varnish"), 0, (0, 0, math.degrees(a)))]
        b = k * math.tau / 16
        parts.append(drum((1.15 * math.cos(b), 1.6 + 1.15 * math.sin(b), 3.66), 0.055, 1.2, marble, sides=12))
    parts += lathe([(1.14 * math.cos(a), 4.55 + 1.25 * math.sin(a)) for a in np.linspace(0, 1.42, 22)], copper, 0.025)
    parts += lathe(((0.26, 5.74), (0.26, 5.82), (0.19, 5.84), (0.19, 6.2), (0.27, 6.24), (0.24, 6.3), (0.12, 6.46), (0.03, 6.56), (0.025, 6.62), (0.002, 7.1)), copper)
    parts.append(ball((0, 1.6, 6.66), 0.07, paint(0xF0BC50, 0.25, 0.9), 3))
    # The clock in its stone case, over the pediment.
    face = [box((0, 0.42, 3.82), (0.98, 0.3, 0.95), marble, 0.03), torus((0, 0.25, 3.84), 0.4, 0.035, paint(0xC89040, 0.35, 0.9), (90, 0, 0)), drum((0, 0.26, 3.84), 0.38, 0.03, paint(0xFFF0CC, 0.5, 0, 0.55), sides=48, turn=(90, 0, 0))]
    face.append(rods([((0.29 * math.sin(a), 0.238, 3.84 + 0.29 * math.cos(a)), (0.345 * math.sin(a), 0.238, 3.84 + 0.345 * math.cos(a))) for a in (k * math.tau / 12 for k in range(12))], 0.011, paint(0x2A1E22, 0.5)))
    face.append(rods([((0, 0.23, 3.8), (0.045, 0.23, 4.13)), ((0, 0.228, 3.84), (0.17, 0.228, 3.7))], 0.016, paint(0x2A1E22, 0.5)))
    return parts + face


def pebbles(entries, color, seed):
    return [stone((x, y, z), r, blend(color, 0x4E4448, (i * 7 % 5) / 9), seed + i * 1.7, (1.15, 0.95, 0.72), 4) for i, (x, y, z, r) in enumerate(entries)]


def lighthouse():
    """The banded tower on its rock, its lamp already lit."""
    rng = random.Random(4)
    parts = pebbles([(rng.uniform(-1.35, 1.35), rng.uniform(-0.85, 0.9), rng.uniform(-0.3, 0.12), rng.uniform(0.55, 1.0)) for _ in range(9)] + [(rng.uniform(-1.9, 1.9), rng.uniform(-1.6, -0.5), -0.12, rng.uniform(0.16, 0.36)) for _ in range(14)], 0x8E7468, 3)
    marble, iron = paint(STONE, 0.9, kind="stone"), paint(IRON, 0.5, 0.6)
    turn = np.linspace(0, math.tau, 72, endpoint=False)
    base, top = 0.78, 5.5

    def girth(z):
        t = (z - base) / (top - base)
        return 0.76 - 0.36 * t + 0.09 * (1 - t) ** 6

    def lathe(profile, color):
        return skin(np.stack([np.stack([r * np.cos(turn), r * np.sin(turn), np.full(72, z)], -1) for r, z in profile]), color)

    parts.append(lathe(((1.1, 0.1), (1.08, 0.7), (1.0, 0.76), (0.98, 0.82), (0.5, 0.84)), marble))
    bands = 5
    for i in range(bands):
        z0, z1 = base + (top - base) * i / bands, base + (top - base) * (i + 1) / bands
        parts.append(lathe([(girth(z), z) for z in np.linspace(z0, z1, 8)], paint((0xF0E8D8, 0xB8402E)[i % 2], 0.85, kind="plaster")))
    # Rust weeping from the gallery's bolts.
    for _ in range(12):
        a, long = rng.uniform(-math.pi, 0), rng.uniform(0.25, 0.8)
        strip = [[((girth(z) + 0.004) * math.cos(a + w), (girth(z) + 0.004) * math.sin(a + w), z) for w in np.linspace(-0.035, 0.035, 4) * (1 - t * 0.7)] for t, z in ((t, top - 0.02 - long * t) for t in np.linspace(0, 1, 6))]
        parts.append(skin(strip, paint(0xB58A6C, 0.95, kind="plaster"), closed=False))
    parts.append(lathe(((0.4, top - 0.12), (0.5, top - 0.03), (0.66, top + 0.02), (0.68, top + 0.09), (0.3, top + 0.1)), paint(0x4A424A, 0.6, kind="stone")))
    rail = [((0.63 * math.cos(a), 0.63 * math.sin(a), top + 0.08), (0.63 * math.cos(a), 0.63 * math.sin(a), top + 0.42)) for a in (k * math.tau / 26 for k in range(26))]
    parts += [rods(rail, 0.009, iron), torus((0, 0, top + 0.42), 0.63, 0.014, iron), torus((0, 0, top + 0.26), 0.63, 0.008, iron)]
    parts += [lathe(((0.34, top + 0.08), (0.34, top + 0.24), (0.31, top + 0.25), (0.02, top + 0.26)), paint(0xF0E8D8, 0.8, kind="plaster"))]
    parts += [ball((0, 0, top + 0.5), 0.13, paint(0xFFE0A0, 0.4, 0, 14), 3, (1, 1, 1.25)), lathe(((0.3, top + 0.25), (0.3, top + 0.76)), glass(0xF4F0DC, 0.02))]
    parts.append(rods([((0.31 * math.cos(a), 0.31 * math.sin(a), top + 0.24), (0.31 * math.cos(a + d), 0.31 * math.sin(a + d), top + 0.76)) for a in (k * math.tau / 10 for k in range(10)) for d in (0, math.tau / 10)], 0.009, iron))
    parts.append(lathe(((0.42, top + 0.74), (0.43, top + 0.79), (0.36, top + 0.88), (0.2, top + 1.03), (0.07, top + 1.1), (0.05, top + 1.14), (0.002, top + 1.15)), paint(0x9E3A2A, 0.6, 0.2)))
    parts += [ball((0, 0, top + 1.19), 0.055, paint(0xE8B048, 0.3, 0.9), 3), rods([((0, 0, top + 1.2), (0, 0, top + 1.6))], 0.008, iron)]
    parts += place(door(0, 0.34, 0.68, 0x3F6F78, 0.03), (0, -0.88, 0.84), scale=1)
    parts += [box((0, -0.72, 1.18), (0.5, 0.34, 0.76), marble, 0.03)]
    for z in (2.35, 3.45, 4.5):
        r = girth(z)
        parts += [box((0, -r + 0.03, z), (0.26, 0.12, 0.38), marble, 0.015), box((0, -r - 0.02, z), (0.17, 0.05, 0.29), paint(0xFFB95E, 0.5, 0, 1.6), 0), rods([((0, -r - 0.05, z - 0.14), (0, -r - 0.05, z + 0.14)), ((-0.08, -r - 0.05, z), (0.08, -r - 0.05, z))], 0.009, iron)]
    return parts


def hull(long, wide, high, color, trim, deck):
    """A boat's hull along x, bow to +x, waterline at z = 0."""
    stations = 40

    def beam(t):
        return wide / 2 * (1 - max(0, (t - 0.42) / 0.58) ** 2.1) * (0.82 + 0.18 * min(1, t / 0.25))

    def loop(level, spread, lift=0.0):
        """One ring round the hull at a share of its height, fuller higher up."""
        side = []
        for i in range(stations + 1):
            t = i / stations
            sheer = high * (level + lift * (0.55 * max(0, t - 0.45) ** 2 + 0.12 * max(0, 0.3 - t) ** 2))
            side.append(((t - 0.5) * long * (1 + 0.1 * max(0, level) * (t > 0.5) * (t - 0.5) * 2), beam(t) * spread, sheer))
        return [(x, -y - 0.004, z) for x, y, z in side] + [(x, y + 0.004, z) for x, y, z in reversed(side)]

    body = [loop(a, b, max(0, a)) for a, b in ((-0.35, 0.45), (-0.15, 0.72), (0.08, 0.88), (0.3, 0.955), (0.48, 0.985), (0.62, 1.0))]
    parts = [loft(body, paint(color, 0.45, kind="plaster"), smooth=True, caps=True)]
    parts[0].data.set_sharp_from_angle(angle=math.radians(50))
    parts.append(loft([loop(0.6, 1.0, 0.6), loop(0.62, 1.04, 0.62), loop(0.68, 1.045, 0.68), loop(0.7, 1.01, 0.7)], paint(blend(trim, 0x5A3A28, 0.3), 0.5, kind="wood"), smooth=True))
    parts.append(loft([loop(0.68, 1.0, 0.68), loop(0.98, 1.03, 0.98), loop(1.0, 1.05, 1.0), loop(1.02, 1.03, 1.02), loop(1.0, 0.96, 1.0), loop(0.8, 0.94, 0.8)], paint(trim, 0.5, kind="plaster"), smooth=True, caps=False))
    parts.append(loft([loop(0.78, 0.95, 0.8), loop(0.8, 0.95, 0.8)], paint(deck, 0.7, kind="wood")))
    # Weed and rust along the waterline.
    parts.append(loft([loop(-0.1, 0.785), loop(0.06, 0.885), loop(0.075, 0.888)], paint(0x5A3A30, 0.9, kind="stone"), smooth=True, caps=False))
    return parts


def words(text, at, size, color, turn=(90, 0, 0)):
    """Painted lettering."""
    font = bpy.data.curves.new("words", "FONT")
    font.body, font.size, font.extrude = text, size, 0.004
    font.align_x, font.align_y = "CENTER", "CENTER"
    font.materials.append(paint(color, 0.6))
    part = bpy.data.objects.new("words", font)
    bpy.context.scene.collection.objects.link(part)
    return place([part], at, turn)


def ferry():
    """The Beach Town ferry, forty years on the same crossing."""
    white, teal, rust = paint(0xEDE6D6, 0.55, kind="plaster"), paint(0x2F8276, 0.5, kind="plaster"), paint(0x94573A, 0.95, kind="stone")
    iron, warm, dark = paint(0xE6E0D2, 0.5), paint(0xFFBC66, 0.5, 0, 1.6), paint(0x26343A, 0.08, kind="varnish")
    parts = hull(5.6, 1.75, 0.85, 0xEDE6D6, 0x2F8276, 0xA87850)
    parts += [box((-0.55, 0, 1.08), (3.1, 1.25, 0.8), white, 0.05), box((-0.55, 0, 1.5), (3.45, 1.55, 0.06), teal, 0.02), box((0.35, 0, 1.86), (1.15, 1.0, 0.66), white, 0.05), box((0.35, 0, 2.21), (1.42, 1.2, 0.06), paint(0xB8402E, 0.55, kind="plaster"), 0.02)]
    for i in range(7):
        x = -1.86 + i * 0.44
        parts += [box((x, -0.625, 1.16), (0.35, 0.03, 0.36), teal, 0.02), box((x, -0.635, 1.16), (0.29, 0.03, 0.3), warm if i != 4 else dark, 0.01)]
    for x in (0.0, 0.35, 0.7):
        parts.append(box((x, -0.5, 1.94), (0.28, 0.03, 0.3), dark, 0.01))
    parts += [box((0.925, y, 1.94), (0.03, 0.26, 0.3), dark, 0.01) for y in (-0.3, 0, 0.3)]
    turn = np.linspace(0, math.tau, 40, endpoint=False)
    for low, high, color in ((1.5, 2.12, paint(0xB8402E, 0.55, kind="plaster")), (2.12, 2.3, white), (2.3, 2.5, paint(0x2A2428, 0.6))):
        parts.append(skin([[(-1.25 - (z - 1.5) * 0.12 + 0.27 * math.cos(a), 0.2 * math.sin(a), z) for a in turn] for z in (low, high)], color, caps=True))
    parts.append(tube([(-1.02, -0.1, 1.5), (-1.02, -0.1, 2.35)], 0.022, paint(0xC89040, 0.3, 0.9), smooth=False))
    rail, posts = [], []
    for z in (1.66, 1.8):
        rail += [((-2.2, s * 0.74, z), (1.1, s * 0.74, z)) for s in (-1, 1)] + [((-2.2, -0.74, z), (-2.2, 0.74, z))]
    posts += [((-2.2 + k * 0.33, s * 0.74, 1.5), (-2.2 + k * 0.33, s * 0.74, 1.8)) for k in range(11) for s in (-1, 1)]
    posts += [((-2.5 + k * 0.2, -0.76, 0.86), (-2.5 + k * 0.2, -0.76, 1.12)) for k in range(3)]
    rail += [((-2.55, -0.76, 1.12), (-2.1, -0.76, 1.12))]
    for k in range(6):
        t = k / 5
        x, y = 1.25 + 1.45 * t, 0.8 - 0.74 * t ** 1.7
        posts += [((x, s * y, 0.88 + 0.1 * t), (x, s * y, 1.2 + 0.12 * t)) for s in (-1, 1)]
        if k < 5:
            t1 = (k + 1) / 5
            x1, y1 = 1.25 + 1.45 * t1, 0.8 - 0.74 * t1 ** 1.7
            rail += [((x, s * y, 1.2 + 0.12 * t), (x1, s * y1, 1.2 + 0.12 * t1)) for s in (-1, 1)]
    parts += [rods(rail, 0.012, iron), rods(posts, 0.01, iron)]
    # Mast, stays and a string of signal flags.
    mast = (0.0, 0, 3.3)
    parts += [rods([((0.0, 0, 2.2), mast)], 0.03, paint(0x8A5A3A, 0.6, kind="post"), 10), rods([((-0.28, 0, 2.95), (0.28, 0, 2.95))], 0.016, paint(0x8A5A3A, 0.6))]
    parts.append(rods([(mast, (2.75, 0, 1.3)), (mast, (-2.5, 0, 1.1)), (mast, (0.0, -0.72, 1.52)), (mast, (0.0, 0.72, 1.52))], 0.006, paint(0x3A3030, 0.7), 5))
    for k in range(1, 9):
        p = Vector(mast).lerp(Vector((2.75, 0, 1.3)), k / 9.5)
        parts.append(solid([tuple(p), tuple(p + Vector((0.13, 0, -0.095))), tuple(p + Vector((0.03, -0.03, -0.24)))], [(0, 1, 2)], paint((0xC8443A, 0xE8B848, 0x2F8276, 0x44689E)[k % 4], 0.9, kind="cloth")))
    flag = [[(-2.5 - 0.62 * u, 0.05 * math.sin(u * 8), 1.86 - 0.32 * v - 0.08 * u) for u in np.linspace(0, 1, 14)] for v in (0, 0.33, 0.66, 1)]
    parts += [skin(flag, paint(0xE8B848, 0.9, kind="cloth"), closed=False), rods([((-2.5, 0, 0.85), (-2.5, 0, 1.9))], 0.016, iron)]
    for i in range(4):
        x = -1.9 + i * 0.95
        parts += place([torus((0, 0, 0), 0.14, 0.05, paint(0x201C20, 0.85, kind="leather"), sides=24)], (x, -0.93, 0.42), (90, 0, 0)) + [rods([((x, -0.9, 0.56), (x, -0.89, 0.86))], 0.009, paint(0xB89A6A, 0.9), 5)]
    parts += place([torus((0, 0, 0), 0.12, 0.035, paint(0xD8503A, 0.6), sides=28)], (1.0, -0.73, 1.72), (90, 0, 0))
    rng = random.Random(9)
    for _ in range(9):
        x, long = rng.uniform(-2.2, 1.0), rng.uniform(0.07, 0.24)
        parts.append(skin([[(x + s * 0.02 * (1 - t), -0.635, 0.98 - long * t) for s in (-1, 1)] for t in (0, 0.5, 1)], rust, closed=False))
    parts += words("BEACH TOWN", (-1.43, -0.935, 0.79), 0.135, 0xF4ECD8)
    parts += words("PORT CONCORD FERRY", (-0.55, -0.79, 1.5), 0.075, 0xF4ECD8)
    for robe, x, y, facing in ((0xF2A83C, 1.62, -0.15, -20), (0x6FA8FF, -0.6, -0.42, 10), (0x9B8CFF, -1.85, -0.3, -30)):
        parts += guardian(robe, (x, y, 0.78 if x > 1.5 else 1.52), facing, 0.42)
    return parts


def sailboat(sail, body):
    """A small gaff-free sloop with wind in her canvas."""
    parts = hull(2.4, 0.82, 0.45, body, 0xE8DCC4, 0xB08050)
    wood = paint(0x8A5A38, 0.5, kind="post")
    parts += [rods([((0.12, 0, 0.3), (0.12, 0, 3.2))], 0.03, wood, 10), rods([((0.12, 0, 0.72), (-1.05, -0.2, 0.74))], 0.022, wood, 8)]
    canvas, jib = paint(sail, 0.9, kind="cloth"), paint(0xF0E6D0, 0.9, kind="cloth")

    def panel(tack, clew, head, belly, color):
        tack, clew, head = Vector(tack), Vector(clew), Vector(head)
        rows = []
        for v in np.linspace(0, 1, 26):
            a, b = tack.lerp(head, v), clew.lerp(head, v)
            row = []
            for u in np.linspace(0, 1, 18):
                p = a.lerp(b, u)
                p.y -= belly * math.sin(u * math.pi) ** 0.8 * (1 - v) ** 0.5 * math.sin(min(1, v * 3 + 0.35) * math.pi / 2)
                p.x -= 0.09 * math.sin(v * math.pi) * u
                row.append(tuple(p))
            rows.append(row)
        cloth = skin(rows, color, closed=False)
        seams = [tube([(x, y - 0.006, z) for x, y, z in rows[k][::4] + [rows[k][-1]]], 0.005, paint(blend(0xF0E6D0, 0x8A7050, 0.4), 0.9)) for k in (5, 10, 15, 20)]
        return [cloth, *seams]

    parts += panel((0.08, 0, 0.78), (-1.02, -0.2, 0.78), (0.09, 0, 3.12), 0.24, canvas)
    parts += panel((1.2, 0, 0.6), (0.2, -0.16, 0.66), (0.17, 0, 2.75), 0.2, jib)
    parts.append(rods([((0.12, 0, 3.18), (1.25, 0, 0.56)), ((0.12, 0, 3.18), (-1.18, 0, 0.44)), ((0.12, 0, 2.6), (0.05, -0.38, 0.42)), ((0.12, 0, 2.6), (0.05, 0.38, 0.42)), ((-0.9, -0.17, 0.74), (-0.85, 0, 0.42))], 0.005, paint(0x4A3A30, 0.8), 5))
    parts.append(solid([(0.12, 0, 3.32), (-0.2, 0.03, 3.26), (0.12, 0, 3.2)], [(0, 1, 2)], paint(0xC8443A, 0.9)))
    parts += guardian(0x5FD3B0 if sail % 2 else 0x7FC8D8, (-0.72, 0.05, 0.3), 100, 0.38)
    return parts


def tree(rng):
    """A garden tree; kept light, since towns are full of them."""
    return broadleaf(rng.randrange(9999), rng.choice((0x748F42, 0x5F8246, 0x8A9A4C)), 1.6, 0.7, 1800)


def cypress():
    return cypress_tree(2, 2.6, 2200)


def street_lamp():
    """A wrought post with a four-sided lantern."""
    iron = paint(IRON, 0.5, 0.6)
    turn = np.linspace(0, math.tau, 20, endpoint=False)
    post = [skin([[(r * math.cos(a), r * math.sin(a), z) for a in turn] for r, z in ((0.09, 0), (0.09, 0.05), (0.05, 0.1), (0.045, 0.28), (0.06, 0.3), (0.026, 0.34), (0.02, 1.2), (0.04, 1.23), (0.015, 1.26))], iron)]
    post += [rods([((0.05 * c, 0.05 * s, 1.27), (0.09 * c, 0.09 * s, 1.5)) for c, s in ((1, 1), (1, -1), (-1, 1), (-1, -1))] + [((-0.13, 0, 1.18), (0.13, 0, 1.18))], 0.008, iron), box((0, 0, 1.27), (0.12, 0.12, 0.015), iron, 0)]
    post += [drum((0, 0, 1.56), 0.15, 0.12, iron, top=0.02, sides=4, turn=(0, 0, 45)), ball((0, 0, 1.38), 0.05, paint(0xFFD28A, 0.4, 0, 12), 2, (1, 1, 1.3))]
    return post


def water():
    """The harbour, with just enough chop to break up the town's reflection."""
    return sea(0x0F4450, 0.3, 1.0)


def clone(parts, at, turn=0.0, scale=1.0):
    """The same meshes standing somewhere else."""
    copies = []
    for part in parts:
        copy = part.copy()
        copy.hide_render = False
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
    return place(copies, at, (0, 0, turn), scale)


def shelve(parts):
    """Keeps a pattern to clone from out of the picture."""
    for part in parts:
        part.hide_render = True
    return parts


def hills():
    """Far ridges, folded and wooded, paler with distance."""
    for i, (back, high, color, haze, glow) in enumerate(((62, 6.5, 0x5E6A48, 0xB9A6A8, 0.3), (100, 12, 0x5E6A54, 0xD2B4AA, 0.5), (160, 20, 0x6A7068, 0xE6C4B0, 0.72))):
        n, m = 260, 40
        x = np.linspace(-back * 1.7, back * 1.7, n)
        grid = []
        for j in range(m):
            t = j / (m - 1)
            row = []
            for px in x:
                p = Vector((px / back * 3.2 + i * 9, t * 1.3, i * 4.0))
                shape = 0.42 + 0.55 * noise.fractal(Vector((p.x * 0.7, 0, p.z)), 1, 2, 3) + 0.22 * noise.ridged_multi_fractal(p * 1.5, 1.0, 2.0, 5, 1.0, 2.0) * t
                row.append((px, back + t * back * 0.35, -0.5 + high * max(0.05, shape) * math.sin(t * math.pi / 2)))
            grid.append(row)
        land = bpy.data.materials.new("far land")
        land.use_nodes = True
        nodes, links = land.node_tree.nodes, land.node_tree.links
        shader = nodes["Principled BSDF"]
        shader.inputs["Roughness"].default_value = 1
        spots = nodes.new("ShaderNodeTexNoise")
        spots.inputs["Scale"].default_value = 60 / back
        spots.inputs["Detail"].default_value = 10
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.4, linear(blend(color, 0x2A3024, 0.4))
        ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.62, linear(blend(color, 0xC8A878, 0.45))
        where = nodes.new("ShaderNodeTexCoord")
        links.new(where.outputs["Object"], spots.inputs["Vector"])
        links.new(spots.outputs[0], ramp.inputs[0])
        links.new(ramp.outputs[0], shader.inputs["Base Color"])
        air, mix = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeMixShader")
        air.inputs[0].default_value = linear(haze)
        air.inputs[1].default_value = 0.75
        mix.inputs[0].default_value = glow
        links.new(shader.outputs[0], mix.inputs[1])
        links.new(air.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], nodes["Material Output"].inputs["Surface"])
        skin(grid, land, closed=False)


def gull(at, scale, turn):
    """A gull with bent wings and dark tips."""
    white, grey, tip = paint(0xF4F0E8, 0.8), paint(0xA8ACB2, 0.8), paint(0x2A282C, 0.8)
    parts = [ball((0, 0, 0), 0.1, white, 3, (0.8, 2.5, 0.75)), ball((0, -0.24, 0.045), 0.062, white, 3), drum((0, -0.33, 0.03), 0.018, 0.09, paint(0xE8A030, 0.5), top=0.004, sides=8, turn=(100, 0, 0))]
    for s in (-1, 1):
        rows = []
        for u in np.linspace(0, 1, 14):
            chord = 0.24 * (1 - u ** 2.2) + 0.02
            z = 0.3 * math.sin(u * 2.2) - 0.05 * u
            lead = -0.1 + 0.2 * u ** 2 - 0.06 * math.sin(u * math.pi)
            rows.append([(s * (0.05 + 1.0 * u), lead + chord * v, z + 0.03 * math.sin(v * math.pi)) for v in np.linspace(0, 1, 5)])
        parts += [skin(rows[:11], grey, closed=False), skin(rows[10:], tip, closed=False)]
    place(parts, at, turn, scale)


def town():
    """Four climbing streets of houses, their terraces, gardens and washing."""
    rng = random.Random(23)
    trees = [shelve(broadleaf(40 + k, c, 1.6, 0.75, 1900)) for k, c in enumerate((0x748F42, 0x5F8246, 0x8A9A4C))]
    dark = shelve(cypress_tree(2, 2.7, 2400))
    turf = paint(0x7E8448, 0.95, kind="ground")
    for i, (back, z, x0, x1) in enumerate(STREETS):
        west, east = x0 - 4.9, x1 + 1.0
        box(((west + east) / 2, back + 6, z / 2 - 1), (east - west, 13.2, z + 2), turf if i > 0 else paint(STONE, 0.9, kind="stone"), 0)
        if i > 0:
            masonry(west, east, STREETS[i - 1][1] + 0.0, z + 0.06, back - 0.68, 30 + i, 0.19, blend(STONE, 0x9A7A66, 0.15 * i))
            box(((west + east) / 2, back - 0.7, z + 0.1), (east - west, 0.34, 0.09), paint(TRIM, 0.9, kind="stone"), 0.02)
            spots = [(rng.uniform(west, east), back - rng.uniform(0.05, 0.5), z) for _ in range(260)]
            grass(spots, 0.09, 0x8A8F4A, i, 6)
            hang = []
            for _ in range(7):
                cx = rng.uniform(x0, x1)
                hang += [((cx + rng.gauss(0, 0.35), back - 0.86 - rng.random() * 0.08, z + 0.12 - abs(rng.gauss(0, 0.28))), (0, -0.8, -0.5)) for _ in range(170)]
            leaves(hang, 0.05, 0x5F7E3A, 70 + i, 1.5)
        x, count = x0 - 4.4, 0
        while x < x1 - 1.4:
            wide = rng.uniform(1.6, 2.4)
            if not (i == 3 and -4.9 < x + wide / 2 < 1.6):
                wall, roof = WALLS[(count * 3 + i * 2) % len(WALLS)], ROOFS[(count + i * 2) % len(ROOFS)]
                place(house(rng, wide, rng.uniform(1.9, 3.2), wall, roof, i == 0), (x + wide / 2, back + 0.25 + rng.uniform(-0.08, 0.12), z))
            gap = rng.choice((0.04, 0.04, 0.04, 0.6))
            if gap > 0.5:
                clone(dark if rng.random() < 0.6 else trees[count % 3], (x + wide + 0.3, back + 0.7, z), rng.uniform(0, 360), rng.uniform(0.7, 1.0))
            x += wide + gap
            count += 1
        for k in range(5):
            clone(trees[k % 3], (rng.uniform(x0, x1), back + 2.6, z), rng.uniform(0, 360), rng.uniform(0.9, 1.35))
        clone(dark, (x1 - 0.1, back + 0.7, z), 40 * i, 1.0 + i * 0.08)
        clone(trees[i % 3], (x1 + 0.6, back + 0.5, z), 90 * i, 1.0)
        # The bare end of each terrace is a rocky, overgrown bank.
        if i > 0:
            for end, out in ((east, 1), (west, -1)):
                for k in range(7):
                    py = back + k * 1.05
                    stone((end + out * rng.uniform(-0.1, 0.25), py, z - rng.uniform(0.5, 1.0)), rng.uniform(0.7, 1.0), 0x9A8468, rng.uniform(0, 60), (0.7, 1.0, 1.0), 4)
                    clone(trees[k % 3], (end + out * rng.uniform(-0.5, 0.2), py, z - 0.15), rng.uniform(0, 360), rng.uniform(0.7, 1.1))
                bank = [((end + out * rng.uniform(-0.6, 0.75), back - 0.6 + rng.uniform(0, 6), z - rng.uniform(-0.1, 1.3)), (0.6 * out, -0.4, 0.6)) for _ in range(1700)]
                leaves(bank, 0.075, 0x657A3C, 90 + i, 1.5)
    place(city_hall(), (-1.7, 11.9, 4.9), scale=1.08)
    for x, y, s in ((-4.6, 11.7, 1.3), (1.4, 11.7, 1.35), (-5.2, 12.8, 1.5), (2.3, 13.2, 1.5)):
        clone(dark, (x, y, 4.6), x * 40, s)
    # Washing across the second street.
    for x, y, z, w in ((-5.6, 5.0, 3.35, 1.9), (0.2, 5.05, 3.5, 1.7)):
        rods([((x + w * k / 8, y, z - 0.14 * math.sin(k / 8 * math.pi)), (x + w * (k + 1) / 8, y, z - 0.14 * math.sin((k + 1) / 8 * math.pi))) for k in range(8)], 0.005, paint(0x5A4A40, 0.9), 5)
        for k in range(5):
            u = 0.12 + k * 0.17
            cx, cz, cw, ch = x + w * u, z - 0.14 * math.sin(u * math.pi), rng.uniform(0.12, 0.22), rng.uniform(0.2, 0.36)
            sheet = [[(cx + cw * (p - 0.5), y + 0.03 * math.sin(p * 7 + k) * v, cz - ch * v) for p in np.linspace(0, 1, 8)] for v in np.linspace(0, 1, 6)]
            skin(sheet, paint((0xF0E8DA, 0x8FB0CC, 0xD8705A, 0xF0E8DA, 0xE8C070)[k], 0.9, kind="cloth"), closed=False)


def barrel(at):
    wood, iron = paint(0x8E6238, 0.7, kind="post"), paint(0x4A3E3A, 0.6, 0.7)
    turn = np.linspace(0, math.tau, 40, endpoint=False)
    parts = [skin([[(r * math.cos(a) * (1 - 0.02 * (k % 4 == 0)), r * math.sin(a) * (1 - 0.02 * (k % 4 == 0)), z) for k, a in enumerate(turn)] for r, z in ((0.15, 0), (0.175, 0.1), (0.187, 0.22), (0.175, 0.34), (0.15, 0.44), (0.138, 0.44), (0.137, 0.42), (0.001, 0.42))], wood)]
    parts += [torus((0, 0, z), r, 0.009, iron, sides=30) for r, z in ((0.162, 0.05), (0.183, 0.15), (0.183, 0.29), (0.162, 0.39))]
    place(parts, at)


def crate(at, size, turn):
    wood = paint(0xA87848, 0.8, kind="wood")
    s = size
    slats = [((0, y * s / 2, -s / 2 + s * (k + 0.5) / 5), (s, 0.02, s / 5 - 0.012)) for y in (-1, 1) for k in range(5)]
    slats += [((x * s / 2, 0, -s / 2 + s * (k + 0.5) / 5), (0.02, s, s / 5 - 0.012)) for x in (-1, 1) for k in range(5)]
    posts = [((x * s / 2.05, y * (s / 2 + 0.012), 0), (0.05, 0.02, s)) for x in (-1, 1) for y in (-1, 1)]
    place([bricks(slats, wood, 0.004), bricks(posts, wood, 0.004), box((0, 0, 0), (s - 0.05, s - 0.05, s - 0.05), 0x3A2A20, 0)], at, (0, 0, turn))


def quay():
    """The waterfront: tide-stained stone, a timber jetty and the day's cargo."""
    box((-6, 1.5, -0.25), (27, 3.1, 1.8), paint(0xC8AC88, 0.9, kind="stone"), 0.02)
    masonry(-19.5, 7.4, -0.5, 0.18, -0.14, 5, 0.27, blend(STONE, 0x4E5040, 0.6))
    masonry(-19.5, 7.4, 0.18, 0.62, -0.14, 6, 0.23, STONE)
    rng = random.Random(3)
    bricks([((-19.3 + i * 0.62, -0.08, 0.67), (0.6, 0.42, 0.13)) for i in range(43)], paint(TRIM, 0.85, kind="stone"), 0.02)
    paving = []
    for r in range(7):
        x = -15 + rng.random() * 0.3
        while x < 7.2:
            w = rng.uniform(0.35, 0.7)
            paving.append(((x + w / 2, 0.36 + r * 0.33, 0.655 + rng.uniform(-0.005, 0.005)), (w - 0.015, 0.315, 0.05)))
            x += w
    bricks(paving, paint(0xBFA586, 0.8, kind="stone"), 0.008)
    lamp_ = shelve(street_lamp())
    for x in (-11.6, -8.5, -5.4, -2.3, 0.8, 5.3):
        clone(lamp_, (x, 0.22, 0.7))
        lamp((x, 0.05, 2.1), 0xFFC070, 9, 0.06)
    post = paint(0x6A4C38, 0.9, kind="post")
    for i in range(13):
        drum((-15 + i * 1.75, -0.36, 0.05), 0.085, 1.5 + rng.uniform(-0.1, 0.15), post, sides=14, turn=(rng.uniform(-2, 2), rng.uniform(-2, 2), 0))
    for x in (-6.9, -3.9, -0.9, 6.3):
        drum((x, 0.06, 0.83), 0.075, 0.2, paint(IRON, 0.6, 0.7), top=0.06, sides=18)
        drum((x, 0.06, 0.95), 0.1, 0.06, paint(IRON, 0.6, 0.7), sides=18, bevel=0.012)
    # The jetty: loose planks on tarred posts.
    for k in range(27):
        box((3.2 + rng.uniform(-0.03, 0.03), -4.25 + k * 0.158, 0.52 + rng.uniform(-0.006, 0.006)), (1.2 + rng.uniform(-0.05, 0.05), 0.146, 0.05), paint(blend(0x9A7656, 0x6E5A4C, rng.random()), 0.85, kind="wood"), 0.006, (0, 0, rng.uniform(-0.8, 0.8)))
    box((2.75, -2.2, 0.45), (0.1, 4.2, 0.1), post, 0.01)
    box((3.65, -2.2, 0.45), (0.1, 4.2, 0.1), post, 0.01)
    for y in (-4.15, -2.9, -1.6):
        for x in (2.62, 3.78):
            drum((x, y, 0.12), 0.075, 1.5, post, sides=14)
            torus((x, y, 0.72), 0.085, 0.016, paint(0xB89A6A, 0.95, kind="cloth"), sides=20)
    rods([((3.78, -4.1, 0.86), (3.78, -2.9, 0.78)), ((3.78, -2.9, 0.78), (3.78, -1.6, 0.86))], 0.014, paint(0xB89A6A, 0.95), 8)
    for x, y, s, lift in ((-3.7, 0.62, 0.42, 0), (-3.2, 0.72, 0.36, 0), (-3.55, 0.64, 0.3, 0.42), (5.9, 0.6, 0.4, 0), (-9.7, 0.55, 0.4, 0)):
        crate((x, y, 0.7 + s / 2 + lift), s, rng.uniform(-22, 22))
    for x, y in ((-2.75, 0.55), (-2.4, 0.75), (6.4, 0.75), (-9.2, 0.7)):
        barrel((x, y, 0.69))
    for k in range(4):
        torus((-6.3, 0.35, 0.72 + k * 0.035), 0.16 - 0.008 * k, 0.02, paint(0xB89A6A, 0.95, kind="cloth"), sides=26)
    for robe, x, y, facing in ((0x6FA8FF, 1.9, 0.6, 25), (0xD8705A, 2.45, 0.72, -40), (0x5FD3B0, -1.2, 0.6, 10), (0xF2C230, -6.9, 0.75, -15), (0x9B8CFF, 3.2, -3.7, 0)):
        guardian(robe, (x, y, 0.69 if y > 0 else 0.55), facing, 0.5)
    skiff = hull(1.7, 0.66, 0.34, 0x2F6A7E, 0xE8DCC4, 0xA87850) + [box((x, 0, 0.27), (0.14, 0.56, 0.03), paint(0xB08050, 0.7, kind="post"), 0.006) for x in (-0.4, 0.1)]
    place(skiff, (-0.9, -1.0, 0), (0, 0, 6))
    place(hull(1.5, 0.6, 0.32, 0xC8973E, 0x8E3A30, 0xA87850), (-3.1, -1.05, 0), (0, 0, -5))
    rods([((-0.05, -0.95, 0.3), (-0.9, 0.0, 0.85)), ((-3.85, -1.0, 0.26), (-3.9, 0.0, 0.85))], 0.012, paint(0xB89A6A, 0.95), 6)


def build(wide):
    """Lays out the scene; the wide framing is for phones, where the card is short."""
    daylight(13, 118, 0.12, haze=2.2, clouds=0.72, cloud_color=0xFFD8BC, seed=2.0, fill=1.0)
    sun((72, 0, 52), 0xFFBE82, 4.6, 0.8)
    water()
    hills()
    town()
    quay()
    place(lighthouse(), (9.0, 1.2, 0.1) if wide else (7.6, 2.0, 0.1), scale=1.12 if wide else 1.22)
    place(ferry(), (8.0, -5.4, 0) if wide else (2.5, -7.8, 0), (0, 0, -12), 0.95)
    place(sailboat(0xC8573E, 0x2F5F7A), (-5.6, -4.4, 0) if wide else (-2.7, -4.9, 0), (0, 0, 18), 0.85)
    place(sailboat(0xE0B04A, 0x7E3630), (14.5, 16, 0) if wide else (10.4, 22, 0), (0, 0, 160), 1.0)
    for at, scale, turn in (((4.4, -1, 9.2), 0.5, (12, 18, 30)), ((5.6, 0.5, 10.1), 0.42, (5, -14, 50)), ((2.6, 1, 10.6), 0.36, (0, 10, 10)), ((6.4, -9, 2.9), 0.3, (0, 20, 60))):
        gull(at, scale, turn)
    if wide:
        camera((3.0, -34, 8.6), (0.9, 3, 4.3), 59)
    else:
        camera((5.4, -34, 9.4), (1.7, 3, 4.1), 46)


# Shared with the other picture scripts.
__all__ = ["build", "city_hall", "cypress", "ferry", "house", "hull", "lighthouse", "ring", "sailboat", "street_lamp", "tree", "water"]
