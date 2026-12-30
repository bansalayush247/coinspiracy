"""Bakes the quarried rock heaped along the breakwater of the Reef Docks for the 3D street view.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/breakwater.py -- [names]

Each model is the heap before one tile of the wall: x runs along the wall, y out to sea, and nought lies on the water. Where
they go is in apps/client/src/drive/openYards.ts.
"""
import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector, noise

from dockyard import bake, look, main

# How high the wall stands over the water; nothing of a rock may lie over its top further in than its edge.
WALL = 0.29
# What of a rock lies deeper than this is left out.
UNDER = -0.05
TONES = (0x8F8B8E, 0xA39B90, 0x7D808B, 0xAAA195)
BUDGET = (4200, 1300, 320)
HEAPS = 5
_balls = {}


def ball(detail):
    """The corners and faces of a ball of radius 1."""
    if detail not in _balls:
        work = bmesh.new()
        bmesh.ops.create_icosphere(work, subdivisions=detail, radius=1)
        work.verts.ensure_lookup_table()
        _balls[detail] = (np.array([v.co[:] for v in work.verts]), [tuple(v.index for v in f.verts) for f in work.faces])
        work.free()
    return _balls[detail]


def rock(at, size, seed, detail):
    """A block as it comes from a quarry: broken along a few flat planes, its edges knocked blunt, its faces rough."""
    rand = random.Random(seed)
    ways, faces = ball(detail)
    planes = []
    # Three pairs of rough faces that are never quite square, and corners broken off them.
    for axis in np.eye(3):
        for s in (-1, 1):
            n = axis * s + np.array([rand.uniform(-0.22, 0.22) for _ in range(3)])
            planes.append((n / np.linalg.norm(n), rand.uniform(0.72, 0.95)))
    for _ in range(7):
        n = np.array([rand.gauss(0, 1) for _ in range(3)])
        planes.append((n / np.linalg.norm(n), rand.uniform(0.84, 1.02)))
    normals, reach = np.array([n for n, _ in planes]), np.array([r for _, r in planes])
    # The higher the power, the sharper the edges where two planes meet.
    blunt = rand.uniform(16, 30)
    radius = (np.clip(ways @ normals.T, 0, None) / reach) ** blunt
    points = ways * (radius.sum(1) ** (-1 / blunt))[:, None]
    shift = Vector((seed * 1.37 % 50, seed * 2.11 % 50, seed * 0.73 % 50))
    rough = np.array([noise.fractal(Vector(p) * 2.1 + shift, 0.8, 2.1, 5) * 0.05 + abs(noise.noise(Vector(p) * 5.3 + shift)) * -0.035 for p in points])
    points = points * (1 + rough)[:, None]
    points *= np.array([1.0, rand.uniform(0.72, 0.95), rand.uniform(0.62, 0.86)]) * size
    turn = np.array(Euler((rand.uniform(-0.35, 0.35), rand.uniform(-0.35, 0.35), rand.uniform(0, math.tau))).to_matrix())
    return points @ turn.T + np.asarray(at, float), faces


def stone_part(points, faces, tone):
    faces = [f for f in faces if max(points[i][2] for i in f) > UNDER]
    mesh = bpy.data.meshes.new("rock")
    mesh.from_pydata(points.tolist(), [], faces)
    mesh.shade_smooth()
    mesh.materials.append(look("stone", tone))
    mesh.update()
    part = bpy.data.objects.new("rock", mesh)
    bpy.context.scene.collection.objects.link(part)
    return part


def resting(points, top, wall=True):
    """A rock moved so that its top lies at a height, and out from the wall as far as it must."""
    points = points + (0, 0, top - points[:, 2].max())
    return points + (0, max(0.012 - points[:, 1].min(), 0), 0) if wall else points


def heap(seed):
    """Large blocks against the wall, smaller ones before them down to the water, and what broke off in between."""
    def build(level):
        rand = random.Random(seed * 101)
        detail = (4, 3, 2)[level]
        parts = []

        def lay(x, y, size, top, wall, small=False):
            number = rand.randrange(10_000)
            points, faces = rock((x, y, 0), size, number, max(detail - (1 if small else 0), 1))
            parts.append(stone_part(resting(points, top, wall), faces, TONES[number % len(TONES)]))

        shift = rand.uniform(-0.05, 0.05)
        for k in range(3):
            lay(-0.34 + k * 0.34 + shift + rand.uniform(-0.05, 0.05), 0.2, rand.uniform(0.19, 0.27), rand.uniform(0.25, 0.37), True)
        for k in range(3):
            lay(-0.38 + k * 0.36 - shift + rand.uniform(-0.06, 0.06), rand.uniform(0.4, 0.52), rand.uniform(0.15, 0.23), rand.uniform(0.13, 0.24), False)
        for k in range(rand.choice((2, 3))):
            lay(rand.uniform(-0.42, 0.42), rand.uniform(0.66, 0.84), rand.uniform(0.11, 0.18), rand.uniform(0.03, 0.11), False)
        for k in range(6):
            y = rand.uniform(0.28, 0.74)
            lay(rand.uniform(-0.46, 0.46), y, rand.uniform(0.045, 0.085), 0.27 - 0.27 * y + rand.uniform(-0.02, 0.03), False, True)
        return parts
    return build


def corner(level):
    """What fills the quarter before a corner of the wall, x and y both running out to sea."""
    rand = random.Random(77)
    detail = (4, 3, 2)[level]
    parts = []
    for x, y, size, top in ((0.16, 0.17, 0.25, 0.33), (0.46, 0.14, 0.2, 0.2), (0.13, 0.5, 0.21, 0.23), (0.42, 0.45, 0.17, 0.12), (0.7, 0.22, 0.13, 0.06), (0.3, 0.72, 0.14, 0.05), (0.3, 0.3, 0.09, 0.24), (0.6, 0.4, 0.07, 0.07), (0.28, 0.58, 0.06, 0.13)):
        number = rand.randrange(10_000)
        points, faces = rock((x, y, 0), size, number, detail if size > 0.1 else max(detail - 1, 1))
        parts.append(stone_part(resting(points, top, False), faces, TONES[number % len(TONES)]))
    return parts


MADE = {f"dock-rocks-{k}": lambda k=k: bake(f"dock-rocks-{k}", heap(k + 3), BUDGET) for k in range(HEAPS)}
MADE["dock-rocks-corner"] = lambda: bake("dock-rocks-corner", corner, BUDGET)

if __name__ == "__main__":
    main(MADE)
