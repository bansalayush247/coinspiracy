"""Bakes the two forklifts of the Reef Docks for the 3D street view, and the pallet that one of them carries about.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/terminalLifts.py -- [names]

They look along x and stand on the drawing's own wheels, posts and forks: `drawForklift` in apps/client/src/city/coopArt.ts.
What turns and lifts is set in apps/client/src/drive/terminalWorks.ts, which has to agree with AXLES and FLOOR here.
"""
import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import kit
from dockyard import bake, curve, look, main, sides
from terminal import WHITE, YELLOW, Heap, beacon, count_of, flood, links, rounded, striped, tower, worker

DARK, SOOT = 0x3B3D45, 0x1C1D21
# How far ahead of the middle each pair of wheels stands, and how large they are.
AXLES = {"front": (0.22, 0.15), "rear": (-0.3, 0.12)}
TRACK, MAST = 0.2, 0.42
# How far off the ground the parked one's forks were left, and how thick a pallet's underside is.
PARKED, FLOOR = 0.05, 0.03


# ---------- What both have ----------

def tyre(h, axle, side, rubber, rim, iron, lugs, turn=0.0):
    """A wheel with cleats across its tread, on the left for a `side` of 1."""
    x, r = AXLES[axle]
    half = 0.052 if axle == "front" else 0.045
    fine, near = h.level == 0, h.level < 2
    with h.at((x, side * TRACK, r), (0, 0, turn)), h.at((0, 0, 0), (-side * 90, 0, 0)):
        if not near:
            h.rod((0, 0, -half), (0, 0, half), r, rubber, 26)
            h.rod((0, 0, half), (0, 0, half + 0.002), r * 0.55, rim, 20)
            return
        h.lathe([(0.0, -half * 0.8), (r * 0.6, -half * 0.8), (r * 0.66, -half), (r * 0.88, -half), (r * 0.965, -half * 0.72), (r * 0.965, half * 0.72), (r * 0.88, half), (r * 0.66, half), (r * 0.6, half * 0.86)], rubber, 34)
        h.lathe([(r * 0.62, half * 0.84), (r * 0.6, half * 0.96), (r * 0.56, half * 0.9), (r * 0.5, half * 0.2), (r * 0.36, half * 0.2), (r * 0.3, half * 0.55), (r * 0.2, half * 0.62), (r * 0.17, half * 0.86), (0.001, half * 0.9)], rim, 26)
        if fine:
            for k in range(6):
                a = (k + 0.5) / 6 * math.tau
                h.rod((r * 0.42 * math.cos(a), r * 0.42 * math.sin(a), half * 0.18), (r * 0.42 * math.cos(a), r * 0.42 * math.sin(a), half * 0.36), 0.0055, iron, 6)
        count = lugs if fine else lugs // 2
        for k in range(count):
            for s in (-1, 1):
                a = (k + (0.25 if s > 0 else -0.25)) / count * 360
                with h.at((0, 0, 0), (0, 0, a)):
                    h.box((r * 0.965, 0, s * half * 0.5), (r * 0.09, r * math.tau / count * 0.5, half * 0.92), rubber, 0, (s * 24, 0, 0))


def ballast(h, rows, front, material, steps=5):
    """The counterweight: at every height how far back it reaches, half its width and how round its corners are."""
    steps = steps if h.level == 0 else 2 if h.level == 1 else 1
    grid = []
    for z, back, half, radius in rows:
        arc = [(back + radius - radius * math.sin(a), half - radius + radius * math.cos(a)) for a in np.linspace(0, math.pi / 2, steps + 1)]
        ring = [(front, half), *arc]
        grid.append([(x, y, z) for x, y in (*ring, *[(x, -y) for x, y in ring[::-1]])])
    grid = np.array(grid)
    # Where the rows bend sharply there is an edge, so each course is a surface of its own.
    for a, b in zip(grid, grid[1:]):
        for i in range(len(a) - 1):
            flat = i in (0, steps + 1, len(a) - 2)
            h.add(material, [a[i], a[i + 1], b[i + 1], b[i]], [(0, 1, 2, 3)], not flat)
    h.add(material, grid[-1], [tuple(range(len(grid[-1])))])


def chair(h, at, cloth, dark, belt, tall=0.2):
    """A sprung seat with a back that leans a little, its bolsters, and a belt over the arm."""
    with h.at(at):
        h.box((0.0, 0, -0.035), (0.15, 0.17, 0.05), dark, 0.008)
        if h.level == 0:
            for z in (-0.05, -0.037, -0.024):
                h.box((0, 0, z), (0.164, 0.184, 0.006), dark)
        h.box((0.005, 0, 0.012), (0.19, 0.17, 0.042), cloth, 0.016)
        with h.at((-0.092, 0, 0.03), (0, -10, 0)):
            h.box((0, 0, tall / 2), (0.042, 0.17, tall), cloth, 0.016)
            if h.level < 2:
                for s in (-1, 1):
                    h.box((0.014, s * 0.085, tall * 0.42), (0.05, 0.034, tall * 0.74), cloth, 0.013)
        if h.level < 2:
            for s in (-1, 1):
                h.box((0.01, s * 0.092, 0.02), (0.18, 0.028, 0.05), cloth, 0.011)
            h.pipe(curve([(-0.08, 0.11, 0.1), (-0.05, 0.116, 0.05), (-0.02, 0.11, 0.01)], 3), 0.0055, belt, 4)
            h.box((-0.015, 0.105, 0.012), (0.016, 0.02, 0.026), belt, 0.004)


def steering(h, foot, head, dark, iron, radius=0.07):
    """A column that leans back to a thin wheel with three spokes and a knob to spin it by."""
    foot, head = np.asarray(foot, float), np.asarray(head, float)
    h.rod(foot, foot + (head - foot) * 0.72, 0.017, dark, 10)
    h.rod(foot + (head - foot) * 0.6, head, 0.009, iron, 8)
    lean = math.degrees(math.atan2(head[0] - foot[0], head[2] - foot[2]))
    with h.at(head, (0, lean, 0)):
        h.pipe([(radius * math.cos(a), radius * math.sin(a), 0) for a in np.linspace(0, math.tau, sides(24, 8), endpoint=False)], 0.0075, dark, 7, closed=True)
        if h.level < 2:
            for a in (0.5, 0.5 + math.tau / 3, 0.5 + math.tau * 2 / 3):
                h.bar((0, 0, -0.012), (radius * math.cos(a), radius * math.sin(a), 0), 0.012, 0.004, dark)
            h.lathe([(0.02, -0.016), (0.022, -0.004), (0.012, 0.003), (0.001, 0.004)], dark, 12)
            with h.at((radius * math.cos(2.3), radius * math.sin(2.3), 0.006)):
                h.lathe([(0.006, 0), (0.006, 0.008), (0.012, 0.014), (0.011, 0.024), (0.001, 0.03)], dark, 9, 60)


def lever(h, foot, head, knob, iron):
    h.rod(foot, head, 0.0038, iron, 5)
    with h.at(head):
        h.lathe([(0.004, -0.004), (0.011, 0.002), (0.012, 0.01), (0.008, 0.018), (0.001, 0.021)], knob, 9, 70)


def channel(h, y, z0, z1, wide, deep, way, material):
    """An upright rolled beam of the mast, its open side towards `way`."""
    h.box((MAST, y, (z0 + z1) / 2), (deep, 0.009, z1 - z0), material)
    for s in (-1, 1):
        h.box((MAST + s * (deep / 2 - 0.005), y + way * wide / 2, (z0 + z1) / 2), (0.01, wide, z1 - z0), material)


def forks(h, z, iron, steel, dark, guard=0.44):
    """The carriage that runs up the mast: two bars, what keeps the load off the driver, and the forks hung on them."""
    fine, near = h.level == 0, h.level < 2
    with h.at((0, 0, z)):
        for low, high in ((0.045, 0.095), (0.205, 0.25)):
            h.box((0.463, 0, (low + high) / 2), (0.022, 0.38, high - low), iron, 0.004)
        if near:
            for y in (-0.09, 0.09):
                h.box((0.444, y, 0.15), (0.02, 0.018, 0.24), iron)
            # Notches along the top bar that the forks are pinned into.
            for y in np.linspace(-0.17, 0.17, 12 if fine else 1):
                h.box((0.4635, y, 0.2515), (0.018, 0.012, 0.005), dark)
        for y in (-0.185, 0.185):
            h.bar((0.463, y, 0.24), (0.463, y, guard), 0.016, 0.02, iron)
        h.bar((0.463, -0.193, guard), (0.463, 0.193, guard), 0.02, 0.016, iron)
        for y in np.linspace(-0.185, 0.185, 6 if near else 4)[1:-1]:
            h.bar((0.463, y, 0.24), (0.463, y, guard), 0.012, 0.01, iron)
        for s in (-1, 1):
            y = s * 0.12
            h.box((0.4845, y, 0.142), (0.021, 0.07, 0.235), steel, 0.004)
            h.box((0.482, y, 0.262), (0.03, 0.03, 0.02), iron, 0.004)
            # The blade runs thin towards its tip, whose corners are cut round.
            half = 0.036
            plan = [(0.474, -half), (0.84, -half), (0.868, -half * 0.72), (0.88, -half * 0.3), (0.88, half * 0.3), (0.868, half * 0.72), (0.84, half), (0.474, half)]
            thick = lambda x: 0.03 - 0.021 * max(0.0, (x - 0.52) / 0.36)
            top = [(x, y + v, 0.03) for x, v in plan]
            low = [(x, y + v, 0.03 - thick(x)) for x, v in plan]
            n = len(plan)
            h.add(steel, top, [tuple(range(n))])
            h.add(steel, low, [tuple(range(n))[::-1]])
            h.add(steel, low + top, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])


def arch(h, x, r, y0, y1, a0, a1, material, thick=0.01):
    """A mudguard round part of a wheel."""
    spin = np.radians(np.linspace(a0, a1, 9 if h.level == 0 else 5))
    rim = lambda radius, y: [(x + radius * math.cos(a), y, r + radius * math.sin(a)) for a in spin]
    for one, two in (((r + 0.022 + thick, y0), (r + 0.022 + thick, y1)), ((r + 0.022, y1), (r + 0.022, y0)), ((r + 0.022, y1), (r + 0.022 + thick, y1)), ((r + 0.022 + thick, y0), (r + 0.022, y0))):
        h.sheet([rim(*one), rim(*two)], material)


def hoses(h, z, rubber, iron):
    """Two hoses that run up over a wheel on the mast and down to the carriage."""
    for y in (-0.05, 0.05):
        h.pipe(curve([(0.24, y, 0.2), (0.32, y, 0.14), (0.385, y, 0.3), (0.392, y, 0.8), (0.4, y, 0.985), (0.42, y, 1.01), (0.438, y, 0.985), (0.442, y, 0.7), (0.445, y, z + 0.2)], 4), 0.0062, rubber, 5)
        if h.level < 2:
            h.rod((0.42, y - 0.008, 0.98), (0.42, y + 0.008, 0.98), 0.024, iron, 14)


# ---------- The parked one ----------

def parked(level):
    """The co-op's old gas truck: round-backed, its bottle strapped across the counterweight, left with its wheels turned."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    yellow, dark, black, rubber = look("rusty", YELLOW), look("rusty", DARK), look("matt", SOOT), look("rubber", 0x232327)
    iron, metal, cloth, rim = look("iron", 0x4A4E55), look("metal", 0xC4C8CC), look("cloth", 0x2C2D34), look("rusty", WHITE)
    bottle, amber, glass, red, belt = look("rusty", 0x9FA8A6), look("gloss", 0xFFA53A), look("glass", 0xC9D6DA), look("gloss", 0xB5342C), look("cloth", 0xD9682E)
    for s in (-1, 1):
        tyre(h, "front", s, rubber, rim, iron, 18)
        tyre(h, "rear", s, rubber, rim, iron, 16, 17)
    # Frame, floor and the step up to it.
    h.box((0.04, 0, 0.145), (0.56, 0.27, 0.13), yellow, 0.006)
    for s in (-1, 1):
        h.box((-0.045, s * 0.175, 0.105), (0.17, 0.08, 0.012), black)
        for x in (-0.12, 0.03):
            h.box((x, s * 0.175, 0.15), (0.012, 0.08, 0.1), yellow)
        h.box((-0.045, s * 0.182, 0.203), (0.2, 0.076, 0.014), black)
        if fine:
            for k in range(5):
                h.box((-0.105 + k * 0.03, s * 0.175, 0.1125), (0.007, 0.07, 0.004), iron)
        arch(h, 0.22, 0.15, s * 0.128, s * 0.245, 14, 172, yellow)
        arch(h, -0.3, 0.12, s * 0.125, s * 0.225, 20, 160, yellow)
    h.box((0.12, 0, 0.214), (0.24, 0.3, 0.01), black)
    # The hood over the engine, under the seat, with slots to breathe through.
    outline = [(x - 0.105, y) for x, y in rounded(0.24, 0.33, 0.035, 3 if fine else 1)]
    tower(h, outline, 0.2, 0.405, yellow, grow=0.98)
    if near:
        for s in (-1, 1):
            for k in range(5):
                h.box((-0.105 + (k - 2) * 0.028, s * 0.1655, 0.31), (0.012, 0.004, 0.09), black, 0, (0, 14, 0))
            h.box((0.0, s * 0.163, 0.375), (0.03, 0.01, 0.014), iron, 0.003)
    # The counterweight: a cast lump, yellow below and dark above, with the pin to tow by.
    ballast(h, [(0.08, -0.395, 0.12, 0.05), (0.11, -0.425, 0.13, 0.06), (0.262, -0.435, 0.13, 0.06)], -0.2, yellow)
    ballast(h, [(0.262, -0.446, 0.21, 0.085), (0.34, -0.456, 0.212, 0.09)], -0.2, yellow)
    ballast(h, [(0.34, -0.456, 0.212, 0.09), (0.47, -0.457, 0.212, 0.09), (0.56, -0.448, 0.208, 0.088), (0.592, -0.43, 0.196, 0.08), (0.604, -0.405, 0.176, 0.07)], -0.2, dark)
    if near:
        for y in (-0.085, 0, 0.085):
            h.box((-0.4555, y, 0.44), (0.006, 0.036, 0.13), black)
        h.box((-0.44, 0, 0.2), (0.03, 0.075, 0.055), black)
        h.rod((-0.446, 0, 0.16), (-0.446, 0, 0.25), 0.009, iron, 8)
        h.box((-0.446, 0, 0.252), (0.02, 0.03, 0.006), iron)
        striped(h, (-0.446, 0, 0.302), (0.024, 0.24, 0.036), yellow, black, (((-1, 0, 0), (0, -1, 0)),), 6)
        for s in (-1, 1):
            h.box((-0.448, s * 0.15, 0.415), (0.014, 0.034, 0.05), red, 0.004)
    # Its gas bottle, on a cradle with two straps, and the hose down to the engine.
    with h.at((-0.352, 0, 0.678)):
        for s in (-1, 1):
            h.box((0, s * 0.09, -0.06), (0.13, 0.02, 0.03), black)
            h.pipe([(0.0725 * math.cos(a), s * 0.09, 0.0725 * math.sin(a)) for a in np.linspace(0, math.tau, 17, endpoint=False)], 0.006, black, 4, closed=True)
        with h.at((0, 0, 0), (90, 0, 0)):
            h.lathe([(0.001, -0.172), (0.035, -0.168), (0.058, -0.152), (0.069, -0.128), (0.07, 0.12), (0.058, 0.145), (0.035, 0.16), (0.03, 0.162), (0.03, 0.17), (0.024, 0.17), (0.024, 0.162), (0.001, 0.162)], bottle, 26)
            if near:
                h.lathe([(0.05, 0.156), (0.05, 0.205), (0.046, 0.205), (0.046, 0.156)], bottle, 18)
                h.rod((0, 0, 0.16), (0, 0, 0.196), 0.011, metal, 8)
                h.rod((-0.016, 0, 0.19), (0.016, 0, 0.19), 0.007, red, 7)
        if near:
            h.pipe(curve([(0.0, -0.195, 0.0), (0.03, -0.215, -0.02), (0.09, -0.205, -0.1), (0.12, -0.18, -0.19), (0.13, -0.168, -0.27)], 4), 0.0065, rubber, 6)
    # Where the driver sits, and all in reach of them.
    chair(h, (-0.1, 0, 0.45), cloth, black, belt)
    h.box((0.262, 0, 0.32), (0.05, 0.3, 0.22), yellow, 0.01)
    h.bar((0.262, -0.15, 0.43), (0.262, 0.15, 0.43), 0.06, 0.024, black, 0.008)
    with h.at((0.226, 0.0, 0.434), (0, -38, 0)):
        h.box((0, 0, 0), (0.06, 0.24, 0.02), black, 0.005)
        if near:
            for y, r in ((0.06, 0.018), (-0.06, 0.013)):
                h.rod((0, y, 0.008), (0, y, 0.013), r, metal, 14)
                h.rod((0, y, 0.013), (0, y, 0.0135), r * 0.82, look("matt", 0xE9E6DC), 14)
                h.bar((0, y, 0.0145), (r * 0.6, y + r * 0.3, 0.0145), 0.002, 0.001, red)
    steering(h, (0.212, 0, 0.36), (0.085, 0, 0.598), black, iron)
    if near:
        for k in range(3):
            lever(h, (0.215, -0.085 - k * 0.026, 0.43), (0.175, -0.088 - k * 0.028, 0.51 + 0.008 * k), black, metal)
        lever(h, (0.2, 0.03, 0.5), (0.15, 0.08, 0.545), black, metal)
        for y, wide in ((-0.07, 0.036), (0.01, 0.05), (0.085, 0.03)):
            h.bar((0.225, y, 0.25), (0.19, y, 0.262), 0.01, 0.01, iron)
            h.box((0.186, y, 0.262), (0.008, wide, 0.04), rubber, 0, (0, -28, 0))
        lever(h, (0.05, 0.13, 0.22), (0.02, 0.135, 0.34), red, iron)
    # Four bent posts and the bars overhead.
    for s in (-1, 1):
        h.pipe(curve([(0.285, s * 0.175, 0.25), (0.27, s * 0.178, 0.55), (0.225, s * 0.184, 0.97), (0.2, s * 0.186, 1.035)], 4), 0.0145, dark, 8)
        h.pipe(curve([(-0.335, s * 0.165, 0.585), (-0.325, s * 0.172, 0.82), (-0.29, s * 0.182, 1.0), (-0.262, s * 0.186, 1.035)], 4), 0.0145, dark, 8)
        h.bar((-0.3, s * 0.19, 1.05), (0.262, s * 0.19, 1.05), 0.022, 0.034, dark, 0.004)
        h.pipe(curve([(0.258, s * 0.2, 0.62), (0.262, s * 0.226, 0.66), (0.255, s * 0.226, 0.8), (0.243, s * 0.2, 0.84)], 3), 0.007, black, 5)
    for x in (-0.3, 0.262):
        h.bar((x, -0.2, 1.05), (x, 0.2, 1.05), 0.022, 0.034, dark, 0.004)
    for x in np.linspace(-0.3, 0.262, 9 if near else 6)[1:-1]:
        h.bar((x, -0.185, 1.054), (x, 0.185, 1.054), 0.011, 0.028, dark)
    beacon(h, (-0.2, 0, 1.068), amber, black, 0.034)
    for s in (-1, 1):
        with h.at((0.264, s * 0.16, 0.93), (0, 90, 0)):
            h.lathe([(0.01, -0.032), (0.026, -0.022), (0.032, 0.0), (0.032, 0.006)], black, 14)
            h.lathe([(0.029, 0.004), (0.02, 0.009), (0.001, 0.011)], glass, 14, 80)
    if near:
        # A small extinguisher on the near post, and the exhaust under the back.
        with h.at((0.225, 0.148, 0.6), (0, -8, 0)):
            h.lathe([(0.02, 0), (0.021, 0.01), (0.021, 0.075), (0.012, 0.092), (0.007, 0.094), (0.007, 0.106), (0.001, 0.107)], red, 14)
            h.bar((0.0, 0, 0.108), (0.024, 0, 0.116), 0.01, 0.006, black)
        h.pipe(curve([(-0.2, 0.1, 0.1), (-0.34, 0.1, 0.075), (-0.44, 0.1, 0.085), (-0.465, 0.1, 0.09)], 3), 0.013, iron, 8)
    # A mast in two stages with a cylinder behind either side.
    for s in (-1, 1):
        channel(h, s * 0.158, 0.045, 1.2, 0.03, 0.056, -s, dark)
        channel(h, s * 0.12, 0.06, 1.24, 0.026, 0.044, -s, iron)
        h.rod((0.376, s * 0.105, 0.07), (0.376, s * 0.105, 0.74), 0.0165, black, 12)
        h.rod((0.376, s * 0.105, 0.74), (0.376, s * 0.105, 1.18), 0.0095, metal, 10)
        if near:
            h.rod((0.376, s * 0.105, 0.73), (0.376, s * 0.105, 0.752), 0.0205, iron, 12)
            h.rod((0.25, s * 0.14, 0.255), (0.34, s * 0.14, 0.34), 0.015, black, 10)
            h.rod((0.33, s * 0.14, 0.331), (0.398, s * 0.14, 0.395), 0.008, metal, 8)
            h.rod((0.42, s * 0.03 - 0.009, 1.165), (0.42, s * 0.03 + 0.009, 1.165), 0.03, iron, 16)
            links(h, [(0.449, s * 0.03, PARKED + 0.24), (0.45, s * 0.03, 0.7), (0.45, s * 0.03, 1.165)], 0.0075, iron)
            h.bar((0.39, s * 0.03, 0.72), (0.39, s * 0.03, 1.165), 0.012, 0.005, iron)
    for x, z, high, wide, material in ((0.39, 1.182, 0.045, 0.33, dark), (0.392, 0.62, 0.05, 0.33, dark), (0.42, 0.075, 0.05, 0.31, dark), (0.42, 1.225, 0.03, 0.25, iron), (0.42, 0.72, 0.03, 0.24, iron)):
        h.box((x, 0, z), (0.018, wide, high), material, 0.003)
    hoses(h, PARKED, rubber, iron)
    forks(h, PARKED, iron, look("iron", 0x6B7078), black)
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


# ---------- The working one ----------

def working(level):
    """The terminal's diesel: square-shouldered, a cab with a windscreen and a solid roof, its exhaust up the back post."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    yellow, dark, black, rubber = look("plate", YELLOW), look("plate", 0x33353C), look("matt", SOOT), look("rubber", 0x232327)
    iron, metal, cloth, rim = look("iron", 0x5B6068), look("metal", 0xC4C8CC), look("cloth", 0x2B3442), look("plate", 0xC9CCCB)
    pane, night, amber, white, red = look("pane", 0x9FC0C8), look("night", 0xFFF3D0), look("lamp", 0xFFA53A), look("matt", WHITE), look("night", 0xD8392E)
    skin, vest = look("cloth", 0xC58C68), look("cloth", 0xD8DB3C)
    for bone, s in (("front", -1), ("front", 1), ("rear", -1), ("rear", 1)):
        with h.on(bone):
            tyre(h, bone, s, rubber, rim, iron, 14)
    # A square frame with toolboxes for steps, and flat mudguards.
    h.box((0.03, 0, 0.14), (0.6, 0.27, 0.12), dark, 0.006)
    for s in (-1, 1):
        h.box((-0.04, s * 0.178, 0.14), (0.17, 0.085, 0.1), dark, 0.008)
        h.box((-0.04, s * 0.18, 0.2), (0.19, 0.1, 0.018), yellow, 0.004)
        if near:
            for z in (0.12, 0.16):
                h.box((-0.04, s * 0.2215, z), (0.12, 0.004, 0.008), black)
            for k in range(4):
                h.box((-0.1 + 0.04 * k, s * 0.18, 0.2105), (0.008, 0.08, 0.004), black)
        h.plate([(0.05, 0.2), (0.41, 0.2), (0.41, 0.235), (0.37, 0.32), (0.31, 0.345), (0.12, 0.345), (0.05, 0.29)], 0.012, yellow, (0, s * 0.142, 0))
        h.box((0.2, s * 0.19, 0.339), (0.2, 0.108, 0.012), yellow)
        for a, b in (((0.3, 0.339), (0.38, 0.29)), ((0.1, 0.339), (0.055, 0.21))):
            h.bar((a[0], s * 0.19, a[1]), (b[0], s * 0.19, b[1]), 0.108, 0.012, yellow)
    h.box((0.06, 0, 0.208), (0.3, 0.27, 0.012), black)
    # A long bonnet with a grille to either side, wide open at the back where the radiator blows out.
    h.box((-0.16, 0, 0.3), (0.26, 0.3, 0.19), yellow, 0.014)
    h.box((-0.13, 0, 0.404), (0.2, 0.27, 0.022), black, 0.006)
    if near:
        for s in (-1, 1):
            h.box((-0.15, s * 0.1505, 0.31), (0.15, 0.003, 0.1), black)
            for k in range(7):
                h.box((-0.15, s * 0.153, 0.268 + k * 0.014), (0.15, 0.007, 0.0045), yellow)
    ballast(h, [(0.075, -0.4, 0.125, 0.02), (0.1, -0.43, 0.13, 0.02), (0.268, -0.44, 0.13, 0.02)], -0.27, dark, 2)
    ballast(h, [(0.268, -0.452, 0.215, 0.05), (0.31, -0.458, 0.218, 0.05), (0.49, -0.458, 0.218, 0.05), (0.55, -0.425, 0.21, 0.045), (0.585, -0.37, 0.2, 0.03)], -0.27, dark, 2)
    h.box((-0.4585, 0, 0.415), (0.006, 0.24, 0.115), black)
    for k in range(6 if near else 3):
        z = 0.367 + (k + 0.5) * 0.096 / (6 if near else 3)
        h.box((-0.462, 0, z), (0.01, 0.232, 0.006), iron, 0, (0, 24, 0))
    striped(h, (-0.452, 0, 0.318), (0.02, 0.33, 0.04), yellow, black, (((-1, 0, 0), (0, -1, 0)),), 8)
    h.box((-0.447, 0, 0.19), (0.025, 0.09, 0.05), iron, 0.004)
    h.rod((-0.452, 0, 0.155), (-0.452, 0, 0.24), 0.008, metal, 8)
    for s in (-1, 1):
        h.box((-0.44, s * 0.182, 0.515), (0.03, 0.04, 0.028), red, 0.004)
    # The exhaust climbs behind the cab in a pierced guard, under a flap.
    x, y = -0.335, 0.175
    h.pipe(curve([(x + 0.06, y - 0.05, 0.5), (x + 0.02, y - 0.01, 0.57), (x, y, 0.66)], 4), 0.016, iron, 10)
    h.rod((x, y, 0.64), (x, y, 0.93), 0.028, iron, 16)
    h.rod((x, y, 0.93), (x, y, 1.13), 0.0135, metal, 12, caps=False)
    if near:
        for z in (0.64, 0.93):
            h.rod((x, y, z - 0.005), (x, y, z + 0.005), 0.031, iron, 16)
        for k in range(4 if fine else 0):
            for a in np.arange(0, math.tau, math.tau / 8):
                h.box((x + 0.0285 * math.cos(a), y + 0.0285 * math.sin(a), 0.69 + k * 0.06), (0.002, 0.009, 0.034), black, 0, (0, 0, math.degrees(a)))
        h.box((x + 0.008, y, 1.136), (0.038, 0.03, 0.004), iron, 0, (0, -24, 0))
    # The cab: square posts, a windscreen in front and behind, a solid roof with a brow, no doors.
    for s in (-1, 1):
        h.bar((0.27, s * 0.185, 0.34), (0.235, s * 0.185, 1.03), 0.024, 0.03, dark, 0.004, (1, 0, 0))
        h.bar((-0.275, s * 0.185, 0.58), (-0.262, s * 0.185, 1.03), 0.024, 0.03, dark, 0.004, (1, 0, 0))
        h.bar((-0.265, s * 0.187, 0.74), (-0.06, s * 0.187, 0.62), 0.012, 0.014, dark)
        h.bar((-0.06, s * 0.187, 0.62), (-0.05, s * 0.187, 0.43), 0.012, 0.014, dark, 0, (1, 0, 0))
        h.pipe(curve([(0.262, s * 0.2, 0.6), (0.268, s * 0.222, 0.63), (0.258, s * 0.222, 0.78), (0.25, s * 0.2, 0.81)], 3), 0.0065, yellow, 5)
    h.box((-0.015, 0, 1.052), (0.56, 0.43, 0.034), dark, 0.012)
    h.box((-0.05, 0, 1.073), (0.4, 0.33, 0.014), dark, 0.006)
    for z in (0.44, 1.02):
        x0 = 0.268 - (z - 0.34) * 0.05
        h.bar((x0, -0.185, z), (x0, 0.185, z), 0.022, 0.022, dark)
        h.bar((-0.275 + (z - 0.58) * 0.028 if z > 1 else -0.275, -0.185, max(z, 0.6)), (-0.275 + (z - 0.58) * 0.028 if z > 1 else -0.275, 0.185, max(z, 0.6)), 0.022, 0.022, dark)
    h.sheet([[(0.263, y, 0.45), (0.235, y, 1.01)] for y in (-0.172, 0.172)], pane, (1, 0, 0), smooth=False)
    h.sheet([[(-0.274, y, 0.61), (-0.263, y, 1.01)] for y in (-0.172, 0.172)], pane, (-1, 0, 0), smooth=False)
    if near:
        h.bar((0.275, 0.02, 0.47), (0.25, -0.09, 0.78), 0.005, 0.01, black, 0, (1, 0, 0))
        for s in (-1, 1):
            h.pipe([(0.26, s * 0.19, 0.93), (0.3, s * 0.235, 0.95), (0.3, s * 0.245, 0.9)], 0.0045, black, 5)
            h.box((0.3, s * 0.247, 0.86), (0.012, 0.05, 0.085), black, 0.004)
            h.box((0.2935, s * 0.247, 0.86), (0.002, 0.042, 0.075), metal)
            flood(h, (0.29, s * 0.13, 1.045), (0, -78, 0), black, night, 0.04)
        flood(h, (-0.3, 0.0, 1.045), (0, 78, 0), black, night, 0.036)
    with h.on("beacon"):
        # A glow with a dark side to it, so that its turning shows.
        with h.at((-0.2, 0, 1.08)):
            h.lathe([(0.031, 0.012), (0.03, 0.052), (0.02, 0.068), (0.001, 0.073)], amber, 14, 50)
            h.box((-0.0305, 0, 0.034), (0.006, 0.036, 0.034), black)
    h.rod((-0.2, 0, 1.078), (-0.2, 0, 1.093), 0.038, black, 14)
    # Dashboard, column, levers and whoever works them.
    h.box((0.236, 0, 0.32), (0.04, 0.27, 0.22), yellow, 0.006)
    h.box((0.222, 0, 0.44), (0.07, 0.27, 0.035), black, 0.012, (0, -24, 0))
    if near:
        h.box((0.2, 0, 0.462), (0.012, 0.09, 0.034), black, 0.003, (0, -24, 0))
        h.box((0.193, 0, 0.4625), (0.002, 0.078, 0.026), night, 0, (0, -24, 0))
        for k in range(4):
            lever(h, (0.02, -0.118 - 0.016 * (k % 2), 0.43), (0.04 + k * 0.012, -0.122 - 0.016 * (k % 2), 0.5), black, metal)
        h.box((0.0, -0.125, 0.42), (0.16, 0.05, 0.03), black, 0.008)
    steering(h, (0.195, 0, 0.4), (0.105, 0, 0.6), black, iron, 0.062)
    chair(h, (-0.115, 0, 0.452), cloth, black, red, 0.2)
    wear = {"skin": skin, "vest": vest, "band": metal, "sleeve": cloth, "legs": cloth, "boots": black, "hat": white, "white": white, "dark": black}
    with h.at((-0.12, 0, 0.505), (0, 0, 0), 0.94):
        worker(h, ((0.19, 0.058, 0.125), (0.175, -0.108, 0.02)), ((0.2, 0.05, -0.275), (0.215, -0.055, -0.27)), wear, "head-bare-g", lean=7, look_way=-6)
    # One thick cylinder up the middle of a mast that is open to look through.
    for s in (-1, 1):
        channel(h, s * 0.16, 0.045, 1.215, 0.034, 0.062, -s, dark)
        channel(h, s * 0.121, 0.06, 1.24, 0.026, 0.048, -s, iron)
        h.rod((0.24, s * 0.115, 0.235), (0.335, s * 0.115, 0.275), 0.0175, black, 10)
        h.rod((0.33, s * 0.115, 0.273), (0.395, s * 0.115, 0.3), 0.009, metal, 8)
        if near:
            links(h, [(0.449, s * 0.055, 0.26), (0.45, s * 0.055, 0.7), (0.45, s * 0.055, 1.15)], 0.0075, iron)
            h.rod((0.425, s * 0.055 - 0.009, 1.15), (0.425, s * 0.055 + 0.009, 1.15), 0.027, iron, 14)
    h.rod((0.402, 0, 0.07), (0.402, 0, 0.6), 0.024, black, 14)
    h.rod((0.402, 0, 0.6), (0.402, 0, 1.13), 0.014, metal, 12)
    for x, z, high, wide, material in ((0.388, 1.19, 0.05, 0.34, dark), (0.39, 0.4, 0.07, 0.34, dark), (0.42, 0.08, 0.06, 0.32, dark), (0.42, 1.222, 0.036, 0.25, iron), (0.42, 1.12, 0.03, 0.24, iron)):
        h.box((x, 0, z), (0.018, wide, high), material, 0.003)
    with h.on("carriage"):
        forks(h, 0.0, iron, look("iron", 0x6B7078), black, 0.47)
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


# ---------- What it carries ----------

# How far from the pallet's middle each sack lies and how high, how it is turned, and its colour, as `load` in docksLife.ts has them.
SACKS = ((-0.12, -0.12, 0.0, -7, 0xD8C8A0), (0.12, -0.1, 0.0, 7, 0xC9B68C), (-0.1, 0.13, 0.0, -6, 0xC2A878), (0.13, 0.12, 0.0, 8, 0xD8C8A0), (0.02, 0.02, 0.138, 4, 0xCDB98E))
SACK = (0.236, 0.214, 0.17)


def sack(h, at, turn, seed, material, seam):
    """A full sack lying down: plump in the middle, slack at its corners, sewn along both ends."""
    rand = np.random.default_rng(seed)
    long, wide, high = SACK
    rows, around = (13, 20) if h.level == 0 else (7, 12) if h.level == 1 else (4, 8)
    spin = np.linspace(0, math.tau, around + 1)
    lumps = rand.uniform(-1, 1, (3, 4))
    grid = []
    for u in np.linspace(-1, 1, rows):
        full = (1 - abs(u) ** 2.6) ** 0.62
        ring = []
        for a in spin:
            c, s = math.cos(a), math.sin(a)
            blunt = lambda v, p: math.copysign(abs(v) ** p, v)
            bump = 1 + 0.035 * sum(k[0] * math.sin(3 * u * k[1] + 2 * a + 5 * k[2]) for k in lumps)
            y = blunt(c, 0.75) * wide / 2 * (0.95 + 0.05 * full) * bump
            z = blunt(s, 0.66) * (high / 2 - 0.006) * full * bump
            ring.append((u * long / 2 * (0.97 + 0.03 * abs(c)), y, high / 2 + (z if z > 0 else z * 0.98) + 0.003))
        grid.append(ring)
    with h.at(at, (0, 0, turn)):
        h.sheet(grid, material, None)
        if h.level < 2:
            for s in (-1, 1):
                h.bar((s * long * 0.495, -wide * 0.45, high / 2 + 0.003), (s * long * 0.495, wide * 0.45, high / 2 + 0.003), 0.02, 0.0036, material)
                h.bar((s * long * 0.488, -wide * 0.44, high / 2 + 0.003), (s * long * 0.488, wide * 0.44, high / 2 + 0.003), 0.0032, 0.0062, seam)


def load(level):
    """Five sacks on a pallet."""
    h = Heap(level)
    rand = random.Random(9)
    timber, end, seam = look("plank", 0xA98254), look("matt", 0x7F6140), look("cloth", 0x8F7448)
    for k in range(7 if level < 2 else 3):
        count = 7 if level < 2 else 3
        step = 0.5 / count
        h.box((-0.25 + (k + 0.5) * step, rand.uniform(-0.002, 0.002), 0.071), (step - 0.012, 0.5, 0.017), timber, 0.002)
    for y in (-0.213, 0, 0.213):
        h.box((0, y, 0.0575), (0.5, 0.07, 0.011), timber)
        h.box((0, y, 0.0055), (0.5, 0.075, 0.011), timber)
        for x in (-0.21, 0, 0.21):
            h.box((x, y, 0.031), (0.08, 0.07, 0.044), end, 0.003)
    for k, (x, y, z, turn, color) in enumerate(SACKS):
        sack(h, (x, -y, 0.08 + z), turn, 30 + k, look("cloth", color), seam)
    parts = h.parts()
    print("  level", level, count_of(parts))
    return parts


MADE = {
    "dock-forklift-gas": lambda: bake("dock-forklift-gas", parked, (16000, 5500, 1500)),
    "dock-forklift-diesel": lambda: bake("dock-forklift-diesel", working, (17000, 6000, 1600), ("root", "front", "rear", "carriage", "beacon")),
    "dock-pallet-load": lambda: bake("dock-pallet-load", load, (3600, 1200, 400)),
}

if __name__ == "__main__":
    main(MADE)
