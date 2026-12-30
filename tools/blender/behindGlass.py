"""Renders what the street view shows behind windows: the back wall of every kind of room, what stands in the middle of it, and
the people in it.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/behindGlass.py -- RAW [--people FILE] [name ...]
    blender --background --factory-startup --python-exit-code 1 --python tools/blender/behindGlass.py -- RAW --pack OUT [name ...]

The first renders the named rooms (all of them if none is named) to the folder RAW, and the people that
tools/blender/townsfolk.ts wrote to FILE. The second lays them out on the sheets that roomSheets.ts reads.

A room is two tiles long and goes on for ever: what leaves it on one side comes back in on the other. Its back wall is the
plane y = 0, the street lies towards -y, and its floor is z = 0. People are 0.8 tiles tall.
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import goods  # noqa: E402
import kit  # noqa: E402
import machines  # noqa: E402
import stalls  # noqa: E402
import stoves  # noqa: E402
import tills  # noqa: E402
from furniture import blade, soft  # noqa: E402
from goods import Here, knob, lit, of, plastic, steel  # noqa: E402
from island_props import turned  # noqa: E402
from kit import ball, blend, box, drum, paint, place, skin, slab, torus, tube  # noqa: E402
from prints import Picture, ink_and_iron, last_keep, orbit_nine  # noqa: E402

# These have to agree with roomSheets.ts: a sheet's pixels, the tiles it covers, and how tall a home's room and a shop's are.
WIDE, HIGH, TILES = 640, 384, 2
HOME, SHOP = 0.86, 1.2
# One person's place on the people's sheets, in tiles, and how many there are to a sheet.
PERSON_WIDE, PERSON_HIGH, ACROSS = 0.5, 0.96, 4
# How much floor shows under their feet.
UNDERFOOT = 0.04
SAMPLES, QUALITY = 96, 78
# How far the eye looks down, in degrees, so that counters and shelves show their tops.
DOWNWARD = 7
# What gives light counts as fully lit from this brightness on.
FULL = 0.62
LEAST = 2 / 255
# How large the shops' goods, made for the walk-in rooms, are here.
SMALL = 0.5

WOOD, OAK, PALE, IRON, WHITE = 0x7A5236, 0x9A6B42, 0xC8A070, 0x2E2C30, 0xF2EEE4
BRIGHT = (0xD9685A, 0x4F8FA8, 0xE8C06A, 0x7A9A5C, 0x9A6A9A, 0xF2EAD8, 0xC87A3A, 0x3F6F9A)


def wood(color, way="wood"):
    return paint(color, 0.5, kind=way)


def cloth(color):
    return paint(color, 0.95, kind="cloth")


def glossy(color):
    return paint(color, 0.14, kind="varnish")


def mirror():
    return paint(0xD4E0E2, 0.12, 0.35, kind="varnish")


def shining(color, strength=1.0):
    return paint(color, 0.5, 0, strength)


def made(build, *args, **more):
    """What a builder that returns nothing has added to the scene."""
    before = set(bpy.data.objects)
    build(*args, **more)
    return [part for part in bpy.data.objects if part not in before]


# ---------- What rooms are made of ----------


def wall(high, color, kind="plaster", rough=0.85):
    return box((1, 0.05, high / 2), (TILES * 3, 0.1, high + 0.2), paint(color, rough, kind=kind), 0)


def skirting(color, high=0.05, x0=0.0, x1=2.0):
    box(((x0 + x1) / 2, -0.008, high / 2), (x1 - x0, 0.016, high), paint(color, 0.5), 0.003)


def panels(high, color, count, x0=0.0, x1=2.0):
    """Framed wooden panels along the foot of a wall, under a rail."""
    box(((x0 + x1) / 2, -0.005, high / 2), (x1 - x0, 0.01, high), wood(blend(color, 0, 0.18)), 0)
    step = (x1 - x0) / count
    for i in range(count):
        x = x0 + (i + 0.5) * step
        box((x, -0.014, high * 0.5), (step * 0.66, 0.012, high * 0.62), wood(color, "post"), 0.006)
    for i in range(count + 1):
        box((x0 + i * step, -0.014, high / 2), (step * 0.2, 0.016, high), wood(color, "post"), 0.003)
    for z, h in ((high * 0.06, high * 0.12), (high * 0.93, high * 0.12)):
        box(((x0 + x1) / 2, -0.015, z), (x1 - x0, 0.018, h), wood(color), 0.003)
    box(((x0 + x1) / 2, -0.02, high), (x1 - x0, 0.04, 0.02), wood(blend(color, 0xFFFFFF, 0.1)), 0.006)


def bay(x0, x1, levels, color, deep=0.17, top=None, back=None):
    """Shelves between two uprights; returns the height goods stand at on each."""
    top = top if top is not None else levels[-1] + 0.2
    if back is not None:
        box(((x0 + x1) / 2, -0.004, top / 2), (x1 - x0, 0.008, top), wood(back, "post"), 0)
    for x in (x0, x1):
        box((x, -deep / 2, top / 2), (0.022, deep, top), wood(color, "post"), 0.003)
    for z in levels:
        box(((x0 + x1) / 2, -deep / 2, z - 0.01), (x1 - x0, deep, 0.02), wood(color), 0.003)
    return levels


def fill(rng, x0, x1, make, gap=0.012):
    """Sets things side by side from x0 on; `make(x)` puts one at its left edge and says how wide it is."""
    x = x0
    while x < x1 - 0.03:
        x += make(x, x1 - x) + rng.uniform(0.3, 1.4) * gap


def books(rng, x0, x1, z, y=-0.075, tall=0.12):
    tones = (0x7A2A2A, 0x2F4A3A, 0x5A3A24, 0x2A3A5A, 0x8A6A3A, 0xC8B890, 0xB8583A, 0x3F6F78, 0x4A3A5A)

    def one(x, room):
        w, h = rng.uniform(0.012, 0.028), tall * rng.uniform(0.72, 1.0)
        tone = rng.choice(tones)
        lean = rng.uniform(4, 11) if rng.random() < 0.06 else 0
        box((x + w / 2 + lean * 0.0009, y, z + h / 2), (w, 0.09, h), paint(tone, 0.6, kind="leather"), 0.003, (0, lean, 0))
        for t in (0.2, 0.78):
            box((x + w / 2, y - 0.0455, z + h * t), (w * 0.9, 0.001, 0.004), paint(0xD8B45A, 0.4, 0.8), 0)
        return w + lean * 0.0018
    fill(rng, x0, x1, one, 0.002)


def tin(rng, x, y, z, color=None):
    r, h = rng.uniform(0.026, 0.034), rng.uniform(0.065, 0.095)
    color = color if color is not None else rng.choice(BRIGHT)
    parts = [drum((x + r, y, z + h / 2), r, h, paint(0xC8CCD0, 0.25, 1), sides=24, bevel=0.002), drum((x + r, y, z + h / 2), r * 1.012, h * 0.82, paint(color, 0.5, kind="paper"), sides=24)]
    parts.append(drum((x + r, y, z + h * 0.52), r * 1.02, h * 0.3, paint(blend(color, 0xFFFFFF, 0.72), 0.5, kind="paper"), sides=24))
    return r * 2


def jar(rng, x, y, z, color=None, size=None):
    size = size or rng.uniform(0.55, 0.75)
    made(stalls.jar, (x + 0.056 * size, y, z), color if color is not None else rng.choice((0xB8482A, 0xD8A03A, 0x6A8A3A, 0x7A3A4A, 0xE8D8A8)), size)
    return 0.112 * size


def bottle(rng, x, y, z, color=None, size=None):
    size = size or rng.uniform(0.62, 0.86)
    made(stalls.bottle, (x + 0.037 * size, y, z), color if color is not None else rng.choice((0x2F5A3A, 0x6A3A1E, 0x8AA8B0, 0xB8782A, 0x5A1E2A)), size)
    return 0.074 * size


def packet(rng, x, y, z, color=None):
    w, h = rng.uniform(0.045, 0.08), rng.uniform(0.09, 0.14)
    color = color if color is not None else rng.choice(BRIGHT)
    box((x + w / 2, y, z + h / 2), (w, 0.04, h), paint(color, 0.55, kind="paper"), 0.003, (0, 0, rng.uniform(-6, 6)))
    box((x + w / 2, y - 0.022, z + h * 0.62), (w * 0.78, 0.002, h * 0.3), paint(blend(color, 0xFFFFFF, 0.75), 0.55, kind="paper"), 0, (0, 0, 0))
    return w


def groceries(rng, x0, x1, z, y=-0.09, kinds=(tin, jar, bottle, packet)):
    """A shelf of goods in runs of a kind, two deep."""
    x = x0
    while x < x1 - 0.05:
        kind, tone = rng.choice(kinds), rng.choice(BRIGHT)
        for _ in range(rng.choice((2, 3, 3, 4))):
            if x > x1 - 0.07:
                break
            color = tone if kind in (tin, packet) else None
            kind(rng, x + 0.006, y + 0.055, z, color)
            x += kind(rng, x, y, z, color) + 0.006
        x += 0.014


def crate(x, y, z, w, d, h, color=PALE):
    slats = 3
    for i in range(slats):
        for s in (-1, 1):
            box((x, y + s * d / 2, z + (i + 0.5) * h / slats), (w, 0.01, h / slats * 0.8), wood(color), 0.002)
            box((x + s * w / 2, y, z + (i + 0.5) * h / slats), (0.01, d, h / slats * 0.8), wood(color), 0.002)
    box((x, y, z + 0.006), (w, d, 0.012), wood(color), 0)


def heap(rng, x, y, z, w, d, color, r, count, shape=(1, 1, 0.92)):
    """Fruit or the like heaped in a crate."""
    skin_ = paint(color, 0.32, kind="wax")
    other = paint(blend(color, 0xF0D060, 0.25), 0.32, kind="wax")
    for i in range(count):
        u, v = rng.uniform(-1, 1), rng.uniform(-1, 1)
        lift = r * 1.2 * (1 - max(abs(u), abs(v)) ** 2)
        ball((x + u * (w / 2 - r), y + v * (d / 2 - r), z + lift * rng.uniform(0.6, 1.2)), r * rng.uniform(0.88, 1.1), skin_ if i % 4 else other, 3, shape)


def pendant(x, y, z, high, color, wide=0.075, warm=0xFFE2A8):
    """A lamp on a cord from the ceiling."""
    tube([(x, y, high + 0.05), (x, y, z + 0.05)], 0.0035, paint(IRON, 0.7), smooth=False)
    turned([(0.012, z + 0.06), (0.02, z + 0.05), (wide, z), (wide * 0.97, z - 0.001), (0.018, z + 0.045)], glossy(color), 40)
    ball((x, y, z + 0.004), 0.021, shining(warm, 2.6), 3)
    for part in list(bpy.context.scene.objects)[-2:-1]:
        part.matrix_world = Matrix.Translation((x, y, 0)) @ part.matrix_world


def framed(picture, x, z, wide, high, color, y=-0.006, edge=0.022):
    """A picture in a frame on the wall."""
    parts = picture.parts if isinstance(picture, Picture) else picture
    place(parts, (x, y - 0.012, z))
    for s in (-1, 1):
        box((x + s * (wide + edge) / 2, y - 0.008, z), (edge, 0.022, high + edge * 2), wood(color, "post"), 0.004)
        box((x, y - 0.008, z + s * (high + edge) / 2), (wide + edge * 2, 0.022, edge), wood(color), 0.004)


def landscape(wide, high, seed):
    """A small painting of hills, water and a low sun."""
    rng = random.Random(seed)
    skies = ((0xF2C68A, 0xE89A6A, 0x5A6A8A), (0xBFD8E0, 0x8AB0C0, 0x4F7A5A), (0xE8D8B8, 0xC8A890, 0x6A5A7A))[seed % 3]
    pic = Picture(wide, high, "plastic")
    for i in range(6):
        pic.rect(0, 1 - (i + 1) / 9, 1, 1 / 8, blend(skies[1], skies[0], i / 5))
    pic.disc(rng.uniform(0.25, 0.75), 0.56, 0.07, 0xFFF0C8)
    for k in range(3):
        base = 0.46 - k * 0.12
        ridge = [(u / 14, base + 0.09 * math.sin(u * 0.9 + seed + k * 2) + 0.04 * math.sin(u * 2.3 + k)) for u in range(15)]
        pic.poly([(0, 0), *ridge, (1, 0)] if k == 2 else [(0, 0), *ridge, (1, 0)], blend(skies[2], 0x1E2A2A, 0.16 * k))
    pic.rect(0, 0, 1, 0.14, blend(skies[1], 0x2A4A5A, 0.55))
    return pic


def abstract(wide, high, seed):
    rng = random.Random(seed)
    pic = Picture(wide, high, "plastic")
    pic.rect(0, 0, 1, 1, 0xF0E8D8)
    for _ in range(5):
        color = rng.choice((0xC85A3A, 0x2F5A6A, 0xE0A83A, 0x8A9A7A, 0x2A2A30))
        if rng.random() < 0.5:
            pic.disc(rng.uniform(0.2, 0.8), rng.uniform(0.2, 0.8), rng.uniform(0.1, 0.24), color)
        else:
            u, v = rng.uniform(0, 0.6), rng.uniform(0, 0.6)
            pic.rect(u, v, rng.uniform(0.15, 0.4), rng.uniform(0.1, 0.4), color)
    return pic


def pot_plant(x, y, z, seed, size=1.0, pot=0xB8643C):
    rng = random.Random(seed)
    parts = [turned([(0.001, 0.0), (0.055, 0.0), (0.075, 0.11), (0.08, 0.115), (0.08, 0.13), (0.07, 0.13), (0.066, 0.115), (0.001, 0.115)], paint(pot, 0.7, kind="plaster"), 32)]
    broad = seed % 2 == 0
    for i in range(24 if broad else 38):
        turn, r = i * 2.399 + rng.uniform(-0.2, 0.2), rng.uniform(0, 0.03)
        color = rng.choice((0x3A6E3C, 0x4A8246, 0x2F6236) if broad else (0x6A9444, 0x557F3A, 0x7FA552))
        parts.append(blade((math.cos(turn) * r, math.sin(turn) * r, 0.11), turn, rng.uniform(0.2, 0.36), rng.uniform(0.05, 0.075) if broad else rng.uniform(0.014, 0.022), rng.uniform(4, 36), rng.uniform(50, 105), of("leaf", color), 12, 0.22))
    return place(parts, (x, y, z), scale=size)


def cushion(x, y, z, wide, deep, thick, color, seed=0.0, finish="fabric", turn=(0, 0, 0)):
    return place([soft(Here, (-wide / 2, wide / 2), (-deep / 2, deep / 2), (0, thick), color, finish, 0.24, 0.12, 0.004, seed, 26)], (x, y, z), turn)


def counter(x0, x1, y, high, color, top=0xD8C4A0, deep=0.16, count=5):
    """A panelled counter seen from the customers' side."""
    box(((x0 + x1) / 2, y, high / 2), (x1 - x0, deep, high), wood(blend(color, 0, 0.2), "post"), 0.004)
    step = (x1 - x0) / count
    for i in range(count):
        box((x0 + (i + 0.5) * step, y - deep / 2 - 0.004, high * 0.52), (step * 0.8, 0.012, high * 0.72), wood(color, "post"), 0.006)
    box(((x0 + x1) / 2, y - deep / 2 - 0.004, 0.025), (x1 - x0, 0.014, 0.05), wood(blend(color, 0, 0.35)), 0.002)
    box(((x0 + x1) / 2, y, high + 0.012), (x1 - x0 + 0.03, deep + 0.04, 0.026), wood(top), 0.006)
    return high + 0.025


def table(x, y, high, wide, deep, color, legs=IRON):
    box((x, y, high - 0.012), (wide, deep, 0.024), wood(color), 0.005)
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube([(x + sx * (wide / 2 - 0.03), y + sy * (deep / 2 - 0.02), high - 0.02), (x + sx * (wide / 2 - 0.018), y + sy * (deep / 2 - 0.012), 0)], 0.008, paint(legs, 0.4, 0.8), smooth=False)
    return high


def chair(x, y, color, turn=0.0, seat=0.23, back=0.46):
    dark = wood(color, "post")
    parts = [box((0, 0, seat), (0.17, 0.16, 0.018), wood(color), 0.006)]
    parts += [tube([(sx * 0.07, sy * 0.065, seat), (sx * 0.08, sy * 0.076, 0)], 0.009, dark, smooth=False) for sx in (-1, 1) for sy in (-1, 1)]
    parts += [tube([(sx * 0.07, 0.07, seat), (sx * 0.072, 0.09, back)], 0.009, dark, smooth=False) for sx in (-1, 1)]
    parts += [box((0, 0.082, back - 0.03), (0.16, 0.014, 0.05), wood(color), 0.006), box((0, 0.076, back - 0.11), (0.14, 0.01, 0.025), wood(color), 0.004)]
    return place(parts, (x, y, 0), (0, 0, turn))


def neon(points, color, z=0.0, y=-0.02, thick=0.0075):
    tube([(x, y, v + z) for x, v in points], thick, shining(color, 3.2))


def rail(x0, x1, y, z, high=None):
    metal = paint(0xB8BCC2, 0.22, 1)
    tube([(x0, y, z), (x1, y, z)], 0.007, metal, smooth=False)
    if high is None:
        for x in (x0, x1):
            tube([(x, y, z), (x, y, 0.0)], 0.008, metal, smooth=False)
            tube([(x, y - 0.06, 0.008), (x, y + 0.06, 0.008)], 0.008, metal, smooth=False)


def garment(x, y, z, color, long, wide, seed, sleeves=True, turn=0.0, finish="wool"):
    """A shirt, jacket or robe on a hanger, its hook at the rail; `turn` 90 hangs it edge on."""
    rng, rows, n = random.Random(seed), [], 44
    for i in range(16):
        t = i / 15
        half = wide * (0.16 + 0.34 * min(1, t * 5) ** 0.7) * (1 + 0.1 * t)
        deep = 0.028 + 0.012 * t
        rows.append([((half * math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a))) * (1 + 0.03 * math.sin(a * 5 + seed) * t), deep * math.sin(a) * (1 + 0.55 * t * math.sin(a * 9 + seed * 3)), -0.03 - long * t + 0.006 * math.sin(a * 4 + seed) * t) for a in np.linspace(0, math.tau, n, endpoint=False)])
    parts = [skin(rows, of(finish, color))]
    if sleeves:
        for s in (-1, 1):
            arm = []
            for i in range(10):
                t = i / 9
                cx, cz, r = s * (wide * 0.42 + 0.055 * t), -0.05 - long * 0.62 * t, 0.026 - 0.004 * t
                arm.append([(cx + r * math.cos(a), r * 0.8 * math.sin(a) - 0.008, cz + 0.25 * r * s * math.cos(a)) for a in np.linspace(0, math.tau, 18, endpoint=False)])
            parts.append(skin(arm, of(finish, blend(color, 0, 0.06)), caps=True))
        parts.append(box((0, -0.033, -0.03 - long * 0.5), (0.004, 0.004, long * 0.9), of(finish, blend(color, 0, 0.35)), 0))
    parts += [tube([(-wide * 0.3, 0, -0.045), (0, 0, -0.02), (wide * 0.3, 0, -0.045)], 0.006, wood(PALE)), tube([(0, 0, -0.02), (0, 0, 0.004), (0.01, 0, 0.012), (0.012, 0, 0.004)], 0.003, paint(0xB8BCC2, 0.2, 1))]
    return place(parts, (x, y, z), (0, 0, turn + rng.uniform(-4, 4)))


# ---------- Homes, one tile long each ----------


def living_room(x, rng):
    box((x + 0.5, -0.001, HOME / 2), (1, 0.004, HOME), paint(0xD8C4A0, 0.9, kind="plaster"), 0)
    skirting(0xF0E8D8, 0.045, x, x + 1)
    levels = (0.05, 0.21, 0.37, 0.53)
    bay(x + 0.06, x + 0.46, levels, 0x6B4A32, 0.13, 0.69, 0x5A3E2A)
    for k, z in enumerate(levels):
        if k == 2:
            books(rng, x + 0.08, x + 0.25, z)
            pot_plant(x + 0.35, -0.07, z, 7, 0.32)
        else:
            books(rng, x + 0.08, x + 0.44, z)
    place([tills.dome(0.03, 0.03, glossy(0x4A6A7A), 0.0)], (x + 0.16, -0.07, 0.69))
    framed(landscape(0.3, 0.2, 1), x + 0.74, 0.56, 0.3, 0.2, 0xB8924A)
    # A floor lamp with a cloth shade, lit.
    tube([(x + 0.55, -0.1, 0), (x + 0.55, -0.1, 0.56)], 0.006, paint(0xB8924A, 0.25, 1), smooth=False)
    drum((x + 0.55, -0.1, 0.008), 0.05, 0.014, paint(0xB8924A, 0.25, 1))
    drum((x + 0.55, -0.1, 0.61), 0.068, 0.11, shining(0xFFDCA0, 1.15), top=0.046, sides=36)


def kitchen(x, rng):
    box((x + 0.5, -0.001, HOME / 2), (1, 0.004, HOME), paint(0xE8E0CC, 0.85, kind="plaster"), 0)
    for i in range(16):
        for k in range(4):
            box((x + (i + 0.5) / 16, -0.006, 0.36 + (k + 0.5) * 0.05), (0.059, 0.008, 0.047), glossy(blend(0x7FA8A0, 0xFFFFFF, rng.uniform(0.1, 0.45))), 0.003)
    for i in range(4):
        cx = x + (i + 0.5) / 4
        box((cx, -0.09, 0.16), (0.24, 0.17, 0.3), paint(0x5F7F78, 0.45), 0.004)
        box((cx, -0.178, 0.17), (0.2, 0.01, 0.23), paint(0x6A8C84, 0.45), 0.005)
        ball((cx + 0.075, -0.19, 0.25), 0.008, paint(0xC8A050, 0.25, 1), 2)
        if i != 1:
            box((cx, -0.07, 0.72), (0.24, 0.13, 0.22), paint(0x5F7F78, 0.45), 0.004)
            box((cx, -0.138, 0.72), (0.2, 0.01, 0.18), paint(0x6A8C84, 0.45), 0.005)
            ball((cx + 0.075, -0.15, 0.66), 0.008, paint(0xC8A050, 0.25, 1), 2)
    box((x + 0.5, -0.095, 0.325), (1, 0.2, 0.022), paint(0xD8D0C4, 0.25, kind="stone"), 0.004)
    # The cooker's hood over it, and a kettle and a pot.
    place([slab([(-0.12, 0), (0.12, 0), (0.05, 0.12), (0.05, 0.3), (-0.05, 0.3), (-0.05, 0.12)], 0.12, paint(0xC8CCD0, 0.2, 1), 0.003)], (x + 0.375, -0.07, 0.6))
    place(stoves.kettle(), (x + 0.42, -0.1, 0.34), scale=0.5)
    place(stoves.pot() + stoves.lid(), (x + 0.32, -0.08, 0.34), scale=0.42)
    for k in range(3):
        jar(rng, x + 0.62 + k * 0.07, -0.07, 0.337, None, 0.55)
    tube([(x + 0.83, -0.03, 0.34), (x + 0.83, -0.03, 0.44), (x + 0.83, -0.08, 0.46), (x + 0.83, -0.11, 0.43)], 0.007, paint(0xC8CCD0, 0.15, 1))
    for k in range(3):
        drum((x + 0.06 + k * 0.05, -0.05, 0.39 + k * 0.004), 0.034, 0.006, glossy(0xF2F0E8), sides=32, turn=(78, 0, 0))


def bedroom(x, rng):
    box((x + 0.5, -0.001, HOME / 2), (1, 0.004, HOME), paint(0xB8C4C8, 0.9, kind="plaster"), 0)
    skirting(0xF0F0EA, 0.045, x, x + 1)
    # The bed from its foot, its padded head to the wall.
    mid = x + 0.52
    for i in range(5):
        cushion(mid + (i - 2) * 0.105, -0.05, 0.27, 0.105, 0.24, 0.05, 0x8A6A78, i * 1.3, "fabric", (90, 0, 0))
    box((mid, -0.24, 0.1), (0.54, 0.36, 0.1), wood(0x6B4A32), 0.008)
    cushion(mid, -0.24, 0.13, 0.54, 0.38, 0.09, 0xF0ECE4, 2.0, "linen")
    for s in (-1, 1):
        cushion(mid + s * 0.13, -0.12, 0.2, 0.22, 0.12, 0.09, 0xF6F2EA, 3.0 + s, "linen", (24, 0, s * 3))
    cushion(mid, -0.3, 0.16, 0.57, 0.3, 0.085, 0x4F6F86, 5.0, "quilt")
    for s, on in ((-1, True), (1, False)):
        cx = mid + s * 0.36
        box((cx, -0.08, 0.1), (0.13, 0.13, 0.2), wood(0x8A5E3A, "post"), 0.006)
        box((cx, -0.147, 0.12), (0.1, 0.008, 0.07), wood(0x9A6E48), 0.003)
        drum((cx, -0.08, 0.24), 0.012, 0.09, glossy(0xE8DCC8), sides=18)
        drum((cx, -0.08, 0.31), 0.05, 0.075, shining(0xFFDCA8, 1.1) if on else cloth(0xE8DCC8), top=0.034, sides=32)
    framed(abstract(0.17, 0.23, 4), mid - 0.12, 0.63, 0.17, 0.23, 0x2A2A2E)
    framed(abstract(0.17, 0.23, 9), mid + 0.12, 0.63, 0.17, 0.23, 0x2A2A2E)


def study(x, rng):
    box((x + 0.5, -0.001, HOME / 2), (1, 0.004, HOME), paint(0x8FA08A, 0.9, kind="plaster"), 0)
    skirting(0xF0ECE0, 0.045, x, x + 1)
    top = table(x + 0.42, -0.12, 0.31, 0.66, 0.2, 0xA87848)
    place(goods.laptop(rng, 0xC0C4CA), (x + 0.32, -0.13, top), (0, 0, 8), 0.62)
    box((x + 0.55, -0.08, top + 0.12), (0.24, 0.012, 0.145), plastic(0x1E2024), 0.004)
    pic = Picture(0.225, 0.13, "display")
    pic.rect(0, 0, 1, 1, 0x122034)
    pic.ribbon([(0.05, 0.25), (0.2, 0.42), (0.34, 0.33), (0.52, 0.6), (0.68, 0.52), (0.95, 0.85)], 0.02, 0x5FE08A, 0.02)
    for i in range(5):
        pic.rect(0.06, 0.9 - i * 0.06, 0.16 + 0.05 * (i % 3), 0.025, 0x8AA0C0)
    place(pic.parts, (x + 0.55, -0.0875, top + 0.12))
    box((x + 0.55, -0.08, top + 0.025), (0.02, 0.02, 0.05), plastic(0x1E2024), 0.002)
    box((x + 0.55, -0.09, top + 0.004), (0.09, 0.06, 0.008), plastic(0x1E2024), 0.002)
    # An angled lamp, lit.
    tube([(x + 0.14, -0.1, top), (x + 0.12, -0.1, top + 0.14), (x + 0.21, -0.12, top + 0.23)], 0.005, paint(0xC85A3A, 0.4), smooth=False)
    drum((x + 0.22, -0.13, top + 0.215), 0.034, 0.045, paint(0xC85A3A, 0.35), top=0.014, sides=28, turn=(0, 28, 0))
    ball((x + 0.213, -0.13, top + 0.2), 0.02, shining(0xFFE2A8, 2.6), 3)
    for z in (0.62, 0.76):
        box((x + 0.42, -0.06, z), (0.7, 0.12, 0.016), wood(0xA87848), 0.003)
        books(rng, x + 0.1, x + 0.1 + rng.uniform(0.34, 0.5), z + 0.008, -0.06, 0.1)
    pot_plant(x + 0.7, -0.06, 0.628, 11, 0.34, 0xE8E0D0)
    pot_plant(x + 0.89, -0.12, 0, 6, 1.35, 0xE0D8C8)


def music_room(x, rng):
    box((x + 0.5, -0.001, HOME / 2), (1, 0.004, HOME), paint(0xC88A6A, 0.9, kind="plaster"), 0)
    skirting(0xF0E4D0, 0.045, x, x + 1)
    # An upright piano, its lid up and music on the stand.
    black = glossy(0x2A1E1A)
    mid = x + 0.36
    box((mid, -0.07, 0.24), (0.56, 0.13, 0.46), black, 0.006)
    box((mid, -0.16, 0.27), (0.56, 0.1, 0.03), black, 0.005)
    box((mid, -0.172, 0.288), (0.5, 0.07, 0.008), glossy(0xF4F0E4), 0.001)
    for i in range(24):
        if i % 7 not in (2, 6):
            box((mid - 0.24 + i * 0.0208, -0.155, 0.296), (0.009, 0.04, 0.01), glossy(0x16141A), 0.001)
    for i in range(24):
        box((mid - 0.25 + i * 0.0208, -0.172, 0.2925), (0.0012, 0.07, 0.0012), plastic(0x8A8478), 0)
    for s in (-1, 1):
        box((mid + s * 0.265, -0.16, 0.13), (0.03, 0.09, 0.26), black, 0.004)
        box((mid + s * 0.055, -0.14, 0.38), (0.1, 0.004, 0.13), paint(0xF6F0E0, 0.7, kind="paper"), 0, (-14, 0, 0))
        for k in range(5):
            box((mid + s * 0.055, -0.1445 - 0.0, 0.34 + k * 0.02), (0.08, 0.002, 0.0025), plastic(0x4A4A50), 0, (-14, 0, 0))
    place(goods.speaker(rng, 0x8A5E3A), (mid - 0.18, -0.07, 0.47), scale=0.45)
    pot_plant(mid + 0.17, -0.07, 0.47, 5, 0.5, 0x4A6A7A)
    framed(orbit_nine(0.17, 0.24).parts, x + 0.8, 0.62, 0.17, 0.24, 0x2A2A2E)
    # A guitar on its stand.
    body = []
    for t in np.linspace(0, math.tau, 60, endpoint=False):
        r = 0.075 * (1 + 0.2 * math.cos(2 * t) - 0.13 * math.sin(t))
        body.append((r * math.cos(t), r * math.sin(t) * 1.25))
    guitar = [slab(body, 0.035, glossy(0xC8843A), 0.005), drum((0, -0.019, 0.02), 0.024, 0.002, plastic(0x1E1614), turn=(90, 0, 0)), box((0, -0.014, 0.2), (0.02, 0.014, 0.25), wood(0x3A2418, "post"), 0.003), box((0, -0.01, 0.345), (0.032, 0.012, 0.055), wood(0x3A2418, "post"), 0.004), box((0, -0.02, -0.045), (0.05, 0.006, 0.012), wood(0x3A2418), 0.002)]
    place(guitar, (x + 0.8, -0.1, 0.13), (-8, 4, 0))


def dining_room(x, rng):
    box((x + 0.5, -0.001, HOME / 2), (1, 0.004, HOME), paint(0x5F7488, 0.9, kind="plaster"), 0)
    panels(0.3, 0xE4DCCC, 5, x, x + 1)
    # A dresser with plates on its shelves.
    pale = 0xD8CDB8
    box((x + 0.34, -0.09, 0.15), (0.5, 0.17, 0.3), wood(pale, "post"), 0.005)
    for s in (-1, 1):
        box((x + 0.34 + s * 0.122, -0.178, 0.14), (0.2, 0.01, 0.2), wood(blend(pale, 0xFFFFFF, 0.2), "post"), 0.005)
        ball((x + 0.34 + s * 0.035, -0.19, 0.16), 0.008, paint(0x8A6A3A, 0.3, 1), 2)
    bay(x + 0.11, x + 0.57, (0.44, 0.6), pale, 0.1, 0.77, 0xB8A890)
    for k, z in enumerate((0.3, 0.44, 0.6)):
        for i in range(5):
            cx = x + 0.165 + i * 0.09
            if (i + k) % 5 == 3:
                made(stalls.cup, (cx, -0.055, z), 0x4F7A98, 0.62)
            else:
                rim = rng.choice((0x3F6A98, 0x3F6A98, 0xB8503A))
                place([turned([(0.001, 0.0), (0.024, 0.0), (0.041, 0.007), (0.0405, 0.01), (0.022, 0.003), (0.001, 0.003)], glossy(0xF4F2EA), 36), torus((0, 0, 0.0085), 0.036, 0.0022, glossy(rim), sides=36)], (cx, -0.035, z + 0.043), (76, 0, 0))
    framed(landscape(0.22, 0.26, 2), x + 0.8, 0.58, 0.22, 0.26, 0xC8A050)


HOMES = {"home-1": (living_room, kitchen), "home-2": (bedroom, study), "home-3": (music_room, dining_room)}


def armchair(x, color, turn, seed):
    parts = cushion(0, 0, 0.1, 0.25, 0.22, 0.12, color, seed) + cushion(0, 0.1, 0.12, 0.27, 0.32, 0.08, color, seed + 1, turn=(78, 0, 0))
    parts += [p for s in (-1, 1) for p in cushion(s * 0.15, 0, 0.1, 0.075, 0.25, 0.19, color, seed + 2 + s)]
    parts += [tube([(sx * 0.12, sy * 0.09, 0.11), (sx * 0.13, sy * 0.1, 0)], 0.009, wood(0x5A3A24, "post"), smooth=False) for sx in (-1, 1) for sy in (-1, 1)]
    place(parts, (x, 0, 0), (0, 0, turn))


def home_middle(name, rng):
    if name == "home-1":
        armchair(0.76, 0x3F6A6A, 152, 3)
        top = table(1.5, 0, 0.3, 0.5, 0.26, 0xB88A58, 0x6A4A34)
        chair(1.16, 0.02, 0x8A5E3A, -88)
        chair(1.85, -0.02, 0x8A5E3A, 86)
        place([turned([(0.001, 0), (0.06, 0.004), (0.1, 0.035), (0.096, 0.036), (0.055, 0.01), (0.001, 0.008)], glossy(0xE8E0D0), 40)], (1.5, 0, top))
        for i in range(7):
            t = i * 2.4
            ball((1.5 + 0.045 * math.cos(t) * (i > 0), 0.03 * math.sin(t) * (i > 0), top + 0.035 + 0.018 * (i == 0)), 0.026, paint((0xD8642A, 0xC83A2A, 0xD8B03A)[i % 3], 0.35, kind="wax"), 3)
        pendant(1.5, 0, 0.66, HOME, 0xC85A3A, 0.085)
    elif name == "home-2":
        pot_plant(0.14, 0, 0, 8, 1.2, 0x7A8A8A)
        chair(1.4, 0, 0x3A3A40, 170, 0.22, 0.5)
    else:
        drum((0.36, 0, 0.19), 0.085, 0.03, paint(0x7A2A2A, 0.6, kind="leather"), sides=36, bevel=0.01)
        for i in range(3):
            t = i * math.tau / 3 + 0.4
            tube([(0.36, 0, 0.18), (0.36 + 0.09 * math.cos(t), 0.09 * math.sin(t), 0)], 0.009, wood(0x2A1E1A, "post"), smooth=False)
        drum((1.62, 0, 0.3), 0.2, 0.02, wood(0x8A5E3A), sides=56, bevel=0.005)
        drum((1.62, 0, 0.15), 0.022, 0.3, wood(0x8A5E3A, "post"), sides=20)
        drum((1.62, 0, 0.012), 0.1, 0.022, wood(0x8A5E3A), top=0.05, sides=32)
        chair(1.32, 0, 0xD8CDB8, -84)
        chair(1.92, 0, 0xD8CDB8, 88)
        place([turned([(0.001, 0), (0.028, 0), (0.036, 0.04), (0.018, 0.085), (0.024, 0.1), (0.02, 0.1), (0.001, 0.08)], glossy(0x4F7A98), 30)], (1.62, 0, 0.31))
        for i in range(11):
            t = i * 2.4
            tip = (1.62 + 0.055 * math.cos(t) * (0.3 + i / 11), 0.05 * math.sin(t), 0.47 + 0.03 * math.sin(i * 1.7))
            tube([(1.62, 0, 0.39), tip], 0.002, of("leaf", 0x5A7A3A), smooth=False)
            ball(tip, 0.018, paint((0xF2C84A, 0xF4F0E4, 0xE88A9A)[i % 3], 0.6), 2, (1, 1, 0.8))
        pendant(1.62, 0, 0.64, HOME, 0x2F4A5A, 0.09)


# ---------- Shops ----------


def goods_back(rng):
    wall(SHOP, 0xDCCBAA)
    levels = (0.07, 0.27, 0.47, 0.67, 0.87)
    for k in range(3):
        x0, x1 = k * 2 / 3 + 0.01, (k + 1) * 2 / 3 - 0.01
        bay(x0, x1, levels, 0x6B4A32, 0.17, 1.04, 0x4E3624)
        for i, z in enumerate(levels):
            if i == 0:
                w = (x1 - x0) / 2
                for s in range(2):
                    crate(x0 + (s + 0.5) * w, -0.09, z, w - 0.04, 0.14, 0.07)
                    heap(rng, x0 + (s + 0.5) * w, -0.09, z + 0.045, w - 0.05, 0.13, rng.choice((0xC8A060, 0xD8782A, 0xA83A2A, 0x7A9A3A, 0xE0C04A)), 0.021, 46)
            else:
                groceries(rng, x0 + 0.025, x1 - 0.02, z)
    box((1, -0.09, 1.05), (2, 0.2, 0.03), wood(0x6B4A32), 0.006)
    for k in range(6):
        x = 0.17 + k / 3
        basket = [[((0.055 + 0.02 * t) * math.cos(a), (0.045 + 0.015 * t) * math.sin(a), 0.07 * t) for a in np.linspace(0, math.tau, 40, endpoint=False)] for t in np.linspace(0, 1, 8)]
        place([skin(basket, paint((0xB88A4A, 0x9A7040)[k % 2], 0.85, kind="wood")), torus((0, 0, 0.07), 0.068, 0.006, paint(0x9A7040, 0.8))], (x, -0.1, 1.065))


def goods_middle(rng):
    top = counter(0.12, 1.04, 0, 0.34, 0x7A5236)
    place(tills.brass_register(), (0.86, 0, top), (0, 0, 180), 0.46)
    for k in range(4):
        jar(rng, 0.17 + k * 0.095, -0.02, top, (0xD8443A, 0xF0C24A, 0x7ABF6A, 0xE88AB0)[k], 0.72)
    place(goods.boxed(rng, 0x4F8FA8), (0.62, 0, top), (0, 0, 14), 0.42)
    # Fruit and vegetables on a stepped stand.
    for row, (y, z) in enumerate(((0.07, 0.24), (-0.06, 0.13))):
        for i, color in enumerate(((0xD8A02A, 0xC8321E, 0x6A9A3A), (0xE0761E, 0x7A3A6A, 0xD8C04A))[row]):
            x = 1.34 + i * 0.2
            place(crate_parts(x, y, z, 0.19, 0.13, 0.055), (0, 0, 0))
            heap(rng, x, y, z + 0.035, 0.18, 0.12, color, 0.022, 40)
    for x in (1.23, 1.85):
        box((x, 0.01, 0.13), (0.02, 0.26, 0.26), wood(0x7A5236, "post"), 0.004)
    box((1.54, -0.125, 0.06), (0.62, 0.012, 0.12), wood(0x7A5236), 0.003)
    for i, words in enumerate(("40", "35", "60")):
        place([box((0, 0, 0), (0.07, 0.006, 0.045), paint(0x23282A, 0.8), 0.002)] + Picture(0.07, 0.045, "plastic").parts, (1.34 + i * 0.2, -0.135, 0.15), (-10, 0, 0))
        pic = Picture(0.066, 0.042, "plastic")
        pic.text(words, 0.5, 0.5, 0.6, 0xF4F0E0)
        place(pic.parts, (1.34 + i * 0.2, -0.14, 0.15), (-10, 0, 0))
    pendant(0.4, 0, 0.86, SHOP, 0x2F5A4A)
    pendant(1.54, 0, 0.86, SHOP, 0x2F5A4A)


def crate_parts(*args):
    return made(crate, *args)


def arcade_back(rng):
    wall(SHOP, 0x2C2048)
    for k, (make, x) in enumerate(((1, 0.2), (2, 0.6), (1, 1.0), (2, 1.4), (1, 1.8))):
        parts = machines.MACHINES[make](k % 4)
        bpy.context.view_layer.update()
        place(parts, (x, -0.17, 0.0), scale=0.44)
    for z, color in ((0.98, 0xFF5FA2), (1.02, 0x5FD3FF)):
        neon([(0, z), (2, z)], color)
    for k, x in enumerate((0.4, 1.2)):
        neon([(x + 0.08 * math.sin(t), 1.1 + 0.045 * math.cos(t)) for t in np.linspace(0, math.tau, 30)], (0xFFD27A, 0x8FE07A)[k], thick=0.006)
        neon([(x + 0.34 + 0.06 * u, 1.1 + v * 0.05) for u, v in ((-1, 0), (-0.3, 0.9), (0.1, -0.2), (0.3, -0.2), (1, 0.9))], (0x5FD3FF, 0xFF5FA2)[k], thick=0.006)


def arcade_middle(rng):
    for x, level in ((0.36, 0), (0.74, 2)):
        place(machines.MACHINES[0](level), (x, 0, 0), (0, 0, 9 if x < 0.5 else -9), 0.42)
    # An air hockey table, its field lit.
    box((1.5, 0, 0.2), (0.6, 0.28, 0.1), plastic(0x3A2A6A), 0.012)
    box((1.5, 0, 0.255), (0.54, 0.23, 0.008), shining(0xBFE8FF, 0.95), 0.002)
    for dx in (-0.12, 0.0, 0.12):
        box((1.5 + dx, 0, 0.26), (0.006, 0.23, 0.002), shining(0xE8503A if dx else 0x3A6AE8, 0.9), 0)
    drum((1.56, -0.03, 0.266), 0.02, 0.012, plastic(0xE8303A), sides=28)
    for x, y in ((1.3, 0.03), (1.71, -0.02)):
        place([drum((0, 0, 0.008), 0.03, 0.016, plastic(0xF0C03A), sides=28), drum((0, 0, 0.03), 0.013, 0.035, plastic(0xF0C03A), sides=20)], (x, y, 0.26))
    for sx in (-1, 1):
        box((1.5 + sx * 0.22, 0, 0.075), (0.06, 0.2, 0.15), plastic(0x1E1A2A), 0.008)
        box((1.5 + sx * 0.29, 0, 0.27), (0.03, 0.28, 0.04), plastic(0xE84A8A), 0.008)
    box((1.5, 0.12, 0.6), (0.3, 0.03, 0.1), plastic(0x1E1A2A), 0.006)
    tube([(1.5, 0.13, 0.25), (1.5, 0.13, 0.56)], 0.01, steel(), smooth=False)
    pic = Picture(0.28, 0.085, "display")
    pic.rect(0, 0, 1, 1, 0x14101E)
    pic.text("4 : 2", 0.5, 0.5, 0.7, 0xFF6A4A)
    place(pic.parts, (1.5, 0.104, 0.6))


def fish(color, long=0.2, seed=0):
    """A whole fish lying on its side, its head to the left."""
    rows, n = [], 20
    back, belly = color, 0xE8ECEC
    outline = [(0, 0.004), (0.06, 0.03), (0.16, 0.06), (0.32, 0.085), (0.5, 0.08), (0.7, 0.045), (0.84, 0.02), (0.88, 0.018)]
    for t, r in outline:
        rows.append([(long * (t - 0.5), long * r * 1.15 * math.cos(a), long * r * 0.5 * math.sin(a)) for a in np.linspace(0, math.tau, n, endpoint=False)])
    parts = [skin(rows, glossy(blend(back, belly, 0.3)), caps=True)]
    upper = [[(x, y, z + 0.0006) for x, y, z in ring[1:8]] for ring in rows]
    parts.append(skin(upper, glossy(back), closed=False))
    parts.append(slab([(long * 0.36, 0), (long * 0.5, long * 0.1), (long * 0.47, 0), (long * 0.5, -long * 0.1)], 0.003, glossy(blend(back, 0, 0.2)), 0))
    place([parts[-1]], turn=(90, 0, 0))
    parts.append(slab([(-long * 0.1, long * 0.085), (long * 0.12, long * 0.14), (long * 0.18, long * 0.07)], 0.003, glossy(blend(back, 0, 0.2)), 0))
    place([parts[-1]], turn=(90, 0, 0))
    parts.append(ball((-long * 0.4, long * 0.018, long * 0.028), long * 0.017, glossy(0x14161A), 2))
    return parts


FISH = (0x6A8494, 0xD8643A, 0x4A5E6E, 0xB8886A, 0x8A9AA4, 0xC84A3A)


def fish_back(rng):
    wall(SHOP, 0xDFE8E5)
    for i in range(20):
        for k in range(11):
            box(((i + 0.5) / 10, -0.004, (k + 0.5) * 0.1), (0.096, 0.01, 0.096), glossy(blend(0x3F7F94 if k == 7 else 0xF2F6F4, 0xC8D8D8, rng.uniform(0, 0.35) if k != 7 else 0)), 0.004)
    # Whole fish hung by the tail from a steel rail.
    tube([(0, -0.09, 1.02), (2, -0.09, 1.02)], 0.009, steel(), smooth=False)
    for k in range(8):
        x = 0.14 + k * 0.115
        tube([(x, -0.09, 1.02), (x, -0.095, 0.98)], 0.003, steel(), smooth=False)
        place(fish(FISH[k % 6], rng.uniform(0.24, 0.33)), (x, -0.09, 0.85), (90, 90, 0))
    for k in range(2):
        x = 1.3 + k * 0.42
        pic = Picture(0.34, 0.36, "plastic")
        pic.rect(0, 0, 1, 1, 0x23292A)
        pic.text(("TODAY", "SMOKED")[k], 0.5, 0.87, 0.12, 0xF2ECE0)
        for i in range(5):
            pic.text((("Cod  42", "Bream  38", "Squid  30", "Crab  65", "Mussels  18"), ("Eel  80", "Trout  55", "Roe  90", "Mackerel  35", "Haddock  44"))[k][i], 0.5, 0.7 - i * 0.14, 0.085, (0xF2ECE0, 0xF0D08A)[i % 2], 0.8)
        framed(pic, x, 0.82, 0.34, 0.36, 0x8A5E3A)
    # A steel bench with scales, lemons and baskets of shells.
    box((1, -0.09, 0.4), (2, 0.18, 0.02), steel(), 0.003)
    box((1, -0.02, 0.46), (2, 0.012, 0.1), steel(), 0.002)
    for k in range(5):
        x = 0.2 + k * 0.4
        crate(x, -0.09, 0.41, 0.24, 0.13, 0.06, 0xE8E4D8)
        heap(rng, x, -0.09, 0.44, 0.22, 0.12, (0xE8C83A, 0x3A4048, 0xD8704A, 0xC8B090, 0x8AA83A)[k], 0.018, 44, (1.3, 1, 0.8) if k in (1, 3) else (1, 1, 0.95))
    for k in range(4):
        drum((0.25 + k * 0.5, -0.1, 0.12), 0.09, 0.24, plastic((0x3F7F94, 0xE8E4D8)[k % 2]), top=0.1, sides=36, bevel=0.004)


def fish_middle(rng):
    for x0, x1 in ((0.08, 0.94), (1.06, 1.92)):
        mid, wide = (x0 + x1) / 2, x1 - x0
        box((mid, 0.02, 0.14), (wide, 0.24, 0.28), glossy(0xF0F4F2), 0.006)
        box((mid, -0.105, 0.24), (wide, 0.012, 0.04), glossy(0x3F7F94), 0.003)
        # A steep bank of crushed ice, so that the fish are seen from the street.
        low, rise, front, deep = 0.29, 0.2, -0.105, 0.22

        def on_ice(x, v, lift=0.0):
            return (x, front + deep * v, low + rise * v + lift)
        rows = [[on_ice(x0 + 0.01 + wide * u * 0.98, v, 0.004 * math.sin(u * 91 + v * 37) * math.cos(u * 53 - v * 71)) for u in np.linspace(0, 1, 110)] for v in np.linspace(0, 1, 34)]
        skin(rows, paint(0xD4E6EC, 0.18, kind="wax"), closed=False)
        for _ in range(150):
            ball(on_ice(rng.uniform(x0 + 0.02, x1 - 0.02), rng.uniform(0.02, 0.98), 0.002), rng.uniform(0.004, 0.008), glossy(0xDCECF2), 1, smooth=False)
        slope = math.degrees(math.atan2(rise, deep))
        for r in range(3):
            count = (5, 4, 5)[r]
            for i in range(count):
                x = x0 + (i + 0.5) * wide / count
                place(fish(FISH[(r * 2 + int(x0) + i // 2) % 6], (0.165, 0.2, 0.165)[r]), on_ice(x, 0.2 + r * 0.3, 0.012), (slope, 0, rng.uniform(-4, 4)))
        for i in range(6):
            ball(on_ice(x0 + (i + 0.5) * wide / 6, 0.05, 0.01), 0.013, paint((0xF0D03A, 0x7AAA3A)[i % 2], 0.35, kind="wax"), 3, (1.25, 1, 1))
        for i in range(3):
            pic = Picture(0.09, 0.05, "plastic")
            pic.rect(0, 0, 1, 1, 0xF8F6EC)
            pic.text(("42", "38", "55")[i], 0.5, 0.5, 0.6, 0x2A3A44)
            place(pic.parts, (x0 + (i + 0.7) * wide / 3.4, 0.125, 0.525), (-8, 0, 0))
        for x in (mid - 0.24, mid + 0.24):
            pendant(x, 0.0, 0.84, SHOP, 0x3F7F94, 0.07, 0xF4FAFF)


def dress_form(x, y, color, seed, long=0.3):
    """A tailor's dummy with a jacket on it."""
    metal = paint(0x3A3034, 0.4, 0.6)
    tube([(x, y, 0.36), (x, y, 0.03)], 0.01, wood(0x5A3A24, "post"), smooth=False)
    for i in range(3):
        t = i * math.tau / 3 + 0.5
        tube([(x, y, 0.07), (x + 0.09 * math.cos(t), y + 0.09 * math.sin(t), 0.0)], 0.009, metal)
    ring = lambda w, d, z, k=0.0: [(x + w * math.copysign(abs(math.cos(a)) ** 0.82, math.cos(a)) * (1 + k * math.sin(a * 7 + seed)), y + d * math.sin(a) * (1 + k * math.sin(a * 5 + seed)), z) for a in np.linspace(0, math.tau, 48, endpoint=False)]  # noqa: E731
    top = 0.34 + long
    skin([ring(0.098, 0.062, 0.33, 0.05), ring(0.09, 0.06, 0.4, 0.02), ring(0.074, 0.052, 0.34 + long * 0.45), ring(0.092, 0.062, 0.34 + long * 0.75), ring(0.108, 0.052, top - 0.028), ring(0.07, 0.04, top - 0.002), ring(0.032, 0.03, top + 0.006)], of("tweed" if seed % 2 else "wool", color))
    skin([ring(0.028, 0.028, top), ring(0.027, 0.027, top + 0.05), ring(0.022, 0.022, top + 0.058), ring(0.002, 0.002, top + 0.062)], cloth(0xE8DCC8))
    shirt = slab([(-0.022, 0.0), (0.022, 0.0), (0.006, -0.13), (-0.006, -0.13)], 0.004, of("linen", 0xF4F0E6))
    place([shirt], (x, y - 0.058, top - 0.012), (-6, 0, 0))
    for s in (-1, 1):
        place([slab([(0, 0), (s * 0.034, -0.05), (s * 0.012, -0.075), (0, -0.14)], 0.005, of("wool", blend(color, 0, 0.25)), 0.001)], (x + s * 0.012, y - 0.062, top - 0.01), (-5, 0, 0))
    place([slab([(-0.006, 0), (0.006, 0), (0.009, -0.1), (0, -0.115), (-0.009, -0.1)], 0.004, of("regimental", 0x8A2F3A))], (x, y - 0.064, top - 0.016), (-6, 0, 0))
    for k in range(3):
        drum((x, y - 0.062, 0.37 + k * 0.045), 0.006, 0.006, paint(0xD8B45A, 0.3, 1), sides=14, turn=(90, 0, 0))


def tailor_back(rng):
    wall(SHOP, 0x7A3446)
    panels(0.24, 0x5A3424, 10)
    levels = (0.33, 0.5, 0.67, 0.84)
    bay(0.05, 0.95, levels, 0x5A3424, 0.18, 1.02, 0x3E241A)
    for k, z in enumerate(levels):
        if k in (0, 2):
            for i in range(10):
                color, finish = goods.WOOLS[(i * 3 + k) % 8]
                place(goods.bolt(color, finish, i * 1.3), (0.1 + i * 0.088, -0.09, z), scale=0.52)
        else:
            for i in range(6):
                for h in range(rng.choice((3, 4, 5))):
                    color, finish = (goods.WOOLS + goods.PALES)[(i * 3 + h * 2 + k) % 14]
                    place(goods.length(color, finish, 0, i * 7 + h * 2.3, 0.13), (0.125 + i * 0.15, -0.09, z + h * 0.029), scale=0.47)
    # A long mirror in a gilt frame, and suits on a brass rail.
    box((1.17, -0.02, 0.62), (0.3, 0.03, 0.82), paint(0xC89A4A, 0.3, 0.9), 0.012)
    box((1.17, -0.037, 0.62), (0.25, 0.006, 0.77), mirror(), 0.002)
    tube([(1.38, -0.09, 0.94), (1.96, -0.09, 0.94)], 0.008, paint(0xC89A4A, 0.25, 1), smooth=False)
    for i, color in enumerate((0x3A4A5E, 0x5A4A3A, 0x2A2E34, 0x6A6A70, 0x4A2A34, 0x3F5A4A, 0x8A7A64)):
        garment(1.43 + i * 0.08, -0.095, 0.95, color, 0.44, 0.26, i * 2 + 1, True, 62, "tweed" if i % 2 else "wool")
    for i in range(3):
        made(stalls.hat, (1.48 + i * 0.19, -0.09, 1.04), ("fedora", "bowler", "fedora")[i], (0x4A3A34, 0x1E1C20, 0x8A7A64)[i], 0x2A1E1E, (0, 0, 0), 0.5)
    box((1.67, -0.09, 1.03), (0.62, 0.18, 0.018), wood(0x5A3424), 0.003)


def tailor_middle(rng):
    dress_form(0.24, 0, 0x34506E, 3)
    dress_form(0.6, 0.02, 0x7A5A3A, 4, 0.32)
    # The cutting table: cloth half cut, chalk, shears and a tape.
    top = counter(0.98, 1.86, 0, 0.32, 0x6A4028, 0xB88A58, 0.2)
    cushion(1.3, 0, top, 0.46, 0.2, 0.012, 0x8A9AB0, 3.0, "tweed")
    place(goods.bolt(0xA8443A, "tweed", 1.0), (1.68, 0.0, top), (0, 0, 78), 0.62)
    metal = paint(0xC8CCD0, 0.15, 1)
    for s in (-1, 1):
        place([slab([(-0.09, 0.0), (0.0, 0.01), (0.0, -0.004)], 0.004, metal, 0.001), torus((0.035, 0, s * 0.012), 0.017, 0.005, plastic(0x1E1C20), (90, 0, 0), 22)], (1.24, -0.05, top + 0.018), (90, s * 5, 20))
    tube([(1.38, -0.09, top + 0.014), (1.46, -0.04, top + 0.016), (1.52, -0.1, top + 0.01), (1.54, -0.118, top - 0.02), (1.545, -0.122, 0.22)], 0.0045, plastic(0xF0D04A))
    pendant(1.42, 0, 0.8, SHOP, 0x2F4A3A, 0.09)


def barber_back(rng):
    wall(SHOP, 0x9FD4C4)
    for i in range(20):
        for k in range(4):
            box(((i + 0.5) / 10, -0.004, (k + 0.5) * 0.1), (0.096, 0.01, 0.096), glossy(blend((0xF4F6F0, 0x2A2C32)[(i + k) % 2 if k == 3 else 0], 0xC8D8D0, rng.uniform(0, 0.2))), 0.004)
    for k in range(3):
        x = 1 / 3 + k * 2 / 3
        # A mirror with lamps round it, over a basin and its shelf.
        box((x, -0.016, 0.78), (0.38, 0.03, 0.5), wood(0x8A5230, "post"), 0.008)
        box((x, -0.034, 0.78), (0.32, 0.005, 0.44), mirror(), 0.002)
        for s in (-1, 1):
            for i in range(4):
                ball((x + s * 0.175, -0.04, 0.6 + i * 0.12), 0.017, shining(0xFFF0C8, 2.2), 3)
        box((x, -0.08, 0.485), (0.52, 0.15, 0.022), paint(0xE8E4DC, 0.2, kind="stone"), 0.005)
        for i in range(4):
            bottle(rng, x - 0.24 + i * 0.047, -0.055, 0.496, (0x3A8A9A, 0xB84A3A, 0xD8A84A, 0x4A7A4A)[(i + k) % 4], 0.55)
        for i in range(2):
            jar(rng, x + 0.13 + i * 0.06, -0.06, 0.496, (0x8AD0E0, 0xF0EAE0)[i], 0.5)
        place([turned([(0.001, -0.06), (0.05, -0.055), (0.1, -0.01), (0.115, 0.0), (0.108, 0.004), (0.085, -0.012), (0.04, -0.04), (0.001, -0.045)], glossy(0xF8F8F4), 44)], (x, -0.13, 0.42))
        tube([(x, -0.05, 0.42), (x, -0.05, 0.47), (x, -0.1, 0.475), (x, -0.12, 0.45)], 0.007, paint(0xD0D4D8, 0.12, 1))
        tube([(x, -0.09, 0.36), (x, -0.07, 0.25), (x, -0.02, 0.22)], 0.012, paint(0xD0D4D8, 0.15, 1))
    for k in range(2):
        made(stalls.pole, (k * 2 / 3 + 2 / 3, -0.07, 0.72), 0.3, 0.032)
    neon([(0, 1.12), (2, 1.12)], 0xFFF0D8, thick=0.006)


def barber_chair(x, color):
    """A barber's chair turned to its mirror."""
    chrome, hide = paint(0xD0D4D8, 0.12, 1), color
    drum((x, 0, 0.012), 0.1, 0.022, chrome, sides=44, bevel=0.005)
    drum((x, 0, 0.1), 0.03, 0.17, chrome, sides=24)
    cushion(x, 0.02, 0.18, 0.2, 0.2, 0.06, hide, 2.0, "hide")
    cushion(x, -0.075, 0.23, 0.2, 0.25, 0.05, hide, 3.0, "hide", (82, 0, 0))
    cushion(x, -0.09, 0.51, 0.11, 0.07, 0.04, hide, 4.0, "hide", (82, 0, 0))
    for s in (-1, 1):
        box((x + s * 0.122, 0.0, 0.315), (0.03, 0.18, 0.02), paint(hide, 0.4, kind="leather"), 0.008)
        tube([(x + s * 0.122, -0.06, 0.31), (x + s * 0.122, -0.06, 0.21), (x + s * 0.08, -0.04, 0.2)], 0.008, chrome)
        tube([(x + s * 0.122, 0.07, 0.31), (x + s * 0.12, 0.08, 0.21), (x + s * 0.08, 0.06, 0.2)], 0.008, chrome)
        tube([(x + s * 0.04, -0.105, 0.47), (x + s * 0.04, -0.1, 0.53)], 0.005, chrome, smooth=False)


def barber_middle(rng):
    for k, color in enumerate((0x9A2A2A, 0x9A2A2A, 0x9A2A2A)):
        barber_chair(1 / 3 + k * 2 / 3, color)
    # A trolley with towels and a spray between two chairs.
    chrome = paint(0xC8CCD0, 0.15, 1)
    for z in (0.1, 0.32):
        box((1.33, 0, z), (0.17, 0.13, 0.01), chrome, 0.002)
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube([(1.33 + sx * 0.08, sy * 0.06, 0.34), (1.33 + sx * 0.08, sy * 0.06, 0.015)], 0.005, chrome, smooth=False)
    for i in range(3):
        cushion(1.3, 0, 0.325 + i * 0.022, 0.09, 0.1, 0.024, (0xF4F2EA, 0x9FD4C4, 0xF4F2EA)[i], i * 2.0, "linen")
    bottle(rng, 1.355, -0.02, 0.325, 0x8AC0D0, 0.6)


HATS = ((("sun", 0xE8CD8C, 0xB84A5A), ("fedora", 0x7A5A44, 0x2E2A2A), ("boater", 0xEAD9A4, 0x2F4E9E), ("bucket", 0x5F8A7A, None), ("bowler", 0x2E2A30, 0x4A4048), ("fedora", 0x4A5A6E, 0x1E2430)),
        (("bowler", 0x4A3A34, 0x2A1E1E), ("sun", 0xF0E6CC, 0x3F6A78), ("fedora", 0xD8C8A8, 0x7A4A3A), ("boater", 0xE8D8A0, 0xA83A34), ("bucket", 0xC87A5A, None), ("sun", 0xD8B878, 0x2A2A2E)),
        (("bucket", 0x3F5A8A, None), ("fedora", 0x8A3A44, 0x2A1E22), ("bowler", 0x6A6A70, 0x2E2E34), ("sun", 0xE8D0B0, 0x7A9A5C), ("fedora", 0x2F4A3E, 0x1A2420), ("boater", 0xF0E4C0, 0x2A2A2E)))


def hat_stand(x, y, z, high):
    drum((x, y, z + 0.005), 0.032, 0.01, wood(PALE), sides=28)
    drum((x, y, z + high / 2), 0.006, high, wood(PALE, "post"), sides=12)
    ball((x, y, z + high), 0.03, wood(PALE), 3, (1, 1, 0.8))


def hats_back(rng):
    wall(SHOP, 0x7A9A7A)
    panels(0.24, 0xD8CDB4, 8)
    levels = (0.3, 0.55, 0.8)
    bay(0.04, 1.4, levels, 0xB08458, 0.2, 1.04, 0x8A6440)
    for row, z in enumerate(levels):
        for i, (kind, color, band) in enumerate(HATS[row]):
            x = 0.155 + i * 0.226
            hat_stand(x, -0.1, z, 0.07)
            made(stalls.hat, (x, -0.1, z + 0.055), kind, color, band, (14, 0, rng.uniform(-15, 15)), 0.62)
    box((0.72, -0.185, 1.045), (1.38, 0.02, 0.03), wood(0xB08458), 0.004)
    # An oval mirror, and hat boxes under it.
    oval = [(0.17 * math.cos(t), 0.27 * math.sin(t)) for t in np.linspace(0, math.tau, 60, endpoint=False)]
    place([slab(oval, 0.03, paint(0xC89A4A, 0.3, 0.9), 0.008), *place([slab([(u * 0.86, v * 0.9) for u, v in oval], 0.006, mirror())], (0, -0.018, 0))], (1.7, -0.02, 0.76))
    z = 0
    for r, h, c in ((0.15, 0.14, 0xC88A8A), (0.13, 0.12, 0xF0E6D0), (0.11, 0.11, 0x5F8A8A)):
        drum((1.7, -0.13, z + h / 2), r, h, paint(c, 0.8, kind="paper"), sides=44, bevel=0.004)
        drum((1.7, -0.13, z + h - 0.012), r + 0.006, 0.034, paint(blend(c, 0xFFFFFF, 0.25), 0.8, kind="paper"), sides=44, bevel=0.004)
        z += h


def hats_middle(rng):
    drum((0.5, 0, 0.27), 0.27, 0.022, wood(0xB08458), sides=60, bevel=0.005)
    drum((0.5, 0, 0.13), 0.03, 0.26, wood(0xB08458, "post"), sides=24)
    drum((0.5, 0, 0.012), 0.13, 0.024, wood(0xB08458), top=0.06, sides=36)
    for x, y, high, (kind, color, band) in ((0.32, -0.05, 0.12, ("sun", 0xF0DCA8, 0xC8503A)), (0.52, 0.04, 0.26, ("fedora", 0xB8583A, 0x3A1E1A)), (0.69, -0.04, 0.09, ("boater", 0xF0E4C0, 0x3F6A8A))):
        hat_stand(x, y, 0.28, high)
        made(stalls.hat, (x, y, 0.28 + high - 0.014), kind, color, band, (10, 0, rng.uniform(-12, 12)), 0.74)
    # A hat tree by itself.
    tube([(1.45, 0, 0), (1.45, 0, 0.78)], 0.012, wood(0x5A3A24, "post"), smooth=False)
    for i in range(4):
        t = i * math.tau / 4 + 0.3
        tube([(1.45, 0, 0.05), (1.45 + 0.12 * math.cos(t), 0.1 * math.sin(t), 0)], 0.009, wood(0x5A3A24, "post"))
    for i, (kind, color, band) in enumerate((("fedora", 0x3A4A6A, 0x1E2230), ("bucket", 0xD8A84A, None), ("bowler", 0x2A262C, 0x4A4048), ("sun", 0xE8D0A0, 0x5F8A7A))):
        s, z = (-1, 1)[i % 2], 0.76 - i * 0.12
        tube([(1.45, 0, z - 0.04), (1.45 + s * 0.09, -0.02, z)], 0.007, wood(0x5A3A24, "post"))
        made(stalls.hat, (1.45 + s * 0.11, -0.025, z), kind, color, band, (20, s * 28, 0), 0.68)
    pendant(0.5, 0, 0.88, SHOP, 0xE8D8B0)


def surf_back(rng):
    wall(SHOP, 0xE2F2F0)
    for i in range(24):
        box(((i + 0.5) / 12, -0.006, SHOP / 2), (0.079, 0.012, SHOP + 0.1), wood(blend(0xC8E0DC, 0x9AC4C4, rng.uniform(0, 0.7)), "post"), 0.004)
    looks = ((0xF2A93B, 0xF8F4E8), (0x2F8A94, 0xF2EAD8), (0xE85A5A, 0xF8E0A0), (0xF2EAD8, 0x2F5A8A), (0x5A9AD9, 0xF8F8F4), (0x8FD07A, 0x2F5A4A), (0xF0F0E8, 0xE85A5A))
    for i, (color, stripe) in enumerate(looks):
        place(stalls.surfboard(rng.uniform(0.86, 1.0), 0.2, color, stripe, (1, 3)[i % 2]), (0.13 + i * 0.19, -0.05, 0.05), (4, rng.uniform(-2, 2), 0))
    for z in (0.3, 0.72):
        box((0.7, -0.028, z), (1.34, 0.03, 0.025), wood(0xA87848), 0.005)
    # Shelves of wax, fins and folded shirts beside them.
    for z in (0.28, 0.5, 0.72, 0.94):
        box((1.7, -0.08, z), (0.52, 0.16, 0.018), wood(0xC8A070), 0.004)
    for i in range(3):
        for h in range(4):
            place([goods.folded((0xF2A93B, 0x2F8A94, 0xF4F0E4, 0xE87A9A, 0x5A9AD9, 0x3A4A5A)[(i * 2 + h) % 6], "linen", 0, 0.05, seed=i + h)], (1.53 + i * 0.17, -0.08, 0.51 + h * 0.026), scale=0.52)
    groceries(rng, 1.47, 1.94, 0.29, -0.09, (tin, bottle))
    for i in range(5):
        place([slab([(0, 0), (0.07, 0.01), (0.075, 0.09), (0.045, 0.06)], 0.006, plastic((0xE85A5A, 0x2A2A30, 0x5FD3B0, 0xF2A93B, 0x3A6AB8)[i]), 0.001)], (1.49 + i * 0.095, -0.08, 0.735))
    pot_plant(1.56, -0.08, 0.95, 5, 0.42, 0xE8E0D0)
    made(stalls.hat, (1.82, -0.08, 0.955), "sun", 0xE8CD8C, 0xE85A5A, (0, 0, 0), 0.56)


def surf_middle(rng):
    # A rail of wetsuits and bright shirts, and a stand of boards.
    rail(0.12, 0.92, 0, 0.66)
    for i, color in enumerate((0x1E2A34, 0xF2A93B, 0x2A3A4A, 0x2F8A94, 0xE87A9A, 0x1E2A34, 0x8FD07A, 0xF4F0E4)):
        garment(0.18 + i * 0.096, 0, 0.665, color, 0.34 if i not in (0, 2, 5) else 0.42, 0.24, i * 3 + 2, True, 58, "linen" if i not in (0, 2, 5) else "hide")
    for i, (x, color, stripe) in enumerate(((1.36, 0xF8F4E8, 0xE85A5A), (1.58, 0x3FA0A8, 0xF2EAD8), (1.8, 0xF0C04A, 0x2F5A8A))):
        place(stalls.surfboard(0.94, 0.21, color, stripe, 3), (x, 0.02, 0.05), (5, (i - 1) * 3, 0))
    box((1.58, 0.0, 0.03), (0.72, 0.2, 0.05), wood(0xA87848), 0.008)
    box((1.58, 0.06, 0.38), (0.72, 0.025, 0.03), wood(0xA87848), 0.006)


def cafe_back(rng):
    wall(SHOP, 0xF0DCC0)
    panels(0.44, 0x5A3A2A, 9)
    pic = Picture(0.8, 0.46, "plastic")
    pic.rect(0, 0, 1, 1, 0x262C2A)
    pic.text("COFFEE", 0.27, 0.86, 0.12, 0xF8F0E0)
    pic.text("CAKES", 0.76, 0.86, 0.12, 0xF8F0E0)
    for col, menu in enumerate((("Espresso  12", "Flat white  16", "Mocha  18", "Cold brew  17", "Chai  14"), ("Lemon  20", "Carrot  22", "Honey  24", "Plum tart  26", "Scone  11"))):
        for i, line in enumerate(menu):
            pic.text(line, (0.27, 0.76)[col], 0.7 - i * 0.135, 0.075, (0xF2ECE0, 0xF0D08A)[i % 2], 0.42)
    pic.rect(0.51, 0.08, 0.004, 0.82, 0xC8C0B0)
    framed(pic, 0.54, 0.84, 0.8, 0.46, 0x7A5236)
    for z in (0.74, 0.94):
        box((1.5, -0.07, z), (0.9, 0.14, 0.02), wood(0x7A5236), 0.004)
        for i in range(10):
            x = 1.1 + i * 0.09
            if z > 0.9 and i % 3 == 2:
                jar(rng, x - 0.03, -0.07, z + 0.01, 0x5A3420, 0.72)
            elif i % 4 == 3:
                for h in range(4):
                    drum((x, -0.07, z + 0.014 + h * 0.008), 0.036, 0.006, glossy(0xF6F2EA), sides=30)
            else:
                made(stalls.cup, (x, -0.07, z + 0.01), (0xF6F2EA, 0xC85A3A, 0x4F7A78)[(i + int(z * 10)) % 3], 0.72)
    # The back counter, with the machine that makes the coffee.
    box((1, -0.1, 0.45), (2, 0.2, 0.024), wood(0x9A6B42), 0.005)
    chrome, black = paint(0xD0D4D8, 0.14, 1), plastic(0x1E1C20)
    box((1.4, -0.1, 0.59), (0.4, 0.15, 0.1), chrome, 0.014)
    box((1.4, -0.09, 0.51), (0.4, 0.12, 0.09), black, 0.006)
    box((1.4, -0.1, 0.472), (0.42, 0.18, 0.02), chrome, 0.005)
    box((1.4, -0.177, 0.6), (0.3, 0.006, 0.05), paint(0xB83A2A, 0.2, kind="varnish"), 0.003)
    for s in (-1, 1):
        drum((1.4 + s * 0.09, -0.14, 0.545), 0.026, 0.03, chrome, sides=28)
        tube([(1.4 + s * 0.09, -0.15, 0.535), (1.4 + s * 0.09, -0.23, 0.527)], 0.008, black, smooth=False)
        made(stalls.cup, (1.4 + s * 0.09, -0.15, 0.482), 0xF6F2EA, 0.6, 0x4A2A18)
        ball((1.4 + s * 0.17, -0.18, 0.61), 0.007, shining(0xFF6A4A, 2), 2)
        tube([(1.4 + s * 0.19, -0.15, 0.57), (1.4 + s * 0.205, -0.18, 0.55), (1.4 + s * 0.2, -0.185, 0.49)], 0.004, chrome)
    for i in range(4):
        made(stalls.cup, (1.27 + i * 0.085, -0.1, 0.64), (0xF6F2EA, 0x4F7A78)[i % 2], 0.6)
    drum((1.76, -0.1, 0.55), 0.045, 0.17, black, sides=30, bevel=0.006)
    drum((1.76, -0.1, 0.69), 0.034, 0.12, paint(0x5A3420, 0.2, kind="varnish"), top=0.056, sides=30)
    for i in range(3):
        drum((0.2 + i * 0.13, -0.1, 0.52), 0.04, 0.11, paint((0xC85A3A, 0xE8D8B8, 0x4F7A78)[i], 0.4), sides=30, bevel=0.004)
        drum((0.2 + i * 0.13, -0.1, 0.582), 0.042, 0.016, chrome, sides=30, bevel=0.003)
    pot_plant(0.72, -0.1, 0.462, 4, 0.55, 0xE8E0D0)


def cake(x, y, z, kind):
    base, top = ((0x5A3220, 0x7A4228), (0xF0D8A0, 0xF8F0DC), (0xC88A4A, 0xF8F0E0), (0xE8A0A8, 0xF8E8E4), (0xE0C060, 0xF8F0B0))[kind % 5]
    drum((x, y, z + 0.004), 0.058, 0.006, glossy(0xF4F2EA), sides=40)
    for k in range(3):
        drum((x, y, z + 0.018 + k * 0.018), 0.046, 0.015, paint(base, 0.85, kind="ground"), sides=40, bevel=0.002)
        drum((x, y, z + 0.027 + k * 0.018), 0.047, 0.005, paint(top, 0.5, kind="wax"), sides=40, bevel=0.001)
    for i in range(8):
        t = i * math.tau / 8
        ball((x + 0.034 * math.cos(t), y + 0.034 * math.sin(t), z + 0.072), 0.008, paint((0xC8243A, top)[i % 2], 0.35, kind="wax"), 2)


def cafe_middle(rng):
    top = counter(0.1, 1.22, 0, 0.34, 0x8A5A3A, 0xD8C4A0, 0.18, 6)
    chrome = paint(0xC8CCD0, 0.15, 1)
    for z in (top + 0.005, top + 0.105, top + 0.2):
        box((0.52, 0.01, z), (0.76, 0.16, 0.007), chrome if z != top + 0.105 else kit.glass(), 0.001)
    for x in (0.145, 0.895):
        for y in (-0.065, 0.085):
            box((x, y, top + 0.1), (0.008, 0.008, 0.2), chrome, 0.001)
    tube([(0.16, -0.05, top + 0.194), (0.88, -0.05, top + 0.194)], 0.005, shining(0xFFE8C0, 3), smooth=False)
    for i in range(6):
        cake(0.21 + i * 0.125, 0.0, top + 0.01, i)
        x = 0.21 + i * 0.125
        for k in range(4):
            ball((x + (k % 2 - 0.5) * 0.045, -0.03 + 0.05 * (k // 2), top + 0.122), 0.021, paint((0xC8843A, 0xB86A2A, 0xE0B060)[i % 3], 0.6, kind="wax"), 3, (1.2, 1, 0.75))
    place(tills.tablet_stand(), (1.08, 0, top), (0, 0, 180), 0.45)
    # A table for two by the window.
    drum((1.64, 0, 0.32), 0.15, 0.018, paint(0xEDE8E0, 0.2, kind="stone"), sides=48, bevel=0.004)
    drum((1.64, 0, 0.16), 0.012, 0.31, paint(IRON, 0.5, 0.6), sides=18)
    drum((1.64, 0, 0.01), 0.085, 0.018, paint(IRON, 0.5, 0.6), top=0.04, sides=32)
    made(stalls.cup, (1.59, -0.04, 0.33), 0xC85A3A, 0.75, 0x4A2A18)
    made(stalls.cup, (1.7, 0.03, 0.33), 0xF6F2EA, 0.75, 0x4A2A18)
    chair(1.4, 0, 0x6A4028, -82)
    chair(1.88, 0, 0x6A4028, 84)
    for x in (0.34, 0.8, 1.64):
        pendant(x, 0, 0.84, SHOP, 0xC8843A, 0.07)


def show(kind, wide, high):
    """A picture on a screen: hills at dawn, a harbour at sunset, a rising chart, waves, or a face of numbers."""
    pic = Picture(wide, high, "display")
    if kind % 4 == 0:
        for i in range(5):
            pic.rect(0, 0.4 + i * 0.12, 1, 0.13, blend(0xF8D8A0, 0x5AA0D8, i / 4))
        for k in range(3):
            pic.poly([(0, 0), *[(u / 12, 0.5 - k * 0.14 + 0.1 * math.sin(u * 0.8 + k * 2.1)) for u in range(13)], (1, 0)], blend(0x6AA87A, 0x1E4A3A, k / 2))
    elif kind % 4 == 1:
        for i in range(6):
            pic.rect(0, 0.32 + i * 0.115, 1, 0.12, blend(0xF8B060, 0x4A3A7A, i / 5))
        pic.disc(0.62, 0.36, 0.1, 0xFFF0B0)
        pic.rect(0, 0, 1, 0.33, 0x2A3A6A)
        pic.rect(0.5, 0.05, 0.24, 0.02, 0xF8C080)
        pic.rect(0.55, 0.15, 0.16, 0.02, 0xF8C080)
        pic.poly([(0.16, 0.3), (0.4, 0.3), (0.36, 0.22), (0.2, 0.22)], 0x14182A)
        pic.poly([(0.27, 0.32), (0.27, 0.68), (0.39, 0.34)], 0xF4ECE0)
    elif kind % 4 == 2:
        pic.rect(0, 0, 1, 1, 0x101C2C)
        for i in range(4):
            pic.rect(0.05, 0.2 + i * 0.2, 0.9, 0.006, 0x2A4058)
        for i in range(14):
            low, tall = 0.16 + 0.035 * i + 0.05 * math.sin(i * 1.9), 0.09 + 0.05 * abs(math.sin(i * 2.3))
            pic.rect(0.07 + i * 0.063, low, 0.034, tall, 0x5FE08A if math.sin(i * 1.3) > -0.35 else 0xF06A5A)
    else:
        pic.rect(0, 0, 1, 1, 0x123A5A)
        for k in range(4):
            pic.poly([(0, 0), *[(u / 16, 0.75 - k * 0.17 + 0.06 * math.sin(u * 1.1 + k * 1.7)) for u in range(17)], (1, 0)], blend(0x2A7AA0, 0xC8F0F0, k / 4))
    return pic


def electronics_back(rng):
    wall(SHOP, 0x46566A)
    neon([(0, 1.13), (2, 1.13)], 0x5FD3FF, thick=0.006)
    dark = plastic(0x15181C)
    n = 0
    for x, z, w in ((0.24, 0.92, 0.36), (0.66, 0.92, 0.36), (1.08, 0.92, 0.36), (0.32, 0.61, 0.54), (0.94, 0.61, 0.54)):
        h = w * 0.58
        box((x, -0.02, z), (w + 0.022, 0.03, h + 0.022), dark, 0.004)
        place(show(n, w, h).parts, (x, -0.0365, z))
        n += 1
    white = paint(0xDDE2E6, 0.35)
    box((0.64, -0.08, 0.41), (1.24, 0.16, 0.02), white, 0.003)
    for k in range(4):
        cx = 0.175 + k * 0.31
        box((cx, -0.08, 0.2), (0.29, 0.15, 0.38), white, 0.006)
        box((cx, -0.158, 0.2), (0.27, 0.008, 0.34), paint(0xC8CED4, 0.35), 0.004)
    things = (goods.speaker, goods.radio, goods.console, goods.camera, goods.headphones, goods.boxed, goods.wallet, goods.gamepad, goods.clock, goods.microphone, goods.watch, goods.torch)
    levels = (0.08, 0.3, 0.52, 0.74, 0.94)
    bay(1.34, 1.97, levels, 0xC8CED4, 0.17, 1.1, 0x8A94A0)
    for k, z in enumerate(levels):
        for i in range(4):
            make = things[(k * 4 + i * 5) % len(things)]
            place(make(rng, (0x2A2E34, 0xC8443A, 0x3F6F9A, 0xE8E4DC, 0xF2A93B)[(k + i * 2) % 5]), (1.43 + i * 0.15, -0.09, z + 0.002), (0, 0, rng.uniform(-14, 14)), 0.48)
        box((1.655, -0.165, z - 0.022), (0.6, 0.004, 0.005), shining(0xE8F4FF, 1.8), 0)


def electronics_middle(rng):
    white, metal = paint(0xF0F2F4, 0.25), paint(0xB8BCC2, 0.2, 1)
    for x in (0.5, 1.5):
        box((x, 0, 0.33), (0.78, 0.24, 0.026), wood(0xD8BC90), 0.005)
        for sx in (-1, 1):
            box((x + sx * 0.33, 0, 0.16), (0.02, 0.2, 0.32), white, 0.003)
        box((x, 0, 0.09), (0.66, 0.18, 0.014), white, 0.003)
        for i in range(4):
            place(goods.boxed(rng, (0x4F8FA8, 0xF2A93B, 0x2A2E34, 0xC8443A)[i]), (x - 0.24 + i * 0.155, 0, 0.098), (0, 0, rng.uniform(-10, 10)), 0.46)
    top = 0.343
    place(goods.laptop(rng, 0xC0C4CA), (0.3, 0, top), (0, 0, 10), 0.62)
    place(goods.phone(rng, 0x2A2E34), (0.5, -0.02, top), (0, 0, -6), 0.62)
    place(goods.phone(rng, 0xC8CCD2), (0.61, -0.02, top), (0, 0, 4), 0.62)
    place(goods.console(rng, 0xC8443A), (0.77, 0, top), (0, 0, -10), 0.6)
    for i, make in enumerate((goods.wallet, goods.headphones, goods.wallet, goods.camera, goods.wallet)):
        place(make(rng, (0xF2A93B, 0x2A2E34, 0x3F6F9A, 0x5A3A28, 0xC8443A)[i]), (1.19 + i * 0.155, 0, top), (0, 0, rng.uniform(-10, 10)), 0.6)
    for x in (0.5, 1.5):
        box((x, 0, 1.0), (0.6, 0.03, 0.02), metal, 0.003)
        box((x, 0, 0.989), (0.56, 0.022, 0.004), shining(0xF0F8FF, 3), 0)
        for s in (-1, 1):
            tube([(x + s * 0.25, 0, 1.01), (x + s * 0.25, 0, 1.24)], 0.002, metal, smooth=False)


def curtain(x0, x1, y, z0, z1, color, folds, seed):
    rows = [[(x0 + (x1 - x0) * u, y + 0.014 * math.sin(u * folds * math.tau) * (0.5 + 0.5 * t) + 0.004 * math.sin(u * 31 + seed), z1 + (z0 - z1) * t) for u in np.linspace(0, 1, folds * 14)] for t in np.linspace(0, 1, 14)]
    skin(rows, cloth(color), closed=False)


def ward_back(rng):
    wall(SHOP, 0xCFE6DC)
    box((1, -0.003, 0.16), (2, 0.008, 0.32), glossy(0x9CC8B8), 0)
    box((1, -0.012, 0.325), (2, 0.022, 0.02), paint(0xF4F8F6, 0.3), 0.004)
    metal, white = paint(0xC0C8CC, 0.18, 1), paint(0xF0F4F2, 0.35)
    for k, blanket in enumerate((0x7FA8CC, 0xD8909A)):
        mid = k + 0.46
        # A bed seen from its foot, its head raised against the wall.
        for sx in (-1, 1):
            tube([(mid + sx * 0.2, -0.05, 0.03), (mid + sx * 0.2, -0.05, 0.5)], 0.009, metal, smooth=False)
            tube([(mid + sx * 0.2, -0.4, 0.03), (mid + sx * 0.2, -0.4, 0.21)], 0.009, metal, smooth=False)
            drum((mid + sx * 0.2, -0.4, 0.02), 0.018, 0.012, plastic(0x3A4046), turn=(0, 90, 0), sides=20)
            tube([(mid + sx * 0.215, -0.32, 0.31), (mid + sx * 0.215, -0.14, 0.31)], 0.006, metal, smooth=False)
        box((mid, -0.045, 0.42), (0.38, 0.016, 0.16), white, 0.008)
        box((mid, -0.405, 0.15), (0.38, 0.016, 0.1), white, 0.008)
        box((mid, -0.22, 0.16), (0.39, 0.36, 0.03), metal, 0.004)
        cushion(mid, -0.22, 0.17, 0.38, 0.37, 0.07, 0xF6F6F0, 1.0 + k, "linen")
        cushion(mid, -0.1, 0.25, 0.26, 0.13, 0.08, 0xFAFAF6, 2.0 + k, "linen", (38, 0, 0))
        cushion(mid, -0.27, 0.19, 0.41, 0.27, 0.1, blanket, 4.0 + k, "fabric")
        # Over it a lamp, sockets and a monitor on its arm.
        box((mid, -0.02, 0.86), (0.34, 0.035, 0.05), white, 0.006)
        box((mid, -0.039, 0.853), (0.3, 0.004, 0.022), shining(0xF4FBFF, 2.0), 0)
        tube([(mid + 0.3, 0, 0.72), (mid + 0.3, -0.06, 0.72)], 0.008, metal, smooth=False)
        box((mid + 0.3, -0.075, 0.74), (0.19, 0.03, 0.14), plastic(0xE8ECEA), 0.008)
        pic = Picture(0.165, 0.112, "display")
        pic.rect(0, 0, 1, 1, 0x0C1418)
        pulse = [(0.04, 0.72), (0.2, 0.72), (0.25, 0.9), (0.31, 0.5), (0.36, 0.72), (0.52, 0.72), (0.57, 0.9), (0.63, 0.5), (0.68, 0.72)]
        pic.ribbon(pulse, 0.022, 0x6FE08A, 0.022)
        pic.ribbon([(0.04 + i * 0.045, 0.34 + 0.07 * math.sin(i * 0.9)) for i in range(15)], 0.018, 0x5AC8F0, 0.018)
        pic.text("72", 0.84, 0.72, 0.24, 0x6FE08A)
        pic.text("98", 0.84, 0.34, 0.24, 0x5AC8F0)
        place(pic.parts, (mid + 0.3, -0.0915, 0.74))
        # A locker with flowers or a jug on it.
        box((mid - 0.33, -0.09, 0.15), (0.16, 0.15, 0.28), white, 0.006)
        for z in (0.08, 0.2):
            box((mid - 0.33, -0.168, z), (0.135, 0.008, 0.1), paint(0xDCE6E2, 0.35), 0.003)
            box((mid - 0.33, -0.175, z + 0.03), (0.04, 0.006, 0.006), metal, 0.001)
        if k == 0:
            jar(rng, mid - 0.375, -0.09, 0.29, 0xA8D0E8, 0.7)
            for i in range(9):
                tip = (mid - 0.335 + 0.05 * math.cos(i * 2.4), -0.09 + 0.04 * math.sin(i * 2.4), 0.45 + 0.02 * math.sin(i * 1.7))
                tube([(mid - 0.335, -0.09, 0.35), tip], 0.002, of("leaf", 0x5A7A3A), smooth=False)
                ball(tip, 0.017, paint((0xF2D04A, 0xF4F0E4, 0xE88A9A)[i % 3], 0.6), 2, (1, 1, 0.8))
        else:
            made(stalls.cup, (mid - 0.35, -0.09, 0.29), 0xF6F6F0, 0.7)
        curtain(k + 0.9, k + 1.02, -0.3, 0.07, 0.98, 0x8FC4C0, 5, k)
    tube([(0, -0.3, 0.99), (2, -0.3, 0.99)], 0.006, metal, smooth=False)


def ward_middle(rng):
    metal, white = paint(0xC0C8CC, 0.18, 1), paint(0xF0F4F2, 0.35)
    # A drip on its stand, and a trolley of dressings.
    tube([(0.8, 0, 0.02), (0.8, 0, 0.82)], 0.006, metal, smooth=False)
    tube([(0.74, 0, 0.8), (0.74, 0, 0.83), (0.86, 0, 0.83), (0.86, 0, 0.8)], 0.004, metal)
    for i in range(5):
        t = i * math.tau / 5
        tube([(0.8, 0, 0.04), (0.8 + 0.09 * math.cos(t), 0.09 * math.sin(t), 0.015)], 0.006, metal, smooth=False)
    cushion(0.74, 0, 0.66, 0.07, 0.025, 0.13, 0xDCECF0, 3.0, "plastic")
    tube([(0.74, -0.01, 0.66), (0.75, -0.02, 0.5), (0.77, -0.03, 0.36), (0.72, -0.03, 0.26)], 0.0025, plastic(0xE8F0F2))
    for z in (0.12, 0.27, 0.42):
        box((1.07, 0, z), (0.26, 0.17, 0.012), metal, 0.003)
        for y in (-0.085, 0.085):
            tube([(0.945, y, z + 0.03), (1.195, y, z + 0.03)], 0.0035, metal, smooth=False)
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube([(1.07 + sx * 0.125, sy * 0.08, 0.02), (1.07 + sx * 0.125, sy * 0.08, 0.46)], 0.006, metal, smooth=False)
            drum((1.07 + sx * 0.125, sy * 0.08, 0.014), 0.014, 0.01, plastic(0x3A4046), turn=(0, 90, 0), sides=18)
    for i in range(3):
        cushion(1.0, 0, 0.43 + i * 0.02, 0.09, 0.11, 0.022, 0xF6F6F0, i * 2.0, "linen")
        jar(rng, 1.055 + i * 0.05, -0.03, 0.427, (0xB87A3A, 0xE8F0F0, 0x6AA8C8)[i], 0.42)
        packet(rng, 0.96 + i * 0.08, 0, 0.278, (0xF4F6F4, 0x7FB8D8, 0xF4F6F4)[i])
    # A folding screen on wheels.
    for i in range(2):
        x0, y0, y1 = 1.72 + i * 0.19, (0.04, -0.04)[i % 2], (-0.04, 0.04)[i % 2]
        for x, y in ((x0, y0), (x0 + 0.185, y1)):
            tube([(x, y, 0.03), (x, y, 0.72)], 0.007, metal, smooth=False)
        for z in (0.1, 0.71):
            tube([(x0, y0, z), (x0 + 0.185, y1, z)], 0.005, metal, smooth=False)
        rows = [[(x0 + 0.005 + 0.175 * u, y0 + (y1 - y0) * u + 0.007 * math.sin(u * 40), 0.7 - 0.59 * t) for u in np.linspace(0, 1, 60)] for t in np.linspace(0, 1, 6)]
        skin(rows, cloth(0xBFDCD6), closed=False)


def council_back(rng):
    wall(HOME, 0x9A3A40, "cloth", 0.95)
    for i in range(20):
        for k in range(8):
            if (i + k) % 2 == 0:
                place([slab([(0.018 * math.cos(a) * (1 + 0.4 * math.cos(4 * a)), 0.024 * math.sin(a) * (1 + 0.4 * math.cos(4 * a))) for a in np.linspace(0, math.tau, 32, endpoint=False)], 0.002, cloth(0xB05A50))], (i / 10 + 0.05, -0.001, 0.36 + k * 0.062))
    panels(0.32, 0x6A4630, 8)
    gilt = paint(0xC89A4A, 0.3, 0.9)
    box((1, -0.012, 0.815), (2, 0.03, 0.03), gilt, 0.008)
    # A councillor's portrait in a gilt frame, under its own lamp.
    pic = Picture(0.34, 0.4, "plastic")
    for i in range(5):
        pic.disc(0.5, 0.55, 0.62 - i * 0.1, blend(0x1E2A24, 0x5A5A40, i / 4))
    pic.poly([(0.12, 0), (0.2, 0.36), (0.36, 0.5), (0.64, 0.5), (0.8, 0.36), (0.88, 0)], 0x2F4F7A)
    pic.poly([(0.42, 0.5), (0.58, 0.5), (0.56, 0), (0.44, 0)], 0xC8A04A)
    pic.disc(0.5, 0.62, 0.17, 0x2A466E, 1.25)
    pic.disc(0.5, 0.6, 0.115, 0x0E0C12, 1.25)
    for s in (-1, 1):
        pic.disc(0.5 + s * 0.045, 0.62, 0.012, 0xFFE8B0)
        pic.ribbon([(0.5 + s * 0.3, 0.1), (0.5 + s * 0.24, 0.24), (0.5 + s * 0.06, 0.28)], 0.09, 0x28446A, 0.07)
    framed(pic, 0.44, 0.57, 0.34, 0.4, 0xC89A4A, edge=0.034)
    tube([(0.44, 0, 0.82), (0.44, -0.06, 0.81)], 0.005, gilt, smooth=False)
    box((0.44, -0.065, 0.805), (0.2, 0.03, 0.018), gilt, 0.006)
    box((0.44, -0.065, 0.795), (0.18, 0.02, 0.003), shining(0xFFE8B8, 2.4), 0)
    # A glazed case of ledgers, and the city's flag.
    levels = (0.06, 0.24, 0.42, 0.6)
    bay(1.2, 1.88, levels, 0x4A2E1E, 0.16, 0.78, 0x34200F)
    for z in levels:
        books(rng, 1.225, 1.865, z, -0.07, 0.14)
    box((1.54, -0.08, 0.79), (0.74, 0.2, 0.03), wood(0x4A2E1E), 0.008)
    tube([(1.0, -0.08, 0), (0.98, -0.08, 0.8)], 0.008, gilt, smooth=False)
    drum((1.0, -0.08, 0.015), 0.05, 0.03, gilt, top=0.03, sides=30)
    ball((0.98, -0.08, 0.815), 0.018, gilt, 3)
    for t0, t1, color in ((0, 0.4, 0x2F5AA8), (0.4, 0.55, 0xF2EAD8), (0.55, 1, 0x2F5AA8)):
        rows = [[(0.985 + u * (0.14 - 0.05 * t), -0.08 - 0.02 * math.sin(u * 9 + t), 0.78 - 0.4 * t - 0.1 * u * (1 - t)) for u in np.linspace(0, 1, 26)] for t in np.linspace(t0, t1, 8)]
        skin(rows, cloth(color), closed=False)


def council_middle(rng):
    # A councillor's desk with a green lamp, papers and an inkstand, and a chair behind it.
    dark = 0x5A3420
    cushion(0.62, 0.12, 0.26, 0.2, 0.28, 0.05, 0x6A2A2E, 4.0, "hide", (86, 0, 0))
    for s in (-1, 1):
        tube([(0.62 + s * 0.11, 0.13, 0.0), (0.62 + s * 0.11, 0.13, 0.55)], 0.011, wood(dark, "post"), smooth=False)
        box((0.62 + s * 0.23, 0, 0.15), (0.2, 0.2, 0.28), wood(dark, "post"), 0.006)
        for z in (0.07, 0.155, 0.24):
            box((0.62 + s * 0.23, -0.103, z), (0.17, 0.008, 0.07), wood(blend(dark, 0xFFFFFF, 0.1)), 0.004)
            ball((0.62 + s * 0.23, -0.11, z), 0.007, paint(0xC89A4A, 0.3, 0.9), 2)
    box((0.62, 0, 0.3), (0.72, 0.25, 0.022), wood(dark), 0.006)
    box((0.62, -0.01, 0.312), (0.42, 0.18, 0.003), paint(0x2F5A44, 0.5, kind="leather"), 0.001)
    brass = paint(0xC89A4A, 0.25, 1)
    drum((0.38, 0, 0.318), 0.035, 0.012, brass, top=0.02, sides=28)
    drum((0.38, 0, 0.37), 0.006, 0.1, brass, sides=14)
    skin([[(0.38 + 0.075 * u, 0.028 * math.cos(a), 0.415 + 0.026 * math.sin(a)) for a in np.linspace(0, math.pi, 16)] for u in np.linspace(-1, 1, 6)], shining(0x3FA070, 0.8), closed=False)
    tube([(0.32, 0, 0.42), (0.44, 0, 0.42)], 0.008, shining(0xFFF0C8, 2.6), smooth=False)
    for i in range(4):
        box((0.62 + i * 0.004, -0.02, 0.316 + i * 0.002), (0.12, 0.085, 0.0016), paint(0xF4EEDC, 0.8, kind="paper"), 0, (0, 0, 6 - i * 5))
    for i in range(3):
        box((0.86, 0.02, 0.326 + i * 0.026), (0.14, 0.1, 0.024), paint((0x7A2A2A, 0x2F4A3A, 0x2A3A5A)[i], 0.6, kind="leather"), 0.003, (0, 0, i * 7 - 6))
    pot_plant(1.62, 0, 0, 14, 1.35, 0x2F4A5A)


SHOPS = {
    "goods": (goods_back, goods_middle), "arcade": (arcade_back, arcade_middle), "fishStalls": (fish_back, fish_middle), "tailor": (tailor_back, tailor_middle),
    "barber": (barber_back, barber_middle), "hats": (hats_back, hats_middle), "surf": (surf_back, surf_middle), "cafe": (cafe_back, cafe_middle),
    "electronics": (electronics_back, electronics_middle), "ward": (ward_back, ward_middle), "council": (council_back, council_middle),
}
# In the order their sheets lie, which SHEETS of roomSheets.ts has to agree with.
ROOMS = (*HOMES, *SHOPS)


def raise_room(name, middle):
    rng = random.Random(ROOMS.index(name) * 100 + middle)
    if name not in HOMES:
        SHOPS[name][middle](rng)
    elif middle:
        home_middle(name, rng)
    else:
        for x, build in enumerate(HOMES[name]):
            build(x, rng)


def high_of(name):
    return HOME if name in HOMES or name == "council" else SHOP


# ---------- Pictures ----------


def wrap_round():
    """Repeats what crosses either end of the room at the other, so that sheets meet without a seam."""
    bpy.context.view_layer.update()
    for part in [p for p in bpy.context.scene.objects if p.type != "LIGHT"]:
        xs = [(part.matrix_world @ Vector(corner)).x for corner in part.bound_box]
        for by in (-TILES, TILES):
            if max(xs) + by > -0.5 and min(xs) + by < TILES + 0.5:
                twin = part.copy()
                bpy.context.scene.collection.objects.link(twin)
                twin.matrix_world = Matrix.Translation((by, 0, 0)) @ part.matrix_world


def to_size():
    """Brings the kit's worn edges, grime and grain, made for things in metres, down to rooms in tiles."""
    for material in bpy.data.materials:
        for node in material.node_tree.nodes if material.use_nodes else ():
            if node.type == "BEVEL":
                node.inputs["Radius"].default_value *= 0.22
            elif node.type == "AMBIENT_OCCLUSION":
                node.inputs["Distance"].default_value *= 0.45
            elif node.type == "TEX_NOISE":
                node.inputs["Scale"].default_value *= 2.1


def light_up(strength=1.4):
    """The even light of a room: from its ceiling, from the window, and a little from everywhere."""
    world = bpy.data.worlds.new("room")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 0.98, 0.95, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.5 * strength
    for at, target, size, watts in (((1, -0.55, 1.75), (1, -0.1, 0.4), (9, 0.5), 34), ((0.2, -2.6, 1.5), (1, 0, 0.5), (3, 1.4), 26)):
        light = bpy.data.lights.new("panel", "AREA")
        light.shape, light.size, light.size_y, light.energy = "RECTANGLE", *size, watts * strength
        light.color = (1, 0.97, 0.92)
        part = bpy.data.objects.new("panel", light)
        part.location = at
        part.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(part)


def look(x, z, wide, high, down):
    view = bpy.data.cameras.new("eye")
    view.type, view.ortho_scale, view.sensor_fit, view.clip_end = "ORTHO", wide, "HORIZONTAL", 50
    part = bpy.data.objects.new("eye", view)
    tilt = math.radians(down)
    away = Vector((0, -math.cos(tilt), math.sin(tilt)))
    part.location = Vector((x, 0, z)) + away * 6
    part.rotation_euler = (-away).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    scene = bpy.context.scene
    scene.camera = part
    return high * math.cos(tilt)


def photograph(path, wide, high, samples, clear, across, up):
    """The scene as it is lit, then only what gives light of its own."""
    scene = bpy.context.scene
    # Pixels are as wide as they have to be for the room to fill its sheet.
    scene.render.pixel_aspect_x, scene.render.pixel_aspect_y = (1.0, max(1.0, (up / high) / (across / wide)))
    if up / high < across / wide:
        scene.render.pixel_aspect_x, scene.render.pixel_aspect_y = (across / wide) / (up / high), 1.0
    scene.render.film_transparent = clear
    kit.render(path, wide, high, samples, 100, clear, plain=True)
    for part in scene.objects:
        if part.type == "LIGHT":
            part.hide_render = True
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    kit.render(path.with_name(f"{path.stem}-glow.webp"), wide, high, samples // 3, 100, False, plain=True)


def room(name, middle, raw, samples):
    kit.reset()
    look_of_goods()
    raise_room(name, middle)
    wrap_round()
    to_size()
    light_up()
    high = high_of(name)
    up = look(1, high / 2, TILES, high, DOWNWARD)
    photograph(raw / f"{name}-{'middle' if middle else 'back'}.webp", WIDE, HIGH, samples, bool(middle), TILES, up)


def look_of_goods():
    goods.look.start({"room": "shop", "wall": "plaster", "floor": "planks"})


STUFFS = {"cloth": ("cloth", 0.95), "leather": ("leather", 0.5), "hair": ("plain", 0.55), "straw": ("cloth", 0.9), "skin": ("plain", 0.5)}


def person(parts, x):
    """One of the townsfolk, from the shapes and colours the game itself gives them."""
    for part in parts:
        points = np.asarray(part["points"], dtype=float).reshape(-1, 3)
        mesh = bpy.data.meshes.new("townsfolk")
        faces = np.asarray(part["faces"], dtype=int).reshape(-1, 3)
        mesh.from_pydata(points.tolist(), [], faces.tolist())
        for look_ in part["looks"]:
            kind, rough = STUFFS.get(look_["stuff"], ("plain", 0.5))
            glow = look_["glow"] * 3
            mesh.materials.append(paint(look_["color"], rough if look_["metal"] < 0.5 else 0.3, look_["metal"], glow, None if look_["metal"] > 0.4 else kind))
        mesh.polygons.foreach_set("material_index", np.asarray(part["slots"], dtype=int))
        mesh.shade_smooth()
        mesh.update()
        thing = bpy.data.objects.new("townsfolk", mesh)
        bpy.context.scene.collection.objects.link(thing)
        thing.matrix_world = Matrix.Translation((x, 0, 0))


def people(file, raw, samples):
    """Everybody, four to a sheet."""
    crowd = json.loads(Path(file).read_text())
    for sheet in range(math.ceil(len(crowd) / ACROSS)):
        kit.reset()
        look_of_goods()
        for i, parts in enumerate(crowd[sheet * ACROSS:(sheet + 1) * ACROSS]):
            person(parts, (i + 0.5) * PERSON_WIDE)
        light_up()
        up = look(1, PERSON_HIGH / 2 - UNDERFOOT, TILES, PERSON_HIGH, 2)
        photograph(raw / f"people-{sheet}.webp", WIDE, HIGH, samples, True, TILES, up)


# ---------- Sheets ----------


def pixels_of(path):
    image = bpy.data.images.load(str(path))
    image.alpha_mode = "CHANNEL_PACKED"
    image.colorspace_settings.name = "Non-Color"
    wide, high = image.size
    px = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    bpy.data.images.remove(image)
    return px.reshape(high, wide, 4)


def bled(px, times=10, least=0.5):
    """Spreads the colours of what is there into the empty pixels round it, so that soft edges never go dark."""
    out, known = px[..., :3].copy(), px[..., 3] > least
    for _ in range(times):
        total, count = np.zeros_like(out), np.zeros(known.shape)
        for axis, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(known, by, axis)
            total += np.roll(out, by, axis) * near[..., None]
            count += near
        new = ~known & (count > 0)
        out[new] = total[new] / count[new][:, None]
        known = known | new
    out[~known] = px[..., :3][px[..., 3] > 0.5].mean(axis=0)
    return out


def save(px, path):
    high, wide = px.shape[:2]
    image = bpy.data.images.new("sheet", wide, high, alpha=True)
    image.alpha_mode = "CHANNEL_PACKED"
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(px.astype(np.float32).ravel())
    image.filepath_raw, image.file_format = str(path), "WEBP"
    image.save(quality=QUALITY)
    bpy.data.images.remove(image)
    print(path.name, wide, high, path.stat().st_size // 1024, "KB")


def pack(raw, out, names):
    """The two sheets of every room, or of those named, as one picture, the first on top. A back wall's alpha says how much gives light of its own;
    that of what stands in front is nothing, half where something is, and full where that gives light."""
    out.mkdir(parents=True, exist_ok=True)
    for name in names or (*ROOMS, "people"):
        halves = sorted(raw.glob("people-[0-9].webp")) if name == "people" else [raw / f"{name}-back.webp", raw / f"{name}-middle.webp"]
        sheets = []
        for path in halves:
            px = pixels_of(path)
            shines = np.clip(pixels_of(path.with_name(f"{path.stem}-glow.webp"))[..., :3].max(axis=2) / FULL, 0, 1)
            there = px[..., 3]
            cut = there.min() < 0.5
            alpha = there * (0.5 + 0.5 * shines) if cut else shines
            colours = bled(px) if cut else px[..., :3]
            # Never quite nothing, since what is empty loses its colour when it is saved.
            sheets.append(np.concatenate([colours, np.maximum(alpha, LEAST)[..., None]], axis=2))
        save(np.concatenate(sheets[::-1]), out / f"{name}.webp")


def main():
    parser = argparse.ArgumentParser(prog="behindGlass.py")
    parser.add_argument("raw", type=Path)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--people", type=Path)
    parser.add_argument("--pack", type=Path)
    parser.add_argument("--samples", type=int, default=SAMPLES)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    raw = args.raw.resolve()
    raw.mkdir(parents=True, exist_ok=True)
    if args.pack:
        pack(raw, args.pack.resolve(), args.names)
        return
    if args.people:
        people(args.people, raw, args.samples)
    for name in args.names or (() if args.people else ROOMS):
        for middle in (0, 1):
            room(name, middle, raw, args.samples)


if __name__ == "__main__":
    main()
