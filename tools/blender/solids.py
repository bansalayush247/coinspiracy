"""Stands up the shapes the game draws its world from, in real materials and light, as its camera sees them.

The shapes come from tools/blender/solids.ts, in tiles; one picture pixel is one of the game's world pixels.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import kit

# Screen pixels to a tile sideways, as the game's projection has it: half a tile is 64 across, 32 down.
HALF_W, HALF_H = 64, 32
ACROSS = HALF_W * math.sqrt(2)
RISE = ACROSS * math.cos(math.pi / 6)
MARGIN = 4
# Toward the viewer: the south-east corner of the map, 30 degrees up. The map's south is Blender's -y.
TOWARD = Vector((math.cos(math.pi / 6) / math.sqrt(2), -math.cos(math.pi / 6) / math.sqrt(2), 0.5))
RIGHT = Vector((1, 1, 0)).normalized()
# Where the afternoon sun stands: west and a little south, so south walls glow, east walls lie in shade.
SUN = Vector((-0.62, -0.60, 0.62)).normalized()
LEAFY = 0.05
# Faces that meet at less than this many degrees belong to one round surface.
ROUND_ANGLE = 28


class Made:
    """Builds the node tree of one material; what a surface is painted comes from the mesh's `paint` colours."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.nodes, self.links = self.material.node_tree.nodes, self.material.node_tree.links
        self.shader = self.nodes["Principled BSDF"]
        paint = self.nodes.new("ShaderNodeAttribute")
        paint.attribute_name = "paint"
        self.paint = paint.outputs["Color"]
        uv = self.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "wall"
        self.uv = uv.outputs[0]
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.links.new(self.uv, split.inputs[0])
        self.u, self.v = split.outputs[0], split.outputs[1]
        self.where = self.nodes.new("ShaderNodeTexCoord").outputs["Object"]

    def put(self, value, socket):
        if hasattr(value, "links"):
            self.links.new(value, socket)
        else:
            socket.default_value = value

    def sums(self, kind, a, b=0.0, clamp=False):
        node = self.nodes.new("ShaderNodeMath")
        node.operation, node.use_clamp = kind, clamp
        self.put(a, node.inputs[0])
        self.put(b, node.inputs[1])
        return node.outputs[0]

    def mix(self, a, b, factor, kind="MIX"):
        node = self.nodes.new("ShaderNodeMix")
        node.data_type, node.blend_type = "RGBA", kind
        node.clamp_result = True
        self.put(factor, node.inputs[0])
        self.put(a, node.inputs[6])
        self.put(b, node.inputs[7])
        return node.outputs[2]

    def noise(self, scale, detail=6, stretch=(1, 1, 1), on=None):
        size = self.nodes.new("ShaderNodeMapping")
        size.inputs["Scale"].default_value = stretch
        self.links.new(self.where if on is None else on, size.inputs[0])
        node = self.nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = 0.6
        self.links.new(size.outputs[0], node.inputs["Vector"])
        return node.outputs[0]

    def courses(self, wide, high, joint, offset=0.5):
        """Bricks, stones or panes: how much of a joint is here, and each piece's own number."""
        node = self.nodes.new("ShaderNodeTexBrick")
        node.offset = offset
        node.inputs["Scale"].default_value = 1.0
        node.inputs["Brick Width"].default_value = wide
        node.inputs["Row Height"].default_value = high
        node.inputs["Mortar Size"].default_value = joint
        node.inputs["Mortar Smooth"].default_value = 0.35
        node.inputs["Color1"].default_value = (0, 0, 0, 1)
        node.inputs["Color2"].default_value = (1, 1, 1, 1)
        node.inputs["Mortar"].default_value = (0.5, 0.5, 0.5, 1)
        self.links.new(self.uv, node.inputs["Vector"])
        return node.outputs["Fac"], node.outputs["Color"]

    def saw(self, along, size):
        return self.sums("FRACT", self.sums("DIVIDE", along, size))

    def piece(self, along, size):
        """A number of its own for every strip `size` wide."""
        node = self.nodes.new("ShaderNodeTexWhiteNoise")
        node.noise_dimensions = "1D"
        self.links.new(self.sums("FLOOR", self.sums("DIVIDE", along, size)), node.inputs["W"])
        return node.outputs["Value"]

    def vary(self, color, by, amount):
        """The colour a share lighter or darker, `by` running from 0 to 1."""
        node = self.nodes.new("ShaderNodeHueSaturation")
        self.links.new(color, node.inputs["Color"])
        self.links.new(self.sums("ADD", 1 - amount, self.sums("MULTIPLY", by, amount * 2)), node.inputs["Value"])
        return node.outputs[0]

    def weathered(self, color, drift=0.16, dirt=0.75, streaks=0.0):
        """Uneven paint, rain streaks down the wall and grime gathered in the corners."""
        color = self.vary(color, self.noise(1.7, 8), drift)
        if streaks > 0:
            run = self.sums("MULTIPLY", self.sums("SUBTRACT", self.noise(7, 5, (1, 1, 0.07)), 0.5), 3.2, True)
            color = self.mix(color, (0.42, 0.37, 0.32, 1), self.sums("MULTIPLY", run, streaks), "MULTIPLY")
        near = self.nodes.new("ShaderNodeAmbientOcclusion")
        near.samples = 8
        near.inputs["Distance"].default_value = 0.35
        grime = self.sums("MULTIPLY", self.sums("SUBTRACT", 1.0, near.outputs["AO"]), dirt, True)
        return self.mix(color, (0.3, 0.25, 0.23, 1), grime, "MULTIPLY")

    def finish(self, color, rough, height=None, depth=0.01, strength=0.7):
        self.put(color, self.shader.inputs["Base Color"])
        self.put(rough, self.shader.inputs["Roughness"])
        if height is not None:
            bump = self.nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = strength
            bump.inputs["Distance"].default_value = depth
            self.links.new(height, bump.inputs["Height"])
            self.links.new(bump.outputs[0], self.shader.inputs["Normal"])
        return self.material


def material(made, lit):
    """What a surface is made of (see `Material` in the client's solid.ts)."""
    m = Made(f"{made}-{lit}")
    grain = m.noise(38, 6)
    if made == "brick":
        joint, own = m.courses(0.17, 0.058, 0.0055)
        color = m.mix(m.vary(m.paint, own, 0.34), (0.55, 0.5, 0.44, 1), m.sums("MULTIPLY", joint, 0.62))
        height = m.sums("SUBTRACT", m.sums("MULTIPLY", grain, 0.35), joint)
        return m.finish(m.weathered(color, 0.2, 0.7, 0.25), 0.88, height, 0.008)
    if made == "ashlar":
        joint, own = m.courses(0.46, 0.2, 0.007)
        color = m.mix(m.vary(m.paint, own, 0.13), (0.24, 0.21, 0.19, 1), m.sums("MULTIPLY", joint, 0.6))
        height = m.sums("SUBTRACT", m.sums("MULTIPLY", grain, 0.3), joint)
        return m.finish(m.weathered(color, 0.16, 0.75, 0.35), 0.82, height, 0.012)
    if made == "concrete":
        joint, own = m.courses(0.92, 0.43, 0.005, 0.0)
        color = m.mix(m.vary(m.paint, own, 0.1), (0.2, 0.19, 0.18, 1), m.sums("MULTIPLY", joint, 0.55))
        height = m.sums("SUBTRACT", m.sums("MULTIPLY", grain, 0.25), joint)
        return m.finish(m.weathered(color, 0.18, 0.7, 0.55), 0.8, height, 0.008)
    if made in ("boards", "planks"):
        along, size = (m.v, 0.082) if made == "boards" else (m.u, 0.105)
        lap = m.saw(along, size)
        gap = m.sums("LESS_THAN", lap, 0.09)
        wood = m.noise(26, 5, (0.12, 0.12, 1) if made == "planks" else (0.1, 0.1, 1))
        color = m.mix(m.vary(m.paint, m.piece(along, size), 0.12), (0.12, 0.1, 0.1, 1), m.sums("MULTIPLY", gap, 0.6))
        height = m.sums("ADD", m.sums("SUBTRACT", 1.0, lap) if made == "boards" else m.sums("SUBTRACT", 1.0, gap), m.sums("MULTIPLY", wood, 0.25))
        return m.finish(m.weathered(color, 0.12, 0.7, 0.22), 0.62, height, 0.02)
    if made in ("tiles", "slates"):
        if made == "tiles":
            row = m.saw(m.v, 0.15)
            barrel = m.sums("ABSOLUTE", m.sums("SINE", m.sums("MULTIPLY", m.u, math.pi / 0.13)))
            seed = m.sums("ADD", m.sums("MULTIPLY", m.piece(m.u, 0.13), 0.5), m.sums("MULTIPLY", m.piece(m.sums("ADD", m.v, m.sums("MULTIPLY", m.piece(m.u, 0.13), 9.0)), 0.15), 0.5))
            height = m.sums("ADD", m.sums("MULTIPLY", barrel, 1.0), m.sums("MULTIPLY", m.sums("SUBTRACT", 1.0, row), 0.7))
            gap = m.sums("MAXIMUM", m.sums("LESS_THAN", barrel, 0.22), m.sums("LESS_THAN", row, 0.1))
            depth, vary = 0.035, 0.34
        else:
            joint, seed = m.courses(0.13, 0.085, 0.003)
            row = m.saw(m.v, 0.085)
            gap = m.sums("MAXIMUM", joint, m.sums("LESS_THAN", row, 0.1))
            height = m.sums("SUBTRACT", m.sums("SUBTRACT", 1.0, row), joint)
            depth, vary = 0.018, 0.3
        color = m.mix(m.vary(m.paint, seed, vary), (0.05, 0.04, 0.05, 1), m.sums("MULTIPLY", gap, 0.6))
        moss = m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(2.6, 9), 0.6), 5.0, True)
        color = m.mix(color, (0.16, 0.17, 0.09, 1), m.sums("MULTIPLY", moss, 0.35))
        return m.finish(m.weathered(color, 0.2, 0.7), 0.78 if made == "tiles" else 0.55, height, depth)
    if made == "seams":
        rib = m.sums("LESS_THAN", m.saw(m.u, 0.3), 0.08)
        color = m.mix(m.paint, (0.9, 0.95, 0.9, 1), m.sums("MULTIPLY", rib, 0.15))
        m.shader.inputs["Metallic"].default_value = 0.45
        return m.finish(m.weathered(color, 0.22, 0.6, 0.5), 0.42, rib, 0.03)
    if made in ("curtain", "room", "shop", "glass"):
        return window(m, made, lit)
    if made == "metal":
        m.shader.inputs["Metallic"].default_value = 1.0
        return m.finish(m.weathered(m.paint, 0.15, 0.7), 0.36, grain, 0.002, 0.3)
    if made == "glow":
        # Lamplit cloth and lamps: brighter near the lamp than at the edges.
        m.links.new(m.mix(m.vary(m.paint, m.noise(5, 3), 0.45), (1.0, 0.62, 0.3, 1), 0.55, "MULTIPLY"), m.shader.inputs["Emission Color"])
        m.shader.inputs["Emission Strength"].default_value = 0.62
        return m.finish(m.mix(m.paint, (0.5, 0.42, 0.34, 1), 0.8, "MULTIPLY"), 0.6)
    if made == "stucco":
        return m.finish(m.weathered(m.paint, 0.14, 0.8, 0.4), 0.9, m.noise(24, 8), 0.012, 0.8)
    return m.finish(m.weathered(m.paint, 0.1, 0.75, 0.12), 0.6, grain, 0.004, 0.4)


# How far apart panes lie in their texture, so that each has a room of its own; and how many of an office's are lit by day.
PANE = 64
SOME_LIT = 0.35


def window(m, made, lit):
    """Glass that mirrors the sky, with a dim or a lamplit room behind it."""
    if made in ("room", "shop"):
        inside = room(m, made, lit)
    else:
        depths = m.noise(4.5, 3)
        inside = m.mix((0.012, 0.016, 0.022, 1), (0.10, 0.10, 0.10, 1), m.sums("MULTIPLY", m.sums("SUBTRACT", depths, 0.42), 3.0, True))
        if made == "curtain":
            joint, own = m.courses(0.36, 0.43, 0.012, 0.0)
            inside = m.mix(m.mix(inside, m.paint, 0.16), (0.55, 0.42, 0.25, 1), m.sums("MULTIPLY", m.sums("GREATER_THAN", own, 0.86), 0.5))
            inside = m.mix(inside, (0.16, 0.17, 0.19, 1), joint)
        else:
            inside = m.mix(inside, m.paint, 0.25)
    m.shader.inputs["Specular IOR Level"].default_value = 0.9
    m.shader.inputs["Coat Weight"].default_value = 1.0
    m.shader.inputs["Coat Roughness"].default_value = 0.02
    return m.finish(inside, 0.08, m.noise(2.2, 2), 0.02, 0.12)


def room(m, made, lit):
    """What shows through one pane (see pane_uv): a ceiling, a back wall, furniture against it and perhaps a blind."""

    def chance(*parts):
        dice = m.nodes.new("ShaderNodeTexWhiteNoise")
        dice.noise_dimensions = "2D"
        both = m.nodes.new("ShaderNodeCombineXYZ")
        for i, part in enumerate(parts):
            if isinstance(part, (int, float)):
                both.inputs[i].default_value = part
            else:
                m.links.new(part, both.inputs[i])
        m.links.new(both.outputs[0], dice.inputs["Vector"])
        return dice.outputs["Value"]

    pane = m.sums("FLOOR", m.sums("DIVIDE", m.u, PANE))
    wide = 0.13 if made == "shop" else 0.1
    thing = m.sums("FLOOR", m.sums("DIVIDE", m.u, wide))
    tall = m.sums("ADD", 0.12, m.sums("MULTIPLY", chance(thing, 3.0), 0.42))
    stands = m.sums("LESS_THAN", m.v, tall)
    wall = m.mix((0.30, 0.17, 0.09, 1), (0.42, 0.33, 0.22, 1), chance(pane, 5.0))
    wall = m.mix(wall, (0.95, 0.72, 0.42, 1), m.sums("MULTIPLY", m.sums("SUBTRACT", m.v, 0.45), 1.3, True))
    lamps = m.sums("MULTIPLY", m.sums("GREATER_THAN", m.v, 0.86), m.sums("LESS_THAN", m.saw(m.u, 0.24), 0.45))
    goods = m.mix((0.05, 0.03, 0.02, 1), (0.34, 0.15, 0.07, 1), chance(thing, 7.0))
    goods = m.mix(goods, (0.10, 0.16, 0.17, 1), m.sums("GREATER_THAN", chance(thing, 11.0), 0.6))
    scene = m.mix(m.mix(wall, goods, stands), (1.0, 0.86, 0.6, 1), lamps)
    # Out in the sun a room reads darker than the street, so only its lamps come near white.
    dim = m.mix(scene, (0.10, 0.14, 0.18, 1), 1.0, "MULTIPLY")
    blind = 0.0
    if made == "room":
        drop = m.sums("SUBTRACT", 1.25, m.sums("MULTIPLY", chance(pane, 13.0), 0.85))
        blind = m.sums("MULTIPLY", m.sums("GREATER_THAN", m.v, drop), 0.8)
    if lit:
        glow = m.mix(scene, (0.42, 0.27, 0.15, 1), blind)
        m.links.new(glow, m.shader.inputs["Emission Color"])
        m.shader.inputs["Emission Strength"].default_value = 0.8 if made == "shop" else 0.65
    return m.mix(dim, (0.40, 0.37, 0.32, 1), blind)


def leaf_material():
    m = Made("leaf")
    color = m.vary(m.paint, m.noise(9, 3), 0.4)
    thin = m.nodes.new("ShaderNodeBsdfTranslucent")
    m.links.new(color, thin.inputs["Color"])
    both = m.nodes.new("ShaderNodeMixShader")
    both.inputs[0].default_value = 0.35
    m.finish(color, 0.5)
    m.links.new(m.shader.outputs[0], both.inputs[1])
    m.links.new(thin.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    return m.material


class Batch:
    """All the faces of one material, as one mesh."""

    def __init__(self):
        self.verts, self.faces, self.uvs, self.paints = [], [], [], []

    def add(self, pts, color, uv=None):
        k = len(self.verts)
        self.verts += pts
        self.faces.append(tuple(range(k, k + len(pts))))
        self.uvs += uv or [(0.0, 0.0)] * len(pts)
        self.paints += [color] * len(pts)

    def build(self, look):
        mesh = bpy.data.meshes.new("part")
        mesh.from_pydata(self.verts, [], self.faces)
        # Corners are in the faces' order, one vertex each, so both lists line up with the loops.
        order = np.empty(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", order)
        layer = mesh.uv_layers.new(name="wall")
        layer.data.foreach_set("uv", np.asarray(self.uvs, dtype=np.float32)[order].ravel())
        paint = mesh.color_attributes.new("paint", "FLOAT_COLOR", "POINT")
        paint.data.foreach_set("color", np.asarray(self.paints, dtype=np.float32).ravel())
        mesh.materials.append(look)
        part = bpy.data.objects.new("part", mesh)
        bpy.context.scene.collection.objects.link(part)
        return part


def join_round(part):
    """Joins a part's faces where they meet, so round things shade round and boxes keep their edges."""
    mesh = part.data
    order = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", order)
    paint = np.empty(len(mesh.vertices) * 4, dtype=np.float32)
    mesh.color_attributes["paint"].data.foreach_get("color", paint)
    mesh.color_attributes.remove(mesh.color_attributes["paint"])
    # Joined corners keep the colours of their own faces.
    mesh.color_attributes.new("paint", "FLOAT_COLOR", "CORNER").data.foreach_set("color", paint.reshape(-1, 4)[order].ravel())
    work = bmesh.new()
    work.from_mesh(mesh)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=2e-5)
    work.to_mesh(mesh)
    work.free()
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(ROUND_ANGLE))


def world(p):
    return (p[0], -p[1], p[2])


def wall_uv(pts, normal):
    """Along the wall or the eaves, and up the wall or the slope, in tiles, as the street view's shader lays courses."""
    n = Vector(normal)
    if abs(n.z) > 0.99:
        return [(p[0], p[1]) for p in pts]
    t = Vector((-n.y, n.x, 0)).normalized()
    rise = max(math.sqrt(1 - n.z * n.z), 0.1)
    return [(p[0] * t.x + p[1] * t.y, p[2] / rise) for p in pts]


def pane_uv(pts, normal, number):
    """Along the pane in tiles, from PANE times its number, and up it from 0 to 1."""
    flat = wall_uv(pts, normal)
    left, low, high = min(u for u, _ in flat), min(v for _, v in flat), max(v for _, v in flat)
    return [(number * PANE + 1 + u - left, (v - low) / max(high - low, 1e-6)) for u, v in flat]


def facing(pts):
    n = Vector((0, 0, 0))
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        n += Vector(((a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])))
    return n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))


def green(color):
    r, g, b = (color >> 16) & 255, (color >> 8) & 255, color & 255
    return g > r + 8 and g > b + 8


def foliage(batch, rng, at, size, color):
    """A clump of real leaves in place of a painted tuft."""
    middle = np.asarray(world(at))
    count = int(np.clip(size * size * 14000, 60, 1400))
    out = rng.normal(0, 1, (count, 3))
    out /= np.linalg.norm(out, axis=1)[:, None] + 1e-9
    deep = rng.uniform(0.45, 1.0, count) ** 0.5
    lump = 1 + 0.16 * np.sin(out[:, 0] * 5 + at[0] * 9) + 0.12 * np.cos(out[:, 1] * 6 + at[1] * 7)
    spots = middle + out * (size * deep * lump)[:, None]
    paint = kit.natural(color)
    for spot, way in zip(spots, out):
        way = way + rng.normal(0, 0.6, 3)
        way /= np.linalg.norm(way) + 1e-9
        side = np.cross(way, rng.normal(0, 1, 3))
        side /= np.linalg.norm(side) + 1e-9
        s = 0.032 * rng.uniform(0.7, 1.35)
        tone = rng.uniform(0.6, 1.35)
        batch.add([tuple(spot), tuple(spot + way * s + side * s * 0.5), tuple(spot + way * s * 2), tuple(spot + way * s - side * s * 0.5)], (*(c * tone for c in paint[:3]), 1.0))


def raise_shapes(shapes, seed, rounded=False):
    """Stands the shapes up and returns every corner, for framing; `rounded` shades drums and the like as round."""
    rng = np.random.default_rng(seed)
    batches, corners = {}, []

    def batch(*key):
        return batches.setdefault(key, Batch())

    for shape in shapes:
        color = shape["color"]
        if shape["kind"] == "face":
            pts = [world(p) for p in shape["pts"]]
            n = facing(pts)
            made, lit = shape["made"], shape["lit"]
            behind = made in ("room", "shop")
            lit = behind and (rng.random() < SOME_LIT if lit == "some" else bool(lit))
            batch(made, lit).add(pts, kit.linear(color), pane_uv(pts, n, int(rng.integers(1, 90))) if behind else wall_uv(pts, n))
            corners += pts
        elif shape["kind"] == "rod":
            a, b = Vector(world(shape["a"])), Vector(world(shape["b"]))
            along = (b - a).normalized()
            side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
            up = along.cross(side)
            ring = [side * math.cos(i * math.tau / 8) * shape["width"] / 2 + up * math.sin(i * math.tau / 8) * shape["width"] / 2 for i in range(8)]
            for i in range(8):
                p, q = ring[i], ring[(i + 1) % 8]
                batch("paint", False).add([tuple(a + p), tuple(a + q), tuple(b + q), tuple(b + p)], kit.linear(color))
            if rounded:
                batch("paint", False).add([tuple(a + p) for p in reversed(ring)], kit.linear(color))
                batch("paint", False).add([tuple(b + p) for p in ring], kit.linear(color))
            corners += [tuple(a), tuple(b)]
        else:
            reach = max(math.hypot(*p) for p in shape["pts"])
            round_ = len(shape["pts"]) >= 6
            if round_ and green(color) and reach > LEAFY:
                foliage(batch("leaf"), rng, shape["at"], reach, color)
                corners += [tuple(Vector(world(shape["at"])) + Vector(d) * reach * 1.3) for d in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 1, 0), (0, -1, 0))]
                continue
            middle = Vector(world(shape["at"])) + TOWARD * 0.02
            pts = [tuple(middle + RIGHT * u + Vector((0, 0, v))) for u, v in shape["pts"]]
            made = "glow" if shape["made"] == "glow" else "paint"
            batch(made, False).add(pts, kit.linear(color))
            corners += pts
    for key, group in batches.items():
        part = group.build(leaf_material() if key[0] == "leaf" else material(*key))
        if rounded and key[0] != "leaf":
            join_round(part)
    return np.asarray(corners)


def frame(corners):
    """Points a flat camera so that one pixel is one of the game's world pixels, and says where the picture goes."""
    x = (corners[:, 0] + corners[:, 1]) * HALF_W
    y = (corners[:, 0] - corners[:, 1]) * HALF_H - corners[:, 2] * RISE
    left, top = math.floor(x.min()) - MARGIN, math.floor(y.min()) - MARGIN
    wide, high = math.ceil(x.max()) + MARGIN - left, math.ceil(y.max()) + MARGIN - top
    # The ground point in the middle of the picture.
    mx, my = left + wide / 2, top + high / 2
    middle = Vector(((mx / HALF_W + my / HALF_H) / 2, (mx / HALF_W - my / HALF_H) / 2, 0))
    view = bpy.data.cameras.new("above")
    view.type = "ORTHO"
    view.clip_end = 400
    view.ortho_scale = max(wide, high) / ACROSS
    part = bpy.data.objects.new("above", view)
    part.location = middle + TOWARD * 150
    part.rotation_euler = (-TOWARD).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    bpy.context.scene.camera = part
    return {"x": left, "y": top, "w": wide, "h": high}


def afternoon(corners, toward=SUN):
    """Low warm sun, a wide blue sky, and pavement that throws light back up without being seen; returns the pavement."""
    kit.daylight(34, math.degrees(math.atan2(toward.x, toward.y)), 0.11, 1.6, 0.6, fill=0.85)
    lamp = bpy.data.lights.new("sun", "SUN")
    lamp.energy, lamp.angle, lamp.color = 5.0, math.radians(1.6), (1.0, 0.86, 0.68)
    part = bpy.data.objects.new("sun", lamp)
    part.rotation_euler = toward.to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    middle = corners.mean(axis=0)
    ground = kit.box((middle[0], middle[1], -0.06), (60, 60, 0.1), 0xCFC2AC, 0)
    ground.visible_camera = False
    return ground
