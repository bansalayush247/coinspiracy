"""Renders the explorer islands as the game sees them, from the layouts tools/blender/islands.ts wrote.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/islands.py -- LAYOUTS OUT [--draft] [--only ground|props] [island ...]

Each island becomes two pictures with a clear background: NAME-ground.webp, its beach, grass, paths and court with the
shadows of all that stands there, and NAME-props.webp, a sheet of its building and every prop by itself. `places.json`
says where on the sheet each is and where in the world it goes, in world pixels.
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import kit  # noqa: E402
from island_props import FLAT, U, flag, fresh, raise_prop, turned  # noqa: E402
from kit import ball, blend, box, linear, natural, paint, place, slab, solid, stone, tube  # noqa: E402
from nature import grass, leaves  # noqa: E402
from solids import ACROSS, HALF_H, HALF_W, RIGHT, RISE, TOWARD, Made, afternoon, frame, raise_shapes  # noqa: E402

SAMPLES = 96
DRAFT_SAMPLES = 20
# The ground is soft enough to be kept at less than the size it is shown at.
GROUND_SCALE = 0.75
GROUND_QUALITY = 80
PROPS_QUALITY = 82
SHEET_WIDE = 2048
GAP = 4
# How far apart the sheet's pictures stand along the view, so that none throws its shadow on another.
APART = 8
UP = Vector((-TOWARD.x * math.tan(math.pi / 6), -TOWARD.y * math.tan(math.pi / 6), math.cos(math.pi / 6)))
CELL = 0.085
SHORE = 1.035

# Every island's own land: three greens, dry beach, how much shingle is in it, and what its paths are laid with.
LAND = {
    "mint": dict(greens=(0x84B636, 0xAACE46, 0x5C9A32), sand=0xF2CE8C, shingle=0.08, path=0xD6BC8C, flag=0xE4D8C0, laid=0.78, tall=1.0, bloom=(0xF6F0E0, 0xF2C83C, 0xF0A0B8), blooms=1500),
    "signing": dict(greens=(0xB8A83C, 0xD8BC4C, 0x949434), sand=0xF2C880, shingle=0.12, path=0xCE9A6C, flag=0xD89A74, laid=0.9, tall=1.35, bloom=(0xD8483A, 0xF0B83C, 0xE8785A), blooms=1500),
    "council": dict(greens=(0x5E963E, 0x78AC4E, 0x4A7E3A), sand=0xE8CC9C, shingle=0.15, path=0xCCBCA8, flag=0xDCD2DA, laid=1.0, tall=0.6, bloom=(0xB89AE0, 0xF4F0F4, 0xD8B8F0), blooms=900),
    "watchtower": dict(greens=(0x6E8644, 0x8E8A48, 0x506E42), sand=0xB8AE9A, shingle=0.85, path=0xA49A88, flag=0x9CA2A4, laid=0.85, tall=1.2, bloom=(0xA878A8, 0xC898C0, 0xE8E0D0), blooms=3200),
    "reef": dict(greens=(0x6EB43C, 0x98CC46, 0x4A9438), sand=0xFAE2AE, shingle=0.03, path=0xEAD6AA, flag=0xF4EAD4, laid=0.35, tall=0.95, bloom=(0xF07898, 0xFFF4E0, 0xF6A848), blooms=1100),
}


class Lie:
    """How the land lies: for any spot, how far out it is, and how near a path, the court or the lagoon."""

    def __init__(self, data):
        self.data = data
        self.turns = np.linspace(0, math.tau, len(data["coast"]) + 1)
        self.coast = np.array(data["coast"] + data["coast"][:1])
        self.grass = np.array(data["grass"] + data["grass"][:1])

    def out(self, x, y):
        """The share of the way to the waterline, and to the edge of the grass."""
        dx, dy = (x - self.data["middle"]["x"]) / self.data["radius"]["x"], (y - self.data["middle"]["y"]) / self.data["radius"]["y"]
        a, r = np.arctan2(dy, dx) % math.tau, np.hypot(dx, dy)
        return r / np.interp(a, self.turns, self.coast), r / np.interp(a, self.turns, self.grass)

    def path(self, x, y):
        """Tiles to the nearest path's edge; less than nothing on it."""
        near = np.full(np.shape(x), 99.0)
        for walk in self.data["walks"]:
            # A line `width` art units thick on the screen, back on the ground it was drawn over.
            half = walk["width"] / 57.2
            for (ax, ay), (bx, by) in zip(walk["points"], walk["points"][1:]):
                long = (bx - ax) ** 2 + (by - ay) ** 2
                t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long, 0, 1)
                near = np.minimum(near, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) - half)
        return near

    def court(self, x, y):
        court = self.data["court"]
        return np.full(np.shape(x), 99.0) if court is None else np.hypot(x - court[0], y - court[1]) - court[2] - 0.06

    def lagoon(self, x, y, wide=610, high=223):
        """1 at the lagoon's waterline, less inside it."""
        pool = self.data["lagoon"]
        if pool is None:
            return np.full(np.shape(x), 99.0)
        return np.hypot((x - y - pool["x"] + pool["y"]) * HALF_W / wide, (x + y - pool["x"] - pool["y"]) * HALF_H / high)

    def grassy(self, x, y):
        _, g = self.out(x, y)
        return (g < 0.985) & (self.path(x, y) > 0.05) & (self.court(x, y) > 0.05) & (self.lagoon(x, y, 680, 268) > 1) & ~self.indoors(x, y)

    def indoors(self, x, y):
        return np.any([(x > f["x0"]) & (x < f["x1"]) & (y > f["y0"]) & (y < f["y1"]) for f in self.data["floors"]] or [np.zeros(np.shape(x), bool)], axis=0)


def ripple(x, y, seed, size):
    """Soft uneven bumps from -1 to 1, for where noise nodes cannot reach."""
    rng = np.random.default_rng(seed)
    total = 0
    for _ in range(7):
        a, k = rng.uniform(0, math.tau), rng.uniform(0.6, 1.7) / size
        total = total + np.sin((x * math.cos(a) + y * math.sin(a)) * k * math.tau + rng.uniform(0, 6))
    return total / 7


def steps(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fall(s):
    """How far the beach has dropped at a share of the way out: gently, 1 at the waterline."""
    return np.clip((s - 0.915) / 0.085, 0, None) ** 1.9


def terrain(lie, look):
    """The island's surface as one fine mesh; its shader reads where it is from the mesh."""
    data = lie.data
    mx, my, rx, ry = data["middle"]["x"], data["middle"]["y"], data["radius"]["x"] * 1.1, data["radius"]["y"] * 1.1
    xs, ys = np.arange(mx - rx, mx + rx, CELL), np.arange(my - ry, my + ry, CELL)
    x, y = np.meshgrid(xs, ys)
    s, g = lie.out(x, y)
    path, court, pool = lie.path(x, y), lie.court(x, y), lie.lagoon(x, y)
    bank = data["bank"] * U
    z = -bank * fall(s)
    inland = 1 - steps(0.9, 0.97, s)
    z += 0.02 * ripple(x, y, 3, 3.1) * inland * np.clip(np.minimum(path, court) * 2, 0, 1)
    z += (0.02 * ripple(x, y, 5, 0.7) + 0.008 * ripple(x, y, 6, 0.24)) * steps(0.9, 0.95, s) * (1 - steps(0.965, 0.99, s))
    z -= 0.018 * steps(0.06, -0.06, path)
    z -= 0.55 * steps(1.04, 0.42, pool) + 0.05 * steps(1.12, 1.0, pool)
    keep = s < SHORE + 0.01
    rows, columns = x.shape
    index = np.arange(rows * columns).reshape(rows, columns)
    quads = np.stack([index[:-1, :-1], index[1:, :-1], index[1:, 1:], index[:-1, 1:]], -1).reshape(-1, 4)
    quads = quads[keep.ravel()[quads].all(axis=1)]
    used, flat = np.unique(quads, return_inverse=True)
    mesh = bpy.data.meshes.new("land")
    spots = np.stack([x, -y, z], -1).reshape(-1, 3)[used]
    fill(mesh, spots, flat.reshape(-1, 4))
    for name, value in (("shore", s), ("green", g), ("path", path), ("court", court), ("pool", pool)):
        mesh.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", np.clip(value, -9, 9).ravel()[used].astype(np.float32))
    mesh.shade_smooth()
    mesh.materials.append(land_material(look, data))
    part = bpy.data.objects.new("land", mesh)
    bpy.context.scene.collection.objects.link(part)
    return part


def fill(mesh, spots, faces):
    """Loads corners and equally sided faces into a mesh, many thousands at once."""
    count, sides = faces.shape
    mesh.vertices.add(len(spots))
    mesh.vertices.foreach_set("co", np.asarray(spots, np.float32).ravel())
    mesh.loops.add(count * sides)
    mesh.loops.foreach_set("vertex_index", np.asarray(faces, np.int32).ravel())
    mesh.polygons.add(count)
    mesh.polygons.foreach_set("loop_start", np.arange(0, count * sides, sides, dtype=np.int32))
    mesh.update(calc_edges=True)


def land_material(look, data):
    """Dry sand to wet sand to nothing, turf, trodden paths laid with flags, and the lagoon's bed, by distance."""
    m = Made("land")

    def field(name):
        node = m.nodes.new("ShaderNodeAttribute")
        node.attribute_name = name
        return node.outputs["Fac"]

    def between(value, low, high):
        """0 below `low`, 1 above `high`, smooth between; the other way round if they are swapped."""
        node = m.nodes.new("ShaderNodeMapRange")
        node.interpolation_type = "SMOOTHSTEP"
        m.put(value, node.inputs["Value"])
        node.inputs["From Min"].default_value, node.inputs["From Max"].default_value = low, high
        return node.outputs["Result"]

    def cells(scale, warp=0.0):
        """Stones lying close: how far a spot is from its stone's edge, and the stone's own number."""
        at = m.where
        if warp > 0:
            twist = m.nodes.new("ShaderNodeTexNoise")
            twist.inputs["Scale"].default_value = scale * 0.8
            m.links.new(m.where, twist.inputs["Vector"])
            add = m.nodes.new("ShaderNodeVectorMath")
            add.operation = "MULTIPLY_ADD"
            m.links.new(twist.outputs["Color"], add.inputs[0])
            add.inputs[1].default_value = (warp, warp, 0)
            m.links.new(m.where, add.inputs[2])
            at = add.outputs[0]
        flat = m.nodes.new("ShaderNodeMapping")
        flat.inputs["Scale"].default_value = (1, 1, 0)
        m.links.new(at, flat.inputs[0])
        found = []
        for feature, output in (("DISTANCE_TO_EDGE", "Distance"), ("F1", "Color")):
            node = m.nodes.new("ShaderNodeTexVoronoi")
            node.voronoi_dimensions, node.feature = "2D", feature
            node.inputs["Scale"].default_value = scale
            m.links.new(flat.outputs[0], node.inputs["Vector"])
            found.append(node.outputs[output])
        split = m.nodes.new("ShaderNodeSeparateColor")
        m.links.new(found[1], split.inputs[0])
        return found[0], split.outputs[0], split.outputs[1]

    def off(value, by):
        """`value` pushed about by noise, `by` being (noise, reach)."""
        noise, reach = by
        return m.sums("ADD", value, m.sums("MULTIPLY", m.sums("SUBTRACT", noise, 0.5), reach))

    shore, green, path, court, pool = (field(n) for n in ("shore", "green", "path", "court", "pool"))
    coarse, middling, fine, grit = m.noise(0.55, 6), m.noise(2.4, 7), m.noise(16, 6), m.noise(95, 3)

    sand = natural(look["sand"])
    dark = tuple(c * 0.66 for c in sand[:3]) + (1,)
    dry = m.mix(dark, tuple(min(1, c * 1.12) for c in sand[:3]) + (1,), between(m.sums("ADD", m.sums("MULTIPLY", middling, 0.6), m.sums("MULTIPLY", fine, 0.4)), 0.3, 0.62))
    dry = m.mix(dry, dark, m.sums("MULTIPLY", between(grit, 0.6, 0.72), 0.55))
    height = m.sums("ADD", m.sums("MULTIPLY", fine, 0.5), m.sums("MULTIPLY", grit, 0.12))

    gap, own, other = cells(16, 0.05)
    pebble = m.mix(m.mix(linear(0x6E6A68), linear(0xB4A898), own), linear(0x8A6E60), between(other, 0.8, 0.82))
    pebble = m.mix(linear(0x5A5048), pebble, between(gap, 0.0, 0.2))
    stony = m.sums("MULTIPLY", between(m.sums("ADD", m.sums("MULTIPLY", middling, 0.6), m.sums("MULTIPLY", coarse, 0.4)), 0.72 - look["shingle"] * 0.55, 0.78 - look["shingle"] * 0.55), 0.92)
    dry = m.mix(dry, pebble, stony)
    height = m.sums("ADD", height, m.sums("MULTIPLY", m.sums("MULTIPLY", between(gap, 0.0, 0.3), stony), 1.4))

    # The tide's work: a line of weed where it turned, darkening sand, and a film of water at the edge.
    tide = off(shore, (middling, 0.012))
    weed = m.sums("MULTIPLY", m.sums("MULTIPLY", between(m.sums("ABSOLUTE", m.sums("SUBTRACT", tide, 0.968)), 0.0035, 0.0008), between(fine, 0.46, 0.6)), 0.8)
    wet = between(tide, 0.972, 0.992)
    beach = m.mix(dry, linear(0x4A3A24), weed)
    beach = m.mix(beach, m.mix(beach, (0.36, 0.31, 0.27, 1), 1.0, "MULTIPLY"), wet)

    turf = m.mix(natural(look["greens"][2]), natural(look["greens"][1]), between(middling, 0.36, 0.64))
    turf = m.mix(turf, linear(0x5A4A2E), m.sums("MULTIPLY", between(fine, 0.5, 0.68), 0.6))
    turf = m.mix(turf, (0.55, 0.55, 0.5, 1), 0.7, "MULTIPLY")
    grown = m.sums("MULTIPLY", between(off(green, (middling, 0.05)), 1.0, 0.972), between(off(pool, (middling, 0.12)), 1.17, 1.21))
    color = m.mix(beach, turf, grown)

    trod = natural(look["path"])
    track = m.mix(tuple(c * 0.62 for c in trod[:3]) + (1,), trod, between(m.sums("ADD", m.sums("MULTIPLY", fine, 0.6), m.sums("MULTIPLY", grit, 0.4)), 0.34, 0.62))
    gap, own, other = cells(2.7, 0.16)
    flags = natural(look["flag"])
    slate = m.vary(m.mix(tuple(c * 0.68 for c in flags[:3]) + (1,), flags, own), fine, 0.3)
    laid = m.sums("MULTIPLY", between(off(gap, (fine, 0.06)), 0.035, 0.06), m.sums("LESS_THAN", other, look["laid"]))
    laid = m.sums("MULTIPLY", laid, between(off(path, (own, 0.2)), -0.02, -0.05))
    track = m.mix(track, slate, laid)
    on_path = between(off(path, (fine, 0.22)), 0.05, -0.03)
    color = m.mix(color, track, on_path)
    height = m.mix(height, m.sums("ADD", m.sums("MULTIPLY", laid, 1.5), m.sums("MULTIPLY", fine, 0.4)), on_path)

    near_court = between(off(court, (fine, 0.25)), 0.16, 0.02)
    color = m.mix(color, tuple(c * 0.5 for c in trod[:3]) + (1,), m.sums("MULTIPLY", near_court, 0.8))

    if data["lagoon"] is not None:
        # The bed takes the colour the water over it would give it, with a net of sunlight on the shallows.
        net, _, _ = cells(3.2, 0.3)
        lit = m.sums("MULTIPLY", between(net, 0.07, 0.0), between(pool, 0.35, 0.8))
        bed = m.mix(linear(0x0C6E8E), linear(0x2FB6BE), between(pool, 0.3, 0.72))
        bed = m.mix(bed, linear(0x9FE0CC), between(pool, 0.68, 0.99))
        bed = m.mix(bed, linear(0x1E6A6E), m.sums("MULTIPLY", between(off(coarse, (middling, 0.5)), 0.52, 0.62), 0.5))
        bed = m.mix(bed, (0.9, 1.0, 0.92, 1), m.sums("MULTIPLY", lit, 0.2))
        color = m.mix(color, m.mix(color, (0.55, 0.5, 0.42, 1), 1.0, "MULTIPLY"), between(off(pool, (middling, 0.03)), 1.05, 1.02))
        color = m.mix(color, bed, between(pool, 1.01, 0.97))

    rough = m.sums("SUBTRACT", 0.95, m.sums("MULTIPLY", wet, 0.74))
    m.finish(color, rough, height, 0.03, 0.75)
    clear = m.nodes.new("ShaderNodeBsdfTransparent")
    both = m.nodes.new("ShaderNodeMixShader")
    m.links.new(between(off(shore, (middling, 0.02)), SHORE - 0.006, 1.006), both.inputs[0])
    m.links.new(clear.outputs[0], both.inputs[1])
    m.links.new(m.shader.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    return m.material


def blade_material():
    """Grass: each blade in its own colour, sunlight glowing through it."""
    m = Made("blades")
    thin = m.nodes.new("ShaderNodeBsdfTranslucent")
    m.links.new(m.paint, thin.inputs["Color"])
    both = m.nodes.new("ShaderNodeMixShader")
    both.inputs[0].default_value = 0.4
    m.finish(m.paint, 0.55)
    m.links.new(m.shader.outputs[0], both.inputs[1])
    m.links.new(thin.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    return m.material


def painted(spots, faces, colors, material):
    mesh = bpy.data.meshes.new("many")
    fill(mesh, spots, faces)
    mesh.color_attributes.new("paint", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.asarray(colors, np.float32).ravel())
    mesh.materials.append(material)
    part = bpy.data.objects.new("many", mesh)
    bpy.context.scene.collection.objects.link(part)
    return part


def meadow(lie, look, seed):
    """The grass itself, in drifts of taller and shorter, drier and greener, and the flowers in it."""
    rng = np.random.default_rng(seed)
    data = lie.data
    mx, my, rx, ry = data["middle"]["x"], data["middle"]["y"], data["radius"]["x"], data["radius"]["y"]
    count = 105000
    x, y = mx + rng.uniform(-rx, rx, count), my + rng.uniform(-ry, ry, count)
    x, y = x[lie.grassy(x, y)], y[lie.grassy(x, y)]
    _, g = lie.out(x, y)
    drift = ripple(x, y, seed + 1, 2.3)
    # Rank grass at the edges of the walks and the beach, where nobody treads or mows.
    edge = np.clip(1 - np.minimum(lie.path(x, y), lie.court(x, y)) / 0.25, 0, 1)
    dune = steps(0.9, 0.98, g)
    blades = 6
    x, y, drift, dune, edge = (np.repeat(v, blades) for v in (x, y, drift, dune, edge))
    n = len(x)
    x, y = x + rng.normal(0, 0.035, n), y + rng.normal(0, 0.035, n)
    tall = 0.058 * look["tall"] * rng.uniform(0.5, 1.35, n) * (1 + 0.4 * drift + 0.5 * edge * rng.uniform(0, 1, n) + 1.1 * dune)
    turn, bend = rng.uniform(0, math.tau, n), tall * rng.uniform(0.1, 0.7, n)
    wide = 0.0075 * rng.uniform(0.7, 1.4, n)
    c, s = np.cos(turn), np.sin(turn)
    left = np.stack([x - s * wide, -(y + c * wide), np.full(n, -0.02)], -1)
    right = np.stack([x + s * wide, -(y - c * wide), np.full(n, -0.02)], -1)
    tip = np.stack([x + c * bend, -(y + s * bend), tall], -1)
    spots = np.stack([left, right, tip], 1).reshape(-1, 3)
    base, dry, deep = (np.array(natural(k)[:3]) for k in look["greens"])
    straw = np.array(natural(0xC8B070)[:3])
    k = np.clip(0.5 + 0.55 * drift + rng.normal(0, 0.22, n), 0, 1)[:, None]
    tone = np.where(k < 0.5, deep + (base - deep) * k * 2, base + (dry - base) * (k * 2 - 1))
    tone = tone + (straw - tone) * np.clip(0.7 * dune + (rng.uniform(0, 1, n) < 0.07) * 0.6, 0, 0.85)[:, None]
    tone = np.clip(tone * rng.uniform(0.75, 1.35, n)[:, None], 0, 1)
    paints = np.concatenate([np.repeat(tone * np.array([0.6]), 2, axis=0).reshape(n, 2, 3), (tone * 1.15).reshape(n, 1, 3)], 1).reshape(-1, 3)
    painted(spots, np.arange(n * 3).reshape(-1, 3), np.concatenate([paints, np.ones((n * 3, 1))], 1), blade_material())

    patches = rng.uniform(-1, 1, (46, 2)) * np.array([rx, ry]) * 0.9 + np.array([mx, my])
    here = patches[rng.integers(len(patches), size=look["blooms"])] + rng.normal(0, 0.42, (look["blooms"], 2))
    here = here[lie.grassy(here[:, 0], here[:, 1])]
    blossoms([(px, -py, rng.uniform(0.05, 0.1)) for px, py in here], look["bloom"], 0.025, rng)


def blossoms(spots, tones, size, rng):
    """Open flowers of five petals round a yellow eye, tipped toward the light."""
    verts, colors, faces = [], [], []
    for x, y, z in spots:
        tone = np.array(natural(tones[int(rng.integers(len(tones)))])[:3]) * rng.uniform(0.85, 1.25)
        s, start = size * rng.uniform(0.7, 1.25), rng.uniform(0, math.tau)
        lean = rng.normal(0, 0.35, 2)
        for i in range(5):
            a = start + i * math.tau / 5
            k = len(verts)
            for r, da in ((0.15, 0), (0.95, -0.42), (1.15, 0), (0.95, 0.42)):
                px, py = s * r * math.cos(a + da), s * r * math.sin(a + da)
                verts.append((x + px, y + py, z + px * lean[0] + py * lean[1] + 0.25 * s * r))
                colors.append((*np.clip(tone, 0, 1), 1))
            faces.append((k, k + 1, k + 2, k + 3))
        k = len(verts)
        for i in range(4):
            a = i * math.tau / 4
            verts.append((x + s * 0.3 * math.cos(a), y + s * 0.3 * math.sin(a), z + 0.35 * s))
            colors.append(linear(0xF0C040))
        faces.append((k, k + 1, k + 2, k + 3))
    if verts:
        painted(verts, np.array(faces), colors, blade_material())


def flower_bed(prop, rng):
    """A low mound of leaves crowded with one kind of flower."""
    pick = np.random.default_rng(prop["i"] + 5)
    around = pick.normal(0, 1, (520, 2))
    around /= np.maximum(1, np.linalg.norm(around, axis=1) / 1.0)[:, None]
    spots = around * pick.uniform(0.2, 1, (520, 1)) ** 0.5 * np.array([0.52, 0.42])
    high = 0.13 * (1 - 0.7 * (spots ** 2).sum(axis=1) / 0.28)
    parts, _ = fresh(lambda: (
        leaves([((x, y, h * 0.8), (x, y, 0.4)) for (x, y), h in zip(np.repeat(spots, 3, axis=0) + pick.normal(0, 0.03, (1560, 2)), np.repeat(high, 3))], 0.03, 0x5E7E3E, prop["i"], 1.6),
        blossoms([(x, y, h + 0.03) for (x, y), h in zip(spots[:230], high)], (prop["color"], prop["color"], 0xFFF4E4), 0.036, pick),
    ))
    return parts


def star_on_sand(prop, rng):
    """A starfish, five tapering arms humped in the middle and beaded along the back."""
    skin_ = paint(blend(prop["color"], 0xC87850, 0.25), 0.8, kind="leather")
    turn, reach = np.linspace(0, math.tau, 100, endpoint=False), 0.125
    arm = np.abs((turn * 5 / math.tau) % 1 - 0.5) * 2
    edge = reach * (0.34 + 0.66 * arm ** 2.2)
    rows = [[(e * f * math.cos(a), e * f * math.sin(a), 0.032 * (1 - f ** 2.2) + 0.004) for a, e in zip(turn, edge)] for f in np.linspace(0.02, 1, 12)]
    parts = [kit.skin(rows, skin_)]
    pale = paint(blend(prop["color"], 0xFFF0D8, 0.6), 0.8)
    for i in range(5):
        for f in (0.2, 0.4, 0.6, 0.78):
            a = (i + 0.0) * math.tau / 5 + 0.0
            parts.append(ball((reach * f * math.cos(a), reach * f * math.sin(a), 0.032 * (1 - f ** 2) + 0.006), 0.006, pale, 1))
    return parts


def strand(lie, look, seed):
    """What the sea leaves on a beach: pebbles, shells and bleached wood."""
    rng = np.random.default_rng(seed)
    mx, my, rx, ry = (lie.data["middle"]["x"], lie.data["middle"]["y"], lie.data["radius"]["x"], lie.data["radius"]["y"])

    def spot(low, high):
        a, k = rng.uniform(0, math.tau), rng.uniform(low, high)
        k *= np.interp(a, lie.turns, lie.coast)
        return mx + math.cos(a) * rx * k, -(my + math.sin(a) * ry * k)

    count = 130 if look["shingle"] > 0.5 else 70
    for i in range(count):
        x, y = spot(0.93, 0.995)
        s = np.hypot(0, lie.out(np.array(x), np.array(-y))[0])
        r = rng.uniform(0.02, 0.055) * (1.7 if look["shingle"] > 0.5 and i % 4 == 0 else 1)
        z = -lie.data["bank"] * U * float(fall(s))
        stone((x, y, z), r, (0x8E867E, 0xB4A898, 0x6E6664, 0xC4B49A)[i % 4], i, (1.2, 0.9, 0.6), 2)
    shell = [paint(c, 0.45, kind="varnish") for c in (0xF6EADA, 0xE8B8A0, 0xD8C0B0)]
    for i in range(46):
        x, y = spot(0.935, 0.965)
        fan = [[(0.034 * f * math.sin(a) * (1 + 0.05 * math.cos(a * 22)), 0.034 * f * math.cos(a), 0.012 * math.sin(f * 2.4) + 0.004) for a in np.linspace(-1.1, 1.1, 23)] for f in np.linspace(0.05, 1, 7)]
        place([kit.skin(fan, shell[i % 3], closed=False)], (x, y, 0.004 - lie.data["bank"] * U * float(fall(lie.out(np.array(x), np.array(-y))[0]))), (0, 0, rng.uniform(0, 360)))
    for i in range(5):
        x, y = spot(0.94, 0.958)
        long, turn = rng.uniform(0.35, 0.7), rng.uniform(0, 360)
        wood = tube([(-long / 2, 0, 0.03), (-long * 0.15, rng.uniform(-0.06, 0.06), 0.04), (long * 0.2, rng.uniform(-0.05, 0.05), 0.03), (long / 2, 0, 0.05)], rng.uniform(0.018, 0.032), paint(0xB8A894, 0.9, kind="wood"))
        twig = tube([(long * 0.1, 0, 0.03), (long * 0.25, 0.1, 0.07)], 0.011, paint(0xB8A894, 0.9, kind="wood"))
        place([wood, twig], (x, y, 0), (0, 0, turn))


def ring_stones(rows, color, seed, tone=0.16, top=0.035, joint=0.012):
    """Paving cut to rings: (inner radius, outer radius, count, turn) each, every stone a little apart from its neighbours."""
    rng = random.Random(seed)
    piles = [([], []) for _ in range(3)]
    for r0, r1, count, turn in rows:
        for i in range(count):
            a0, a1 = turn + i * math.tau / count, turn + (i + 1) * math.tau / count
            verts, faces = rng.choice(piles)
            high = top + rng.uniform(-0.006, 0.006)
            n = max(2, math.ceil((a1 - a0) / 0.09))
            k = len(verts)
            ins, outs = joint / 2 / max(r0, 0.05), joint / 2 / r1
            loop = [(r1 - joint / 2, a) for a in np.linspace(a0 + outs, a1 - outs, n)] + ([(r0 + joint / 2, a) for a in np.linspace(a1 - ins, a0 + ins, n)] if r0 > 0.02 else [(0.012, (a0 + a1) / 2)])
            size = len(loop)
            verts += [(r * math.cos(a), r * math.sin(a), z) for z in (-0.05, high) for r, a in loop]
            faces += [tuple(range(k + size, k + 2 * size))] + [(k + j, k + (j + 1) % size, k + size + (j + 1) % size, k + size + j) for j in range(size)]
    return [solid(v, f, paint(blend(color, (0xFFF8EC, 0x8A7A70, 0x6A5E5C)[i], (0.12, tone * 0.7, tone * 1.6)[i]), 0.82, kind="stone"), 0.006) for i, (v, f) in enumerate(piles) if v]


def inlay(points, color, z, metal=0.0, rough=0.5):
    """A thin flat piece let into the paving."""
    part = slab([(x, y) for x, y in points], 0.012, paint(color, rough, metal, kind=None if metal else "stone"), 0.002)
    return place([part], (0, 0, z), (-90, 0, 0))[0]


def hoop(r0, r1, color, z, metal=0.0):
    around = np.linspace(0, math.tau, 96, endpoint=False)
    return kit.skin([[(r * math.cos(a), r * math.sin(a), h) for a in around] for r, h in ((r0, z - 0.02), (r0, z), (r1, z), (r1, z - 0.02))], paint(color, 0.4 if metal else 0.7, metal, kind=None if metal else "stone"), smooth=False)


def rays(n, long, waist, start=0.0):
    """The outline of a star with `n` points."""
    return [((long if i % 2 == 0 else waist) * math.sin(start + i * math.pi / n), (long if i % 2 == 0 else waist) * math.cos(start + i * math.pi / n)) for i in range(n * 2)]


def paving(data):
    """The court round the island's landmark, laid out differently on each."""
    x, y, radius, color = data["court"]
    island = data["island"]
    color = blend(color, 0xB8A48C, 0.25)

    def rings(inner, courses):
        edges = np.linspace(inner, radius, courses + 1)
        return [(edges[i], edges[i + 1], max(10, round(math.tau * edges[i + 1] / 0.62)), i * 0.37) for i in range(courses)]

    brass, parts = 0xC89A4A, []
    if island == "mint":
        parts += ring_stones(rings(1.24, 3), color, 1)
        parts += [hoop(1.15, 1.24, 0xB9A184, 0.045), hoop(0, 1.15, 0x1F5B4C, 0.042), hoop(1.05, 1.1, brass, 0.05, 0.9), hoop(0.69, 0.725, brass, 0.05, 0.9)]
        parts += [place([inlay([(-0.022, 0.78), (0.022, 0.78), (0.03, 0.99), (-0.03, 0.99)], brass, 0.046, 0.9)], turn=(0, 0, i * 30))[0] for i in range(12)]
        parts += [hoop(0.24, 0.39, 0xE8DCC0, 0.05), inlay(rays(4, 0.56, 0.2), 0xE8DCC0, 0.044), hoop(0, 0.24, 0x1F5B4C, 0.053), hoop(0, 0.1, brass, 0.056, 0.9)]
    elif island == "signing":
        parts += ring_stones(rings(1.5, 5), color, 2, 0.3)
        parts += ring_stones([(3.55, 3.75, 48, 0)], 0xA8543E, 5, 0.1, 0.038)
        parts += [hoop(0, 1.5, 0xE6D6B4, 0.04), inlay(rays(8, 1.44, 0.8), 0xB0523E, 0.042), inlay(rays(8, 1.02, 0.56, math.pi / 8), 0xEAD8B0, 0.046), hoop(1.44, 1.5, brass, 0.047, 0.9)]
    elif island == "council":
        parts += ring_stones(rings(1.72, 9), color, 3, 0.24)
        for r in (3.05, 5.15, 6.95):
            parts.append(hoop(r, r + 0.07, brass, 0.047, 0.9))
        parts += [place([inlay([(-0.05, 1.8), (0.05, 1.8), (0.05, 5.15), (-0.05, 5.15)], 0x6A5880, 0.04)], turn=(0, 0, 40 * i))[0] for i in range(9)]
        parts += [hoop(1.5, 1.72, 0xA898B0, 0.045), hoop(0, 1.5, 0x43345E, 0.042), hoop(1.36, 1.44, brass, 0.05, 0.9), hoop(0.9, 0.95, brass, 0.05, 0.9)]
        parts += [place([inlay([(-0.025, 1.02), (0.025, 1.02), (0.035, 1.28), (-0.035, 1.28)], 0xE0D4EC, 0.046)], turn=(0, 0, i * 30))[0] for i in range(12)]
        parts += [inlay(rays(9, 0.82, 0.42), 0xD8CCE4, 0.044), hoop(0, 0.36, 0x43345E, 0.05), hoop(0.24, 0.3, brass, 0.054, 0.9), hoop(0, 0.12, brass, 0.054, 0.9)]
    else:
        # A compass for the lookouts, its long points to the four winds.
        parts += ring_stones(rings(0.4, 7), color, 4, 0.34)
        parts += [inlay(rays(4, 4.0, 0.62), 0x4E5C66, 0.034), inlay(rays(4, 2.9, 0.5, math.pi / 4), 0x7E8C94, 0.03), hoop(3.2, 3.28, brass, 0.046, 0.9), hoop(0, 0.42, 0xC8C4BC, 0.05), hoop(0.3, 0.36, brass, 0.054, 0.9)]
    return place(parts, (x, -y, 0))


def lagoon(data, seed):
    """The reef's water, clear over its painted bed, with stepping stones and living coral."""
    pool = data["lagoon"]
    rng = np.random.default_rng(seed)
    water = bpy.data.materials.new("water")
    water.use_nodes = True
    nodes, links = water.node_tree.nodes, water.node_tree.links
    clear, shine, both = nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeBsdfGlossy"), nodes.new("ShaderNodeMixShader")
    clear.inputs["Color"].default_value = (0.86, 0.97, 0.96, 1)
    shine.inputs["Roughness"].default_value = 0.03
    where, waves, bump, edge = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeBump"), nodes.new("ShaderNodeFresnel")
    waves.inputs["Scale"].default_value, waves.inputs["Detail"].default_value = 3.4, 4
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.5, 0.05
    edge.inputs["IOR"].default_value = 1.33
    links.new(where.outputs["Object"], waves.inputs["Vector"])
    links.new(waves.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs[0], shine.inputs["Normal"])
    links.new(bump.outputs[0], edge.inputs["Normal"])
    # Seen from this high the sky's mirror image would hide the reef, so most of it is left out.
    faint = nodes.new("ShaderNodeMath")
    faint.operation = "MULTIPLY"
    faint.inputs[1].default_value = 0.4
    links.new(edge.outputs[0], faint.inputs[0])
    links.new(faint.outputs[0], both.inputs[0])
    links.new(clear.outputs[0], both.inputs[1])
    links.new(shine.outputs[0], both.inputs[2])
    links.new(both.outputs[0], nodes["Material Output"].inputs["Surface"])
    a = np.linspace(0, math.tau, 160, endpoint=False)
    sx, sy = 625 * np.cos(a) / HALF_W, 230 * np.sin(a) / HALF_H
    solid([(pool["x"] + (u + v) / 2, -(pool["y"] + (v - u) / 2), -0.055) for u, v in zip(sx, sy)], [tuple(range(160))], water)

    def spot(low, high):
        b, r = rng.uniform(0, math.tau), rng.uniform(low, high)
        u, v = 610 * r * math.cos(b) / HALF_W, 223 * r * math.sin(b) / HALF_H
        return pool["x"] + (u + v) / 2, -(pool["y"] + (v - u) / 2)

    for i, at in enumerate(pool["stones"]):
        # Broad slabs, worn level where everyone steps and crumbling at the rim.
        around = np.linspace(0, math.tau, 72, endpoint=False)
        edge_ = 0.42 * (1 + sum(rng.uniform(0.02, 0.07) * np.sin(k * around + rng.uniform(0, 6)) for k in (2, 3, 4, 7)))
        rows = [np.stack([edge_ * f * np.cos(around), edge_ * f * np.sin(around), np.full(72, z)], -1) for f, z in ((0.8, -0.5), (1.04, -0.2), (1.02, -0.06), (0.97, 0.0), (0.9, 0.022), (0.6, 0.03), (0.3, 0.028), (0.002, 0.03))]
        top = kit.skin(np.stack(rows), paint((0xCDB994, 0xBCA888, 0xD8C8A4)[i % 3], 0.88, kind="stone"))
        place([top], (at["x"] + rng.uniform(-0.1, 0.1), -at["y"], 0))
    tones = (0xE8708A, 0xF0A050, 0x9A7AD8, 0x50C0A8, 0xE8C860)
    for i in range(46):
        x, y = spot(0.5, 0.86)
        if abs(x - pool["x"]) < 0.65:
            continue
        for k in range(4):
            stone((x + rng.normal(0, 0.13), y + rng.normal(0, 0.13), -0.27 + rng.uniform(-0.05, 0.03)), rng.uniform(0.06, 0.14), blend(tones[(i + k // 3) % 5], 0x4A8A90, 0.3), i * 5 + k, (1, 1, 0.8), 3)
    for i in range(26):
        x, y = spot(0.98, 1.06)
        stone((x, y, -0.03), rng.uniform(0.05, 0.13), (0xD8C8A8, 0xB0A490, 0xE8DCC4)[i % 3], i, (1.2, 0.95, 0.6), 3)


def tufts_round(lie, x, y, reach, look, seed):
    """Grass grown up round the foot of something, where grass grows at all."""
    rng = np.random.default_rng(seed)
    a, r = rng.uniform(0, math.tau, 26), reach * rng.uniform(0.7, 1.12, 26)
    px, py = x + np.cos(a) * r, y + np.sin(a) * r
    ok = lie.grassy(px, py)
    return [] if not ok.any() else [grass([(u - x, -(v - y), 0) for u, v in zip(px[ok], py[ok])], 0.075 * max(0.8, look["tall"]), look["greens"][seed % 2], seed, 8)]


FEET = {"tree": 0.16, "pine": 0.14, "cypress": 0.12, "lamp": 0.1, "rock": 0.42, "boulder": 0.36, "gate": 0.3, "statue": 0.45, "bell": 0.6, "fountain": 0.9, "quill": 0.56, "kiosk": 0.6, "relay": 0.55, "semaphore": 0.2, "coins": 0.42, "crates": 0.4, "banner": 0.12}


def cut_at_water(parts, depth=0.05):
    """Draws whatever hangs deeper than a hand below the waterline up to there, as nobody can see it."""
    bpy.context.view_layer.update()
    for part in parts:
        if part.type != "MESH":
            continue
        part.data.transform(part.matrix_world)
        part.matrix_world = Matrix()
        for v in part.data.vertices:
            v.co.z = max(v.co.z, -depth)
        part.data.update()
    return parts


def waterline(parts, reach, foam):
    """Hides what is under the water, and puts a ring of foam where it breaks."""
    veil = bpy.data.materials.new("veil")
    veil.use_nodes = True
    nodes = veil.node_tree.nodes
    veil.node_tree.links.new(nodes.new("ShaderNodeHoldout").outputs[0], nodes["Material Output"].inputs["Surface"])
    disc = solid([(reach * math.cos(a), reach * math.sin(a), 0) for a in np.linspace(0, math.tau, 48, endpoint=False)], [tuple(range(48))], veil)
    disc.visible_diffuse = disc.visible_glossy = disc.visible_transmission = disc.visible_shadow = False
    m = Made("foam")
    away = m.nodes.new("ShaderNodeAttribute")
    away.attribute_name = "away"
    lace = m.sums("GREATER_THAN", m.sums("SUBTRACT", m.noise(9, 5), m.sums("MULTIPLY", away.outputs["Fac"], 0.42)), 0.36)
    m.finish((0.86, 0.93, 0.93, 1), 0.6)
    clear, both = m.nodes.new("ShaderNodeBsdfTransparent"), m.nodes.new("ShaderNodeMixShader")
    m.links.new(m.sums("MULTIPLY", lace, 0.75), both.inputs[0])
    m.links.new(clear.outputs[0], both.inputs[1])
    m.links.new(m.shader.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    around = np.linspace(0, math.tau, 48, endpoint=False)
    wash = kit.skin([[(r * foam[0] * math.cos(a), r * foam[1] * math.sin(a), 0.004) for a in around] for r in (0.02, 0.5, 1)], m.material)
    wash.data.attributes.new("away", "FLOAT", "POINT").data.foreach_set("value", np.repeat([0.0, 0.35, 1.0], 48).astype(np.float32))
    wash.visible_shadow = False
    return parts + [disc, wash]


FOAM = {"buoy": (0.34, 0.34), "rowboat": (0.36, 0.72), "stack": (0.95, 0.85), "hut": (0.8, 0.8)}


def standing(data, lie, look):
    """Builds the building and every piece of every prop where it belongs; returns their parts by name."""
    items = {}
    if data["building"] is not None:
        parts, _ = fresh(lambda: raise_shapes(data["building"], 7))
        if data["island"] == "watchtower":
            parts += fresh(lambda: flag((20, -15.4, 330 * U), 0.95, 0.5, data["theme"]["accent"], 1.2, tails=True))[0]
        items["building"] = parts
    nth = {}
    for prop in data["props"]:
        kind = prop["kind"]
        if kind in FLAT:
            continue
        prop["nth"] = nth.setdefault(kind, 0)
        nth[kind] += 1
        prop["circle"], prop["lamp"] = data["circle"], data["lampHeight"]
        for k, foot in enumerate(prop["pieces"]):
            parts = raise_prop(prop, k, data["island"])
            x, y, z = foot["x"], foot["y"], 0.0
            if kind == "gate" and k == 2:
                x = prop["x"]
            if prop["inSea"]:
                z = -data["bank"] * U
                parts = cut_at_water(parts)
                if kind in FOAM:
                    parts = waterline(parts, 1.25 * max(FOAM[kind]) * prop.get("size", 1) + 0.05, tuple(v * prop.get("size", 1) for v in FOAM[kind]))
            elif kind in FEET and not (kind == "gate" and k == 2):
                scale = 1.0
                if kind in ("rock", "boulder"):
                    scale = prop["size"] / 44
                parts += tufts_round(lie, x, y, FEET[kind] * scale, look, prop["i"] * 3 + k)
            place(parts, (x, -y, z))
            items[f"{prop['i']}-{k}"] = parts
    return items


def spots_of(parts):
    """Every corner of what was built, in the world."""
    graph = bpy.context.evaluated_depsgraph_get()
    found = []
    for part in parts:
        solid_ = part.evaluated_get(graph)
        mesh = solid_.to_mesh()
        co = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", co)
        solid_.to_mesh_clear()
        turn = np.array(part.matrix_world)
        found.append(co.reshape(-1, 3) @ turn[:3, :3].T + turn[:3, 3])
    return np.concatenate(found)


def on_screen(corners):
    """A box round some corners in world pixels: left, top, width, height."""
    x = (corners[:, 0] + corners[:, 1]) * HALF_W
    y = (corners[:, 0] - corners[:, 1]) * HALF_H - corners[:, 2] * RISE
    left, top = math.floor(x.min()) - 1, math.floor(y.min()) - 1
    return left, top, math.ceil(x.max()) + 1 - left, math.ceil(y.max()) + 1 - top


def pack(boxes):
    """Shelves of pictures, tallest first; returns each one's corner and the sheet's height."""
    spots, x, y, tall = {}, GAP, GAP, 0
    for name in sorted(boxes, key=lambda n: (-boxes[n][3], n)):
        wide, high = boxes[name][2:]
        if x + wide + GAP > SHEET_WIDE:
            x, y, tall = GAP, y + tall + GAP, 0
        spots[name] = (x, y)
        x, tall = x + wide + GAP, max(tall, high)
    return spots, y + tall + GAP


def camera(middle, wide, high, far):
    view = bpy.data.cameras.new("sheet")
    view.type, view.clip_end, view.ortho_scale = "ORTHO", far * 2, max(wide, high) / ACROSS
    part = bpy.data.objects.new("sheet", view)
    part.location = middle + TOWARD * far
    part.rotation_euler = (-TOWARD).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    bpy.context.scene.camera = part


def ground_picture(data, lie, look, items, out, samples):
    """Renders the land under everything that throws a shadow on it."""
    everything = [part for parts in items.values() for part in parts]
    for part in everything:
        part.visible_camera = False
    seed = sum(map(ord, data["island"]))
    parts, land = fresh(lambda: terrain(lie, look))
    more, _ = fresh(lambda: (meadow(lie, look, seed), strand(lie, look, seed + 1)))
    parts += more
    rng = random.Random(seed)
    for prop in data["props"]:
        if prop["kind"] in FLAT:
            s = float(lie.out(np.array(prop["x"]), np.array(prop["y"]))[0])
            z = -data["bank"] * U * float(fall(s))
            made = flower_bed(prop, rng) if prop["kind"] == "flowers" else star_on_sand(prop, rng)
            parts += place(made, (prop["x"], -prop["y"], z), (0, 0, rng.uniform(0, 72)))
    if data["court"] is not None:
        parts += fresh(lambda: paving(data))[0]
    for hall in data["floors"]:
        # No light gets in under a roof, so the floor brings its own.
        parts.append(box(((hall["x0"] + hall["x1"]) / 2, -(hall["y0"] + hall["y1"]) / 2, 0.06), (hall["x1"] - hall["x0"], hall["y1"] - hall["y0"], 0.02), paint(0x8A7864, 0.9, 0, 0.45), 0))
    if data["lagoon"] is not None:
        parts += fresh(lambda: lagoon(data, seed))[0]
    where = frame(spots_of([land]))
    kit.render(out / f"{data['island']}-ground.webp", round(where["w"] * GROUND_SCALE), round(where["h"] * GROUND_SCALE), samples, GROUND_QUALITY, clear=True)
    for part in parts:
        bpy.data.objects.remove(part)
    for part in everything:
        part.visible_camera = True
    return where


def props_picture(data, look, items, out, samples):
    """Spreads everything out side by side as the camera sees it, and renders the sheet."""
    bpy.context.view_layer.update()
    boxes = {name: on_screen(spots_of(parts)) for name, parts in items.items()}
    spots, high = pack(boxes)
    turf, sand = look["greens"][0], look["sand"]
    by_name = {f"{p['i']}-{k}": (p, k) for p in data["props"] for k in range(len(p["pieces"]))}
    order = sorted(items, key=lambda n: n != "building")
    for n, name in enumerate(order):
        left, top, wide, tall = boxes[name]
        parts = items[name]
        # Light thrown back up from the ground it stands on.
        if name == "building":
            floor = box((20, -15, -0.06), (24, 20, 0.1), blend(turf, 0xCDBB9A, 0.5), 0)
        else:
            prop, k = by_name[name]
            foot = prop["pieces"][k]
            under = 0x2E8C9C if prop["inSea"] else sand if prop["kind"] in ("palm", "boulder", "crates", "umbrella") else blend(turf, 0x5A4A2E, 0.2)
            floor = kit.drum((foot["x"], -foot["y"], -0.03 - (data["bank"] * U if prop["inSea"] else 0)), 2.2, 0.05, under)
        floor.visible_camera = False
        ax, ay = spots[name]
        # Things nearer the viewer on the island start nearer here too, so that is taken off first.
        near = float((spots_of(parts).mean(axis=0) @ np.array(TOWARD)))
        shift = RIGHT * ((ax - left) / ACROSS) - UP * ((ay - top) / ACROSS) - TOWARD * (near + APART * n + (40 if n > 0 else 0))
        bpy.context.view_layer.update()
        move = Matrix.Translation(shift)
        for part in [*parts, floor]:
            part.matrix_world = move @ part.matrix_world
    # The sheet's middle, back on the ground plane of the world.
    mx, my = SHEET_WIDE / 2, high / 2
    middle = Vector(((mx / HALF_W + my / HALF_H) / 2, (mx / HALF_W - my / HALF_H) / 2, 0))
    camera(middle, SHEET_WIDE, high, 1500)
    kit.render(out / f"{data['island']}-props.webp", SHEET_WIDE, high, samples, PROPS_QUALITY, clear=True)
    return {name: [*spots[name], boxes[name][2], boxes[name][3], boxes[name][0], boxes[name][1]] for name in items}


def main():
    parser = argparse.ArgumentParser(prog="islands.py")
    parser.add_argument("layouts", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("islands", nargs="*", help="islands to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--only", choices=("ground", "props"), help="render just one of an island's two pictures")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    unknown = [name for name in args.islands if name not in LAND]
    if unknown:
        parser.error(f"no island called {', '.join(unknown)}")
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    listing = out / "places.json"
    samples = DRAFT_SAMPLES if args.draft else SAMPLES
    for name in args.islands or LAND:
        data, look = json.loads((args.layouts / f"{name}.json").read_text()), LAND[name]
        kit.reset()
        lie = Lie(data)
        items = standing(data, lie, look)
        bpy.context.view_layer.update()
        floor = afternoon(np.array([[20.0, -20.0, 0.0]]))
        bpy.data.objects.remove(floor)
        bpy.context.scene.render.film_transparent = True
        mine = {}
        if args.only != "props":
            mine["ground"] = ground_picture(data, lie, look, items, out, samples)
        if args.only != "ground":
            mine["pieces"] = props_picture(data, look, items, out, samples)
        # Read only now: other islands may have been rendered meanwhile.
        places = json.loads(listing.read_text()) if listing.exists() else {}
        places.setdefault(name, {}).update(mine)
        listing.write_text(json.dumps(places, indent=1, sort_keys=True) + "\n")


main()
