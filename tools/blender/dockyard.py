"""What the scripts that bake the Reef Docks share: finishes, a few shapes, and writing a model.

`quayside.py`, `coopYard.py` and `terminal.py` import it. They build with `kit`, in the game's tiles, x ahead (east for a
heading of 0), y to the left and z up from the ground, and paint with `look(finish, colour)`. A level of detail that has no
more triangles than it may is kept as it was built; only what is over is thinned, which tears thin things and dents round
ones, so round things take their sides from `sides(n)`, fewer at each level. The names of the finishes are
those of apps/client/src/drive/finishes.ts, which gives every slot its look by its name. A part follows a bone other than
`root` once `on(bone, part)` has said so.
"""
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np

import kit
import streetCars as street

FINISHES = {
    "plate", "gloss", "wood", "deck", "cloth", "sail", "net", "metal", "rubber", "matt", "glass", "cabin", "lamp",
    "rusty", "iron", "post", "plank", "beam", "stone", "pane", "night",
}
# See-through finishes are drawn last.
CLEAR = {"pane"}
# Triangles in each level of detail.
SMALL, MIDDLE, LARGE = (3600, 1200, 260), (9000, 2400, 480), (20000, 6500, 1500)
# How much of its colour a paint loses to sun and salt.
FADED = 0.12
# From how many sides a face is looked for before it is taken to be hidden, and left out.
GLANCES = 64
# Where on a face it is looked for: its middle and near each corner, as long faces are often hidden only in part.
SPOTS = ((1 / 3, 1 / 3, 1 / 3), (0.9, 0.05, 0.05), (0.05, 0.9, 0.05), (0.05, 0.05, 0.9))
# How many of its sides a round thing keeps at each level of detail.
ROUND = (1.0, 0.55, 0.3)
_looks = {}
_level = 0


def sides(n, least=5):
    """How many sides something round has at the level of detail being built, of the `n` it has up close."""
    return max(round(n * ROUND[_level]), least)


def look(finish, color):
    """A material whose faces go to the slot of this finish and colour."""
    if finish not in FINISHES:
        raise ValueError(f"no such finish: {finish}")
    r, g, b = ((color >> k) & 255 for k in (16, 8, 0))
    grey = round(0.3 * r + 0.59 * g + 0.11 * b)
    name = f"{finish}-{kit.blend(color, grey * 0x010101, FADED):06x}"
    if name not in _looks:
        _looks[name] = bpy.data.materials.new(name)
    return _looks[name]


def on(bone, *parts):
    """Has parts follow a bone; gives them back."""
    for part in parts:
        part["bone"] = bone
    return list(parts)


def whole(*parts):
    """Has parts keep every triangle they are made of, for lettering and thin bars that thinning would tear."""
    for part in parts:
        part["whole"] = 1
    return list(parts)


def turned(profile, material, around=32):
    """A shape turned on a lathe, (radius, height) from below, with `around` sides up close."""
    n = sides(around, 6)
    a = np.arange(n) / n * math.tau
    return kit.skin([np.stack([r * np.cos(a), r * np.sin(a), np.full(n, z)], -1) for r, z in profile], material)


def curve(points, steps=8):
    """Points on a smooth line through others."""
    points = np.asarray(points, float)
    out = []
    for i in range(len(points) - 1):
        p0, p1, p2, p3 = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, len(points) - 1)]
        for t in np.linspace(0, 1, steps, endpoint=False):
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    return np.array([*out, points[-1]])


def rope(path, radius, material, strands=3, lay=7.0, closed=False, bend=0.0):
    """A laid rope along a path: strands that wind round each other, `lay` radii to a turn. Up close it has a row of points
    every sixth of a turn; further off it is a plain cord with one every `bend` tiles, by default a few radii."""
    path = np.asarray(path, float)
    if closed:
        path = np.concatenate([path, path[:1]])
    long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    laid = _level == 0
    count = max(int(long[-1] / (radius * lay / 6 if laid else (bend or radius * 3) * _level)), 4)
    around = (9, 5, 3)[_level]
    at = np.linspace(0, long[-1], count)
    line = np.stack([np.interp(at, long, path[:, k]) for k in range(3)], -1)
    ahead = np.gradient(line, axis=0)
    if closed:
        ahead[0] = ahead[-1] = line[1] - line[-2]
    ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
    side = np.cross(ahead[0], (0.0, 0.0, 1.0) if abs(ahead[0][2]) < 0.9 else (1.0, 0.0, 0.0))
    spin = np.arange(around) / around * math.tau
    rows = []
    for p, w, s in zip(line, ahead, at):
        side = side - w * (side @ w)
        side /= max(np.linalg.norm(side), 1e-9)
        up = np.cross(w, side)
        reach = radius * (0.74 + 0.26 * np.abs(np.cos(strands / 2 * (spin + s / (radius * lay) * math.tau)))) if laid else np.full(around, radius * 0.95)
        rows.append(p + reach[:, None] * (np.cos(spin)[:, None] * side + np.sin(spin)[:, None] * up))
    return kit.skin(np.stack(rows), material, caps=not closed)


def words(text, high, material, deep=0.004, bold=0.0):
    """Lettering in the x-z plane, read from in front (from -y), its foot on z = 0 and its middle on x = 0."""
    data = bpy.data.curves.new("words", "FONT")
    data.body, data.align_x, data.size, data.extrude, data.offset, data.resolution_u = text, "CENTER", high * 1.38, deep / 2, bold, 3
    part = bpy.data.objects.new("words", data)
    bpy.context.scene.collection.objects.link(part)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(part)
    bpy.data.objects.remove(part)
    part = bpy.data.objects.new("words", mesh)
    bpy.context.scene.collection.objects.link(part)
    mesh.materials.clear()
    mesh.materials.append(material)
    part.rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.view_layer.update()
    return part


def bake(name, build, triangles=SMALL, bones=("root",), floor=0.0):
    """Writes one model. `build(level)` returns its parts for level of detail 0, 1 or 2; levels may be built alike, since what
    they have too many triangles of is thinned. `floor` is the ground that shades it from below, None over water."""
    global _level
    levels = []
    for level in range(3):
        kit.reset()
        _level = level
        _looks.clear()
        parts = build(level)
        street.lean_curves(parts, sides=1 if level == 0 else 0)
        bpy.context.view_layer.update()
        pieces = street.sorted_pieces(parts, lambda one: one.split(".")[0], level, {})
        for piece in pieces:
            piece.clear = piece.slot.split("-")[0] in CLEAR
        levels.append(street.in_sight(pieces, floor=-9.0 if floor is None else floor, glances=GLANCES, spots=SPOTS))
    slots = list(dict.fromkeys(p.slot for pieces in levels for p in pieces))
    # Solid slots first, so that see-through ones are drawn over them.
    slots.sort(key=lambda slot: slot.split("-")[0] in CLEAR)
    return street.write(name, levels, triangles, slots, bones, floor)


def main(made):
    """Bakes those of `made` (name: function) that were asked for after `--`, or all; a name ending in `-` means all that begin so."""
    asked = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    names = [name for name in made if not asked or any(name == one or (one.endswith("-") and name.startswith(one)) for one in asked)]
    unknown = [one for one in asked if not one.endswith("-") and one not in made]
    if unknown:
        raise SystemExit(f"no such model: {', '.join(unknown)}")
    # Baking uses no graphics card, so it needs no place in the line for it.
    kit._seat = True
    total = sum(made[name]() for name in names)
    print(f"{len(names)} models, {total / 1024:.0f} KB")
