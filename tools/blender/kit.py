"""Shared parts for the game's Blender pictures: paints, simple solids, guardians, light, camera and rendering.

Units are metres with z up. Every part returns the objects it made, so a scene can place them as a group.
"""
import fcntl
import math
import tempfile
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

# The game's golden-hour palette (apps/client/src/game/palette.ts and style.css).
INK = 0x2A1A33
CREAM = 0xFFF1DC
GOLD = 0xFFC860
# How far the game's bright colours are pulled towards what real dyes and paints reach.
NATURAL = 0.3
EYE = 0xFFF1C9

_paints = {}


# How many Blenders may hold scenes on the graphics card at once, and how long to wait when its memory is still taken.
AT_ONCE = 1
TRIES, PAUSE = 6, 15
_seat = None


def take_seat():
    """Waits for one of the places at the graphics card, kept until this Blender ends."""
    global _seat
    if _seat:
        return
    # Only the first in line looks for a free place, so no job is passed over again and again.
    line = open(Path(tempfile.gettempdir()) / "council-line.lock", "w")
    fcntl.flock(line, fcntl.LOCK_EX)
    while _seat is None:
        for i in range(AT_ONCE):
            gate = open(Path(tempfile.gettempdir()) / f"council-seat-{i}.lock", "w")
            try:
                fcntl.flock(gate, fcntl.LOCK_EX | fcntl.LOCK_NB)
                _seat = gate
                line.close()
                return
            except BlockingIOError:
                gate.close()
        time.sleep(1)


def reset():
    """Starts an empty scene."""
    take_seat()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _paints.clear()


def linear(color):
    """A 0xRRGGBB colour as the linear RGBA Blender shades with."""
    def channel(shift):
        c = ((color >> shift) & 0xFF) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (channel(16), channel(8), channel(0), 1.0)


def blend(a, b, t):
    """Two 0xRRGGBB colours mixed, `t` of the way to the second."""
    out = 0
    for shift in (16, 8, 0):
        ca, cb = (a >> shift) & 0xFF, (b >> shift) & 0xFF
        out |= round(ca + (cb - ca) * t) << shift
    return out


# What each real surface does: colour drift and its scale, bump depth and scale, stretch along x, y, z,
# grime in corners, worn edges, then sheen, light passing under the skin, and varnish.
SURFACES = {
    "plain": dict(drift=0.22, drift_scale=3, bump=0.12, bump_scale=60, dirt=0.35, wear=0.12),
    "plaster": dict(drift=0.3, drift_scale=1.3, bump=0.3, bump_scale=22, dirt=0.65, wear=0.2),
    "stone": dict(drift=0.45, drift_scale=2.2, bump=0.45, bump_scale=14, dirt=0.75, wear=0.35),
    "rock": dict(drift=0.75, drift_scale=1.6, bump=0.8, bump_scale=7, stretch=(1, 1, 2.6), dirt=0.8, wear=0.25),
    "wood": dict(drift=0.7, drift_scale=5, bump=0.35, bump_scale=26, stretch=(0.09, 1, 1), dirt=0.6, wear=0.3),
    "post": dict(drift=0.7, drift_scale=5, bump=0.35, bump_scale=26, stretch=(1, 1, 0.09), dirt=0.6, wear=0.3),
    "cloth": dict(drift=0.4, drift_scale=5, bump=0.4, bump_scale=150, dirt=0.7, wear=0.0, sheen=0.12),
    "metal": dict(drift=0.3, drift_scale=6, bump=0.05, bump_scale=70, dirt=0.75, wear=0.25),
    "leather": dict(drift=0.35, drift_scale=5, bump=0.3, bump_scale=55, dirt=0.55, wear=0.35),
    "paper": dict(drift=0.16, drift_scale=2.4, bump=0.12, bump_scale=50, dirt=0.4, wear=0.0),
    "wax": dict(drift=0.18, drift_scale=4, bump=0.08, bump_scale=9, dirt=0.3, wear=0.0, skin=0.25, coat=0.35),
    "tile": dict(drift=0.6, drift_scale=2.5, bump=0.35, bump_scale=30, dirt=0.7, wear=0.25),
    "ground": dict(drift=0.7, drift_scale=1.1, bump=0.7, bump_scale=9, dirt=0.5, wear=0.0),
    "varnish": dict(drift=0.2, drift_scale=4, bump=0.03, bump_scale=30, dirt=0.4, wear=0.15, coat=0.7),
    "leaf": dict(drift=0.6, drift_scale=2.0, bump=0.1, bump_scale=30, dirt=0.3, wear=0.0, through=0.35),
}


def natural(color):
    """A game colour as a real pigment: less saturated and a little darker."""
    r, g, b, _ = linear(color)
    grey = 0.3 * r + 0.59 * g + 0.11 * b
    return tuple((c + (grey - c) * NATURAL) * 0.86 for c in (r, g, b)) + (1.0,)


def paint(color, rough=0.62, metal=0.0, glow=0.0, kind=None):
    """A real surface in a colour; `kind` names an entry of SURFACES and `glow` makes it shine by that strength."""
    kind = kind or ("metal" if metal > 0.4 else "plain")
    key = (color, rough, metal, glow, kind)
    if key in _paints:
        return _paints[key]
    material = bpy.data.materials.new(f"{kind}-{color:06x}")
    material.use_nodes = True
    _paints[key] = material
    look = SURFACES[kind]
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = 1.0 if metal > 0.4 else metal
    if glow > 0:
        shader.inputs["Base Color"].default_value = linear(color)
        shader.inputs["Emission Color"].default_value = linear(color)
        shader.inputs["Emission Strength"].default_value = glow
        return material

    def math_node(kind_, a, b=None, clamp=False):
        node = nodes.new("ShaderNodeMath")
        node.operation = kind_
        node.use_clamp = clamp
        for i, value in enumerate((a, b)):
            if value is None:
                continue
            if isinstance(value, (int, float)):
                node.inputs[i].default_value = value
            else:
                links.new(value, node.inputs[i])
        return node.outputs[0]

    def mix(a, b, factor):
        node = nodes.new("ShaderNodeMix")
        node.data_type = "RGBA"
        links.new(factor, node.inputs[0])
        for socket, value in ((node.inputs[6], a), (node.inputs[7], b)):
            if isinstance(value, tuple):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[2]

    where = nodes.new("ShaderNodeTexCoord")
    who = nodes.new("ShaderNodeObjectInfo")
    size = nodes.new("ShaderNodeMapping")
    size.inputs["Scale"].default_value = look.get("stretch", (1, 1, 1))
    links.new(where.outputs["Object"], size.inputs[0])
    seed = math_node("MULTIPLY", who.outputs["Random"], 60.0)

    def grain(scale, detail, twist=0.0):
        node = nodes.new("ShaderNodeTexNoise")
        node.noise_dimensions = "4D"
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = 0.62
        node.inputs["Distortion"].default_value = twist
        links.new(size.outputs[0], node.inputs["Vector"])
        links.new(seed, node.inputs["W"])
        return node.outputs[0]

    base = natural(color)
    dark = tuple(c * (1 - look["drift"] * 0.75) for c in base[:3]) + (1.0,)
    light = tuple(min(1.0, c * (1 + look["drift"] * 0.55) + look["drift"] * 0.012) for c in base[:3]) + (1.0,)
    broad = grain(look["drift_scale"], 9, 0.6)
    spread = math_node("MULTIPLY", math_node("SUBTRACT", broad, 0.32), 2.8, clamp=True)
    tone = mix(dark, light, spread)
    if look["wear"] > 0:
        soft = nodes.new("ShaderNodeBevel")
        soft.samples = 4
        soft.inputs["Radius"].default_value = 0.03
        facing = nodes.new("ShaderNodeNewGeometry")
        dot = nodes.new("ShaderNodeVectorMath")
        dot.operation = "DOT_PRODUCT"
        links.new(soft.outputs[0], dot.inputs[0])
        links.new(facing.outputs["Normal"], dot.inputs[1])
        edge = math_node("MULTIPLY", math_node("SUBTRACT", 1.0, dot.outputs["Value"]), look["wear"] * 9, clamp=True)
        rubbed = tuple(c + (0.75 - c) * 0.45 if metal <= 0.4 else min(1, c * 1.25) for c in base[:3]) + (1.0,)
        tone = mix(tone, rubbed, math_node("MULTIPLY", edge, spread))
    shade = nodes.new("ShaderNodeAmbientOcclusion")
    shade.samples = 6
    shade.inputs["Distance"].default_value = 0.22
    grime = math_node("MULTIPLY", math_node("SUBTRACT", 1.0, shade.outputs["AO"]), look["dirt"], clamp=True)
    tone = mix(tone, tuple(c * 0.28 for c in base[:3]) + (1.0,), grime)
    links.new(tone, shader.inputs["Base Color"])
    uneven = math_node("ADD", math_node("MULTIPLY", math_node("SUBTRACT", broad, 0.5), 0.45), rough)
    links.new(math_node("ADD", uneven, math_node("MULTIPLY", grime, 0.3), clamp=True), shader.inputs["Roughness"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = look["bump"]
    bump.inputs["Distance"].default_value = 0.6 / look["bump_scale"]
    links.new(grain(look["bump_scale"], 6), bump.inputs["Height"])
    links.new(bump.outputs[0], shader.inputs["Normal"])
    if "sheen" in look:
        shader.inputs["Sheen Weight"].default_value = look["sheen"]
        shader.inputs["Sheen Roughness"].default_value = 0.45
    if "skin" in look:
        shader.inputs["Subsurface Weight"].default_value = look["skin"]
        shader.inputs["Subsurface Scale"].default_value = 0.08
    if "coat" in look:
        shader.inputs["Coat Weight"].default_value = look["coat"]
        shader.inputs["Coat Roughness"].default_value = 0.12
    if "through" in look:
        thin = nodes.new("ShaderNodeBsdfTranslucent")
        links.new(tone, thin.inputs["Color"])
        both = nodes.new("ShaderNodeMixShader")
        both.inputs[0].default_value = look["through"]
        links.new(shader.outputs[0], both.inputs[1])
        links.new(thin.outputs[0], both.inputs[2])
        links.new(both.outputs[0], nodes["Material Output"].inputs["Surface"])
    return material


def glass(color=0x9FC4C8, rough=0.04):
    """Window glass and bottles."""
    key = ("glass", color, rough)
    if key not in _paints:
        material = bpy.data.materials.new("glass")
        material.use_nodes = True
        shader = material.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = linear(color)
        shader.inputs["Roughness"].default_value = rough
        shader.inputs["Transmission Weight"].default_value = 1.0
        _paints[key] = material
    return _paints[key]


def as_material(color):
    return color if isinstance(color, bpy.types.Material) else paint(color)


def solid(verts, faces, color, bevel=0.0, smooth=False):
    """An object from corners and faces."""
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    work = bmesh.new()
    work.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(work, faces=work.faces)
    work.to_mesh(mesh)
    work.free()
    mesh.materials.append(as_material(color))
    if smooth:
        mesh.shade_smooth()
    part = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(part)
    if bevel > 0:
        soft = part.modifiers.new("soft", "BEVEL")
        soft.width = bevel
        soft.segments = 3
        soft.limit_method = "ANGLE"
    return part


def place(parts, at=(0, 0, 0), turn=(0, 0, 0), scale=1.0):
    """Moves a group of parts together; turns are in degrees."""
    grow = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    spin = [Matrix.Rotation(math.radians(turn[i]), 4, axis) for i, axis in enumerate("XYZ")]
    move = Matrix.Translation(Vector(at)) @ spin[2] @ spin[1] @ spin[0] @ Matrix.Diagonal((*grow, 1))
    for part in parts:
        part.matrix_world = move @ part.matrix_world
    return parts


def loft(rings, color, bevel=0.0, smooth=False, caps=True):
    """A skin over rings of equally many points."""
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = [
        (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
        for k in range(len(rings) - 1)
        for i in range(n)
    ]
    if caps:
        faces += [tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return solid(verts, faces, color, bevel, smooth)


def ring(radius, z, sides=24, squash=1.0, start=0.0):
    """Points round the z axis."""
    return [
        (radius * math.cos(start + i * math.tau / sides), radius * squash * math.sin(start + i * math.tau / sides), z)
        for i in range(sides)
    ]


def box(at, size, color, bevel=0.03, turn=(0, 0, 0)):
    """A box about its middle."""
    x, y, z = (s / 2 for s in size)
    verts = [(sx * x, sy * y, sz * z) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    part = solid(verts, faces, color, bevel)
    place([part], at, turn)
    return part


def drum(at, radius, height, color, top=None, sides=28, bevel=0.0, turn=(0, 0, 0), smooth=None):
    """A cylinder about its middle, or a cone when the top radius differs."""
    top = radius if top is None else max(top, 0.001)
    part = loft([ring(radius, -height / 2, sides), ring(top, height / 2, sides)], color, bevel)
    if smooth or (smooth is None and sides >= 12):
        part.data.shade_smooth()
        part.data.set_sharp_from_angle(angle=math.radians(40))
    place([part], at, turn)
    return part


def skin(points, color, closed=True, smooth=True, caps=False):
    """A surface over a grid of points, shaped (rows, columns, 3)."""
    points = np.asarray(points, dtype=float)
    rows, columns = points.shape[:2]
    wrap = columns if closed else columns - 1
    faces = [(r * columns + c, r * columns + (c + 1) % columns, (r + 1) * columns + (c + 1) % columns, (r + 1) * columns + c) for r in range(rows - 1) for c in range(wrap)]
    if caps:
        faces += [tuple(range(columns))[::-1], tuple(range((rows - 1) * columns, rows * columns))]
    return solid(points.reshape(-1, 3).tolist(), faces, color, smooth=smooth)


def rough_up(part, depth, scale=1.0, seed=0.0, squash=1.0):
    """Breaks a dense mesh up like weathered rock: broad facets first, then ridges and grit."""
    mesh = part.data
    mesh.update()
    moved = []
    for vertex in mesh.vertices:
        p = vertex.co * scale + Vector((seed * 7.3, seed * 3.1, seed * 5.7))
        flat = Vector((p.x, p.y, p.z * squash))
        cell = noise.voronoi(flat * 0.9)[0]
        push = (cell[1] - cell[0]) * 0.9 - 0.35 + 0.5 * noise.fractal(flat * 1.6, 0.9, 2.1, 5) + 0.12 * noise.ridged_multi_fractal(flat * 3.4, 1.0, 2.0, 4, 1.0, 2.0)
        moved.append(vertex.co + vertex.normal * push * depth)
    for vertex, co in zip(mesh.vertices, moved):
        vertex.co = co
    mesh.update()
    return part


def stone(at, radius, color, seed=0.0, squash=(1, 1, 1), detail=5):
    """A weathered rock."""
    part = ball((0, 0, 0), radius, paint(color, 0.92, kind="rock"), detail, squash)
    part.data.transform(part.matrix_world)
    part.matrix_world = Matrix()
    rough_up(part, radius * 0.34, 1.1 / radius, seed)
    return place([part], at)[0]


def ball(at, radius, color, detail=3, squash=(1, 1, 1), smooth=True):
    """A ball; low detail without smoothing looks cut from stone."""
    work = bmesh.new()
    bmesh.ops.create_icosphere(work, subdivisions=detail, radius=radius)
    mesh = bpy.data.meshes.new("ball")
    work.to_mesh(mesh)
    work.free()
    mesh.materials.append(as_material(color))
    if smooth:
        mesh.shade_smooth()
    part = bpy.data.objects.new("ball", mesh)
    bpy.context.scene.collection.objects.link(part)
    place([part], at, scale=squash)
    return part


def tube(points, radius, color, closed=False, smooth=True):
    """A pipe through points."""
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    curve.materials.append(as_material(color))
    line = curve.splines.new("NURBS" if smooth else "POLY")
    line.points.add(len(points) - 1)
    for spot, p in zip(line.points, points):
        spot.co = (*p, 1)
    if smooth:
        line.order_u = min(4, len(points))
        line.use_endpoint_u = not closed
    line.use_cyclic_u = closed
    part = bpy.data.objects.new("tube", curve)
    bpy.context.scene.collection.objects.link(part)
    return part


def slab(outline, depth, color, bevel=0.0):
    """A flat shape in x and z given some depth, centred on y = 0."""
    front = [(x, -depth / 2, z) for x, z in outline]
    back = [(x, depth / 2, z) for x, z in outline]
    return loft([front, back], color, bevel)


def torus(at, radius, thick, color, turn=(0, 0, 0), sides=40):
    """A ring lying flat."""
    part = tube([(radius * math.cos(i * math.tau / sides), radius * math.sin(i * math.tau / sides), 0) for i in range(sides)], thick, color, closed=True)
    place([part], at, turn)
    return part


def coin(at=(0, 0, 0), radius=0.5, turn=(0, 0, 0), color=0xF0B23C, mark=True):
    """A gold coin lying flat, with a raised rim and a plain diamond stamped on both faces."""
    gold = paint(color, 0.28, 0.85)
    thick = radius * 0.2
    parts = [drum((0, 0, 0), radius, thick, gold, sides=48, bevel=radius * 0.03)]
    for side in (1, -1):
        parts.append(torus((0, 0, side * thick * 0.5), radius * 0.86, radius * 0.07, gold))
        if mark:
            gem = drum((0, 0, side * thick * 0.55), radius * 0.44, thick * 0.3, paint(blend(color, CREAM, 0.35), 0.3, 0.7), sides=4)
            parts.append(gem)
    return place(parts, at, turn)


def glove(color):
    """A half-open leather hand, wrist at the origin, fingers along -z."""
    joints = [((0, 0, -0.05), 0.042, (1.0, 0.62, 1.5))]
    for i, x in enumerate((-0.034, -0.012, 0.011, 0.033)):
        long = (0.92, 1.05, 1.0, 0.8)[i]
        joints += [((x, -0.0016 * k * k, -0.1 - 0.0105 * k * long), 0.0205 - 0.0006 * k, (0.85, 1, 1.5)) for k in range(0, 10)]
    joints += [((0.036 + 0.004 * k, -0.012 - 0.004 * k, -0.045 - 0.009 * k), 0.021 - 0.0006 * k, (1, 1, 1.4)) for k in range(8)]
    joints += [((0, 0, 0.01), 0.034, (1.0, 0.8, 1.6))]
    work = bmesh.new()
    for at, radius, squash in joints:
        bmesh.ops.create_icosphere(work, subdivisions=2, radius=radius, matrix=Matrix.Translation(at) @ Matrix.Diagonal((*squash, 1)))
    mesh = bpy.data.meshes.new("glove")
    work.to_mesh(mesh)
    work.free()
    mesh.materials.append(paint(color, 0.5, kind="leather"))
    part = bpy.data.objects.new("glove", mesh)
    bpy.context.scene.collection.objects.link(part)
    melt = part.modifiers.new("melt", "REMESH")
    melt.mode = "VOXEL"
    melt.voxel_size = 0.004
    melt.use_smooth_shade = True
    ease = part.modifiers.new("ease", "SMOOTH")
    ease.iterations = 12
    return part


def guardian(robe, at=(0, 0, 0), facing=0.0, scale=1.0, eyes=EYE, eye_glow=5.0, raised=False):
    """A hooded guardian in heavy wool; `facing` 0 looks along -y, in degrees.

    The robe's colour also seeds its folds, trim, belt and what hangs from it, so no two wear the same thing.
    """
    pick = np.random.default_rng(robe % 100003)
    cloth = paint(blend(robe, INK, 0.3), 0.92, kind="cloth")
    lining = paint(blend(robe, INK, 0.78), 0.95, kind="cloth")
    trim = paint((0xE0AE4C, 0xD8C9A4, 0xC98A4A)[robe % 3], 0.42, 0.9)
    strap = paint((0x5A3524, 0x3A2A2C, 0x7A5434)[robe // 7 % 3], 0.55, kind="leather")

    columns, rows = 220, 84
    turn = np.linspace(0, math.tau, columns, endpoint=False)
    folds = [(pick.uniform(0, math.tau), pick.uniform(0.06, 0.15), pick.uniform(0.4, 1.0), pick.uniform(-0.35, 0.35)) for _ in range(20)]

    def body(angle, z, lift=0.0):
        """Where the robe's surface is, `lift` off it."""
        heights = (0.0, 0.05, 0.3, 0.7, 0.84, 0.92, 1.1, 1.3, 1.42, 1.5)
        wide = np.interp(z, heights, (0.45, 0.43, 0.345, 0.275, 0.245, 0.27, 0.295, 0.29, 0.22, 0.13))
        deep = np.interp(z, heights, (0.86, 0.86, 0.85, 0.82, 0.8, 0.8, 0.76, 0.7, 0.72, 0.9))
        loose = np.interp(z, (0.0, 0.5, 0.82, 0.94, 1.3, 1.5), (0.13, 0.095, 0.022, 0.05, 0.02, 0.0))
        push = 0
        for centre, width, strength, drift in folds:
            gap = (angle - centre - drift * (0.8 - z) + math.pi) % math.tau - math.pi
            push = push + strength * np.exp(-((gap / (width * (1.35 - 0.5 * z))) ** 2))
        reach = wide + loose * (push - 0.55) + lift
        return np.stack([reach * np.cos(angle), reach * deep * np.sin(angle), np.broadcast_to(z, np.shape(angle))], -1)

    levels = np.linspace(0, 1, rows) ** 1.08 * 1.5
    drape = np.stack([body(turn, z) for z in levels])
    drape[0, :, 2] += 0.012 * np.sin(turn * 5 + robe % 7)
    parts = [skin(drape, cloth)]
    for low, high, lift, paint_ in ((0.045, 0.1, 0.006, trim), (0.125, 0.14, 0.006, trim)):
        parts.append(skin(np.stack([body(turn, z, lift + 0.004 * math.sin((z - low) / (high - low) * math.pi)) for z in np.linspace(low, high, 5)]), paint_))
    parts.append(skin(np.stack([body(turn, z, 0.012 + 0.014 * math.sin((z - 0.8) / 0.075 * math.pi) ** 0.5 if 0.8 < z < 0.875 else 0.004) for z in np.linspace(0.8, 0.875, 9)]), strap))
    front = -math.pi / 2
    buckle = body(np.array(front), 0.838, 0.034)
    parts += place([torus((0, 0, 0), 0.036, 0.008, trim, sides=20), box((0, 0, 0), (0.008, 0.06, 0.008), trim, 0.002)], buckle, (90, 0, 0))
    # The stole of office, both ends hanging from under the hood past the belt.
    hang = pick.uniform(0.34, 0.5)
    for side in (-1, 1):
        strip = []
        for z in np.linspace(hang + 0.03 * side, 1.44, 40):
            angles = front + side * np.linspace(0.13, 0.43, 9) * (0.36 / np.interp(z, (0.3, 0.84, 1.3, 1.44), (0.36, 0.26, 0.3, 0.18)))
            strip.append(body(angles, z, 0.024 if z > 0.79 else 0.017))
        parts.append(skin(np.stack(strip), paint(blend(robe, CREAM, 0.72), 0.85, kind="cloth"), closed=False))
        bands = (hang + 0.05, hang + 0.075, hang + 0.17) if robe % 2 else (hang + 0.05, hang + 0.11, hang + 0.13, hang + 0.15)
        for z0 in bands:
            z0 += 0.03 * side
            angles = front + side * np.linspace(0.125, 0.435, 9) * (0.36 / np.interp(z0, (0.3, 0.84), (0.36, 0.26)))
            parts.append(skin(np.stack([body(angles, z0 + dz, 0.022) for dz in (0, 0.014)]), trim, closed=False))
    # What each keeps at the belt: a ring of keys, a small ledger, or a coin pouch.
    side = 1 if robe % 5 < 3 else -1
    hip = body(np.array(front + side * 0.78), 0.78, 0.05)
    keep = robe // 3 % 3
    if keep == 0:
        ring_ = [torus((0, 0, -0.03), 0.034, 0.004, trim, (90, 0, 0), 20)]
        for lean in (-16, 2, 19):
            key = [drum((0, 0, -0.09), 0.0055, 0.1, trim, sides=8), torus((0, 0, -0.035), 0.014, 0.004, trim, (90, 0, 0), 14), box((0.013, 0, -0.13), (0.022, 0.005, 0.018), trim, 0.001)]
            ring_ += place(key, (0, 0, -0.028), (0, lean, 0))
        parts += place(ring_, hip, (0, 0, side * 40), 1.25)
    elif keep == 1:
        parts += place([box((0, 0, -0.08), (0.125, 0.045, 0.165), strap, 0.008), box((0.004, 0, -0.08), (0.122, 0.034, 0.15), paint(0xE8D8B4, 0.9, kind="paper"), 0.002), box((0, -0.024, -0.08), (0.02, 0.006, 0.17), trim, 0.002)], hip, (4, 0, side * 40))
    else:
        parts += place([skin([[(r * math.cos(a) * (1 + 0.1 * math.sin(a * 6)), r * 0.7 * math.sin(a), z) for a in np.linspace(0, math.tau, 40, endpoint=False)] for r, z in ((0.004, -0.15), (0.045, -0.14), (0.062, -0.1), (0.05, -0.05), (0.02, -0.02), (0.034, 0.008))], strap), torus((0, 0, -0.018), 0.023, 0.005, trim, sides=18)], hip, (0, 0, side * 40))
    # A short cape over the shoulders hides where hood and sleeves join.
    cape = []
    pleats = [(pick.uniform(0, math.tau), pick.uniform(0.1, 0.22), pick.uniform(0.4, 1.0)) for _ in range(11)]
    for v in np.linspace(0, 1, 34):
        z = 1.57 - 0.46 * v ** 1.35
        wide = np.interp(v, (0, 0.15, 0.4, 0.7, 1), (0.12, 0.2, 0.31, 0.375, 0.395))
        ripple = sum(s_ * np.exp(-((((turn - c + math.pi) % math.tau - math.pi) / w) ** 2)) for c, w, s_ in pleats)
        reach = wide + (ripple - 0.4) * 0.075 * v
        cape.append(np.stack([reach * np.cos(turn), reach * 0.8 * np.sin(turn), z + 0.05 * v * np.abs(np.sin(turn)) - 0.03 * v * np.cos(2 * turn)], -1))
    parts.append(skin(np.stack(cape), cloth))
    parts.append(skin(np.stack([cape[-1] * (1.012, 1.012, 1) + (0, 0, dz) for dz in (-0.004, 0.012, 0.024)]), trim))
    # The hood, turned about the line of sight: a rolled lip, the crown, and a slack peak at the back.
    around = np.linspace(0, math.tau, 160, endpoint=False)
    c, s = np.cos(around), np.sin(around)
    creases = [(pick.uniform(0, math.tau), pick.uniform(0.07, 0.16), pick.uniform(0.5, 1)) for _ in range(9)]
    crease = sum(s_ * np.exp(-((((around - a + math.pi) % math.tau - math.pi) / w) ** 2)) for a, w, s_ in creases)

    def hoop(back, wide, high, z, wrinkle=0.0):
        reach = 1 + (crease - 0.4) * wrinkle
        beak = -0.06 * np.maximum(s, 0) ** 2 + 0.05 * np.minimum(s, 0)
        near = max(0.0, 1 - (back + 0.25) / 0.3)
        peak = 1 + 0.16 * np.maximum(s, 0) ** 6
        return np.stack([0.9 * wide * reach * c * (1 - 0.2 * np.maximum(s, 0)), back + beak * near, z + high * reach * peak * s], -1)

    shell = [hoop(*r) for r in ((0.02, 0.17, 0.2, 1.76), (-0.12, 0.172, 0.222, 1.76), (-0.215, 0.176, 0.238, 1.76), (-0.246, 0.186, 0.25, 1.76, 0.01), (-0.24, 0.2, 0.264, 1.76, 0.02), (-0.2, 0.212, 0.274, 1.76, 0.03), (-0.1, 0.228, 0.29, 1.765, 0.05), (0.0, 0.238, 0.3, 1.765, 0.07), (0.09, 0.226, 0.282, 1.755, 0.12), (0.17, 0.19, 0.238, 1.735, 0.2), (0.235, 0.138, 0.178, 1.7, 0.26), (0.29, 0.088, 0.112, 1.645, 0.28), (0.33, 0.05, 0.06, 1.585, 0.24), (0.35, 0.004, 0.005, 1.54))]
    dense = []
    for a, b, k in ((shell[max(i - 1, 0)], shell[i + 1], i) for i in range(len(shell) - 1)):
        p0, p1, p2, p3 = a, shell[k], b, shell[min(k + 2, len(shell) - 1)]
        for t in np.linspace(0, 1, 5, endpoint=False):
            dense.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    # Slack wool hangs in swags at the nape, deepest on the centre line and gone at the crown.
    for i, ring in enumerate(dense):
        back = ring[:, 1]
        slack = np.clip((back - 0.05) / 0.12, 0, 1) * np.clip((1.86 - ring[:, 2]) / 0.16, 0, 1)
        swag = np.sin((ring[:, 2] + 1.6 * ring[:, 0] ** 2 + 0.05 * ring[:, 0] * (robe % 3 - 1)) * 62 + robe % 11)
        ring[:, 1] += slack * 0.011 * swag
    parts += [skin(np.stack(dense[14:] + [shell[-1]]), cloth), skin(np.stack(dense[:16]), lining)]
    parts.append(skin(np.stack([hoop(-0.249, 0.19, 0.254, 1.76), hoop(-0.253, 0.194, 0.258, 1.76), hoop(-0.248, 0.198, 0.262, 1.76)]), trim))
    parts.append(ball((0, 0.02, 1.74), 0.15, paint(0x120E16, 1.0, kind="cloth"), 4, (0.9, 0.9, 1.25)))
    for x in (-0.056, 0.056):
        eye = ball((0, 0, 0), 0.0235, paint(eyes, 0.4, 0, eye_glow), 3, (1.15, 0.5, 0.62))
        parts += place([eye], (x, -0.118, 1.765), (0, math.copysign(14, x), 0))
    # Wide sleeves on bent arms, open at the cuff.
    for side in (-1, 1):
        lift = raised and side == 1
        path = [(0.17, 0.0, 1.33), (0.29, 0.0, 1.22), (0.365, -0.03, 1.07), (0.37, -0.13, 0.965), (0.32, -0.26, 0.95), (0.25, -0.37, 0.97)]
        if lift:
            path = [(0.17, 0.0, 1.34), (0.3, -0.03, 1.24), (0.39, -0.12, 1.18), (0.43, -0.24, 1.24), (0.44, -0.35, 1.38), (0.43, -0.42, 1.53)]
        spine = np.array([(x * side, y, z) for x, y, z in path])
        steps = np.linspace(0, 1, 46)
        knots = np.linspace(0, 1, len(spine))
        line = np.stack([np.interp(steps, knots, spine[:, i]) for i in range(3)], -1)
        for _ in range(7):
            line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
        ahead = np.gradient(line, axis=0)
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
        spin = np.linspace(0, math.tau, 72, endpoint=False)
        sleeve = []
        for i, t in enumerate(steps):
            across = np.cross(ahead[i], (0.0, 0.0, 1.0)) if abs(ahead[i][2]) < 0.93 else np.cross(ahead[i], (0.0, -1.0, 0.0))
            across /= np.linalg.norm(across)
            up = np.cross(across, ahead[i])
            girth = np.interp(t, (0, 0.35, 0.6, 1), (0.1, 0.105, 0.09, 0.125))
            ruck = 0.011 * math.sin(t * 41 + robe % 9) * math.exp(-(((t - 0.52) / 0.23) ** 2)) + 0.012 * t * np.cos(spin * 5 + side + t * 3)
            sag = 1 + 0.35 * t * np.maximum(-np.sin(spin), 0)
            sleeve.append(line[i] + ((girth + ruck) * np.cos(spin))[:, None] * across + ((girth + ruck) * sag * np.sin(spin))[:, None] * up)
        inside = [line[k] + (sleeve[k] - line[k]) * 0.86 for k in (-1, -3, -5, -7, -9, -11, -13, -15)]
        parts += [skin(np.stack(sleeve + inside[:1]), cloth), skin(np.stack(inside), lining)]
        parts.append(skin(np.stack([line[k] + (sleeve[k] - line[k]) * 1.02 for k in (-4, -3, -2, -1)]), trim))
        hand = glove((0x4A3022, 0x2E2426, 0x6A4630)[robe // 11 % 3])
        toward = Vector(ahead[-1])
        frame = toward.to_track_quat("-Z", "Y").to_matrix().to_4x4()
        hand.matrix_world = Matrix.Translation(Vector(line[-1]) + toward * 0.0) @ frame @ Matrix.Rotation(math.radians(150 if lift else -side * 70), 4, "Z") @ Matrix.Diagonal((side * 1.15, 1.15, 1.15, 1))
        parts.append(hand)
    return place(parts, at, (0, 0, facing), scale)


def sun(turn, color, strength, soft=4.0):
    """A far light; `turn` is its tilt and heading in degrees."""
    light = bpy.data.lights.new("sun", "SUN")
    light.color = linear(color)[:3]
    light.energy = strength
    light.angle = math.radians(soft)
    lamp = bpy.data.objects.new("sun", light)
    lamp.rotation_euler = [math.radians(t) for t in turn]
    bpy.context.scene.collection.objects.link(lamp)
    return lamp


def lamp(at, color, watts, size=0.2):
    """A small round light."""
    light = bpy.data.lights.new("lamp", "POINT")
    light.color = linear(color)[:3]
    light.energy = watts
    light.shadow_soft_size = size
    part = bpy.data.objects.new("lamp", light)
    part.location = at
    bpy.context.scene.collection.objects.link(part)
    return part


def spot(at, target, color, watts, cone=40, size=0.2):
    """A torch pointed at something."""
    light = bpy.data.lights.new("spot", "SPOT")
    light.color = linear(color)[:3]
    light.energy = watts
    light.spot_size = math.radians(cone)
    light.spot_blend = 0.4
    light.shadow_soft_size = size
    part = bpy.data.objects.new("spot", light)
    part.location = at
    part.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    return part


def sky(stops, strength=1.0, light=None):
    """Fills the world with a gradient from the ground (0) through the horizon (0.5) to overhead (1).

    `strength` is how bright it looks; `light`, when given, is the one colour it lights the scene with.
    """
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    where = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    span = nodes.new("ShaderNodeMapRange")
    span.inputs["From Min"].default_value = -1
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = stops[0][0]
    ramp.color_ramp.elements[0].color = linear(stops[0][1])
    ramp.color_ramp.elements[1].position = stops[-1][0]
    ramp.color_ramp.elements[1].color = linear(stops[-1][1])
    for position, color in stops[1:-1]:
        ramp.color_ramp.elements.new(position).color = linear(color)
    back = nodes["Background"]
    back.inputs["Strength"].default_value = strength
    if light is not None:
        soft = nodes.new("ShaderNodeBackground")
        soft.inputs["Color"].default_value = linear(light[0])
        soft.inputs["Strength"].default_value = light[1]
        ray = nodes.new("ShaderNodeLightPath")
        pick = nodes.new("ShaderNodeMixShader")
        links.new(ray.outputs["Is Diffuse Ray"], pick.inputs["Fac"])
        links.new(back.outputs[0], pick.inputs[1])
        links.new(soft.outputs[0], pick.inputs[2])
        links.new(pick.outputs[0], nodes["World Output"].inputs["Surface"])
    links.new(where.outputs["Generated"], split.inputs[0])
    links.new(split.outputs["Z"], span.inputs["Value"])
    links.new(span.outputs["Result"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], back.inputs["Color"])


def daylight(high, heading, strength=0.1, haze=1.5, clouds=0.5, cloud_color=0xFFF4E6, seed=0.0, fill=1.0):
    """A real sky: sunlight scattered through air, with drifting cloud. `high` is the sun's height in degrees.

    `heading` 0 puts the sun behind the scene (+y); 180 puts it behind the camera.
    """
    world = bpy.data.worlds.new("daylight")
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    air = nodes.new("ShaderNodeTexSky")
    air.sky_type = "MULTIPLE_SCATTERING"
    air.sun_elevation = math.radians(high)
    air.sun_rotation = math.radians(heading)
    air.sun_disc = False
    air.aerosol_density = haze
    where = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(where.outputs["Generated"], split.inputs[0])

    def sums(kind, a, b, clamp=False):
        node = nodes.new("ShaderNodeMath")
        node.operation, node.use_clamp = kind, clamp
        for i, value in enumerate((a, b)):
            if isinstance(value, (int, float)):
                node.inputs[i].default_value = value
            else:
                links.new(value, node.inputs[i])
        return node.outputs[0]

    # Cloud on a flat layer overhead, so it closes up towards the horizon.
    height = sums("ADD", sums("MAXIMUM", split.outputs["Z"], 0.0), 0.09)
    flat = nodes.new("ShaderNodeCombineXYZ")
    links.new(sums("DIVIDE", split.outputs["X"], height), flat.inputs[0])
    links.new(sums("DIVIDE", split.outputs["Y"], height), flat.inputs[1])
    flat.inputs[2].default_value = seed
    puffs = nodes.new("ShaderNodeTexNoise")
    puffs.inputs["Scale"].default_value = 0.85
    puffs.inputs["Detail"].default_value = 12
    puffs.inputs["Roughness"].default_value = 0.56
    puffs.inputs["Distortion"].default_value = 0.25
    links.new(flat.outputs[0], puffs.inputs["Vector"])
    cover = sums("MULTIPLY", sums("SUBTRACT", puffs.outputs[0], 0.62 - clouds * 0.2), 5.0, True)
    cover = sums("MULTIPLY", cover, sums("MULTIPLY", sums("SUBTRACT", split.outputs["Z"], 0.005), 14.0, True), True)
    white = nodes.new("ShaderNodeMix")
    white.data_type = "RGBA"
    links.new(sums("MULTIPLY", cover, 0.85), white.inputs[0])
    links.new(air.outputs[0], white.inputs[6])
    tint = linear(cloud_color)
    bright = 0.42 / strength
    white.inputs[7].default_value = tuple(c * bright for c in tint[:3]) + (1.0,)
    back = nodes["Background"]
    links.new(white.outputs[2], back.inputs["Color"])
    ray = nodes.new("ShaderNodeLightPath")
    level = nodes.new("ShaderNodeMix")
    links.new(ray.outputs["Is Diffuse Ray"], level.inputs[0])
    level.inputs[2].default_value = strength
    level.inputs[3].default_value = strength * fill
    links.new(level.outputs[0], back.inputs["Strength"])


def camera(at, target, lens=50, blur=0.0):
    """Looks from one place at another, sharp at the target; `blur` is the f-number, 0 for sharp throughout."""
    view = bpy.data.cameras.new("camera")
    view.lens = lens
    view.sensor_fit = "VERTICAL"
    view.clip_end = 1000
    part = bpy.data.objects.new("camera", view)
    if blur > 0:
        view.dof.use_dof = True
        view.dof.focus_distance = (Vector(target) - Vector(at)).length
        view.dof.aperture_fstop = blur
    part.location = at
    part.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    bpy.context.scene.camera = part
    return part


def render(path, width, height, samples, quality=84, clear=False, plain=False, bounces=2):
    """Renders the scene to a WebP file, with see-through sky if `clear` and its colours as they are if `plain`.

    `bounces` is how often light may turn inside smoke, mist or cloud.
    """
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == "METAL"
        scene.cycles.device = "GPU"
    except TypeError:
        scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.seed = 7
    scene.cycles.sample_clamp_indirect = 4
    scene.cycles.volume_bounces = bounces
    scene.cycles.max_bounces = max(12, bounces)
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard" if plain else "AgX"
    scene.view_settings.look = "None" if plain else "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA" if clear else "RGB"
    scene.render.image_settings.quality = quality
    scene.render.filepath = str(path)
    # One picture on the GPU at a time, however many Blenders are building scenes.
    with open(Path(tempfile.gettempdir()) / "council-render.lock", "w") as gate:
        fcntl.flock(gate, fcntl.LOCK_EX)
        for left in reversed(range(TRIES)):
            try:
                bpy.ops.render.render(write_still=True)
                return
            except RuntimeError as problem:
                if left == 0 or "Insufficient Memory" not in str(problem):
                    raise
                time.sleep(PAUSE)
