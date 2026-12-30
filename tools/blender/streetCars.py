"""Bakes the city's cars, and whoever drives them, for the 3D street view.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/streetCars.py -- [style ...] [driver] [driver-bare]

The bodies are those of cars.py, which the view from above is photographed from. What only shows from the pavement is made
here: tyres with a tread, rims with brakes behind them, number plates that can be read, lamps with their insides, a lining
under the roof, and a driver with a hood, sleeves and hands. Each body becomes `car-STYLE.bin`, its slots coloured by
`apps/client/src/drive/vehicles.ts`. Its wheels are bones: `left` and `right` steer and roll, `rear` rolls.

The helpers here that sort, thin and write what was built are streetShips.py's too.
"""
import math
import sys
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.geometry import delaunay_2d_cdt  # noqa: E402

import cars  # noqa: E402
import kit  # noqa: E402
import sculpt  # noqa: E402

Z = cars.Z
BONES = ("root", "left", "right", "rear")
# Triangles of each level of detail.
LEVELS = (14500, 4000, 900)
LONG_LEVELS = (18000, 5000, 1200)
DRIVER_LEVELS = (2400, 800, 240)
# How many ways each face is looked away from to tell whether anything can see it.
GLANCES = 26
# How much of the triangles each slot is worth against its area: small bright things are looked at more than floors are.
WORTH = {"paint": 1.0, "pane": 0.35, "gloss": 0.7, "inside": 0.16, "lining": 0.1, "seat": 0.3, "chrome": 3.2, "alloy": 2.0, "lamp": 3.0, "led": 2.4, "tail": 2.4, "amberL": 2.5, "amberR": 2.5, "trim": 1.0, "seam": 2.2, "extra": 0.6, "wood": 1.4, "rope": 1.4, "sign": 2.0}
SMALL = 1.0
# Slots whose large parts shade what is near them; small bright things would leave smudges on the paint.
SHADES = ("paint", "inside", "rubber", "seat")
# Slots that are looked through.
CLEAR = ("pane",)
# Parts smaller than this are left out of a level of detail, and those of more faces are thinned for it.
SEEN, FEW = (0.0, 0.045, 0.2), (420, 110, 30)
# More than any worth that is shared out: a piece that keeps every triangle it has.
WHOLE = 1e6


# ---------- Sorting and writing what was built ----------

def tag(parts, **marks):
    """Marks parts with the `bone` they follow, the one `level` they are for, that they are kept `whole`, or their `slot`."""
    for part in parts:
        for name, value in marks.items():
            part[name] = value
    return parts


def lean_curves(parts, sides=0, steps=3):
    """Gives pipes no more sides and steps than a street needs."""
    for part in parts:
        if part.type == "CURVE":
            part.data.bevel_resolution = sides
            part.data.resolution_u = steps if part.data.bevel_depth > 0.004 and len(part.data.splines[0].points) < 24 else 1


def merged(pieces):
    """One piece from several that share a slot, a bone and a worth."""
    ends = np.cumsum([0] + [len(p.points) for p in pieces])
    first = pieces[0]
    facings = [np.concatenate([p.facings[0] for p in pieces])] if first.facings else []
    return sculpt.Piece(first.slot, np.concatenate([p.points for p in pieces]), np.concatenate([p.faces + start for p, start in zip(pieces, ends)]), np.concatenate([p.corners for p in pieces]), first.bones, clear=first.clear, worth=first.worth, facings=facings)


def only(piece, keep):
    """The piece with just the faces that `keep` says."""
    used, small = np.unique(piece.faces[keep], return_inverse=True)
    return sculpt.Piece(piece.slot, piece.points[used], small.reshape(-1, 3), piece.corners[keep], piece.bones, clear=piece.clear, worth=piece.worth, facings=[f[used] for f in piece.facings])


def ready(slot, points, faces, facing, bones=("root",)):
    """A piece that is kept as it is, with the way every point faces."""
    points, faces, facing = np.asarray(points, float).reshape(-1, 3), np.asarray(faces, np.int64).reshape(-1, 3), sculpt.unit(np.asarray(facing, float).reshape(-1, 3))
    a, b, c = (points[faces[:, i]] for i in range(3))
    back = np.einsum("nd,nd->n", np.cross(b - a, c - a), facing[faces].sum(1)) < 0
    faces[back] = faces[back][:, ::-1]
    return only(sculpt.Piece(slot, points, faces, facing[faces], bones, clear=slot in CLEAR, facings=[facing]), np.arange(len(faces)))


def in_sight(pieces, floor=0.0, glances=GLANCES):
    """The pieces without the faces nobody outside can ever see, such as what is sunk into the body. Those that are kept as
    they are lose none."""
    solid = [p for p in pieces if not p.clear]
    ends = np.cumsum([0] + [len(p.points) for p in solid])
    blocks = sculpt.tree_of(np.concatenate([p.points for p in solid]), np.concatenate([p.faces + start for p, start in zip(solid, ends)]))
    k = np.arange(glances) + 0.5
    high, turn = 1 - 2 * k / glances, k * math.pi * (1 + 5**0.5)
    ways = np.stack([np.sqrt(1 - high**2) * np.cos(turn), np.sqrt(1 - high**2) * np.sin(turn), high], -1)
    # Nobody looks up from under the ground.
    ways = [Vector(w) for w in ways if w[2] > -0.35]
    out = []
    for piece in pieces:
        if piece.facings:
            out.append(piece)
            continue
        a, b, c = (piece.points[piece.faces[:, i]] for i in range(3))
        cross = np.cross(b - a, c - a)
        area = np.linalg.norm(cross, axis=1)
        facing = cross / np.maximum(area, 1e-12)[:, None]
        middle = (a + b + c) / 3
        keep = np.zeros(len(piece.faces), bool)
        for i in np.nonzero(area > 1e-10)[0]:
            n, m = Vector(facing[i]), Vector(middle[i])
            for w in ways:
                side = n.dot(w)
                if abs(side) < 0.05:
                    continue
                start = m + n * math.copysign(0.0012, side)
                if start.z <= floor and w.z < 0:
                    continue
                if blocks.ray_cast(start, w)[0] is None:
                    keep[i] = True
                    break
        if keep.any():
            out.append(only(piece, keep))
    return out


def sorted_pieces(parts, slot_of, level, worth):
    """What a level is baked from: one piece for each slot, bone and way of being thinned."""
    groups = {}
    for part in parts:
        if part.get("level", level) != level or not part.get("from", 0) <= level <= part.get("to", 9):
            continue
        for piece in sculpt.grab(part, part["slot"] if "slot" in part else slot_of, (part.get("bone", "root"),)):
            whole = bool(part.get("whole", 0))
            piece.clear = piece.slot in CLEAR
            piece.worth = WHOLE if whole else worth.get(piece.slot, SMALL) * part.get("worth", 1.0)
            groups.setdefault((piece.slot, piece.bones, piece.worth), []).append(piece)
    return [merged(group) for group in groups.values()]


# How finely places are told at each level of detail, in tiles.
FINE = (3.5e-4, 7e-4, 1.4e-3)


def walked(faces):
    """An order for triangles in which each shares an edge with one just before it, so that a file says less of them."""
    near = {}
    for i, face in enumerate(faces):
        for k in range(3):
            near.setdefault(frozenset((face[k], face[(k + 1) % 3])), []).append(i)
    beside = [[j for k in range(3) for j in near[frozenset((face[k], face[(k + 1) % 3]))] if j != i] for i, face in enumerate(faces)]
    left, out, trail, start = [True] * len(faces), [], [], 0
    while len(out) < len(faces):
        found = None
        while trail and found is None:
            open_ = [j for j in beside[trail[-1]] if left[j]]
            if open_:
                found = min(open_, key=lambda j: sum(left[k] for k in beside[j]))
            else:
                trail.pop()
        while found is None:
            found = start if left[start] else None
            start += 1
        left[found] = False
        out.append(found)
        trail.append(found)
    return out


def packed(one, grain):
    """The same level of detail in an order, and with places rounded, that take less room."""
    kept = one.solid // 3
    faces = [face for part in (one.faces[:kept].tolist(), one.faces[kept:].tolist()) for face in (part[i] for i in walked(part))]
    known, out = {}, []
    for face in faces:
        # Corners that were met before come first.
        turns = [face[k:] + face[:k] for k in range(3)]
        face = max(turns, key=lambda t: [v in known for v in t])
        out.append([known.setdefault(v, len(known)) for v in face])
    order = np.array(list(known))
    moves = one.moves[:, order].copy()
    moves[..., :3] = np.round(moves[..., :3] / grain) * grain
    return sculpt.Level(one.looks[order], moves, np.array(out), one.solid)


def write(name, by_level, triangles, slots, bones=BONES, floor=0.0, out=sculpt.OUT, shades=None):
    """Like `sculpt.bake`, but every level of detail has pieces of its own, and only those that `shades` picks shade others."""
    if len(slots) > sculpt.MOST_SLOTS:
        raise ValueError(f"{name}: {len(slots)} slots")
    every = np.concatenate([p.points for pieces in by_level for p in pieces])
    step = float(np.abs(every).max()) * 1.02 / 32767
    low, high = every.min(0), every.max(0)
    box = (low[0], -high[1], high[0], -low[1], high[2])
    levels = []
    for pieces, count in zip(by_level, triangles):
        # A share by their triangles, not by their area, leaves none of the whole ones wanting.
        for p in pieces:
            if p.worth >= WHOLE:
                p.worth = WHOLE * len(p.faces) / max(sculpt.areas(p.points, p.faces).sum(), 1e-9)
        solid = [p for p in pieces if not p.clear and (shades is None or shades(p))]
        ends = np.cumsum([0] + [len(p.points) for p in solid])
        blocks = sculpt.tree_of(np.concatenate([p.points for p in solid]), np.concatenate([p.faces + start for p, start in zip(solid, ends)]))
        # Only what may be thinned is thinned to stay within the count.
        kept = sum(len(p.faces) for p in pieces if p.facings or p.worth >= WHOLE)
        count = max(count, kept + min(0.08 * count, sum(len(p.faces) for p in pieces if not p.facings and p.worth < WHOLE)))
        made = sculpt.level(pieces, count, list(slots), list(bones), step, 1, blocks, floor)
        levels.append(packed(made, 2 ** max(round(math.log2(FINE[len(levels)] / step)), 0)))
    data = sculpt.encode(list(slots), list(bones), step, 1, box, levels)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{name}.bin").write_bytes(data)
    print(f"{name}: {' + '.join(str(len(one.faces)) for one in levels)} triangles, {len(slots)} slots, {len(data) / 1024:.0f} KB, box {[round(float(v), 3) for v in box]}", flush=True)
    return len(data)


# ---------- What only the street sees ----------

# The letters on each body's plates.
PLATES = {"sedan": "PC 2140", "hatch": "PC 0831", "suv": "PC 6102", "van": "PC 1971", "pickup": "PC 4094", "taxi": "PC 0021", "bus": "PC 1008"}


class Yard:
    """What the body being built has told of itself: where its driver sits, its skin, its glasshouse, and parts besides."""

    def __init__(self, style="sedan"):
        self.style, self.plates, self.seat, self.body, self.cabin, self.more = style, PLATES.get(style, ""), None, None, None, []


yard = Yard()


# ---------- Surfaces cut along what is set into them ----------

@dataclass
class Mark:
    """Something set into a surface: its outline at a level of detail, its slot, or None for a hole, and how far it stands
    out of the surface."""

    outline: object
    slot: str | None
    high: float = 0.0
    # How far its upper edges look rounded over.
    soft: float = 0.0
    last: int = 2
    # Its middle, its radius, and how much its face is bent out like a lens, or in like a bowl.
    lens: tuple | None = None
    # A band all round the body has no copy of itself beside it.
    band: bool = False


def along(line, most):
    """A closed line with more points on it, none further apart than `most`."""
    line = np.asarray(line, float)
    out = []
    for a, b in zip(line, np.roll(line, -1, 0)):
        n = max(1, math.ceil(np.linalg.norm(b - a) / most))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out)


def crossed(line, rows):
    """A closed line with a point wherever it crosses one of the rows, so that what bends there bends beside it too."""
    out = []
    for a, b in zip(line, np.roll(line, -1, 0)):
        out.append(a)
        if abs(b[1] - a[1]) > 1e-9:
            shares = sorted((row - a[1]) / (b[1] - a[1]) for row in rows)
            out += [a + (b - a) * t for t in shares if 0.08 < t < 0.92]
    return np.array(out)


def within(points, line):
    """Which points lie inside a closed line."""
    x, y = points[:, :1], points[:, 1:2]
    (x0, y0), (x1, y1) = line.T, np.roll(line, -1, 0).T
    level = np.where(y1 == y0, 1e-12, y1 - y0)
    return (((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / level + x0)).sum(1) % 2 == 1


def tiled(rim, free, outlines, clear):
    """Triangles over the flat inside of `rim` that keep to every outline, using the `free` points that lie clear of them:
    the corners, the triangles, and the last outline each lies in, or -1."""
    lines = [rim, *outlines]
    ends = np.cumsum([0] + [len(line) for line in lines])
    edges = [(start + i, start + (i + 1) % len(line)) for start, line in zip(ends, lines) for i in range(len(line))]
    a, b = np.concatenate(lines), np.concatenate([np.roll(line, -1, 0) for line in lines])
    long = np.maximum(((b - a) ** 2).sum(1), 1e-18)
    kept = []
    for p in free:
        t = np.clip(((p - a) * (b - a)).sum(1) / long, 0, 1)
        if (((a + (b - a) * t[:, None] - p) ** 2).sum(1)).min() > clear**2:
            kept.append(p)
    points = np.concatenate([a, np.array(kept).reshape(-1, 2)])
    corners, _, faces, *_ = delaunay_2d_cdt([Vector(p) for p in points.tolist()], edges, [], 0, 1e-6, False)
    corners, faces = np.array([tuple(p) for p in corners]), np.array([f for f in faces if len(f) == 3])
    middle = corners[faces].mean(1)
    faces, middle = faces[within(middle, rim)], middle[within(middle, rim)]
    owner = np.full(len(faces), -1)
    for i, line in enumerate(outlines):
        owner[within(middle, line)] = i
    return corners, faces, owner


def spaced(points, least):
    """The points without those that lie closer than `least` to one before them."""
    held, out = {}, []
    for p in points:
        x, y = int(p[0] // least), int(p[1] // least)
        near = (q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in held.get((x + i, y + j), ()))
        if all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > least**2 for q in near):
            held.setdefault((x, y), []).append(p)
            out.append(p)
    return out


def laid(faces, owner, marks, points, facing, base, flush):
    """Pieces from a tiled surface, one for each slot, with a step wherever a mark stands out of what is round it; and the
    edges it ends at, each with the mark whose hole that is, or None."""
    marks = [*marks, Mark(None, base)]
    count = len(marks)
    owner = owner % count
    high = np.array([0.0 if flush else mark.high for mark in marks])
    used, corner = np.unique(faces * count + owner[:, None], return_inverse=True)
    spot, mine = used // count, used % count
    faced = facing[spot].copy()
    places = points[spot] + facing[spot] * high[mine][:, None]
    for i, mark in enumerate(marks):
        if mark.lens is not None:
            here = mine == i
            middle = places[here].mean(0)
            faced[here] += mark.lens[1] * (places[here] - middle) / mark.lens[0]
    index = {int(key): i for i, key in enumerate(used)}
    sides = {}
    for f, face in enumerate(faces):
        for k in range(3):
            sides.setdefault(tuple(sorted((int(face[k]), int(face[(k + 1) % 3])))), []).append(f)
    steps, ends = {}, []
    middles = points[faces].mean(1)
    for (a, b), near in sides.items():
        slots = [marks[owner[f]].slot for f in near]
        if len(near) == 1 or None in slots:
            if any(slots):
                ends.append((a, b, next((owner[f] for f in near if marks[owner[f]].slot is None), None)))
            continue
        one, two = near
        if abs(high[owner[one]] - high[owner[two]]) < 1e-6:
            continue
        up, down = (one, two) if high[owner[one]] > high[owner[two]] else (two, one)
        # Whatever was set in later owns the step to what it was set into.
        own = max(owner[one], owner[two], key=lambda i: -1 if i == count - 1 else i)
        n = sculpt.unit(facing[a] + facing[b])
        off = sculpt.unit(np.cross(points[b] - points[a], n))
        if off @ (middles[down] - middles[up]) < 0:
            off = -off
        soft = marks[owner[up]].soft
        if soft > 0:
            for v in (a, b):
                faced[index[v * count + owner[up]]] += off * soft
        held = steps.setdefault(marks[own].slot, ([], [], []))
        start = len(held[0])
        held[0].extend([points[a] + facing[a] * high[owner[up]], points[b] + facing[b] * high[owner[up]], points[b] + facing[b] * high[owner[down]], points[a] + facing[a] * high[owner[down]]])
        held[1].extend([off + n * soft, off + n * soft, off, off])
        held[2].extend([(start, start + 1, start + 2), (start, start + 2, start + 3)])
    corner = corner.reshape(-1, 3)
    pieces = []
    for slot in dict.fromkeys(mark.slot for mark in marks if mark.slot is not None):
        here = np.array([marks[i].slot == slot for i in owner])
        if here.any():
            pieces.append(ready(slot, places, corner[here], faced))
    pieces += [ready(slot, at, tris, ways) for slot, (at, ways, tris) in steps.items()]
    return pieces, ends


# How much wider than drawn a line is made at each level of detail, so that it does not break up.
WIDER = (0.75, 1.0, 1.6)


def strip(points, wide, scale):
    """The outline of a line of some width drawn through points."""
    def outline(level):
        line = np.asarray(points, float) * scale
        fine = [line[0]]
        for a, b in zip(line, line[1:]):
            n = max(1, math.ceil(np.linalg.norm(b - a) / GRAIN[level]))
            fine += [a + (b - a) * (k + 1) / n for k in range(n)]
        fine = np.array(fine)
        ways = sculpt.unit(np.diff(fine, axis=0))
        ways = np.concatenate([ways[:1], ways, ways[-1:]])
        square = np.stack([-ways[:, 1], ways[:, 0]], -1)
        mean = sculpt.unit(square[:-1] + square[1:])
        mean = mean * (wide * WIDER[level] / np.maximum((mean * square[1:]).sum(1), 0.5))[:, None]
        return np.concatenate([fine + mean, (fine - mean)[::-1]]) / scale
    return outline


# How far apart the points along an edge are at each level of detail; how far apart columns are and how much the outline
# turns between them; and the rows up the side and over the shoulder.
GRAIN = (0.045, 0.1, 0.26)
# Up close there have to be enough of both to follow the crease and the shoulder, or smooth metal looks dented.
COLUMNS = ((0.038, 6), (0.16, 22), (0.4, 45))
ROWS = ((0.05, 0.1, 0.14, 0.18, 0.22, 0.26, 0.31, 0.38, 0.47, 0.56, 0.61, 0.65, 0.685, 0.72, 0.755, 0.79, 0.84, 0.92), (0.15, 0.5, 0.72, 0.86), (0.22, 0.7))
ROLLED = ((1 / 3, 2 / 3), (0.5,), ())
# How much of the deck, from its rim to its middle, is laid in the same rows as the sides.
COLLAR = {"share": 2 / 15, "tall": 0.2}
# Which rows of the dense deck are kept.
DECK_ROWS = (tuple(range(30, 45)), (33, 36, 39, 44), (36, 44))
# Further out than a wheel arch, the rings of points that its swelling is shown by.
SWOLLEN = ((0.01, 0.022, 0.036, 0.054, 0.08), (0.025, 0.06), ())
# Wheel arches: how much larger than the wheel, how deep, how wide the lip is that is turned in, and how far they swell.
ARCH = {"grow": 1.17, "deep": 0.17, "lip": 0.012, "swell": 0.008, "wide": 0.034}
# How softly the side turns in under itself above the sill, as a share of its height.
TUCKED = {"from": 0.22, "soft": 0.09}
# The upright bars of a grille: how much of their share of it they fill, how far they stop from its rim, and how round.
SLAT = {"wide": 0.52, "short": 0.018, "high": 0.013}
# Whatever stands out further than this is a part of its own, such as a bumper.
PROUD = 0.02
# How far what is set into a body stands out of it, or is sunk into it.
HIGH = {"inside": -0.011, "seam": -0.004, "chrome": 0.004, "alloy": 0.003, "trim": 0.005, "paint": 0.003}
SOFT = {"chrome": 0.8, "alloy": 0.6, "trim": 0.7, "paint": 1.0}


class Shell(cars.Body):
    """The lower body as one skin that everything set into it is cut out of, so that no edge of a lamp or a door frays."""

    def __init__(self, *args, **more):
        self.axles, self.arch, self.marks, self.decked, self.wells = (), 0.0, [], [], []
        super().__init__(*args, **more)
        yard.body = self
        self.tall = float(np.mean(self.high(np.linspace(self.rear, self.front, 9), self.shoulder))) - self.sill
        round_ = float(np.linalg.norm(np.roll(self.pts, -1, 0) - self.pts, axis=1).sum())
        self.scale = np.array([round_ / self.COLUMNS, self.tall])
        self.rolled = self.roll * math.pi / 2 / self.tall
        self.top = 1 + self.rolled + COLLAR["tall"]

    def outward(self, column):
        column = np.asarray(column, float) % self.COLUMNS
        k = np.floor(column).astype(int) % self.COLUMNS
        t = (column - np.floor(column))[..., None]
        return self.out[k] * (1 - t) + self.out[(k + 1) % self.COLUMNS] * t

    def inset(self, f):
        """As in cars.py, turning in above the sill without a fold."""
        under, soft = TUCKED["from"] - f, TUCKED["soft"]
        rounded_ = np.where(under > soft, under, np.clip(under + soft, 0, None) ** 2 / (4 * soft))
        return super().inset(f) + self.tuck * (rounded_ - np.maximum(0, under)) / TUCKED["from"]

    def side(self, column, f, lift=0.0):
        """As in cars.py, with the metal swelling out round the wheels."""
        p = super().side(column, f, lift)
        if self.axles:
            way = self.outward(column)
            # The crease along the side runs out where the swelling takes over from it, and round the corners.
            crease = 0.004 * np.exp(-(((np.asarray(f, float) - 0.72) / 0.05) ** 2))
            p[..., :2] -= way * (crease * (1 - np.abs(way[..., 1]) ** 3))[..., None]
            for axle in self.axles:
                off = np.hypot(p[..., 0] - axle, p[..., 2] - self.radius) - self.arch
                fade = np.clip((self.arch + 0.09 - np.abs(p[..., 0] - axle)) / 0.09, 0, 1)
                push = ARCH["swell"] * np.exp(-((off / ARCH["wide"]) ** 2)) * np.abs(way[..., 1]) ** 4 - crease * np.abs(way[..., 1]) ** 3 * fade * fade * (3 - 2 * fade)
                p[..., :2] += way * push[..., None]
        return p

    def skin(self, c, g):
        """A place on the side, or, where `g` is more than 1, on the roll of the shoulder above it and where the deck begins."""
        p = self.side(c, np.minimum(g, 1.0))
        a = np.clip((g - 1) / self.rolled, 0, 1) * math.pi / 2
        p[..., :2] -= self.outward(c) * (self.roll * (1 - np.cos(a)))[..., None]
        p[..., 2] += self.roll * np.sin(a)
        t = np.maximum(g - 1 - self.rolled, 0) / COLLAR["tall"] * COLLAR["share"]
        spine = np.clip(p[..., 0], self.rear + 0.16, self.front - 0.16)
        u = p[..., 0] + (spine - p[..., 0]) * t
        z = p[..., 2] + (self.high(u, self.crown) + self.roll - p[..., 2]) * (1 - (1 - t) ** 2.4)
        return np.stack([u, p[..., 1] * (1 - t), np.where(t > 0, z, p[..., 2])], -1)

    def facing(self, c, g):
        ahead = self.skin(c + 1.6, g) - self.skin(c - 1.6, g)
        up = self.skin(c, np.minimum(g + 0.012, self.top)) - self.skin(c, np.maximum(g - 0.012, 0))
        n = sculpt.unit(np.cross(ahead, up))
        way = np.concatenate([self.outward(c), np.ones((len(c), 1)) * 0.6], -1)
        return n * np.where((n * way).sum(1) < 0, -1, 1)[:, None]

    def build(self, look):
        part = super().build(look)
        mesh = part.data
        points = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get("co", points)
        self.dense = points.reshape(-1, self.COLUMNS, 3)
        n = self.COLUMNS
        rows = np.arange(29, len(self.dense) - 1)[:, None] * n
        i = np.arange(n)[None]
        a, b, c, d = (rows + i, rows + (i + 1) % n, rows + n + (i + 1) % n, rows + n + i)
        self.deck_faces = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
        flat = self.dense.reshape(-1, 3)
        self.deck_facing = sculpt.smooth_facing(flat, self.deck_faces)
        self.deck_facing *= np.where(self.deck_facing[:, 2:] < 0, -1, 1)
        self.deck_tree = sculpt.tree_of(flat, self.deck_faces)
        part["skip"] = 1
        return part

    def dropped(self, u, v):
        """The place on the deck under (u, v), and which way it faces."""
        at, faced = [], []
        flat = self.dense.reshape(-1, 3)
        for a, b in zip(u, v):
            spot, _, face, _ = self.deck_tree.ray_cast(Vector((float(a), float(b), 2.0)), Vector((0, 0, -1)))
            if spot is None:
                spot, _, face, _ = self.deck_tree.find_nearest(Vector((float(a), float(b), self.sill + self.tall)))
            corners = self.deck_faces[face]
            at.append((a, b, spot.z))
            faced.append(sculpt.within(np.array(spot), *flat[corners]) @ self.deck_facing[corners])
        return np.array(at), sculpt.unit(np.array(faced))

    def mark(self, outline, slot, high=None, last=2, soft=None, lens=None, band=False, deck=False):
        one = Mark(outline, slot, HIGH.get(slot, 0.0) if high is None else high, SOFT.get(slot, 0.0) if soft is None else soft, last, lens, band)
        (self.decked if deck else self.marks).append(one)

    def patch(self, c0, c1, f0, f1, look, lift=0.004, n=(18, 8)):
        slot = slot_of(look.name)
        narrow = abs(c1 - c0) * self.scale[0] < (np.max(f1) - np.min(f0)) * self.scale[1] * 0.55
        if narrow and slot == "chrome":
            # The bars of a grille are slim, and round like pipes.
            middle, half = (c0 + c1) / 2, (c1 - c0) * SLAT["wide"] / 2
            for level, fine in enumerate(((7, 9), (5, 5), (3, 3))):
                yard.more += tag([super(Shell, self).patch(middle - half, middle + half, np.min(f0) + SLAT["short"], np.max(f1) - SLAT["short"], look, SLAT["high"], fine)], level=level, whole=1)
            return None
        if narrow:
            # A narrow upright bar has square ends, and lies a little sunk.
            line = np.array([(c0, np.min(f0)), (c1, np.min(f0)), (c1, np.max(f1)), (c0, np.max(f1))])
            return self.mark(lambda level: line, slot, soft=0.35)
        if lift >= PROUD:
            for level, fine in enumerate(((20, 7), (12, 5), (7, 4))):
                yard.more += tag([super(Shell, self).patch(c0, c1, f0, f1, look, lift, fine)], level=level, whole=1)
            return None
        self.mark(rounded(c0, c1, f0, f1), slot)
        return None

    def seam(self, points, look=None, width=0.0022):
        slot = slot_of(look.name) if look else "seam"
        self.mark(strip(points, width, self.scale), slot, last=1)

    def deck_seam(self, points, look=None, width=0.0022):
        slot = slot_of(look.name) if look else "seam"
        self.mark(strip(points, width, np.ones(2)), slot, last=1, deck=True)

    def columns(self, level):
        """Columns that lie closer together where the outline turns, from one that nothing special happens at, once round."""
        most, turn = COLUMNS[level]
        long = np.linalg.norm(np.roll(self.pts, -1, 0) - self.pts, axis=1)
        bend = np.arccos(np.clip((self.out * np.roll(self.out, -1, 0)).sum(1), -1, 1))
        far = np.concatenate([[0], np.cumsum(long / most + bend / math.radians(turn))])
        start = round(self.column(0.05, False))
        here = np.interp((start + np.arange(self.COLUMNS + 1)) % self.COLUMNS, np.arange(self.COLUMNS + 1), far)
        here = np.where(np.arange(self.COLUMNS + 1) + start >= self.COLUMNS, here + far[-1], here) - far[start]
        return start + np.interp(np.linspace(0, far[-1], math.ceil(far[-1]) + 1), here, np.arange(self.COLUMNS + 1))

    def holes(self, level):
        """The wheel arches' outlines, as marks."""
        return [(self.round_wheel(axle, right, self.arch, level), axle, 1 if right else -1) for axle in self.axles for right in (True, False)]

    def round_wheel(self, axle, right, radius, level):
        """A ring on the side round a wheel's middle."""
        line = []
        for a in np.linspace(0, math.tau, (36, 22, 14)[level], endpoint=False):
            u, z = axle + radius * math.cos(a), self.radius + radius * math.sin(a)
            line.append((self.column(u, right), (z - self.sill) / (float(self.high(u, self.shoulder)) - self.sill)))
        line = np.array(line)
        half, off = self.COLUMNS / 2, line[:, 0] - line[0, 0]
        line[:, 0] += np.where(off > half, -self.COLUMNS, np.where(off < -half, self.COLUMNS, 0))
        return line

    def pieces(self, level):
        """The whole body at a level of detail."""
        columns = self.columns(level)
        top = self.top
        rows = np.array([*ROWS[level], 1.0, *(1 + self.rolled * np.array(ROLLED[level])), 1 + self.rolled, *(1 + self.rolled + COLLAR["tall"] * np.array(ROLLED[level]))])
        rim = np.array([*[(c, 0.0) for c in columns[:-1]], *[(columns[-1], g) for g in (0.0, *rows)], *[(c, top) for c in columns[1:][::-1]], *[(columns[0], g) for g in (top, *rows[::-1])]])
        grid = [(c, g) for c in columns[1:-1] for g in rows]
        free = [p for p in grid if p[1] > 0.8]
        for axle in self.axles:
            for right in (True, False):
                for wide in SWOLLEN[level]:
                    line = self.round_wheel(axle, right, self.arch + wide, 1)
                    free += [(c + shift, g) for c, g in line for shift in (-self.COLUMNS, 0, self.COLUMNS) if columns[0] + 1 < c + shift < columns[-1] - 1 and 0.03 < g < 0.8]
        free = np.array(spaced(np.array(free + grid) * self.scale, COLUMNS[level][0] * 0.38)) / self.scale
        marks, lines = [], []
        for mark in [m for m in self.marks if m.last >= level]:
            line = mark.outline(level) if not mark.band else np.array([*[(c, mark.outline(level)[0]) for c in np.concatenate([[columns[0] - 3], columns[1:-1], [columns[-1] + 3]])], *[(c, mark.outline(level)[1]) for c in np.concatenate([[columns[0] - 3], columns[1:-1], [columns[-1] + 3]])[::-1]]])
            for shift in (0,) if mark.band else (-self.COLUMNS, 0, self.COLUMNS):
                if line[:, 0].max() + shift > columns[0] and line[:, 0].min() + shift < columns[-1]:
                    marks.append(mark)
                    lines.append(line + (shift, 0))
        arches = {}
        for line, axle, side in self.holes(level):
            for shift in (-self.COLUMNS, 0, self.COLUMNS):
                if line[:, 0].max() + shift > columns[0] and line[:, 0].min() + shift < columns[-1]:
                    arches[len(marks)] = (axle, side)
                    marks.append(Mark(None, None))
                    lines.append(line + (shift, 0))
        lines = [crossed(along(line * self.scale, GRAIN[level]), rows[:-1] * self.scale[1]) for line in lines]
        corners, faces, owner = tiled(rim * self.scale, free * self.scale, lines, GRAIN[level] * 0.22)
        c, g = corners[:, 0] / self.scale[0], np.clip(corners[:, 1] / self.scale[1], 0, top)
        points, facing = self.skin(c, g), self.facing(c, g)
        out, ends = laid(faces, owner, marks, points, facing, "paint", level > 0)
        out += self.under(ends, arches, points, facing, g, level)
        edge = np.stack([columns[:-1], np.full(len(columns) - 1, top)], -1)
        return out + self.deck_pieces(level, self.skin(edge[:, 0], edge[:, 1]), self.facing(edge[:, 0], edge[:, 1]))

    def under(self, ends, arches, points, facing, g, level):
        """The hollows the wheels turn in, and the car's underside."""
        lip, dark = ([], [], []), ([], [], [])

        def quad(held, a, b, c, d, faced):
            start = len(held[0])
            held[0].extend([a, b, c, d])
            held[1].extend(faced)
            held[2].extend([(start, start + 1, start + 2), (start, start + 2, start + 3)])

        for a, b, hole in ends:
            p, q = points[a], points[b]
            if hole in arches:
                axle, side = arches[hole]
                middle = np.array((axle, 0, self.radius))
                in_ = np.array((0, -side * 1.0, 0))
                ways = [sculpt.unit((middle - x) * (1, 0, 1)) for x in (p, q)]
                deep = [np.array((x[0], side * (self.half - ARCH["deep"]), x[2])) for x in (p, q)]
                start = [p, q]
                if level == 0:
                    rolled = [p + in_ * ARCH["lip"], q + in_ * ARCH["lip"]]
                    quad(lip, p, q, rolled[1], rolled[0], [ways[0] - in_ * 0.5, ways[1] - in_ * 0.5, ways[1], ways[0]])
                    start = rolled
                quad(dark, start[0], start[1], deep[1], deep[0], [ways[0], ways[1], ways[1], ways[0]])
                hub = np.array((axle, deep[0][1], self.radius))
                quad(dark, deep[0], deep[1], hub, hub, [-in_] * 4)
            elif g[a] < 1e-4 and g[b] < 1e-4:
                far = [x - np.array((*facing_[:2], 0)) * 0.15 for x, facing_ in ((p, sculpt.unit(facing[a] * (1, 1, 0))), (q, sculpt.unit(facing[b] * (1, 1, 0))))]
                quad(dark, p, q, far[1], far[0], [(0, 0, -1)] * 4)
        half = self.half - ARCH["deep"]
        quad(dark, *[np.array((u, v, self.sill)) for u, v in ((self.front - 0.1, -half), (self.front - 0.1, half), (self.rear + 0.1, half), (self.rear + 0.1, -half))], [(0, 0, -1)] * 4)
        return [ready(slot, at, tris, ways) for slot, (at, ways, tris) in (("paint", lip), ("inside", dark)) if at]

    def deck_pieces(self, level, edge, edge_facing):
        """The bonnet, the boot and what lies under the glass, open where the seats and the load are."""
        free = np.concatenate([self.dense[row][:, :2] for row in DECK_ROWS[level]])
        marks = [m for m in self.decked if m.last >= level]
        lines = [m.outline(level) for m in marks]
        foot = yard.cabin.foot(self)[:: (12, 24, 48)[level]]
        free = free[~within(free, foot)]
        free = np.array(spaced(free, COLUMNS[level][0] * 0.85))
        marks.append(Mark(None, "inside"))
        lines.append(foot)
        wells = {}
        for u0, u1, half, z in self.wells:
            wells[len(marks)] = z
            marks.append(Mark(None, None))
            lines.append(np.array([(u0, -half), (u1, -half), (u1, half), (u0, half)]))
        lines = [along(line, GRAIN[level] * 1.6) for line in lines]
        corners, faces, owner = tiled(edge[:, :2], free, lines, GRAIN[level] * 0.4)
        points, facing = self.dropped(corners[:, 0], corners[:, 1])
        for p, n in zip(edge, edge_facing):
            off = ((corners - p[:2]) ** 2).sum(1)
            k = int(np.argmin(off))
            if off[k] < 1e-8:
                points[k], facing[k] = p, n
        out, ends = laid(faces, owner, marks, points, facing, "paint", level > 0)
        at, ways, tris = [], [], []
        for a, b, hole in ends:
            if hole not in wells:
                continue
            u0, u1, half, z = next(w for w in self.wells if w[3] == wells[hole])
            p, q = points[a], points[b]
            way = np.array(((u0 + u1) / 2 - (p[0] + q[0]) / 2, 0, 0) if abs(p[1] - q[1]) > abs(p[0] - q[0]) else (0, -(p[1] + q[1]) / 2, 0))
            start = len(at)
            at += [p, q, (q[0], q[1], z), (p[0], p[1], z)]
            ways += [way] * 4
            tris += [(start, start + 1, start + 2), (start, start + 2, start + 3)]
        for u0, u1, half, z in self.wells:
            start = len(at)
            at += [(u0, -half, z), (u1, -half, z), (u1, half, z), (u0, half, z)]
            ways += [(0, 0, 1)] * 4
            tris += [(start, start + 1, start + 2), (start, start + 2, start + 3)]
        return out + ([ready("inside", at, tris, ways)] if at else [])


def rounded(c0, c1, f0, f1, small=False):
    """The outline that `patch` in cars.py has: rounded at its ends, and as high at each end as it is told. A `small` one
    has fewer points."""
    f0, f1 = np.broadcast_to(f0, 2), np.broadcast_to(f1, 2)

    def outline(level):
        level = min(level + small, 2)
        ts = ((0, 0.03, 0.1, 0.25, 0.5, 0.75, 0.9, 0.97, 1), (0, 0.06, 0.25, 0.75, 0.94, 1), (0, 0.1, 0.9, 1))[level]
        ss = ((0, 0.12, 0.35, 0.65, 0.88, 1), (0, 0.2, 0.8, 1), (0, 1))[level]
        line = [(t, 0) for t in ts[:-1]] + [(1, s) for s in ss[:-1]] + [(t, 1) for t in ts[:0:-1]] + [(0, s) for s in ss[:0:-1]]
        out = []
        for t, s in line:
            low, high = f0[0] + (f0[1] - f0[0]) * t, f1[0] + (f1[1] - f1[0]) * t
            out.append(((c0 + c1) / 2 + (c1 - c0) * (t - 0.5) * (1 - 0.1 * (2 * s - 1) ** 4), (low + high) / 2 + (high - low) * (s - 0.5) * (1 - 0.18 * (2 * t - 1) ** 6)))
        return np.array(out)
    return outline


def disc(body, c, f, radius, sides=(18, 10, 6), squash=1.0):
    """A round mark on the side of a body."""
    def outline(level):
        a = np.linspace(0, math.tau, sides[level], endpoint=False)
        return np.stack([c + np.cos(a) * radius / body.scale[0], f + np.sin(a) * radius * squash / body.scale[1]], -1)
    return outline


def plan_at(share, front, rear, half, corners, bow):
    """Places at shares of a cabin's outline, from the middle of its front."""
    points = cars.plan(front, rear, half, *corners, bow, bow * 0.7, 480)[0]
    points, turn = np.vstack([points, points[:1]]), np.linspace(0, 1, 481)
    return np.stack([np.interp(share % 1, turn, points[:, k]) for k in (0, 1)], -1)


# How far in from where the glass ends the roof lies level.
CANT = 0.045


class Glasshouse(cars.Cabin):
    """The cabin's pillars, roof and glass, with no more points than the street needs and the facing of the true curve."""

    def build(self, look):
        yard.cabin = self
        return None

    def on_roof(self, u0, u1, half, look, lift=0.002):
        """Glass or a seam let into the roof, with rounded corners."""
        round_ = min(0.03, half * 0.6)
        turns = np.linspace(0, math.pi / 2, 5)
        line = [(u + math.cos(a + turn) * round_, v + math.sin(a + turn) * round_) for u, v, turn in ((u1 - round_, half - round_, 0), (u0 + round_, half - round_, math.pi / 2), (u0 + round_, round_ - half, math.pi), (u1 - round_, round_ - half, math.pi * 1.5)) for a in turns]
        self.__dict__.setdefault("panels", []).append((np.array(line), slot_of(look.name)))

    def foot(self, body):
        """Where the glasshouse comes out of the body, a hair inside its own skin."""
        turns = np.arange(self.COLUMNS) / self.COLUMNS
        found = np.full(len(turns), 0.0)
        for h in np.linspace(0.02, 0.6, 16):
            here = self.wall(turns, h)
            top = body.dropped(here[:, 0], here[:, 1])[0][:, 2]
            found = np.where((found == 0) & (here[:, 2] > top), h, found)
        found = np.where(found == 0, 0.02, found)
        line = np.array([self.wall(np.array([t]), h)[0, :2] for t, h in zip(turns, found)])
        for _ in range(6):
            line = (np.roll(line, 1, 0) + 2 * line + np.roll(line, -1, 0)) / 4
        return line - self.ring(0.1)[1] * 0.007

    def wall(self, s, h):
        """Places round the glasshouse, at shares `s` of its outline and `h` of its height."""
        points = self.ring(h)[0]
        points = np.vstack([points, points[:1]])
        turn = np.linspace(0, 1, self.COLUMNS + 1)
        return np.stack([np.interp(s % 1, turn, points[:, 0]), np.interp(s % 1, turn, points[:, 1]), np.full(len(s), self.low + (self.top - self.low) * h)], -1)

    def pieces(self, level):
        long = len(self.posts) > 3
        glass, post, seal = ((3 if long else 5, 4, 1), (2, 2, 1), (1, 2, 0))[level]
        rim = 0.03
        low, high = self.sill + rim, self.head - rim
        # Where a tall wall goes on over its windows, it does so to just under the roof.
        bend = max(self.head, 1 - 0.05 / (self.top - self.low))
        over = (bend,) if bend > self.head + 0.02 else ()
        rows = ((0, self.sill, low, *np.linspace(low, high, 4 if long else 6)[1:-1], high, self.head, *over), (0, self.sill, low, (low + high) / 2, high, self.head, *over), (0, self.sill, self.head, *over))[level]
        rings, faced, looks = [], [], []
        for h in rows:
            around = np.vstack([self.ring(h)[0], self.ring(h)[0][:1]])
            gap = self.GASKET / np.linalg.norm(np.diff(around, axis=0), axis=1).sum() if seal else 0.0
            stops, kinds = [0.0], []
            for a, b in self.panes(h):
                if a > stops[-1] + 1e-6:
                    stops += [a, a + gap] if seal else [a]
                    kinds += [(0, post), (2, 1)] if seal else [(0, post)]
                last = b > 0.4999
                stops.append(max(b if last else b - gap, stops[-1] + 1e-5))
                kinds.append((1, glass))
                if not last and seal:
                    stops.append(max(b, stops[-1] + 1e-5))
                    kinds.append((2, 1))
            if stops[-1] < 0.4999:
                stops.append(0.5)
                kinds.append((0, glass * 2))
            at, looks = [], []
            for (a, b), (kind, n) in zip(zip(stops, stops[1:]), kinds):
                at += list(np.linspace(a, b, n, endpoint=False))
                looks += [kind] * n
            at = np.array(at + [0.5])
            ahead = self.wall(at + 0.006, h) - self.wall(at - 0.006, h)
            up = self.wall(at, min(h + 0.02, 1)) - self.wall(at, max(h - 0.02, 0.0))
            n = sculpt.unit(np.cross(ahead, up))
            here = self.wall(at, h)
            turn = np.linspace(0, 1, self.COLUMNS + 1)
            way = self.ring(h)[1]
            way = np.stack([np.interp(at, turn, np.append(way[:, k], way[0, k])) for k in (0, 1)], -1)
            n *= np.where((n[:, :2] * way).sum(1) < 0, -1, 1)[:, None]
            rings.append(np.concatenate([here, here[1:-1][::-1] * (1, -1, 1)]))
            faced.append(np.concatenate([n, n[1:-1][::-1] * (1, -1, 1)]))
        looks += looks[::-1]
        # From the top of the glass the wall bends over into the roof in one sweep, whichever way it leans.
        base = rings[-1]
        up = self.top + 0.0196 - base[0, 2]
        above = (self.top + 0.0196 - self.low) / (self.top - self.low)

        def bent(share, t):
            start, over = self.wall(share, rows[-1]), self.wall(share, above)
            pts = self.ring(above)[0]
            level_ = plan_at(share, pts[:, 0].max() - CANT, pts[:, 0].min() + CANT, pts[:, 1].max() - CANT, self.corners, self.bow)
            end = np.concatenate([level_, over[:, 2:]], -1)
            return start * (1 - t) ** 2 + over * 2 * t * (1 - t) + end * t * t

        for t in ((0.2, 0.42, 0.68, 1), (0.45, 1), (1,))[level]:
            here = bent(at, t)
            n = sculpt.unit(np.cross(bent(at + 0.006, t) - bent(at - 0.006, t), bent(at, min(t + 0.03, 1)) - bent(at, t - 0.03)))
            n *= np.where(n[:, 2] < 0, -1, 1)[:, None]
            rings.append(np.concatenate([here, here[1:-1][::-1] * (1, -1, 1)]))
            faced.append(np.concatenate([n, n[1:-1][::-1] * (1, -1, 1)]))
        points, facing = np.stack(rings), np.stack([sculpt.unit(f) for f in faced])
        count, n = points.shape[:2]
        glazed = len(rows) - 1
        capped = glazed + (3, 1, 1)[level]
        roof = slot_of(self.roof_look.name) if self.roof_look is not None else "paint"
        over = self.capped(points[-1], roof, level)
        facing[-1] = over[1]
        faces = {}
        for row in range(count - 1):
            for k in range(n):
                if row >= glazed:
                    slot = roof if row >= capped else "paint"
                else:
                    h = (rows[row] + rows[row + 1]) / 2
                    kind = looks[k] if self.sill < h < self.head else 0
                    if seal and kind == 1 and not low < h < high:
                        kind = 2
                    slot = ("paint", "pane", "gloss")[kind]
                a, b, c, d = row * n + k, row * n + (k + 1) % n, (row + 1) * n + (k + 1) % n, (row + 1) * n + k
                faces.setdefault(slot, []).extend([(a, b, c), (a, c, d)])
        out = [ready(slot, points, tris, facing) for slot, tris in faces.items()]
        if level < 2:
            # Seen only through the glass, so the next level's points do for it.
            out += [ready("lining", p.points - p.facings[0] * 0.009, p.faces, -p.facings[0]) for p in self.pieces(level + 1) if p.slot not in ("pane", "lining", "seam")]
        return out + over[0]

    def high(self, u, v):
        """How high the roof is."""
        pts = self.ring((self.top + 0.0196 - self.low) / (self.top - self.low))[0]
        front, rear, half = pts[:, 0].max() - CANT, pts[:, 0].min() + CANT, pts[:, 1].max() - CANT
        off = np.minimum(np.abs((u - (front + rear) / 2) / ((front - rear) / 2)), 1), min(abs(v / half), 1)
        return self.top + 0.0196 + self.crown * (1 - off[0] ** 2) * (1 - off[1] ** 2)

    def capped(self, edge, slot, level):
        """The roof within the rail, with what is let into it; and which way it faces at its rim."""
        middle, half = edge[:, :2].mean(0), np.abs(edge[:, :2] - edge[:, :2].mean(0)).max(0)
        crown = lambda p: (1 - np.minimum(np.abs((p - middle) / half), 1) ** 2.0).prod(-1)

        def facing(p):
            e = 0.004
            du, dv = ((crown(p + d) - crown(p - d)) / (2 * e) * self.crown for d in (np.array((e, 0)), np.array((0, e))))
            return sculpt.unit(np.stack([-du, -dv, np.ones(len(p))], -1))

        panels = [(line, name) for line, name in self.__dict__.get("panels", ()) if level < 2 or name != "seam"]
        size = (0.075, 0.14, 0.4)[level]
        us, vs = (np.linspace(middle[k] - half[k], middle[k] + half[k], max(3, math.ceil(half[k] * 2 / size) + 1))[1:-1] for k in (0, 1))
        free = np.array([(u, v) for u in us for v in vs])
        corners, faces, owner = tiled(edge[:, :2], free[within(free, edge[:, :2])], [along(line, GRAIN[level] * 1.5) for line, _ in panels], size * 0.3)
        points = np.concatenate([corners, edge[0, 2] + self.crown * crown(corners)[:, None]], -1)
        for p in edge:
            off = ((corners - p[:2]) ** 2).sum(1)
            if off.min() < 1e-8:
                points[int(np.argmin(off))] = p
        rim = facing(edge[:, :2])
        return laid(faces, owner, [Mark(None, name, 0.0015) for _, name in panels], points, facing(corners), slot, level > 0)[0], rim


def arches(axles, radius, half):
    """In place of the solids that cars.py cuts the wheels' hollows with: the body cuts them itself."""
    yard.body.axles, yard.body.radius, yard.body.arch = axles, radius / Z, radius * ARCH["grow"] / Z
    return []


def cut(part, cutters):
    """Notes the wells that would be cut into the body from above, as their ends, half width and floor."""
    for tool in cutters:
        points = np.array([tool.matrix_world @ v.co for v in tool.data.vertices])
        yard.body.wells.append((points[:, 0].min(), points[:, 0].max(), points[:, 1].max(), points[:, 2].min()))
        bpy.data.objects.remove(tool)
    return part


def cladding(body, low, high, look, axles=(), radius=0.0):
    """A band of bare plastic round the body."""
    body.mark(lambda level: (max(low, 0.0) - (0.2 if low <= 0 else 0), high), slot_of(look.name), band=True)


def doors(body, breaks, f0=0.1, handles=True, close=0.99):
    """Shut lines, a flap over the fuel, and handles with a hollow behind them for the fingers."""
    body.shut = breaks[-1]
    for right in (True, False):
        at = [body.column(b, right) for b in breaks]
        body.seam([(at[0], close), (at[0], f0), (at[-1], f0), (at[-1], close)])
        for c in at[1:-1]:
            body.seam([(c, close), (c, f0)])
        for b in breaks[1:]:
            h0, h1 = body.column(b + 0.032, right), body.column(b + 0.104, right)
            wide = h1 - h0
            body.mark(rounded(h0 + wide * 0.1, h1 - wide * 0.1, 0.775, 0.885, True), "seam", -0.006, 0)
            body.mark(rounded(h0, h1, 0.81, 0.852, True), "chrome", 0.006, 1, 0.9)
    return []


# How the lamps of each body are made: how many eyes, how large and how square they are, and where its bright line runs.
EYES = {"sedan": (2, 0.0125, "top"), "hatch": (1, 0.017, "low"), "suv": (2, 0.0165, "low"), "van": (1, 0.021, "top"), "pickup": (2, 0.0175, "ring"), "bus": (2, 0.0165, None)}


def fronts(body, ahead, behind, grille=None, lower=None, look=None):
    """Lamps with eyes and a bright line behind their glass, a grille with depth, and an intake below it."""
    n = body.COLUMNS
    eyes, size, line = EYES[yard.style]
    body.ends = [(front, u, float(np.broadcast_to(low, 2)[1])) for front, (_, u, low, _) in ((True, ahead), (False, behind))]
    for front, (v, u, low, high) in ((True, ahead), (False, behind)):
        l0, l1, h0, h1 = *np.broadcast_to(low, 2), *np.broadcast_to(high, 2)
        for right in (True, False):
            c0, c1 = body.across(v if right else -v, front), body.column(u, right)
            if abs(c1 - c0) > n / 2:
                c1 += n if c1 < c0 else -n

            def part(t0, t1, s0, s1):
                """A share of the lamp, from its inner to its outer end and from its foot to its top."""
                lows = [l0 + (l1 - l0) * t + ((h0 - l0) + ((h1 - l1) - (h0 - l0)) * t) * s0 for t in (t0, t1)]
                highs = [l0 + (l1 - l0) * t + ((h0 - l0) + ((h1 - l1) - (h0 - l0)) * t) * s1 for t in (t0, t1)]
                return rounded(c0 + (c1 - c0) * t0, c0 + (c1 - c0) * t1, lows, highs)

            amber = "amberR" if right else "amberL"
            body.mark(part(0, 1, 0, 1), "gloss", -0.002)
            if front:
                body.mark(part(0.05, 0.95, 0.1, 0.9), "lamp", 0.0, lens=(0.12, 0.25))
                body.mark(part(0.8, 0.94, 0.14, 0.86), amber, 0.0, 1, lens=(0.05, 0.4))
                if line in ("top", "low"):
                    at = (0.76, 0.88) if line == "top" else (0.12, 0.26)
                    body.mark(part(0.06, 0.94, *at), "led", 0.001, 1)
                middle = 0.44 if line == "top" else 0.56 if line == "low" else 0.5
                for k in range(eyes):
                    t = (0.46,)[k] if eyes == 1 else (0.24, 0.58)[k]
                    f = l0 + (l1 - l0) * t + ((h0 - l0) + ((h1 - l1) - (h0 - l0)) * t) * middle
                    c = c0 + (c1 - c0) * t
                    body.mark(disc(body, c, f, size * 1.36), "gloss", -0.001, 1)
                    if line == "ring":
                        body.mark(disc(body, c, f, size * 1.2), "led", 0.0, 1)
                        body.mark(disc(body, c, f, size), "gloss", 0.0, 0)
                    body.mark(disc(body, c, f, size * 0.86), "led" if k == 0 else "lamp", 0.0, 1, lens=(size, 0.9))
            else:
                body.mark(part(0.05, 0.95, 0.08, 0.92), "tail", 0.0, lens=(0.12, 0.25))
                body.mark(part(0.72, 0.93, 0.5, 0.86), amber, 0.0, 1, lens=(0.05, 0.4))
                body.mark(part(0.1, 0.32, 0.14, 0.4), "lamp", 0.0, 1, lens=(0.05, 0.4))
                body.mark(part(0.06, 0.94, 0.44, 0.475), "gloss", 0.0, 0)
    if grille is not None:
        v, low, high, bars = grille
        a, b = body.across(-v), body.across(v)
        frame = slot_of(look.name) if look else "chrome"
        body.mark(rounded(a, b, low, high), frame, 0.004)
        body.mark(rounded(a + (b - a) * 0.03, b - (b - a) * 0.03, low + 0.025, high - 0.025), "inside", -0.014)
        for k in range(bars):
            f = low + 0.04 + (high - low - 0.08) * (k + 0.5) / bars
            body.mark(rounded(a + (b - a) * 0.04, b - (b - a) * 0.04, f - 0.012, f + 0.012), frame, 0.001, 1, 0.8)
        crest = high + 0.075 if high < 0.88 else (low + high) / 2
        body.mark(disc(body, body.across(0), crest, 0.0125), "chrome", 0.004, 1, 0.5, (0.0125, 0.5))
    if lower is not None:
        v, low, high = lower
        a, b = body.across(-v), body.across(v)
        body.mark(rounded(a, b, low, high), "inside", -0.014)
        for k in range(2):
            f = low + (high - low) * (k + 1) / 3
            body.mark(rounded(a + (b - a) * 0.05, b - (b - a) * 0.05, f - 0.012, f + 0.012), "trim", -0.004, 0, 0.6)
        for side in (-1, 1):
            c = body.across(side * v * 0.86)
            body.mark(disc(body, c, (low + high) / 2, 0.0125), "gloss", -0.002, 1)
            body.mark(disc(body, c, (low + high) / 2, 0.0095), "lamp", -0.002, 1, lens=(0.0095, 0.8))
    return []


def joints(body):
    """The short lines where the bumpers meet the wings, from each wheel arch up to the lamp over it, and the fuel flap."""
    for front, u, low in body.ends:
        axle = max(body.axles) if front else min(body.axles)
        at = u + (0.035 if front else -0.035)
        off = abs(at - axle)
        if off < body.arch * 0.98:
            f = (body.radius + math.sqrt(body.arch**2 - off**2) - body.sill) / (float(body.high(at, body.shoulder)) - body.sill)
            for right in (True, False):
                c = body.column(at, right)
                body.seam([(c, f - 0.03), (c, max(low + 0.06, f))])
    for right in (True, False):
        c = body.column(max(body.axles) - body.arch - 0.045, right)
        body.mark(disc(body, c, 0.73, 0.0125, squash=0.45), "amberR" if right else "amberL", 0.001, 1, 0.6)
    if yard.style != "bus":
        c, f, size = body.column(body.shut - 0.043, True), 0.86, 0.018
        for wide, slot in ((size + 0.0035, "seam"), (size, "paint")):
            dc, df = wide / body.scale[0], wide / body.scale[1]
            body.mark(rounded(c - dc, c + dc, f - df, f + df, True), slot, 0.0, 0)


# ---------- Parts of their own ----------

def words(text, at, high, way, look, wide=1.0, bold=0.0):
    """Lettering on an upright board, read from ahead when `way` is 1, from behind when it is -1, or from a side."""
    curve = bpy.data.curves.new("words", "FONT")
    curve.body, curve.size, curve.resolution_u, curve.offset = text, high * 1.38, 2, bold * high
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    curve.materials.append(look)
    part = bpy.data.objects.new("words", curve)
    bpy.context.scene.collection.objects.link(part)
    kit.place([part], turn=(90, 0, 0), scale=(wide, 1, 1))
    kit.place([part], at, (0, 0, {1: 90, -1: -90, "left": 180, "right": 0}[way]))
    rough = part.copy()
    rough.data = curve.copy()
    rough.data.resolution_u = 1
    bpy.context.scene.collection.objects.link(rough)
    return tag([part], whole=1, level=0) + tag([rough], whole=1, level=1)


def lathe(points, look, r, wide, side, turns):
    """A ring turned about a wheel's axle from (share of the radius, share of the width) pairs."""
    return kit.skin([[(q * r * math.cos(a), w * wide * side, q * r * math.sin(a)) for a in turns] for q, w in points], look)


def tyre(r, wide, side, segments, fine):
    """A tyre with rounded walls, a groove round its tread and a notched shoulder."""
    turns = np.linspace(0, math.tau, segments, endpoint=False)
    if not fine:
        return lathe([(0.64, -0.3), (0.97, -0.46), (1.0, -0.2), (1.0, 0.3), (0.95, 0.49), (0.7, 0.46), (0.68, 0.3)], cars.rubber(), r, wide, side, turns)
    rows = [(0.62, -0.3), (0.9, -0.5), (1.0, -0.32), (1.0, -0.1), (0.968, -0.07), (0.968, 0.07), (1.0, 0.1), (1.0, 0.31), (0.975, 0.43), (0.925, 0.5), (0.83, 0.525), (0.73, 0.49), (0.685, 0.34)]
    rings = [[(q * r * math.cos(a), w * wide * side, q * r * math.sin(a)) for a in turns] for q, w in rows]
    for row in (2, 7):
        for i in range(0, segments, 2):
            x, y, z = rings[row][i]
            rings[row][i] = (x * 0.991, y, z * 0.991)
    part = kit.skin(rings, cars.rubber())
    part.data.set_sharp_from_angle(angle=math.radians(48))
    return part


def spokes(r, wide, side, metal, count, split, outer=0.645):
    """Cast spokes, broad and proud at the hub, slimmer and sunk where they meet the rim."""
    verts, faces = [], []
    pitch = math.tau / count
    for k in range(count):
        for lean in ((-1, 1) if split else (0,)):
            rows = []
            for q, half, out, deep in ((0.1, 0.075 if split else 0.09, 0.40, 0.12), (0.36, 0.05 if split else 0.075, 0.44, 0.14), (outer, 0.042 if split else 0.07, 0.34, 0.18)):
                bend = lean * pitch * 0.17 * (q / outer)
                a = k * pitch + bend
                along, across = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
                slope = half * 0.55
                rows.append([((along[0] * q + across[0] * e) * r, w * wide * side, (along[1] * q + across[1] * e) * r) for e, w in ((-half, out - deep), (-slope, out), (slope, out), (half, out - deep))])
            start = len(verts)
            verts += [p for row in rows for p in row]
            faces += [(start + 4 * i + j, start + 4 * i + j + 1, start + 4 * i + j + 5, start + 4 * i + j + 4) for i in range(2) for j in range(3)]
    part = kit.solid(verts, faces, metal)
    part.data.shade_smooth()
    part.data.set_sharp_from_angle(angle=math.radians(35))
    return part


def nuts(r, wide, side, look, at, out, count=5):
    """The wheel's nuts round its hub."""
    parts = []
    for k in range(count):
        a = (k + 0.5) * math.tau / count
        parts.append(kit.drum((math.cos(a) * r * at, side * wide * out, math.sin(a) * r * at), r * 0.032, wide * 0.09, look, sides=5, turn=(90, 0, 0), smooth=False))
    return parts


def wheel(u, v, radius, rim):
    """A wheel at each level of detail: tyre, rim, brake and nuts, on the outside of `v`."""
    r, side, wide = radius / Z, math.copysign(1, v), 0.082
    metal, dark, bright = cars.alloy(rim["metal"]), cars.inside(0x141316), cars.chrome()
    near, mid, far = [], [], []
    turns = np.linspace(0, math.tau, 30, endpoint=False)
    near.append(tyre(r, wide, side, 36, True))
    near.append(lathe([(0.7, 0.44), (0.685, 0.5), (0.655, 0.5), (0.635, 0.42), (0.615, 0.2), (0.6, -0.2)], metal, r, wide, side, turns))
    near.append(lathe([(0.62, -0.12), (0.02, -0.12)], dark, r, wide, side, turns[::3]))
    near.append(lathe([(0.66, -0.36), (0.02, -0.3)], dark, r, wide, side, turns[::3]))
    if rim["kind"] == "alloy":
        near.append(lathe([(0.44, -0.06), (0.44, 0.02), (0.18, 0.02)], cars.alloy(), r, wide, side, turns[::2]))
        near.append(spokes(r, wide, side, metal, rim["spokes"], rim.get("split", False)))
        near.append(kit.drum((0, side * wide * 0.41, 0), r * 0.125, wide * 0.1, metal, r * 0.1, sides=16, turn=(90 * -side, 0, 0)))
        near += nuts(r, wide, side, dark, 0.2, 0.43)
    elif rim["kind"] == "steel":
        near.append(lathe([(0.62, 0.16), (0.52, 0.2), (0.44, 0.34), (0.3, 0.38), (0.24, 0.3), (0.16, 0.3), (0.14, 0.42), (0.02, 0.44)], metal, r, wide, side, turns[::2]))
        for k in range(10):
            a = k * math.tau / 10
            near.append(kit.drum((math.cos(a) * r * 0.5, side * wide * 0.235, math.sin(a) * r * 0.5), r * 0.055, 0.004, cars.inside(0x09090A), sides=8, turn=(90, 0, 0)))
        near += nuts(r, wide, side, bright, 0.27, 0.39, 6)
    else:
        near.append(lathe([(0.63, 0.3), (0.58, 0.36), (0.5, 0.4), (0.46, 0.36), (0.42, 0.44), (0.24, 0.56), (0.02, 0.6)], bright, r, wide, side, turns))
        near.append(lathe([(0.235, 0.565), (0.2, 0.585)], cars.simple("paint", 0xFFFFFF, 0.42, coat=1.0), r, wide, side, turns[::2]))
        near += nuts(r, wide, side, dark, 0.54, 0.37, 16)
    # Further off: a plain tyre, a lip and flat spokes; then a tyre with a bright middle.
    few = np.linspace(0, math.tau, 18, endpoint=False)
    mid.append(tyre(r, wide, side, 18, False))
    mid.append(lathe([(0.7, 0.45), (0.64, 0.48), (0.6, 0.1)], metal, r, wide, side, few))
    mid.append(lathe([(0.6, 0.12), (0.02, 0.12)], dark if rim["kind"] == "alloy" else metal, r, wide, side, few[::2]))
    if rim["kind"] == "alloy":
        mid.append(spokes(r, wide, side, metal, rim["spokes"], rim.get("split", False)))
        mid.append(lathe([(0.15, 0.41), (0.02, 0.43)], metal, r, wide, side, few[::3]))
    elif rim["kind"] != "steel":
        mid.append(lathe([(0.6, 0.32), (0.44, 0.42), (0.02, 0.58)], bright, r, wide, side, few))
    tiny = np.linspace(0, math.tau, 12, endpoint=False)
    far.append(lathe([(0.98, -0.45), (1.0, 0.3), (0.94, 0.49), (0.66, 0.46)], cars.rubber(), r, wide, side, tiny))
    far.append(lathe([(0.67, 0.44), (0.3, 0.3), (0.02, 0.3)], metal if rim["kind"] != "hubcap" else bright, r, wide, side, tiny))
    bone = "root" if v == 0 else "rear" if u < 0 else "left" if v > 0 else "right"
    parts = tag(near, level=0) + tag(mid, level=1) + tag(far, level=2)
    tag(parts, bone=bone, whole=1)
    if rim["kind"] == "alloy" and v != 0:
        # The brake's caliper stays where it is while the wheel turns.
        a = math.radians(152 if u > 0 else 28)
        caliper = kit.box((math.cos(a) * r * 0.42, side * wide * 0.0, math.sin(a) * r * 0.42), (r * 0.2, wide * 0.26, r * 0.36), cars.trim(), 0, (0, -math.degrees(a), 0))
        parts += tag([caliper], level=0, whole=1)
    # A spare is hung clear of the door it is on.
    return kit.place(parts, (u, v - side * wide * 0.5 + (0.034 if v == 0 else 0), r))


def driver(u, v, z, scale=1.0):
    """Only where the driver sits: they are a model of their own."""
    yard.seat = (u, v, z / Z, scale)
    return []


def dash(u, half, z, left=True, color=cars.INTERIOR):
    """A dashboard with a hood over its dials, a screen, and a wheel that the driver's hands lie on."""
    parts = [kit.box((u, 0, z / Z), (0.1, half * 1.7, 0.06), cars.inside(color), 0.02)]
    parts.append(kit.box((u - 0.045, 0.0, z / Z + 0.018), (0.012, 0.075, 0.045), cars.gloss(), 0.004, (0, -14, 0)))
    return parts


def steering(at):
    """The steering wheel, with three spokes and its boss, tilted toward whoever holds it."""
    dark = cars.inside(0x0B0A0C)
    rim = kit.torus((0, 0, 0), 0.046, 0.0062, dark, sides=14)
    lean_curves([rim], 0, 1)
    tag([rim], to=1)
    parts = [kit.drum((0, 0, -0.004), 0.014, 0.01, dark, sides=8)]
    parts += [kit.box((0.023 * math.cos(a), 0.023 * math.sin(a), -0.003), (0.044, 0.009, 0.004), dark, 0, (0, 0, math.degrees(a))) for a in (math.pi / 2, -math.pi / 2, math.pi)]
    return tag(kit.place([rim, *tag(parts, to=0)], at, (0, 66, 0)), whole=1)


# From where the driver sits to the middle of the wheel in their hands.
REACHES = (0.15, 0.0, 0.142)


def plate(body, front, f, color=0xF4F0E2):
    """A number plate in its frame, its letters read from the street."""
    middle = body.side(np.array(body.across(0, front)), np.array(f), 0.037 if yard.style == "pickup" else 0.004)
    way = 1 if front else -1
    x, y, z = (float(c) for c in middle)
    look = cars.simple(f"plate-{color:06x}", color, 0.5)
    parts = [kit.box((x, y, z), (0.006, 0.162, 0.046), cars.trim(), 0), kit.box((x + way * 0.0012, y, z), (0.006, 0.152, 0.037), look, 0)]
    tag(parts, whole=1, to=1)
    parts += tag([kit.box((x, y, z), (0.008, 0.155, 0.04), look, 0)], whole=1, level=2)
    parts += words(yard.plates, (x + way * 0.0052, y, z), 0.024, way, cars.simple("digits", 0x20222A, 0.7), 0.92, 0.012)
    return parts


def mirrors(cabin, u, h, half, look):
    """Door mirrors: a shell with a flat glass set into its back, on a foot."""
    parts = []
    for side in (-1, 1):
        rows = []
        for t, wide, high in ((-0.022, 0.86, 0.86), (-0.018, 1.0, 1.0), (0.0, 0.98, 0.96), (0.014, 0.78, 0.74), (0.021, 0.4, 0.38)):
            ring = [(math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)), math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a))) for a in np.linspace(0, math.tau, 16, endpoint=False)]
            rows.append([(t, p * 0.034 * wide, q * 0.0245 * high) for p, q in ring])
        shell = kit.skin(rows, look, caps=True)
        shell.data.set_sharp_from_angle(angle=math.radians(50))
        glass = kit.box((-0.0225, 0, 0), (0.002, 0.056, 0.037), cars.chrome(), 0)
        foot = kit.box((0.004, -side * 0.04, -0.013), (0.02, 0.05, 0.011), cars.trim(), 0.003)
        parts += tag(kit.place([shell, glass, foot], (u, side * (half + 0.037), h / Z), (0, 0, side * -7)), worth=2.2)
    return parts


class Extras:
    """Runs cars.py with the street's own bodies, wheels and lamps in place of the ones made to be seen from above."""

    OWN = {"Body": Shell, "Cabin": Glasshouse, "arches": arches, "cut": cut, "cladding": cladding, "doors": doors, "fronts": fronts, "wheel": wheel, "driver": driver, "dash": dash, "plate": plate, "mirrors": mirrors}

    def __enter__(self):
        self.old = {name: getattr(cars, name) for name in self.OWN}
        for name, own in self.OWN.items():
            setattr(cars, name, own)

    def __exit__(self, *_):
        for name, old in self.old.items():
            setattr(cars, name, old)


def fin(u, v, z, look):
    """A shark's fin aerial on the roof."""
    round_ = [(math.cos(a), math.copysign(abs(math.sin(a)) ** 0.8, math.sin(a))) for a in np.linspace(0, math.tau, 12, endpoint=False)]
    rows = [[(u + x * long - back, v + y * wide, z + up) for x, y in round_] for up, long, wide, back in ((0, 0.03, 0.009, 0), (0.005, 0.025, 0.0055, 0.003), (0.011, 0.017, 0.003, 0.0095), (0.0165, 0.008, 0.0016, 0.0175), (0.018, 0.003, 0.0006, 0.021))]
    return tag([kit.skin(rows, look)], whole=1, to=1)


# How much lower the street's taxi wears its sign, which cars.py leaves hanging over the roof.
SUNK = 0.022


def street_only(style, parts):
    """Details of one body that the picture from above has no use for."""
    more = []
    black = cars.simple("chequer", 0x141318, 0.4, coat=1.0)
    body = yard.body
    if style in ("suv", "pickup"):
        # Their arches are bare plastic, which cars.py lays on as a pipe.
        for part in [p for p in parts if p.type == "CURVE" and p.data.materials[0].name == "trim" and len(p.data.splines[0].points) == 24]:
            parts.remove(part)
        for axle in body.axles:
            for right in (True, False):
                body.mark(lambda level, axle=axle, right=right: body.round_wheel(axle, right, body.arch + 0.026, level), "trim", 0.008, soft=0.9)
    if style == "sedan":
        # The lip on the boot stands on it.
        for part in [p for p in parts if p.type == "MESH" and p.data.materials[0].name == "paint" and p.matrix_world.translation.x < -0.68]:
            part.matrix_world.translation.z -= 0.0115
    if style == "hatch":
        for part in [p for p in parts if p.type == "MESH" and p.data.materials[0].name == "gloss" and -0.5 < p.matrix_world.translation.x < -0.47]:
            part.matrix_world.translation += Vector((0.006, 0, -0.012))
    if style == "van":
        # The gap between the back doors lies on them, however they lean.
        for part in [p for p in parts if p.type == "MESH" and p.data.materials and p.data.materials[0].name == "seam" and p.matrix_world.translation.x < -0.7]:
            parts.remove(part)
        rows = [yard.cabin.wall(np.array([0.5]), h)[0] - (0.0012, 0, 0) for h in np.linspace(0.06, 0.97, 10)]
        more += tag([kit.skin([[p + (0, wide, 0) for wide in (-0.0022, 0.0022)] for p in rows], cars.simple("seam", 0x08080A, 0.9), closed=False)], whole=1, to=1)
    if style == "taxi":
        for part in [p for p in parts if p.type == "MESH" and p.data.materials and p.data.materials[0].name == "chequer"]:
            parts.remove(part)
        # The sign sits on the roof, and its lamps in the wings.
        for part in [p for p in parts if p.type == "MESH" and p.matrix_world.translation.z > 22 / Z]:
            part.matrix_world.translation.z -= SUNK
        for part in [p for p in parts if p.type == "MESH" and p.data.materials[0].name in ("lamp", "tail", "amber")]:
            parts.remove(part)
        for side in (-1, 1):
            more += [kit.ball((0.707, side * 0.235, 9.9 / Z), 0.034, cars.lamp(), 3, (0.42, 1, 1)), kit.ball((0.7205, side * 0.235, 9.9 / Z), 0.011, cars.simple("eye", 0xFFFFFF, 0.3), 2, (0.35, 1, 1))]
            more[-1]["slot"] = "led"
            c, f = body.across(side * 0.245, False), 0.62
            body.mark(disc(body, c, f, 0.034, squash=1.35), "chrome", 0.004, soft=0.9)
            body.mark(disc(body, c, f, 0.027, squash=1.42), "tail", 0.006, soft=0.6, lens=(0.03, 0.8))
            body.mark(disc(body, body.across(side * 0.275), 0.5, 0.0165), "chrome", 0.003, 1, 0.8)
            body.mark(disc(body, body.across(side * 0.275), 0.5, 0.0125), "amberL" if side > 0 else "amberR", 0.005, 1, 0.6, (0.0125, 0.9))
        for right in (True, False):
            for i in range(26):
                u, j = 0.33 - i * 0.0255, i % 2
                if min(abs(u - 0.47), abs(u + 0.44)) > 0.12:
                    a, b, f = body.column(u, right), body.column(u - 0.0255, right), 0.66 + j * 0.075
                    body.mark(lambda level, a=a, b=b, f=f: np.array([(a, f), (b, f), (b, f + 0.075), (a, f + 0.075)]), "gloss", 0.0)
        more += words("TAXI", (-0.08 + 0.0358, 0, 24.2 / Z - SUNK), 0.036, 1, black, 1.15, 0.03)
        more += words("TAXI", (-0.08 - 0.0358, 0, 24.2 / Z - SUNK), 0.036, -1, black, 1.15, 0.03)
    if style == "bus":
        for part in [p for p in parts if p.type == "MESH" and p.data.materials and p.data.materials[0].name == "boardlight"]:
            parts.remove(part)
        light = bpy.data.materials["boardlight"]
        more += words("7  OLD TOWN", (1.4282, 0, 26.0 / Z), 0.046, 1, light, 1.0, 0.012)
        board = cars.simple("board", 0x0B0B0E, 0.3, coat=1.0)
        for side, way in ((-1, "right"), (1, "left")):
            more.append(kit.box((1.2, side * 0.408, 25.4 / Z), (0.3, 0.012, 0.05), board, 0))
            more += words("7 OLD TOWN", (1.2, side * 0.4152, 25.4 / Z), 0.03, way, light, 0.9, 0.012)
    return more


# ---------- Slots ----------

SAME = {"paint": "paint", "pane": "pane", "gloss": "gloss", "chrome": "chrome", "rubber": "rubber", "trim": "trim", "lamp": "lamp", "led": "led", "tail": "tail", "amber": "amberL", "seam": "seam", "chequer": "gloss", "board": "gloss", "digits": "seam", "band": "extra", "roofpaint": "extra", "sign": "sign", "boardlight": "sign", "pole": "wood"}
DARK = {"1d1b20", "0b0a0c", "141316", "09090a", "0a0a0c", "0c0c0e", "2a2b30", "2c2b30", "2b2d33", "3c3e44"}


# Which slots give way to others when a body has more than a model may, the first to go first.
GIVES_WAY = (("lining", "seat"), ("seam", "inside"), ("led", "lamp"), ("chrome", "alloy"), ("wood", "sign"))


def slot_of(name):
    """The slot for one of the materials cars.py makes; the ones left over are cloth, wood and rope."""
    base = name.split(".")[0]
    if base in SAME:
        return SAME[base]
    if base.startswith("plate"):
        return "plate"
    if base.startswith("inside"):
        return "inside" if base[-6:] in DARK else "seat"
    if base == "alloy-c98f3e" or base.startswith("wood"):
        return "wood"
    if base.startswith("alloy"):
        return "alloy"
    if base.startswith("cloth"):
        return "rope"
    raise ValueError(f"no slot for {name}")


def eased(parts, level):
    """Readies the parts for a level of detail: how soft their edges are, and which are too small or too fine for it."""
    for part in parts:
        size = max(part.dimensions)
        part["from"], part["to"] = 0, 9 if size > SEEN[level] else level - 1
        soft = part.modifiers.get("soft")
        if soft is not None:
            broad = soft.width > (0.0015, 0.019, 9)[level]
            soft.show_viewport = soft.show_render = broad
            soft.segments, soft.harden_normals = 1, True
            part.data.shade_smooth()
            if not broad:
                part.data.shade_flat()
        part["whole"] = 1 if part.type == "CURVE" or len(part.data.polygons) <= FEW[level] else 0
    return parts


def car(style):
    """Builds one body and writes its model."""
    kit.reset()
    yard.__init__(style)
    with Extras():
        parts, _ = cars.STYLES[style]()
    body, cabin = yard.body, yard.cabin
    u, v, z, _ = yard.seat
    parts = [part for part in parts if part is not None and "skip" not in part]
    parts += yard.more + steering((u + REACHES[0], v + REACHES[1], z + REACHES[2])) + street_only(style, parts)
    if style != "taxi":
        made, body.marks = body.marks, []
        joints(body)
        body.marks += made
    if style in ("sedan", "hatch", "suv"):
        parts += fin(cabin.roof[1] + 0.075, 0, cabin.high(cabin.roof[1] + 0.075, 0) - 0.0025, cars.gloss())
    lean_curves(parts)
    bpy.context.view_layer.update()
    for part in parts:
        if "slot" not in part and part.type == "MESH" and part.data.materials and part.data.materials[0].name == "amber":
            part["slot"] = "amberL" if part.matrix_world.translation.y > 0 else "amberR"
    tag([part for part in parts if any(mark in part for mark in ("whole", "level", "to"))], kept=1)
    levels = []
    for level in range(3):
        eased([part for part in parts if "kept" not in part], level)
        bpy.context.view_layer.update()
        groups = {}
        for piece in body.pieces(level) + cabin.pieces(level):
            groups.setdefault(piece.slot, []).append(piece)
        levels.append(in_sight(sorted_pieces(parts, slot_of, level, WORTH) + [merged(group) for group in groups.values()]))
    slots = list(dict.fromkeys(p.slot for pieces in levels for p in pieces))
    for gone, to in GIVES_WAY:
        if len(slots) > sculpt.MOST_SLOTS and gone in slots:
            slots = [slot for slot in slots if slot != gone]
            for pieces in levels:
                for piece in pieces:
                    piece.slot = to if piece.slot == gone else piece.slot
    for level, pieces in enumerate(levels):
        print(f"  level {level}:", ", ".join(f"{p.slot} {len(p.faces)}{'' if p.facings else ' whole' if p.worth >= WHOLE else ' thinned'}" for p in pieces if len(p.faces) > 60), flush=True)
    size = write(f"car-{style}", levels, LONG_LEVELS if style == "bus" else LEVELS, slots, shades=lambda p: p.slot in SHADES and (bool(p.facings) or p.bones != ("root",) or p.slot == "seat"))
    print(f"  seat of the {style}: {u:.3f}, {v:.3f}, {z:.4f}; slots {' '.join(slots)}", flush=True)
    return size


# ---------- The driver ----------

# How large someone at the wheel is against `kit.guardian`, whose belt is where they sit.
SEATED, BELT = 0.2115, 0.8


def sleeve(side, cloth, lining, trim):
    """An arm held out to the wheel: a wide sleeve, slack at the elbow, open at the cuff."""
    spine = np.array([(0.02, side * 0.17, 1.33), (0.08, side * 0.31, 1.2), (0.2, side * 0.36, 1.06), (0.4, side * 0.3, 1.1), (0.56, side * 0.23, 1.2)])
    knots, steps = np.linspace(0, 1, len(spine)), np.linspace(0, 1, 26)
    line = np.stack([np.interp(steps, knots, spine[:, i]) for i in range(3)], -1)
    for _ in range(4):
        line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    ahead = np.gradient(line, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    spin = np.linspace(0, math.tau, 28, endpoint=False)
    rows = []
    for i, t in enumerate(steps):
        across = np.cross(ahead[i], (0.0, 0.0, 1.0))
        across /= np.linalg.norm(across)
        up = np.cross(across, ahead[i])
        girth = np.interp(t, (0, 0.35, 0.6, 1), (0.11, 0.11, 0.092, 0.125)) + 0.01 * math.sin(t * 38) * math.exp(-(((t - 0.5) / 0.25) ** 2))
        sag = 1 + 0.45 * t * np.maximum(-np.sin(spin), 0)
        rows.append(line[i] + (girth * np.cos(spin))[:, None] * across + (girth * sag * np.sin(spin))[:, None] * up)
    inner = [line[k] + (rows[k] - line[k]) * 0.86 for k in (-1, -3, -5, -7)]
    parts = [kit.skin(np.stack(rows + inner[:1]), cloth), kit.skin(np.stack(inner), lining), kit.skin(np.stack([line[k] + (rows[k] - line[k]) * 1.025 for k in (-3, -2, -1)]), trim)]
    hand = kit.glove(0x4A3022)
    toward = Vector(ahead[-1])
    hand.matrix_world = kit.Matrix.Translation(Vector(line[-1])) @ toward.to_track_quat("-Z", "Y").to_matrix().to_4x4() @ kit.Matrix.Rotation(math.radians(-side * 62), 4, "Z") @ kit.Matrix.Diagonal((side * 1.2, 1.2, 1.2, 1))
    return parts + [hand]


def person(bare):
    """Somebody sitting at the wheel, from the belt up, their knees under the dashboard."""
    import rig

    kit.reset()
    body = kit.place(kit.guardian(0xA9824E), turn=(0, 0, 90))
    cloth, lining = body[0].data.materials[0], next(p for p in body if p.data.materials and p.data.materials[0].name.startswith("cloth-") and p is not body[0]).data.materials[0]
    trim = next(p.data.materials[0] for p in body if p.data.materials and p.data.materials[0].name.startswith("metal"))
    bpy.context.view_layer.update()
    parts = []
    for part in body:
        corners = [part.matrix_world @ Vector(c) for c in part.bound_box]
        low, high = min(c.z for c in corners), max(c.z for c in corners)
        wide = max(abs(c.y) for c in corners)
        name = part.data.materials[0].name
        # The arms are made anew, and what hangs under the belt is not seen.
        if high < 0.9 or name.startswith("leather-4a") or (wide < 0.55 and low > 0.8 and high < 1.5 and max(c.x for c in corners) > 0.36):
            continue
        parts.append(part)
    if bare:
        parts = [part for part in parts if min((part.matrix_world @ Vector(c)).z for c in part.bound_box) < 1.45]
        parts += tag([rig.bare_head()], slot="skin")
        parts += tag([kit.ball((rig.EYES[0] + 0.006, side * rig.EYES[1] * 0.8, rig.EYES[2]), 0.0165, kit.paint(kit.EYE, 0.4, 0, 5.0), 2, (0.5, 1.15, 0.62)) for side in (-1, 1)], slot="eyes")
        hair = kit.ball((-0.012, 0, 1.745), 1.0, kit.paint(0x3A2418, 0.9), 4, (0.142, 0.128, 0.17))
        for vertex in hair.data.vertices:
            p = vertex.co
            if p.x > 0.35 and p.z < 0.62:
                vertex.co = p * 0.8
            else:
                vertex.co = p * (1 + 0.035 * math.sin(p.y * 23 + p.z * 5) + 0.025 * math.sin(p.x * 17))
        parts += tag([hair], slot="hair")
        # The hood lies in folds on their shoulders.
        turn = np.linspace(0, math.tau, 48, endpoint=False)
        parts.append(kit.skin([[((r + 0.012 * math.sin(a * 5)) * math.cos(a) - 0.05 - 0.05 * math.cos(a) * (0.5 - 0.5 * math.cos(a)), (r + 0.012 * math.sin(a * 5)) * 0.95 * math.sin(a), z - 0.05 * math.cos(a)) for a in turn] for r, z in ((0.13, 1.5), (0.2, 1.5), (0.235, 1.54), (0.215, 1.6), (0.165, 1.62), (0.12, 1.57))], cloth))
    for side in (-1, 1):
        parts += sleeve(side, cloth, lining, trim)
        knee = [(0.0, side * 0.13, 0.86), (0.25, side * 0.16, 0.9), (0.5, side * 0.17, 0.92), (0.62, side * 0.17, 0.8)]
        lap = kit.tube(knee, 0.13, cloth)
        lean_curves([lap], 2, 3)
        parts.append(lap)

    def slot(name):
        if name.startswith("metal"):
            return "trim"
        if name.startswith("leather"):
            return "leather"
        if name.startswith("plain"):
            return "eyes"
        return "dark" if name in (lining.name, "cloth-120e16") else "robe" if name == cloth.name else "stole"

    bpy.context.view_layer.update()
    worth = {"robe": 1.0, "dark": 0.4, "trim": 1.2, "leather": 2.0, "eyes": 6.0, "stole": 0.7, "skin": 2.0, "hair": 1.6}
    pieces = in_sight(sorted_pieces(parts, slot, 0, worth), floor=0.0)
    for piece in pieces:
        above = piece.points[:, 2] > BELT - 0.06
        piece.points = (piece.points - (0, 0, BELT)) * SEATED
        piece.keep = above
    pieces = [only(p, p.keep[p.faces].any(1)) for p in pieces if p.keep[p.faces].any()]
    slots = list(dict.fromkeys(p.slot for p in pieces))
    return write("car-driver-bare" if bare else "car-driver", [pieces] * 3, DRIVER_LEVELS, slots, ("root",), floor=None)


def main():
    kit._seat = True
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    makers = {**{style: (lambda style=style: car(style)) for style in cars.STYLES}, "driver": lambda: person(False), "driver-bare": lambda: person(True)}
    unknown = [name for name in names if name not in makers]
    if unknown:
        raise SystemExit(f"nothing called {', '.join(unknown)}")
    print(f"{sum(makers[name]() for name in names or makers) / 1024:.0f} KB in all")


if __name__ == "__main__":
    main()
