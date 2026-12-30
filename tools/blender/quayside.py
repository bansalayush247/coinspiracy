"""Bakes what stands along the quays, moles and jetties of the Reef Docks for the 3D street view, and what floats beside them.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/quayside.py -- [names]

Where each stands is in apps/client/src/drive/quayside.ts. What hangs on a wall or lines an edge has the edge on y = 0, with
the water in front of it (-y). The loose cargo of the yards is in `quaysideCargo.py`.
"""
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import kit
import dockyard
from dockyard import bake, curve, look, main, on, sides, turned

IRON, ROPE, PALE_ROPE, OLD_ROPE = 0x3E4047, 0xB8A078, 0xCDB98E, 0x9C8A68
WHITE, PILE, WEED, TARRED, SHELLS = 0xE9E4D8, 0x6A4731, 0x444F37, 0x33281F, 0x9A9A88
RAIL, NEW_RAIL = 0x8A5F40, 0xB08A62
# How many triangles a level may have before it is thinned: the shapes here are built to the count they need.
PLENTY = (24000, 8000, 2000)
# How far below a deck the sea lies, and how far things in it go on below that.
SEA, DEEP = -0.29, -0.45
# How high a jetty's rail stands, as its drawing has it: 4 of the 39.2 art pixels of a tile.
RAIL_HIGH = 0.102


# ---------- Shapes ----------

def crisp(part, degrees=40):
    """Has edges that turn by more than this stay sharp, and all others look round."""
    part.data.shade_smooth()
    part.data.set_sharp_from_angle(angle=math.radians(degrees))
    return part


def beside(way):
    """Two directions square to one, the second as upright as can be."""
    way = np.asarray(way, float) / np.linalg.norm(way)
    side = np.cross(way, (0.0, 0.0, 1.0) if abs(way[2]) < 0.95 else (0.0, 1.0, 0.0))
    side /= np.linalg.norm(side)
    return side, np.cross(side, way)


def circle(at, radius, n, way=(0, 0, 1), start=0.0, sweep=math.tau):
    """Points round a middle, square to `way`; the last lies on the first only in a whole turn that `pipe` closes."""
    side, up = beside(way)
    step = sweep / (n if abs(sweep - math.tau) < 1e-6 else n - 1)
    a = start + np.arange(n) * step
    return np.asarray(at, float) + radius * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up)


def pipe(path, radius, material, around=8, closed=False):
    """A round bar along a path; `radius` is one for all of it or one for every point."""
    path = np.asarray(path, float)
    radii = np.broadcast_to(np.asarray(radius, float), len(path))
    if closed:
        path, radii = np.concatenate([path, path[:1]]), np.concatenate([radii, radii[:1]])
    n = sides(around, 3 if around < 6 else 4)
    ahead = np.gradient(path, axis=0)
    if closed:
        ahead[0] = ahead[-1] = path[1] - path[-2]
    ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
    side, _ = beside(ahead[0])
    a = np.arange(n) / n * math.tau
    rows = []
    for p, w, r in zip(path, ahead, radii):
        side = side - w * (side @ w)
        side /= max(np.linalg.norm(side), 1e-9)
        rows.append(p + r * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * np.cross(w, side)))
    return crisp(kit.skin(np.stack(rows), material, caps=not closed), 80)


def lathe(profile, material, around=24, degrees=40, at=(0, 0, 0), turn=(0, 0, 0)):
    """A shape turned on a lathe whose sharp corners stay sharp."""
    part = crisp(turned(profile, material, around), max(degrees, 400 / sides(around, 6)))
    kit.place([part], at, turn)
    return part


def laid(path, radius, material, lay=9.6, bend=0.0):
    """A rope of three strands along a path. Up close its corners run along the strands, so that each stands out; further off it is
    a plain cord with a point every `bend` tiles."""
    if sides(10) != 10:
        return dockyard.rope(path, radius * 0.97, material, bend=bend)
    path = np.asarray(path, float)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    count = max(int(far[-1] / (radius * lay / 7)), 4)
    at = np.linspace(0, far[-1], count)
    line = np.stack([np.interp(at, far, path[:, k]) for k in range(3)], -1)
    ahead = np.gradient(line, axis=0)
    ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
    side, _ = beside(ahead[0])
    reach = radius * np.array((1.04, 0.68) * 3)
    rows = []
    for p, w, s in zip(line, ahead, at):
        side = side - w * (side @ w)
        side /= max(np.linalg.norm(side), 1e-9)
        a = np.arange(6) / 6 * math.tau - s / (radius * lay) * math.tau
        rows.append(p + (reach * np.cos(a))[:, None] * side + (reach * np.sin(a))[:, None] * np.cross(w, side))
    return kit.skin(np.stack(rows), material, caps=True)


def timber(a, b, wide, high, material, seed=0, rows=4, soft=0.12, up=(0, 0, 1), rough=0.03):
    """A sawn baulk from one end to the other: up close its edges are worn round and it is nowhere quite straight."""
    fine = sides(10) == 10
    a, b, up = (np.asarray(v, float) for v in (a, b, up))
    way = (b - a) / np.linalg.norm(b - a)
    side = np.cross(up, way)
    side /= np.linalg.norm(side)
    up = np.cross(way, side)
    k = soft * min(wide, high)
    w, h = wide / 2, high / 2
    plan = [(-w + k, -h), (w - k, -h), (w, -h + k), (w, h - k), (w - k, h), (-w + k, h), (-w, h - k), (-w, -h + k)] if fine and soft > 0 else [(-w, -h), (w, -h), (w, h), (-w, h)]
    rng = np.random.default_rng(abs(seed))
    n = rows if fine else 2
    rings = []
    for i, t in enumerate(np.linspace(0, 1, n)):
        off = rng.normal(0, rough * min(wide, high), (len(plan), 2)) if fine and rough > 0 else np.zeros((len(plan), 2))
        ring = [a + (b - a) * t + side * (x + dx) + up * (z + dz) for (x, z), (dx, dz) in zip(plan, off)]
        if fine and i in (0, n - 1):
            ring = [p + way * rng.normal(0, rough * 0.5 * min(wide, high)) for p in ring]
        rings.append(ring)
    return crisp(kit.loft(rings, material), 28)


def bolts(spots, radius, high, material, way=(0, 0, 1), washer=0.0):
    """Hexagonal heads standing on `spots`, seen only from up close; none further off."""
    if sides(10) != 10:
        return []
    side, up = beside(way)
    way = np.asarray(way, float) / np.linalg.norm(way)
    verts, faces = [], []

    def stud(spot, r, low, tall, n, turn):
        first = len(verts)
        for z in (low, tall):
            verts.extend(np.asarray(spot, float) + way * z + r * (math.cos(turn + i / n * math.tau) * side + math.sin(turn + i / n * math.tau) * up) for i in range(n))
        faces.extend((first + i, first + (i + 1) % n, first + n + (i + 1) % n, first + n + i) for i in range(n))
        faces.append(tuple(range(first + n, first + 2 * n)))

    for i, spot in enumerate(spots):
        if washer:
            stud(spot, washer, 0.0, high * 0.3, 9, 0)
        stud(spot, radius, 0.0, high, 6, i * 0.9)
    return [kit.solid(verts, faces, material)]


def chain(path, material, long=0.03, thick=0.0045):
    """A chain along a path: links set crosswise to each other, or one thin bar from further off."""
    path = np.asarray(path, float)
    if sides(10) != 10:
        return [pipe(path, thick * 1.5, material, 4)]
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    pitch = long - 2.2 * thick
    parts = []
    for i in range(max(int(far[-1] / pitch), 1)):
        mid = [np.interp((i + 0.5) * pitch, far, path[:, k]) for k in range(3)]
        ahead = np.array([np.interp((i + 0.9) * pitch, far, path[:, k]) for k in range(3)]) - mid
        ahead = ahead / max(np.linalg.norm(ahead), 1e-9)
        side = beside(ahead)[i % 2]
        half, wide = long / 2 - 1.9 * thick, 1.75 * thick
        loop = [mid + ahead * (s * half + wide * math.sin(a) * abs(s)) + side * wide * math.cos(a) for s, a in ((1, 0.35), (1, math.pi / 2), (1, math.pi - 0.35), (-1, math.pi + 0.35 - math.tau), (-1, -math.pi / 2), (-1, -0.35))]
        parts.append(pipe(loop, thick, material, 4, closed=True))
    return parts


def tinted(part, material, picks):
    """Paints the faces whose middle `picks` takes in another material."""
    part.data.materials.append(material)
    last = len(part.data.materials) - 1
    for face in part.data.polygons:
        if picks(face.center):
            face.material_index = last
    return part


def tyre(radius, wide, material, lugs=0, bore=0.6, at=(0, 0, 0), turn=(0, 0, 0), wet=None, around=34):
    """An old tyre lying flat about z: rounded walls and a bead round its hole, worn smooth or with `lugs` blocks left along its
    shoulders. Once it is in its place, what lies lower than `wet` is green."""
    h = wide / 2
    inner = radius * bore
    plan_ = [(inner, -h * 0.72), (inner + radius * 0.05, -h * 0.84), (radius * 0.8, -h), (radius * 0.94, -h * 0.84), (radius, -h * 0.58), (radius * 1.01, 0.0), (radius, h * 0.58), (radius * 0.94, h * 0.84), (radius * 0.8, h), (inner + radius * 0.05, h * 0.84), (inner, h * 0.72), (radius * 0.86, 0.0)]
    fine = sides(10) == 10
    if not fine:
        plan_ = [plan_[i] for i in ((0, 2, 4, 6, 8, 10, 11) if sides(10) > 5 else (0, 3, 7, 10, 11))]
    n = (lugs * 3 if lugs else around) if fine else sides(26, 8)
    a = np.arange(n) / n * math.tau
    groove = np.where(np.arange(n) % 3 == 0, 0.055 * radius, 0.0) if fine and lugs else 0.0
    rows = [np.stack([(r - groove * (k in (3, 4, 6, 7))) * np.cos(a), (r - groove * (k in (3, 4, 6, 7))) * np.sin(a), np.full(n, z)], -1) for k, (r, z) in enumerate(plan_)]
    part = crisp(kit.skin([*rows, rows[0]], material), 32 if lugs else 55)
    kit.place([part], at, turn)
    if wet is not None:
        part.data.transform(part.matrix_world)
        part.matrix_world.identity()
        rng = np.random.default_rng(lugs + 1)
        tinted(part, look("cloth", WEED), lambda c: c.z < wet + rng.normal(0, 0.008))
    return part


def weed(outline, z=SEA, high=0.07, seed=0, deep=0.14, proud=0.004):
    """Growth round a thing at the waterline, ragged at its top; `outline(a, out)` gives the point on the thing that far round, `out` beyond it."""
    rng = np.random.default_rng(seed)
    n = sides(18, 6)
    a = np.arange(n) / n * math.tau
    tops = z + high * (0.35 + 0.65 * rng.random(n))
    rows = [np.array([[*outline(t, out), z0 if low else top] for t, top in zip(a, tops)]) for out, z0, low in ((proud, z - deep, True), (proud * 1.6, z, True), (proud, 0.0, False), (-0.003, 0.0, False))]
    return kit.skin(rows, look("cloth", WEED))


def round_of(radius, x=0.0, y=0.0):
    """The outline of something round, for `weed`."""
    return lambda a, out: (x + (radius + out) * math.cos(a), y + (radius + out) * math.sin(a))


# ---------- Bollards ----------

def plan(n, rx, ry, power=2.0, x=0.0, notch=0.0):
    """A rounded outline, squarer for a higher `power`, pressed in on the side ahead by `notch`."""
    a = np.arange(n) / n * math.tau
    c, s = np.cos(a), np.sin(a)
    far = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power) * (1 - notch * np.maximum(c, 0) ** 3)
    return np.stack([x + rx * far * c, ry * far * s], -1)


def cast(rows, material, around=32, degrees=48):
    """Cast iron from (height, plan) rows, closed at its top."""
    n = sides(around, 7)
    rings = [np.concatenate([plan(n, *shape), np.full((n, 1), z)], -1) for z, *shape in rows]
    return crisp(kit.skin(rings, material, caps=True), max(degrees, 400 / n))


def turns(radius, low, count, thick, material, tail=None):
    """Turns of rope laid one on the other round a neck, the last end let fall along `tail`."""
    n = 36
    path = [(radius * math.cos(t), radius * math.sin(t), low + thick * 1.9 * t / math.tau) for t in (i / n * math.tau for i in range(int(n * count) + 1))]
    if tail:
        path += list(curve([path[-1], *tail])[1:])
    return laid(path, thick, material, bend=0.034)


def bollard_tee(level, tied):
    """A tee-headed bollard on a bolted flange."""
    iron = look("iron", IRON)
    parts = [turned([(0.151, 0.0), (0.152, 0.016), (0.146, 0.025), (0.112, 0.03), (0.094, 0.046), (0.085, 0.085), (0.082, 0.15), (0.087, 0.188), (0.124, 0.203), (0.138, 0.214), (0.143, 0.23), (0.14, 0.247), (0.124, 0.265), (0.09, 0.278), (0.045, 0.285), (0.004, 0.286)], iron, 32)]
    parts += bolts([(0.128 * math.cos(a), 0.128 * math.sin(a), 0.026) for a in (k * math.tau / 6 + 0.3 for k in range(6))], 0.0115, 0.014, iron)
    if tied:
        parts.append(turns(0.0955, 0.06, 3, 0.0125, look("cloth", ROPE)))
    return parts


def bollard_hook(level, tied):
    """A kidney bollard: a squat neck under a lobed head that leans inshore, on a square foot."""
    iron = look("iron", IRON)
    rows = [(0.0, 0.142, 0.15, 5), (0.02, 0.142, 0.15, 5), (0.028, 0.134, 0.142, 5), (0.031, 0.108, 0.115, 3), (0.05, 0.088, 0.094, 2.2), (0.09, 0.073, 0.08, 2), (0.15, 0.07, 0.08, 2, 0.004), (0.184, 0.078, 0.09, 2, -0.004), (0.2, 0.106, 0.122, 2.1, -0.02, 0.12), (0.216, 0.124, 0.142, 2.2, -0.027, 0.2), (0.238, 0.13, 0.15, 2.2, -0.03, 0.24), (0.258, 0.122, 0.143, 2.2, -0.03, 0.22), (0.275, 0.094, 0.112, 2.1, -0.028, 0.16), (0.284, 0.05, 0.06, 2, -0.026, 0.1), (0.286, 0.006, 0.006, 2, -0.026)]
    parts = [cast(rows, iron)]
    # Ribs from the neck down to the corners of the foot.
    if level < 2:
        for a in (0.82, 2.32, 3.96, 5.46):
            c, s = math.cos(a), math.sin(a)
            web = [(0.05, 0.026), (0.168, 0.026), (0.166, 0.034), (0.1, 0.058), (0.078, 0.105), (0.05, 0.11)]
            parts.append(kit.loft([[(r * c - s * off, r * s + c * off, z) for r, z in web] for off in (-0.008, 0.008)], iron))
    return parts + bolts([(0.112 * sx, 0.0, 0.028) for sx in (-1, 1)] + [(0.0, 0.12 * sy, 0.028) for sy in (-1, 1)], 0.0125, 0.015, iron)


def bollard_cannon(level, tied):
    """An old ship's gun set in the quay muzzle up, a ball wedged in its mouth, as harbours have used them ever since."""
    iron = look("iron", IRON)
    gun = [(0.128, 0.0), (0.126, 0.03), (0.112, 0.036), (0.108, 0.07), (0.113, 0.074), (0.115, 0.082), (0.112, 0.09), (0.105, 0.094), (0.096, 0.15), (0.101, 0.154), (0.103, 0.161), (0.1, 0.168), (0.093, 0.172), (0.09, 0.196), (0.097, 0.206), (0.111, 0.219), (0.115, 0.229), (0.112, 0.238), (0.1, 0.242), (0.078, 0.242), (0.072, 0.232), (0.07, 0.2)]
    parts = [lathe(gun, iron, 32), lathe([(0.071, 0.215), (0.0705, 0.235), (0.061, 0.26), (0.04, 0.279), (0.018, 0.286), (0.002, 0.2875)], iron, 20, 60)]
    if tied:
        # A hawser's spliced eye dropped over it, its other part running off along the edge.
        yarn = look("cloth", OLD_ROPE)
        n = sides(20, 8)
        loop = [((0.113 + 0.006 * math.cos(t)) * math.cos(t), 0.117 * math.sin(t), 0.112 + 0.022 * math.cos(t + 0.4)) for t in (0.35 + i / n * (math.tau - 0.7) for i in range(n + 1))]
        parts.append(laid([(0.21, 0.012, 0.05), (0.158, 0.012, 0.086), *loop, (0.158, -0.012, 0.086), (0.21, -0.01, 0.05)], 0.0155, yarn, bend=0.036))
        parts.append(laid(curve([(0.185, 0.0, 0.066), (0.225, 0.0, 0.034), (0.265, 0.02, 0.0165), (0.31, 0.07, 0.0155), (0.32, 0.13, 0.0155)]), 0.0165, yarn, bend=0.05))
        parts.append(turns(0.1115, 0.055, 1.6, 0.0125, yarn))
    return parts


def bollard_bitt(level, tied):
    """Double bitts: two raked posts with lips on one welded plate, laced in figures of eight when a ship lies on them."""
    iron = look("iron", IRON)
    apart, lean = 0.092, 5
    parts = [timber((-0.0, -0.172, 0.011), (0.0, 0.172, 0.011), 0.19, 0.022, iron, soft=0.25, rough=0)]
    for side in (-1, 1):
        post = [(0.064, 0.018), (0.058, 0.026), (0.0475, 0.034), (0.046, 0.06), (0.046, 0.235), (0.056, 0.244), (0.0615, 0.254), (0.0615, 0.268), (0.054, 0.279), (0.03, 0.285), (0.002, 0.286)]
        parts.append(lathe(post, iron, 22, at=(0, side * (apart - 0.008), 0), turn=(-side * lean, 0, 0)))
    if level < 2:
        parts.append(pipe([(0, -0.08, 0.125), (0, 0.08, 0.125)], 0.017, iron, 10))
    parts += bolts([(x, y, 0.022) for x in (-0.074, 0.074) for y in (-0.15, 0.0, 0.15)], 0.011, 0.014, iron)
    if tied:
        yarn, thick, reach = look("cloth", PALE_ROPE), 0.0118, 0.0585
        n = sides(12, 5)
        path = []
        for lap in range(3):
            z = 0.052 + lap * thick * 2.05
            for k, side in enumerate((-1, 1)):
                spread = [math.radians(-118 + 236 * i / n) for i in range(n + 1)]
                lift = (lap + k * 0.5) * thick * 2.05 - lap * thick * 2.05
                path += [(reach * math.sin(a) * (1 if k == 0 else -1) * -1, side * (apart + reach * math.cos(a) * 1.0), z + lift + thick * 0.5 * (i / n)) for i, a in enumerate(spread)]
        path += [(0.075, 0.03, 0.12), (0.1, 0.0, 0.05), (0.115, -0.05, 0.013), (0.13, -0.1, 0.012)]
        parts.append(laid(curve(path), thick, yarn, bend=0.03))
    return parts


def bollard_horn(level, tied):
    """A cruciform bollard: a round post with a bar through it to hold the turns down."""
    iron = look("iron", IRON)
    post = [(0.138, 0.0), (0.138, 0.018), (0.13, 0.026), (0.088, 0.03), (0.074, 0.044), (0.068, 0.075), (0.066, 0.18), (0.068, 0.232), (0.078, 0.24), (0.081, 0.25), (0.077, 0.262), (0.058, 0.277), (0.028, 0.285), (0.002, 0.286)]
    parts = [lathe(post, iron, 28)]
    bar = [(-0.186, 0.018), (-0.182, 0.029), (-0.166, 0.0325), (-0.152, 0.028), (-0.142, 0.0225), (-0.05, 0.026), (0.05, 0.026), (0.142, 0.0225), (0.152, 0.028), (0.166, 0.0325), (0.182, 0.029), (0.186, 0.018)]
    parts.append(pipe([(0, y, 0.165) for y, _ in bar], [r for _, r in bar], iron, 14))
    if level < 2:
        parts.append(lathe([(0.0, -0.075), (0.036, -0.075), (0.036, 0.075), (0.0, 0.075)], iron, 14, at=(0, 0, 0.165), turn=(90, 0, 0)))
    return parts + bolts([(0.112 * math.cos(a), 0.112 * math.sin(a), 0.027) for a in (k * math.tau / 5 + 0.62 for k in range(5))], 0.012, 0.014, iron)


# ---------- Pile heads ----------

def bark(radius, seed):
    """How far out a trunk's side lies that far round it: no tree is quite round."""
    a, b = np.random.default_rng(seed).random(2) * 6
    return lambda t: radius * (1 + 0.02 * np.cos(2 * t + a) + 0.014 * np.cos(5 * t + b))


def shaft(top, radius, seed, lean=(0.0, 0.0), slope=0.0, color=PILE, limed=None):
    """A tree trunk driven into the sea bed, its head standing through the jetty's edge, stained dark where the sea reaches. From
    `limed` up it is painted white, with an uneven edge."""
    rng = np.random.default_rng(seed)
    n = sides(20, 7)
    a = np.arange(n) / n * math.tau
    out = bark(radius, seed)(a)
    heights = [DEEP, SEA + 0.05, -0.12, 0.0, *((top * 0.5,) if n > 10 else ()), *(() if limed is None else (limed,)), top]
    rings = []
    for z in heights:
        r = out * (1.02 - 0.05 * max(z, 0) / top)
        up = np.full(n, float(z))
        if z == top:
            up = up + slope * r * np.cos(a)
        elif z == limed and n > 10:
            up = up + rng.normal(0, 0.011, n)
        rings.append(np.stack([lean[0] * up + r * np.cos(a), lean[1] * up + r * np.sin(a), up], -1))
    part = crisp(kit.skin(rings, look("post", color), caps=True), max(40, 400 / n))
    tinted(part, look("post", TARRED), lambda c: c.z < -0.1)
    if limed is not None:
        tinted(part, look("gloss", WHITE), lambda c: c.z > (limed + top) / 2 - 0.02)
    return part


def standing(radius, seed):
    """What grows on a pile at the waterline."""
    return [weed(round_of(radius * 1.02), seed=seed, high=0.09)]


def splits(top, radius, trunk, spots, seed, lean=(0.0, 0.0)):
    """Dark checks where the trunk has opened as it dried, each a thin wedge from the head down; `trunk` is the seed of its bark."""
    if sides(10) != 10:
        return []
    rng, dark, out = np.random.default_rng(seed), look("matt", 0x2A2019), bark(radius, trunk)
    parts = []
    for a, long, wide in spots:
        rows = []
        for t in np.linspace(0, 1, 6):
            z, w = top - long * t, wide * (1 - t) + 0.0006
            sway = a + rng.normal(0, 0.03)
            r = out(sway) * (1.02 - 0.05 * z / 0.42)
            rows.append([(lean[0] * z + r * k * math.cos(sway + s * w / radius), lean[1] * z + r * k * math.sin(sway + s * w / radius), z) for s, k in ((-1, 0.997), (0, 1.008), (1, 0.997))])
        parts.append(kit.skin(rows, dark, closed=False))
    return parts


def pile_cap(level):
    """A pile under a white cap of moulded plastic, nailed round its skirt."""
    white = look("matt", WHITE)
    parts = [shaft(0.41, 0.082, 3), *standing(0.082, 3)]
    parts.append(lathe([(0.0885, 0.375), (0.0925, 0.378), (0.0925, 0.41), (0.089, 0.416), (0.06, 0.436), (0.03, 0.449), (0.012, 0.453), (0.002, 0.4535)], white, 26, 35))
    parts += splits(0.372, 0.082, 3, ((0.7, 0.17, 0.004), (2.9, 0.24, 0.0045), (4.6, 0.12, 0.0035)), 4)
    for k in range(5):
        a = k * math.tau / 5 + 0.5
        parts += bolts([(0.0925 * math.cos(a), 0.0925 * math.sin(a), 0.39)], 0.0052, 0.004, look("metal", 0x9A9C9E), (math.cos(a), math.sin(a), 0))
    return parts


def pile_band(level):
    """A pile that has split and is held together by an iron band drawn tight with a bolt, its head cut to a blunt point and limed white."""
    iron = look("rusty", 0x4A4A4E)
    parts = [shaft(0.402, 0.083, 11, limed=0.3), *standing(0.083, 11)]
    parts.append(lathe([(0.0795, 0.4), (0.064, 0.436)], look("gloss", WHITE), 20, 30))
    parts.append(lathe([(0.064, 0.436), (0.05, 0.4405), (0.0, 0.442)], look("deck", 0xA08C74), 20, 30))
    parts += splits(0.402, 0.083, 11, ((-1.35, 0.4, 0.0072), (1.4, 0.2, 0.004), (3.3, 0.15, 0.004)), 12)
    parts.append(lathe([(0.08, 0.222), (0.0895, 0.222), (0.0895, 0.262), (0.08, 0.262)], iron, 24, 40))
    # The band's two ears and the bolt that draws them together, across the worst of the splits.
    c, s = math.cos(-1.35), math.sin(-1.35)
    for off in (-0.013, 0.013):
        x, y = c * 0.0885 - s * off, s * 0.0885 + c * off
        parts.append(timber((x, y, 0.242), (x + c * 0.03, y + s * 0.03, 0.242), 0.007, 0.038, iron, soft=0, rough=0))
    if level < 2:
        x, y = c * 0.106, s * 0.106
        parts.append(pipe([(x + s * 0.03, y - c * 0.03, 0.242), (x - s * 0.03, y + c * 0.03, 0.242)], 0.0045, iron, 6))
        parts += bolts([(x + s * 0.017, y - c * 0.017, 0.242)], 0.009, 0.008, iron, (s, -c, 0)) + bolts([(x - s * 0.017, y + c * 0.017, 0.242)], 0.009, 0.008, iron, (-s, c, 0))
    parts += bolts([(0.0895 * math.cos(a), 0.0895 * math.sin(a), 0.242) for a in (1.0,)], 0.006, 0.005, iron, (math.cos(1.0), math.sin(1.0), 0))
    return parts


def pile_raked(level):
    """A thinner pile that has been shoved out of true by some boat, grey and gnawed, its head sawn off askew."""
    lean = (0.075, -0.05)
    parts = [shaft(0.432, 0.078, 23, lean, slope=0.32, color=0x77614C, limed=0.36), *standing(0.082, 23)]
    parts += splits(0.4, 0.078, 23, ((0.2, 0.34, 0.0055), (2.2, 0.25, 0.0045), (4.0, 0.33, 0.005), (5.3, 0.18, 0.004)), 24, lean)
    # A mooring staple with its ring hanging in it.
    ring = look("rusty", 0x55504C)
    a0 = -1.9
    c, s = math.cos(a0), math.sin(a0)
    at = np.array((lean[0] * 0.24 + c * 0.077, lean[1] * 0.24 + s * 0.077, 0.24))
    out, across = np.array((c, s, 0.0)), np.array((-s, c, 0.0))
    if level < 2:
        parts.append(pipe([at - across * 0.012, at - across * 0.011 + out * 0.017, at + across * 0.011 + out * 0.017, at + across * 0.012], 0.0042, ring, 6))
        parts.append(pipe(circle(at + out * 0.016 + np.array((0, 0, -0.028)), 0.029, sides(16, 7), out + across * 0.25), 0.0048, ring, 6, closed=True))
    return parts


def pile_turns(level):
    """A pile with a boat's line round it: five turns and a spliced end hanging."""
    parts = [shaft(0.4, 0.08, 31), *standing(0.08, 31)]
    parts.append(lathe([(0.0875, 0.37), (0.0905, 0.373), (0.0905, 0.404), (0.085, 0.41), (0.05, 0.4175), (0.002, 0.45)], look("rusty", WHITE), 24, 30))
    parts += splits(0.36, 0.08, 31, ((1.9, 0.2, 0.005), (5.2, 0.32, 0.0055)), 32)
    tail = [(0.066, -0.079, 0.235), (0.064, -0.09, 0.2), (0.066, -0.088, 0.15), (0.07, -0.088, 0.11)]
    parts.append(turns(0.0945, 0.15, 4.86, 0.0135, look("cloth", ROPE), tail))
    return parts


def pile_hitch(level):
    """A pile with a heavier line made fast by a clove hitch, its frayed end down over the rail, under a cone of sheet lead."""
    parts = [shaft(0.38, 0.083, 41), *standing(0.083, 41)]
    parts.append(lathe([(0.0895, 0.352), (0.0925, 0.352), (0.0915, 0.385), (0.0895, 0.39), (0.002, 0.452)], look("rusty", 0xDDD8CC), 12, 20))
    parts += splits(0.35, 0.083, 41, ((0.4, 0.26, 0.0055), (3.4, 0.2, 0.005)), 42)
    yarn, thick = look("cloth", OLD_ROPE), 0.0165
    front, r, low, high = -1.15, 0.0835 + thick, 0.14, 0.14 + thick * 2.9
    # Once round below, up across the front over itself, once round above, and its end tucked down under the crossing.
    spots = [(-0.5, r + 0.035, low - 0.075), (-0.42, r + 0.02, low - 0.035), (-0.25, r + 0.004, low - 0.004)]
    spots += [(t, r, low) for t in np.linspace(0.1, math.tau - 0.75, 16)]
    spots += [(math.tau - 0.4, r + thick * 1.0, low + 0.004), (math.tau, r + thick * 1.9, (low + high) / 2), (math.tau + 0.4, r + thick * 1.0, high - 0.004)]
    spots += [(math.tau + t, r, high) for t in np.linspace(0.75, math.tau - 0.55, 16)]
    spots += [(2 * math.tau - 0.25, r - 0.001, high - 0.012), (2 * math.tau - 0.02, r, (low + high) / 2), (2 * math.tau + 0.3, r + 0.008, (low + high) / 2 - 0.004), (2 * math.tau + 0.42, r + 0.022, low - 0.005), (2 * math.tau + 0.46, r + 0.022, low - 0.05), (2 * math.tau + 0.44, r + 0.03, 0.03)]
    path = curve([(far * math.cos(front + t), far * math.sin(front + t), z) for t, far, z in spots])
    parts.append(laid(path, thick, yarn, bend=0.04))
    parts += tail_end(path[-1], path[-1] - path[-4], thick, yarn, 7)
    return parts


# ---------- Rope on the boards ----------

def tail_end(at, way, thick, yarn, seed):
    """The whipped end of a rope and the yarns that have worked loose from it."""
    if sides(10) != 10:
        return []
    rng = np.random.default_rng(seed)
    at, way = np.asarray(at, float), np.asarray(way, float) / np.linalg.norm(way)
    parts = [pipe([at - way * 0.012, at + way * 0.006], thick * 1.06, look("cloth", 0x5B4A3A), 9)]
    for _ in range(5):
        off = np.array((*rng.normal(0, 0.008, 2), rng.random() * 0.004))
        parts.append(pipe([at, at + way * 0.016 + off * 0.5, at + way * (0.03 + 0.01 * rng.random()) + off * (1, 1, -0.3)], (thick * 0.3, thick * 0.3, thick * 0.1), yarn, 3))
    return parts


def coil_mat(level):
    """A Flemish coil: a line laid flat from the middle out, each turn touching the last."""
    thick = 0.0155
    yarn = look("cloth", ROPE)
    n, count = 40, 4.7
    path = []
    for i in range(int(n * count) + 1):
        r = thick * (1 + 1.98 * i / n)
        t = i / n * math.tau
        path.append((r * math.cos(t) * 1.03, r * math.sin(t), thick * 0.92))
    x, y, _ = path[-1]
    out = [(x - 0.03, y + 0.075, thick), (x - 0.01, y + 0.13, thick * 0.95), (x + 0.03, y + 0.165, thick * 0.95)]
    whole = [*path, *curve([path[-1], *out])[1:]]
    # So low a thing is mostly seen at the lower levels, which have to bend as well as the first.
    return [laid(whole, thick, yarn, bend=0.024 if level == 1 else 0.031), *tail_end(whole[-1], (0.7, 0.6, 0), thick, yarn, 2)]


def coil_stack(level):
    """A hawser coiled down in rising fakes, lashed in two places, its eye thrown over the top."""
    thick = 0.0205
    yarn, lash = look("cloth", 0xC2A878), look("cloth", 0x4F5A60)
    n = 36
    path = []
    for i in range(int(n * 4.4) + 1):
        lap = i / n
        r = 0.152 - 0.004 * lap + 0.007 * math.sin(i * 0.9)
        x, y = 0.006 * math.sin(lap * 2.1), 0.007 * math.cos(lap * 1.7)
        path.append((x + r * math.cos(lap * math.tau), y + r * math.sin(lap * math.tau), thick * 0.95 + lap * thick * 1.36))
    inner = [(0.108 * math.cos(t * math.tau + 1), 0.108 * math.sin(t * math.tau + 1), thick * 0.95 + t * thick * 1.7) for t in (i / n for i in range(int(n * 2.4) + 1))]
    parts = [laid(path, thick, yarn, bend=0.045), laid(inner, thick, yarn, bend=0.045)]
    x, y, z = path[-1]
    top = z + thick * 1.1
    eye = [(x, y, z), (x - 0.09, y + 0.0, top + 0.004), (-0.02, 0.07, top), (-0.1, 0.045, top), (-0.13, -0.02, top + 0.002), (-0.075, -0.066, top), (-0.02, -0.03, top + 0.004), (-0.012, 0.03, top + 0.022), (-0.03, 0.075, top + 0.024)]
    parts.append(laid(curve(eye), thick * 0.92, yarn, bend=0.045))
    if level < 2:
        for a in (0.9, 3.6):
            c, s = math.cos(a), math.sin(a)
            loop = [((0.13 + 0.053 * math.cos(t)) * c, (0.13 + 0.053 * math.cos(t)) * s, 0.064 + 0.066 * math.sin(t)) for t in np.arange(sides(14, 7)) / sides(14, 7) * math.tau]
            for off in (-0.008, 0.008):
                parts.append(pipe([(px - s * off, py + c * off, max(pz, 0.004)) for px, py, pz in loop], 0.0055, lash, 6, closed=True))
    return parts


def coil_heap(level):
    """A line dropped in a heap by somebody in a hurry: loose bights over each other and the end run out over the boards."""
    thick = 0.0145
    yarn = look("cloth", PALE_ROPE)
    rng = np.random.default_rng(21)
    n = 9
    path = []
    for lap in range(7):
        cx, cy = rng.normal(0, 0.03, 2)
        rx, ry, tip, turn = 0.105 + rng.random() * 0.05, 0.075 + rng.random() * 0.055, rng.normal(0, 0.014), rng.random() * 3
        for i in range(n):
            t = i / n * math.tau
            x, y = rx * math.cos(t), ry * math.sin(t)
            path.append((cx + x, cy + y, max(thick * 0.95, thick * (0.95 + lap * 1.15) + tip * math.cos(t + turn))))
    path += [(0.12, -0.12, 0.05), (0.16, -0.17, thick), (0.1, -0.225, thick * 0.95), (0.02, -0.21, thick * 0.95), (-0.03, -0.24, thick * 0.95)]
    whole = curve(path)
    return [laid(whole, thick, yarn, bend=0.036), *tail_end(whole[-1], (-0.8, -0.4, 0), thick, yarn, 5)]


# ---------- On the walls ----------

def shackle(at, material, size=0.014, way=(1, 0, 0)):
    """A bow with a pin through its ends."""
    at, across, thick = np.asarray(at, float), np.asarray(way, float), size * 0.26
    bow = [at - across * size * 0.55, at - across * size * 0.75 + (0, 0, -size * 0.8), at + (0, 0, -size * 1.6), at + across * size * 0.75 + (0, 0, -size * 0.8), at + across * size * 0.55]
    return [pipe(bow, thick, material, 5), pipe([at - across * size, at + across * size], thick, material, 5)]


def ring_plate(x, z, material):
    """A plate bolted to a wall with an eye on it."""
    parts = [timber((x, 0.004, z - 0.026), (x, 0.004, z + 0.026), 0.04, 0.014, material, soft=0.15, rough=0, up=(0, 1, 0))]
    parts.append(pipe(circle((x, -0.012, z), 0.0115, sides(10, 5), (1, 0, 0)), 0.0042, material, 5, closed=True))
    return parts + bolts([(x, -0.003, z + dz) for dz in (-0.018, 0.018)], 0.0058, 0.006, material, (0, -1, 0))


def fender_tyre(level):
    """A lorry's tyre hung flat on the wall by two chains, with a third to keep it from riding up."""
    iron, rubber = look("rusty", 0x4B474A), look("rubber", 0x2B2A2C)
    middle = (0.0, -0.062, -0.158)
    parts = [tyre(0.15, 0.108, rubber, lugs=20, at=middle, turn=(90, 0, 0), wet=SEA + 0.03)]
    for side in (-1, 1):
        x = side * 0.092
        parts += ring_plate(x, -0.012, iron) if level < 2 else []
        hole = (side * 0.071, -0.045, -0.088)
        parts += chain([(x, -0.014, -0.02), (x * 0.95, -0.03, -0.05), hole, (side * 0.068, -0.03, -0.1)], iron)
        if level == 0:
            parts += shackle((x, -0.014, -0.012), iron)
    if level == 0:
        parts += chain([(0.03, -0.116, -0.255), (0.0, -0.122, -0.262), (-0.035, -0.116, -0.255)], iron)
    return parts


def fender_log(level):
    """Four car tyres threaded on a pole and slung level on two chains."""
    iron, rubber = look("rusty", 0x4B474A), look("rubber", 0x343236)
    z, y = -0.152, -0.112
    parts = []
    rng = np.random.default_rng(12)
    for i in range(4):
        x = (i - 1.5) * 0.079
        parts.append(tyre(0.103 + 0.004 * rng.random(), 0.074, rubber, bore=0.5, at=(x, y + rng.normal(0, 0.003), z + rng.normal(0, 0.004)), turn=(0, 90, 0), wet=SEA + 0.045, around=23))
    parts.append(pipe([(-0.186, y, z), (0.186, y, z)], 0.021, look("rusty", 0x6B5240), 10))
    for side in (-1, 1):
        x = side * 0.178
        parts += ring_plate(x, -0.012, iron) if level < 2 else []
        parts += chain([(x, -0.014, -0.02), (x, -0.045, -0.07), (x, y + 0.01, z + 0.022)], iron)
        if level < 2:
            parts.append(pipe(circle((x, y, z), 0.0275, sides(12, 6), (1, 0, 0)), 0.0065, iron, 6, closed=True))
        if level == 0:
            parts += shackle((x, -0.014, -0.012), iron)
    return parts


def fender_jetty(level):
    """A car's bald tyre tied to a jetty with rope, hanging a little askew."""
    parts = [tyre(0.129, 0.078, look("rubber", 0x302F31), bore=0.62, at=(0, -0.056, -0.158), turn=(90, 5, 0), wet=SEA + 0.03)]
    yarn = look("cloth", 0x4C6F7E)
    for side in (-1, 1):
        x = side * 0.05
        path = [(x, 0.02, 0.0), (x * 1.04, -0.012, -0.004), (x * 1.05, -0.02, -0.03), (x * 1.0 + 0.006, -0.012, -0.066), (x * 0.9 + 0.006, -0.03, -0.092), (x * 0.86 + 0.006, -0.064, -0.088), (x * 0.9 + 0.006, -0.104, -0.066), (x * 0.98, -0.098, -0.026), (x * 1.02, -0.045, -0.014), (x * 1.0, -0.018, -0.012)]
        parts.append(laid(curve(path), 0.0075, yarn, bend=0.03) if level < 2 else pipe(path[1::3], 0.008, yarn, 4))
    if level < 2:
        # The knot, and its end.
        parts.append(laid(curve([(0.05, -0.024, -0.006), (0.062, -0.034, -0.02), (0.046, -0.036, -0.032), (0.04, -0.026, -0.016), (0.058, -0.03, -0.014), (0.068, -0.03, -0.05), (0.074, -0.026, -0.085)]), 0.0068, yarn, bend=0.03))
    return parts


def ladder_quay(level):
    """An iron ladder let into a quay: flat strings on brackets, square rungs turned on edge, and hoops at the top to hold on to."""
    steel = look("rusty", 0x7A4A36)
    low, half = DEEP, 0.108
    parts = []
    for side in (-1, 1):
        x = side * half
        parts.append(timber((x, -0.042, low), (x, -0.042, 0.012), 0.034, 0.011, steel, soft=0.2, rough=0, up=(1, 0, 0), rows=2))
        hoop = curve([(x, -0.042, 0.0), (x, -0.04, 0.05), (x, -0.012, 0.085), (x, 0.03, 0.088), (x, 0.062, 0.062), (x, 0.068, 0.0)], sides(5, 2))
        parts.append(pipe(hoop, 0.0085, steel, 8))
        if level < 2:
            for z in (-0.05, -0.2):
                parts.append(timber((x, 0.0, z), (x, -0.042, z), 0.009, 0.03, steel, soft=0, rough=0))
                parts.append(timber((x + side * 0.018, -0.003, z - 0.02), (x + side * 0.018, -0.003, z + 0.02), 0.036, 0.007, steel, soft=0, rough=0, up=(0, 1, 0)))
                parts += bolts([(x + side * 0.024, -0.006, z)], 0.0062, 0.006, steel, (0, -1, 0))
            parts.append(lathe([(0.021, 0.0), (0.021, 0.005), (0.009, 0.006)], steel, 10, at=(x, 0.068, 0.0)))
    # Weed hides the lowest rungs; one of the others was bent by a keel.
    for i, z in enumerate(np.arange(SEA - 0.03, -0.01, 0.0665)):
        sag = 0.012 if i == 3 else 0.0
        parts.append(pipe([(-half, -0.042, z), (0.01, -0.042 - sag * 0.6, z - sag), (half, -0.042, z)] if level == 0 and sag else [(-half, -0.042, z), (half, -0.042, z)], 0.0082, steel, 5))
    if level < 2:
        parts += [weed(lambda a, out, x=side * half: (x + (0.009 + out) * math.cos(a), -0.042 + (0.021 + out) * math.sin(a)), seed=side + 5, high=0.08) for side in (-1, 1)]
    return parts


def ladder_jetty(level):
    """A jetty's ladder of galvanised pipe, clamped to the beam and curved over it at the top, one leg longer than the other."""
    zinc = look("rusty", 0x8F8A80)
    half = 0.1
    parts = []
    for side in (-1, 1):
        x = side * half
        low = DEEP if side < 0 else SEA - 0.02
        path = [(x, -0.052, low), (x, -0.052, -0.02), *curve([(x, -0.052, -0.02), (x, -0.052, 0.07), (x, -0.03, 0.122), (x, 0.02, 0.136), (x, 0.066, 0.13), (x, 0.074, RAIL_HIGH)], sides(5, 2))[1:]]
        parts.append(pipe(path, 0.011, zinc, 10))
        if level < 2:
            for z in (-0.045, -0.083):
                parts.append(timber((x, 0.002, z), (x, -0.066, z), 0.03, 0.01, zinc, soft=0, rough=0))
            parts += bolts([(x + dx, -0.0, -0.064) for dx in (-0.021, 0.021)], 0.006, 0.007, zinc, (0, -1, 0))
            parts.append(timber((x, -0.002, -0.1), (x, -0.002, -0.028), 0.058, 0.008, zinc, soft=0, rough=0, up=(0, 1, 0)))
    for i, z in enumerate(np.arange(SEA + 0.0, 0.05, 0.072)):
        tilt = 0.007 if i == 2 else 0
        parts.append(pipe([(-half, -0.052, z - tilt), (half, -0.052, z + tilt)], 0.0088, zinc, 8))
    if level < 2:
        parts.append(weed(round_of(0.011, -half, -0.052), seed=9, high=0.06))
    return parts


# ---------- The edge of a jetty, two tiles at a time ----------

def footing(x, seed, level, radius=0.068):
    """A pile under a jetty's edge with the growth on it, and the crossbeam it carries inshore."""
    rng = np.random.default_rng(seed)
    n = sides(12, 5)
    a = np.arange(n) / n * math.tau
    wood, wet = look("post", PILE), look("post", TARRED)
    rings = [np.stack([x + radius * k * np.cos(a), 0.03 + radius * k * np.sin(a), np.full(n, z)], -1) for z, k in ((DEEP, 1.04), (SEA + 0.07, 1.03), (-0.12, 0.99), (-0.002, 0.97))]
    trunk = tinted(crisp(kit.skin(rings, wood), max(40, 400 / n)), wet, lambda c: c.z < -0.15)
    parts = [trunk, weed(round_of(radius * 1.03, x, 0.03), seed=seed, high=0.1)]
    if level < 2:
        parts.append(timber((x + 0.055, -0.02, -0.142), (x + 0.055, 1.0, -0.142), 0.055, 0.075, look("beam", 0x5F4330), seed=seed, rows=2, soft=0.1))
    if level == 0:
        # Barnacles between the tides.
        shells = []
        for _ in range(22):
            t, z = -math.pi / 2 + rng.normal(0, 0.9), SEA + 0.05 + rng.random() ** 1.6 * 0.09
            c, s = math.cos(t), math.sin(t)
            shells.append(kit.drum((x + radius * 1.03 * c, 0.03 + radius * 1.03 * s, z), 0.0065, 0.007, look("matt", SHELLS), top=0.003, sides=5, turn=(90, 0, math.degrees(t) + 90), smooth=False))
        parts += shells
    return parts


def rail_bolts(spots, z=RAIL_HIGH):
    """Rusty bolt heads on washers along the top of a rail."""
    return bolts([(x, 0.066 + dy, z - 0.0015) for x, dy in spots], 0.0095, 0.009, look("rusty", 0x57504C), washer=0.0165)


def edge_long(level):
    """One long baulk on blocks along a jetty's edge, bolted down, over two piles with a brace between them."""
    wood, block = look("plank", RAIL), look("plank", 0x6E4C35)
    parts = [timber((-0.978, 0.066, 0.066), (0.978, 0.066, 0.066), 0.126, 0.072, wood, seed=2, rows=8, soft=0.13, rough=0.025)]
    parts += [timber((x - 0.075, 0.066, 0.015), (x + 0.075, 0.066, 0.015), 0.118, 0.03, block, seed=int(x * 50) + 60, rows=2, soft=0.08 if level == 0 else 0) for x in (-0.86, -0.29, 0.29, 0.86)]
    parts += rail_bolts([(x, dy) for x, dy in ((-0.86, 0.01), (-0.29, -0.012), (0.29, 0.008), (0.86, -0.006))])
    parts += footing(-0.5, 5, level) + footing(0.5, 6, level)
    if level < 2:
        parts.append(timber((-0.62, -0.052, -0.13), (0.62, -0.052, -0.352), 0.018, 0.062, look("plank", 0x5B412F), seed=7, rows=3, soft=0.12, up=(0.17, 0, 1)))
        parts += bolts([(-0.5, -0.061, -0.151), (0.5, -0.061, -0.331)], 0.009, 0.01, look("rusty", 0x57504C), (0, -1, 0), washer=0.015)
    return parts


def edge_scarfed(level):
    """A rail of two lengths scarfed and strapped together, one of them new, with a chafing piece bolted outside a pile."""
    old, new, block = look("plank", 0x7E583D), look("plank", NEW_RAIL), look("plank", 0x6E4C35)
    iron = look("rusty", 0x57504C)
    joint = 0.16
    parts = []
    # Each length ends in a long slope that lies on the other's.
    for x0, x1, wood, front in ((-0.978, joint, old, True), (joint, 0.978, new, False)):
        w = 0.063
        ends = [(-1, x0), (1, x1)]
        rings = []
        for s, x in ends:
            cut = (0.1 if (s > 0) == front else 0.0) * (1 if front else -1)
            rings.append([(x + (cut if up > 0 else -cut), 0.066 + y, 0.066 + up * 0.036) for y, up in ((-w, -1), (w, -1), (w, 1), (-w, 1))])
        parts.append(crisp(kit.loft(rings, wood, bevel=0.007 if level == 0 else 0), 28))
    parts += [timber((x - 0.06, 0.066, 0.015), (x + 0.06, 0.066, 0.015), 0.112, 0.03, block, seed=int(x * 50) + 90, rows=2, soft=0.08 if level == 0 else 0) for x in (-0.88, -0.42, 0.02, 0.3, 0.62, 0.9)]
    if level < 2:
        for x in (joint - 0.075, joint + 0.075):
            parts.append(timber((x, 0.066, RAIL_HIGH + 0.001), (x, 0.0005, RAIL_HIGH + 0.001), 0.03, 0.005, iron, soft=0, rough=0))
            parts.append(timber((x, 0.0005, RAIL_HIGH + 0.0035), (x, 0.0005, 0.03), 0.03, 0.005, iron, soft=0, rough=0, up=(0, -1, 0)))
            parts.append(timber((x, 0.066, RAIL_HIGH + 0.001), (x, 0.1315, RAIL_HIGH + 0.001), 0.03, 0.005, iron, soft=0, rough=0))
            parts.append(timber((x, 0.1315, RAIL_HIGH + 0.0035), (x, 0.1315, 0.03), 0.03, 0.005, iron, soft=0, rough=0, up=(0, 1, 0)))
    parts += rail_bolts([(-0.88, 0), (-0.42, 0.012), (0.62, -0.01), (0.9, 0.004), (joint - 0.075, 0), (joint + 0.075, 0)], RAIL_HIGH + 0.003)
    parts += footing(-0.5, 15, level) + footing(0.5, 16, level, 0.072)
    if level < 2:
        parts.append(timber((0.62, -0.052, -0.13), (-0.62, -0.052, -0.352), 0.018, 0.055, look("plank", 0x5B412F), seed=17, rows=3, soft=0.12, up=(-0.17, 0, 1)))
        parts += bolts([(0.5, -0.061, -0.151), (-0.5, -0.061, -0.331)], 0.009, 0.01, iron, (0, -1, 0), washer=0.015)
    parts.append(timber((-0.5, -0.056, DEEP), (-0.5, -0.056, 0.03), 0.1, 0.03, look("post", 0x7A6048), seed=18, rows=4, soft=0.15, up=(0, -1, 0)))
    return parts


def edge_end(level):
    """The head of a jetty: its rail between the two corner piles, a pair of upright fenders and a big ring for a stern line."""
    wood, block, iron = look("plank", 0x855B3E), look("plank", 0x6E4C35), look("rusty", 0x57504C)
    parts = [timber((-0.855, 0.066, 0.066), (0.855, 0.066, 0.066), 0.126, 0.072, wood, seed=32, rows=7, soft=0.13, rough=0.03)]
    parts += [timber((x - 0.08, 0.066, 0.015), (x + 0.08, 0.066, 0.015), 0.118, 0.03, block, seed=int(x * 50) + 30, rows=2, soft=0.08 if level == 0 else 0) for x in (-0.7, 0.0, 0.7)]
    parts += rail_bolts([(-0.7, 0), (0.7, 0.01)])
    parts += footing(-0.5, 35, level) + footing(0.5, 36, level)
    for x, seed in ((-0.24, 38), (0.24, 39)):
        parts.append(timber((x, -0.035, DEEP), (x, -0.035, RAIL_HIGH - 0.012), 0.082, 0.066, look("post", 0x745338), seed=seed, rows=5, soft=0.18, up=(0, -1, 0)))
        parts += bolts([(x, -0.066, z) for z in (-0.045, 0.055)], 0.009, 0.007, iron, (0, -1, 0), washer=0.015)
    if level < 2:
        parts.append(timber((-0.6, -0.052, -0.21), (0.6, -0.052, -0.21), 0.018, 0.07, look("plank", 0x5B412F), seed=37, rows=3, soft=0.12))
        parts.append(timber((0.0, 0.066, RAIL_HIGH + 0.0015), (0.09, 0.066, RAIL_HIGH + 0.0015), 0.05, 0.007, iron, soft=0.2, rough=0))
        parts.append(pipe([(0.028, 0.05, RAIL_HIGH), (0.028, 0.05, RAIL_HIGH + 0.02), (0.028, 0.082, RAIL_HIGH + 0.02), (0.028, 0.082, RAIL_HIGH)], 0.005, iron, 6))
        parts.append(pipe(circle((-0.012, 0.066, RAIL_HIGH + 0.0085), 0.042, sides(20, 8), (0.09, 0, 1)), 0.0062, iron, 7, closed=True))
        parts += bolts([(0.072, 0.066, RAIL_HIGH + 0.004)], 0.008, 0.008, iron)
    return parts


# ---------- Lifebuoys ----------

FLOAT, HAZARD = 0xF4EFE4, 0xDD5136


def ring_buoy(at, radius=0.148, thick=(0.043, 0.036), tip=0.0, start=0.0):
    """A cork ring hung facing -y, white and red by turns, with its grab line held by four bands."""
    white, red = look("matt", FLOAT), look("matt", HAZARD)
    n, m = sides(40, 14), sides(12, 5)
    a, b = np.arange(n) / n * math.tau, np.arange(m) / m * math.tau
    rows = [np.stack([(radius + thick[0] * np.cos(b)) * math.cos(t), thick[1] * np.sin(b), (radius + thick[0] * np.cos(b)) * math.sin(t)], -1) for t in a]
    ring = crisp(kit.skin([*rows, rows[0]], white), 80)
    quarter = lambda c: (math.atan2(c.z, c.x) + start) % (math.pi / 2)
    tinted(ring, red, lambda c: quarter(c) < math.pi / 4)
    parts = [ring]
    if sides(10) > 4:
        yarn, tape = look("cloth", 0xD9CDB2), look("matt", 0xB9BCBE)
        line = []
        for k in range(4):
            mid = k * math.pi / 2 - start
            for t in np.linspace(0, 1, sides(8, 4), endpoint=False):
                far = radius + thick[0] + 0.004 + 0.02 * math.sin(math.pi * t)
                line.append((far * math.cos(mid + t * math.pi / 2), -0.012 * math.sin(math.pi * t), far * math.sin(mid + t * math.pi / 2)))
            c, s = math.cos(mid), math.sin(mid)
            loop = [((radius + (thick[0] + 0.0025) * math.cos(t)) * c, (thick[1] + 0.0025) * math.sin(t), (radius + (thick[0] + 0.0025) * math.cos(t)) * s) for t in np.arange(sides(14, 7)) / sides(14, 7) * math.tau]
            band = [[np.asarray(p) + np.array((-s, 0, c)) * w for p in loop] for w in (-0.012, 0.012)]
            parts.append(kit.skin(band, tape))
        parts.append(pipe(line, 0.0052, yarn, 6, closed=True))
    return kit.place(parts, at, (0, tip, 0))


def lifebuoy_box(level):
    """A lifebuoy in a red wooden case with a roof, on a white post."""
    red, inside, white = look("gloss", 0xC8402F), look("deck", 0x8E2D22), look("gloss", 0xF0EBE0)
    parts = [timber((0, 0.028, 0), (0, 0.028, 0.9), 0.052, 0.052, white, seed=3, rows=5, soft=0.16, up=(0, 1, 0), rough=0.015)]
    parts.append(lathe([(0.036, 0.9), (0.002, 0.94)], white, 4, 20, at=(0, 0.028, 0), turn=(0, 0, 45)) if level == 0 else timber((0, 0.028, 0.9), (0, 0.028, 0.93), 0.03, 0.03, white, soft=0, up=(0, 1, 0)))
    w, low, high, back, front = 0.222, 0.36, 0.835, 0.0, -0.092
    parts.append(kit.box((0, back - 0.006, (low + high) / 2), (2 * w, 0.012, high - low), inside, 0))
    for side in (-1, 1):
        cheek = [(back, low), (front * 0.72, low), (front, low + 0.05), (front, high - 0.015), (back, high)]
        plate = [[(side * (w - 0.006) + off, y, z) for y, z in cheek] for off in (-0.007, 0.007)]
        parts.append(kit.loft(plate, red, bevel=0.002 if level == 0 else 0))
    parts.append(timber((-w, -0.045, low + 0.006), (w, -0.045, low + 0.006), 0.088, 0.013, red, soft=0.2, rough=0, rows=2))
    # A roof of two boards lapped, falling to the front.
    for y0, y1, z0, z1 in ((0.022, -0.056, 0.873, 0.853), (-0.044, -0.118, 0.862, 0.841)):
        parts.append(kit.loft([[(x, y0, z0 + 0.006), (x, y1, z1 + 0.006), (x, y1, z1 - 0.006), (x, y0, z0 - 0.006)] for x in (-w - 0.022, w + 0.022)], red, bevel=0.002 if level == 0 else 0))
    parts += ring_buoy((0, -0.052, 0.6), start=0.4)
    iron = look("metal", 0x8D9092)
    if level < 2:
        parts.append(pipe([(0, 0, 0.717), (0, -0.05, 0.713), (0, -0.092, 0.716), (0, -0.094, 0.735)], 0.0055, iron, 6))
        for z in (0.43, 0.78):
            parts.append(timber((-0.04, 0.058, z), (0.04, 0.058, z), 0.022, 0.005, iron, soft=0, rough=0, up=(0, 1, 0)))
    parts += bolts([(x, 0.06, z) for x in (-0.036, 0.036) for z in (0.43, 0.78)], 0.006, 0.005, iron, (0, 1, 0))
    return parts


def lifebuoy_line(level):
    """A lifebuoy on two arms of a white steel post, with its throwing line made up in a hank below it."""
    white, red, zinc = look("rusty", 0xE9E4D8), look("rusty", 0xC8402F), look("metal", 0x8D9092)
    parts = [pipe([(0, 0.02, 0), (0, 0.02, 0.925)], 0.021, white, 12), lathe([(0.023, 0.915), (0.0245, 0.918), (0.0245, 0.932), (0.016, 0.941), (0.002, 0.944)], red, 12, at=(0, 0.02, 0))]
    parts.append(lathe([(0.058, 0.0), (0.058, 0.01), (0.026, 0.014)], white, 14, at=(0, 0.02, 0)))
    parts += bolts([(0.043 * math.cos(a), 0.02 + 0.043 * math.sin(a), 0.01) for a in (0.8, 2.37, 3.94, 5.5)], 0.0072, 0.008, zinc)
    for z0, z1 in ((0.2, 0.27), (0.34, 0.41)):
        parts.append(lathe([(0.0216, z0), (0.0216, z1)], red, 12, at=(0, 0.02, 0)))
    # A round-cornered board behind the ring.
    face = [(sx * 0.15 + 0.046 * math.cos(a), sz * 0.155 + 0.046 * math.sin(a)) for sx, sz, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in (a0 + np.linspace(0, 1, sides(5, 2))) * math.pi / 2]
    parts.append(crisp(kit.loft([[(x, y, 0.655 + z) for x, z in face] for y in (0.0, -0.01)], red), 40))
    parts += ring_buoy((0, -0.05, 0.655), start=0.0, tip=0)
    if level < 2:
        for side in (-1, 1):
            arm = curve([(side * 0.045, -0.008, 0.752), (side * 0.045, -0.06, 0.742), (side * 0.045, -0.096, 0.745), (side * 0.045, -0.1, 0.77)], sides(4, 2))
            parts.append(pipe(arm, 0.0065, zinc, 6))
    yarn = look("cloth", 0xE09A3C)
    if level == 2:
        return [*parts, kit.box((0.0, -0.045, 0.33), (0.08, 0.05, 0.2), yarn, 0)]
    # The hank: loops of thin line over a hook, drawn in by a few turns round their middle.
    rng = np.random.default_rng(14)
    for k in range(6 if level == 0 else 3):
        x, y = rng.normal(0, 0.012), -0.043 + rng.normal(0, 0.008)
        wide, low = 0.03 + rng.random() * 0.016, 0.2 + rng.random() * 0.035
        loop = [(x + wide * math.sin(t) * (0.42 + 0.58 * abs(math.cos(t))), y + 0.006 * math.sin(2 * t + k), (0.44 + low) / 2 + (0.44 - low) / 2 * math.cos(t)) for t in np.arange(sides(14, 7)) / sides(14, 7) * math.tau]
        parts.append(pipe(loop, 0.0056, yarn, 4, closed=True))
    n = sides(14, 7)
    parts.append(pipe([(0.028 * math.cos(t), -0.043 + 0.028 * math.sin(t), 0.335 + 0.0017 * t) for t in np.arange(n * 5 + 1) / n * math.tau], 0.0054, yarn, 4))
    parts.append(pipe([(0, 0.0, 0.446), (0, -0.05, 0.436), (0, -0.075, 0.44), (0, -0.078, 0.46)], 0.0055, zinc, 6))
    return parts


# ---------- The mole lights ----------

LIME, GREEN, RED, DARK, FOOT = 0xF1EDE3, 0x3F9F6A, 0xD0483C, 0x474C54, 0x9A948A
GREEN_LAMP, RED_LAMP = 0x86E3B4, 0xFF8273


def on_drum(r, middle, half, rows, material):
    """A patch on something round, facing out: `rows` are heights, or functions of how far off its middle, from -1 to 1."""
    k = np.linspace(-1, 1, sides(9, 4))
    a = middle + half * k
    return kit.skin([np.stack([r * np.cos(a), r * np.sin(a), [z(t) if callable(z) else z for t in k]], -1) for z in rows], material, closed=False)


def rivets(spots, size, material):
    """Rivet heads, each at a (place, way out)."""
    if sides(10) != 10:
        return []
    verts, faces = [], []
    for at, way in spots:
        side, up = beside(way)
        first = len(verts)
        verts.extend(np.asarray(at) + size * (math.cos(t) * side + math.sin(t) * up) for t in np.arange(5) / 5 * math.tau)
        verts.append(np.asarray(at) + np.asarray(way) * size * 0.7)
        faces.extend((first + i, first + (i + 1) % 5, first + 5) for i in range(5))
    return [kit.solid(verts, faces, material, smooth=True)]


def rung_ladder(x, y, low, high, half, out, material, hoops=False):
    """A ladder up something whose face lies at `y`, reaching out to +y; with a cage of hoops if it is a tall one."""
    parts = [pipe([(x + s * half, y, low), (x + s * half, y, high)], 0.0068, material, 6) for s in (-1, 1)]
    count = int((high - low) / 0.062)
    parts += [pipe([(x - half, y, low + (i + 0.6) * 0.062), (x + half, y, low + (i + 0.6) * 0.062)], 0.0046, material, 5) for i in range(count)][:: 1 if sides(10) == 10 else 2]
    if hoops and sides(10) > 4:
        reach = out
        tops = np.linspace(low + 0.42, high - 0.02, 5)
        shape = lambda z: [(x - half, y, z), *[(x - math.cos(t) * half * 1.25, y + reach * math.sin(t), z) for t in np.linspace(0.35, math.pi - 0.35, sides(8, 4))], (x + half, y, z)]
        parts += [pipe(shape(z), 0.0044, material, 5) for z in tops]
        parts += [pipe([(x + dx, y + dy, tops[0]), (x + dx, y + dy, tops[-1])], 0.0036, material, 4) for dx, dy in ((0, reach), (-half * 1.0, reach * 0.62), (half * 1.0, reach * 0.62))]
    return parts


def light_green(level):
    """The light to the north of the channel: a drum of riveted iron plates, a gallery on brackets and a round lantern."""
    white, green, dark, lime, bottle = look("gloss", LIME), look("gloss", GREEN), look("rusty", DARK), look("rusty", LIME), look("rusty", GREEN)
    parts = [lathe([(0.32, 0.0), (0.32, 0.075), (0.308, 0.088), (0.27, 0.09), (0.27, 0.118), (0.262, 0.124), (0.2, 0.125)], look("deck", FOOT), 30, 30)]
    for z0, z1, r0, r1, paint in ((0.122, 0.622, 0.236, 0.23, white), (0.622, 0.922, 0.23, 0.226, green), (0.922, 1.262, 0.226, 0.221, white)):
        parts.append(lathe([(r0, z0), (r1, z1)], paint, 30))
    heads = []
    for z, r, paint in ((0.13, 0.236, lime), (0.622, 0.23, bottle), (0.922, 0.226, bottle)):
        parts.append(lathe([(r, z - 0.012), (r + 0.013, z - 0.011), (r + 0.013, z + 0.011), (r, z + 0.012)], paint, 30, 30))
        if level == 0:
            heads += [((r + 0.007) * math.cos(a), (r + 0.007) * math.sin(a), z + 0.0115) for a in np.arange(22) / 22 * math.tau]
    parts += bolts(heads[:22], 0.006, 0.005, lime) + bolts(heads[22:], 0.006, 0.005, bottle)
    if level == 0:
        # Butt straps over the plates' upright joints, staggered from course to course, riveted down both sides.
        for (z0, z1, r, paint), turn in zip(((0.145, 0.608, 0.234, lime), (0.636, 0.908, 0.229, bottle), (0.936, 1.2, 0.2245, lime)), (0.55, 1.2, 0.1)):
            spots = []
            for k in range(4):
                a = turn + k * math.pi / 2
                parts.append(on_drum(r + 0.0028, a, 0.052, (z0, z1), paint))
                for off in (-0.034, 0.034):
                    way = np.array((math.cos(a + off), math.sin(a + off), 0.0))
                    spots += [(way * (r + 0.0028) + (0, 0, z), way) for z in np.arange(z0 + 0.012, z1, 0.058)]
            parts += rivets(spots, 0.0052, paint)
        # Rust has wept from the flanges down the paint.
        rng, stain = np.random.default_rng(17), look("matt", 0x9A6A4A)
        for _ in range(12):
            a, (z, r) = rng.random() * math.tau, ((0.61, 0.2325), (0.91, 0.2285), (1.255, 0.2245))[int(rng.random() * 3)]
            long, wide = 0.05 + 0.16 * rng.random() ** 2, 0.012 + 0.018 * rng.random()
            parts.append(kit.skin([[((r + 0.0011 + 0.006 * t) * math.cos(a + k * wide * (1 - t) + 0.0008 * k), (r + 0.0011 + 0.006 * t) * math.sin(a + k * wide * (1 - t) + 0.0008 * k), z - long * t) for k in (-1, 0, 1)] for t in (0, 0.3, 0.65, 1)], stain, closed=False))
    # The door looks south, towards whoever comes along the mole.
    south, slate = -math.pi / 2, look("rusty", 0x59636D)
    arch = lambda k: 0.44 + 0.062 * math.sqrt(max(1 - k * k, 0))
    parts.append(on_drum(0.2415, south, 0.29, (0.138, 0.3, arch), slate))
    if level < 2:
        k = np.linspace(-1, 1, sides(11, 5))
        frame = [(0.243, south - 0.31, 0.13), *[(0.243, south + 0.31 * t, arch(t) + 0.012) for t in k], (0.243, south + 0.31, 0.13)]
        parts.append(pipe([(r * math.cos(a), r * math.sin(a), z) for r, a, z in frame], 0.0085, white, 6))
        for z in (0.2, 0.4):
            parts.append(on_drum(0.2445, south - 0.06, 0.2, (z - 0.009, z + 0.009), dark))
        a = south + 0.19
        parts.append(pipe([(0.243 * math.cos(a), 0.243 * math.sin(a), 0.33), (0.262 * math.cos(a), 0.262 * math.sin(a), 0.33), (0.262 * math.cos(a), 0.262 * math.sin(a), 0.28), (0.243 * math.cos(a), 0.243 * math.sin(a), 0.28)], 0.0045, look("metal", 0xB4975A), 5))
        # Portholes with brass rims, one over the other.
        for a, z in ((south, 0.77), (south + math.pi * 0.62, 1.06), (south - math.pi * 0.55, 0.4)):
            way = np.array((math.cos(a), math.sin(a), 0))
            r = 0.2305 if z < 0.9 else 0.225
            parts.append(pipe(circle(way * r + (0, 0, z), 0.034, sides(14, 8), way), 0.0075, look("metal", 0xB4975A), 5, closed=True))
            parts.append(kit.drum(way * (r + 0.001) + np.array((0, 0, z)), 0.033, 0.004, look("cabin", 0x24343C), sides=sides(16, 8), turn=(0, 90, math.degrees(a))))
    # The gallery and the brackets it lies on.
    parts.append(lathe([(0.21, 1.258), (0.312, 1.262), (0.314, 1.268), (0.314, 1.298), (0.309, 1.306), (0.12, 1.31)], dark, 30, 30))
    if level < 2:
        for k in range(10):
            a = k * math.tau / 10 + 0.3
            c, s = math.cos(a), math.sin(a)
            plate = [(0.224, 1.262), (0.3, 1.262), (0.296, 1.248), (0.256, 1.225), (0.235, 1.185), (0.224, 1.16)]
            parts.append(kit.loft([[(r * c - s * off, r * s + c * off, z) for r, z in plate] for off in (-0.0045, 0.0045)], dark))
    posts = 12 if level == 0 else 8
    for k in range(posts):
        a = k * math.tau / posts
        c, s = 0.294 * math.cos(a), 0.294 * math.sin(a)
        parts.append(pipe([(c, s, 1.3), (c, s, 1.488)], 0.0058, dark, 5))
    for z, r in ((1.365, 0.0038), (1.425, 0.0038), (1.486, 0.0062)) if level < 2 else ((1.486, 0.009),):
        parts.append(pipe(circle((0, 0, z), 0.294, sides(26, 10)), r, dark, 4, closed=True))
    # The lantern: glass between bars that lean both ways, its lens within, under an ogee roof.
    parts.append(lathe([(0.15, 1.306), (0.15, 1.318), (0.138, 1.322), (0.138, 1.34), (0.144, 1.345), (0.1, 1.347)], dark, 28, 30))
    ridges = [(0.083 - 0.006 * (i % 2) - 0.022 * abs(i - 5) / 5, 1.35 + 0.0142 * i) for i in range(11)] if level == 0 else [(0.062, 1.35), (0.082, 1.42), (0.062, 1.49)]
    parts.append(lathe(ridges, look("night", GREEN_LAMP), 20, 20))
    if level < 2:
        parts.append(lathe([(0.129, 1.345), (0.129, 1.506)], look("pane", 0xCFE6DA), 24))
        for k in range(8):
            a = k * math.tau / 8
            for way in (-1, 1) if level == 0 else (0,):
                parts.append(pipe([(0.1315 * math.cos(a + way * t), 0.1315 * math.sin(a + way * t), z) for t, z in ((0, 1.343), (0.196, 1.425), (0.393, 1.507))], 0.0042, dark, 4))
    parts.append(lathe([(0.128, 1.503), (0.17, 1.504), (0.176, 1.509), (0.174, 1.517), (0.158, 1.524), (0.128, 1.538), (0.092, 1.562), (0.058, 1.594), (0.046, 1.612), (0.045, 1.622), (0.056, 1.627), (0.058, 1.64), (0.046, 1.654), (0.022, 1.664), (0.009, 1.668), (0.0075, 1.74), (0.001, 1.752)], look("rusty", 0x3B4149), 22, 30))
    parts += rung_ladder(0.0, 0.262, 0.09, 1.42, 0.05, 0.0, dark)
    if level < 2:
        parts += [timber((s * 0.05, 0.215, z), (s * 0.05, 0.262, z), 0.007, 0.012, dark, soft=0, rough=0) for s in (-1, 1) for z in (0.32, 0.72, 1.1)]
        # The cable for the lamp, in its pipe down the side, with a box at the foot.
        a = 2.45
        c, s = math.cos(a), math.sin(a)
        parts.append(pipe([(0.246 * c, 0.246 * s, 0.13), (0.241 * c, 0.241 * s, 0.6), (0.234 * c, 0.234 * s, 1.25)], 0.0065, dark, 6))
        parts.append(kit.box((0.251 * c, 0.251 * s, 0.26), (0.03, 0.062, 0.085), slate, 0.003 if level == 0 else 0, turn=(0, 0, math.degrees(a))))
    return parts


def eight(r, z, turn=math.pi / 8):
    """The corners of an eight-sided course at a height, `r` across its flats' middles to the axis."""
    far = r / math.cos(math.pi / 8)
    return [(far * math.cos(turn + k * math.pi / 4), far * math.sin(turn + k * math.pi / 4), z) for k in range(8)]


def courses(rows, material, degrees=24):
    """An eight-sided shape from (half its width, height) rows."""
    return crisp(kit.skin([eight(r, z) for r, z in rows], material), degrees)


def light_red(level):
    """The light to the south of the channel: eight-sided and tapering, of rendered brick that flares out under its gallery, with
    a caged ladder and a pointed copper roof."""
    white, red, dark, stone = look("cloth", LIME), look("cloth", RED), look("rusty", DARK), look("deck", FOOT)
    parts = [courses([(0.316, 0.0), (0.316, 0.07), (0.3, 0.084), (0.286, 0.086), (0.286, 0.112), (0.27, 0.122), (0.22, 0.123)], stone)]
    parts.append(courses([(0.262, 0.12), (0.262, 0.15), (0.246, 0.16), (0.2265, 0.62)], white))
    parts.append(courses([(0.2265, 0.62), (0.214, 0.92)], red))
    parts.append(courses([(0.214, 0.92), (0.2055, 1.09), (0.213, 1.1), (0.213, 1.115), (0.2055, 1.125), (0.21, 1.165), (0.228, 1.205), (0.262, 1.24), (0.284, 1.25)], white))
    parts.append(courses([(0.284, 1.248), (0.306, 1.254), (0.31, 1.262), (0.31, 1.296), (0.302, 1.306), (0.1, 1.31)], stone))
    face = lambda z: 0.246 + (0.2265 - 0.246) * (z - 0.16) / 0.46 if z < 0.62 else 0.2265 + (0.214 - 0.2265) * (z - 0.62) / 0.3 if z < 0.92 else 0.214 + (0.2055 - 0.214) * (z - 0.92) / 0.17
    if level < 2:
        # Where the render has come away and shows the brick.
        brick = look("deck", 0x9C5A44)
        rng = np.random.default_rng(5)
        for k, z, w, h in ((-3, 0.26, 0.05, 0.045), (1, 0.21, 0.07, 0.03), (3, 0.5, 0.04, 0.05), (-1, 1.02, 0.045, 0.03)):
            a = -math.pi / 2 + k * math.pi / 4
            c, s = math.cos(a), math.sin(a)
            rim = [(w * math.cos(t) * (0.7 + 0.5 * rng.random()), h * math.sin(t) * (0.7 + 0.5 * rng.random())) for t in np.arange(9) / 9 * math.tau]
            ring = [((face(z + v) + 0.0012) * c - s * u, (face(z + v) + 0.0012) * s + c * u, z + v) for u, v in rim]
            parts.append(kit.solid(ring, [tuple(range(9))], brick))
        # A plank door under a stone arch, and slits for the stair.
        door, iron = look("post", 0x4D5B66), look("rusty", 0x3B3F45)
        top = [(0.062 * math.cos(t), 0.4 + 0.062 * math.sin(t)) for t in np.linspace(0, math.pi, sides(9, 5))]
        lean = lambda x, z, out=0.0: (x, -face(z) - out, z)
        outline = [(0.062, 0.166), *top, (-0.062, 0.166)]
        parts.append(kit.solid([lean(x, z, 0.004) for x, z in outline], [tuple(range(len(outline)))], door))
        wide = [(0.078, 0.158), *[(x * 1.27, 0.4 + (z - 0.4) * 1.27) for x, z in top], (-0.078, 0.158)]
        parts.append(crisp(kit.skin([[lean(x, z, -0.01) for x, z in wide], [lean(x, z, 0.012) for x, z in wide], [lean(x, z, 0.012) for x, z in outline], [lean(x, z, 0.0) for x, z in outline]], stone, closed=False), 30))
        parts.append(timber((-0.07, -0.268, 0.138), (0.07, -0.268, 0.138), 0.07, 0.034, stone, soft=0.14, rough=0.02, rows=3))
        if level == 0:
            for x in (-0.037, -0.0125, 0.0125, 0.037):
                parts.append(timber(lean(x, 0.168, 0.0045), lean(x, 0.45 if abs(x) < 0.02 else 0.438, 0.0045), 0.0022, 0.002, look("matt", 0x20262B), soft=0, rough=0, up=(0, 1, 0), rows=2))
            for z in (0.215, 0.375):
                parts.append(timber(lean(-0.055, z, 0.0065), lean(0.032, z, 0.0065), 0.004, 0.014, iron, soft=0, rough=0, rows=2))
            parts.append(pipe(circle(lean(0.04, 0.29, 0.01), 0.0115, 10, (0, 1, 0)), 0.0032, iron, 5, closed=True))
        for k, z in ((0, 0.76), (2, 0.58), (-2, 1.0), (4, 0.86)):
            a = -math.pi / 2 + k * math.pi / 4
            c, s = math.cos(a), math.sin(a)
            r = face(z)
            parts.append(kit.box((r * c, r * s, z), (0.008, 0.028, 0.088), look("cabin", 0x24343C), 0, turn=(0, 0, math.degrees(a))))
            for u, v, wu, wv in ((0, 0.051, 0.052, 0.014), (0, -0.051, 0.058, 0.014), (0.0205, 0, 0.013, 0.09), (-0.0205, 0, 0.013, 0.09)):
                parts.append(kit.box((r * c - s * u, r * s + c * u, z + v), (0.018, wu, wv), stone, 0, turn=(0, 0, math.degrees(a))))
    # The gallery's rail, crossed between its posts.
    corners = [np.array(p) for p in eight(0.284, 1.3)]
    up = np.array((0, 0, 0.188))
    for k, p in enumerate(corners):
        q = corners[(k + 1) % 8]
        parts.append(pipe([p, p + up * 1.03], 0.0068, dark, 6))
        parts.append(pipe([p + up, q + up], 0.0062, dark, 5))
        if level < 2:
            parts.append(pipe([p + up * 0.14, q + up * 0.14], 0.0038, dark, 4))
            parts.append(pipe([p + up * 0.14, q + up], 0.0034, dark, 4))
            parts.append(pipe([q + up * 0.14, p + up], 0.0034, dark, 4))
    parts.append(courses([(0.15, 1.306), (0.15, 1.326), (0.136, 1.332), (0.136, 1.345), (0.09, 1.347)], dark))
    parts.append(lathe([(0.05, 1.347), (0.066, 1.36), (0.076, 1.4), (0.0785, 1.422), (0.076, 1.444), (0.066, 1.484), (0.05, 1.497)] if level else [(0.052, 1.347), (0.066, 1.362), (0.06, 1.366), (0.072, 1.384), (0.066, 1.388), (0.077, 1.408), (0.08, 1.422), (0.077, 1.436), (0.066, 1.456), (0.072, 1.46), (0.06, 1.478), (0.066, 1.482), (0.05, 1.497)], look("night", RED_LAMP), 20, 20))
    if level < 2:
        parts.append(courses([(0.127, 1.345), (0.127, 1.508)], look("pane", 0xE9D6CE)))
        for a, b in zip(eight(0.128, 1.342), eight(0.128, 1.51)):
            parts.append(pipe([a, b], 0.0055, dark, 5))
    parts.append(courses([(0.12, 1.503), (0.168, 1.505), (0.172, 1.512), (0.166, 1.521), (0.13, 1.545), (0.085, 1.6), (0.045, 1.66), (0.022, 1.69)], look("rusty", 0x5E8577)))
    parts.append(lathe([(0.024, 1.684), (0.03, 1.694), (0.024, 1.706), (0.01, 1.712), (0.007, 1.76), (0.001, 1.762)], dark, 10))
    if level < 2:
        # A vane, and a panel on the rail that keeps the lamp's battery full.
        vane = [(-0.075, 1.735), (-0.05, 1.748), (0.02, 1.744), (0.06, 1.762), (0.06, 1.722), (0.02, 1.739), (-0.05, 1.733)]
        parts.append(kit.loft([[(x * 0.8, x * 0.6 + off, z) for x, z in vane] for off in (-0.0015, 0.0015)], dark))
        parts.append(kit.box((0.215, -0.215, 1.545), (0.012, 0.15, 0.1), look("glass", 0x1D2B45), 0, turn=(0, 48, -45)))
        parts.append(pipe([(0.2, -0.2, 1.47), (0.212, -0.212, 1.54)], 0.0055, dark, 5))
    parts += kit.place(rung_ladder(0.0, 0.248, 0.1, 1.42, 0.046, 0.066, dark, hoops=True), turn=(0, 0, -45))
    return parts


# ---------- Afloat: the waterline is z = 0 ----------

BUOY_RED, BUOY_GREEN, ORANGE, YELLOW = 0xCF4A44, 0x3F9266, 0xE8823C, 0xF0C65A


def slats(at, size, thick, material):
    """Three plates through each other, that send radar back to where it came from."""
    return [kit.box(at, tuple(thick if i == k else size for i in range(3)), material, 0) for k in range(3)]


def marker_lamp(z, light, level):
    """A buoy's lamp: a dark foot, a ribbed lens that shows after dark, spikes that keep the gulls off it. The lens that is lit goes round
    another that is not, which is seen between the flashes."""
    dark = look("rusty", 0x3E4248)
    parts = [lathe([(0.026, z), (0.036, z + 0.004), (0.036, z + 0.024), (0.028, z + 0.028)], dark, 14, 30)]
    lens = [(0.026, z + 0.028), (0.03, z + 0.034), (0.0275, z + 0.04), (0.031, z + 0.047), (0.0275, z + 0.054), (0.029, z + 0.06), (0.018, z + 0.07), (0.001, z + 0.073)] if level == 0 else [(0.028, z + 0.028), (0.03, z + 0.05), (0.001, z + 0.073)]
    parts += on("flash", lathe(lens, look("night", light), 14, 30))
    parts.append(lathe([(r * 0.9, h - 0.002) for r, h in lens], look("glass", kit.blend(light, 0x20262B, 0.45)), 12, 30))
    if level == 0:
        parts += [pipe([(0.032 * math.cos(a), 0.032 * math.sin(a), z + 0.024), (0.036 * math.cos(a), 0.036 * math.sin(a), z + 0.095)], (0.0022, 0.001), dark, 3) for a in np.arange(5) / 5 * math.tau]
    return parts


def channel_can(level):
    """The red buoy: a flat-topped drum of a hull with a square cage on it, the can that marks this side of the channel, and its lamp."""
    red, dark, growth = look("rusty", BUOY_RED), look("rusty", 0x5A3A36), look("rubber", 0x2B2A2C)
    parts = [lathe([(0.0, -0.17), (0.2, -0.17), (0.28, -0.12), (0.298, -0.08), (0.3, 0.05), (0.3, 0.088)], red, 36, 30)]
    parts.append(lathe([(0.3, 0.084), (0.314, 0.088), (0.32, 0.1), (0.314, 0.112), (0.3, 0.116)], growth, 36, 50))
    parts.append(lathe([(0.3, 0.112), (0.299, 0.135), (0.29, 0.152), (0.262, 0.166), (0.0, 0.176)], red, 36, 30))
    parts.append(weed(round_of(0.3), z=-0.02, high=0.055, seed=4, deep=0.1))
    legs = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    at = lambda sx, sy, z: np.array((sx * (0.165 - 0.105 * (z - 0.16) / 0.68), sy * (0.165 - 0.105 * (z - 0.16) / 0.68), z))
    # Angle iron: each leg two flats at right angles.
    for sx, sy in legs:
        a, b = at(sx, sy, 0.16), at(sx, sy, 0.85)
        parts.append(timber(a, b, 0.026, 0.006, red, soft=0, rough=0, rows=2, up=(0, sy, 0)))
        parts.append(timber(a + (sx * -0.0, 0, 0), b, 0.006, 0.026, red, soft=0, rough=0, rows=2, up=(0, sy, 0)) if level < 2 else timber(a, b, 0.02, 0.02, red, soft=0, rough=0, up=(0, sy, 0)))
    for k in range(4):
        p, q = legs[k], legs[(k + 1) % 4]
        for z in (0.38, 0.6) if level < 2 else (0.45,):
            parts.append(timber(at(*p, z), at(*q, z), 0.005, 0.022, red, soft=0, rough=0, rows=2))
        if level < 2:
            parts.append(timber(at(*p, 0.2), at(*q, 0.37), 0.004, 0.015, red, soft=0, rough=0, rows=2))
            parts.append(timber(at(*q, 0.2), at(*p, 0.37), 0.004, 0.015, red, soft=0, rough=0, rows=2))
            parts.append(timber(at(*p, 0.61), at(*q, 0.82), 0.004, 0.013, red, soft=0, rough=0, rows=2))
    parts += slats((0, 0, 0.7), 0.13, 0.004, look("metal", 0x9DA0A2)) if level < 2 else []
    parts.append(kit.box((0, 0, 0.842), (0.17, 0.17, 0.014), red, 0))
    # The can, with ribs down it.
    n = sides(40, 8)
    a = np.arange(n) / n * math.tau
    wave = np.where(np.arange(n) % 4 < 2, 0.1, 0.0935) if level == 0 else np.full(n, 0.098)
    rows = [np.stack([r * np.cos(a), r * np.sin(a), np.full(n, z)], -1) for r, z in ((wave * 0.98, 0.85), (wave, 0.868), (wave, 1.0), (wave * 0.98, 1.016), (np.full(n, 0.002), 1.02))]
    parts.append(crisp(kit.skin(rows, red), 30))
    parts += marker_lamp(1.018, RED_LAMP, level)
    if level < 2:
        for side in (-1, 1):
            parts.append(pipe(curve([(side * 0.235, -0.03, 0.166), (side * 0.235, -0.028, 0.2), (side * 0.235, 0.0, 0.217), (side * 0.235, 0.028, 0.2), (side * 0.235, 0.03, 0.166)], sides(3, 1)), 0.0095, red, 7))
        parts.append(lathe([(0.062, 0.168), (0.062, 0.184), (0.056, 0.188), (0.001, 0.19)], dark, 18, 30, at=(0.0, -0.16, 0)))
        parts += bolts([(0.05 * math.cos(t), -0.16 + 0.05 * math.sin(t), 0.187) for t in np.arange(8) / 8 * math.tau], 0.006, 0.006, dark)
    return parts


def channel_cone(level):
    """The green buoy: a hull that slopes up to a round cage on three legs, with a bell in it that the sea rings, and a cone on top."""
    green, bronze, dark = look("rusty", BUOY_GREEN), look("metal", 0x8C7440), look("rusty", 0x33463C)
    parts = [lathe([(0.0, -0.17), (0.12, -0.17), (0.24, -0.1), (0.29, -0.04), (0.3, 0.0), (0.297, 0.045), (0.282, 0.075), (0.24, 0.118), (0.215, 0.15), (0.208, 0.176), (0.2, 0.182), (0.0, 0.186)], green, 28, 28)]
    parts.append(weed(lambda a, out: ((0.3 + out) * math.cos(a), (0.3 + out) * math.sin(a)), z=-0.02, high=0.05, seed=14, deep=0.08))
    if level < 2:
        parts.append(lathe([(0.3, 0.01), (0.3085, 0.014), (0.3085, 0.024), (0.298, 0.03)], green, 28, 30))
    leg = lambda k, z: np.array(((0.185 - 0.125 * (z - 0.18) / 0.67) * math.cos(k * math.tau / 3 + 0.5), (0.185 - 0.125 * (z - 0.18) / 0.67) * math.sin(k * math.tau / 3 + 0.5), z))
    for k in range(3):
        parts.append(pipe([leg(k, 0.17), leg(k, 0.85)], 0.0135, green, 9))
        if level < 2:
            parts.append(lathe([(0.03, 0.183), (0.03, 0.192), (0.015, 0.195)], green, 10, at=(leg(k, 0.18)[0], leg(k, 0.18)[1], 0)))
    for z in (0.34, 0.5, 0.66, 0.8) if level < 2 else (0.42, 0.66):
        parts.append(pipe(circle((0, 0, z), np.linalg.norm(leg(0, z)[:2]) + 0.004, sides(20, 7)), 0.0072 if level < 2 else 0.011, green, 5, closed=True))
    if level < 2:
        # The bell hangs from a bar; four clappers swing against it.
        parts.append(pipe([leg(0, 0.575), leg(1, 0.575)], 0.007, green, 6))
        parts.append(pipe([leg(2, 0.575), (leg(0, 0.575) + leg(1, 0.575)) / 2], 0.007, green, 6))
        parts.append(lathe([(0.079, 0.4), (0.083, 0.404), (0.0765, 0.418), (0.064, 0.45), (0.058, 0.495), (0.05, 0.525), (0.03, 0.542), (0.012, 0.548), (0.012, 0.575)], bronze, 22, 40))
        parts.append(lathe([(0.075, 0.402), (0.05, 0.5), (0.0, 0.52)], dark, 14, 40))
        for k in range(3):
            a = k * math.tau / 3 + 0.5 + math.pi / 3
            c, s = math.cos(a), math.sin(a)
            parts.append(pipe([(0.088 * c, 0.088 * s, 0.6), (0.106 * c, 0.106 * s, 0.43)], 0.0042, dark, 5))
            parts.append(kit.ball((0.1 * c, 0.1 * s, 0.42), 0.0145, dark, 1))
        # Panels that charge its lamp.
        for k in range(3):
            a = k * math.tau / 3 + 0.5 + math.pi / 3
            c, s = math.cos(a), math.sin(a)
            parts.append(kit.box((0.082 * c, 0.082 * s, 0.735), (0.007, 0.085, 0.1), look("glass", 0x1D2B45), 0, turn=(0, -14, math.degrees(a))))
    parts.append(lathe([(0.066, 0.846), (0.066, 0.858), (0.03, 0.86), (0.03, 0.868), (0.103, 0.87), (0.105, 0.876), (0.022, 1.012), (0.02, 1.02), (0.0, 1.021)], green, 26, 28))
    parts += marker_lamp(1.018, GREEN_LAMP, level)
    if level < 2:
        for a in (0.2, 2.3, 4.4):
            c, s = math.cos(a), math.sin(a)
            parts.append(pipe(circle((0.245 * c, 0.245 * s, 0.135), 0.03, sides(12, 6), (-s, c, 0)), 0.0085, green, 6, closed=True))
    return parts


def mooring_eye(z, material, level, size=0.03):
    """The swivel on top of a mooring buoy, with a ring through its eye fallen to one side."""
    parts = [lathe([(0.034, z - 0.006), (0.034, z + 0.006), (0.014, z + 0.01), (0.012, z + 0.03)], material, 14, 30)]
    parts.append(pipe(circle((0, 0, z + 0.044), 0.0175, sides(12, 6), (0, 1, 0)), 0.0066, material, 6, closed=True))
    if level < 2:
        parts.append(pipe(circle((0.004, 0.0, z + 0.044 + size * 0.85), size, sides(16, 7), (1, 0.2, 0.25)), 0.0062, material, 6, closed=True))
    return parts


def mooring_ball(level):
    """A round mooring buoy of moulded plastic with a white belt and the seam of its two halves."""
    skin, white, iron = look("matt", ORANGE), look("matt", 0xF4EFE4), look("rusty", 0x4A4E55)
    r, mid = 0.158, 0.052
    ring = lambda t: (r * math.cos(t), mid + r * 0.97 * math.sin(t))
    parts = [lathe([ring(t) for t in np.linspace(-1.3, 0.18, sides(8, 4))], skin, 30, 60)]
    parts.append(lathe([ring(0.18), (ring(0.18)[0] + 0.002, ring(0.18)[1] + 0.001), (ring(0.32)[0] + 0.002, ring(0.32)[1]), (ring(0.45)[0] + 0.002, ring(0.45)[1] - 0.001), ring(0.45)], white, 30, 60))
    parts.append(lathe([ring(t) for t in np.linspace(0.45, 1.36, sides(7, 3))] + [(0.0, mid + r * 0.96)], skin, 30, 60))
    if level == 0:
        parts.append(pipe(circle((0, 0, mid + 0.002), r + 0.0005, 34), 0.0032, skin, 5, closed=True))
    parts.append(weed(lambda a, out: ((0.151 + out) * math.cos(a), (0.151 + out) * math.sin(a)), z=-0.015, high=0.03, seed=24, deep=0.06))
    return parts + mooring_eye(mid + r * 0.965, iron, level)


def mooring_cask(level):
    """A steel mooring buoy like a cask: a rubbing band round it and a bar right through from the chain below to the eye above."""
    paint, white, iron = look("rusty", ORANGE), look("rusty", 0xF4EFE4), look("rusty", 0x4A4E55)
    parts = [lathe([(0.0, -0.13), (0.1, -0.13), (0.15, -0.105), (0.158, -0.08), (0.158, 0.05)], paint, 30, 30)]
    parts.append(lathe([(0.158, 0.05), (0.158, 0.102)], white, 30))
    parts.append(lathe([(0.158, 0.102), (0.158, 0.165), (0.15, 0.186), (0.13, 0.196), (0.05, 0.203), (0.0, 0.204)], paint, 30, 34))
    parts.append(lathe([(0.157, 0.116), (0.168, 0.12), (0.172, 0.13), (0.168, 0.14), (0.157, 0.144)], look("rubber", 0x2B2A2C), 30, 50))
    parts.append(weed(round_of(0.158), z=-0.015, high=0.05, seed=34, deep=0.08))
    if level < 2:
        parts.append(lathe([(0.056, 0.2), (0.056, 0.21), (0.02, 0.212)], iron, 16, 30))
        for a in (0.9, 0.9 + math.pi):
            c, s = 0.1 * math.cos(a), 0.1 * math.sin(a)
            parts.append(pipe([(c - 0.026, s, 0.196), (c - 0.022, s, 0.222), (c + 0.022, s, 0.222), (c + 0.026, s, 0.196)], 0.0058, iron, 6))
    parts += bolts([(0.045 * math.cos(t), 0.045 * math.sin(t), 0.21) for t in np.arange(6) / 6 * math.tau], 0.006, 0.006, iron)
    return parts + mooring_eye(0.214, iron, level, 0.026)


def mooring_pear(level):
    """A blown-up yellow buoy shaped like a pear, its ribbed neck tied off with the line that boats pick up."""
    skin, white, yarn = look("matt", YELLOW), look("matt", 0xF4EFE4), look("cloth", 0x3E5E78)
    shape = [(0.0, -0.12), (0.075, -0.112), (0.125, -0.078), (0.152, -0.025), (0.158, 0.03)]
    parts = [lathe(shape, skin, 28, 60), lathe([(0.158, 0.03), (0.1595, 0.032), (0.1565, 0.078), (0.154, 0.08)], white, 28, 60)]
    parts.append(lathe([(0.154, 0.08), (0.138, 0.118), (0.108, 0.155), (0.074, 0.185), (0.052, 0.205), (0.044, 0.222), (0.05, 0.226), (0.05, 0.236), (0.042, 0.24), (0.047, 0.246), (0.047, 0.256), (0.038, 0.262), (0.034, 0.282), (0.02, 0.292), (0.0, 0.294)], skin, 28, 50))
    parts.append(weed(round_of(0.154), z=-0.015, high=0.03, seed=44, deep=0.06))
    if level < 2:
        parts.append(kit.place([turns(0.047, 0.0, 2.6, 0.0065, yarn)], (0, 0, 0.206))[0])
        loop = [(0.05, 0.0, 0.225), (0.085, 0.02, 0.232), (0.125, 0.045, 0.17), (0.158, 0.075, 0.075), (0.175, 0.1, 0.008), (0.2, 0.14, -0.012), (0.17, 0.2, -0.014), (0.1, 0.215, -0.012)]
        parts.append(laid(curve(loop), 0.0065, yarn, bend=0.035))
        parts.append(kit.ball((0.075, 0.222, 0.0), 0.024, white, 2 if level == 0 else 1))
    return parts


# ---------- The lines of the co-op's boats ----------

def cleat(at, turn, size, material):
    """A horn cleat on its foot, lying along x before it is turned."""
    parts = [timber((-0.55 * size, 0, 0.003), (0.55 * size, 0, 0.003), 0.36 * size, 0.006, material, soft=0.3, rough=0, rows=2)]
    for s in (-1, 1):
        parts.append(pipe([(s * 0.3 * size, 0, 0.004), (s * 0.24 * size, 0, 0.33 * size)], (0.12 * size, 0.085 * size), material, 7))
    horn = [(-1, 0.3), (-0.92, 0.36), (-0.6, 0.37), (-0.2, 0.36), (0.2, 0.36), (0.6, 0.37), (0.92, 0.36), (1, 0.3)]
    parts.append(pipe([(x * size, 0, z * size) for x, z in horn], [0.03 * size, 0.06 * size, 0.085 * size, 0.1 * size, 0.1 * size, 0.085 * size, 0.06 * size, 0.03 * size], material, 7))
    return kit.place(parts, at, (0, 0, turn))


def lacing(size, thick, turn, at, yarn, laps=2):
    """Turns of a line crossed over the horns of a cleat."""
    path = []
    for lap in range(laps):
        for k in range(sides(16, 8)):
            t = k / sides(16, 8) * math.tau
            path.append((0.55 * size * math.sin(t), 0.27 * size * math.sin(2 * t), 0.3 * size + thick * (0.5 + 1.2 * lap) + thick * 1.1 * math.cos(t) ** 2))
    path.append((0.1 * size, 0.2 * size, 0.28 * size))
    return kit.place([laid(path, thick, yarn, bend=0.02)], at, (0, 0, turn))


def boat_line(level, long, high, sag, color, turn):
    """A line from a cleat on a jetty's rail to one on a boat's, hanging in between; the rope and the boat's end have bones of their own."""
    iron, yarn = look("rusty", 0x5A5C5E), look("cloth", color)
    size, thick, over = 0.042, 0.0078, 0.02
    parts = cleat((0, 0, 0), turn, size, iron) + lacing(size, thick, turn, (0, 0, 0), yarn)
    # The rest of the line lies dropped on the rail and hangs down inside it.
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    if level < 2:
        fall = [(0.02 * c, 0.02 * s, 0.012), (0.075 * c, 0.075 * s, 0.009), (0.12 * c - 0.012 * s, 0.12 * s + 0.012 * c, 0.009), (0.15 * c + 0.012 * s, 0.15 * s - 0.012 * c, 0.009), (0.2 * c, 0.2 * s, 0.009)]
        parts.append(laid(curve(fall), thick, yarn, bend=0.03))
    steps = sides(20, 7)
    hang = [(long * t, 0.0, over + high * t - sag * 4 * t * (1 - t)) for t in np.linspace(0, 1, steps + 1)]
    parts += on("line", laid(hang, thick, yarn, bend=0.05))
    aboard = cleat((0, 0, 0), turn, size, iron) + lacing(size, thick, turn, (0, 0, 0), yarn)
    parts += on("aboard", *kit.place(aboard, (long, 0, high)))
    return parts


# ---------- What is baked ----------

def made(name, build, *more, triangles=PLENTY, **how):
    """What bakes one model; `more` goes to its builder."""
    return name, lambda: bake(name, lambda level: build(level, *more), triangles, **how)


def hung(name, build):
    """One that hangs or stands over the water. Its nought is lifted out of the deep, since how much of a model is drawn goes by how
    high it reaches over that."""
    return name, lambda: bake(name, lambda level: kit.place(build(level), (0, 0, -DEEP)), PLENTY, floor=None)


MADE = dict([
    made("dock-bollard-tee", bollard_tee, False),
    made("dock-bollard-hook", bollard_hook, False),
    made("dock-bollard-cannon", bollard_cannon, False),
    made("dock-bollard-bitt", bollard_bitt, False),
    made("dock-bollard-horn", bollard_horn, False),
    made("dock-bollard-tee-tied", bollard_tee, True),
    made("dock-bollard-cannon-tied", bollard_cannon, True),
    made("dock-bollard-bitt-tied", bollard_bitt, True),
    made("dock-pile-cap", pile_cap),
    made("dock-pile-band", pile_band),
    made("dock-pile-raked", pile_raked),
    made("dock-pile-turns", pile_turns),
    made("dock-pile-hitch", pile_hitch),
    made("dock-coil-mat", coil_mat),
    made("dock-coil-stack", coil_stack),
    made("dock-coil-heap", coil_heap),
    hung("dock-fender-tyre", fender_tyre),
    hung("dock-fender-log", fender_log),
    hung("dock-fender-jetty", fender_jetty),
    hung("dock-ladder-quay", ladder_quay),
    hung("dock-ladder-jetty", ladder_jetty),
    hung("dock-edge-long", edge_long),
    hung("dock-edge-scarfed", edge_scarfed),
    hung("dock-edge-end", edge_end),
    made("dock-lifebuoy-box", lifebuoy_box),
    made("dock-lifebuoy-line", lifebuoy_line),
    made("dock-light-green", light_green),
    made("dock-light-red", light_red),
    made("dock-channel-can", channel_can, floor=None, bones=("root", "flash")),
    made("dock-channel-cone", channel_cone, floor=None, bones=("root", "flash")),
    made("dock-mooring-ball", mooring_ball, floor=None),
    made("dock-mooring-cask", mooring_cask, floor=None),
    made("dock-mooring-pear", mooring_pear, floor=None),
    made("dock-line-bow", boat_line, 0.79, 0.12, 0.05, PALE_ROPE, 20, floor=None, bones=("root", "line", "aboard")),
    made("dock-line-stern", boat_line, 0.7, 0.04, 0.085, 0xB8A078, -20, floor=None, bones=("root", "line", "aboard")),
])

if __name__ == "__main__":
    main(MADE)
