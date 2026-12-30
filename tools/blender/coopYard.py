"""Bakes the gear of the fishermen's co-op and the boatyard for the 3D street view.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/coopYard.py -- [names]

Where each stands is in apps/client/src/drive/coopYard.ts. Sizes follow apps/client/src/city/coopArt.ts, which draws the
same things from above: the middle of a model is the middle of the tiles its gear fills. Everything is built for each
level of detail to the count of triangles it needs there, so nothing is thinned.
"""
import math
import random
import sys
from contextlib import contextmanager
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Euler

import kit
from dockyard import bake, curve, look, main, on, sides, words

# No level is ever over this many triangles.
AS_BUILT = (10**6,) * 3
# How far a line may stray from its true shape at each level of detail, and the least half of its thickness there.
STRAY, LEAST = (0.0012, 0.006, 0.022), (0.0, 0.0048, 0.011)
# Edges sharper than these many degrees are creased: on what is cut or folded, and on what is round.
CUT, ROUND = 34, 75
UP = (0.0, 0.0, 1.0)

STEEL, GALV, BLACK, ROPE, WHITE = 0x3F434B, 0xAEB4B8, 0x25272C, 0xC9AB76, 0xF1EDE2


# ---------- Building ----------

def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smooth(*knots):
    """A smooth line through (place, value) pairs that never swings past them."""
    xs, ys = np.array(knots, float).T
    wide, slope = np.diff(xs), np.diff(ys) / np.diff(xs)
    lean = np.array([slope[0], *(2 * a * b / (a + b) if a * b > 0 else 0.0 for a, b in zip(slope, slope[1:])), slope[-1]])

    def value(x):
        x = np.clip(x, xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x, side="right") - 1, 0, len(wide) - 1)
        t = (x - xs[i]) / wide[i]
        return ys[i] * (1 + 2 * t) * (1 - t) ** 2 + lean[i] * wide[i] * t * (1 - t) ** 2 + ys[i + 1] * t * t * (3 - 2 * t) + lean[i + 1] * wide[i] * t * t * (t - 1)
    return value


def fewest(path, stray):
    """Which points of a line are needed to keep within `stray` of it."""
    keep, spans = {0, len(path) - 1}, [(0, len(path) - 1)]
    while spans:
        a, b = spans.pop()
        if b - a < 2:
            continue
        chord, between = path[b] - path[a], path[a + 1:b]
        along = np.clip((between - path[a]) @ chord / max(chord @ chord, 1e-12), 0, 1)
        off = np.linalg.norm(between - path[a] - along[:, None] * chord, axis=1)
        k = int(off.argmax())
        if off[k] > stray:
            keep.add(a + 1 + k)
            spans += [(a, a + 1 + k), (a + 1 + k, b)]
    return sorted(keep)


def arc(middle, radius, start, stop, n, plane="xz"):
    """Points on part of a circle, its angles in degrees."""
    a = np.radians(np.linspace(start, stop, n))
    out = np.zeros((n, 3))
    out[:, "xyz".index(plane[0])], out[:, "xyz".index(plane[1])] = radius * np.cos(a), radius * np.sin(a)
    return out + middle


def loop(wide, deep, corner, k=3, cuts=1):
    """A rectangle with rounded corners about nought, as (x, y) from its right side round to the left; its straight sides are
    cut into so many lengths, as a long face mostly hidden behind something is taken for hidden altogether."""
    if corner <= 0 or k < 1:
        x, y = wide / 2, deep / 2
        return np.array([(x, -y), (x, y), (-x, y), (-x, -y)])
    out = []
    for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for a in np.linspace(0, math.pi / 2, k + 1):
            turn = i * math.pi / 2 + a
            out.append((sx * (wide / 2 - corner) + corner * math.cos(turn), sy * (deep / 2 - corner) + corner * math.sin(turn)))
    out = np.array(out)
    if cuts > 1:
        ends = np.roll(out, -1, 0)
        out = np.array([a + (b - a) * t for i, (a, b) in enumerate(zip(out, ends)) for t in (np.arange(cuts) / cuts if i % (k + 1) == k else (0.0,))])
    return out


class Pile:
    """The shapes of one model at one level of detail, gathered by paint, by the bone they follow and by how they crease."""

    def __init__(self, level):
        self.level, self.heaps, self.more = level, {}, []
        self.stand, self.bone = np.eye(4), "root"

    @contextmanager
    def put(self, at=(0, 0, 0), turn=(0, 0, 0), grow=1.0):
        """What is built meanwhile is grown, turned (degrees about x, then y, then z) and moved."""
        before = self.stand
        move = np.eye(4)
        move[:3, :3] = np.array(Euler([math.radians(a) for a in turn]).to_matrix()) * np.broadcast_to(grow, 3)
        move[:3, 3] = at
        self.stand = before @ move
        yield
        self.stand = before

    @contextmanager
    def follow(self, bone):
        """What is built meanwhile follows a bone."""
        before, self.bone = self.bone, bone
        yield
        self.bone = before

    @contextmanager
    def aim(self, at, way):
        """What is built meanwhile stands on `at` with its height along `way`."""
        before, w = self.stand, unit(way)
        side = unit(np.cross(UP, w)) if abs(w[2]) < 0.99 else np.array((1.0, 0.0, 0.0))
        move = np.eye(4)
        move[:3, :3], move[:3, 3] = np.stack([side, np.cross(w, side), w], 1), at
        self.stand = before @ move
        yield
        self.stand = before

    def add(self, points, faces, paint, edge=CUT, way=None):
        """Adds a shape. A closed one is turned outside out; an open one to face `way`."""
        points = np.asarray(points, float).reshape(-1, 3) @ self.stand[:3, :3].T + self.stand[:3, 3]
        corners = np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)])
        a, b, c = (points[corners[:, i]] - points.mean(0) for i in range(3))
        cross = np.cross(b - a, c - a)
        out = np.einsum("nd,nd->", a, cross) if way is None else (cross.sum(0) @ self.stand[:3, :3] @ np.asarray(way, float))
        if out < 0:
            faces = [tuple(f)[::-1] for f in faces]
        heap = self.heaps.setdefault((paint.name, self.bone, edge), [paint, [], [], 0])
        heap[1].append(points)
        heap[2] += [tuple(int(i) + heap[3] for i in f) for f in faces]
        heap[3] += len(points)

    def parts(self):
        """Everything as Blender objects."""
        out = list(self.more)
        for (_, bone, edge), (paint, points, faces, _) in self.heaps.items():
            mesh = bpy.data.meshes.new("part")
            mesh.from_pydata(np.concatenate(points).tolist(), [], faces)
            mesh.materials.append(paint)
            mesh.shade_smooth()
            mesh.set_sharp_from_angle(angle=math.radians(edge))
            part = bpy.data.objects.new("part", mesh)
            bpy.context.scene.collection.objects.link(part)
            out += on(bone, part)
        return out

    def loft(self, rings, paint, edge=CUT, caps=True, closed=True, way=None):
        """A skin over rows of equally many points, closed round or left open like a sheet."""
        rings = np.asarray(rings, float)
        rows, n = rings.shape[:2]
        faces = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(rows - 1) for i in range(n if closed else n - 1)]
        if caps and closed:
            faces += [tuple(range(n))[::-1], tuple(range((rows - 1) * n, rows * n))]
        self.add(rings, faces, paint, edge, way)

    def sheet(self, grid, paint, way, edge=ROUND):
        """A sheet over a grid of points."""
        self.loft(grid, paint, edge, False, False, way)

    def sweep(self, path, section, paint, up=UP, edge=CUT, scale=None):
        """A bar of any section, (to its left, up) points, along a path; `scale` is its size at every point of that."""
        path, section = np.asarray(path, float), np.asarray(section, float)
        scale = np.ones(len(path)) if scale is None else np.broadcast_to(scale, len(path))
        keep = fewest(np.concatenate([path, scale[:, None] * np.abs(section).max()], 1), STRAY[self.level])
        path, scale = path[keep], scale[keep]
        ahead = unit(np.gradient(path, axis=0))
        left = unit(np.cross(up, ahead))
        over = np.cross(ahead, left)
        self.loft(path[:, None] + scale[:, None, None] * (section[None, :, :1] * left[:, None] + section[None, :, 1:] * over[:, None]), paint, edge)

    def beam(self, a, b, wide, high, paint, up=UP, chamfer=0.0):
        """A squared timber or bar from one place to another, its long edges taken off up close."""
        if self.level > 0 or chamfer <= 0:
            section = loop(wide, high, 0)
        else:
            section = loop(wide, high, chamfer, 1)
        self.sweep([a, b], section, paint, up if abs(unit(np.subtract(b, a)) @ np.asarray(up)) < 0.98 else (1.0, 0.0, 0.0))

    def pipe(self, path, radius, paint, n=8, closed=False, edge=ROUND, keep=None):
        """A round bar along a path, its radius one number or one for every point."""
        path = np.asarray(path, float)
        radius = np.maximum(np.broadcast_to(radius, len(path)).astype(float), LEAST[self.level])
        if closed:
            keep = range(0, len(path), max(1, round(len(path) / sides(len(path), 5))))
        else:
            keep = fewest(np.concatenate([path, radius[:, None]], 1), STRAY[self.level]) if keep is None else keep
        path, radius = path[list(keep)], radius[list(keep)]
        n = sides(n, 3)
        ahead = unit(np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0))
        side = np.cross(ahead[0], UP if abs(ahead[0][2]) < 0.9 else (1.0, 0.0, 0.0))
        spin = np.arange(n) / n * math.tau
        rings = []
        for p, w, r in zip(path, ahead, radius):
            side = unit(side - w * (side @ w))
            rings.append(p + r * (np.cos(spin)[:, None] * side + np.sin(spin)[:, None] * np.cross(w, side)))
        if closed:
            # The last ring meets the first where their points lie nearest.
            turn = min(range(n), key=lambda k: np.linalg.norm(np.roll(rings[0], -k, 0) - rings[-1], axis=1).sum())
            rows = np.stack([*rings, np.roll(rings[0], -turn, 0)])
            self.loft(rows, paint, edge, caps=False)
        else:
            self.loft(rings, paint, edge)

    def slab(self, at, size, paint, corner=0.0, soft=0.0, turn=0.0, k=3, edge=CUT):
        """A block standing on `at`, its corners rounded and its upper and lower edges taken off by `soft`."""
        wide, deep, high = size
        k = (k, max(k // 2, 1), 0)[self.level]
        rows = [(0, 0), (0, high)] if soft <= 0 or self.level == 2 else [(soft, 0), (0, soft), (0, high - soft), (soft, high)]
        with self.put(at, (0, 0, turn)):
            self.loft([[(x, y, z) for x, y in loop(wide - 2 * i, deep - 2 * i, max(corner - i, 0.001) if corner > 0 else 0, k)] for i, z in rows], paint, edge)

    def lathe(self, profile, paint, at=(0, 0, 0), turn=(0, 0, 0), n=24, edge=CUT, exact=False):
        """A shape turned about its own z axis, (radius, height) from below."""
        n = n if exact else sides(n, 5)
        profile = np.asarray(profile, float)
        if self.level > 0 and len(profile) > 3:
            profile = profile[fewest(profile * self._growth(), STRAY[self.level])]
        a = np.arange(n) / n * math.tau
        with self.put(at, turn):
            self.loft([np.stack([max(r, 1e-4) * np.cos(a), max(r, 1e-4) * np.sin(a), np.full(n, z)], -1) for r, z in profile], paint, edge)

    def _growth(self):
        """How much larger what is being built comes out than it is told."""
        return float(np.linalg.norm(self.stand[:3, 0]))

    def ball(self, at, radius, paint, n=12, squash=(1, 1, 1), turn=(0, 0, 0)):
        """A ball or an egg."""
        rows = max(sides(n, 5) // 2 + 1, 3)
        with self.put(at, turn, squash):
            self.lathe([(radius * math.sin(a), -radius * math.cos(a)) for a in np.linspace(0, math.pi, rows + 1)], paint, n=n, edge=ROUND)

    def ring(self, at, radius, thick, paint, turn=(0, 0, 0), n=20, m=6):
        """A ring lying flat before it is turned."""
        with self.put(at, turn):
            self.pipe(arc((0, 0, 0), radius, 0, 360, n + 1, "xy")[:-1], thick, paint, m, closed=True)

    def bolts(self, places, paint, size=0.012, turn=(0, 0, 0)):
        """Hexagon heads, seen only up close."""
        if self.level > 0:
            return
        for at in places:
            self.lathe([(size, 0), (size, size * 0.9), (size * 0.8, size * 1.1)], paint, at, turn, 6, exact=True)

    def coil(self, at, radius, thick, turns, paint):
        """Rope laid down in rings, each turn over the last."""
        steps = sides(16, 8)
        a = np.arange(int(turns * steps) + 1) / steps * math.tau
        wander = radius * (1 + 0.05 * np.sin(a * 0.37) - 0.07 * (a / math.tau % 2 >= 1))
        path = np.stack([wander * np.cos(a), wander * np.sin(a), thick + a / math.tau * thick * 1.55], -1) + at
        self.pipe(path, thick, paint, 5)

    def netting(self, surface, across, along, wide, paint, way=(0, 0, 1), coarser=(1, 2.6, 7)):
        """Knotted netting over a surface: `surface(u, v)` gives its points for shares of the way across and along it, which
        `across` and `along` say how many half meshes there are of. From further off its meshes are so many times `coarser`."""
        far = coarser[self.level]
        across, along, wide = max(round(across / far), 4), max(round(along / far), 3), wide * far**0.87
        u, v = np.meshgrid(np.linspace(0, 1, across + 1), np.linspace(0, 1, along + 1), indexing="ij")
        spots = surface(u, v)
        facing = unit(np.cross(np.gradient(spots, axis=0), np.gradient(spots, axis=1)))
        for lean in (1, -1):
            for start in range(-along, across + along + 1):
                if (start - (0 if lean > 0 else along)) % 2:
                    continue
                j = np.arange(along + 1)
                i = start + lean * j
                inside = (i >= 0) & (i <= across)
                if inside.sum() < 2:
                    continue
                line, out = spots[i[inside], j[inside]], facing[i[inside], j[inside]]
                side = unit(np.cross(out, unit(np.gradient(line, axis=0)))) * wide / 2
                self.sheet(np.stack([line - side, line + side], 1), paint, way, 180)


def lit(color, k):
    """A colour with some white in it."""
    return kit.blend(color, 0xFFFFFF, k)


def dim(color, k):
    """A colour with some black in it."""
    return kit.blend(color, 0x14100E, k)


# ---------- Nets ----------

RIDGE, NET_COLORS = 1.56, (0x6F8456, 0xB8653C, 0x4D7F93)


def net_rack(level):
    """Three nets thrown over a rail of larch poles to dry, their floats hanging along the hems. It is built along x."""
    p, rng = Pile(level), random.Random(5)
    ends = np.linspace(-1.36, 1.36, 4)
    for i, x in enumerate(ends):
        for s in (-1, 1):
            a, b = np.array((x + 0.022 * s, 0.3 * s, 0.0)), np.array((x + 0.022 * s, -0.024 * s, RIDGE + 0.07 + 0.03 * ((i * 3 + s) % 3) / 2))
            t = np.linspace(0, 1, (9, 5, 3)[level])
            path = a + (b - a) * t[:, None] + np.stack([0.012 * np.sin(t * 5 + i + s), 0.006 * np.sin(t * 8 + i), 0 * t], -1)
            p.pipe(path, 0.03 - 0.009 * t + 0.0018 * np.sin(t * 19 + i), look("post", 0x8A6142 if s > 0 else 0x6B4A33), 9)
            if level == 0:
                # Stubs where twigs were trimmed off.
                for t0 in (0.28, 0.63):
                    at = a + (b - a) * (t0 + 0.05 * rng.random())
                    way = unit((rng.uniform(-1, 1), rng.uniform(-0.2, 1) * s, 0.4))
                    p.pipe([at, at + way * 0.036], [0.0085, 0.006], look("post", 0x6B4A33), 5)
        turns = 4 if level == 0 else 3
        a = np.linspace(0, turns * math.tau, turns * (8 if level == 0 else 5) + 1)
        p.pipe(np.stack([x + np.linspace(-0.032, 0.032, len(a)), 0.041 * np.cos(a), RIDGE - 0.01 + 0.047 * np.sin(a)], -1), 0.0072, look("cloth", ROPE), 5)
    t = np.linspace(0, 1, (19, 10, 7)[level])
    p.pipe(np.stack([-1.46 + 2.92 * t, 0.006 * np.sin(t * 9), RIDGE - 0.012 * np.abs(np.sin(t * math.pi * 3))], -1), 0.027 - 0.006 * t, look("plank", 0x8A6142), 9)
    for x0, x1 in ((ends[0], ends[1]), (ends[3], ends[2])):
        p.pipe([(x0, -0.27, 0.12), (x1, -0.05, RIDGE - 0.14)], [0.018, 0.014], look("post", 0x7A5840), 7)
    for i, color in enumerate(NET_COLORS):
        a, b = ends[i] + 0.06, ends[i + 1] - 0.06
        phase = i * 2.1 + 0.4
        back = 0.62 + 0.1 * math.sin(i * 2.3)

        def drape(u, v, a=a, b=b, phase=phase, back=back, lift=0.0):
            """The net from its short side behind, over the rail, down to its hem in front."""
            low = 0.36 + 0.1 * np.sin(u * 8 + phase) * u**0.5 + 0.05 * np.sin(u * 17 + phase)
            q = -back + v * (back + RIDGE - low)
            far, side = np.abs(q), np.where(q < 0, -1.0, 1.0)
            grown = np.clip(far / 1.2, 0, 1) ** 0.75
            fold = np.sin(u * 27 + phase + 0.9 * np.sin(q * 2.2 + phase)) + 0.55 * np.sin(u * 48 + phase * 3 + q * 1.4)
            swing = np.cos(u * 27 + phase + 0.9 * np.sin(q * 2.2 + phase))
            over = np.clip(far / 0.05, 0, math.pi / 2)
            y = side * (0.036 * np.sin(over) + 0.15 * np.clip(far - 0.05, 0, None) + (0.006 + 0.034 * grown) * (fold * 0.8 + 1.1) + lift)
            z = RIDGE + 0.03 * np.cos(over) - np.clip(far - 0.05, 0, None) + lift
            narrow = 1 - 0.13 * np.sin(np.clip(far / 1.25, 0, 1) * math.pi) - 0.04 * grown
            x = (a + b) / 2 + (u - 0.5) * (b - a) * narrow + (0.004 + 0.02 * grown) * swing
            return np.stack([x, np.where(q < 0, np.maximum(y, -0.36), np.minimum(y, 0.4)), z], -1)

        with p.follow(f"net{i}"):
            twine, dark = look("cloth", lit(color, 0.12)), look("cloth", dim(color, 0.35))
            p.netting(drape, 28, 31, 0.006, twine)
            # It is doubled back over the rail, and right on it nothing shows through.
            v0 = back / (back + RIDGE - 0.4)

            def doubled(u, v, drape=drape, v0=v0, phase=phase):
                return drape(u, v0 + (v - 0.45) * (0.24 + 0.09 * np.sin(u * 9 + phase)), lift=0.007)

            p.netting(doubled, 24, 7, 0.0064, twine)
            u, v = np.meshgrid(np.linspace(0, 1, (25, 9, 5)[level]), v0 + np.linspace(-0.034, 0.03, (7, 5, 3)[level]), indexing="ij")
            p.sheet(drape(u, v, lift=0.002), dark, UP, 180)
            t = np.linspace(0, 1, (33, 17, 9)[level])
            hem = drape(t, np.ones_like(t))
            p.pipe(hem, 0.0065, look("cloth", ROPE), 5)
            p.pipe(drape(t, np.zeros_like(t)), 0.0065, look("cloth", ROPE), 5)
            for k in range(7):
                u0 = 0.04 + 0.92 * k / 6
                at, near = drape(np.array(u0), np.array(1.0)), drape(np.array(u0 + 0.01), np.array(1.0))
                turn = math.degrees(math.atan2(near[1] - at[1], near[0] - at[0]))
                cork = look("gloss", 0xE8823C if k % 2 == 0 else 0xF0C65A)
                with p.put(at, (0, 90, turn)):
                    p.lathe([(0.014, -0.052), (0.035, -0.04), (0.044, 0.0), (0.035, 0.04), (0.014, 0.052)], cork, n=10, edge=ROUND)
                if level == 0:
                    lead = drape(np.array(u0), np.array(0.0))
                    p.lathe([(0.013, -0.02), (0.013, 0.02)], look("iron", 0x6B7078), lead, (0, 90, 0), 6)
    p.coil((1.2, 0.27, 0.0), 0.12, 0.0135, 4.6, look("cloth", ROPE))
    return p.parts()


# ---------- The davit ----------

def woven(p, rings, light, dark):
    """A basket's side from rows of points: every other two stakes' width of a row lies behind them, in shade."""
    if p.level > 0:
        p.loft(rings, light, ROUND, caps=False)
        return
    rows, n = rings.shape[:2]
    for paint, odd in ((light, 0), (dark, 1)):
        p.add(rings, [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(rows - 1) for i in range(n) if (i // 2 + r) % 2 == odd], paint, ROUND)


TEAL = 0x2F6F7A


def crane(level):
    """A hand crane on the quay: a cast foot bolted to its plinth, a swan-necked jib, a geared winch and a basket of fish on ice
    on its hook. The basket hangs from the bone `fall`, whose place is that of the wheel the wire runs over."""
    p = Pile(level)
    teal, deep, iron, wire = look("rusty", 0x3F8B98), look("rusty", TEAL), look("iron", 0x4A5058), look("iron", 0x5B5148)
    with p.put((-0.16, 0, 0)):
        p.lathe([(0.262, 0), (0.262, 0.075), (0.243, 0.1)], look("deck", 0xA9A195), n=28, edge=CUT)
        p.lathe([(0.185, 0.098), (0.185, 0.122), (0.125, 0.126), (0.125, 0.14)], deep, n=24)
        p.bolts([(0.158 * math.cos(a), 0.158 * math.sin(a), 0.12) for a in np.arange(8) * math.tau / 8], iron, 0.014)
        p.lathe([(0.121, 0.13), (0.117, 0.56), (0.137, 0.565), (0.137, 0.605), (0.096, 0.615)], deep, n=24)
        for k in range(8 if level < 2 else 0):
            with p.put(turn=(0, 0, 22.5 + 45 * k)):
                p.loft([[(0.112, y, 0.12), (0.18, y, 0.12), (0.18, y, 0.135), (0.119, y, 0.32)] for y in (-0.007, 0.007)], deep)
        p.lathe([(0.088, 0.6), (0.083, 1.55), (0.097, 1.555), (0.097, 1.69), (0.07, 1.735), (0.02, 1.75)], teal, n=20)
        jib = curve([(0.05, 0, 1.6), (-0.03, 0, 1.78), (-0.17, 0, 1.96), (-0.46, 0, 2.11), (-0.78, 0, 2.16), (-1.0, 0, 2.165)], 6)
        size = np.linspace(1.0, 0.62, len(jib))
        flange, web = loop(0.075, 0.012, 0), loop(0.016, 0.1, 0)
        for shift, section in ((0.052, flange), (-0.052, flange), (0.0, web)):
            p.sweep(jib, section + (0, shift), teal if section is flange else deep, scale=size)
        # A tie under the neck, held between plates.
        p.pipe([(-0.07, 0, 1.14), (-0.55, 0, 2.08)], 0.017, deep, 9)
        for at in ((-0.08, 0, 1.16), (-0.54, 0, 2.06)):
            for y in (-0.021, 0.021):
                p.beam((at[0] - 0.03, y, at[2] - 0.055), (at[0] + 0.03, y, at[2] + 0.055), 0.008, 0.055, deep)
            p.bolts([(at[0], -0.03, at[2])], iron, 0.012, (90, 0, 0))
        p.lathe([(0.1, 1.1), (0.1, 1.2)], deep, n=20)
        # The wire's wheels: at the neck's root and at its tip.
        wheel = [(0.02, -0.014), (0.058, -0.014), (0.06, -0.01), (0.044, 0.0), (0.06, 0.01), (0.058, 0.014), (0.02, 0.014)]
        for x, z, grow in ((0.045, 1.79, 0.7), (-1.0, 2.115, 1.0)):
            with p.put((x, 0, z), (90, 0, 0), grow):
                p.lathe(wheel, iron, n=16)
                p.lathe([(0.012, -0.045), (0.012, 0.045)], look("iron", 0x6B7078), n=8)
        for y in (-0.028, 0.028):
            with p.put((-1.0, y, 2.125)):
                p.loft([[(x * 1.0, y1, z) for x, z in ((-0.045, -0.04), (0.02, -0.06), (0.09, 0.02), (0.09, 0.06), (-0.03, 0.055), (-0.062, 0.01))] for y1 in (-0.004, 0.004)], deep)
        p.pipe([(0.1, 0.0, 0.56), (0.088, 0, 1.79), (0.045, 0, 1.834), *(jib[8:-2] + (0, 0, 0.066) * size[8:-2, None]), (-1.0, 0, 2.175), (-1.045, 0, 2.15), (-1.06, 0, 2.115)], 0.0052, wire, 5)
        # The winch: a drum of wound wire between two plates, its great wheel, and the crank.
        with p.put((0.165, 0, 0.5)):
            for y in (-0.085, 0.085):
                p.loft([[(x, y1, z) for x, z in ((-0.08, -0.1), (0.05, -0.1), (0.085, -0.05), (0.085, 0.05), (0.03, 0.105), (-0.08, 0.105))] for y1 in (y - 0.006, y + 0.006)], iron)
            p.beam((-0.055, -0.085, -0.075), (-0.055, 0.085, -0.075), 0.05, 0.016, iron)
            rows = [(0.066, -0.078), (0.066, -0.07)] + [(0.047 + 0.0042 * (i % 2), -0.066 + i * 0.0066) for i in range(21 if level == 0 else 2)] + [(0.066, 0.07), (0.066, 0.078)]
            p.lathe(rows if level == 0 else [(0.066, -0.078), (0.049, -0.066), (0.049, 0.066), (0.066, 0.078)], wire, turn=(90, 0, 0), n=16)
            teeth = 26 if level == 0 else 12
            a = np.arange(teeth * 2) / teeth * math.pi
            r = np.where(np.arange(teeth * 2) % 2 == 0, 0.088, 0.079) if level == 0 else np.full(teeth * 2, 0.085)
            p.loft([np.stack([r * np.cos(a), np.full_like(a, y), r * np.sin(a)], -1) for y in (-0.112, -0.096)], look("iron", 0x6B7078))
            p.lathe([(0.024, 0), (0.024, 0.02)], look("iron", 0x6B7078), (0.062, -0.095, 0.07), (90, 0, 0), 10)
            p.pipe([(0.062, -0.1, 0.07), (0.062, 0.12, 0.07)], 0.009, look("iron", 0x6B7078), 7)
            bright = look("iron", 0xB9BFC4)
            p.beam((0.062, 0.115, 0.06), (0.105, 0.115, 0.235), 0.02, 0.011, bright, (0, 1, 0))
            p.pipe([(0.105, 0.108, 0.232), (0.105, 0.19, 0.232)], [0.0135, 0.016], look("wood", 0x8A6642), 8)
    with p.follow("fall"), p.put((-1.22, 0, 0)):
        p.pipe([(0, 0, 2.115), (0, 0, 1.29)], 0.0052, wire, 5)
        p.lathe([(0.006, 1.14), (0.026, 1.155), (0.036, 1.195), (0.03, 1.24), (0.008, 1.29)], look("rusty", 0xE0AD3A), n=12, edge=ROUND)
        hook = [(0, 0, 1.15), (0, 0, 1.12), (0.018, 0, 1.105), (0.03, 0, 1.08), (0.022, 0, 1.052), (0, 0, 1.042), (-0.022, 0, 1.052), (-0.03, 0, 1.075)]
        p.pipe(curve(hook, 3), np.interp(np.linspace(0, 1, 22), (0, 0.5, 1), (0.007, 0.0115, 0.004)), iron, 7)
        p.ring((0, 0, 1.035), 0.024, 0.005, iron, (90, 0, 20), 12, 5)
        for a in (0.4, 2.5, 4.6):
            c, s = math.cos(a), math.sin(a)
            p.pipe([(0.016 * c, 0.016 * s, 1.02), (0.21 * c, 0.21 * s, 0.925), (0.214 * c, 0.214 * s, 0.9)], 0.0068, look("cloth", ROPE), 6)
            p.ring((0.212 * c, 0.212 * s, 0.897), 0.017, 0.006, look("cloth", ROPE), (90, 0, math.degrees(a) + 90), 10, 5)
        # A basket of split withies, woven round two dozen stakes.
        cane = look("wood", 0xB28A5C)
        around, rows = (48, 24, 12)[level], (15, 6, 3)[level]
        a = np.arange(around) / around * math.tau
        rings = [np.stack([0.16 * np.cos(a), 0.16 * np.sin(a), np.full(around, 0.662)], -1)]
        for i in range(rows):
            v = i / (rows - 1)
            weave = 0.0062 * np.where((np.arange(around) // 2 + i) % 2 == 0, 1, -1) if level == 0 else 0.0
            r = 0.168 + 0.045 * v**0.8 + weave
            rings.append(np.stack([r * np.cos(a), r * np.sin(a), np.full(around, 0.67 + 0.235 * v)], -1))
        woven(p, np.array(rings), cane, look("wood", 0x7C5834))
        p.loft([np.stack([r * np.cos(a), r * np.sin(a), np.full(around, z)], -1) for r, z in ((0.205, 0.925), (0.196, 0.85), (0.19, 0.83))], look("wood", 0x8A6642), ROUND, caps=False, way=UP)
        for z, r in ((0.662, 0.168), (0.915, 0.212)):
            p.ring((0, 0, z), r, 0.0115, look("wood", 0x8A6642), n=24)
        ice_heap(p, (0, 0, 0.875), 0.196, 0.035, 4)
        for k, (x, y, turn) in enumerate(((0.02, 0.09, 12), (-0.02, 0.05, 186), (0.03, 0.0, 6), (-0.01, -0.045, 172), (0.03, -0.09, -8), (0.06, 0.03, 70), (-0.07, -0.02, 115))):
            if level < 2:
                with p.put((x, y, 0.905 + 0.006 * k), (0, 0, turn)):
                    mackerel(p, 0.21)
    return p.parts()


# ---------- The catch ----------

def ice_heap(p, at, radius, high, seed):
    """Crushed ice heaped in something round."""
    around, rows = (18, 10, 6)[p.level], (5, 3, 2)[p.level]
    pick = np.random.default_rng(seed)
    a = np.arange(around) / around * math.tau
    rings = []
    for k in range(rows + 1):
        r = radius * (1 - k / rows) + 0.001
        rings.append(np.stack([r * np.cos(a), r * np.sin(a), high * (1 - (r / radius) ** 2) + pick.uniform(-0.007, 0.007, around) * (0 < k < rows)], -1))
    with p.put(at):
        p.loft(rings, look("gloss", 0xDFEAEC), 12, caps=False, way=UP)


def ice_bed(p, at, wide, deep, seed, rough=0.012):
    """Crushed ice levelled off in a box."""
    m, n = ((10, 7), (5, 4), (3, 3))[p.level]
    pick = np.random.default_rng(seed)
    x, y = np.meshgrid(np.linspace(-wide / 2, wide / 2, m), np.linspace(-deep / 2, deep / 2, n), indexing="ij")
    z = pick.uniform(-rough, rough, x.shape) * (p.level < 2)
    z[0], z[-1], z[:, 0], z[:, -1] = 0, 0, 0, 0
    with p.put(at):
        p.sheet(np.stack([x + pick.uniform(-0.2, 0.2, x.shape) * wide / m, y, z], -1), look("gloss", 0xDFEAEC), UP, 12)


def fish_body(p, line, back, belly):
    """A fish lying on its side with its head to +x: `line` holds (place, half its depth, half its thickness) from tail to head."""
    line = np.array(line, float)
    n = (8, 4, 4)[p.level]
    keep = range(len(line)) if p.level == 0 else [0, len(line) // 2, -2, -1]
    a = np.arange(n) / n * math.tau
    rings = np.stack([np.stack([np.full(n, x), deep * np.sin(a), thick * np.cos(a)], -1) for x, deep, thick in line[list(keep)]])
    half = n // 2 + 1
    p.sheet(rings[:, :half], back, (0, 1, 0))
    p.sheet(np.concatenate([rings[:, half - 1:], rings[:, :1]], 1), belly, (0, -1, 0))


def fin(p, points, paint, z=0.0):
    """A flat fin."""
    p.add([(x, y, z) for x, y in points], [tuple(range(len(points)))], paint, way=UP)


def eye(p, at, size):
    """A fish's eye, seen only up close."""
    if p.level == 0:
        p.ball(at, size, look("gloss", BLACK), 6, (1, 1, 0.5))


def mackerel(p, long):
    """Slim, blue-green over silver, with a forked tail."""
    back, belly = look("gloss", 0x4F6F80), look("gloss", 0xC3CED2)
    with p.put(grow=long):
        fish_body(p, [(-0.4, 0.014, 0.01), (-0.28, 0.045, 0.03), (-0.1, 0.088, 0.06), (0.1, 0.105, 0.072), (0.28, 0.092, 0.066), (0.4, 0.062, 0.046), (0.5, 0.008, 0.008)], back, belly)
        fin(p, [(-0.39, 0.0), (-0.53, 0.12), (-0.47, 0.0), (-0.53, -0.12)], back, 0.004)
        fin(p, [(0.12, 0.1), (-0.02, 0.165), (0.0, 0.09)], back)
        fin(p, [(0.16, -0.1), (0.06, -0.15), (0.06, -0.09)], belly)
        eye(p, (0.4, 0.016, 0.042), 0.017)


def haddock(p, long):
    """Deep in the shoulder, grey over white, with three fins along the back."""
    back, belly = look("gloss", 0x7C8A8C), look("gloss", 0xC3CED2)
    with p.put(grow=long):
        fish_body(p, [(-0.4, 0.026, 0.014), (-0.26, 0.055, 0.03), (-0.06, 0.115, 0.066), (0.14, 0.142, 0.086), (0.3, 0.12, 0.08), (0.42, 0.075, 0.056), (0.5, 0.014, 0.012)], back, belly)
        fin(p, [(-0.38, 0.0), (-0.52, 0.09), (-0.5, 0.0), (-0.52, -0.09)], back, 0.004)
        for x, high in ((0.16, 0.09), (-0.04, 0.06), (-0.2, 0.045)):
            deep = np.interp(x, (-0.4, 0.14), (0.026, 0.13))
            fin(p, [(x + 0.07, deep - 0.01), (x - 0.03, deep + high), (x - 0.08, deep - 0.03)], back)
        fin(p, [(0.02, -0.11), (-0.1, -0.15), (-0.14, -0.08)], belly)
        eye(p, (0.4, 0.02, 0.05), 0.02)


def plaice(p, long):
    """A flatfish, brown with orange spots, the fin running all round it."""
    skin_, spot = look("deck", 0x7A6242), look("gloss", 0xD9803C)
    n = (14, 9, 6)[p.level]
    a = np.arange(n) / n * math.tau
    with p.put(grow=long):
        rim = np.stack([0.4 * np.cos(a) + 0.04, 0.27 * np.sin(a) * (1 - 0.2 * np.cos(a)), 0 * a], -1)
        rows = [rim, rim * (0.76, 0.72, 1) + (0.01, 0, 0.03), rim * (0.3, 0.2, 1) + (0.0, 0, 0.055)]
        p.loft(rows, skin_, ROUND, way=UP)
        fin(p, [(-0.34, 0.05), (-0.5, 0.11), (-0.52, 0.0), (-0.5, -0.11), (-0.34, -0.05)], skin_, 0.006)
        if p.level == 0:
            for x, y in ((0.14, 0.1), (0.02, -0.12), (-0.1, 0.09), (-0.16, -0.05), (0.18, -0.08), (0.04, 0.03)):
                p.lathe([(0.021, 0.0), (0.014, 0.012)], spot, (x, y, 0.045 - 0.55 * y * y), n=5, exact=True)
        eye(p, (0.34, 0.03, 0.03), 0.02)
        eye(p, (0.33, -0.03, 0.03), 0.02)


def crab(p, wide):
    """A brown crab with its claws folded in front, black at their tips."""
    shell, tip = look("wood", 0xA4532F), look("gloss", BLACK)
    n = (16, 8, 6)[p.level]
    a = np.arange(n) / n * math.tau
    with p.put(grow=wide):
        scallop = 1 + 0.03 * (np.arange(n) % 2) * (p.level == 0)
        rim = np.stack([0.32 * np.cos(a) * scallop, 0.5 * np.sin(a) * scallop, np.full(n, 0.12)], -1)
        p.loft([rim * (0.7, 0.75, 0.1), rim, rim * (0.82, 0.84, 1) + (0, 0, 0.1), rim * (0.4, 0.4, 1) + (0, 0, 0.16)], shell, ROUND)
        for s in (-1, 1):
            p.pipe([(0.2, 0.38 * s, 0.1), (0.42, 0.46 * s, 0.1), (0.48, 0.3 * s, 0.09)], [0.06, 0.09, 0.115], shell, 7)
            p.pipe([(0.48, 0.3 * s, 0.09), (0.47, 0.1 * s, 0.08)], [0.1, 0.03], tip, 6)
            for k in range(4 if p.level == 0 else 0):
                x = 0.12 - 0.12 * k
                p.pipe([(x, 0.42 * s, 0.1), (x - 0.03 * k, 0.6 * s, 0.17), (x - 0.06 * k, 0.72 * s, 0.02)], [0.035, 0.03, 0.01], shell, 4)


# ---------- Pots ----------

def creel(p, twine, ends, door):
    """A lobster creel of bent hoops and laths on a slatted base, netted over at its ends, each with an eye to crawl in by."""
    lath, base, hoop = look("plank", 0xA57E54), look("plank", 0x7A5C3E), look("post", 0xB48A5E)
    half, low, high = 0.18, 0.034, 0.232
    if p.level == 2:
        a = np.linspace(0, math.pi, 6)
        p.loft([[(x, half * math.cos(t), low + high * math.sin(t)) for t in a] for x in (-0.245, 0.245)], look("plank", 0x7F603F))
        p.slab((0, 0, 0), (0.5, 0.38, 0.034), base)
        return
    for x in (-0.215, 0.0, 0.215)[::1 if p.level == 0 else 2]:
        p.beam((x, -0.19, 0.0105), (x, 0.19, 0.0105), 0.034, 0.021, base)
    for y in np.linspace(-0.16, 0.16, 5):
        p.beam((-0.25, y, 0.0275), (0.25, y, 0.0275), 0.052, 0.013, base)
    for x in (-0.228, 0.0, 0.228) if p.level == 0 else (-0.228, 0.228):
        a = np.linspace(0, math.pi, 9 if p.level == 0 else 7)
        p.pipe(np.stack([np.full_like(a, x), half * np.cos(a), low + high * np.sin(a)], -1), 0.0095, hoop, 5)
    for k, a in enumerate(np.linspace(0.13, math.pi - 0.13, 9)):
        c, s = math.cos(a), math.sin(a)
        reach = 0.25 if not (door and k in (2, 3)) else 0.105
        for x0, x1 in ((-0.25, reach),) if reach == 0.25 else ((-0.25, -0.12), (-0.105, 0.105), (0.12, 0.25)):
            p.beam((x0, (half + 0.012) * c, low + (high + 0.012) * s), (x1, (half + 0.012) * c, low + (high + 0.012) * s), 0.04, 0.0085, lath, (0, c, s))
    if door and p.level == 0:
        for x in (-0.08, 0.08):
            t = np.linspace(0.6, 1.36, 6)
            p.pipe(np.stack([np.full(6, x), (half + 0.021) * np.cos(t), low + (high + 0.021) * np.sin(t)], -1), 0.006, look("rubber", 0x4A3B2C), 4)
    for side in ends:
        def head(u, v, side=side):
            a = math.pi * 2 * u
            mouth = np.stack([np.full_like(u, 0.236), 0.052 * np.cos(a), 0.13 + 0.052 * np.sin(a)], -1)
            rim = np.stack([np.full_like(u, 0.228), half * np.cos(a), np.maximum(low + high * np.sin(a), low)], -1)
            return (mouth + (rim - mouth) * v[..., None]) * (side, 1, 1)
        p.netting(head, 24, 4, 0.0062, twine, (side, 0, 0))
        p.ring((0.237 * side, 0, 0.13), 0.054, 0.0072, look("cloth", 0xB9A27C), (0, 90, 0), 14, 5)
        if p.level == 0:
            p.netting(lambda u, v, side=side: np.stack([side * (0.236 - 0.1 * v), (0.052 - 0.012 * v) * np.cos(math.tau * u), 0.13 + 0.03 * v + (0.052 - 0.012 * v) * np.sin(math.tau * u)], -1), 12, 3, 0.006, twine, (side, 0, 0))


def marker(p, at, turn, color, long=0.2, band=WHITE):
    """A pot's marker float: a painted bullet of cork on a stick."""
    paint, other, stick = look("gloss", color), look("gloss", band), look("wood", 0x8A6642)
    with p.put(at, turn, long / 0.2):
        p.lathe([(0.02, -0.075), (0.04, -0.066), (0.048, -0.04)], paint, n=12, edge=ROUND)
        p.lathe([(0.048, -0.04), (0.049, -0.005)], other, n=12, edge=ROUND)
        p.lathe([(0.049, -0.005), (0.046, 0.03), (0.034, 0.062), (0.014, 0.08)], paint, n=12, edge=ROUND)
        p.pipe([(0, 0, -0.12), (0, 0, 0.135)], 0.0085, stick, 6)


def creel_stack(level):
    """Eleven wooden creels in two stacked rows, with their ropes and marker floats."""
    p, rng = Pile(level), random.Random(9)
    twines = [look("cloth", c) for c in (0x5F7350, 0x4A6874, 0x8C4F3A)]
    for y, stack in ((0.215, 3), (-0.215, 2)):
        for k in range(stack):
            count = 3 - k
            for i in range(count):
                x = (i - (count - 1) / 2) * 0.545 + (0.03 if y > 0 else 0) + rng.uniform(-0.012, 0.012)
                ends = [s for s, shown in ((-1, i == 0), (1, i == count - 1)) if shown]
                with p.put((x, y + rng.uniform(-0.01, 0.01), k * 0.281), (0, 0, rng.uniform(-2.2, 2.2))):
                    creel(p, twines[(i * 2 + k + stack) % 3], ends, (i + k) % 2 == 0)
    line, blue = look("cloth", ROPE), look("cloth", 0x5B8FA8)
    p.coil((-0.68, -0.21, 0.283), 0.1, 0.0105, 4.6, blue)
    p.pipe(curve([(-0.6, -0.27, 0.31), (-0.56, -0.36, 0.29), (-0.55, -0.425, 0.2), (-0.57, -0.44, 0.06), (-0.62, -0.45, 0.012), (-0.72, -0.46, 0.012)], 5), 0.0095, blue, 6)
    marker(p, (0.68, -0.17, 0.33), (90, 0, 62), 0xE8573F)
    marker(p, (0.69, -0.3, 0.325), (90, 0, 104), 0xF4EFE4, band=0xE8573F)
    p.pipe(curve([(0.6, -0.12, 0.33), (0.55, -0.22, 0.31), (0.6, -0.31, 0.3), (0.52, -0.41, 0.24), (0.5, -0.43, 0.08), (0.42, -0.45, 0.012), (0.2, -0.46, 0.012)], 5), 0.0085, line, 6)
    p.pipe(curve([(0.1, 0.3, 0.84), (0.2, 0.2, 0.845), (0.3, 0.12, 0.74), (0.34, 0.02, 0.6), (0.3, -0.1, 0.57), (0.12, -0.2, 0.575), (-0.1, -0.24, 0.57)], 5), 0.0085, line, 6)
    return p.parts()


def frame_pot(p, twine, hose):
    """A modern pot: D-shaped hoops of coated steel, netted all round, with a hard white eye in each end. It lies along y."""
    bar, wide, long, high = look("gloss", BLACK), 0.196, 0.3, 0.3
    arch = np.array([(-wide, 0.012), (-wide, 0.15), (-wide * 0.93, 0.21), (-wide * 0.68, 0.266), (-wide * 0.3, 0.292), (0, high), (wide * 0.3, 0.292), (wide * 0.68, 0.266), (wide * 0.93, 0.21), (wide, 0.15), (wide, 0.012)])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(arch, axis=0), axis=1))])
    run /= run[-1]

    def shell(u, v):
        tuck = 1 - 0.05 * np.abs(np.sin(v * math.tau))
        return np.stack([np.interp(u, run, arch[:, 0]) * tuck, (v - 0.5) * 2 * long, np.interp(u, run, arch[:, 1]) * tuck], -1)

    if p.level == 2:
        p.loft([[(x * 0.97, y, z * 0.97) for x, z in arch] for y in (-long * 0.98, long * 0.98)], twine)
        for y in (-long, long):
            p.pipe([(x, y, z) for x, z in arch[::2]], 0.0105, bar, 4)
        return
    for y in (-long, 0.0, long):
        p.pipe([(x, y, z) for x, z in arch], 0.0105, bar, 5 if y else 4)
        p.pipe([(-wide, y, 0.012), (wide, y, 0.012)], 0.0105, bar, 4)
    for x in (-wide, wide):
        p.pipe([(x, -long - 0.012, 0.0145), (x, long + 0.012, 0.0145)], 0.0145, look("rubber", hose), 6)
        p.pipe([(x, -long, 0.15), (x, long, 0.15)], 0.008, bar, 4)
    p.pipe([(0, -long, high), (0, long, high)], 0.008, bar, 4)
    p.netting(shell, 16, 12, 0.006, twine)
    for side in (-1, 1):
        def head(u, v, side=side):
            a = math.tau * u
            c, s = np.cos(a), np.sin(a)
            reach = np.minimum(wide / np.maximum(np.abs(c), 1e-6), np.where(s > 0, 0.165, 0.123) / np.maximum(np.abs(s), 1e-6))
            r = 0.062 + (np.minimum(reach, 0.215) - 0.062) * v
            return np.stack([r * c, side * (long - 0.03 * (1 - v)), 0.135 + r * s], -1)
        p.netting(head, 16, 4, 0.006, twine, (0, side, 0))
        with p.put((0, side * (long - 0.03), 0.135), (90, 0, 0)):
            p.loft([[(r * math.cos(a), r * math.sin(a), z * side) for a in np.linspace(0, math.tau, sides(12, 6), endpoint=False)] for r, z in ((0.058, 0.05), (0.066, -0.004), (0.056, -0.008), (0.05, 0.05))], look("gloss", 0xE4E2D8), ROUND, caps=False)


def pot_stack(level):
    """Nine steel-framed pots stacked with their ends to the road, coils of rope and floats before them."""
    p, rng = Pile(level), random.Random(4)
    twines = [look("cloth", c) for c in (0x47624C, 0x3F6A86, 0xB8653C)]
    for k, count in enumerate((4, 3, 2)):
        for i in range(count):
            x = (i - (count - 1) / 2) * 0.418 + rng.uniform(-0.01, 0.01) + (0.05 if k == 2 else 0)
            with p.put((x, 0.09 + rng.uniform(-0.02, 0.02), k * 0.302), (0, 0, rng.uniform(-2.5, 2.5))):
                frame_pot(p, twines[(i + 2 * k) % 3], (BLACK, 0x3D6B8E)[(i + k) % 2])
    p.coil((-0.6, -0.33, 0.0), 0.115, 0.0115, 5.4, look("cloth", 0x5B8FA8))
    p.coil((0.14, -0.345, 0.0), 0.1, 0.0115, 3.4, look("cloth", 0xD08A3C))
    for (x, y, z), color in (((0.52, -0.37, 0.083), 0xE8573F), ((0.71, -0.35, 0.083), 0xF0C65A)):
        ears(p, (x, y, z), 0.083, color, 20 if x < 0.6 else 75)
    marker(p, (-0.25, -0.36, 0.05), (90, 0, 84), 0xF4EFE4, 0.21, 0xE8573F)
    p.pipe(curve([(0.24, -0.33, 0.03), (0.33, -0.42, 0.012), (0.46, -0.45, 0.012), (0.62, -0.46, 0.012), (0.66, -0.4, 0.03)], 5), 0.0085, look("cloth", ROPE), 6)
    return p.parts()


# ---------- Floats ----------

def ears(p, at, radius, color, turn=0.0, tilt=0.0):
    """A trawl float: a hard ball with a seam round it and two pierced ears to lash it by."""
    paint = look("gloss", color)
    with p.put(at, (tilt, 0, turn), radius):
        p.lathe([(math.cos(a), math.sin(a)) for a in np.linspace(-1.45, -0.08, (4, 3, 2)[p.level])] + [(1.035, -0.045), (1.035, 0.045)] * (p.level == 0) + [(math.cos(a), math.sin(a)) for a in np.linspace(0.08, 1.45, (4, 3, 2)[p.level])], paint, n=12, edge=ROUND)
        if p.level < 2:
            for s in (-1, 1):
                p.beam((0.9 * s, 0, 0), (1.28 * s, 0, 0), 0.42, 0.16, paint, chamfer=0.07)
                p.ring((1.13 * s, 0, 0), 0.1, 0.03, look("gloss", BLACK), n=7, m=3)


def fender(p, at, radius, color, turn):
    """An inflated buoy, drawn out to a ribbed neck with an eye in it."""
    paint, neck = look("gloss", color), look("gloss", 0x2F5F8A)
    with p.put(at, turn, radius):
        p.lathe([(0.02, -1.0), (0.42, -0.92), (0.78, -0.66), (0.97, -0.26), (1.0, 0.1), (0.9, 0.46), (0.66, 0.8), (0.42, 1.0), (0.33, 1.1)], paint, n=18, edge=ROUND)
        p.lathe([(0.34, 1.08), (0.36, 1.16), (0.29, 1.19), (0.3, 1.26), (0.24, 1.3)], neck, n=12)
        p.ring((0, 0, 1.42), 0.17, 0.075, neck, (90, 0, 0), 12, 6)


def float_heap(level):
    """A heap of brown net with its floats still on, and two inflated buoys on top."""
    p, rng = Pile(level), random.Random(28)

    def heap(a, d, lift=0.0):
        """The heap's surface at an angle and a share of the way out from its middle."""
        lump = 1 + 0.07 * np.sin(a * 3 + 1.3) + 0.05 * np.sin(a * 7 + d * 6)
        far = np.clip(d, 0, 1)
        # Rolls of netting with sharp valleys between them.
        rolls = 0.62 - np.abs(np.sin(a * 4.5 + d * 5.5 + 0.8 * np.sin(a * 2))) ** 0.7 + 0.45 * (0.6 - np.abs(np.sin(a * 8 - d * 9 + 1.1)) ** 0.8)
        x, y = 0.425 * d * lump * np.cos(a), 0.415 * d * lump * np.sin(a)
        z = 0.32 * (1 - far**2.3) * (1 + 0.16 * np.sin(a * 2 + 0.5)) - 0.085 * rolls * np.sin(far**0.8 * math.pi) ** 0.6 + 0.012
        return np.stack([x, y, np.maximum(z, 0.004) + lift], -1)

    around, rows = (58, 28, 10)[level], (11, 7, 4)[level]
    a, d = np.meshgrid(np.linspace(0, math.tau, around + 1), np.linspace(0.02, 1.0, rows), indexing="ij")
    p.sheet(heap(a, d), look("cloth", (0x6A6240, 0x6A6240, 0x7A7350)[level]), UP)
    if level < 2:
        p.netting(lambda u, v: heap(u * math.tau, 0.12 + 0.92 * v, 0.009), 74, 16, 0.006, look("cloth", 0x9C9264), UP, (1, 1.5))
    colors = (0xE8573F, 0xF0C65A, 0xE88BA0, 0xF4EFE4, 0xE8823C)
    # The head rope wanders over the heap, a float every hand's breadth.
    t = np.linspace(0, 1, 90)
    angle, out = 0.6 + t * 10.4, 0.84 - 0.6 * t + 0.09 * np.sin(t * 21)
    line = heap(angle, out, 0.028)
    line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    p.pipe(line, 0.0088, look("cloth", ROPE), 6)
    for k, i in enumerate(np.linspace(3, 80, 13).astype(int)):
        ahead = line[i + 1] - line[i - 1]
        size = 0.052 + 0.02 * rng.random()
        ears(p, line[i] + (0, 0, size * 0.45), size, colors[k % 5], math.degrees(math.atan2(ahead[1], ahead[0])), rng.uniform(-25, 25))
    fender(p, (0.1, 0.12, 0.43), 0.115, 0xE8823C, (62, 0, -35))
    fender(p, (-0.27, -0.23, 0.235), 0.1, 0xE88BA0, (68, 0, 140))
    p.pipe(curve([(-0.17, -0.12, 0.28), (-0.1, -0.2, 0.33), (-0.02, -0.33, 0.24), (0.05, -0.44, 0.06), (0.16, -0.47, 0.012), (0.3, -0.42, 0.012)], 5), 0.009, look("cloth", 0x5B8FA8), 6)
    return p.parts()


# ---------- Fish boxes and tubs ----------

def fish_box(p, color, catch=None, seed=0):
    """A plastic fish box with a rolled rim, ribs, and holes to lift it by; a `catch` lies in it on ice."""
    paint = look("gloss", color)
    rows = ((0.018, 0.0), (0.012, 0.05), (0.004, 0.053), (0.004, 0.063), (0.011, 0.066), (0.008, 0.116), (0.0, 0.121), (0.0, 0.146), (0.004, 0.15), (0.013, 0.15), (0.026, 0.02))
    if p.level > 0:
        rows = ((0.018, 0.0), (0.008, 0.116), (0.0, 0.121), (0.0, 0.15), (0.014, 0.15), (0.026, 0.02)) if p.level == 1 else ((0.016, 0.0), (0.0, 0.15), (0.014, 0.15), (0.026, 0.1))
    k = (2 if catch else 1, 1, 0)[p.level]
    p.loft([[(x, y, z) for x, y in loop(0.46 - 2 * i, 0.31 - 2 * i, 0.034 - i * 0.6, k)] for i, z in rows], paint, 40)
    if p.level < 2:
        hole = look("matt", 0x2B3138)
        for s in (-1, 1):
            p.beam((0.2262 * s, -0.052, 0.094), (0.2262 * s, 0.052, 0.094), 0.0075, 0.024, hole, chamfer=0.003)
            for x in (-0.11, 0.11) if p.level == 0 else ():
                p.beam((x - 0.03, 0.1465 * s, 0.026), (x + 0.03, 0.1465 * s, 0.026), 0.004, 0.01, hole)
    if catch is None:
        return
    ice_bed(p, (0, 0, 0.118), 0.42, 0.27, seed)
    if p.level == 2:
        for y in (-0.06, 0.05):
            p.beam((-0.16, y, 0.13), (0.16, y, 0.13), 0.07, 0.03, look(*{"plaice": ("deck", 0x7A6242), "crab": ("wood", 0xA4532F)}.get(catch, ("gloss", 0x4F6F80))))
        return
    rng = random.Random(seed)
    if catch == "mackerel":
        for i in range(8):
            with p.put((-0.165 + 0.047 * i, rng.uniform(-0.012, 0.012), 0.127 + 0.005 * (i % 2)), (0, 6, (90 if i % 2 else -90) + rng.uniform(-7, 7))):
                mackerel(p, 0.235)
    elif catch == "haddock":
        for i in range(5):
            with p.put((rng.uniform(-0.02, 0.02), -0.095 + 0.047 * i, 0.132 + 0.004 * i), (5, 0, (180 if i % 2 else 0) + rng.uniform(-5, 5))):
                haddock(p, 0.37)
    elif catch == "plaice":
        for i, (x, y, turn) in enumerate(((-0.11, 0.05, 15), (0.1, 0.06, 170), (-0.09, -0.07, -160), (0.12, -0.06, 25), (0.0, 0.0, 95))):
            with p.put((x, y, 0.123 + 0.012 * (i == 4)), (0, 0, turn)):
                plaice(p, 0.22)
    else:
        for i, (x, y, turn) in enumerate(((-0.14, 0.05, 80), (0.0, 0.06, 100), (0.14, 0.045, 60), (-0.09, -0.065, 250), (0.07, -0.07, 285), (0.0, -0.01, 20))):
            with p.put((x, y, 0.119 + 0.022 * (i == 5)), (0, 0, turn)):
                crab(p, 0.13)


def fish_stack(level):
    """The morning's landing: stacks of fish boxes, the top ones full, beside the scale they are weighed on."""
    p, rng = Pile(level), random.Random(26)
    colors = (0x2F78A8, 0xE0AD3A, 0xCF4F43, 0x2F78A8, 0xE9E7DE)
    catches = ("mackerel", "plaice", "haddock", "crab", "mackerel", "haddock")
    for i, (x, y, high) in enumerate(((-0.68, 0.2, 3), (-0.14, 0.22, 2), (0.4, 0.2, 3), (-0.62, -0.2, 1), (-0.1, -0.2, 2), (0.44, -0.22, 1))):
        for k in range(high):
            with p.put((x + rng.uniform(-0.012, 0.012), y, 0.15 * k), (0, 0, rng.uniform(-3, 3))):
                fish_box(p, colors[(i * 2 + k) % 5], catches[i] if k == high - 1 else None, i + 3)
    steel, grey = look("metal", 0xAEB6BC), look("rusty", 0x6B737A)
    with p.put((0.83, -0.02, 0)):
        for x in (-0.1, 0.1):
            for y in (-0.16, 0.16):
                p.lathe([(0.018, 0), (0.018, 0.016)], look("gloss", BLACK), (x, y, 0), n=8)
        p.slab((0, 0, 0.016), (0.27, 0.39, 0.03), grey, 0.012, 0.004)
        p.slab((0, 0, 0.046), (0.28, 0.4, 0.024), steel, 0.014, 0.004)
        if level == 0:
            for y in np.linspace(-0.16, 0.16, 9):
                p.beam((-0.11, y, 0.0715), (0.11, y, 0.0715), 0.006, 0.004, steel)
        p.pipe([(0, 0.165, 0.05), (0, 0.165, 0.6)], 0.017, grey, 9)
        p.lathe([(0.034, 0.07), (0.034, 0.08), (0.019, 0.095)], grey, (0, 0.165, 0), n=12)
        with p.put((0, 0.15, 0.68), (-14, 0, 0)):
            p.slab((0, 0, -0.085), (0.24, 0.05, 0.17), look("gloss", BLACK), 0.014, 0.006)
            p.beam((-0.092, -0.0255, 0.035), (0.092, -0.0255, 0.035), 0.004, 0.066, look("lamp", 0xBFE6C8))
            for i in range(4 if level == 0 else 0):
                p.slab((-0.069 + 0.046 * i, -0.0265, -0.052), (0.03, 0.007, 0.022), look("gloss", 0xCF4F43 if i == 3 else 0xE9E7DE), 0.004)
    return p.parts()


def ice_tubs(level):
    """Two insulated tubs: one shut with its lid strapped down, one open, heaped with ice, its shovel left standing in it."""
    p = Pile(level)
    for x, color, shut in ((-0.52, 0x3D87B5, True), (0.5, 0xD9D8D0, False)):
        paint, low = look("gloss", color), look("gloss", dim(color, 0.25))
        with p.put((x, 0, 0)):
            for y in (-0.255, 0.0, 0.255):
                p.slab((0, y, 0), (0.8, 0.12 if y else 0.09, 0.105), low, 0.02, 0.008)
            rows = ((0.03, 0.1), (0.018, 0.112), (0.01, 0.16), (0.004, 0.44), (-0.004, 0.45), (-0.004, 0.505), (0.004, 0.52), (0.05, 0.52), (0.06, 0.505), (0.075, 0.3))
            if level == 2:
                rows = ((0.02, 0.1), (0.0, 0.52), (0.05, 0.52), (0.06, 0.4))
            p.loft([[(a, b, z) for a, b in loop(0.88 - 2 * i, 0.72 - 2 * i, 0.075 - i * 0.6, (4, 2, 0)[level], (5, 5, 1)[level])] for i, z in rows], paint, 40)
            for s in (-1, 1) if level < 2 else ():
                for u in (-0.3, -0.1, 0.1, 0.3):
                    p.slab((u, 0.3505 * s, 0.17), (0.06, 0.022, 0.25), paint, 0.008, 0.006)
                for v in (-0.18, 0.18):
                    p.slab((0.4305 * s, v, 0.17), (0.022, 0.06, 0.25), paint, 0.008, 0.006)
                # Rope to lift it by, knotted through the wall.
                p.pipe(curve([(0.44 * s, -0.09, 0.4), (0.47 * s, -0.075, 0.37), (0.478 * s, 0, 0.33), (0.47 * s, 0.075, 0.37), (0.44 * s, 0.09, 0.4)], 4), 0.0105, look("cloth", ROPE), 6)
                p.ball((0.444 * s, -0.09, 0.405), 0.017, look("cloth", ROPE), 7)
                p.ball((0.444 * s, 0.09, 0.405), 0.017, look("cloth", ROPE), 7)
            if level < 2:
                p.lathe([(0.03, 0), (0.03, 0.014), (0.017, 0.018), (0.017, 0.03)], look("gloss", BLACK), (0.2, -0.352, 0.148), (90, 0, 0), 12)
            if shut:
                with p.put((0.004, 0.0, 0.516), (0, 0, 1.6)):
                    lid = ((-0.012, 0.0), (-0.016, 0.012), (-0.016, 0.04), (0.0, 0.056), (0.07, 0.056), (0.085, 0.044), (0.13, 0.044), (0.145, 0.058)) if level < 2 else ((-0.014, 0.0), (0.0, 0.056))
                    p.loft([[(a, b, z) for a, b in loop(0.88 - 2 * i, 0.72 - 2 * i, 0.085 - i * 0.45, (4, 2, 0)[level])] for i, z in lid], paint, 40)
                    for u in (-0.25, 0.25) if level < 2 else ():
                        for s in (-1, 1):
                            p.beam((u, 0.379 * s, 0.045), (u, 0.375 * s, -0.12), 0.012, 0.036, look("rubber", BLACK), (1, 0, 0))
                            p.beam((u - 0.028, 0.378 * s, -0.1), (u + 0.028, 0.378 * s, -0.1), 0.02, 0.016, look("rubber", BLACK))
                    # A hand line on its frame and a landing gaff, left on the lid.
                    p.pipe(curve([(-0.3, -0.17, 0.068), (0.0, -0.13, 0.07), (0.31, -0.1, 0.068)], 4), 0.011, look("wood", 0xB28A5C), 7)
                    p.pipe(curve([(0.31, -0.1, 0.068), (0.37, -0.09, 0.07), (0.392, -0.05, 0.07), (0.36, -0.03, 0.07)], 3), 0.006, look("metal", 0xAEB6BC), 5)
                    p.coil((-0.06, 0.1, 0.045), 0.1, 0.011, 4.4, look("cloth", 0xD08A3C))
            else:
                ice_bed(p, (0, 0, 0.485), 0.76, 0.6, 7, 0.026)
                with p.put((-0.1, 0.02, 0.48)):
                    ice_heap(p, (0, 0, 0), 0.26, 0.085, 5)
                for i, (a, b, turn, lean) in enumerate(((0.2, -0.16, 25, 7), (0.27, 0.1, 110, 5), (-0.24, -0.19, 205, 8), (0.07, 0.22, 165, 6))):
                    if level < 2:
                        with p.put((a, b, 0.516), (4, lean, turn)):
                            haddock(p, 0.32)
                with p.put((-0.09, 0.05, 0.505), (-24, 10, 25)):
                    p.pipe([(0, 0, 0.03), (0, 0, 0.42)], 0.0125, look("wood", 0xB28A5C), 8)
                    grip = curve([(0, 0, 0.42), (-0.045, 0, 0.45), (-0.05, 0, 0.5), (0.05, 0, 0.5), (0.045, 0, 0.45), (0, 0, 0.42)], 3)
                    p.pipe(grip, 0.0085, look("iron", STEEL), 6)
                    u, v = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 5), indexing="ij")
                    blade = np.stack([0.085 * u * (1 - 0.25 * v**3), -0.03 * u * u + 0.02 * v, 0.06 - 0.22 * v], -1)
                    p.sheet(blade, look("metal", 0xAEB6BC), (0, 1, 0))
                    p.pipe([(0, 0.004, 0.14), (0, 0.004, 0.0)], [0.0155, 0.011], look("metal", 0xAEB6BC), 7)
    return p.parts()


# ---------- The anchor and the buoys ----------

def chain(p, path, paint, long=0.108, wide=0.068, thick=0.0125):
    """Studded links along a path, every other one on edge."""
    path = np.asarray(path, float)
    if p.level == 2:
        p.pipe(path, thick * 1.7, paint, 4)
        return
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    count = int(run[-1] / (long - 4 * thick))
    middles = np.stack([np.interp((np.arange(count) + 0.5) / count * run[-1], run, path[:, k]) for k in range(3)], -1)
    ahead = unit(np.gradient(middles, axis=0))
    n = 12 if p.level == 0 else 6
    side = np.array((0.0, 1.0, 0.0))
    for i, (at, w) in enumerate(zip(middles, ahead)):
        side = unit(side - w * (side @ w))
        across = side if i % 2 == 0 else np.cross(w, side)
        a = np.arange(n) / n * math.tau
        oval = at + np.sign(np.cos(a))[:, None] * np.abs(np.cos(a))[:, None] ** 0.8 * (long / 2 - thick) * w + np.sin(a)[:, None] * (wide / 2 - thick) * across
        p.pipe(oval, thick, paint, 5 if p.level == 0 else 3, closed=True)
        if p.level == 0:
            p.pipe([at - across * wide * 0.36, at + across * wide * 0.36], thick * 0.7, paint, 4)


def ship_anchor(level):
    """An old ship's anchor with a wooden stock, set up on a stepped plinth, its chain run down to the ground."""
    p = Pile(level)
    stone, worn, black = look("deck", 0xB0A697), look("deck", 0x9A9083), look("iron", 0x35343C)
    p.slab((0, 0, 0), (0.84, 0.66, 0.16), stone, 0.018, 0.014)
    p.slab((0, 0, 0.158), (0.5, 0.36, 0.142), worn, 0.014, 0.012)
    p.slab((0, -0.334, 0.045), (0.36, 0.02, 0.078), look("metal", 0xD9A440), 0.006, 0.003)
    p.bolts([(x, -0.343, z) for x in (-0.165, 0.165) for z in (0.057, 0.111)], look("iron", 0x6B7078), 0.006, (90, 0, 0))
    with p.put((0, -0.04, 0)):
        t = np.linspace(0, 1, 7)
        p.sweep(np.stack([0 * t, 0 * t, 0.3 + 1.19 * t], -1), loop(0.082, 0.1, 0.02, 1), black, (0, 1, 0), scale=np.interp(t, (0, 0.12, 0.8, 0.9, 1), (1.05, 0.9, 0.62, 0.72, 0.6)))
        for s in (-1, 1):
            arm = curve([(-0.03 * s, 0, 0.335), (0.12 * s, 0, 0.35), (0.27 * s, 0, 0.44), (0.39 * s, 0, 0.6), (0.455 * s, 0, 0.8), (0.47 * s, 0, 0.885)], 5)
            t = np.linspace(0, 1, len(arm))
            p.sweep(arm, loop(0.086, 0.076, 0.018, 1), black, (0, 1, 0), scale=np.interp(t, (0, 0.55, 0.85, 1), (1.12, 0.86, 0.55, 0.16)))
            # The palm lies across the arm on the side that looks at the shank.
            shape = [(0.0, 0.05), (0.04, 0.11), (0.15, 0.13), (0.4, 0.108), (0.68, 0.058), (0.86, 0.0), (0.68, -0.058), (0.4, -0.108), (0.15, -0.13), (0.04, -0.11), (0.0, -0.05)]
            way = unit(np.gradient(arm, axis=0))
            rings = []
            for lift in (0.0, 0.017):
                ring = []
                for u, v in shape:
                    share = (0.5 + 0.5 * u) * (len(arm) - 1)
                    on_arm, ahead = (np.array([np.interp(share, np.arange(len(arm)), line[:, k]) for k in range(3)]) for line in (arm, way))
                    ring.append(on_arm + np.array((-ahead[2] * s, 0, abs(ahead[0]))) * (0.036 - 0.024 * u + 0.5 * v * v + lift) + (0, v, 0))
                rings.append(ring)
            p.loft(rings, black, 60)
        # The stock: two halves of oak hooped together about the shank.
        oak, hoop = look("wood", 0x7D5638), look("iron", 0x4A4953)
        y = np.linspace(-0.46, 0.46, 9)
        p.sweep(np.stack([0 * y, y, np.full(9, 1.28)], -1), loop(0.1, 0.1, 0.014, 1), oak, scale=np.interp(np.abs(y), (0, 0.1, 0.46), (1.12, 1.1, 0.6)))
        for y0, size in ((-0.42, 0.072), (-0.27, 0.092), (-0.1, 0.116), (0.1, 0.116), (0.27, 0.092), (0.42, 0.072)):
            p.sweep([(0, y0 - 0.014, 1.28), (0, y0 + 0.014, 1.28)], loop(size, size, 0.014, 1), hoop)
        p.bolts([(0.056, y0, 1.28) for y0 in (-0.05, 0.05)], hoop, 0.013, (0, 90, 0))
        p.ring((0.0, 0, 1.56), 0.098, 0.0165, hoop, (90, 0, 90), 22, 7)
        p.lathe([(0.03, -0.05), (0.03, 0.05)], hoop, (0, 0, 1.465), (90, 0, 90), 10)
    hang = curve([(0.012, -0.142, 1.52), (0.03, -0.185, 1.3), (0.07, -0.21, 0.95), (0.13, -0.235, 0.6), (0.21, -0.262, 0.32), (0.3, -0.29, 0.2), (0.4, -0.325, 0.175), (0.452, -0.365, 0.1), (0.462, -0.4, 0.022), (0.4, -0.43, 0.016), (0.2, -0.425, 0.016), (0.0, -0.44, 0.016), (-0.2, -0.42, 0.016), (-0.36, -0.44, 0.016)], 6)
    chain(p, hang, look("iron", 0x55545E))
    return p.parts()


def stencil(p, text, at, radius, high, paint):
    """A number painted on a drum round `at`, read from the south."""
    if p.level < 2:
        letters = words(text, high, paint, 0.006, 0.003)
        for spot in letters.data.vertices:
            spot.co.z += math.sqrt(radius**2 - spot.co.x**2) + 0.001
        p.more += kit.place([letters], at)


def buoy(p, color, cone):
    """A steel channel buoy: a drum and a light on a lattice, or a drum drawn up into a cone; weed still on its foot."""
    paint, low, weed = look("rusty", color), look("rusty", dim(color, 0.22)), look("deck", 0x5D6B52)
    iron = look("iron", 0x4A4E55)
    # Two old sleepers under her, and a wedge driven in at each of their ends.
    timber, wedge = look("plank", 0x8F6D4B), look("plank", 0xB08D62)
    for side in (1, -1):
        y, skew = 0.2 * side, 1.7 * side + (1.2 if cone else -0.8)
        with p.put((0.012 * side, y, 0), (0, 0, skew)):
            p.beam((-0.39, 0, 0.052), (0.39, 0, 0.052), 0.13, 0.104, timber, chamfer=0.007)
            for end in (1, -1):
                p.loft([[(end * x, b, z) for x, z in ((0.2, 0.102), (0.372, 0.102), (0.372, 0.27))] for b in (-0.036, 0.036)], wedge)
    seam = lambda r, z: [(r, z - 0.006), (r + 0.006, z - 0.004), (r + 0.006, z + 0.004), (r, z + 0.006)]
    p.lathe([(0.06, 0.09), (0.27, 0.105), (0.32, 0.14), (0.412, 0.275), (0.412, 0.3)], weed, n=32)
    p.lathe([(0.412, 0.3), *seam(0.413, 0.31), *seam(0.413, 0.55), (0.413, 0.575), (0.395, 0.615), (0.355, 0.632)] + ([(0.0, 0.64)] if not cone else [(0.335, 0.64)]), paint, n=32)
    # The rubbing band, and barnacles below it.
    p.lathe([(0.412, 0.515), (0.424, 0.52), (0.424, 0.545), (0.412, 0.55)], low, n=32)
    if p.level == 0:
        rng = random.Random(color)
        for _ in range(20):
            a, z = rng.uniform(0, math.tau), rng.uniform(0.17, 0.3)
            r = float(np.interp(z, (0.14, 0.275, 0.3), (0.32, 0.412, 0.412)))
            size = rng.uniform(0.006, 0.013)
            p.lathe([(size, -0.004), (size * 0.45, size)], look("deck", 0x9C9A88), (r * math.cos(a), r * math.sin(a), z), (0, 60, math.degrees(a)), 5, exact=True)
    p.lathe([(0.036, 0.03), (0.036, 0.1)], iron, n=10)
    p.ring((0, 0, 0.045), 0.04, 0.013, iron, (90, 0, 0), 12, 6)
    if cone:
        p.lathe([(0.335, 0.635), *seam(0.285, 0.8), *seam(0.232, 0.985), *seam(0.176, 1.18), (0.148, 1.27), (0.125, 1.295), (0.0, 1.3)], paint, n=28)
        for a in (0.9, 2.5, 4.0, 5.6):
            c, s = math.cos(a), math.sin(a)
            p.pipe(curve([(0.33 * c, 0.33 * s, 0.63), (0.375 * c, 0.375 * s, 0.67), (0.372 * c, 0.372 * s, 0.72), (0.3 * c, 0.3 * s, 0.735)], 3), 0.0125, low, 6)
        # Rungs up one side.
        for z in (0.78, 0.9, 1.02, 1.14):
            r = float(np.interp(z, (0.635, 1.27), (0.335, 0.148)))
            with p.put(turn=(0, 0, 215)):
                p.pipe([(r - 0.01, -0.055, z), (r + 0.03, -0.055, z), (r + 0.03, 0.055, z), (r - 0.01, 0.055, z)], 0.0085, low, 5)
        p.pipe([(0, 0, 1.28), (0, 0, 1.58)], 0.026, low, 10)
        for a in (0, 120, 240):
            with p.put(turn=(0, 0, a)):
                p.loft([[(0.02, y, 1.3), (0.095, y, 1.3), (0.02, y, 1.44)] for y in (-0.005, 0.005)], low)
        p.lathe([(0.19, 1.55), (0.204, 1.555), (0.204, 1.575), (0.02, 1.9), (0.0, 1.905)], paint, n=26)
        return
    p.lathe([(0.11, 0.632), (0.11, 0.655), (0.0, 0.66)], low, (0.19, -0.13, 0), n=18)
    p.bolts([(0.19 + 0.09 * math.cos(a), -0.13 + 0.09 * math.sin(a), 0.655) for a in np.arange(8) * math.tau / 8], iron, 0.01)
    for x, y in ((-0.26, 0.17), (0.12, 0.29), (-0.2, -0.24)):
        p.ring((x, y, 0.655), 0.034, 0.0115, low, (90, 0, 30), 12, 6)
    legs = [k * math.pi / 2 + 0.78 for k in range(4)]
    foot = lambda a, z: (np.interp(z, (0.63, 1.5), (0.27, 0.125)) * math.cos(a), np.interp(z, (0.63, 1.5), (0.27, 0.125)) * math.sin(a), z)
    for k, a in enumerate(legs):
        b = legs[(k + 1) % 4]
        p.pipe([foot(a, 0.63), foot(a, 1.5)], 0.0165, paint, 8)
        for z in (0.92, 1.21):
            p.pipe([foot(a, z), foot(b, z)], 0.011, low, 6)
        for z0, z1 in ((0.64, 0.92), (0.92, 1.21), (1.21, 1.5)):
            p.pipe([foot(a, z0), foot(b, z1)], 0.0075, low, 5)
    # A mirror for radar hangs in the tower.
    tin = look("metal", 0xAEB4B8)
    for turn in ((0, 0, 0), (90, 0, 0), (0, 90, 0)):
        with p.put((0, 0, 1.06), (35, 30, 0)), p.put(turn=turn):
            p.lathe([(0.105, -0.002), (0.105, 0.002)], tin, n=16)
    p.lathe([(0.15, 1.49), (0.168, 1.495), (0.168, 1.54), (0.15, 1.545), (0.0, 1.546)], low, n=24)
    p.lathe([(0.06, 1.54), (0.198, 1.56), *seam(0.198, 1.57), *seam(0.198, 1.88), (0.198, 1.892), (0.18, 1.9), (0.0, 1.905)], paint, n=26)
    p.lathe([(0.075, 1.9), (0.075, 1.925), (0.056, 1.935), (0.056, 1.95)], iron, n=16)
    ribs = [(0.058 + 0.007 * (i % 2), 1.95 + 0.0105 * i) for i in range(12)] if p.level == 0 else [(0.062, 1.95), (0.062, 2.065)]
    p.lathe(ribs, look("night", 0xFF6A52), n=16)
    p.lathe([(0.066, 2.063), (0.066, 2.078), (0.03, 2.105), (0.0, 2.108)], iron, n=16)
    for a in np.arange(4) * math.tau / 4:
        p.pipe([(0.074 * math.cos(a), 0.074 * math.sin(a), 1.92), (0.07 * math.cos(a), 0.07 * math.sin(a), 2.07)], 0.0045, iron, 4)


def channel_buoys(level):
    """Two channel buoys ashore for scraping and paint: a red one with a square topmark and a light, a green one that is a cone."""
    p = Pile(level)
    for x, color, name, cone in ((-0.48, 0xCF4A44, "2", False), (0.5, 0x3F9266, "5", True)):
        with p.put((x, 0, 0)):
            buoy(p, color, cone)
        stencil(p, name, (x, 0, 0.345), 0.413, 0.155, look("gloss", 0xF4EFE4))
    return p.parts()


# ---------- Hulls ----------

class Hull:
    """The lines of a boat, told from stern (0) to bow (1): how wide she is on each side at her rail, how high her rail and the
    foot of her sides are, where both lie along her, and how full she is below: near the foot, and near the rail."""

    def __init__(self, half, high, low, x_high, x_low, foot, turn, rake=0.6):
        self.half, self.high, self.low, self.x_high, self.x_low, self.foot, self.turn, self.rake = half, high, low, x_high, x_low, foot, turn, rake

    def _section(self, t):
        """How far down and across a frame reaches at shares of its length."""
        k = np.linspace(0, 1, 41)
        (a, b), (c, d) = (np.array([f(t) for f in pair]) for pair in (self.foot, self.turn))
        y = 3 * (1 - k) ** 2 * k * a + 3 * (1 - k) * k**2 * c + k**3
        z = 3 * (1 - k) ** 2 * k * b + 3 * (1 - k) * k**2 * d + k**3
        long = np.concatenate([[0], np.cumsum(np.hypot(np.diff(y) * max(self.half(t), 0.02), np.diff(z) * (self.high(t) - self.low(t))))])
        return long / long[-1], y, z

    def _bare(self, t, s):
        out = np.empty((*np.shape(t), 3))
        for i in np.ndindex(np.shape(t)):
            long, y, z = self._section(t[i])
            up = np.interp(s[i], long, z)
            out[i] = (self.x_low(t[i]) + (self.x_high(t[i]) - self.x_low(t[i])) * max(up, 0) ** self.rake, self.half(t[i]) * np.interp(s[i], long, y), self.low(t[i]) + (self.high(t[i]) - self.low(t[i])) * up)
        return out

    def at(self, t, s, out=0.0, side=1):
        """Points on one side at shares of the length and of the way up a frame, `out` proud of the skin."""
        t, s, out = np.broadcast_arrays(np.asarray(t, float), np.asarray(s, float), np.asarray(out, float))
        spots = self._bare(t, s)
        if np.any(out != 0):
            e = 0.004
            ahead = self._bare(np.minimum(t + e, 1), s) - self._bare(np.maximum(t - e, 0), s)
            up = self._bare(t, np.minimum(s + e, 1)) - self._bare(t, np.maximum(s - e, 0))
            facing = unit(np.cross(up, ahead))
            spots = spots + facing * out[..., None]
            spots[..., 1] = np.maximum(spots[..., 1], 0)
        return spots * (1, side, 1)

    def share(self, t, z):
        """How far up its frame a height lies."""
        t, z = np.broadcast_arrays(np.asarray(t, float), np.asarray(z, float))
        out = np.empty(t.shape)
        for i in np.ndindex(t.shape):
            long, _, up = self._section(t[i])
            out[i] = np.interp((z[i] - self.low(t[i])) / (self.high(t[i]) - self.low(t[i])), up, long)
        return out

    def wide(self, x, z, inset=0.0):
        """How far from the middle the skin is at a place along her and a height."""
        t = np.linspace(0, 1, 81)
        line = self._bare(t, self.share(t, np.full(81, z)))
        return float(np.interp(x, line[:, 0], line[:, 1], right=0.0)) - inset

    def under(self, x, y=0.0):
        """How high the skin is above a place under her."""
        t, s = np.meshgrid(np.linspace(0, 1, 61), np.linspace(0, 1, 41), indexing="ij")
        spots = self._bare(t, s).reshape(-1, 3)
        return float(spots[np.argmin(np.hypot(spots[:, 0] - x, spots[:, 1] - abs(y)) + spots[:, 2] * 1e-3), 2])

    def rail(self, x):
        """How high her rail is at a place along her."""
        t = np.linspace(0, 1, 81)
        return float(np.interp(x, self.x_high(t), self.high(t)))


def both(p, hull, ts, rows, paint, edge=CUT):
    """A band of the skin on both sides; `rows` are (share up the frame, how far out) pairs."""
    s, out = np.array([r[0] for r in rows], float), np.array([r[1] for r in rows], float)
    s = np.stack([np.broadcast_to(one, len(ts)) for one in s], 1) if s.ndim == 1 else s
    grid = hull.at(ts[:, None], s, out[None] if out.ndim == 1 else out)
    for side in (1, -1):
        p.sheet(grid * (1, side, 1), paint, (0, side, -0.2), edge)


def painted(p, hull, ts, z0, z1, rows, paint, out=0.0):
    """A band of paint round the hull between two heights, each a number or a function of the share of her length."""
    low, high = (np.array([z(t) if callable(z) else z for t in ts]) for z in (z0, z1))
    k = np.linspace(0, 1, rows + 1)
    s = hull.share(ts[:, None], np.clip(low[:, None] + (high - low)[:, None] * k, hull.low(ts)[:, None], hull.high(ts)[:, None]))
    grid = hull.at(ts[:, None], s, out)
    for side in (1, -1):
        p.sheet(grid * (1, side, 1), paint, (0, side, -0.2))


def stem_to_stern(count, bow=1.6):
    """Shares of a boat's length, closer together towards her bow."""
    return 1 - (1 - np.linspace(0, 1, count)) ** bow


# ---------- Dinghies ----------

def trestle(p, x, half, high, paint):
    """A sawhorse with splayed legs, its bearer padded with old carpet."""
    p.beam((x, -half, high - 0.03), (x, half, high - 0.03), 0.055, 0.06, paint, chamfer=0.006)
    for y in (-half + 0.05, half - 0.05):
        for s in (-1, 1):
            p.beam((x + 0.012 * s, y * 0.98, high - 0.012), (x + 0.115 * s, y * 1.06, 0.0), 0.034, 0.02, paint, (1, 0, 0), 0.004)
        p.beam((x - 0.075, y * 1.03, 0.115), (x + 0.075, y * 1.03, 0.115), 0.016, 0.034, paint)
    p.beam((x + 0.06, -half + 0.05, 0.125), (x + 0.06, half - 0.05, 0.125), 0.014, 0.032, paint)


CLINKER = Hull(
    half=smooth((0, 0.292), (0.2, 0.352), (0.45, 0.38), (0.7, 0.318), (0.88, 0.17), (0.96, 0.066), (1, 0.0)),
    high=smooth((0, 0.655), (0.3, 0.618), (0.5, 0.615), (0.75, 0.66), (1, 0.775)),
    low=smooth((0, 0.355), (0.12, 0.322), (0.5, 0.308), (0.85, 0.316), (1, 0.33)),
    x_high=smooth((0, -0.93), (1, 0.93)), x_low=smooth((0, -0.87), (0.5, -0.02), (1, 0.8)),
    foot=(smooth((0, 0.5), (0.45, 0.62), (0.8, 0.28), (1, 0.12)), smooth((0, 0.12), (0.45, 0.04), (0.8, 0.22), (1, 0.33))),
    turn=(smooth((0, 0.96), (0.45, 1.04), (0.85, 0.72), (1, 0.6)), smooth((0, 0.4), (0.45, 0.3), (0.85, 0.52), (1, 0.66))), rake=0.42)


def clinker_dinghy(level):
    """A clinker dinghy right way up on two trestles, her planks lapped, with ribs, thwarts, bottom boards and her oars."""
    p, hull = Pile(level), CLINKER
    cream, blue, oak = look("gloss", 0xF0EBDF), look("gloss", 0x2F6F9A), look("plank", 0x9A6238)
    inside, pale = look("plank", 0xB98350), look("plank", 0xCFA468)
    ts = stem_to_stern((24, 12, 7)[level])
    strakes = 8 if level < 2 else 1
    for k in range(strakes):
        s0, s1, lap = k / strakes, (k + 1) / strakes, 0.0085 if level < 2 else 0
        rows = [(s0, 0.0), (s0 + 0.004, lap), ((s0 + s1) / 2, lap * 0.62), (s1, 0.001)] if level == 0 else [(s0, lap), (s1, 0.0)] if level == 1 else [(u, 0) for u in (0, 0.3, 0.6, 1)]
        both(p, hull, ts, rows, blue if k == strakes - 1 and level < 2 else cream, 30)
    both(p, hull, ts[:-1], [(u, -0.011) for u in np.linspace(1, 0.02, (9, 5, 3)[level])], inside, ROUND)
    # The transom, hollowed on top for a sculling oar.
    s = np.linspace(0.02, 1, (12, 7, 4)[level])
    edge = hull.at(np.zeros_like(s), s)
    top = [(edge[-1][0], y, 0.655 + z) for y, z in ((0.16, 0.018), (0.045, 0.026), (0.036, -0.004), (-0.036, -0.004), (-0.045, 0.026), (-0.16, 0.018))]
    face = np.concatenate([edge, top, edge[::-1] * (1, -1, 1)])
    p.loft([face + (-0.006, 0, 0), face + (0.018, 0, 0)], cream)
    # Keel, stem and rubbing strakes.
    t = np.linspace(0, 1, 15)
    keel = np.stack([hull.x_low(t), 0 * t, hull.low(t) - 0.012], -1)
    p.sweep(keel, loop(0.03, 0.034, 0), oak)
    p.loft([[(-0.875, y, 0.312), (-0.45, y, 0.29), (-0.45, y, 0.31), (-0.875, y, 0.36)] for y in (-0.012, 0.012)], oak)
    stem = hull.at(np.ones(9), np.linspace(0, 1, 9))
    p.sweep(np.concatenate([stem + (0.006, 0, 0), [stem[-1] + (0.018, 0, 0.035)]]), loop(0.03, 0.04, 0.008, 1), oak, (0, 1, 0))
    for side in (1, -1):
        gunwale = hull.at(ts, np.ones_like(ts), 0.004, side)
        p.sweep(gunwale + (0, 0, 0.004), loop(0.036, 0.024, 0.007, 1), oak)
        low = hull.at(ts, np.full_like(ts, 0.875), 0.008, side)
        if level == 0:
            p.sweep(low, loop(0.012, 0.012, 0), oak)
    # Bent ribs, the risers that carry the thwarts, and the boards underfoot.
    for x in np.linspace(0.08, 0.86, 13) if level == 0 else np.linspace(0.12, 0.8, 6) if level == 1 else ():
        u = np.linspace(0.995, 0.05, 9)
        rib = hull.at(np.full(9, x), u, -0.0155)
        for side in (1, -1):
            p.sweep(rib * (1, side, 1), loop(0.019, 0.007, 0), oak, (0, -side, 0.35))
    deck = 0.378
    if level < 2:
        for y in (-0.12, -0.04, 0.04, 0.12):
            fore = max(x for x in np.linspace(0, 0.6, 31) if hull.wide(x, deck - 0.01) > abs(y) + 0.055)
            p.beam((-0.72, y, deck), (fore, y, deck), 0.068, 0.011, pale)
        for side in (1, -1):
            u = np.linspace(0.05, 0.86, 9)
            p.sweep(hull.at(u, hull.share(u, np.full(9, 0.525)), -0.02, side), loop(0.013, 0.03, 0), oak)
    for x, deep in ((-0.66, 0.2), (-0.14, 0.13), (0.34, 0.12)):
        ends = [hull.wide(x + d, 0.548, 0.014) for d in (-deep / 2, deep / 2)]
        p.loft([[(x - deep / 2, -ends[0], z), (x + deep / 2, -ends[1], z), (x + deep / 2, ends[1], z), (x - deep / 2, ends[0], z)] for z in (0.541, 0.561)], pale)
        if level == 0:
            for side in (1, -1):
                w = hull.wide(x, 0.6, 0.02)
                p.loft([[(x + dx, side * (w - 0.075), 0.561), (x + dx, side * w, 0.561), (x + dx, side * (w + 0.008), 0.615), (x + dx, side * (w - 0.02), 0.59)] for dx in (-0.01, 0.01)], oak)
            p.beam((x, 0, 0.38), (x, 0, 0.541), 0.024, 0.024, oak, (1, 0, 0))
    # A breasthook in the bow and knees at the transom.
    tip = [hull.at(np.array(u), np.array(1.0), -0.01) for u in (0.88, 0.94, 0.985)]
    p.loft([[(q[0], q[1], q[2] - 0.004 + lift) for q in tip] + [(q[0], -q[1], q[2] - 0.004 + lift) for q in tip[::-1]] + [(tip[0][0] + 0.03, 0, tip[0][2] + lift)] for lift in (-0.014, 0.012)], oak)
    # Rowlocks, and the oars laid along the thwarts with their blades aft.
    bronze = look("metal", 0xA87F42)
    for side in (1, -1):
        for x in (-0.36, 0.12):
            y, z = hull.wide(x, 0.61), hull.rail(x)
            p.beam((x - 0.035, y * side, z + 0.017), (x + 0.035, y * side, z + 0.017), 0.028, 0.012, oak)
            if level < 2:
                with p.put((x, y * side, z + 0.055)):
                    p.pipe(arc((0, 0, 0), 0.026, 155, 385, 9), 0.0055, bronze, 5)
                    p.pipe([(0, 0, -0.026), (0, 0, -0.045)], 0.0055, bronze, 5)
    for side, a, b in ((1, (-0.8, 0.13, 0.578), (0.72, 0.075, 0.592)), (-1, (-0.84, -0.06, 0.578), (0.68, -0.115, 0.59))):
        a, b = np.array(a), np.array(b)
        ahead = unit(b - a)
        spot = lambda u, a=a, b=b: a + (b - a) * u
        p.pipe([spot(u) for u in (0.2, 0.4, 0.84, 0.86, 0.985, 1.0)], [0.0115, 0.0145, 0.0155, 0.011, 0.011, 0.008], pale, 8)
        p.pipe([spot(0.66), spot(0.76)], 0.0185, look("rubber", 0x5A3524), 8)
        u = np.linspace(0, 0.24, 7)
        w = np.interp(u, (0, 0.02, 0.1, 0.2, 0.24), (0.026, 0.036, 0.036, 0.02, 0.012))
        across = np.cross(ahead, UP)
        p.loft([[spot(v) + across * k * wide + (0, 0, 0.005 * lift) for k, lift in ((-1, 0), (0, 1), (1, 0), (0, -1))] for v, wide in zip(u, w)], blue if side > 0 else pale, 50)
    p.coil((0.6, 0.0, 0.386), 0.065, 0.0085, 3.4, look("cloth", ROPE))
    p.pipe(curve([(0.66, 0.02, 0.42), (0.78, 0.01, 0.6), (0.9, 0.03, 0.79), (0.945, 0.045, 0.72), (0.93, 0.05, 0.5), (0.915, 0.07, 0.3), (0.93, 0.05, 0.12)], 5), 0.0085, look("cloth", ROPE), 6)
    if level < 2:
        p.lathe([(0.03, 0.0), (0.038, 0.062), (0.041, 0.064), (0.036, 0.06), (0.028, 0.006)], look("gloss", 0xCF4F43), (-0.4, 0.05, 0.384), n=12)
    for x in (-0.52, 0.46):
        trestle(p, x, 0.34, 0.292, look("post", 0x8A6546))
        w = hull.wide(x, 0.345)
        for side in (1, -1):
            p.loft([[(x + dx, side * 0.05, 0.292), (x + dx, side * (w + 0.05), 0.292), (x + dx, side * (w + 0.045), 0.36), (x + dx, side * (w - 0.01), 0.332)] for dx in (-0.022, 0.022)], look("post", 0x8A6546))
    return p.parts()


TENDER = Hull(
    half=smooth((0, 0.318), (0.25, 0.352), (0.55, 0.352), (0.78, 0.27), (0.92, 0.15), (1, 0.0)),
    high=smooth((0, 0.585), (0.4, 0.588), (0.7, 0.612), (1, 0.69)),
    low=smooth((0, 0.292), (0.4, 0.27), (0.7, 0.292), (0.9, 0.375), (1, 0.47)),
    x_high=smooth((0, -0.56), (1, 0.93)), x_low=smooth((0, -0.52), (1, 0.8)),
    foot=(smooth((0, 0.62), (0.6, 0.55), (1, 0.3)), smooth((0, 0.16), (0.6, 0.2), (1, 0.4))),
    turn=(smooth((0, 0.98), (0.6, 0.98), (1, 0.75)), smooth((0, 0.17), (0.6, 0.24), (1, 0.6))), rake=0.6)


def outboard(p):
    """A small outboard motor, built upright about its clamp and facing ahead: cowl, leg, propeller and tiller."""
    cowl, leg = look("gloss", BLACK), look("gloss", 0x8F989F)
    with p.put((-0.075, 0, 0.055)):
        k = (4, 2, 1)[p.level]
        rows = ((0.03, 0.0), (0.008, 0.012), (0.0, 0.05), (0.002, 0.085), (0.012, 0.12), (0.035, 0.146), (0.062, 0.153))
        p.loft([[(x - 0.12 * i, y, z) for x, y in loop(0.2 - 2 * i, 0.142 - 2 * i, max(0.05 - i * 0.55, 0.004), k)] for i, z in rows], cowl, 50)
        p.loft([[(x, y, z) for x, y in loop(0.204, 0.146, 0.052, k)] for z in (0.036, 0.046)], look("gloss", 0xF0C65A))
        p.loft([[(x, y, z) for x, y in loop(wide, deep, 0.03, k)] for wide, deep, z in ((0.1, 0.07, -0.05), (0.15, 0.1, -0.01), (0.15, 0.1, 0.004))], leg, 50)
    wing = lambda x0, x1, thick, z: [(x0 + (x1 - x0) * u, thick / 2 * v, z) for u, v in ((0, 0), (0.12, 0.7), (0.4, 1), (0.75, 0.6), (1, 0), (0.75, -0.6), (0.4, -1), (0.12, -0.7))]
    p.loft([wing(-0.03, -0.13, 0.05, 0.02), wing(-0.035, -0.13, 0.042, -0.2), wing(-0.035, -0.135, 0.034, -0.37)], leg, ROUND)
    p.loft([[(x, y, z) for x, y in ((-0.02, 0.0), (-0.05, 0.035), (-0.17, 0.045), (-0.19, 0.0), (-0.17, -0.045), (-0.05, -0.035))] for z in (-0.292, -0.284)], leg)
    p.lathe([(0.004, -0.13), (0.02, -0.11), (0.026, -0.06), (0.026, 0.0), (0.021, 0.02)], leg, (-0.13, 0, -0.355), (0, -90, 0), 10, ROUND)
    p.loft([[(x, y, z) for x, z in ((-0.03, -0.37), (-0.12, -0.37), (-0.12, -0.45), (-0.09, -0.455))] for y in (-0.005, 0.005)], leg)
    with p.put((-0.165, 0, -0.355), (0, -90, 0)):
        propeller(p, 0.066, look("metal", 0xB9BFC4))
    p.pipe([(0.02, 0.0, 0.075), (0.1, 0.0, 0.09), (0.2, 0.0, 0.085)], 0.0115, cowl, 7)
    p.pipe([(0.2, 0.0, 0.085), (0.285, 0.0, 0.08)], [0.016, 0.0175], look("rubber", BLACK), 8)


def clamp(p, metal):
    """The bracket an outboard hangs from, screwed down on the transom."""
    for y in (-0.05, 0.05):
        p.beam((0.012, y, -0.1), (0.012, y, 0.03), 0.03, 0.016, metal, (1, 0, 0))
        p.beam((-0.05, y, 0.022), (0.05, y, 0.022), 0.03, 0.014, metal)
        p.beam((0.046, y, 0.026), (0.046, y, -0.06), 0.03, 0.012, metal, (1, 0, 0))
        p.pipe([(0.05, y, -0.045), (0.085, y, -0.045)], 0.007, metal, 6)
        p.pipe([(0.085, y - 0.022, -0.045), (0.085, y + 0.022, -0.045)], 0.005, metal, 5)
    p.pipe([(-0.045, -0.062, 0.012), (-0.045, 0.062, 0.012)], 0.012, metal, 8)


def propeller(p, radius, paint, blades=3):
    """Twisted blades round a hub, turned about z."""
    p.lathe([(radius * 0.2, -radius * 0.3), (radius * 0.24, 0), (radius * 0.18, radius * 0.35), (radius * 0.05, radius * 0.5)], paint, n=10, edge=ROUND)
    m = (6, 4, 3)[p.level]
    for k in range(blades):
        rows = []
        for u in np.linspace(0, 1, m):
            r, wide, lean = radius * (0.15 + 0.85 * u), radius * 0.62 * math.sin(0.35 + 2.55 * u) + 0.0005, math.radians(62 - 36 * u)
            rows.append([(wide * v * math.cos(lean), r * math.sqrt(max(1 - (wide * v / max(r, 1e-6)) ** 2 * 0.3, 0.2)), wide * v * math.sin(lean) + 0.03 * radius * u) for v in (-0.5, 0, 0.5)])
        with p.put(turn=(0, 0, k * 360 / blades)):
            p.sheet(rows, paint, UP)


def wheel(p, at, radius, wide):
    """A trolley's wheel, its axle along y: a fat tyre on a plastic rim."""
    with p.put(at, (90, 0, 0)):
        w = wide / 2
        p.lathe([(radius * 0.58, -w * 0.8), (radius * 0.8, -w), (radius * 0.95, -w * 0.8), (radius, -w * 0.4), (radius * 0.985, 0), (radius, w * 0.4), (radius * 0.95, w * 0.8), (radius * 0.8, w), (radius * 0.58, w * 0.8)], look("rubber", BLACK), n=22, edge=50)
        p.lathe([(radius * 0.6, -w * 0.72), (radius * 0.5, -w * 0.4), (radius * 0.22, -w * 0.5), (radius * 0.2, -w * 1.15), (0.0, -w * 1.15)], look("gloss", 0xF0C65A), n=16)
        p.lathe([(0.0, w * 1.15), (radius * 0.2, w * 1.15), (radius * 0.22, w * 0.5), (radius * 0.5, w * 0.4), (radius * 0.6, w * 0.72)], look("gloss", 0xF0C65A), n=16)


def trolley_dinghy(level):
    """A moulded dinghy on her launching trolley, her outboard tipped up."""
    p, hull = Pile(level), TENDER
    teal, trim, liner = look("gloss", 0x3F7F8D), look("gloss", 0xF0C65A), look("gloss", 0xDDE0DA)
    galv, rubber = look("metal", 0x9AA2A7), look("rubber", BLACK)
    ts = stem_to_stern((23, 12, 7)[level], 1.8)
    both(p, hull, ts, [(u, 0) for u in np.linspace(0, 1, (12, 7, 4)[level])], teal, 50)
    # Moulded spray rails, and a pale line under the fender.
    for u, thick in ((0.24, 0.011), (0.5, 0.014)) if level < 2 else ():
        for side in (1, -1):
            t = np.linspace(0.02, 0.95, 15)
            p.sweep(hull.at(t, np.full(15, u), 0.002, side), loop(0.022, thick, 0), teal)
    if level < 2:
        both(p, hull, ts, [(0.8, 0.002), (0.85, 0.002)], liner, ROUND)
    fender = lambda side: hull.at(ts, np.full_like(ts, 0.985), 0.008, side)
    path = np.concatenate([fender(1), fender(-1)[-2::-1]])
    p.pipe(path, 0.021, trim, 8)
    s = np.linspace(0.02, 1, (10, 6, 4)[level])
    edge = hull.at(np.zeros_like(s), s)
    face = np.concatenate([edge, [(edge[-1][0], 0.12, 0.585), (edge[-1][0], 0.1, 0.565), (edge[-1][0], -0.1, 0.565), (edge[-1][0], -0.12, 0.585)], edge[::-1] * (1, -1, 1)])
    p.loft([face + (-0.004, 0, 0), face + (0.03, 0, 0)], teal)
    p.beam((-0.572, -0.09, 0.5), (-0.572, 0.09, 0.5), 0.012, 0.12, look("wood", 0x9A6F49), UP)
    # The liner: its rim, sides and floor, then the benches moulded into it.
    floor = 0.372
    inner = stem_to_stern((19, 10, 6)[level], 1.6) * 0.97
    k = np.linspace(0, 1, (6, 4, 3)[level])
    up = hull.share(inner[:, None], floor + (hull.high(inner)[:, None] - floor) * (1 - k))
    grid = hull.at(inner[:, None], up, -0.026)
    for side in (1, -1):
        p.sheet(grid * (1, side, 1), liner, (0, -side, 0.3))
        rim = np.stack([hull.at(inner, np.ones_like(inner), 0.0, side), hull.at(inner, np.ones_like(inner), -0.027, side) + (0, 0, 0.002)], 1)
        p.sheet(rim, liner, UP)
    p.sheet(np.stack([grid[:, -1] * (1, v, 1) for v in np.linspace(-1, 1, 5)], 1), look("matt", 0xB9BFBA), UP)
    cap = hull.at(np.linspace(0.8, 0.998, 7), np.ones(7), -0.006)
    p.sheet(np.stack([cap * (1, v, 1) + (0, 0, 0.006 + 0.018 * (1 - v * v)) for v in np.linspace(-1, 1, 5)], 1), liner, UP)
    for x0, x1, high in ((-0.53, -0.34, 0.5), (-0.02, 0.14, 0.505), (0.5, 0.86, 0.565)):
        rows = []
        for i, z in ((0.0, floor), (0.0, high - 0.014), (0.008, high), (0.02, high + 0.003)):
            xs = np.linspace(x0 + i, x1 - i, 5 if x1 > 0.4 else 2)
            side = [(x, max(hull.wide(x, min(z, 0.58), 0.024), 0.006), max(z, min(hull.under(x) + 0.03, high - 0.02) if z == floor else z)) for x in xs]
            rows.append([*side, *[(x, -y, z1) for x, y, z1 in side[::-1]]])
        p.loft(rows, liner, CUT)
    if level < 2:
        p.slab((0.62, 0, 0.567), (0.15, 0.16, 0.007), look("matt", 0xB9BFBA), 0.025, 0.003)
        p.lathe([(0.014, 0), (0.014, 0.004)], look("metal", GALV), (0.575, 0, 0.574), n=10)
    # Fuel tank and hose, a baler's rope, and rowlocks.
    red, hose = look("gloss", 0xCF4F43), look("rubber", BLACK)
    p.slab((-0.24, 0.15, floor), (0.17, 0.12, 0.085), red, 0.025, 0.014)
    p.lathe([(0.016, 0), (0.016, 0.016)], hose, (-0.27, 0.15, floor + 0.085), n=10)
    p.pipe(curve([(-0.2, 0.15, floor + 0.09), (-0.24, 0.05, floor + 0.12), (-0.36, 0.04, 0.53), (-0.5, 0.05, 0.6), (-0.53, 0.03, 0.66)], 5), 0.006, hose, 5)
    for x in (-0.12, 0.3) if level < 2 else ():
        for side in (1, -1):
            y, z = hull.wide(x, 0.575, 0.013) * side, hull.rail(x)
            p.slab((x, y, z), (0.05, 0.026, 0.012), hose, 0.006)
            with p.put((x, y, z + 0.038)):
                p.pipe(arc((0, 0, 0), 0.023, 150, 390, 9), 0.005, look("metal", GALV), 5)
    # A life jacket thrown on the middle bench.
    vest = look("cloth", 0xE8823C)
    with p.put((0.06, -0.1, 0.508), (0, 0, 24)):
        for y in (-0.052, 0.052):
            p.slab((0, y, 0), (0.2, 0.095, 0.045), vest, 0.03, 0.017)
            if level < 2:
                p.beam((0.03, y - 0.05, 0.024), (0.03, y + 0.05, 0.024), 0.014, 0.047, hose)
        p.slab((-0.1, 0, 0.006), (0.06, 0.15, 0.05), vest, 0.028, 0.018)
    with p.put((-0.575, 0, 0.572)):
        clamp(p, galv)
    with p.put((-0.6, 0, 0.6), (0, 60, 0), 0.92):
        outboard(p)
    # The trolley: an axle, two arms that meet under the bow, padded cradles, a prop wheel and a handle.
    p.beam((-0.12, -0.36, 0.115), (-0.12, 0.36, 0.115), 0.036, 0.036, galv, chamfer=0.006)
    for side in (1, -1):
        wheel(p, (-0.12, 0.4 * side, 0.115), 0.114, 0.068)
        p.pipe(curve([(-0.3, 0.27 * side, 0.135), (0.05, 0.25 * side, 0.135), (0.45, 0.1 * side, 0.145), (0.7, 0.02 * side, 0.16)], 5), 0.0165, galv, 8)
        for x in (-0.3, 0.12):
            y = 0.2 * side
            z = hull.under(x, y) + 0.004
            p.beam((x, y * 1.2, 0.13), (x, y, z - 0.03), 0.03, 0.03, galv, (1, 0, 0))
            p.beam((x - 0.075, y, z - 0.014), (x + 0.075, y, z - 0.014), 0.055, 0.026, rubber, (0, -0.25 * side, 1), 0.006)
    for x in (-0.3, 0.12):
        p.pipe([(x, -0.25, 0.135), (x, 0.25, 0.135)], 0.0145, galv, 7)
    p.pipe(curve([(0.66, 0, 0.158), (0.8, 0, 0.17), (0.9, 0, 0.225), (0.96, 0, 0.36)], 5), 0.0175, galv, 8)
    p.pipe([(0.965, -0.13, 0.37), (0.965, 0.13, 0.37)], 0.0155, galv, 8)
    for side in (1, -1):
        p.pipe([(0.965, 0.075 * side, 0.37), (0.965, 0.14 * side, 0.37)], 0.02, rubber, 8)
    p.beam((0.6, 0, 0.15), (0.6, 0, hull.under(0.6) + 0.004), 0.05, 0.07, rubber, (1, 0, 0))
    p.pipe([(0.74, 0, 0.17), (0.74, 0, 0.07)], 0.013, galv, 7)
    wheel(p, (0.74, 0, 0.056), 0.056, 0.036)
    # The painter, made fast to the handle.
    p.pipe(curve([(0.9, 0.0, 0.62), (0.955, 0.02, 0.54), (0.97, 0.03, 0.42), (0.965, 0.05, 0.39), (0.985, 0.045, 0.35), (0.97, 0.06, 0.2), (0.95, 0.09, 0.012), (0.86, 0.14, 0.012), (0.78, 0.1, 0.012)], 5), 0.0085, look("cloth", ROPE), 6)
    return p.parts()


# ---------- Yachts laid up ----------

def foil(x0, x1, thick, z, n=12):
    """A streamlined outline from its blunt end at x0 to its sharp one at x1, `thick` across."""
    u = (1 - np.cos(np.linspace(0, math.pi, n // 2 + 1))) / 2
    half = 2.95 * thick * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u**2 + 0.2843 * u**3 - 0.1036 * u**4) / 0.59 * 0.59 * 1.7
    top = [(x0 + (x1 - x0) * a, b, z) for a, b in zip(u, half)]
    return np.array(top + [(x, -y, z1) for x, y, z1 in top[-2:0:-1]])


def ladder(p, foot, top, wide, rungs, paint, round_rungs=True):
    """A ladder leaning on a hull, its rails side by side along x."""
    foot, top = np.array(foot, float), np.array(top, float)
    for s in (-0.5, 0.5):
        p.beam(foot + (s * wide, 0, 0), top + (s * wide * 0.92, 0, 0), 0.022, 0.04, paint, (1, 0, 0), 0.004)
    for u in np.linspace(0.08, 0.95, rungs):
        at = foot + (top - foot) * u
        if round_rungs:
            p.pipe([at - (wide * 0.48, 0, 0), at + (wide * 0.48, 0, 0)], 0.0115, paint, 6)
        else:
            p.beam(at - (wide * 0.48, 0, 0), at + (wide * 0.48, 0, 0), 0.036, 0.014, paint)


def standing_line(p, points, radius=0.0042, paint=None):
    """Rigging wire, thicker from further off so that it is still seen."""
    p.pipe(points, radius, paint or look("metal", 0x59606A), 4)


def halyard(p, foot, head, bow, paint):
    """A slack line beside a mast, on the bone `slap`, which lets it beat to and fro between its two ends."""
    t = np.linspace(0, 1, (13, 9, 5)[p.level])
    foot, head = np.array(foot, float), np.array(head, float)
    path = foot + (head - foot) * t[:, None] + np.array(bow) * np.sin(t * math.pi)[:, None]
    with p.follow("slap"):
        p.pipe(path, 0.0045, paint, 4)


SLOOP = Hull(
    half=smooth((0, 0.4), (0.18, 0.462), (0.42, 0.5), (0.62, 0.452), (0.82, 0.275), (0.94, 0.105), (1, 0.0)),
    high=smooth((0, 1.095), (0.35, 1.1), (0.65, 1.14), (1, 1.24)),
    low=smooth((0, 0.72), (0.15, 0.6), (0.4, 0.475), (0.6, 0.465), (0.8, 0.54), (0.94, 0.68), (1, 0.78)),
    x_high=smooth((0, -1.36), (1, 1.42)), x_low=smooth((0, -1.3), (1, 1.33)),
    foot=(smooth((0, 0.72), (0.5, 0.62), (0.85, 0.34), (1, 0.14)), smooth((0, 0.02), (0.5, 0.05), (0.85, 0.22), (1, 0.33))),
    turn=(smooth((0, 1.02), (0.5, 1.05), (0.85, 0.84), (1, 0.6)), smooth((0, 0.34), (0.5, 0.36), (0.85, 0.54), (1, 0.66))), rake=0.62)


def cradle(p, hull, xs, high):
    """A welded steel cradle: a bolted base and screw jacks with rubber pads against the hull."""
    red, dark, thread = look("rusty", 0x8C4A3A), look("gloss", BLACK), look("metal", 0xD0D5D9)
    for x in xs:
        p.beam((x, -0.7, 0.045), (x, 0.7, 0.045), 0.075, 0.07, red, chamfer=0.008)
        for side in (1, -1):
            p.beam((x, 0.615 * side, 0.07), (x, 0.585 * side, high - 0.2), 0.058, 0.058, red, (1, 0, 0), 0.007)
            p.beam((x, 0.3 * side, 0.08), (x, 0.585 * side, 0.38), 0.034, 0.034, red, (1, 0, 0))
            p.slab((x, 0.68 * side, 0.0), (0.12, 0.1, 0.012), red, 0.006)
            t = float(np.interp(x, hull.x_high(np.linspace(0, 1, 41)), np.linspace(0, 1, 41)))
            u = float(hull.share(t, high))
            touch, off = hull.at(np.array(t), np.array(u), 0.0, side), hull.at(np.array(t), np.array(u), 0.05, side)
            way = unit(touch - off)
            back = np.array((x, 0.588 * side, high - 0.215))
            p.pipe([back, off + (off - touch) * 0.2], 0.0165, thread, 9)
            p.lathe([(0.034, -0.012), (0.034, 0.012)], red, back + (off - back) * 0.3, (0, 0, 0), 6, exact=True)
            with p.aim(off - way * 0.004, way):
                p.slab((0, 0, 0), (0.17, 0.12, 0.02), red, 0.012)
                p.slab((0, 0, 0.018), (0.185, 0.135, 0.038), dark, 0.02, 0.008)
    for side in (1, -1):
        p.beam((xs[0] - 0.1, 0.44 * side, 0.1), (xs[-1] + 0.1, 0.44 * side, 0.1), 0.05, 0.05, red, chamfer=0.006)
    p.beam((xs[0], -0.42, 0.1), (xs[-1], 0.42, 0.1), 0.03, 0.02, red)


def rails(p, hull, xs, high, paint):
    """Stanchions along both rails with two wires between them."""
    for side in (1, -1):
        feet = [(x, hull.wide(x, hull.rail(x) - 0.01, 0.03) * side, hull.rail(x)) for x in xs]
        for x, y, z in feet:
            p.pipe([(x, y, z), (x, y * 1.02, z + high)], 0.0068, paint, 6)
            if p.level == 0:
                p.lathe([(0.017, 0), (0.017, 0.006), (0.01, 0.022)], paint, (x, y, z), n=8)
        for share in (0.52, 0.97):
            standing_line(p, [(x, y * (1 + 0.02 * share), z + high * share) for x, y, z in feet], 0.0034, paint)


def modern_sloop(level):
    """A white fin-keeled sloop laid up in a steel cradle, blue covers over her cockpit, her boom and her furled jib."""
    p, hull = Pile(level), SLOOP
    white, boot, copper = look("gloss", 0xF1EDE2), look("gloss", 0x2C5F86), look("deck", 0x7D3F38)
    blue, metal, lead = look("cloth", 0x3D7FA8), look("metal", 0xD0D5D9), look("rusty", 0x5F6972)
    dark, black, deck = look("glass", 0x27343D), look("gloss", BLACK), look("matt", 0xDAD8CE)
    ts = stem_to_stern((29, 14, 8)[level], 1.7)
    line = 0.765
    painted(p, hull, ts, 0.0, line, (9, 5, 2)[level], copper)
    painted(p, hull, ts, line, line + 0.034, 1, boot)
    painted(p, hull, ts, line + 0.034, lambda t: hull.high(t), (6, 3, 2)[level], white)
    if level < 2:
        painted(p, hull, ts, lambda t: hull.high(t) - 0.066, lambda t: hull.high(t) - 0.046, 1, boot, 0.0022)
    # The transom, with its bathing ladder folded up and a locker's door.
    s = np.linspace(0.02, 1, (13, 8, 4)[level])
    edge = hull.at(np.zeros_like(s), s)
    p.loft([np.concatenate([edge, edge[::-1] * (1, -1, 1)]) + (d, 0, 0) for d in (-0.001, 0.02)], white)
    if level < 2:
        p.beam((-1.352, -0.12, 0.93), (-1.352, 0.12, 0.93), 0.012, 0.19, deck, chamfer=0.004)
        for y in (0.2, 0.3):
            p.pipe([(-1.352, y, 0.82), (-1.375, y, 1.09)], 0.0075, metal, 6)
        for z in (0.85, 0.92, 0.99, 1.06):
            p.pipe([(-1.36 - (z - 0.85) * 0.08, 0.2, z), (-1.36 - (z - 0.85) * 0.08, 0.3, z)], 0.0085, metal, 6)
    # Deck and toe rails.
    rim = hull.at(ts, np.ones_like(ts))
    p.sheet(np.stack([rim * (1, v, 1) + np.stack([0 * ts, 0 * ts, 0.032 * (1 - v * v) * np.minimum(rim[:, 1] / 0.2, 1)], -1) for v in np.linspace(-1, 1, 5)], 1), deck, UP)
    for side in (1, -1):
        p.sweep(hull.at(ts, np.ones_like(ts), -0.007, side) + (0, 0, 0.008), loop(0.012, 0.026, 0), metal)
    # Fin and bulb, rudder, and the drive with its folding propeller.
    n = (14, 10, 6)[level]
    p.loft([foil(a, b, t, z, n) for a, b, t, z in ((0.2, -0.36, 0.085, 0.53), (0.17, -0.335, 0.066, 0.465), (0.13, -0.31, 0.056, 0.3), (0.1, -0.29, 0.05, 0.13))], lead, ROUND)
    p.lathe([(0.004, -0.36), (0.034, -0.32), (0.058, -0.22), (0.068, -0.06), (0.062, 0.1), (0.038, 0.24), (0.012, 0.31), (0.002, 0.32)], lead, (-0.1, 0, 0.13), (0, 90, 0), 14, ROUND)
    p.loft([foil(a, b, t, z, n) for a, b, t, z in ((-1.0, -1.2, 0.036, 0.69), (-1.0, -1.205, 0.036, 0.6), (-1.03, -1.19, 0.026, 0.27), (-1.05, -1.17, 0.02, 0.25))], copper, ROUND)
    p.pipe([(-1.06, 0, 0.58), (-1.06, 0, 0.74)], 0.017, metal, 8)
    p.loft([foil(a, b, t, z, n) for a, b, t, z in ((-0.55, -0.72, 0.07, 0.56), (-0.58, -0.7, 0.05, 0.47), (-0.585, -0.69, 0.045, 0.385))], lead, ROUND)
    p.lathe([(0.004, -0.1), (0.022, -0.08), (0.029, -0.02), (0.027, 0.07), (0.022, 0.09)], lead, (-0.645, 0, 0.372), (0, -90, 0), 10, ROUND)
    with p.put((-0.755, 0, 0.372), (0, -90, 20)):
        propeller(p, 0.085, look("metal", 0xA87F42), 2)
    # The coachroof with its long dark windows.
    pane = (0.07, 0.72)
    span = np.array(sorted({*np.linspace(0, 1, (11, 7, 4)[level]), *pane}))
    long_, wide_, tall_ = smooth((0, -0.42), (1, 0.74)), smooth((0, 0.305), (0.45, 0.27), (0.8, 0.17), (1, 0.09)), smooth((0, 0.165), (0.5, 0.15), (0.8, 0.075), (1, 0.004))
    base = lambda x: hull.rail(x) + 0.012
    shape = np.array([(1, -0.1), (0.997, 0.03), (0.985, 0.215), (0.96, 0.42), (0.93, 0.67), (0.9, 0.8), (0.76, 0.98), (0.4, 1.08), (0, 1.12)])
    shape = np.concatenate([shape, shape[-2::-1] * (-1, 1)])
    p.loft([[(long_(u), wide_(u) * a, base(long_(u)) + tall_(u) * b) for a, b in shape] for u in span], white, 50)
    for side in (1, -1):
        u = np.linspace(*pane, (9, 6, 3)[level])
        rows = [[(long_(v), side * (wide_(v) * a + 0.0035), base(long_(v)) + tall_(v) * b + (0.012 if v > 0.65 and b < 0.4 else 0)) for v in u] for a, b in ((0.985, 0.22), (0.96, 0.42), (0.93, 0.66))]
        p.sheet(rows, dark, (0, side, 0))
        if level < 2:
            z = [base(x) + 0.176 for x in (-0.3, -0.05, 0.18)]
            p.pipe([(x, 0.2 * side, h + 0.018) for x, h in zip((-0.34, -0.05, 0.2), z)], 0.0075, metal, 6)
            for x, h in zip((-0.3, -0.05, 0.17), z):
                p.pipe([(x, 0.2 * side, h - 0.03), (x, 0.2 * side, h + 0.018)], 0.006, metal, 5)
            # Coamings with a winch on each.
            p.loft([[(x, side * y, z1) for y, z1 in ((0.36, 1.09), (0.35, 1.19), (0.3, 1.2), (0.27, 1.09))] for x in (-0.44, -1.3)], white)
            p.lathe([(0.034, 0), (0.026, 0.02), (0.024, 0.045), (0.034, 0.058), (0.034, 0.072), (0.02, 0.076), (0.0, 0.077)], metal, (-0.82, 0.325 * side, 1.198), n=14)
    if level < 2:
        p.slab((0.86, 0, base(0.86) + 0.016), (0.15, 0.15, 0.02), dark, 0.025, 0.006)
        p.slab((0.36, 0, base(0.36) + tall_(0.67) * 1.1), (0.13, 0.15, 0.022), dark, 0.025, 0.006)
    # The spray hood, then the cover laced down over the cockpit.
    a = np.linspace(0, math.pi, (13, 9, 6)[level])
    hoops = ((-0.27, 0.262, 1.27, 0.0), (-0.36, 0.3, 1.2, 0.27), (-0.47, 0.325, 1.18, 0.335), (-0.6, 0.33, 1.17, 0.33), (-0.64, 0.33, 1.17, 0.315))
    p.sheet([[(x, w * math.copysign(abs(math.cos(t)) ** 0.6, math.cos(t)), z + h * math.sin(t) ** 0.75) for t in a] for x, w, z, h in hoops], blue, UP)
    if level < 2:
        for lo, hi in ((0.16, 0.44), (0.56, 0.84)):
            t = np.linspace(lo, hi, 5) * math.pi
            mix = lambda q: [hoops[0][k] + (hoops[1][k] - hoops[0][k]) * q for k in range(4)]
            p.sheet([[(x - 0.004, w * math.copysign(abs(math.cos(v)) ** 0.6, math.cos(v)), z + h * math.sin(v) ** 0.75 + 0.004) for v in t] for x, w, z, h in (mix(0.42), mix(0.7), mix(0.95))], look("pane", 0xBFD0D6), UP)
    u, v = np.meshgrid(np.linspace(0, 1, (14, 8, 5)[level]), np.linspace(-1, 1, (13, 9, 5)[level]), indexing="ij")
    x = -0.6 - 0.73 * u
    width = np.interp(x, (-1.34, -0.6), (0.352, 0.37))
    # Its after end is drawn down to the transom.
    ridge = (0.29 - 0.19 * u**0.7) * np.sqrt(np.clip((1 - u) / 0.1, 0, 1))
    fall = np.clip((np.abs(v) - 0.86) / 0.14, 0, 1)
    z = 1.2 + ridge * (1 - np.abs(v) ** 1.6) - 0.018 * np.sin(u * math.pi * 3) ** 2 * (1 - np.abs(v)) + 0.004 * np.sin(v * 21 + u * 9) - 0.075 * np.maximum(fall, u > 0.99)
    p.sheet(np.stack([x, width * v, z], -1), blue, UP)
    # Mast, boom under its cover, and the furled jib.
    mast = 0.16
    foot = base(mast) + tall_(0.5) * 1.1
    p.sweep([(mast, 0, foot - 0.03), (mast, 0, 3.4), (mast, 0, 4.26)], loop(0.05, 0.072, 0.02, 2) if level < 2 else loop(0.05, 0.07, 0), metal, (1, 0, 0), ROUND, (1, 1, 0.8))
    boom = 1.7
    p.pipe([(mast - 0.04, 0, boom), (-1.05, 0, boom - 0.02)], 0.024, metal, 8)
    t = np.linspace(0, 1, (17, 8, 4)[level])
    a = np.arange(sides(10, 6)) / sides(10, 6) * math.tau
    rows = []
    for q in t:
        lump = 1 + 0.07 * math.sin(q * 31) + 0.05 * math.sin(q * 13)
        high = np.interp(q, (0, 0.04, 0.12, 0.6, 1), (0.1, 0.17, 0.145, 0.1, 0.055)) * lump
        rows.append(np.stack([np.full(len(a), mast - 0.05 - 1.13 * q), 0.042 * (1 - 0.25 * q) * np.cos(a) * (1 - 0.35 * np.maximum(np.sin(a), 0)), boom - 0.022 * q + high * 0.42 + high * 0.58 * np.sin(a)], -1))
    p.loft(rows, blue, ROUND)
    if level == 0:
        for q in np.linspace(0.12, 0.92, 7):
            i = int(q * (len(t) - 1))
            p.pipe((rows[i] - rows[i].mean(0)) * 1.05 + rows[i].mean(0), 0.0052, look("cloth", WHITE), 4, closed=True)
    p.pipe([(mast - 0.05, 0, foot + 0.05), (mast - 0.36, 0, boom - 0.03)], 0.0115, metal, 6)
    head, wire = 4.18, look("metal", 0x59606A)
    tack = np.array((1.355, 0, hull.rail(1.35) + 0.06))
    top = np.array((mast + 0.05, 0, head))
    t = np.linspace(0, 1, (17, 9, 5)[level])
    p.pipe(tack + (top - tack) * t[:, None], np.interp(t, (0, 0.03, 0.1, 0.5, 0.93, 1), (0.008, 0.018, 0.03, 0.026, 0.011, 0.006)) + 0.0016 * np.sin(t * 60), blue, 8)
    p.lathe([(0.034, 0), (0.034, 0.01), (0.02, 0.014), (0.02, 0.032), (0.034, 0.036), (0.034, 0.046)], black, tack - (0, 0, 0.03), n=14)
    for z, reach in ((2.35, 0.25), (3.3, 0.2)):
        for side in (1, -1):
            p.sweep([(mast, 0, z), (mast - 0.05, reach * side, z + 0.02)], loop(0.03, 0.01, 0), metal)
    plate = lambda x, side: (x, hull.wide(x, hull.rail(x) - 0.01, 0.02) * side, hull.rail(x) + 0.01)
    for side in (1, -1):
        standing_line(p, [(mast, 0.01 * side, head), (mast - 0.05, 0.2 * side, 3.32), (mast - 0.05, 0.25 * side, 2.37), plate(0.08, side)], paint=wire)
        standing_line(p, [(mast, 0.02 * side, 2.33), plate(-0.02, side)], paint=wire)
        standing_line(p, [(mast, 0.02 * side, 3.28), (mast - 0.05, 0.25 * side, 2.37)], paint=wire)
        standing_line(p, [(-0.62, 0, 2.05), (-1.33, 0.27 * side, 1.12)], paint=wire)
    standing_line(p, [(mast - 0.03, 0, 4.24), (-0.62, 0, 2.05)], paint=wire)
    standing_line(p, [(mast - 0.03, 0, 4.22), (-1.06, 0, boom)], 0.003, look("cloth", WHITE))
    halyard(p, (mast + 0.05, 0.035, foot + 0.2), (mast + 0.045, 0.02, 4.12), (0.02, 0.055, 0), look("cloth", WHITE))
    if level < 2:
        standing_line(p, [(mast + 0.045, -0.03, foot + 0.2), (mast + 0.045, -0.02, 4.1)], 0.004, blue)
        p.pipe([(mast - 0.02, 0.015, 4.25), (mast - 0.02, 0.015, 4.45)], 0.003, black, 4)
        p.pipe([(mast + 0.02, 0, 4.25), (mast + 0.02, 0, 4.33), (mast - 0.1, 0.02, 4.33)], 0.003, black, 4)
    rails(p, hull, (-1.28, -0.86, -0.42, 0.04, 0.48, 0.88, 1.12), 0.28, metal)
    # Pulpit and pushpit.
    zb, zs = hull.rail(1.2), hull.rail(-1.3)
    p.pipe(curve([(1.12, 0.17, zb + 0.27), (1.3, 0.09, zb + 0.3), (1.4, 0, zb + 0.31), (1.3, -0.09, zb + 0.3), (1.12, -0.17, zb + 0.27)], 4), 0.0085, metal, 6)
    p.pipe(curve([(-1.05, 0.42, zs + 0.27), (-1.28, 0.38, zs + 0.28), (-1.35, 0.26, zs + 0.28)], 4), 0.0085, metal, 6)
    p.pipe(curve([(-1.05, -0.42, zs + 0.27), (-1.28, -0.38, zs + 0.28), (-1.35, -0.26, zs + 0.28)], 4), 0.0085, metal, 6)
    for x, y in ((1.28, 0.1), (1.28, -0.1), (1.38, 0.0)):
        p.pipe([(x - 0.02, y * 0.7, zb + 0.02), (x, y, zb + 0.3)], 0.0075, metal, 6)
    for y in (0.26, -0.26):
        p.pipe([(-1.33, y, zs), (-1.35, y, zs + 0.28)], 0.0075, metal, 6)
    # She rests on two baulks, held upright by the cradle.
    for x in (-0.3, 0.06):
        p.slab((x, 0, 0.0), (0.16, 0.42, 0.064), look("wood", 0x8A6546), 0.008, 0.005)
    cradle(p, hull, (-0.56, 0.44), 0.72)
    ladder(p, (-1.02, -0.79, 0.0), (-1.0, -0.475, 1.24), 0.19, 9, metal)
    return p.parts()


CUTTER = Hull(
    half=smooth((0, 0.2), (0.12, 0.315), (0.35, 0.452), (0.55, 0.468), (0.78, 0.325), (0.92, 0.14), (1, 0.0)),
    high=smooth((0, 1.15), (0.3, 1.085), (0.55, 1.095), (0.8, 1.17), (1, 1.3)),
    low=smooth((0, 0.9), (0.12, 0.72), (0.35, 0.5), (0.6, 0.5), (0.82, 0.66), (1, 0.92)),
    x_high=smooth((0, -1.37), (1, 1.42)), x_low=smooth((0, -1.1), (0.5, -0.02), (1, 1.05)),
    foot=(smooth((0, 0.55), (0.45, 0.36), (0.8, 0.22), (1, 0.12)), smooth((0, 0.1), (0.45, 0.1), (0.8, 0.24), (1, 0.33))),
    turn=(smooth((0, 0.98), (0.45, 1.0), (0.8, 0.8), (1, 0.6)), smooth((0, 0.45), (0.45, 0.34), (0.8, 0.52), (1, 0.66))), rake=0.5)

# How much of the length of the tarpaulin's hem beats in the wind.
FLAP = 0.26


def classic_cutter(level):
    """A navy long-keeled yacht of wood on baulks and shores, varnished above, half under a cream tarpaulin."""
    p, hull = Pile(level), CUTTER
    navy, boot, copper = look("gloss", 0x2D4C6B), look("gloss", 0xD9574A), look("deck", 0x7D3F38)
    varnish, teak, canvas = look("gloss", 0x8E5228), look("plank", 0xC09A6A), look("cloth", 0xCFC9B8)
    bronze, white, post = look("metal", 0xA87F42), look("gloss", 0xE9E4D6), look("post", 0xA57A52)
    ts = stem_to_stern((29, 14, 8)[level], 1.6)
    line = 0.8
    painted(p, hull, ts, 0.0, line, (8, 5, 2)[level], copper)
    painted(p, hull, ts, line, lambda t: line + 0.036 + 0.03 * max(t - 0.7, 0), 1, boot)
    painted(p, hull, ts, lambda t: line + 0.036 + 0.03 * max(t - 0.7, 0), lambda t: hull.high(t), (6, 3, 2)[level], navy)
    if level < 2:
        painted(p, hull, ts, lambda t: hull.high(t) - 0.06, lambda t: hull.high(t) - 0.049, 1, look("gloss", 0xE0AD3A), 0.002)
    s = np.linspace(0.02, 1, (11, 7, 4)[level])
    edge = hull.at(np.zeros_like(s), s)
    p.loft([np.concatenate([edge, edge[::-1] * (1, -1, 1)]) + (d, 0, 0) for d in (-0.002, 0.02)], varnish)
    rim = hull.at(ts, np.ones_like(ts))
    p.sheet(np.stack([rim * (1, v, 1) + np.stack([0 * ts, 0 * ts, 0.034 * (1 - v * v) * np.minimum(rim[:, 1] / 0.2, 1)], -1) for v in np.linspace(-1, 1, 7)], 1), teak, UP)
    if level == 0:
        # Caulked seams between the planks of the foredeck.
        for y in np.arange(-0.28, 0.29, 0.04):
            stop = max((x for x in np.linspace(0.5, 1.35, 35) if hull.wide(x, hull.rail(x) - 0.004) > abs(y) + 0.02), default=0)
            if stop > 0.6:
                x = np.linspace(0.45, stop, 6)
                w = np.array([hull.wide(q, hull.rail(q) - 0.004) for q in x])
                z = np.array([hull.rail(q) for q in x]) + 0.034 * (1 - (y / w) ** 2) * np.minimum(w / 0.2, 1) + 0.0012
                p.sheet(np.stack([np.stack([x, np.full(6, y + d), z], -1) for d in (-0.002, 0.002)], 1), look("gloss", BLACK), UP)
    for side in (1, -1):
        p.sweep(hull.at(ts, np.ones_like(ts), -0.004, side) + (0, 0, 0.012), loop(0.026, 0.034, 0.007, 1), varnish)
        p.sweep(hull.at(ts, np.full_like(ts, 0.94), 0.006, side), loop(0.018, 0.018, 0.005, 1), varnish)
    # Her long keel, hollowed into the garboards, the sternpost is cut away for the propeller.
    lead = smooth((0.1, 0.3), (0.2, 0.42), (0.35, 0.56), (0.5, 0.68), (0.65, 0.79), (0.8, 0.9))
    aft = lambda z: -0.62 - (z - 0.1) * 0.42 + (0.075 if 0.345 < z < 0.505 else 0)
    thick = smooth((0.1, 0.085), (0.25, 0.092), (0.4, 0.11), (0.5, 0.14), (0.65, 0.16), (0.8, 0.13))
    n = (14, 8, 6)[level]
    heights = (0.1, 0.18, 0.34, 0.346, 0.42, 0.504, 0.51, 0.58, 0.65, 0.72, 0.8) if level < 2 else (0.1, 0.4, 0.6, 0.8)
    rows = [foil(lead(z), aft(z), thick(z), z, n) for z in heights]
    p.loft(rows, copper, ROUND)
    behind = lambda z: -0.625 - (z - 0.1) * 0.42
    blade = [(behind(0.13), 0.13), (behind(0.34), 0.34), (behind(0.35) - 0.07, 0.35), (behind(0.5) - 0.07, 0.5), (behind(0.51), 0.51), (behind(0.78), 0.78), (behind(0.78) - 0.07, 0.78), (behind(0.6) - 0.15, 0.62), (behind(0.4) - 0.205, 0.42), (behind(0.25) - 0.2, 0.24), (behind(0.16) - 0.12, 0.13)]
    p.loft([[(x, y, z) for x, z in blade] for y in (-0.013, 0.013)], copper)
    for z in (0.2, 0.58, 0.72) if level < 2 else ():
        p.beam((behind(z) + 0.07, 0, z), (behind(z) - 0.11, 0, z), 0.04, 0.022, bronze)
    p.pipe([(-0.66, 0, 0.43), (-0.75, 0, 0.425)], 0.013, bronze, 8)
    with p.put((-0.748, 0, 0.425), (0, -90, 0)):
        propeller(p, 0.078, bronze)
    if level < 2:
        p.lathe([(0.022, 0), (0.022, 0.01), (0.012, 0.014)], look("metal", GALV), (-0.45, -0.047, 0.4), (90, 0, 0), 10)
    # The coachroof: varnished sides with bronze portholes, a canvas top, a hatch and grab rails.
    x0, x1 = -0.42, 0.52
    floor = lambda x: hull.rail(x) + 0.014
    wide = smooth((x0, 0.29), (0.1, 0.272), (x1, 0.17))
    span = np.linspace(x0, x1, (9, 6, 3)[level])
    p.loft([[(x + (0.02 if x > 0.4 else 0) * (1 - q), y * w, floor(x) + q * 0.165) for y, q in ((1, 0), (0.965, 1))] + [(x, -w * 0.965, floor(x) + 0.165), (x + (0.02 if x > 0.4 else 0), -w, floor(x))] for x in span for w in (wide(x),)], varnish)
    top = lambda x, v: (x, v * (wide(x) * 0.965 + 0.014), floor(x) + 0.166 + 0.034 * (1 - v * v))
    p.loft([[*[top(x, v) for v in np.linspace(-1, 1, 7)], *[(top(x, v)[0], top(x, v)[1], floor(x) + 0.155) for v in (1, -1)]] for x in np.linspace(x0 - 0.012, x1 + 0.016, 7)], white)
    for side in (1, -1):
        for x in (-0.24, -0.02, 0.2, 0.38):
            w = wide(x)
            lean = math.degrees(math.atan2(wide(x - 0.05) - wide(x + 0.05), 0.1)) * side
            with p.put((x, side * (w * 0.982 + 0.001), floor(x) + 0.086), (-90 * side, 0, -lean)):
                p.lathe([(0.03, -0.004), (0.045, 0.0), (0.045, 0.008), (0.034, 0.012), (0.031, 0.006)], bronze, n=16)
                p.lathe([(0.0315, 0.0), (0.0315, 0.0075)], look("glass", 0x27343D), n=14)
        if level < 2:
            p.pipe([(x, 0.18 * side, floor(x) + 0.222) for x in (-0.36, -0.1, 0.12)], 0.0085, varnish, 6)
            for x in (-0.34, -0.12, 0.1):
                p.beam((x - 0.02, 0.18 * side, floor(x) + 0.2), (x + 0.02, 0.18 * side, floor(x) + 0.2), 0.014, 0.03, varnish)
    p.slab((0.36, 0, floor(0.36) + 0.192), (0.16, 0.17, 0.034), varnish, 0.01, 0.005)
    p.slab((0.36, 0, floor(0.36) + 0.226), (0.12, 0.13, 0.004), look("glass", 0x27343D), 0.008)
    if level < 2:
        # On the foredeck: the samson post, a cowl vent, and a fisherman's windlass.
        z = floor(1.08) + 0.02
        p.beam((1.08, 0, z), (1.08, 0, z + 0.13), 0.045, 0.045, varnish, (1, 0, 0), 0.007)
        p.pipe([(1.08, -0.055, z + 0.09), (1.08, 0.055, z + 0.09)], 0.009, bronze, 7)
        with p.put((0.68, 0.1, floor(0.68) + 0.018)):
            p.lathe([(0.04, 0), (0.028, 0.012), (0.027, 0.07)], bronze, n=12)
            p.pipe(curve([(0, 0, 0.06), (0, 0, 0.11), (0.035, 0, 0.145)], 3), np.linspace(0.027, 0.046, 7), bronze, 12)
            with p.put((0.037, 0, 0.147), (0, 55, 0)):
                p.lathe([(0.05, 0.0), (0.052, 0.008), (0.044, 0.008), (0.03, -0.01)], look("gloss", 0xD9574A), n=12)
        p.coil((0.86, -0.02, floor(0.86) + 0.03), 0.06, 0.0085, 3.4, look("cloth", ROPE))
    # The mast, her boom, and the gallows it lies in under the sheet.
    mast, foot = 0.16, floor(0.16) + 0.19
    p.lathe([(0.06, 0), (0.052, 0.03), (0.04, 0.034)], canvas, (mast, 0, foot), n=14)
    t = np.linspace(0, 1, 7)
    p.pipe(np.stack([np.full(7, mast), 0 * t, foot + (4.24 - foot) * t], -1), np.interp(t, (0, 0.6, 1), (0.036, 0.034, 0.02)), varnish, 12)
    boom = lambda x: 1.555 + 0.02 * (x + 0.2)
    p.pipe([(mast - 0.04, 0, boom(mast)), (-1.44, 0, boom(-1.44))], [0.024, 0.021], varnish, 10)
    for s in (1, -1):
        p.beam((-1.3, 0.13 * s, 1.16), (-1.3, -0.045 * s, 1.6), 0.024, 0.02, varnish, (1, 0, 0))
    u, v = (np.linspace(0, 1, (21, 9, 5)[level]), np.linspace(0, 1, (13, 7, 4)[level]))
    x = -0.2 - 1.13 * u
    ties = 4
    for side in (1, -1):
        grid = np.empty((len(u), len(v), 3))
        for i, q in enumerate(x):
            z_rail = hull.rail(q)
            w = hull.wide(q, z_rail - 0.01) + 0.03
            slack = math.sin(u[i] * ties * math.pi) ** 2
            for j, r in enumerate(v):
                if r < 0.62:
                    k = r / 0.62
                    y, z = w * k, boom(q) + 0.028 + (z_rail + 0.03 - boom(q) - 0.028) * k - 0.04 * math.sin(k * math.pi) * (0.5 + 0.5 * math.cos(u[i] * ties * math.tau)) + (0.012 * k + 0.003) * math.sin(u[i] * 29 + k * 6 + side) * math.sin(k * math.pi * 0.9)
                else:
                    k = (r - 0.62) / 0.38
                    drop = (0.2 - 0.045 * slack) * k
                    y, z = max(w, hull.wide(q, z_rail - drop) + 0.018) + (0.012 + 0.014 * slack) * math.sin(k * 2.6 + u[i] * 21) * k + 0.018 * k * slack, z_rail + 0.03 - drop
                grid[i, j] = (q, y * side, z)
        hem = next(j for j, r in enumerate(v) if r >= 0.62)
        loose = max(int(round(FLAP * (len(u) - 1))), 1)
        if side < 0:
            p.sheet(grid[:, :hem + 1], canvas, UP)
            p.sheet(grid[loose:, hem:], canvas, (0, side, 0.3))
            with p.follow("flap"):
                p.sheet(grid[:loose + 1, hem:], canvas, (0, side, 0.3))
        else:
            p.sheet(grid, canvas, UP)
        # Eyelets along the hem, each lashed down to the shores.
        for k in range(ties + 1) if level < 2 else ():
            if side < 0 and k == 0:
                continue
            i = min(round(k / ties * (len(u) - 1)), len(u) - 1)
            at = grid[i, -2]
            p.ring(at + (0, 0.004 * side, 0), 0.0105, 0.0035, bronze, (90, 0, 0), 8, 4)
            q = at[0] - 0.03
            # Its line goes on under her, to the other side.
            under = [np.array((q, side * (hull.wide(q, z) + 0.006), z - 0.004)) for z in np.linspace(at[2] - 0.05, hull.under(q) + 0.01, 7)]
            standing_line(p, [at, *under], 0.0045, look("cloth", ROPE))
    head, wire = 4.1, look("metal", 0x59606A)
    plate = lambda x, side: np.array((x, hull.wide(x, hull.rail(x) - 0.01, -0.012) * side, hull.rail(x) - 0.03))
    for side in (1, -1):
        p.sweep([(mast, 0, 3.0), (mast - 0.01, 0.24 * side, 3.015)], loop(0.032, 0.014, 0), varnish)
        for chain_, high, via in ((0.16, head, True), (0.02, 2.95, False), (0.3, 2.95, False)):
            low = plate(chain_, side)
            points = [(mast, 0.012 * side, high), *([(mast - 0.01, 0.24 * side, 3.02)] if via else []), low + (0, 0, 0.09)]
            standing_line(p, points, paint=wire)
            p.pipe([low + (0, 0, 0.1), low + (0, 0, 0.03)], 0.009, bronze, 6)
            p.beam(low + (0, 0.004 * side, 0.04), low + (0, 0.004 * side, -0.05), 0.016, 0.006, bronze, (0, 1, 0))
    standing_line(p, [(mast + 0.02, 0, 4.18), (1.39, 0, hull.rail(1.39) + 0.02)], paint=wire)
    standing_line(p, [(mast + 0.02, 0, 3.2), (1.05, 0, hull.rail(1.05) + 0.03)], paint=wire)
    standing_line(p, [(mast - 0.02, 0, 4.18), (-1.36, 0, hull.rail(-1.36) + 0.02)], paint=wire)
    halyard(p, (mast + 0.055, -0.035, foot + 0.24), (mast + 0.03, -0.02, 4.08), (0.025, -0.05, 0), look("cloth", ROPE))
    if level < 2:
        standing_line(p, [(mast - 0.05, 0.04, foot + 0.24), (mast - 0.03, 0.02, 4.0)], 0.0042, look("cloth", ROPE))
        p.pipe([(mast, 0, 4.23), (mast, 0, 4.42)], 0.0045, varnish, 5)
        p.lathe([(0.026, 0), (0.026, 0.014)], varnish, (mast, 0, 4.235), n=10)
    with p.follow("flag"):
        t, q = np.meshgrid(np.linspace(0, 1, (7, 5, 3)[level]), (0.0, 1.0), indexing="ij")
        p.sheet(np.stack([mast - 0.006 - 0.25 * t, 0.02 * np.sin(t * 7), 4.33 + 0.035 * t + (0.095 - 0.07 * t) * q], -1), boot, (0, -1, 0))
    # Baulks under the keel, shores with wedges and pads along her sides, tied together at their feet.
    for x in (-0.5, -0.12, 0.2):
        p.slab((x, 0, 0), (0.13, 0.62, 0.1), look("wood", 0x8A6546), 0.008, 0.006, turn=3 * x)
    for side in (1, -1):
        for x, lean in ((-0.86, -0.05), (-0.08, 0.0), (0.62, 0.06)):
            t = float(np.interp(x, hull.at(np.linspace(0, 1, 41), np.full(41, 0.75))[:, 0], np.linspace(0, 1, 41)))
            u = float(hull.share(t, 0.86))
            touch, off = hull.at(np.array(t), np.array(u), 0.0, side), hull.at(np.array(t), np.array(u), 0.045, side)
            way = unit(touch - off)
            ground = np.array((x + lean, 0.8 * side, 0.03))
            head_ = touch - way * 0.052 - (0, 0, 0.03)
            p.pipe([ground, ground + (head_ - ground) * 0.5 + (0.006, 0, 0), head_ + (0, 0, 0.012)], [0.031, 0.029, 0.026], post, 9)
            p.slab(ground - (0, 0, 0.03), (0.2, 0.13, 0.032), look("wood", 0x8A6546), 0.006)
            with p.aim(touch - way * 0.052, way):
                p.slab((0, -0.01, 0), (0.17, 0.15, 0.03), look("wood", 0x8A6546), 0.008, 0.004)
                p.slab((0, -0.01, 0.028), (0.18, 0.16, 0.024), look("cloth", ROPE), 0.012, 0.006)
            p.beam((x + lean, 0.76 * side, 0.15), (min(max(x, -0.55), 0.26), 0.04 * side, 0.13), 0.02, 0.05, look("wood", 0x8A6546))
    ladder(p, (-1.22, 0.78, 0.0), (-1.16, 0.4, 1.3), 0.2, 8, post, False)
    # Tins of paint, with the brush laid over one.
    for x, y, r, color in ((0.62, -0.34, 0.042, 0x2D4C6B), (0.72, -0.28, 0.034, 0x7D3F38)):
        p.lathe([(r, 0), (r, r * 1.9), (r * 1.06, r * 1.95), (r * 1.06, r * 2.02), (r * 0.9, r * 2.02), (r * 0.9, r * 1.86), (0.0, r * 1.86)], look("metal", GALV), (x, y, 0), n=14)
        if level < 2:
            p.lathe([(r * 1.015, r * 0.35), (r * 1.015, r * 1.5)], look("gloss", color) if color != 0x7D3F38 else copper, (x, y, 0), n=14)
    if level == 0:
        p.beam((0.56, -0.36, 0.09), (0.7, -0.32, 0.088), 0.017, 0.007, varnish)
    return p.parts()


MADE = {
    "dock-net-rack": lambda: bake("dock-net-rack", net_rack, AS_BUILT, ("root", "net0", "net1", "net2")),
    "dock-davit": lambda: bake("dock-davit", crane, AS_BUILT, ("root", "fall")),
    "dock-creels": lambda: bake("dock-creels", creel_stack, AS_BUILT),
    "dock-frame-pots": lambda: bake("dock-frame-pots", pot_stack, AS_BUILT),
    "dock-floats": lambda: bake("dock-floats", float_heap, AS_BUILT),
    "dock-fish-boxes": lambda: bake("dock-fish-boxes", fish_stack, AS_BUILT),
    "dock-ice-tubs": lambda: bake("dock-ice-tubs", ice_tubs, AS_BUILT),
    "dock-anchor": lambda: bake("dock-anchor", ship_anchor, AS_BUILT),
    "dock-buoys": lambda: bake("dock-buoys", channel_buoys, AS_BUILT),
    "dock-dinghy-clinker": lambda: bake("dock-dinghy-clinker", clinker_dinghy, AS_BUILT),
    "dock-dinghy-trolley": lambda: bake("dock-dinghy-trolley", trolley_dinghy, AS_BUILT),
    "dock-yacht-sloop": lambda: bake("dock-yacht-sloop", modern_sloop, AS_BUILT, ("root", "slap")),
    "dock-yacht-cutter": lambda: bake("dock-yacht-cutter", classic_cutter, AS_BUILT, ("root", "slap", "flap", "flag")),
}

if __name__ == "__main__":
    main(MADE)
