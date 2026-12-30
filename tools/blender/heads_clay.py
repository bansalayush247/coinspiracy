"""Clay for everything on a head: shapes told by how far a point is from their surface, melted together and then skinned.

All of it is measured in millimetres of a real head, x ahead, y to the left and z up, from the level of the eyes on the
line through the middle of the skull; `to_kit` puts that where `rig` has the head. Faces, hair, hats and glasses share it.
"""
import math

import numpy as np

import sculpt

# How large a millimetre is in kit units, and where the eye line's middle lies.
MM = 0.00145
AT = np.array((0.012, 0.0, 1.73))
BONES = ("head",)


def to_kit(points):
    """Millimetres on the head as kit units."""
    return np.asarray(points, float) * MM + AT


def from_kit(points):
    """Kit units as millimetres on the head."""
    return (np.asarray(points, float) - AT) / MM


def mix(a, b, t):
    return a + (b - a) * t


def step(low, high, v):
    """0 below `low`, 1 above `high`, easing between them."""
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smin(a, b, k):
    """Two shapes as one, melted together over about `k`."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    """What two shapes share; with the second turned inside out, the first with the second cut away."""
    return -smin(-a, -b, k)


def turn(degrees, axis):
    """The matrix of a turn about x, y or z."""
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    return {
        "x": np.array(((1, 0, 0), (0, c, -s), (0, s, c))),
        "y": np.array(((c, 0, s), (0, 1, 0), (-s, 0, c))),
        "z": np.array(((c, -s, 0), (s, c, 0), (0, 0, 1))),
    }[axis]


def egg(p, at, radii, by=None):
    """An ellipsoid, turned by the matrix `by`."""
    d = p - np.asarray(at, p.dtype)
    if by is not None:
        d = d @ np.asarray(by, p.dtype)
    r = np.asarray(radii, p.dtype)
    k = np.linalg.norm(d / r, axis=-1)
    return k * (k - 1) / np.maximum(np.linalg.norm(d / (r * r), axis=-1), 1e-6)


def limb(p, a, b, ra, rb):
    """A stick from `a` to `b`, as thick as `ra` at one end and `rb` at the other."""
    a, b = np.asarray(a, p.dtype), np.asarray(b, p.dtype)
    along = b - a
    t = np.clip((p - a) @ along / (along @ along), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * along, axis=-1) - (ra + (rb - ra) * t)


def rope(p, points, radii):
    """A bent stick through several points."""
    out = None
    for a, b, ra, rb in zip(points, points[1:], radii, radii[1:]):
        one = limb(p, a, b, ra, rb)
        out = one if out is None else np.minimum(out, one)
    return out


def uphill(shape, points, reach=0.6):
    """The way straight out of a shape at each point."""
    return unit(np.stack([shape(points + d) - shape(points - d) for d in np.eye(3) * reach], -1))


def onto(shape, points, off=0.0, tries=8):
    """Points moved straight to where a shape's surface is, or `off` above it."""
    points = np.array(points, float)
    for _ in range(tries):
        points -= (shape(points) - off)[:, None] * uphill(shape, points)
    return points


def curve(points, count):
    """A smooth line through a few points, in `count` steps."""
    points = np.asarray(points, float)
    knots = np.linspace(0, 1, len(points))
    at = np.linspace(0, 1, count)
    k = np.clip(np.searchsorted(knots, at, side="right") - 1, 0, len(points) - 2)
    t = ((at - knots[k]) * (len(points) - 1))[:, None]
    p1, p2 = points[k], points[k + 1]
    p0 = np.where(k[:, None] > 0, points[np.maximum(k - 1, 0)], 2 * p1 - p2)
    p3 = np.where(k[:, None] < len(points) - 2, points[np.minimum(k + 2, len(points) - 1)], 2 * p2 - p1)
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2 + (3 * p1 - p0 - 3 * p2 + p3) * t**3)


class Block:
    """A block of clay: how far every point of a grid is from the surface, to be shaped and then skinned."""

    def __init__(self, low, high, size):
        self.low, self.size = np.asarray(low, np.float32), float(size)
        self.count = np.ceil((np.asarray(high) - np.asarray(low)) / size).astype(int) + 1
        self.far = np.full(self.count, 1e3, np.float32)

    def points(self, where=(slice(None),) * 3):
        """Where the grid's points are, (..., 3)."""
        axes = [self.low[k] + self.size * np.arange(self.count[k], dtype=np.float32)[where[k]] for k in range(3)]
        return np.stack(np.meshgrid(*axes, indexing="ij"), -1)

    def around(self, low, high):
        """The part of the grid within a box, or None."""
        a = np.clip(np.floor((np.asarray(low) - self.low) / self.size).astype(int), 0, self.count - 1)
        b = np.clip(np.ceil((np.asarray(high) - self.low) / self.size).astype(int) + 1, 1, self.count)
        return None if np.any(b - a < 2) else tuple(slice(x, y) for x, y in zip(a, b))

    def add(self, shape, low=None, high=None, k=0.0):
        """Melts a shape in, given as a function of points; only within a box, if it is known to stay there."""
        where = (slice(None),) * 3 if low is None else self.around(low, high)
        if where is None:
            return self
        new = shape(self.points(where)).astype(np.float32)
        old = self.far[where]
        self.far[where] = np.minimum(old, new) if k <= 0 else smin(old, new, k)
        return self

    def skin(self, inside=0.0):
        """The surface as points, faces and the facing of each point."""
        f = self.far - inside
        below = f < 0
        n = self.count
        cells = np.zeros(n - 1, bool)
        sums, hits = np.zeros((*(n - 1), 3), np.float32), np.zeros(n - 1, np.float32)
        corner = lambda dx, dy, dz: tuple(slice(d, m - 1 + d) for d, m in zip((dx, dy, dz), n))
        for axis in range(3):
            for i in (0, 1):
                for j in (0, 1):
                    a = [i, j]
                    a.insert(axis, 0)
                    b = list(a)
                    b[axis] = 1
                    fa, fb = f[corner(*a)], f[corner(*b)]
                    cross = below[corner(*a)] != below[corner(*b)]
                    t = np.where(cross, fa / np.where(cross, fa - fb, 1), 0)
                    for k in range(3):
                        sums[..., k] += cross * (t if k == axis else a[k])
                    hits += cross
                    cells |= cross
        number = np.full(n - 1, -1, np.int64)
        number[cells] = np.arange(cells.sum())
        at = np.argwhere(cells)
        points = self.low + self.size * (at + sums[cells] / hits[cells][:, None])
        faces = []
        for axis in range(3):
            u, v = [k for k in range(3) if k != axis]
            here, there = [slice(1, m - 1) for m in n], [slice(1, m - 1) for m in n]
            here[axis], there[axis] = slice(0, n[axis] - 1), slice(1, n[axis])
            cross = below[tuple(here)] != below[tuple(there)]
            spots = np.argwhere(cross)
            spots[:, u] += 1
            spots[:, v] += 1
            out = below[tuple(here)][cross]
            around = []
            for du, dv in ((1, 1), (0, 1), (0, 0), (1, 0)):
                c = spots.copy()
                c[:, u] -= du
                c[:, v] -= dv
                around.append(number[c[:, 0], c[:, 1], c[:, 2]])
            quads = np.stack(around, -1)
            flip = out if axis != 1 else ~out
            quads[~flip] = quads[~flip][:, ::-1]
            faces.append(quads)
        faces = np.concatenate(faces)
        faces = np.concatenate([faces[:, (0, 1, 2)], faces[:, (0, 2, 3)]])
        return points.astype(float), faces, self.facing(points)

    def softer(self, close=0.0):
        """The same clay with its finest cracks and holes gone; `close` lets it swell into them, in millimetres."""
        f = np.clip(self.far, -2.5 * self.size, 2.5 * self.size)
        for axis in range(3):
            g = np.moveaxis(f, axis, 0)
            new = g.copy()
            new[1:-1] = (g[:-2] + 2 * g[1:-1] + g[2:]) / 4
            f = np.moveaxis(new, 0, axis)
        out = Block.__new__(Block)
        out.low, out.size, out.count, out.far = self.low, self.size, self.count, f - close
        return out

    def coarser(self, close=0.0):
        """The same clay on a grid half as fine."""
        soft = self.softer(close)
        out = Block.__new__(Block)
        out.low, out.size, out.far = soft.low, soft.size * 2, soft.far[::2, ::2, ::2]
        out.count = np.array(out.far.shape)
        return out

    def value(self, points, field=None):
        """How far points between the grid's are from the surface."""
        field = self.far if field is None else field
        q = np.clip((np.asarray(points) - self.low) / self.size, 0, self.count - 1.001)
        c = q.astype(int)
        t = q - c
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = np.abs(1 - dx - t[:, 0]) * np.abs(1 - dy - t[:, 1]) * np.abs(1 - dz - t[:, 2])
                    out = out + w * field[c[:, 0] + dx, c[:, 1] + dy, c[:, 2] + dz]
        return out

    def facing(self, points):
        """Which way the surface faces at points on it."""
        off = self.size * 0.75
        return unit(np.stack([self.value(points + d) - self.value(points - d) for d in np.eye(3) * off], -1))


def trimmed(points, faces, facing, keep):
    """The faces of which any corner is to be kept, and only the points they use."""
    faces = faces[keep[faces].any(1)]
    used, small = np.unique(faces, return_inverse=True)
    return points[used], small.reshape(-1, 3), facing[used]


def piece(slot, points, faces, facing=None, **more):
    """Shapes in millimetres as part of a model that follows the head."""
    points = to_kit(points)
    facing = sculpt.smooth_facing(points, faces) if facing is None else facing
    corners = facing[faces] if facing.ndim == 2 else facing
    return sculpt.Piece(slot, points, faces, corners, BONES, **more)


def islands(points, faces):
    """For every face, which of the separate parts of the surface it belongs to."""
    mark = np.arange(len(points))
    while True:
        low = mark[faces].min(1)
        new = mark.copy()
        np.minimum.at(new, faces.reshape(-1), np.repeat(low, 3))
        new = new[new]
        if np.array_equal(new, mark):
            return np.unique(mark[faces[:, 0]], return_inverse=True)[1]
        mark = new


# Parts with fewer faces than this are crumbs.
CRUMB = 70


def cleaned(block, keep, crumb):
    """The surface of a block without crumbs, bubbles inside it, and the faces `keep` is false for."""
    points, faces, facing = block.skin()
    part = islands(points, faces)
    a, b, c = (points[faces[:, k]] for k in range(3))
    holds = np.bincount(part, np.einsum("nk,nk->n", a, np.cross(b, c)))
    good = (holds > 0) & (np.bincount(part) >= crumb)
    points, faces, facing = trimmed(points, faces[good[part]], facing, np.ones(len(points), bool))
    if keep is None:
        return points, faces, facing
    points, faces, facing = trimmed(points, faces, facing, keep(points))
    part = islands(points, faces)
    return trimmed(points, faces[(np.bincount(part) >= crumb)[part]], facing, np.ones(len(points), bool))


def molded(slot, block, keep=None, tangled=False, **more):
    """A block of clay as part of a model. A `tangled` one, full of gaps, is cut anew and simpler for every level of detail."""
    whole = piece(slot, *cleaned(block, keep, CRUMB), **more)
    if tangled:
        near = block.softer(0.25)
        half = near.coarser(0.6)
        far = half.coarser(1.0)
        whole.levels = [piece(slot, *cleaned(each, keep, crumb), **more) for each, crumb in ((near, CRUMB), (half, CRUMB // 2), (far, CRUMB // 4))]
    return whole


# How many of the file's own steps a place is rounded to, so that the numbers pack well: a third of a millimetre.
COARSE = 8
_step = 1.0


def compact(pieces):
    """Has the models written from here on thinned for a small file: places rounded, and each face next to the last."""
    global _step
    _step = max(float(np.abs(p.points).max()) for p in pieces) * 1.02 / 32767 * COARSE
    sculpt.thinned = _thinned


_plainly_thinned = sculpt.thinned


def _thinned(part, keep):
    points, faces = _plainly_thinned(part, keep)
    points = np.round(points / _step) * _step
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    a, b, c = (points[faces[:, k]] for k in range(3))
    faces = faces[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10]
    return points, walked(faces)


def walked(faces):
    """Faces in an order in which each shares an edge with one just before it, and its newest point comes last."""
    sides = {}
    for f, (a, b, c) in enumerate(faces.tolist()):
        for edge in ((a, b), (b, c), (c, a)):
            sides.setdefault((min(edge), max(edge)), []).append(f)
    lists = faces.tolist()
    left, known, out, trail = set(range(len(lists))), {}, [], []
    start = 0
    while left:
        now = None
        while trail and now is None:
            a, b, c = lists[trail[-1]]
            near = [f for edge in ((a, b), (b, c), (c, a)) for f in sides[(min(edge), max(edge))] if f in left]
            if near:
                now = max(near, key=lambda f: sum(known.get(v, -1000) for v in lists[f]))
            else:
                trail.pop()
        if now is None:
            while start not in left:
                start += 1
            now = start
        left.discard(now)
        trail.append(now)
        face = lists[now]
        turns = [face[k:] + face[:k] for k in range(3)]
        count = len(known)
        face = min(turns, key=lambda t: (known.get(t[2], count), -known.get(t[0], count)), default=face) if all(v in known for v in face) else max(turns, key=lambda t: (t[2] not in known, known.get(t[0], count)))
        for v in face:
            known.setdefault(v, len(known))
        out.append(face)
    return np.array(out)
