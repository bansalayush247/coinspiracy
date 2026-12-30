"""Renders the city's trees, palms, beach things and street lamp as the game sees them from above.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/greens.py -- OUT [--draft] [name ...]

Each stands with its foot at the origin and throws its shadow on the ground; `places.json` says where its picture goes.
"""
import argparse
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
from kit import ball, blend, box, drum, paint, place, skin, solid, stone, tube  # noqa: E402
from flowers import BEDS  # noqa: E402
from nature import grass, leaves  # noqa: E402
from solids import SUN, afternoon, frame  # noqa: E402

SAMPLES = 128
DRAFT_SAMPLES = 24
# The city's three greens, a touch deeper than drawn, since sunlight brings its own yellow.
GREENS = (0x7FAE5E, 0x93B44C, 0x6FA06A)
# The same sun as on the buildings, but higher, so that a tree's shadow stays by its foot; and how dark that shadow is.
HIGH = Vector((SUN.x, SUN.y, 1.15)).normalized()
SHADOW = 0.5


ORANGE = 0xF0943A


def pit():
    """The square of soil in a stone kerb that a tree in the paving stands in."""
    kerb = paint(0xB3AA9C, 0.9, kind="stone")
    parts = [box(at, size, kerb, 0.01) for at, size in (((0, -0.28, 0.01), (0.62, 0.07, 0.05)), ((0, 0.28, 0.01), (0.62, 0.07, 0.05)), ((-0.28, 0, 0.01), (0.07, 0.5, 0.05)), ((0.28, 0, 0.01), (0.07, 0.5, 0.05)))]
    parts.append(box((0, 0, 0.0), (0.5, 0.5, 0.03), paint(0x4A3628, 0.95, kind="ground"), 0))
    rng = np.random.default_rng(4)
    return parts + [grass([(x, y, 0.015) for x, y in rng.uniform(-0.22, 0.22, (26, 2))], 0.05, 0x71803E, 4, 6)]


# How each kind of leafy tree grows: how high it stands, where its trunk forks and its leaves begin, how wide its crown is
# and how far up it is widest, how full it is, how many boughs of leaves it has, how big and how flat they are, how far
# they droop, how wide the trunk is, whether the trunk runs on to the top, and the colour of its bark.
KINDS = {
    "oak": dict(high=1.66, fork=0.46, low=0.62, wide=0.72, widest=0.4, full=0.5, boughs=15, bough=0.25, flat=0.68, droop=0.12, trunk=0.088, leader=False, bark=0x6A5644),
    "lime": dict(high=2.0, fork=0.6, low=0.66, wide=0.44, widest=0.34, full=0.66, boughs=16, bough=0.2, flat=0.8, droop=0.3, trunk=0.06, leader=True, bark=0x75685A),
    "plane": dict(high=1.9, fork=0.78, low=0.92, wide=0.56, widest=0.5, full=0.55, boughs=10, bough=0.23, flat=0.66, droop=0.15, trunk=0.066, leader=False, bark=0xA89A80),
    "maple": dict(high=1.72, fork=0.46, low=0.6, wide=0.52, widest=0.46, full=0.45, boughs=18, bough=0.19, flat=0.85, droop=0.06, trunk=0.06, leader=False, bark=0x6E5A4C),
    "elm": dict(high=2.0, fork=0.56, low=0.86, wide=0.64, widest=0.62, full=0.6, boughs=12, bough=0.22, flat=0.56, droop=0.4, trunk=0.064, leader=False, bark=0x5F5044),
    "alder": dict(high=1.85, fork=0.12, low=0.5, wide=0.42, widest=0.36, full=0.8, boughs=12, bough=0.2, flat=0.8, droop=0.12, trunk=0.05, leader=False, bark=0x6B6052),
    "birch": dict(high=2.25, fork=0.7, low=0.78, wide=0.27, widest=0.34, full=0.8, boughs=14, bough=0.145, flat=1.05, droop=0.5, trunk=0.045, leader=True, bark=0xE4DFD2),
    "cherry": dict(high=1.42, fork=0.42, low=0.62, wide=0.7, widest=0.52, full=0.6, boughs=13, bough=0.2, flat=0.6, droop=0.15, trunk=0.064, leader=False, bark=0x5A4038),
    "pear": dict(high=1.8, fork=0.52, low=0.62, wide=0.36, widest=0.32, full=0.72, boughs=13, bough=0.175, flat=0.95, droop=0.02, trunk=0.055, leader=True, bark=0x5C4C42),
    "orange": dict(high=1.3, fork=0.44, low=0.54, wide=0.38, widest=0.45, full=0.45, boughs=12, bough=0.18, flat=0.85, droop=0.08, trunk=0.055, leader=False, bark=0x77624E),
}
SPRAYS_ON_BOUGH, LEAVES_IN_SPRAY = 12, 105


def limb(points, thick, thin, bark):
    """A branch through points, tapering from `thick` to `thin`."""
    points = [Vector(p) for p in points]
    rows = []
    for i, p in enumerate(points):
        way = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        across = way.cross(Vector((0.31, 0.95, 0.07))).normalized()
        up = way.cross(across)
        r = thick + (thin - thick) * i / (len(points) - 1)
        rows.append([tuple(p + across * r * math.cos(a) + up * r * math.sin(a)) for a in np.linspace(0, math.tau, 10, endpoint=False)])
    return skin(rows, bark)


def bend(a, b, sag, steps=7):
    """A curve from one place to another that leaves upward, `sag` high in its middle."""
    a, b = Vector(a), Vector(b)
    return [a.lerp(b, t) + Vector((0, 0, sag * math.sin(t * math.pi))) for t in np.linspace(0, 1, steps)]


def leafy(seed, green, kind, bloom=None):
    """A broad-leaved tree: a trunk, limbs, a twig to every spray of leaves, and a crown as uneven as those make it."""
    k = KINDS[kind]
    rng = np.random.default_rng(seed)
    bark, thick, high = paint(k["bark"], 0.9, kind="rock"), k["trunk"], k["high"]
    lean = rng.uniform(-0.05, 0.05, 2)
    fork = Vector((lean[0], lean[1], k["fork"]))
    parts = [limb([(0, 0, -0.02), (0, 0, 0.03)], thick * 1.9, thick * 1.35, bark), limb([(0, 0, 0.02), (lean[0] * 0.2, lean[1] * 0.2, fork.z * 0.4), tuple(fork)], thick * 1.35, thick * 0.85, bark)]
    peak = math.log(0.5) / math.log(k["widest"])
    if k["leader"]:
        line = [fork.lerp(Vector((fork.x + rng.uniform(-0.05, 0.05), fork.y, high * 0.93)), t) + Vector((0.02 * math.sin(t * 7), 0.02 * math.cos(t * 6) - 0.02, 0)) for t in np.linspace(0, 1, 9)]
        parts.append(limb(line, thick * 0.85, thick * 0.12, bark))
    turn = rng.uniform(0, math.tau)
    shades = [[], [], [], []]
    for i in range(k["boughs"]):
        up = (i + 0.5) / k["boughs"]
        t = float(np.clip(up + rng.uniform(-0.04, 0.04), 0.04, 0.95))
        a = turn + i * 2.39996 + rng.uniform(-0.3, 0.3)
        big = k["bough"] * rng.uniform(0.78, 1.25)
        foot, crest = k["low"] + big * k["flat"] * 0.55, high - big * k["flat"]
        out = k["wide"] * math.sin(math.pi * t ** peak) ** k["full"] * rng.uniform(0.62, 1.05)
        middle = Vector((fork.x + out * math.cos(a), fork.y + out * math.sin(a), foot + (crest - foot) * t))
        root = line[min(7, int(up * 7))] if k["leader"] else fork
        way = bend(root, middle, 0.07 * (1 - up) + 0.02, 9)
        way = [p + Vector(tuple(rng.normal(0, 0.011, 3))) * (0 < j < 8) for j, p in enumerate(way)]
        parts.append(limb(way, thick * (0.42 if k["leader"] else 0.58), thick * 0.15, bark))
        for _ in range(SPRAYS_ON_BOUGH):
            # Sprays ride on the top and sides of their bough; its underside is left open, so limbs and sky show through.
            side = rng.normal(0, 1, 3)
            side /= np.linalg.norm(side)
            side[2] = abs(side[2]) if rng.random() < 0.82 else side[2] * 0.6
            far = big * rng.uniform(0.35, 1) ** 0.5
            hang = k["droop"] * far * max(0.0, 1 - side[2]) * 0.8
            tuft = Vector((middle.x + side[0] * far, middle.y + side[1] * far, min(high, middle.z + side[2] * far * k["flat"] - hang)))
            parts.append(limb(bend(way[int(rng.integers(5, 9))], tuft, 0.015, 5), thick * 0.12, thick * 0.04, bark))
            size = k["bough"] * 0.42 * rng.uniform(0.75, 1.25)
            tone = rng.normal(0, 0.1)
            for off in rng.normal(0, 0.46, (LEAVES_IN_SPRAY, 3)):
                off *= min(1.0, 1.05 / (float(np.linalg.norm(off)) + 1e-9)) * size
                off[2] *= 0.7
                at = np.array(tuft) + off
                # What the sun reaches is lighter; the underside of a bough and the middle of the crown stay dark.
                sunny = 0.5 + 0.42 * (at[2] - middle.z) / (big * k["flat"]) + 0.14 * t + tone + rng.normal(0, 0.1)
                shades[0 if sunny < 0.5 else 1 if sunny < 0.74 else 2 if sunny < 0.98 else 3].append((tuple(at), tuple(off / size + side * 0.9 + (0, 0, 0.3))))
    size = 0.024 if kind == "birch" else 0.028
    if bloom is None or bloom == ORANGE:
        base = GREENS[green]
        for i, color in enumerate((blend(base, 0x24401F, 0.42), blend(base, 0x35552A, 0.16), blend(base, 0xB4B24A, 0.14), blend(base, 0xD2C45A, 0.32))):
            if shades[i]:
                parts.append(leaves(shades[i], size, color, seed + i))
        if bloom == ORANGE:
            outer = shades[2] + shades[3]
            parts += [ball(tuple(np.array(at) + np.array(way) * 0.02), 0.03, paint(bloom, 0.45), 3) for at, way in (outer[int(i)] for i in rng.choice(len(outer), 60, replace=False))]
        return parts
    # In blossom hardly a green leaf shows.
    for i, color in enumerate((blend(bloom, 0x8A6070, 0.28), bloom, blend(bloom, 0xFFFFFF, 0.3), blend(bloom, 0xFFFFFF, 0.55))):
        if shades[i]:
            parts.append(leaves(shades[i], size * 0.9, color, seed + i, 1.3))
    return parts + [leaves(shades[1][::11] + shades[2][::11], size * 0.9, GREENS[green], seed + 9)]


def weeping(seed, green, bloom):
    """A weeping cherry: its limbs arch over and long strings of blossom hang almost to the ground."""
    rng = np.random.default_rng(seed)
    bark = paint(0x5A4038, 0.9, kind="rock")
    fork = Vector((0.03, -0.02, 0.86))
    parts = [limb([(0, 0, -0.02), (0, 0, 0.03)], 0.11, 0.08, bark), limb([(0, 0, 0.02), (-0.03, 0.02, 0.45), tuple(fork)], 0.08, 0.055, bark)]
    spots, green_spots = [], []
    for i in range(46):
        a = i * 2.4 + rng.uniform(-0.2, 0.2)
        reach = 0.16 + 0.56 * math.sqrt((i + 0.5) / 46) * rng.uniform(0.88, 1.08)
        crest = fork + Vector((reach * 0.62 * math.cos(a), reach * 0.62 * math.sin(a), 0.62 - 0.42 * reach + rng.uniform(-0.05, 0.05)))
        foot = fork + Vector((reach * math.cos(a), reach * math.sin(a), -0.1 - 0.42 * reach * rng.uniform(0.5, 1.5)))
        parts.append(limb(bend(fork, crest, 0.06, 5), 0.02, 0.008, bark))
        string = [crest.lerp(foot, t) + Vector((math.cos(a), math.sin(a), 0)) * 0.1 * math.sin(t * math.pi) for t in np.linspace(0, 1, 12)]
        parts.append(limb(string, 0.007, 0.003, bark))
        for _ in range(250):
            t = rng.uniform(0, 1)
            at = crest.lerp(foot, t) + Vector((math.cos(a), math.sin(a), 0)) * 0.1 * math.sin(t * math.pi)
            at = np.array(at) + rng.normal(0, 0.032 + 0.05 * (1 - t) ** 2, 3)
            (green_spots if rng.random() < 0.08 else spots).append((tuple(at), (math.cos(a) * 0.5, math.sin(a) * 0.5, -0.5)))
    parts += [leaves(spots[::2], 0.028, bloom, seed, 1.3), leaves(spots[1::2], 0.028, blend(bloom, 0xFFFFFF, 0.35), seed + 1, 1.3), leaves(green_spots, 0.028, GREENS[green], seed + 2)]
    return parts


def column(seed, green, high=2.3, wide=0.33, clumps=0.3, dark=0.0):
    """A tall narrow tree, its branches held close and leaves all the way down."""
    rng = np.random.default_rng(seed)
    spots = []
    for _ in range(10000):
        t = rng.uniform(0, 1) ** 0.8
        a = rng.uniform(0, math.tau)
        # Plumes of leaves climb round the trunk, each with an edge of shade.
        plume = 1 - clumps + clumps * abs(math.sin(a * 2.5 + t * 11 + seed) * math.cos(t * 19 + a + seed))
        r = wide * math.sin(min(1, 0.1 + t * 0.93) * math.pi) ** 0.6 * plume * rng.uniform(0.25, 1) ** 0.35
        spots.append(((r * math.cos(a), r * math.sin(a), high * (0.1 + 0.9 * t)), (math.cos(a) * 0.6, math.sin(a) * 0.6, 0.9)))
    trunk = skin([[(r * math.cos(a), r * math.sin(a), z) for a in np.linspace(0, math.tau, 14, endpoint=False)] for r, z in ((0.085, 0), (0.055, 0.1), (0.042, 0.8), (0.012, high * 0.86))], paint(0x7A6A58, 0.9, kind="rock"))
    tone = blend(GREENS[green], 0x1C352A, dark)
    return [trunk, leaves(spots[:5000], 0.032, tone, seed), leaves(spots[5000:], 0.032, blend(tone, 0xBFB04A, 0.2 * (1 - dark)), seed + 1)]


def spruce(seed, green, whorls=17, reach=0.62, droop=0.32, thick=1.0):
    """A conifer: whorls of boughs thick with needles, the lower ones drooping."""
    rng = np.random.default_rng(seed)
    high, needles, parts = 2.25, [], []
    wood = paint(0x5E4334, 0.9, kind="rock")
    parts.append(skin([[(r * math.cos(a), r * math.sin(a), z) for a in np.linspace(0, math.tau, 14, endpoint=False)] for r, z in ((0.085, 0), (0.06, 0.15), (0.045, 1.0), (0.006, high))], wood))
    for i in range(whorls):
        t = i / (whorls - 1)
        z = 0.32 + (high - 0.42) * t
        far = reach * (1 - t) ** 0.85 + 0.05
        for k in range(9 if t < 0.8 else 6):
            a = k * math.tau / 9 + i * 0.7 + rng.uniform(-0.2, 0.2)
            long = far * rng.uniform(0.78, 1.1)
            way = np.array((math.cos(a), math.sin(a), 0))
            line = [np.array((0, 0, z)) + way * long * s + np.array((0, 0, -droop * long * s * s + 0.1 * long * s)) for s in np.linspace(0, 1, 6)]
            parts.append(tube([tuple(p) for p in line], 0.009 * (1.2 - t), wood))
            for _ in range(int((150 * long / 0.6 + 24) * thick)):
                s = rng.uniform(0.12, 1)
                spread = 0.16 * long * (1.15 - s)
                side = np.array((-way[1], way[0], 0)) * rng.uniform(-1, 1) * spread * 2
                at = line[0] + way * long * s + side + np.array((0, 0, -droop * long * s * s + 0.1 * long * s + rng.normal(0, 0.012)))
                needles.append((tuple(at), tuple(way * 0.8 + side * 3 + np.array((0, 0, -0.1)))))
    parts.append(leaves(needles, 0.019, blend(GREENS[green], 0x1E3A2E, 0.45), seed, 3.6))
    return parts


def stone_pine(seed, green):
    """A pine of the coast: a long bare trunk, red toward the top, under flat clouds of needles."""
    rng = np.random.default_rng(seed)
    low, high_bark = paint(0x6B5142, 0.9, kind="rock"), paint(0xA8694A, 0.85, kind="rock")
    parts = [limb([(0, 0, -0.02), (0, 0, 0.04)], 0.13, 0.09, low), limb([(0, 0, 0.02), (0.05, -0.03, 0.4), (0.03, 0.0, 0.85)], 0.09, 0.07, low), limb([(0.03, 0.0, 0.84), (-0.03, 0.03, 1.2), (0.02, 0.0, 1.55)], 0.07, 0.045, high_bark)]
    needles, top = [], Vector((0.02, 0.0, 1.5))
    for i in range(9):
        a, out = i * 2.4 + 0.5, (0.12 if i > 6 else 0.5) * rng.uniform(0.8, 1.15)
        middle = Vector((out * math.cos(a), out * math.sin(a), 1.62 + 0.36 * (i / 8) + rng.uniform(-0.08, 0.06)))
        parts.append(limb(bend(top - Vector((0, 0, rng.uniform(0, 0.28))), middle, 0.03, 6), 0.026, 0.01, high_bark))
        size = rng.uniform(0.24, 0.34)
        for _ in range(1500):
            way = rng.normal(0, 1, 3)
            way /= np.linalg.norm(way)
            way[2] = abs(way[2]) if rng.random() < 0.8 else way[2]
            at = np.array(middle) + way * (size, size, size * 0.4) * rng.uniform(0.3, 1) ** 0.4
            needles.append((tuple(at), tuple(way * (0.7, 0.7, 1) + (0, 0, 0.5))))
    parts += [leaves(needles[::2], 0.019, blend(GREENS[green], 0x2A4A2E, 0.4), seed, 3.4), leaves(needles[1::2], 0.019, blend(GREENS[green], 0x2A4A2E, 0.15), seed + 1, 3.4)]
    return parts


def palm_trunk(high, lean, thick, thin, bark, ridge=0.008, every=4, turn=0.8):
    """A palm's trunk, ringed by the scars of its old leaves and leaning towards `turn`; also returns where it ends."""

    def at(t):
        return Vector((lean * t * t * math.cos(turn), lean * t * t * math.sin(turn), high * t))

    rows = []
    for i in range(120):
        t = i / 119
        p, r = at(t), thick + (thin - thick) * t ** 0.6 + thick * 0.5 * max(0, 0.07 - t) / 0.07 + ridge * ((i % every) / (every - 1))
        rows.append([(p.x + r * math.cos(a), p.y + r * math.sin(a), p.z) for a in np.linspace(0, math.tau, 18, endpoint=False)])
    return skin(rows, paint(bark, 0.9, kind="rock")), at(1)


def feathers(top, seed, count, reach, first, last, sag, color, leaflet=0.27, fine=52):
    """A palm's head of feathered leaves: the young ones stand up in the middle, the old ones hang lowest."""
    rng = np.random.default_rng(seed)
    stem = paint(blend(color, 0xA8A455, 0.4), 0.55)
    parts, fresh, old = [], ([], []), ([], [])
    for f in range(count):
        age = f / (count - 1)
        a = f * 2.39996 + rng.uniform(-0.18, 0.18)
        pitch = math.radians(first + (last - first) * age ** 0.85 + rng.uniform(-6, 6))
        long = reach * (0.62 + 0.38 * math.sin(math.pi * min(1, 0.25 + age * 0.75))) * rng.uniform(0.9, 1.08)
        fall, drift = sag * rng.uniform(0.8, 1.2) * (1 - 0.35 * age), rng.uniform(-0.3, 0.3)
        p, spine = top + Vector((0.03 * math.cos(a), 0.03 * math.sin(a), 0)), []
        for i in range(fine + 1):
            t = i / fine
            spine.append(p.copy())
            tilt, head = pitch - fall * t ** 1.4, a + drift * t
            p += Vector((math.cos(tilt) * math.cos(head), math.cos(tilt) * math.sin(head), math.sin(tilt))) * long / fine
        parts.append(limb(spine[::4], 0.011, 0.0022, stem))
        verts, faces = old if age > 0.72 else fresh
        for i in range(6, fine + 1):
            t = i / fine
            along = (spine[i] - spine[i - 1]).normalized()
            flat = along.cross(Vector((0, 0, 1)))
            flat = flat.normalized() if flat.length > 0.05 else Vector((-math.sin(a), math.cos(a), 0))
            lift = flat.cross(along)
            size = reach * leaflet * (0.3 + 0.7 * math.sin(math.pi * min(1, 0.12 + 0.86 * t)) ** 0.7)
            for side in (-1, 1):
                size_ = size * rng.uniform(0.85, 1.1)
                way = (flat * side * (1.0 - 0.55 * t) + along * (0.45 + 0.75 * t) + lift * rng.uniform(0.02, 0.3)).normalized()
                half = along * 0.0085
                middle = spine[i] + way * size_ * 0.55
                tip = spine[i] + way * size_ - Vector((0, 0, size_ * rng.uniform(0.18, 0.46)))
                n = len(verts)
                verts += [tuple(v) for v in (spine[i] - half, spine[i] + half, middle + half * 1.15, middle - half * 1.15, tip)]
                faces += [(n, n + 1, n + 2, n + 3), (n + 3, n + 2, n + 4)]
    for (verts, faces), tone in ((fresh, color), (old, blend(color, 0xB09A4E, 0.3))):
        parts.append(solid(verts, faces, paint(tone, 0.45, kind="leaf")))
    return parts


def coconut_palm(seed, high, lean, turn):
    """A coconut palm: a slim leaning trunk, long arching leaves and nuts under them."""
    trunk, top = palm_trunk(high, lean, 0.082, 0.052, 0x9A846C, turn=turn)
    rng = np.random.default_rng(seed)
    nuts = [ball(tuple(top + Vector((0.11 * math.cos(a), 0.11 * math.sin(a), rng.uniform(-0.16, -0.06)))), 0.062, paint(0x8FA04A if i % 3 else 0xA8803E, 0.55), 3, (0.9, 0.9, 1.15)) for i, a in enumerate(np.linspace(0, 5.6, 8))]
    return [trunk] + nuts + feathers(top, seed, 25, 1.22, 78, -28, 1.25, 0x5F8A3C)


def date_palm(seed):
    """A date palm: a stout scaly trunk, a round head of stiff grey-green leaves and bunches of dates."""
    trunk, top = palm_trunk(1.75, 0.05, 0.125, 0.11, 0x86694E, 0.022, 5)
    rng = np.random.default_rng(seed)
    parts = [trunk, ball(tuple(top), 0.13, paint(0x7E6446, 0.9, kind="rock"), 4, (1, 1, 1.1))]
    for i in range(6):
        a = i * math.tau / 6 + 0.4
        out = np.array((math.cos(a), math.sin(a), 0))
        hang = np.array(top) + out * 0.3 + (0, 0, -0.2)
        parts.append(limb(bend(top, Vector(tuple(hang + (0, 0, 0.08))), 0.1), 0.012, 0.006, paint(0xD08A3A, 0.6)))
        parts += [ball(tuple(hang + rng.normal(0, 1, 3) * (0.04, 0.04, 0.07)), 0.02, paint(0xB4622A, 0.45), 2) for _ in range(34)]
    return parts + feathers(top, seed, 44, 1.06, 86, -38, 0.62, 0x748F5E, 0.2, 46)


def fan_palm(seed, high, lean):
    """A fan palm: a thin trunk, pleated leaves like open hands, and last year's leaves hanging dry beneath."""
    rng = np.random.default_rng(seed)
    trunk, top = palm_trunk(high, lean, 0.075, 0.055, 0x8E7A66, 0.006, 3)
    parts, sets = [trunk], {"green": ([], []), "young": ([], []), "dry": ([], [])}
    stem = paint(0x8E9A4C, 0.55)
    count = 38
    for f in range(count):
        age = f / (count - 1)
        a, dry = f * 2.39996 + rng.uniform(-0.2, 0.2), age > 0.76
        pitch = math.radians(80 - 105 * age if not dry else rng.uniform(-82, -64))
        way = Vector((math.cos(pitch) * math.cos(a), math.cos(pitch) * math.sin(a), math.sin(pitch)))
        reach = (0.2 if dry else 0.4) * rng.uniform(0.85, 1.15)
        root = top - Vector((0, 0, rng.uniform(0.02, 0.3) if dry else 0.04 * age))
        palm = root + way * reach - Vector((0, 0, 0.0 if dry else 0.09 * age))
        if not dry:
            parts.append(limb(bend(root, palm, 0.03, 5), 0.009, 0.005, stem))
        side = way.cross(Vector((0, 0, 1))).normalized()
        face = side.cross(way).normalized()
        verts, faces = sets["dry" if dry else "young" if age < 0.3 else "green"]
        size, fingers = (0.34 if dry else 0.4) * rng.uniform(0.88, 1.1), 30
        spread = math.radians(50 if dry else 118)
        for i in range(fingers):
            b = -spread + 2 * spread * i / (fingers - 1)
            out = (way * math.cos(b) + side * math.sin(b) + face * 0.16 * math.cos(b * 1.4)).normalized()
            across = (side * math.cos(b) - way * math.sin(b)).normalized()
            long = size * (0.74 + 0.26 * math.cos(b)) * rng.uniform(0.92, 1.06)
            wide = across * long * 0.64 * math.sin(spread / fingers) * 1.05
            pleat = face * 0.012 * (1 if i % 2 else -1)
            middle = palm + out * long * 0.62
            tip = palm + out * long - Vector((0, 0, long * rng.uniform(0.12, 0.34)))
            n = len(verts)
            verts += [tuple(v) for v in (palm, middle - wide + pleat, middle + wide - pleat, tip)]
            faces += [(n, n + 1, n + 2), (n + 1, n + 3, n + 2)]
    for name, tone in (("green", 0x62883F), ("young", 0x86A24A), ("dry", 0xA98C5C)):
        verts, faces = sets[name]
        parts.append(solid(verts, faces, paint(tone, 0.5, kind="leaf")))
    return parts


def twin_palms(seed):
    """Two fan palms from one root, leaning apart."""
    return fan_palm(seed, 2.75, 0.34) + place(fan_palm(seed + 1, 2.05, 0.4), (-0.08, -0.09, 0), (0, 0, 165))


def beach_rock(seed):
    parts = [stone((0, 0, 0.08), 0.33, 0x8E8078, seed, (1.15, 0.85, 0.72)), stone((0.3, -0.18, 0.03), 0.15, 0x7E726C, seed + 1, (1, 1, 0.7)), stone((-0.31, -0.2, 0.02), 0.09, 0x988A80, seed + 2)]
    return parts


def umbrella(color):
    """A beach umbrella over a striped towel."""
    parts = [drum((0, 0, 0.88), 0.016, 1.8, paint(0xC09468, 0.5, kind="post"), sides=16)]
    gores = 12
    for g in range(gores):
        a = np.linspace(g, g + 1, 9) / gores * math.tau
        rows = []
        for s in np.linspace(0.01, 1, 14):
            sag = 1 - 0.045 * np.sin(np.linspace(0, math.pi, 9)) * s
            rows.append(np.stack([0.78 * s * sag * np.cos(a), 0.78 * s * sag * np.sin(a), np.full(9, 1.82 - 0.34 * s ** 1.9)], -1))
        fall = rows[-1] + np.array((0, 0, -0.05))
        rows.append(fall)
        parts.append(skin(np.stack(rows), paint(color if g % 2 else 0xF3EBDC, 0.8, kind="cloth"), closed=False))
    parts.append(ball((0, 0, 1.84), 0.028, paint(0xE8DCC4, 0.4), 3))
    towel = [[(x, y, 0.012 + 0.006 * math.sin(x * 21 + y * 13)) for x in np.linspace(-0.34, 0.42, 30)] for y in np.linspace(-0.28, 0.1, 18)]
    parts.append(skin(towel, paint(blend(color, 0xFFF8EC, 0.6), 0.95, kind="cloth"), closed=False))
    for x in (-0.24, 0.3):
        parts.append(skin([[(x + dx, y, 0.018 + 0.006 * math.sin((x + dx) * 21 + y * 13)) for dx in np.linspace(-0.035, 0.035, 5)] for y in np.linspace(-0.28, 0.1, 18)], paint(color, 0.95, kind="cloth"), closed=False))
    return parts


def tide_ledge(seed):
    """Low flat slabs that the sea has split, with weed on them, mussels in the cracks and a starfish."""
    rng = np.random.default_rng(seed)
    parts = [stone((0.02, 0.03, 0.03), 0.36, 0x6F6A66, seed, (1.25, 0.8, 0.34)), stone((-0.3, -0.13, 0.02), 0.2, 0x7B7570, seed + 1, (1.1, 0.9, 0.36)), stone((0.2, -0.24, 0.01), 0.17, 0x5F5B5A, seed + 2, (1.3, 0.7, 0.4)), stone((-0.1, 0.02, 0.1), 0.17, 0x837B72, seed + 3, (1.3, 1, 0.36))]
    weed = [((x, y, 0.1 + 0.05 * rng.random()), (x, y, -0.2)) for x, y in rng.normal((0.24, 0.02), (0.09, 0.07), (260, 2))]
    parts.append(leaves(weed, 0.03, 0x4E6B2E, seed, 2.6))
    for _ in range(40):
        a = rng.uniform(0, math.tau)
        parts.append(ball((-0.17 + 0.05 * math.cos(a) + rng.normal(0, 0.02), -0.13 + 0.06 * math.sin(a), 0.07), 0.014, paint(0x23273A, 0.3), 2, (0.7, 1.3, 0.7)))
    star = [(-0.08 + r * math.cos(a), 0.0 + r * math.sin(a), 0.163) for a, r in ((k * math.tau / 10 + 0.3, 0.075 if k % 2 == 0 else 0.026) for k in range(10))]
    rows = [[(-0.08 + (x + 0.08) * t, y * t, z + 0.02 * (1 - t)) for x, y, z in star] for t in (0.05, 0.5, 1)]
    return parts + [skin(rows, paint(0xD8683C, 0.75, kind="stone"))]


def parasol(color):
    """A tilted parasol with a scalloped, fringed edge, over a wooden lounger with a cushion."""
    wood, cloth, white = paint(0xA8794E, 0.55, kind="post"), paint(color, 0.8, kind="cloth"), paint(0xF6F1E4, 0.8, kind="cloth")
    parts = [drum((0.06, 0.2, 0.5), 0.017, 1.05, wood, sides=16), drum((0.06, 0.2, 0.03), 0.13, 0.06, paint(0xD2CABB, 0.9, kind="stone"), sides=28)]
    ribs, head = 8, []
    for g in range(ribs):
        a = np.linspace(g, g + 1, 13) / ribs * math.tau
        sag = 1 - 0.07 * np.sin(np.linspace(0, math.pi, 13))
        rows = [np.stack([0.74 * s * (1 - (1 - sag) * s) * np.cos(a), 0.74 * s * (1 - (1 - sag) * s) * np.sin(a), 0.44 * np.sqrt(np.full(13, 1.0 - 0.86 * s * s))], -1) for s in np.linspace(0.01, 1, 16)]
        parts_of = [(rows[:12], cloth), (rows[11:14], white), (rows[13:], cloth)]
        head += [skin(np.stack(r), c, closed=False) for r, c in parts_of]
        edge = rows[-1]
        drop = 0.035 + 0.05 * np.abs(np.sin(np.linspace(0, 3 * math.pi, 13)))
        head.append(skin(np.stack([edge, edge + np.stack([np.zeros(13), np.zeros(13), -drop], -1)]), white, closed=False))
        rib = [(0.74 * s * math.cos(a[0]), 0.74 * s * math.sin(a[0]), 0.44 * math.sqrt(1 - 0.86 * s * s) - 0.012) for s in np.linspace(0.02, 1, 9)]
        head.append(tube(rib, 0.006, wood))
    head += [drum((0, 0, 0.02), 0.015, 0.8, wood, sides=14), ball((0, 0, 0.47), 0.03, wood, 3)]
    parts += place(head, (0.03, 0.17, 1.28), (14, -10, 0))
    bed = [box((0, y, 0.17), (0.78, 0.03, 0.035), wood, 0.006) for y in (-0.16, 0.16)]
    bed += [box((x, 0, 0.19), (0.045, 0.34, 0.014), wood, 0.004) for x in np.linspace(-0.36, 0.36, 13)]
    bed += [box((x, y, 0.08), (0.035, 0.035, 0.17), wood, 0.005) for x in (-0.32, 0.32) for y in (-0.15, 0.15)]
    bed += [box((0.1, 0, 0.225), (0.56, 0.31, 0.055), cloth, 0.024)] + [box((x, 0, 0.255), (0.03, 0.312, 0.006), white, 0.002) for x in (-0.06, 0.1, 0.26)]
    bed += place([box((-0.17, 0, 0.02), (0.36, 0.31, 0.05), cloth, 0.024), box((-0.2, 0, -0.012), (0.42, 0.34, 0.016), wood, 0.004), box((-0.27, 0, 0.06), (0.13, 0.24, 0.05), white, 0.022)], (-0.16, 0, 0.21), (0, 38, 0))
    return parts + place(bed, (-0.02, -0.17, 0), (0, 0, 8))


def lamp():
    """The street light: a slim pole, an arm out over the road and a flat lit head."""
    steel, dark = paint(0x4A4C54, 0.45, 0.8), paint(0x2B2C32, 0.5, 0.6)
    high = 104 / 39.19
    # The arm leaves toward the right of the screen, 22 art pixels out, as the drawing's does.
    out = np.array((1, 1, 0)) / math.sqrt(2) * (44 / 90.51)
    top = np.array((0, 0, high))
    parts = [drum((0, 0, 0.025), 0.1, 0.05, dark, sides=24), drum((0, 0, 0.16), 0.04, 0.3, steel, 0.026, 20), drum((0, 0, high / 2 + 0.1), 0.024, high - 0.2, steel, 0.017, 20)]
    parts.append(tube([tuple(top - (0, 0, 0.12)), tuple(top + out * 0.12 + (0, 0, 0.02)), tuple(top + out * 0.6 + (0, 0, 0.06)), tuple(top + out + (0, 0, 0.075))], 0.014, steel))
    head = [box((0, 0, 0), (0.36, 0.1, 0.035), dark, 0.012), box((0.0, 0, -0.022), (0.3, 0.075, 0.012), paint(0xFFE9BE, 0.4, 0, 3.0), 0.002)]
    return parts + place(head, tuple(top + out + (0, 0, 0.075)), (0, 0, 45))


PICTURES = {
    "pit": pit,
    "broad-0-0": lambda: leafy(11, 0, "oak"),
    "broad-0-1": lambda: leafy(12, 0, "alder"),
    "broad-1-0": lambda: leafy(14, 1, "lime"),
    "broad-1-1": lambda: leafy(15, 1, "plane"),
    "broad-2-0": lambda: leafy(17, 2, "elm"),
    "broad-2-1": lambda: leafy(18, 2, "maple"),
    "pink-0": lambda: leafy(31, 2, "cherry", 0xFFC2D2),
    "pink-1": lambda: weeping(32, 2, 0xFFB4C8),
    "white-0": lambda: leafy(41, 2, "pear", 0xFFFFFF),
    "citrus-0": lambda: leafy(47, 1, "orange", ORANGE),
    "poplar-0": lambda: column(5, 0),
    "poplar-1": lambda: leafy(6, 1, "birch"),
    "poplar-2": lambda: column(7, 2, 2.45, 0.24, 0.16, 0.45),
    "pine-0": lambda: spruce(8, 0),
    "pine-1": lambda: stone_pine(9, 1),
    "pine-2": lambda: spruce(10, 2, 12, 0.5, -0.12, 1.25),
    "palm-0": lambda: coconut_palm(3, 2.45, 0.3, 3.7),
    "palm-1": lambda: date_palm(8),
    "palm-2": lambda: twin_palms(13),
    "palm-3": lambda: coconut_palm(18, 2.8, 0.85, 0.6),
    "rock-0": lambda: beach_rock(3),
    "rock-1": lambda: tide_ledge(9),
    "umbrella-coral": lambda: umbrella(0xE8705C),
    "umbrella-teal": lambda: parasol(0x3F9DAB),
    "lamp": lamp,
    **{f"bed-{name}": lambda bed=bed, seed=seed: bed(seed) for seed, (name, bed) in enumerate(BEDS.items(), 61)},
}


def corners_of(parts):
    """Every corner of what was built, and where the farthest of its shadow falls."""
    bpy.context.view_layer.update()
    found = []
    for part in parts:
        reach = np.array([tuple(part.matrix_world @ v.co) for v in part.to_mesh().vertices])
        found.append(reach)
    return with_shade(np.concatenate(found))


def with_shade(corners):
    """The corners, and where on the ground the shadow of each falls."""
    return np.concatenate([corners, corners - np.outer(np.maximum(corners[:, 2], 0) / HIGH.z, np.array(HIGH))])


def thinned(pixels):
    """Rows of RGBA with the cast shadow, which is all that is black and see-through, thinned to match the painted ones in the city."""
    shade = 1 - np.clip(pixels[:, :3].max(axis=1) / 0.06, 0, 1)
    pixels[pixels[:, 3] < 0.05, 3] = 0
    pixels[:, 3] *= 1 - shade * (pixels[:, 3] < 0.99) * (1 - SHADOW)
    return pixels


def lighten(picture):
    """Thins the shadow in a picture on disk."""
    image = bpy.data.images.load(str(picture))
    wide, high = image.size
    pixels = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    image.pixels.foreach_set(thinned(pixels.reshape(-1, 4)).ravel())
    image.file_format = "WEBP"
    image.save(filepath=str(picture), quality=84)


def main():
    parser = argparse.ArgumentParser(prog="greens.py")
    parser.add_argument("out", type=Path)
    parser.add_argument("names", nargs="*", help="pictures to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    unknown = [n for n in args.names if n not in PICTURES]
    if unknown:
        parser.error(f"no picture called {', '.join(unknown)}")
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "places.json"
    places = json.loads(listing.read_text()) if listing.exists() else {}
    for name in args.names or PICTURES:
        kit.reset()
        corners = corners_of(PICTURES[name]())
        ground = afternoon(corners, HIGH)
        ground.visible_camera = True
        ground.is_shadow_catcher = True
        ground.location.z += 0.01
        places[name] = frame(corners)
        bpy.context.scene.render.film_transparent = True
        picture = args.out.resolve() / f"{name}.webp"
        kit.render(picture, places[name]["w"], places[name]["h"], DRAFT_SAMPLES if args.draft else SAMPLES, quality=100, clear=True)
        lighten(picture)
        listing.write_text(json.dumps(places, indent=1, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
