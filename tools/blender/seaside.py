"""What stands in Beach Town besides its stalls: the home hut, three landmarks, and what lies about on the sand.

Buildings have their north-west corner at the origin and everything smaller its foot there. Heights follow the client's
beachArt.ts, in art units of `U` tiles. Flames, words and the hut's pennants are the game's own and are left out here.
"""
import math
import random

import numpy as np
from mathutils import Vector

from greens import coconut_palm, feathers
from harbour import barrel, bricks, crate, masonry, rods
from island_props import U, limbs, turned
from kit import ball, blend, box, drum, glass, paint, place, rough_up, skin, slab, solid, stone, torus, tube
from nature import grass, leaves, roof_tiles
from stalls import WHITE, bamboo, bolt, bottle, brass, bulbs, clay_pot, cloth, coconut, cup, flap, hat, iron, lashing, surfboard, thatch, wood

CREAM, TEAL = 0xF6E7CC, 0x3E8C86


# ---------- Shared pieces ----------

def potted_palm(at, seed, size=1.0, pot=0xB8643C):
    """A small feather palm in a clay pot."""
    parts = [turned([(0.11, 0), (0.14, 0.02), (0.17, 0.2), (0.185, 0.2), (0.185, 0.235), (0.16, 0.235), (0.155, 0.2), (0.0, 0.195)], paint(pot, 0.82, kind="tile"), 36)]
    parts += feathers(Vector((0, 0, 0.24)), seed, 15, 0.52, 80, 12, 1.5, 0x5E9040, 0.3, 26)
    return place(parts, at, (0, 0, seed * 37), size)


def bougainvillea(line, count, spread, seed, bloom=0xD8327A, green=0x5E8A3E, bare=0.4):
    """A climber along a line of points: twisted stems, small leaves and heads of papery flowers."""
    rng = random.Random(seed)
    points = [Vector(p) for p in line]
    for k in range(3):
        tube([tuple(p + Vector([rng.gauss(0, spread * 0.25) for _ in range(3)])) for p in points], 0.012 - 0.002 * k, paint(0x7A5C44, 0.9, kind="post"))

    def spot(wide):
        k = rng.randrange(len(points) - 1)
        return points[k].lerp(points[k + 1], rng.random()) + Vector((rng.gauss(0, wide), rng.gauss(0, wide), rng.gauss(0, wide * 0.6)))
    leaves([(tuple(spot(spread)), (rng.gauss(0, 1), rng.gauss(0, 1), 0.8)) for _ in range(count)], 0.034, green, seed)
    heads = [spot(spread * 0.9) for _ in range(round(count * bare / 14))]
    for i, tone in enumerate((bloom, blend(bloom, 0xFFB0D0, 0.35))):
        leaves([(tuple(h + Vector([rng.gauss(0, 0.035) for _ in range(3)]) + Vector((0, 0, 0.03))), (rng.gauss(0, 1), rng.gauss(0, 1), 0.9)) for h in heads[i::2] for _ in range(14)], 0.028, tone, seed + 5 + i, 1.15)


def bench(at, long, turn, color, back=True):
    """A slatted seat on iron legs."""
    slats = [((0, -0.03 - k * 0.075, 0.33), (long, 0.06, 0.025)) for k in range(4)]
    parts = [bricks(slats, wood(color), 0.007)]
    if back:
        parts += place([bricks([((0, 0, 0.05 + k * 0.085), (long, 0.022, 0.062)) for k in range(3)], wood(color), 0.007)], (0, 0.02, 0.36), (-12, 0, 0))
    for x in (-long / 2 + 0.09, long / 2 - 0.09):
        parts.append(tube([(x, -0.27, 0), (x, -0.26, 0.31), (x, -0.02, 0.31), (x, 0.01, 0.34), (x, 0.09, 0.64)] if back else [(x, -0.27, 0), (x, -0.26, 0.31), (x, 0.0, 0.31), (x, 0.01, 0)], 0.014, iron()))
        parts.append(tube([(x, 0.03, 0), (x, 0.0, 0.31)], 0.014, iron()))
    return place(parts, at, (0, 0, turn))


def lantern(at, size=1.0):
    """A lit brass storm lantern hanging from its ring."""
    parts = [turned([(0.05, 0), (0.05, 0.02), (0.035, 0.03)], brass(), 20), drum((0, 0, 0.085), 0.036, 0.11, paint(0xFFD894, 0.4, 0, 3.2), sides=18), turned([(0.05, 0.14), (0.05, 0.15), (0.02, 0.19), (0.012, 0.21)], brass(), 20), torus((0, 0, 0.23), 0.02, 0.004, brass(), (90, 0, 0), 14)]
    parts += [tube([(0.045 * math.cos(a), 0.045 * math.sin(a), 0.02), (0.052 * math.cos(a), 0.052 * math.sin(a), 0.08), (0.045 * math.cos(a), 0.045 * math.sin(a), 0.145)], 0.0035, brass()) for a in np.linspace(0, math.tau, 5)[:-1]]
    return place(parts, tuple(Vector(at) - Vector((0, 0, 0.24 * size))), scale=size)


def terrace(wide, deep, high, color, rng, seam=0.012):
    """A deck of worn boards laid front to back, on a skirt."""
    n = round(wide / 0.135)
    tones = [[] for _ in range(4)]
    for k in range(n):
        tones[rng.randrange(4)].append((((k + 0.5) * wide / n, -deep / 2 + rng.uniform(-0.01, 0.01), high - 0.02), (wide / n - seam, deep, 0.04)))
    for i, entries in enumerate(tones):
        if entries:
            bricks(entries, wood(blend(color, (0x6A4E3A, 0xD8C0A0, 0x8A7460, color)[i], 0.24), "wood"), 0.007)
    skirt = wood(blend(color, 0x3E2C22, 0.35))
    bricks([((wide / 2, -deep + 0.03, high / 2 - 0.03), (wide - 0.05, 0.03, high - 0.07)), ((wide - 0.03, -deep / 2, high / 2 - 0.03), (0.03, deep - 0.05, high - 0.07))], skirt, 0.006)


# ---------- The player's own hut ----------

def hut():
    rng = random.Random(11)
    base, eave, peak = 20 * U, 80 * U, 128 * U
    post, plank = wood(0x7C5A3E, "post"), 0xB48A5E
    limbs([((x + (x - 1) * 0.05, y + (y + 1) * 0.05, -0.03), (x, y, base - 0.05), 0.06, 0.05) for x in (0.16, 1.0, 1.84) for y in (-0.16, -1.0, -1.84)], post, 12)
    limbs([((0.16, -1.86, 0.06), (1.0, -1.86, base - 0.1), 0.022, 0.022), ((1.86, -1.84, 0.06), (1.86, -1.0, base - 0.1), 0.022, 0.022), ((1.86, -0.16, 0.06), (1.86, -1.0, base - 0.1), 0.022, 0.022)], post, 8)
    box((1, -1.95, base - 0.075), (1.96, 0.05, 0.09), wood(0x7C5A3E), 0.012)
    box((1.95, -1, base - 0.075), (0.05, 1.96, 0.09), wood(0x7C5A3E), 0.012)
    for k in range(12):
        box((1 + rng.uniform(-0.012, 0.012), -0.085 - k * 0.1665, base - 0.018), (1.98, 0.157, 0.036), wood(blend(plank, 0x5A4434, rng.uniform(0, 0.35))), 0.007)
    # Walls of split bamboo in a frame, dark inside the door.
    x0, x1, y0, y1 = 0.25, 1.75, -0.25, -1.6
    canes = [[], [], []]
    n = 34
    for k in range(n):
        x, y = x0 + (k + 0.5) * (x1 - x0) / n, y0 + (k + 0.5) * (y1 - y0) / n
        if not 0.77 < x < 1.23:
            canes[rng.randrange(3)].append(((x, y1, base), (x, y1, eave + 0.03)))
        else:
            canes[rng.randrange(3)].append(((x, y1, 65 * U), (x, y1, eave + 0.03)))
        if -1.12 < y < -0.58:
            canes[rng.randrange(3)] += [((x1, y, base), (x1, y, 43 * U)), ((x1, y, 67 * U), (x1, y, eave + 0.03))]
        else:
            canes[rng.randrange(3)].append(((x1, y, base), (x1, y, eave + 0.03)))
    for lines, tone in zip(canes, (0xD2AE6C, 0xC49C58, 0xDEBE80)):
        rods(lines, 0.024, paint(tone, 0.5, kind="post"), 8)
    for z in (0.78, 1.28, 1.86):
        for a, b in (((x0, y1 - 0.03, z), (0.76, y1 - 0.03, z)), ((1.24, y1 - 0.03, z), (x1, y1 - 0.03, z)), ((x1 + 0.03, y1, z), (x1 + 0.03, -1.13, z)), ((x1 + 0.03, -0.57, z), (x1 + 0.03, y0, z))):
            limbs([(a, b, 0.017, 0.017)], paint(0xA87C44, 0.6, kind="post"), 8)
    box((1, -0.9, (base + eave) / 2), (1.42, 1.26, eave - base), paint(0x2E211C, 0.95), 0)
    frame_ = wood(0x8A5E3A, "post")
    bricks([((0.775, y1 - 0.025, 43 * U), (0.05, 0.07, 46 * U)), ((1.225, y1 - 0.025, 43 * U), (0.05, 0.07, 46 * U)), ((1.0, y1 - 0.025, 66 * U), (0.52, 0.07, 0.055))], frame_, 0.008)
    # A lamp burns inside: seen through the bead curtain and the window.
    box((1.0, y1 + 0.05, 43 * U), (0.42, 0.01, 44 * U), paint(0xB06A32, 0.8, 0, 0.5), 0)
    beads = [(0xE8705C, []), (0xF2C14E, []), (0x3FA7B5, []), (0xF6EFE0, [])]
    for k in range(15):
        x = 0.81 + k * 0.0275
        tail = 65 * U - (0.98 if k > 9 else 0.75 + 0.1 * math.sin(k * 1.9))
        for i, z in enumerate(np.arange(tail, 65 * U, 0.042)):
            sway = 0.09 * (1 - (z - tail) / (65 * U - tail)) ** 2 if k > 9 else 0
            beads[(i + k // 4) % 4][1].append((x + sway, y1 - 0.045, z))
    for tone, spots in beads:
        bricks([(p, (0.014, 0.014, 0.034)) for p in spots], paint(tone, 0.3, kind="varnish"), 0.005)
    # The window, lit, with its woven shutter propped open.
    box((x1 - 0.02, -0.85, 55 * U), (0.01, 0.5, 22 * U), paint(0xFFC468, 0.5, 0, 1.7), 0)
    bricks([((x1 + 0.025, -0.85, 43.5 * U), (0.07, 0.58, 0.045)), ((x1 + 0.025, -0.85, 66.5 * U), (0.07, 0.58, 0.045))] + [((x1 + 0.025, y, 55 * U), (0.06, 0.04, 22 * U)) for y in (-0.58, -0.85, -1.12)] + [((x1 + 0.02, -0.85, 55 * U), (0.03, 0.54, 0.022))], frame_, 0.007)
    shutter = [box((0, 0, -0.17), (0.02, 0.54, 0.34), paint(0xC8A862, 0.85, kind="cloth"), 0.004)] + [box((0.012, 0, -0.03 - k * 0.07), (0.014, 0.54, 0.012), wood(0x9A7444), 0.003) for k in range(5)]
    place(shutter, (x1 + 0.05, -0.85, 68 * U), (0, -62, 0))
    rods([((x1 + 0.06, y, 45 * U), (x1 + 0.33, y, 64 * U)) for y in (-0.63, -1.07)], 0.008, wood(0x8A5E3A))
    box((x1 + 0.1, -0.85, 42 * U), (0.11, 0.5, 0.09), paint(0xB8643C, 0.85, kind="tile"), 0.01)
    leaves([((x1 + 0.1 + rng.gauss(0, 0.03), -0.85 + rng.uniform(-0.23, 0.23), 45.5 * U + rng.uniform(-0.02, 0.05)), (0.6, rng.gauss(0, 0.6), 0.7)) for _ in range(110)], 0.035, 0x5E8A3E, 4)
    leaves([((x1 + 0.12 + rng.gauss(0, 0.03), -0.85 + rng.uniform(-0.23, 0.23), 46.5 * U + rng.uniform(0, 0.04)), (0.6, rng.gauss(0, 0.6), 0.7)) for _ in range(50)], 0.03, 0xE8503C, 5, 1.1)
    # Porch posts with a rail each side of the steps.
    bamboo([((x, y, base), (x, y, eave + 0.05)) for x, y in ((0.1, -1.93), (1.93, -1.93), (1.93, -0.08), (0.1, -0.08))], 0xC09A58, 0.036)
    bamboo([((0.1, -1.93, z), (0.7, -1.93, z)) for z in (base + 0.4, base + 0.2)] + [((1.3, -1.93, z), (1.93, -1.93, z)) for z in (base + 0.4, base + 0.2)] + [((1.93, -1.93, z), (1.93, -1.62, z)) for z in (base + 0.4, base + 0.2)] + [((x, -1.93, base), (x, -1.93, base + 0.44)) for x in (0.7, 1.3)], 0xB89250, 0.022)
    for x in (0.1, 1.93):
        lashing((x, -1.93, eave - 0.02), 0.045)
    # Steps down to the sand.
    for k in range(3):
        box((1.0, -2.02 - k * 0.105, base - 0.09 - k * 0.135), (0.52, 0.12, 0.034), wood(blend(plank, 0x5A4434, 0.2)), 0.008)
    limbs([((x, -1.96, base - 0.02), (x, -2.3, -0.03), 0.028, 0.028) for x in (0.76, 1.24)], post, 8)
    # What the owner leaves about: a mat, a lantern, sandals, a board, a plant and a hanging net with floats.
    skin([[(0.84 + 0.32 * u, -1.68 - 0.2 * v, base + 0.006 + 0.002 * math.sin(u * 40)) for u in np.linspace(0, 1, 24)] for v in np.linspace(0, 1, 6)], cloth(0xC8885A), closed=False)
    limbs([((1.32, y1 - 0.02, 1.52), (1.32, y1 - 0.15, 1.55), 0.01, 0.01)], iron())
    lantern((1.32, y1 - 0.14, 1.54), 1.05)
    for x, turn in ((1.36, 12), (1.45, 22)):
        place([slab([(0.03 * math.cos(a) * (1 + 0.25 * math.sin(a)), 0.062 * math.sin(a)) for a in np.linspace(0, math.tau, 18, endpoint=False)], 0.014, paint(0xE8705C, 0.8), 0.003), tube([(-0.024, -0.012, -0.012), (0, -0.026, 0.028), (0.024, -0.012, -0.012)], 0.005, paint(0x3A2E2E, 0.6))], (x, -1.72, base + 0.012), (-90, 0, turn))
    place(surfboard(1.15, 0.27, 0xF2C14E, 0x2F7FB8, 3), (0.44, -1.7, base + 0.01), (-7, 5, -8))
    clay_pot((1.72, -1.75, base), 0.95, 0xB8643C, 0xF0DCB8)
    leaves([((1.72 + rng.gauss(0, 0.05), -1.75 + rng.gauss(0, 0.05), base + 0.25 + abs(rng.gauss(0, 0.08))), (rng.gauss(0, 0.7), rng.gauss(0, 0.7), 1)) for _ in range(90)], 0.06, 0x4E8440, 8, 2.6)
    knots = [[(x1 + 0.055 + 0.02 * math.sin(v * 7), y0 - 0.02 - 0.3 * u - 0.02 * math.sin(v * 9), 1.88 - v * (0.75 + 0.22 * math.sin(u * math.pi))) for v in np.linspace(0, 1, 12)] for u in np.linspace(0, 1, 7)]
    cord = paint(0xD8C8A4, 0.95, kind="cloth")
    rods([(a, b) for line in knots for a, b in zip(line, line[1:])] + [(a, b) for one, two in zip(knots, knots[1:]) for a, b in zip(one, two)], 0.0055, cord, 5)
    for u, v, tone in ((1, 9, 0xE8705C), (3, 11, 0xF2C14E), (5, 8, 0x3FA7B5)):
        ball(knots[u][v], 0.045, paint(tone, 0.4, kind="varnish"), 3)
    # Shells strung for a wind chime at the corner.
    for k in range(5):
        x, y = 1.93 + 0.02 * math.cos(k * 1.3), -1.72 + 0.02 * math.sin(k * 1.3)
        rods([((x, y, eave - 0.02), (x, y, eave - 0.34 - 0.04 * (k % 3)))], 0.0025, cord, 4)
        for i in range(3):
            ball((x, y, eave - 0.14 - i * 0.09 - 0.03 * (k % 2)), 0.017, paint((0xF6E6D4, 0xF0C8B0, 0xE8DCC8)[(k + i) % 3], 0.3, kind="varnish"), 2, (1, 0.5, 1.2))
    thatch((-0.06, -2.02, 2.06, 0.06), eave + 0.02, ((0.8, -0.95), (1.2, -0.95)), peak, 30000, 21, (0xD9B86C, 0xC4A058, 0xE6CC8C, 0xB08E50), 0.24, 0.0062, 0.8)
    for a, b in (((0.86, -1.0), (0.98, -0.88)), ((1.14, -1.02), (1.02, -0.88))):
        limbs([((a[0] - 0.1, a[1] - 0.14, peak - 0.16), (b[0], b[1], peak + 0.2), 0.02, 0.014)], post, 8)


# ---------- Palm Gardens: a green pergola under bougainvillea ----------

def gardens():
    rng = random.Random(21)
    low, high = 9 * U, 81 * U
    # Pale flags with a border of hand-painted garden tiles along the front.
    box((1.5, -1, low / 2 - 0.02), (2.98, 1.98, low - 0.03), paint(0xC9B08C, 0.9, kind="stone"), 0.02)
    flags = [[], [], []]
    y = 0.0
    while y > -1.74:
        deep, x = rng.uniform(0.24, 0.33), 0.02
        while x < 2.96:
            wide = min(rng.uniform(0.26, 0.5), 2.98 - x)
            flags[rng.randrange(3)].append(((x + wide / 2, y - deep / 2, low - 0.012), (wide - 0.014, deep - 0.014, 0.03)))
            x += wide
        y -= deep
    for entries, tone in zip(flags, (0xE2CDA8, 0xD2BA94, 0xEAD9BC)):
        bricks(entries, paint(tone, 0.85, kind="stone"), 0.008)
    glazes = (0x2F7F6A, 0xF6EFE0, 0xE8A23C, 0x3E6EA8)
    for k in range(18):
        x = 0.085 + k * 0.1665
        box((x, -1.9, low), (0.158, 0.158, 0.03), paint(glazes[1 if k % 2 else 0], 0.15, kind="varnish"), 0.005)
        petals = [(0.056 * (0.6 + 0.4 * math.cos((4 + k % 3) * a)) * math.cos(a), 0.056 * (0.6 + 0.4 * math.cos((4 + k % 3) * a)) * math.sin(a)) for a in np.linspace(0, math.tau, 48, endpoint=False)]
        place([slab(petals, 0.005, paint(glazes[(2, 0, 3, 2, 3, 0)[k % 6]] if k % 2 else glazes[(1, 2)[k // 2 % 2]], 0.15, kind="varnish"))], (x, -1.9, low + 0.017), (90, 0, 0))
        box((x, -1.985, low - 0.07), (0.158, 0.02, 0.12), paint(glazes[0 if k % 2 else 1], 0.15, kind="varnish"), 0.004)
    # Posts, turned at the foot and braced at the head, all in cream paint; the roof in garden green.
    cream, green = wood(CREAM, "post"), 0x3F7F66
    for x in (0.2, 2.8):
        for y in (-0.19, -1.79):
            box((x, y, low + 0.09), (0.17, 0.17, 0.18), cream, 0.014)
            box((x, y, (low + high) / 2), (0.115, 0.115, high - low), cream, 0.012)
            box((x, y, high - 0.07), (0.16, 0.16, 0.05), cream, 0.012)
            s = 1 if x < 1 else -1
            limbs([((x, y, high - 0.38), (x + s * 0.32, y, high - 0.01), 0.026, 0.026), ((x, y, high - 0.38), (x, y + (0.32 if y < -1 else -0.32), high - 0.01), 0.026, 0.026)], cream, 8)
    for y in (-0.19, -1.79):
        box((1.5, y, high + 0.045), (3.24, 0.075, 0.11), wood(green), 0.01)
    for k in range(13):
        x = 0.0 + k * 0.25
        tail = [(-1.1, 0.0), (1.1, 0.0), (1.13, 0.05), (1.08, 0.105), (-1.08, 0.105), (-1.13, 0.05)]
        place([slab(tail, 0.05, wood(blend(green, 0x6FB094, 0.35 * (k % 2))), 0.006)], (x, -1, high + 0.1), (0, 0, 90))
    rods([((-0.12, -0.12 - k * 0.22, high + 0.222), (3.12, -0.12 - k * 0.22, high + 0.222)) for k in range(9)], 0.017, wood(0x5E9E84), 6)
    # The climber grows from a tub at the back corner, over the roof and down in front.
    bougainvillea([(2.72, -0.32, 0.4), (2.84, -0.24, 1.1), (2.78, -0.2, 1.7), (2.8, -0.3, high + 0.24)], 420, 0.06, 5)
    bougainvillea([(2.9, -0.3, high + 0.27), (2.3, -0.42, high + 0.31), (1.6, -0.4, high + 0.3), (0.9, -0.55, high + 0.28)], 2300, 0.13, 6)
    bougainvillea([(2.85, -0.5, high + 0.28), (2.7, -1.1, high + 0.31), (2.95, -1.6, high + 0.26), (3.0, -1.86, high + 0.08), (3.0, -1.9, high - 0.2)], 1500, 0.1, 7)
    bougainvillea([(0.3, -1.7, high + 0.26), (0.7, -1.95, high + 0.16), (0.74, -2.0, high - 0.1)], 420, 0.07, 8, 0xF2A8C4)
    turned_ = turned([(0.17, 0), (0.21, 0.03), (0.225, 0.24), (0.24, 0.26), (0.24, 0.29), (0.2, 0.29), (0.2, 0.25), (0, 0.24)], paint(0x2F7F6A, 0.2, kind="varnish"), 40)
    place([turned_], (2.6, -0.42, low))
    # A long planter with a seat built round it, thick with leaves of every kind.
    box((1.32, -0.33, low + 0.17), (1.9, 0.36, 0.34), paint(0xEAD9BC, 0.9, kind="plaster"), 0.018)
    bricks([((1.32, -0.55 - k * 0.07, low + 0.3), (1.9, 0.058, 0.028)) for k in range(4)], wood(0xB07E52), 0.007)
    bricks([((x, -0.66, low + 0.14), (0.05, 0.24, 0.28)) for x in (0.5, 1.32, 2.14)], cream, 0.008)
    for k, (tone, size, long) in enumerate(((0x4E8440, 0.085, 2.6), (0x7EA84A, 0.06, 1.7), (0x3E7050, 0.1, 2.2), (0x9AB858, 0.05, 3.0), (0x5E9040, 0.08, 2.4))):
        x = 0.5 + k * 0.41
        leaves([((x + rng.gauss(0, 0.09), -0.3 + rng.gauss(0, 0.05), low + 0.38 + abs(rng.gauss(0, 0.13))), (rng.gauss(0, 0.6), rng.gauss(-0.2, 0.6), 1.0)) for _ in range(230)], size, tone, 30 + k, long)
    leaves([((0.9 + rng.gauss(0, 0.09), -0.36 + rng.gauss(0, 0.05), low + 0.52 + abs(rng.gauss(0, 0.07))), (rng.gauss(0, 0.6), -0.5, 1.0)) for _ in range(60)], 0.04, 0xF2B03C, 37, 1.1)
    leaves([((1.75 + rng.gauss(0, 0.09), -0.36 + rng.gauss(0, 0.05), low + 0.52 + abs(rng.gauss(0, 0.07))), (rng.gauss(0, 0.6), -0.5, 1.0)) for _ in range(60)], 0.04, 0xF4EEE4, 38, 1.1)
    # Potted palms, a lily bowl, and a watering can somebody has put down.
    potted_palm((0.36, -1.42, low), 3, 1.25, 0xB8643C)
    potted_palm((2.52, -1.5, low), 8, 1.05, 0x3E6EA8)
    bowl = turned([(0.12, 0), (0.1, 0.05), (0.07, 0.1), (0.2, 0.18), (0.29, 0.28), (0.31, 0.3), (0.27, 0.3), (0.2, 0.22), (0.0, 0.2)], paint(0xDCCBAC, 0.85, kind="stone"), 44)
    water = drum((0, 0, 0.272), 0.255, 0.01, paint(0x2E6A68, 0.05, kind="varnish"), sides=40)
    pads = [drum((x, y, 0.282), r, 0.006, paint(0x5E9A4A, 0.5, kind="leaf"), sides=20) for x, y, r in ((0.09, 0.06, 0.075), (-0.1, 0.04, 0.085), (0.02, -0.11, 0.07), (-0.08, -0.12, 0.05))]
    lily = [leaves([((-0.08, 0.05, 0.29), (math.cos(a), math.sin(a), 0.7)) for a in np.linspace(0, math.tau, 14)], 0.04, 0xF6C8DC, 3, 1.6), ball((-0.08, 0.05, 0.31), 0.012, paint(0xF2C14E, 0.6), 2)]
    place([bowl, water, *pads, *lily], (1.55, -1.32, low), scale=1.05)
    tin = paint(0x6E9A8C, 0.4, 0.6)
    can = [turned([(0.085, 0), (0.085, 0.15), (0.06, 0.16), (0.03, 0.16)], tin, 26), tube([(0.08, 0, 0.04), (0.16, 0, 0.12), (0.22, 0, 0.21)], 0.014, tin), drum((0.235, 0, 0.225), 0.035, 0.03, tin, 0.02, sides=16, turn=(0, 50, 0)), tube([(-0.08, 0, 0.05), (-0.17, 0, 0.1), (-0.12, 0, 0.21), (0.02, 0, 0.2)], 0.009, tin)]
    place(can, (1.02, -1.5, low), (0, 0, -30))
    # Baskets of trailing green hang from the front beam.
    for x, tone in ((0.95, 0xE8503C), (2.05, 0xB45AC0)):
        rods([((x, -1.79, high), (x + 0.09 * math.cos(a), -1.79 + 0.09 * math.sin(a), high - 0.28)) for a in (0, 2.1, 4.2)], 0.004, iron())
        turned_ = turned([(0.02, -0.12), (0.08, -0.08), (0.11, 0.0), (0.1, 0.0), (0.0, -0.02)], paint(0x8A6A44, 0.95, kind="cloth"), 26)
        place([turned_], (x, -1.79, high - 0.28))
        leaves([((x + rng.gauss(0, 0.07), -1.79 + rng.gauss(0, 0.07), high - 0.27 - abs(rng.gauss(0, 0.11)) + 0.06), (rng.gauss(0, 1), rng.gauss(0, 1), -0.4)) for _ in range(190)], 0.036, 0x5E8A3E, 50)
        leaves([((x + rng.gauss(0, 0.08), -1.79 + rng.gauss(0, 0.08), high - 0.25 - abs(rng.gauss(0, 0.08)) + 0.05), (rng.gauss(0, 1), rng.gauss(0, 1), 0.2)) for _ in range(60)], 0.03, tone, 51, 1.1)


# ---------- East Promenade: a clay-tiled bandstand for watching the sea ----------

def promenade():
    rng = random.Random(31)
    low, high = 9 * U, 81 * U
    box((1, -1, low / 2 - 0.02), (1.98, 1.98, low - 0.03), paint(0xE8D6B8, 0.88, kind="stone"), 0.024)
    box((1, -1, low - 0.03), (2.04, 2.04, 0.05), paint(0xF0E2C8, 0.85, kind="stone"), 0.016)
    # The floor: a compass star laid in two clays.
    tones = [[], []]
    for r in range(8):
        for c in range(8):
            tones[(r + c) % 2].append(((0.09 + (c + 0.5) * 0.2275, -0.09 - (r + 0.5) * 0.2275, low + 0.001), (0.22, 0.22, 0.016)))
    bricks(tones[0], paint(0xC8794E, 0.7, kind="tile"), 0.004)
    bricks(tones[1], paint(0xE6CBA0, 0.7, kind="tile"), 0.004)
    star = [(0.42 * (1 if k % 2 == 0 else 0.3) * math.cos(k * math.pi / 8), 0.42 * (1 if k % 2 == 0 else 0.3) * math.sin(k * math.pi / 8)) for k in range(16)]
    place([slab(star, 0.012, paint(0x3E6E86, 0.4, kind="tile"))], (1, -1, low + 0.012), (90, 0, 0))
    cream = paint(0xF7EDD8, 0.6, kind="plaster")
    spots = [(x, y) for x in (0.2, 1.8) for y in (-0.2, -1.0, -1.8) if not (x > 1 and y == -1.0)] + [(1.0, -0.2)]
    for x, y in spots:
        place([turned([(0.1, 0), (0.1, 0.06), (0.075, 0.09), (0.068, 0.5), (0.055, high - low - 0.2), (0.075, high - low - 0.17), (0.1, high - low - 0.1), (0.1, high - low)], cream, 28)], (x, y, low))
        for z in (0.3, 0.33):
            torus((x, y, low + z), 0.071, 0.009, brass(), sides=22)
    # Arches between the posts, and a cornice over them.
    for (ax, ay), (bx, by) in (((0.2, -1.8), (1.8, -1.8)), ((1.8, -1.8), (1.8, -0.2)), ((0.2, -0.2), (1.0, -0.2)), ((1.0, -0.2), (1.8, -0.2)), ((0.2, -0.2), (0.2, -1.0)), ((0.2, -1.0), (0.2, -1.8))):
        long = math.hypot(bx - ax, by - ay)
        rise = 0.2 if long > 1 else 0.24
        arch = [(-long / 2, 0), (-long / 2, -rise - 0.02)] + [(-(long / 2 - 0.06) * math.cos(a), -rise + (rise - 0.05) * math.sin(a)) for a in np.linspace(0, math.pi, 26)] + [(long / 2, -rise - 0.02), (long / 2, 0)]
        place([slab(arch, 0.07, cream, 0.008)], ((ax + bx) / 2, (ay + by) / 2, high), (0, 0, math.degrees(math.atan2(by - ay, bx - ax))))
    box((1, -1, high + 0.03), (2.0, 2.0, 0.08), cream, 0.014)
    bricks([((0.06 + k * 0.1345, -2.0, high - 0.005), (0.05, 0.05, 0.05)) for k in range(15)] + [((2.0, -0.06 - k * 0.1345, high - 0.005), (0.05, 0.05, 0.05)) for k in range(15)], cream, 0.006)
    # Four slopes of barrel tiles to a lantern on top.
    e, r, zl, zh = 1.15, 0.2, high + 0.05, high + 0.62
    corners = [(1 - e, -1 - e), (1 + e, -1 - e), (1 + e, -1 + e), (1 - e, -1 + e)]
    tops = [(1 - r, -1 - r), (1 + r, -1 - r), (1 + r, -1 + r), (1 - r, -1 + r)]
    for k in range(4):
        a, b, c, d = corners[k], corners[(k + 1) % 4], tops[(k + 1) % 4], tops[k]
        roof_tiles(((*a, zl), (*b, zl), (*c, zh), (*d, zh)), (0xC8683F, 0xB85A38, 0xC8683F, 0xD27A4C)[k], 40 + k, 0.125)
    for k in range(4):
        a, b = Vector((*corners[k], zl + 0.045)), Vector((*tops[k], zh + 0.04))
        for i in range(12):
            p, q = a.lerp(b, i / 12), a.lerp(b, (i + 1.15) / 12)
            limbs([(tuple(p), tuple(q), 0.052, 0.044)], paint(blend(0xC8683F, 0x8A4028, rng.uniform(0, 0.4)), 0.85, kind="tile"), 12)
    box((1, -1, zh + 0.05), (0.46, 0.46, 0.1), cream, 0.012)
    bricks([((1 + x * 0.17, -1 + y * 0.17, zh + 0.2), (0.05, 0.05, 0.24)) for x in (-1, 1) for y in (-1, 1)], cream, 0.006)
    drum((1, -1, zh + 0.19), 0.1, 0.18, paint(0xFFDC98, 0.4, 0, 2.2), sides=20)
    place([turned([(0.3, 0), (0.27, 0.03), (0.15, 0.13), (0.05, 0.19), (0.02, 0.24), (0.03, 0.27), (0.015, 0.31), (0.004, 0.4)], paint(0x4E8E86, 0.45, 0.6), 36)], (1, -1, zh + 0.32))
    # Turned balusters along the back and the west side, and a rail to lean on.
    balusters = []
    for k in range(6):
        balusters += [(0.32 + k * 0.115, -0.2), (1.12 + k * 0.115, -0.2), (0.2, -0.32 - k * 0.115), (0.2, -1.12 - k * 0.115)]
    for x, y in balusters:
        place([turned([(0.028, 0), (0.028, 0.03), (0.016, 0.05), (0.034, 0.13), (0.015, 0.24), (0.026, 0.27), (0.026, 0.3)], cream, 14)], (x, y, low))
    bricks([((1, -0.2, low + 0.32), (1.6, 0.1, 0.05)), ((0.2, -1, low + 0.32), (0.1, 1.6, 0.05))], cream, 0.012)
    # A bench, a coin telescope looking out to sea, lanterns and palms.
    bench((0.98, -0.62, low), 1.05, 0, 0x9A5E3A)
    place([box((0, 0, 0), (0.26, 0.25, 0.07), cloth(0x4E8E9E), 0.03), box((0.42, 0.09, 0.09), (0.24, 0.08, 0.22), cloth(0xF2C14E), 0.034, (14, 0, 9))], (0.72, -0.76, low + 0.385))
    iron_ = paint(0x3E6E6A, 0.4, kind="varnish")
    scope = [turned([(0.12, 0), (0.12, 0.025), (0.05, 0.06), (0.035, 0.1), (0.035, 0.7), (0.05, 0.74)], iron_, 28)]
    scope += place([turned([(0.055, -0.16), (0.06, -0.14), (0.06, 0.02), (0.08, 0.06), (0.085, 0.24), (0.09, 0.25), (0.09, 0.28), (0.075, 0.28), (0.07, 0.24), (0.0, 0.24)], iron_, 30), torus((0, 0, 0.05), 0.08, 0.008, brass(), sides=26), box((0, 0.075, -0.02), (0.07, 0.05, 0.12), brass(), 0.01), torus((0.09, 0, -0.03), 0.045, 0.008, iron(), (0, 90, 0), 20)], (0, 0, 0.8), (84, 0, 52))
    place(scope, (1.64, -1.24, low))
    lantern((1.0, -1.8, high - 0.06), 1.3)
    lantern((1.8, -1.0, high - 0.06), 1.3)
    potted_palm((0.46, -1.6, low), 5, 0.95, 0x3E6E86)
    potted_palm((1.52, -0.46, low), 9, 0.8, 0xC8794E)


# ---------- Tideglass Point: the lighthouse and its glass tide gauge ----------

def tideglass():
    rng = random.Random(41)
    low, mx, my = 9 * U, 1.5, -0.9
    terrace(3, 2, low, 0xA98260, rng)
    # Footing of dressed stone, then the painted tower, tapering, with a band of teal.
    place([turned([(0.8, 0), (0.8, 0.09), (0.76, 0.12), (0.74, 0.2), (0.7, 0.23)], paint(0x9A9088, 0.9, kind="stone"), 56)], (mx, my, low))
    top, foot = 111 * U, low + 0.2
    radius = lambda z: 0.66 - 0.2 * ((z - foot) / (top - foot)) ** 0.8
    for z0, z1, tone in ((foot, 48 * U, 0xF8F2E4), (48 * U, 70 * U, TEAL), (70 * U, 94 * U, 0xF8F2E4), (94 * U, top, TEAL)):
        rows = [[((radius(z) + 0.004 * math.sin(a * 11 + z * 5) + 0.003 * math.sin(z * 31 + a * 3)) * math.cos(a), (radius(z) + 0.004 * math.sin(a * 11 + z * 5)) * math.sin(a), z) for a in np.linspace(0, math.tau, 72, endpoint=False)] for z in np.linspace(z0, z1, 16)]
        place([skin(rows, paint(tone, 0.7, kind="plaster"))], (mx, my, 0))
    for z in (48 * U, 70 * U, 94 * U):
        torus((mx, my, z), radius(z) + 0.006, 0.013, paint(0xE8DCC4, 0.8, kind="stone"), sides=60)
    # Rust runs from the bolts of the gallery, and salt has eaten the paint near the foot.
    for _ in range(16):
        a, long = rng.uniform(-2.2, 0.9), rng.uniform(0.12, 0.42)
        streak = [[((radius(top - 0.05 - v * long) + 0.006) * math.cos(a + u * 0.018 * (1 - v)), (radius(top - 0.05 - v * long) + 0.006) * math.sin(a + u * 0.018 * (1 - v)), top - 0.05 - v * long) for u in (-1, 0, 1)] for v in np.linspace(0, 0.98, 8)]
        place([skin(streak, paint(0x9A6A4A, 0.95, kind="rock"), closed=False)], (mx, my, 0))
    # The door to the south, a round-headed one with a step and a lamp, and windows up the stair.
    door = [box((0, 0, 0.36), (0.34, 0.08, 0.72), wood(0x2F6E78, "post"), 0.01), drum((0, 0, 0.72), 0.17, 0.08, wood(0x2F6E78, "post"), sides=36, turn=(90, 0, 0))]
    door += [tube([(-0.2, -0.03, 0), (-0.2, -0.03, 0.72)] + [(-0.2 * math.cos(a), -0.03, 0.72 + 0.2 * math.sin(a)) for a in np.linspace(0.2, math.pi - 0.2, 11)] + [(0.2, -0.03, 0.72), (0.2, -0.03, 0)], 0.034, paint(0xD8CCB4, 0.88, kind="stone"), smooth=False)]
    door += [box((x, -0.045, 0.36), (0.008, 0.01, 0.7), paint(0x1E4A52, 0.7), 0) for x in (-0.085, 0, 0.085)] + [box((0, -0.05, z), (0.3, 0.012, 0.035), iron(), 0.004) for z in (0.16, 0.6)] + [ball((0.11, -0.07, 0.38), 0.02, brass(), 3), drum((0, -0.055, 0.78), 0.065, 0.02, paint(0xFFD48A, 0.4, 0, 1.8), sides=24, turn=(90, 0, 0)), torus((0, -0.062, 0.78), 0.068, 0.01, brass(), (90, 0, 0), 24)]
    door.append(box((0, -0.16, 0.0), (0.5, 0.26, 0.09), paint(0x9A9088, 0.9, kind="stone"), 0.014))
    place(door, (mx, my - 0.655, low + 0.03), (3, 0, 0))
    for a, z in ((-78, 1.62), (-22, 1.02), (-8, 2.2)):
        r, t = radius(z) + 0.005, math.radians(a)
        pane = [box((0, 0, 0), (0.15, 0.05, 0.25), paint(0xF2E8D2, 0.8, kind="stone"), 0.014), box((0, -0.022, 0.0), (0.105, 0.02, 0.2), paint(0xFFC56E, 0.4, 0, 1.3), 0.002), box((0, -0.034, 0), (0.012, 0.012, 0.2), wood(WHITE), 0), box((0, -0.034, 0), (0.105, 0.012, 0.012), wood(WHITE), 0), box((0, -0.04, -0.135), (0.19, 0.07, 0.03), paint(0xE8DCC4, 0.85, kind="stone"), 0.006)]
        place(pane, (mx + r * math.cos(t), my + r * math.sin(t), z), (0, 0, a + 90))
    # The gallery on its brackets, with a rail all round.
    for a in np.linspace(0, math.tau, 13)[:-1]:
        limbs([((mx + 0.46 * math.cos(a), my + 0.46 * math.sin(a), top - 0.24), (mx + 0.76 * math.cos(a), my + 0.76 * math.sin(a), top + 0.02), 0.026, 0.026)], iron(0x2F6E68), 8)
    place([turned([(0.5, -0.02), (0.82, 0.0), (0.84, 0.03), (0.84, 0.1), (0.8, 0.12), (0.3, 0.12)], paint(0x3E8C86, 0.6, 0.45), 60)], (mx, my, top))
    rail = [((mx + 0.79 * math.cos(a), my + 0.79 * math.sin(a), top + 0.1), (mx + 0.79 * math.cos(a), my + 0.79 * math.sin(a), top + 0.44)) for a in np.linspace(0, math.tau, 25)[:-1]]
    rods(rail, 0.0095, iron(0xE8E0CC), 6)
    for z, r in ((0.44, 0.016), (0.32, 0.008), (0.21, 0.008)):
        torus((mx, my, top + z), 0.79, r, iron(0xE8E0CC), sides=60)
    # The lantern room: a lens of ringed glass, lit, behind ten tall panes.
    base, roof = 119 * U, 149 * U
    place([turned([(0.44, -0.08), (0.46, 0.0), (0.46, 0.1), (0.43, 0.12)], paint(0xF8F2E4, 0.6, kind="varnish"), 50)], (mx, my, base))
    lens = [((0.13 + 0.11 * math.sin(math.pi * v) + 0.014 * (k % 2)), 0.16 + v * 0.52) for k, v in enumerate(np.linspace(0, 1, 25))]
    place([turned(lens, paint(0xFFE7A4, 0.15, 0, 3.4), 44)], (mx, my, base))
    for v in (0.0, 0.33, 0.66, 1.0):
        torus((mx, my, base + 0.16 + v * 0.52), 0.15 + 0.11 * math.sin(math.pi * v), 0.009, brass(), sides=44)
    n = 10
    around = [(0.43 * math.cos(a), 0.43 * math.sin(a)) for a in np.linspace(0, math.tau, n + 1)]
    rods([((mx + x, my + y, base + 0.1), (mx + x, my + y, roof + 0.02)) for x, y in around], 0.016, iron(0xF0E8D4), 8)
    rods([((mx + a[0], my + a[1], z), (mx + b[0], my + b[1], z)) for a, b in zip(around, around[1:]) for z in (base + 0.12, base + 0.44, roof)], 0.012, iron(0xF0E8D4), 6)
    # A copper dome gone green, vented by a ball, with a vane on it.
    place([turned([(0.56, 0), (0.55, 0.05), (0.5, 0.09), (0.44, 0.2), (0.32, 0.36), (0.17, 0.47), (0.07, 0.52), (0.05, 0.56), (0.09, 0.6), (0.09, 0.65), (0.04, 0.69), (0.012, 0.72), (0.008, 0.9)], paint(0x3E8478, 0.5, 0.55), 50)], (mx, my, roof))
    for a in np.linspace(0, math.tau, 11)[:-1]:
        tube([(mx + r * math.cos(a), my + r * math.sin(a), roof + z + 0.004) for r, z in ((0.55, 0.05), (0.5, 0.09), (0.44, 0.2), (0.32, 0.36), (0.17, 0.47))], 0.012, paint(0x2F6E64, 0.5, 0.55))
    place([slab([(-0.16, 0.0), (0.1, -0.012), (0.17, 0.0), (0.1, 0.012)], 0.008, brass(), 0.001), slab([(-0.16, 0.0), (-0.21, 0.05), (-0.12, 0.012), (-0.21, -0.05)], 0.008, brass(), 0.001)], (mx, my, roof + 0.86), (0, 0, 35))
    # The tide glass: a tall tube of sea water in a brass cage, marked off in rings.
    gx, gy = 2.55, -1.62
    gauge = [box((0, 0, 0.09), (0.3, 0.3, 0.18), paint(0x9A9088, 0.9, kind="stone"), 0.02), drum((0, 0, 0.2), 0.12, 0.05, brass(), sides=30)]
    gauge += [drum((0, 0, 0.52), 0.075, 0.6, paint(0x3FA7A5, 0.06, kind="varnish"), sides=30), drum((0, 0, 0.98), 0.075, 0.34, glass(0xE6F6F4, 0.02), sides=30), drum((0, 0, 1.17), 0.1, 0.05, brass(), sides=30), ball((0, 0, 1.23), 0.05, brass(), 3), drum((0, 0, 0.83), 0.055, 0.03, paint(0xE8503C, 0.4), sides=24)]
    gauge += [torus((0, 0, 0.3 + k * 0.12), 0.078, 0.006 if k % 3 else 0.011, brass(), sides=28) for k in range(8)]
    gauge += [tube([(0.115 * math.cos(a), 0.115 * math.sin(a), 0.2), (0.115 * math.cos(a), 0.115 * math.sin(a), 1.17)], 0.009, brass()) for a in np.linspace(0, math.tau, 5)[:-1]]
    place(gauge, (gx, gy, low), (0, 0, 20), 1.05)
    # What a keeper needs: barrels, a stack of lobster pots, rope, a pair of old floats and a dinghy's oars.
    barrel((0.32, -0.34, low))
    barrel((0.68, -0.22, low))
    for k, (x, y, z, turn) in enumerate(((0.38, -1.34, 0, 8), (0.42, -1.3, 0.24, -12), (0.4, -0.86, 0, 30))):
        pot = [box((0, 0, 0.012), (0.46, 0.3, 0.024), wood(0x8A6A4A), 0.005)]
        hoops = [[(x_, 0.14 * math.cos(a), 0.02 + 0.2 * math.sin(a)) for a in np.linspace(0, math.pi, 13)] for x_ in (-0.21, 0.0, 0.21)]
        pot += [tube(h, 0.01, wood(0x8A6A4A)) for h in hoops]
        pot.append(rods([((-0.22, 0.14 * math.cos(a), 0.02 + 0.2 * math.sin(a)), (0.22, 0.14 * math.cos(a), 0.02 + 0.2 * math.sin(a))) for a in np.linspace(0.12, math.pi - 0.12, 9)], 0.007, wood(0xA08058)))
        pot.append(rods([((x_, 0.139 * math.cos(a), 0.02 + 0.198 * math.sin(a)), (x_ + 0.06, 0.139 * math.cos(a + 0.35), 0.02 + 0.198 * math.sin(a + 0.35))) for x_ in np.linspace(-0.2, 0.14, 7) for a in np.linspace(0.1, 2.6, 8)], 0.003, paint(0x3E6A66, 0.9), 4))
        place(pot, (x, y, low + z), (0, 0, turn))
    for k in range(5):
        torus((0.86, -1.68, low + 0.02 + k * 0.028), 0.14 - 0.006 * k, 0.017, paint(0xCDB890, 0.95, kind="cloth"), sides=36)
    for x, y, tone in ((2.72, -0.5, 0xE8503C), (2.58, -0.3, 0xF2C14E)):
        float_ = [turned([(0.02, 0), (0.09, 0.05), (0.1, 0.14), (0.07, 0.24), (0.02, 0.27)], paint(tone, 0.4, kind="varnish"), 26), turned([(0.0985, 0.1), (0.1005, 0.15)], paint(WHITE, 0.4, kind="varnish"), 26), limbs([((0, 0, 0.26), (0, 0, 0.44), 0.012, 0.01)], wood(0xB98A58, "post"), 8)]
        place(float_, (x, y, low), (0, 0, 0), 1.15)
    for x, turn in ((2.83, 3), (2.92, -2)):
        oar = [limbs([((0, 0, 0), (0, 0, 1.15), 0.016, 0.018)], wood(0xC8A070, "post"), 10), slab([(-0.05, 0.0), (0.05, 0.0), (0.055, 0.26), (0.0, 0.32), (-0.055, 0.26)], 0.014, wood(0xC8A070, "post"), 0.004)]
        place(oar, (x, -0.66, low + 0.025), (89, 0, turn))
    ring_ = [torus((0, 0, 0), 0.13, 0.036, paint(WHITE, 0.6), (90, 0, 0), 36)] + [torus((0.13 * math.cos(a), 0, 0.13 * math.sin(a)), 0.038, 0.012, paint(0xE8503C, 0.6), (0, 90 - math.degrees(a) + 90, 0), 14) for a in (0.8, 2.36, 3.93, 5.5)]
    place(ring_, (mx + 0.44, my - 0.53, low + 0.62), (0, 0, 40))


# ---------- Torches, without their flames ----------

def torch_cane():
    """Bamboo split at the head into a cup, with a brass oil pot in it."""
    top = 58 * U
    bamboo([((0, 0, -0.03), (0.0, 0, top - 0.16))], 0xC4A058, 0.032)
    limbs([((0.03 * math.cos(a), 0.03 * math.sin(a), top - 0.2), (0.088 * math.cos(a), 0.088 * math.sin(a), top + 0.03), 0.008, 0.006) for a in np.linspace(0, math.tau, 13)[:-1]], paint(0xC4A058, 0.5, kind="post"), 6)
    for z, r in ((top - 0.13, 0.05), (top - 0.07, 0.066), (top - 0.01, 0.082)):
        torus((0, 0, z), r, 0.007, paint(0x9A7440, 0.9, kind="cloth"), sides=22)
    drum((0, 0, top - 0.05), 0.056, 0.1, brass(), 0.066, 22)
    lashing((0, 0, top - 0.2), 0.036)
    shell(0, (0.13, -0.09, 0), 0.8)


def torch_drift():
    """A crooked driftwood pole wound with rope, a clay bowl set in its fork."""
    top = 58 * U
    grey = paint(0xA89888, 0.9, kind="post")
    limbs([((0.03, 0.01, -0.03), (-0.035, 0.01, 0.5), 0.05, 0.043), ((-0.035, 0.01, 0.48), (0.02, -0.01, 1.0), 0.044, 0.036), ((0.02, -0.01, 0.98), (0.0, 0.0, top - 0.14), 0.036, 0.036), ((0.0, 0.0, top - 0.17), (0.09, 0.03, top - 0.02), 0.024, 0.014), ((0.0, 0.0, top - 0.17), (-0.09, 0.02, top - 0.0), 0.024, 0.014), ((0, 0, top - 0.17), (0.01, -0.09, top - 0.04), 0.02, 0.013), ((-0.02, 0.01, 0.62), (-0.14, -0.02, 0.76), 0.018, 0.007)], grey, 12)
    for k in range(9):
        torus((0.004 - 0.002 * k, 0, 0.8 + k * 0.021), 0.041, 0.011, paint(0xC8AE80, 0.95, kind="cloth"), (4, 0, 0), 20)
    place([turned([(0.03, -0.06), (0.09, -0.02), (0.11, 0.04), (0.1, 0.045), (0.075, 0.0), (0.0, -0.01)], paint(0xB0603A, 0.8, kind="tile"), 32)], (0, 0, top - 0.03))
    for a, d, r in ((0.4, 0.13, 0.07), (1.9, 0.12, 0.055), (3.2, 0.14, 0.065), (4.4, 0.12, 0.05), (5.4, 0.14, 0.06)):
        stone((d * math.cos(a), d * math.sin(a), 0.01), r, 0x9A8E86, a, (1, 1, 0.75), 4)


def torch_iron():
    """A wrought basket on a twisted iron stem with three feet."""
    top = 58 * U
    black = paint(0x34323A, 0.55, 0.7)
    twist = [[((0.018 + 0.006 * (i % 2)) * math.cos(i * math.pi / 4 + z * 13), (0.018 + 0.006 * (i % 2)) * math.sin(i * math.pi / 4 + z * 13), z) for i in range(8)] for z in np.linspace(0.18, top - 0.16, 90)]
    skin(twist, black)
    for a in (0.5, 2.6, 4.7):
        tube([(0, 0, 0.3), (0.05 * math.cos(a), 0.05 * math.sin(a), 0.2), (0.15 * math.cos(a), 0.15 * math.sin(a), 0.09), (0.2 * math.cos(a), 0.2 * math.sin(a), 0.0)], 0.013, black)
    for z in (0.3, 0.75, 1.1):
        ball((0, 0, z), 0.034, black, 3)
    for a in np.linspace(0, math.tau, 9)[:-1]:
        tube([(0.02 * math.cos(a), 0.02 * math.sin(a), top - 0.18), (0.085 * math.cos(a), 0.085 * math.sin(a), top - 0.13), (0.095 * math.cos(a), 0.095 * math.sin(a), top + 0.0), (0.125 * math.cos(a), 0.125 * math.sin(a), top + 0.05)], 0.0085, black)
    for z, r in ((top - 0.12, 0.09), (top - 0.03, 0.093)):
        torus((0, 0, z), r, 0.009, black, sides=28)
    rng = random.Random(3)
    for _ in range(14):
        ball((rng.gauss(0, 0.034), rng.gauss(0, 0.034), top - 0.08 + rng.uniform(-0.03, 0.05)), rng.uniform(0.02, 0.034), paint(rng.choice((0x2A2422, 0xFF7A2A, 0x3A2A24)), 0.8, 0, 0) if rng.random() < 0.7 else paint(0xFF7A2A, 0.6, 0, 3.0), 2)


def torch_copper():
    """A painted oar set in a ring of stones, a copper bowl riveted to its blade end."""
    top = 58 * U
    limbs([((0, 0, -0.03), (0, 0, top - 0.1), 0.03, 0.026)], wood(0xB98A58, "post"), 14)
    for z0, z1, tone in ((0.42, 0.58, 0x3E8C86), (0.58, 0.66, WHITE), (0.66, 0.74, 0xE8705C)):
        drum((0, 0, (z0 + z1) / 2), 0.0315, z1 - z0, paint(tone, 0.7, kind="post"), sides=18)
    copper = paint(0xB8683E, 0.35, 0.85)
    place([turned([(0.03, -0.1), (0.035, -0.07), (0.1, -0.02), (0.125, 0.045), (0.115, 0.05), (0.08, 0.0), (0.0, -0.01)], copper, 36), torus((0, 0, 0.046), 0.12, 0.009, copper, sides=36)], (0, 0, top - 0.03))
    for s in (-1, 1):
        torus((s * 0.135, 0, top - 0.02), 0.028, 0.006, copper, (90, 0, 0), 16)
    place([turned([(0.09, 0), (0.1, 0.02), (0.085, 0.14), (0.05, 0.16), (0.0, 0.16)], paint(0xC8B69A, 0.9, kind="stone"), 26)], (0, 0, -0.01))
    grass([(0.12 * math.cos(a), 0.12 * math.sin(a), 0) for a in np.linspace(0.3, 6, 7)], 0.12, 0xA8A860, 4, 7)


# ---------- Rocks ----------

def barnacles(rng, at, count, spread):
    white = paint(0xD8D0C4, 0.9, kind="stone")
    for _ in range(count):
        p = Vector(at) + Vector((rng.gauss(0, spread), rng.gauss(0, spread), rng.gauss(0, spread * 0.4)))
        ball(tuple(p), rng.uniform(0.008, 0.016), white, 1, (1, 1, 0.7))


def rock_pool():
    """A hollowed boulder holding a pool, with a starfish and weed at its foot."""
    rng = random.Random(5)
    rows = []
    for r, z in ((0.44, -0.06), (0.46, 0.05), (0.42, 0.2), (0.33, 0.3), (0.25, 0.31), (0.2, 0.24), (0.1, 0.19), (0.0, 0.18)):
        rows.append([(r * math.cos(a) * (1.08 + 0.1 * math.sin(2 * a + 1) + 0.05 * math.sin(5 * a)), r * math.sin(a) * (0.86 + 0.08 * math.sin(3 * a)), z * (1 + 0.24 * math.sin(a + 2.4) + 0.08 * math.sin(4 * a))) for a in np.linspace(0, math.tau, 90, endpoint=False)])
    fine = []
    for one, two in zip(rows, rows[1:]):
        for t in np.linspace(0, 1, 7)[:-1]:
            fine.append([tuple(Vector(p).lerp(Vector(q), t)) for p, q in zip(one, two)])
    fine.append(rows[-1])
    rough_up(skin(fine, paint(0x94867E, 0.92, kind="rock")), 0.07, 3.0, 2.0)
    drum((0.0, 0.0, 0.265), 0.25, 0.01, paint(0x2E7A80, 0.04, kind="varnish"), sides=36)
    stone((0.4, -0.27, 0.02), 0.14, 0x7E726C, 5, (1.1, 0.9, 0.7), 5)
    stone((-0.4, -0.2, 0.01), 0.1, 0xA59A90, 8, (1.2, 0.9, 0.6), 4)
    leaves([((rng.gauss(0.2, 0.1), rng.gauss(-0.34, 0.03), rng.uniform(0.0, 0.1)), (0, -1, -0.3)) for _ in range(160)], 0.03, 0x5E7034, 4, 2.6)
    barnacles(rng, (-0.18, -0.36, 0.09), 34, 0.06)
    starfish((0.12, 0.09, 0.285), 0.07, 0xE0703C)


def rock_stack():
    """Slabs the sea has tumbled on one another, with a cairn somebody has balanced on top."""
    z = 0.0
    for k, (r, sq, tone, x, y) in enumerate(((0.42, (1.2, 0.95, 0.42), 0x86796F, 0, 0), (0.33, (1.15, 0.9, 0.42), 0x9C8E82, 0.05, 0.03), (0.2, (1.1, 1, 0.5), 0x776C68, 0.0, 0.05))):
        stone((x, y, z + r * sq[2] * 0.6), r, tone, 11 + k, sq, 5)
        z += r * sq[2] * 1.25
    for k, r in enumerate((0.075, 0.055, 0.036)):
        ball((0.0 + 0.008 * k, 0.05, z + 0.025), r, paint((0xC8BCAC, 0x8A8280, 0xE0D4C0)[k], 0.85, kind="stone"), 3, (1.15, 1, 0.55))
        z += r * 0.95
    stone((-0.42, -0.18, 0.02), 0.13, 0x8E8278, 17, (1.2, 0.8, 0.6), 4)
    grass([(0.35 + 0.05 * k, -0.2 + 0.04 * k, 0) for k in range(4)], 0.2, 0xB0AC62, 6, 12)


def rock_split():
    """Two halves of one great cracked boulder, dark with weed below the tide line."""
    rng = random.Random(9)
    stone((-0.2, 0.04, 0.12), 0.31, 0xA8988C, 21, (0.85, 1.0, 1.05), 5)
    stone((0.23, -0.02, 0.08), 0.29, 0x998A80, 24, (0.8, 1.05, 0.85), 5)
    stone((0.05, -0.36, 0.0), 0.12, 0x857A74, 27, (1.3, 0.8, 0.6), 4)
    leaves([((rng.gauss(0.02, 0.16), rng.gauss(-0.27, 0.05), rng.uniform(0.0, 0.09)), (rng.gauss(0, 0.4), -1, -0.2)) for _ in range(240)], 0.032, 0x4E6430, 7, 2.7)
    barnacles(rng, (-0.24, -0.27, 0.14), 40, 0.06)
    for _ in range(26):
        ball((0.02 + rng.gauss(0, 0.012), rng.uniform(-0.24, 0.05), 0.1 + rng.uniform(0, 0.12)), 0.018, paint(0x262C40, 0.25, kind="varnish"), 2, (0.7, 1.3, 0.8))


# ---------- Umbrellas and what people have brought ----------

def dome(radius, rise, colors, gores, drop=0.05, cut="scallop", curve=1.9, trim=None):
    """An open umbrella's cloth, its rim at the origin's height, with its ribs."""
    parts = []
    for g in range(gores):
        a = np.linspace(g, g + 1, 9) / gores * math.tau
        sag = np.sin(np.linspace(0, math.pi, 9))
        rows = [[(radius * s * (1 - 0.06 * k * s) * math.cos(t), radius * s * (1 - 0.06 * k * s) * math.sin(t), rise * (1 - s ** curve) - 0.012 * k * s) for t, k in zip(a, sag)] for s in np.linspace(0.015, 1, 15)]
        made = cloth(colors[g % len(colors)])
        parts.append(skin(rows, made, closed=False))
        parts.append(flap(rows[-1][0], rows[-1][-1], drop, trim or made, cut, columns=9))
        parts.append(tube([(radius * s * math.cos(a[0]), radius * s * math.sin(a[0]), rise * (1 - s ** curve) - 0.012) for s in np.linspace(0.05, 0.99, 7)], 0.005, wood(0xC8A070)))
    parts.append(turned([(0.03, rise - 0.005), (0.026, rise + 0.02), (0.012, rise + 0.035), (0.014, rise + 0.055), (0.001, rise + 0.07)], wood(0xC8A070), 16))
    return parts


def rug(x0, x1, y0, y1, colors, bands, fringe=True):
    """A cloth laid on the sand, rucked a little, in bands."""
    n = len(bands)
    for k, c in enumerate(bands):
        a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
        rows = [[(x, y + 0.01 * math.sin(x * 17), 0.014 + 0.008 * math.sin(x * 15 + y * 9) + 0.004 * math.sin(y * 31)) for x in np.linspace(a, b, 8)] for y in np.linspace(y0, y1, 18)]
        skin(rows, cloth(colors[c]), closed=False)
    if fringe:
        rods([((x, y, 0.012), (x + s * 0.035, y + 0.004 * math.sin(y * 90), 0.004)) for x, s in ((x0, -1), (x1, 1)) for y in np.linspace(y0, y1, 22)], 0.003, cloth(colors[0]), 4)


def shade_market():
    """A square canvas umbrella on a stone foot, over a picnic."""
    drum((0.02, 0.12, 0.03), 0.17, 0.07, paint(0xC8BCA8, 0.9, kind="stone"), sides=36, bevel=0.012)
    limbs([((0.02, 0.12, 0), (0.02, 0.12, 1.84), 0.024, 0.02)], wood(0x8E5E3C, "post"), 14)
    sage, half = (0x6F9A72, 0xF4ECD8), 0.72
    peak, rim = Vector((0.02, 0.12, 1.84)), [Vector((0.02 + half * x, 0.12 + half * y, 1.5)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for k in range(4):
        a, b = rim[k], rim[(k + 1) % 4]
        for i in range(6):
            p, q = a.lerp(b, i / 6), a.lerp(b, (i + 1) / 6)
            rows = [[tuple(peak.lerp(p.lerp(q, u), s) - Vector((0, 0, 0.05 * math.sin(math.pi * s) + 0.03 * s * math.sin(math.pi * (i + u) / 6)))) for u in np.linspace(0, 1, 5)] for s in np.linspace(0.12, 1, 12)]
            skin(rows, cloth(sage[(i + k) % 2]), closed=False)
            flap(rows[-1][0], rows[-1][-1], 0.075, cloth(sage[(i + k) % 2]), "straight", columns=5)
    for k in range(4):
        a, b = rim[k], rim[(k + 1) % 4]
        rows = [[tuple(peak.lerp(a.lerp(b, u), s) + Vector((0, 0, 0.055 - 0.05 * s))) for u in np.linspace(0, 1, 6)] for s in (0.02, 0.1, 0.2)]
        skin(rows, cloth(sage[0]), closed=False)
    ball(tuple(peak + Vector((0, 0, 0.07))), 0.026, wood(0x8E5E3C), 3)
    # Gingham, a hamper, a melon cut open and two plates.
    checks = [[], [], []]
    for r in range(9):
        for c in range(11):
            checks[(r % 2) + (c % 2)].append(((-0.38 + c * 0.075, -0.5 + r * 0.062, 0.012 + 0.005 * math.sin(c * 1.1 + r)), (0.076, 0.063, 0.006)))
    for entries, tone in zip(checks, (0xF8F2E6, 0xE88A80, 0xC83A3A)):
        bricks(entries, cloth(tone), 0)
    wicker = paint(0xB88A50, 0.9, kind="cloth")
    box((0.26, -0.12, 0.11), (0.27, 0.19, 0.17), wicker, 0.02)
    for z in (0.05, 0.09, 0.13, 0.17):
        tube([(0.26 + x * 0.14, -0.12 + y * 0.1, z) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.009, wicker, closed=True, smooth=False)
    tube([(0.14, -0.12, 0.19), (0.16, -0.12, 0.32), (0.36, -0.12, 0.32), (0.38, -0.12, 0.19)], 0.011, wicker)
    melon = [turned([(0.001, -0.1), (0.06, -0.08), (0.1, 0.0)], paint(0x3E7A3E, 0.3, kind="wax"), 28), drum((0, 0, 0), 0.098, 0.004, paint(0xF4F0D8, 0.5), sides=28), drum((0, 0, 0.002), 0.088, 0.006, paint(0xE84A48, 0.4, kind="wax"), sides=28)]
    melon += [ball((0.055 * math.cos(a), 0.055 * math.sin(a), 0.006), 0.006, paint(0x2A1E1E, 0.4), 1) for a in np.linspace(0, math.tau, 9)[:-1]]
    place(melon, (-0.14, -0.2, 0.1), (28, -14, 0))
    for x, y in ((-0.26, -0.38), (0.08, -0.4)):
        place([turned([(0.03, 0), (0.06, 0.008), (0.066, 0.012), (0.04, 0.006), (0, 0.006)], paint(0xF6EFE0, 0.2, kind="varnish"), 24)], (x, y, 0.018))
    place([slab([(-0.05, 0), (0.05, 0), (0.0, 0.085)], 0.02, paint(0xE84A48, 0.4, kind="wax"), 0.003)], (0.08, -0.4, 0.035), (90, 0, 30))
    bottle((-0.02, -0.12, 0.016), 0x3E7A5A, 1.1)


def shade_palapa():
    """A round thatched shade on a rough trunk, with a low table and two stools."""
    limbs([((0, 0.02, -0.02), (0.015, 0.0, 0.9), 0.05, 0.044), ((0.015, 0, 0.88), (0, 0, 1.72), 0.044, 0.036)], paint(0x8E7050, 0.9, kind="post"), 12)
    low, high, r = 1.42, 1.92, 0.8
    pick = np.random.default_rng(6)
    skin([[(r * 0.96 * s * math.cos(a), r * 0.96 * s * math.sin(a), high - (high - low) * s ** 0.9) for a in np.linspace(0, math.tau, 40, endpoint=False)] for s in (0.02, 0.5, 1)], paint(0x6A5228, 0.95))
    heaps = [([], []) for _ in range(3)]
    for _ in range(5200):
        s, a = math.sqrt(pick.uniform(0.0, 1.0)), pick.uniform(0, math.tau)
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        s1 = s + pick.uniform(0.16, 0.34)
        top = out * r * s + Vector((0, 0, high - (high - low) * s ** 0.9 + 0.015 + 0.03 * pick.uniform()))
        foot = out * r * s1 + side * pick.normal(0, 0.02) + Vector((0, 0, high - (high - low) * s1 ** 0.95 + 0.01 - 0.1 * max(0, s1 - 1)))
        verts, faces = heaps[pick.integers(3)]
        k = len(verts)
        verts += [top - side * 0.008, top + side * 0.008, foot + side * 0.003, foot - side * 0.003]
        faces.append((k, k + 1, k + 2, k + 3))
    for tone, (verts, faces) in zip((0xBFA05C, 0xA08444, 0xD2B878), heaps):
        solid(verts, faces, paint(tone, 0.85, kind="leaf"))
    place([turned([(0.09, -0.06), (0.07, 0.04), (0.03, 0.1), (0.001, 0.14)], paint(0x8A6E3A, 0.9, kind="cloth"), 24)], (0, 0, high))
    torus((0, 0, high - 0.04), 0.09, 0.012, paint(0x6A4C28, 0.9), sides=24)
    limbs([((0.03 * math.cos(a), 0.03 * math.sin(a), 1.3), (0.68 * math.cos(a), 0.68 * math.sin(a), low + 0.02), 0.013, 0.009) for a in np.linspace(0.3, 6.6, 9)[:-1]], paint(0x8E7050, 0.9, kind="post"), 6)
    drum((0.02, -0.3, 0.33), 0.24, 0.035, wood(0xB07E52), sides=36, bevel=0.008)
    limbs([((0.02 + 0.06 * math.cos(a), -0.3 + 0.06 * math.sin(a), 0.32), (0.02 + 0.16 * math.cos(a), -0.3 + 0.16 * math.sin(a), 0.0), 0.016, 0.014) for a in (0.4, 2.5, 4.6)], wood(0x8A5E3A, "post"), 8)
    coconut((-0.05, -0.33, 0.45), 0x9AB050, 0.08, True, (0, 0, 30), 0xE8705C)
    coconut((0.12, -0.25, 0.45), 0x86A84A, 0.076, True, (0, 0, 120), 0x3FA7B5)
    for x, y, tone in ((-0.4, -0.4, 0xE8705C), (0.42, -0.3, 0xF2C14E)):
        drum((x, y, 0.2), 0.105, 0.03, wood(0x9A6B42), sides=26, bevel=0.007)
        turned_ = turned([(0.09, 0), (0.108, 0.02), (0.1, 0.045), (0.0, 0.052)], cloth(tone), 26)
        place([turned_], (x, y, 0.214))
        limbs([((x + 0.05 * math.cos(a), y + 0.05 * math.sin(a), 0.2), (x + 0.09 * math.cos(a), y + 0.09 * math.sin(a), 0.0), 0.012, 0.011) for a in (0, 2.1, 4.2)], wood(0x8A5E3A, "post"), 8)


def shade_tent():
    """A striped beach tent open to the south, with a sandcastle and a bucket before it."""
    stripes = (0xE8A23C, 0xF6F0E2)
    ridge0, ridge1, foot = Vector((-0.5, 0.12, 1.18)), Vector((0.5, 0.12, 1.12)), 0.62
    n = 10
    for side, reach in ((1, 0.42), (-1, 0.14)):
        for k in range(n):
            a, b = k / n, (k + 1) / n
            rows = []
            for v in np.linspace(0, 1, 12):
                row = []
                for u in np.linspace(a, b, 6):
                    top = ridge0.lerp(ridge1, u) + Vector((0, 0, -0.05 * math.sin(math.pi * u)))
                    base = Vector((-0.6 + 1.2 * u, 0.12 + side * reach, 0.0)) if side > 0 else Vector((-0.56 + 1.12 * u, 0.12 - foot, 0.9))
                    p = top.lerp(base, v)
                    row.append((p.x, p.y, p.z - 0.05 * math.sin(math.pi * v)))
                rows.append(row)
            skin(rows, cloth(stripes[k % 2]), closed=False)
            if side < 0:
                flap(rows[-1][0], rows[-1][-1], 0.09, cloth(stripes[k % 2]), "scallop", (0, -0.02, 0), columns=6)
    for x, end, tone in ((-0.55, ridge0, 0), (0.55, ridge1, 0)):
        wall = [[tuple(Vector((x, 0.54 - 0.9 * u, 0.0)).lerp(end + Vector((0, -0.62 * u, -0.28 * u)), v)) for u in np.linspace(0, 1, 10)] for v in np.linspace(0, 1, 8)]
        skin(wall, cloth(stripes[tone]), closed=False)
    limbs([((x, -0.5, -0.02), (x * 1.0, -0.5, 0.92), 0.014, 0.012) for x in (-0.56, 0.56)] + [((-0.5, 0.12, 0), (-0.5, 0.12, 1.2), 0.014, 0.012), ((0.5, 0.12, 0), (0.5, 0.12, 1.14), 0.014, 0.012)], wood(0xC8A070, "post"), 10)
    rods([((x, -0.5, 0.9), (x * 1.25, -0.72, 0.0)) for x in (-0.56, 0.56)], 0.004, cloth(WHITE))
    rug(-0.42, 0.42, -0.36, 0.3, (0x3E8C86, 0xF4ECD8), (0, 1, 0, 0, 1, 0))
    place([box((0, 0, 0.05), (0.3, 0.2, 0.09), cloth(0xF4ECD8), 0.04)], (-0.2, 0.12, 0.02), (0, 0, 12))
    hat((0.24, 0.02, 0.02), "sun", 0xE8CD8C, 0x3E8C86, (0, 0, 20), 0.75)
    sandcastle((0.34, -0.62, 0), 0.9)
    bucket((0.02, -0.66, 0), 0x3FA7B5, 1.0)


def shade_navy():
    """A navy striped umbrella leaning from the sun, over a folding chair and an ice box."""
    limbs([((-0.1, 0.12, -0.02), (0.02, 0.06, 1.55), 0.017, 0.015)], paint(0xE8E4DA, 0.4), 12)
    place(dome(0.76, 0.36, (0x2A3F74, 0xF6F2E8, 0xF6F2E8, 0x2A3F74), 16, 0.06, "straight", 2.1), (0.0, 0.07, 1.45), (9, -7, 11))
    tubes, sling = paint(0xD8DADC, 0.3, 0.85), cloth(0x2A3F74)
    chair = [tube([(x, -0.3, 0.02), (x, 0.24, 0.04), (x, 0.0, 0.2), (x, -0.2, 0.22), (x, 0.02, 0.18), (x, 0.24, 0.66)], 0.011, tubes, smooth=False) for x in (-0.2, 0.2)]
    chair.append(skin([[(x, y, z - 0.03 * math.sin(math.pi * (x + 0.2) / 0.4)) for x in np.linspace(-0.2, 0.2, 9)] for y, z in ((-0.22, 0.23), (-0.1, 0.19), (0.02, 0.18), (0.1, 0.32), (0.18, 0.5), (0.24, 0.65))], sling, closed=False))
    chair += [box((s * 0.225, -0.06, 0.34), (0.04, 0.3, 0.02), wood(0xC8A070), 0.007) for s in (-1, 1)] + [rods([((s * 0.2, -0.16, 0.22), (s * 0.225, -0.18, 0.33)), ((s * 0.2, 0.08, 0.28), (s * 0.225, 0.06, 0.33))], 0.009, tubes) for s in (-1, 1)]
    chair.append(skin([[(-0.13 + 0.26 * u, 0.2 + 0.05 * v if v < 0.4 else 0.27, 0.62 + 0.05 * math.sin(v * math.pi) - 0.34 * max(0, v - 0.4)) for u in np.linspace(0, 1, 10)] for v in np.linspace(0, 1, 12)], cloth(0xE8705C), closed=False))
    place(chair, (-0.12, -0.3, 0), (0, 0, 24), 1.05)
    ice = [box((0, 0, 0.12), (0.34, 0.22, 0.23), paint(0xD84A3C, 0.35, kind="varnish"), 0.026), box((0, 0, 0.25), (0.35, 0.23, 0.05), paint(0xF4F0E6, 0.35, kind="varnish"), 0.018), tube([(-0.17, -0.02, 0.2), (-0.17, -0.1, 0.32), (0.17, -0.1, 0.32), (0.17, -0.02, 0.2)], 0.009, paint(0xF4F0E6, 0.4))]
    place(ice, (0.36, -0.34, 0), (0, 0, -16))
    for k, (x, tone) in enumerate(((0.3, 0x3E7A5A), (0.42, 0xC87A2A))):
        bottle((x, -0.35, 0.275), tone, 0.8)
    place(surfboard(1.12, 0.26, 0xF4F0E6, 0x2A3F74, 3), (-0.52, 0.3, -0.12), (6, 9, 30))


def shade_fringe():
    """A rose umbrella with a deep cotton fringe, over rugs, cushions and a small guitar."""
    limbs([((0.05, 0.12, -0.02), (0.05, 0.12, 1.7), 0.02, 0.017)], wood(0xD8B888, "post"), 14)
    place(dome(0.74, 0.32, (0xE89AA8, 0xEFB4B8), 10, 0.03, "straight", 1.7, cloth(WHITE)), (0.05, 0.12, 1.5))
    fringe = [((0.05 + 0.735 * math.cos(a), 0.12 + 0.735 * math.sin(a), 1.485), (0.05 + 0.75 * math.cos(a + 0.008 * math.sin(a * 50)), 0.12 + 0.75 * math.sin(a), 1.37 + 0.012 * math.sin(a * 37))) for a in np.linspace(0, math.tau, 210, endpoint=False)]
    rods(fringe, 0.0055, cloth(WHITE), 4)
    rug(-0.46, 0.46, -0.48, 0.06, (0xF2E6D0, 0xC8604A, 0xE0A040, 0x3E6E86), (0, 1, 0, 2, 0, 3, 0, 2, 0, 1, 0))
    for x, y, tone, turn in ((-0.3, -0.08, 0xC8604A, 12), (-0.12, -0.02, 0xF2E6D0, -10), (0.36, -0.06, 0x3E6E86, 24)):
        place([box((0, 0, 0.075), (0.21, 0.2, 0.12), cloth(tone), 0.055)], (x, y, 0.01), (14, 0, turn))
    body = [slab([((0.085 + 0.022 * math.cos(2 * a) - 0.012 * math.sin(a)) * math.cos(a), 0.12 * math.sin(a)) for a in np.linspace(0, math.tau, 40, endpoint=False)], 0.055, paint(0xC8803E, 0.25, kind="varnish"), 0.008), drum((0, -0.029, 0.02), 0.03, 0.003, paint(0x2A1E1A, 0.6), sides=22, turn=(90, 0, 0)), box((0, -0.026, 0.22), (0.03, 0.016, 0.25), wood(0x5A3A24, "post"), 0.003), box((0, -0.02, 0.37), (0.042, 0.014, 0.07), wood(0x5A3A24, "post"), 0.004), box((0, -0.033, -0.055), (0.06, 0.008, 0.012), wood(0x3A2618), 0.001)]
    body.append(rods([((x, -0.036, -0.055), (x * 0.6, -0.037, 0.36)) for x in (-0.012, -0.004, 0.004, 0.012)], 0.0012, paint(0xF4F0E6, 0.4), 4))
    place(body, (0.17, -0.22, 0.05), (-72, 0, 38), 1.05)
    drum((-0.2, -0.32, 0.03), 0.09, 0.03, wood(0xB07E52), sides=28, bevel=0.006)
    cup((-0.22, -0.34, 0.046), 0xF6EFE0, 0.9, 0x8A4A2A)
    cup((-0.15, -0.29, 0.046), 0xE89AA8, 0.9, 0x8A4A2A)
    lantern((0.42, -0.4, 0.29), 1.15)


# ---------- Palms of the beach ----------

def palm_tall():
    coconut_palm(27, 3.05, 0.55, 2.3)


def palm_low():
    coconut_palm(33, 1.62, 0.42, 5.4)
    coconut((0.3, -0.16, 0.06), 0x8A5E36, 0.07, False, (80, 0, 30))


def palm_pair():
    coconut_palm(41, 2.65, 0.75, 1.2)
    place(coconut_palm(52, 1.95, 0.62, 0.0), (-0.1, -0.06, 0), (0, 0, 215), 0.94)


# ---------- Small finds and leavings ----------

def shell(kind, at=(0, 0, 0), size=1.0, turn=0.0):
    """A scallop, a whelk or a sand dollar."""
    if kind == 0:
        rows = [[(0.07 * s * math.sin(a) * (1 + 0.05 * math.cos(a * 14)), -0.075 * s * math.cos(a) * (1 + 0.05 * math.cos(a * 14)) + 0.03, 0.028 * math.sin(math.pi * min(1, s * 0.94)) + 0.004 * math.cos(a * 14) * s + 0.004) for a in np.linspace(-1.35, 1.35, 60)] for s in np.linspace(0.05, 1, 10)]
        parts = [skin(rows, paint(0xF0B8A0, 0.5, kind="varnish"), closed=False), box((0, 0.03, 0.008), (0.05, 0.02, 0.012), paint(0xF0C8B0, 0.5), 0.004)]
    elif kind == 1:
        parts = [turned([(0.001, 0.13), (0.01, 0.11), (0.014, 0.1), (0.02, 0.09), (0.025, 0.078), (0.034, 0.062), (0.038, 0.045), (0.03, 0.01), (0.016, -0.03), (0.006, -0.06)], paint(0xE8CFA8, 0.4, kind="varnish"), 26)]
        parts += [torus((0, 0, z), r, 0.004, paint(0xB87A4C, 0.5), (8, 0, 0), 20) for z, r in ((0.098, 0.017), (0.082, 0.025), (0.06, 0.036), (0.035, 0.036))]
        parts = place(parts, (0, 0, 0.034), (82, 0, 20))
    else:
        parts = [turned([(0.05, 0), (0.052, 0.006), (0.03, 0.014), (0.001, 0.017)], paint(0xF0E6D4, 0.8, kind="stone"), 30)]
        parts += [ball((0.024 * math.cos(a), 0.024 * math.sin(a), 0.0145), 0.008, paint(0xC8B49A, 0.9), 2, (1, 0.45, 0.2)) for a in np.linspace(0, math.tau, 6)[:-1]]
    return place(parts, at, (0, 0, turn), size)


def starfish(at, size, color, turn=0.0):
    rows = []
    for t in np.linspace(0.03, 1, 9):
        rows.append([(size * t * (0.42 + 0.58 * abs(math.cos(2.5 * a)) ** 1.7) * math.cos(a), size * t * (0.42 + 0.58 * abs(math.cos(2.5 * a)) ** 1.7) * math.sin(a), size * 0.24 * (1 - t ** 1.6) + 0.004) for a in np.linspace(0, math.tau, 70, endpoint=False)])
    parts = [skin(rows, paint(color, 0.75, kind="stone"))]
    for k in range(5):
        a = k * math.tau / 5
        parts += [ball((size * d * math.cos(a), size * d * math.sin(a), size * 0.24 * (1 - d ** 1.6) + 0.006), size * 0.045, paint(blend(color, 0xFFF0D8, 0.6), 0.8), 1) for d in (0.2, 0.36, 0.52, 0.68)]
    return place(parts, at, (0, 0, turn))


def shells():
    shell(0, (0, 0, 0), 1.0, 20)
    shell(1, (0.17, -0.08, 0), 0.9, 60)
    shell(2, (-0.13, -0.12, 0), 1.0)
    shell(0, (0.06, 0.14, 0), 0.6, 150)


def star():
    starfish((0, 0, 0), 0.115, 0xE0703C, 12)
    shell(2, (0.17, 0.05, 0), 0.8)
    shell(1, (-0.13, 0.13, 0), 0.7, 130)


def weed():
    """A line of dried weed the last tide left."""
    rng = random.Random(4)
    spots = [((x + rng.gauss(0, 0.03), 0.05 * math.sin(x * 6) + rng.gauss(0, 0.035), 0.012 + 0.012 * rng.random()), (rng.gauss(0, 1), rng.gauss(0, 1), 0.15)) for x in np.linspace(-0.36, 0.36, 260)]
    leaves(spots[::2], 0.03, 0x5A5230, 3, 3.0)
    leaves(spots[1::2], 0.026, 0x6E5A3A, 4, 3.4)
    for _ in range(12):
        ball((rng.uniform(-0.3, 0.3), rng.gauss(0, 0.04), 0.016), 0.011, paint(0x7A6A34, 0.4), 2)
    shell(1, (0.2, -0.1, 0), 0.6, 200)


def tussock(seed, count, high, tone):
    """A clump of beach grass."""
    rng = random.Random(seed)
    grass([(rng.gauss(0, 0.11), rng.gauss(0, 0.09), 0.03) for _ in range(count)], high, tone, seed, 11)
    grass([(rng.gauss(0, 0.13), rng.gauss(0, 0.1), 0.02) for _ in range(count // 2)], high * 0.75, blend(tone, 0xD8C070, 0.5), seed + 1, 9)


def sandcastle(at=(0, 0, 0), size=1.0):
    """Four bucket towers round a keep, a moat, shells for windows and a paper flag."""
    sand = paint(0xD9B27C, 0.97, kind="ground")
    parts = [ball((0, 0, -0.01), 1, sand, 4, (0.3, 0.27, 0.06)), box((0, 0, 0.09), (0.3, 0.27, 0.12), sand, 0.02)]
    for x, y, r, h in ((-0.15, -0.13, 0.06, 0.2), (0.15, -0.13, 0.06, 0.18), (0.15, 0.13, 0.06, 0.21), (-0.15, 0.13, 0.06, 0.19), (0, 0.02, 0.085, 0.31)):
        parts.append(drum((x, y, h / 2 + 0.03), r * 1.12, h, sand, r * 0.94, 24, 0.006))
        parts += [box((x + r * 0.8 * math.cos(a), y + r * 0.8 * math.sin(a), h + 0.042), (0.026, 0.02, 0.028), sand, 0.004, (0, 0, math.degrees(a))) for a in np.linspace(0, math.tau, 7)[:-1]]
    parts.append(drum((0, -0.137, 0.08), 0.035, 0.01, paint(0x7A5A3A, 0.95), sides=18, turn=(90, 0, 0)))
    parts.append(rods([((0, 0.02, 0.32), (0.0, 0.02, 0.47))], 0.004, wood(0xC8A070)))
    parts.append(slab([(0, 0), (0.09, -0.028), (0, -0.056)], 0.003, paint(0xE8503C, 0.8, kind="paper")))
    place([parts[-1]], (0.002, 0.02, 0.465))
    parts += shell(0, (0.0, -0.19, 0.03), 0.42) + shell(2, (-0.09, -0.142, 0.11), 0.35)
    return place(parts, at, (0, 0, 0), size)


def bucket(at, color, size=1.0):
    """A tin bucket and spade."""
    made = paint(color, 0.4, kind="varnish")
    parts = [turned([(0.062, 0), (0.085, 0.13), (0.09, 0.135), (0.08, 0.13), (0.058, 0.05), (0.0, 0.05)], made, 28), drum((0, 0, 0.105), 0.074, 0.01, paint(0xD9B27C, 0.97, kind="ground"), sides=24), tube([(-0.085, 0, 0.13), (-0.05, -0.05, 0.15), (0.05, -0.07, 0.13), (0.085, 0, 0.13)], 0.005, iron(0xD0D0D0))]
    spade = [limbs([((0, 0, 0.09), (0, 0, 0.26), 0.008, 0.008), ((-0.025, 0, 0.26), (0.025, 0, 0.26), 0.008, 0.008)], paint(0xF2C14E, 0.4), 8), slab([(-0.03, 0.1), (0.03, 0.1), (0.026, 0.02), (0, 0.0), (-0.026, 0.02)], 0.008, paint(0xF2C14E, 0.4), 0.002)]
    parts += place(spade, (0.15, -0.03, -0.025), (12, 16, 30))
    return place(parts, at, (0, 0, 0), size)


def toys():
    sandcastle((0, 0.02, 0), 1.0)
    bucket((0.36, -0.14, 0), 0xE8503C)


def beach_ball():
    colors = (0xE8503C, 0xF6F2E8, 0x3E6EA8, 0xF6F2E8, 0xF2C14E, 0xF6F2E8)
    parts = []
    for k, tone in enumerate(colors):
        rows = [[(0.13 * math.sin(p) * math.cos(a), 0.13 * math.sin(p) * math.sin(a), 0.13 * math.cos(p)) for a in np.linspace(k, k + 1, 9) / 6 * math.tau] for p in np.linspace(0.02, math.pi - 0.02, 18)]
        parts.append(skin(rows, paint(tone, 0.25, kind="varnish"), closed=False))
    parts.append(drum((0, 0, 0.129), 0.022, 0.006, paint(0xF6F2E8, 0.3), sides=16))
    place(parts, (0, 0, 0.128), (28, 24, 0))


def towel():
    """A towel left with a book, sunglasses and a flask."""
    rug(-0.36, 0.36, -0.17, 0.17, (0xF2C14E, 0xF6F2E8, 0x3FA7B5), (0, 0, 1, 2, 2, 2, 1, 0, 0), False)
    place([box((-0.036, 0, 0.012), (0.075, 0.11, 0.016), paint(0xF4EEDC, 0.9, kind="paper"), 0.002, (0, 8, 0)), box((0.036, 0, 0.012), (0.075, 0.11, 0.016), paint(0xF4EEDC, 0.9, kind="paper"), 0.002, (0, -8, 0)), box((0, 0, 0.003), (0.16, 0.118, 0.004), paint(0x8A3A3A, 0.7), 0)], (0.16, 0.02, 0.024), (0, 0, 24))
    hat((-0.2, 0.03, 0.02), "bucket", 0x6F9A72, None, (0, 0, 0), 0.72)
    drum((0.02, -0.08, 0.1), 0.026, 0.15, paint(0x3E6E86, 0.35, 0.6), sides=20, bevel=0.005)


def parcel():
    """A courier's box in brown paper, tied with cord, a coloured seal on it."""
    paper = paint(0xC8A070, 0.9, kind="paper")
    box((0, 0, 0.12), (0.34, 0.26, 0.24), paper, 0.012)
    cord = paint(0xF2E2C0, 0.95, kind="cloth")
    tube([(-0.02, -0.134, 0.0), (-0.02, -0.134, 0.243), (-0.02, 0.134, 0.243), (-0.02, 0.134, 0.0)], 0.007, cord, smooth=False)
    tube([(-0.174, 0.01, 0.0), (-0.174, 0.01, 0.243), (0.174, 0.01, 0.243), (0.174, 0.01, 0.0)], 0.007, cord, smooth=False)
    for s in (-1, 1):
        tube([(-0.02, 0.01, 0.25), (-0.02 + s * 0.06, 0.05, 0.28), (-0.02 + s * 0.09, 0.0, 0.265), (-0.02, 0.01, 0.25)], 0.006, cord)
    drum((0.1, -0.05, 0.243), 0.032, 0.008, paint(0xC8302E, 0.35, kind="wax"), sides=20)
    box((-0.1, -0.132, 0.12), (0.09, 0.003, 0.07), paint(0xF6EFE0, 0.9, kind="paper"), 0)


PIECES = {
    "hut": ("stalls", (hut,)),
    "gardens": ("sights", (gardens,)),
    "promenade": ("sights", (promenade,)),
    "tideglass": ("sights", (tideglass,)),
    "palm-tall": ("sights", (palm_tall,)),
    "palm-low": ("sights", (palm_low,)),
    "palm-pair": ("sights", (palm_pair,)),
    "umbrella-market": ("strand", (shade_market,)),
    "umbrella-palapa": ("strand", (shade_palapa,)),
    "umbrella-tent": ("strand", (shade_tent,)),
    "umbrella-navy": ("strand", (shade_navy,)),
    "umbrella-fringe": ("strand", (shade_fringe,)),
    "torch-cane": ("strand", (torch_cane,)),
    "torch-drift": ("strand", (torch_drift,)),
    "torch-iron": ("strand", (torch_iron,)),
    "torch-copper": ("strand", (torch_copper,)),
    "rock-pool": ("sights", (rock_pool,)),
    "rock-stack": ("sights", (rock_stack,)),
    "rock-split": ("sights", (rock_split,)),
    "shells": ("strand", (shells,)),
    "star": ("strand", (star,)),
    "weed": ("strand", (weed,)),
    "tussock-0": ("strand", (lambda: tussock(3, 34, 0.3, 0x9AA452),)),
    "tussock-1": ("strand", (lambda: tussock(8, 20, 0.22, 0xB4AE5E),)),
    "toys": ("strand", (toys,)),
    "ball": ("strand", (beach_ball,)),
    "towel": ("strand", (towel,)),
    "parcel": ("strand", (parcel,)),
}
