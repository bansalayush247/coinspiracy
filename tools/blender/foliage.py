"""Renders the sheet that street view cuts its plants from: sprays of leaves, blossom, needles, palm leaves, flowers and bark.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/foliage.py -- OUT [--draft] [--raw DIR] [name ...]

Every picture is seen straight from the front under an even grey sky, since the game brings the sun. They are kept in DIR
as rendered, so that a few can be done again; `foliage.json` says where each lies on the sheet and how large it is in tiles.
"""
import argparse
import json
import math
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
from bark import BARKS  # noqa: E402
from bedding import BEDDING  # noqa: E402
from kit import ball, blend, linear, paint, skin  # noqa: E402
from leafage import FLOWER, LEAF, Sheaf, fits, normal, square, twig  # noqa: E402
from nature import leaves  # noqa: E402

SAMPLES = 96
DRAFT_SAMPLES = 24
# A layer of the sheet, how many of them lie side by side in a file, and how much larger each is rendered.
SIZE, ACROSS, DOWN = 512, 4, 2
FINER = 2
QUALITY = 88
# Pixels left clear round what is painted when a picture is cut out.
MARGIN = 1.5
# What share of a layer each kind of picture takes.
SHAPES = {"whole": (1, 1), "half": (0.5, 1), "strip": (0.25, 1), "quarter": (0.5, 0.5)}


# ---------- Sprays of leaves ----------

def skeleton(rng, wide, high, shoots, angle, deep=0.05, first=0.08, crown=0.5):
    """The twigs of a spray: its stem from the foot up, then shoots to either side, as rows of points."""
    bow = rng.uniform(-0.05, 0.05) * wide
    tall = high * 0.86

    def stem(t):
        return np.array((bow * math.sin(t * math.pi) + 0.012 * math.sin(t * 9), 0.02 * math.sin(t * 4), tall * t))

    rows = [np.array([stem(t) for t in np.linspace(0, 1, 9)])]
    for j in range(shoots):
        t = first + (0.93 - first) * (j + rng.uniform(0.2, 0.8)) / shoots
        side = 1 if j % 2 else -1
        turn = math.radians(rng.uniform(angle * 0.8, angle * 1.2)) * (1 - 0.35 * t)
        # The outline is widest at `crown` of the way up and closes toward the tip.
        room = wide * 0.45 * math.sin(math.pi * min(1, 0.12 + 0.86 * t) ** (math.log(0.5) / math.log(crown))) ** 0.7
        long = max(0.03, min(room / math.sin(turn), high * 0.42)) * rng.uniform(0.75, 1.02)
        a = stem(t)
        long = min(long, (high * 0.9 - a[2]) / (math.cos(turn) + 0.18))
        way = np.array((side * math.sin(turn), rng.uniform(-1, 1) * deep / long, math.cos(turn)))
        up = np.array((0, 0, 0.18 * long))
        rows.append(np.array([a + way * long * s + up * s * s for s in np.linspace(0, 1, 6)]))
    return rows


def along(row, s):
    """A place on a row of points and the way it runs there."""
    k = min(len(row) - 2, int(s * (len(row) - 1)))
    f = s * (len(row) - 1) - k
    return row[k] * (1 - f) + row[k + 1] * f, normal(row[k + 1] - row[k])


def peel(color):
    """The skin of a ripe fruit in its full colour, too dull for the grey sky to show in it."""
    material = bpy.data.materials.new("peel")
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    for name, value in (("Base Color", linear(color)), ("Roughness", 0.55), ("Specular IOR Level", 0.15)):
        shader.inputs[name].default_value = value
    return material


def spray(seed, wide, high, kind, colors, size, gap, shoots=8, angle=56, open_=52, flop=0.25, turned=0.4, gloss=0.42, stem=0.0042, deep=0.05, crown=0.5, bare=0.04, bark=0x6A5442, yellow=0.08, fruit=None):
    """A leafy branch end: twigs with a leaf every `gap` tiles, turned to the light, some of them over others."""
    rng = np.random.default_rng(seed)
    sheaf = Sheaf(kind, colors, gloss=gloss)
    parts, tips = [], []
    for n, row in enumerate(skeleton(rng, wide, high, shoots, angle, deep, crown=crown)):
        parts.append(twig(row, stem if n == 0 else stem * 0.5, stem * 0.25, bark))
        long = float(np.linalg.norm(np.diff(row, axis=0), axis=1).sum())
        spots = np.arange(bare if n == 0 else 0.12, 1.0, gap / long)
        for i, s in enumerate(list(spots) + [1.0]):
            at, way = along(row, min(s, 0.999))
            last = s >= 1
            side = 0 if last else (1 if i % 2 else -1)
            turn = math.radians(open_ * side * rng.uniform(0.6, 1.3))
            out = np.array((way[0] * math.cos(turn) + way[2] * math.sin(turn), way[1] + rng.normal(0, 0.4), way[2] * math.cos(turn) - way[0] * math.sin(turn)))
            out[2] -= flop * rng.uniform(0.4, 1.6)
            out = normal(out)
            foot = at + out * size * 0.16
            face = square(np.array((0, -1, 0.42)) + rng.normal(0, turned, 3), out)
            big = size * rng.uniform(0.72, 1.18) * (0.8 if last else 1)
            if not fits(foot, foot + out * big, wide, high):
                big *= 0.6
                if not fits(foot, foot + out * big, wide, high):
                    continue
            old = rng.random() < yellow
            sheaf.put(foot, out, face, big, (rng.random(), rng.uniform(0.82, 1.12), rng.uniform(0.35, 0.9) if old else 0), fold=rng.uniform(0.12, 0.5), curl=rng.uniform(-0.05, 0.4), twist=rng.normal(0, 0.12))
            sheaf.stalk(at, foot + out * big * 0.1, size * 0.02)
            tips.append(at)
    parts += sheaf.made()
    if fruit:
        for at in [tips[int(i)] for i in rng.choice(len(tips), fruit[1], replace=False)]:
            low = at + np.array((0, -0.03, -fruit[2] * 0.9))
            low[0] = np.clip(low[0], -wide * 0.42, wide * 0.42)
            low[2] = max(low[2], fruit[2] * 1.2)
            parts.append(ball(tuple(low), fruit[2] * rng.uniform(0.88, 1.08), peel(blend(fruit[0], 0xF39A1E, rng.uniform(0, 1))), 4))
    return parts


def blossom(seed, wide, high, petals, heart, size, gap, green, double=False, shoots=8, bark=0x5A4038, greens=0.3):
    """A branch end in blossom: clusters of open flowers all along its twigs and a few young leaves."""
    rng = np.random.default_rng(seed)
    bloom, inner, leaf = Sheaf(FLOWER, petals, heart=heart, gloss=0.6, through=0.45), Sheaf(FLOWER, petals, heart=heart, gloss=0.6, through=0.45), Sheaf(LEAF["cherry"], green)
    parts, hearts = [], []
    for n, row in enumerate(skeleton(rng, wide, high, shoots, 50, 0.05)):
        parts.append(twig(row, 0.0055 if n == 0 else 0.003, 0.0014, bark))
        long = float(np.linalg.norm(np.diff(row, axis=0), axis=1).sum())
        for s in list(np.arange(0.12, 1.0, gap / long)) + [0.999]:
            at, way = along(row, s)
            for _ in range(int(rng.integers(3, 7))):
                out = normal(rng.normal(0, 1, 3) + np.array((0, -0.7, 0.2)))
                middle = at + out * size * rng.uniform(0.7, 1.7)
                big = size * rng.uniform(0.8, 1.15)
                if abs(middle[0]) > wide * 0.485 - big or not big < middle[2] < high * 0.985 - big:
                    continue
                spin = rng.uniform(0, math.tau)
                tone = (rng.random(), rng.uniform(0.92, 1.06), 0)
                bloom.open(middle, out, spin, big, tone)
                if double:
                    inner.open(middle + out * big * 0.16, out, spin + 0.6, big * 0.72, tone, cup=0.9)
                    inner.open(middle + out * big * 0.26, out, spin + 1.3, big * 0.46, tone, cup=1.5)
                else:
                    hearts.append(middle + out * big * 0.1)
            if rng.random() < greens:
                out = normal(way + rng.normal(0, 0.6, 3))
                foot = at + out * 0.01
                if fits(foot, foot + out * 0.05, wide, high):
                    leaf.put(foot, out, square(np.array((0, -1, 0.3)) + rng.normal(0, 0.4, 3), out), rng.uniform(0.03, 0.05), (rng.random(), rng.uniform(0.9, 1.1), rng.uniform(0, 0.4)), fold=0.5, curl=0.2)
    if hearts:
        parts.append(leaves([(tuple(p), (0, -1, 0)) for p in hearts for _ in range(5)], 0.0022, 0xB8873C, seed, 1.4))
    return parts + bloom.made() + inner.made() + leaf.made()


def strings(seed, wide, high):
    """One long string of a weeping cherry; its foot is where it hangs from."""
    rng = np.random.default_rng(seed)
    bloom, leaf = Sheaf(FLOWER, (0xF0AFC2, 0xFCE3EA), heart=0xC45A78, gloss=0.6, through=0.45), Sheaf(LEAF["cherry"], (0x6F8A3C, 0x9CAE58))
    row = np.array([(0.012 * math.sin(t * 7 + seed), 0.01 * math.cos(t * 5), high * 0.97 * t) for t in np.linspace(0, 1, 14)])
    for s in np.arange(0.02, 1.0, 0.0135 / high):
        at, _ = along(row, s)
        for _ in range(int(rng.integers(1, 5))):
            out = normal(rng.normal(0, 1, 3) + np.array((0, -0.5, 0.35)))
            big = rng.uniform(0.015, 0.022)
            middle = at + out * rng.uniform(0.012, 0.045) * (1.1 - 0.7 * s)
            if abs(middle[0]) < wide * 0.48 - big and big < middle[2] < high * 0.985 - big:
                bloom.open(middle, out, rng.uniform(0, math.tau), big, (rng.random(), rng.uniform(0.92, 1.06), 0))
        if rng.random() < 0.18:
            out = normal(np.array((rng.choice((-1, 1)) * 0.7, -0.3, 0.8)))
            leaf.put(at, out, square(np.array((0, -1, 0.2)), out), 0.032, (rng.random(), 1, 0.2), fold=0.4)
    return [twig(row, 0.0035, 0.0012, 0x5A4038)] + bloom.made() + leaf.made()


# ---------- Needles ----------

def needles(rows, rng, long, thick, gap, color, spread=0.85, around=3, flat=0.55, fresh=0.25):
    """Needles set all along rows of points, the youngest at their ends lighter."""
    sheaf = Sheaf(LEAF["needle"], color, gloss=0.5, through=0.12)
    for row in rows:
        run = float(np.linalg.norm(np.diff(row, axis=0), axis=1).sum())
        for s in np.arange(0.02, 1.0, gap / max(run, gap)):
            at, way = along(row, s)
            side = normal(np.cross(way, (0, 1, 0)))
            for k in range(around):
                out = side * (1 if k % 2 else -1) * rng.uniform(0.6, 1.1) + np.array((0, -flat, 0)) * rng.uniform(-0.6, 1.3)
                aim = normal(way * rng.uniform(0.5, 1.0) + out * spread)
                young = max(0.0, (s - (1 - fresh)) / fresh)
                sheaf.put(at, aim, square(rng.normal(0, 1, 3) + (0, -1.2, 0.3), aim), long * rng.uniform(0.7, 1.15) * (1 - 0.35 * young), (min(1, 0.55 * rng.random() + 0.6 * young), rng.uniform(0.8, 1.15), 0), wide=thick / long)
    return sheaf.made()


def conifer(seed, wide, high, long, thick, gap, color, angle, bark, flat, sub=4):
    """A bough seen from above: side twigs to left and right, each with twigs of its own."""
    rng = np.random.default_rng(seed)
    axis = np.array([(0.01 * math.sin(t * 5 + seed), 0, high * 0.93 * t) for t in np.linspace(0, 1, 12)])
    rows, parts = [axis], [twig(axis, 0.0085, 0.002, bark)]
    count = 34
    for j in range(count):
        t = 0.05 + 0.93 * (j + rng.uniform(0.1, 0.9)) / count
        a, way = along(axis, t)
        side = 1 if j % 2 else -1
        turn = math.radians(rng.uniform(angle * 0.88, angle * 1.12)) * (1 - 0.35 * t)
        room = wide * 0.46 * min(1, 0.35 + t * 3.2) * (1 - t) ** 0.62 + 0.018
        run = room / math.sin(turn) * rng.uniform(0.82, 1.04)
        end = np.array((side * math.sin(turn), rng.uniform(-0.12, 0.08), math.cos(turn)))
        row = np.array([a + end * run * s + np.array((0, 0, 0.12 * run * s * s)) for s in np.linspace(0, 1, 6)])
        rows.append(row)
        parts.append(twig(row, 0.0032, 0.0012, bark))
        for k in range(sub if run > 0.06 else 1):
            s = rng.uniform(0.25, 0.9)
            b, run_way = along(row, s)
            lean = math.radians(rng.uniform(30, 48)) * (1 if k % 2 else -1)
            out = np.array((run_way[0] * math.cos(lean) + run_way[2] * math.sin(lean), rng.uniform(-0.25, 0.1), run_way[2] * math.cos(lean) - run_way[0] * math.sin(lean)))
            tip = b + out * run * 0.42 * (1.15 - s)
            if abs(tip[0]) < wide * 0.47 and tip[2] < high * 0.97:
                rows.append(np.array([b, (b + tip) / 2, tip]))
    return parts + needles([r for r in rows if len(r)], rng, long, thick, gap, color, flat=flat)


def pine_cloud(seed, wide, high):
    """The end of a pine's limb: long needles in tufts at the tips of many short shoots, the nearer ones over the others."""
    rng = np.random.default_rng(seed)
    parts, sheaf = [], Sheaf(LEAF["needle"], (0x5C7A3C, 0xA0B662), gloss=0.45, through=0.12)
    middle = np.array((0, 0, high * 0.42))
    for i in range(64):
        a = i * 2.39996 + rng.uniform(-0.2, 0.2)
        # Its outline is uneven, and flatter below than above.
        r = math.sqrt((i + 0.5) / 64) * (1 + 0.16 * math.sin(3 * a + seed) + 0.1 * math.sin(5 * a + 2 * seed)) * (1 if math.sin(a) > 0 else 0.86) * rng.uniform(0.86, 1.04)
        tip = middle + np.array((math.cos(a) * r * wide * 0.36, -0.07 * (1 - r) + rng.uniform(-0.02, 0.02), math.sin(a) * r * high * 0.34))
        root = np.array((tip[0] * 0.45, 0.03, tip[2] * 0.4))
        parts.append(twig([root, (root + tip) / 2 + (0, 0, -0.008), tip], 0.0034, 0.0018, 0x7A5C44))
        lead = normal(tip - root + (0, -0.03, 0.05))
        young = rng.random()
        for _ in range(110):
            aim = normal(lead * rng.uniform(0.2, 1.1) + rng.normal(0, 0.6, 3))
            at = tip - lead * rng.uniform(0, 0.028)
            long = rng.uniform(0.03, 0.05)
            if fits(at, at + aim * long, wide, high):
                sheaf.put(at, aim, square(rng.normal(0, 1, 3) + (0, -1, 0.3), aim), long, (0.6 * rng.random() + 0.4 * young, rng.uniform(0.72, 1.15), 0.5 if rng.random() < 0.04 else 0), wide=0.0021 / long)
    return parts + sheaf.made()


def cypress(seed, wide, high):
    """Close upright plumes of scale leaves, forking again and again."""
    rng = np.random.default_rng(seed)
    sheaf, rows = Sheaf(LEAF["scale"], (0x456439, 0x7F9A57), gloss=0.55, through=0.08), []

    def grow(at, way, long, depth):
        end = at + way * long
        rows.append((at, end))
        if depth == 0:
            return
        for k in range(int(4 + depth)):
            s = (k + rng.uniform(0.2, 0.9)) / (4 + depth)
            lean = math.radians(rng.uniform(16, 34)) * (1 if k % 2 else -1)
            out = normal(np.array((way[0] * math.cos(lean) + way[2] * math.sin(lean), way[1] * 0.5 + rng.normal(0, 0.16), way[2] * math.cos(lean) - way[0] * math.sin(lean))))
            grow(at + way * long * s, out, long * rng.uniform(0.3, 0.46) * (1.2 - 0.5 * s), depth - 1)

    for x in (-0.16, 0.0, 0.17):
        grow(np.array((x * wide, rng.uniform(-0.03, 0.03), 0.0)), normal(np.array((x * 0.6, 0, 1))), high * rng.uniform(0.7, 0.86), 3)
    for a, b in rows:
        long = float(np.linalg.norm(b - a))
        way = (b - a) / long
        for s in np.arange(0, 1, 0.0042 / long):
            at = a + (b - a) * s
            for k in (-1, 1):
                aim = normal(way + np.array((k * 0.42, rng.normal(0, 0.3), 0)))
                if fits(at, at + aim * 0.009, wide, high):
                    sheaf.put(at, aim, square(np.array((k * 0.5, -1, 0.2)) + rng.normal(0, 0.3, 3), aim), 0.0092, (0.75 * rng.random() + 0.25 * s, rng.uniform(0.78, 1.15), 0.4 if rng.random() < 0.03 else 0))
    return sheaf.made()


# ---------- Palms ----------

def frond(seed, wide, high, pairs, leaflet, thick, color, stiff=False, dry=0.1):
    """A feathered palm leaf laid flat: leaflets down both sides of a tapering spine, a few of them split or withered."""
    rng = np.random.default_rng(seed)
    sheaf = Sheaf(LEAF["lance"], color, gloss=0.38, through=0.3)
    spine = np.array([(0.012 * math.sin(t * 3 + seed), 0, high * 0.94 * t) for t in np.linspace(0, 1, 16)])
    stem = [skin([[(p[0] + r * math.cos(a), r * 0.7 * math.sin(a), p[2]) for a in np.linspace(0, math.tau, 10, endpoint=False)] for p, r in zip(spine, np.linspace(0.0125, 0.0018, 16))], paint(0x9AA052 if not stiff else 0xA4A070, 0.45, kind="leaf"))]
    for i in range(pairs):
        t = 0.13 + 0.85 * (i + 0.5) / pairs
        size = leaflet * (0.34 + 0.66 * math.sin(math.pi * min(1, 0.14 + 0.82 * t)) ** 0.75)
        for side in (-1, 1):
            if rng.random() < 0.025:
                continue
            at, way = along(spine, min(0.999, t + rng.normal(0, 0.003)))
            turn = math.radians((64 - 42 * t) * rng.uniform(0.9, 1.1)) * side
            long = min(size * rng.uniform(0.88, 1.08), (wide * 0.488 - abs(at[0])) / abs(math.sin(turn)), (high * 0.985 - at[2]) / max(0.15, math.cos(turn)))
            aim = np.array((math.sin(turn), rng.normal(-0.06 if stiff else 0.0, 0.16 if stiff else 0.09), math.cos(turn)))
            withered = rng.random() < dry
            sheaf.put(at, normal(aim), square(np.array((side * (0.25 if stiff else -0.12), -1, 0.05)) + rng.normal(0, 0.16, 3), normal(aim)), long, (rng.random() * 0.7 + 0.3 * t, rng.uniform(0.85, 1.12), rng.uniform(0.5, 1) if withered else 0.12 * rng.random()), wide=thick / long * rng.uniform(0.85, 1.1), fold=0.55, curl=rng.uniform(-0.1, 0.16), sweep=rng.uniform(0.0, 0.14) * -side)
    return stem + sheaf.made()


def fan(seed, wide, high, dry=False):
    """A pleated fan leaf on its stalk, split toward its edge; dry ones hang half closed."""
    rng = np.random.default_rng(seed)
    color = (0x9A7A4C, 0xC6A874) if dry else (0x557A38, 0x8FB055)
    sheaf = Sheaf(LEAF["lance"], color, gloss=0.42 if not dry else 0.7, through=0.25)
    hub = np.array((0, 0, high * (0.4 if not dry else 0.16)))
    fingers, open_ = (46, 128) if not dry else (30, 30)
    for i in range(fingers):
        b = math.radians(-open_ + 2 * open_ * i / (fingers - 1) + rng.normal(0, 0.9 if not dry else 3))
        aim = np.array((math.sin(b), rng.normal(0, 0.05 if not dry else 0.14), math.cos(b)))
        room = min((wide * 0.485) / max(1e-3, abs(math.sin(b))), (high * 0.985 - hub[2]) / max(1e-3, math.cos(b)) if math.cos(b) > 0 else hub[2] * 0.97 / max(1e-3, -math.cos(b)))
        long = min(room, high * (0.58 if not dry else 0.82)) * rng.uniform(0.86, 1.0) * (0.8 + 0.2 * math.cos(b) if not dry else 1)
        thick = 2 * long * 0.5 * math.sin(math.radians(open_) / fingers) * 2.3
        old = rng.uniform(0.3, 0.8) if rng.random() < 0.1 else 0.0
        sheaf.put(hub, normal(aim), square(np.array((0.5 if i % 2 else -0.5, -1, 0)), normal(aim)), long, (rng.random() * 0.6 + 0.2, rng.uniform(0.88, 1.1), old), wide=thick / long, fold=0.4, curl=rng.uniform(-0.06, 0.12) if not dry else rng.uniform(-0.3, 0.3), twist=0 if not dry else rng.normal(0, 0.5))
    return [twig([(0, 0, 0), (0.004, 0, hub[2] * 0.5), tuple(hub + (0, 0.002, 0.01))], 0.0085, 0.006, 0x8FA04E if not dry else 0x9A7A50)] + sheaf.made()


def coconuts(seed, wide, high):
    """A bunch of nuts at every age, among the husks of old flower stalks; it hangs from its foot."""
    rng = np.random.default_rng(seed)
    parts = [twig([(0, 0, 0), (0.01, 0, high * 0.3), (0, 0, high * 0.6)], 0.011, 0.007, 0xA08A4E)]
    for i in range(9):
        a, t = i * 2.4, 0.3 + 0.52 * (i / 8)
        at = np.array((math.cos(a) * wide * 0.24, math.sin(a) * 0.05, high * t))
        color = (0x8FA046, 0xA7A04C, 0x9C7A3E)[int(rng.integers(0, 3))]
        parts.append(ball(tuple(at), rng.uniform(0.038, 0.046), paint(color, 0.45, kind="leather"), 4, (0.92, 0.92, 1.18)))
        parts.append(ball(tuple(at - (0, 0.004, 0.046)), 0.017, paint(0x6E5638, 0.9, kind="post"), 2, (1, 1, 0.7)))
    strands = [np.array([(x + 0.02 * math.sin(t * 6 + x * 50), rng.uniform(-0.03, 0.03), high * (0.1 + 0.75 * t)) for t in np.linspace(0, 1, 6)]) for x in rng.uniform(-0.3, 0.3, 14) * wide]
    return parts + [twig(s, 0.0022, 0.001, 0xA0824E) for s in strands]


def dates(seed, wide, high):
    """A heavy bunch of dates on orange strands; it hangs from its foot."""
    rng = np.random.default_rng(seed)
    parts = []
    for _ in range(26):
        end = np.array((rng.normal(0, wide * 0.17), rng.normal(0, 0.03), high * rng.uniform(0.62, 0.95)))
        end[0] = np.clip(end[0], -wide * 0.42, wide * 0.42)
        row = np.array([(end[0] * s ** 1.3, end[1] * s, end[2] * s) for s in np.linspace(0, 1, 8)])
        parts.append(twig(row, 0.0022, 0.0012, 0xD69A42))
        for s in np.arange(0.38, 1.0, 0.075):
            at, _ = along(row, s)
            side = rng.normal(0, 1, 3) * 0.009
            parts.append(ball(tuple(at + side), 0.0105, paint((0xB06A2C, 0x8E4A22, 0xC98A3A)[int(rng.integers(0, 3))], 0.38, kind="wax"), 2, (0.8, 0.8, 1.35)))
    return parts


# ---------- Low plants ----------

def clump(seed, wide, high, kind, color, size, count, gloss=0.42, young=0.12, long=0.0):
    """A dense leafy mass with a ragged edge that fills its picture, to be set side by side into hedges."""
    rng = np.random.default_rng(seed)
    sheaf, parts = Sheaf(LEAF[kind], color, gloss=gloss), []
    middle = np.array((0, 0, high * 0.47))
    lumps = [(np.array((rng.uniform(-0.22, 0.22) * wide, 0, high * rng.uniform(0.3, 0.68))), rng.uniform(0.2, 0.3) * wide) for _ in range(7)]
    for _ in range(16):
        lump, r = lumps[int(rng.integers(0, 7))]
        end = lump + normal(rng.normal(0, 1, 3)) * r * 0.9
        parts.append(twig([middle * (1, 1, 0.6) + (end[0] * 0.3, 0.02, 0), (end + middle) / 2 + (0, 0.01, 0), end], 0.0022, 0.001))
    for i in range(count):
        lump, r = lumps[i % 7]
        out = normal(rng.normal(0, 1, 3) * (1, 0.8, 1) + (0, -0.35, 0.15))
        at = lump + out * r * rng.uniform(0.5, 1.18)
        aim = normal(out * 0.8 + rng.normal(0, 0.5, 3) + (0, 0, 0.25 - long))
        big = size * rng.uniform(0.7, 1.2)
        if fits(at, at + aim * big, wide, high):
            sheaf.put(at, aim, square(np.array((0, -1, 0.5)) + rng.normal(0, 0.5, 3), aim), big, (rng.random() * (0.75 + 0.5 * (at[2] > middle[2])), rng.uniform(0.8, 1.14), rng.uniform(0.3, 0.7) if rng.random() < young * 0.3 else 0), fold=rng.uniform(0.15, 0.5), curl=rng.uniform(0, 0.35))
    return parts + sheaf.made()


def tuft_of_grass(seed, wide, high):
    """Uncut grass: arching blades of every length, some of them straw, and a few ears."""
    rng = np.random.default_rng(seed)
    sheaf, parts = Sheaf(LEAF["blade"], (0x5E7A32, 0xA0AE58), gloss=0.5, through=0.3), []
    for _ in range(170):
        x = rng.normal(0, wide * 0.13)
        lean = np.clip(rng.normal(x / wide * 2.4, 0.32), -1.1, 1.1)
        long = high * rng.uniform(0.3, 1.0) ** 1.1 * 0.96
        aim = normal(np.array((lean, rng.normal(0, 0.25), 1)))
        at = np.array((x, rng.normal(0, 0.02), -0.004))
        room = min(long, (high * 0.98) / aim[2], (wide * 0.48 - abs(x)) / max(1e-3, abs(aim[0])) if lean * x >= 0 else long)
        sheaf.put(at, aim, square(rng.normal(0, 1, 3) + (0, -1, 0.2), aim), room, (rng.random(), rng.uniform(0.82, 1.12), rng.uniform(0.5, 1) if rng.random() < 0.16 else 0), wide=0.0055 / room, fold=0.4, curl=rng.uniform(0.05, 0.5), sweep=rng.uniform(0, 0.22) * (1 if lean > 0 else -1) * -1)
    for _ in range(7):
        x = rng.normal(0, wide * 0.1)
        top = np.array((x + rng.normal(0, 0.03), 0, high * rng.uniform(0.72, 0.93)))
        parts.append(twig([(x, 0, 0), ((x + top[0]) / 2 + 0.004, 0, top[2] * 0.5), top], 0.0013, 0.0007, 0xA8A05C))
        parts.append(leaves([(tuple(top - (0, 0, 0.0024 * k)), (rng.normal(0, 1), -0.3, 1.4)) for k in range(16)], 0.004, 0xB8A468, seed, 1.8))
    return parts + sheaf.made()


def heads(seed, wide, high):
    """White flowers in round heads on thin stalks, for the game to dye."""
    rng = np.random.default_rng(seed)
    bloom, parts = Sheaf(FLOWER, (0xE4E2DE, 0xFFFFFF), heart=0xD8D0C0, gloss=0.6, through=0.35), []
    for x, z, r, count in ((-0.2, 0.62, 0.23, 26), (0.21, 0.7, 0.21, 24), (0.02, 0.36, 0.2, 20)):
        middle = np.array((x * wide, rng.uniform(-0.01, 0.01), z * high))
        parts.append(twig([(x * wide * 0.3, 0.01, 0), middle * (0.8, 1, 0.6), middle], 0.0011, 0.0008, 0x6F8A48))
        for _ in range(count):
            out = normal(rng.normal(0, 1, 3) + (0, -0.6, 0.35))
            bloom.open(middle + out * r * wide * rng.uniform(0.75, 1), out, rng.uniform(0, math.tau), wide * rng.uniform(0.085, 0.115), (rng.random(), rng.uniform(0.9, 1.05), 0))
    return parts + bloom.made()


def earth(seed, wide, high):
    """Dug earth seen from above, crumbling at its edge, with a few dead leaves on it."""
    rng = np.random.default_rng(seed)
    wave = rng.uniform(0, math.tau, 5)
    rows = []
    for t in np.linspace(0.01, 1, 40):
        row = []
        for a in np.linspace(0, math.tau, 160, endpoint=False):
            r = wide * 0.44 * t * (1 + sum(k * math.sin(n * a + w) for n, k, w in ((3, 0.03, wave[0]), (7, 0.022, wave[1]), (13, 0.016, wave[2]), (29, 0.014, wave[3])) if t > 0.6))
            row.append((r * math.cos(a), rng.normal(0, 0.0045 * t) - 0.01 * (1 - t * t), high / 2 + r * math.sin(a)))
        rows.append(row)
    parts = [skin(rows, paint(0x6A4E38, 0.96, kind="ground"))]
    for _ in range(420):
        a, r = rng.uniform(0, math.tau), wide * 0.47 * math.sqrt(rng.uniform(0, 1))
        size = rng.uniform(0.003, 0.0105) * (1 if r < wide * 0.42 else 0.6)
        parts.append(ball((r * math.cos(a), -0.012, high / 2 + r * math.sin(a)), size, paint((0x5E4431, 0x78583E, 0x4C382A)[int(rng.integers(0, 3))], 0.97, kind="ground"), 1, (1, 0.7, 0.8), smooth=False))
    litter = Sheaf(LEAF["elm"], (0x8A6A3A, 0xB08E4E), gloss=0.7, through=0.1)
    for _ in range(22):
        a, r = rng.uniform(0, math.tau), wide * 0.42 * math.sqrt(rng.uniform(0, 1))
        aim = normal(np.array((rng.normal(), 0, rng.normal())))
        litter.put(np.array((r * math.cos(a), -0.026, high / 2 + r * math.sin(a))), aim, square(np.array((0, -1, 0)) + rng.normal(0, 0.2, 3), aim), rng.uniform(0.03, 0.05), (rng.random(), rng.uniform(0.7, 1.1), rng.random()), fold=0.4, curl=0.3)
    return parts + litter.made()


# ---------- What is on the sheet ----------

def leafy(kind, colors, size, gap, **more):
    return lambda seed, wide, high: spray(seed, wide, high, LEAF[kind], colors, size, gap, **more)


# Each name's kind of picture, how many there are, how wide one is in tiles, how far it is looked down on, and its maker.
CELLS = {
    "bark-broad": ("whole", 1, 0.3, 0, None),
    "bark-birch": ("whole", 1, 0.3, 0, None),
    "bark-pine": ("whole", 1, 0.32, 0, None),
    "bark-palm": ("whole", 1, 0.4, 0, None),
    "broad-0-0": ("quarter", 6, 0.36, 0, leafy("oak", (0x466B2C, 0x86A048), 0.056, 0.0108, turned=0.45, bark=0x6A5644)),
    "broad-0-1": ("quarter", 4, 0.31, 0, leafy("alder", (0x3F662F, 0x769A48), 0.046, 0.0135, gloss=0.36, bark=0x6B6052)),
    "broad-1-0": ("quarter", 6, 0.33, 0, leafy("lime", (0x5C8434, 0xA3BC58), 0.049, 0.0145, flop=0.55, turned=0.34, bark=0x75685A)),
    "broad-1-1": ("quarter", 6, 0.39, 0, leafy("plane", (0x55803A, 0x9DB45C), 0.072, 0.021, shoots=7, open_=60, bark=0x8E8068)),
    "broad-2-0": ("quarter", 6, 0.33, 0, leafy("elm", (0x3F6434, 0x7E9C54), 0.044, 0.0112, open_=46, turned=0.36, bark=0x5F5044)),
    "broad-2-1": ("quarter", 6, 0.34, 0, leafy("maple", (0x4C7436, 0x8DAA54), 0.058, 0.0172, open_=58, bark=0x6E5A4C)),
    "poplar-0": ("quarter", 4, 0.28, 0, leafy("poplar", (0x567E36, 0x9CB85A), 0.041, 0.012, angle=34, crown=0.55, flop=0.1, turned=0.55, bark=0x7A6A58)),
    "poplar-1": ("quarter", 6, 0.26, 0, leafy("birch", (0x5E8A3A, 0xA9C062), 0.033, 0.0105, angle=40, flop=0.7, turned=0.5, stem=0.004, bark=0x4A3A34)),
    "citrus-0": ("quarter", 4, 0.3, 0, leafy("citrus", (0x33612A, 0x6E9A3C), 0.048, 0.0135, gloss=0.24, turned=0.36, bark=0x77624E, yellow=0.03, fruit=(0xE8700E, 2, 0.021))),
    "pink-0": ("quarter", 5, 0.33, 0, lambda seed, wide, high: blossom(seed, wide, high, (0xEFA6BC, 0xFBDDE6), 0xC8607E, 0.0162, 0.0165, (0x8A7A3E, 0xA89A4E), double=True)),
    "white-0": ("quarter", 5, 0.3, 0, lambda seed, wide, high: blossom(seed, wide, high, (0xEEF0EA, 0xFFFFFF), 0xDDE4C0, 0.0128, 0.0155, (0x6F9440, 0xA2BC5C), bark=0x5C4C42, greens=0.75)),
    "pine-0": ("half", 2, 0.42, 0, lambda seed, wide, high: conifer(seed, wide, high, 0.0165, 0.0026, 0.0042, (0x3E6036, 0x8CAA5A), 50, 0x6A4C38, 0.5)),
    "pine-2": ("half", 1, 0.4, 0, lambda seed, wide, high: conifer(seed, wide, high, 0.021, 0.0034, 0.0048, (0x3C6254, 0x94B294), 56, 0x6E5A48, 0.15, sub=3)),
    "poplar-2": ("quarter", 2, 0.24, 0, cypress),
    "palm-0": ("half", 3, 0.61, 0, lambda seed, wide, high: frond(seed, wide, high, 68, 0.34, 0.0185, (0x4C7430, 0x92AE4C))),
    "palm-1": ("half", 1, 0.5, 0, lambda seed, wide, high: frond(seed, wide, high, 76, 0.25, 0.0125, (0x5F7E54, 0xA0B484), stiff=True, dry=0.05)),
    "strings": ("strip", 4, 0.2, 0, strings),
    "pine-1": ("quarter", 2, 0.3, 0, pine_cloud),
    "box": ("quarter", 2, 0.3, 0, lambda seed, wide, high: clump(seed, wide, high, "box", (0x3E6A2E, 0x8CAE4C), 0.026, 1500)),
    "shrub": ("quarter", 1, 0.3, 0, lambda seed, wide, high: clump(seed, wide, high, "citrus", (0x44702F, 0x8FAE4E), 0.05, 480, 0.3)),
    "ivy": ("quarter", 2, 0.3, 0, lambda seed, wide, high: clump(seed, wide, high, "ivy", (0x345A30, 0x7C9C50), 0.044, 520, 0.34, long=0.7)),
    "grass": ("quarter", 2, 0.3, 0, tuft_of_grass),
    "petals": ("quarter", 1, 0.14, 0, heads),
    "nuts": ("quarter", 1, 0.27, 0, coconuts),
    "dates": ("quarter", 1, 0.27, 0, dates),
    "mulch": ("quarter", 1, 0.94, 0, earth),
    "skirt": ("quarter", 1, 0.46, 0, lambda seed, wide, high: fan(seed, wide, high, dry=True)),
    "fan": ("quarter", 2, 0.72, 0, fan),
    **{f"bed-{name}": ("quarter", 2, 0.34, 14, make) for name, make in BEDDING.items()},
}


def plan():
    """Where every picture lies: the number of layers, and for each name its places."""
    cells, layer = {name: [] for name in CELLS}, -1
    for shape, (w, h) in SHAPES.items():
        a_layer = round(1 / (w * h))
        spot = 0
        for name, (kind, count, wide, _, _) in CELLS.items():
            if kind != shape:
                continue
            for _ in range(count):
                if spot % a_layer == 0:
                    layer += 1
                at = spot % a_layer
                column, row = at % round(1 / w), at // round(1 / w)
                cells[name].append({"layer": layer, "x": column * w, "y": row * h, "w": w, "h": h, "wide": wide, "high": round(wide * h / w, 4), "foot": 1, "tip": 1})
                spot += 1
    return layer + 1, cells


# ---------- Rendering ----------

def overcast(strength=1.6):
    """An even grey sky, a little brighter overhead, with the light that comes back up from the ground."""
    world = bpy.data.worlds.new("overcast")
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    where, split, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
    half = nodes.new("ShaderNodeMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = half.inputs[2].default_value = 0.5
    links.new(where.outputs["Generated"], split.inputs[0])
    links.new(split.outputs["Z"], half.inputs[0])
    links.new(half.outputs[0], ramp.inputs[0])
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0.36, (0.2, 0.21, 0.17, 1)
    stops[1].position, stops[1].color = 1.0, (1.0, 1.0, 1.0, 1)
    middle = stops.new(0.5)
    middle.color = (0.56, 0.57, 0.56, 1)
    links.new(ramp.outputs[0], nodes["Background"].inputs["Color"])
    nodes["Background"].inputs["Strength"].default_value = strength


def look(wide, high, down):
    """A flat camera straight in front of the picture, or looking `down` on it by so many degrees."""
    view = bpy.data.cameras.new("front")
    view.type = "ORTHO"
    view.clip_end = 40
    view.ortho_scale = max(wide, high)
    part = bpy.data.objects.new("front", view)
    tilt = math.radians(down)
    middle = Vector((0, 0, high / 2))
    part.location = middle + Vector((0, -math.cos(tilt), math.sin(tilt))) * 10
    part.rotation_euler = (middle - part.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    bpy.context.scene.camera = part


def pixels_of(path):
    """A picture on disk as rows of RGBA from the top."""
    image = bpy.data.images.load(str(path))
    wide, high = image.size
    flat = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(flat)
    bpy.data.images.remove(image)
    return flat.reshape(high, wide, 4)[::-1]


def halved(p, times):
    """Averages blocks of pixels, each counting for as much as it covers."""
    high, wide = p.shape[0] // times, p.shape[1] // times
    whole = np.concatenate([p[..., :3] * p[..., 3:], p[..., 3:]], -1)
    small = whole.reshape(high, times, wide, times, 4).mean((1, 3))
    return np.concatenate([small[..., :3] / np.maximum(small[..., 3:], 1e-4), small[..., 3:]], -1)


def bled(p):
    """Spreads the colours at the edges out under what is clear, so that no edge turns dark or white when it is made smaller."""
    levels = [np.concatenate([p[..., :3] * p[..., 3:], p[..., 3:]], -1)]
    while min(levels[-1].shape[:2]) > 1:
        a = levels[-1]
        levels.append(a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 4).sum((1, 3)))
    under = levels[-1][..., :3] / np.maximum(levels[-1][..., 3:], 1e-4)
    for a in levels[-2::-1]:
        under = under.repeat(2, 0).repeat(2, 1)
        k = np.clip(a[..., 3:] * 1.5, 0, 1)
        under = a[..., :3] / np.maximum(a[..., 3:], 1e-4) * k + under * (1 - k)
    alpha = np.round(np.clip((p[..., 3:] - 0.04) / 0.92, 0, 1) * 32) / 32
    return np.concatenate([under, alpha], -1)


def trimmed(at, alpha):
    """A picture's place without its clear edges: as much less on the left as on the right, so that its stem stays in the
    middle, and as shares of that how wide the paint is at its foot and at its tip."""
    high, wide = alpha.shape
    there = alpha > 0.1
    off = np.abs(np.arange(wide) + 0.5 - wide / 2)
    reach = np.where(there, off, 0).max(1)
    half = min(wide / 2, reach.max() + MARGIN)
    top = max(0, int(np.nonzero(there.any(1))[0][0]) - 1)
    need = np.minimum(1, (reach[top:][::-1] + MARGIN) / half)
    t = (np.arange(len(need)) + 0.5) / len(need)
    foot, tip = 1.0, 1.0
    for a in np.linspace(0.1, 1, 91):
        b = max(0.1, float(((need - a * (1 - t)) / t).max()))
        if b <= 1 and a + b < foot + tip:
            foot, tip = float(a), b
    w, h = 2 * half / wide, 1 - top / high
    lies = {"x": at["x"] + at["w"] * (1 - w) / 2, "y": at["y"] + at["h"] * (1 - h), "w": at["w"] * w, "h": at["h"] * h, "wide": at["wide"] * w, "high": at["high"] * h, "foot": foot, "tip": tip}
    return {"layer": at["layer"], **{k: round(v, 4) for k, v in lies.items()}}


def save(pixels, path):
    high, wide = pixels.shape[:2]
    image = bpy.data.images.new(path.stem, wide, high, alpha=True)
    image.pixels.foreach_set(np.clip(pixels[::-1], 0, 1).astype(np.float32).ravel())
    image.file_format = "WEBP"
    image.save(filepath=str(path), quality=QUALITY)
    bpy.data.images.remove(image)


def render(name, i, raw, samples):
    """Renders one picture of a name into the raw folder."""
    shape, _, wide, down, make = CELLS[name]
    w, h = (round(SIZE * k * FINER) for k in SHAPES[shape])
    path = raw / f"{name}-{i}.webp"
    if make is None:
        np.save(path.with_suffix(".npy"), BARKS[name](SIZE))
        return
    kit.reset()
    high = wide * h / w
    make(sum(map(ord, name)) * 10 + i, wide, high)
    overcast()
    look(wide, high, down)
    bpy.context.scene.render.film_transparent = True
    kit.render(path, w, h, samples, quality=100, clear=True, plain=True)


def main():
    parser = argparse.ArgumentParser(prog="foliage.py")
    parser.add_argument("out", type=Path)
    parser.add_argument("names", nargs="*", help="pictures to render, from the ones on the sheet; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--raw", type=Path, default=Path(tempfile.gettempdir()) / "council-foliage", help="where pictures are kept before they go on the sheet")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    unknown = [n for n in args.names if n not in CELLS]
    if unknown:
        parser.error(f"no picture called {', '.join(unknown)}")
    args.out.mkdir(parents=True, exist_ok=True)
    args.raw.mkdir(parents=True, exist_ok=True)
    count, cells = plan()
    for name in args.names or CELLS:
        for i in range(CELLS[name][1]):
            render(name, i, args.raw, DRAFT_SAMPLES if args.draft else SAMPLES)

    kit.reset()
    sheet = np.zeros((count, SIZE, SIZE, 4), dtype=np.float32)
    for name, places in cells.items():
        for i, at in enumerate(places):
            y, x, h, w = (round(at[k] * SIZE) for k in ("y", "x", "h", "w"))
            path = args.raw / f"{name}-{i}.webp"
            if CELLS[name][4] is None:
                if not path.with_suffix(".npy").exists():
                    render(name, i, args.raw, 0)
                sheet[at["layer"], y:y + h, x:x + w] = np.load(path.with_suffix(".npy"))
            elif path.exists():
                picture = bled(halved(pixels_of(path), FINER))
                sheet[at["layer"], y:y + h, x:x + w] = picture
                if name != "mulch":
                    places[i] = trimmed(at, picture[..., 3])
    for first in range(0, count, ACROSS * DOWN):
        page = np.zeros((DOWN * SIZE, ACROSS * SIZE, 4), dtype=np.float32)
        for k, layer in enumerate(sheet[first:first + ACROSS * DOWN]):
            y, x = k // ACROSS * SIZE, k % ACROSS * SIZE
            page[y:y + SIZE, x:x + SIZE] = layer
        save(page, args.out.resolve() / f"foliage-{first // (ACROSS * DOWN)}.webp")
    tones = [[round(float(v) * 255) for v in (layer[..., :3] * layer[..., 3:]).sum((0, 1)) / max(1e-3, layer[..., 3].sum())] for layer in sheet]
    listing = {"size": SIZE, "across": ACROSS, "down": DOWN, "layers": count, "tones": tones, "cells": cells}
    (args.out / "foliage.json").write_text(json.dumps(listing, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
