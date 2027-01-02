"""Renders what is cooked, served and eaten in the game, and the tools it is done with, to apps/client/src/art/food.

Every dish is one sheet with a picture for each stage it goes through, lit like the rooms it is eaten in and seen from the
same height. Sizes are the game's art units (see larder.py); the origin is the foot of what stands and the middle of what
is held. places.json says where each picture lies on its sheet and how far from the origin it goes.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/pantry.py -- OUT [SHEET...] [--samples N]
"""
import argparse
import json
import math
import random
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))

import kit
import larder
from afloat import eye, pack, save, smaller
from cars import shoot
from larder import U, bitten, cake, carve, crisp, even, ground_in, leaf, smooth_line, strap, turned, uneven
from solids import HALF_H, HALF_W, RISE
from upholstery import sky

# Sheet pixels to a world pixel, and how many times finer each picture is rendered before it is brought down to that.
SCALE, FINER = 4, 2
QUALITY = 88
SHADOW = 0.62


# ---------- Dishes ----------


def vessel(profile, clay):
    return turned([tuple(p)[:2] for p in smooth_line(profile, 6)], clay)


def wall(profile, z):
    """How wide a vessel is inside at a height."""
    lip = max(range(len(profile)), key=lambda i: profile[i][1])
    inner = sorted((p[1], p[0]) for p in profile[lip + 1:])
    return float(np.interp(z, [p[0] for p in inner], [p[1] for p in inner]))


def filled(profile, z, made):
    """The surface of what a vessel holds, drawn up a little where it meets the clay."""
    r = wall(profile, z)
    return turned([(0.01, z), (r * 0.5, z), (r * 0.94, z), (r * 1.02, z + 0.14)], made, 96)


def handle(points, thick, clay):
    return kit.tube([tuple(p) for p in smooth_line([(x, 0, z) for x, z in points], 6)], thick, clay)


TEACUP = [(0.01, 0.45), (1.8, 0.45), (1.95, 0.0), (2.4, 0.0), (2.5, 0.6), (3.4, 1.4), (4.1, 2.9), (4.5, 4.9), (4.78, 7.3), (4.84, 7.75), (4.66, 7.86), (4.46, 7.5), (4.16, 4.9), (3.72, 3.0), (2.9, 1.7), (1.4, 1.15), (0.01, 1.05)]


def teacup(level):
    clay = larder.glaze(0xA8CDB6, bare=0xB48760, rim=0xD9C9A4, rim_at=7.3)
    parts = [vessel(TEACUP, clay), handle([(-4.3, 6.4), (-6.2, 6.7), (-7.5, 5.4), (-6.9, 3.4), (-5.2, 2.4), (-3.7, 2.5)], 0.45, clay)]
    if level > 0:
        z = 1.5 + 5.1 * level
        parts.append(filled(TEACUP, z, larder.liquid(0xB4641E, 0x7A3308, wall(TEACUP, z))))
    return parts


COFFEE = [(0.01, 0.4), (2.0, 0.4), (2.1, 0.0), (2.9, 0.0), (3.1, 0.5), (4.6, 1.7), (5.4, 3.6), (5.6, 5.6), (5.65, 6.3), (5.35, 6.45), (5.05, 6.0), (4.85, 3.9), (4.1, 2.2), (2.7, 1.2), (1.2, 0.95), (0.01, 0.9)]


@larder.stuff("crema")
def crema(m):
    """Milk poured into coffee: its pattern is in the paint, its fine bubbles are not."""
    tone = m.vary(m.paint, m.noise(1.2, 5), 0.1)
    froth = m.cells(9)
    m.wet(0.5, 0.12).soft(0.3, 0.5, (1, 0.6, 0.3))
    return m.done(tone, 0.3, m.sums("SUBTRACT", 1.0, froth), 0.03, 0.4)


def poured(level, x, y):
    """How much milk shows at a place on a coffee, x and y from -1 to 1: a fern when it is full, drawn out as it is drunk."""
    drawn = 1 - level
    x, y = x + 0.3 * drawn * math.sin(y * 4), y * (1 + drawn * 0.5) - drawn * 0.25 + 0.2 * drawn * math.sin(x * 5)
    along = (y + 0.78) / 1.5
    if not 0 < along < 1:
        return 0.0
    half = 0.68 * math.sin(math.pi * along) ** 0.75
    if abs(x) > half:
        return 0.0
    leafs = 0.5 + 0.5 * math.sin((y - abs(x) * (0.95 - 0.5 * abs(x)) + 0.02 * math.sin(x * 19)) * 20)
    vein = min(1.0, 0.35 + abs(x) * 9)
    return min(1.0, max(0.0, (leafs - 0.2) * 2.1)) * vein * min(1.0, (half - abs(x)) * 9)


def coffee(level):
    clay = larder.glaze(0xF0EADF, rim=0x86532F, rim_at=5.95)
    parts = [vessel(COFFEE, clay), handle([(-5.1, 5.4), (-7.2, 5.6), (-8.0, 4.2), (-7.0, 2.7), (-4.9, 2.4)], 0.55, clay)]
    if level > 0:
        z = 1.4 + 4.0 * level
        r = wall(COFFEE, z)
        rings, sides = 60, 160
        spots = [(max(k / rings, 0.0005), math.tau * j / sides) for k in range(rings + 1) for j in range(sides)]
        points = [(r * s * math.cos(a), r * s * math.sin(a), z + 0.14 * max(0, s - 0.92) / 0.08) for s, a in spots]
        top = kit.skin(np.array(points).reshape(rings + 1, sides, 3), crema())
        brown, milk, edge = (np.array(kit.linear(c)) for c in (0x8A4A1E, 0xF5E4C6, 0x5A2A10))
        tones = []
        for s, a in spots:
            white = poured(level, s * math.cos(a), s * math.sin(a))
            tones.append(brown + (milk - brown) * white if s < 0.9 else brown + (edge - brown) * (s - 0.9) * 10)
        larder.painted(top, np.array(tones))
        parts.append(top)
    return parts


# ---------- Toast ----------


LOAF = [(0, -4.3), (3.5, -4.36), (4.36, -3.9), (4.46, -1.6), (4.34, 0.6), (4.8, 1.9), (4.66, 3.3), (3.5, 4.3), (1.7, 4.72), (0, 4.8), (-1.7, 4.72), (-3.5, 4.3), (-4.66, 3.3), (-4.8, 1.9), (-4.34, 0.6), (-4.46, -1.6), (-4.36, -3.9), (-3.5, -4.36)]
CRUST = even(smooth_line(LOAF, 8, closed=True), 132)
THICK = 0.78


def slice_of(top, under):
    return cake(CRUST, THICK, larder.bread(top, under), rough=0.14, seed=3)


def spread_with(share):
    """Jam on the slice: a dollop first, then drawn out to the crust."""
    if share <= 0:
        return []
    lump = uneven(1.9, len(CRUST), 0.35, 1.6, 4)
    whole = CRUST * 0.86 + (uneven(1, len(CRUST), 0.5, 2.6, 9) - uneven(1, len(CRUST), 0, 1))
    k = (share - 0.2) / 0.8
    outline = lump * (1 - k) + whole * k
    jam = cake(outline, 0.62 * (1 - k) + 0.26 * k, larder.jam(), rough=0.3, dome=0.5 * (1 - k), seed=7, rings=26)
    kit.place([jam], (0, 0, THICK + 0.1))
    return [ground_in(jam)]


def turning(angle):
    """The slice in the air: fried below and still pale above when it leaves the pan, its crown towards the viewer."""
    return kit.place(kit.place([slice_of(0.05, 0.66)], turn=(0, 0, 180)), turn=(angle, 0, 0))


def on_the_side(share):
    return [slice_of(0.66, 0.66), *spread_with(share)]


BITES = [(2.9, 4.5, 2.25), (-0.5, 4.3, 2.4), (-3.7, 3.6, 2.3)]


def in_hand(bites):
    taken = BITES[:bites]
    bread = bitten([slice_of(0.66, 0.66)], taken, larder.crumb())
    jam = bitten(spread_with(1), taken, larder.jam())
    return kit.place([*bread, *jam], turn=(56, 0, 5))


def jar():
    glass, r = larder.film(), 3.5
    outer = [(0.01, 0), (3.1, 0), (r, 0.4), (r, 5.2), (3.05, 6.0), (3.05, 7.0), (2.85, 7.05), (2.8, 6.0), (3.25, 5.1), (3.25, 0.6), (2.9, 0.3), (0.01, 0.3)]
    jam = [(0.01, 0.32), (2.86, 0.34), (3.22, 0.66), (3.22, 4.5), (2.9, 4.62), (1.8, 4.3), (0.9, 4.75), (0.01, 4.6)]
    wrap = [[((r + 0.07) * math.cos(a), (r + 0.07) * math.sin(a), z) for a in np.linspace(math.radians(-158), math.radians(-12), 40)] for z in (1.3, 2.4, 3.4, 4.5)]
    label = kit.skin(wrap, larder.paper(0xF4E9CF), closed=False)
    parts = [turned(outer, glass), turned(jam, larder.jam()), label]
    # A strawberry on the label, and two lines of writing beside it.
    def on_label(a, z, far=0.08):
        return ((r + far) * math.cos(math.radians(a)), (r + far) * math.sin(math.radians(a)), z)

    berry = larder.jam(0xC01E3A, 0x7A0A20)
    parts += [kit.ball(on_label(-122, 3.1), 0.62, berry, 3, (1, 0.4, 0.8)), kit.ball(on_label(-122, 2.6), 0.4, berry, 3, (1, 0.4, 1))]
    parts += [kit.ball(on_label(-122 + k * 9, 3.72), 0.26, larder.greens(0x3C7F28), 2, (1, 0.4, 0.7)) for k in (-1, 0, 1)]
    for z, end, thick in ((3.4, -46, 0.17), (2.5, -58, 0.09)):
        parts.append(kit.tube([on_label(a, z) for a in np.linspace(-98, end, 14)], thick, larder.paper(0x5A3626)))
    return parts


def knife(jammy):
    edge = smooth_line([(0.4, 0.72), (-4.5, 0.82), (-8.6, 0.86), (-10.2, 0.45), (-10.3, -0.3), (-8.6, -0.85), (-4.5, -0.82), (0.4, -0.62)], 6, closed=True)
    middle = Vector((-5, 0, 0))
    blade = cake(even(edge, 90) - np.array([middle.x, 0]), 0.13, larder.steel(), rough=0.01)
    kit.place([blade], middle)
    grip = kit.loft([[(x, w * math.cos(a), 0.52 * math.sin(a)) for a in np.linspace(0, math.tau, 20, endpoint=False)] for x, w in ((0.2, 0.6), (0.5, 0.8), (2.5, 0.92), (5, 0.84), (6.8, 1.0), (7.5, 0.8), (7.7, 0.3))], larder.timber(0x6B3D22), smooth=True)
    parts = [ground_in(blade), grip, kit.drum((0.3, 0, 0), 0.72, 0.5, larder.steel(), turn=(0, 90, 0))]
    parts += [kit.ball((x, 0, 0.5), 0.2, larder.steel(0xC9A566), 2) for x in (2.2, 5.0)]
    if jammy:
        lump = cake(uneven(1.0, 48, 0.4, 1.8, 2) * np.array([2.6, 0.72]), 0.32, larder.jam(), rough=0.4, dome=0.2, seed=5)
        parts += [ground_in(p) for p in kit.place([lump], (-7.4, 0.05, 0.3))]
    return kit.place(parts, turn=(48, 0, 0))


# ---------- Soup and chowder ----------


SOUP = [(0.01, 0.75), (2.9, 0.75), (3.05, 0.0), (3.7, 0.0), (3.9, 0.9), (5.7, 1.8), (7.3, 3.6), (8.2, 5.6), (8.6, 7.2), (8.64, 7.55), (8.4, 7.66), (8.14, 7.35), (7.74, 5.6), (6.8, 3.9), (5.2, 2.3), (3.0, 1.55), (0.01, 1.4)]
BROTH, DEEP = 0xDB8A30, 0x9A4E12


def noodles(dice, r, z, share):
    """A nest of them, half under the broth."""
    made, parts = larder.smooth_fat(0xF6DE9C, 0.7), []
    for _ in range(round(30 * share)):
        a, turn = dice.uniform(0, math.tau), dice.choice((-1, 1))
        far, points = dice.uniform(0.1, 0.62) * r, []
        cx, cy = dice.uniform(-0.18, 0.18) * r, dice.uniform(-0.18, 0.18) * r
        wave = dice.uniform(0, 6)
        for k in range(12):
            b = a + turn * k * 0.24
            out = far + 0.35 * math.sin(k * 0.9 + wave)
            points.append((cx + out * math.cos(b), cy + out * math.sin(b), z - 0.05 + 0.34 * math.sin(k * 0.8 + wave * 2) + dice.uniform(0, 0.2)))
        parts.append(kit.tube(points, 0.3, made))
    return parts


def half_egg(at, size, turn):
    white = cake(uneven(size, 60, 0.03, 1, 1) * np.array([1.18, 0.92]), size * 0.3, larder.smooth_fat(0xFBF3E4, 1.0), rough=0.03)
    yolk = kit.ball((-0.1, 0, size * 0.2), size * 0.52, larder.smooth_fat(0xF0921A, 0.9, 0.2), 4, (1.05, 0.95, 0.42))
    return kit.place([white, yolk], at, turn)


def coin_of_carrot(at, size, turn, seed):
    coin = cake(uneven(size, 48, 0.07, 1.6, seed), size * 0.24, larder.root(0xE8701A, 0xF6A445), rough=0.03, seed=seed)
    return kit.place([coin], at, turn)


def onion_ring(at, size, turn):
    green = larder.greens(0x5E9E34)
    parts = [kit.torus((0, 0, 0), size, size * 0.24, green), kit.torus((0, 0, 0.04), size * 0.55, size * 0.17, larder.greens(0xBCDD8A))]
    return kit.place(parts, at, turn)


def chopsticks():
    parts = []
    for x0, y0, x1, y1 in ((-1.4, 0.4, 13.0, 3.4), (-0.8, -1.0, 13.4, 1.7)):
        line = [Vector((x0, y0, 1.95)).lerp(Vector((x1, y1, 11.0)), k / 6) for k in range(7)]
        parts.append(kit.tube([tuple(p) for p in line], 0.36, larder.timber(0x7A2E1E, (1, 1, 0.2)), smooth=False))
    return parts


def soup(level):
    clay = larder.glaze(0x4A9C92, bare=0xB07B55, rim=0x6A4630, rim_at=7.1, speck=0.12)
    parts, dice = [vessel(SOUP, clay), *chopsticks()], random.Random(11)
    if level <= 0:
        return parts
    z = 2.0 + 4.5 * level
    r = wall(SOUP, z)
    parts.append(filled(SOUP, z, larder.liquid(BROTH, DEEP, r, 0.25, 0.9)))
    parts += noodles(dice, r, z, min(1.0, level * 1.15))
    put = [
        (0.99, half_egg((-0.42 * r, -0.12 * r, z + 0.5), 2.35, (14, -12, 24))),
        (0.8, half_egg((-0.05 * r, 0.42 * r, z + 0.45), 2.2, (-8, 16, 130))),
        (0.3, coin_of_carrot((0.38 * r, -0.34 * r, z + 0.32), 1.25, (12, 8, 0), 1)),
        (0.6, coin_of_carrot((0.62 * r, -0.08 * r, z + 0.3), 1.15, (-10, 14, 0), 2)),
        (0.15, coin_of_carrot((-0.02 * r, -0.62 * r, z + 0.25), 1.2, (16, -6, 0), 3)),
    ]
    for least, things in put:
        if level >= least:
            parts += things
        else:
            for part in things:
                bpy.data.objects.remove(part)
    if level > 0.45:
        green = larder.greens(0x3F8A2E, 0xC9E2A2)
        for x, y, turn, long in ((0.5, 0.4, 205, 5.2), (0.72, 0.28, 170, 4.4)):
            parts += kit.place([leaf(long, 1.5, green, 0.5, 0.18, turn)], (x * r, y * r, z + 0.35), (0, -8, turn))
    # The same ones float on for as long as there are any, so none of them jumps from spoonful to spoonful.
    dice = random.Random(12)
    for _ in range(round(3 + 13 * level)):
        a, far = dice.uniform(0, math.tau), dice.uniform(0.05, 0.86) * r
        parts += onion_ring((far * math.cos(a), far * math.sin(a), z + dice.uniform(0.2, 0.6)), dice.uniform(0.34, 0.5), (dice.uniform(-30, 30), dice.uniform(-30, 30), 0))
    return parts


CHOWDER = [(0.01, 0.6), (3.6, 0.6), (3.8, 0.0), (4.7, 0.0), (5.0, 0.7), (7.2, 1.5), (8.4, 3.1), (8.7, 4.9), (9.3, 5.7), (9.35, 6.0), (9.0, 6.05), (8.3, 5.4), (8.0, 4.7), (7.7, 3.4), (6.5, 2.1), (4.0, 1.35), (0.01, 1.2)]


def spoon():
    """A soup spoon left standing in the bowl."""
    line = [tuple(p) for p in smooth_line([(1.0, -1.6, 1.8), (3.6, -0.6, 3.3), (6.6, 0.5, 5.1), (9.4, 1.5, 7.0), (11.8, 2.2, 8.9), (13.2, 2.6, 9.8)], 5)]
    widths = np.interp(np.linspace(0, 1, len(line)), [0, 0.25, 0.6, 0.85, 0.95, 1.0], [0.8, 0.42, 0.44, 0.85, 0.9, 0.4])
    return [strap(line, widths, 0.17, (-0.6, 0.3, 0.75), larder.steel())]


def chowder(level):
    clay = larder.glaze(0x2C4F78, bare=0xA88A6A, rim=0x8A6038, rim_at=5.6, speck=0.6)
    parts, dice = [vessel(CHOWDER, clay), *spoon()], random.Random(5)
    for side in (-1, 1):
        ear = kit.tube([tuple(p) for p in smooth_line([(side * 8.5, -1.5, 4.4), (side * 10.2, -1.1, 4.9), (side * 10.7, 0, 5.0), (side * 10.2, 1.1, 4.9), (side * 8.5, 1.5, 4.4)], 5)], 0.5, clay)
        parts.append(ear)
    if level <= 0:
        return parts
    z = 1.8 + 3.2 * level
    r = wall(CHOWDER, z)
    parts.append(filled(CHOWDER, z, larder.liquid(0xF3D9A2, 0xF2DDAE, r, 0.8, 0.0)))
    share = max(0.25, level)
    kinds = (
        (round(11 * share), lambda at, turn: kit.place([ground_in(kit.box((0, 0, 0), (dice.uniform(1.2, 1.8), dice.uniform(1.1, 1.6), 1.1), larder.smooth_fat(0xF2D27C, 0.8), 0.22))], at, turn)),
        (round(5 * share), lambda at, turn: kit.place([crisp(cake(uneven(1.35, 40, 0.3, 1.4, at[0]), 0.4, larder.flesh(0xF3C9A8), 0.15, seed=at[1]), 0.05, 1.4)], at, turn)),
        (round(16 * share), lambda at, turn: [kit.ball(at, 0.42, larder.smooth_fat(0xF6BE2C, 0.6, 0.2), 3, (1, 0.8, 0.9))]),
        (round(20 * share), lambda at, turn: kit.place([kit.torus((0, 0, 0), 0.26, 0.09, larder.greens(0x4F8F2C))], at, turn)),
        (round(26 * share), lambda at, turn: [kit.ball(at, 0.09, larder.paper(0x33241C), 1)]),
        (round(40 * share), lambda at, turn: [kit.ball(at, 0.1, larder.paper(0xB8431C), 1)]),
    )
    for kind, (count, make) in enumerate(kinds):
        dice.seed(40 + kind)
        for _ in range(count):
            a, far = dice.uniform(0, math.tau), math.sqrt(dice.uniform(0.0, 0.72)) * r
            parts += make((far * math.cos(a), far * math.sin(a), z + dice.uniform(-0.15, 0.22)), (dice.uniform(-20, 20), dice.uniform(-20, 20), dice.uniform(0, 180)))
    return parts


LADLE = [(0.01, -4.0), (1.6, -3.8), (3.0, -2.7), (3.65, -1.1), (3.8, 0.0), (3.95, 0.05), (3.62, 0.08), (3.45, -1.1), (2.8, -2.5), (1.5, -3.55), (0.01, -3.75)]


def shaft(steel, foot=0):
    """The ladle's handle, from its hook down to its cup, or only to where it goes into the broth."""
    line = [(0, 0.25, -11.6), (0, 0.3, -10.4), (0, 0.15, -8), (0, 0, -4), (0, 0, 0.6), (0, 0, 2.6), (0, -0.4, 3.4), (0, -1.1, 3.3), (0, -1.3, 2.5)]
    return strap(line[foot:], (0.85, 0.6, 0.42, 0.42, 0.5, 0.62, 0.6, 0.5, 0.35)[foot:], 0.14, (1, 0, 0), steel)


def ladle(full):
    """Hanging from the hand that holds it at the origin."""
    steel, drop = larder.steel(), Vector((0, -3.6, -11.4))
    parts = [turned([(p.x, p.y) for p in smooth_line(LADLE, 5)], steel)]
    if full:
        z = -0.7
        parts.append(turned([(0.01, z), (1.6, z), (3.2, z), (3.6, z + 0.1)], larder.liquid(BROTH, DEEP, 3.5, 0.25, 0.8)))
        parts += coin_of_carrot((-1.2, -0.6, z + 0.2), 1.0, (8, 6, 0), 4)
        parts += onion_ring((1.2, 0.6, z + 0.2), 0.5, (6, 10, 0)) + onion_ring((0.5, -1.5, z + 0.2), 0.42, (-8, 4, 0))
        parts += noodles(random.Random(2), 3.2, z + 0.1, 0.2)
    kit.place(parts, drop)
    return [*parts, shaft(steel)]


def bubble():
    """One bubble on the boil: a thin skin of broth, half out of the pot."""
    return [kit.skin([[(1.9 * math.cos(b) * math.cos(a), 1.9 * math.cos(b) * math.sin(a), 1.25 * math.sin(b)) for a in np.linspace(0, math.tau, 48, endpoint=False)] for b in np.linspace(0, math.pi / 2 - 0.01, 16)], larder.film(0xFFD694, 0.1, 0.85))]


# ---------- What goes into the pot ----------


def floret():
    """Broccoli: a forked stalk under a crown of buds."""
    dice, stalk, buds = random.Random(3), larder.greens(0xA9CC78), larder.greens(0x35761F)
    parts = [kit.tube([(0, 0, -2.2), (0.1, 0, -1.0), (0, 0, 0)], 0.62, stalk)]
    for k in range(6):
        a = math.tau * k / 6
        top = (1.05 * math.cos(a), 1.05 * math.sin(a), 0.5 + 0.2 * (k % 2))
        parts.append(kit.tube([(0, 0, -1.1), (top[0] * 0.5, top[1] * 0.5, -0.3), top], 0.32, stalk))
        parts.append(crisp(ground_in(kit.ball(top, 0.98, buds, 5)), 0.2, 2.4, k))
    parts.append(crisp(ground_in(kit.ball((0, 0, 1.0), 1.15, buds, 5)), 0.2, 2.4, dice.random()))
    return kit.place(parts, turn=(18, 24, 0))


def mushroom():
    """A slice through a mushroom: its cap, its gills and its stem."""
    side = smooth_line([(0, 1.7), (1.3, 1.45), (2.2, 0.5), (2.1, -0.35), (1.3, -0.3), (0.75, -0.5), (0.7, -1.6), (0, -1.9), (-0.7, -1.6), (-0.75, -0.5), (-1.3, -0.3), (-2.1, -0.35), (-2.2, 0.5), (-1.3, 1.45)], 8, closed=True)
    flat = cake(even(side, 110), 0.32, larder.smooth_fat(0xF0E3CC, 0.8, 0.5), rough=0.05)
    skin = [kit.tube([(x * 1.0, y, 0) for x, y in ((-2.2, 0.1), (-1.9, 0.95), (-1.0, 1.55), (0, 1.75), (1.0, 1.55), (1.9, 0.95), (2.2, 0.1))], 0.36, larder.smooth_fat(0xB9875A, 0.5, 0.5))]
    gills = [kit.tube([(s * x, 0.15, 0.27), (s * x * 1.1, -0.28, 0.27)], 0.09, larder.paper(0x7A5638)) for s in (-1, 1) for x in (0.8, 1.1, 1.4, 1.7)]
    return kit.place([flat, *skin, *gills], turn=(46, 0, 14))


def bok_choy():
    stem = larder.smooth_fat(0xEAF2D6, 0.9, 0.35)
    parts = [leaf(5.4, 1.75, larder.greens(0x4E9A34, 0xDDEBC2), 0.6, 0.25, 2)]
    rows = [[(x, w * math.cos(a), 0.3 * math.sin(a) - 0.05) for a in np.linspace(0, math.tau, 16, endpoint=False)] for x, w in ((-1.8, 0.75), (-1.0, 0.95), (0.4, 0.7), (2.0, 0.32), (3.6, 0.12))]
    parts.append(kit.loft(rows, stem, smooth=True))
    kit.place(parts, (-1.7, 0, 0))
    return kit.place(parts, turn=(38, -14, 28))


def pepper():
    """A ring of red pepper, three-lobed, with its white ribs."""
    line = [((1.75 + 0.32 * math.cos(3 * a)) * math.cos(a), (1.75 + 0.32 * math.cos(3 * a)) * math.sin(a)) for a in np.linspace(0, math.tau, 60, endpoint=False)]
    out = [[(x * k, y * k, z) for x, y in line] for k, z in ((1.0, -0.42), (1.06, 0), (1.0, 0.42), (0.84, 0.42), (0.8, 0), (0.84, -0.42), (1.0, -0.42))]
    parts = [kit.loft(out, larder.smooth_fat(0xC4211C, 0.5, 0.18), smooth=True, caps=False)]
    for k in range(3):
        a = math.tau * (k + 0.5) / 3
        parts.append(kit.tube([(1.42 * math.cos(a), 1.42 * math.sin(a), 0), (0.6 * math.cos(a), 0.55 * math.sin(a), 0)], 0.2, larder.smooth_fat(0xF4C9B0, 0.6)))
    return kit.place(parts, turn=(40, 12, 0))


# ---------- Plates ----------


PLATE = [(0.01, 0.55), (5.0, 0.55), (5.4, 0.0), (6.0, 0.0), (6.3, 0.55), (9.3, 1.3), (9.62, 1.5), (9.5, 1.68), (6.7, 1.0), (6.0, 0.82), (0.01, 0.8)]


@larder.stuff("slice")
def lemon_slice(m, size, peel=0xF2C21E, flesh=0xF6DC5A):
    """A cut lemon: juicy segments between white skins, in pith and peel."""
    x, y, _ = m.axes()
    out = m.sums("DIVIDE", m.sums("SQRT", m.sums("ADD", m.sums("MULTIPLY", x, x), m.sums("MULTIPLY", y, y))), size)
    spoke = m.sums("ABSOLUTE", m.sums("SINE", m.sums("MULTIPLY", m.sums("ARCTAN2", y, x), 4.5)))
    skins = m.sums("SUBTRACT", 1.0, m.step(m.sums("MULTIPLY", spoke, out), 0.03, 0.14))
    tone = m.vary(m.rgb(flesh), m.noise(3, 4), 0.2)
    tone = m.mix(tone, m.rgb(0xFBF6DC), m.sums("MAXIMUM", m.sums("MULTIPLY", skins, 0.85), m.step(out, 0.8, 0.86)))
    tone = m.mix(tone, m.rgb(peel), m.step(out, 0.92, 0.96))
    m.shader.inputs["Transmission Weight"].default_value = 0.12
    m.wet(1.0, 0.04).soft(0.45, 0.9, (1, 0.8, 0.25))
    return m.done(tone, 0.22, m.sums("ADD", spoke, m.noise(4, 3)), 0.07, 0.5)


def lemon(size, at, turn, half=False):
    outline = uneven(size, 90, 0.02, 1.2, 3)
    if half:
        outline[:, 1] = np.maximum(outline[:, 1], -0.12)
    return kit.place([cake(outline, 0.3, lemon_slice(size), rough=0.03)], at, turn)


def sprig(at, turn, seed, long=3.0):
    """A sprig of parsley."""
    dice, green = random.Random(seed), larder.greens(0x3C7F28)
    parts = [kit.tube([(0, 0, 0.1), (long * 0.5, 0.2, 0.35), (long, 0, 0.3)], 0.1, larder.greens(0x7FAE4A))]
    for _ in range(13):
        x = dice.uniform(0.3, 1.0) * long
        parts += kit.place([leaf(dice.uniform(0.9, 1.5), dice.uniform(0.35, 0.6), green, 0.4, 0.5, dice.uniform(0, 9), 8, 7)], (x, 0, 0.3), (dice.uniform(-30, 30), dice.uniform(-45, 5), dice.uniform(-110, 110)))
    return kit.place(parts, at, turn)


def crumbs(dice, count, spread, z, made, size=0.2):
    return [kit.ball((dice.gauss(0, spread), dice.gauss(0, spread * 0.8), z), dice.uniform(0.5, 1.2) * size, made, 1, (1, 1, 0.7)) for _ in range(count)]


def fishcakes(left):
    china, golden, inside = larder.glaze(0xF2EEE6, band=(0x2F5488, 8.3, 8.8)), larder.fried(), larder.flesh(0xF2E3C4)
    parts = [vessel(PLATE, china)]
    for x, y, turn, long in ((2.6, 1.6, 35, 5.4), (3.2, 0.6, -8, 5.2), (1.8, 2.6, 80, 4.4)):
        parts += kit.place([leaf(long, 2.0, larder.greens(0x6FA83A, 0xD6E8B0), 0.7, 0.7, turn)], (x, y, 1.15), (0, -10, turn))
    parts += lemon(1.9, (5.7, -1.9, 2.0), (28, 0, 20), half=True) + lemon(1.9, (4.4, -3.1, 1.5), (14, 0, -30))
    spots = [((-4.1, 0.9, 2.0), (0, 4, 20), 1), ((-0.6, -3.0, 2.0), (3, 0, 80), 2), ((-0.9, 1.4, 3.1), (-14, 22, 140), 3)]
    for i, (at, turn, seed) in enumerate(spots):
        share = min(1.0, left - i)
        if share <= 0:
            continue
        cakes = [crisp(cake(uneven(3.05, 150, 0.06, 1.5, seed), 1.05, golden, 0.1, 0.22, seed, 34), 0.075, 3.4, seed)]
        if share < 1:
            cakes = bitten(cakes, [(2.6, -1.2, 2.5), (1.3, 1.9, 2.1)], inside)
        parts += kit.place(cakes, at, turn)
    return parts + crumbs(random.Random(round(left * 2)), round(26 - 5 * left), 3.4, 0.98, golden)


# Half the fish's depth along its length, from its nose to the root of its tail.
FISH = [(-8.4, 0.12), (-8.0, 0.8), (-6.8, 1.75), (-5.2, 2.5), (-3.2, 3.0), (-1.0, 3.0), (1.4, 2.55), (3.6, 1.75), (5.4, 1.0), (6.5, 0.72)]
GILL = -4.7


def flank(x0, x1, made, bulge=0.0):
    """The fish lying on its side between two places along it, its hind end rounded out by `bulge` as a gill cover is."""
    xs, hs = zip(*FISH)
    rows = []
    for x in np.linspace(x0, x1, 34):
        h = float(np.interp(x, xs, hs)) * (1.03 if bulge else 1)
        thick, late = 0.46 * h + 0.12, bulge * ((x - x0) / (x1 - x0)) ** 6
        rows.append([(x + late * math.sin(a) ** 2, h * math.cos(a) + 0.12 * h, thick * math.sin(a)) for a in np.linspace(0, math.tau, 56, endpoint=False)])
    return kit.loft(rows, made, smooth=True)


def fish(left):
    """Grilled whole, and eaten from the gills to the tail as `left` falls from 3 to 0."""
    clay = larder.glaze(0xD9C7A4, speck=0.7, band=(0x7A4A2A, 10.6, 12.0), squash=0.68)
    parts = [turned([tuple(p)[:2] for p in smooth_line([(r * 1.22, z) for r, z in PLATE], 6)], clay, 96, 0.68)]
    skin, bone, z = larder.fish_skin(), larder.smooth_fat(0xEFE2C8, 0.5, 0.5), 2.25
    body = []
    xs, hs = zip(*FISH)
    if left > 0:
        body = [flank(GILL + 0.15, 6.5, skin)]
        edge = {3: None, 2: -1.2, 1: 2.4}[left]
        if edge is not None:
            holes = [(x + late, y, 2.3) for x in np.arange(edge - 2.0, GILL - 1.5, -2.6) for y, late in ((-2.6, -0.5), (0.2, 0.5), (2.9, -0.1))]
            body = bitten(body, holes, larder.flesh())
        fin = [[(x, 0.4 + float(np.interp(x, xs, hs)) * 1.05 + k * (0.9 + 0.35 * math.sin(x * 7)), 0.05 * math.sin(x * 9)) for k in (0, 0.5, 1)] for x in np.linspace({3: -3.4, 2: 0.2, 1: 3.4}[left], 4.6, 40)]
        body.append(kit.skin(fin, skin, closed=False))
    head = [flank(-8.4, GILL - 0.4, skin, 1.0)]
    head += [kit.ball((-6.9, 0.75, 0.72), 0.4, larder.smooth_fat(0xE9E6DC, 0.3, 0.2), 3, (1, 1, 0.6)), kit.torus((-6.9, 0.75, 0.86), 0.42, 0.13, larder.paper(0x20160F))]
    head.append(kit.tube([(-8.35, 0.1, 0.12), (-7.7, -0.35, 0.42), (-7.2, -0.6, 0.6)], 0.08, larder.paper(0x2A1A12)))
    tail = [[(6.3 + 3.6 * k * (0.62 + 0.38 * abs(v)), 0.1 + v * (0.6 + 2.6 * k), 0.12 * math.sin(v * 30) * k) for k in np.linspace(0, 1, 9)] for v in np.linspace(-1, 1, 61)]
    fan = kit.skin(tail, skin, closed=False)
    bones = []
    if left < 3:
        bones.append(kit.tube([(GILL - 0.2, 0.3, 0), (0, 0.35, 0.05), (6.6, 0.1, 0)], 0.24, bone))
        for x in np.arange(GILL + 0.6, 6.0, 0.72):
            h = float(np.interp(x, xs, hs)) * 0.9
            for way in (-1, 1):
                bones.append(kit.tube([(x, 0.3, 0.05), (x + 0.35, 0.3 + way * h * 0.55, 0.22), (x + 1.0, 0.3 + way * h, -0.25)], 0.1, bone))
        dice = random.Random(left)
        for _ in range(16):
            at = (dice.uniform(GILL, {2: -1.5, 1: 2.0, 0: 5.5}[left]), dice.uniform(-2.4, 2.4), -0.9)
            bones += kit.place([cake(uneven(dice.uniform(0.25, 0.6), 24, 0.3, 2, at[0]), 0.14, larder.flesh(), 0.08)], at, (dice.uniform(-20, 20), dice.uniform(-20, 20), 0))
    whole = kit.place([*body, *head, fan, *bones], (-0.6, -0.4, z), (0, 0, -4))
    parts += whole
    parts += lemon(1.9, (7.6, 3.4, 1.7), (24, 0, 10)) + lemon(1.9, (5.4, 4.4, 1.9), (36, 0, -16))
    parts += sprig((-6.6, 4.6, 1.5), (0, 0, 8), 3) + sprig((-9.4, -2.6, 1.5), (0, 0, -40), 8, 2.6)
    for x, y in ((-3.0, 5.4), (-1.0, 5.6), (0.8, 5.2)):
        parts.append(kit.ball((x, y, 2.0), 1.0, larder.smooth_fat(0xC8281C, 0.6, 0.15), 4, (1, 1, 0.9)))
    return parts


def in_paper():
    """A pupusa as it is served: lying on a square of paper."""
    fold = [[(x, y, 0.12 + 0.5 * (max(abs(x), abs(y)) / 8.6) ** 6 + 0.12 * math.sin(x * 0.9 + y * 0.5)) for x in np.linspace(-8.2, 8.2, 30)] for y in np.linspace(-7.4, 7.4, 30)]
    sheet = kit.place([kit.skin(fold, larder.paper(0xEFE6D4, 0xD9A08A, 2.4, 0.16), closed=False)], turn=(0, 0, 14))
    return [*sheet, *kit.place([pupusa_whole()], (0.2, 0.2, 1.35))]


def pupusa_whole():
    return cake(uneven(7.1, 150, 0.05, 1.3, 2), 1.02, larder.masa(), 0.16, 0.35, 2, 26)


# Where the mouth has been at a pupusa: which way from its middle, how far out, and how much it took.
MOUTHFULS = ((2.05, 6.9, 3.7), (1.15, 6.0, 3.9), (2.7, 5.2, 4.0))


def pupusa(bites):
    """Held up in the hand by its lower edge: griddled corn dough round melted cheese and beans."""
    taken = [(out * math.cos(a), out * math.sin(a), size) for a, out, size in MOUTHFULS[:bites]]
    dough = bitten([pupusa_whole()], taken, larder.crumb(0xEBCB80))
    parts = list(dough)
    if bites:
        # The cheese has melted out past the dough on every bite.
        cheese = larder.smooth_fat(0xF4C652, 1.0, 0.2)
        parts += bitten([cake(uneven(6.5, 150, 0.08, 1.6, 4), 0.56, cheese, 0.25, seed=4, rings=26)], [(x * 1.015, y * 1.015, size * 0.8) for x, y, size in taken], cheese)
        dice = random.Random(bites)
        for n, (x, y, size) in enumerate(taken):
            for a in (-0.7, 0.05, 0.6):
                a, out = math.atan2(-y, -x) + a + dice.uniform(-0.2, 0.2), size * 0.84
                at = Vector((x + out * math.cos(a), y + out * math.sin(a), dice.uniform(0.1, 0.45)))
                if at.length < 6.6 and all((at.x - ox) ** 2 + (at.y - oy) ** 2 > (o * 0.8) ** 2 for ox, oy, o in taken[:n] + taken[n + 1:]):
                    parts.append(kit.ball(at, 0.46, larder.smooth_fat(0x5A2418, 0.4, 0.3), 3, (1.2, 0.9, 0.8)))
    return kit.place(parts, (0, 4.56, 5.44), (50, 0, -6))


def coconut():
    husk = [(0.01, 0.0), (2.6, 0.12), (4.7, 1.0), (6.2, 3.2), (6.7, 5.8), (6.2, 8.3), (5.0, 10.2), (3.0, 11.6), (0.01, 12.2)]
    # The machete's flat cuts slope in round the top, the last one straight across, and the water is reached through a round hole.
    slopes = turned([(12.9, -1.0), (4.1, 11.7)], larder.fibre(), 9, solid=True)
    slopes.data.shade_flat()
    hole = turned([(2.5, 10.2), (2.6, 14)], larder.smooth_fat(0xFBF8EE, 1.0), solid=True)
    parts = carve([turned([tuple(p)[:2] for p in smooth_line(husk, 6)], larder.husk(), 96, solid=True)], [("INTERSECT", slopes), ("DIFFERENCE", hole)])
    parts.append(turned([(3.0, 11.71), (2.45, 11.76), (2.5, 11.6)], larder.smooth_fat(0xFBF8EE, 1.0)))
    parts.append(turned([(0.01, 11.0), (2.2, 11.0), (2.5, 11.08)], larder.liquid(0xDCE6D6, 0xC4D6CC, 2.5, 0.3)))
    straw = [(p.x, p.y, p.z) for p in smooth_line([(0.6, -0.4, 10.6), (1.4, -0.3, 14.4), (2.0, -0.2, 17.2), (3.0, 0, 18.4), (5.2, 0.4, 19.4)], 6)]
    parts.append(kit.tube(straw, 0.42, larder.paper(0xF7F1E4, 0xD8433A, 1.3, -0.5)))
    top, foot = Vector((-5.6, 1.4, 19.2)), Vector((-1.5, 0.8, 11.0))
    parts.append(kit.tube([tuple(foot), tuple(top)], 0.14, larder.timber(0xC79A62), smooth=False))
    shade, sides = [], 10
    for k in range(sides):
        a, b = math.tau * k / sides, math.tau * (k + 1) / sides
        rows = []
        for s in (0.02, 0.35, 0.7, 1.0):
            row = []
            for t in (0, 0.25, 0.5, 0.75, 1):
                c = a + (b - a) * t
                row.append((4.3 * s * math.cos(c), 4.3 * s * math.sin(c), -2.0 * s ** 1.15 + 0.22 * s * math.sin(math.pi * t)))
            rows.append(row)
        shade.append(kit.skin(rows, larder.paper(0xF08A3C if k % 2 else 0xF6D9A0), closed=False))
        shade.append(kit.tube([(0, 0, -0.1), (4.3 * math.cos(a), 4.3 * math.sin(a), -2.1)], 0.07, larder.timber(0xB98A54), smooth=False))
    lean = (foot - top).to_track_quat("-Z", "Y").to_euler()
    parts += kit.place(shade, top, [math.degrees(v) for v in lean])
    return parts


# ---------- The hob ----------


def glow():
    """The ring of a glass hob switched on, a little wider than what stands on it."""
    return [turned([(0.01, 0.02), (4, 0.02), (9, 0.02)], larder.heat(8.7), 96)]


# ---------- Sheets ----------


def levels(make, count):
    return {f"level-{n}": (lambda n=n: make(n / count)) for n in range(count + 1)}


# Every sheet: its pictures, and which of them stand on something and throw a shadow there.
SHEETS = {
    "tea": (levels(teacup, 6), {"shade": lambda: teacup(0)}),
    "coffee": (levels(coffee, 6), {"shade": lambda: coffee(0)}),
    "toast": (
        {
            **{f"turn-{a}": (lambda a=a: turning(a)) for a in range(0, 360, 30)},
            **{f"spread-{n}": (lambda n=n: on_the_side(n / 5)) for n in range(6)},
            **{f"held-{n}": (lambda n=n: in_hand(n)) for n in range(4)},
            "jar": jar,
            "knife": lambda: knife(False),
            "knife-jam": lambda: knife(True),
        },
        {"shade": lambda: kit.place(on_the_side(0), (0, 0, THICK)), "jar-shade": jar},
    ),
    "soup": (
        {
            **levels(soup, 6),
            "ladle": lambda: ladle(False),
            "ladle-full": lambda: ladle(True),
            "ladle-in": lambda: [shaft(larder.steel(), 1)],
            "bubble": bubble,
            "root-0": floret,
            "root-1": lambda: coin_of_carrot((0, 0, 0), 2.0, (42, 10, 0), 6),
            "root-2": mushroom,
            "root-3": bok_choy,
            "root-4": pepper,
        },
        {"shade": lambda: soup(0)},
    ),
    "chowder": (levels(chowder, 6), {"shade": lambda: chowder(0)}),
    "fishcake": ({f"left-{n}": (lambda n=n: fishcakes(n / 2)) for n in range(7)}, {"shade": lambda: fishcakes(0)}),
    "grilled-fish": ({f"left-{n}": (lambda n=n: fish(n)) for n in range(4)}, {"shade": lambda: fish(0)}),
    "pupusa": ({"served": in_paper, **{f"held-{n}": (lambda n=n: pupusa(n)) for n in range(4)}}, {"shade": in_paper}),
    "coconut": ({"whole": coconut}, {"shade": coconut}),
    "hob": ({"glow": glow}, {}),
}


def light():
    """The rooms' own light: the big soft lamp over their open side, and their walls' glow."""
    sky.dome((0.62, 0.60, 0.62), 0.5)
    # The second is a window behind, there for what is wet or glazed to shine with.
    for at, power, color, size, mirrored in (((-3.0, -6.5, 7.5), 1500, (1.0, 0.87, 0.72), 2.6, False), ((-6.2, 3.6, 5.0), 60, (0.92, 0.96, 1.0), 3.0, True)):
        data = bpy.data.lights.new("lamp", "AREA")
        data.energy, data.color, data.size = power, color, size
        part = bpy.data.objects.new("lamp", data)
        part.location = at
        part.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
        part.visible_camera, part.visible_glossy = False, mirrored
        bpy.context.scene.collection.objects.link(part)
    bpy.context.scene.cycles.film_transparent_glass = True


def reflections():
    """What steel and glaze mirror: not the even glow everything is lit by, but a room with dark corners and bright windows."""
    tree = bpy.context.scene.world.node_tree
    nodes, links = tree.nodes, tree.links
    back = nodes["Background"]
    room = nodes.new("ShaderNodeTexNoise")
    room.inputs["Scale"].default_value, room.inputs["Detail"].default_value = 1.5, 1
    links.new(nodes.new("ShaderNodeTexCoord").outputs["Generated"], room.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    links.new(room.outputs[0], ramp.inputs[0])
    for element, (at, color) in zip(ramp.color_ramp.elements, ((0.4, (0.16, 0.13, 0.11, 1)), (0.62, (1.45, 1.36, 1.24, 1)))):
        element.position, element.color = at, color
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = tuple(back.inputs[0].default_value)
    links.new(nodes.new("ShaderNodeLightPath").outputs["Is Glossy Ray"], mix.inputs[0])
    links.new(ramp.outputs[0], mix.inputs[7])
    links.new(mix.outputs[2], back.inputs[0])


def clear():
    for part in [p for p in bpy.data.objects if p.type in ("MESH", "CURVE")]:
        bpy.data.objects.remove(part)


def framed(parts):
    """The picture that takes in all the parts, as its corner and size in world pixels from the origin."""
    deps = bpy.context.evaluated_depsgraph_get()
    at = np.array([tuple(part.matrix_world @ Vector(c)) for part in parts for c in part.evaluated_get(deps).bound_box])
    x, y = (at[:, 0] + at[:, 1]) * HALF_W, (at[:, 0] - at[:, 1]) * HALF_H - at[:, 2] * RISE
    left, top = math.floor(x.min()) - 1, math.floor(y.min()) - 1
    return left, top, math.ceil(x.max()) + 1 - left, math.ceil(y.max()) + 1 - top


def picture(make, samples, folder, shade):
    """One thing as a premultiplied picture and the world pixels it takes in, or only the shadow it throws on what it stands on."""
    clear()
    parts = kit.place(make(), turn=(0, 0, 45), scale=U)
    bpy.context.view_layer.update()
    box = framed(parts)
    if shade:
        x, y, w, h = box
        box = (x - 6, y - 2, w + 46, h + 14)
        floor = kit.box((0, 0, -0.05), (9, 9, 0.1), kit.paint(0xD8CCBC, 0.6), 0)
        floor.is_shadow_catcher = True
        for part in parts:
            part.visible_camera = False
    eye(box, 1)
    fine = SCALE * FINER
    shot = shoot(folder / "shot.webp", box[2] * fine, box[3] * fine, samples)
    if shot[..., 3].max() < 0.02:
        raise SystemExit(f"nothing to see in a picture of {len(parts)} parts")
    if shade:
        shot[..., :3] = 0
        shot[..., 3] *= SHADOW
        # Too faint to see, but wide enough to fill the sheet.
        shot[..., 3] = np.clip(shot[..., 3] - 0.02, 0, 1)
    return shot, box


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument("out", type=Path)
    ask.add_argument("sheets", nargs="*")
    ask.add_argument("--samples", type=int, default=160)
    asked = ask.parse_args(sys.argv[sys.argv.index("--") + 1:])
    asked.out.mkdir(parents=True, exist_ok=True)
    kit.reset()
    larder.forget()
    light()
    reflections()
    index = asked.out / "places.json"
    known = json.loads(index.read_text())["sheets"] if index.exists() else {}
    for name in asked.sheets or SHEETS:
        things, shades = SHEETS[name]
        with tempfile.TemporaryDirectory() as folder:
            shots = {}
            for key, make in [*things.items(), *shades.items()]:
                shots[key] = picture(make, asked.samples, Path(folder), key in shades)
        sheet, places = pack(smaller(shots, FINER), SCALE, columns=6)
        save(sheet, asked.out / f"{name}.webp", QUALITY)
        known[name] = dict(sorted(places.items()))
        print(f"[pantry] {name}: {sheet.shape[1]}x{sheet.shape[0]}, {len(places)} pictures", flush=True)
    index.write_text(json.dumps({"scale": SCALE, "sheets": dict(sorted(known.items()))}, separators=(",", ":"), default=float) + "\n")


if __name__ == "__main__":
    main()
