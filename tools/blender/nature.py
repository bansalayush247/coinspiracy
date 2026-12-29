"""Grown and weathered things for the game's pictures: leaves, palms, grass, cliffs, cloud, sea and roof tiles."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from kit import ball, blend, linear, paint, place, rough_up, skin, solid, stone, tube


def leaves(spots, size, color, seed=0, long=1.9):
    """One mesh of folded leaves, each at a (place, outward direction) pair."""
    rng = np.random.default_rng(seed)
    verts, faces = [], []
    for at, out in spots:
        out = np.asarray(out, float) + rng.normal(0, 0.55, 3)
        out /= np.linalg.norm(out) + 1e-9
        side = np.cross(out, rng.normal(0, 1, 3))
        side /= np.linalg.norm(side) + 1e-9
        lift = np.cross(out, side)
        s = size * rng.uniform(0.65, 1.25)
        k = len(verts)
        at = np.asarray(at, float)
        verts += [at, at + out * s * long * 0.5 + side * s * 0.42 + lift * s * 0.16, at + out * s * long - lift * s * 0.2, at + out * s * long * 0.5 - side * s * 0.42 + lift * s * 0.16]
        faces += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    return solid(verts, faces, paint(color, 0.55, kind="leaf"), smooth=True)


def broadleaf(seed, color=0x6F8F3E, high=1.7, wide=0.75, count=5200):
    """A tree with a forked trunk and a crown of separate leaves, foot at the origin."""
    rng = random.Random(seed)
    bark = paint(0x6E5040, 0.9, kind="rock")
    parts, tips = [], []

    def grow(at, way, long, thick, depth):
        bend = Vector((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0.25))
        mid = at + way * long * 0.5 + bend * long * 0.12
        end = at + way * long + bend * long * 0.2
        limb = [at, mid, end]
        rows = []
        for i, p in enumerate(limb):
            r = thick * (1 - 0.35 * i / 2)
            across = way.orthogonal().normalized()
            up = way.cross(across)
            rows.append([p + across * r * math.cos(a) + up * r * math.sin(a) for a in (k * math.tau / 9 for k in range(9))])
        parts.append(skin([[tuple(q) for q in row] for row in rows], bark))
        if depth == 0:
            tips.append(end)
            return
        for _ in range(3 if depth > 1 else 4):
            swing = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.05, 0.8))).normalized()
            grow(end, (way * 0.55 + swing).normalized(), long * rng.uniform(0.55, 0.75), thick * 0.6, depth - 1)

    grow(Vector((0, 0, 0)), Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), 1)).normalized(), high * 0.42, high * 0.055, 3)
    spots = []
    for _ in range(count):
        tip = rng.choice(tips)
        off = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.8))) * wide * 0.17
        spots.append((tip + off, off + Vector((0, 0, 0.05))))
    parts.append(leaves(spots[: count // 2], high * 0.028, color, seed))
    parts.append(leaves(spots[count // 2:], high * 0.028, blend(color, 0xC8B04A, 0.22), seed + 1))
    return parts


def cypress_tree(seed, high=2.8, count=5200):
    """A dark, narrow cypress, foot at the origin."""
    rng = random.Random(seed)
    spots = []
    for _ in range(count):
        t = rng.random() ** 0.85
        r = high * 0.115 * math.sin(min(1, 0.12 + t * 1.02) * math.pi) ** 0.75 * (0.8 + 0.25 * math.sin(t * 40 + rng.random()))
        a = rng.uniform(0, math.tau)
        spots.append(((r * math.cos(a), r * math.sin(a), high * (0.06 + 0.94 * t)), (0.5 * math.cos(a), 0.5 * math.sin(a), 1.2)))
    core = skin([[(r * math.cos(a), r * math.sin(a), z) for a in (k * math.tau / 12 for k in range(12))] for r, z in ((high * 0.015, 0), (high * 0.015, high * 0.07), (high * 0.075, high * 0.2), (high * 0.075, high * 0.6), (0.004, high * 0.96))], paint(0x24382A, 0.95))
    return [core, leaves(spots, high * 0.02, 0x3F6241, seed, 2.4)]


def palm_tree(seed, high=3.4, lean=0.7):
    """A coconut palm with ringed trunk and split fronds, foot at the origin."""
    rng = random.Random(seed)
    parts, rows = [], []
    turn = rng.uniform(0, math.tau)

    def trunk(t):
        return Vector((lean * t * t * math.cos(turn), lean * t * t * math.sin(turn) * 0.5, high * t))

    for i in range(90):
        t = i / 89
        p = trunk(t)
        r = 0.115 - 0.045 * t + 0.05 * max(0, 0.08 - t) / 0.08 + 0.008 * ((i % 4) / 3)
        rows.append([(p.x + r * math.cos(a), p.y + r * math.sin(a), p.z) for a in (k * math.tau / 16 for k in range(16))])
    parts.append(skin(rows, paint(0x9A7E64, 0.9, kind="rock")))
    top = trunk(1)
    verts, faces, dry = [], [], []
    for f in range(19):
        a = f * 2.4 + rng.uniform(-0.2, 0.2)
        rise, reach = rng.uniform(-0.15, 0.95), rng.uniform(1.25, 1.65) * high / 3.4
        out = Vector((math.cos(a), math.sin(a), 0))
        spine = []
        for i in range(40):
            t = i / 39
            spine.append(top + out * reach * (t - 0.12 * t * t) + Vector((0, 0, reach * (rise * t - (0.75 + 0.5 * rise) * t * t))))
        parts.append(tube([tuple(p) for p in spine[::4]] + [tuple(spine[-1])], 0.011, paint(0x9FA85A, 0.6)))
        for i in range(3, 39):
            along = (spine[i + 1 if i < 39 else i] - spine[i - 1]).normalized()
            t = i / 39
            long = reach * 0.34 * math.sin(min(1, 0.18 + t * 0.95) * math.pi) ** 0.6
            for side in (-1, 1):
                across = along.cross(Vector((0, 0, 1))).normalized() * side
                tip = spine[i] + (across * 0.86 + along * 0.55 + Vector((0, 0, rng.uniform(-0.75, -0.3)))) * long
                half = along * 0.018 * high / 3.4
                k = len(verts)
                mid = spine[i].lerp(tip, 0.5) + Vector((0, 0, 0.05 * long))
                verts += [spine[i] - half, spine[i] + half, mid + half * 1.2, tip, mid - half * 1.2]
                faces.append((k, k + 1, k + 2, k + 3, k + 4))
    parts.append(solid([tuple(v) for v in verts], faces, paint(0x5F8A3C, 0.45, kind="leaf")))
    parts += [ball(tuple(top + Vector((0.12 * math.cos(b), 0.12 * math.sin(b), -0.1))), 0.085, paint(0x7A5A34, 0.7, kind="leather"), 3, (0.9, 0.9, 1.15)) for b in (0.4, 1.9, 3.3, 4.7)]
    return parts


def grass(spots, high=0.09, color=0x7E9444, seed=0, blades=9):
    """Tufts of blades, rooted at each spot."""
    rng = random.Random(seed)
    verts, faces = [], []
    for x, y, z in spots:
        for _ in range(blades):
            a, tall = rng.uniform(0, math.tau), high * rng.uniform(0.5, 1.3)
            bx, by = x + rng.uniform(-1, 1) * high * 0.6, y + rng.uniform(-1, 1) * high * 0.6
            wide, bend = high * 0.055, tall * rng.uniform(0.1, 0.55)
            c, s = math.cos(a), math.sin(a)
            k = len(verts)
            verts += [(bx - s * wide, by + c * wide, z - high * 0.1), (bx + s * wide, by - c * wide, z - high * 0.1), (bx + c * bend * 0.4 + s * wide * 0.7, by + s * bend * 0.4 - c * wide * 0.7, z + tall * 0.6), (bx + c * bend * 0.4 - s * wide * 0.7, by + s * bend * 0.4 + c * wide * 0.7, z + tall * 0.6), (bx + c * bend, by + s * bend, z + tall)]
            faces += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
    return solid(verts, faces, paint(color, 0.6, kind="leaf"))


def floating_isle(seed, radius, deep, turf=0x7E9444, tufts=1500):
    """An island torn out of the ground: turf at z = 0 over a hanging root of layered, broken rock."""
    rng = np.random.default_rng(seed)
    columns, rows = 200, 90
    turn = np.linspace(0, math.tau, columns, endpoint=False)
    edge = 1 + sum(rng.uniform(0.015, 0.07) * np.sin(k * turn + rng.uniform(0, 6)) for k in (2, 3, 5, 7, 11))
    sway = rng.uniform(-0.2, 0.2, 2) * radius
    grid = []
    for t in np.linspace(0, 1, rows):
        r = radius * edge * (1 - t ** 1.35) ** 0.8 * (1 + 0.05 * math.sin(t * 26))
        grid.append(np.stack([np.maximum(r, 0.002) * np.cos(turn) + sway[0] * t * t, np.maximum(r, 0.002) * np.sin(turn) + sway[1] * t * t, np.full(columns, -0.06 - deep * t)], -1))
    root = skin(np.stack(grid), paint(0x8A6A60, 0.95, kind="rock"))
    rough_up(root, radius * 0.17, 1.9 / radius, seed, 0.6)
    top = [np.stack([radius * edge * f * np.cos(turn), radius * edge * f * np.sin(turn), np.full(columns, z) + (0.012 * radius * np.sin(turn * 3 + f * 9) * (f < 0.97))], -1) for f, z in ((0.001, 0.0), (0.3, 0.0), (0.6, 0.0), (0.85, -0.005), (0.97, -0.03), (1.03, -0.1), (1.0, -0.2))]
    parts = [root, skin(np.stack(top), paint(blend(turf, 0x5A4A30, 0.3), 0.95, kind="ground"))]
    spots = []
    for _ in range(tufts):
        a, f = rng.uniform(0, math.tau), math.sqrt(rng.uniform(0, 1)) * 1.0
        reach = radius * float(np.interp(a, turn, edge)) * f
        spots.append((reach * math.cos(a), reach * math.sin(a), -0.03 if f > 0.93 else 0.0))
    parts.append(grass(spots, radius * 0.026 + 0.02, turf, seed))
    roots = []
    for _ in range(70):
        a = rng.uniform(0, math.tau)
        reach = radius * float(np.interp(a, turn, edge)) * 0.99
        roots.append(((reach * math.cos(a), reach * math.sin(a), -0.12), (0.25 * math.cos(a), 0.25 * math.sin(a), -1.4)))
    parts.append(leaves(roots, radius * 0.05, blend(turf, 0x4A4A2A, 0.4), seed, 3.4))
    return parts


def cliff(at, radius, high, seed, color=0x7E6A66):
    """A sea cliff, flat on top with scrub along the edge."""
    rng = np.random.default_rng(seed)
    turn = np.linspace(0, math.tau, 220, endpoint=False)
    edge = 1 + sum(rng.uniform(0.03, 0.1) * np.sin(k * turn + rng.uniform(0, 6)) for k in (2, 3, 5, 8))
    rows = [np.stack([radius * edge * (1.12 - 0.22 * t) * np.cos(turn), radius * edge * (1.12 - 0.22 * t) * np.sin(turn), np.full(220, -0.8 + (high + 0.8) * t)], -1) for t in np.linspace(0, 1, 110)]
    rows += [np.stack([radius * edge * f * np.cos(turn), radius * edge * f * np.sin(turn), np.full(220, high)], -1) for f in (0.86, 0.6, 0.3, 0.002)]
    wall = skin(np.stack(rows), paint(color, 0.93, kind="rock"))
    rough_up(wall, radius * 0.2, 1.5 / radius, seed, 0.55)
    spots = [((radius * f * math.cos(a), radius * f * math.sin(a), high + 0.02), (0, 0, 1)) for a, f in ((rng.uniform(0, math.tau), rng.uniform(0.6, 0.98)) for _ in range(1600))]
    return place([wall, leaves(spots, 0.09, 0x4F6A3E, seed)], at)


def sea(color=0x0E3A48, chop=0.35, scale=1.0, near=-60, far=700, wide=500):
    """Open water: fine-meshed swell close by, ripples in the surface everywhere."""
    water = bpy.data.materials.new("sea")
    water.use_nodes = True
    nodes, links = water.node_tree.nodes, water.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear(color)
    shader.inputs["Roughness"].default_value = 0.05
    shader.inputs["IOR"].default_value = 1.33
    where = nodes.new("ShaderNodeTexCoord")
    last = None
    for size, depth, stretch in ((0.55, 0.32, (0.55, 1.5, 1)), (2.1, 0.1, (0.7, 1.4, 1)), (7.5, 0.022, (1, 1.2, 1))):
        shape = nodes.new("ShaderNodeMapping")
        shape.inputs["Scale"].default_value = stretch
        shape.inputs["Rotation"].default_value = (0, 0, size * 0.7)
        waves = nodes.new("ShaderNodeTexNoise")
        waves.inputs["Scale"].default_value = size / scale
        waves.inputs["Detail"].default_value = 5
        waves.inputs["Distortion"].default_value = 0.4
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 1.0
        bump.inputs["Distance"].default_value = depth * chop * scale
        links.new(where.outputs["Object"], shape.inputs[0])
        links.new(shape.outputs[0], waves.inputs["Vector"])
        links.new(waves.outputs[0], bump.inputs["Height"])
        if last is not None:
            links.new(last.outputs[0], bump.inputs["Normal"])
        last = bump
    links.new(last.outputs[0], shader.inputs["Normal"])
    return solid([(-wide, near, 0), (wide, near, 0), (wide, far, 0), (-wide, far, 0)], [(0, 1, 2, 3)], water)


def cloud_deck(level, seed=0, color=0xFFFFFF, density=1.6, near=-16, far=95, wide=75, puff=0.2, deep=7.0):
    """A sea of real cloud whose tops billow up to about `level`; light passes into it."""
    deck = bpy.data.materials.new("cloud")
    deck.use_nodes = True
    nodes, links = deck.node_tree.nodes, deck.node_tree.links
    nodes.remove(nodes["Principled BSDF"])
    body = nodes.new("ShaderNodeVolumePrincipled")
    body.inputs["Color"].default_value = linear(color)
    body.inputs["Anisotropy"].default_value = 0.35
    where = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(where.outputs["Object"], split.inputs[0])

    def sums(kind, a, b, clamp=False):
        node = nodes.new("ShaderNodeMath")
        node.operation, node.use_clamp = kind, clamp
        for i, value in enumerate((a, b)):
            if isinstance(value, (int, float)):
                node.inputs[i].default_value = value
            else:
                links.new(value, node.inputs[i])
        return node.outputs[0]

    def noise_at(scale, detail):
        node = nodes.new("ShaderNodeTexNoise")
        node.noise_dimensions = "4D"
        node.inputs["W"].default_value = seed
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = 0.55
        links.new(where.outputs["Object"], node.inputs["Vector"])
        return node.outputs[0]

    swell = sums("MULTIPLY", sums("SUBTRACT", noise_at(puff, 1), 0.5), 6.5)
    billow = sums("MULTIPLY", sums("SUBTRACT", noise_at(puff * 4.2, 6), 0.5), 2.6)
    depth = sums("SUBTRACT", sums("ADD", swell, billow), split.outputs["Z"])
    links.new(sums("MULTIPLY", sums("MULTIPLY", depth, 2.2, True), density), body.inputs["Density"])
    links.new(body.outputs[0], nodes["Material Output"].inputs["Volume"])
    verts = [(x, y, z) for z in (-deep, 3.2) for x, y in ((-wide, near), (wide, near), (wide, far), (-wide, far))]
    block = solid(verts, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], deck)
    block.location.z = level
    return block


def mist(density, color=0xFFF0E0, size=(120, 160, 40), at=(0, 40, 10), forward=0.5):
    """Thin air that softens what is far away and shows beams of light."""
    air = bpy.data.materials.new("mist")
    air.use_nodes = True
    nodes, links = air.node_tree.nodes, air.node_tree.links
    nodes.remove(nodes["Principled BSDF"])
    body = nodes.new("ShaderNodeVolumeScatter")
    body.inputs["Color"].default_value = linear(color)
    body.inputs["Density"].default_value = density
    body.inputs["Anisotropy"].default_value = forward
    links.new(body.outputs[0], nodes["Material Output"].inputs["Volume"])
    x, y, z = (s / 2 for s in size)
    verts = [(sx * x, sy * y, sz * z) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    block = solid(verts, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], air)
    return place([block], at)[0]


def roof_tiles(corners, color, seed=0, size=0.13):
    """Clay barrel tiles over a roof slope given as (eave left, eave right, ridge right, ridge left)."""
    rng = random.Random(seed)
    a, b, c, d = (Vector(p) for p in corners)
    long, tall = (b - a).length, ((d + c) / 2 - (a + b) / 2).length
    up = (b - a).cross(d - a).normalized()
    if up.z < 0:
        up = -up
    columns, rows = max(2, round(long / size)), max(2, round(tall / (size * 1.55)))
    verts, faces = [], []
    for r in range(rows):
        t0, t1 = r / rows, min(1.0, (r + 1.22) / rows)
        for k in range(columns):
            shift = rng.uniform(-0.05, 0.05)
            u = (k + 0.5) / columns
            low, high = a.lerp(b, u).lerp(d.lerp(c, u), t0), a.lerp(b, u).lerp(d.lerp(c, u), t1)
            wide = (a.lerp(d, t0) - b.lerp(c, t0)).length / columns * 0.56
            if wide < size * 0.12:
                continue
            across = (b - a).normalized()
            base = len(verts)
            for p, lift, w in ((low, 0.32, wide), (high, 0.02, wide * 0.86)):
                for i in range(7):
                    s = i / 6 * math.pi
                    verts.append(tuple(p + across * (math.cos(s) * w + shift * size) + up * (math.sin(s) * w * 0.8 + lift * size * 0.5)))
            faces += [(base + i, base + i + 1, base + 8 + i, base + 7 + i) for i in range(6)]
    under = solid([tuple(p) for p in (a, b, c, d)], [(0, 1, 2, 3)], paint(blend(color, 0x3A2420, 0.6), 0.95, kind="tile"))
    tiles = solid(verts, faces, paint(color, 0.85, kind="tile"), smooth=True)
    shell = tiles.modifiers.new("thick", "SOLIDIFY")
    shell.thickness = size * 0.1
    return [under, tiles]


def boulders(spots, color=0x857068, seed=0):
    """Loose rocks from (x, y, z, radius) entries."""
    return [stone((x, y, z), r, color, seed + i, (1.1, 0.95, 0.75), 4) for i, (x, y, z, r) in enumerate(spots)]
