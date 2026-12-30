"""Bakes the city's ships and boats for the 3D street view.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/streetShips.py -- [ship ...] [--quick]

The ships are those of shipyard.py and boats.py, which the view from above is photographed from: their builders run as
they are, but every part they ask for is only written down, and then made afresh for each level of detail with as many
faces as can be told apart from there. What only shows from the quay is added here: the caulking between the planks of a
deck, welds and weeping rust on steel, weed at the waterline and the hull below it.

Each ship becomes `ship-NAME.bin`. Its slots are called FINISH-COLOUR, which `apps/client/src/drive/vehicles.ts` reads the
looks from. The script also prints what that file has to know of a hull: its waterline, and where a name goes on her bow.
"""
import math
import random
import sys
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.geometry import delaunay_2d_cdt, tessellate_polygon  # noqa: E402

import boats  # noqa: E402
import kit  # noqa: E402
import sculpt  # noqa: E402
import shipyard  # noqa: E402
import streetCars as street  # noqa: E402
from shipyard import ART, K, Hull  # noqa: E402

SHIPS = {**shipyard.SHIPS, **boats.BOATS}
# Triangles of each level of detail: for the ships, for the boats, and for what is too long to do with as many.
LARGE, SMALL, LONG = (21000, 7600, 2600), (18000, 6000, 1900), {"liner": (22000, 14000, 5200), "freighter": (21000, 10500, 2600)}
# How far the hull goes on under the water, so that no swell lays its foot bare.
KEEL = -0.4


@dataclass(frozen=True)
class Detail:
    """What a level of detail shows, in units: how far a surface may stray from its true shape, the least thing it has, its
    narrowest face, how thin and how short a line may be, and how thick every line is at least."""

    off: float
    least: float
    narrow: float
    thin: float
    short: float
    line: float


DETAILS = (Detail(0.005, 0.0, 0.028, 0.0, 0.0, 0.0), Detail(0.02, 0.1, 0.06, 0.0125, 0.3, 0.02), Detail(0.07, 0.3, 0.14, 0.021, 1.2, 0.042))
# Lines this long are seen however thin they are: rigging.
RIGGING = (0.0, 2.4, 4.0)
# Of more things alike than this, only the larger ones are kept from further off.
CROWD = 60


# ---------- Writing down what a ship is built of ----------

@dataclass
class Shape:
    """One part as its builder asked for it."""

    kind: str
    look: tuple
    about: dict
    levels: tuple = (0, 1, 2)
    part: object = None


class Book:
    """Everything the ship being built is made of."""

    def __init__(self):
        self.shapes, self.levels, self.hull, self.rail, self.net, self.drawn, self.planked = [], (0, 1, 2), None, False, 0, set(), {}
        self.blank = bpy.data.meshes.new("blank")

    def note(self, kind, look, **about):
        """Writes a part down and gives the scene something to move about in its place."""
        part = bpy.data.objects.new("part", self.blank)
        bpy.context.scene.collection.objects.link(part)
        self.shapes.append(Shape(kind, seen_as(look), about, self.levels, part))
        return part


book = None


@contextmanager
def only(*levels):
    """What is built meanwhile is for these levels of detail alone."""
    before, book.levels = book.levels, levels
    yield
    book.levels = before


def seen_as(color):
    """A look, a little less gaudy than the game's own colour, as the pictures of the ships from above have it."""
    finish, shade = color if isinstance(color, tuple) else paint(color)
    r, g, b = ((shade >> k) & 255 for k in (16, 8, 0))
    grey = round(0.3 * r + 0.59 * g + 0.11 * b)
    return finish, kit.blend(shade, grey * 0x010101, 0.12)


def paint(color, rough=0.62, metal=0.0, glow=0.0, kind=None):
    """`kit.paint`, as a finish the street has and a colour."""
    if glow > 0:
        return "lamp", color
    if metal > 0.4 or kind == "metal":
        return "metal", color
    if kind == "varnish":
        return ("glass" if rough <= 0.08 else "gloss"), color
    if kind in ("wood", "post") and not bare(color):
        return "matt", color
    return {"wood": "wood", "post": "wood", "cloth": "cloth", "leather": "rubber"}.get(kind, "matt"), color


def bare(color):
    """Whether wood of this colour shows its grain, and is not painted over."""
    r, g, b = ((color >> k) & 255 for k in (16, 8, 0))
    return r > g > b and r - b > 0.3 * r


def clinker(color, strake=0.34, varnish=0.6):
    """Planks lapped one over the other."""
    look = ("wood" if bare(color) and varnish < 0.5 else "gloss"), color
    book.planked[look] = strake
    return look


def plated(color, rust=0.35, plate=None, slime=0.55):
    return "plate", color


def decking(color, board=0.16, worn=0.35):
    return "deck", kit.blend(color, 0x9E8C74, 0.25 * worn)


def ball(at, radius, color, detail=3, squash=(1, 1, 1), smooth=True):
    return kit.place([book.note("ball", color, radius=radius, squash=min(squash))], at, scale=squash)[0]


def box(at, size, color, bevel=0.03, turn=(0, 0, 0)):
    return kit.place([book.note("box", color, size=size, bevel=bevel)], at, turn)[0]


def drum(at, radius, height, color, top=None, sides=28, bevel=0.0, turn=(0, 0, 0), smooth=None):
    top = radius if top is None else max(top, 0.001)
    return kit.place([book.note("drum", color, radius=radius, top=top, height=height, sides=sides)], at, turn)[0]


def loft(rings, color, bevel=0.0, smooth=False, caps=True):
    return book.note("grid", color, points=np.array([[tuple(p) for p in ring] for ring in rings], float), closed=True, caps=caps, sharp=35)


def skin(points, color, closed=True, smooth=True, caps=False, way=None):
    return book.note("grid", color, points=np.asarray(points, float), closed=closed, caps=caps, sharp=42 if smooth else 1, hull=book.hull, way=way)


def slab(outline, depth, color, bevel=0.0):
    return loft([[(x, -depth / 2, z) for x, z in outline], [(x, depth / 2, z) for x, z in outline]], color)


def turned(profile, color, sides=48, start=0.0):
    around = np.linspace(0, math.tau, sides, endpoint=False) + start
    return skin([[(max(r, 0.0005) * math.cos(a), max(r, 0.0005) * math.sin(a), z) for a in around] for r, z in profile], color)


def solid(verts, faces, color, bevel=0.0, smooth=False):
    return book.note("faces", color, points=np.array([tuple(v) for v in verts], float), faces=faces)


def tube(points, radius, color, closed=False, smooth=True):
    points = np.array([tuple(p) for p in points], float)
    return book.note("tube", color, path=curved(points, closed) if smooth and len(points) > 2 else points, radius=radius, closed=closed)


def torus(at, radius, thick, color, turn=(0, 0, 0), sides=40):
    return kit.place([book.note("ring", color, radius=radius, thick=thick)], at, turn)[0]


def rods(lines, radius, color, sides=6):
    return book.note("lines", color, chains=chained(lines), radius=radius, rail=book.rail)


def limbs(rows, color, sides=7):
    return book.note("limbs", color, rows=[(np.array(tuple(a), float), np.array(tuple(b), float), ra, rb) for a, b, ra, rb in rows])


def bricks(entries, color, bevel=0.01):
    return book.note("bricks", color, entries=[(np.array(at, float), np.array(size, float)) for at, size in entries])


class Pretend:
    """Stands in for a material that is put together by hand, of which only the colour matters."""

    def __init__(self, name):
        object.__setattr__(self, "look", ("net", book.net) if name == "net" else ("glass", 0x3FAFC4))

    def __getattr__(self, name):
        return self.look if name == "material" else self

    def __setattr__(self, name, value):
        pass

    def __getitem__(self, name):
        return self

    def __call__(self, *_, **__):
        return self

    def finish(self, *_, **__):
        return self.look


class Glazing(shipyard.Glazing):
    """Windows that are written down whole, since from further off one is only a pane in a frame."""

    def __init__(self, frame, glass=None, trim=0.07):
        super().__init__(frame, glass or paint(shipyard.GLASS, 0.05, kind="varnish"), trim)
        self.all = []

    def one(self, at, across, high, normal, blind=0.0):
        self.all.append((np.array(at, float), across, high, normal, blind))

    def done(self, bevel=0.0):
        rng = random.Random(len(self.all))
        lit = [rng.random() < 0.62 for _ in self.all]
        dark = self.glass == ("glass", shipyard.GLASS)
        if self.all:
            book.note("frames", self.frame, windows=self.all, trim=self.trim)
            book.note("blinds", ("cloth", 0xE8DCC2), windows=[w for w in self.all if w[4]])
        for on in (False, True):
            mine = [w for w, one in zip(self.all, lit) if (one and dark) == on]
            if mine:
                book.note("panes", ("cabin", shipyard.GLASS) if on else self.glass, windows=mine)


def curved(points, closed):
    """The path a pipe takes through its points: as Blender's own, it is drawn towards them more than through them."""
    n, order = len(points), min(4, len(points))
    if closed:
        points = np.concatenate([points, points[:order - 1]])
        knots = np.arange(len(points) + order, dtype=float)
        span = (order - 1, len(points))
        steps = n * 2
    else:
        inner = n - order
        knots = np.concatenate([np.zeros(order), np.arange(1, inner + 1), np.full(order, inner + 1)]).astype(float)
        span = (0, inner + 1)
        steps = max(6, (n - 1) * 3)
    out = []
    for u in np.linspace(*span, steps, endpoint=not closed):
        u = min(u, span[1] - 1e-9)
        i = int(np.searchsorted(knots, u, "right")) - 1
        d = [points[j].copy() for j in range(i - order + 1, i + 1)]
        for r in range(1, order):
            for j in range(order - 1, r - 1, -1):
                k = j + i - order + 1
                a = (u - knots[k]) / max(knots[k + order - r] - knots[k], 1e-12)
                d[j] = (1 - a) * d[j - 1] + a * d[j]
        out.append(d[-1])
    return np.array(out)


def chained(lines):
    """Lines that go on where another ends, as one path each."""
    ends, chains = {}, []
    for a, b in lines:
        a, b = np.array(tuple(a), float), np.array(tuple(b), float)
        key = tuple(np.round(a, 4))
        chain = ends.pop(key, None)
        if chain is not None:
            last = chain[-1] - chain[-2]
            turn = (last @ (b - a)) / max(np.linalg.norm(last) * np.linalg.norm(b - a), 1e-9)
            if turn < 0.5:
                chain = None
        if chain is None:
            chain = [a]
            chains.append(chain)
        chain.append(b)
        ends[tuple(np.round(b, 4))] = chain
    return [np.array(chain) for chain in chains]


# ---------- Making a part again for a level of detail ----------

@dataclass
class Bit:
    """Some faces of one look; `sure` that they face outwards."""

    look: tuple
    points: np.ndarray
    faces: np.ndarray
    facing: np.ndarray
    sure: bool = True
    # Too thin to shade what is behind it.
    thin: bool = False
    # The least it is open to the sky, whatever hangs over it.
    open: float = 0.0


def joined(bits):
    """Points, faces and facings of several as one."""
    bits = [b for b in bits if b is not None and len(b[1])]
    if not bits:
        return None
    ends = np.cumsum([0] + [len(b[0]) for b in bits])
    return np.concatenate([b[0] for b in bits]), np.concatenate([b[1] + e for b, e in zip(bits, ends)]), np.concatenate([b[2] for b in bits])


def sides_of(radius, detail, least=3, most=26):
    """How many sides something round of this size needs."""
    return int(np.clip(math.ceil(math.pi / math.acos(max(1 - detail.off / max(radius, 1e-6), 0.0))), least, most))


def chosen(lines, off, closed=False):
    """Which steps of a run of rows to keep so that nothing strays by more than `off`: `lines` is (steps, points, 3)."""
    if closed:
        lines = np.concatenate([lines, lines[:1]])
    kept, open_ = {0, len(lines) - 1}, [(0, len(lines) - 1)]
    if closed:
        half = int(np.argmax(np.linalg.norm(lines - lines[:1], axis=-1).max(1)))
        kept.add(half)
        open_ = [(0, half), (half, len(lines) - 1)]
    while open_:
        i, j = open_.pop()
        if j - i < 2:
            continue
        a, b = lines[i], lines[j]
        way = b - a
        t = np.clip(np.einsum("npd,pd->np", lines[i + 1:j] - a, way) / np.maximum((way**2).sum(-1), 1e-12), 0, 1)
        stray = np.linalg.norm(lines[i + 1:j] - (a + t[..., None] * way), axis=-1).max(1)
        worst = int(np.argmax(stray))
        if stray[worst] > off:
            k = i + 1 + worst
            kept.add(k)
            open_ += [(i, k), (k, j)]
    out = sorted(kept)
    return out[:-1] if closed else out


def filled(steps, places, most):
    """The same steps with more between those that lie further apart than `most`."""
    out = [steps[0]]
    for a, b in zip(steps, steps[1:]):
        count = max(1, math.ceil((places[b] - places[a]) / most))
        out += [int(np.argmin(np.abs(places - (places[a] + (places[b] - places[a]) * k / count)))) for k in range(1, count)] + [b]
    return sorted(set(out))


def pole(path, radii, sides, closed=False, caps=False):
    """A pipe along a path, as thick at each of its points as `radii` says."""
    path = np.asarray(path, float)
    n = len(path)
    radii = np.broadcast_to(radii, n)
    after, before = np.roll(path, -1, 0) - path, path - np.roll(path, 1, 0)
    if not closed:
        after[-1], before[0] = before[-1], after[0]
    ways = sculpt.unit(sculpt.unit(after) + sculpt.unit(before))
    side = np.array(Vector(ways[0]).orthogonal().normalized())
    if abs(ways[0][2]) < 0.8:
        side = sculpt.unit(np.cross(ways[0], (0, 0, 1)))
    turns = np.arange(sides) / sides * math.tau + math.pi / 2
    points, facing = [], []
    for p, w, r in zip(path, ways, radii):
        side = sculpt.unit(side - w * (side @ w))
        up = np.cross(side, w)
        round_ = np.cos(turns)[:, None] * side + np.sin(turns)[:, None] * up
        points.append(p + round_ * r)
        facing.append(round_)
    faces = []
    for k in range(n if closed else n - 1):
        a, b = k * sides, ((k + 1) % n) * sides
        for i in range(sides):
            j = (i + 1) % sides
            faces += [(a + i, a + j, b + j), (a + i, b + j, b + i)]
    out = [(np.concatenate(points), np.array(faces), np.concatenate(facing))]
    if caps and not closed:
        for ring, way in ((points[0], -ways[0]), (points[-1], ways[-1])):
            out.append((ring, np.array([(0, i, i + 1) for i in range(1, sides - 1)]), np.repeat(way[None], sides, 0)))
    return joined(out)


FACES = ((0, 1, 2), (0, 2, 3))


def quad(corners, way):
    return np.array(corners, float), np.array(FACES), np.repeat(np.array(way, float)[None], 4, 0)


def block(at, size, detail, bevel=0.0):
    """A box; from further off without the faces that would be thinner than a line."""
    at, half = np.asarray(at, float), np.asarray(size, float) / 2
    if 2 * half.max() < detail.least:
        return None
    soft = bevel if bevel > detail.off * 2.6 and half.min() > bevel * 1.6 else 0.0
    out = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        if 2 * min(half[u], half[v]) < detail.narrow and 2 * half[axis] > 2 * min(half[u], half[v]):
            continue
        for s in (-1, 1):
            corners = np.zeros((4, 3))
            corners[:, axis] = s * half[axis]
            for k, (a, b) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
                corners[k, u], corners[k, v] = a * (half[u] - soft), b * (half[v] - soft)
            way = np.zeros(3)
            way[axis] = s
            out.append(quad(at + corners, way))
    if soft and len(out) == 6:
        # The edges and corners between the faces take their facings, so that light rolls over them.
        whole = joined(out)
        spot = {}
        for i, (p, n) in enumerate(zip(whole[0] - at, whole[2])):
            spot[(int(np.argmax(np.abs(n))), *np.sign(p + n * 1e-9).astype(int))] = i
        faces = []
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for a in (-1, 1):
                for b in (-1, 1):
                    def corner(face, w):
                        sign = [0, 0, 0]
                        sign[u], sign[v], sign[axis] = a, b, w
                        return spot[(face, *sign)]
                    faces += [(corner(u, -1), corner(v, -1), corner(v, 1)), (corner(u, -1), corner(v, 1), corner(u, 1))]
        faces += [(spot[(0, a, b, c)], spot[(1, a, b, c)], spot[(2, a, b, c)]) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
        return whole[0], np.concatenate([whole[1], np.array(faces)]), whole[2]
    return joined(out)


def globe(sides):
    """A ball of radius 1 with about so many sides round it."""
    import bmesh
    if sides <= 5:
        points = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
        return points, np.array([(a, b, c) for a in (0, 1) for b in (2, 3) for c in (4, 5)])
    if sides <= 13:
        work = bmesh.new()
        bmesh.ops.create_icosphere(work, subdivisions=1 if sides <= 7 else 2, radius=1)
        points = np.array([tuple(v.co) for v in work.verts])
        faces = np.array([[v.index for v in f.verts] for f in work.faces])
        work.free()
        return points, faces
    rows = sides // 2
    rings = [[(math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a)) for b in np.linspace(0, math.tau, sides, endpoint=False)] for a in np.linspace(0, math.pi, rows + 1)]
    points = np.array(rings).reshape(-1, 3)
    faces = [f for r in range(rows) for c in range(sides) for f in (((r * sides + c), (r * sides + (c + 1) % sides), ((r + 1) * sides + (c + 1) % sides)), ((r * sides + c), ((r + 1) * sides + (c + 1) % sides), ((r + 1) * sides + c)))]
    return points, np.array(faces)


def outward(points, faces, facing):
    """Turns every face to go round the way its points say it faces."""
    a, b, c = (points[faces[:, i]] for i in range(3))
    back = np.einsum("nd,nd->n", np.cross(b - a, c - a), facing[faces].sum(1)) < 0
    faces = faces.copy()
    faces[back] = faces[back][:, ::-1]
    return faces


def sheet(points, closed, rows, columns, sharp):
    """A grid of points with only some of its rows and columns, each corner facing as it does in the whole one."""
    high, wide = points.shape[:2]
    near = np.roll(points, -1, 1) if closed else points[:, 1:]
    here = points if closed else points[:, :-1]
    # The facing of every face of the whole grid, by its diagonals.
    cross = np.cross(near[1:] - here[:-1], here[1:] - near[:-1])
    size = np.linalg.norm(cross, axis=-1)
    way = cross / np.maximum(size, 1e-12)[..., None]
    size = np.where(size > 1e-9, size, 0)
    across = way.shape[1]
    limit = math.cos(math.radians(sharp))

    def corner(r, c, dr, dc):
        """How the face at (r, c) faces at its corner towards row r + dr and column c + dc."""
        mine = way[r, c]
        if size[r, c] <= 0:
            best = max(((size[r, k % across], k % across) for k in range(c - 2, c + 3)), default=(0, c))
            mine = way[r, best[1]]
        total = np.zeros(3)
        for i in (r, r + (1 if dr else -1)):
            for j in (c, c + (1 if dc else -1)):
                if not 0 <= i < high - 1 or not (closed or 0 <= j < across):
                    continue
                j %= across
                if size[i, j] > 0 and way[i, j] @ mine >= limit:
                    total += way[i, j] * size[i, j]
        return sculpt.unit(total) if total.any() else mine

    known, spots, facing, faces = {}, [], [], []

    def spot(r, c, n):
        key = (r, c % wide, *np.round(n * 40).astype(int))
        if key not in known:
            known[key] = len(spots)
            spots.append(points[r, c % wide])
            facing.append(n)
        return known[key]

    pairs = list(zip(columns, columns[1:] + ([columns[0] + wide] if closed else [])))
    if not closed:
        pairs = pairs[:len(columns) - 1]
    for r0, r1 in zip(rows, rows[1:]):
        for c0, c1 in pairs:
            ring = [spot(r0, c0, corner(r0, c0 % across, 0, 0)), spot(r0, c1, corner(r0, (c1 - 1) % across, 0, 1)), spot(r1, c1, corner(r1 - 1, (c1 - 1) % across, 1, 1)), spot(r1, c0, corner(r1 - 1, c0 % across, 1, 0))]
            p = [spots[i] for i in ring]
            # Split along the shorter diagonal.
            halves = ((0, 1, 2), (0, 2, 3)) if np.linalg.norm(p[0] - p[2]) <= np.linalg.norm(p[1] - p[3]) else ((0, 1, 3), (1, 2, 3))
            for half in halves:
                a, b, c = (p[i] for i in half)
                if np.linalg.norm(np.cross(b - a, c - a)) > 1e-7:
                    faces.append([ring[i] for i in half])
    if not faces:
        return None
    return np.array(spots), np.array(faces), np.array(facing)


# How far apart points lie on wide flat surfaces, so that the shade of what stands on them shows.
SPREAD = (1.0, 2.2, 5.0)


def lid(ring, detail, level):
    """The flat end of a lofted part."""
    ring = np.asarray(ring, float)
    around = np.roll(ring, -1, 0)
    way = np.cross(ring - ring.mean(0), around - ring.mean(0)).sum(0)
    if np.linalg.norm(way) < 1e-9:
        return None
    way = way / np.linalg.norm(way)
    low, high = ring.min(0), ring.max(0)
    step = max(SPREAD[level], math.sqrt((high[0] - low[0]) * (high[1] - low[1])) / 9)
    if abs(way[2]) > 0.99 and min(high[0] - low[0], high[1] - low[1]) > step * 1.4:
        n = len(ring)
        inner = [(x, y) for x in np.arange(low[0] + step / 2, high[0] - step / 4, step) for y in np.arange(low[1] + step / 2, high[1] - step / 4, step)]
        flat = [Vector((x, y)) for x, y in [*ring[:, :2], *inner]]
        spots, _, faces = delaunay_2d_cdt(flat, [], [list(range(n))], 2, 1e-5, False)[:3]
        points = np.array([(p.x, p.y, ring[0, 2]) for p in spots])
        faces = np.array([f for f in faces if len(f) == 3])
    else:
        points = ring
        faces = np.array(tessellate_polygon([[Vector(p) for p in ring]]))
    if not len(faces):
        return None
    facing = np.repeat(way[None], len(points), 0)
    return points, outward(points, faces, facing), facing


def grid(about, detail, level):
    """A surface over a grid, and the ends of a lofted one."""
    points, closed, hull = about["points"], about["closed"], about.get("hull")
    off = detail.off
    if np.ptp(points.reshape(-1, 3), axis=0).max() < detail.least:
        return None, False
    turned_ = points.transpose(1, 0, 2)
    columns = chosen(turned_, off, closed)
    if hull is not None:
        columns = sorted(set(columns) | set(hull_columns(hull, off)))
    rows = list(range(len(points))) if about.get("firm") else chosen(points[:, columns], off)
    if "spread" in about:
        most = SPREAD[level] * 0.62
        rows = filled(rows, points[:, points.shape[1] // 2, 0], most)
        columns = filled(columns, np.arange(points.shape[1]) * np.ptp(points[..., 1]) / points.shape[1], most)
    out = [sheet(points, closed, rows, columns, about["sharp"])]
    if not about["caps"]:
        if about.get("way") is None or out[0] is None:
            return out[0], False
        p, f, n = out[0]
        return (p, f, n * (1 if (n @ about["way"]).sum() > 0 else -1)), True
    # A part with ends is solid: its faces look away from its middle by the room it takes.
    ends = [lid(points[r][columns], detail, level) for r in (0, -1)]
    middle = points.reshape(-1, 3).mean(0)
    first, last = points[0].mean(0), points[-1].mean(0)
    for end, inside in zip(ends, (last - first, first - last)):
        if end is not None and end[2][0] @ inside > 0:
            end[2][:] *= -1
    if out[0] is not None:
        p, f, n = out[0]
        a, b, c = (p[f[:, i]] - middle for i in range(3))
        if np.einsum("nd,nd->n", np.cross(b - a, c - a), a).sum() * np.sign(np.einsum("nd,nd->n", np.cross(b - a, c - a), n[f].sum(1)).sum()) < 0:
            n *= -1
    return joined(out + ends), True


hull_steps = {}


def hull_columns(hull, off):
    """The stations all plating of one hull shares, so that no slits open between its strakes."""
    key = (id(hull), off)
    if key not in hull_steps:
        lines = np.stack([hull.side(lambda t, k=k: hull.deck(t) * k) for k in (-0.15, 0.0, 0.5, 1.0)], 1)
        mine = chosen(lines, off)
        hull_steps[key] = sorted(set(mine) | {2 * len(hull.t) - 1 - i for i in mine})
    return hull_steps[key]


def windows(kind, about, detail, level):
    """Framed panes: the frame stands out round them near by, and lies flat behind them from further off."""
    out = []
    for at, across, high, (nx, ny), blind in about["windows"]:
        out_, side = np.array((nx, ny, 0.0)), np.array((-ny, nx, 0.0))
        up = np.array((0, 0, 1.0))

        def face(u0, u1, v0, v1, off):
            return quad([at + out_ * off + side * u + up * v for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], out_)

        w, h = across / 2, high / 2
        if kind == "panes":
            out.append(face(-w, w, -h, h, 0.026 if level == 0 else 0.05))
        elif kind == "blinds":
            if level < 2:
                out.append(face(-w * 0.96, w * 0.96, h - high * blind, h, 0.034 if level == 0 else 0.06))
        else:
            t = about["trim"]
            if level > 0:
                if level == 1:
                    out.append(face(-w - t, w + t, -h - t, h + t, 0.035))
                continue
            for a, b, c, d, edges in ((-w - t, -w, -h - t, h + t, "u"), (w, w + t, -h - t, h + t, "u"), (-w, w, h, h + t, "v"), (-w, w, -h - t, -h, "v")):
                out.append(face(a, b, c, d, 0.057))
                for k, sign in ((0, -1), (1, 1)):
                    if edges == "u":
                        u = (a, b)[k]
                        ring = [(u, c, 0), (u, d, 0), (u, d, 0.057), (u, c, 0.057)]
                        way = side * sign
                    else:
                        v = (c, d)[k]
                        ring = [(a, v, 0), (b, v, 0), (b, v, 0.057), (a, v, 0.057)]
                        way = up * sign
                    out.append(quad([at + side * u + up * v + out_ * o for u, v, o in ring], way))
    return joined(out)


def simplified(path, off, closed=False):
    return path[chosen(path[:, None], off, closed)]


def shaped(shape, detail, level, crowd):
    """The faces of a part, where its builder made it, and whether they are sure to face outwards."""
    about, kind = shape.about, shape.kind
    least = detail.least * (2.4 if crowd else 1)
    if kind == "ball":
        radius = about["radius"]
        if 2 * radius < least:
            return None, True
        points, faces = globe(max(sides_of(radius, detail) - (2 if about["squash"] < 0.5 else 0), 8 if level < 2 and radius > 0.35 else 3))
        return (points * radius, outward(points, faces, points), points.copy()), True
    if kind == "box":
        return block((0, 0, 0), about["size"], replace(detail, least=least), about["bevel"]), True
    if kind == "bricks":
        crowd = len(about["entries"]) > CROWD * 2
        fine = replace(detail, least=detail.least * (1.6 if crowd else 1))
        return joined([block(at, size, fine) for at, size in about["entries"]]), True
    if kind == "drum":
        radius, top, high = about["radius"], about["top"], about["height"]
        wide = max(radius, top)
        if max(2 * wide, high) < least:
            return None, True
        flat = about["sides"] <= 8
        sides = min(sides_of(wide, detail, (8, 5, 4)[level]), about["sides"])
        turns = np.arange(sides) / sides * math.tau
        round_ = np.stack([np.cos(turns), np.sin(turns), np.zeros(sides)], -1)
        low_, top_ = round_ * radius - (0, 0, high / 2), round_ * top + (0, 0, high / 2)
        out = []
        # A flat disc on a wall is only its face once its rim is too thin to be seen.
        if high >= detail.narrow or abs(radius - top) > wide * 0.3 or (wide < high * 4 and detail.off < 0.012) or wide < high * 1.5:
            lean = (radius - top) / max(math.hypot(high, radius - top), 1e-9)
            if flat and level == 0:
                for i in range(sides):
                    j = (i + 1) % sides
                    out.append(quad([low_[i], low_[j], top_[j], top_[i]], sculpt.unit(round_[i] + round_[j] + (0, 0, 2 * lean))))
            else:
                n = sculpt.unit(round_ + (0, 0, lean))
                faces = [f for i in range(sides) for f in ((i, (i + 1) % sides, sides + (i + 1) % sides), (i, sides + (i + 1) % sides, sides + i))]
                out.append((np.concatenate([low_, top_]), np.array(faces), np.concatenate([n, n])))
        for ring, r, s in ((low_, radius, -1), (top_, top, 1)):
            if r > 0.02 and 4 * r >= detail.narrow:
                fan = np.array([(0, i, i + 1) for i in range(1, sides - 1)])
                out.append((ring, fan if s > 0 else fan[:, ::-1], np.repeat(np.array((0, 0, s), float)[None], sides, 0)))
        return joined(out), True
    if kind == "ring":
        radius, thick = about["radius"], about["thick"]
        if 2 * (radius + thick) < least:
            return None, True
        sides = sides_of(radius + thick, detail, 5, 18)
        turns = np.arange(sides) / sides * math.tau
        path = np.stack([radius * np.cos(turns), radius * np.sin(turns), np.zeros(sides)], -1)
        return pole(path, max(thick, detail.line * 0.8), min(sides_of(thick, detail), 6), closed=True), True
    if kind == "tube":
        radius, path = about["radius"], about["path"]
        long = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
        if np.ptp(path, axis=0).max() < least or radius < detail.thin * 0.8:
            return None, True
        path = simplified(path, max(detail.off * 1.3, radius * 0.25 if long > 3 else 0), about["closed"])
        return pole(path, max(radius, detail.line), min(sides_of(radius, detail), 9), about["closed"], radius > 0.05), True
    if kind == "lines":
        radius, out = about["radius"], []
        for path in about["chains"]:
            long = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
            if radius < 0.012 and long < 0.5 and level > 0:
                continue
            if about["rail"] and level == 2 and radius < 0.025:
                continue
            if (radius < detail.thin or long < detail.short) and long < RIGGING[level]:
                continue
            path = simplified(path, detail.off)
            out.append(pole(path, max(radius, detail.line), min(sides_of(radius, detail), 7), False, radius > 0.04))
        return joined(out), True
    if kind == "limbs":
        out = []
        for a, b, ra, rb in about["rows"]:
            long = np.linalg.norm(b - a)
            if long < least or (max(ra, rb) < detail.thin and long < RIGGING[level]):
                continue
            out.append(pole([a, b], [max(ra, detail.line), max(rb, detail.line)], sides_of(max(ra, rb), detail, 3 if max(ra, rb) < 0.06 else 4), False, max(ra, rb) > 0.03))
        return joined(out), True
    if kind == "faces":
        points = about["points"]
        if np.ptp(points, axis=0).max() < detail.least:
            return None, False
        out = []
        for face in about["faces"]:
            ring = points[list(face)]
            way = np.cross(ring[1] - ring[0], ring[2] - ring[0])
            fan = np.array([(0, i, i + 1) for i in range(1, len(ring) - 1)])
            out.append((ring, fan, np.repeat(sculpt.unit(way)[None], len(ring), 0)))
        return joined(out), False
    if kind == "grid":
        return grid(about, detail, level)
    return windows(kind, about, detail, level), True


def made(shape, detail, level, crowd=False):
    """A part for a level of detail, where it stands on the ship."""
    done, sure = shaped(shape, detail, level, crowd)
    if done is None:
        return None
    points, faces, facing = done
    stand = np.array(shape.part.matrix_world)
    points = points @ stand[:3, :3].T + stand[:3, 3]
    facing = facing @ np.linalg.inv(stand[:3, :3])
    size = np.linalg.norm(facing, axis=1)
    lost = ~(size > 1e-6)
    if lost.any():
        # A point that faces nowhere faces as the triangles round it do.
        a, b, c = (points[faces[:, i]] for i in range(3))
        total = np.zeros_like(points)
        for i in range(3):
            np.add.at(total, faces[:, i], np.cross(b - a, c - a))
        facing[lost] = total[lost] + (0, 0, 1e-9)
    facing = sculpt.unit(facing)
    return Bit(shape.look, points, outward(points, faces, facing), facing, sure, slender(shape), THROUGH if shape.look[0] == "sail" else PLATING if about_hull(shape) else 0.0)


# The least a sail is open, since light comes through its cloth, and the long plates of a hull, which one point in the shade
# of a boat hanging over it would darken from end to end.
THROUGH, PLATING = 0.6, 0.72


def about_hull(shape):
    return shape.about.get("hull") is not None


# What is thinner than this shades nothing.
SLENDER = 0.075


def slender(shape):
    """Whether a part is only a line: lines leave no shade on a sail or a wall behind them."""
    about = shape.about
    if shape.kind in ("tube", "lines"):
        return about["radius"] < SLENDER
    if shape.kind == "limbs":
        return all(max(ra, rb) < SLENDER for _, _, ra, rb in about["rows"])
    return shape.kind == "ring" and about["thick"] < SLENDER


# ---------- What can be seen ----------

GLANCES, VOTES = 34, 60


def samples(a, b, c):
    """Points spread over a triangle, the more the larger it is."""
    size = np.linalg.norm(np.cross(b - a, c - a)) / 2
    n = int(np.clip(math.ceil(math.sqrt(size) * 2.0), 1, 7))
    # Its middle, and close to its corners and its edges, for what is almost covered by something else.
    out = [(a + b + c) / 3] + [p * 0.9 + (q + r) * 0.05 for p, q, r in ((a, b, c), (b, c, a), (c, a, b))] + [(p + q) * 0.48 + r * 0.04 for p, q, r in ((a, b, c), (b, c, a), (c, a, b))]
    return out if n == 1 else out + [a + (b - a) * ((i + 1 / 3) / n) + (c - a) * ((j + 1 / 3) / n) for i in range(n) for j in range(n - i)]


def in_view(bits):
    """The bits without the faces that nobody can see, those that could look either way turned to where it is open."""
    ends = np.cumsum([0] + [len(b.points) for b in bits])
    blocks = sculpt.tree_of(np.concatenate([b.points for b in bits]), np.concatenate([b.faces + e for b, e in zip(bits, ends)]))
    k = np.arange(GLANCES) + 0.5
    high, turn = 1 - 2 * k / GLANCES, k * math.pi * (1 + 5**0.5)
    ways = np.stack([np.sqrt(1 - high**2) * np.cos(turn), np.sqrt(1 - high**2) * np.sin(turn), high], -1)
    ways = [Vector(w) for w in ways if w[2] > -0.5]
    cast = blocks.ray_cast
    out = []
    for bit in bits:
        keep = np.zeros(len(bit.faces), bool)
        fore = back = 0.0
        corners = bit.points[bit.faces]
        cross = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        size = np.linalg.norm(cross, axis=1)
        # Enough of them to tell which way it is open are looked at from every side.
        asked = max(len(bit.faces) // VOTES, 1)
        for i, (a, b, c) in enumerate(corners):
            if size[i] < 1e-8 or max(a[2], b[2], c[2]) < KEEL + 0.05:
                continue
            n = Vector(cross[i] / size[i])
            if not bit.sure and i % asked == 0:
                middle = Vector((a + b + c) / 3)
                for w in ways:
                    side = n.dot(w)
                    if abs(side) > 0.04 and cast(middle + n * math.copysign(0.004, side), w)[0] is None:
                        if side > 0:
                            fore += size[i]
                        else:
                            back += size[i]
            for p in samples(a, b, c):
                p = Vector(p)
                for w in ways:
                    side = n.dot(w)
                    if (bit.sure and side < 0.04) or abs(side) < 0.04:
                        continue
                    if cast(p + n * math.copysign(0.004, side), w)[0] is None:
                        keep[i] = True
                        break
                if keep[i]:
                    break
        if not keep.any():
            continue
        faces, facing = bit.faces[keep], bit.facing
        if back > fore * 1.02:
            faces, facing = faces[:, ::-1], -facing
        used, small = np.unique(faces, return_inverse=True)
        out.append(Bit(bit.look, bit.points[used], small.reshape(-1, 3), facing[used], thin=bit.thin, open=bit.open))
    return out


# ---------- Colours ----------

# How unlike two finishes are, against how unlike two colours can be.
KIN = {frozenset(pair): far for *pair, far in (("plate", "gloss", 0.03), ("plate", "matt", 0.05), ("gloss", "matt", 0.05), ("wood", "matt", 0.05), ("wood", "deck", 0.03), ("wood", "gloss", 0.06), ("matt", "cloth", 0.05), ("matt", "rubber", 0.02), ("rubber", "cloth", 0.05), ("matt", "deck", 0.05), ("net", "cloth", 0.03), ("net", "matt", 0.05), ("metal", "matt", 0.08), ("metal", "gloss", 0.09), ("plate", "wood", 0.07), ("plate", "metal", 0.1), ("plate", "cloth", 0.09), ("gloss", "cloth", 0.09), ("sail", "cloth", 0.06), ("wood", "cloth", 0.07), ("wood", "rubber", 0.06), ("deck", "cloth", 0.06), ("deck", "plate", 0.09))}
APART = {"glass", "cabin", "lamp", "sail"}


def even(color):
    """A colour where equal steps look equal."""
    r, g, b, _ = kit.linear(color)
    l, m, s = (np.array(((0.4122, 0.5363, 0.0515), (0.2119, 0.6807, 0.1074), (0.0883, 0.2817, 0.63))) @ (r, g, b)) ** (1 / 3)
    return np.array((0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s))


def unlike(one, other):
    if one[0] != other[0] and (one[0] in APART or other[0] in APART):
        return 1.0 if {one[0], other[0]} != {"glass", "cabin"} else 0.5
    kin = 0.0 if one[0] == other[0] else KIN.get(frozenset((one[0], other[0])), 0.12)
    return math.hypot(np.linalg.norm((even(one[1]) - even(other[1])) * (1, 2.2, 2.2)), kin)


# How much more a colour of thin lines counts than its area says, and a lamp; how much more a loud colour than a grey; and how
# much more soot, darker than so much.
DRAWN, BRIGHT, LOUD, SOOTY, DARK = 6, 2.5, 6, 2.5, 0.27


def palette(bits):
    """Gathers the looks of a ship into as many as a model has room for, those that differ least and show least first."""
    show = {}
    for bit in bits:
        size = sculpt.areas(bit.points, bit.faces).sum()
        show[bit.look] = show.get(bit.look, 0.0) + size
    stands = {look: look for look in show}
    show = {look: math.sqrt(size) * (DRAWN if look in book.drawn else BRIGHT if look[0] == "lamp" else 1) * (SOOTY if even(look[1])[0] < DARK else 1) * (1 + LOUD * np.linalg.norm(even(look[1])[1:])) for look, size in show.items()}
    while len(show) > sculpt.MOST_SLOTS:
        gone, to = min(((a, b) for a in show for b in show if a != b and show[a] <= show[b]), key=lambda p: unlike(*p) ** 1.3 * show[p[0]])
        show[to] = math.hypot(show[to], show.pop(gone))
        stands = {look: to if one == gone else one for look, one in stands.items()}
    return stands


# ---------- What only the street sees ----------

def ribbon(path, wide, up):
    """A thin strip along a path, lying flat against what faces `up`."""
    path, up = np.asarray(path, float), np.asarray(up, float)
    way = np.gradient(path, axis=0)
    side = sculpt.unit(np.cross(np.broadcast_to(up, path.shape), way)) * (np.broadcast_to(wide, len(path))[:, None] / 2)
    return np.stack([path - side, path + side], 1)


def caulked(hull, color, inset, drop, board):
    """Dark seams between the planks of a deck, bent to its sheer."""
    line = hull.side(lambda t: hull.deck(t))
    pitch = max(board * 1.4, 0.24)
    count = int(hull.beam / 2 / pitch)
    for k in range(-count, count + 1):
        y = (k + 0.5) * pitch
        on = [(x, y, z - drop + 0.05 * (1 - (y / max(w - inset, 1e-3)) ** 2) * min(1, w) + 0.009) for x, w, z in line if w - inset > abs(y) + 0.02]
        if len(on) > 2:
            skin(ribbon(on, 0.018, (0, 0, 1)), color, closed=False)


def on_hull(hull, x, z, out):
    """The place on her port side at `x` and a height."""
    side = hull.side(lambda t: z + 0 * t, out)
    return np.array((x, np.interp(x, side[:, 0], side[:, 1]), z))


def weathered(hull, color, rust, seams=True):
    """Welds, and rust weeping from under the deck edge of a hull of steel plates."""
    rng = random.Random(int(color) + round(hull.long * 10))
    dark, weep = ("plate", kit.blend(color, 0x14161A, 0.34)), ("matt", kit.blend(color, 0x7A3A18, 0.6))
    book.drawn |= {seen_as(dark), seen_as(weep)} if rust > 0.3 else {seen_as(dark)}
    long, free = hull.long, hull.free
    if seams:
        with only(0):
            for x in np.arange(-long * 0.46, long * 0.4, 2.3 if long < 30 else 3.4):
                top = float(hull.deck(hull.at(x))) - free * 0.15
                path = np.array([on_hull(hull, x, z, 0.007) for z in np.linspace(hull.band + free * 0.1, top, 5)])
                for s in (-1, 1):
                    skin(ribbon(path * (1, s, 1), 0.022, (0, s, 0)), dark, closed=False)
            for share in (0.5,) if free < 2.4 else (0.4, 0.68):
                line = hull.side(lambda t: hull.band + (hull.deck(t) - hull.band) * share, 0.007)
                for s in (-1, 1):
                    skin(ribbon(line * (1, s, 1), 0.022, (0, s, 0)), dark, closed=False)
    count = round(long * rust * 1.5)
    with only(0, 1):
        for _ in range(count):
            x, s = rng.uniform(-long * 0.47, long * 0.44), rng.choice((-1, 1))
            top = float(hull.deck(hull.at(x))) - free * rng.choice((0.15, 0.15, 0.45))
            deep = free * rng.uniform(0.2, 0.75)
            path = np.array([on_hull(hull, x, z, 0.012) for z in np.linspace(top, max(top - deep, hull.band), 3)]) * (1, s, 1)
            skin(ribbon(path, np.array((rng.uniform(0.02, 0.06), 0.024, 0.004)), (0, s, 0)), weep, closed=False)


def planked(hull, rows, color, strake):
    """The laps between the planks of a wooden side, each following the sheer between its foot and its top."""
    look = (color[0], kit.blend(color[1], 0x14100C, 0.45))
    height = lambda row: (lambda t: np.asarray(row(t) if callable(row) else row + 0 * t, float))
    low, high = height(rows[0][0]), height(rows[-1][0])
    tall = float((high(hull.t) - low(hull.t))[len(hull.t) // 3])
    count = max(round(tall / strake), 1)
    book.drawn.add(seen_as(look))
    with only(0, 1):
        for k in range(count):
            line = hull.side(lambda t: low(t) + (high(t) - low(t)) * (k + 0.6) / count, 0.006)
            for s in (-1, 1):
                skin(ribbon(line * (1, s, 1), 0.024, (0, s, 0)), look, closed=False)


def weedy(hull, bottom):
    """The green that grows where the water laps."""
    low = lambda t: KEEL + 0 * t
    high = lambda t: 0.07 + 0.03 * np.sin(t * 61) + 0.025 * np.sin(t * 23 + 1)
    hull.strip([(low, 0.006), (high, 0.006)], ("rubber", kit.blend(bottom, 0x2A3322, 0.7)))


class StreetHull:
    """What a `Hull` does otherwise for the street."""

    @staticmethod
    def plating(self, bottom, boot, topsides, trim, rust=0.35):
        original["plating"](self, bottom, boot, topsides, trim, rust)
        weathered(self, topsides, rust)

    @staticmethod
    def rows(self, low, high, count, out=0.0):
        if not callable(low) and low < 0:
            low = KEEL
        return original["rows"](self, low, high, count, out)

    @staticmethod
    def strip(self, rows, color):
        before, book.hull = book.hull, self
        part = original["strip"](self, rows, color)
        book.hull = before
        look = seen_as(color)
        first = rows[0][0]
        if callable(first) and abs(float(np.asarray(first(np.zeros(1))).reshape(-1)[0]) - KEEL) < 1e-6 and look[0] == "plate":
            weedy(self, look[1])
        if color in book.planked and callable(rows[-1][0]) and self.free > 0.5:
            planked(self, rows, color, book.planked[color])
        return part

    @staticmethod
    def belt(self, low, high, out, color):
        with only(0):
            original["belt"](self, low, high, out, color)
            book.shapes[-1].about["firm"] = True
        with only(1, 2):
            self.strip([(lambda t: self.deck(t) + low, max(out, 0.03)), (lambda t: self.deck(t) + high, max(out, 0.03))], color)

    @staticmethod
    def floor(self, color, inset=0.03, drop=0.0):
        original["floor"](self, color, inset, drop)
        book.shapes[-1].about["spread"] = True
        look = seen_as(color)
        if look[0] == "deck":
            seam = ("deck", kit.blend(look[1], 0x1C1410, 0.62))
            book.drawn.add(seen_as(seam))
            with only(0):
                caulked(self, seam, inset, drop, 0.17)


def railing(path, high, color, pitch=0.85, wires=2, thick=0.022):
    book.rail = True
    original["railing"](path, high, color, pitch, wires, thick)
    book.rail = False


def net_heap(x, y, z, long, wide, high, color, floats, seed):
    book.net = kit.blend(color, 0x14201C, 0.38)
    original["net_heap"](x, y, z, long, wide, high, color, floats, seed)


def container(at, long, wide, high, color, rng):
    """A steel box with the folds that show from a quay, and a door with its bars at one end."""
    x, y, z = at
    color = kit.blend(color, 0x6A5A50, rng.uniform(0.05, 0.22))
    # Two shades of every colour are enough, and leave room for the rest of the ship.
    look = ("plate", min(BOX_TINTS, key=lambda c: np.linalg.norm(even(c) - even(color))))
    frame = ("plate", BOX_FRAME)
    for levels, waves, ends in (((0,), 9, 4), ((1,), 5, 0), ((2,), 0, 0)):
        with only(*levels):
            if waves == 0:
                bricks([((x, y, z + high / 2), (long, wide, high))], look)
                continue
            deep = 0.07
            lx, ly = long - 0.18, wide - 0.18
            fold = lambda n: [(k, d) for i in range(n) for k, d in (((i + 0.06) / n, 0), ((i + 0.42) / n, 0), ((i + 0.56) / n, 1), ((i + 0.92) / n, 1))]
            for s in (-1, 1):
                skin([[(x - lx / 2 + u * lx, y + s * (wide / 2 - 0.02 - deep * k), h) for u, k in fold(waves)] for h in (z + 0.1, z + high - 0.1)], look, closed=False, smooth=False, way=(0, s, 0))
                if ends:
                    skin([[(x + s * (long / 2 - 0.02 - deep * k), y - ly / 2 + u * ly, h) for u, k in fold(ends)] for h in (z + 0.1, z + high - 0.1)], look, closed=False, smooth=False, way=(s, 0, 0))
            bricks([((x, y, z + high - 0.06), (lx, ly, 0.04))], look)
            if not ends:
                # From further off its frame is what shows round its sides of a box in the frame's colour.
                bricks([((x, y, z + high / 2 - 0.05), (long - 0.13, wide - 0.2, high - 0.1))], frame)
                bricks([((x + s * (long / 2 - 0.05), y, z + high / 2), (0.04, ly, high - 0.2)) for s in (-1, 1)], look)
                continue
            bars = [((x + a * (long / 2 - 0.05), y + b * (wide / 2 - 0.05), z + high / 2), (0.1, 0.1, high)) for a in (-1, 1) for b in (-1, 1)]
            bars += [((x, y + b * (wide / 2 - 0.04), z + h), (long - 0.2, 0.08, 0.1)) for b in (-1, 1) for h in (0.05, high - 0.05)]
            bars += [((x + a * (long / 2 - 0.04), y, z + h), (0.08, wide - 0.2, 0.1)) for a in (-1, 1) for h in (0.05, high - 0.05)]
            bricks(bars, frame)
            rods([((x + long / 2, y + v * wide, z + 0.12), (x + long / 2, y + v * wide, z + high - 0.12)) for v in (-0.32, -0.12, 0.12, 0.32)], 0.024, ("metal", 0xC8C8C4))


BOX_FRAME = 0x574B45
BOX_TINTS = tuple(kit.blend(c, 0x6A5A50, 0.13) for c in shipyard.BOXES)


def balconies(x0, x1, half, z, high, pitch, rng, deep=0.42):
    """Cabins with a balcony each: doors, some with their curtains drawn, fins between them and one long rail of glass."""
    white, tint = ("gloss", 0xF6F3EA), ("glass", 0x5C8C98)
    count = round((x1 - x0) / pitch)
    step = (x1 - x0) / count
    doors, lit, blinds, fins, seats = [], [], [], [], []
    for i in range(count + 1):
        x = x0 + i * step
        for s in (-1, 1):
            fins.append(((x, s * (half - deep / 2), z + high / 2), (0.05, deep, high)))
            if i == count:
                continue
            mid = x + step / 2
            (lit if rng.random() < 0.5 else doors).append(((mid, s * (half - deep + 0.01), z + high * 0.46), (step * 0.74, 0.05, high * 0.72)))
            if rng.random() < 0.4:
                side = rng.choice((-1, 1))
                blinds.append(((mid + side * step * 0.2, s * (half - deep + 0.022), z + high * 0.46), (step * 0.3, 0.05, high * 0.7)))
            if rng.random() < 0.3:
                seats.append(((mid + rng.uniform(-0.1, 0.1), s * (half - deep * 0.45), z + 0.12), (0.2, 0.18, 0.16)))
    glass = shipyard.GLASS
    long, middle = x1 - x0, (x0 + x1) / 2
    with only(0, 1):
        for rows, look in ((doors, ("glass", glass)), (lit, ("cabin", glass))):
            book.note("flats", look, entries=rows)
        book.note("fins", white, entries=fins)
    with only(0):
        book.note("flats", ("cloth", 0xE4D6BC), entries=blinds)
        bricks(seats, ("wood", 0x9A6A3E))
    with only(2):
        bricks([((middle, s * (half - deep + 0.01), z + high * 0.46), (long, 0.05, high * 0.72)) for s in (-1, 1)], ("cabin", glass))
    bricks([((middle, s * half, z + high * 0.21), (long, 0.03, high * 0.34)) for s in (-1, 1)], tint)
    bricks([((middle, s * half, z + high * 0.41), (long, 0.06, 0.05)) for s in (-1, 1)], white)


def pots(hull, x0, x1, z, rng):
    """Wire pots stacked on the stern: their mesh near by, and only their bulk from further off."""
    tones, wires = (0xD8B23A, 0x3E8A6A, 0xC8C4B8), [[], [], []]
    for i, x in enumerate(np.arange(x0 + 0.5, x1, 0.98)):
        for j, y in enumerate((-1.25, 0.0, 1.25)):
            for k in range(rng.choice((2, 3, 3)) if x < x1 - 0.9 else 1):
                cx, cy, cz, tone = x + rng.uniform(-0.04, 0.04), y + rng.uniform(-0.05, 0.05), z + 0.02 + k * 0.53, (i + j + k) % 3
                lx, ly, lz = 0.45, 0.58, 0.5
                lines = wires[tone]
                for u in np.linspace(-1, 1, 5):
                    lines += [((cx + u * lx, cy - ly, cz), (cx + u * lx, cy - ly, cz + lz)), ((cx + u * lx, cy + ly, cz), (cx + u * lx, cy + ly, cz + lz)), ((cx + u * lx, cy - ly, cz + lz), (cx + u * lx, cy + ly, cz + lz))]
                for u in np.linspace(-1, 1, 6)[1:-1]:
                    lines += [((cx - lx, cy + u * ly, cz), (cx - lx, cy + u * ly, cz + lz)), ((cx + lx, cy + u * ly, cz), (cx + lx, cy + u * ly, cz + lz)), ((cx - lx, cy + u * ly, cz + lz), (cx + lx, cy + u * ly, cz + lz))]
                for h in (0.0, 0.17, 0.33, lz):
                    lines += [((cx - lx, cy + s * ly, cz + h), (cx + lx, cy + s * ly, cz + h)) for s in (-1, 1)] + [((cx + s * lx, cy - ly, cz + h), (cx + s * lx, cy + ly, cz + h)) for s in (-1, 1)]
                with only(0):
                    box((cx, cy, cz + 0.2), (0.7, 0.8, 0.36), ("rubber", 0x2A2622), 0)
                with only(1, 2):
                    box((cx, cy, cz + 0.24), (0.88, 1.14, 0.47), ("net", kit.blend(0x2A2622, tones[tone], 0.55)), 0)
    with only(0):
        for lines, tone in zip(wires, tones):
            if lines:
                rods(lines, 0.013, ("matt", tone), 4)


def dredges():
    """The scalloper's bags of rings and her heap of shells, whole, for when their pieces are too small to be told apart."""
    fd = boats.DREDGER.free
    with only(1, 2):
        for s in (-1, 1):
            skin([[(-1.7 + u * 0.92, s * (2.76 + 0.02 * math.sin(u * 7)), fd + 0.84 - v * 0.9) for u in np.linspace(-1, 1, 5)] for v in (0, 0.5, 1)], ("metal", 0x574D45), closed=False)
        skin([[(-4.1 + x, y, fd + 0.13 + 0.62 * (1 - (x / 1.05) ** 2) * (1 - (y / 1.45) ** 2)) for y in np.linspace(-1.2, 1.2, 9)] for x in np.linspace(-0.9, 0.9, 7)], ("matt", 0xD9AF98), closed=False)


def sprayhood():
    """The sloop's hood brought down under her boom, and closed in front with canvas and a clear window sewn into it."""
    base, blue, low = boats.SLOOP.free + 0.86, ("cloth", 0x234E7A), 0.56
    hood = next(shape for shape in book.shapes if shape.kind == "grid" and shape.look == seen_as(blue))
    hood.about["points"][..., 2] = base + (hood.about["points"][..., 2] - base) * low
    first, last = hood.about["points"][0], hood.about["points"][-1]
    ahead = lambda share, out=0.0: [(x + 0.4 * (1 - share) + out, y * (1 + 0.03 * (1 - share)), base - 0.05 + (z - base + 0.05) * share) for x, y, z in first]
    skin([ahead(share) for share in (0.0, 0.5, 1.0)], blue, closed=False)
    skin([[(x, y * 0.78, z) for x, y, z in ahead(share, 0.025)] for share in (0.25, 0.8)], ("glass", 0x5C7078), closed=False)
    tube(last, 0.028, ("metal", 0xC8CCCE), smooth=False)
    # Her side windows bent to the coachroof, which they would dip into, and boards across the way down.
    hull, fd = boats.SLOOP, boats.SLOOP.free
    dark, teak = ("glass", 0x1A2430), ("gloss", 0x9A6A3C)
    book.shapes[:] = [shape for shape in book.shapes if not (shape.kind == "grid" and shape.look == seen_as(dark))]
    at = (-2.3, -0.6, 1.0, 2.0)
    turns = np.linspace(0, math.pi / 2, 13)
    # As sloop() bends the coachroof from its walls to its crown.
    wall, up = np.where(np.cos(turns) < 0.96, np.cos(turns), 1.0), np.sin(turns) ** 0.42
    for s in (-1, 1):
        rows = []
        for share in (0.0, 0.5, 1.0):
            row = []
            for x in np.linspace(-1.9, 1.45, 12):
                half, high = np.interp(x, at, (1.12, 1.14, 1.0, 0.78)), np.interp(x, at, (0.92, 0.95, 0.9, 0.72))
                z = 0.4 + 0.22 * share * min(1, (1.75 - x) / 1.2)
                row.append((x, s * (half * np.interp(z / high, up, wall) + 0.022), np.interp(x, at, [boats.on_deck(hull, k) for k in at]) + z + 0.008))
            rows.append(row)
        skin(rows, dark, closed=False)
    bricks([((-2.34, 0, fd + 0.42 - 0.21 * k), (0.05, 0.62, 0.19)) for k in range(2)] + [((-2.34, 0, fd + 0.63), (0.05, 0.62, 0.19))], teak)
    bricks([((-2.35, s * 0.34, fd + 0.4), (0.07, 0.06, 0.8)) for s in (-1, 1)] + [((-2.0, 0, fd + 0.97), (0.9, 0.7, 0.06))], teak)


def saloon():
    """Lights behind some of the steamer's arched windows, which are built one by one."""
    rng, dark = random.Random(5), seen_as(("glass", shipyard.GLASS))
    for shape in book.shapes:
        if shape.kind == "grid" and shape.look == dark and rng.random() < 0.65:
            shape.look = ("cabin", dark[1])


# What some ships need besides.
MORE = {"scalloper": dredges, "sloop": sprayhood, "steamer": saloon}
SAME = {"rods": rods, "bricks": bricks, "limbs": limbs, "turned": turned, "ball": ball, "box": box, "drum": drum, "loft": loft, "paint": paint, "skin": skin, "slab": slab, "solid": solid, "torus": torus, "tube": tube, "Look": Pretend, "Glazing": Glazing, "plated": plated, "decking": decking, "railing": railing, "container": container, "balconies": balconies, "net_heap": net_heap, "pots": pots, "white_paint": lambda streaks=0.3: ("plate", 0xF4F0E4), "canvas": lambda color, panel=0.95, through=0.32: ("sail", color), "clinker": clinker}
HULLS = ("plating", "rows", "strip", "belt", "floor")
original = {"railing": shipyard.railing, "net_heap": boats.net_heap, **{name: getattr(Hull, name) for name in HULLS}}


def flat_entries(kind, entries, level):
    """Doors and fins of a wall of cabins: only the face that is looked at, and both sides of a fin."""
    out = []
    for (x, y, z), (w, d, h) in entries:
        s = math.copysign(1, y)
        if kind == "flats":
            face = y + s * d / 2
            out.append(quad([(x - w / 2, face, z - h / 2), (x + w / 2, face, z - h / 2), (x + w / 2, face, z + h / 2), (x - w / 2, face, z + h / 2)], (0, s, 0)))
        else:
            for way in (-1, 1) if level == 0 else (1,):
                p = x + way * w / 2 * (level == 0)
                out.append(quad([(p, y - d / 2, z - h / 2), (p, y + d / 2, z - h / 2), (p, y + d / 2, z + h / 2), (p, y - d / 2, z + h / 2)], (way, 0, 0)))
            if level == 0:
                out.append(quad([(x - w / 2, y + s * d / 2, z - h / 2), (x + w / 2, y + s * d / 2, z - h / 2), (x + w / 2, y + s * d / 2, z + h / 2), (x - w / 2, y + s * d / 2, z + h / 2)], (0, s, 0)))
    return joined(out)


plain_shaped = shaped


def shaped(shape, detail, level, crowd):  # noqa: F811
    if shape.kind in ("flats", "fins"):
        return flat_entries(shape.kind, shape.about["entries"], level), True
    return plain_shaped(shape, detail, level, crowd)


@contextmanager
def noted():
    """The shipyard's builders write down what they build meanwhile."""
    kept = [(module, name, getattr(module, name)) for module in (shipyard, boats) for name in SAME if hasattr(module, name)]
    kept += [(Hull, name, original[name]) for name in HULLS]
    for module, name, _ in kept:
        setattr(module, name, getattr(StreetHull, name) if module is Hull else SAME[name])
    try:
        yield
    finally:
        for module, name, was in kept:
            setattr(module, name, was)


# ---------- Shade ----------

# How many rays tell how open a point lies, and how many in a quick bake; and how far into the faces beside it that is asked.
RAYS, FEW, INTO = 48, 12, 0.3
measured, asked_at, opened = sculpt.openness, {}, {}


def inside_faces(points, faces):
    """For every point two places a little way into the largest faces it is a corner of: what touches a wide face only at its
    edge would darken all of it if that were asked at its corners."""
    corners = points[faces]
    size = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    inner = corners + (corners.mean(1)[:, None] - corners) * INTO
    first, second = points.copy(), points.copy()
    most, next_ = np.zeros(len(points)), np.zeros(len(points))
    for f in np.argsort(size):
        for k, v in enumerate(faces[f]):
            second[v], next_[v] = first[v], most[v]
            first[v], most[v] = inner[f, k], size[f]
    lone = next_ < most * 0.2
    second[lone] = first[lone]
    return first, second


def open_inside(points, facing, blocks, rays=RAYS, reach=sculpt.REACH, floor=None):
    """`sculpt.openness`, asked a little way into the faces round each point."""
    out = np.mean([measured(place, facing, blocks, rays, reach, floor) for place in asked_at.get(id(points), (points,))], 0)
    least = opened.get(id(points), 0.0)
    return least + (1 - least) * out


# ---------- Baking ----------

def pieces_of(name, budget):
    """The ship's pieces for each level of detail, with their looks still their own."""
    alike = {}
    for shape in book.shapes:
        alike[(shape.kind, shape.look[0])] = alike.get((shape.kind, shape.look[0]), 0) + 1
    levels = []
    for level, detail in enumerate(DETAILS):
        shapes = [s for s in book.shapes if level in s.levels]
        share = 0.8
        for _ in range(16):
            bits = [made(s, detail, level, level > 0 and s.kind in ("ball", "ring") and alike[(s.kind, s.look[0])] > CROWD) for s in shapes]
            bits = [b for b in bits if b is not None]
            every = sum(len(b.faces) for b in bits)
            count = every * share
            # How many of them can be seen is only looked at once they are few enough by the last count of it.
            if count <= budget[level] * 1.04:
                bits = in_view(bits)
                count = sum(len(b.faces) for b in bits)
                share = count / every
                if count <= budget[level] * 1.08:
                    break
            grow = min(max((count / budget[level]) ** 0.6, 1.05), 1.4)
            detail = replace(detail, off=detail.off * grow, least=max(detail.least, 0.03) * grow**0.5, narrow=detail.narrow * grow**0.8, thin=detail.thin * (grow if level else 1), short=max(detail.short, 0.02) * grow)
        else:
            bits = in_view(bits)
            count = sum(len(b.faces) for b in bits)
        kinds = {}
        for s in shapes:
            b = made(s, detail, level, False)
            if b is not None:
                kinds[f"{s.kind} {s.look[0]}"] = kinds.get(f"{s.kind} {s.look[0]}", 0) + len(b.faces)
        print(f"  level {level}: {count} triangles, off {detail.off:.3f};", ", ".join(f"{k} {v}" for k, v in sorted(kinds.items(), key=lambda p: -p[1])[:9]), flush=True)
        levels.append(bits)
    return levels


# How far out of the plating a name is painted, so that it does not sink into the plainer hull of a boat further off.
CLEAR = 0.045


def told(name, hull):
    """What the game has to know of a hull, in tiles: her waterline, and the band on her bow where a name goes."""
    line = hull.side(lambda t: 0 * t)
    keep = simplified(line, 0.05)
    print(f"  waterline '{name}': [{', '.join(f'[{x / K:.3f}, {w / K:.3f}]' for x, w, _ in keep)}],")
    if hull.long == 1.7 * K:
        rows = []
        for x in np.linspace(-0.2, 0.6, 17) * K:
            t = hull.at(x)
            low = hull.free * 0.46 + hull.sheer * max(0.0, 2 * t - 1) ** 2 * 0.6
            ends = [on_hull(hull, x, z, CLEAR) for z in (low, low + 2.7 * ART)]
            rows.append([x / K, *(v / K for p in ends for v in (p[1], p[2]))])
        print(f"  bow '{name}': [{', '.join('[' + ', '.join(f'{v:.3f}' for v in row) + ']' for row in rows)}],")


def ship(name, quick=False):
    """Builds one ship and writes its model."""
    global book
    kit.reset()
    hull_steps.clear()
    asked_at.clear()
    opened.clear()
    sculpt.openness = open_inside
    book = Book()
    build, hull = SHIPS[name]
    with noted():
        build()
        if name in MORE:
            MORE[name]()
    bpy.context.view_layer.update()
    levels = pieces_of(name, LONG.get(name, LARGE if name in shipyard.SHIPS else SMALL))
    stands = palette([b for bits in levels for b in bits])
    slots = {to: f"{to[0]}-{to[1]:06x}" for to in dict.fromkeys(stands.values())}
    by_level, lines = [], set()
    for bits in levels:
        groups = {}
        for bit in bits:
            groups.setdefault((stands[bit.look], bit.thin, bit.open), []).append(bit)
        made_ = []
        for (look, thin, least), mine in groups.items():
            points, faces, facing = joined([(b.points, b.faces, b.facing) for b in mine])
            made_.append(sculpt.Piece(slots[look], points / K, faces, facing[faces], facings=[facing]))
            asked_at[id(made_[-1].points)] = inside_faces(made_[-1].points, faces)
            opened[id(made_[-1].points)] = least
            if thin:
                lines.add(id(made_[-1]))
        by_level.append(made_)
    open_inside.__defaults__ = (FEW if quick else RAYS, sculpt.REACH, None)
    size = street.write(f"ship-{name}", by_level, (1, 1, 1), list(slots.values()), bones=("root",), floor=0.0, shades=lambda p: id(p) not in lines)
    print(f"  {len(set(stands))} looks as {' '.join(slots.values())}")
    told(name, hull)
    return size


def main():
    kit._seat = True
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    quick = "--quick" in names
    names = [name for name in names if name != "--quick"]
    unknown = [name for name in names if name not in SHIPS]
    if unknown:
        raise SystemExit(f"nothing called {', '.join(unknown)}")
    print(f"{sum(ship(name, quick) for name in names or SHIPS) / 1024:.0f} KB in all")


if __name__ == "__main__":
    main()
