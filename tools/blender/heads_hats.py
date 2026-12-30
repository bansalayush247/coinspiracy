"""Hats of every kind, made to sit on a bare head with its hair pressed flat.

Slots: `main` and `dark` for the crown and the brim, `band`, `stitch` for seams and piping, `badge` and `mark` for an
emblem's ground and figure, `metal`, `inside`, `peak` for a shiny visor, and a few of single hats.
"""
import math
from dataclasses import replace

import numpy as np

from heads_clay import Block, curve, egg, from_kit, limb, mix, molded, onto, smax, smin, step, to_kit, unit, uphill
from heads_faces import scalp, sided
from heads_hair import SEAT_RISE, coat, grow, hairline, lock, roots, taper
from heads_sheets import LONG, SEAT_AT, WIDE, bow, brim, capped, cord, oval, plate, profile, regular, round_, seated, sheet, turned

# Rows and columns at each level of detail: large plain parts, ones with more to them, bands, and small things.
CROWN = ((13, 40), (8, 20), (5, 11))
FULL = ((18, 56), (9, 26), (5, 12))
EDGE = ((11, 56), (7, 28), (5, 12))
BAND = ((4, 40), (3, 20), (2, 11))
THIN = ((40, 5), (20, 3), None)
SMALL = ((5, 12), (4, 6), None)


def front(angles, sharp=1.0):
    """1 at the front of a hat, 0 at its sides and back."""
    return np.maximum(np.cos(angles), 0) ** sharp


def ring_path(factor, more, height, sides=96):
    """A line round a hat."""
    a = round_(sides)
    return np.concatenate([oval(a, factor, more), np.broadcast_to(np.asarray(height, float), sides)[:, None]], 1)


def hoop(slot, path, radius, counts=THIN, **more):
    """A cord all the way round."""
    return sheet(slot, cord(path, radius, 8, closed=True, **more), counts, closed=True, out=None)


def line(slot, path, radius, counts=((14, 5), (7, 3), None), **more):
    """A cord from one place to another."""
    return sheet(slot, capped(cord(path, radius, 8, **more)), counts)


def band(slot, low, high, factor=1.0, more=2.2, thick=1.6, bend=None, counts=BAND, slant=0.0):
    """A band round the foot of a crown."""
    rows = [(factor, more - thick, low), (factor, more, low + 0.8), (factor, more - slant, high - 0.8), (factor, more - slant - thick, high)]
    return sheet(slot, turned(rows, bend), counts)


# ---- Caps ----

def cap_crown(high=108.0, steep=0.0, slouch=0.0, back=0.0, flat=0.0):
    """The shape of a cap: how high, how upright its front is, how soft, and how low its back comes."""
    outline = profile([(1.0, 1.0, -4), (1.0, 1.5, 10), (0.99, 1.0, high * 0.36), (0.93, 0, high * 0.6), (0.77, 0, high * 0.82), (0.5, 0, high * 0.95), (0.22, 0, high * 0.995), (0.0, 0, high)], 60)

    def bend(grid, angles, t):
        height = grid[..., 2]
        rise = step(0, high * 0.7, height)
        grid = grid.copy()
        grid[..., 0] += front(angles, 1.3) * steep * rise * step(high * 1.02, high * 0.72, height)
        grid[..., 2] += front(angles, 1.3) * steep * 0.55 * rise * step(1.0, 0.7, t) - back * front(angles + math.pi, 1.0) * step(20, -4, height)
        if slouch:
            fold = np.sin(angles * 3 + 0.6) * 0.5 + np.sin(angles * 5 + 2.1 + t * 5) * 0.5
            grid[..., :2] *= 1 + (slouch * 0.012 * fold * np.sin(np.clip(t, 0, 1) * math.pi))[..., None]
            grid[..., 2] -= slouch * 1.6 * np.maximum(np.cos(angles - 2.6), 0) * step(0.45, 0.8, t) * step(1.0, 0.8, t)
        if flat:
            grid[..., 2] = np.minimum(height, high * (1 - flat) + (height - high * (1 - flat)) * 0.25)
        return grid

    return turned(outline, bend)


def cap_brim(long=68.0, arch=13.0, droop=6.0, wide=74.0, square=0.62, thick=3.4, tilt=0.0):
    """A cap's peak: how far it reaches, how much it is arched and dips, and how square its corners are."""
    s = np.linspace(-1, 1, 49)
    inner = np.stack([LONG * np.cos(s * 1.15), WIDE * np.sin(s * 1.15), np.full(49, 1.0)], -1)
    corner = np.array((LONG * math.cos(1.15) + 3, wide + 4))
    a = s * math.pi / 2
    outer = np.stack([corner[0] + (LONG + long - corner[0]) * np.abs(np.cos(a)) ** square, corner[1] * np.sign(a) * np.abs(np.sin(a)) ** 0.8, np.zeros(49)], -1)
    ts = np.concatenate([np.linspace(0, 0.92, 9), (0.965, 0.99, 1.0)])
    upper, lower = [], []
    for t in ts:
        flat = mix(inner, outer, t)
        z = 1.0 - arch * (flat[:, 1] / wide) ** 2 * t**0.7 - droop * t**1.5 + tilt * t
        # Its rim is rounded, and its corners close up.
        half = thick / 2 * math.sqrt(max(1 - max(0.0, (t - 0.92) / 0.08) ** 2, 0.03)) * np.maximum(1 - np.abs(s) ** 14, 0.03)
        for side, out in ((1, upper), (-1, lower)):
            out.append(np.stack([flat[:, 0], flat[:, 1], z + side * half], -1))
    return np.stack(upper + lower[::-1])


BRIM = ((10, 21), (6, 11), (4, 6))


def seams(grid, count=6, start=0.0, slot="stitch", radius=1.0, low=4):
    """Raised seams from the foot of a crown to its button."""
    sides = grid.shape[1]
    out = []
    for k in range(count):
        column = int(round((start + k / count) * sides)) % sides
        path = grid[low:-2, column]
        out.append(line(slot, path[:: max(len(path) // 16, 1)], radius, ((9, 4), (5, 3), None)))
    return out


def button(at, size, slot="dark"):
    rows = [(0.98, -1.5), (1.0, 0.5), (0.86, 2.6), (0.5, 3.8), (0.0, 4.2)]
    a = round_(16)
    grid = np.stack([np.stack([at[0] + size * r * np.cos(a), at[1] + size * r * np.sin(a), np.full(16, at[2] + z)], -1) for r, z in rows])
    return sheet(slot, grid, SMALL)


def before(grid, up):
    """The middle of a crown's front at a height, and the way it faces there."""
    column = grid[:, 0]
    k = int(np.abs(column[: len(column) * 2 // 3, 2] - up).argmin())
    along = column[k + 1] - column[k - 1]
    return column[k], unit(np.array((along[2], 0, -along[0])))


def visor_edge(peak, slot="stitch", radius=1.1):
    """Piping along the rim of a peak."""
    middle = len(peak) // 2
    return line(slot, (peak[middle - 1] + peak[middle]) / 2, radius, ((18, 4), (9, 3), None))


def cap(crown, peak, seam=6, more=(), crown_slot="main", brim_slot="dark", seam_slot="stitch", top="dark"):
    parts = [sheet(crown_slot, crown, CROWN), sheet(brim_slot, peak, BRIM, closed=False)]
    if seam:
        parts += seams(crown, seam, 0.5 / seam if seam % 2 else 0.0, seam_slot)
    if top:
        parts.append(button(crown[-1, 0], 7.5, top))
    parts.append(sheet("inside", turned([(1.0, 1.0, -4), (1.0, -2.0, -3), (0.99, -3.0, 14)]), ((3, 28), (2, 14), None), out=(0, 0, 400)))
    return parts + list(more)


def wave_mark(at, face, size, slot="mark"):
    """A breaking wave."""
    side = np.cross((0, 0, 1), face)
    path = [at + face * 3.2 + side * x * size + np.array((0, 0, z * size)) for x, z in ((-1, -0.35), (-0.55, -0.3), (-0.1, 0.1), (0.3, 0.55), (0.75, 0.45), (0.8, 0.05), (0.5, 0.02))]
    low = [at + face * 3.0 + side * x * size + np.array((0, 0, z * size)) for x, z in ((-0.9, -0.62), (-0.4, -0.52), (0.1, -0.66), (0.55, -0.54), (0.95, -0.6))]
    return [line(slot, curve(path, 16), size * 0.13, ((12, 6), (6, 4), None)), line(slot, curve(low, 12), size * 0.09, ((8, 5), (4, 3), None))]


def surf(_):
    """The surf shop's cap: soft crown, curved peak, a round patch with a wave."""
    crown = cap_crown(106, 8, 1.4)
    peak = cap_brim(70, 17, 9)
    at, face = before(crown, 52)
    patch = plate(regular(18, 25), 2.6, (at, face, (0, 0, 1)), bend=78)
    return cap(crown, peak, 6, [sheet("badge", patch, ((5, 18), (3, 10), (2, 6))), *wave_mark(at, face, 16), visor_edge(peak)])


def plain_cap(_):
    """An everyday cap, washed soft, with a buckled strap over the gap at the back."""
    crown = cap_crown(98, 2, 3.0)
    peak = cap_brim(64, 21, 12, 72, 0.7)
    behind = math.pi
    gap = [np.array((*oval(np.array((behind + a,)), 1.0, 2.6)[0], z)) for a, z in ((-0.42, 6), (-0.36, 24), (-0.2, 36), (0, 40), (0.2, 36), (0.36, 24), (0.42, 6))]
    strap = [np.array((*oval(np.array((behind + a,)), 1.0, 3.4)[0], 8.0)) for a in np.linspace(-0.5, 0.5, 9)]
    hole = plate([(x, z) for x, z in ((-32, 4), (-31, 20), (-20, 33), (0, 38), (20, 33), (31, 20), (32, 4), (0, 3))], 0.9, (crown[3, crown.shape[1] // 2] * (1.012, 1, 0), (-1, 0, 0.02), (0, 0, 1)), bend=66)
    more = [sheet("inside", hole, ((3, 8), (2, 6), None)), line("dark", curve(gap, 16), 1.7), sheet("dark", capped(cord(np.array(strap), 6.0, 8, flat=0.2, up=(-1, 0, 0))), SMALL)]
    more.append(sheet("metal", plate([(-7, -7), (7, -7), (7, 7), (-7, 7)], 3, (np.array((-LONG - 4.4, 14, 8)), (-1, 0.12, 0), (0, 0, 1))), ((4, 4), (3, 4), None)))
    # Rows of stitches on the peak.
    for t in (3, 6):
        more.append(line("stitch", peak[t, 5:-5] + (0, 0, 0.4), 0.8, ((14, 3), None, None)))
    return cap(crown, peak, 6, more)


def key_mark(at, face, size):
    """A key standing on its teeth."""
    side = np.cross((0, 0, 1), face)
    spot = lambda x, z: at + face * 3.4 + side * x * size + np.array((0, 0, z * size))
    a = np.linspace(0, math.tau, 16, endpoint=False)
    parts = [sheet("mark", cord(np.array([spot(0.42 * math.cos(b), 0.62 + 0.42 * math.sin(b)) for b in a]), size * 0.14, 6, closed=True, up=face), ((14, 5), (8, 4), None))]
    parts.append(line("mark", np.array([spot(0, 0.24), spot(0, -0.4), spot(0, -1.0)]), size * 0.14, ((3, 6), (2, 4), None)))
    return parts + [line("mark", np.array([spot(0, z), spot(0.42, z)]), size * 0.12, ((2, 5), (2, 4), None)) for z in (-0.56, -0.9)]


def signer(_):
    """The signer's cap: a tall, stiff crown and a flat peak, with a gold key."""
    crown = cap_crown(118, 17)
    peak = cap_brim(72, 3, 1, 78, 0.45, 4.2, 3)
    at, face = before(crown, 56)
    shield = plate([(-25, 24), (0, 27), (25, 24), (24, -6), (14, -22), (0, -29), (-14, -22), (-24, -6)], 2.4, (at, face, (0, 0, 1)), bend=88)
    return cap(crown, peak, 6, [sheet("badge", shield, ((5, 8), (3, 8), (2, 8))), *key_mark(at, face, 19), visor_edge(peak, "mark", 1.5), band("dark", -3, 9, more=2.8)])


def epoch(name):
    """The caps of the epochs: each of a cut of its own."""
    return EPOCHS[name.removeprefix("hat-epoch-")]()


def amber():
    """A ball cap with a gold block standing out of its front and stripes on its sides."""
    crown = cap_crown(110, 11)
    peak = cap_brim(70, 15, 7)
    at, face = before(crown, 54)
    block = [sheet("badge", plate(regular(6, 30), 3.0, (at, face, (0, 0, 1)), bend=92), ((5, 24), (3, 12), (2, 6))), sheet("mark", plate(regular(6, 19), 9.0, (at, face, (0, 0, 1)), 2.0), ((5, 12), (3, 6), (2, 6)))]
    sides = crown.shape[1]
    stripes = []
    for s in (1, -1):
        for low in (9, 15, 21):
            # They sweep back along the side and rise a little.
            t = np.linspace(0, 1, 40)
            row, column = low + 7 * t, np.round(s * mix(0.115, 0.42, t) * sides).astype(int) % sides
            path = curve(mix(crown[row.astype(int), column], crown[row.astype(int) + 1, column], (row % 1)[:, None])[::6], 16)
            out = unit(path * (1, 1, 0.35))
            stripes.append(line("dark", path + out * 0.3, 4.6, ((13, 6), (7, 4), None), flat=0.24, up=out))
    return cap(crown, peak, 6, [*block, *stripes])


def teal():
    """A camper's cap: five panels, a square front and a cord over a short flat peak."""
    crown = cap_crown(108, 20, flat=0.16)
    peak = cap_brim(54, 5, 3, 76, 0.4, 3.6, 2)
    at, face = before(crown, 44)
    label = sheet("badge", plate([(-24, -13), (0, -13.5), (24, -13), (24, 13), (0, 13.5), (-24, 13)], 2.2, (at, face, (0, 0, 1)), bend=95), ((5, 6), (3, 6), (2, 6)))
    wave = [line("mark", curve([at + face * (3.0 - y * y / 190) + np.array((0, y, z)) for y, z in ((-17, dz), (-9, dz + 4), (0, dz), (9, dz - 4), (17, dz))], 14), 1.5, ((10, 4), (5, 3), None)) for dz in (-4, 4)]
    a = np.linspace(-1.05, 1.05, 24)
    cord_ = np.stack([(LONG + 3) * np.cos(a), (WIDE + 3) * np.sin(a), 6 + 3 * np.cos(a * 1.4)], -1)
    ends = [button(cord_[k] + (0, 0, -1), 4.5, "metal") for k in (0, -1)]
    return cap(crown, peak, 0, [label, *wave, line("stitch", cord_, 2.4, ((20, 6), (9, 4), None), strands=3, twist=0.3), *ends, *seams(crown, 2, 0.17, radius=1.3), *seams(crown, 2, 0.33, radius=1.3)], top=None)


def violet():
    """A trucker's cap: a tall padded front, and mesh behind it."""
    crown = cap_crown(116, 19)
    peak = cap_brim(70, 18, 9)
    sides = crown.shape[1]
    # The mesh is ridges both ways round the back three quarters.
    net = crown.copy()
    behind = step(0.62, 0.7, np.abs((np.arange(sides) / sides + 0.5) % 1 - 0.5) * 4)[None, :, None]
    weave = np.maximum(np.sin(np.arange(sides) * math.tau / 6)[None, :], np.sin(np.arange(len(crown)) * math.tau / 5)[:, None])[..., None]
    net[..., :2] *= 1 + 0.012 * behind * weave[..., :1] * (np.arange(len(crown)) < len(crown) - 8)[:, None, None]
    at, face = before(crown, 56)
    pad = np.stack([row[np.arange(-22, 23) % sides] * (1.02, 1.02, 1.0) + (1.5, 0, 0) for row in crown[2:44]])
    parts = cap(net, peak, 0, crown_slot="dark", brim_slot="main")
    parts.append(sheet("main", pad, ((9, 15), (5, 8), (3, 5)), closed=False, out=(0, 0, 40)))
    parts.append(sheet("badge", plate(regular(18, 26), 3.0, (at + (3.4, 0, 0), face, (0, 0, 1)), bend=90), ((5, 18), (3, 10), (2, 6))))
    parts.append(sheet("mark", plate(regular(5, 19, 0, 8), 3.4, (at + (6.0, 0, 0), face, (0, 0, 1))), ((4, 10), (3, 10), None)))
    edge = [pad[k, j] for k, j in [(k, 0) for k in range(0, 40, 5)]] + [pad[40, j] for j in range(4, 41, 4)] + [pad[k, -1] for k in range(35, -1, -5)]
    return parts + [line("stitch", np.array(edge) * (1.004, 1.01, 1), 1.4, ((24, 4), (12, 3), None))]


def coral():
    """A cadet's cap: upright sides, a flat top standing out over them, a star."""

    def bend(grid, angles, t):
        grid = grid.copy()
        grid[..., 2] += 11 * grid[..., 0] / LONG * step(10, 74, grid[..., 2])
        return grid

    crown = turned(profile([(1, 1, -4), (1, 1.5, 6), (0.99, 1, 42), (0.98, 1, 78), (0.98, 1, 80), (0.98, 1, 80), (0.92, 0, 85), (0.5, 0, 89), (0, 0, 90)], 56), bend)
    peak = cap_brim(52, 12, 9, 72, 0.62, 4.0)
    at, face = before(crown, 40)
    star = [sheet("mark", plate(regular(5, 17, 0, 7.4), 4.4, (at, face, (0, 0, 1)), 2.0), ((5, 20), (3, 10), (2, 10)))]
    top = ring_path(0.98, 1.8, 79 + 11 * np.cos(round_(96)))
    fold = [band("dark", -3, 13, more=3.0, thick=2.2), hoop("stitch", top, 1.8)]
    parts = [sheet("main", crown, FULL), sheet("dark", peak, BRIM, closed=False), visor_edge(peak)]
    return parts + star + fold + seams(crown[:44], 2, 0.25, radius=1.3)


def lime():
    """A racing cyclist's cap: close to the head, a short peak flipped up, a stripe over the top."""
    crown = cap_crown(97, 0, 1.2, 4)
    peak = cap_brim(44, 12, -14, 66, 0.75, 2.8, 6)
    sides = crown.shape[1]
    over = np.concatenate([crown[4:-1, 0][::2], crown[4:-1, sides // 2][::-2]])
    out = unit(over - (0, 0, 20))
    stripe = [line("dark", over + out * 0.6, 15.0, ((22, 6), (12, 4), (7, 4)), flat=0.1, up=out)]
    stripe += [line("badge", over + out * 1.0 + (0, y, 0), 2.6, ((20, 4), (10, 3), None), flat=0.45, up=out) for y in (-16.5, 16.5)]
    under = [line("badge", curve([peak[1, 24] + (4, y, 2 + dz) for y, dz in ((-24, -1.5), (0, 0.6), (24, -1.5))], 8), 3.4, ((6, 4), (4, 3), None), flat=0.4)]
    bolt = [(3, 17), (-9, -2), (-1, -2), (-4, -17), (9, 3), (1.4, 3)]
    at = crown[14, sides // 4 + 6]
    marks = [sheet("mark", plate(bolt, 2.4, (at * (1, s, 1), (0.1, s, 0.24), (0, 0, 1)), bend=95), ((4, 6), (3, 6), None)) for s in (1, -1)]
    return cap(crown, peak, 0, [*stripe, *under, *marks, visor_edge(peak)], top=None, brim_slot="main")


def fleece(slot, shape, low, high, seed, apart=8.6, size=2.0, triangles=1.0):
    """A pad of sheepskin: a soft body covered in small, tight curls."""
    pick = np.random.default_rng(seed)
    block = Block(low, high, size)
    block.add(shape)
    spots = np.asarray(low) + pick.uniform(0, 1, (9000, 3)) * (np.asarray(high, float) - low)
    spots = onto(shape, spots[np.abs(shape(spots)) < 12], 0, 10)
    kept = []
    for spot in spots[np.abs(shape(spots)) < 1]:
        if all(np.linalg.norm(spot - other) > apart for other in kept):
            kept.append(spot)
    ups = uphill(shape, np.array(kept))
    for spot, up in zip(kept, ups):
        along = np.cross(up, unit(pick.normal(0, 1, 3)))
        ends = spot + up * 0.4 + along * 2.4, spot + up * 0.4 - along * 2.4
        block.add(lambda p, ends=ends, wide=pick.uniform(3.6, 5.0): limb(p, *ends, wide, wide * 0.9), spot - 12, spot + 12, 1.1)
    return molded(slot, block, tangled=True, worth=triangles)


def frost():
    """A winter cap with sheepskin flaps over the ears and a sheepskin front that carries a snowflake."""
    crown = cap_crown(112, 0, 1.0)
    parts = [sheet("main", crown, CROWN), *seams(crown, 4, 0.125, radius=1.4), button(crown[-1, 0], 9)]

    def flaps(p):
        q = sided(p)
        side = smax(np.abs(q[..., 1] - 89 + 0.0025 * (q[..., 0] + 6) ** 2) - 6, egg(q, (-8, 89, 2), (42, 60, 54)), 7)
        back = smax(np.abs(scalp(p) - 9) - 6, np.maximum(p[..., 0] + 30, np.maximum(-22 - p[..., 2], p[..., 2] - 44)), 6)
        return smin(side, back, 6)

    def fold(p):
        x = p[..., 0] - SEAT_AT[0]
        out = (np.hypot(x / (LONG + 6), p[..., 1] / (WIDE + 6)) - 1) * 95
        up = p[..., 2] - SEAT_AT[2] - SEAT_RISE * x
        high = 24 - 0.0011 * p[..., 1] ** 2
        return smax((np.hypot(out / 8, (up - high - 2) / high) - 1) * 8, -20 - x, 6)

    parts.append(fleece("badge", flaps, (-128, -106, -62), (46, 106, 62), 5, triangles=0.7))
    parts.append(fleece("badge", fold, (-34, -108, 12), (126, 108, 100), 6, triangles=1.0))
    flake = np.array((LONG + 24, 0, 26.0))
    for k in range(3):
        a = k * math.pi / 3 + math.pi / 2
        way = np.array((0, math.cos(a), math.sin(a)))
        parts.append(line("mark", np.stack([flake - way * 16, flake, flake + way * 16]), 2.1, ((3, 5), (3, 3), None)))
        for s in (1, -1):
            for lean in (0.7, -0.7):
                b = a + lean
                tip = np.array((0, math.cos(b), math.sin(b)))
                parts.append(line("mark", np.stack([flake + way * s * 9, flake + way * s * 9 + tip * s * 7]), 1.6, ((2, 4), None, None)))
    return parts


EPOCHS = {"amber": amber, "teal": teal, "violet": violet, "coral": coral, "lime": lime, "frost": frost}


# ---- Brimmed hats ----

def straw(_):
    """A beach hat of plaited straw with a wide, waving brim and a ribbon."""

    def dent(grid, angles, t):
        grid = grid.copy()
        grid[..., 2] -= 9 * np.exp(-((grid[..., 1] / 24) ** 2)) * step(70, 96, grid[..., 2]) * step(-70, -20, grid[..., 0])
        return grid

    # Every round of plait stands out a little.
    outline = profile([(1.0, 0.5, 0), (0.99, 1, 30), (0.95, 1, 62), (0.88, 0, 86), (0.72, 0, 99), (0.4, 0, 104), (0, 0, 105)], 85)
    ridge = 1.1 * np.abs(np.sin(np.linspace(0, 11 * math.pi, 85)))
    outline[:, 1] += ridge
    crown = turned(outline, dent)
    wave = lambda a, t: 3 + t * (5 * np.sin(2 * a + 0.5) + 3 * np.sin(3 * a + 2) - 9) - 5 * t * t * np.abs(np.sin(a))
    rim = brim(-1, lambda a: 76 + 6 * np.cos(a) + 1.6 * np.sin(a * 7), 3.0, wave, rows=26)
    ribs = np.arange(len(rim)) % 4 < 2
    rim[ribs, :, 2] += 0.8
    edge = rim[len(rim) // 2]
    parts = [sheet("crown", crown, ((22, 40), (9, 22), (5, 11))), sheet("main", rim, ((18, 52), (7, 26), (4, 12)))]
    parts += [sheet("dark", cord(edge, 2.6, 6, closed=True), ((52, 5), (26, 4), None)), band("band", 2, 27, 0.995, 3.4, 2.4, counts=((5, 40), (3, 22), (2, 11)))]
    tie = oval(np.array((math.pi * 0.62,)), 1, 6)[0]
    out = unit(np.array((*oval(np.array((math.pi * 0.62,)))[0], 0)))
    parts += bow((*tie, 15), out, (0, 0, 1), 26, "band")
    for lean in (0.35, -0.15):
        tail = [np.array((*tie, 12)), np.array((*(tie * 1.13), 3)), np.array((*(tie * 1.34 + (lean * 26, 0)), 3)), np.array((*(tie * 1.62 + (lean * 46, 0)), -3))]
        parts.append(line("band", curve(tail, 12), 8.0, ((8, 6), (4, 4), None), flat=0.12))
    return parts


def bucket(_):
    """A bucket hat: a flat top, sloping sides and a turned-down brim with rows of stitches."""

    def soft(grid, angles, t):
        grid = grid.copy()
        grid[..., :2] *= 1 + (0.012 * np.sin(angles * 4 + 1 + 2 * t) * np.sin(t * math.pi))[..., None]
        grid[..., 2] -= 3.5 * step(60, 92, grid[..., 2]) * (1 + (np.cos(2.2) * grid[..., 0] / LONG + np.sin(2.2) * grid[..., 1] / WIDE) / 0.88)
        return grid

    crown = turned(profile([(1.02, 1, 2), (0.985, 1, 30), (0.92, 1, 66), (0.885, 1, 88), (0.88, 0, 91), (0.88, 0, 91), (0.82, 0, 95), (0.45, 0, 99), (0, 0, 100)], 60), soft)
    height = lambda a, t: 5 - 33 * t**0.92 + 2.6 * t * np.sin(3 * a + 0.8) + 5 * t * np.cos(a)
    rim = brim(2, lambda a: 47 + 3 * np.sin(2 * a + 1), 3.6, height, rows=20)
    parts = [sheet("main", crown, CROWN), sheet("dark", rim, ((12, 48), (7, 24), (4, 12)))]
    a = round_(72)
    for t in (0.2, 0.42, 0.64, 0.86):
        flat = oval(a) + unit(oval(a)) * (2 + (47 + 3 * np.sin(2 * a + 1)) * t)[:, None]
        parts.append(hoop("stitch", np.concatenate([flat, (height(a, t) + 2.0)[:, None]], 1), 1.0, ((44, 3), None, None)))
    top = crown[int(np.abs(crown[:, 0, 2] - crown[:, 0, 2].max() + 7).argmin())]
    parts += [hoop("stitch", top[::2], 1.5), hoop("stitch", ring_path(1.02, 2.4, 5.5), 1.4), *seams(crown[:40], 2, 0.25, radius=1.2)]
    for s in (1, -1):
        for x in (-9, 9):
            spot = np.array((x, s * (WIDE * 0.985 + 1.4), 34))
            parts.append(sheet("metal", cord(np.array([spot + (3.4 * math.cos(b), 0, 3.4 * math.sin(b)) for b in np.linspace(0, math.tau, 10, endpoint=False)]), 1.3, 5, closed=True, up=(0, 1, 0)), ((10, 4), (6, 3), None)))
    return parts


def band_bow(height, tall, more, slot="band", side=1):
    """A hatband and its flat bow over the ear."""
    parts = [band(slot, height, height + tall, 1.0, more, 1.8)]
    spot = np.array((-4.0, side * (WIDE + more + 1.5), height + tall / 2))
    wings = plate([(-17, -tall * 0.46), (-5, -tall * 0.3), (5, -tall * 0.3), (17, -tall * 0.46), (17, tall * 0.46), (5, tall * 0.3), (-5, tall * 0.3), (-17, tall * 0.46)], 3.4, (spot, (0, side, 0), (0, 0, 1)), bend=120)
    knot = plate([(-3.6, -tall * 0.4), (3.6, -tall * 0.4), (3.6, tall * 0.4), (-3.6, tall * 0.4)], 5.4, (spot, (0, side, 0), (0, 0, 1)))
    return [*parts, sheet(slot, wings, ((5, 8), (3, 8), None)), sheet(slot, knot, ((4, 4), (3, 4), None))]


def bowler(_):
    """A bowler: a hard round crown and a narrow brim rolled up at the sides."""
    crown = turned(profile([(1, 0.5, 0), (1.0, 1, 24), (0.975, 1, 56), (0.9, 0, 84), (0.72, 0, 105), (0.42, 0, 116), (0, 0, 119)], 60))
    height = lambda a, t: 1 + 15 * np.sin(a) ** 2 * t**2 - 5 * t * np.cos(a) ** 2
    rim = brim(-1, lambda a: 43 - 5 * np.sin(a) ** 2, 4.6, height, rows=18, roll=9)
    parts = [sheet("main", crown, CROWN), sheet("dark", rim, EDGE)]
    return parts + [sheet("band", cord(rim[len(rim) // 2], 2.9, 6, closed=True), ((48, 5), (24, 4), None)), *band_bow(2, 21, 2.6)]


def top_hat(_):
    """A silk top hat, its sides drawn in, its brim curled."""
    crown = turned(profile([(1, 0.5, 0), (0.985, 0, 40), (0.965, 0, 85), (0.985, 0, 130), (1.045, 0, 163), (1.05, 0, 165), (1.05, 0, 165), (1.03, 0, 167.5), (0.6, 0, 169), (0, 0, 169.5)], 64))
    height = lambda a, t: 1 + 20 * np.sin(a) ** 2 * t**2 - 7 * t * np.cos(a) ** 2
    rim = brim(-1, lambda a: 50 - 8 * np.sin(a) ** 2, 4.2, height, rows=18, roll=7)
    parts = [sheet("main", crown, FULL), sheet("dark", rim, EDGE)]
    parts += [sheet("main", cord(rim[len(rim) // 2], 2.6, 6, closed=True), ((48, 5), (24, 4), None)), hoop("main", ring_path(1.045, 0.6, 165), 1.8)]
    return parts + band_bow(2, 34, 1.8)


def fedora(_):
    """A fedora: the crown pinched in front and creased along the top, the brim snapped down over the eyes."""

    def pinch(grid, angles, t):
        grid = grid.copy()
        x, y, z = grid[..., 0], grid[..., 1], grid[..., 2]
        upper = step(48, 100, z)
        # Two dents at the front, a teardrop hollow on top, and the back falling a little.
        dent = np.exp(-(((x - 58) / 30) ** 2)) * np.exp(-(((np.abs(y) - 42) / 26) ** 2)) * upper
        grid[..., 1] *= 1 - 0.34 * dent
        grid[..., 1] *= 1 - 0.16 * upper * step(-20, 80, x)
        hollow = np.exp(-((y / 21) ** 2)) * step(-78, -30, x) * step(92, 50, x) * step(88, 104, z)
        grid[..., 2] -= 17 * hollow + 11 * step(30, -90, x) * upper
        return grid

    crown = turned(profile([(1, 0.5, 0), (0.99, 1, 30), (0.95, 0, 66), (0.89, 0, 96), (0.76, 0, 111), (0.52, 0, 115), (0.3, 0, 116), (0, 0, 116)], 70), pinch)
    height = lambda a, t: 2 + t * t * (13 * np.sin(a) ** 2 - 15 * front(a, 1.4) + 14 * front(a + math.pi, 1.2))
    rim = brim(-1, lambda a: 62 - 4 * np.sin(a) ** 2, 3.4, height, rows=18)
    parts = [sheet("main", crown, ((20, 52), (10, 26), (6, 12))), sheet("dark", rim, EDGE), sheet("main", cord(rim[len(rim) // 2], 1.9, 6, closed=True), ((48, 4), (24, 3), None))]
    return parts + band_bow(2, 26, 2.4)


def wide(_):
    """A lady's wide hat: a low round crown, a sweeping brim, a ribbon and a flower."""
    crown = turned(profile([(1, 0.5, 0), (0.99, 1, 30), (0.95, 0, 58), (0.85, 0, 76), (0.6, 0, 86), (0.3, 0, 89), (0, 0, 89.5)], 56))
    height = lambda a, t: 2 + t**1.6 * (10 * np.sin(a - 0.5) ** 2 - 20 * np.cos(a + 0.7) * 0.5 - 9)
    rim = brim(-1, lambda a: 104 + 8 * np.sin(a - 0.6), 3.2, height, rows=20)
    parts = [sheet("main", crown, CROWN), sheet("dark", rim, ((12, 60), (7, 30), (4, 13))), sheet("main", cord(rim[len(rim) // 2], 2.0, 6, closed=True), ((56, 4), (26, 3), None)), band("band", 2, 24, more=2.6)]
    angle = 0.95
    out = unit(np.array((*oval(np.array((angle,)))[0], 0.0)))
    spot = np.array((*oval(np.array((angle,)), 1, 9)[0], 16.0))
    side = np.cross((0, 0, 1), out)
    petals = []
    for ring_, (count, size, lean) in enumerate(((7, 19, 0.35), (5, 13, 0.75))):
        for k in range(count):
            b = k * math.tau / count + ring_ * 0.5
            way = side * math.cos(b) + np.array((0, 0, 1)) * math.sin(b)
            path = np.stack([spot + out * ring_ * 3, spot + way * size * 0.6 + out * (2 + lean * 6 + ring_ * 3), spot + way * size + out * (3 + lean * 14)])
            petals.append(sheet("band", capped(cord(curve(path, 6), size * 0.42 * np.array((0.4, 0.8, 1.05, 1.1, 0.85, 0.35)), 8, flat=0.18, up=out)), ((6, 6), (4, 4), None)))
    centre = plate(regular(8, 4.6), 6, (spot + out * 6, out, (0, 0, 1)))
    return [*parts, *petals, sheet("metal", centre, ((4, 8), (3, 6), None))]


def rain(_):
    """A sou'wester: oiled cloth in six panels, short in front and long behind to shed the rain."""

    def panels(grid, angles, t):
        grid = grid.copy()
        grid[..., :2] *= 1 + (0.02 * np.abs(np.sin(angles * 3)) * step(1.0, 0.5, t))[..., None]
        return grid

    crown = turned(profile([(1, 0.5, 0), (0.99, 1, 28), (0.93, 0, 60), (0.77, 0, 86), (0.5, 0, 101), (0.22, 0, 107), (0, 0, 108)], 56), panels)
    back = lambda a: front(a + math.pi, 1.3)
    height = lambda a, t: 3 - t * (16 + 30 * back(a)) + 26 * front(a, 1.5) * t**1.6
    rim = brim(1, lambda a: 40 + 58 * back(a) - 4 * front(a), 3.4, height, rows=20)
    rim[..., 2] += 1.5 * np.abs(np.sin(np.broadcast_to(round_(), rim.shape[:2]) * 3))
    parts = [sheet("main", crown, FULL), sheet("dark", rim, EDGE), sheet("stitch", cord(rim[len(rim) // 2], 2.3, 6, closed=True), ((48, 4), (24, 3), None)), button(crown[-1, 0], 6, "stitch")]
    parts += seams(crown, 6, 0.0, radius=1.5)
    a = round_(72)
    for t in (0.35, 0.68):
        flat = oval(a) + unit(oval(a)) * (1 + (40 + 58 * back(a) - 4 * front(a)) * t)[:, None]
        parts.append(hoop("stitch", np.concatenate([flat, (height(a, t) + 2.6)[:, None]], 1), 1.1, ((44, 3), (22, 3), None)))
    return [*parts, hoop("stitch", ring_path(1.0, 1.8, 5), 1.9)]


# ---- Crowns and hats of office ----

def threshold(_):
    """A gold crown of three great points and three small ones, a gem on each, round a velvet cap."""
    a = round_(180)
    peak = np.abs(np.cos(a * 1.5)) ** 3.2
    small = np.abs(np.sin(a * 1.5)) ** 7
    top = 25 + 47 * peak + 20 * small

    def wall(more, inner=False):
        rows = []
        for t in np.linspace(0, 1, 14):
            z = mix(0.0, top, t)
            flare = 1 + 0.0011 * z
            rows.append(np.concatenate([oval(a, 1.0, more) * flare[:, None], z[:, None]], 1))
        return rows[::-1] if inner else rows

    gold = np.stack(wall(6.0) + wall(2.6, True))
    points = sorted({int(round(k * 30 + d)) % 180 for k in range(6) for d in (0, -2, 2, -5, 5, -9, 9, 15)})
    parts = [sheet("main", gold, ((9, 48), (6, 36), (4, 12)), columns=points)]
    for z, size in ((2, 3.2), (21, 2.4)):
        parts.append(hoop("dark", ring_path(1.0 + 0.0011 * z, 6.8, z), size, ((44, 6), (22, 4), (12, 3))))
    for k in range(36):
        b = np.array(((k + 0.5) * math.tau / 36,))
        parts.append(gem(np.array((*oval(b, 1.012, 7.6)[0], 11.5)), 2.6, "dark", ((3, 5), None, None)))
    for k in range(6):
        b = np.array((k * math.tau / 6,))
        large = k % 2 == 0
        z = 72 if large else 45
        spot = np.array((*(oval(b, 1.0, 4.4) * (1 + 0.0011 * z))[0], z + (5 if large else 3)))
        parts.append(gem(spot, 7.4 if large else 4.6, "gem", ((6, 10), (4, 6), (3, 5) if large else None)))
        out = unit(np.array((*oval(b)[0], 0)))
        face = np.array((*(oval(b, 1.0, 6.0) * 1.03)[0], 34 if large else 27))
        parts.append(sheet("gem", plate(regular(4, 9 if large else 6) * (0.72, 1), 4.6, (face, out + (0, 0, -0.03), (0, 0, 1)), 2.4), ((4, 8), (3, 4), None)))
        parts.append(sheet("dark", plate(regular(4, 12.4 if large else 8.6) * (0.74, 1), 2.4, (face, out + (0, 0, -0.03), (0, 0, 1)), 0.6), ((4, 8), (3, 4), None)))

    def puffs(grid, angles, t):
        grid = grid.copy()
        grid[..., 2] += 3.5 * np.cos(angles * 6) * np.sin(t * math.pi)
        return grid

    velvet = turned(profile([(1, 1.5, 4), (1.0, 1.5, 24), (0.96, 0, 50), (0.82, 0, 72), (0.55, 0, 84), (0.25, 0, 87), (0, 0, 86)], 40), puffs)
    return [*parts, sheet("velvet", velvet, ((10, 36), (6, 18), (4, 10)))]


def gem(at, radius, slot, counts):
    """A round bead or stone."""
    a, up = round_(12), np.linspace(-math.pi / 2, math.pi / 2, 9)
    grid = np.stack([np.stack([at[0] + radius * math.cos(u) * np.cos(a), at[1] + radius * math.cos(u) * np.sin(a), np.full(12, at[2] + radius * math.sin(u))], -1) for u in up])
    return sheet(slot, grid, counts)


def archon(_):
    """The archon's hat of office: a tall leaning cone, a turned-up brim, a stole of white down its front and gold cords."""

    def lean(grid, angles, t):
        grid = grid.copy()
        z = np.maximum(grid[..., 2], 0)
        grid[..., 0] += 0.0009 * z**2 - 0.10 * z
        grid[..., 1] += 3.5 * np.sin(z * 0.028) * step(40, 120, z)
        fold = np.exp(-(((z - 118) / 11) ** 2)) * 0.06 + np.exp(-(((z - 172) / 9) ** 2)) * 0.09
        grid[..., :2] = grid[..., :2] * (1 - fold * front(angles - 2.4, 1))[..., None]
        return grid

    outline = profile([(1, 0.5, 0), (0.985, 1, 32), (0.86, 0, 74), (0.67, 0, 122), (0.46, 0, 172), (0.25, 0, 218), (0.07, 0, 252), (0, 0, 257)], 80)
    crown = turned(outline, lean)
    rim = brim(2, lambda a: 17 + 2 * np.cos(a), 5.0, lambda a, t: 1 + 46 * t**0.8 + 13 * front(a, 3) * t, rows=16)
    parts = [sheet("main", crown, ((16, 44), (9, 22), (6, 11))), sheet("dark", rim, EDGE), sheet("metal", cord(rim[len(rim) // 2], 2.8, 6, closed=True), ((48, 5), (24, 4), (12, 3)))]
    # The white stole up the front, edged with gold.
    rows = []
    for k in range(8, 66, 2):
        width = np.interp(k, (8, 40, 65), (15, 10, 3))
        rows.append(np.stack([crown[k, int(round(j)) % 144] * (1, 1, 1) + (2.2, 0, 0) for j in np.linspace(-width, width, 9)]))
    stole = np.stack(rows)
    parts.append(sheet("badge", stole, ((12, 7), (7, 4), (4, 3)), closed=False, out=(0, 0, 100)))
    parts += [line("metal", stole[:, k], 1.8, ((14, 5), (7, 3), None)) for k in (0, -1)]
    at = stole[8, 4]
    parts += [sheet("metal", plate(regular(8, 13, 0, 5.4), 4, (at + (0.5, 0, 0), (1, 0, 0.28), (0, 0, 1))), ((4, 16), (3, 16), None)), sheet("metal", plate(regular(4, 8), 3.4, (stole[17, 4] + (0.5, 0, 0), (1, 0, 0.36), (0, 0, 1))), ((4, 4), (3, 4), None))]
    a = np.linspace(0, math.tau, 40, endpoint=False)
    for row, drop in ((38, 5), (56, 3)):
        path = np.stack([crown[row, int(round(b / math.tau * 144)) % 144] * (1.03, 1.03, 1) + (0, 0, drop * math.cos(b * 4)) for b in a])
        parts.append(hoop("metal", path, 1.8, ((36, 5), (18, 3), None)))
    tip = crown[-1, 0]
    parts += [gem(tip + (0, 0, 5), 10, "metal", ((8, 12), (5, 8), (4, 5))), hoop("metal", np.array([tip + (7 * math.cos(b), 7 * math.sin(b), -8) for b in np.linspace(0, math.tau, 12, endpoint=False)]), 2.2, ((12, 5), (6, 3), None))]
    # Two bands fall on the nape.
    for s in (1, -1):
        path = curve([(-LONG - 3, s * 24, 6), (-LONG - 14, s * 26, -22), (-LONG - 14, s * 28, -52), (-LONG - 26, s * 32, -84)], 14)
        parts.append(line("badge", path, 13.0, ((9, 6), (5, 4), (3, 4)), flat=0.12, up=(-1, 0, 0.1)))
        parts.append(line("metal", path[-3:-1] + (-1, 0, 0), 13.6, ((2, 6), (2, 4), None), flat=0.16, up=(-1, 0, 0.1)))
    return parts


def scholar(_):
    """A scholar's cap: a close cap with a square board on it, piped with gold, and a tassel."""
    skull = turned(profile([(1, 1, -8), (1.0, 2, 6), (0.99, 1, 36), (0.9, 0, 66), (0.72, 0, 84), (0.5, 0, 90)], 40), lambda g, a, t: g - np.stack([0 * a, 0 * a, 11 * front(a + math.pi) * step(0.4, 0, t)], -1))
    half = 122.0
    tilt = lambda p: p @ np.array(((1, 0, 0), (0, 0.9986, -0.052), (0, 0.052, 0.9986))).T
    rows = []
    s = np.linspace(-1, 1, 12, endpoint=False)
    corners = np.array(((1, 0), (0, 1), (-1, 0), (0, -1)), float)
    outline = np.concatenate([mix(p, q, ((s + 1) / 2)[:, None]) for p, q in zip(corners, np.roll(corners, -1, 0))]) * half
    for r, z in ((0, 0), (0.6, 0), (0.985, -1), (1.0, 0.6), (1.0, 3.6), (0.985, 5), (0.6, 5.6), (0, 6.6)):
        droop = -5.0 * (np.linalg.norm(outline * r, axis=1) / half) ** 4
        rows.append(np.concatenate([outline * r + (6, 0), (92 + z + droop)[:, None]], 1))
    board = tilt(np.stack(rows))
    edge = np.concatenate([outline + (6, 0), np.full((len(outline), 1), 94.5) - 5.0 * (np.linalg.norm(outline, axis=1, keepdims=True) / half) ** 4], 1)
    corners_ = list(range(0, len(outline), 6))
    parts = [sheet("main", skull, CROWN), sheet("dark", board, ((8, 24), (6, 12), (4, 8)), columns=sorted(set(corners_ + list(range(0, 48, 2))))), hoop("stitch", tilt(edge), 2.2, ((40, 5), (20, 4), (8, 3))), band("stitch", -7, 3, more=3.4, thick=1.6)]
    parts.append(button(tilt(np.array((6.0, 0, 98.6))), 7.5, "stitch"))
    # The tassel hangs from the button over the left front edge.
    over = np.array((66.0, 68.0))
    path = tilt(curve([(6, 0, 102), (30, 28, 101), (54, 54, 98.5), (*over, 94), (*(over + 3), 82), (*(over + 3), 56)], 22))
    parts.append(line("stitch", path, 1.9, ((16, 5), (8, 3), None), strands=2, twist=0.4))
    end = path[-1]
    parts.append(gem(end, 5.4, "stitch", ((5, 8), (4, 5), None)))
    a = round_(24)
    fringe = np.stack([np.stack([end[0] + r * (1 + 0.14 * np.cos(a * 8)) * np.cos(a), end[1] + r * (1 + 0.14 * np.cos(a * 8)) * np.sin(a), np.full(24, end[2] + z)], -1) for r, z in ((3, -2), (6, -8), (6.4, -20), (7.6, -40), (0.5, -41))])
    parts.append(sheet("stitch", fringe, ((5, 16), (4, 8), (3, 4))))
    return parts


# ---- Soft hats ----

def beret(_):
    """A beret, pulled over to one side."""

    def flop(grid, angles, t):
        grid = grid.copy()
        over, loose = step(0.1, 0.5, t), step(0.08, 0.35, t)
        side = np.cos(angles - 1.9)
        grid[..., 0] += loose * 6
        grid[..., 1] += loose * 21 * step(-1, 1, side) - loose * 4
        grid[..., 2] += loose * (-26 * np.maximum(side, 0) ** 1.3 + 13 * np.maximum(-side, 0)) * over * step(1.0, 0.7, t)
        folds = np.sin(angles * 9 + 1.2) * 0.5 + np.sin(angles * 14 + 0.4) * 0.35
        grid[..., 2] += 2.6 * folds * np.exp(-(((t - 0.2) / 0.09) ** 2))
        grid[..., :2] *= 1 + (0.02 * np.sin(angles * 4 + 2) * np.sin(t * math.pi))[..., None]
        return grid

    outline = profile([(1.0, 1.5, 6), (1.03, 1.5, 12), (1.24, 2, 21), (1.38, 2, 33), (1.36, 0, 46), (1.12, 0, 59), (0.72, 0, 68), (0.3, 0, 72), (0, 0, 73)], 72)
    crown = turned(outline, flop)
    # The head keeps the cloth up on the high side.
    high = np.hypot(crown[..., 0] / 100, crown[..., 1] / 80)
    crown[..., 2] = np.maximum(crown[..., 2], np.where(high < 1, 88 * np.sqrt(np.maximum(1 - high**2, 0)), -50))
    stalk = crown[-1, 0]
    parts = [sheet("main", crown, ((18, 52), (9, 26), (6, 13))), band("band", -5, 9, more=2.6, thick=2.0), hoop("band", ring_path(1.0, 2.6, -4), 1.6, ((36, 4), (18, 3), None))]
    return [*parts, line("main", curve([stalk - (0, 0, 2), stalk + (1, 1, 6), stalk + (4, 3, 13)], 6), 2.2, ((5, 6), (3, 4), None))]


def beanie(_):
    """A knitted hat with a deep ribbed cuff and a bobble."""
    sides = 208
    ribs = 52
    a = round_(sides)

    def knit(grid, angles, t):
        grid = grid.copy()
        grid[..., :2] += (1.9 * np.cos(angles * ribs))[..., None] * unit(oval(a))[None]
        return grid

    def slack(grid, angles, t):
        """The ribs of its body run out towards the crown, which has slipped back a little."""
        ribbed = grid + np.concatenate([(1.7 * np.cos(angles * ribs) * step(1.0, 0.75, t))[..., None] * unit(oval(a))[None], np.zeros((*angles.shape, 1))], -1)
        return ribbed + np.stack([-7 * step(0.55, 1, t) * np.ones_like(angles), 0 * angles, 1.6 * np.sin(angles * 3 + 1) * np.sin(t * math.pi)], -1)

    body = turned(profile([(1.0, 1, 24), (1.0, 1.5, 40), (0.965, 0, 62), (0.85, 0, 86), (0.62, 0, 103), (0.32, 0, 111), (0, 0, 113)], 40), slack, sides)
    cuff = turned(profile([(1.0, 0.5, -9), (1.0, 5.2, -9.5), (1.0, 7.2, -5), (1.0, 7.4, 12), (1.0, 7.2, 29), (1.0, 5.4, 34), (1.0, 1.0, 34)], 24), knit, sides)
    every = list(range(0, sides, 2))
    parts = [sheet("main", body, ((9, 104), (6, 26), (5, 11)), columns=every), sheet("dark", cuff, ((6, 104), (4, 26), (4, 11)), columns=every)]
    pick = np.random.default_rng(5)
    middle = body[-1, 0] + (0, 0, 19)
    ways = unit(pick.normal(0, 1, (170, 3)))

    def wool(p):
        d = p - middle
        far = np.linalg.norm(d, axis=-1)
        way = d / np.maximum(far, 1e-6)[..., None]
        near = np.max(way @ ways.T, axis=-1)
        return far - 21.5 - 5.5 * step(0.955, 1.0, near)

    block = Block(middle - 31, middle + 31, 1.7).add(wool)
    bobble = molded("stitch", block)
    return [*parts, moved(bobble)]


def moved(part):
    """Clay made in a hat's own places, put where the hat sits."""
    facing = seated(part.corners.reshape(-1, 3)) - seated(np.zeros((1, 3)))
    return replace(part, points=to_kit(seated(from_kit(part.points))), corners=facing.reshape(part.corners.shape), levels=[each and moved(each) for each in part.levels])


def chef(_):
    """A chef's tall hat: a starched band and a billowing pleated top."""
    sides = 180
    pleats = 20

    def billow(grid, angles, t):
        grid = grid.copy()
        deep = np.interp(t[:, 0], (0, 0.12, 0.45, 0.75, 1), (0.05, 0.045, 0.05, 0.05, 0))[:, None]
        lobe = 0.5 + 0.5 * np.cos(angles * pleats + 0.6 * np.sin(angles * 2))
        puff = 1 + deep * (np.sqrt(lobe) * 2 - 1) + 0.045 * np.sin(angles * 3 + 1.3 + t * 2) * step(0.1, 0.5, t) + 0.03 * np.sin(angles * 5 + t * 6) * step(0.2, 0.6, t)
        grid[..., :2] *= puff[..., None]
        grid[..., 2] += step(0.25, 0.7, t) * step(1.0, 0.72, t) * (7 * np.sin(angles * 2 + 0.7) + 5 * np.sin(angles * 3 + 2.2))
        grid[..., 0] -= 8 * step(0.3, 1, t)
        return grid

    top = turned(profile([(0.99, 0, 50), (1.0, 1, 56), (1.14, 0, 78), (1.27, 0, 102), (1.25, 0, 126), (1.02, 0, 145), (0.62, 0, 153), (0.25, 0, 150), (0, 0, 148)], 60), billow, sides)
    parts = [sheet("main", top, ((14, 80), (8, 40), (5, 14))), sheet("dark", turned(profile([(1, 0, -4), (1, 2.6, -4), (1, 3.4, -2), (1.0, 3.2, 25), (1.0, 3.4, 53), (1, 2, 56), (0.98, 0, 56)], 30)), ((7, 40), (5, 20), (3, 12)))]
    overlap = [np.array((*oval(np.array((2.5,)), 1.0, 4.0)[0], z)) for z in (-3, 25, 54)]
    return [*parts, line("stitch", np.array(overlap), 1.2, ((3, 4), (2, 3), None)), hoop("stitch", ring_path(1, 3.6, 3), 0.9, ((40, 3), None, None))]


def flatcap(_):
    """A tweed flat cap, its crown sewn down onto a short peak."""

    def slope(grid, angles, t):
        grid = grid.copy()
        x = grid[..., 0]
        full = step(0.05, 0.4, t)
        grid[..., 0] += 24 * front(angles, 1.1) * step(0.0, 0.3, t) * step(1.0, 0.55, t)
        grid[..., 2] += full * (-0.2 * np.maximum(x, 0) - 0.0011 * np.maximum(x, 0) ** 2)
        grid[..., 2] -= 3 * np.sin(angles * 5 + 1) * np.exp(-(((t - 0.35) / 0.12) ** 2)) * front(angles + math.pi, 0.6)
        return grid

    outline = profile([(1.0, 1, -6), (1.02, 2, 8), (1.1, 2, 24), (1.13, 1, 40), (1.07, 0, 60), (0.88, 0, 78), (0.55, 0, 88), (0.22, 0, 91), (0, 0, 91)], 64)
    crown = turned(outline, slope)
    # It lies on the head where it is thin.
    far = np.hypot(crown[..., 0] / 100, crown[..., 1] / 80)
    crown[..., 2] = np.maximum(crown[..., 2], np.where((far < 0.96) & (np.linspace(0, 1, 64)[:, None] > 0.4), 86 * np.sqrt(np.maximum(1 - far**2, 0)), -50))
    peak = cap_brim(45, 15, 13, 70, 0.72, 4.4)
    parts = [sheet("main", crown, ((16, 48), (9, 24), (6, 12))), sheet("dark", peak, BRIM, closed=False), button(crown[-1, 0], 7, "dark"), band("dark", -8, 6, more=2.4), visor_edge(peak)]
    top = [line("stitch", crown[14:-1, k % 144][::4], 1.1, ((10, 4), (5, 3), None)) for k in (16, -16, 72)]
    snap = curve([crown[12, k % 144] * (1.0, 1, 1) + (1, 0, 1) for k in (-16, -8, 0, 8, 16)], 12)
    return [*parts, *top, line("stitch", snap, 1.4, ((10, 4), (5, 3), None))]


def newsboy(_):
    """A newsboy's cap: eight full panels gathered under a button."""

    def full(grid, angles, t):
        grid = grid.copy()
        body = np.sin(np.clip(t, 0, 1) * math.pi) ** 0.7
        grid[..., :2] *= 1 + (0.045 * (np.abs(np.sin(angles * 4)) - 0.5) * body + 0.02 * np.sin(angles * 3 + 1) * body)[..., None]
        grid[..., 2] += 4 * (np.abs(np.sin(angles * 4)) - 0.5) * step(0.5, 0.85, t) * step(1, 0.93, t) - 12 * step(0.2, 0.7, t) * step(1, 0.5, t) * np.maximum(np.cos(angles - 0.8), 0)
        return grid

    crown = turned(profile([(1.0, 1, 6), (1.05, 2, 12), (1.25, 2, 23), (1.34, 1, 42), (1.25, 0, 64), (0.98, 0, 84), (0.6, 0, 95), (0.25, 0, 98), (0, 0, 97)], 60), full)
    peak = cap_brim(48, 19, 10, 70, 0.7, 4.2)
    parts = [sheet("main", crown, ((15, 56), (9, 24), (6, 12))), sheet("dark", peak, BRIM, closed=False), band("main", -7, 11, more=3.0, thick=2.4), button(crown[-1, 0], 8.5, "main"), visor_edge(peak)]
    return parts + seams(crown, 8, 0.0, radius=1.2, low=10)


def captain(_):
    """A ship's captain's cap: a stiff round top standing out over a black band, gold cord and a shining peak."""

    def rise(grid, angles, t):
        grid = grid.copy()
        grid[..., 2] += (15 * front(angles, 1.2) - 3 * front(angles + math.pi)) * step(0.1, 0.4, t) * step(1.0, 0.5, t)
        return grid

    crown = turned(profile([(1.0, 1, 24), (1.05, 2, 32), (1.24, 2, 50), (1.34, 2, 62), (1.345, 2, 66), (1.3, 0, 72), (0.95, 0, 83), (0.45, 0, 92), (0, 0, 94)], 60), rise)
    peak = cap_brim(50, 17, 24, 74, 0.68, 3.6)
    parts = [sheet("main", crown, ((16, 48), (9, 24), (6, 12))), band("band", -6, 28, more=3.0, thick=2.4), sheet("peak", peak, ((10, 23), (6, 12), (4, 7)), closed=False)]
    edge = crown[int(len(crown) * 0.5)]
    parts.append(hoop("dark", edge[::2] * (1.006, 1.006, 1), 2.0, ((44, 4), (22, 3), None)))
    a = np.linspace(-1.12, 1.12, 30)
    rope_ = np.stack([(LONG + 5.5) * np.cos(a), (WIDE + 5.5) * np.sin(a), 2.5 - 2 * np.cos(a)], -1)
    parts += [line("metal", rope_, 2.8, ((26, 6), (12, 4), (6, 3)), strands=3, twist=0.25), *(button(rope_[k] - (0, 0, 1), 5, "metal") for k in (0, -1))]
    at, face = np.array((LONG + 3.4, 0, 17.0)), np.array((1.0, 0, 0.06))
    # An anchor within a wreath.
    spot = lambda y, z, out=3.4: at + (out - y * y / 210, y, z)
    marks = [line("metal", np.array([spot(0, 13), spot(0, 0), spot(0, -11)]), 1.7, ((3, 5), (2, 4), None)), line("metal", np.array([spot(-6, 8), spot(0, 8.4), spot(6, 8)]), 1.4, ((3, 4), (2, 3), None))]
    marks.append(line("metal", curve([spot(-9.5, -4), spot(-6, -10), spot(0, -12), spot(6, -10), spot(9.5, -4)], 12), 1.8, ((9, 5), (5, 4), None)))
    for s in (1, -1):
        for k in range(5):
            b = -1.25 + k * 0.58
            leaf = [spot(s * 17 * math.cos(b), 17 * math.sin(b) + 1, 2.4), spot(s * 20 * math.cos(b + 0.3), 18.5 * math.sin(b + 0.3) + 1, 3.2), spot(s * 20 * math.cos(b + 0.55), 20 * math.sin(b + 0.55) + 1, 2.6)]
            marks.append(line("metal", np.array(leaf), np.array((1.2, 2.6, 0.7)), ((3, 5), (2, 4) if k % 2 else None, None), flat=0.55, up=face))
    return parts + marks


def nurse(_):
    """A nurse's folded white cap, pinned on top of the hair, with a red cross."""
    s = np.linspace(-1, 1, 41)

    def fold(high, back, lift, thick):
        """The turned-up front: a stiff band standing over the brow and swept back to a point on either side."""
        rows = []
        for t in np.linspace(0, 1, 9):
            ang = s * 1.5
            tall = high * (1 - 0.5 * np.abs(s) ** 2.2)
            x = (62 + lift * t) * np.cos(ang) + 14 - back * t
            y = (72 + 9 * t) * np.sin(ang)
            z = 71 - 13 * np.abs(s) ** 2 + tall * t
            rows.append(np.stack([x, y, z], -1))
        rows = np.stack(rows)
        inner = rows - np.stack([np.cos(s * 1.5), np.sin(s * 1.5), 0 * s], -1)[None] * thick
        return np.concatenate([rows, inner[::-1]])

    band_ = fold(43, 5, 9, 3.0)
    body = []
    for t in np.linspace(0, 1, 16):
        across = np.linspace(-1, 1, 25)
        x = mix(70, -34, t) - 10 * across**2
        z = 98 + 9 * math.sin(t * 2.6) - 32 * np.abs(across) ** 2.4 + 2.2 * np.sin(across * 9) * t
        body.append(np.stack([x, across * mix(62, 50, t), z], -1))
    parts = [sheet("main", band_, ((9, 25), (5, 13), (3, 7)), closed=False), sheet("main", np.stack(body), ((8, 15), (5, 9), (3, 5)), closed=False, out=(0, 0, 0))]
    parts.append(line("stitch", band_[8], 1.0, ((20, 4), (10, 3), None)))
    at = np.array((83.0, 0, 93.0))
    cross = [(-3.6, -11), (3.6, -11), (3.6, -3.6), (11, -3.6), (11, 3.6), (3.6, 3.6), (3.6, 11), (-3.6, 11), (-3.6, 3.6), (-11, 3.6), (-11, -3.6), (-3.6, -3.6)]
    parts.append(sheet("mark", plate(cross, 2.0, (at, (1, 0, -0.1), (0, 0, 1)), 0.6, bend=75), ((4, 12), (3, 12), (2, 12))))
    pins = [line("metal", np.array([(-18, y * 50, 92 - 6), (-6, y * 54, 90 - 6)]), 1.3, ((2, 4), None, None)) for y in (1, -1)]
    return parts + pins


def headset(_):
    """A headset: a sprung band over the crown, cushioned cups, and a microphone on an arm."""
    a = np.linspace(0, math.pi, 33)
    over = lambda more, up=0.0: np.stack([-6 + 0 * a, (WIDE + more) * np.cos(a), -14 + (99 + more + up) * np.sin(a) ** 0.8], -1)
    out = np.stack([0 * a, np.cos(a), np.sin(a)], -1)
    parts = [line("main", over(12), 11.0, ((20, 8), (11, 5), (7, 4)), flat=0.24, up=out)]
    parts.append(line("band", over(8.4)[7:-7], 9.4, ((14, 7), (8, 5), None), flat=0.4, up=out[7:-7]))
    for s in (1, -1):
        middle = np.array((-6.0, s * (WIDE + 9), -36.0))
        for slot, rows, counts in (
            ("band", ((0.7, -13), (0.98, -12), (1.1, -7), (1.08, -2), (0.95, 0)), ((5, 22), (4, 12), (3, 8))),
            ("main", ((0.95, -2), (1.0, 0), (1.0, 8), (0.93, 12.5), (0.7, 14), (0.68, 12.8), (0.0, 12.8)), ((7, 22), (5, 12), (3, 8))),
            ("metal", ((0.52, 12.4), (0.52, 14.6), (0.4, 15.6), (0.0, 15.2)), ((4, 16), (3, 8), None)),
        ):
            b = round_(32)
            cup = np.stack([middle + np.stack([25 * r * np.cos(b), np.full(32, s * y), 32 * r * np.sin(b)], -1) for r, y in rows])
            parts.append(sheet(slot, cup, counts))
        parts.append(line("metal", np.array([(-6, s * (WIDE + 13.5), -14), (-6, s * (WIDE + 17), -26)]), 5.0, ((2, 6), (2, 4), None), flat=0.5, up=(0, s, 0)))
    # The arm swings from the left cup to the corner of the mouth.
    arm = curve([(-2, WIDE + 20, -44), (24, WIDE + 13, -78), (66, 56, -104), (92, 30, -104), (100, 18, -102)], 24)
    parts += [line("dark", arm, 2.0, ((14, 6), (8, 4), (5, 3))), sheet("band", capped(cord(np.array([(91, 32, -104), (96, 25, -104), (103, 15, -102), (108, 8, -101)]), np.array((4.0, 6.6, 6.6, 4.0)), 10)), ((6, 9), (4, 6), (4, 4)))]
    parts.append(gem(np.array((-6.0, WIDE + 25, -19.0)), 2.6, "mark", ((4, 6), None, None)))
    return parts


def headscarf(_):
    """A scarf over the hair and ears, folded back at the brow and knotted under the chin."""
    pick = np.random.default_rng(4)
    knot = np.array((62.0, 0.0, -128.0))

    def head_(p):
        q = sided(p)
        return smin(smin(scalp(p), egg(q, (-12, 74, -10), (26, 12, 32)), 12), egg(p, (-52, 0, 38), (62, 72, 66)), 20)

    def opening_(p):
        """Over 0 behind the edge that frames the face."""
        z = p[..., 2]
        brow = np.interp(z, (-135, -110, -70, -20, 30, 70, 100), (62, 46, 34, 40, 58, 80, 96))
        return brow - p[..., 0]

    def folds(p):
        """Creases running from the crown to the knot."""
        d = p - knot
        turn_ = np.arctan2(np.abs(p[..., 1]) + 8, d[..., 2] * 0.8 + 30)
        far = np.linalg.norm(d, axis=-1)
        return 1.9 * np.sin(turn_ * 26 + 0.012 * far) * step(215, 90, far) + 1.2 * np.sin(p[..., 2] * 0.1 + p[..., 0] * 0.05 + np.sign(p[..., 1]) * 0.7)

    def cloth(p):
        edge = opening_(p)
        roll = 3.4 * np.exp(-(((edge - 5) / 5.0) ** 2))
        shell = head_(p) - 8.5 - roll - folds(p) * step(0, 25, edge)
        # The chin is held by the ends of the scarf.
        chin = limb(sided(p), (26, 52, -84), (58, 7, -124), 15, 9) - 0.6 * folds(p)
        nape = np.where(p[..., 0] < 0, -96 - p[..., 2], -138 - p[..., 2])
        return smax(smin(smax(shell, -edge, 3), chin, 8), nape, 4)

    block = Block((-140, -108, -142), (112, 108, 140), 1.8).add(cloth)
    block.add(lambda p: scalp(p) + 1.4)
    parts = [molded("main", block, lambda at: scalp(at) > 2.0, worth=1.0)]
    ends = Block((30, -46, -190), (118, 46, -104), 1.5)
    for s in (1, -1):
        path = curve([knot + (4, 0, 2), knot + (18, s * 13, -10), knot + (25, s * 23, -32), knot + (24, s * 28, -54)], 9)
        lock(ends, path, (6, 9, 13, 16, 18, 18, 17, 13, 6), (4.4, 3.6, 3.2, 3, 3, 3, 2.8, 2.4, 1.6), k=1.5, comb=0.25, strands=3, up=np.tile((1.0, 0.0, 0.2), (9, 1)))
    ends.add(lambda p: smin(egg(p, knot + (6, 0, 0), (11, 13, 10.5)), limb(p, knot + (2, -10, 7), knot + (13, 9, -6), 5, 6), 1.5), k=1.0)
    parts.append(molded("dark", ends, worth=2.0))
    # A roll of hair shows at the brow.
    hair = Block((30, -76, 30), (118, 76, 112), 1.5)
    coat(hair, 6.0)
    start = roots(200, 9, lambda p: (hairline(p) > 1) & (p[..., 0] > 40))
    sides = np.where(start[:, 1:2] > 14, 1.0, -1.0)
    paths = grow(start, (0.2, 0, 0.4), lambda p, t: np.concatenate([np.full((len(p), 1), -0.15), sides, np.full((len(p), 1), -0.55)], 1), 34, lambda p, t: 5 + 3 * np.sin(t * 3) * np.ones(len(p)), hug=1.0)
    for path in paths:
        lock(hair, path, 6.5 * taper(9, 0.4, 0.8), 3.6 * taper(9, 0.6, 0.8), k=1.2, comb=0.15, phase=pick.uniform(0, 6))
    hair.add(lambda p: scalp(p) + 1.4)
    parts.append(molded("hair", hair, lambda at: (scalp(at) > -0.8) & (opening_(at) < 9), worth=1.4))
    return parts


# Every hat, and the triangles that its thinned parts may have close by; most tell their own.
HATS = {
    "hat-straw": 0, "hat-surf": 0, "hat-bucket": 0, "hat-crown": 0, "hat-signer": 0, "hat-archon": 0, "hat-scholar": 0,
    **{f"hat-epoch-{name}": 0 for name in EPOCHS}, "hat-epoch-frost": 4200, "hat-beanie": 3300, "hat-headscarf": 3600,
    "hat-bowler": 0, "hat-top": 0, "hat-beret": 0, "hat-cap": 0, "hat-fedora": 0, "hat-chef": 0, "hat-headset": 0, "hat-flatcap": 0,
    "hat-newsboy": 0, "hat-wide": 0, "hat-rain": 0, "hat-captain": 0, "hat-nurse": 0,
}
MAKERS = {
    "hat-straw": straw, "hat-surf": surf, "hat-bucket": bucket, "hat-crown": threshold, "hat-signer": signer, "hat-archon": archon, "hat-scholar": scholar,
    "hat-bowler": bowler, "hat-top": top_hat, "hat-beret": beret, "hat-headscarf": headscarf, "hat-cap": plain_cap, "hat-beanie": beanie, "hat-fedora": fedora,
    "hat-chef": chef, "hat-headset": headset, "hat-flatcap": flatcap, "hat-newsboy": newsboy, "hat-wide": wide, "hat-rain": rain, "hat-captain": captain, "hat-nurse": nurse,
}


def build(name):
    """The pieces of one hat."""
    return (MAKERS.get(name) or epoch)(name)
