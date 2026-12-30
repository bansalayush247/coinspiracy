"""Bakes Blender models into the shapes the 3D street view draws: people, what they wear, and cars.

Import it from a script that builds the models; `grab` reads a finished part, `bake` writes a file.

A model is made of pieces, each of one slot: a name the game gives a colour and a finish, such as `robe` or `glass`. A
piece follows one bone, or two by a share for each of its points, and may move through frames that all have the same
faces. Lengths are the game's tiles, with x ahead, y to the left and z up, as in Blender; the game's y runs the other way.

Every level of detail is thinned from the same dense model and keeps its smooth facing and the soft shade in its folds,
so a thinned one is lit almost as the dense one would be. The file is a gzipped header and columns of numbers; the game
reads it in `apps/client/src/drive/sculpt.ts`, which has to agree with `encode` here.
"""
import gzip
import json
import math
import struct
from dataclasses import dataclass, field
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = Path(__file__).resolve().parents[2] / "apps" / "client" / "src" / "art" / "sculpts"
# What the game's shader has room for.
MOST_SLOTS, MOST_BONES, MOST_VERTICES = 16, 12, 65535
# Rays sent from every point to see how closed in it is, and how far they go, in tiles.
RAYS, REACH = 96, 0.3
# How far a thinned face may be turned from the dense surface it takes its smooth facing from.
SAME_SIDE = 0.35
# In a model that moves, the steps its points' places and the changes of their facing are rounded to.
MOVE_GRAIN, TURN_GRAIN = 8, 5
# However many triangles the pieces with levels of their own take, the thinned ones share this part of what was asked for.
LEAST_THINNED = 0.12


@dataclass
class Piece:
    """Part of a model: `points` (n, 3), `faces` (m, 3) of them, and the smooth facing of every corner (m, 3, 3)."""

    slot: str
    points: np.ndarray
    faces: np.ndarray
    corners: np.ndarray
    bones: tuple = ("root",)
    # For two bones, how much each point follows the second; for more, (n, bones) how much it follows each.
    share: np.ndarray | None = None
    # The same points in every frame, the first being where they rest; none for a piece that keeps its shape.
    frames: list = field(default_factory=list)
    # See-through pieces are drawn last.
    clear: bool = False
    # How large a part of the model's triangles it may keep, against its own area.
    worth: float = 1.0
    # Its own version for every level of detail, as pieces that are kept as they are, or None where it is left out; none
    # at all for one to be thinned.
    levels: list = field(default_factory=list)
    # For such a version, which way every point faces in each frame.
    facings: list = field(default_factory=list)


def grab(part, slot, bones=("root",), **more):
    """Reads an object as it would be rendered, where it stands: a piece for each slot it has faces of.

    `slot` is a name, or a function that gives one for the name of a material, or None for faces to leave out.
    """
    depsgraph = bpy.context.evaluated_depsgraph_get()
    held = part.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(held, depsgraph=depsgraph)
    mesh.transform(part.matrix_world)
    if part.matrix_world.determinant() < 0:
        mesh.flip_normals()
    mesh.calc_loop_triangles()
    points = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", points)
    faces = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int64)
    mesh.loop_triangles.foreach_get("vertices", faces)
    loops = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int64)
    mesh.loop_triangles.foreach_get("loops", loops)
    facing = np.empty(len(mesh.loops) * 3)
    mesh.corner_normals.foreach_get("vector", facing)
    kinds = np.empty(len(mesh.loop_triangles), dtype=np.int64)
    mesh.loop_triangles.foreach_get("material_index", kinds)
    names = [material.name if material else "" for material in mesh.materials] or [""]
    bpy.data.meshes.remove(mesh)
    points, faces, corners = points.reshape(-1, 3), faces.reshape(-1, 3), facing.reshape(-1, 3)[loops].reshape(-1, 3, 3)
    given = [slot(name) if callable(slot) else slot for name in names]
    out = []
    for name in dict.fromkeys(given):
        mine = np.isin(np.minimum(kinds, len(names) - 1), [i for i, one in enumerate(given) if one == name])
        if name is None or not mine.any():
            continue
        used, small = np.unique(faces[mine], return_inverse=True)
        out.append(Piece(name, points[used], small.reshape(-1, 3), corners[mine], tuple(bones), **more))
    return out


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def areas(points, faces):
    a, b, c = (points[faces[:, k]] for k in range(3))
    return np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2


def smooth_facing(points, faces):
    """The facing of every point, by the faces round it."""
    a, b, c = (points[faces[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, faces[:, k], face)
    return unit(out)


def thinned(piece, keep):
    """Its points and faces with about `keep` of its triangles."""
    if keep >= 0.98:
        return piece.points, piece.faces
    mesh = bpy.data.meshes.new("dense")
    mesh.from_pydata(piece.points.tolist(), [], piece.faces.tolist())
    part = bpy.data.objects.new("dense", mesh)
    bpy.context.scene.collection.objects.link(part)
    thin = part.modifiers.new("thin", "DECIMATE")
    thin.ratio = max(keep, 4 / max(len(piece.faces), 1))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    done = bpy.data.meshes.new_from_object(part.evaluated_get(depsgraph), depsgraph=depsgraph)
    done.calc_loop_triangles()
    points = np.empty(len(done.vertices) * 3)
    done.vertices.foreach_get("co", points)
    faces = np.empty(len(done.loop_triangles) * 3, dtype=np.int64)
    done.loop_triangles.foreach_get("vertices", faces)
    bpy.data.objects.remove(part)
    for one in (mesh, done):
        bpy.data.meshes.remove(one)
    return points.reshape(-1, 3), faces.reshape(-1, 3)


def tree_of(points, faces):
    return BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)


def within(p, a, b, c):
    """How much of each corner a point in a triangle is made of."""
    ab, ac, ap = b - a, c - a, p - a
    d00, d01, d11, d20, d21 = ab @ ab, ab @ ac, ac @ ac, ap @ ab, ap @ ac
    under = d00 * d11 - d01 * d01
    if abs(under) < 1e-18:
        return np.array((1.0, 0.0, 0.0))
    v, w = (d11 * d20 - d01 * d21) / under, (d00 * d21 - d01 * d20) / under
    out = np.clip((1 - v - w, v, w), 0, 1)
    return out / out.sum()


def pinned(piece, tree, p, way):
    """The dense triangle a thinned corner lies on, on the side that faces its way, and how much of each corner it is."""
    best = None
    for spot, facing, face, off in tree.find_nearest_range(Vector(p), max((tree.find_nearest(Vector(p))[3] or 0) * 1.5, 1e-3) + 1e-3):
        turned = float(np.dot(facing, way))
        rank = (turned < SAME_SIDE, off - 0.002 * turned)
        if best is None or rank < best[0]:
            best = (rank, face, spot)
    if best is None:
        spot, _, face, _ = tree.find_nearest(Vector(p))
        best = (None, face, spot)
    _, face, spot = best
    return face, within(np.array(spot), *piece.points[piece.faces[face]])


def spread(count):
    """Directions over a half ball about +z, the more the closer to it."""
    k = np.arange(count) + 0.5
    round_, off = k * math.pi * (1 + 5**0.5), np.sqrt(k / count)
    return np.stack([off * np.cos(round_), off * np.sin(round_), np.sqrt(np.maximum(1 - off**2, 0))], -1)


def openness(points, facing, blocks, rays=RAYS, reach=REACH, floor=None):
    """How much of the sky each point would see past the model itself, and past a floor at that height."""
    cast = blocks.ray_cast
    ways = spread(rays)
    out = np.ones(len(points))
    for i, (p, n) in enumerate(zip(points, facing)):
        side = unit(np.cross(n, (0.0, 0.0, 1.0) if abs(n[2]) < 0.9 else (1.0, 0.0, 0.0)))
        across = np.cross(n, side)
        start = Vector(p + n * 0.002)
        hidden = 0.0
        for w in ways[:, :1] * side + ways[:, 1:2] * across + ways[:, 2:] * n:
            far = cast(start, Vector(w), reach)[3]
            if floor is not None and w[2] < -1e-3:
                down = (floor - start.z) / w[2]
                if 0 <= down < reach and (far is None or down < far):
                    far = down
            if far is not None:
                hidden += (1 - far / reach) ** 1.5
        out[i] = 1 - hidden / rays
    return out


def folded(n):
    """A direction as two numbers from -127 to 127: an eight-sided solid unfolded into a square."""
    n = n / np.abs(n).sum(-1, keepdims=True)
    x, y = n[:, 0], n[:, 1]
    under = n[:, 2] < 0
    fx = np.where(under, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x)
    fy = np.where(under, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    return np.clip(np.round(np.stack([fx, fy], -1) * 127), -127, 127).astype(np.int64)


@dataclass
class Level:
    """One level of detail, as it is written."""

    # Per point: slot, openness, first bone, second bone, share of the second, and three spare.
    looks: np.ndarray
    # (frames, points, 5): place in the model's own steps and folded facing.
    moves: np.ndarray
    faces: np.ndarray
    solid: int


def held_by(piece, bones, parts, on):
    """The two bones each corner follows most, and its share of the second."""
    spots = np.array([bones.index(one) for one in piece.bones])
    if piece.share is None or len(spots) == 1:
        return np.full(len(on), spots[0]), np.full(len(on), spots[-1]), np.zeros(len(on))
    share = np.clip(piece.share, 0, 1)
    if share.ndim == 1:
        share = np.stack([1 - share, share], -1)
    share = np.einsum("nk,nkb->nb", parts, share[piece.faces[on]])
    # In the order the bones come, so that neighbours that follow the same two say so in the same way.
    most = np.sort(np.argsort(share, 1)[:, -2:], 1)
    one, two = (np.take_along_axis(share, most[:, k:k + 1], 1)[:, 0] for k in (0, 1))
    return spots[most[:, 0]], spots[most[:, 1]], two / np.maximum(one + two, 1e-9)


def level(pieces, triangles, slots, bones, step, frames, blocks, floor, depth=0):
    """Thins the pieces to about so many triangles in all and measures every corner that is left."""
    pieces = [p for p in (p.levels[depth] if p.levels else p for p in pieces) if p is not None]
    ready = sum(len(p.faces) for p in pieces if p.facings)
    weigh = [0.0 if p.facings else areas(p.points, p.faces).sum() * p.worth for p in pieces]
    triangles = max(triangles - ready, triangles * LEAST_THINNED)
    want = [triangles * w / max(sum(weigh), 1e-12) for w in weigh]
    # What a small piece cannot use is shared out among the others.
    for _ in range(4):
        spare = sum(max(w - len(p.faces), 0) for w, p in zip(want, pieces))
        room = sum(w for w, p in zip(want, pieces) if w < len(p.faces))
        want = [min(w * (1 + spare / room) if w < len(p.faces) and room > 0 else w, len(p.faces)) for w, p in zip(want, pieces)]
    looks, moves, solid, clear = [], [], [], []
    count = 0
    for piece, wanted in sorted(zip(pieces, want), key=lambda pair: pair[0].clear):
        if piece.facings:
            points, faces = piece.points, piece.faces
            at = faces
            # Every point lies on the first corner it is found at.
            _, first = np.unique(faces.reshape(-1), return_index=True)
            on, parts, rest, facing = first // 3, np.eye(3)[first % 3], points, piece.facings[0]
        else:
            points, faces = thinned(piece, wanted / len(piece.faces))
            tree = tree_of(piece.points, piece.faces)
            way = unit(np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]]))
            pins, known = [], {}
            for f, face in enumerate(faces):
                for v in face:
                    key = (int(v), *np.round(way[f] * 1.5).astype(int))
                    if key not in known:
                        known[key] = len(pins)
                        pins.append((int(v), *pinned(piece, tree, points[v], way[f])))
            at = np.array([[known[(int(v), *np.round(way[f] * 1.5).astype(int))] for v in face] for f, face in enumerate(faces)])
            on = np.array([pin[1] for pin in pins])
            parts = np.array([pin[2] for pin in pins])
            rest = points[[pin[0] for pin in pins]]
            facing = unit(np.einsum("nk,nkd->nd", parts, piece.corners[on]))
        poses = piece.frames or [piece.points]
        placed, faced = [], []
        lie = np.einsum("nk,nkd->nd", parts, piece.points[piece.faces[on]])
        for k in range(frames):
            pose = poses[k % len(poses)]
            if piece.facings:
                placed.append(pose)
                faced.append(piece.facings[k % len(piece.facings)])
                continue
            if len(poses) == 1:
                placed.append(rest)
                faced.append(facing)
                continue
            placed.append(np.einsum("nk,nkd->nd", parts, pose[piece.faces[on]]) + (rest - lie))
            faced.append(unit(np.einsum("nk,nkd->nd", parts, smooth_facing(pose, piece.faces)[piece.faces[on]])))
        opened = openness(rest, facing, blocks, floor=floor)
        cells = np.stack([np.concatenate([np.round(p * (1, -1, 1) / step).astype(np.int64), folded(n * (1, -1, 1))], -1) for p, n in zip(placed, faced)])
        if frames > 1:
            # Moving cloth is told less finely than the eye could see, or its files would be twice as large.
            cells[..., :3] = np.round(cells[..., :3] / MOVE_GRAIN) * MOVE_GRAIN
            cells[1:, :, 3:] = np.clip(cells[:1, :, 3:] + np.round((cells[1:, :, 3:] - cells[:1, :, 3:]) / TURN_GRAIN) * TURN_GRAIN, -127, 127)
        first, second, share = held_by(piece, bones, parts, on)
        look = np.stack([np.full(len(rest), slots.index(piece.slot)), np.round(opened * 255), first, second, np.round(share * 255), *np.zeros((3, len(rest)))], -1).astype(np.int64)
        # Corners that came out the same are kept once.
        whole = np.concatenate([look, cells.transpose(1, 0, 2).reshape(len(rest), -1)], -1)
        _, one, back = np.unique(whole, axis=0, return_index=True, return_inverse=True)
        order = np.argsort(np.argsort(one))
        one = np.sort(one)
        looks.append(look[one])
        moves.append(cells[:, one])
        at = order[back.reshape(-1)][at] + count
        at = at[(at[:, 0] != at[:, 1]) & (at[:, 1] != at[:, 2]) & (at[:, 0] != at[:, 2])]
        (clear if piece.clear else solid).append(at)
        count += len(one)
    if count > MOST_VERTICES:
        raise ValueError(f"{count} points are too many")
    faces = np.concatenate(solid + clear)
    return Level(np.concatenate(looks), np.concatenate(moves, 1), faces, 3 * sum(len(s) for s in solid))


def column(values):
    """Whole numbers as differences from the one before, all their low bytes first and then their high ones."""
    gaps = np.diff(values, prepend=0).astype(np.int64) & 0xFFFF
    return (gaps & 255).astype(np.uint8).tobytes() + (gaps >> 8).astype(np.uint8).tobytes()


def encode(slots, bones, step, frames, box, levels):
    """The file: how long the header is, the header, then every level's columns."""
    header = json.dumps({
        "slots": slots, "bones": bones, "step": step, "frames": frames, "box": [round(float(v), 4) for v in box],
        "levels": [{"vertices": len(one.looks), "indices": int(one.faces.size), "solid": one.solid} for one in levels],
    }, separators=(",", ":")).encode()
    out = [struct.pack("<I", len(header)), header]
    for one in levels:
        out += [one.looks[:, k].astype(np.uint8).tobytes() for k in range(5)]
        for k in range(5):
            # Every frame is told as its difference from the one before.
            told = np.diff(one.moves[:, :, k], axis=0, prepend=0)
            out += [column(row) for row in told]
        out.append(column(one.faces.reshape(-1)))
    return gzip.compress(b"".join(out), 9, mtime=0)


def bake(name, pieces, triangles, slots=None, bones=("root",), floor=0.0, blockers=(), out=OUT):
    """Writes a model with a level of detail for each count of triangles, most first; returns how many bytes it takes.

    `slots` fixes the order of its slots for models that share their colours. `floor` is the ground that shades it from
    below, or None; `blockers` are pieces that shade it without being written, such as the head under a hat.
    """
    slots = list(slots or dict.fromkeys(p.slot for p in pieces))
    bones = list(bones)
    if len(slots) > MOST_SLOTS or len(bones) > MOST_BONES:
        raise ValueError(f"{name}: at most {MOST_SLOTS} slots and {MOST_BONES} bones")
    frames = max(max(len(p.frames), 1) for p in pieces)
    if any(len(p.frames) not in (0, 1, frames) for p in pieces):
        raise ValueError(f"{name}: every moving piece needs {frames} frames")
    every = np.concatenate([pose for p in pieces for pose in (p.frames or [p.points])])
    step = float(np.abs(every).max()) * 1.02 / 32767
    low, high = every.min(0), every.max(0)
    box = (low[0], -high[1], high[0], -low[1], high[2])
    solid = [p for p in (*pieces, *blockers) if not p.clear]
    ends = np.cumsum([0] + [len(p.points) for p in solid])
    blocks = tree_of(np.concatenate([p.points for p in solid]), np.concatenate([p.faces + start for p, start in zip(solid, ends)]))
    levels = [level(pieces, count, slots, bones, step, frames, blocks, floor, depth) for depth, count in enumerate(triangles)]
    data = encode(slots, bones, step, frames, box, levels)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{name}.bin").write_bytes(data)
    print(f"{name}: {' + '.join(str(len(one.faces)) for one in levels)} triangles, {frames} frames, {len(data) / 1024:.0f} KB")
    return len(data)
