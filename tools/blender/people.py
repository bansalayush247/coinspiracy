"""Bakes the people of the 3D street: robes that swing as they walk, with arms and hands, and hoods up and down.

Run: Blender -b --factory-startup --python-exit-code 1 -P tools/blender/people.py -- [names]

Every robe is cut and trimmed in its own way; the game gives it its colours. Its bones are those of `rig.BONES` and three
more for what hangs at the belt, which the game shows or hides for each person. Hats, hair and faces come from heads.py.
"""
import math
import os
import sys
from dataclasses import dataclass
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import gait
import kit
import rig
import sculpt
from sculpt import Piece

# What hangs at the belt has bones of its own.
BONES = (*rig.BONES, "kitA", "kitB", "kitC")
COLUMNS, ROWS = 216, 92
HEM, NECK = 0.085, 1.5
# Triangles of the levels of detail.
BODY, HOOD, HAND, STRAP = (20000, 5200, 1300), (5200, 1400, 340), (1500, 420, 110), (2400, 500, 150)


@dataclass(frozen=True)
class Cut:
    """How one robe is made."""

    seed: int
    # How wide it is at the hem and at the chest, against the plainest.
    flare: float = 1.0
    chest: float = 1.0
    # How deep its folds are, and how many.
    deep: float = 1.0
    folds: int = 20
    # What lies down its front: "stole", "wrap", "panels" or "buttons".
    front: str = "stole"
    # What holds it at the waist: "leather", "rope" or "sash".
    belt: str = "leather"
    # How far its cape hangs down from the neck, and how wide its cuffs are.
    cape: float = 0.46
    cuff: float = 0.125
    # Bands of trim round the hem: how high over it, how wide.
    bands: tuple = ((0.03, 0.055), (0.11, 0.014))


CUTS = {
    "a": Cut(5),
    "b": Cut(11, flare=0.92, deep=1.15, folds=15, front="wrap", belt="sash", cape=0.3, cuff=0.105, bands=((0.0, 0.03),)),
    "c": Cut(23, flare=0.96, deep=0.8, folds=26, front="panels", belt="rope", cape=0.36, cuff=0.135, bands=((0.05, 0.012), (0.075, 0.012), (0.1, 0.012))),
    "d": Cut(31, flare=0.86, chest=1.03, deep=0.7, folds=12, front="buttons", belt="leather", cape=0.22, cuff=0.09, bands=((0.0, 0.05),)),
    "e": Cut(47, flare=1.08, deep=1.3, folds=17, front="stole", belt="sash", cape=0.55, cuff=0.145, bands=((0.02, 0.02), (0.055, 0.045), (0.12, 0.02))),
}


# From the neck down the chest, as a cape lies over it: how far out, and how high.
CHEST_LINE = np.array(((0.095, 1.56), (0.135, 1.51), (0.172, 1.44), (0.203, 1.35), (0.226, 1.25), (0.246, 1.14), (0.262, 1.03), (0.27, 0.95)))


def ease(x, a, b):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def grid_faces(rows, columns, closed):
    """The triangles of a grid of points, seen from the side its columns turn left round."""
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(columns if closed else columns - 1), indexing="ij")
    a, b = r * columns + c, r * columns + (c + 1) % columns
    d, e = a + columns, b + columns
    return np.concatenate([np.stack([a, b, e], -1).reshape(-1, 3), np.stack([a, e, d], -1).reshape(-1, 3)])


# How many of a dense grid's rows and columns go to one that is kept, at each level of detail.
EVERY = ((2, 2), (4, 4), (9, 9))
# How much further off the wool what is sewn on it lies, where fewer folds are left in it.
OFF = (0.0, 0.007, 0.022)


def kept(count, every, closed):
    """Which of so many rows or columns to keep: the first, the last, and evenly many between them."""
    if closed:
        many = max(3 if count <= 12 else 5, round(count / every))
        return np.arange(many) * count // many
    return np.unique(np.linspace(0, count - 1, max(2, math.ceil((count - 1) / every) + 1)).round().astype(int))


def facing_of(pose, closed):
    """The way every point of a grid faces, to the side its columns turn left round."""
    rows, columns = pose.shape[:2]
    return sculpt.smooth_facing(pose.reshape(-1, 3), grid_faces(rows, columns, closed)).reshape(rows, columns, 3)


def sheet(slot, poses, bones, share=None, closed=True, inside=False, every=EVERY, off=None, rows=None):
    """A piece over a grid of points in one or more poses, each shaped (rows, columns, 3), with all its levels of detail;
    where one of `every` is None it is left out.

    A closed one faces away from its middle, or toward it if `inside`; an open one the side its columns turn left round.
    `off` lifts it along the way it faces at each level; `rows` says which rows each level keeps.
    """
    height, columns = poses[0].shape[:2]
    faced = [facing_of(pose, closed) for pose in poses]
    if closed:
        inside ^= bool((faced[0] * (poses[0] - poses[0].mean(1, keepdims=True))).sum() < 0)
    if inside:
        faced = [-one for one in faced]
    if share is not None:
        share = np.asarray(share)
        share = np.broadcast_to(share, (height, columns, share.shape[2]) if share.ndim == 3 else (height, columns))

    def cut(r, c, lift):
        faces = grid_faces(len(r), len(c), closed)
        faces = faces[:, ::-1] if inside else faces
        placed = [(pose[np.ix_(r, c)] + way[np.ix_(r, c)] * lift).reshape(-1, 3) for pose, way in zip(poses, faced)]
        ways = [way[np.ix_(r, c)].reshape(-1, 3) for way in faced]
        held = None if share is None else share[np.ix_(r, c)].reshape(len(r) * len(c), -1) if share.ndim == 3 else share[np.ix_(r, c)].reshape(-1)
        return Piece(slot, placed[0], faces, ways[0][faces], tuple(bones), held, placed if len(placed) > 1 else [], facings=ways)

    whole = cut(np.arange(height), np.arange(columns), 0.0)
    whole.facings = []
    whole.levels = [None if each is None else cut(kept(height, each[0], False) if rows is None else rows[i], kept(columns, each[1], closed), 0.0 if off is None else off[i]) for i, each in enumerate(every)]
    return whole


class Wool:
    """The robe's surface in every pose, to be asked where a point round it, at a height it has at rest, now lies."""

    def __init__(self, poses, levels):
        self.poses, self.levels = poses, levels
        self.facing = []
        for pose in poses:
            round_ = np.roll(pose, -1, 1) - np.roll(pose, 1, 1)
            up = np.gradient(pose, axis=0)
            self.facing.append(sculpt.unit(np.cross(round_, up)))

    def at(self, angle, height, lift=0.0):
        """The points in every pose; `lift` is how far off the wool."""
        angle, height, lift = np.broadcast_arrays(np.asarray(angle, float), np.asarray(height, float), np.asarray(lift, float))
        columns = self.poses[0].shape[1]
        c = (angle / math.tau * columns) % columns
        r = np.interp(height, self.levels, np.arange(len(self.levels)))
        c0, r0 = np.floor(c).astype(int) % columns, np.minimum(np.floor(r).astype(int), len(self.levels) - 2)
        fc, fr = (c - np.floor(c))[..., None], (r - r0)[..., None]
        c1 = (c0 + 1) % columns
        out = []
        for pose, facing in zip(self.poses, self.facing):
            spot, way = ((1 - fr) * ((1 - fc) * g[r0, c0] + fc * g[r0, c1]) + fr * ((1 - fc) * g[r0 + 1, c0] + fc * g[r0 + 1, c1]) for g in (pose, facing))
            out.append(spot + sculpt.unit(way) * lift[..., None])
        return out


def spanned(poses, reach=7):
    """The robe as a second cloth laid over it feels it: from the top of one fold to the top of the next."""
    out = []
    near = range(-reach, reach + 1)
    for pose in poses:
        flat = sum(np.roll(pose, k, 1) for k in near) / len(near)
        way = sculpt.unit(np.cross(np.roll(flat, -1, 1) - np.roll(flat, 1, 1), np.gradient(flat, axis=0)))
        over = ((pose - flat) * way).sum(-1)
        most = np.max([np.roll(over, k, 1) for k in near], 0)
        most = np.max([most, np.concatenate([most[1:], most[-1:]]), np.concatenate([most[:1], most[:-1]])], 0)
        most = sum(np.roll(most, k, 1) for k in near) / len(near)
        out.append(flat + way * most[..., None])
    return out


# How much of the robe at a height leans with the chest.
def leans(height):
    return ease(height, 0.82, 1.06)


def drape(cut, pick):
    """The robe as it is sewn, before it hangs: rows from the hem up, and their heights."""
    turn = np.arange(COLUMNS) / COLUMNS * math.tau
    levels = HEM + np.linspace(0, 1, ROWS) ** 1.04 * (NECK - HEM)
    folds = [((k + pick.uniform(0.1, 0.9)) / cut.folds * math.tau, pick.uniform(0.07, 0.15) * (18 / cut.folds) ** 0.5, pick.uniform(0.5, 1.0), pick.uniform(-0.3, 0.3)) for k in range(cut.folds)]
    rows = []
    for z in levels:
        heights = (0.0, 0.05, 0.3, 0.7, 0.8, 0.85, 0.92, 1.1, 1.3, 1.42, 1.5)
        wide = np.interp(z, heights, (0.45, 0.435, 0.35, 0.272, 0.246, 0.24, 0.258, 0.28, 0.272, 0.21, 0.125))
        wide = wide * np.interp(z, (0.0, 0.7, 0.85, 1.1), (cut.flare, 1 + (cut.flare - 1) * 0.3, 1.0, cut.chest))
        deep = np.interp(z, heights, (0.88, 0.88, 0.87, 0.82, 0.8, 0.8, 0.8, 0.76, 0.7, 0.72, 0.9))
        loose = cut.deep * np.interp(z, (0.0, 0.5, 0.78, 0.83, 0.94, 1.3, 1.5), (0.125, 0.09, 0.026, 0.014, 0.04, 0.016, 0.0))
        push = 0
        for centre, width, strength, drift in folds:
            gap = (turn - centre - drift * (0.8 - z) + math.pi) % math.tau - math.pi
            push = push + strength * np.exp(-((gap / (width * (1.35 - 0.5 * z))) ** 2))
        reach = wide + loose * (push - 0.55)
        rows.append(np.stack([reach * deep * np.cos(turn), reach * np.sin(turn), np.full(COLUMNS, z)], -1))
    out = np.stack(rows)
    # A hem is never quite level.
    out[0, :, 2] += 0.008 * np.sin(turn * 5 + cut.seed)
    return out, levels


def worn(wool, slot, angle, height, lift, closed=False, every=((1, 2), (2, 4), (4, 9)), off=OFF):
    """A strip lying on the robe: rows up it and columns left round it."""
    angle, height, lift = np.broadcast_arrays(angle, height, lift)
    return sheet(slot, wool.at(angle, height, lift), ("root", "chest"), leans(height), closed, every=every, off=off)


def edge(points, slot, thick, share, bones=("root", "chest"), closed=False, sides=8, every=((1, 1), (3, 2), None), off=None):
    """A cord along points in one or more poses, each shaped (n, 3); `share` is each point's of the second bone."""
    spin = np.arange(sides) / sides * math.tau
    poses = []
    for line in points:
        ahead = np.roll(line, -1, 0) - np.roll(line, 1, 0) if closed else np.gradient(line, axis=0)
        ahead = sculpt.unit(ahead)
        # Carried along from point to point, so that the cord never twists.
        side = [np.cross(ahead[0], (0.0, 0.0, 1.0) if abs(ahead[0][2]) < 0.9 else (1.0, 0.0, 0.0))]
        for way in ahead[1:]:
            side.append(side[-1] - way * (side[-1] @ way))
        side = sculpt.unit(np.stack(side))
        up = np.cross(side, ahead)
        thick_ = np.broadcast_to(np.asarray(thick, float), (len(line),))[:, None, None]
        rows = line[:, None] + thick_ * (np.cos(spin)[None, :, None] * side[:, None] + np.sin(spin)[None, :, None] * up[:, None])
        poses.append(np.concatenate([rows, rows[:1]]) if closed else rows)
    share = np.broadcast_to(np.asarray(share, float), (len(points[0]),))
    share = np.concatenate([share, share[:1]]) if closed else share
    return sheet(slot, poses, bones, np.repeat(share[:, None], sides, 1), every=every, off=off)


def pointed(cut):
    """How much further some capes hang down before and behind, in a point."""
    return 0.09 if cut.seed % 3 == 2 else 0.0


def tucked(cut):
    """How high what lies down the front goes: a little way in under the cape, which lies closer to the chest higher up."""
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(CHEST_LINE, axis=0), axis=1))])
    return min(1.44, float(np.interp(cut.cape, run, CHEST_LINE[:, 1])) - pointed(cut) + 0.012)


def front_of(cut, wool, pick):
    """What lies down the front of a robe; `wool` is it as a second cloth feels it."""
    out = []
    top = tucked(cut)
    if cut.front == "stole":
        # Both ends hang from under the hood past the belt, one a little longer.
        hang = pick.uniform(0.34, 0.48)
        for side in (-1, 1):
            z = np.linspace(hang + 0.03 * side, top, 40)[:, None]
            a = side * np.linspace(0.12, 0.44, 9)[None, :: side] * (0.36 / np.interp(z, (0.3, 0.84, 1.3, 1.44), (0.36, 0.25, 0.3, 0.18)))
            out.append(worn(wool, "accent", a, z, 0.011))
            for low, high in ((0.05, 0.062), (0.075, 0.105), (0.118, 0.13)):
                zb = np.linspace(low, high, 3)[:, None] + hang + 0.03 * side
                out.append(worn(wool, "trim", side * np.linspace(0.13, 0.43, 9)[None, :: side] * (0.36 / np.interp(zb, (0.3, 0.84), (0.36, 0.25))), zb, 0.0145))
            tassels = np.linspace(0.15, 0.41, 7) * side * (0.36 / np.interp(hang, (0.3, 0.84), (0.36, 0.25)))
            for a in tassels:
                zt = np.linspace(hang + 0.03 * side + 0.004, hang + 0.03 * side - 0.045, 5)
                out.append(edge(wool.at(np.full(5, a), zt, 0.012), "trim", (0.004, 0.0055, 0.006, 0.0065, 0.003), 0.0, sides=5))
    elif cut.front == "wrap":
        # The right side is laid over the left and held by the sash.
        z = np.concatenate([np.linspace(HEM + 0.004, 0.8, 34), np.linspace(0.8, top, 22)[1:]])
        lap = np.interp(z, (HEM, 0.8, 1.1, 1.46), (-0.62, -0.42, 0.0, 0.62))[:, None]
        over = np.linspace(0, 1, 16)[None]
        out.append(worn(wool, "robe", lap + over * 1.2, z[:, None], 0.013 * (1 - ease(over, 0.5, 1.0)) + 0.001))
        out.append(worn(wool, "accent", lap + np.linspace(-0.01, 0.2, 7)[None] * (0.27 / np.interp(z, (0.1, 0.8, 1.46), (0.45, 0.25, 0.2)))[:, None], z[:, None], 0.0165))
        out.append(edge(wool.at(lap[:, 0] - 0.01, z, 0.013), "trim", 0.005, leans(z), sides=6))
        low = np.linspace(1.1, top, 10)[:, None]
        # The left side shows above it, up to the neck.
        out.append(worn(wool, "accent", np.interp(low, (1.1, 1.46), (-0.05, -0.62)) + np.linspace(-0.2, 0.0, 6)[None], low, 0.008))
    elif cut.front == "panels":
        # A long panel before and behind, as those who work at a desk or a stove wear.
        for middle, hang in ((0.0, 0.24), (math.pi, 0.2)):
            z = np.concatenate([np.linspace(hang, 0.8, 30), np.linspace(0.8, top, 18)[1:]])[:, None]
            wide = np.linspace(-1, 1, 15)[None] * np.interp(z, (0.2, 0.8, 1.2, 1.46), (0.4, 0.56, 0.54, 0.62))
            out.append(worn(wool, "accent", middle + wide, z, 0.012))
            for side in (-1, 1):
                out.append(edge(wool.at(middle + wide[:, 0] * -side, z[:, 0], 0.013), "trim", 0.0045, leans(z[:, 0]), sides=6))
            out.append(worn(wool, "trim", middle + wide[:1], hang + np.array([0.03, 0.042, 0.054])[:, None], 0.0165))
    else:
        # A buttoned coat: a strip down the middle with loops and horn toggles.
        z = np.concatenate([np.linspace(HEM + 0.004, 0.8, 30), np.linspace(0.8, top, 20)[1:]])[:, None]
        out.append(worn(wool, "robe", np.linspace(-0.2, 0.2, 9)[None] * (0.27 / np.interp(z, (0.1, 0.8, 1.46), (0.42, 0.25, 0.2))), z, 0.012))
        for side in (-1, 1):
            out.append(edge(wool.at(side * 0.2 * (0.27 / np.interp(z[:, 0], (0.1, 0.8, 1.46), (0.42, 0.25, 0.2))), z[:, 0], 0.01), "accent", 0.0045, leans(z[:, 0]), sides=6))
        for high in (0.42, 0.55, 0.68, 0.96, 1.08, 1.2, 1.3):
            wide = 0.05 / np.interp(high, (0.1, 0.8, 1.46), (0.42, 0.25, 0.2))
            a = np.linspace(-wide, wide, 7)
            out.append(edge(wool.at(a, np.full(7, high), 0.022), "trim", np.array((0.003, 0.0085, 0.0105, 0.0115, 0.0105, 0.0085, 0.003)), leans(high), sides=8))
            for side in (-1, 1):
                loop = np.linspace(0, 1, 8)
                out.append(edge(wool.at(side * wide * (0.6 + 1.5 * loop), high + 0.008 * np.sin(loop * math.pi), 0.017), "leather", 0.0035, leans(high), sides=5))
    return out


def belt_of(cut, wool, over, pick):
    """What holds a robe at the waist, and what hangs down from it `over` all that lies down its front."""
    turn = np.arange(120) / 120 * math.tau
    out = []
    if cut.belt == "leather":
        z = np.linspace(0.8, 0.868, 9)
        out.append(worn(wool, "leather", turn[None], z[:, None], (0.017 + 0.012 * np.sin((z - 0.8) / 0.068 * math.pi).clip(0) ** 0.5)[:, None], closed=True))
        for high in (0.809, 0.859):
            out.append(edge(wool.at(turn, np.full(120, high), 0.027), "leather", 0.003, leans(high), closed=True, sides=5, every=((2, 1), None, None)))
        # A square buckle with its tongue, and the end tucked back under a loop.
        ring = [(0.036, -0.036), (0.036, 0.036), (-0.036, 0.036), (-0.036, -0.036)]
        path = np.array([np.add(np.multiply(ring[i], 1 - t), np.multiply(ring[(i + 1) % 4], t)) for i in range(4) for t in np.linspace(0, 1, 6, endpoint=False)])
        out.append(edge(wool.at(path[:, 0] / 0.2, 0.834 + path[:, 1], 0.036), "metal", 0.0072, leans(0.834), closed=True, sides=8))
        out.append(edge(wool.at(np.linspace(-0.18, 0.18, 6), np.full(6, 0.834), 0.04), "metal", 0.005, leans(0.834), sides=6))
        out.append(worn(wool, "leather", np.linspace(-0.62, -0.5, 4)[None], np.linspace(0.796, 0.872, 7)[:, None], 0.034))
        for a in (-0.3, -0.38, -0.46):
            out.append(edge(wool.at(np.array([a, a - 0.03]), np.array([0.834, 0.834]), 0.031), "metal", 0.005, leans(0.834), sides=6))
    elif cut.belt == "rope":
        # A cord wound twice round and knotted, both ends hanging with knots of their own.
        for low in (0.812, 0.848):
            for part in range(3):
                around = np.arange(84) / 84 * math.tau
                twist = around * 15 + part * math.tau / 3
                out.append(edge(wool.at(around, low + 0.0085 * np.sin(twist), 0.024 + 0.0085 * np.cos(twist)), "rope", 0.0098, leans(low), closed=True, sides=5, every=((1, 1), (3, 2), (7, 2))))
        knot = 0.34
        for part in range(3):
            loop = np.linspace(0, math.tau, 26, endpoint=False)
            out.append(edge(wool.at(knot + 0.1 * np.sin(loop) * math.cos(part), 0.83 + 0.026 * np.cos(loop + part), 0.042 + 0.012 * np.cos(2 * loop + part)), "rope", 0.0105, leans(0.83), closed=True, sides=6))
        for a, down in ((knot - 0.07, 0.36), (knot + 0.09, 0.42)):
            z = np.linspace(0.83, down, 40)
            for part in range(3):
                twist = np.linspace(0, 40, 40) + part * math.tau / 3
                out.append(edge(over.at(a + 0.025 * np.sin(twist), z, 0.027 + 0.0065 * np.cos(twist)), "rope", 0.0082, 0.0, sides=5))
            for at in (0.3, 0.62, 0.94):
                k = int(at * 39)
                out.append(edge(over.at(np.full(5, a), np.linspace(z[k] + 0.017, z[k] - 0.017, 5), 0.027), "rope", (0.006, 0.0165, 0.019, 0.0165, 0.006), 0.0, sides=9))
            for b in np.linspace(-0.05, 0.05, 6):
                out.append(edge(over.at(np.linspace(a, a + b, 5), np.linspace(down + 0.004, down - 0.055, 5), 0.027 + 0.05 * abs(b)), "rope", (0.004, 0.005, 0.0055, 0.005, 0.0025), 0.0, sides=5))
    else:
        # A broad cloth sash, folded lengthwise and tied at the side.
        z = np.linspace(0.768, 0.89, 26)
        creases = 0.026 + 0.006 * np.sin(z[:, None] * 190 + 2.2 * np.sin(turn[None] * 2 + cut.seed)) + 0.006 * np.sin((z[:, None] - 0.768) / 0.122 * math.pi)
        out.append(worn(wool, "accent", turn[None], z[:, None], creases * np.sin((z - 0.768) / 0.122 * math.pi).clip(0)[:, None] ** 0.25, closed=True))
        tie = -0.62
        for a, down, wide in ((tie - 0.12, 0.4, 0.17), (tie + 0.1, 0.33, 0.2)):
            z = np.linspace(down, 0.84, 34)[:, None]
            k = np.linspace(-1, 1, 11)[None]
            spreads = np.interp(z, (0.3, 0.6, 0.8, 0.84), (1.0, 0.75, 0.42, 0.3))
            out.append(worn(over, "accent", a + k * wide * spreads, z, 0.027 + 0.007 * np.cos(k * 7 + z * 9) * spreads))
            out.append(worn(over, "trim", a + k * wide * spreads[:3], down + np.array([0.02, 0.03, 0.04])[:, None], 0.032 + 0.007 * np.cos(k * 7 + down * 9)))
        spin, rise = np.linspace(0, math.tau, 24, endpoint=False), np.linspace(-1, 1, 12)
        round_ = np.sqrt(np.clip(1 - rise**2, 0, 1))[:, None]
        out.append(worn(wool, "accent", tie + 0.2 * round_ * np.cos(spin)[None], 0.83 + 0.048 * round_ * np.sin(spin)[None], 0.036 + 0.03 * rise[:, None] + 0.004 * np.sin(spin * 5)[None], closed=True))
    return out


def cape_of(cut, pick):
    """A short cape over the shoulders, where hood and sleeves meet, following both arms a little."""
    turn = np.linspace(0, math.tau, 168, endpoint=False)
    pleats = [(pick.uniform(0, math.tau), pick.uniform(0.1, 0.22), pick.uniform(0.4, 1.0)) for _ in range(9 + cut.seed % 5)]
    v = np.linspace(0, 1, 30)
    # Down over the shoulder: how far out it lies, and how high.
    over = np.array(((0.112, 1.572), (0.17, 1.53), (0.235, 1.475), (0.3, 1.4), (0.352, 1.3), (0.39, 1.18), (0.418, 1.05), (0.43, 0.95)))
    aside = np.sin(turn) ** 2
    rows = []
    for k in v:
        d = k * cut.cape
        (y, zy), (x, zx) = ([np.interp(d, np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]), line[:, i]) for i in (0, 1)] for line in (over, CHEST_LINE))
        ripple = sum(s * np.exp(-((((turn - c + math.pi) % math.tau - math.pi) / w) ** 2)) for c, w, s in pleats)
        fold = (ripple - 0.3) * 0.075 * (d / 0.46) ** 0.9
        # Points before and behind on some, level on others.
        point = pointed(cut) * k**2 * np.abs(np.cos(turn)) ** 3
        rows.append(np.stack([(x + fold * 0.8) * np.cos(turn), (y + fold) * np.sin(turn), zx + (zy - zx) * aside - point], -1))
    rows = np.stack(rows[::-1])
    side = np.sin(turn)
    follow = 0.6 * ease(np.abs(side), 0.3, 0.95)[None] * ease(v[::-1], 0.15, 1)[:, None]
    share = np.stack([1 - follow, np.where(side > 0, follow, 0), np.where(side < 0, follow, 0)], -1)
    bones = ("chest", "upperL", "upperR")
    out = [sheet("robe", [rows], bones, share)]
    under = np.stack([rows[r] - facing_of(rows, True)[r] * 0.012 for r in (0, 2, 4)])
    out.append(sheet("lining", [np.concatenate([rows[:1], under])], bones, share[[0, 0, 2, 4]], inside=True, every=((1, 2), (3, 4), None)))
    # The trim lies on the wool, round its edge and as far up it as it is wide.
    up = max(1, round((0.027 if cut.front != "buttons" else 0.012) / (cut.cape / 29)))
    faced = facing_of(rows, True)
    faced *= np.sign((faced[0] * (np.cos(turn)[:, None] * (1, 0, 0) + np.sin(turn)[:, None] * (0, 1, 0))).sum())
    band = np.stack([rows[0] - faced[0] * 0.004, *(rows[k] + faced[k] * 0.006 for k in range(up + 1)), rows[up + 1] + faced[up + 1] * 0.001])
    out.append(sheet("trim" if cut.front != "buttons" else "accent", [band], bones, share[[0, *range(up + 2)]]))
    return out


def arm_line(side):
    """Down the middle of a hanging sleeve: evenly spaced points, and how far along it each is."""
    j = rig.JOINTS
    knots = np.array([(0.0, 0.1, 1.4), j["upperL"], j["lowerL"], j["handL"]]) * (1, side, 1)
    fine = np.concatenate([np.linspace(a, b, 24, endpoint=False) for a, b in zip(knots, knots[1:])] + [knots[-1:]])
    for _ in range(60):
        fine[1:-1] = (fine[:-2] + 2 * fine[1:-1] + fine[2:]) / 4
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    t = np.linspace(0, 1, 50)
    return np.stack([np.interp(t * run[-1], run, fine[:, i]) for i in range(3)], -1), t


def sleeves_of(cut, pick):
    """Both sleeves, hanging, with the elbow's creases and the cuff's trim and lining."""
    out = []
    spin = np.linspace(0, math.tau, 64, endpoint=False)
    for side, end in ((1, "L"), (-1, "R")):
        line, t = arm_line(side)
        ahead = sculpt.unit(np.gradient(line, axis=0))
        across = sculpt.unit(np.cross(ahead, (1.0, 0.0, 0.0)))
        front = np.cross(across, ahead)
        girth = np.interp(t, (0, 0.2, 0.45, 0.62, 0.8, 1), (0.085, 0.098, 0.094, 0.082, (0.09 + cut.cuff) / 2, cut.cuff))
        phase = pick.uniform(0, math.tau, 5)
        rows = []
        for i, k in enumerate(t):
            bent = math.exp(-(((k - 0.56) / 0.15) ** 2))
            ruck = 0.012 * bent * np.sin(k * 74 + 1.8 * np.cos(spin + phase[0])) * (0.5 + 0.5 * np.cos(spin - 0.4)) - 0.006 * bent
            long = 0.011 * ease(k, 0.55, 1) * np.cos(spin * 5 + phase[1] + k * 3) + 0.006 * np.cos(spin * 3 + phase[2] + k * 5)
            # A wide cuff hangs lower behind.
            sag = 1 + (0.42 * ease(k, 0.6, 1) * (cut.cuff - 0.07) / 0.06) * np.maximum(-np.cos(spin), 0)
            reach = (girth[i] + ruck + long) * sag
            rows.append(line[i] + reach[:, None] * (np.cos(spin)[:, None] * front[i] + np.sin(spin)[:, None] * across[i]))
        rows = np.stack(rows)
        elbow = ease(t, 0.47, 0.7)
        share = np.stack([1 - ease(t, 0.02, 0.2), ease(t, 0.02, 0.2) * (1 - elbow), elbow], -1)
        share = np.repeat(share[:, None], 64, 1)
        bones = ("chest", f"upper{end}", f"lower{end}")
        inner = np.stack([line[k] + (rows[k] - line[k]) * 0.88 for k in (-1, -3, -6, -10, -15)])
        out.append(sheet("robe", [np.concatenate([rows, inner[:1]])], bones, np.concatenate([share, share[-1:]])))
        out.append(sheet("lining", [inner], (f"lower{end}",), inside=True))
        band = (-4, -3, -2, -1) if cut.belt != "sash" else (-7, -5, -3, -1)
        out.append(sheet("trim" if cut.front != "wrap" else "accent", [np.stack([line[k] + (rows[k] - line[k]) * 1.022 for k in band])], (f"lower{end}",)))
    return out


def hand(curls, spread=0.0, thumb=0.6, thumb_out=0.5):
    """A left hand from the wrist at the origin, fingers along -z, palm toward -y and thumb toward +x.

    `curls` is how far each finger is closed, from the first to the last, 0 straight to 1 in the palm.
    """
    lumps = [((0, 0.002, -0.052), 0.043, (1.0, 0.5, 1.28)), ((0.022, -0.006, -0.036), 0.026, (0.9, 0.72, 1.3)), ((-0.02, -0.004, -0.04), 0.025, (0.8, 0.66, 1.4)), ((0, 0, 0.0), 0.0285, (1.0, 0.76, 1.8)), ((0, 0, 0.045), 0.03, (1.0, 0.8, 1.6))]
    long = (0.93, 1.03, 0.97, 0.78)
    for i, x in enumerate((0.0315, 0.0105, -0.0105, -0.03)):
        at, turn, fan = np.array((x, 0.002, -0.094 + 0.006 * abs(i - 1.2))), 0.0, (x / 0.03) * spread
        lumps.append((tuple(at), 0.0145, (1, 1, 1)))
        for j, (span, thick) in enumerate(((0.043, 0.0132), (0.029, 0.0122), (0.022, 0.011))):
            turn += curls[i] * (1.35, 1.6, 0.95)[j]
            way = np.array((math.sin(fan) * math.cos(turn), -math.sin(turn), -math.cos(turn) * math.cos(fan)))
            for k in np.linspace(0, 1, 6)[1:]:
                lumps.append((tuple(at + way * span * long[i] * k), thick * (1.08 if k == 1 and j < 2 else 1.0) * (0.94 if i == 3 else 1), (1, 1, 1)))
            at = at + way * span * long[i]
    at, turn = np.array((0.03, -0.008, -0.03)), 0.0
    for span, thick, bend in ((0.036, 0.0145, 0.0), (0.03, 0.0128, 0.5), (0.024, 0.0112, 0.4)):
        turn += thumb * bend
        way = sculpt.unit(np.array((math.sin(thumb_out) * math.cos(turn), -math.sin(turn) - 0.25 * thumb, -math.cos(thumb_out) * math.cos(turn * 0.6))))
        lumps += [(tuple(at + way * span * k), thick, (1, 1, 1)) for k in np.linspace(0, 1, 6)]
        at = at + way * span
    work = bmesh.new()
    for spot, radius, squash in lumps:
        bmesh.ops.create_icosphere(work, subdivisions=2, radius=radius, matrix=Matrix.Translation(spot) @ Matrix.Diagonal((*squash, 1)))
    mesh = bpy.data.meshes.new("hand")
    work.to_mesh(mesh)
    work.free()
    part = bpy.data.objects.new("hand", mesh)
    bpy.context.scene.collection.objects.link(part)
    melt = part.modifiers.new("melt", "REMESH")
    melt.mode, melt.voxel_size, melt.use_smooth_shade = "VOXEL", 0.0032, True
    round_ = part.modifiers.new("ease", "SMOOTH")
    round_.iterations = 5
    return part


HANDS = {
    "rest": dict(curls=(0.2, 0.26, 0.32, 0.38), thumb=0.5, thumb_out=0.35),
    "open": dict(curls=(0.02, 0.0, 0.02, 0.04), spread=0.24, thumb=0.1, thumb_out=0.85),
    "hold": dict(curls=(0.86, 0.9, 0.92, 0.95), thumb=1.5, thumb_out=0.4),
    "shaka": dict(curls=(0.98, 1.0, 1.0, 0.0), spread=0.3, thumb=0.05, thumb_out=1.15),
}


# Drawn a little larger than life, as hands look thin beside wide sleeves.
HAND_SIZE = 1.16


def hands_of(kind, sides=("L", "R"), worth=5.0):
    """Hands where the arms' ends lie at rest."""
    part = hand(**HANDS[kind])
    j = rig.JOINTS
    way = Vector(np.subtract(j["handL"], j["lowerL"])).normalized()
    x = (Vector((1, 0, 0)) - way * way.x).normalized()
    z = -way
    part.matrix_world = Matrix.Translation(Vector(j["handL"])) @ Matrix((x, z.cross(x), z)).transposed().to_4x4() @ Matrix.Scale(HAND_SIZE, 4)
    out = []
    for side in sides:
        for piece in sculpt.grab(part, "hand", (f"hand{side}",), worth=worth):
            if side == "R":
                piece.points = piece.points * (1, -1, 1)
                piece.corners = piece.corners[:, ::-1] * (1, -1, 1)
                piece.faces = piece.faces[:, ::-1]
            out.append(piece)
    return out


def boots_of(cut, still):
    """Boots that step under the hem."""
    work = bmesh.new()
    lumps = [((0.0, 0, z), 0.052 + 0.012 * ease(z, 0.02, 0.2), (1.05, 0.9, 1)) for z in np.linspace(-0.01, 0.2, 10)] + [((-0.012, 0, -0.04), 0.05, (1.05, 0.86, 0.8))]
    lumps += [((x, 0.004 * math.sin(x * 14), -0.045 + 0.012 * (1 - x / 0.15)), r, (1.15, 0.98, 0.72)) for x, r in ((0.03, 0.053), (0.06, 0.052), (0.09, 0.052), (0.12, 0.051), (0.145, 0.045), (0.162, 0.036))]
    for spot, radius, squash in lumps:
        bmesh.ops.create_icosphere(work, subdivisions=3, radius=radius, matrix=Matrix.Translation(spot) @ Matrix.Diagonal((*(float(s) for s in squash), 1)))
    mesh = bpy.data.meshes.new("boot")
    work.to_mesh(mesh)
    work.free()
    part = bpy.data.objects.new("boot", mesh)
    bpy.context.scene.collection.objects.link(part)
    melt = part.modifiers.new("melt", "REMESH")
    melt.mode, melt.voxel_size, melt.use_smooth_shade = "VOXEL", 0.006, True
    part.modifiers.new("ease", "SMOOTH").iterations = 4
    made = sculpt.grab(part, "boot")[0]
    made.points[:, 2] = np.maximum(made.points[:, 2], -0.078)
    sole = np.array([[(x * 1.0 + 0.004, y, z) for x, y in zip(*outline(1.0 if z < -0.066 else 0.97))] for z in (-0.085, -0.066, -0.062)])
    pieces = []
    for side in (1, -1):
        steps = [gait.leg(0, side, 1.0)] + ([] if still else [gait.leg(k / gait.FRAMES + (0 if side == 1 else 0.5), side) for k in range(gait.FRAMES)])

        def posed(points):
            out = []
            for _, knee, ankle, pitch in steps:
                on_foot, on_shin = np.array(gait.boot_at(ankle, pitch)), np.array(gait.limb(knee, ankle))
                a = points @ on_foot[:3, :3].T + on_foot[:3, 3]
                b = (points - (0, 0, gait.SHIN)) @ on_shin[:3, :3].T + on_shin[:3, 3]
                share = ease(points[:, 2], -0.01, 0.07)[:, None]
                out.append(a * (1 - share) + b * share)
            return out
        moved = posed(made.points)
        pieces.append(Piece("boot", moved[0], made.faces, sculpt.smooth_facing(moved[0], made.faces)[made.faces], ("root",), None, moved if len(moved) > 1 else [], worth=0.9))
        pieces.append(sheet("leather", [p.reshape(sole.shape) for p in posed(sole.reshape(-1, 3))], ("root",)))
    return pieces


def outline(grow):
    """Round the sole of a boot: lengthwise and across."""
    a = np.linspace(0, math.tau, 28, endpoint=False)
    x = 0.058 + 0.14 * np.cos(a)
    return x, grow * np.sin(a) * (0.046 + 0.012 * np.cos(a - 0.3))


def hung(wool, parts, slots, bone, angle, height=0.79, lift=0.045, turn=0.0, scale=1.0):
    """Things that hang at the belt by their tops at the origin, looking along -y, and swing with the robe."""
    spot, way = wool.at(angle, height, lift)[0], wool.at(angle, height, lift + 0.01)[0]
    out_ = way - spot
    kit.place(parts, spot, (0, 0, math.degrees(math.atan2(out_[1], out_[0])) + 90 + turn), scale)
    bpy.context.view_layer.update()
    moves = [pose - rest for pose, rest in zip(wool.at(angle, 0.62, lift), [wool.at(angle, 0.62, lift)[0]] * len(wool.poses))]
    pieces = []
    for part in parts:
        for piece in sculpt.grab(part, slots, (bone,), worth=1.5):
            swing = ease(-(piece.points[:, 2] - spot[2]), -0.02, 0.2)[:, None]
            if len(moves) > 1:
                piece.frames = [piece.points + swing * move * 0.9 for move in moves]
            pieces.append(piece)
    return pieces


# The slot of a thing at the belt by the material it was made with.
def by_stuff(name):
    return "metal" if name.startswith("metal") else "leather" if name.startswith("leather") else "paper" if name.startswith("paper") else "rope"


def pouch(pick):
    strap, gold = kit.paint(0x5A3524, 0.6, kind="leather"), kit.paint(0xE0AE4C, 0.4, 0.9)
    sack = [[(r * math.cos(a) * (1 + 0.1 * math.sin(a * 6)), r * 0.72 * math.sin(a), z) for a in np.linspace(0, math.tau, 40, endpoint=False)] for r, z in ((0.004, -0.165), (0.046, -0.156), (0.066, -0.11), (0.055, -0.06), (0.022, -0.026), (0.037, 0.004))]
    return [kit.skin(sack[::-1], strap), kit.torus((0, 0, -0.024), 0.025, 0.0055, gold, sides=18), kit.tube([(0.02, -0.01, -0.03), (0.045, -0.03, -0.055), (0.05, -0.035, -0.09)], 0.0035, strap), kit.ball((0.05, -0.035, -0.094), 0.008, gold, 2)]


def keys(pick):
    gold = kit.paint(0xE0AE4C, 0.4, 0.9)
    parts = [kit.torus((0, 0, -0.035), 0.036, 0.0045, gold, (90, 0, 0), 22)]
    for lean in (-18, -3, 14, 27):
        long = pick.uniform(0.09, 0.12)
        key = [kit.drum((0, 0, -long / 2 - 0.04), 0.0055, long, gold, sides=8), kit.torus((0, 0, -0.032), 0.015, 0.0042, gold, (90, 0, 0), 14), kit.box((0.014, 0, -long - 0.028), (0.024, 0.006, 0.012), gold, 0.001), kit.box((0.011, 0, -long - 0.01), (0.018, 0.006, 0.009), gold, 0.001)]
        parts += kit.place(key, (0, pick.uniform(-0.006, 0.006), -0.036), (0, lean, 0))
    return parts


def ledger(pick):
    strap, gold = kit.paint(0x5A3524, 0.6, kind="leather"), kit.paint(0xE0AE4C, 0.4, 0.9)
    return [kit.box((0, 0, -0.095), (0.13, 0.05, 0.17), strap, 0.008), kit.box((0.006, 0, -0.095), (0.127, 0.038, 0.156), kit.paint(0xE8D8B4, 0.9, kind="paper"), 0.002), kit.box((0, -0.027, -0.095), (0.02, 0.006, 0.176), gold, 0.002), kit.box((0.045, -0.027, -0.095), (0.012, 0.008, 0.03), gold, 0.002), kit.tube([(-0.04, 0, -0.01), (-0.02, 0, 0.03), (0.02, 0, 0.03), (0.04, 0, -0.01)], 0.005, strap)]


def scroll_case(pick):
    strap, gold = kit.paint(0x5A3524, 0.6, kind="leather"), kit.paint(0xE0AE4C, 0.4, 0.9)
    parts = [kit.drum((0, 0, 0), 0.032, 0.26, strap, sides=22, bevel=0.006)] + [kit.torus((0, 0, z), 0.033, 0.0045, gold, sides=22) for z in (-0.12, -0.09, 0.09, 0.12)]
    return kit.place(parts, (0, 0, -0.05), (0, 62, 0)) + [kit.tube([(-0.06, 0, -0.03), (-0.03, 0, 0.03), (0.05, 0, 0.03), (0.07, 0, -0.08)], 0.004, strap)]


def flask(pick):
    strap, gold = kit.paint(0x7A5434, 0.6, kind="leather"), kit.paint(0xE0AE4C, 0.4, 0.9)
    body = [[(r * math.cos(a), r * 0.62 * math.sin(a), z) for a in np.linspace(0, math.tau, 32, endpoint=False)] for r, z in ((0.004, -0.19), (0.05, -0.182), (0.068, -0.13), (0.058, -0.075), (0.02, -0.045), (0.017, -0.012), (0.02, -0.006))]
    return [kit.skin(body[::-1], strap), kit.drum((0, 0, 0.004), 0.016, 0.026, gold, sides=16, bevel=0.003), kit.torus((0, 0, -0.13), 0.066, 0.004, strap, (0, 0, 0), 30)]


def beads(pick):
    wood = kit.paint(0x6B4A2E, 0.5)
    loop = [(0.036 * math.sin(a), 0, -0.11 + 0.11 * math.cos(a)) for a in np.linspace(0, math.tau, 30, endpoint=False)]
    gold = kit.paint(0xE0AE4C, 0.4, 0.9)
    return [kit.ball(p, 0.0105 if i % 6 else 0.0135, gold if i % 6 == 0 else wood, 2) for i, p in enumerate(loop)] + [kit.drum((0, 0, -0.262), 0.004, 0.06, gold, sides=8), kit.ball((0, 0, -0.232), 0.012, gold, 2)]


def seal(pick):
    gold, wax = kit.paint(0xE0AE4C, 0.4, 0.9), kit.paint(0x5A3524, 0.6, kind="leather")
    chain = [kit.torus((0, 0, -0.012 - 0.018 * k), 0.0085, 0.0028, gold, (90, 0, 90 * (k % 2)), 12) for k in range(6)]
    return chain + [kit.drum((0, 0, -0.155), 0.04, 0.014, gold, sides=36, bevel=0.003, turn=(90, 0, 0)), kit.torus((0, -0.008, -0.155), 0.033, 0.004, gold, (90, 0, 0), 30), kit.drum((0, -0.009, -0.155), 0.016, 0.008, wax, sides=6, turn=(90, 0, 0))]


# What each robe may have at its belt, where round it, in radians from the front.
KEPT = {
    "a": ((pouch, 0.95), (keys, -0.85), (scroll_case, math.pi - 0.5)),
    "b": ((flask, 1.15), (beads, 0.62), (pouch, -1.35)),
    "c": ((ledger, -0.95), (keys, 1.25), (beads, -0.45)),
    "d": ((ledger, 1.05), (scroll_case, math.pi + 0.4), (seal, -0.8)),
    "e": ((seal, 0.7), (pouch, 1.3), (flask, math.pi - 0.75)),
}


def swung(name, grid, levels, seed):
    """The robe's walk, kept in the folder `SWINGS` names, if any, while trying out what is sewn on it."""
    if "SWINGS" not in os.environ:
        return gait.swing(grid, levels, seed)
    held = Path(os.environ["SWINGS"]) / f"{name}.npz"
    if held.exists() and np.allclose(np.load(held)["grid"], grid):
        return list(np.load(held)["poses"])
    poses = gait.swing(grid, levels, seed)
    np.savez(held, grid=grid, poses=np.stack(poses))
    return poses


def robe(name, still=False):
    """A whole robe with its arms, as pieces."""
    cut = CUTS[name]
    pick = np.random.default_rng(cut.seed)
    grid, levels = drape(cut, pick)
    poses = [grid] if still else swung(name, grid, levels, cut.seed)
    wool = Wool(poses, levels)
    turn = np.arange(COLUMNS) / COLUMNS * math.tau
    # Most triangles go to what moves.
    rows = [np.unique(np.searchsorted(levels, np.concatenate([np.linspace(HEM, 0.8, low), np.linspace(0.8, NECK, high)])).clip(0, ROWS - 1)) for low, high in ((27, 11), (13, 6), (6, 4))]
    pieces = [sheet("robe", poses, ("root", "chest"), leans(levels)[:, None], rows=rows)]
    # The hem is turned under and sewn.
    under = wool.at(turn[None], np.array([HEM, HEM + 0.004, HEM + 0.05])[:, None], np.array([0.0, -0.011, -0.012])[:, None])
    pieces.append(sheet("robe", under, ("root",), inside=True))
    for low, wide in cut.bands:
        z = HEM + low + np.linspace(0, wide, 5)
        pieces.append(worn(wool, "trim" if wide < 0.04 or cut.front == "stole" else "accent", turn[None], z[:, None], (0.004 + 0.004 * np.sin(np.linspace(0, math.pi, 5)))[:, None], closed=True))
    over = Wool(spanned(poses), levels)
    pieces += front_of(cut, over, pick) + belt_of(cut, wool, over, pick) + cape_of(cut, pick) + sleeves_of(cut, pick) + hands_of("rest") + boots_of(cut, still)
    for bone, (make, angle) in zip(("kitA", "kitB", "kitC"), KEPT[name]):
        pieces += hung(wool, make(pick), by_stuff, bone, np.array(angle), lift=0.05 if cut.belt != "sash" else 0.058)
    return pieces


def strap_of(pieces):
    """A strap from the right shoulder to the left hip, lying on all that a robe's `pieces` are, for a bag or a board."""
    near = [p for p in pieces if set(p.bones) <= {"root", "chest"} or p.bones == ("chest", "upperL", "upperR")]
    starts = np.cumsum([0] + [len(p.points) for p in near])
    robe_ = sculpt.tree_of(np.concatenate([p.points for p in near]), np.concatenate([p.faces + start for p, start in zip(near, starts)]))
    turn = np.linspace(-math.pi / 2, math.pi * 1.5, 128, endpoint=False)
    high = np.interp(np.cos(turn - math.pi / 2), (-1, -0.6, 0.6, 1), (1.5, 1.4, 0.92, 0.8))
    reach = []
    for a, z in zip(turn, high):
        # Felt over its whole width, so that no fold comes through.
        hits = [robe_.ray_cast(Vector((math.cos(a) * 1.2, math.sin(a) * 1.2, z + dz)), Vector((-math.cos(a), -math.sin(a), 0)))[0] for dz in (-0.02, 0.0, 0.02)]
        reach.append(max(math.hypot(hit.x, hit.y) for hit in hits if hit is not None))
    reach = np.max([np.roll(reach, k) for k in range(-3, 4)], 0)
    for _ in range(5):
        reach = (np.roll(reach, 1) + 2 * reach + np.roll(reach, -1)) / 4
    middle = np.stack([(reach + 0.007) * np.cos(turn), (reach + 0.007) * np.sin(turn), high], -1)
    way = sculpt.unit(np.roll(middle, -1, 0) - np.roll(middle, 1, 0))
    out_ = np.stack([np.cos(turn), np.sin(turn), 0.9 * (np.sin(turn) < -0.75)], -1)
    out_ = sculpt.unit(out_ - way * (out_ * way).sum(1, keepdims=True))
    across = np.cross(way, out_)
    rim = ((-1, 0), (-0.92, 1), (0, 1.15), (0.92, 1), (1, 0), (0.92, -1), (0, -1), (-0.92, -1))
    rows = np.stack([middle + across * u * 0.0195 + out_ * v * 0.005 for u, v in rim], 1)
    share = leans(np.concatenate([high, high[:1]]))[:, None]
    made = [sheet("strap", [np.concatenate([rows, rows[:1]])], ("root", "chest"), share, every=((1, 1), (3, 2), (7, 4)))]
    at = int(np.argmin(np.abs(turn - 0.15)))
    square = np.array([np.add(np.multiply(c, 1 - t), np.multiply(d, t)) for c, d in zip(((-1, -1), (1, -1), (1, 1), (-1, 1)), ((1, -1), (1, 1), (-1, 1), (-1, -1))) for t in np.linspace(0, 1, 5, endpoint=False)])
    ring = middle[at] + out_[at] * 0.008 + square[:, :1] * 0.022 * way[at] + square[:, 1:] * 0.027 * across[at]
    made.append(edge([ring], "metal", 0.0048, leans(high[at]), closed=True, sides=7))
    return made


@dataclass(frozen=True)
class Cowl:
    """How one hood is made: how far its peak droops, how roomy it is, and whether its edge is rolled or trimmed."""

    seed: int
    room: float = 1.0
    droop: float = 0.0
    slack: float = 0.011
    rolled: bool = False


COWLS = {"a": Cowl(5), "b": Cowl(12, room=1.04, droop=1.0, slack=0.014, rolled=True), "c": Cowl(29, room=1.09, droop=0.25, slack=0.017)}


def between(rings, steps):
    """Rings with `steps` smooth ones from each to the next."""
    out = []
    for i in range(len(rings) - 1):
        p0, p1, p2, p3 = rings[max(i - 1, 0)], rings[i], rings[i + 1], rings[min(i + 2, len(rings) - 1)]
        for t in np.linspace(0, 1, steps, endpoint=False):
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    return np.stack([*out, rings[-1]])


def hood_up(cowl):
    """A hood worn up; the face in it comes from heads.py."""
    pick = np.random.default_rng(cowl.seed)
    around = np.linspace(0, math.tau, 144, endpoint=False)
    c, s = np.cos(around), np.sin(around)
    creases = [(pick.uniform(0, math.tau), pick.uniform(0.07, 0.16), pick.uniform(0.5, 1)) for _ in range(9)]
    crease = sum(k * np.exp(-((((around - a + math.pi) % math.tau - math.pi) / w) ** 2)) for a, w, k in creases)

    def hoop(back, wide, high, z, wrinkle=0.0):
        # As close to the head as wool lies.
        back, wide, high, z = back * 0.92, wide * 0.87, high * 0.87, 1.55 + (z - 1.55) * 0.87
        reach = (1 + (crease - 0.4) * wrinkle) * (1 + (cowl.room - 1) * ease(back, -0.25, 0.0))
        beak = -0.06 * np.maximum(s, 0) ** 2 + 0.05 * np.minimum(s, 0)
        near = max(0.0, 1 - (back + 0.25) / 0.3)
        peak = 1 + 0.16 * np.maximum(s, 0) ** 6
        x = -(back + beak * near)
        return np.stack([x, 0.9 * wide * reach * c * (1 - 0.2 * np.maximum(s, 0)), z + high * reach * peak * s], -1)

    d = cowl.droop
    shell = [hoop(*r) for r in ((0.02, 0.17, 0.2, 1.76), (-0.12, 0.172, 0.222, 1.76), (-0.215, 0.176, 0.238, 1.76), (-0.246, 0.186, 0.25, 1.76, 0.01), (-0.24, 0.2, 0.264, 1.76, 0.02), (-0.2, 0.212, 0.274, 1.76, 0.03), (-0.1, 0.228, 0.29, 1.765, 0.05), (0.0, 0.238, 0.3, 1.765, 0.07), (0.09, 0.226, 0.282, 1.755, 0.12), (0.17, 0.19, 0.238, 1.735, 0.2), (0.235 + 0.02 * d, 0.138, 0.178, 1.7, 0.26), (0.29 + 0.04 * d, 0.088, 0.112, 1.645 - 0.03 * d, 0.28), (0.33 + 0.03 * d, 0.05, 0.06, 1.585 - 0.12 * d, 0.24), (0.35 + 0.01 * d, 0.034 * d + 0.004, 0.03 * d + 0.005, 1.54 - 0.22 * d), *(((0.35, 0.02, 0.018, 1.24), (0.345, 0.003, 0.003, 1.17)) if d > 0.5 else ()))]
    dense = between(shell, 5)
    back = -dense[..., 0]
    slack = np.clip((back - 0.05) / 0.12, 0, 1) * np.clip((1.86 - dense[..., 2]) / 0.16, 0, 1) * np.clip((dense[..., 2] - 1.5) / 0.05, 0, 1)
    dense[..., 0] -= slack * cowl.slack * np.sin((dense[..., 2] + 1.6 * dense[..., 1] ** 2 + 0.05 * dense[..., 1] * (cowl.seed % 3 - 1)) * 62 + cowl.seed)
    bones = ("chest", "head")
    holds = lambda grid: ease(grid[..., 2], 1.48, 1.62)
    out = [sheet("robe", [dense[14:]], bones, holds(dense[14:])), sheet("lining", [dense[:16]], bones, holds(dense[:16]), inside=True)]
    # Under it the wool is gathered round the neck and runs out over the shoulders.
    gather = []
    for v in np.linspace(0, 1, 16):
        deep, wide = (np.interp(v, (0, 0.4, 0.75, 1), each) for each in ((0.15, 0.13, 0.118, 0.105), (0.215, 0.165, 0.135, 0.12)))
        pucker = 0.007 * np.sin(v * 26 + 1.5 * np.sin(around + cowl.seed)) + 0.006 * np.sin(around * 9 + cowl.seed) * (1 - v)
        gather.append(np.stack([(deep + pucker) * c - 0.012 * v, (wide + pucker) * s, np.full_like(c, 1.44 + 0.115 * v)], -1))
    gather = np.stack(gather)
    out.append(sheet("robe", [gather], bones, ease(gather[..., 2], 1.52, 1.62)))
    if cowl.rolled:
        lip = dense[14]
        out.append(edge([lip], "robe", 0.0145 + 0.003 * np.cos(around * 7), holds(lip), bones, closed=True, sides=10))
    else:
        band = np.stack([hoop(-0.249, 0.19, 0.254, 1.76), hoop(-0.253, 0.194, 0.258, 1.76), hoop(-0.248, 0.198, 0.262, 1.76)])
        out.append(sheet("trim", [band], bones, holds(band)))
    return out


def hood_down(cowl):
    """The same hood pushed back: bunched round the neck, its bag hanging behind."""
    pick = np.random.default_rng(cowl.seed + 100)
    around = np.linspace(0, math.tau, 128, endpoint=False)
    spin = np.linspace(0, math.tau, 60, endpoint=False)
    back = (1 - np.cos(around)) / 2
    middle = np.stack([(0.125 + 0.02 * back) * np.cos(around) - 0.012, (0.135 + 0.012 * back) * np.sin(around), 1.49 + 0.075 * back**1.3], -1)
    thick = 0.042 + 0.034 * back**1.5
    out_ = np.stack([np.cos(around), np.sin(around), np.zeros_like(around)], -1)
    phase = pick.uniform(0, math.tau, 4)
    rows = []
    for k in spin:
        fold = 0.2 * np.sin(4 * k + 1.5 * np.sin(around + phase[0]) + phase[1]) + 0.09 * np.sin(7 * k + 3 * around + phase[2]) + 0.05 * np.sin(around * 9 + phase[3])
        reach = thick * (1 + fold)
        rows.append(middle + (reach * np.cos(k) * 1.15)[:, None] * out_ + (reach * np.sin(k) * 0.92)[:, None] * np.array((0, 0, 1.0)))
    ring = np.stack([*rows, rows[0]]).transpose(1, 0, 2)
    ring = np.concatenate([ring, ring[:1]])
    pieces = [sheet("robe", [ring], ("chest",))]
    lip = rows[17]
    pieces.append(edge([lip], "trim" if not cowl.rolled else "robe", 0.006 if not cowl.rolled else 0.012, 0.0, ("chest",), closed=True, sides=8))
    # The bag lies on the cape, slack and pointed.
    long = 0.36 + 0.16 * cowl.droop
    bag = []
    for v in np.linspace(0, 1, 46):
        wide = np.interp(v, (0, 0.12, 0.35, 0.7, 0.92, 1), (0.13, 0.165, 0.17, 0.095 - 0.04 * cowl.droop, 0.03, 0.003)) * cowl.room
        deep = np.interp(v, (0, 0.2, 0.5, 0.8, 1), (0.05, 0.062, 0.055, 0.032, 0.003))
        z = 1.565 - long * v
        rest = np.interp(z, (1.0, 1.1, 1.25, 1.38, 1.47, 1.56), (0.33, 0.325, 0.305, 0.26, 0.2, 0.13)) + deep * 0.75
        y = wide * np.cos(spin)
        swag = np.sin((z + 1.7 * y**2) * 70 + phase[0]) * 0.011 + np.sin(spin * 5 + phase[1] + 5 * v) * 0.004
        bag.append(np.stack([-(rest + (deep + swag * min(1, 3 * v, 6 * (1 - v))) * np.sin(spin)), y, z - 0.02 * np.cos(spin) ** 2 * v], -1))
    pieces.append(sheet("robe", [np.stack(bag)], ("chest",)))
    return pieces


def main():
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    wanted = lambda name: not names or name in names
    kit._seat = True
    # Every robe has all its slots in one order, so that the game's colours fit any of them.
    slots = ["robe", "lining", "accent", "trim", "leather", "metal", "rope", "paper", "boot", "hand"]
    for name in CUTS:
        if wanted(f"body-{name}"):
            kit.reset()
            pieces = robe(name, still="--still" in names)
            sculpt.bake(f"body-{name}", pieces, BODY, slots, BONES)
            sculpt.bake(f"strap-{name}", strap_of(pieces), STRAP, None, BONES, floor=None, blockers=pieces)
    for name, cowl in COWLS.items():
        if wanted(f"hood-{name}"):
            kit.reset()
            sculpt.bake(f"hood-{name}", hood_up(cowl), HOOD, ["robe", "lining", "trim"], BONES, floor=None, blockers=sculpt.grab(rig.bare_head(), "robe"))
        if wanted(f"cowl-{name}"):
            kit.reset()
            sculpt.bake(f"cowl-{name}", hood_down(cowl), HOOD, ["robe", "trim"], BONES, floor=None, blockers=sculpt.grab(rig.bare_head(), "robe"))
    for kind in ("open", "hold", "shaka"):
        if wanted(f"hand-{kind}"):
            kit.reset()
            sculpt.bake(f"hand-{kind}", hands_of(kind, ("R",)), HAND, ["hand"], BONES, floor=None)


main()
