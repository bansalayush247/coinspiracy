"""Bakes the container terminal of the Reef Docks for the 3D street view: the crane and what it lifts, and the ship alongside.
The forklifts are in terminalLifts.py; the fence, gates, gate hut, floodlight and the ship's lines in terminalYard.py.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/terminal.py -- [names]

Where each stands and how it moves is in apps/client/src/drive/terminalWorks.ts. Sizes, heights and colours follow the
drawings in apps/client/src/city/terminalArt.ts and containerArt.ts.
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
from mathutils import Euler, Matrix, Vector

import heads_clay as clay
import heads_faces as faces
import kit
from dockyard import bake, curve, look, main, sides

painted = look

# What is seen of a small model from the street is its middle and its last level, so those keep more than elsewhere.
WHITE, YELLOW, INK = 0xF1ECE0, 0xE3AB35, 0x2C2A2E
RUST = 0x8A4A30
GALVANISED, DARK, CASTING = 0xA7B1B6, 0x2B2D33, 0x55585E


# ---------- Building ----------

def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def frame(a, b, up=(0.0, 0.0, 1.0)):
    """The way from a to b, the way to its left and the way up from it, as columns."""
    ahead = unit(np.subtract(b, a))
    if abs(ahead @ unit(up)) > 0.995:
        up = (0.0, 1.0, 0.0) if abs(ahead[1]) < 0.9 else (1.0, 0.0, 0.0)
    left = unit(np.cross(up, ahead))
    return np.stack([ahead, left, np.cross(ahead, left)], -1)


def block(size, cut):
    """The corners and faces of a box about its middle, its edges cut off by `cut`."""
    half = np.asarray(size, float) / 2
    if cut <= 0:
        spots = np.array([(a, b, c) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]) * half
        return spots, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    cut = min(cut, half.min() * 0.9)
    spots, index = [], {}
    for k in range(3):
        for s in (-1, 1):
            for a in (-1, 1):
                for b in (-1, 1):
                    sign = [0, 0, 0]
                    sign[k], sign[(k + 1) % 3], sign[(k + 2) % 3] = s, a, b
                    index[k, tuple(sign)] = len(spots)
                    spots.append([sign[i] * (half[i] - (0 if i == k else cut)) for i in range(3)])
    faces = []
    for k in range(3):
        i, j = (k + 1) % 3, (k + 2) % 3
        for s in (-1, 1):
            ring = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                sign = [0, 0, 0]
                sign[k], sign[i], sign[j] = s, a, b
                ring.append(index[k, tuple(sign)])
            faces.append(ring)
        for a in (-1, 1):
            for b in (-1, 1):
                sign = [0, 0, 0]
                sign[i], sign[j] = a, b
                low, high = list(sign), list(sign)
                low[k], high[k] = -1, 1
                faces.append([index[i, tuple(low)], index[i, tuple(high)], index[j, tuple(high)], index[j, tuple(low)]])
    for a in (-1, 1):
        for b in (-1, 1):
            for c in (-1, 1):
                faces.append([index[k, (a, b, c)] for k in range(3)])
    spots = np.array(spots)
    out = []
    for face in faces:
        p = spots[face]
        out.append(tuple(face) if np.cross(p[1] - p[0], p[2] - p[0]) @ p.mean(0) > 0 else tuple(face[::-1]))
    return spots, out


class Heap:
    """Shapes gathered by what they are made of and the bone they follow, so that thousands of bars are a few objects."""

    def __init__(self, level):
        self.level, self.sets, self.move, self.bone = level, {}, np.eye(4), "root"

    @contextmanager
    def at(self, spot=(0, 0, 0), turn=(0, 0, 0), scale=1.0):
        """Places what is built meanwhile; turns are in degrees, about x, then y, then z."""
        before = self.move
        grow = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
        spin = Euler([math.radians(t) for t in turn], "XYZ").to_matrix().to_4x4()
        self.move = before @ np.array(Matrix.Translation(Vector(spot)) @ spin @ Matrix.Diagonal((*grow, 1)))
        yield self
        self.move = before

    @contextmanager
    def on(self, bone):
        """Has what is built meanwhile follow a bone."""
        before, self.bone = self.bone, bone
        yield self
        self.bone = before

    def add(self, material, spots, faces, smooth=False):
        turn = self.move[:3, :3]
        spots = np.asarray(spots, float).reshape(-1, 3) @ turn.T + self.move[:3, 3]
        held = self.sets.setdefault((material.name, self.bone), (material, [], [], []))
        start = sum(len(s) for s in held[1])
        flip = np.linalg.det(turn) < 0
        held[1].append(spots)
        held[2].extend(tuple(start + i for i in (face[::-1] if flip else face)) for face in faces)
        held[3].extend([smooth] * len(faces))

    def box(self, at, size, material, cut=0.0, turn=None):
        spots, faces = block(size, cut if self.level == 0 else 0)
        if turn is not None:
            spots = spots @ np.array(Euler([math.radians(t) for t in turn], "XYZ").to_matrix()).T
        self.add(material, spots + np.asarray(at, float), faces)

    def bar(self, a, b, wide, high, material, cut=0.0, up=(0, 0, 1)):
        """A square bar from a to b."""
        spots, faces = block((np.linalg.norm(np.subtract(b, a)), wide, high), cut if self.level == 0 else 0)
        self.add(material, spots @ frame(a, b, up).T + (np.asarray(a, float) + b) / 2, faces)

    def rod(self, a, b, radius, material, n=8, top=None, caps=True):
        """A round bar from a to b, narrowing to `top`."""
        n = max(sides(n, 3), 3)
        turn = frame(a, b)
        spin = np.arange(n) / n * math.tau
        ring = np.cos(spin)[:, None] * turn[:, 1] + np.sin(spin)[:, None] * turn[:, 2]
        top = radius if top is None else top
        a, b = np.asarray(a, float), np.asarray(b, float)
        self.add(material, np.concatenate([a + ring * radius, b + ring * top]), [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], True)
        if caps:
            for spot, r, way in ((a, radius, -1), (b, top, 1)):
                if r > 1e-4:
                    self.add(material, spot + ring * r, [tuple(range(n))[::way]])

    def pipe(self, path, radius, material, n=8, closed=False, caps=True):
        """A bent pipe or cable along a path."""
        path = np.asarray(path, float)
        n = max(sides(n, 3), 3)
        ahead = np.gradient(path, axis=0)
        if closed:
            ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0)
        ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
        side = np.cross(ahead[0], (0.0, 0.0, 1.0) if abs(ahead[0][2]) < 0.9 else (1.0, 0.0, 0.0))
        spin = np.arange(n) / n * math.tau
        radii = np.broadcast_to(radius, len(path))
        rows = []
        for p, w, r in zip(path, ahead, radii):
            side = unit(side - w * (side @ w))
            rows.append(p + r * (np.cos(spin)[:, None] * side + np.sin(spin)[:, None] * np.cross(w, side)))
        m = len(path)
        faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) % m * n + (i + 1) % n, (k + 1) % m * n + i) for k in range(m if closed else m - 1) for i in range(n)]
        self.add(material, np.concatenate(rows), faces, True)
        if caps and not closed:
            self.add(material, rows[0], [tuple(range(n))[::-1]])
            self.add(material, rows[-1], [tuple(range(n))])

    def lathe(self, profile, material, n=24, crease=35):
        """A shape turned about the z axis, (radius, height) from below, with an edge wherever the profile bends sharply."""
        n = sides(n, 5)
        spin = np.arange(n) / n * math.tau
        way = [math.atan2(z1 - z0, r1 - r0) for (r0, z0), (r1, z1) in zip(profile, profile[1:])]
        runs, run = [], [0, 1]
        for k in range(1, len(way)):
            if abs(math.degrees(math.remainder(way[k] - way[k - 1], math.tau))) > crease:
                runs.append(run)
                run = [k]
            run.append(k + 1)
        for run in (*runs, run):
            rings = np.concatenate([np.stack([profile[k][0] * np.cos(spin), profile[k][0] * np.sin(spin), np.full(n, profile[k][1])], -1) for k in run])
            self.add(material, rings, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(run) - 1) for i in range(n)], True)

    def plate(self, outline, thick, material, at=(0, 0, 0), across=(1, 0, 0), up=(0, 0, 1)):
        """A flat plate cut to an outline, drawn anticlockwise as `across` and `up` run, its middle plane through `at`."""
        across, up = np.asarray(across, float), np.asarray(up, float)
        out = np.cross(across, up)
        flat = np.array([np.asarray(at, float) + u * across + v * up for u, v in outline])
        n = len(flat)
        if thick <= 0:
            self.add(material, flat, [tuple(range(n))])
            return
        self.add(material, flat + out * thick / 2, [tuple(range(n))])
        self.add(material, flat - out * thick / 2, [tuple(range(n))[::-1]])
        for i in range(n):
            j = (i + 1) % n
            self.add(material, [flat[i] - out * thick / 2, flat[j] - out * thick / 2, flat[j] + out * thick / 2, flat[i] + out * thick / 2], [(0, 1, 2, 3)])

    def sheet(self, grid, material, way=None, crease="", smooth=True):
        """A surface over a grid of points, shaped (rows, columns, 3), with an edge at every column or row if `crease` says so.
        `way` is roughly where its outside looks."""
        grid = np.asarray(grid, float)
        rows, columns = grid.shape[:2]
        flip = False
        if way is not None:
            a, b, c = grid[:-1, :-1], grid[:-1, 1:], grid[1:, :-1]
            flip = np.cross(b - a, c - a).reshape(-1, 3).sum(0) @ np.asarray(way, float) < 0
        pieces = [grid]
        if crease == "columns":
            pieces = [grid[:, c:c + 2] for c in range(columns - 1)]
        elif crease == "rows":
            pieces = [grid[r:r + 2] for r in range(rows - 1)]
        for piece in pieces:
            r1, c1 = piece.shape[:2]
            faces = [(r * c1 + c, r * c1 + c + 1, (r + 1) * c1 + c + 1, (r + 1) * c1 + c) for r in range(r1 - 1) for c in range(c1 - 1)]
            self.add(material, piece.reshape(-1, 3), [f[::-1] for f in faces] if flip else faces, smooth)

    def paint(self, triangles, spot, material, way):
        """Flat triangles in x and z laid on a surface by `spot(x, z)`, looking `way`."""
        flat = np.concatenate(triangles) if len(triangles) else np.zeros((0, 2))
        if not len(flat):
            return
        points = np.asarray(spot(flat[:, 0], flat[:, 1]), float)
        points = points if points.shape[-1] == 3 else points.T
        a, b, c = points[0::3], points[1::3], points[2::3]
        turned = np.einsum("nd,d->n", np.cross(b - a, c - a), np.asarray(way, float)) < 0
        self.add(material, points, [(3 * i, 3 * i + 2, 3 * i + 1) if turned[i] else (3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(a))])

    def bolts(self, spots, way, radius, material, high=None):
        """The heads of bolts on a face that looks `way`."""
        if self.level > 0:
            return
        way = unit(way)
        turn = frame((0, 0, 0), way)
        spin = np.arange(6) / 6 * math.tau
        ring = (np.cos(spin)[:, None] * turn[:, 1] + np.sin(spin)[:, None] * turn[:, 2]) * radius
        high = radius if high is None else high
        for spot in spots:
            self.add(material, np.concatenate([spot + ring, spot + ring + way * high]), [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)] + [tuple(range(6, 12))])

    def parts(self):
        """The objects it comes to, each kept as it is at every level of detail."""
        out = []
        for (_, bone), (material, spots, faces, smooth) in self.sets.items():
            mesh = bpy.data.meshes.new("heap")
            mesh.from_pydata(np.concatenate(spots).tolist(), [], faces)
            mesh.polygons.foreach_set("use_smooth", smooth)
            mesh.materials.append(material)
            mesh.update()
            part = bpy.data.objects.new("heap", mesh)
            bpy.context.scene.collection.objects.link(part)
            part["bone"], part["whole"] = bone, 1
            out.append(part)
        return out


def count_of(parts):
    """How many triangles there are in parts."""
    return sum(len(p.vertices) - 2 for part in parts for p in part.data.polygons)


# ---------- Lettering ----------

def letters(text, high, bold=0.0, lean=0.0, wide=1.0, gap=1.0, fine=2):
    """The triangles of some lettering in x and z, its middle on x = 0 and its foot on z = 0."""
    data = bpy.data.curves.new("words", "FONT")
    data.body, data.align_x, data.size, data.offset, data.resolution_u = text, "CENTER", high * 1.38, bold * high, fine
    data.space_character, data.shear = gap, lean
    part = bpy.data.objects.new("words", data)
    bpy.context.scene.collection.objects.link(part)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(part)
    bpy.data.objects.remove(part)
    mesh.calc_loop_triangles()
    spots = np.array([v.co[:2] for v in mesh.vertices])
    out = [spots[list(t.vertices)] * (wide, 1.0) for t in mesh.loop_triangles]
    bpy.data.meshes.remove(mesh)
    middle = (min(t[:, 0].min() for t in out) + max(t[:, 0].max() for t in out)) / 2
    return [t - (middle, 0.0) for t in out]


def width_of(triangles):
    return max(t[:, 0].max() for t in triangles) - min(t[:, 0].min() for t in triangles)


def moved(triangles, x, z):
    return [t + (x, z) for t in triangles]


def sliced(triangles, breaks, axis=0):
    """Triangles cut along the lines where a surface bends, so that they can lie on it."""
    breaks = np.sort(np.asarray(breaks, float))
    out = []

    def half(shape, line, keep):
        done = []
        for i, p in enumerate(shape):
            q = shape[(i + 1) % len(shape)]
            inside, next_in = keep * (p[axis] - line) >= 0, keep * (q[axis] - line) >= 0
            if inside:
                done.append(p)
            if inside != next_in:
                done.append(p + (q - p) * (line - p[axis]) / (q[axis] - p[axis]))
        return done

    for t in triangles:
        low, high = t[:, axis].min(), t[:, axis].max()
        lines = breaks[(breaks > low + 1e-6) & (breaks < high - 1e-6)]
        rest = list(t)
        pieces = []
        for line in lines:
            pieces.append(half(rest, line, -1))
            rest = half(rest, line, 1)
        for shape in (*pieces, rest):
            out += [np.array([shape[0], shape[i], shape[i + 1]]) for i in range(1, len(shape) - 1)]
    return [t for t in out if abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0])) > 1e-9]


def marks(rand, wide, high, rows):
    """Rows of figures too small to read, as short dashes in x and z."""
    out = []
    for k in range(rows):
        z = high * (1 - (k + 0.8) / rows)
        x, end = -wide / 2, wide / 2 - rand.uniform(0, wide * 0.35)
        while x < end:
            long = rand.uniform(0.08, 0.2) * wide
            a, b = (x, z), (min(x + long, end), z + high / rows * 0.6)
            out += [np.array([a, (b[0], a[1]), b]), np.array([a, b, (a[0], b[1])])]
            x += long + wide * 0.05
    return out


# ---------- Containers ----------

BOX_LONG, BOX_WIDE, BOX_HIGH = 2.0, 0.82, 0.86
# As in LIVERIES of containerArt.ts: paint, the line's name and its ink; then how that line paints its name.
LIVERIES = (
    (0x7E3430, "VANCE", 0xF2E6D2, dict(bold=0.03, wide=1.12)),
    (0x2B4866, "GANNET", 0xF0C766, dict(bold=0.02, lean=0.24, wide=1.06)),
    (0x2F7A74, "HALYARD", 0xF2E6D2, dict(wide=1.0)),
    (0xE6E5DF, "TERN", 0x2C6D84, dict()),
    (0xCF6D33, "SOLAN", 0xF2E6D2, dict(bold=0.035, wide=1.2, gap=1.08)),
    (0x8B8F93, "HERON", 0x2B3F55, dict(bold=0.02, wide=1.05, gap=1.12)),
    (0x3D6B4B, "KELPIE", 0xF2E6D2, dict(bold=0.045, wide=0.94)),
    (0x9C5238, "", 0xF2E6D2, dict()),
    (0x5D8BAB, "BRINE", 0xF2E6D2, dict(bold=0.01, lean=0.12, wide=1.16, gap=1.05)),
    (0xC49A3F, "", 0x3B2F2A, dict()),
)
POST, SILL, HEADER = 0.05, 0.064, 0.046


def folds(start, end, count, crest=0.42, slope=0.13):
    """Where folded steel bends between two ends, and how far in it lies there: 0 at a crest and 1 in a trough."""
    lead = 0.5 * (1 - crest - (1 - crest - 2 * slope) - 2 * slope) + 0.03
    pitch = (end - start) / count
    out = [(start, 0.0)]
    for i in range(count):
        x = start + i * pitch
        out += [(x + (lead + crest) * pitch, 0.0), (x + (lead + crest + slope) * pitch, 1.0), (x + (1 - slope) * pitch, 1.0), (x + pitch, 0.0)]
    return np.array(out)


def container(h, which, seed, ribs=16, vents=0, side_doors=False, under=False, new=False, seen="lrde", among=False,
              long=BOX_LONG, fold=(0.42, 0.13, 0.026), name_at=(0.0, 0.3), band=None, end=None, roof=None):
    """A steel box lying along x, its middle on the origin and its doors at +x, in one of the liveries. Every one has its own
    folds, dents, vents and door gear; a `new` one has not rusted yet. `seen` says which of its left, right, doors and closed
    end are ever looked at, and `among` that it is one of many, which share what they can. `fold` is how its sides are folded:
    the share of a crest and of a slope, and how deep; `name_at` is where its name stands, along from the middle and up, and
    `band` the heights a stripe is painted between. `end` and `roof` build its closed end or its roof instead, given the
    materials of its skin and its frame."""
    paint, name, ink, style = LIVERIES[which]
    rand = random.Random(seed)
    if new:
        look = lambda finish, color: painted("plate" if finish == "rusty" else finish, color)
    else:
        look = painted
    skin, bare, iron = look("rusty", paint), look("metal", 0xB4B7BA), look("iron", CASTING)
    trim = skin if among else look("rusty", kit.blend(paint, 0x14161C, 0.12))
    print_ = painted("rusty", 0x2B3F55 if among and ink == 0x3B2F2A else ink)
    fine, near, codes, coarse = h.level == 0, h.level < 2, True, among and h.level == 2
    if coarse:
        ribs = ribs // 2
    l2, w2 = long / 2, BOX_WIDE / 2
    low, high = SILL, BOX_HIGH - HEADER
    # Posts, rails and the cast corners the twistlocks go into.
    for sx in (-1, 1):
        for sy in (-1, 1):
            h.box((sx * (l2 - POST / 2), sy * (w2 - POST / 2), BOX_HIGH / 2), (POST, POST, BOX_HIGH - 0.1), trim, 0.006)
            for z in (0.032, BOX_HIGH - 0.032) if not coarse else ():
                h.box((sx * (l2 - 0.044), sy * (w2 - 0.036), z), (0.09, 0.074, 0.064), iron, 0.007)
                if fine:
                    # The slots in a casting's sides and top.
                    n = 8
                    slot = [(math.cos(a) * 0.021, math.sin(a) * 0.013) for a in (i / n * math.tau for i in range(n))]
                    dark = look("matt", 0x121316)
                    h.plate(slot, 0, dark, (sx * (l2 - 0.046), sy * (w2 + 0.0014), z), (-sy, 0, 0))
                    h.plate(slot, 0, dark, (sx * (l2 + 0.0014), sy * (w2 - 0.036), z), (0, sx, 0))
    for sy in (-1, 1):
        h.box((0, sy * (w2 - 0.016), SILL / 2 + 0.004), (long - 0.17, 0.032, SILL - 0.008), trim, 0.004)
        h.box((0, sy * (w2 - 0.019), BOX_HIGH - HEADER / 2 - 0.002), (long - 0.17, 0.034, HEADER - 0.004), trim, 0.005)
        if near:
            for x in (-0.34, 0.34):
                h.plate([(-0.075, -0.02), (0.075, -0.02), (0.075, 0.02), (-0.075, 0.02)], 0, look("matt", 0x121316), (x, sy * (w2 + 0.0016), SILL / 2 + 0.002), (-sy, 0, 0))
    for sx in (-1, 1):
        h.box((sx * (l2 - 0.02), 0, SILL / 2 + 0.002), (0.036, BOX_WIDE - 0.14, SILL - 0.012), trim, 0.004)
        h.box((sx * (l2 - 0.02), 0, BOX_HIGH - HEADER / 2), (0.036, BOX_WIDE - 0.14, HEADER), trim, 0.004)

    # The folded sides, knocked in here and there.
    x0, x1 = -l2 + POST, l2 - POST
    knocks = [(rand.uniform(x0 + 0.2, x1 - 0.2), rand.uniform(0.2, 0.6), rand.uniform(0.09, 0.2), rand.uniform(0.006, 0.016), rand.choice((-1, 1))) for _ in range(5 if long <= BOX_LONG else 8)]
    crest, slope, deep = fold

    def side(way, told):
        bends = folds(x0, x1, ribs, crest, slope)

        rows = np.linspace(low - 0.004, high + 0.004, (4 if among else 6) if fine and told else 2)
        # How far each corner of the side is knocked in; what is painted between them lies on the flat faces they span.
        dents = np.zeros((len(rows), len(bends)))
        for kx, kz, kr, kd, ks in knocks if fine else ():
            if ks == way:
                for k, z in enumerate(rows):
                    dents[k] += kd * np.exp(-((bends[:, 0] - kx) ** 2 + (z - kz) ** 2) / kr**2) * np.clip((z - low) / 0.08, 0, 1) * np.clip((high - z) / 0.08, 0, 1)

        def spot(x, z, out=0.0):
            x, z = np.asarray(x, float), np.asarray(z, float)
            inside = np.interp(x, bends[:, 0], bends[:, 1]) * deep
            i = np.clip(np.searchsorted(bends[:, 0], x, "right") - 1, 0, len(bends) - 2)
            k = np.clip(np.searchsorted(rows, z, "right") - 1, 0, len(rows) - 2)
            u = np.clip((x - bends[i, 0]) / np.maximum(bends[i + 1, 0] - bends[i, 0], 1e-9), 0, 1)
            v = np.clip((z - rows[k]) / (rows[k + 1] - rows[k]), 0, 1)
            corner = np.where(u + v <= 1, dents[k, i] + u * (dents[k, i + 1] - dents[k, i]) + v * (dents[k + 1, i] - dents[k, i]), dents[k + 1, i + 1] + (1 - u) * (dents[k + 1, i] - dents[k + 1, i + 1]) + (1 - v) * (dents[k, i + 1] - dents[k + 1, i + 1]))
            # A face may be split along either of its diagonals, so paint goes by the one that lies further out.
            other = np.where(u >= v, dents[k, i] + u * (dents[k, i + 1] - dents[k, i]) + v * (dents[k + 1, i + 1] - dents[k, i + 1]), dents[k, i] + v * (dents[k + 1, i] - dents[k, i]) + u * (dents[k + 1, i + 1] - dents[k + 1, i]))
            return np.stack([x, way * (w2 - 0.011 - inside - np.minimum(corner, other) + out), z], -1)

        h.sheet([spot(bends[:, 0], np.full(len(bends), z)) for z in rows], skin, (0, way, 0), "columns")
        if not told:
            return
        if name:
            tall = 0.285
            word = letters(name, tall, fine=max(4 - h.level - among, 1), **style)
            grow = min(1.0, (long - 0.45) / width_of(word))
            word = [t * (grow, 1.0) for t in word]
            word = moved([t * (way * -1, 1) for t in word], -way * name_at[0], name_at[1])
            if not coarse:
                word = sliced(word, bends[:, 0])
            if fine:
                word = sliced(word, rows, 1)
            flat = lambda x, z: np.stack([x, np.full_like(x, way * (w2 - 0.008)), z], -1)
            h.paint(word, flat if coarse else lambda x, z: spot(x, z, 0.0022), print_, (0, way, 0))
        if band is not None:
            (a, b), (c, d) = (x0 + 0.03, x1 - 0.03), band
            stripe = [np.array([(a, c), (b, c), (b, d)]), np.array([(a, c), (b, d), (a, d)])]
            h.paint(sliced(sliced(stripe, bends[:, 0]), rows, 1), lambda x, z: spot(x, z, 0.0022), print_, (0, way, 0))
        if codes and near:
            row = moved([t * (-way, 1) for t in marks(random.Random(seed + way), 0.34, 0.085, 2)], -way * (x1 - 0.36), high - 0.13)
            h.paint(sliced(row, bends[:, 0]), lambda x, z: spot(x, z, 0.0022), print_, (0, way, 0))
        if vents and near:
            for x in np.linspace(x0 + 0.16, x1 - 0.16, vents):
                near_crest = bends[np.argmin(np.abs(bends[:, 0] - x)), 0]
                h.box((near_crest, way * (w2 - 0.008), high - 0.055), (0.085, 0.022, 0.05), trim, 0.006)
        if side_doors and way < 0:
            for k in range(4):
                a = x0 + (x1 - x0) * k / 4
                b = x0 + (x1 - x0) * (k + 1) / 4
                for x in (a + 0.012, b - 0.012):
                    h.box((x, way * (w2 - 0.012), (low + high) / 2), (0.02, 0.03, high - low), trim, 0.003)
                for x in (a + 0.05, b - 0.05):
                    h.rod((x, way * (w2 + 0.004), 0.03), (x, way * (w2 + 0.004), BOX_HIGH - 0.03), 0.0085, bare, 6)

    for way in (-1, 1):
        side(way, ("l" if way > 0 else "r") in seen)

    # Folds across the roof and up the closed end.
    if roof is not None:
        roof(h, skin, trim)
    else:
        bends = folds(x0, x1, ribs, 0.52, 0.12)
        h.sheet([[(x, y, BOX_HIGH - 0.012 - 0.016 * d) for x, d in bends] for y in (-w2 + 0.034, w2 - 0.034)], skin, (0, 0, 1), "columns")
    bends = folds(-w2 + POST, w2 - POST, 6 if ribs > 14 else 5)
    if end is not None:
        end(h, skin, trim)
    else:
        h.sheet([[(-l2 + 0.012 + deep * d, y, z) for y, d in bends] for z in (low - 0.004, high + 0.004)], skin, (-1, 0, 0), "columns")
    if near and "e" in seen and end is None:
        row = sliced(moved(marks(random.Random(seed + 9), 0.3, 0.085, 2), 0.16, high - 0.14), bends[:, 0])
        h.paint(row, lambda y, z: np.stack([-l2 + 0.0096 + deep * np.interp(y, bends[:, 0], bends[:, 1]), y, z], -1), print_, (-1, 0, 0))

    # Two doors, folded across, on their hinges, with the bars that lock them, their keepers and handles.
    leaf = w2 - POST - 0.004
    face = l2 - 0.016
    gasket = painted("matt", 0x121316)
    near = near and "d" in seen
    h.plate([(-leaf, low - 0.01), (leaf, low - 0.01), (leaf, high + 0.01), (-leaf, high + 0.01)], 0, gasket, (face - 0.016, 0, 0), (0, 1, 0))
    for s in (-1, 1):
        y0, y1 = (0.006, leaf - 0.004) if s > 0 else (-leaf + 0.004, -0.006)
        z0, z1 = low + 0.004, high - 0.004
        rows = folds(z0 + 0.05, z1 - 0.05, 3 + seed % 2, 0.5, 0.09)
        inner = [(y0 + 0.022, y1 - 0.022)]
        for a, b in inner:
            h.sheet([[(face - 0.014 * d, y, z) for y in (a, b)] for z, d in [(z0, 0), *rows, (z1, 0)]], skin, (1, 0, 0), "rows")
        for y in (y0 + 0.011, y1 - 0.011):
            h.box((face - 0.004, y, (z0 + z1) / 2), (0.02, 0.024, z1 - z0), trim, 0.003)
        for y in (s * 0.105, s * 0.265):
            if near:
                h.rod((l2 + 0.004, y, 0.022), (l2 + 0.004, y, BOX_HIGH - 0.02), 0.0095, bare, 8)
            else:
                h.box((l2 + 0.002, y, BOX_HIGH / 2), (0.014, 0.018, BOX_HIGH - 0.05), bare)
            if near:
                for z in (0.034, BOX_HIGH - 0.026):
                    h.box((l2 + 0.002, y, z), (0.024, 0.052, 0.026), iron, 0.003)
                for z in (0.24, 0.62):
                    h.box((l2 + 0.001, y, z), (0.02, 0.04, 0.022), trim, 0.003)
        if near:
            # The handles lie across, one of them not quite home.
            z = 0.33 + (0.018 if s > 0 else 0)
            slack = rand.uniform(-0.012, 0.03)
            h.bar((l2 + 0.014, s * 0.105, z), (l2 + 0.014, s * 0.25, z + slack), 0.007, 0.02, bare, 0.002)
            h.box((l2 + 0.008, s * 0.2, z + slack * 0.6 - 0.004), (0.02, 0.03, 0.04), iron, 0.003)
            for z in np.linspace(low + 0.07, high - 0.07, 4):
                h.box((l2 - 0.003, s * (leaf + 0.004), z), (0.022, 0.036, 0.034), trim, 0.004)
    if codes and near:
        spot = lambda y, z: np.stack([np.full_like(y, face + 0.0022), y, z], -1)
        h.paint(moved(marks(random.Random(seed + 3), 0.2, 0.1, 3), 0.185, high - 0.056 - 0.1), spot, print_, (1, 0, 0))
        h.paint(moved(marks(random.Random(seed + 5), 0.17, 0.1, 5), 0.185, 0.45), spot, print_, (1, 0, 0))
        h.box((face + 0.002, -0.19, 0.42), (0.004, 0.06, 0.045), bare)
    if under and h.level < 2:
        h.plate([(x0, -w2 + 0.03), (x1, -w2 + 0.03), (x1, w2 - 0.03), (x0, w2 - 0.03)][::-1], 0, look("plank", 0x6E5B45), (0, 0, 0.05), (1, 0, 0), (0, 1, 0))
        for x in np.linspace(x0 + 0.05, x1 - 0.05, 14 if fine else 8):
            h.box((x, 0, 0.03), (0.022, BOX_WIDE - 0.07, 0.034), trim)


BOX_BUDGET = (6000, 3000, 1400)


def crane_box(which, seed, **more):
    def build(level):
        h = Heap(level)
        container(h, which, seed, under=True, **more)
        parts = h.parts()
        print("  level", level, count_of(parts))
        return parts
    return build


# ---------- The ship ----------

# As in SHIP and `breadth`, `railAt` and `shipX` of terminalArt.ts: x is ahead of her middle, y to port, z over the water.
LONG, HALF, DECK, HATCH = 6.2, 1.14, 0.66, 0.74
HULL, BOOT, STRAKE = 0x274A61, 0xA5413A, 0x455F72
DECKING, HATCHES, GOLD, GEAR = 0x7C5046, 0x6F8C93, 0xF0C766, 0x5F8F74


def breadth(u, low=False):
    """Half her breadth at `u` from -1 at the stern to 1 at the bow, at the rail or at the waterline."""
    u = np.asarray(u, float)
    # Full at the rail and fine at the waterline, as a bow that flares is.
    k = np.clip(u - 0.56, 0, None) / 0.44
    bow = 1 - k**1.75 if low else np.sqrt(np.clip(1 - k**2.1, 0, None))
    stern = np.where(u < -0.8, 1 - 0.1 * (np.clip(-0.8 - u, 0, None) / 0.2) ** 2, 1)
    flare = 1 - 0.2 * np.clip((u - 0.3) / 0.7, 0, None) ** 1.4 if low else 1
    return HALF * bow * stern * flare


def rail_at(u):
    """How high her side reaches."""
    u = np.asarray(u, float)
    return DECK + np.where(u > 0.66, 0.36 * np.clip((u - 0.66) / 0.08, 0, 1), np.where(u < -0.82, 0.14, 0)) + 0.06 * u * u


def hull_x(u, low=False):
    u = np.asarray(u, float)
    return u * LONG * (np.where(u > 0, 1 - 0.035 * u * u, 1) if low else 1)


FRAMES = 0.17


def shell(u, z, side, out=0.0, dents=True):
    """A point of her plating: sucked in a little between the frames behind it, as an old hull's is."""
    u, z = np.broadcast_arrays(np.asarray(u, float), np.asarray(z, float))
    share = np.clip(z / rail_at(u), 0, 1.2) ** 1.15
    under = np.clip(-z / 0.3, 0, 1) ** 2
    wide = breadth(u, True) * (1 - 0.35 * under) + (breadth(u) - breadth(u, True)) * share
    x = hull_x(u, True) + (hull_x(u) - hull_x(u, True)) * share
    if dents:
        wide = wide - 0.0042 * np.sin(u * LONG / FRAMES * math.pi) ** 2 * np.sin(np.clip((z - 0.13) / 0.41, 0, 1) * math.tau * 1.5) ** 2 * np.clip((0.62 - np.abs(u)) * 12, 0, 1)
    return np.stack([x, side * (wide + out), z], -1)


def at_side(x, z, side, out):
    """The same by how far ahead it is, for what is painted on her side aft of her bow."""
    return shell(np.asarray(x, float) / LONG, z, side, out)


def stations(level):
    pitch = FRAMES / 2 * (1, 4, 9)[level]
    middle = np.arange(-0.8, 0.56, pitch / LONG)
    bow = 0.56 + 0.44 * np.sin(np.linspace(0, 1, (22, 12, 7)[level]) * math.pi / 2)
    return np.unique(np.round(np.concatenate([[-1, -0.95, -0.9, -0.86, -0.822, -0.818], middle, bow, [0.66, 0.68, 0.7, 0.72, 0.74]]), 4))


def ship(level):
    """The hull of the GANNET LINE's ship, her decks, hatches, winches, anchors and rails."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    hull, boot, white, strake, deck = look("rusty", HULL), look("rusty", BOOT), look("rusty", WHITE), look("rusty", STRAKE), look("rusty", DECKING)
    hatch, gold, gear, iron, dark = look("rusty", HATCHES), look("rusty", GOLD), look("rusty", GEAR), look("iron", 0x33363C), look("matt", 0x15161A)
    us = stations(level)
    top = rail_at(us)

    def strip(rows, material, side, out=0.0):
        h.sheet([shell(us, z, side, out) for z in rows], material, (0, side, 0))

    for side in (-1, 1):
        strip([np.full_like(us, z) for z in ((-0.2, -0.06, 0.03, 0.115) if near else (-0.1, 0.115))], boot, side)
        strip([np.full_like(us, z) for z in (0.115, 0.135)], white, side)
        ways = (0, 0.13, 0.36, 0.5, 0.64, 0.87, 1) if fine else (0, 0.35, 0.7, 1) if near else (0, 1)
        strip([0.135 + (top - 0.09 - 0.135) * k for k in ways], hull, side)
        strip([top - 0.09, top - 0.045, top] if fine else [top - 0.09, top], strake, side)
        if near:
            # A half-round bar takes the rubs where the plating meets the upper strake.
            for low, high, out in ((-0.012, 0, 0.012), (0, 0.012, 0.012)):
                a, b = shell(us, top - 0.09 + low, side), shell(us, top - 0.09 + high, side)
                h.sheet([a if low < 0 else shell(us, top - 0.09, side, out), shell(us, top - 0.09, side, out) if low < 0 else b], iron, (0, side, 0))
        if fine:
            # Welds between her plates, along and up.
            weld = look("rusty", kit.blend(HULL, 0x0E1A24, 0.3))
            for k in (0.25, 0.75):
                z = 0.135 + (top - 0.225) * k
                h.sheet([shell(us, z - 0.003, side, 0.0002), shell(us, z, side, 0.0032), shell(us, z + 0.003, side, 0.0002)], weld, (0, side, 0))
            for i, u in enumerate(np.arange(-0.94, 0.56, 0.115)):
                k0, k1 = ((0, 0.25), (0.25, 0.75), (0.75, 1))[i % 3]
                z = np.linspace(0.135 + float(rail_at(u) - 0.225) * k0, 0.135 + float(rail_at(u) - 0.225) * k1, 4)
                h.sheet([[shell(u + d, one, side, o) for d, o in ((-0.0005, 0.0002), (0, 0.0032), (0.0005, 0.0002))] for one in z], weld, (0, side, 0))
        # The bulwark's cap, and its inside down to the deck.
        inner = np.stack([hull_x(us) * np.where(us > 0.9, 0.994, 1), side * np.clip(breadth(us) - 0.04, 0, None), top], -1)
        h.sheet([shell(us, top, side), inner], strake, (0, 0, 1))
        foot = np.where(us > 0.7, top - 0.03, DECK - 0.03)
        h.sheet([inner, np.column_stack([inner[:, :2], foot])], hull, (0, -side, 0))

    # Transom, with its name and port of registry.
    zs = np.array([-0.2, 0.0, 0.115])
    aft = lambda z: np.stack([shell(-1, one, -1, dents=False) for one in z]), lambda z: np.stack([shell(-1, one, 1, dents=False) for one in z])
    for heights, material in ((zs, boot), (np.array([0.115, 0.135]), white), (np.array([0.135, 0.4, float(rail_at(-1.0))]), hull)):
        h.sheet(np.stack([aft[0](heights), aft[1](heights)], 1), material, (-1, 0, 0), smooth=False)
    edge = shell(-1, float(rail_at(-1.0)), 1)
    h.box((-LONG + 0.02, 0, edge[2] - 0.006), (0.044, abs(edge[1]) * 2, 0.012), strake)
    h.box((-LONG + 0.03, 0, (DECK + edge[2]) / 2), (0.012, abs(edge[1]) * 2 - 0.06, edge[2] - DECK), hull)
    behind = lambda y, z: np.stack([np.full_like(y, -LONG - 0.0025), y, z], -1)
    for text, high, z, wide in (("GANNET", 0.12, 0.5, 0.72), ("PORT CONCORD", 0.075, 0.35, 0.92)):
        word = letters(text, high, 0.02, fine=4 - level)
        grow = wide / width_of(word)
        h.paint(moved([t * (-grow, 1) for t in word], 0, z), behind, white, (-1, 0, 0))

    # Her line's name amidships and her own on each bow, following the plating.
    for side in (-1, 1):
        for text, middle, z, high, wide, material, bold in (("GANNET LINE", None, 0.2, 0.28, 2.76, gold, 0.02), ("GANNET", None, 0.42, 0.13, 0.76, white, 0.02)):
            word = letters(text, high, bold, 0.0, fine=4 - level)
            grow = wide / width_of(word)
            # They start this far ahead of her middle and run aft, as in the drawing.
            ahead = 1.1 if text == "GANNET LINE" else 3.3
            word = moved([t * (-side * grow, 1) for t in word], ahead - wide / 2, z)
            if fine:
                word = sliced(word, us * LONG)
            h.paint(word, lambda x, z, side=side: at_side(x, z, side, 0.0036), material, (0, side, 0))

    if near:
        for side in (-1, 1):
            # Draught marks at both ends, and the load line amidships.
            for x in (4.55, -5.6):
                for k in range(5):
                    z = 0.15 + k * 0.055
                    h.sheet([at_side([x - 0.016, x + 0.016], [one, one], side, 0.003) for one in (z, z + 0.008)], white, (0, side, 0))
                    digit = moved([t * (-side, 1) for t in letters(str(k * 2 + 2), 0.026, 0.01, fine=1)], x - 0.045, z - 0.004)
                    h.paint(digit, lambda a, b, side=side: at_side(a, b, side, 0.003), white, (0, side, 0))
            if fine:
                spin = np.linspace(0, math.tau, 21)
                h.sheet([at_side(2.0 + r * np.cos(spin), 0.2 + r * np.sin(spin), side, 0.003) for r in (0.03, 0.038)], white, (0, side, 0))
                for x0, x1, z in ((1.945, 2.055, 0.2), (1.83, 1.9, 0.24), (1.83, 1.9, 0.215), (1.83, 1.9, 0.19), (1.83, 1.9, 0.165)):
                    h.sheet([at_side([x0, x1], [one, one], side, 0.0032) for one in (z - 0.004, z + 0.004)], white, (0, side, 0))
                h.sheet([at_side([1.9, 1.908], [one, one], side, 0.0032) for one in (0.161, 0.244)], white, (0, side, 0))
            # Scuppers, each with the rust it has wept.
            rand = random.Random(5 + side)
            weep = look("rusty", kit.blend(HULL, 0x9A5A3A, 0.62))
            for u in (-0.9, -0.72, -0.5, -0.3, 0.2, 0.34, 0.5):
                x = u * LONG
                h.box(at_side(x, 0.5, side, 0.0), (0.085, 0.016, 0.034), iron, 0.006)
                h.box(at_side(x, 0.5, side, 0.004), (0.06, 0.012, 0.018), dark)
                for k in range(3):
                    dx, long, wide = rand.uniform(-0.035, 0.035), rand.uniform(0.1, 0.33), rand.uniform(0.008, 0.02)
                    z = np.linspace(0.48, 0.48 - long, 5)
                    spread = np.array([0.7, 1, 0.8, 0.5, 0.05]) * wide / 2
                    h.sheet([at_side(x + dx + spread * s, z, side, 0.0028) for s in (-1, 1)], weep, (0, side, 0))
            # Her anchor, hauled up into its pipe.
            anchor(h, side, iron, strake)
    decks(h, us)
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


def anchor(h, side, iron, lip):
    """A stockless anchor housed against the bow under the lip of its hawse pipe."""
    u, z = 0.845, 0.74
    spot, ahead = shell(u, z, side, 0.008), shell(u + 0.01, z, side, 0.008)
    across, rise = unit(ahead - spot), unit(spot - shell(u, z - 0.2, side, 0.008))
    out = unit(np.cross(across, rise)) * side * -1
    out = out if out[1] * side > 0 else -out
    turn = np.eye(4)
    turn[:3, 0], turn[:3, 1], turn[:3, 2], turn[:3, 3] = across, out, rise, spot
    before, h.move = h.move, h.move @ turn
    spin = np.linspace(0, math.tau, 17)[:-1]
    h.pipe([(0.062 * math.cos(a), 0.006, 0.075 * math.sin(a) + 0.02) for a in spin], 0.016, lip, 6, closed=True)
    h.plate([(0.056 * math.cos(a), 0.068 * math.sin(a) + 0.02) for a in spin], 0, look("matt", 0x15161A), (0, 0.004, 0))
    h.bar((0, 0.014, 0.04), (0, 0.032, -0.16), 0.036, 0.026, iron, 0.006, up=(0, 1, 0))
    h.box((0, 0.03, -0.17), (0.18, 0.05, 0.05), iron, 0.012)
    for s in (-1, 1):
        # Its flukes lie back along the plating.
        h.plate([(-0.026, -0.13), (0.026, -0.13), (0.02, 0.02), (0.0, 0.075), (-0.02, 0.02)], 0.024, iron, (s * 0.068, 0.056, -0.05))
    h.move = before


def handrail(h, path, high, material, pitch=0.2, wires=2, thick=0.0062):
    """Stanchions and wires along a path."""
    path = np.asarray(path, float)
    long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    if h.level > 0:
        pitch, thick = pitch * h.level * 1.6, thick * (1 + 0.35 * h.level)
    at = np.linspace(0, long[-1], max(int(round(long[-1] / pitch)), 1) + 1)
    feet = np.stack([np.interp(at, long, path[:, k]) for k in range(3)], -1)
    n = 5 if h.level == 0 else 3
    for foot in feet:
        h.rod(foot, foot + (0, 0, high), thick, material, n, caps=False)
    for k in range(wires + 1 if h.level < 2 else 1):
        line = path if len(path) < len(feet) else feet
        h.pipe(line + (0, 0, high * (1 - k / (wires + 1))), thick * (1.15 if k == 0 else 0.7), material, n, caps=False)


def bitts(h, x, y, z, material, size=0.05):
    for s in (-1, 1):
        with h.at((x + s * size, y, z)):
            h.lathe([(size * 0.5, 0), (size * 0.44, size * 0.3), (size * 0.44, size * 1.5), (size * 0.62, size * 1.62), (size * 0.6, size * 1.85), (0.001, size * 1.95)], material, 12)
    h.box((x, y, z + 0.004), (size * 3.8, size * 1.5, 0.008), material)


def winch(h, x, y, z, material, rope, iron, wide=0.3):
    """A mooring winch lying athwart, its drum wound with rope."""
    with h.at((x, y, z + 0.085), (90, 0, 0)):
        h.lathe([(0.03, -wide / 2 - 0.05), (0.035, -wide / 2 - 0.045), (0.05, -wide / 2 - 0.03), (0.036, -wide / 2 - 0.01), (0.05, -wide / 2)], iron, 14)
        for a in (-wide / 2, wide * 0.18):
            h.lathe([(0.0, a), (0.082, a), (0.082, a + 0.012), (0.0, a + 0.012)], material, 18)
        coils = [(0.058 + 0.004 * (k % 2), -wide / 2 + 0.014 + k * 0.013) for k in range(int((wide * 0.68 - 0.02) / 0.013))]
        h.lathe(coils, rope, 14, 200)
        h.lathe([(0.02, wide * 0.18), (0.02, wide / 2)], iron, 8)
    h.box((x, y - wide * 0.4, z + 0.075), (0.15, wide * 0.2, 0.15), material, 0.012)
    h.box((x, y, z + 0.008), (0.2, wide + 0.06, 0.016), material)
    for a in (wide / 2 + 0.006, -wide * 0.24):
        h.plate([(-0.07, 0), (0.07, 0), (0.025, 0.115), (-0.025, 0.115)], 0.012, material, (x, y + a, z + 0.01))


def coil_of(h, x, y, z, radius, material):
    """A mooring line coiled down on deck."""
    turns = 6 if h.level == 0 else 3
    n = (14, 9, 6)[h.level]
    t = np.arange(turns * n) / n * math.tau
    r = radius * (1 - 0.1 * np.sin(t * 0.37)) * (1 - 0.05 * (t / math.tau % 2))
    h.pipe(np.stack([x + r * np.cos(t), y + r * np.sin(t), z + 0.012 + 0.0125 * t / math.tau], -1), 0.011, material, 5)


def decks(h, us):
    """Everything on her decks forward of the house."""
    level = h.level
    fine, near = level == 0, level < 2
    white, deck, hatch, gear = look("rusty", WHITE), look("rusty", DECKING), look("rusty", HATCHES), look("rusty", GEAR)
    iron, dark, cord, hull = look("iron", 0x33363C), look("matt", 0x15161A), look("cloth", 0xB89A68), look("rusty", HULL)
    # Main deck, and the forecastle a step up behind its white bulkhead.
    for keep, z in ((us <= 0.7001, lambda u: np.full_like(u, DECK - 0.02)), (us >= 0.6999, lambda u: rail_at(np.maximum(u, 0.74)) - 0.02)):
        some = us[keep]
        half = np.clip(breadth(some) - 0.03, 0, None)
        h.sheet([np.stack([hull_x(some), s * half, z(some)], -1) for s in (-1, 1)], deck, (0, 0, 1))
    x7, half7, fore = 0.7 * LONG, float(breadth(0.7)) - 0.03, float(rail_at(0.74)) - 0.02
    low7 = float(shell(0.7, DECK, 1)[1]) - 0.03
    h.plate([(-low7, DECK - 0.02), (low7, DECK - 0.02), (half7, fore), (-half7, fore)], 0.012, white, (x7, 0, 0), (0, -1, 0))
    if near:
        for y in (-0.62, 0.62):
            h.box((x7 - 0.012, y, DECK + 0.15), (0.02, 0.13, 0.27), white, 0.01)
            h.box((x7 - 0.02, y + 0.045, DECK + 0.15), (0.02, 0.012, 0.03), iron)
        for s in (-1, 1):
            # A ladder up to the forecastle on either side.
            for y in (0.86, 0.95):
                h.bar((x7 - 0.1, s * y, DECK - 0.02), (x7 - 0.012, s * y, fore), 0.008, 0.024, white)
            for k in range(6):
                h.box((x7 - 0.1 + 0.088 * (k + 0.5) / 6, s * 0.905, DECK - 0.02 + (fore - DECK + 0.02) * (k + 0.5) / 6), (0.026, 0.09, 0.005), white)
        handrail(h, [(x7 + 0.01, y, fore) for y in np.linspace(-half7, half7, 9)], 0.17, white, 0.2)

    # The hatch down the middle: coaming, covers in panels, their joints and cleats.
    x0, x1, wide = -0.64 * LONG, 0.66 * LONG, 0.93
    mid, long = (x0 + x1) / 2, x1 - x0
    h.box((mid, 0, (DECK - 0.02 + HATCH - 0.04) / 2), (long - 0.04, wide * 2 - 0.05, HATCH - DECK - 0.02), look("rusty", kit.blend(HATCHES, 0x101820, 0.3)))
    count = 14 if near else 5
    for k in range(count):
        step = long / count
        h.box((x0 + (k + 0.5) * step, 0, HATCH - 0.021), (step - 0.012, wide * 2, 0.042), hatch, 0.006)
        if fine:
            for s in (-1, 1):
                for d in (-0.28, 0.0, 0.28):
                    h.box((x0 + (k + 0.5 + d) * step, s * (wide - 0.004), DECK + 0.018), (0.014, 0.024, 0.06), hatch)
    for s in (-1, 1):
        if near:
            # Pipes, lashing posts, vents and a hose box in the way along each side.
            for k, (y, r) in enumerate(((1.005, 0.011), (1.035, 0.008))):
                h.rod((x0 - 0.3, s * y, DECK + 0.014 + 0.004 * k), (x1 - 0.05, s * y, DECK + 0.014 + 0.004 * k), r, (white, gear)[k], 6)
            for x in np.arange(x0 + 0.1, x1, 0.62):
                h.box((x, s * 1.02, DECK + 0.006), (0.02, 0.075, 0.03), white)
            for x in (x0 + 1.35, x0 + 4.2, x1 - 0.6):
                with h.at((x, s * 0.985, DECK - 0.02)):
                    h.lathe([(0.022, 0), (0.022, 0.13), (0.045, 0.135), (0.048, 0.165), (0.03, 0.185), (0.001, 0.19)], white, 12)
            h.box((x0 + 2.75, s * 1.0, DECK + 0.05), (0.12, 0.06, 0.14), look("rusty", BOOT), 0.008)
        rows = np.concatenate([np.linspace(-0.99, -0.83, 5), np.linspace(-0.81, 0.655, 30), np.linspace(0.745, 0.86, 6)])
        path = np.stack([hull_x(rows), s * (breadth(rows) - 0.024), rail_at(rows)], -1)
        for some in (path[:5], path[5:35], path[35:]):
            handrail(h, some, 0.2 if some is not path[35:] else 0.17, white, 0.2)

    # The bulwark right forward, stayed from inside, with a fairlead on either bow.
    bow = 0.86 + 0.14 * np.sin(np.linspace(0, 1, (14, 8, 5)[level]) * math.pi / 2)
    z = rail_at(bow)
    for s in (-1, 1):
        side = lambda k, inset=0.0: np.stack([hull_x(bow) - inset * (bow > 0.985), s * np.clip(breadth(bow) + 0.012 * k - inset, 0, None), z + 0.17 * k], -1)
        h.sheet([side(0), side(1)], hull, (0, s, 0))
        h.sheet([side(1, 0.018), side(0, 0.018)], white, (0, -s, 0))
        h.sheet([side(1), side(1, 0.018)], look("rusty", STRAKE), (0, 0, 1))
        if near:
            for u in (0.88, 0.905, 0.93, 0.955, 0.975):
                y = float(breadth(u)) - 0.02
                foot = float(rail_at(u)) - 0.02
                h.plate([(0, 0), (0.07, 0), (0, 0.17)], 0.006, white, (float(hull_x(u)), s * y, foot), (0, -s, 0))
            x, y, foot = float(hull_x(0.9)), s * float(breadth(0.9)), float(rail_at(0.9)) + 0.07
            way = unit(shell(0.91, foot, s) - shell(0.89, foot, s))
            h.pipe([np.array((x, y, foot)) + way * 0.055 * math.cos(a) + np.array((0, 0, 0.035 * math.sin(a))) for a in np.linspace(0, math.tau, 13)[:-1]], 0.013, iron, 6, closed=True)
    if near:
        # Two windlasses with their chains running to the pipes, bitts, and lines coiled ready.
        x, foot = 0.82 * LONG, float(rail_at(0.82)) - 0.02
        for s in (-1, 1):
            winch(h, x, s * 0.24, foot, gear, cord, iron, 0.3)
            links(h, [(x + 0.09, s * 0.33, foot + 0.09), (x + 0.2, s * 0.4, foot + 0.035), (x + 0.28, s * 0.52, foot + 0.02)], 0.011, iron)
            h.box((x + 0.17, s * 0.375, foot + 0.02), (0.07, 0.05, 0.04), gear, 0.006)
            with h.at((x + 0.29, s * 0.53, foot)):
                h.lathe([(0.05, 0), (0.05, 0.02), (0.034, 0.028), (0.034, 0.002)], iron, 12)
            bitts(h, 0.9 * LONG, s * 0.36, foot + 0.01, iron, 0.045)
            coil_of(h, 0.765 * LONG, s * 0.66, float(rail_at(0.765)) - 0.02, 0.085, cord)
            with h.at((0.79 * LONG, s * 0.5, foot)):
                h.lathe([(0.03, 0), (0.03, 0.12), (0.055, 0.125), (0.058, 0.155), (0.03, 0.18), (0.001, 0.185)], white, 12)
    # The foremast with its light, its stays and the bell.
    x, foot = 0.76 * LONG, float(rail_at(0.84))
    h.rod((x, 0, foot - 0.04), (x, 0, foot + 1.3), 0.034, white, 12, 0.02)
    h.rod((x, -0.2, foot + 1.06), (x, 0.2, foot + 1.06), 0.012, white, 6)
    for s in (-1, 1):
        h.rod((x, 0, foot + 1.24), (0.93 * LONG, s * 0.18, foot + 0.02), 0.004, iron, 4)
        h.rod((x, 0, foot + 1.2), (x - 0.22, s * 0.7, foot - 0.02), 0.004, iron, 4)
    h.box((x + 0.03, 0, foot + 1.0), (0.07, 0.09, 0.012), white)
    h.box((x + 0.05, 0, foot + 1.035), (0.045, 0.05, 0.06), iron, 0.008)
    h.box((x + 0.074, 0, foot + 1.035), (0.006, 0.036, 0.04), look("night", 0xFFF3CC))
    with h.at((x, 0, foot + 1.3)):
        h.lathe([(0.026, 0), (0.026, 0.012), (0.022, 0.014), (0.022, 0.045), (0.028, 0.048), (0.001, 0.07)], look("night", 0xFFE3A0), 10)
    if fine:
        for z in np.arange(foot + 0.1, foot + 1.0, 0.055):
            h.rod((x - 0.045, -0.026, z), (x - 0.045, 0.026, z), 0.0035, white, 4)
        for y in (-0.026, 0.026):
            h.rod((x - 0.045, y, foot), (x - 0.045, y, foot + 1.02), 0.004, white, 4)
    # Right aft: winches, bitts, lines and the staff.
    if near:
        for s in (-1, 1):
            bitts(h, -0.955 * LONG, s * 0.82, DECK - 0.02, iron, 0.045)
        winch(h, -0.965 * LONG, -0.73, DECK - 0.02, gear, cord, iron, 0.26)
        coil_of(h, -0.965 * LONG, 0.28, DECK - 0.02, 0.075, cord)
        coil_of(h, -0.925 * LONG, 0.88, DECK - 0.02, 0.07, cord)
        h.rod((-LONG + 0.05, 0, DECK), (-LONG - 0.02, 0, DECK + 0.62), 0.01, white, 6)
        # The bulb under her bow, just awash while she lies light.
        rows, spin = np.linspace(0, 1, 9), np.linspace(0, math.tau, 13)
        wide = lambda t: np.sqrt(np.clip(1 - np.clip((t - 0.45) / 0.55, 0, 1) ** 2, 0, 1))
        h.sheet([[(5.55 + 0.86 * t, 0.13 * float(wide(t)) * math.cos(a), -0.115 + 0.128 * float(wide(t)) * math.sin(a)) for a in spin] for t in rows], look("rusty", BOOT), None)


def links(h, path, size, material):
    """A chain along a path: links on edge and flat by turns."""
    path = curve(path, 8)
    long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    if h.level > 0:
        h.pipe(path[::3], size * 0.8, material, 4)
        return
    at = np.arange(size, long[-1], size * 2.4)
    spots = np.stack([np.interp(at, long, path[:, k]) for k in range(3)], -1)
    ways = np.gradient(spots, axis=0)
    for k, (spot, way) in enumerate(zip(spots, ways)):
        turn = frame((0, 0, 0), way)
        side = turn[:, 1 + k % 2]
        ring = [spot + turn[:, 0] * size * 1.7 * math.cos(a) + side * size * math.sin(a) for a in np.linspace(0, math.tau, 7)[:-1]]
        h.pipe(ring, size * 0.36, material, 4, closed=True)


def rounded(wide, high, radius, steps=3):
    """The outline of a rectangle with round corners about its middle, anticlockwise."""
    out = []
    for cx, cy, start in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for k in range(steps + 1):
            a = (start + k / steps) * math.pi / 2
            out.append((cx * (wide / 2 - radius) + radius * math.cos(a), cy * (high / 2 - radius) + radius * math.sin(a)))
    return out


def tower(h, outline, z0, z1, material, lid=None, at=(0, 0), grow=1.0):
    """Upright walls round an outline in x and y, `grow` times as wide at the top, closed by a `lid`."""
    flat = np.array(outline)
    n = len(flat)
    low, high = np.column_stack([flat + at, np.full(n, z0)]), np.column_stack([flat * grow + at, np.full(n, z1)])
    # Flat walls keep flat light: only the corners are smooth.
    for i in range(n):
        j = (i + 1) % n
        h.add(material, [low[i], low[j], high[j], high[i]], [(0, 1, 2, 3)])
    h.add(lid or material, high, [tuple(range(n))])
    h.add(lid or material, low, [tuple(range(n))[::-1]])


def ledge(h, at, size, deep, material, cut=0.0):
    """A slab of which only the rim is seen, as four bars round it."""
    (x, y, z), (a, b, c) = at, size
    for s in (-1, 1):
        h.box((x, y + s * (b - deep) / 2, z), (a, deep, c), material, cut)
        h.box((x + s * (a - deep) / 2, y, z), (deep, b - deep * 2, c), material, cut)


def window(h, at, across, up, wide, high, pane, rim, radius=0.3):
    """A pane with round corners in a raised frame, on a wall whose outside is `across` turned into `up`."""
    if h.level == 2:
        h.plate([(-wide / 2, -high / 2), (wide / 2, -high / 2), (wide / 2, high / 2), (-wide / 2, high / 2)], 0, pane, np.asarray(at, float) + np.cross(across, up) * 0.003, across, up)
        return
    out = np.cross(across, up)
    steps = 2 if h.level == 0 else 1
    r = min(wide, high) * radius
    inner, outer = rounded(wide, high, r, steps), rounded(wide + 0.02, high + 0.02, r + 0.008, steps)
    spot = lambda flat, off: np.array([np.asarray(at, float) + u * np.asarray(across, float) + v * np.asarray(up, float) + out * off for u, v in flat])
    h.plate(inner, 0, pane, np.asarray(at, float) + out * 0.002, across, up)
    n = len(inner)
    a, b, c = spot(inner, 0.002), spot(inner, 0.008), spot(outer, 0.008)
    d = spot(outer, 0)
    for one, two in ((b, a), (c, b), (d, c)):
        h.add(rim, np.concatenate([one, two]), [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])


def lifebuoy(h, at, turn, orange, white, size=0.045):
    with h.at(at, turn):
        n = 16 if h.level == 0 else 8
        for k in range(4):
            for a, b, material in ((k, k + 0.7, orange), (k + 0.7, k + 1, white)):
                spin = np.linspace(a, b, max(3, round(n * (b - a) / 4) + 1)) * math.pi / 2
                h.pipe(np.stack([size * np.cos(spin), size * np.sin(spin), 0 * spin], -1), size * 0.3, material, 6, caps=False)


HOUSE = {"fore": -4.44, "aft": -5.58, "half": 0.9, "foot": 0.78, "deck": 0.46}


def house(level):
    """Her accommodation: four decks of cabins, the bridge across the top, funnel, masts, stairs, and the boat on its slide."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    white, shade, blue = look("plate", WHITE), look("plate", 0xC9C3B4), look("plate", 0x2F6A86)
    pane, rim, iron, dark = look("cabin", 0x33506A), look("rubber", 0x35383E), look("iron", 0x33363C), look("matt", 0x17181C)
    hull, gold, orange, grey = look("rusty", HULL), look("rusty", GOLD), look("gloss", 0xE8743A), look("rusty", 0x7F9AA2)
    lamp = look("night", 0xFFF3CC)
    streak = look("plate", 0xC2A98A)
    fore, aft, foot, tall = HOUSE["fore"], HOUSE["aft"], HOUSE["foot"], HOUSE["deck"]
    mid, long = (fore + aft) / 2, fore - aft
    rand = random.Random(11)
    ledge(h, (mid, 0, DECK + 0.05), (long + 0.1, 2.06, 0.14), 0.16, grey, 0.01)
    for i in range(4):
        half, z = HOUSE["half"] - 0.05 * i, foot + tall * i
        tower(h, rounded(long, half * 2, 0.07, (4, 2, 1)[level]), z, z + tall - 0.03, white, at=(mid, 0))
        ledge(h, (mid, 0, z + tall - 0.015), (long + 0.05, half * 2 + 0.05, 0.03), 0.09, shade, 0.006)
        sill = z + 0.245
        for s in (-1, 1):
            for k in range(4):
                x = fore - (k + 0.5) / 4 * long
                if i == 0 and k in (0, 3):
                    # The doors in from the deck, on high sills.
                    h.box((x, s * (half + 0.004), z + 0.17), (0.125, 0.014, 0.29), grey, 0.012)
                    if near:
                        h.box((x + 0.045, s * (half + 0.016), z + 0.17), (0.012, 0.014, 0.05), iron)
                        for dz in (0.08, 0.26):
                            h.box((x - 0.06, s * (half + 0.013), z + dz), (0.02, 0.012, 0.02), iron)
                    continue
                window(h, (x, s * half, sill), (-s, 0, 0), (0, 0, 1), 0.115, 0.14, pane, rim)
                if near and rand.random() < 0.6:
                    dx = rand.choice((-0.06, 0.06))
                    long_ = rand.uniform(0.06, 0.16)
                    h.plate([(-0.006, 0), (0.006, 0), (0.002, -long_), (-0.002, -long_)][::-1 if s < 0 else 1], 0, streak, (x + dx, s * (half + 0.0012), sill - 0.075), (-s, 0, 0))
        for way, x in ((1, fore), (-1, aft)):
            count = 7
            for k in range(count):
                y = (k + 0.5) / count * 2 * (half - 0.05) - (half - 0.05)
                # The stairs aft have doors to them, and the funnel hides the middle ones.
                if way < 0 and (-0.75 < y < -0.4):
                    if y < -0.5:
                        h.box((x - 0.004, -0.66, z + 0.17), (0.014, 0.13, 0.29), grey, 0.012)
                    continue
                if way < 0 and -0.4 < y < 0.2 and i < 3:
                    continue
                window(h, (x, y, sill), (0, way, 0), (0, 0, 1), 0.105, 0.14, pane, rim)
        if fine:
            for s in (-1, 1):
                # Pipes and a lamp on each deck's side.
                h.rod((aft + 0.03, s * (half + 0.008), z), (aft + 0.03, s * (half + 0.008), z + tall - 0.03), 0.007, white, 5)
                h.box((mid, s * (half + 0.014), z + tall - 0.075), (0.05, 0.026, 0.028), lamp, 0.006)
    top = foot + 4 * tall
    # The bridge deck with its wings out over her sides, stayed from below.
    bx = mid + 0.1
    h.box((bx, 0, top + 0.03), (0.94, 2.34, 0.06), blue, 0.012)
    h.box((bx, 0, top + 0.068), (0.95, 2.35, 0.018), shade, 0.004)
    for s in (-1, 1):
        for x in (bx - 0.3, bx + 0.3):
            h.bar((x, s * 0.75, top - 0.26), (x, s * 1.1, top + 0.01), 0.018, 0.026, white)
    floor = top + 0.077
    wx, wl, wh = mid + 0.08, 0.82, 0.8
    plan = rounded(wl, wh * 2, 0.05, 2 if near else 1)
    tower(h, plan, floor, floor + 0.13, white, at=(wx, 0))
    tower(h, plan, floor + 0.32, floor + 0.405, white, at=(wx, 0), grow=1.0)
    # Raked panes all round between white posts.
    lean = 0.035
    tower(h, rounded(wl - 0.05, wh * 2 - 0.05, 0.03, 1), floor + 0.13, floor + 0.32, dark, at=(wx, 0))
    for way, axis, half, span, count in ((1, 0, wl / 2, wh * 2 - 0.08, 9), (-1, 0, wl / 2, wh * 2 - 0.08, 7), (1, 1, wh, wl - 0.08, 4), (-1, 1, wh, wl - 0.08, 4)):
        step = span / count
        for k in range(count):
            a, b = -span / 2 + k * step + 0.011, -span / 2 + (k + 1) * step - 0.011
            low, high = half - 0.012, half - 0.012 + (lean if way > 0 and axis == 0 else 0.0)
            corner = lambda t, o, z: (wx + way * o, t, z) if axis == 0 else (wx + t, way * o, z)
            h.sheet([[corner(a, low, floor + 0.13), corner(b, low, floor + 0.13)], [corner(a, high, floor + 0.32), corner(b, high, floor + 0.32)]], pane, (way, 0, 0) if axis == 0 else (0, way, 0), smooth=False)
        for k in range(count + 1):
            t = -span / 2 + k * step
            low, high = half - 0.006, half - 0.006 + (lean if way > 0 and axis == 0 else 0.0)
            h.bar(corner(t, low, floor + 0.12), corner(t, high, floor + 0.33), 0.018, 0.018, white)
    h.box((wx + 0.015, 0, floor + 0.43), (0.98, 1.78, 0.05), shade, 0.014)
    h.box((wx + 0.48, 0, floor + 0.395), (0.05, 1.7, 0.02), white)
    if near:
        # Wipers, and a grab rail under the panes.
        for k in range(1, 9, 2):
            y = -0.76 + k * 0.169
            h.bar((wx + 0.425, y, floor + 0.13), (wx + 0.442, y + 0.05, floor + 0.25), 0.004, 0.006, dark)
        h.rod((wx + 0.44, -0.74, floor + 0.1), (wx + 0.44, 0.74, floor + 0.1), 0.006, white, 5)
    for s in (-1, 1):
        # A wing's bulwark, its console, and the side light in its box: red to port, green to starboard.
        for a, b in (((bx + 0.44, s * 0.83), (bx + 0.44, s * 1.14)), ((bx + 0.44, s * 1.14), (bx - 0.2, s * 1.14))):
            h.bar((*a, floor + 0.09), (*b, floor + 0.09), 0.016, 0.2, white, 0.003)
            h.bar((*a, floor + 0.196), (*b, floor + 0.196), 0.03, 0.014, shade)
        handrail(h, [(bx - 0.2, s * 1.14, floor), (bx - 0.44, s * 1.14, floor), (bx - 0.44, s * 0.83, floor)], 0.19, white, 0.16)
        h.box((bx + 0.33, s * 1.06, floor + 0.09), (0.09, 0.08, 0.18), grey, 0.012)
        h.box((bx + 0.2, s * 1.165, floor + 0.06), (0.13, 0.03, 0.09), dark, 0.004)
        h.box((bx + 0.23, s * 1.178, floor + 0.06), (0.05, 0.024, 0.05), look("night", 0xD8362E if s > 0 else 0x2FA35C), 0.008)
        if near:
            lifebuoy(h, (bx + 0.05, s * 1.156, floor + 0.1), (90, 0, 0), orange, white)
    roof = floor + 0.455
    # On top: the mast with its yard, lamps and scanners, a dome, a horn, whips, and rails right round.
    mx = mid + 0.2
    for dx, dy in ((0.07, 0), (-0.06, 0.07), (-0.06, -0.07)):
        h.rod((mx + dx, dy, roof), (mx + dx * 0.25, dy * 0.25, roof + 0.66), 0.013, white, 8)
    h.rod((mx, 0, roof + 0.6), (mx, 0, roof + 0.92), 0.012, white, 8, 0.007)
    if near:
        for k in range(1, 5):
            z = 0.13 * k
            g = 1 - 0.75 * z / 0.66
            ring = [(mx + 0.07 * g, 0, roof + z), (mx - 0.06 * g, 0.07 * g, roof + z), (mx - 0.06 * g, -0.07 * g, roof + z)]
            for a, b in zip(ring, ring[1:] + ring[:1]):
                h.rod(a, b, 0.006, white, 5, caps=False)
    h.box((mx + 0.06, 0, roof + 0.36), (0.14, 0.16, 0.012), white)
    h.rod((mx, -0.34, roof + 0.62), (mx, 0.34, roof + 0.62), 0.009, white, 6)
    for y, z, color in ((0, 0.76, 0xFFF3CC), (0, 0.9, 0xFFF3CC), (0.2, 0.6, 0xD8362E), (-0.2, 0.6, 0xFFF3CC)):
        h.rod((mx + 0.026, y, roof + z - 0.02), (mx + 0.026, y, roof + z + 0.02), 0.013, look("night", color), 8)
        h.rod((mx + 0.026, y, roof + z + 0.02), (mx + 0.026, y, roof + z + 0.028), 0.016, dark, 8)
    h.rod((mx + 0.08, 0, roof + 0.366), (mx + 0.08, 0, roof + 0.4), 0.024, shade, 10)
    with h.on("radar"):
        # What `radar` turns about has to agree with SCANNER in terminalWorks.ts.
        h.box((mx + 0.08, 0, roof + 0.42), (0.035, 0.46, 0.04), white, 0.008)
        h.box((mx + 0.1, 0, roof + 0.42), (0.006, 0.44, 0.026), dark)
    if near:
        with h.at((mid - 0.14, -0.4, roof)):
            h.lathe([(0.03, 0), (0.03, 0.06), (0.07, 0.065), (0.092, 0.09), (0.1, 0.13), (0.092, 0.17), (0.07, 0.2), (0.036, 0.218), (0.001, 0.224)], white, 20, 60)
        with h.at((mid - 0.16, 0.42, roof)):
            h.lathe([(0.02, 0), (0.02, 0.04), (0.05, 0.045), (0.062, 0.075), (0.05, 0.11), (0.001, 0.125)], white, 14, 60)
        for x, y, high in ((mid - 0.22, -0.7, 0.62), (mid - 0.22, 0.72, 0.74), (mid + 0.3, -0.72, 0.5)):
            h.rod((x, y, roof), (x, y, roof + 0.1), 0.009, white, 6)
            h.rod((x, y, roof + 0.1), (x, y, roof + high), 0.0035, white, 4, 0.002)
        h.rod((mid + 0.38, 0.4, roof), (mid + 0.38, 0.4, roof + 0.1), 0.01, white, 6)
        h.rod((mid + 0.35, 0.4, roof + 0.12), (mid + 0.42, 0.4, roof + 0.12), 0.036, dark, 12)
        h.box((mid + 0.421, 0.4, roof + 0.12), (0.003, 0.045, 0.045), lamp)
        h.rod((mid + 0.3, -0.12, roof), (mid + 0.3, -0.12, roof + 0.13), 0.02, blue, 10)
        with h.at((mx + 0.03, -0.12, roof + 0.5), (0, 90, 0)):
            h.lathe([(0.008, 0), (0.01, 0.05), (0.024, 0.09)], gold, 10)
        for s in (-1, 1):
            for y in (0.14, 0.26, 0.33):
                h.rod((mx, s * y, roof + 0.62), (mx - 0.1, s * (y + 0.34), roof), 0.0022, shade, 3)
    x0, x1, y1 = wx - 0.44, wx + 0.46, 0.85
    handrail(h, [(x1, -y1, roof), (x1, y1, roof), (x0, y1, roof), (x0, -y1, roof), (x1, -y1, roof)], 0.16, white, 0.17)

    # Stairs zigzag up the after side to starboard, a landing at every deck.
    if near:
        for i in range(4):
            z = foot + tall * i
            landing = z + tall - 0.012
            if i < 4:
                h.box((aft - 0.17, -0.66, landing), (0.34, 0.42, 0.014), grey)
                handrail(h, [(aft - 0.02, -0.86, landing), (aft - 0.33, -0.86, landing), (aft - 0.33, -0.46, landing)], 0.19, white, 0.15)
                h.bar((aft, -0.66, landing - 0.2), (aft - 0.3, -0.66, landing - 0.01), 0.014, 0.02, white)
            y = -0.76 if i % 2 else -0.56
            way = 1 if i % 2 else -1
            a, b = np.array((aft - 0.17 - way * 0.15, y, z if i else DECK - 0.02)), np.array((aft - 0.17 + way * 0.12, y, landing))
            for dy in (-0.045, 0.045):
                h.bar(a + (0, dy, 0), b + (0, dy, 0), 0.006, 0.024, white)
            for k in range(1, 9):
                h.box(a + (b - a) * k / 9, (0.034, 0.09, 0.005), grey)
            h.rod(a + (0, 0.05, 0.17), b + (0, 0.05, 0.17), 0.0055, white, 5)

    # The engine casing and the funnel in the line's colours.
    fx, fy = -5.88, -0.1
    h.box((fx, fy, (DECK + 1.2) / 2), (0.52, 0.76, 1.2 - DECK + 0.04), white, 0.02)
    if near:
        # Its door and air grilles aft and to either side, a seam round it, and a rail on top.
        back = fx - 0.26
        h.box((back - 0.004, fy + 0.2, 0.89), (0.014, 0.19, 0.37), grey, 0.006)
        h.box((back - 0.012, fy + 0.2, 0.89), (0.006, 0.15, 0.33), shade, 0.004)
        for k in range(2):
            h.rod((back - 0.02, fy + 0.27, 0.78 + k * 0.22), (back - 0.02, fy + 0.31, 0.78 + k * 0.22), 0.006, iron, 5)
        h.bar((back - 0.022, fy + 0.13, 0.9), (back - 0.022, fy + 0.13, 0.84), 0.01, 0.012, iron)
        grilles = [((back, fy - 0.14, 0.98), (0, 0, 90), 0.3, 0.26), ((fx, fy - 0.38, 0.9), (0, 0, 180), 0.34, 0.3), ((fx, fy + 0.38, 0.9), (0, 0, 0), 0.34, 0.3)]
        for spot, turn, wide, high in grilles:
            with h.at(spot, turn):
                h.box((0, 0.001, 0), (wide, 0.006, high), dark)
                for sx in (-1, 1):
                    h.box((sx * wide / 2, 0.006, 0), (0.016, 0.014, high + 0.016), grey)
                    h.box((0, 0.006, sx * high / 2), (wide, 0.014, 0.016), grey)
                for k in range(8 if fine else 4):
                    h.box((0, 0.006, (k + 0.5) * high / (8 if fine else 4) - high / 2), (wide, 0.018, 0.007), shade, 0, (-32, 0, 0))
        h.box((fx, fy, 1.165), (0.535, 0.775, 0.012), shade)
        h.pipe([(back - 0.014, fy - 0.33, DECK), (back - 0.014, fy - 0.33, 1.1), (back + 0.03, fy - 0.33, 1.2), (back + 0.03, fy - 0.33, 1.3)], 0.012, grey, 7)
        handrail(h, [(fx + 0.24, fy + 0.36, 1.22), (back + 0.02, fy + 0.36, 1.22), (back + 0.02, fy - 0.36, 1.22), (fx + 0.24, fy - 0.36, 1.22)], 0.15, white, 0.15)
    levels = [(1.18, 1.82, hull), (1.82, 2.24, gold), (2.24, 2.5, hull), (2.5, 2.66, dark)]
    plan = np.array(rounded(0.42, 0.62, 0.13, (5, 3, 1)[level]))
    size = lambda z: 1 - 0.09 * (z - 1.16) / 1.5
    for z0, z1, material in levels:
        n = len(plan)
        a, b = plan * size(z0), plan * size(z1)
        ring = np.concatenate([np.column_stack([a + (fx, fy), np.full(n, z0)]), np.column_stack([b + (fx, fy), np.full(n, z1)])])
        h.add(material, ring, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], True)
    h.add(dark, np.column_stack([plan * size(2.66) + (fx, fy), np.full(len(plan), 2.62)]), [tuple(range(len(plan)))])
    if near:
        rim_ = np.column_stack([plan * size(2.66) + (fx, fy), np.full(len(plan), 2.66)])
        h.pipe(rim_, 0.012, dark, 5, closed=True)
        for z in (1.82, 2.24):
            h.pipe(np.column_stack([plan * size(z) * 1.004 + (fx, fy), np.full(len(plan), z)]), 0.006, hull, 4, closed=True)
        for y, r, high in ((-0.2, 0.052, 0.17), (0.02, 0.052, 0.17), (-0.09, 0.026, 0.12), (0.1, 0.02, 0.1)):
            h.rod((fx + 0.02, y, 2.6), (fx - 0.01, y, 2.66 + high), r, iron, 12, caps=False)
            h.rod((fx - 0.008, y, 2.66 + high - 0.02), (fx - 0.0085, y, 2.66 + high - 0.015), r * 0.95, dark, 12)
        # Louvres in both sides, and rungs up the after end.
        for s in (-1, 1):
            for k in range(6):
                h.box((fx, fy + s * 0.31 * size(1.4), 1.27 + k * 0.045), (0.17, 0.016, 0.01), iron, 0, (s * 35, 0, 0))
        for k in range(17):
            z = 1.24 + k * 0.08
            h.rod((fx - 0.225 * size(z), fy - 0.045, z), (fx - 0.225 * size(z), fy + 0.045, z), 0.005, white, 4)
        # Mushroom vents and a rack of gas bottles beside the casing.
        for x, y in ((-5.72, 0.38),):
            with h.at((x, y, DECK - 0.02)):
                h.lathe([(0.035, 0), (0.035, 0.15), (0.066, 0.155), (0.07, 0.19), (0.04, 0.215), (0.001, 0.22)], white, 14)

    # The free-fall boat, nose down on its slide over the stern to port.
    with h.at((-6.02, 0.62, DECK + 0.4), (0, -24, 0)):
        boat(h, orange, pane, dark, white)
    slide, lean = white, math.tan(math.radians(24))
    for s in (-1, 1):
        y = 0.62 + s * 0.1
        a, b = (-5.62, y, DECK + 0.4 + 0.4 * lean - 0.135), (-6.33, y, DECK + 0.4 - 0.31 * lean - 0.135)
        h.bar(a, b, 0.022, 0.04, slide, 0.003)
        for x in (-5.66, -5.95, -6.17):
            z = DECK + 0.4 + (x + 6.02) * lean - 0.15
            h.rod((x, y, DECK - 0.03), (x, y, z), 0.014, slide, 6)
        if near:
            h.rod((-5.66, y, DECK), (-5.95, y, DECK + 0.4 + 0.07 * lean - 0.15), 0.008, slide, 5)
            # The frame that lowers it when nobody is in a hurry.
            h.bar((-5.98, 0.62 + s * 0.19, DECK - 0.02), (-6.2, 0.62 + s * 0.19, DECK + 0.62), 0.024, 0.034, slide, 0.004)
    if near:
        h.bar((-6.2, 0.42, DECK + 0.62), (-6.2, 0.82, DECK + 0.62), 0.024, 0.034, slide, 0.004)
        h.rod((-6.2, 0.62, DECK + 0.61), (-6.12, 0.62, DECK + 0.5), 0.004, iron, 4)
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


def boat(h, orange, pane, dark, white):
    """An enclosed lifeboat about its middle, its bow to -x."""
    rows, around = (13, 9, 5)[h.level], (16, 10, 6)[h.level]
    t = np.linspace(-1, 1, rows)
    spin = np.linspace(0, math.tau, around + 1)
    full = np.sqrt(np.clip(1 - np.abs(t) ** 2.6, 0, 1))
    grid = np.array([[(-0.31 * k, 0.135 * f**0.9 * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), 0.118 * f**0.8 * math.copysign(abs(math.sin(a)) ** 0.85, math.sin(a))) for a in spin] for k, f in zip(t, full)])
    h.sheet(grid, orange, None)
    if h.level == 2:
        return
    h.pipe([(-0.31 * k * 1.01, 0.137 * f**0.9, 0) for k, f in zip(t, full)], 0.007, dark, 5)
    h.pipe([(-0.31 * k * 1.01, -0.137 * f**0.9, 0) for k, f in zip(t, full)], 0.007, dark, 5)
    # The helmsman's little tower aft, ports along both sides, a hatch, a skeg and a shrouded screw.
    h.box((0.17, 0, 0.115), (0.11, 0.12, 0.07), orange, 0.02)
    h.box((0.113, 0, 0.125), (0.006, 0.09, 0.03), pane)
    for s in (-1, 1):
        h.box((0.17, s * 0.061, 0.125), (0.07, 0.004, 0.028), pane)
        for x in (-0.12, -0.03, 0.06):
            h.box((x, s * 0.123, 0.045), (0.045, 0.008, 0.026), pane, 0, (s * 22, 0, 0))
        h.pipe([(x, s * 0.126, -0.03) for x in np.linspace(-0.2, 0.22, 6)], 0.004, white, 4)
    h.box((0.23, 0, -0.1), (0.14, 0.014, 0.06), orange)
    h.rod((0.3, 0, -0.075), (0.34, 0, -0.075), 0.05, orange, 12, caps=False)


# As in BAY_X, FAR_ROW and NEAR_ROW of terminalArt.ts, the liveries picked as `drawBoxShip` picks them: how far ahead of her
# middle, whether it is the row by the quay, the tier, which of its sides are seen (to port, to starboard, ahead, aft) and
# what sets each box apart.
ABOARD = (
    (3.26, True, 0, 1, "sf", dict(ribs=16, vents=2)),
    (3.26, True, 1, 6, "psf", dict(ribs=18, new=True)),
    (3.26, False, 0, 5, "pf", dict(ribs=14)),
    (1.12, True, 0, 4, "s", dict(ribs=17)),
    (1.12, True, 1, 9, "psa", dict(ribs=16, vents=3)),
    (1.12, False, 0, 8, "p", dict(ribs=16, new=True, vents=2)),
    (-1.03, True, 0, 7, "s", dict(ribs=15)),
    (-1.03, False, 0, 1, "p", dict(ribs=18)),
    (-3.18, True, 0, 0, "s", dict(ribs=16)),
    (-3.18, True, 1, 5, "sf", dict(ribs=17)),
    (-3.18, False, 0, 4, "p", dict(ribs=14, vents=2)),
    (-3.18, False, 1, 9, "pf", dict(ribs=18)),
)
ROWS = {True: -0.45, False: 0.44}


def cargo(level):
    """The twelve boxes that stay aboard, on their cones and lashed down with crossed rods."""
    h = Heap(level)
    bar, iron = look("metal", 0xB4B7BA), look("iron", CASTING)
    tops = {}
    for k, (x, quay, tier, which, looked, more) in enumerate(ABOARD):
        y, z = ROWS[quay], HATCH + tier * BOX_HIGH
        tops[x, quay] = max(tops.get((x, quay), 0), tier)
        # Some have their doors ahead and some aft.
        ahead = k % 3 == 0
        names = dict(zip("psfa", "lrde" if ahead else "rled"))
        with h.at((x, y, z), (0, 0, 0 if ahead else 180)):
            container(h, which, 500 + k * 7, seen="".join(names[one] for one in looked), among=True, **more)
        if level < 2 and tier == 0:
            for sx in (-1, 1):
                for sy in (-1, 1):
                    h.box((x + sx * 0.95, y + sy * 0.37, HATCH + 0.002), (0.1, 0.08, 0.012), iron)
    if level < 2:
        for (x, quay), tier in tops.items():
            y, s = ROWS[quay], -1 if quay else 1
            for end in (-1, 1):
                # From the lowest box's upper corners down to eyes in the hatch, with a turnbuckle in each.
                ex = x + end * (BOX_LONG / 2 + 0.018)
                for a, b in ((-0.36, 0.3), (0.36, -0.3)):
                    foot, head = np.array((ex, y + b, HATCH + 0.01)), np.array((ex, y + a, HATCH + BOX_HIGH - 0.03))
                    h.rod(foot, head, 0.0058, bar, 5)
                    h.rod(foot + (head - foot) * 0.05, foot + (head - foot) * 0.24, 0.012, iron, 6)
                    h.box(foot, (0.03, 0.04, 0.03), iron)
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


# ---------- Who works there ----------

# Tiles to a millimetre on a head, and how far above a seat the eyes of whoever sits on it are.
MM, EYES = 0.00145 * 0.39, 0.308
_heads = {}


def head_of(face, count):
    """The skin of one of the heads that people in the street have, thinned to so many triangles, in tiles from its eyes."""
    if face not in _heads:
        block = clay.Block((-106, -92, -150), (124, 92, 120), 3.4)
        block.add(lambda q: faces.head(q, faces.FACES[face]))
        _heads[face] = block.skin()[:2]
    points, shape = _heads[face]
    mesh = bpy.data.meshes.new("head")
    mesh.from_pydata((points * MM).tolist(), [], shape.tolist())
    part = bpy.data.objects.new("head", mesh)
    bpy.context.scene.collection.objects.link(part)
    thin = part.modifiers.new("thin", "DECIMATE")
    thin.ratio = min(count / len(shape), 1)
    bpy.context.view_layer.update()
    done = part.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = np.array([v.co[:] for v in done.vertices]), [tuple(f.vertices) for f in done.polygons]
    bpy.data.objects.remove(part)
    return out


def worker(h, hands, feet, wear, face="head-bare", hat="helmet", lean=8.0, look_way=0.0):
    """Somebody sitting on the origin and looking along x: `hands` and `feet` are where their wrists and heels are, left one
    first, and `wear` the materials of `skin`, `vest`, `band`, `sleeve`, `legs`, `boots`, `hat`, `white` and `dark`."""
    fine, near = h.level == 0, h.level < 2
    around = np.linspace(0, math.tau, sides(16, 6) + 1)
    # Hips, waist, chest, shoulders and neck: how high, how wide and how deep to either side, and how far ahead.
    trunk = np.array([(-0.03, 0.066, 0.055, 0.0), (0.01, 0.074, 0.06, 0.0), (0.06, 0.07, 0.055, 0.004), (0.1, 0.071, 0.056, 0.007), (0.15, 0.079, 0.058, 0.008), (0.185, 0.083, 0.053, 0.005), (0.208, 0.066, 0.045, 0.004), (0.222, 0.034, 0.033, 0.008)])
    tip = math.tan(math.radians(lean))

    def ring(z, grow=0.0):
        y, x, ahead = (np.interp(z, trunk[:, 0], trunk[:, k]) for k in (1, 2, 3))
        blunt = lambda v: np.sign(v) * np.abs(v) ** 0.85
        return np.stack([ahead + z * tip + (x + grow) * blunt(np.cos(around)), (y + grow) * blunt(np.sin(around)), np.full_like(around, z)], -1)

    h.sheet([ring(z) for z in (trunk[:, 0] if near else trunk[(0, 4, 5, 7), 0])], wear["vest"])
    if near:
        for z in (0.045, 0.11):
            h.sheet([ring(z, 0.001), ring(z + 0.002, 0.0035), ring(z + 0.02, 0.0035), ring(z + 0.022, 0.001)], wear["band"])
        for s in (-1, 1):
            # A band over each shoulder, and the collar.
            h.pipe([(ring(z, 0.002)[:, 0].max() - 0.006, s * 0.042, z) for z in (0.125, 0.16, 0.19)] + [(0.205 * tip + 0.004, s * 0.045, 0.214)], 0.0085, wear["band"], 5)
        h.sheet([[(0.215 * tip + 0.008 + r * math.cos(a), r * math.sin(a), z) for a in around] for r, z in ((0.04, 0.208), (0.036, 0.23))], wear["sleeve"])
    top = np.array((0.222 * tip, 0, 0.222))
    h.rod(top + (0.004, 0, -0.02), top + (0.008, 0, 0.05), 0.031, wear["skin"], 10, 0.029, caps=False)

    for s, hand, foot in ((1, hands[0], feet[0]), (-1, hands[1], feet[1])):
        shoulder, hand, foot = np.array((0.19 * tip, s * 0.082, 0.182)), np.asarray(hand, float), np.asarray(foot, float)
        # The elbow hangs out and down of the middle of a bent arm.
        reach = np.linalg.norm(hand - shoulder)
        elbow = (shoulder + hand) / 2 + unit((-0.25, s * 0.7, -0.9)) * math.sqrt(max(0.115**2 - (reach / 2) ** 2, 0.0))
        steps = 4 if fine else 2
        h.pipe(curve([shoulder + (0, -s * 0.02, 0.006), shoulder, elbow, hand], steps), np.interp(np.linspace(0, 1, steps * 3 + 1), (0, 0.33, 0.66, 1), (0.024, 0.032, 0.026, 0.019)), wear["sleeve"], 9)
        way = unit(hand - elbow)
        h.pipe([hand - way * 0.008, hand + way * 0.008, hand + way * 0.024, hand + way * 0.038], (0.012, 0.0165, 0.018, 0.009), wear["skin"], 8)
        if near:
            h.pipe([hand + way * 0.006, hand + way * 0.018 + (0.004, -s * 0.014, 0.006), hand + way * 0.032 + (0.004, -s * 0.014, 0.004)], (0.007, 0.0065, 0.005), wear["skin"], 5)
        hip = np.array((0.0, s * 0.036, 0.0))
        span = np.linalg.norm(foot - hip)
        knee = (hip + foot) / 2 + unit((0.75, s * 0.12, 0.65)) * math.sqrt(max(0.17**2 - (span / 2) ** 2, 0.0))
        h.pipe(curve([hip, knee, foot + (0, 0, 0.02)], steps + 1), np.interp(np.linspace(0, 1, steps * 2 + 3), (0, 0.5, 1), (0.044, 0.035, 0.026)), wear["legs"], 9)
        h.pipe([foot + (-0.016, 0, 0.03), foot + (-0.012, 0, 0.012), foot + (0.02, 0, 0.011), foot + (0.055, 0, 0.008), foot + (0.072, 0, 0.005)], (0.024, 0.026, 0.024, 0.021, 0.008), wear["boots"], 8)

    with h.at((EYES * tip + 0.004, 0, EYES), (0, lean * 0.3, look_way)):
        points, shape = head_of(face, (1500, 420, 90)[h.level])
        h.add(wear["skin"], points, shape, True)
        if near:
            for s in (-1, 1):
                for radius, wide, material in ((12.7, 12.2, wear["white"]), (13.2, 5.9, wear["dark"])):
                    ball = [[(69.5 + math.sqrt(radius**2 - r * r), s * 32.5 + r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, math.tau, 9)] for r in (0.01, wide * 0.6, wide)]
                    h.sheet(np.array(ball) * MM, material, (1, 0, 0))
                h.pipe(np.array([(90, s * 15, 17), (91, s * 30, 21), (78, s * 48, 16)]) * MM, (0.0016, 0.0022, 0.0012), wear["dark"], 4)
        if hat == "helmet":
            spin = np.linspace(0, math.tau, sides(22, 8) + 1)
            shell = lambda t, grow=1.0: np.stack([-0.002 + 0.066 * grow * math.cos(t) * np.cos(spin), 0.054 * grow * math.cos(t) * np.sin(spin), np.full_like(spin, 0.022 + 0.056 * math.sin(t))], -1)
            h.sheet([shell(t) for t in np.linspace(0, math.pi / 2, sides(7, 3) + 1)], wear["hat"])
            peak = np.stack([-0.002 + (0.071 + 0.026 * np.clip(np.cos(spin), 0, 1) ** 1.5) * np.cos(spin), 0.06 * np.sin(spin), 0.019 - 0.008 * np.clip(np.cos(spin), 0, 1)], -1)
            h.sheet([peak, shell(0.06)], wear["hat"])
            if fine:
                for y in (-0.014, 0, 0.014):
                    h.pipe([(-0.002 + 0.067 * math.cos(a), y, 0.022 + 0.0575 * math.sin(a)) for a in np.linspace(0.35, math.pi - 0.35, 9)], 0.0035, wear["hat"], 5)
        elif near:
            spin = np.linspace(0, math.tau, sides(20, 8) + 1)
            low, high = (np.stack([-0.004 + a * np.cos(spin), b * np.sin(spin), z + 0.1 * np.cos(spin) * tilt], -1) for a, b, z, tilt in ((0.06, 0.05, 0.024, 0.0), (0.068, 0.062, 0.06, 0.08)))
            h.sheet([low, high, high * (0.2, 0.2, 1) + (0, 0, 0.012)], wear["hat"], None, "rows")
            h.sheet([[(0.052 * math.cos(a), 0.046 * math.sin(a), 0.026), (0.088 * math.cos(a), 0.05 * math.sin(a), 0.012)] for a in np.linspace(-1.1, 1.1, 9)], wear["dark"], (0, 0, 1))
        else:
            h.rod((-0.004, 0, 0.022), (-0.004, 0, 0.07), 0.056, wear["hat"], 8)


# ---------- The crane ----------

# As in CRANE_RAILS, CRANE_LEGS and CRANE_FRAME of the drawings: x along the rails from the crane's middle, y to landward of
# the middle between them, z over the quay.
LAND, SEA, STAND = 1.635, -1.635, 1.3
PORTAL, BOOM, MAST, INLAND, TIP = 2.42, 4.6, 6.7, 4.285, -5.215
CRANE_RED, CRANE_TIP = 0xC7503C, 0xF3ECDD
# The boom's two girders: how far either side, how wide, and where they begin and end up and down.
GIRDER, GIRDER_WIDE, GIRDER_LOW, GIRDER_HIGH = 0.36, 0.14, 4.62, 4.92
# The columns of wheels, a bone for each, their radius, and the festoon's fixed end, reach, height and loops: all as in
# terminalWorks.ts.
WHEELS = tuple(s * STAND + d for s in (-1, 1) for d in (-0.27, -0.1, 0.1, 0.27))
WHEEL, TRACK = 0.08, {"from": 4.1, "reach": 7.855, "high": 4.64, "loops": 11, "deep": 0.27}


@contextmanager
def along(h, a, b, up=(0, 0, 1)):
    """Builds in a frame that runs from a to b along x, with `up` along z; tells how long it is."""
    turn = np.eye(4)
    turn[:3, :3], turn[:3, 3] = frame(a, b, up), a
    before, h.move = h.move, h.move @ turn
    yield float(np.linalg.norm(np.subtract(b, a)))
    h.move = before


def girder(h, a, b, wide, high, material, up=(0, 0, 1), pitch=0.3, thin=0.014):
    """A built-up box girder: two flanges, the webs set in between them, and the stiffeners welded across the webs."""
    with along(h, a, b, up) as long:
        if h.level == 2:
            h.box((long / 2, 0, 0), (long, wide, high), material)
            return
        for s in (-1, 1):
            h.box((long / 2, 0, s * (high - thin) / 2), (long, wide, thin), material, 0.003)
        h.box((long / 2, 0, 0), (long, wide - 0.034, high - thin), material)
        count = max(int(round(long / pitch)), 1)
        for k in range(count + 1 if h.level == 0 else 0):
            x = min(max(k * long / count, 0.006), long - 0.006)
            h.box((x, 0, 0), (0.009, wide - 0.006, high - thin * 2), material)


def flange(h, at, way, up, wide, high, material, iron, each=3):
    """Where two lengths of a member are bolted together: a pair of plates, with their bolts."""
    way, up = unit(way), unit(up)
    side = np.cross(up, way)
    at = np.asarray(at, float)
    for s in (-1, 1):
        a = at + way * s * 0.0085
        h.bar(a - way * 0.007, a + way * 0.007, wide + 0.07, high + 0.07, material, 0.003, up)
        spots = []
        for t in np.linspace(-1, 1, each):
            for e in (-1, 1):
                spots.append(a + way * s * 0.007 + side * t * (wide / 2 + 0.018) + up * e * (high / 2 + 0.018))
                if abs(t) < 0.99:
                    spots.append(a + way * s * 0.007 + side * e * (wide / 2 + 0.018) + up * t * (high / 2 + 0.018))
        h.bolts(spots, way * s, 0.0085, iron, 0.008)


def gusset(h, corner, one, two, size, material, thick=0.012):
    """A plate welded into the corner between two members."""
    if h.level > 1:
        return
    h.plate([(0, 0), (size, 0), (size * 0.25, size * 0.25), (0, size)], thick, material, corner, unit(one), unit(two))


def striped(h, at, size, base, stripe, faces, count=5):
    """A box painted with slanting stripes on the sides that `faces` names, each by its outside and what runs along it."""
    h.box(at, size, base, 0.004)
    if h.level > 1:
        return
    for out, run in faces:
        out, run = np.asarray(out, float), np.asarray(run, float)
        rise = np.cross(out, run)
        rise = rise if rise[2] >= 0 else -rise
        long, high, deep = abs(run @ size), abs(rise @ size), abs(out @ size)
        step = long / count
        for k in range(-1, count):
            a, lean = -long / 2 + k * step, high * 0.7
            corner = [(a, 0), (a + step / 2, 0), (a + step / 2 + lean, 1), (a + lean, 1)]
            shape = []
            for (u0, v0), (u1, v1) in zip(corner, corner[1:] + corner[:1]):
                for t in np.linspace(0, 1, 12, endpoint=False):
                    u, v = u0 + (u1 - u0) * t, v0 + (v1 - v0) * t
                    shape.append((min(max(u, -long / 2 + 0.002), long / 2 - 0.002), v))
            tidy = [p for i, p in enumerate(shape) if np.hypot(*np.subtract(p, shape[i - 1])) > 1e-4]
            tidy = [p for i, p in enumerate(tidy) if abs(np.cross(np.append(np.subtract(p, tidy[i - 1]), 0), np.append(np.subtract(tidy[(i + 1) % len(tidy)], p), 0))[2]) > 1e-7]
            if len(tidy) < 3:
                continue
            flat = [np.asarray(at, float) + run * u + rise * ((v - 0.5) * high * 0.98) + out * (deep / 2 + 0.0016) for u, v in tidy]
            face = tuple(range(len(flat)))
            way = np.cross(flat[1] - flat[0], flat[2] - flat[1]) @ out
            h.add(stripe, flat, [face if way > 0 else face[::-1]])


def ladder(h, foot, head, way, material, wide=0.12, cage=None, pitch=0.062):
    """A ladder from foot to head whose climber looks `way`; `cage` is how high up hoops begin."""
    foot, head, way = np.asarray(foot, float), np.asarray(head, float), unit(way)
    side = unit(np.cross(way, (0, 0, 1)))
    for s in (-1, 1):
        h.bar(foot + side * s * wide / 2, head + side * s * wide / 2, 0.008, 0.018, material, 0, way)
    long = np.linalg.norm(head - foot)
    if h.level > 1:
        return
    for t in np.arange(pitch / 2, long, pitch * (1 + 2 * h.level)) / long:
        p = foot + (head - foot) * t
        h.rod(p - side * wide / 2, p + side * wide / 2, 0.0045, material, 5, caps=False)
    if cage is None:
        return
    spin = np.linspace(0, math.pi, 9 if h.level == 0 else 5)
    hoop = lambda p: [p + side * wide * 0.72 * math.cos(a) - way * (0.004 + wide * 1.25 * math.sin(a)) for a in spin]
    levels = np.arange(cage, head[2] - foot[2] + 0.01, 0.2 * (1 + h.level)) / (head[2] - foot[2])
    for t in levels:
        ring = hoop(foot + (head - foot) * t)
        for a, b in zip(ring, ring[1:]):
            h.bar(a, b, 0.004, 0.02, material)
    for k in (0, 2, 4, 6, 8) if h.level == 0 else ():
        h.bar(hoop(foot + (head - foot) * levels[0])[k], hoop(foot + (head - foot) * levels[-1])[k], 0.014, 0.004, material, 0, way)


def grating(h, x0, x1, y0, y1, z, material, dark):
    """A walkway of open bars between two edges."""
    if h.level > 0:
        h.box(((x0 + x1) / 2, (y0 + y1) / 2, z), (x1 - x0, y1 - y0, 0.014), material)
        return
    for x in (x0, x1):
        h.box((x, (y0 + y1) / 2, z), (0.008, y1 - y0, 0.028), material)
    for y in (y0, y1):
        h.box(((x0 + x1) / 2, y, z), (x1 - x0, 0.008, 0.028), material)
    # The short bars are what shows from the ground; the long ones carry them.
    short_x = x1 - x0 < y1 - y0
    span, wide = (y1 - y0, x1 - x0) if short_x else (x1 - x0, y1 - y0)
    for k in range(1, int(span / 0.045)):
        t = k * span / int(span / 0.045)
        a, b = ((x0, y0 + t, z), (x1, y0 + t, z)) if short_x else ((x0 + t, y0, z), (x0 + t, y1, z))
        h.bar(a, b, 0.005, 0.018, dark)
    for k in range(1, 4):
        t = k * wide / 4
        a, b = ((x0 + t, y0, z), (x0 + t, y1, z)) if short_x else ((x0, y0 + t, z), (x1, y0 + t, z))
        h.bar(a, b, 0.005, 0.014, dark)


def flood(h, at, turn, case, lens, size=0.07):
    """A floodlight: a finned case with its glass, looking along -z before it is turned."""
    with h.at(at, turn):
        h.box((0, 0, 0.02), (size * 1.5, size * 1.1, 0.045), case, 0.008)
        if h.level == 0:
            for k in range(5):
                h.box(((k - 2) * size * 0.27, 0, 0.055), (0.006, size * 0.9, 0.028), case)
            h.pipe([(-size * 0.8, 0, 0.02), (-size * 0.8, 0, 0.09), (size * 0.8, 0, 0.09), (size * 0.8, 0, 0.02)], 0.006, case, 4)
        h.box((0, 0, -0.004), (size * 1.34, size * 0.94, 0.006), lens)


def beacon(h, at, material, dark, size=0.03):
    with h.at(at):
        h.lathe([(size * 1.15, 0), (size * 1.15, size * 0.5), (size * 0.95, size * 0.55)], dark, 10)
        h.lathe([(size * 0.95, size * 0.5), (size * 0.95, size * 1.5), (size * 0.6, size * 2.1), (0.001, size * 2.25)], material, 10)


def crane(level):
    """The ship-to-shore crane all but its trolley: bogies, portal, boom with its stays, machine house and ladders."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    red, deep, tip = look("rusty", CRANE_RED), look("rusty", kit.blend(CRANE_RED, 0x5A2018, 0.3)), look("rusty", CRANE_TIP)
    yellow, black, iron = look("rusty", YELLOW), look("rusty", INK), look("iron", 0x3B3D45)
    steel, grey, white, dark = look("rusty", 0xD9D3C4), look("rusty", 0x8C959B), look("rusty", WHITE), look("matt", 0x1C1D21)
    lamp, alarm, amber, cable = look("night", 0xFFF0C0), look("night", 0xE23B2E), look("night", 0xF0A03A), look("rubber", 0x2B2A2F)

    for sy, y in ((1, LAND), (-1, SEA)):
        for sx in (-1, 1):
            x = sx * STAND
            # Two trucks of two wheels under a beam that shares the load between them.
            striped(h, (x, y, 0.255), (0.56, 0.15, 0.11), yellow, black, (((0, 1, 0), (1, 0, 0)), ((0, -1, 0), (1, 0, 0))), 6)
            for d in (-0.185, 0.185):
                truck = [(-0.155, 0.045), (0.155, 0.045), (0.155, 0.115), (0.06, 0.195), (-0.06, 0.195), (-0.155, 0.115)]
                for s in (-1, 1):
                    h.plate(truck, 0.014, yellow, (x + d, y + s * 0.056, 0), (1, 0, 0), (0, 0, 1))
                    if near:
                        for w in (-0.085, 0.085):
                            h.rod((x + d + w, y + s * 0.06, WHEEL), (x + d + w, y + s * 0.078, WHEEL), 0.03, iron, 10)
                        h.rod((x + d, y + s * 0.06, 0.175), (x + d, y + s * 0.086, 0.175), 0.022, iron, 8)
                h.box((x + d, y, 0.18), (0.13, 0.1, 0.03), yellow)
                if near:
                    # A motor with its gearbox drives the inner wheel of each.
                    w = x + d - math.copysign(0.085, d)
                    h.box((w, y + sy * 0.105, 0.1), (0.075, 0.05, 0.12), grey, 0.01)
                    h.rod((w, y + sy * 0.12, 0.2), (w, y + sy * 0.12, 0.33), 0.034, grey, 12)
                    for k in range(5 if fine else 0):
                        h.rod((w, y + sy * 0.12, 0.215 + k * 0.024), (w, y + sy * 0.12, 0.222 + k * 0.024), 0.039, grey, 12)
            for e in (-1, 1):
                h.box((x + e * 0.348, y, 0.09), (0.016, 0.11, 0.07), yellow)
                h.rod((x + e * 0.35, y, 0.095), (x + e * 0.395, y, 0.095), 0.03, cable, 10)
                h.plate([(-0.03, 0), (0.03, 0), (0.03, 0.05), (-0.03, 0.05)], 0.008, black, (x + e * 0.352, y, 0.008), (0, 1, 0), (0, 0, 1))
            if near:
                beacon(h, (x + sx * 0.24, y, 0.31), amber, dark, 0.024)
            # The leg on its pin, in two lengths, then the lighter one above the portal.
            for s in (-1, 1):
                h.plate([(-0.09, 0.3), (0.09, 0.3), (0.06, 0.4), (-0.06, 0.4)], 0.018, red, (x, y + s * 0.066, 0), (1, 0, 0), (0, 0, 1))
            for z0, z1, wide in ((0.38, 1.36, 0.2), (1.4, PORTAL - 0.12, 0.2), (PORTAL + 0.12, 3.6, 0.17), (3.64, 5.02, 0.17)):
                girder(h, (x, y, z0), (x, y, z1), wide, wide, red, (0, 1, 0), 0.245)
            if near:
                for z, wide in ((1.38, 0.2), (3.62, 0.17)):
                    flange(h, (x, y, z), (0, 0, 1), (0, 1, 0), wide, wide, red, iron)
            h.box((x, y, PORTAL), (0.23, 0.23, 0.25), red, 0.008)
            if near:
                for s in (-1, 1):
                    h.bolts([(x + a, y + s * 0.115, PORTAL + c) for a in (-0.085, 0.085) for c in (-0.09, 0, 0.09)], (0, s, 0), 0.009, iron, 0.008)
                    h.bolts([(x + s * 0.115, y + a, PORTAL + c) for a in (-0.085, 0.085) for c in (-0.09, 0, 0.09)], (s, 0, 0), 0.009, iron, 0.008)
        # The sill between the legs, the portal beam, and the high beam the boom hangs from.
        girder(h, (-STAND + 0.08, y, 0.47), (STAND - 0.08, y, 0.47), 0.13, 0.17, red, pitch=0.28)
        girder(h, (-STAND + 0.115, y, PORTAL), (STAND - 0.115, y, PORTAL), 0.14, 0.19, red, pitch=0.28)
        girder(h, (-STAND - 0.09, y, 5.01), (STAND + 0.09, y, 5.01), 0.16, 0.18, red, pitch=0.28)
        for sx in (-1, 1):
            x = sx * STAND
            for z, wide in ((0.555, 0.2), (PORTAL - 0.095, 0.2), (4.92, 0.17)):
                gusset(h, (x - sx * wide / 2, y, z), (-sx, 0, 0), (0, 0, 1 if z < 1 else -1), 0.17, red)
            for s in (-1, 1):
                h.box((sx * GIRDER, y + s * 0.05, GIRDER_HIGH + 0.005), (0.2, 0.05, 0.03), iron, 0.004)
    for sx in (-1, 1):
        x, color = sx * STAND, red
        girder(h, (x, SEA + 0.115, PORTAL), (x, LAND - 0.115, PORTAL), 0.14, 0.19, color, pitch=0.3)
        girder(h, (x, SEA + 0.085, 5.01), (x, LAND - 0.085, 5.01), 0.14, 0.16, color, pitch=0.3)
        # The brace from the landward portal up to the boom over the water, and a lighter one against it.
        for (ya, za), (yb, zb), r in (((LAND - 0.14, PORTAL + 0.13), (SEA + 0.12, 4.88), 0.042), ((SEA + 0.13, PORTAL + 0.13), (0.06, 3.62), 0.028)):
            a, b = np.array((x, ya, za)), np.array((x, yb, zb))
            h.rod(a, b, r, color, 12)
            if near:
                for p, q in ((a, b), (b, a)):
                    way = unit(q - p)
                    h.bar(p - way * 0.02, p + way * 0.16, 0.014, r * 3.4, deep, 0.002, (0, 0, 1))
                    h.bolts([p + way * t + np.array((s * 0.007, 0, 0)) for t in (0.04, 0.08, 0.12) for s in (-1, 1)], (sx, 0, 0), 0.008, iron, 0.008)
        for y, s in ((SEA, 1), (LAND, -1)):
            for z, up in ((PORTAL - 0.095, -1), (4.93, -1)):
                gusset(h, (x, y + s * 0.09, z), (0, s, 0), (0, 0, up), 0.17, red)

    # The boom: two girders, braced across the top, its outer end white so that ships see it.
    for sx in (-1, 1):
        x, z = sx * GIRDER, (GIRDER_LOW + GIRDER_HIGH) / 2
        girder(h, (x, INLAND, z), (x, TIP + 1.1, z), GIRDER_WIDE, GIRDER_HIGH - GIRDER_LOW, red, pitch=0.31)
        girder(h, (x, TIP + 1.1, z), (x, TIP, z), GIRDER_WIDE, GIRDER_HIGH - GIRDER_LOW, tip, pitch=0.31)
        # The ledge the trolley's rail lies on.
        h.box((sx * (GIRDER - GIRDER_WIDE / 2 - 0.02), (INLAND + TIP) / 2, 4.652), (0.05, INLAND - TIP - 0.1, 0.012), deep)
        h.box((sx * (GIRDER - GIRDER_WIDE / 2 - 0.022), (INLAND + TIP) / 2, 4.665), (0.014, INLAND - TIP - 0.1, 0.014), iron)
        if near:
            for y in (2.05, -0.9, TIP + 1.1, -2.6):
                h.box((x, y, z), (GIRDER_WIDE + 0.03, 0.2, 0.16), deep if y > TIP + 1.2 else tip, 0.004)
                h.bolts([(x + sx * (GIRDER_WIDE / 2 + 0.015), y + a, z + c) for a in (-0.075, -0.04, 0.04, 0.075) for c in (-0.055, 0, 0.055)], (sx, 0, 0), 0.0075, iron, 0.007)
    rungs = np.arange(INLAND - 0.3, TIP + 0.1, -0.62)
    for k, y in enumerate(rungs):
        if near or k % 2 == 0:
            color = tip if y < TIP + 1.1 else deep
            h.box((0, y, GIRDER_HIGH + 0.018), (GIRDER * 2 + 0.1, 0.045, 0.036), color, 0.003)
        if near and k + 1 < len(rungs):
            s = 1 if k % 2 else -1
            h.bar((-s * GIRDER, y, GIRDER_HIGH + 0.014), (s * GIRDER, rungs[k + 1], GIRDER_HIGH + 0.014), 0.026, 0.02, color)
    for y, color in ((INLAND - 0.02, red), (TIP + 0.02, tip)):
        h.box((0, y, 4.77), (GIRDER * 2 + 0.16, 0.07, 0.3), color, 0.006)
        for sx in (-1, 1):
            h.rod((sx * 0.2, y + math.copysign(0.03, y), 4.74), (sx * 0.2, y + math.copysign(0.1, y), 4.74), 0.04, cable, 10)
    if near:
        # Sheaves at the tip, and the hoist ropes that run out to them from the house.
        for x in (-0.17, -0.09, 0.09, 0.17):
            h.rod((x - 0.012, TIP + 0.16, 5.06), (x + 0.012, TIP + 0.16, 5.06), 0.075, iron, 16)
            h.rod((x, 2.2, 5.17), (x, TIP + 0.16, 5.134), 0.0055, cable, 5, caps=False)
        for x in (-0.22, 0.22):
            h.plate([(-0.09, 0), (0.09, 0), (0.03, 0.17), (-0.03, 0.17)], 0.014, tip, (x, TIP + 0.16, 4.93), (0, 1, 0), (0, 0, 1))
        h.rod((-0.23, TIP + 0.16, 5.06), (0.23, TIP + 0.16, 5.06), 0.014, iron, 8)

    # The walkway along the boom with its rail, and on the other side the track of the festoon that feeds the trolley.
    walk = (GIRDER + GIRDER_WIDE / 2 + 0.01, GIRDER + GIRDER_WIDE / 2 + 0.18)
    for a, b in ((TIP + 0.1, -2.6), (-2.58, -0.1), (-0.08, 2.05)):
        grating(h, *walk, a, b, 4.84, grey, dark)
    handrail(h, [(walk[1] - 0.004, 2.05, 4.85), (walk[1] - 0.004, TIP + 0.1, 4.85), (walk[0], TIP + 0.1, 4.85)], 0.22, yellow, 0.31, 2, 0.007)
    for y in np.arange(TIP + 0.3, 2.0, 0.62) if near else ():
        h.bar((walk[0] - 0.01, y, 4.7), (walk[1] - 0.01, y, 4.83), 0.012, 0.016, red)
    x = -(GIRDER + GIRDER_WIDE / 2 + 0.07)
    h.box((x, (TRACK["from"] + TIP) / 2 + 0.2, TRACK["high"] + 0.03), (0.03, TRACK["from"] - TIP - 0.4, 0.03), grey)
    for y in np.arange(TIP + 0.6, 4.1, 0.8) if near else ():
        h.box((x + 0.035, y, TRACK["high"] + 0.05), (0.1, 0.03, 0.02), grey)
    if near:
        with h.on("festoon"):
            step = TRACK["reach"] / TRACK["loops"]
            for k in range(TRACK["loops"]):
                y = TRACK["from"] - k * step
                t = np.linspace(0, 1, 9 if fine else 5)
                for dx in (-0.012, 0.012):
                    h.pipe(np.stack([np.full_like(t, x + dx), y - step * t, TRACK["high"] - 0.03 - TRACK["deep"] * 4 * t * (1 - t) * (1 + dx * 4)], -1), 0.0085, cable, 5, caps=False)
                h.box((x, y - step, TRACK["high"] - 0.012), (0.045, 0.05, 0.05), iron)

    # The machine house on the landward end, on its own frame.
    y0, y1, z0, z1 = 2.135, 3.435, 4.95, 5.58
    middle = (y0 + y1) / 2
    h.box((0, middle, 4.945), (1.16, y1 - y0 + 0.06, 0.05), red, 0.006)
    ribs = 22 if fine else 12
    for (cx, cy), out, run, long, n in (((0.55, middle), (1, 0, 0), (0, 1, 0), y1 - y0, ribs), ((-0.55, middle), (-1, 0, 0), (0, 1, 0), y1 - y0, ribs), ((0, y0), (0, -1, 0), (1, 0, 0), 1.1, ribs - 4), ((0, y1), (0, 1, 0), (1, 0, 0), 1.1, ribs - 4)):
        out, run = np.array(out, float), np.array(run, float)
        bends = folds(-long / 2, long / 2, n) if near else np.array([(-long / 2, 0), (long / 2, 0)])
        wall = lambda z, some=bends, cx=cx, cy=cy, out=out, run=run: [np.array((cx, cy, z)) + run * u - out * (0.004 + 0.012 * d) for u, d in some]
        h.sheet([wall(z0 + 0.09), wall(z1)], white, out, "columns")
        h.sheet([wall(z0), wall(z0 + 0.09)], red, out, "columns")
    for sx in (-1, 1):
        for y in (y0, y1):
            h.box((sx * 0.55, y, (z0 + z1) / 2), (0.028, 0.028, z1 - z0), white)
    h.box((0, middle, z1 + 0.012), (1.18, y1 - y0 + 0.1, 0.03), grey, 0.006)
    h.box((0, middle, z1 + 0.036), (0.86, y1 - y0 - 0.2, 0.03), grey, 0.008)
    # Its door and number to seaward, louvres at the sides, fans on the roof, and the beam that lifts parts up to it.
    h.box((0.242, y0 - 0.008, z0 + 0.3), (0.21, 0.018, 0.42), look("rusty", 0x39434B), 0.004)
    h.paint(moved(letters("1", 0.33, 0.035, fine=4 - level), -0.198, z0 + 0.2), lambda a, b: np.stack([a, np.full_like(a, y0 - 0.0065), b], -1), red, (0, -1, 0))
    if near:
        h.box((0.31, y0 - 0.02, z0 + 0.29), (0.02, 0.014, 0.05), steel)
        h.box((0.242, y0 - 0.05, z0 + 0.54), (0.26, 0.1, 0.012), white)
        for sx in (-1, 1):
            for y in (middle + 0.33, middle - 0.33):
                h.box((sx * 0.556, y, z0 + 0.33), (0.018, 0.4, 0.32), grey, 0.004)
                for k in range(7 if fine else 4):
                    h.box((sx * 0.567, y, z0 + 0.2 + k * (0.043 if fine else 0.08)), (0.02, 0.36, 0.008), white, 0, (0, sx * 38, 0))
        for y in (middle - 0.35, middle + 0.35):
            with h.at((-0.2, y, z1 + 0.05)):
                h.lathe([(0.09, 0), (0.09, 0.06), (0.13, 0.065), (0.13, 0.09), (0.08, 0.12), (0.001, 0.125)], grey, 16)
        h.box((0, y1 + 0.1, z1 - 0.06), (0.05, 0.36, 0.07), yellow, 0.004)
        h.rod((0, y1 + 0.22, z1 - 0.1), (0, y1 + 0.22, z1 - 0.34), 0.004, cable, 4)
        h.box((0, y1 + 0.22, z1 - 0.38), (0.05, 0.05, 0.08), yellow, 0.01)
        for sx in (-1, 1):
            grating(h, *sorted((sx * 0.58, sx * 0.76)), y0 - 0.1, y1, 4.96, grey, dark)
            handrail(h, [(sx * 0.755, y0 - 0.1, 4.97), (sx * 0.755, y1, 4.97), (sx * 0.58, y1, 4.97)], 0.24, yellow, 0.3, 2, 0.007)
        grating(h, -0.58, 0.58, y0 - 0.32, y0 - 0.1, 4.96, grey, dark)
        handrail(h, [(-0.755, y0 - 0.1, 4.97), (-0.58, y0 - 0.315, 4.97), (0.4, y0 - 0.315, 4.97)], 0.24, yellow, 0.3, 2, 0.007)

    # The mast over the seaward legs, and the stays that hold the boom up from it.
    top = SEA + 0.16
    peak = lambda s: np.array((s * 0.5, top, MAST))
    for s in (-1, 1):
        a, b = np.array((s * 0.85, SEA, 5.09)), np.array((s * 0.85, LAND, 5.09))
        girder(h, a, peak(s), 0.095, 0.095, red, (0, 1, 0), 0.3)
        h.rod(b, peak(s), 0.036, red, 12)
        for foot in (a, b):
            h.box(foot + (0, 0, 0.012), (0.17, 0.17, 0.02), deep)
            h.bolts([foot + (dx, dy, 0.022) for dx in (-0.065, 0.065) for dy in (-0.065, 0.065)], (0, 0, 1), 0.01, iron)
        # Flat bars pinned end to end, two abreast.
        for (x, y), start in (((s * GIRDER, TIP + 0.5), 0.36), ((s * GIRDER, TIP + 2.0), 0.36), ((s * 0.64, INLAND - 0.3), 0.5)):
            a, b = np.array((s * start, top, MAST - 0.02)), np.array((x, y, 4.98))
            way, cut = unit(b - a), np.linalg.norm(b - a)
            for dx in (-0.016, 0.016) if fine else (0,):
                h.bar(a + (dx, 0, 0), b + (dx, 0, 0), 0.007 if fine else 0.024, 0.026, iron)
            if near:
                for t in (0.0, 0.34, 0.67, 1.0):
                    p = a + way * cut * t
                    h.rod(p - (0.03, 0, 0), p + (0.03, 0, 0), 0.022, iron, 8)
                    h.bar(p - way * 0.05, p + way * 0.05, 0.05, 0.042, iron, 0.006)
            h.plate([(-0.07, 0), (0.07, 0), (0.025, 0.09), (-0.025, 0.09)], 0.02, tip if y < TIP + 1.1 else deep, (x, y, 4.92), (0, 1, 0), (0, 0, 1))
    h.box((0, INLAND - 0.3, 4.94), (1.4, 0.1, 0.05), red, 0.005)
    girder(h, peak(-1) - (0.05, 0, 0), peak(1) + (0.05, 0, 0), 0.11, 0.12, red, pitch=0.25)
    half = lambda s, t: np.array((s * 0.85, SEA, 5.09)) * (1 - t) + peak(s) * t
    for t in (0.36, 0.7):
        h.rod(half(-1, t), half(1, t), 0.024, red, 8)
    if near:
        for s in (-1, 1):
            h.rod(half(s, 0.0), half(-s, 0.36), 0.015, red, 6)
            h.rod(half(s, 0.36), half(-s, 0.7), 0.015, red, 6)
        ladder(h, half(1, 0.02) + (0.08, 0, 0), half(1, 0.97) + (0.08, 0, 0), (-1, 0, 0), steel, 0.1)
        for x in (-0.14, 0.14):
            h.rod((x - 0.014, top, MAST + 0.09), (x + 0.014, top, MAST + 0.09), 0.08, iron, 16)
        # An air terminal, and cups that tell how hard it blows.
        h.rod((-0.42, top, MAST + 0.05), (-0.42, top, MAST + 0.42), 0.005, steel, 5, 0.002)
        h.rod((0.3, top, MAST + 0.05), (0.3, top, MAST + 0.2), 0.006, steel, 5)
        for a in (0.2, 2.3, 4.4):
            h.rod((0.3, top, MAST + 0.2), (0.3 + 0.045 * math.cos(a), top + 0.045 * math.sin(a), MAST + 0.2), 0.003, steel, 4)
            h.box((0.3 + 0.05 * math.cos(a), top + 0.05 * math.sin(a), MAST + 0.2), (0.02, 0.02, 0.02), dark, 0.006)
    beacon(h, (0.46, top, MAST + 0.06), alarm, dark, 0.036)
    beacon(h, (-0.3, TIP + 0.04, 4.92), alarm, dark, 0.03)
    beacon(h, (0.34, TIP + 0.04, 4.92), alarm, dark, 0.03)

    # Up the seaward leg by a caged ladder to the portal, and on up to the boom.
    if near:
        x = STAND + 0.1
        for z in (1.0, 2.0, 3.1, 4.1):
            for y in (SEA - 0.05, SEA + 0.05):
                h.box((x + 0.03, y, z), (0.07, 0.012, 0.02), steel)
        ladder(h, (x + 0.065, SEA, 0.42), (x + 0.065, SEA, PORTAL + 0.33), (-1, 0, 0), steel, cage=0.75)
        grating(h, x - 0.02, x + 0.26, SEA + 0.07, SEA + 0.46, PORTAL + 0.11, grey, dark)
        handrail(h, [(x - 0.02, SEA + 0.46, PORTAL + 0.12), (x + 0.26, SEA + 0.46, PORTAL + 0.12), (x + 0.26, SEA + 0.09, PORTAL + 0.12)], 0.24, yellow, 0.2, 2, 0.007)
        ladder(h, (x + 0.05, SEA + 0.24, PORTAL + 0.12), (x + 0.05, SEA + 0.24, 5.1), (-1, 0, 0), steel, cage=0.55)
        for y in (SEA + 0.19, SEA + 0.29):
            for z in (3.2, 4.2, 4.95):
                h.bar((x + 0.05, y, z), (x - 0.06, SEA + 0.09, z), 0.01, 0.018, steel)
        # A grating across the high beam, to the walkway on the boom.
        grating(h, 0.62, STAND + 0.16, SEA + 0.1, SEA + 0.3, 5.1, grey, dark)
        handrail(h, [(0.64, SEA + 0.3, 5.11), (STAND + 0.02, SEA + 0.3, 5.11)], 0.22, yellow, 0.22, 2, 0.007)
        # The drum its power cable winds on, and the switch cabinet, by the landward legs.
        cx, cy, cz = -STAND + 0.02, LAND + 0.17, 0.86
        with h.at((cx, cy, cz), (90, 0, 0)):
            for z in (-0.045, 0.045):
                h.pipe([(0.27 * math.cos(a), 0.27 * math.sin(a), z) for a in np.linspace(0, math.tau, 25 if fine else 13)[:-1]], 0.011, yellow, 5, closed=True)
                for k in range(8):
                    a = k * math.tau / 8
                    h.bar((0.05 * math.cos(a), 0.05 * math.sin(a), z), (0.27 * math.cos(a), 0.27 * math.sin(a), z), 0.012, 0.012, yellow)
            h.lathe([(0.03, -0.075), (0.07, -0.07), (0.07, 0.07), (0.03, 0.075)], grey, 14)
            h.lathe([(0.1, -0.034), (0.2, -0.034), (0.206, -0.02), (0.2, -0.006), (0.206, 0.008), (0.2, 0.02), (0.2, 0.034), (0.1, 0.034)], cable, 22, 180)
        h.bar((cx, LAND + 0.09, cz), (cx, cy - 0.06, cz), 0.09, 0.09, grey, 0.006)
        h.pipe(curve([(cx + 0.205, cy, cz), (cx + 0.21, cy, 0.5), (cx + 0.2, cy, 0.2), (cx + 0.2, cy, 0.01)], 4), 0.012, cable, 6)
        h.box((0.55, LAND + 0.02, 0.76), (0.42, 0.16, 0.4), grey, 0.01)
        for x in (0.45, 0.65):
            h.box((x, LAND + 0.104, 0.76), (0.19, 0.012, 0.36), grey, 0.004)
            h.box((x + 0.07, LAND + 0.113, 0.76), (0.012, 0.012, 0.05), dark)
        h.plate([(-0.03, 0), (0.03, 0), (0, 0.052)], 0, yellow, (0.45, LAND + 0.1115, 0.84), (-1, 0, 0), (0, 0, 1))
        for a, b in (((0.76, LAND + 0.04, 0.8), (STAND - 0.1, LAND + 0.04, 0.8)),):
            h.rod(a, b, 0.012, grey, 6)
    # Floodlights under the boom, where the drawing has them, and a row over the quay.
    for y in (INLAND - 0.4, 0.185, TIP + 0.2):
        for s in (-1, 1):
            flood(h, (s * GIRDER, y, GIRDER_LOW - 0.055), (0, 0, 0), dark, lamp)
    for s in (-1, 1):
        flood(h, (s * 0.8, SEA - 0.14, PORTAL + 0.02), (-28, 0, 0), dark, lamp, 0.09)
        flood(h, (s * 0.8, LAND + 0.14, PORTAL + 0.02), (28, 0, 0), dark, lamp, 0.09)

    # The wheels: each column of them turns about one line, whichever rail they run on.
    for k, x in enumerate(WHEELS):
        with h.on(f"wheel{k}"):
            for y in (LAND, SEA):
                with h.at((x, y, WHEEL), (90, 0, 0)):
                    if not near:
                        h.rod((0, 0, -0.03), (0, 0, 0.03), 0.09, iron, 20)
                        continue
                    h.lathe([(0.0, -0.032), (0.034, -0.03), (0.036, -0.02), (0.066, -0.022), (0.092, -0.03), (0.092, -0.019), (WHEEL, -0.018), (WHEEL, 0.018), (0.092, 0.019), (0.092, 0.03), (0.066, 0.022), (0.036, 0.02), (0.034, 0.03), (0.0, 0.032)] if fine else [(0.0, -0.022), (0.092, -0.028), (WHEEL, -0.018), (WHEEL, 0.018), (0.092, 0.028), (0.0, 0.022)], iron, 18)
                    # Holes through its web, by which its turning shows.
                    for a in np.arange(5) / 5 * math.tau:
                        for s in (-1, 1):
                            hole = [(0.052 * math.cos(a) + 0.01 * math.cos(b), 0.052 * math.sin(a) + 0.01 * math.sin(b)) for b in np.arange(6) / 6 * math.tau]
                            h.plate(hole if s > 0 else hole[::-1], 0, dark, (0, 0, s * 0.0245), (1, 0, 0), (0, 1, 0))
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


# How high the spreader hangs as it was built, the top of the ropes, and where its guides hinge: as in terminalWorks.ts.
HUNG, ROPES, HINGE = 3.72, 4.66, (1.02, 0.07)


def trolley(level):
    """What runs out along the boom: the trolley, the driver's cab under it, the ropes, and the spreader on them."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    grey, iron, yellow, black = look("rusty", 0x4A5058), look("iron", 0x3B3D45), look("rusty", YELLOW), look("rusty", INK)
    white, dark, pane, cord = look("plate", WHITE), look("matt", 0x1C1D21), look("pane", 0x8FB4C4), look("rubber", 0x2B2A2F)
    vest, seat, lamp, metal = look("cloth", 0xE8662A), look("cloth", 0x34363E), look("night", 0xFFF0C0), look("metal", 0xA8ACB0)
    for s in (-1, 1):
        h.box((s * 0.215, 0, 4.72), (0.05, 0.5, 0.09), grey, 0.006)
        h.box((0, s * 0.2, 4.72), (0.4, 0.06, 0.08), grey, 0.006)
        for t in (-1, 1):
            h.rod((s * 0.245, t * 0.19, 4.707), (s * 0.29, t * 0.19, 4.707), 0.036, iron, 14)
            # The sheaves each rope comes down over.
            h.rod((s * 0.2, t * 0.2 - 0.012, ROPES + 0.02), (s * 0.2, t * 0.2 + 0.012, ROPES + 0.02), 0.045, iron, 14)
    h.box((0, 0, 4.77), (0.36, 0.4, 0.012), grey)
    h.box((0.02, 0.02, 4.8), (0.18, 0.2, 0.06), look("rusty", 0x8C959B), 0.008)
    # The arm that takes the festoon's end.
    h.bar((-0.2, 0.2, 4.6), (-0.5, 0.2, 4.6), 0.03, 0.03, grey)
    h.box((-0.5, 0.2, 4.612), (0.05, 0.05, 0.06), iron)

    # The cab, hung from an arm under the girder, glazed in front, at the sides and in the floor.
    x0, x1, y0, y1, z0, z1 = 0.45, 0.79, -0.3, 0.1, 4.14, 4.54
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    h.bar((0.2, -0.1, 4.585), (0.74, -0.1, 4.585), 0.12, 0.05, grey, 0.005)
    h.box((cx, cy, z1 + 0.008), (x1 - x0 + 0.03, y1 - y0 + 0.05, 0.022), white, 0.006)
    h.box((cx, y1 - 0.008, (z0 + z1) / 2), (x1 - x0, 0.016, z1 - z0), white)
    h.box((cx, (cy + y1) / 2 - 0.01, z0 + 0.006), (x1 - x0, (y1 - y0) / 2 - 0.02, 0.014), white)
    slope = (y0 + 0.07, z0)
    for x in (x0 + 0.007, x1 - 0.007):
        h.bar((x, y0, z1), (x, y0, z0 + 0.12), 0.014, 0.014, white, 0, (0, 1, 0))
        h.bar((x, y0, z0 + 0.12), (x, *slope), 0.014, 0.014, white)
        h.bar((x, *slope), (x, y1, z0), 0.014, 0.014, white)
        h.bar((x, cy + 0.06, z0), (x, cy + 0.06, z1), 0.012, 0.012, white, 0, (0, 1, 0))
        h.bar((x, y0, z0 + 0.12), (x, y1, z0 + 0.12), 0.01, 0.012, white)
        # The after half of each side is panelled below.
        h.plate([(cy + 0.06, z0), (y1, z0), (y1, z0 + 0.12), (cy + 0.06, z0 + 0.12)], 0, white, (x, 0, 0), (0, 1, 0), (0, 0, 1))
        h.plate([(y0, z1 - 0.004), (y0, z0 + 0.12), slope, (y1, z0), (y1, z1 - 0.004)], 0, pane, (x, 0, 0), (0, 1, 0), (0, 0, 1))
    for a, b in (((y0, z1), (y0, z0 + 0.12)), ((y0, z0 + 0.12), slope), (slope, (cy, z0))):
        h.sheet([[(x0 + 0.01, *a), (x1 - 0.01, *a)], [(x0 + 0.01, *b), (x1 - 0.01, *b)]], pane, (0, -1, -0.2), smooth=False)
    for y, z in ((y0, z0 + 0.12), slope):
        h.bar((x0, y, z), (x1, y, z), 0.012, 0.012, white)
    if near:
        h.box((cx, 0.0, z0 + 0.09), (0.12, 0.11, 0.03), seat, 0.01)
        h.box((cx, 0.055, z0 + 0.18), (0.12, 0.026, 0.19), seat, 0.012)
        h.rod((cx, 0.0, z0), (cx, 0.0, z0 + 0.08), 0.02, dark, 8)
        for s in (-1, 1):
            h.box((cx + s * 0.095, -0.05, z0 + 0.12), (0.05, 0.13, 0.035), dark, 0.006)
            h.rod((cx + s * 0.095, -0.09, z0 + 0.13), (cx + s * 0.095, -0.1, z0 + 0.18), 0.006, dark, 5)
        # Whoever drives it leans over the glass, a hand on either lever.
        wear = {"skin": look("cloth", 0x9A6A4A), "vest": vest, "band": metal, "sleeve": seat, "legs": seat, "boots": dark, "hat": yellow, "white": white, "dark": dark}
        with h.at((cx, 0.012, z0 + 0.105), (0, 0, -90), 0.86):
            worker(h, ((0.105, 0.108, 0.075), (0.105, -0.108, 0.075)), ((0.15, 0.05, -0.1), (0.14, -0.05, -0.1)), wear, "head-bare-d", lean=16)
        h.box((cx, y1 + 0.03, z0 + 0.28), (0.2, 0.06, 0.12), look("rusty", 0x8C959B), 0.008)
        handrail(h, [(x0, y1 + 0.16, z0), (x1, y1 + 0.16, z0), (x1, y1, z0)], 0.2, yellow, 0.16, 2, 0.006)
        h.box((cx, y1 + 0.08, z0), (x1 - x0, 0.16, 0.012), grey)
        for s in (-1, 1):
            flood(h, (cx + s * 0.1, y0 - 0.03, z1 + 0.0), (20, 0, 0), dark, lamp, 0.04)

    # Four falls of rope and the cable that feeds the spreader; they stretch as it goes down.
    foot = HUNG + 0.27
    with h.on("ropes"):
        for sx in (-1, 1):
            for sy in (-1, 1):
                for d in (-0.042, 0.042):
                    h.rod((sx * 0.2 + d, sy * 0.2, ROPES + 0.02), (sx * 0.5 + d * 1.2, sy * 0.17, foot), 0.0058, cord, 5, caps=False)
        h.rod((0.1, 0.0, ROPES + 0.08), (0.1, 0.0, foot - 0.03), 0.011, cord, 6, caps=False)

    with h.on("spreader"), h.at((0, 0, HUNG)):
        # The headblock with its sheaves, on four locks over the spreader's own frame.
        for s in (-1, 1):
            h.box((0, s * 0.13, 0.185), (1.14, 0.03, 0.075), yellow, 0.005)
            striped(h, (s * 0.57, 0, 0.185), (0.03, 0.29, 0.08), yellow, black, (((s, 0, 0), (0, 1, 0)),), 5)
            for t in (-1, 1):
                h.rod((s * 0.5, t * 0.17 - 0.016, 0.232), (s * 0.5, t * 0.17 + 0.016, 0.232), 0.055, iron, 16)
                if near:
                    for d in (-0.026, 0.026):
                        h.plate([(-0.05, 0), (0.05, 0), (0.02, 0.09), (-0.02, 0.09)], 0.008, yellow, (s * 0.5, t * 0.17 + d, 0.18), (1, 0, 0), (0, 0, 1))
                h.box((s * 0.42, t * 0.1, 0.13), (0.05, 0.05, 0.045), iron)
        h.box((0.1, 0, 0.215), (0.17, 0.17, 0.05), grey, 0.008)
        for s in (-1, 1):
            girder(h, (-0.62, s * 0.075, 0.062), (0.62, s * 0.075, 0.062), 0.05, 0.095, yellow, pitch=0.2, thin=0.01)
            # The arms that slide out to the length of the box, and the beam across each end.
            for t in (-1, 1):
                h.box((s * 0.75, t * 0.075, 0.06), (0.34, 0.034, 0.07), yellow, 0.004)
            h.box((s * 0.92, 0, 0.055), (0.1, 0.76, 0.085), yellow, 0.007)
            for t in (-1, 1):
                h.box((s * 0.955, t * 0.374, 0.036), (0.085, 0.075, 0.07), black, 0.008)
                h.rod((s * 0.956, t * 0.374, 0.0), (s * 0.956, t * 0.374, -0.03), 0.014, metal, 8, 0.006)
                h.rod((s * 0.956, t * 0.374, 0.07), (s * 0.956, t * 0.374, 0.1), 0.016, iron, 8)
                h.bar((s * 0.86, t * 0.24, 0.085), (s * 0.62, t * 0.09, 0.085), 0.02, 0.02, yellow)
            if near:
                h.rod((s * 0.2, 0, 0.07), (s * 0.8, 0, 0.07), 0.016, metal, 8)
                h.pipe(curve([(s * 0.1, 0.05, 0.14), (s * 0.4, 0.04, 0.17), (s * 0.7, 0.02, 0.12), (s * 0.88, 0.1, 0.11)], 4), 0.008, cord, 5)
        h.box((-0.16, 0, 0.12), (0.26, 0.11, 0.08), grey, 0.008)
        h.box((0.16, 0, 0.1), (0.2, 0.2, 0.05), yellow, 0.004)
        beacon(h, (0, 0.1, 0.1), look("night", 0xF0A03A), dark, 0.018)
    # The guides at its corners swing down to find the box.
    for s, bone in ((1, "guides-e"), (-1, "guides-w")):
        with h.on(bone), h.at((0, 0, HUNG)):
            for t in (-1, 1):
                x, z = s * HINGE[0], HINGE[1]
                h.rod((x - s * 0.02, t * 0.3 - 0.05, z), (x - s * 0.02, t * 0.3 + 0.05, z), 0.014, iron, 8)
                h.bar((x, t * 0.3, z + 0.01), (x, t * 0.3, z - 0.13), 0.075, 0.014, yellow, 0.003, (1, 0, 0))
                h.bar((x, t * 0.3, z - 0.13), (x + s * 0.035, t * 0.3, z - 0.18), 0.075, 0.014, black, 0.003, (1, 0, 0))
    parts = h.parts()
    print("  level", level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


SHIP_BUDGET, HOUSE_BUDGET, CARGO_BUDGET = (30000, 11000, 3500), (22000, 9000, 3000), (30000, 14000, 7000)


CRANE_BUDGET, TROLLEY_BUDGET = (45000, 14000, 2600), (16000, 6000, 1500)

MADE = {
    "dock-crane": lambda: bake("dock-crane", crane, CRANE_BUDGET, ("root", "festoon", *(f"wheel{k}" for k in range(len(WHEELS))))),
    "dock-crane-trolley": lambda: bake("dock-crane-trolley", trolley, TROLLEY_BUDGET, ("root", "ropes", "spreader", "guides-e", "guides-w"), None),
    "dock-ship": lambda: bake("dock-ship", ship, SHIP_BUDGET, floor=None),
    "dock-ship-house": lambda: bake("dock-ship-house", house, HOUSE_BUDGET, ("root", "radar"), None),
    "dock-ship-cargo": lambda: bake("dock-ship-cargo", cargo, CARGO_BUDGET, floor=None),
    "dock-box-solan": lambda: bake("dock-box-solan", crane_box(4, 41, ribs=16, vents=2), BOX_BUDGET, floor=None),
    "dock-box-vance": lambda: bake("dock-box-vance", crane_box(0, 17, ribs=14), BOX_BUDGET, floor=None),
    "dock-box-kelpie": lambda: bake("dock-box-kelpie", crane_box(6, 63, ribs=18, vents=3, side_doors=True), BOX_BUDGET),
}

if __name__ == "__main__":
    main(MADE)
