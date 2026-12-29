"""The Chronicle's wide pictures, one for each chapter's motif (apps/client/src/story/chapters.ts)."""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from kit import GOLD, INK, ball, blend, box, camera, coin, daylight, drum, glass, guardian, lamp, linear, paint, place, skin, solid, stone, sun, torus, tube
from nature import boulders, broadleaf, cliff, cloud_deck, cypress_tree, floating_isle, grass, palm_tree, roof_tiles, sea

STONE = 0xE6D6BC
WAX = 0xA8281E
LIAR = 0xFF2A20
ROBES = (0x4F7FCF, 0x3FA88A, 0xE0A040, 0x8070D8, 0xD87038, 0xC8A828, 0x58A8B8)


# ---- parts ----

def open_air(*args, **kwargs):
    """`daylight` for places high above the ground: haze, not dark sea, below the horizon."""
    daylight(*args, **kwargs)
    tree = bpy.context.scene.world.node_tree
    nodes, links = tree.nodes, tree.links
    air = next(n for n in nodes if n.type == "TEX_SKY")
    where, split, floor, whole = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeCombineXYZ")
    floor.operation = "MAXIMUM"
    floor.inputs[1].default_value = 0.012
    links.new(where.outputs["Generated"], split.inputs[0])
    links.new(split.outputs["Z"], floor.inputs[0])
    for i, source in enumerate((split.outputs["X"], split.outputs["Y"], floor.outputs[0])):
        links.new(source, whole.inputs[i])
    links.new(whole.outputs[0], air.inputs["Vector"])


def shine(color, strength, clear):
    """Light you can see through; `clear` is how much of what is behind still shows."""
    material = bpy.data.materials.new("shine")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    glow, air, mix = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeMixShader")
    glow.inputs["Color"].default_value = linear(color)
    glow.inputs["Strength"].default_value = strength
    mix.inputs["Fac"].default_value = clear
    links.new(glow.outputs[0], mix.inputs[1])
    links.new(air.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes["Material Output"].inputs["Surface"])
    return material


def soft_ribbon(rows, color, strength, ends=0.0, broken=0.0, added=False):
    """A strip of light, brightest along its middle and gone at its edges; `rows` holds (left, right) pairs.

    `ends` fades that share of either end, and `broken` breaks the light up like foam or ripples.
    `added` puts the light on top of what is behind instead of covering it.
    """
    across = 13
    grid, weight = [], []
    for i, (left, right) in enumerate(rows):
        t = i / (len(rows) - 1)
        fade = min(1.0, t / ends, (1 - t) / ends) if ends > 0 else 1.0
        for k in range(across):
            u = k / (across - 1)
            grid.append(tuple(Vector(left).lerp(Vector(right), u)))
            weight.append(math.sin(u * math.pi) ** 2 * fade)
    faces = [(r * across + k, r * across + k + 1, (r + 1) * across + k + 1, (r + 1) * across + k) for r in range(len(rows) - 1) for k in range(across - 1)]
    material = shine(color, strength, 0.5)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    mark = nodes.new("ShaderNodeAttribute")
    mark.attribute_name = "glow"
    amount = mark.outputs["Fac"]
    if broken > 0:
        where, grain, cut, times = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeMath")
        grain.inputs["Scale"].default_value = broken
        grain.inputs["Detail"].default_value = 8
        cut.inputs["From Min"].default_value = 0.42
        cut.inputs["From Max"].default_value = 0.6
        times.operation = "MULTIPLY"
        links.new(where.outputs["Object"], grain.inputs["Vector"])
        links.new(grain.outputs[0], cut.inputs["Value"])
        links.new(amount, times.inputs[0])
        links.new(cut.outputs["Result"], times.inputs[1])
        amount = times.outputs[0]
    flip = nodes.new("ShaderNodeMath")
    flip.operation = "SUBTRACT"
    flip.inputs[0].default_value = 1
    links.new(amount, flip.inputs[1])
    blend_node = next(n for n in nodes if n.type == "MIX_SHADER")
    links.new(flip.outputs[0], blend_node.inputs["Fac"])
    if added:
        both, through = nodes.new("ShaderNodeAddShader"), nodes.new("ShaderNodeBsdfTransparent")
        links.new(next(n for n in nodes if n.type == "EMISSION").outputs[0], both.inputs[0])
        links.new(through.outputs[0], both.inputs[1])
        links.new(both.outputs[0], blend_node.inputs[1])
    strip = solid(grid, faces, material)
    layer = strip.data.attributes.new("glow", "FLOAT", "POINT")
    layer.data.foreach_set("value", weight)
    strip.visible_shadow = False
    return strip


def track(points, wide, z=0.03, turns=14):
    """(left, right) pairs either side of a smooth path across the ground."""
    knots = np.array(points, float)
    steps = np.linspace(0, len(knots) - 1, (len(knots) - 1) * turns)
    line = np.stack([np.interp(steps, range(len(knots)), knots[:, i]) for i in range(2)], -1)
    for _ in range(turns * 2):
        line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    ahead = np.gradient(line, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    return [((x - dy * wide / 2, y + dx * wide / 2, z), (x + dy * wide / 2, y - dx * wide / 2, z)) for (x, y), (dx, dy) in zip(line, ahead)]


def turned(profile, material, sides=64, flutes=0, cut=0.0):
    """A shape turned on a lathe from (radius, height) pairs, optionally fluted."""
    turn = np.linspace(0, math.tau, sides, endpoint=False)
    groove = 1 - cut * np.abs(np.sin(turn * flutes / 2)) if flutes else np.ones(sides)
    return skin([np.stack([r * groove * np.cos(turn), r * groove * np.sin(turn), np.full(sides, z)], -1) for r, z in profile], material)


def blocks(cells, material, bevel=0.012):
    """Many boxes as one object, from (middle, size) pairs."""
    verts, faces = [], []
    for (x, y, z), (w, d, h) in cells:
        k = len(verts)
        verts += [(x + sx * w / 2, y + sy * d / 2, z + sz * h / 2) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        faces += [tuple(k + i for i in f) for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    return solid(verts, faces, material, bevel)


def ashlar(at, size, course=0.2, seed=0, keep=lambda x, y, z: True):
    """A wall of cut stone blocks with staggered joints, in three slightly different stones."""
    rng = random.Random(seed)
    (cx, cy, cz), (w, d, h) = at, size
    piles = ([], [], [])
    for r in range(round(h / course)):
        z = cz + (r + 0.5) * course
        x = -w / 2 - (course if r % 2 else 0)
        while x < w / 2:
            long = course * rng.uniform(1.7, 2.6)
            x0, x1 = max(x, -w / 2), min(x + long, w / 2)
            if x1 - x0 > 0.03 and keep(cx + (x0 + x1) / 2, cy, z):
                proud = rng.uniform(-0.008, 0.008)
                rng.choice(piles).append(((cx + (x0 + x1) / 2, cy + proud, z), (x1 - x0 - 0.008, d, course - 0.008)))
            x += long
    return [blocks(pile, paint(tone, 0.88, kind="stone")) for pile, tone in zip(piles, (STONE, 0xDCC6A8, 0xEADFCC)) if pile]


def column(high, radius, seed=0, broken=False):
    """A fluted column on its base; a broken one ends in a jagged stump."""
    rng = np.random.default_rng(seed)
    marble = paint(STONE, 0.8, kind="stone")
    sides, rows = 120, 50
    turn = np.linspace(0, math.tau, sides, endpoint=False)
    groove = 1 - 0.09 * np.abs(np.sin(turn * 9))
    jag = sum(rng.uniform(0.03, 0.09) * np.sin(k * turn + rng.uniform(0, 6)) for k in (1, 2, 3, 5, 9)) if broken else np.zeros(sides)
    foot = radius * 0.62
    grid = []
    for t in np.linspace(0, 1, rows):
        r = radius * (1 - 0.16 * t ** 1.6) * groove
        grid.append(np.stack([r * np.cos(turn), r * np.sin(turn), foot + (high - foot) * t + jag * t ** 6], -1))
    if broken:
        grid.append(np.stack([0.02 * radius * np.cos(turn), 0.02 * radius * np.sin(turn), np.full(sides, high - radius * 0.35)], -1))
    parts = [skin(np.stack(grid), marble)]
    parts += [box((0, 0, radius * 0.17), (radius * 2.7, radius * 2.7, radius * 0.34), marble, 0.012), torus((0, 0, radius * 0.46), radius * 1.06, radius * 0.17, marble)]
    if not broken:
        parts += [turned([(radius * 0.84, high - 0.02), (radius * 0.95, high), (radius * 0.9, high + radius * 0.12), (radius * 1.25, high + radius * 0.4), (radius * 1.25, high + radius * 0.46)], marble, 48), box((0, 0, high + radius * 0.58), (radius * 2.75, radius * 2.75, radius * 0.28), marble, 0.012)]
    return parts


def gilt_dome(radius):
    """A ribbed dome in gold leaf, worn to its red ground in places."""
    leaf = paint(0xE8B04A, 0.34, 0.9)
    parts = [turned([(radius * math.cos(a), radius * 1.12 * math.sin(a)) for a in np.linspace(0, 1.45, 26)], leaf, 96)]
    for i in range(16):
        a = i * math.tau / 16
        parts.append(tube([(radius * 1.005 * math.cos(b) * math.cos(a), radius * 1.005 * math.cos(b) * math.sin(a), radius * 1.125 * math.sin(b)) for b in np.linspace(0, 1.43, 9)], radius * 0.02, leaf))
    return parts


def steps(wide, deep, count, high):
    """A flight running round all four sides, its top at z = count * high."""
    return [part for i in range(count) for part in [box((0, 0, (i + 0.5) * high), (wide - i * 0.3, deep - i * 0.3, high - 0.004), paint((STONE, 0xDCCBB0)[i % 2], 0.85, kind="stone"), 0.018)]]


def mint_door(x, y, z, wide, high, lit=True):
    """A tall bronze door leaf with light behind its fanlight."""
    bronze = paint(0x8A5E34, 0.45, 0.9)
    parts = [box((x, y, z + high / 2), (wide, 0.05, high), bronze, 0.01)]
    parts += [box((x + s * wide * 0.23, y - 0.03, z + high * k), (wide * 0.36, 0.03, high * 0.2), bronze, 0.012) for s in (-1, 1) for k in (0.17, 0.42, 0.67)]
    if lit:
        parts.append(box((x, y - 0.035, z + high * 0.89), (wide * 0.8, 0.02, high * 0.13), paint(0xFFB860, 0.5, 0, 5), 0))
    return parts


def old_mint(broken):
    """The Old Mint: a stepped hall under a gold dome, the coin over its door; or what the fall left of it."""
    marble = paint(STONE, 0.82, kind="stone")
    parts = steps(5.4, 3.9, 5, 0.12)
    parts += ashlar((0, -0.05, 0.6), (3.7, 0.2, 2.2), 0.2, 1, (lambda x, y, z: z < 2.1 + 0.5 * math.sin(x * 2.4) - 0.25 * x) if broken else (lambda x, y, z: True))
    for side in (-1, 1):
        flank = ashlar((0, 0, 0.6), (1.9, 0.2, 2.2), 0.2, 3 + side, (lambda x, y, z: z < 2.5) if broken and side > 0 else (lambda x, y, z: True))
        parts += place(flank, (side * 1.76, 0.85, 0), (0, 0, 90))
    parts += ashlar((0, 1.8, 0.6), (3.7, 0.2, 2.2 if not broken else 1.6), 0.2, 9)
    for x in (-1.1, 0, 1.1):
        parts += mint_door(x, -0.17, 0.62, 0.52 if x else 0.66, 1.5 if x else 1.75, not broken)
    heights = (2.05, 2.05, 1.35, 0.55, 1.75, 0.8)
    for i in range(6):
        parts += place(column(heights[i] if broken else 2.05, 0.17, i, broken and i > 1), (-2.0 + i * 0.8, -1.05, 0.6))
    if broken:
        parts += [box((-1.5, -0.55, 2.92), (1.8, 1.5, 0.2), marble, 0.02, (0, 5, 0)), box((1.35, -0.2, 2.5), (1.4, 0.9, 0.2), marble, 0.02, (8, 31, 6))]
        parts += place(gilt_dome(0.95), (-0.55, 0.75, 2.62), (-10, 19, 0))
        for at, turn, long in (((1.0, -2.2, 0.34), (0, 90, 28), 1.5), ((-0.7, -2.35, 0.3), (0, 88, -35), 0.9), ((2.6, -1.5, 0.5), (0, 80, 70), 1.0)):
            parts += place(column(long, 0.17, 7, True)[:1], at, turn)
        rng = random.Random(5)
        for i in range(34):
            s = rng.uniform(0.05, 0.17)
            parts.append(stone((rng.uniform(-2.4, 2.8), rng.uniform(-2.5, -1.3), 0.5 * (rng.random() < 0.3) + 0.12), s, STONE, i, (1.1, 0.9, 0.8), 3))
        return parts
    parts += [box((0, -0.05 + 0.4, 3.0), (4.7, 3.2, 0.2), marble, 0.02), box((0, 0.35, 3.19), (4.6, 3.1, 0.18), paint(0xDCC6A8, 0.85, kind="stone"), 0.012), box((0, 0.35, 3.33), (4.95, 3.45, 0.1), marble, 0.02)]
    parts.append(blocks([((-2.25 + i * 0.125, -1.24, 3.255), (0.062, 0.09, 0.055)) for i in range(37)], marble, 0.004))
    gable = [(-2.35, 3.38), (2.35, 3.38), (0, 4.1)]
    parts.append(solid([(x, y, z) for y in (-1.22, -1.1) for x, z in gable], [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], paint(0xDCC6A8, 0.85, kind="stone")))
    for side in (-1, 1):
        parts.append(place([box((0, 0, 0), (2.66, 0.3, 0.1), marble, 0.012)], (side * 1.24, -1.22, 3.79), (0, side * 17, 0))[0])
        parts += roof_tiles(((side * 2.5, -1.3, 3.36), (side * 2.5, 2.05, 3.36), (0, 2.05, 4.13), (0, -1.3, 4.13)), 0xB06A4C, side, 0.13)
    parts += place(coin((0, 0, 0), 0.25), (0, -1.25, 3.66), (90, 0, 0))
    parts += [turned([(0.86, 3.6), (0.86, 4.35), (0.98, 4.4), (0.98, 4.5), (0.8, 4.52), (0.8, 5.05), (1.0, 5.1), (1.0, 5.2), (0.9, 5.22)], marble, 96)]
    for i in range(16):
        a = (i + 0.5) * math.tau / 16
        parts.append(drum((0.86 * math.cos(a), 0.86 * math.sin(a), 4.79), 0.05, 0.54, marble, sides=16))
        b = i * math.tau / 16
        parts.append(place([box((0, 0, 0), (0.14, 0.04, 0.34), paint(0xFFB860, 0.4, 0, 3), 0)], (0.8 * math.cos(b), 0.8 * math.sin(b), 4.78), (0, 0, math.degrees(b) + 90))[0])
    parts += place(gilt_dome(0.9), (0, 0, 5.22))
    parts += [turned([(0.16, 6.2), (0.16, 6.5), (0.21, 6.52), (0.14, 6.6), (0.03, 6.72), (0.012, 7.1)], paint(0xE8B04A, 0.3, 0.9), 32)]
    return parts


def ledger_stone(mended=False):
    """The federation's ledger: rows of cut and gilded tallies, cracked from top to bottom or mended with gold."""
    slate = paint(0x4E4A58, 0.75, kind="stone")
    crack = [(0.02, 0), (0.1, 0.28), (-0.07, 0.52), (0.09, 0.85), (-0.03, 1.1), (0.13, 1.42), (-0.05, 1.75), (0.06, 2.05), (0.0, 2.36)]
    parts = []
    for side in (-1, 1):
        rim = [(side * 0.88, 0), (side * 0.88, 1.75)] + [(side * 0.88 * math.cos(a), 1.75 + 0.61 * math.sin(a)) for a in np.linspace(0.12, 1.5, 10)]
        outline = rim + [(x + side * 0.015, z) for x, z in reversed(crack)]
        half = [solid([(x, y, z) for y in (-0.13, 0.13) for x, z in outline], [tuple(range(len(outline))), tuple(range(len(outline), 2 * len(outline)))[::-1]] + [(i, (i + 1) % len(outline), (i + 1) % len(outline) + len(outline), i + len(outline)) for i in range(len(outline))], slate, 0.012)]
        rng = random.Random(side)
        marks = []
        for row in range(9):
            z = 0.28 + row * 0.19
            edge = np.interp(z, [q for _, q in crack], [p for p, _ in crack])
            x = 0.78
            while x > side * edge + 0.09:
                if rng.random() < 0.82:
                    marks.append(((side * x, -0.132, z), (0.018, 0.014, 0.1)))
                x -= 0.052 if rng.random() < 0.8 else 0.1
        half.append(blocks(marks, paint(GOLD, 0.35, 0.9), 0.002))
        parts += half if mended else place(half, (side * 0.045, 0, 0), (0, side * 4, 0))
    if mended:
        parts.append(tube([(x, -0.12, z) for x, z in crack], 0.028, paint(GOLD, 0.3, 0.9), smooth=False))
    return parts


def notes(count, spread, seed, tones=(0x9CB894, 0xE4D2A0, 0xD8A890)):
    """Mint notes tumbling through the air inside `spread`, given as (low corner, high corner)."""
    rng = random.Random(seed)
    low, high = spread
    parts = []
    for i in range(count):
        curl = rng.uniform(-0.05, 0.05)
        sheet = skin([[(x, y, curl * math.cos(x * 9) + 0.02 * math.sin(y * 14)) for x in np.linspace(-0.17, 0.17, 12)] for y in (-0.085, 0, 0.085)], paint(tones[i % 3], 0.9, kind="paper"), closed=False)
        parts += place([sheet], [rng.uniform(a, b) for a, b in zip(low, high)], [rng.uniform(0, 360) for _ in range(3)])
    return parts


def cottage(seed, wide, high, deep, wall, roof, shutter=None, lit=0.4):
    """A plastered house with a clay roof, deep-set windows and a plank door; front on y = 0."""
    rng = random.Random(seed)
    plaster, trim, timber = paint(wall, 0.92, kind="plaster"), paint(0xE8DCC4, 0.85, kind="stone"), paint(0x6A4A34, 0.8, kind="post")
    parts = [box((0, deep / 2, high / 2), (wide, deep, high), plaster, 0.02), box((0, deep / 2, 0.12), (wide + 0.06, deep + 0.06, 0.24), paint(0xB8A48C, 0.9, kind="stone"), 0.02)]
    peak = deep * 0.27
    for side in (-1, 1):
        x = side * wide / 2
        parts.append(solid([(x, 0, high), (x, deep, high), (x, deep / 2, high + peak), (x - side * 0.1, 0, high), (x - side * 0.1, deep, high), (x - side * 0.1, deep / 2, high + peak)], [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], plaster))
    over, x = 0.16, wide / 2 + 0.12
    drop = over * peak / (deep / 2)
    parts += roof_tiles(((-x, -over, high - drop), (x, -over, high - drop), (x, deep / 2, high + peak + 0.03), (-x, deep / 2, high + peak + 0.03)), roof, seed)
    parts += roof_tiles(((x, deep + over, high - drop), (-x, deep + over, high - drop), (-x, deep / 2, high + peak + 0.03), (x, deep / 2, high + peak + 0.03)), roof, seed + 1)
    parts.append(tube([(-x, deep / 2, high + peak + 0.04), (x, deep / 2, high + peak + 0.04)], 0.05, paint(roof, 0.85, kind="tile"), smooth=False))
    columns = max(2, round(wide / 0.85))
    door = rng.randrange(columns)
    for storey in range(max(1, int(high / 1.25))):
        for c in range(columns):
            cx = (c - (columns - 1) / 2) * wide / columns
            z = 0.95 + storey * 1.2
            if storey == 0 and c == door:
                parts += [box((cx, -0.02, 0.62), (0.5, 0.06, 1.2), timber, 0.01), box((cx, -0.04, 1.27), (0.68, 0.12, 0.09), trim, 0.01)]
                parts += [box((cx + s * 0.3, -0.03, 0.62), (0.07, 0.08, 1.24), trim, 0.008) for s in (-1, 1)]
                parts.append(ball((cx + 0.17, -0.07, 0.6), 0.022, paint(0xB08A4A, 0.35, 0.9), 2))
                continue
            pane = paint(0xFFB45A, 0.4, 0, 2.2) if rng.random() < lit else paint(0x26343C, 0.08)
            parts += [box((cx, -0.005, z), (0.4, 0.03, 0.62), pane, 0), box((cx, -0.05, z - 0.36), (0.6, 0.14, 0.05), trim, 0.008), box((cx, -0.03, z + 0.36), (0.54, 0.09, 0.07), trim, 0.008)]
            parts += [box((cx + dx, -0.03, z), (0.022, 0.035, 0.62), trim, 0) for dx in (-0.2, 0, 0.2)] + [box((cx, -0.03, z + dz), (0.42, 0.035, 0.022), trim, 0) for dz in (-0.1, 0.12)]
            if shutter is not None:
                for s in (-1, 1):
                    parts.append(blocks([((cx + s * 0.33, -0.035, z - 0.29 + k * 0.053), (0.2, 0.03, 0.044)) for k in range(12)], paint(shutter, 0.75, kind="wood"), 0.004))
    return parts


def boat_hull(long, wide, high, color, trim):
    """An open clinker boat along x, bow to +x, waterline at z = 0."""
    stations, planks = 40, 9
    parts = []
    outer = []
    for k in range(planks * 2 + 1):
        v = k / (planks * 2)
        a = v * math.pi - math.pi / 2
        row = []
        for i in range(stations + 1):
            t = i / stations
            beam = wide / 2 * (1 - abs(2 * t - 0.85) ** 3.2 * (0.55 if t < 0.42 else 0.98))
            sheer = high * (0.75 + 0.75 * (t - 0.42) ** 2 * 2)
            y = math.sin(a) * max(beam, 0.02)
            z = -0.2 * high + (sheer + 0.2 * high) * (1 - math.cos(a)) ** 1.0
            row.append(((t - 0.5) * long * (1 + 0.06 * (1 - math.cos(a))), y, z))
        outer.append(row)
    shell = skin(outer, paint(color, 0.6, kind="wood"), closed=False)
    thick = shell.modifiers.new("thick", "SOLIDIFY")
    thick.thickness = 0.045
    parts.append(shell)
    for row in (outer[0], outer[-1]):
        parts.append(tube([p for p in row[::4]] + [row[-1]], 0.035, paint(trim, 0.6, kind="wood")))
    for k in (2, 4, planks * 2 - 4, planks * 2 - 2):
        parts.append(tube([(x, y * 1.01, z) for x, y, z in outer[k][::4]], 0.012, paint(blend(color, INK, 0.35), 0.7, kind="wood")))
    for x in (-0.25, 0.02, 0.24):
        parts.append(box((x * long, 0, high * 0.62), (0.2, wide * 0.86, 0.035), paint(0x9A7450, 0.75, kind="wood"), 0.006))
    return parts


def lantern(glow=0xFFC070, power=14):
    """A storm lantern hanging from its ring, middle at the origin."""
    iron = paint(0x2E2A2A, 0.5, 0.9)
    parts = [drum((0, 0, -0.13), 0.08, 0.03, iron, sides=24), drum((0, 0, 0.12), 0.085, 0.05, iron, top=0.03, sides=24), torus((0, 0, 0.18), 0.03, 0.006, iron, (90, 0, 0), 16), ball((0, 0, -0.03), 0.034, paint(glow, 0.5, 0, power), 3, (1, 1, 1.7))]
    parts += [drum((0.072 * math.cos(a), 0.072 * math.sin(a), 0), 0.005, 0.24, iron, sides=8) for a in (0.4, 1.97, 3.54, 5.1)]
    parts.append(drum((0, 0, 0), 0.06, 0.2, glass(0xFFF0D8), sides=24))
    return parts


def chain(a, b, material, link=0.075):
    """A chain between two points."""
    a, b = Vector(a), Vector(b)
    count = max(2, int((b - a).length / (link * 1.45)))
    frame = (b - a).to_track_quat("Z", "Y").to_euler()
    turn = [math.degrees(v) for v in frame]
    parts = []
    for i in range(count + 1):
        loop = [(link * 0.42 * math.cos(k * math.tau / 14), 0, link * math.sin(k * math.tau / 14)) for k in range(14)]
        ring = tube(loop, link * 0.17, material, closed=True)
        place([ring], turn=(0, 0, 90 * (i % 2)))
        parts += place([ring], tuple(a.lerp(b, i / count)), turn)
    return parts


def shard(size, color, seed, masonry=False):
    """A fresh-broken lump: a cut block with its corners knocked off, or rock split along flat faces."""
    rng = random.Random(seed)
    if masonry:
        w, d, h = size * rng.uniform(0.9, 1.5), size * rng.uniform(0.6, 0.9), size * rng.uniform(0.5, 0.8)
        points = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    if rng.random() < 0.4:
                        points += [(sx * (w - w * rng.uniform(0.3, 1.1)), sy * d, sz * h), (sx * w, sy * (d - d * rng.uniform(0.3, 1.1)), sz * h), (sx * w, sy * d, sz * (h - h * rng.uniform(0.3, 1.1)))]
                    else:
                        points.append((sx * w, sy * d, sz * h))
    else:
        points = [tuple(Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized() * size * rng.uniform(0.75, 1.3)) for _ in range(11)]
    work = bmesh.new()
    for point in points:
        work.verts.new(point)
    hull = bmesh.ops.convex_hull(work, input=work.verts)
    bmesh.ops.delete(work, geom=[g for g in hull["geom_interior"] if isinstance(g, bmesh.types.BMVert)], context="VERTS")
    work.verts.index_update()
    verts, faces = [tuple(v.co) for v in work.verts], [tuple(v.index for v in f.verts) for f in work.faces]
    work.free()
    return solid(verts, faces, paint(color, 0.95, kind="stone" if masonry else "rock"), size * 0.04)


def dust(at, size, density, turn=(0, 0, 0), color=0xD8C0A4, seed=0):
    """A drifting smear of dust, thickest in its middle."""
    cloud = bpy.data.materials.new("dust")
    cloud.use_nodes = True
    nodes, links = cloud.node_tree.nodes, cloud.node_tree.links
    nodes.remove(nodes["Principled BSDF"])
    body, where, far, grain = nodes.new("ShaderNodeVolumePrincipled"), nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeVectorMath"), nodes.new("ShaderNodeTexNoise")
    body.inputs["Color"].default_value = linear(color)
    body.inputs["Anisotropy"].default_value = 0.3
    far.operation = "LENGTH"
    grain.noise_dimensions = "4D"
    grain.inputs["W"].default_value = seed
    grain.inputs["Scale"].default_value = 2.6
    grain.inputs["Detail"].default_value = 6
    links.new(where.outputs["Object"], far.inputs[0])
    links.new(where.outputs["Object"], grain.inputs["Vector"])
    last = None
    for kind, a, b in (("MULTIPLY", grain.outputs[0], 2.1), ("SUBTRACT", None, far.outputs["Value"]), ("SUBTRACT", None, 0.3), ("MULTIPLY", None, density)):
        node = nodes.new("ShaderNodeMath")
        node.operation, node.use_clamp = kind, kind == "SUBTRACT"
        for i, value in enumerate((last if a is None else a, b)):
            if isinstance(value, (int, float)):
                node.inputs[i].default_value = value
            else:
                links.new(value, node.inputs[i])
        last = node.outputs[0]
    links.new(last, body.inputs["Density"])
    links.new(body.outputs[0], nodes["Material Output"].inputs["Volume"])
    return place([ball((0, 0, 0), 1.0, cloud, 3)], at, turn, size)


def windmill():
    """A whitewashed tower mill with patched canvas sails."""
    white, wood = paint(0xEFE8DA, 0.92, kind="plaster"), paint(0x6A4A34, 0.8, kind="post")
    parts = [turned([(0.62, 0), (0.6, 0.12), (0.55, 0.15), (0.42, 1.65), (0.47, 1.68), (0.47, 1.74)], white, 72), turned([(0.52, 1.72), (0.36, 2.0), (0.02, 2.4)], paint(0x4E4A50, 0.85, kind="wood"), 40)]
    parts += [box((0.05, -0.56, 0.38), (0.28, 0.08, 0.6), paint(0x2F6A7A, 0.7, kind="post"), 0.01), box((-0.1, -0.47, 1.2), (0.16, 0.08, 0.2), paint(0xFFB45A, 0.4, 0, 2), 0)]
    hub = Vector((0, -0.66, 1.78))
    parts.append(drum(tuple(hub + Vector((0, 0.15, 0))), 0.05, 0.42, wood, sides=20, turn=(90, 0, 0)))
    for i in range(4):
        sail = [box((0, 0, 0.6), (0.035, 0.035, 1.2), wood, 0.004)] + [box((0.13, 0, 0.3 + k * 0.17), (0.26, 0.02, 0.018), wood, 0) for k in range(6)]
        if i != 2:
            sail.append(skin([[(x, 0.02 + 0.035 * math.sin(x * 11) * math.sin(z * 3), z) for x in np.linspace(0.01, 0.26, 8)] for z in np.linspace(0.3, 1.14, 12)], paint((0xE6D8BC, 0xD8C4A0)[i % 2], 0.9, kind="cloth"), closed=False))
        parts += place(sail, tuple(hub), (0, 24 + i * 90, 0))
    return parts


def chapel():
    """A little chapel in bare stone, slate-roofed, with a bell over its gable."""
    parts = ashlar((0, 0, 0), (1.1, 0.1, 1.1), 0.12, 4, lambda x, y, z: not (abs(x) < 0.17 and z < 0.62))
    for side in (-1, 1):
        parts += place(ashlar((0, 0, 0), (1.7, 0.1, 1.1), 0.12, 6 + side), (side * 0.5, 0.85, 0), (0, 0, 90))
    rough = paint(0xCDB89A, 0.9, kind="stone")
    parts.append(solid([(x, y, z) for y in (-0.05, 0.05) for x, z in ((-0.56, 1.08), (0.56, 1.08), (0.17, 1.72), (-0.17, 1.72))], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], rough))
    for side in (-1, 1):
        parts += roof_tiles(((side * 0.68, 0.03, 0.98), (side * 0.68, 1.8, 0.98), (0, 1.8, 1.72), (0, 0.03, 1.72)), 0x5A6470, 3 + side, 0.085)
        parts.append(box((side * 0.14, 0, 1.92), (0.08, 0.12, 0.42), rough, 0.008))
    parts += [box((0, 0, 2.16), (0.44, 0.17, 0.07), rough, 0.01), box((0, 0, 0.31), (0.32, 0.05, 0.62), paint(0x7A3A2A, 0.75, kind="post"), 0.006)]
    parts += place([turned([(0.085, 0), (0.07, 0.03), (0.052, 0.11), (0.03, 0.15), (0.002, 0.16)], paint(0xB08A4A, 0.35, 0.9), 32)], (0, 0, 1.86))
    parts += place([torus((0, 0, 0), 0.11, 0.022, rough, (90, 0, 0), 24), drum((0, 0.01, 0), 0.1, 0.02, paint(0x4A7AA8, 0.2, 0, 0.8), sides=24, turn=(90, 0, 0))], (0, -0.06, 1.35))
    return parts


# ---- scenes ----

def fall():
    """The Old Mint tips and goes down into the clouds, shedding stone, coin and notes."""
    open_air(8, 118, 0.085, haze=2.2, clouds=0.75, cloud_color=0xFFD9C0, seed=3)
    sun((74, 0, -58), 0xFFBC80, 6.0, 1.2)
    cloud_deck(-3.9, 4, density=1.5)
    sinking = floating_isle(8, 3.7, 4.2) + place(old_mint(True), (-0.4, 0.7, -0.03), (0, 0, -8), 0.95)
    sinking += place(ledger_stone(), (2.45, -1.55, -0.05), (-6, 0, 14), 0.88)
    place(sinking, (-1.7, 0, -0.75), (6, 16, 0))
    rng = random.Random(6)
    for i in range(44):
        size = rng.choice((0.04, 0.05, 0.07, 0.09, 0.13, 0.18, 0.27))
        cut = i % 5 < 3
        part = shard(size * (0.6 if cut else 1), (STONE, 0xDCC6A8, 0xCDB896)[i % 3] if cut else 0x7E6054, i, cut)
        t = (i + rng.random()) / 44
        place([part], (1.9 + 3.6 * t, rng.uniform(-2.0, 1.4), -1.2 + 4.6 * t + rng.gauss(0, 0.75)), [rng.uniform(0, 360) for _ in range(3)])
    # Dust hangs along the line the island fell through.
    for i, (at, size, thick) in enumerate((((1.5, 0.2, -0.3), (1.5, 0.9, 0.9), 0.9), ((2.9, 0.4, 0.9), (1.8, 1.0, 1.0), 0.55), ((4.2, 0.8, 2.6), (1.9, 1.1, 1.0), 0.32), ((-1.8, 0.9, 1.7), (1.5, 0.9, 0.9), 0.4))):
        dust(at, size, thick * 3.5, (0, -42, 0), seed=i * 3)
    place(column(0.9, 0.16, 3, True)[:1], (3.6, -0.6, 1.5), (30, 60, 10))
    for _ in range(13):
        coin((rng.uniform(2.2, 5.6), rng.uniform(-2.6, 0), rng.uniform(-1.0, 3.0)), 0.13, [rng.uniform(0, 180) for _ in range(3)])
    notes(20, ((0.5, -2.8, 0.2), (6.4, 0.8, 3.6)), 4)
    home = floating_isle(2, 1.7, 2.1, tufts=700) + place(cottage(2, 1.7, 1.45, 1.1, 0xD89A78, 0xB8583E, 0x4A6A70), (-0.3, -0.3, 0), (0, 0, 12), 0.78) + place(broadleaf(3, high=1.5, wide=0.8, count=3000), (0.95, 0.0, 0))
    place(home, (10.5, 16, 1.5), scale=1.5)
    mill = floating_isle(5, 1.35, 2.6, 0x9A9A50, tufts=600) + place(windmill(), (0.1, 0, 0), (0, 0, -14)) + [grass([(rng.uniform(-1, 1), rng.uniform(-1, -0.4), 0) for _ in range(70)], 0.17, 0xB8A458, 5)]
    place(mill, (-14.6, 24, 2.1), scale=1.5)
    shrine = floating_isle(9, 2.0, 1.6, 0x6E8444, tufts=700) + place(chapel(), (-0.5, -0.5, 0), (0, 0, 24)) + place(cypress_tree(4, 2.1, 2600), (0.95, 0.2, 0)) + place(cypress_tree(8, 1.5, 2200), (1.3, -0.25, 0))
    place(shrine, (3.0, 52, 6.4), scale=1.75)
    camera((1.0, -19.5, 2.6), (0.9, 0, 0.55), 55)


def candle(high, seed=0):
    """A lit candle in a brass dish, wax run down one side."""
    tallow = paint(0xF0E2C4, 0.45, kind="wax")
    rng = np.random.default_rng(seed)
    turn = np.linspace(0, math.tau, 80, endpoint=False)
    runs = sum(np.exp(-(((turn - rng.uniform(0, 6)) / 0.16) ** 2)) for _ in range(5))
    rows = []
    for t in np.linspace(0, 1, 40):
        r = 0.27 + 0.05 * runs * (0.35 + 0.65 * math.sin(min(1, t * 1.5 + 0.1) * 2.4)) + 0.06 * (1 - t) ** 8
        rows.append(np.stack([r * np.cos(turn), r * np.sin(turn), np.full(80, 0.12 + high * t) + 0.03 * np.sin(turn * 2 + seed) * t], -1))
    rows += [np.stack([f * np.cos(turn), f * np.sin(turn), np.full(80, 0.12 + high - 0.05 * k)], -1) for k, f in ((0.6, 0.2), (1.2, 0.08), (1.2, 0.001))]
    brass = paint(0xC89848, 0.36, 0.9)
    parts = [skin(np.stack(rows), tallow), turned([(0.01, 0.02), (0.6, 0.02), (0.78, 0.09), (0.8, 0.12), (0.76, 0.11), (0.58, 0.05), (0.34, 0.05), (0.34, 0.2), (0.31, 0.2)], brass, 96), torus((0.86, 0, 0.12), 0.13, 0.03, brass, (90, 0, 0), 24)]
    parts += [tube([(0, 0, high + 0.05), (0.01, 0, high + 0.17), (0.035, 0, high + 0.22)], 0.014, paint(0x1A1412, 0.9))]
    flame = turned([(0.004, 0), (0.05, 0.05), (0.066, 0.13), (0.05, 0.25), (0.022, 0.37), (0.002, 0.47)], paint(0xFFA23C, 0.5, 0, 16), 24)
    core = turned([(0.002, 0.03), (0.024, 0.08), (0.028, 0.15), (0.002, 0.28)], paint(0xFFE2A0, 0.5, 0, 30), 16)
    parts += place([flame, core], (0.03, 0, high + 0.14))
    return parts


def wax_seal(forged):
    """The mint's mark pressed in poured wax; the forgery is a thin shell that broke, with nothing under it."""
    rng = np.random.default_rng(12)
    knots = np.linspace(0, math.tau, 160, endpoint=False)
    edge = 1 + sum(rng.uniform(0.015, 0.045) * np.sin(k * knots + rng.uniform(0, 6)) for k in (2, 3, 4, 6, 9))
    wax = paint(blend(WAX, INK, 0.2) if forged else WAX, 0.4, kind="wax")
    reach = np.concatenate([np.linspace(0.002, 0.66, 44), np.linspace(0.67, 0.8, 14), np.linspace(0.82, 1.0, 14)])
    ring_z = lambda r: np.interp(r, (0, 0.565, 0.575, 0.61, 0.62, 0.69, 0.7, 0.8, 0.85, 0.93, 0.98, 1.0), (0.09, 0.095, 0.125, 0.125, 0.095, 0.1, 0.15, 0.17, 0.185, 0.17, 0.11, 0.0))

    def surface(r, angle):
        x, y = r * np.cos(angle), r * np.sin(angle)
        gem = np.abs(x) + np.abs(y)
        z = ring_z(r) + 0.05 * np.clip((0.33 - gem) / 0.03, 0, 1) - 0.035 * np.clip((0.17 - gem) / 0.03, 0, 1)
        dots = ((angle % (math.tau / 24)) - math.tau / 48) * 0.47
        z = z + 0.028 * np.exp(-((dots / 0.018) ** 2) - ((r - 0.47) / 0.018) ** 2)
        spread = 1 + (np.interp(angle % math.tau, knots, edge, period=math.tau) - 1) * np.clip((r - 0.6) / 0.3, 0, 1)
        return np.stack([x * spread, y * spread, z], -1)

    if not forged:
        turn = np.linspace(0, math.tau, 300, endpoint=False)
        return [skin(np.stack([surface(np.full(300, r), turn) for r in reach]), wax)]
    cracks = [(0.5, 3), (2.45, 5), (4.5, 8)]

    def crack(which, r):
        start, seed = cracks[which % 3]
        jag = np.random.default_rng(seed).uniform(-0.16, 0.16, 12)
        return start + math.tau * (which // 3) + np.interp(r, np.linspace(0, 1, 12), jag) * min(1, 0.25 / max(r, 0.05))

    parts = []
    for i, (push, tilt) in enumerate(((0.13, 7), (0.07, 3), (0.17, 9))):
        rows = [surface(np.full(130, r), np.linspace(crack(i, r), crack(i + 1, r), 130)) for r in reach]
        piece = skin(np.stack(rows), wax, closed=False)
        shell = piece.modifiers.new("shell", "SOLIDIFY")
        shell.thickness, shell.offset = 0.045, -1
        middle = (crack(i, 0.5) + crack(i + 1, 0.5)) / 2
        parts += place([piece], (push * math.cos(middle), push * math.sin(middle), 0.05), (-tilt * math.sin(middle), tilt * math.cos(middle), (-5, 3, 6)[i]))
    chips = random.Random(3)
    for i in range(16):
        parts += place([shard(chips.uniform(0.015, 0.045), blend(WAX, INK, 0.2), i)], (chips.uniform(-1.1, 1.2), chips.uniform(-1.2, 0.9), 0.03), [chips.uniform(0, 360) for _ in range(3)])
    return parts


def letter(hollow, seed):
    """A folded letter closed with wax, thick enough to hold what it carries."""
    sheet = paint(0xEEDFC0, 0.92, kind="paper")
    under = paint(0xDCC8A2, 0.92, kind="paper")
    parts = [box((0, 0, 0.035), (3.6, 2.3, 0.07), sheet, 0.014)]
    flap = [((-1.8, 1.15), (1.8, 1.15), (0, -0.16), 0.105), ((-1.8, -1.15), (1.8, -1.15), (0, 0.3), 0.085)]
    for a, b, c, z in flap:
        rows = []
        for t in np.linspace(0, 1, 14):
            left, right = np.array(a) * (1 - t) + np.array(c) * t, np.array(b) * (1 - t) + np.array(c) * t
            rows.append([(*(left * (1 - u) + right * u), 0.072 + (z - 0.072) * t ** 0.4 + 0.012 * math.sin(t * 5 + u * 3)) for u in np.linspace(0, 1, 14)])
        fold = skin(rows, sheet if z > 0.1 else under, closed=False)
        fold.modifiers.new("thick", "SOLIDIFY").thickness = 0.014
        parts.append(fold)
    parts += place(wax_seal(hollow), (0, -0.1, 0.1), (0, 0, seed * 40), 0.74)
    return parts


def seal():
    """The mint's desk by candlelight: a true seal, and a forged one with nothing inside it."""
    daylight(2, 180, 0.012, clouds=1, cloud_color=0x101830)
    for i in range(22):
        tone = (0x6A4230, 0x5C3828, 0x744A34)[i * 5 % 3]
        box((0.3 * (i % 3), -7.5 + i * 1.15, -0.1), (30, 1.135, 0.2), paint(tone, 0.42, kind="wood"), 0.018)
    place(letter(False, 1), (-2.05, -0.1, 0), (0, 0, 11))
    place(letter(True, 2), (2.2, -0.35, 0), (0, 0, -12))
    brass = paint(0xC89848, 0.32, 0.9)
    stamp = [turned([(0.01, 0), (0.5, 0), (0.52, 0.05), (0.52, 0.2), (0.44, 0.27), (0.2, 0.33), (0.17, 0.48), (0.22, 0.56), (0.22, 0.62), (0.15, 0.64)], brass, 80), turned([(0.15, 0.64), (0.2, 0.72), (0.31, 0.98), (0.27, 1.25), (0.2, 1.42), (0.3, 1.62), (0.34, 1.8), (0.26, 1.96), (0.01, 2.02)], paint(0x5A2A1E, 0.3, kind="varnish"), 80)]
    place(stamp, (0.2, 1.95, 0), scale=0.95)
    for x, y, high, s in ((-4.55, 1.7, 1.5, 1), (4.7, 2.3, 1.0, 4)):
        place(candle(high, s), (x, y, 0))
        lamp((x, y - 0.05, high + 0.85), 0xFFB06A, 620, 0.12)
    lamp((-1.5, -5.5, 5.5), 0xFFD4A8, 620, 1.2)
    # The clerk's glass lies by the forgery it found out.
    glassy = [torus((0, 0, 0), 0.55, 0.05, brass, sides=48), turned([(0.002, -0.035), (0.3, -0.026), (0.52, -0.004), (0.52, 0.004), (0.3, 0.026), (0.002, 0.035)], glass(0xFDFEFD, 0.0), 64), tube([(0.58, 0, 0), (0.75, 0, 0)], 0.045, brass, smooth=False), place([turned([(0.05, 0), (0.08, 0.15), (0.06, 0.5), (0.09, 0.95), (0.03, 1.05)], paint(0x3A2018, 0.3, kind="varnish"), 40)], (0.72, 0, 0), (0, 90, 0))[0]]
    # Glass casts a full shadow in Cycles without caustics, which would blacken what is under the lens.
    glassy[1].visible_shadow = False
    place(glassy, (0.1, -1.55, 0.09), (0, 0, -68))
    place([ball((0, 0, 0), 0.3, brass, 4, (1, 0.72, 0.4)), tube([(0.25, 0, 0.05), (0.8, 0, 0.12), (1.5, 0, 0.1)], 0.035, brass)], (-1.2, 2.3, 0.13), (0, 0, 35))
    ball((-1.2, 2.3, 0.2), 0.24, paint(WAX, 0.12, kind="wax"), 4, (1, 0.72, 0.25))
    for n, (x, y) in enumerate(((2.6, 2.35), (3.15, 2.75), (-2.7, 2.75))):
        for k in range(5 - n * 2 if n < 2 else 4):
            coin((x + 0.03 * math.sin(k * 3), y + 0.03 * math.cos(k * 5), 0.06 + 0.105 * k), 0.3, (0, 0, k * 31))
    bundle = [box((0, 0, 0.12 + k * 0.085), (1.7 - 0.02 * k, 1.1, 0.075), paint((0xE4D2AC, 0xEEDFC0)[k % 2], 0.92, kind="paper"), 0.01, (0, 0, k * 3 - 4)) for k in range(4)]
    bundle += [box((0, 0, 0.255), (0.06, 1.16, 0.38), paint(0x8A2A24, 0.7, kind="cloth"), 0.008)]
    place(bundle, (0.6, 4.2, 0), (0, 0, 14))
    camera((0.1, -8.6, 6.0), (0.1, 0.35, 0.3), 51, 0.35)


def hall(reach, back):
    """A marble colonnade open to the evening, its floor polished by feet."""
    floor = []
    rng = random.Random(2)
    tones = (0xD8CCBC, 0xC4B4A4, 0xE2D8C8)
    piles = {tone: [] for tone in tones}
    for ix in range(-9, 10):
        for iy in range(-8, 10):
            piles[rng.choice(tones)].append(((ix * 1.5, iy * 1.5, -0.1), (1.488, 1.488, 0.2)))
    for tone, cells in piles.items():
        floor.append(blocks(cells, paint(tone, 0.24, kind="stone"), 0.01))
    marble = paint(STONE, 0.8, kind="stone")
    for i in range(7):
        x = (i - 3) * reach / 3
        place(column(5.6, 0.42, i), (x, back, 0))
    box((0, back, 6.25), (reach * 2.4, 1.2, 0.5), marble, 0.03)
    box((0, back, 6.7), (reach * 2.4, 1.5, 0.3), marble, 0.03)


def hands():
    """One great withdrawal on its stand, and each guardian's line of light meeting its seal."""
    open_air(5, 20, 0.07, haze=2.5, clouds=0.8, cloud_color=0xE8B8B0, seed=8)
    sun((70, 0, 128), 0xFFB880, 2.2, 2)
    hall(9.6, 7.6)
    for x, seed in ((-7.5, 3), (-2.3, 6), (4.8, 8), (9.5, 11)):
        place(cypress_tree(seed, 4.2, 4200), (x, 13, -0.4))
    for x in (-8.5, -3.2, 4.4, 10.5):
        lamp((x, 10.2, 1.4), 0xFFD8B0, 170, 0.8)
    timber, iron = paint(0x5A3A28, 0.55, kind="post"), paint(0xC89848, 0.36, 0.9)
    stand = [box((s * 1.42, 0, 1.95), (0.16, 0.16, 3.7), timber, 0.02) for s in (-1, 1)]
    stand += [box((s * 1.42, 0, 0.08), (0.24, 1.3, 0.16), timber, 0.03) for s in (-1, 1)] + [ball((s * 1.42, 0, 3.88), 0.12, iron, 4) for s in (-1, 1)]
    stand += [drum((0, 0, z), 0.09, 3.0, paint(0x7A5238, 0.5, kind="wood"), sides=32, turn=(0, 90, 0)) for z in (3.62, 0.62)]
    rows = [[(x, -0.17 + 0.035 * math.sin(z * 2.2 + x * 1.1) + 0.02 * math.cos(x * 4), z) for x in np.linspace(-1.22, 1.22, 40)] for z in np.linspace(0.62, 3.66, 50)]
    stand.append(skin(rows, paint(0xEEDDB8, 0.92, kind="paper"), closed=False))
    ink = random.Random(4)
    script = []
    for line in range(8):
        x = -1.0
        while x < (1.0 if line % 4 != 3 else 0.2):
            long = ink.uniform(0.05, 0.19)
            script.append(((x + long / 2, -0.222, 3.35 - line * 0.13), (long, 0.006, 0.024)))
            x += long + 0.045
    stand.append(blocks(script, paint(0x3A2A24, 0.9), 0))
    marks = [(-0.78, 1.85), (0.78, 1.85), (-0.78, 1.1), (0.78, 1.1), (0.0, 1.95), (0.0, 1.15)]
    for (x, z), robe in zip(marks, ROBES):
        stand += [torus((x, -0.24, z), 0.2, 0.02, paint(robe, 0.4, 0, 5), (90, 0, 0)), drum((x, -0.24, z), 0.09, 0.02, paint(blend(robe, 0xFFFFFF, 0.25), 0.4, 0, 5), sides=4, turn=(90, 0, 0))]
    place(stand, (0, 1.7, 0))
    spots = [(-5.0, 0.6), (5.0, 0.6), (-2.75, -0.7), (2.75, -0.7), (-4.9, 4.3), (4.9, 4.3)]
    for (x, y), (mx, mz), robe in zip(spots, marks, ROBES):
        away = math.degrees(math.atan2(1.7 - y, -x))
        # Stood a little open to the viewer, so each hood still shows its eyes.
        turn = away + 90 + (-46 if x < 0 else 46)
        guardian(robe, (x, y, 0), turn, 1.15, raised=True)
        hand = Vector((0.43 * 1.15, -0.5 * 1.15, 1.78 * 1.15))
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        start = Vector((x + hand.x * c - hand.y * s, y + hand.x * s + hand.y * c, hand.z))
        end = Vector((mx, 1.44, mz))
        top = (start + end) / 2 + Vector((0, -0.3, 0.75))
        bend = [tuple(top)]
        if y > 1.7:
            # From behind the stand, the line swings round in front of its post.
            side = math.copysign(1, x)
            bend = [(side * 3.4, 1.6, 3.1), (side * 2.2, 0.2, 3.2), (side * 1.0, 0.5, 2.7)]
        tube([tuple(start), *bend, tuple(end)], 0.014, paint(robe, 0.4, 0, 9))
        ball(tuple(start), 0.045, paint(blend(robe, 0xFFFFFF, 0.3), 0.4, 0, 12), 3)
    lamp((0, -1.2, 3.2), 0xFFD8A0, 110, 0.6)
    lamp((-5, -6, 4.5), 0xFFD8C0, 620, 1.2)
    camera((0, -16.0, 2.5), (0, 0.6, 1.95), 66, 0.7)


def scales():
    """A brass balance on a terrace over the clouds: the honest many outweigh the one liar."""
    open_air(9, 128, 0.09, haze=2, clouds=0.7, cloud_color=0xFFDCC0, seed=12)
    sun((72, 0, -50), 0xFFC08A, 5.4, 1.2)
    cloud_deck(-3.4, 9, near=6)
    rng = random.Random(2)
    piles = ([], [], [])
    for ix in range(-9, 10):
        for iy in range(-7, 5):
            piles[rng.randrange(3)].append(((ix * 1.2 + 0.6 * (iy % 2), iy * 1.2, -0.12 + rng.uniform(-0.008, 0.008)), (1.185, 1.185, 0.24)))
    for pile, tone in zip(piles, (0xCDBBA2, 0xBEA98E, 0xD8C8B0)):
        blocks(pile, paint(tone, 0.78, kind="stone"), 0.02)
    marble = paint(STONE, 0.85, kind="stone")
    for i in range(31):
        place([turned([(0.09, 0.12), (0.09, 0.16), (0.055, 0.2), (0.115, 0.4), (0.05, 0.68), (0.085, 0.76), (0.085, 0.8)], marble, 28)], (-9 + i * 0.6, 5.1, 0))
    box((0, 5.1, 0.06), (20, 0.36, 0.14), marble, 0.02)
    box((0, 5.1, 0.86), (20, 0.4, 0.14), marble, 0.025)
    brass = paint(0xC9983F, 0.3, 0.9)
    place([turned([(0.01, 0.42), (0.2, 0.42), (0.26, 0.5), (0.2, 0.6), (0.13, 0.7), (0.12, 1.1), (0.19, 1.2), (0.12, 1.3), (0.1, 2.6), (0.17, 2.7), (0.1, 2.82), (0.085, 4.4), (0.15, 4.5), (0.15, 4.62), (0.07, 4.7), (0.12, 5.05), (0.19, 5.25), (0.12, 5.42), (0.02, 5.62)], brass, 72)], (0, 1, 0))
    place([turned([(1.35, 0), (1.35, 0.12), (1.22, 0.18), (1.0, 0.2), (0.95, 0.3), (0.6, 0.34), (0.5, 0.42), (0.01, 0.44)], paint(0x4A2E22, 0.4, kind="varnish"), 96)], (0, 1, 0))
    tilt = math.radians(9)
    arm = 3.55
    ends = [Vector((s * arm * math.cos(tilt), 1, 4.82 - s * arm * math.sin(tilt))) for s in (-1, 1)]
    for lift in (0.16, -0.14):
        tube([tuple(ends[0]), (-1.8, 1, 4.82 + 1.8 * math.sin(tilt) + lift * 1.3), (0, 1, 4.82 + lift * 1.7), (1.8, 1, 4.82 - 1.8 * math.sin(tilt) + lift * 1.3), tuple(ends[1])], 0.05, brass)
    for k in range(1, 9):
        t = -1 + k * 2 / 9
        place([box((0, 0, 0), (0.03, 0.03, 0.42 * (1 - abs(t) ** 2.2)), brass, 0.004)], (t * arm * math.cos(tilt), 1, 4.82 - t * arm * math.sin(tilt)), (0, 28 if k % 2 else -28, 0))
    # The pointer hangs from the pivot and reads the tilt on its arc.
    tube([(0, 0.82, 4.8), (0.24, 0.82, 3.3)], 0.018, brass, smooth=False)
    tube([(0.75 * math.sin(a) * 2, 0.86, 4.8 - 1.55 * math.cos(a)) for a in np.linspace(-0.35, 0.35, 12)], 0.02, brass)
    for end, liar in zip(ends, (True, False)):
        x, y, z = end
        pan = z - 2.95
        torus((x, y, z - 0.06), 0.09, 0.022, brass, (90, 0, 0), 24)
        for a in (90, 210, 330):
            a = math.radians(a)
            chain((x, y, z - 0.14), (x + 1.5 * math.cos(a), y + 1.5 * math.sin(a), pan + 0.12), brass)
        place([turned([(0.01, -0.36), (0.25, -0.35), (0.9, -0.24), (1.35, -0.04), (1.55, 0.1), (1.6, 0.13), (1.56, 0.15), (1.33, 0.02), (0.8, -0.08), (0.01, -0.1)], brass, 110)], (x, y, pan))
        crew = [(0xA83A44, 0.0, -0.1, 12)] if liar else [(ROBES[0], -0.78, -0.05, 14), (ROBES[1], 0.0, -0.62, -4), (ROBES[2], 0.78, -0.05, -20), (ROBES[3], 0.02, 0.62, 0)]
        for robe, dx, dy, turn in crew:
            guardian(robe, (x + dx, y + dy, pan - 0.09 + 0.02 * abs(dx)), turn, 0.86, LIAR if liar else 0xFFF1C9, 4 if liar else 5)
    camera((-0.6, -18, 2.9), (0, 1, 2.62), 60, 1.2)


def beacon(lit):
    """A relay tower of wet stone with its lamp room, and the iron arm the bridge hangs from."""
    iron = paint(0x34343C, 0.45, 0.9)
    parts = [turned([(1.05, 0), (1.05, 0.14), (0.95, 0.16), (0.95, 0.3), (0.86, 0.32)], paint(0x8A8488, 0.5, kind="stone"), 72)]
    for r in range(17):
        z, radius = 0.32 + r * 0.18, 0.78 - 0.018 * r
        cells = 15
        course = []
        for i in range(cells):
            a = (i + 0.5 * (r % 2)) * math.tau / cells
            wide = math.tau * radius / cells - 0.008
            course += place([box((0, 0, 0), (0.16, wide, 0.172), paint((0x8E888C, 0x7A757E, 0x9C948E)[(i * 7 + r * 3) % 3], 0.42, kind="stone"), 0.014)], (radius * math.cos(a), radius * math.sin(a), z + 0.09), (0, 0, math.degrees(a)))
        parts += course
    top = 0.32 + 17 * 0.18
    parts += [turned([(0.45, top), (0.72, top + 0.04), (0.74, top + 0.12), (0.4, top + 0.14)], paint(0x8A8488, 0.5, kind="stone"), 64)]
    parts += [drum((0.62 * math.cos(a), 0.62 * math.sin(a), top + 0.27), 0.012, 0.3, iron, sides=8) for a in np.linspace(0, math.tau, 18, endpoint=False)]
    parts += [torus((0, 0, top + 0.42), 0.62, 0.014, iron), torus((0, 0, top + 0.28), 0.62, 0.009, iron)]
    parts += [drum((0.38 * math.cos(a), 0.38 * math.sin(a), top + 0.55), 0.016, 0.8, iron, sides=8) for a in np.linspace(0, math.tau, 10, endpoint=False)]
    parts += [turned([(0.5, top + 0.95), (0.5, top + 1.0), (0.36, top + 1.16), (0.12, top + 1.3), (0.07, top + 1.42), (0.012, top + 1.75)], iron, 48)]
    parts += [ball((0, 0, top + 0.55), 0.2, paint(0x8FE0FF if lit else 0xFF3A3A, 0.4, 0, 16 if lit else 3), 4, (1, 1, 1.2)), drum((0, 0, top + 0.55), 0.36, 0.76, glass(0xE8F4F8), sides=40)]
    parts += [box((0, -0.86, 0.85), (0.44, 0.1, 0.95), paint(0x3A2A24, 0.5, kind="post"), 0.02), box((0, -0.68, 2.2), (0.16, 0.12, 0.34), paint(0xFFB050, 0.4, 0, 5), 0.01)]
    return parts


def old_beacon():
    """The older relay: a square, battered keep of dark rough stone, its iron cage scorched and its roof half gone."""
    iron = paint(0x4A342C, 0.65, 0.9)
    rng = random.Random(3)
    parts = [box((0, 0, 0.14), (2.0, 2.0, 0.28), paint(0x57545A, 0.55, kind="stone"), 0.04)]
    rows = 11
    for r in range(rows):
        half, z = 0.82 - 0.027 * r, 0.28 + r * 0.26
        for face in range(4):
            x = -half
            while x < half - 0.02:
                long = min(rng.uniform(0.24, 0.52), half - x)
                if half - x - long < 0.12:
                    long = half - x
                if not (face == 0 and abs(x + long / 2) < 0.24 and r < 4) and not (r == rows - 1 and face == 0 and x > 0):
                    parts += place([box((x + long / 2, -half + 0.08 - rng.uniform(0, 0.04), z + 0.13), (long - 0.012, 0.22, 0.248), paint(rng.choice((0x5E5A60, 0x6C6462, 0x4C4A52, 0x746A60)), 0.5, kind="rock"), 0.03)], turn=(0, 0, face * 90))
                x += long
    top = 0.28 + rows * 0.26
    parts.append(box((0, 0, 1.6), (1.02, 1.02, 2.6), paint(0x3A383E, 0.8), 0))
    parts += [box((0, -0.8, 0.8), (0.46, 0.1, 1.04), paint(0x4A2E20, 0.55, kind="post"), 0.01), box((0, -0.86, 1.36), (0.7, 0.2, 0.16), paint(0x6C6462, 0.5, kind="rock"), 0.03)]
    parts += [box((0, -0.87, z), (0.46, 0.02, 0.05), iron, 0.004) for z in (0.55, 1.05)]
    parts += [box((x, -0.66, 2.25), (0.09, 0.14, 0.42), paint(0xFFA040, 0.4, 0, 4), 0) for x in (-0.22, 0.22)]
    parts.append(box((0, 0, top + 0.05), (1.5, 1.5, 0.1), paint(0x57545A, 0.5, kind="stone"), 0.02))
    for sx, sy, lean in ((-1, -1, 0), (1, -1, 5), (1, 1, 0), (-1, 1, -3)):
        parts.append(box((sx * 0.46, sy * 0.46, top + 0.55), (0.06, 0.06, 0.95), iron, 0.006, (lean, lean, 0)))
    parts += [box((0, sy * 0.46, top + z), (0.95, 0.04, 0.04), iron, 0.004) for sy in (-1, 1) for z in (0.36, 0.98)]
    parts += [turned([(0.02, top + 0.12), (0.2, top + 0.14), (0.32, top + 0.32), (0.34, top + 0.38), (0.28, top + 0.34), (0.02, top + 0.26)], iron, 40)]
    parts += [ball((0.1 * math.cos(k * 2.1), 0.1 * math.sin(k * 2.1), top + 0.42 + 0.05 * k), 0.14 - 0.02 * k, paint(0xFF4A2A, 0.5, 0, 6), 3, (1, 1, 1.2)) for k in range(4)]
    slate = paint(0x3E4450, 0.45, kind="tile")
    peak = top + 1.62
    eaves = [(-0.72, -0.72), (0.72, -0.72), (0.72, 0.72), (-0.72, 0.72)]
    for i in (0, 2, 3):
        (x0, y0), (x1, y1) = eaves[i], eaves[(i + 1) % 4]
        if i == 0:
            x1 = 0.1
        plate = solid([(x0, y0, top + 1.0), (x1, y1, top + 1.0), (0, 0, peak)], [(0, 1, 2)], slate)
        plate.modifiers.new("thick", "SOLIDIFY").thickness = 0.05
        parts.append(plate)
    parts += [tube([(sx * 0.72, sy * 0.72, top + 1.0), (0, 0, peak)], 0.025, iron, smooth=False) for sx in (-1, 1) for sy in (-1, 1)]
    ladder = [tube([(x, 0, 0), (x, 0, 2.7)], 0.02, iron, smooth=False) for x in (-0.13, 0.13)] + [tube([(-0.13, 0, 0.2 + k * 0.21), (0.13, 0, 0.2 + k * 0.21)], 0.012, iron, smooth=False) for k in range(12)]
    parts += place(ladder, (0.5, -0.98, 0.3), (-6, 0, 0))
    return parts


def lit_pane(color, power, cracked=False):
    """Clear glass lit from within: brightest where the light gathers at its rim, and along its cracks."""
    material = bpy.data.materials.new("lit pane")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear(blend(color, 0xFFFFFF, 0.35) if power > 0.5 else blend(color, INK, 0.72))
    shader.inputs["Roughness"].default_value = 0.06
    shader.inputs["Transmission Weight"].default_value = 0.92
    shader.inputs["Emission Color"].default_value = linear(color)

    def sum_of(kind, a, b, clamp=False):
        node = nodes.new("ShaderNodeMath")
        node.operation, node.use_clamp = kind, clamp
        for slot, value in zip(node.inputs, (a, b)):
            if isinstance(value, (int, float)):
                slot.default_value = value
            else:
                links.new(value, slot)
        return node.outputs[0]

    where, split, cloudy = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeTexNoise")
    links.new(where.outputs["Generated"], split.inputs[0])
    links.new(where.outputs["Object"], cloudy.inputs["Vector"])
    cloudy.inputs["Scale"].default_value = 7
    # How near each rim is, measured from the pane's middle.
    across = [sum_of("MULTIPLY", sum_of("ABSOLUTE", sum_of("SUBTRACT", split.outputs[axis], 0.5), 0), 2) for axis in "XY"]
    rim = sum_of("MAXIMUM", sum_of("POWER", across[0], 7), sum_of("POWER", across[1], 22))
    light = sum_of("ADD", sum_of("MULTIPLY", rim, 1.5), sum_of("MULTIPLY", cloudy.outputs[0], 0.2))
    if cracked:
        shatter = nodes.new("ShaderNodeTexVoronoi")
        shatter.feature = "DISTANCE_TO_EDGE"
        shatter.inputs["Scale"].default_value = 6
        links.new(where.outputs["Object"], shatter.inputs["Vector"])
        light = sum_of("ADD", light, sum_of("SUBTRACT", 1, sum_of("MULTIPLY", shatter.outputs["Distance"], 28), True))
    links.new(sum_of("MULTIPLY", light, power), shader.inputs["Emission Strength"])
    return material


def light_bridge(path, color, seed, gone=()):
    """Half of a snapped bridge of light along `path` of (x, z): steady by its tower, dying towards the break."""
    rng = random.Random(seed)
    wire = paint(0x6A7078, 0.35, 0.9)
    knots = np.array(path, float)
    lengths = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(knots, axis=0), axis=1))])
    along = np.linspace(0, lengths[-1], 121)
    line = np.stack([np.interp(along, lengths, knots[:, i]) for i in range(2)], -1)
    for _ in range(60):
        line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    ahead = np.gradient(line, axis=0)

    def frame(k):
        """Where step k sits and how it turns; the loose end twists as it hangs."""
        t = k / 120
        out = math.copysign(1, knots[-1][0] - knots[0][0])
        lean = -math.degrees(math.atan2(ahead[k][1] * out, ahead[k][0] * out))
        return (line[k][0], 0, line[k][1]), (17 + 42 * max(0, t - 0.45) ** 1.2 / 0.49, lean, 0)

    for side in (-0.53, 0.53):
        cable = []
        for k in range(0, 121, 5):
            at, (roll, lean, _) = frame(k)
            y, z = side * math.cos(math.radians(roll)), side * math.sin(math.radians(roll))
            cable.append((at[0] + z * math.sin(math.radians(lean)), y, at[2] + z * math.cos(math.radians(lean))))
        x, y, z = cable[-1]
        cable += [(x + 0.04, y, z - 0.18), (x - 0.03 + side * 0.1, y, z - 0.4)]
        tube(cable, 0.013, wire)
    count = int(lengths[-1] / 0.265)
    for i in range(count):
        if i in gone:
            continue
        t = (i + 0.5) / count
        fade = max(0.0, 1 - max(0.0, t - 0.4) / 0.5)
        power = 3.4 if t < 0.4 else 3.4 * fade * rng.choice((0.9, 0.3, 0.6, 0.12)) + 0.06
        at, turn = frame(round(t * 120))
        slip = 0 if t < 0.55 else rng.uniform(-9, 9)
        place([box((0, 0, 0), (0.24, 1.0, 0.028), lit_pane(color, power, t > 0.4), 0.007, (0, 0, slip))], at, turn)


def lightning(start, end, thick, power, seed, forks):
    """A bolt that wanders to `end`, with thinner, dimmer branches leaving it downwards."""
    rng = random.Random(seed)
    a, b = Vector(start), Vector(end)
    long, n = (b - a).length, 34
    drift, points = Vector(), []
    for i in range(n + 1):
        drift = drift * 0.82 + Vector((rng.uniform(-1, 1), 0, rng.uniform(-0.25, 0.25))) * long * 0.014
        points.append(a.lerp(b, i / n) + drift * min(1, i / 2))
    for i in range(n):
        wide = thick * rng.uniform(0.65, 1.35) * (1 - 0.65 * i / n)
        tube([tuple(points[i]), tuple(points[i + 1])], wide, paint(0xD8E0FF, 0.5, 0, power), smooth=False)
    side = rng.choice((-1, 1))
    for k in range(forks):
        root = points[5 + int(k * (n - 12) / max(forks, 1)) + rng.randrange(3)]
        side = -side
        lean = math.radians(rng.uniform(22, 38)) * side
        reach = long * rng.uniform(0.16, 0.3)
        lightning(tuple(root), tuple(root + Vector((math.sin(lean), 0, -math.cos(lean))) * reach), thick * 0.45, power * 0.4, seed * 7 + k, 1 if forks > 2 and k % 2 == 0 else 0)


def storm():
    """Two relays in the rain, the bridge of light between them broken in the middle."""
    open_air(28, 170, 0.011, haze=3, clouds=1.5, cloud_color=0x6A7690, seed=21)
    sun((40, 0, -24), 0xA8B8E0, 2.0, 5)
    cloud_deck(-3.7, 14, color=0xB8C0D0, density=1.3)
    for x, seed, lit in ((-5.0, 3, True), (5.0, 12, False)):
        parts = floating_isle(seed, 2.4, 3.0, 0x5E6E44) + place(beacon(True) if lit else old_beacon(), (-0.45 if x < 0 else 0.5, 0.35, -0.03), (0, 0, 0 if lit else -13), 1.02 if lit else 0.95)
        rng = random.Random(seed)
        parts += boulders([(rng.uniform(-1.9, 1.9), rng.uniform(-1.6, -0.9), 0.02, rng.uniform(0.07, 0.18)) for _ in range(9)], 0x6A6468, seed)
        place(parts, (x, 0, 0))
        lamp((x + (-0.45 if x < 0 else 0.45), -0.9, 4.0), 0x8FDCFF if lit else 0xFF4A40, 260 if lit else 120, 0.3)
    guardian(ROBES[2], (-3.45, -0.75, 0), 58, 0.74, raised=True)
    guardian(ROBES[0], (3.45, -0.75, 0), -58, 0.74, raised=True)
    lamp((-3.0, -2.6, 2.4), 0xC8E0FF, 110, 0.4)
    lamp((3.0, -2.6, 2.4), 0xFFC0B0, 100, 0.4)
    cold, warm = 0x46B4FF, 0xFF8A3C
    light_bridge([(-2.95, 0.3), (-2.2, 0.17), (-1.5, 0.0), (-0.9, -0.32), (-0.5, -0.68), (-0.33, -1.15)], cold, 4, (9,))
    light_bridge([(2.95, 0.34), (2.35, 0.2), (1.8, -0.1), (1.45, -0.72), (1.32, -1.2)], warm, 9, (6,))
    for x in (-2.95, 2.95):
        for y in (-0.53, 0.53):
            place([turned([(0.075, 0), (0.075, 0.05), (0.04, 0.08), (0.035, 0.5), (0.06, 0.53), (0.05, 0.6), (0.01, 0.64)], paint(0x3A3A42, 0.45, 0.9), 24)], (x, y, -0.06), scale=1.25)
    rng = random.Random(9)
    for i, (x, y, z) in enumerate(((0.12, -0.3, -0.15), (0.85, 0.2, -0.3), (0.42, -0.1, -0.62), (0.7, -0.4, -0.8), (0.02, 0.3, -0.95), (0.55, -0.2, -1.2))):
        pane = lit_pane(warm if i in (1, 3) else cold, (0.5, 0.45, 0.4, 0.35, 0.2, 0.2)[i], True)
        place([box((0, 0, 0), (0.24, rng.uniform(0.25, 0.5), 0.028), pane, 0.007)], (x, y, z), (rng.uniform(35, 75), rng.uniform(-40, 40), rng.uniform(-50, 50)))
    lightning((1.8, 26, 16), (-0.6, 26, -7.0), 0.06, 40, 5, 5)
    for z, watts in ((9.5, 5000), (4, 4000), (-1.5, 3200)):
        lamp((0.3, 24, z), 0xB8C8FF, watts, 2.0)
    lamp((0.2, 1.5, 3.4), 0xC0CCFF, 150, 1.5)
    rain = shine(0xC8D8F0, 0.55, 0.72)
    drops, faces = [], []
    for _ in range(1500):
        y = rng.uniform(-13, 6)
        reach = (y + 20) * 0.45
        x, z, long = rng.uniform(-reach, reach), rng.uniform(-3, 6.5), rng.uniform(0.22, 0.5)
        k, w = len(drops), 0.0045
        drops += [(x, y, z), (x + w, y, z), (x + w - long * 0.2, y, z - long), (x - long * 0.2, y, z - long)]
        faces.append((k, k + 1, k + 2, k + 3))
    solid(drops, faces, rain).visible_shadow = False
    camera((0, -18.5, 2.0), (0, 0, 1.55), 57)


def coral(kind, seed):
    """Coral standing out of the shallows: branches, a fan or a brain."""
    rng = random.Random(seed)
    tone = paint((0xD87A6A, 0xB87AC8, 0xE0A060, 0x6AB8A0)[seed % 4], 0.6, 0.0, kind="rock")
    if kind == 0:
        parts = []

        def branch(at, way, long, thick, depth):
            end = at + way * long
            parts.append(tube([tuple(at), tuple(at.lerp(end, 0.5) + Vector((rng.uniform(-0.03, 0.03), 0, 0))), tuple(end)], thick, tone))
            if depth:
                for _ in range(3):
                    branch(end, (way + Vector((rng.uniform(-0.8, 0.8), rng.uniform(-0.8, 0.8), 0.2))).normalized(), long * 0.7, thick * 0.75, depth - 1)
            else:
                parts.append(ball(tuple(end), thick * 1.3, tone, 2))

        for _ in range(3):
            branch(Vector((0, 0, -0.1)), Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), 1)).normalized(), 0.3, 0.04, 2)
        return parts
    return [stone((0, 0, 0), 0.34, (0x8A7A5A, 0x7A6A88)[seed % 2], seed, (1.2, 1, 0.6), 4)]


def strata(parts, seed):
    """Cuts a cliff into beds of harder and softer rock, each standing out or worn back."""
    rng = random.Random(seed)
    wall = parts[0].data
    beds, z = [], -1.5
    while z < 10:
        z += rng.uniform(0.16, 0.62)
        beds.append((z, rng.uniform(-0.055, 0.055)))
    levels, push = [b[0] for b in beds], [b[1] for b in beds]
    top = max(v.co.z for v in wall.vertices)
    for v in wall.vertices:
        if v.co.z > top - 0.35:
            continue
        # The beds dip a little, as real ones do.
        i = int(np.searchsorted(levels, v.co.z + 0.09 * v.co.x + 0.05 * math.sin(v.co.y * 2)))
        out = 1 + push[min(i, len(push) - 1)]
        v.co.x *= out
        v.co.y *= out
    wall.update()
    return parts


def plankton(path, wide, color, seed, count=2600):
    """Specks of living light just under the water, thinning out to either side of a channel."""
    rng = random.Random(seed)
    line = track(path, 1.0, 0.03)
    verts, faces = [], []
    for _ in range(count):
        (x0, y0, z), (x1, y1, _) = line[int(rng.random() ** 0.8 * (len(line) - 1))]
        off = 0.5 + rng.gauss(0, 0.32) * wide
        x, y, size = x0 + (x1 - x0) * off, y0 + (y1 - y0) * off + rng.uniform(-0.2, 0.2), rng.uniform(0.006, 0.02)
        k = len(verts)
        verts += [(x - size, y, z), (x, y - size * 1.6, z), (x + size, y, z), (x, y + size * 1.6, z)]
        faces.append((k, k + 1, k + 2, k + 3))
    solid(verts, faces, shine(blend(color, 0xFFFFFF, 0.2), 2.2, 0.2)).visible_shadow = False


def reef():
    """Night under the cliffs: channels of light run through the reef to the dock, carrying small payments."""
    daylight(32, 40, 0.006, haze=0.5, clouds=0.5, cloud_color=0x5A6A90, seed=5, fill=2.5)
    sun((58, 0, 24), 0xB0C4F4, 2.3, 1.5)
    sea(0x06222C, 0.3)
    strata(cliff((-10.6, 8, 0), 3.7, 7.0, 4, 0x7A6C68), 4)
    strata(cliff((-7.2, 15, 0), 3.2, 4.6, 7, 0x6A6870), 7)
    strata(cliff((11.0, 8.5, 0), 3.6, 8.2, 9, 0x80706A), 9)
    strata(cliff((7.6, 17, 0), 3.0, 4.8, 12, 0x66626C), 12)
    lanes = (
        (0x58D8FF, [(-1.2, 34), (-1.8, 24), (-0.9, 16), (-2.4, 9), (-1.2, 4), (-2.6, 0.5), (-1.9, -4), (-3.4, -9)]),
        (0xFFC860, [(0.2, 34), (0.9, 24), (-0.3, 16), (1.0, 9), (-0.2, 4), (0.8, 0.5), (0.0, -4), (0.7, -9)]),
        (0xFF7AB0, [(1.6, 34), (2.4, 24), (2.0, 16), (3.4, 9), (2.7, 4), (4.3, 0.5), (4.4, -4), (6.0, -9)]),
    )
    for i, (color, path) in enumerate(lanes):
        soft_ribbon(track(path, 2.1, 0.02), color, 0.32, 0.12, 1.1, added=True)
        soft_ribbon(track(path, 1.1, 0.025), color, 0.55, 0.12, 2.6, added=True)
        plankton(path, 1.0, color, i)
        line = track(path, 0.01, 0.0)
        for k in range(12 + i * 4, len(line) - 14, 11):
            (x, y, _), _ = line[k]
            raft = [turned([(0.01, 0.0), (0.15, 0.01), (0.17, 0.07), (0.15, 0.06), (0.01, 0.03)], paint(0x8A6040, 0.7, kind="wood"), 24), turned([(0.09, 0.05), (0.12, 0.12), (0.11, 0.25), (0.08, 0.3)], paint(blend(color, 0xFFE8C0, 0.55), 0.6, 0, 7), 20)]
            place(raft, (x, y, 0.03), scale=1.15)
    rng = random.Random(14)
    for i in range(20):
        side = rng.choice((-1, 1))
        place(coral(i % 3 // 1 if i % 3 == 0 else (0 if i % 2 else 1), i), (side * rng.uniform(5.0, 8.5), rng.uniform(-3.0, 5.5), 0.02), (0, 0, rng.uniform(0, 360)), rng.uniform(0.8, 1.35))
    boulders([(rng.choice((-1, 1)) * rng.uniform(5.5, 9), rng.uniform(1, 6), 0, rng.uniform(0.25, 0.7)) for _ in range(12)], 0x5E565A, 3)
    plank = random.Random(2)
    for i in range(20):
        box((-7.6 + i * 0.215, -1.7 + plank.uniform(-0.03, 0.03), 0.62), (0.2, 1.75, 0.055), paint((0x8A6A50, 0x7A5C46, 0x967458)[plank.randrange(3)], 0.75, kind="post"), 0.008, (0, 0, plank.uniform(-0.8, 0.8)))
    post = paint(0x5E483A, 0.85, kind="post")
    for x in (-7.3, -5.4, -3.55):
        for y in (-2.5, -0.9):
            drum((x, y, 0.3), 0.085, 1.7, post, sides=20)
            torus((x, y, 0.86), 0.092, 0.02, paint(0xC8B088, 0.9, kind="cloth"))
    for y in (-2.2, -1.2):
        box((-5.5, y, 0.54), (4.3, 0.1, 0.1), post, 0.01)
    drum((-3.55, -2.5, 1.6), 0.04, 1.5, post, sides=16)
    tube([(-3.55, -2.5, 2.3), (-3.35, -2.55, 2.38), (-3.2, -2.6, 2.3)], 0.018, paint(0x2E2A2A, 0.5, 0.9))
    place(lantern(), (-3.2, -2.6, 2.02), scale=1.4)
    lamp((-3.2, -2.95, 2.0), 0xFFB058, 150, 0.12)
    guardian(ROBES[1], (-4.5, -1.6, 0.65), 52, 0.92, raised=True)
    torus((-5.9, -2.0, 0.68), 0.2, 0.03, paint(0xC8B088, 0.9, kind="cloth"))
    torus((-5.9, -2.0, 0.73), 0.17, 0.03, paint(0xC8B088, 0.9, kind="cloth"))
    place([box((0, 0, 0.2), (0.5, 0.4, 0.4), paint(0x8A6440, 0.8, kind="wood"), 0.015)], (-6.7, -1.2, 0.65), (0, 0, 14))
    skiff = boat_hull(3.4, 1.15, 0.5, 0x7A3A30, 0xD8C8A8) + guardian(ROBES[2], (-0.35, 0, 0.12), 60, 0.78)
    skiff += [drum((1.2, 0, 0.95), 0.022, 1.0, post, sides=12)] + place(lantern(), (1.2, 0, 1.6), scale=1.2)
    skiff += [tube([(-1.0, -0.3, 0.5), (0.6, -1.3, 0.05)], 0.025, paint(0x9A7450, 0.7, kind="wood"), smooth=False)]
    place(skiff, (3.3, -1.7, 0.02), (0, 0, 160), 1.05)
    lamp((2.0, -2.0, 1.75), 0xFFB058, 80, 0.12)
    moon = ball((7.5, 140, 11.8), 1.7, paint(0xE8ECFF, 0.9, 0, 1.6), 4)
    moon.visible_shadow = moon.visible_glossy = False
    camera((0, -15.5, 4.2), (0, 1.5, 1.45), 50, 1.8)


def stall(stripe, goods, seed):
    """A market stall: plank counter, sagging striped canvas, and what it sells laid out."""
    rng = random.Random(seed)
    timber, board = paint(0x7A5A42, 0.85, kind="post"), paint(0xA8805A, 0.8, kind="wood")
    parts = [box((0, -0.36, 0.1 + k * 0.155), (1.9, 0.035, 0.148), paint((0x9A7450, 0x8A6646, 0xA8805A)[(k + seed) % 3], 0.85, kind="wood"), 0.006) for k in range(5)]
    parts += [box((0, -0.05 + k * 0.17, 0.89), (2.1, 0.163, 0.05), board, 0.008) for k in range(-2, 3)]
    parts += [box((x, y, 1.15), (0.07, 0.07, 2.3 + (0.35 if y > 0 else 0)), timber, 0.01) for x in (-0.97, 0.97) for y in (-0.42, 0.42)]
    n = 60
    canvas = {True: [], False: []}
    for i in range(n):
        canvas[i // 6 % 2 == 0].append(i)
    for odd, cells in canvas.items():
        verts, faces = [], []
        for i in cells:
            strip = []
            for u in (i / n, (i + 1) / n):
                x = -1.18 + 2.36 * u
                sway = 0.05 * math.sin(u * math.pi * 4 + seed) + 0.03 * math.cos(u * 23)
                for t in np.linspace(0, 1, 9):
                    strip.append((x, 0.62 - 1.42 * t, 2.62 - 0.5 * t - 0.1 * math.sin(t * math.pi) + sway * t * (1 - t) * 1.6))
                strip.append((x, -0.83, 1.93 + 0.05 * abs(math.sin(u * n / 6 * math.pi))))
            k = len(verts)
            verts += strip
            faces += [(k + j, k + j + 1, k + 11 + j, k + 10 + j) for j in range(9)]
        cloth = solid(verts, faces, paint(stripe if odd else 0xF0E6D0, 0.9, kind="cloth"), smooth=True)
        parts.append(cloth)
    if goods == "pupusas":
        iron = paint(0x2C2A2A, 0.45, 0.9)
        parts += [box((-0.35, -0.1, 0.95), (1.05, 0.62, 0.05), iron, 0.01)]
        for i in range(8):
            x, y = -0.72 + (i % 4) * 0.25, -0.24 + (i // 4) * 0.27
            parts.append(place([ball((0, 0, 0), 0.115, paint(0xDCA850, 0.85, kind="ground"), 4, (1, 1, 0.24))], (x, y, 0.995))[0])
            parts += [ball((x + rng.uniform(-0.05, 0.05), y + rng.uniform(-0.05, 0.05), 1.013), rng.uniform(0.018, 0.034), paint(0x5A3418, 0.95), 2, (1, 1, 0.35)) for _ in range(4)]
        for k in range(5):
            parts.append(ball((0.5, -0.12, 0.945 + k * 0.05), 0.125, paint(0xE0B060, 0.85, kind="ground"), 4, (1, 1, 0.24)))
        parts += [turned([(0.01, 0), (0.1, 0), (0.17, 0.12), (0.18, 0.15), (0.15, 0.14), (0.01, 0.12)], paint(0x8A4A34, 0.6, kind="tile"), 40)]
        place(parts[-1:], (0.83, -0.12, 0.92))
        parts += [ball((0.83 + rng.uniform(-0.09, 0.09), -0.12 + rng.uniform(-0.09, 0.09), 1.07), 0.035, paint((0xD8D8A0, 0xC87A8A, 0xD87A3A)[i % 3], 0.7), 2) for i in range(16)]
    elif goods == "coffee":
        copper = paint(0xB06A44, 0.32, 0.9)
        parts += place([turned([(0.01, 0), (0.16, 0), (0.17, 0.05), (0.12, 0.28), (0.09, 0.36), (0.12, 0.42), (0.02, 0.48)], copper, 48), tube([(0.12, 0, 0.12), (0.24, 0, 0.3), (0.28, 0, 0.33)], 0.022, copper), tube([(-0.12, 0, 0.36), (-0.25, 0, 0.3), (-0.23, 0, 0.12), (-0.15, 0, 0.08)], 0.016, copper)], (-0.7, -0.05, 0.915), scale=1.05)
        for i in range(6):
            x, y = -0.28 + (i % 3) * 0.2, -0.24 + (i // 3) * 0.2
            parts += place([turned([(0.01, 0), (0.045, 0), (0.06, 0.05), (0.066, 0.12), (0.058, 0.12), (0.05, 0.1), (0.01, 0.1)], paint(0xE8E0D0, 0.3, kind="varnish"), 32), drum((0, 0, 0.1), 0.054, 0.006, paint(0x2E1810, 0.15), sides=24), torus((0.075, 0, 0.065), 0.03, 0.008, paint(0xE8E0D0, 0.3, kind="varnish"), (90, 0, 0), 16)], (x, y, 0.915), (0, 0, rng.uniform(-50, 50)))
        parts += place([turned([(0.01, 0), (0.24, 0.01), (0.27, 0.15), (0.24, 0.3), (0.28, 0.36), (0.22, 0.34), (0.01, 0.3)], paint(0xB89A70, 0.95, kind="cloth"), 48)], (0.62, -0.05, 0.915))
        parts += [ball((0.62 + 0.2 * math.sqrt(rng.random()) * math.cos(a), -0.05 + 0.2 * math.sqrt(rng.random()) * math.sin(a), 1.23), 0.021, paint(0x3A2014, 0.4), 2, (1.3, 0.9, 0.7)) for a in (rng.uniform(0, 6.3) for _ in range(130))]
    else:
        wicker = paint(0xA87E4C, 0.85, kind="wood")
        for x, kinds in ((-0.68, 0), (0.0, 1), (0.68, 2)):
            parts += [torus((x, -0.08, 0.93 + k * 0.035), 0.25 + k * 0.012, 0.02, wicker, sides=30) for k in range(4)]
            for i in range(20):
                a, r = i * 2.4, 0.21 * math.sqrt((i % 14) / 14)
                spot_ = (x + r * math.cos(a), -0.08 + r * math.sin(a), 1.0 + (0.1 if i >= 14 else 0) + 0.03 * (1 - r * 4))
                if kinds == 0:
                    parts.append(place([ball((0, 0, 0), 0.075, paint(0xE8963A, 0.4, kind="leather"), 3)], spot_)[0])
                elif kinds == 1:
                    parts.append(place([ball((0, 0, 0), 0.068, paint((0xD8683A, 0xC84A3A, 0x9AA844)[i % 3], 0.35, kind="varnish"), 3, (1.35, 0.9, 0.85))], spot_, (0, 0, i * 77))[0])
                else:
                    parts.append(place([ball((0, 0, 0), 0.06, paint(0x9ABA4A, 0.4, kind="leather"), 3, (1.15, 1, 1))], spot_)[0])
        for k in range(9):
            a = k * 0.16 - 0.6
            parts.append(tube([(0.55 + a * 0.12, -0.3, 2.0), (0.55 + a * 0.24, -0.34, 1.9), (0.55 + a * 0.26, -0.37, 1.78)], 0.024, paint(0xE0BE40, 0.5, kind="leather")))
    return parts


def beach(shore):
    """Sand from behind the camera down to the wet edge, dimpled by wind and feet."""
    rng = np.random.default_rng(4)
    xs, ys = np.linspace(-24, 24, 260), np.linspace(-17, 8.5, 190)
    X, Y = np.meshgrid(xs, ys)
    edge = np.vectorize(shore)(X)
    Z = 0.22 - 0.42 / (1 + np.exp(-(Y - edge) * 1.6))
    Z += 0.018 * np.sin(X * 1.3 + 2 * np.sin(Y * 0.7)) + 0.012 * np.sin(Y * 3.1 + 1.5 * np.sin(X * 0.9))
    for _ in range(420):
        px, py, turn = rng.uniform(-9, 9), rng.uniform(-9, 1.5), rng.uniform(0, 3.1)
        dx, dy = X - px, Y - py
        u, v = dx * math.cos(turn) + dy * math.sin(turn), -dx * math.sin(turn) + dy * math.cos(turn)
        d = (u / 0.2) ** 2 + (v / 0.11) ** 2
        Z += -0.05 * np.exp(-d) + 0.02 * np.exp(-((np.sqrt(d) - 1.7) ** 2) * 3)
    return skin(np.stack([X, Y, Z], -1), paint(0xF0BC70, 0.95, kind="ground"), closed=False)


def town():
    """Beach Town in the morning: pupusas, coffee and fruit for small coins, the panga drawn up on the sand."""
    daylight(34, 215, 0.075, haze=0.5, clouds=0.3, cloud_color=0xFFFFFF, seed=17)
    sun((50, 0, -35), 0xFFE2B8, 6.0, 0.7)

    def shore(x):
        return 5.6 + 0.5 * math.sin(x * 0.45) + 0.25 * math.sin(x * 1.1 + 1)

    sea(0x0E5A68, 0.3)
    beach(shore)
    for off, wide, strength in ((0.55, 0.7, 0.85), (1.9, 0.45, 0.7), (3.6, 0.3, 0.6)):
        soft_ribbon([((x, shore(x) + off - wide / 2 + 0.2 * math.sin(x * 0.8 + off), 0.045), (x, shore(x) + off + wide / 2 + 0.2 * math.sin(x * 0.8 + off), 0.045)) for x in np.linspace(-20, 20, 200)], 0xF4FAFA, strength, 0, 3.2)
    for (x, y, turn), seed, (w, h), wall, roof, shut in (((-9.6, 2.3, 16), 3, (2.9, 2.6), 0xD89A78, 0xB8583E, 0x3E7A78), ((-6.4, 3.3, 5), 6, (2.4, 2.7), 0x8ABAAA, 0xC0664A, 0x8A3E34), ((7.1, 3.2, -6), 8, (2.6, 2.7), 0xE4BE70, 0xA85040, 0x3E5E8A), ((10.3, 2.2, -18), 11, (2.9, 2.6), 0xC8B4D0, 0xB8583E, 0x4E7050)):
        place(cottage(seed, w, h, 2.2, wall, roof, shut, 0.1), (x, y, 0.12), (0, 0, turn), 1.05)
    keepers = (0xD87038, 0x8070D8, 0x3FA88A)
    for i, ((x, y, turn), stripe, goods) in enumerate(zip(((-3.5, 0.5, 9), (0.1, 1.0, 0), (3.7, 0.5, -9)), (0xB8402E, 0x2A7A72, 0x36589A), ("pupusas", "coffee", "fruit"))):
        place(stall(stripe, goods, i), (x, y, 0.2), (0, 0, turn), 1.08)
        guardian(keepers[i], (x, y + 0.85, 0.2), turn, 0.8)
    for robe, x, y, facing in ((0x4F7FCF, -2.2, -1.0, 208), (0xC8A828, 1.35, -0.75, 158), (0xC87890, 4.7, -1.0, 156)):
        guardian(robe, (x, y, 0.2), facing, 0.8, raised=True)
        c, s = math.cos(math.radians(facing)), math.sin(math.radians(facing))
        hx, hy = 0.4 * 0.8, -0.6 * 0.8
        coin((x + hx * c - hy * s, y + hx * s + hy * c, 0.2 + 1.86 * 0.8), 0.12, (78, 0, facing - 170))
    for x, y, seed, high, lean in ((-7.9, 0.9, 5, 4.6, 0.8), (-5.0, 4.4, 9, 4.2, -0.6), (5.6, 4.3, 12, 4.5, 0.7), (8.3, 0.8, 16, 4.8, -0.9), (12.4, 3.0, 21, 4.4, 0.5)):
        place(palm_tree(seed, high, lean), (x, y, 0.1))
    # Lamps strung between the palms, unlit in daylight.
    wire = [(-7.4 + 15.2 * t, 0.1, 3.35 - 0.75 * math.sin(t * math.pi * 3) ** 2 * 0.6) for t in np.linspace(0, 1, 61)]
    tube([p for p in wire[::2]], 0.008, paint(0x2A2422, 0.8))
    for p in wire[2::4]:
        ball((p[0], p[1], p[2] - 0.07), 0.04, glass(0xFFE8B8), 3, (1, 1, 1.25))
    place(boat_hull(3.6, 1.2, 0.55, 0x2A6A8A, 0xE8D8B0) + [tube([(-1.2, 0.2, 0.62), (1.1, -0.1, 0.7)], 0.025, paint(0x9A7450, 0.7, kind="wood"), smooth=False)], (-6.4, -1.9, 0.28), (7, 0, 24))
    place([torus((0, 0, z), r, 0.026, paint(0xC8B088, 0.9, kind="cloth")) for r, z in ((0.24, 0.02), (0.2, 0.06), (0.24, 0.1))], (7.0, -2.0, 0.22))
    for i, (x, y, s) in enumerate(((6.4, -0.7, 0.5), (6.95, -0.45, 0.42), (6.6, -0.6, 0.36))):
        z = 0.22 + s / 2 + (0.5 if i == 2 else 0)
        box((x, y, z), (s, s, s), paint((0x9A7450, 0x8A6646, 0xA8805A)[i], 0.85, kind="wood"), 0.012, (0, 0, 12 + i * 21))
    for x, y, body, sail, turn in ((-1.7, 21, 0xE8E0D0, 0xEEE4CC, 14), (9.5, 42, 0x7A3A30, 0xD8A860, 165)):
        yacht = boat_hull(3.4, 1.1, 0.55, body, 0x9A7450) + [drum((0.15, 0, 2.3), 0.035, 4.0, paint(0x9A7450, 0.7, kind="post"), sides=12)]
        yacht.append(skin([[(0.1 - (1 - t) * 1.6 * u, 0.28 * math.sin(u * math.pi) * (1 - t * 0.5), 0.85 + t * 3.3) for u in np.linspace(0, 1, 12)] for t in np.linspace(0, 0.99, 16)], paint(sail, 0.9, kind="cloth"), closed=False))
        yacht.append(skin([[(0.24 + (1 - t) * 1.35 * u, 0.2 * math.sin(u * math.pi), 0.75 + t * 2.9) for u in np.linspace(0, 1, 10)] for t in np.linspace(0, 0.99, 14)], paint(0xEEE4CC, 0.9, kind="cloth"), closed=False))
        place(yacht, (x, y, 0), (4, 0, turn), 1.25)
    cliff((-34, 95, 0), 13, 7, 5, 0x8A8074)
    cliff((-14, 120, 0), 10, 4.5, 8, 0x8A8A84)
    grass([(random.Random(i).uniform(-11, -7) * (1 if i % 2 else -1), random.Random(i + 900).uniform(0.3, 3), 0.2) for i in range(160)], 0.26, 0x9AA058, 3)
    camera((0, -15.5, 2.15), (0, 1.5, 1.95), 60, 1.8)


def rise():
    """The Old Mint comes back up through the clouds, whole, with the sun behind it and the council looking on."""
    open_air(7, 0, 0.062, haze=1.6, clouds=0.42, cloud_color=0xFFC8A0, seed=30, fill=1.2)
    sun((66, 0, -38), 0xFFC890, 4.6, 1.5)
    sun((80, 0, 172), 0xFFC080, 3.2, 1)
    cloud_deck(-3.7, 21, density=1.4)
    island = floating_isle(5, 4.2, 4.8, tufts=2200) + place(old_mint(False), (0, 0.5, -0.03))
    for i, (x, y, high) in enumerate(((-3.35, 0.9, 3.0), (3.35, 0.9, 3.1), (-3.1, -0.6, 2.3), (3.15, -0.55, 2.4))):
        island += place(cypress_tree(i + 2, high, 4200), (x, y, 0))
    island += place(broadleaf(6, high=1.5, count=3600), (-2.2, -2.3, 0)) + place(ledger_stone(True), (2.0, -2.85, -0.03), (0, 0, 14), 0.5)
    place(island, (0, 1, -0.1))
    glow = 0xFFE0A8
    soft_ribbon([((-9 * math.cos(b), 18, 4.6 + 9 * math.sin(b)), (9 * math.cos(b), 18, 4.6 + 9 * math.sin(b))) for b in np.linspace(-1.5, 1.5, 40)], glow, 0.35, 0.45, added=True)
    rng = random.Random(8)
    for i in range(13):
        a = math.radians(4 + i * 14.3 + rng.uniform(-3, 3))
        half = math.radians(rng.uniform(1.4, 3.4))
        soft_ribbon([((r * math.cos(a - half), 17, 4.6 + r * math.sin(a - half)), (r * math.cos(a + half), 17, 4.6 + r * math.sin(a + half))) for r in np.linspace(2.5, 24, 24)], glow, 0.3, 0.35, added=True)
    for i, (x, y, z, facing) in enumerate(((-7.3, -0.9, -0.95, 62), (-5.2, -3.1, -1.75, 100), (7.3, -0.9, -0.95, -62), (5.2, -3.1, -1.75, -100))):
        rock = floating_isle(30 + i, 1.05, 1.5, tufts=420) + guardian(ROBES[i], (0, 0, 0), facing, 0.88, raised=True)
        place(rock, (x, y, z))
    for i in range(16):
        stone((rng.uniform(-4, 4), rng.uniform(-3, 0), rng.uniform(-4, -2.4)), rng.uniform(0.05, 0.16), 0x8A6A60, i, detail=3)
    camera((0, -21, 1.7), (0, 0, 1.95), 53)


SCENES = {"fall": fall, "seal": seal, "hands": hands, "scales": scales, "storm": storm, "reef": reef, "town": town, "rise": rise}
