"""Bakes the loose cargo that stands about the yards of the Reef Docks for the 3D street view: drums, pallets, crates and reels.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/quaysideCargo.py -- [names]

Each fills one tile, x and y from -0.45 to 0.45 round its middle, and is no higher than its drawing in
apps/client/src/city/containerArt.ts. Where each stands is in apps/client/src/drive/quayside.ts.
"""
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import kit
from dockyard import curve, look, main, sides, whole, words
from quayside import bolts, crisp, laid, lathe, made, pipe, timber, tinted

BLUE, BRICK, GREEN, OCHRE = 0x2F6FA0, 0xB5452F, 0x3F7A55, 0xD09A34
PALLET, OLD_PALLET, STEEL, SHADOW = 0xA98254, 0x8A6D4A, 0x55585C, 0x2A2019
SACK, SACK_DARK, STAMP = 0xD0BF96, 0xBBA479, 0x9C4A3A
DEAL, PALE_DEAL, DARK_DEAL, BATTEN, INK = 0xB5875A, 0xC59A6A, 0xA87A50, 0xC9A97E, 0x3A2C22


# ---------- Shapes ----------

def board(at, size, material, turn=(0, 0, 0)):
    """A plain sawn board about its middle."""
    return kit.box(at, size, material, 0, turn)


def nails(spots, way=(0, 0, 1)):
    """Nail heads, up close only."""
    return bolts(spots, 0.0042, 0.0022, look("rusty", STEEL), way)


def pallet(level, seed=0, wood=PALLET, long=0.8, wide=0.78, missing=(), top=True, grain=("plank", "beam")):
    """A pallet with its foot on z = 0, 0.1 high: seven boards along x over three bearers of blocks, and three runners below.
    `grain` is the finish of the boards and of what lies across them, for one that will not lie flat."""
    rng = np.random.default_rng(seed)
    along, across = look(grain[0], wood), look(grain[1], kit.blend(wood, 0x3D2B1C, 0.18))
    parts = []
    for x in (-1, 0, 1):
        at = x * (long / 2 - 0.05)
        parts.append(board((at, 0, 0.075), (0.09, wide, 0.014), across))
        if level < 2:
            parts += [board((at, y * (wide / 2 - 0.05), 0.043), (0.1, 0.1, 0.05), across) for y in (-1, 0, 1)]
        parts.append(board((at, 0, 0.009), (0.09, wide, 0.018), across))
    if level == 2:
        return [*parts, board((0, 0, 0.09), (long, wide, 0.018), along)]
    for k in range(7):
        if k in missing:
            continue
        y = (k - 3) * (wide - 0.09) / 6
        off = rng.normal(0, 0.004, 2)
        high = 0.0905 + (rng.random() * 0.002 if top else 0)
        if top and level == 0:
            parts.append(timber((-long / 2 + off[0], y + off[1], high), (long / 2 + off[0], y, high), 0.092, 0.016, along, seed=seed * 9 + k, rows=3, soft=0.14, rough=0.05))
            parts += nails([(x * (long / 2 - 0.05) + d, y + d * 0.8, high + 0.0078) for x in (-1, 0, 1) for d in (-0.018, 0.018)])
        else:
            parts.append(board((off[0], y + off[1], high), (long, 0.092, 0.016), along))
    return parts


HIGH, WIDE = 0.425, 0.185


def drum(color, level, dent=0.0, seed=0, lid=None, tint=None, finish="rusty"):
    """A steel drum, its foot on z = 0: two rolled hoops, rims at both ends and two bungs in a lid that lies a little sunk. A `dent` is
    knocked in on the side ahead."""
    n = sides(22, 9)
    r = WIDE - 0.006
    profile = [(r - 0.004, 0.0), (r + 0.005, 0.005), (r, 0.016), (r, 0.128), (r + 0.0068, 0.142), (r, 0.156), (r, 0.27), (r + 0.0068, 0.284), (r, 0.298), (r, 0.409), (r + 0.005, 0.418), (r - 0.002, 0.4255), (r - 0.007, 0.411)]
    if level == 1:
        profile = [profile[i] for i in (0, 3, 4, 5, 6, 7, 8, 9, 11, 12)]
    if level == 2:
        profile = [(r, 0.0), (r, 0.42), (r - 0.007, 0.42), (r - 0.007, 0.411)]
    if dent and level < 2:
        # More courses where the dent is, so that it curves.
        cut = profile.index((r, 0.156)) + 1
        profile = [*profile[:cut], *((r, z) for z in np.linspace(0.18, 0.252, 4 if level == 0 else 2)), *profile[cut:]]
    a = np.arange(n) / n * math.tau
    rows = []
    for far, z in profile:
        knock = dent * np.exp(-((z - 0.215) / 0.075) ** 2) * np.exp(-((np.angle(np.exp(1j * a))) / 0.42) ** 2) if dent else 0
        rows.append(np.stack([(far - knock) * np.cos(a), (far - knock) * np.sin(a), np.full(n, z)], -1))
    side = crisp(kit.skin(rows, look(finish, color)), 60 if level == 0 else 46)
    parts = [side]
    if tint:
        tinted(side, look(finish, tint), lambda c: 0.15 < c.z < 0.275)
    parts.append(lathe([(r - 0.006, 0.4115), (r - 0.034, 0.4135), (r - 0.037, 0.4155), (0.0, 0.416)], look(finish, lid or color), 22, 60))
    if level < 2:
        t = np.random.default_rng(seed).random() * math.tau
        for off, size in ((0.0, 0.023), (math.pi, 0.0135)):
            x, y = 0.118 * math.cos(t + off), 0.118 * math.sin(t + off)
            parts.append(lathe([(size * 1.3, 0.414), (size * 1.25, 0.421), (size * 0.92, 0.4215), (size * 0.88, 0.4185), (0.0, 0.4185)], look("rusty", STEEL), 9, 30, at=(x, y, 0)))
            if level == 0:
                parts.append(board((x, y, 0.4205), (size * 1.5, size * 0.32, 0.005), look("rusty", STEEL), (0, 0, math.degrees(t * 5))))
    return parts


def strap(points, z, material, high=0.018, out=0.002):
    """A steel band drawn round upright things whose outline is `points`."""
    points = np.asarray(points, float)
    way = points / np.linalg.norm(points, axis=1, keepdims=True)
    rows = [np.concatenate([points + way * o, np.full((len(points), 1), z + h)], 1) for o, h in ((0, -high / 2), (out, -high / 2), (out, high / 2), (0, high / 2))]
    return crisp(kit.skin(rows, material), 50)


def round_corners(half, r, n):
    """The outline of four drums side by side: a square with round corners."""
    out = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        out += [(sx * half + r * math.cos(a), sy * half + r * math.sin(a)) for a in (k + np.linspace(0, 1, n)) * math.pi / 2]
    return out


def sack(level, long, wide, high, seed=0, color=SACK, stamped=True):
    """A full sack lying down: fat in the middle, flat below, its two sewn ends drawn out to corners."""
    rng = np.random.default_rng(seed)
    n, m = (8, 11) if level == 0 else (5, 8) if level == 1 else (4, 6)
    a = np.arange(m) / m * math.tau
    rows = []
    for t in np.linspace(-1, 1, n):
        fat = (1 - abs(t) ** 3.2) ** 0.62
        lump = 1 + (rng.normal(0, 0.035, m) if level == 0 else 0)
        w = wide / 2 * (0.86 + 0.14 * fat) * (np.abs(np.cos(a)) ** 0.75) * np.sign(np.cos(a))
        z = high / 2 * max(fat, 0.05) * np.where(np.sin(a) < 0, 0.75, 1.0) * np.abs(np.sin(a)) ** 0.7 * np.sign(np.sin(a)) * lump
        x = t * long / 2 * (1 + 0.03 * np.abs(np.cos(a)) * (abs(t) > 0.9))
        rows.append(np.stack([np.full(m, 0.0) + x, w, z + high * 0.4 - (1 - fat) * high * 0.12], -1))
    part = crisp(kit.skin(rows, look("cloth", color), caps=True), 70)
    if stamped and level < 2:
        tinted(part, look("cloth", STAMP), lambda c: abs(c.x) < long * 0.13 and c.z > high * 0.72 and abs(c.y) < wide * 0.34)
    return part


def crate(level, size, wood, seed=0, slats=4, brace=True, lid=True, name=None):
    """A timber case with its foot on z = 0: boards along its sides behind a frame of battens with a brace across, strapped corners."""
    x, y, z = size
    rng = np.random.default_rng(seed)
    along, side = look("plank", wood), look("beam", wood)
    long, cross, up = look("plank", BATTEN), look("beam", BATTEN), look("post", BATTEN)
    t, w = 0.011, 0.05
    core = z - 2 * t if lid else z - 0.065
    parts = [board((0, 0, t + (core - t) / 2), (x - 4 * t, y - 4 * t, core - t), look("matt", SHADOW))]
    if level == 2:
        parts = [board((0, 0, z / 2), (x - 2 * t, y - 2 * t, z - t), along)]
    else:
        # The boards fill the frame and no more: a face that is mostly hidden would be left out of the model.
        low, high = w + t / 2 - 0.003, z - w - t / 2 + 0.003
        step = (high - low) / slats
        for k in range(slats):
            h = low + (k + 0.5) * step
            for s in (-1, 1):
                parts.append(board((0, s * (y / 2 - 1.5 * t + rng.normal(0, 0.0008)), h), (x - 2 * w + 0.004, t, step - 0.003), along))
                parts.append(board((s * (x / 2 - 1.5 * t + rng.normal(0, 0.0008)), 0, h), (t, y - 2 * w - 2 * t + 0.004, step - 0.003), side))
    if lid:
        count = 5 if level < 2 else 1
        for k in range(count):
            h = z - t / 2 + (rng.random() * 0.002 if level == 0 else 0)
            parts.append(board((0, (k - (count - 1) / 2) * (y / count), h), (x, y / count - 0.003, t), along, (0, 0, rng.normal(0, 0.25) if level == 0 else 0)))
    for s in (-1, 1):
        for q in (-1, 1):
            parts.append(board((q * (x / 2 - w / 2), s * (y / 2 - t / 2), z / 2), (w, t, z - t), up))
            parts.append(board((s * (x / 2 - t / 2), q * (y / 2 - w / 2 - t), z / 2), (t, w, z - t), up))
            if level < 2:
                parts.append(board((0, s * (y / 2 - t / 2), z / 2 + q * (z / 2 - w / 2 - t / 2)), (x - 2 * w, t, w), long))
                parts.append(board((s * (x / 2 - t / 2), 0, z / 2 + q * (z / 2 - w / 2 - t / 2)), (t, y - 2 * w - 2 * t, w), cross))
        if brace and level < 2:
            parts.append(timber((-x / 2 + w, s * (y / 2 - t / 2), w + 0.004), (x / 2 - w, s * (y / 2 - t / 2), z - w - 0.004), 0.009, w * 0.92, long, soft=0, rough=0, rows=2))
            parts.append(timber((s * (x / 2 - t / 2), -y / 2 + w + t, w + 0.004), (s * (x / 2 - t / 2), y / 2 - w - t, z - w - 0.004), 0.009, w * 0.92, cross, soft=0, rough=0, rows=2))
    if level == 0:
        spots = [(q * (x / 2 - w / 2) + d, v) for q in (-1, 1) for v in (w / 2, z - w / 2 - t) for d in (-0.013, 0.013)]
        for s in (-1, 1):
            parts += nails([(u, s * y / 2, v) for u, v in spots], (0, s, 0))
    if name and level < 2:
        # The name is stencilled across the boards, half on the brace.
        text = words(name, min(z * 0.2, x * 1.05 / len(name)), look("matt", INK), deep=0.0016)
        kit.place([text], (0, -y / 2 - 0.0002 if brace else -y / 2 + t * 0.98, z * 0.44))
        parts += whole(text)
    return parts


def swept(spot, out, wide, material):
    """A puddle on the ground, `out` over it: `spot` is its middle and its reach along x and y, `wide` how ragged its rim is."""
    rng = np.random.default_rng(4)
    n = sides(18, 7)
    x, y, rx, ry = spot
    rim = [(x + rx * k * math.cos(t), y + ry * k * math.sin(t), out) for t, k in zip(np.arange(n) / n * math.tau, 1 + wide * (rng.random(n) - 0.5))]
    return kit.solid(rim, [tuple(range(n))], material)


# ---------- Drums ----------

SPOTS = ((-0.2, -0.2), (0.2, -0.2), (0.2, 0.2), (-0.2, 0.2))


def drums_strapped(level):
    """Four drums on a pallet, banded together for the crane, a name rubbed half off one."""
    parts = pallet(level, 3, top=level == 0)
    for k, ((x, y), color) in enumerate(zip(SPOTS, (BLUE, BRICK, GREEN, OCHRE))):
        parts += kit.place(drum(color, level, seed=k, finish=("gloss", "rusty")[k % 2]), (x, y, 0.1), (0, 0, k * 77))
    if level < 2:
        outline = round_corners(0.2, WIDE + 0.0015, sides(9, 4))
        parts += [strap(outline, z, look("metal", 0x83868A), out=0.0028) for z in (0.31, 0.45)]
    return parts


def drums_lying(level):
    """Two drums standing, one of them stove in and leaking, and a third on its side between chocks before them."""
    oil = look("glass", 0x2B2320)
    parts = kit.place(drum(BRICK, level, dent=0.042, seed=5), (-0.21, 0.205, 0.0), (0, 0, -112))
    parts += kit.place(drum(BLUE, level, seed=6, lid=0xCFC8B8, tint=0xCFC8B8, finish="gloss"), (0.2, 0.215, 0.0), (0, 0, 40))
    lying = kit.place(drum(OCHRE, level, dent=0.02, seed=7), (0, 0, -HIGH / 2))
    parts += kit.place(lying, (0.02, -0.215, WIDE + 0.001), (0, 90, 4))
    wedge = look("beam", OLD_PALLET)
    for x, side in ((-0.12, -1), (0.16, -1), (-0.1, 1), (0.17, 1)):
        y = -0.215 + side * 0.125
        ends = [[(x + dx, y - side * 0.035, 0.0), (x + dx, y + side * 0.06, 0.0), (x + dx, y + side * 0.06, 0.062)] for dx in (-0.03, 0.03)]
        parts.append(kit.loft(ends, wedge))
    parts.append(swept((-0.27, 0.04, 0.15, 0.1), 0.0035, 0.5, oil))
    if level < 2:
        parts.append(swept((-0.4, -0.06, 0.05, 0.07), 0.0032, 0.6, oil))
        # The leak runs down from a split seam.
        parts.append(kit.skin([[(-0.258 + d, 0.028 - 0.0012, z) for d in (-0.006 - z * 0.03, 0.0, 0.007 + z * 0.02)] for z in (0.004, 0.06, 0.13)], oil, closed=False))
    return parts


def drums_netted(level):
    """Four drums and a jerrican's worth of odds on an old pallet, all under a cargo net made fast to its corners."""
    parts = pallet(level, 9, OLD_PALLET, missing=(2,), top=level == 0)
    for k, ((x, y), color) in enumerate(zip(SPOTS, (GREEN, OCHRE, BLUE, BRICK))):
        parts += kit.place(drum(color, level, seed=k + 20, dent=0.018 if k == 1 else 0, finish="gloss" if k == 0 else "rusty"), (x * 0.985, y * 0.985, 0.1), (0, 0, 200 + k * 61))
    if level == 2:
        return parts
    cord, eye = look("cloth", 0x3F5A4C), look("rusty", STEEL)
    top, half, r = 0.1 + HIGH + 0.008, 0.197, WIDE + 0.007
    lines = 5 if level == 0 else 4
    rng = np.random.default_rng(16)
    slack = rng.normal(0, 0.006, (lines, 2))

    def over(u, v):
        """Where the net lies for a point of it spread flat: over the lids, then down the sides."""
        reach = half + r
        x, y = np.clip(u, -reach, reach), np.clip(v, -reach, reach)
        down = max(abs(u) - reach, 0) + max(abs(v) - reach, 0)
        cx, cy = np.clip(x, -half, half), np.clip(y, -half, half)
        off = math.hypot(x - cx, y - cy)
        if off > r:
            x, y = cx + (x - cx) * r / off, cy + (y - cy) * r / off
        # It sags between the four, most of all in the middle.
        hollow = 0.034 * math.exp(-((x / 0.09) ** 2 + (y / 0.09) ** 2)) + 0.012 * (math.exp(-((x / 0.05) ** 2)) + math.exp(-((y / 0.05) ** 2)))
        flare = 1 + 0.04 * min(down, 0.3)
        return x * flare, y * flare, top - hollow - down

    reach = half + r
    drop = 0.32
    for k in range(lines):
        t = (k / (lines - 1) * 2 - 1) * reach * 0.9
        flat = 11 if level == 0 else 5
        path = np.concatenate([np.linspace(-reach - drop, -reach, 4), np.linspace(-reach, reach, flat)[1:-1], np.linspace(reach, reach + drop, 4)])
        sway = lambda u, q: t + slack[k, q] * math.cos(u * 17 + k * 2 + q)
        parts.append(pipe([over(u, sway(u, 0)) for u in path], 0.0056, cord, 3))
        parts.append(pipe([over(sway(u, 1), u) for u in path], 0.0056, cord, 3))
    for z in (0.09, 0.19, 0.29) if level == 0 else (0.12, 0.26):
        parts.append(pipe([(x * 1.012, y * 1.012, top - z + 0.006 * math.sin(6 * math.atan2(y, x) + z * 40)) for x, y in round_corners(half, r, 5)], 0.0056, cord, 3, closed=True))
    for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        parts.append(pipe([(sx * 0.335, sy * 0.335, top - drop + 0.02), (sx * 0.375, sy * 0.37, 0.12), (sx * 0.385, sy * 0.375, 0.085)], 0.0065, cord, 5))
        if level == 0:
            parts.append(pipe([(sx * 0.4 + 0.017 * math.cos(a), sy * 0.375, 0.09 + 0.017 * math.sin(a)) for a in np.arange(8) / 8 * math.tau], 0.0045, eye, 5, closed=True))
    return parts


# ---------- Pallets ----------

def stacked(level, count, seed, wood=(PALLET, OLD_PALLET)):
    """Pallets one on the other, none quite over the one below."""
    rng = np.random.default_rng(seed)
    parts = []
    for k in range(count):
        parts += kit.place(pallet(level, seed + k, wood[k % 2], top=k == count - 1 and level == 0), (rng.normal(0, 0.012), rng.normal(0, 0.012), k * 0.1), (0, 0, rng.normal(0, 1.6)))
    return parts


def pallets_sacks(level):
    """Four pallets with a few sacks thrown on top, and a line over them."""
    parts = stacked(level, 4, 31)
    for k, (x, y, z, turn, dark) in enumerate(((-0.2, -0.17, 0.4, 6, 0), (0.18, -0.19, 0.4, -8, 1), (-0.17, 0.17, 0.4, -4, 1), (0.2, 0.15, 0.4, 11, 0), (-0.01, -0.02, 0.52, 63, 0))):
        parts += kit.place([sack(level, 0.38, 0.31, 0.155, seed=k + 3, color=SACK_DARK if dark else SACK)], (x, y, z), (0, 0, turn))
    if level < 2:
        yarn = look("cloth", 0x4C6F7E)
        parts.append(laid(curve([(-0.41, -0.06, 0.38), (-0.39, -0.05, 0.47), (-0.27, -0.04, 0.55), (-0.13, -0.03, 0.66), (0.02, -0.01, 0.695), (0.14, 0.0, 0.655), (0.28, 0.01, 0.555), (0.39, 0.02, 0.47), (0.405, 0.03, 0.37)], 5), 0.0085, yarn, bend=0.04))
    return parts


def pallets_leaning(level):
    """Three pallets, a fourth stood up against them and a broken one thrown on top."""
    parts = kit.place(stacked(level, 3, 47), (0.085, 0, 0), scale=(0.88, 1, 1))
    # It stands on its edge, its boards turned out and its top edge against the stack.
    lean = kit.place(pallet(level, 51, PALLET, long=0.74, wide=0.72, top=level == 0, grain=("beam", "post")), (0, 0.36, 0))
    parts += kit.place(lean, (-0.335, 0, 0.012), (83, 0, -90))
    parts += kit.place(pallet(level, 58, OLD_PALLET, long=0.6, wide=0.66, missing=(1, 4, 5), top=level == 0), (0.09, 0.02, 0.305), (0, 2.5, 13))
    if level < 2:
        wood = look("plank", OLD_PALLET)
        parts.append(timber((-0.16, 0.1, 0.424), (0.34, -0.2, 0.418), 0.09, 0.016, wood, seed=5, rows=4, soft=0.14, rough=0.06))
        parts.append(timber((0.05, 0.33, 0.41), (0.36, 0.17, 0.47), 0.085, 0.015, wood, seed=6, rows=3, soft=0.14, rough=0.08))
    return parts


def pallets_heap(level):
    """One pallet built up high with sacks laid crosswise course by course, and grain run out of a split one."""
    parts = pallet(level, 63, top=level == 0)
    rng = np.random.default_rng(8)
    k = 0
    for course in range(4):
        z = 0.105 + course * 0.137
        lay = ((-0.19, -0.255), (-0.19, 0.0), (-0.19, 0.255), (0.19, -0.255), (0.19, 0.0), (0.19, 0.255)) if course < 3 else ((-0.17, -0.12), (-0.14, 0.15), (0.17, -0.02))
        for x, y in lay:
            k += 1
            turn = 0 if course % 2 == 0 else 90
            px, py = (x, y) if turn == 0 else (y, x)
            parts += kit.place([sack(level, 0.405, 0.275, 0.176, seed=k, color=(SACK, SACK_DARK)[int(rng.random() < 0.4)], stamped=k % 2 == 0)], (px + rng.normal(0, 0.006), py + rng.normal(0, 0.006), z), (0, 0, turn + rng.normal(0, 3.5)))
    # Grain has run out of a split corner.
    grain = look("deck", 0xC8A05A)
    n = sides(16, 7)
    a = np.arange(n) / n * math.tau
    heap = [np.stack([0.36 + r * np.cos(a) * (1 + 0.12 * np.sin(3 * a)), -0.36 + r * np.sin(a), np.full(n, z)], -1) for r, z in ((0.088, 0.0), (0.066, 0.014), (0.034, 0.034), (0.002, 0.044))]
    parts.append(kit.skin(heap, grain))
    return parts


# ---------- Crates ----------

def crates_stacked(level):
    """A big case, a smaller one skewed on its lid and a third beside them."""
    parts = kit.place(crate(level, (0.6, 0.58, 0.46), DEAL, 1, name="HALYARD"), (-0.13, 0.13, 0), (0, 0, -3))
    parts += kit.place(crate(level, (0.44, 0.42, 0.34), PALE_DEAL, 2, slats=3, name="TERN"), (-0.15, 0.15, 0.4615), (0, 0, 7))
    parts += kit.place(crate(level, (0.38, 0.36, 0.31), DARK_DEAL, 3, slats=3, brace=False), (0.24, -0.24, 0), (0, 0, -13))
    return parts


def crates_long(level):
    """Two long cases one over the other on bearers, roped, and an open one before them with its lid off and packed in straw."""
    parts = []
    for x in (-0.28, 0.28):
        parts.append(board((x, 0.17, 0.02), (0.06, 0.5, 0.04), look("beam", BATTEN)))
    parts += kit.place(crate(level, (0.86, 0.34, 0.3), DARK_DEAL, 11, slats=3, brace=False, name="GANNET"), (0, 0.235, 0.04), (0, 0, 0.6))
    parts += kit.place(crate(level, (0.8, 0.3, 0.27), PALE_DEAL, 12, slats=3, brace=False, name="BRINE"), (0.015, 0.24, 0.3415), (0, 0, -2))
    if level < 2:
        steel = look("metal", 0x6F7276)
        for x in (-0.24, 0.02, 0.27):
            # Steel bands round both; the upper case lies a little askew, and they follow it.
            f, r = 0.0885 - 0.035 * x, 0.3915 - 0.035 * x
            loop = [(0.0632, 0.042), (0.0632, 0.3425), (f, 0.3445), (f, 0.6135), (r, 0.6135), (r, 0.3445), (0.4068, 0.3425), (0.4068, 0.042)]
            parts.append(crisp(kit.skin([[(x + d, y, z) for y, z in loop] for d in (0.0095, -0.0095)], steel, closed=False), 20))
            parts.append(board((x, f - 0.002, 0.56), (0.026, 0.004, 0.03), look("rusty", STEEL)))
    parts += kit.place(crate(level, (0.5, 0.33, 0.25), DEAL, 13, slats=3, brace=False, lid=False), (-0.14, -0.225, 0), (0, 0, 5))
    # Straw, and the brass of whatever is packed in it.
    straw = look("plank", 0xD2B25E)
    n, m = (13, 10) if level == 0 else (5, 4)
    rng = np.random.default_rng(4)
    bed = [[(-0.237 + 0.474 * i / (n - 1), -0.152 + 0.304 * j / (m - 1), 0.226 + 0.016 * math.sin(i * 1.7) * math.sin(j * 1.3) + rng.normal(0, 0.007)) for i in range(n)] for j in range(m)]
    packing = [crisp(kit.skin(bed, straw, closed=False), 20)]
    for _ in range(36 if level == 0 else 0):
        x, y, a, long = rng.uniform(-0.22, 0.22), rng.uniform(-0.14, 0.14), rng.random() * math.tau, rng.uniform(0.03, 0.065)
        d = np.array((math.cos(a), math.sin(a), 0.0))
        foot, tip = np.array((x, y, 0.226)), np.array((x, y, 0.236 + rng.random() * 0.024)) + d * long
        packing.append(kit.solid([foot, foot + (-d[1] * 0.004, d[0] * 0.004, 0.003), (foot + tip) / 2 + (0, 0, 0.012), tip], [(0, 1, 2), (1, 3, 2), (2, 1, 0), (2, 3, 1)], straw))
    parts += kit.place(packing, (-0.14, -0.225, 0), (0, 0, 5))
    if level < 2:
        brass = look("metal", 0xB08D4A)
        parts.append(lathe([(0.0, 0.0), (0.05, 0.0), (0.054, 0.01), (0.05, 0.02), (0.036, 0.026), (0.036, 0.09), (0.05, 0.096), (0.054, 0.106), (0.05, 0.116), (0.0, 0.118)], brass, 18, 30, at=(-0.24, -0.2, 0.236), turn=(78, 0, 50)))
        parts.append(lathe([(0.0, 0.0), (0.03, 0.0), (0.032, 0.006), (0.03, 0.012), (0.017, 0.016), (0.017, 0.05), (0.034, 0.066), (0.036, 0.074), (0.03, 0.076), (0.0, 0.07)], brass, 16, 30, at=(-0.03, -0.25, 0.232), turn=(35, 20, 0)))
        parts.append(timber((0.17, -0.40, 0.008), (0.4, -0.12, 0.02), 0.09, 0.013, look("plank", DEAL), seed=6, rows=3, soft=0.1, rough=0.04))
        parts.append(timber((0.24, -0.41, 0.02), (0.42, -0.2, 0.014), 0.085, 0.013, look("plank", DEAL), seed=7, rows=3, soft=0.1, rough=0.04))
        bar = look("rusty", STEEL)
        parts.append(pipe(curve([(0.2, -0.3, 0.032), (0.33, -0.27, 0.036), (0.385, -0.26, 0.04), (0.402, -0.262, 0.062)], sides(5, 2)), 0.0075, bar, 6))
    return parts


def crates_barred(level):
    """An open-slatted case with a pump's red castings showing through, two flat boxes on its lid and a keg beside it."""
    parts = []
    x0, y0, wide, deep, high = -0.1, 0.09, 0.62, 0.6, 0.56
    along, side, up = look("plank", PALE_DEAL), look("beam", PALE_DEAL), look("post", DEAL)
    parts.append(board((x0, y0, 0.03), (wide, deep, 0.05), side))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(board((x0 + sx * (wide / 2 - 0.025), y0 + sy * (deep / 2 - 0.025), high / 2 + 0.02), (0.05, 0.05, high - 0.05), up))
    for z in (0.12, 0.25, 0.38, 0.51) if level < 2 else (0.16, 0.45):
        for s in (-1, 1):
            parts.append(board((x0, y0 + s * (deep / 2 + 0.005), z), (wide, 0.012, 0.062 if level < 2 else 0.12), along))
            parts.append(board((x0 + s * (wide / 2 + 0.005), y0, z + 0.001), (0.012, deep, 0.062 if level < 2 else 0.12), side))
    for k in range(6 if level < 2 else 3):
        step = deep / (6 if level < 2 else 3)
        parts.append(board((x0, y0 - deep / 2 + step * (k + 0.5), high), (wide + 0.02, step * 0.72, 0.014), along))
    if level == 0:
        for s in (-1, 1):
            parts += nails([(x0 + q * (wide / 2 - 0.025) + d, y0 + s * (deep / 2 + 0.011), z + d) for q in (-1, 1) for z in (0.12, 0.25, 0.38, 0.51) for d in (-0.012, 0.012)], (0, s, 0))
    # The pump: a volute on its feet with a flanged pipe up and one out.
    cast_ = look("gloss", 0x9E3B2E)
    parts.append(lathe([(0.0, -0.09), (0.15, -0.09), (0.18, -0.05), (0.185, 0.0), (0.18, 0.05), (0.15, 0.09), (0.0, 0.09)], cast_, 20, 40, at=(x0, y0, 0.27), turn=(90, 0, 0)))
    parts.append(pipe([(x0 + 0.12, y0, 0.27), (x0 + 0.12, y0, 0.52)], 0.06, cast_, 14))
    if level < 2:
        parts.append(lathe([(0.0, 0.5), (0.09, 0.5), (0.09, 0.525), (0.0, 0.525)], cast_, 16, 30, at=(x0 + 0.12, y0, 0)))
        parts.append(pipe([(x0, y0 - 0.08, 0.27), (x0, y0 - 0.22, 0.27)], 0.07, look("metal", 0x9A9C9E), 14))
        parts.append(lathe([(0.0, 0.0), (0.1, 0.0), (0.1, 0.022), (0.0, 0.022)], cast_, 16, 30, at=(x0, y0 - 0.19, 0.27), turn=(90, 0, 0)))
        parts.append(board((x0, y0, 0.085), (0.34, 0.2, 0.06), cast_))
    parts += kit.place(crate(level, (0.42, 0.3, 0.13), DARK_DEAL, 21, slats=2, brace=False, name="SOLAN"), (x0 - 0.04, y0 + 0.02, high + 0.007), (0, 0, 8))
    parts += kit.place(crate(level, (0.32, 0.24, 0.12), DEAL, 22, slats=2, brace=False), (x0 - 0.02, y0 + 0.03, high + 0.1375), (0, 0, -14))
    # The keg.
    stave, hoop = look("post", 0x8A6240), look("rusty", STEEL)
    body = [(0.088, 0.0), (0.094, 0.004), (0.108, 0.07), (0.113, 0.135), (0.108, 0.2), (0.094, 0.266), (0.088, 0.27), (0.084, 0.27), (0.084, 0.256), (0.0, 0.256)]
    parts.append(lathe(body, stave, 18, 34, at=(0.31, -0.29, 0)))
    for z, r in ((0.02, 0.0985), (0.075, 0.1095), (0.195, 0.1095), (0.25, 0.0985)) if level < 2 else ():
        parts.append(lathe([(r - 0.003, z - 0.011), (r + 0.0015, z - 0.011), (r + 0.0015, z + 0.011), (r - 0.003, z + 0.011)], hoop, 18, 30, at=(0.31, -0.29, 0)))
    return parts


# ---------- Reels ----------

CABLE = 0x2F3038


def flange(level, radius, wood=0xB08A5C, hub=0.07, across="beam"):
    """One cheek of a cable reel lying flat round z = 0: planks one way over planks the other, sawn round, bolted near the hub.
    `across` is the finish of the lower ones."""
    parts = []
    for z, finish, crosswise in ((0.0145, "plank", False), (-0.0145, across, True)):
        count = 6 if level < 2 else 1
        for k in range(count):
            material = look(finish, wood if k % 2 else kit.blend(wood, 0x7C5C3A, 0.22))
            lo, hi = -radius + 2 * radius * k / count + (0.0022 if level < 2 else 0), -radius + 2 * radius * (k + 1) / count - (0.0022 if level < 2 else 0)
            steps = np.linspace(lo, hi, (5 if level == 0 else 3) if count > 1 else 9)
            reach = [math.sqrt(max(radius**2 - v * v, 0)) for v in steps]
            rim = [(r, v) for r, v in zip(reach, steps)] + [(-r, v) for r, v in zip(reach[::-1], steps[::-1])]
            rim = [p for i, p in enumerate(rim) if i == 0 or math.dist(p, rim[i - 1]) > 1e-5]
            if math.dist(rim[0], rim[-1]) < 1e-5:
                rim = rim[:-1]
            if crosswise:
                rim = [(-v, u) for u, v in rim]
            parts.append(crisp(kit.loft([[(x, y, z + h) for x, y in rim] for h in (-0.0135, 0.0135)], material), 30))
    if level < 2:
        parts.append(lathe([(hub * 1.35, 0.027), (hub * 1.35, 0.032), (hub * 0.62, 0.032), (hub * 0.62, -0.03)], look("rusty", STEEL), 18, 30))
        parts += bolts([(hub * 1.95 * math.cos(a), hub * 1.95 * math.sin(a), 0.027) for a in np.arange(6) / 6 * math.tau + 0.2], 0.0115, 0.012, look("rusty", STEEL), washer=0.02)
    return parts


def wound(level, radius, low, high, thick, material, seed=0):
    """Cable wound on a reel: each turn stands out from the next."""
    count = max(int((high - low) / (2 * thick)), 2)
    rng = np.random.default_rng(seed)
    profile = [(radius - thick * 2, low)]
    for k in range(count):
        z = low + (k + 0.5) * (high - low) / count
        r = radius + rng.normal(0, thick * 0.12)
        profile += [(r - thick * 0.9, z - thick * 0.98), (r - thick * 0.15, z - thick * 0.55), (r, z), (r - thick * 0.15, z + thick * 0.55)] if level == 0 else [(r - thick * 0.7, z - thick * 0.98), (r, z)]
    profile += [(radius - thick * 0.9, high), (radius - thick * 2, high)]
    return lathe(profile if level < 2 else [(radius, low), (radius, high)], material, 26, 70)


def reel_flat(level):
    """A reel lying on its cheek, black cable on it, the loose end lashed down over the top cheek."""
    cable = look("rubber", CABLE)
    parts = kit.place(flange(level, 0.42), (0, 0, 0.0285)) + kit.place(flange(level, 0.42), (0, 0, 0.5065))
    parts.append(wound(level, 0.315, 0.058, 0.478, 0.0205, cable, 3))
    if level < 2:
        n = sides(16, 6)
        end = [(0.318 * math.cos(t), 0.318 * math.sin(t), 0.43 + 0.012 * t) for t in np.linspace(-0.9, 0.3, n)]
        parts.append(pipe([*end, *curve([end[-1], (0.36, 0.17, 0.455), (0.4, 0.215, 0.5), (0.385, 0.235, 0.548), (0.3, 0.2, 0.555), (0.17, 0.12, 0.555), (0.07, 0.16, 0.555)], sides(5, 2))[1:]], 0.0185, cable, 10))
        parts.append(lathe([(0.0, 0.0), (0.0205, 0.0), (0.0205, 0.045), (0.0, 0.047)], look("matt", 0xB5452F), 10, 30, at=(0.095, 0.145, 0.555), turn=(0, 90, 160)))
        # A staple holds it, and bolts run from cheek to cheek.
        parts.append(pipe([(0.225, 0.19, 0.535), (0.215, 0.175, 0.578), (0.25, 0.145, 0.578), (0.262, 0.13, 0.535)], 0.004, look("rusty", STEEL), 5))
    return parts


def reel_standing(level):
    """A smaller reel stood on its rims and chocked, half its blue cable gone, so that the drum's staves show."""
    cable = look("rubber", 0x2F4C66)
    r, gap = 0.278, 0.2
    parts = kit.place(flange(level, r, 0xA37D52, 0.055, "post"), (0, 0, gap)) + kit.place(flange(level, r, 0xA37D52, 0.055, "post"), (0, 0, -gap), (180, 0, 0))
    stave = look("post", 0x9A7550)
    n = 16 if level == 0 else sides(18, 7)
    a = np.arange(n) / n * math.tau
    parts.append(crisp(kit.skin([np.stack([0.125 * np.cos(a), 0.125 * np.sin(a), np.full(n, z)], -1) for z in (-gap + 0.025, gap - 0.025)], stave), 15))
    parts.append(wound(level, 0.172, -gap + 0.03, 0.035, 0.0155, cable, 6))
    parts.append(wound(level, 0.205, -gap + 0.03, -0.055, 0.0155, cable, 7))
    kit.place(parts, (0, 0, r), (90, 0, 24))
    if level < 2:
        parts.append(pipe(curve([(0.21, -0.06, 0.2), (0.24, -0.05, 0.11), (0.29, -0.08, 0.025), (0.36, -0.17, 0.0165), (0.33, -0.3, 0.0165), (0.2, -0.36, 0.0165)], sides(5, 2)), 0.0155, cable, 9))
    wedge = look("beam", OLD_PALLET)
    c, s = math.cos(math.radians(24)), math.sin(math.radians(24))
    for off in (-0.2, 0.2):
        for way in (-1, 1):
            tri = [(way * 0.075, 0.0), (way * 0.185, 0.0), (way * 0.185, 0.07)]
            parts.append(kit.loft([[(x * c - (off + d) * s * -1 * -1, x * s + (off + d) * c, z) for x, z in tri] for d in (-0.032, 0.032)], wedge))
    return parts


MADE = dict([
    made("dock-drums-strapped", drums_strapped),
    made("dock-drums-lying", drums_lying),
    made("dock-drums-netted", drums_netted),
    made("dock-pallets-sacks", pallets_sacks),
    made("dock-pallets-leaning", pallets_leaning),
    made("dock-pallets-heap", pallets_heap),
    made("dock-crates-stacked", crates_stacked),
    made("dock-crates-long", crates_long),
    made("dock-crates-barred", crates_barred),
    made("dock-reel-flat", reel_flat),
    made("dock-reel-standing", reel_standing),
])

if __name__ == "__main__":
    main(MADE)
