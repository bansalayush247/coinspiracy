"""The council in session, for the menu's match card: guardians round the seal, and one whose eyes give it away."""
import math
import random

import bpy
import numpy as np

from kit import ball, blend, box, camera, daylight, drum, guardian, lamp, linear, paint, place, rough_up, skin, solid, stone, sun, torus
from nature import broadleaf, cypress_tree, grass, leaves, mist

MARBLE = 0xE2D3BC
BRONZE = 0xB98544
# Robe, place round the circle in degrees (0 is the near side), distance from the seal, and whether this one is lying.
SEATS = ((0x6FA8FF, 56, 3.1, False), (0x9B8CFF, 98, 4.15, False), (0x5FD3B0, 146, 3.1, False), (0xD8505A, 214, 3.1, True), (0xFFC35A, 262, 4.15, False), (0xE8743A, 304, 3.1, False))


def fluted(high, radius, broken=False, seed=1, worn=1.0):
    """A fluted column on its base, foot at the origin; a broken one ends in a jagged stump without its capital."""
    rng = np.random.default_rng(seed)
    marble = paint(MARBLE, 0.85, kind="stone")
    columns, rows, flutes = 200, 70, 20
    turn = np.linspace(0, math.tau, columns, endpoint=False)
    cut = np.abs(np.sin(turn * flutes / 2)) ** 0.6
    snap = sum(rng.uniform(0.03, 0.16) * np.sin(k * turn + rng.uniform(0, 6)) for k in (1, 2, 3, 5, 9)) if broken else 0
    foot = radius * 0.62
    grid = []
    for t in np.linspace(0, 1, rows):
        # Drums stacked by hand never meet quite true.
        joint = 0.985 if abs((t * 5) % 1 - 0.5) > 0.485 else 1.0
        r = radius * (1 - 0.15 * t ** 1.6) * joint * (0.93 + 0.07 * cut)
        z = foot + (high - foot) * t + (snap * t ** 6 * radius * 2.6 if broken else 0)
        grid.append(np.stack([r * np.cos(turn), r * np.sin(turn), np.broadcast_to(z, columns)], -1))
    grid.append(np.stack([0 * turn, 0 * turn, np.full(columns, high - (radius * 0.3 if broken else 0))], -1))
    shaft = skin(np.stack(grid), marble)
    rough_up(shaft, radius * 0.045 * worn, 2.2 / radius, seed)
    parts = [box((0, 0, radius * 0.16), (radius * 2.9, radius * 2.9, radius * 0.32), marble, radius * 0.06)]
    parts += [torus((0, 0, radius * 0.42), radius * 1.18, radius * 0.13, marble), torus((0, 0, radius * 0.62), radius * 1.06, radius * 0.08, marble), shaft]
    if not broken:
        parts += [drum((0, 0, high + radius * 0.02), radius * 0.92, radius * 0.1, marble, sides=32), drum((0, 0, high + radius * 0.24), radius * 0.88, radius * 0.36, marble, top=radius * 1.3, sides=40), box((0, 0, high + radius * 0.54), (radius * 2.75, radius * 2.75, radius * 0.26), marble, radius * 0.05)]
    return parts


def flame(high, seed):
    """A lick of fire: hot and clear at the root, thinning to red at the tips."""
    fire = bpy.data.materials.new("fire")
    fire.use_nodes = True
    nodes, links = fire.node_tree.nodes, fire.node_tree.links
    where, split, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
    glow, air, mix = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeMixShader")
    rim, soft = nodes.new("ShaderNodeLayerWeight"), nodes.new("ShaderNodeMath")
    ramp.color_ramp.elements[0].color = linear(0xFFC060)
    ramp.color_ramp.elements[1].color = linear(0xC82A04)
    ramp.color_ramp.elements.new(0.45).color = linear(0xFF7A18)
    glow.inputs["Strength"].default_value = 2.6
    rim.inputs["Blend"].default_value = 0.35
    soft.operation, soft.use_clamp = "MULTIPLY_ADD", True
    soft.inputs[1].default_value, soft.inputs[2].default_value = 1.3, 0.42
    links.new(where.outputs["Generated"], split.inputs[0])
    links.new(split.outputs["Z"], ramp.inputs["Fac"])
    links.new(ramp.outputs[0], glow.inputs[0])
    links.new(rim.outputs["Facing"], soft.inputs[0])
    links.new(soft.outputs[0], mix.inputs[0])
    links.new(glow.outputs[0], mix.inputs[1])
    links.new(air.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes["Material Output"].inputs["Surface"])
    rng = random.Random(seed)
    parts = []
    turn = np.linspace(0, math.tau, 28, endpoint=False)
    for _ in range(15):
        a, out = rng.uniform(0, math.tau), rng.uniform(0, 0.62) * high * 0.42
        tall, wide = high * rng.uniform(0.5, 1.05) * (1 - out / high * 0.9), high * rng.uniform(0.04, 0.095)
        sway, phase = rng.uniform(0.04, 0.13) * high, rng.uniform(0, 6)
        rows = []
        for t in np.linspace(0, 1, 26):
            r = wide * math.sin(min(1, 0.22 + t * 0.8) * math.pi) ** 0.9 * (1 - t) ** 0.35 + 0.001
            cx = out * math.cos(a) * (1 - 0.55 * t) + sway * math.sin(t * 5 + phase) * t
            cy = out * math.sin(a) * (1 - 0.55 * t) + sway * math.cos(t * 4 + phase) * t
            rows.append(np.stack([cx + r * np.cos(turn), cy + r * 0.8 * np.sin(turn), np.full(28, tall * t)], -1))
        lick = skin(np.stack(rows), fire)
        lick.visible_shadow = False
        parts.append(lick)
    return parts


def brazier(at, seed):
    """An iron tripod with a bronze bowl of burning coals."""
    iron, bronze = paint(0x3A3236, 0.6, 0.8), paint(BRONZE, 0.4, 0.9)
    turn = np.linspace(0, math.tau, 40, endpoint=False)
    parts = [skin(np.stack([np.stack([r * np.cos(turn), r * np.sin(turn), np.full(40, z)], -1) for r, z in ((0.03, 1.12), (0.2, 1.16), (0.34, 1.28), (0.41, 1.46), (0.45, 1.5), (0.42, 1.52), (0.37, 1.46), (0.28, 1.36), (0.01, 1.32))]), bronze)]
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        c, s = math.cos(a), math.sin(a)
        leg = [(0.36 * c, 0.36 * s, 1.36), (0.26 * c, 0.26 * s, 0.9), (0.22 * c, 0.22 * s, 0.5), (0.42 * c, 0.42 * s, 0.02)]
        steps = np.linspace(0, 1, 16)
        line = [tuple(np.interp(t, np.linspace(0, 1, 4), [p[i] for p in leg]) for i in range(3)) for t in steps]
        parts.append(skin([[(x + 0.024 * math.cos(b), y + 0.024 * math.sin(b), z) for b in np.linspace(0, math.tau, 8, endpoint=False)] for x, y, z in line], iron))
        parts.append(ball((0.42 * c, 0.42 * s, 0.04), 0.05, iron, 2))
    parts += [torus((0, 0, 0.55), 0.225, 0.014, iron), torus((0, 0, 1.5), 0.44, 0.022, bronze)]
    rng = random.Random(seed)
    for _ in range(26):
        a, r = rng.uniform(0, math.tau), 0.32 * math.sqrt(rng.random())
        hot = rng.random() < 0.45
        parts.append(ball((r * math.cos(a), r * math.sin(a), 1.44 + rng.uniform(0, 0.07)), rng.uniform(0.045, 0.075), paint(0xFF5A1C, 0.9, 0, 3) if hot else paint(0x1E191A, 0.95, kind="rock"), 1, (1, 1, 0.7), smooth=False))
    parts += place(flame(0.95, seed), (0, 0, 1.46))
    place(parts, at)
    lamp((at[0], at[1] - 0.1, 2.15), 0xFF8A3C, 170, 0.22)


def paving():
    """A round floor of cut slabs with bronze let into it, worn by a great many meetings."""
    rng = random.Random(12)
    drum((0, 0, -0.55), 9.2, 1.0, paint(0x54463E, 0.95, kind="ground"), sides=96)
    for ring_, (r0, r1, count, color) in enumerate(((1.25, 2.0, 12, 0xCDB79A), (2.14, 3.0, 18, 0xB9A189), (3.0, 3.9, 24, 0xD2BEA2), (4.04, 5.1, 30, 0xBCA58E), (5.1, 6.3, 36, 0xCBB69B), (6.3, 7.7, 42, 0xB39C86))):
        for i in range(count):
            a0, a1 = (i + ring_ % 2 * 0.5) * math.tau / count, (i + 1 + ring_ % 2 * 0.5) * math.tau / count
            if ring_ > 3 and rng.random() < 0.06:
                continue
            gap = 0.013
            top = rng.uniform(-0.012, 0.012) - (0.02 if ring_ > 3 and rng.random() < 0.2 else 0)
            steps = [a0 + gap / r0 + (a1 - a0 - 2 * gap / r0) * k / 4 for k in range(5)]
            rim = [((r1 - gap) * math.cos(a), (r1 - gap) * math.sin(a)) for a in steps] + [((r0 + gap) * math.cos(a), (r0 + gap) * math.sin(a)) for a in reversed(steps)]
            n = len(rim)
            verts = [(x, y, z + rng.uniform(-0.004, 0.004)) for z in (-0.12, top) for x, y in rim]
            solid(verts, [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], paint(blend(color, 0x7A6458, rng.random() * 0.35), rng.uniform(0.55, 0.8), kind="stone"), 0.014)
    bronze = paint(BRONZE, 0.38, 0.9)
    turn = np.linspace(0, math.tau, 160, endpoint=False)
    for r0, r1 in ((2.02, 2.12), (3.92, 4.02)):
        skin(np.stack([np.stack([r * np.cos(turn), r * np.sin(turn), np.full(160, z)], -1) for r, z in ((r0, -0.05), (r0, 0.012), (r1, 0.012), (r1, -0.05))]), bronze)
    # A carved mark for each seat, let into the ring its guardian stands behind.
    for _, where, _, _ in SEATS:
        a = math.radians(where - 90)
        mark = [box((0, 0, 0), (0.3, 0.3, 0.03), bronze, 0.004, (0, 0, 45)), box((0, 0, 0.004), (0.17, 0.17, 0.035), paint(0x4A3530, 0.7, kind="stone"), 0.004, (0, 0, 45))]
        mark += [box((0.31, 0, 0), (0.2, 0.022, 0.026), bronze, 0.002), box((-0.31, 0, 0), (0.2, 0.022, 0.026), bronze, 0.002)]
        place(mark, (2.3 * math.cos(a), 2.3 * math.sin(a), 0.008), (0, 0, where))
    spots = []
    for _ in range(420):
        a, r = rng.uniform(0, math.tau), rng.choice((5.1, 6.3, 6.3, 7.7, 7.8, 8.0, 8.4)) + rng.uniform(-0.03, 0.05)
        spots.append((r * math.cos(a), r * math.sin(a), -0.03))
    grass(spots, 0.13, 0x86904A, 3, 7)


def seal():
    """The federation's seal: a cast gold medallion in a bronze cradle, on a stepped plinth."""
    marble, bronze, gold = paint(0xD9C6AA, 0.7, kind="stone"), paint(BRONZE, 0.36, 0.9), paint(0xF0A830, 0.42, 0.95)
    for r, z, h in ((1.12, 0.1, 0.2), (0.86, 0.28, 0.17)):
        drum((0, 0, z), r, h, marble, sides=8, bevel=0.025, smooth=False, turn=(0, 0, 22.5))
    turn = np.linspace(0, math.tau, 72, endpoint=False)
    skin(np.stack([np.stack([r * np.cos(turn), r * np.sin(turn), np.full(72, z)], -1) for r, z in ((0.6, 0.36), (0.6, 0.42), (0.52, 0.45), (0.45, 0.52), (0.4, 0.7), (0.38, 0.92), (0.42, 1.0), (0.52, 1.05), (0.58, 1.08), (0.58, 1.16), (0.02, 1.17))]), marble)
    for k in range(8):
        a = (k + 0.5) * math.tau / 8
        box((0.41 * math.cos(a), 0.41 * math.sin(a), 0.75), (0.05, 0.11, 0.36), bronze, 0.012, (0, 0, math.degrees(a)))
    parts = []
    # Lathed about z, then stood up to face the council's open side.
    profile = ((0.01, 0.1), (0.4, 0.1), (0.43, 0.13), (0.47, 0.13), (0.5, 0.09), (0.64, 0.085), (0.67, 0.13), (0.74, 0.145), (0.79, 0.12), (0.81, 0.0), (0.79, -0.12), (0.74, -0.14), (0.01, -0.1))
    parts.append(skin(np.stack([np.stack([r * np.cos(turn), r * np.sin(turn), np.full(72, z)], -1) for r, z in profile]), gold))
    old = paint(0x9A6A34, 0.5, 0.9)
    parts.append(drum((0, 0, 0.1), 0.64, 0.02, old, sides=72))
    for k in range(36):
        a = k * math.tau / 36
        parts.append(box((0.5 * math.cos(a), 0.5 * math.sin(a), 0.11), (0.17 if k % 3 else 0.24, 0.018, 0.02), gold, 0.004, (0, 0, math.degrees(a))))
    for size, low, high, metal in ((0.47, 0.1, 0.15, gold), (0.38, 0.14, 0.155, old), (0.3, 0.15, 0.31, gold)):
        gem = [(0, size * 1.25, low), (size * 0.85, 0, low), (0, -size * 1.25, low), (-size * 0.85, 0, low)]
        top = [(x * 0.94, y * 0.94, high) for x, y, _ in gem] if size > 0.3 else [(0, 0, high)] * 4
        parts.append(solid(gem + top, [(4, 5, 6, 7)] + [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)], metal, 0.004) if size > 0.3 else solid(gem + [(0, 0, high)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], metal, 0.004))
    for k in range(6):
        a = k * math.tau / 6 + 0.52
        parts.append(ball((0.7 * math.cos(a), 0.7 * math.sin(a), 0.14), 0.05, paint(SEATS[k][0], 0.15, kind="varnish"), 3, (1, 1, 0.6)))
        parts.append(torus((0.7 * math.cos(a), 0.7 * math.sin(a), 0.14), 0.055, 0.012, bronze, sides=20))
    place(parts, (0, 0, 2.12), (74, 0, 0))
    for side in (-1, 1):
        rows = []
        for t in np.linspace(0, 1, 40):
            a = -math.pi / 2 + side * t * 1.72
            r = 0.93 + 0.05 * t
            thick = 0.065 * (1 - 0.55 * t)
            c, s = math.cos(a), math.sin(a)
            rows.append([(c * (r + thick * math.cos(b)), 0.06 + thick * 1.5 * math.sin(b), 2.12 + s * (r + thick * math.cos(b))) for b in np.linspace(0, math.tau, 14, endpoint=False)])
        skin(rows, bronze)
        a = -math.pi / 2 + side * 1.72
        ball((0.98 * math.cos(a), 0.06, 2.12 + 0.98 * math.sin(a)), 0.085, bronze, 3)
        box((side * 0.86, 0.02, 2.12), (0.13, 0.1, 0.1), bronze, 0.02)
    lamp((0, -1.3, 1.3), 0xFFC88A, 45, 0.35)


def ivy(at, high, radius, seed):
    """Ivy climbing the camera side of a column."""
    rng = random.Random(seed)
    spots = []
    for strand in range(5):
        a = -math.pi / 2 + rng.uniform(-1.3, 1.3)
        tall = high * rng.uniform(0.4, 1)
        for i in range(150):
            t = i / 150
            b = a + 0.5 * math.sin(t * 5 + strand)
            r = radius + 0.03
            spots.append(((at[0] + r * math.cos(b) + rng.gauss(0, 0.05), at[1] + r * math.sin(b) + rng.gauss(0, 0.04), 0.1 + tall * t + rng.gauss(0, 0.05)), (math.cos(b), math.sin(b), 0.1)))
    leaves(spots, 0.06, 0x54703A, seed, 1.3)


def ruin():
    """What still stands of the hall."""
    marble = paint(MARBLE, 0.85, kind="stone")
    high, radius = 3.0, 0.34
    wheres = (103, 125, 147, 169, 191, 213, 235, 257)
    spots = []
    for i, where in enumerate(wheres):
        a = math.radians(where - 90)
        at = (7.0 * math.cos(a), 7.0 * math.sin(a), 0)
        spots.append(at)
        broken = i in (2, 5)
        place(fluted((2.1, 1.3)[i == 5] if broken else high, radius, broken, 20 + i), at, (0, 0, where))
    for i, j in ((0, 1), (3, 4), (6, 7)):
        (x0, y0, _), (x1, y1, _) = spots[i], spots[j]
        turn = math.degrees(math.atan2(y1 - y0, x1 - x0))
        long = math.hypot(x1 - x0, y1 - y0) + 0.75
        top = high + radius * 0.67
        beam = [box((0, 0, 0.2), (long, 0.82, 0.4), marble, 0.03), box((0, 0, 0.46), (long + 0.06, 0.9, 0.1), marble, 0.02), box((0, 0, 0.66), (long, 0.8, 0.3), marble, 0.03), box((0, 0, 0.88), (long + 0.24, 1.08, 0.14), marble, 0.03)]
        beam += [box((-long / 2 + 0.14 + k * 0.22, -0.43, 0.76), (0.11, 0.1, 0.1), marble, 0.008) for k in range(int(long / 0.22))]
        place(beam, ((x0 + x1) / 2, (y0 + y1) / 2, top), (0, 0, turn))
    rng = random.Random(5)
    fallen = fluted(1.5, radius, True, 77)[-1:]
    place(fallen, (-5.0, 1.5, 0.36), (0, 90, 28))
    for x, y, r in ((-4.1, 2.6, 0.24), (-5.7, 0.3, 0.18), (5.5, 1.5, 0.3), (6.0, 0.6, 0.2), (4.9, 2.4, 0.16), (-6.3, 1.3, 0.3), (3.9, 5.2, 0.32), (-2.0, 5.9, 0.28)):
        stone((x, y, r * 0.5), r, 0xCDBBA2, rng.uniform(0, 50), (1.2, 0.9, 0.7), 4)
    ivy(spots[1], 2.8, radius, 4)
    ivy(spots[6], 2.9, radius, 9)
    ivy(spots[2], 1.9, radius, 6)


def country():
    """The hills the hall was built to look over, with cypresses close behind the columns."""
    # harbour borrows the column from here, so this import has to wait.
    from harbour import clone, hills, shelve

    hills()
    turf = paint(0x6E7040, 1, kind="ground")
    skin([[(x, y, -0.25 - 0.012 * (y - 8) + 0.35 * math.sin(x * 0.21 + y * 0.13) * min(1, max(0, (y - 9) / 8))) for x in np.linspace(-60, 60, 90)] for y in np.linspace(-20, 75, 90)], turf, closed=False)
    rng = random.Random(16)
    tall, wide_ = shelve(cypress_tree(5, 3.4, 4200)), shelve(broadleaf(7, 0x6F8244, 2.0, 1.0, 3000))
    for _ in range(26):
        x, y = rng.uniform(-17, 17), rng.uniform(10.5, 26)
        clone(tall if rng.random() < 0.55 else wide_, (x, y, -0.35), rng.uniform(0, 360), rng.uniform(0.8, 1.25))
    grass([(rng.uniform(-14, 14), rng.uniform(8.4, 15), -0.3) for _ in range(1500)], 0.3, 0x8A8A48, 5, 7)


def build():
    daylight(9, -28, 0.11, haze=2.0, clouds=0.8, cloud_color=0xFFD2B0, seed=4.0)
    sun((71, 0, -148), 0xFFC38A, 6.0, 0.8)
    country()
    paving()
    seal()
    ruin()
    for robe, where, reach, liar in SEATS:
        a = math.radians(where - 90)
        guardian(robe, (reach * math.cos(a), reach * math.sin(a), 0.01), where + 180, 1.02, 0xFF2A20 if liar else 0xFFF1C9, 4 if liar else 4, raised=where in (146, 262))
    brazier((-5.2, -0.6, 0), 3)
    brazier((5.2, -0.6, 0), 8)
    mist(0.0016, 0xFFE2C4, (60, 46, 16), (0, 8, 7), 0.6)
    # The open side of the hall lets the evening in from behind the viewer.
    fill = bpy.data.lights.new("fill", "AREA")
    fill.energy, fill.size, fill.color = 1300, 9, linear(0xC8D2F0)[:3]
    soft = bpy.data.objects.new("fill", fill)
    soft.location, soft.rotation_euler = (-3, -14, 9), (math.radians(58), 0, math.radians(-12))
    soft.visible_glossy = False
    bpy.context.scene.collection.objects.link(soft)
    camera((0, -14.5, 3.7), (0, 0.2, 1.65), 70, 2.2)
