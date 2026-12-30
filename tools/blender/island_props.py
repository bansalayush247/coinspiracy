"""The things that stand on and around the explorer islands, each with its foot (or its waterline) at the origin.

Sizes follow the client's islandArt.ts, whose heights are in art units, `U` tiles each. No two of a kind are the same.
"""
import math
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector

from chronicle import boat_hull
from greens import spruce, umbrella
from harbour import barrel, bricks, crate, rods
from kit import ball, blend, box, coin, drum, guardian, paint, place, rough_up, skin, slab, solid, stone, torus, tube
from nature import broadleaf, cliff, cypress_tree, grass, leaves, palm_tree
from solids import ACROSS, RIGHT

U = 1 / 39.19
IRON = 0x34303A
GOLD = 0xE0A840
CREAM = 0xF3E6CC
TREES = {"mint": (0x92B84A, 0xF0A030), "signing": (0xB0AC48, 0xE8603A), "council": (0x82A85C, 0xB79AE0), "watchtower": (0x5E7A50, 0xFFFFFF), "reef": (0x7EBC48, 0xFF7AA8)}


def turned(profile, color, sides=48, start=0.0):
    """A part turned on a lathe from (radius, height) pairs."""
    around = np.linspace(0, math.tau, sides, endpoint=False) + start
    part = skin([[(max(r, 0.0005) * math.cos(a), max(r, 0.0005) * math.sin(a), z) for a in around] for r, z in profile], color)
    part.data.set_sharp_from_angle(angle=math.radians(38))
    return part


def limbs(rows, color, sides=7):
    """Tapering branches as one mesh, from (start, end, start radius, end radius)."""
    verts, faces = [], []
    for a, b, ra, rb in rows:
        a, b = Vector(a), Vector(b)
        way = (b - a).normalized()
        across = way.orthogonal().normalized()
        up = way.cross(across)
        k = len(verts)
        for p, r in ((a, ra), (b, rb)):
            verts += [tuple(p + (across * math.cos(i * math.tau / sides) + up * math.sin(i * math.tau / sides)) * r) for i in range(sides)]
        faces += [(k + i, k + (i + 1) % sides, k + sides + (i + 1) % sides, k + sides + i) for i in range(sides)]
        faces.append(tuple(range(k + sides, k + 2 * sides)))
    return solid(verts, faces, color, smooth=True)


def tree(prop, island, rng):
    seed, size = rng.randrange(9999), prop.get("size", 1)
    green, bloom = TREES[island]
    parts = broadleaf(seed, blend(green, 0xB0A850, rng.uniform(0, 0.25)), rng.uniform(1.28, 1.5), rng.uniform(0.78, 0.98), 9000)
    crown = parts[-1].data.vertices
    pick = np.random.default_rng(seed)
    # Oranges on the mint, flame trees by the signing hall, jacarandas for the council, hibiscus at the reef.
    count, wide = {"mint": (90, 0.036), "signing": (2600, 0.028), "council": (8500, 0.03), "watchtower": (0, 0), "reef": (1500, 0.05)}[island]
    spots = [tuple(crown[int(i)].co) for i in pick.choice(len(crown), count, replace=False)]
    if island == "mint":
        fruit = paint(bloom, 0.45, kind="leather")
        for at in spots:
            ball(at, wide * rng.uniform(0.8, 1.1), fruit, 2)
    elif spots:
        leaves([(at, tuple(pick.normal(0, 1, 3))) for at in spots], wide, bloom, seed, 1.0)
    return size


def cone_tree(prop, island, rng):
    boughs = spruce(rng.randrange(9999), rng.choice((0, 1, 2)))[-1]
    boughs.data.materials[0] = paint(rng.choice((0x64905A, 0x739A52, 0x588866)), 0.55, kind="leaf")
    size, wide = 0.84 * prop.get("size", 1), rng.uniform(0.8, 1.12)
    return (size * wide, size * wide, size * rng.uniform(0.88, 1.2)), (0, 0, 0)


def palm(prop, island, rng):
    # Some lean out over the sea, some stand in pairs of an older and a younger tree.
    palm_tree(prop["seed"], rng.uniform(2.9, 3.9), rng.choice((-1.3, -0.8, 0.3, 0.9, 1.4)))
    if prop["nth"] % 3 == 1:
        place(palm_tree(prop["seed"] + 50, rng.uniform(1.9, 2.5), rng.uniform(0.6, 1.1)), (0.22, -0.16, 0), (0, 0, rng.uniform(0, 360)))
    for _ in range(3):
        a = rng.uniform(0, math.tau)
        ball((0.4 * math.cos(a), 0.4 * math.sin(a), 0.05), 0.08, paint(0x7A5A34, 0.8, kind="leather"), 3, (1.1, 0.9, 0.85))
    return 0.66


def cypress(prop, island, rng):
    leafage = cypress_tree(rng.randrange(9999), rng.uniform(1.95, 2.2) * prop.get("size", 1), 7000)[-1]
    leafage.data.materials[0] = paint(rng.choice((0x6E9C58, 0x64925E)), 0.55, kind="leaf")


def lamp(prop, island, rng):
    """Each island lights its walks its own way: gas lanterns, globes, storm lamps or paper floats."""
    glow = paint(prop["color"], 0.4, 0, 2.6)
    iron = paint(IRON, 0.5, 0.7)
    high = 43 * U
    if island == "reef":
        cane = paint(0xB48E50, 0.6, kind="post")
        limbs([((0, 0, 0), (0.03, 0.02, high + 0.34), 0.034, 0.026), ((0.03, 0.02, high + 0.3), (0.2, -0.05, high + 0.38), 0.02, 0.014)], cane)
        for z in (0.3, 0.62, 0.95, 1.25):
            torus((0.03 * z / 1.4, 0.02 * z / 1.4, z), 0.033, 0.007, cane, sides=16)
        tube([(0.2, -0.05, high + 0.38), (0.2, -0.05, high + 0.24)], 0.005, paint(0x8A7458, 0.9))
        ball((0.2, -0.05, high + 0.12), 0.125, glow, 4, (1, 1, 0.9))
        for z in (-0.06, 0.0, 0.06):
            torus((0.2, -0.05, high + 0.12 + z), math.sqrt(0.0158 - z * z), 0.005, cane, sides=30)
    elif island == "watchtower":
        post = paint(0x6A5444, 0.85, kind="post")
        box((0, 0, (high + 0.3) / 2), (0.085, 0.085, high + 0.3), post, 0.012)
        box((0.09, -0.09, high + 0.24), (0.3, 0.05, 0.05), post, 0.008, (0, 0, -45))
        limbs([((0.02, -0.02, high - 0.02), (0.15, -0.15, high + 0.22), 0.016, 0.016)], iron)
        drum((0.17, -0.17, high + 0.02), 0.066, 0.17, glow, sides=20)
        for z in (-0.09, 0.115):
            drum((0.17, -0.17, high + 0.02 + z), 0.082, 0.03, iron, top=0.05 if z > 0 else None, sides=20)
        rods([((0.17 + 0.075 * math.cos(a), -0.17 + 0.075 * math.sin(a), high - 0.07), (0.17 + 0.075 * math.cos(a), -0.17 + 0.075 * math.sin(a), high + 0.12)) for a in (i * math.tau / 6 for i in range(6))], 0.006, iron)
        rods([((0.17, -0.17, high + 0.14), (0.17, -0.17, high + 0.22))], 0.006, iron)
    else:
        turned([(0.11, 0), (0.11, 0.05), (0.075, 0.08), (0.06, 0.2), (0.075, 0.23), (0.034, 0.27), (0.026, high - 0.14), (0.05, high - 0.1), (0.028, high - 0.06), (0.028, high)], iron, 20)
        if island == "signing":
            for x in (-0.17, 0.17):
                tube([(0, 0, high - 0.16), (x * 0.5, 0, high - 0.24), (x, 0, high - 0.14), (x, 0, high - 0.02)], 0.013, iron)
                ball((x, 0, high + 0.07), 0.095, glow, 4)
            ball((0, 0, high + 0.2), 0.11, glow, 4)
            turned([(0.03, high), (0.055, high + 0.06), (0.05, high + 0.1)], iron, 16)
        else:
            bronze = paint(0x9A6E42, 0.42, 0.9) if island == "council" else iron
            sides = 6 if island == "council" else 4
            for r0, r1, z0, z1, look in ((0.065, 0.1, 0.0, 0.24, glow), (0.15, 0.03, 0.24, 0.36, bronze), (0.03, 0.004, 0.36, 0.46, bronze)):
                drum((0, 0, high + (z0 + z1) / 2), r0, z1 - z0, look, r1, sides, turn=(0, 0, 45), smooth=False)
            corners = [(math.cos(i * math.tau / sides + math.pi / 4), math.sin(i * math.tau / sides + math.pi / 4)) for i in range(sides)]
            rods([((c * 0.068, s * 0.068, high), (c * 0.104, s * 0.104, high + 0.24)) for c, s in corners], 0.008, bronze)


def crag(at, radius, color, seed, squash=(1, 1, 1)):
    """A boulder split along a few broad faces, with grit only in its skin."""
    part = ball((0, 0, 0), radius, paint(color, 0.92, kind="rock"), 6, squash)
    part.data.transform(part.matrix_world)
    part.matrix_world = Matrix()
    pick = np.random.default_rng(seed)
    ways = pick.normal(0, 1, (16, 3))
    ways /= np.linalg.norm(ways, axis=1)[:, None]
    reach = radius * pick.uniform(0.62, 0.86, 16) * np.linalg.norm(ways * np.array(squash), axis=1)
    co = np.array([tuple(v.co) for v in part.data.vertices])
    # Each face is a plane that shaves off what stands beyond it.
    for way, far in zip(ways, reach):
        over = np.maximum(0, co @ way - far)
        co -= np.outer(over * 0.94, way)
    for v, spot in zip(part.data.vertices, co):
        v.co = spot
    part.data.update()
    rough_up(part, radius * 0.07, 2.6 / radius, seed)
    return place([part], at)[0]


def rock(prop, island, rng):
    wide, color, seed = prop["size"] / ACROSS, prop["color"], rng.randrange(999)
    color = blend(color, 0x94836C, 0.6)
    crag((0, 0, wide * 0.36), wide * 0.86, color, seed, (1.05, 0.85, rng.uniform(0.78, 0.98)))
    a = rng.uniform(-1.4, 0.6)
    stone((wide * 0.8 * math.cos(a), wide * 0.8 * math.sin(a), wide * 0.13), wide * rng.uniform(0.3, 0.42), blend(color, 0x4A4448, 0.15), seed + 1, (1, 0.9, 0.75), 4)
    stone((-wide * 0.72 * math.cos(a), wide * 0.5, wide * 0.08), wide * 0.24, color, seed + 2, (1, 1, 0.7), 4)
    if prop["kind"] == "rock" and island != "reef":
        pick = np.random.default_rng(seed)
        moss = [((x * wide * 0.62, y * wide * 0.5, wide * (1.02 - 0.32 * (x * x + y * y))), (0, 0, 1)) for x, y in pick.normal(-0.1, 0.42, (150, 2))]
        leaves(moss, 0.016, 0x7A8A44, seed, 1.0)


def crates(prop, island, rng):
    crate((-0.14, 0.14, 0.2), 0.39, rng.uniform(-8, 8))
    crate((0.27, 0.06, 0.155), 0.3, 20 + rng.uniform(-8, 8))
    crate((-0.13, 0.16, 0.53), 0.26, 30 + rng.uniform(-10, 10))
    barrel((0.27, -0.36, 0))
    strap = paint(prop["color"], 0.8, kind="cloth")
    box((-0.14, 0.14, 0.2), (0.05, 0.435, 0.417), strap, 0.004)
    # A coil of rope and a folded net, as on any quay.
    rope = paint(0xC0A070, 0.92, kind="cloth")
    for i in range(3):
        torus((-0.3, -0.3, 0.022 + i * 0.038), 0.12 - i * 0.008, 0.02, rope, sides=30)


def buoy(prop, island, rng):
    color = prop["color"]
    body = paint(color, 0.45, kind="plaster")
    iron = paint(IRON, 0.5, 0.7)
    turned([(0.02, -0.12), (0.22, -0.1), (0.235, -0.02), (0.235, 0.11), (0.215, 0.135), (0.0, 0.14)], body, 40)
    turned([(0.237, -0.03), (0.24, 0.0), (0.239, 0.035)], paint(0x4A4A38, 0.9, kind="stone"), 40)
    torus((0, 0, 0.12), 0.225, 0.014, iron)
    legs = [(math.cos(a), math.sin(a)) for a in (i * math.tau / 4 + 0.5 for i in range(4))]
    bars = [((0.17 * c, 0.17 * s, 0.13), (0.06 * c, 0.06 * s, 0.56)) for c, s in legs]
    bars += [((0.14 * c, 0.14 * s, 0.25), (0.095 * d, 0.095 * e, 0.42)) for (c, s), (d, e) in zip(legs, legs[1:] + legs[:1])]
    rods(bars, 0.012, body)
    # A can to one side of the channel and a cone to the other, as sailors know them.
    if color == 0xE0574B:
        drum((0, 0, 0.5), 0.085, 0.15, body, sides=28)
    else:
        drum((0, 0, 0.5), 0.1, 0.19, body, 0.004, sides=28)
    drum((0, 0, 0.61), 0.022, 0.07, iron, sides=12)
    ball((0, 0, 0.665), 0.036, paint(0xFFF1A8, 0.4, 0, 3.0), 3)
    return 1.0, (rng.uniform(-7, 7), rng.uniform(-7, 7), 0)


def rowboat(prop, island, rng):
    color, trim = {"mint": (0x2F6F8F, 0xE8D8B8), "signing": (0x9A3E38, 0xF0E0C0), "council": (0x5A4A86, 0xE0C080), "watchtower": (0x4A5A60, 0xE07A4A), "reef": (0xE0A83A, 0xF4ECD8)}[island]
    boat_hull(1.18, 0.52, 0.17, color, trim)
    oak = paint(0xC29A64, 0.7, kind="wood")
    for y, a in ((0.1, 4), (-0.09, -6)):
        place([drum((0, 0, 0), 0.013, 0.95, oak, sides=10, turn=(0, 90, 0)), box((0.5, 0, 0), (0.2, 0.075, 0.014), oak, 0.004)], (-0.05, y, 0.2), (0, 0, a))
    for part in list(bpy.context.scene.collection.objects):
        if not part.get("old"):
            part.matrix_world = Matrix.Rotation(math.pi / 2, 4, "Z") @ part.matrix_world
    # Tied to the jetty beside it.
    a, b = Vector((0, 0.58, 0.22)), Vector((0.75, 0.95, 12 * U))
    tube([tuple(a.lerp(b, t) - Vector((0, 0, 0.1 * math.sin(t * math.pi)))) for t in np.linspace(0, 1, 9)], 0.012, paint(0xD0BC90, 0.9, kind="cloth"))


def stack(prop, island, rng):
    size, seed = prop.get("size", 1), rng.randrange(400)
    color = 0x8A6E5E if island == "signing" else 0x6E737C
    high = 2.15 * size
    tower = cliff((0, 0, 0), 0.5 * size, high, seed, color)
    # Its scrub is made for a cliff many times this wide, so thin turf goes on instead.
    bpy.data.objects.remove(tower.pop())
    pick = np.random.default_rng(seed)
    tower.append(leaves([((x * 0.2 * size, y * 0.2 * size, high + 0.01), (0, 0, 1)) for x, y in pick.normal(0, 0.8, (420, 2))], 0.035, 0x9AA85A, seed, 2.2))
    lean = rng.uniform(-0.12, 0.12)
    # Undercut by the waves, drawn in toward a crooked, rounded head.
    for part in tower:
        for v in part.data.vertices:
            t = max(0.0, v.co.z / high)
            grow = 1.12 - 0.5 * t ** 1.4 + 0.1 * math.sin(t * 9 + seed) - 0.12 * math.exp(-((t - 0.05) / 0.05) ** 2)
            v.co.x, v.co.y = v.co.x * grow + lean * t * t * 2, v.co.y * grow
            v.co.z += 0.2 * size * max(0.0, t - 0.9) * 10 * max(0.0, 1 - (v.co.x ** 2 + v.co.y ** 2) / (0.3 * size) ** 2)
        part.data.update()
    stone((0.52 * size, -0.2 * size, 0.1), 0.26 * size, color, seed + 5, (1, 0.9, 1.2))
    stone((-0.55 * size, 0.12, 0.02), 0.2 * size, color, seed + 8, (1, 0.9, 0.9))


def coral_head(prop, island, rng):
    color = prop["color"]
    for i in range(7):
        a, r = rng.uniform(0, math.tau), rng.uniform(0, 0.3)
        lump = stone((r * math.cos(a), r * math.sin(a), 0.02), rng.uniform(0.09, 0.19), blend(color, 0xD8A890, rng.uniform(0.05, 0.4)), rng.randrange(99), (1, 1, 0.6), 4)
        lump.visible_shadow = False


def lighthouse(prop, island, rng):
    """The mint's is round, white and banded; the watchtower's is eight-sided, of bare stone below."""
    sides = 8 if island == "watchtower" else 56
    white, band = paint(0xF4EFE6, 0.7, kind="plaster"), paint(prop["color"], 0.6, kind="plaster")
    base, iron = paint(0xA09AA0, 0.9, kind="stone"), paint(IRON, 0.5, 0.7)
    masonry_blocks(0.92, 0.92, 0, 8 * U, 0xA8A2A6, rng, 0.11)
    foot, top = 8 * U, 118 * U
    tone = blend(0x9A9490, 0xC8BEB0, 0.4)
    cuts = (foot, 30 * U, 50 * U, 74 * U, 94 * U, top)
    wide = lambda z: 0.30 - 0.095 * (z - foot) / (top - foot) + 0.03 * max(0, 1 - (z - foot) / 0.25) ** 2  # noqa: E731
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        look = band if i % 2 else paint(tone, 0.88, kind="stone") if sides == 8 and i == 0 else white
        part = turned([(wide(z), z) for z in np.linspace(a, b, 8)], look, sides, math.pi / 8)
        if sides == 8:
            part.data.shade_flat()
    for z in (0.95, 1.75, 2.5):
        box((0.0, -wide(z) - 0.0, z), (0.09, 0.05, 0.16), paint(0x2A2C36, 0.2, kind="varnish"), 0.004)
        box((0.0, -wide(z) - 0.012, z - 0.095), (0.13, 0.06, 0.02), base, 0.004)
        box((wide(z - 0.3), 0, z - 0.3), (0.05, 0.09, 0.16), paint(0x2A2C36, 0.2, kind="varnish"), 0.004)
    slab([(-0.1, 0), (0.1, 0), (0.1, 0.24), (0.06, 0.32), (0, 0.35), (-0.06, 0.32), (-0.1, 0.24)], 0.06, paint(0x6A3A2E, 0.6, kind="post")).location = (0, -wide(foot) + 0.0, foot)
    turned([(0.21, top - 0.1), (0.3, top - 0.02), (0.34, top), (0.34, top + 0.035), (0.0, top + 0.036)], base, sides if sides == 8 else 48, math.pi / 8)
    ring = [(0.325 * math.cos(a), 0.325 * math.sin(a)) for a in np.linspace(0, math.tau, 24, endpoint=False)]
    rods([((x, y, top), (x, y, top + 0.17)) for x, y in ring], 0.006, iron)
    for z in (0.09, 0.17):
        torus((0, 0, top + z), 0.325, 0.008, iron, sides=48)
    lamp_z = prop["lamp"] * U
    drum((0, 0, lamp_z), 0.155, 0.36, paint(0xFFE9A8, 0.3, 0, 2.2), sides=24)
    rods([((0.17 * math.cos(a), 0.17 * math.sin(a), top + 0.03), (0.17 * math.cos(a), 0.17 * math.sin(a), lamp_z + 0.19)) for a in np.linspace(0, math.tau, 10, endpoint=False)], 0.009, iron)
    torus((0, 0, lamp_z), 0.17, 0.008, iron)
    dome = [(0.235, lamp_z + 0.18), (0.22, lamp_z + 0.22), (0.17, lamp_z + 0.34), (0.09, lamp_z + 0.43), (0.03, lamp_z + 0.47), (0.03, lamp_z + 0.52), (0.0, lamp_z + 0.55)]
    turned(dome, paint(blend(prop["color"], 0x503830, 0.35), 0.45, kind="varnish"), 32)
    rods([((0, 0, lamp_z + 0.5), (0, 0, lamp_z + 0.78))], 0.007, iron)


def masonry_blocks(wide, deep, z0, z1, color, rng, course=0.14, at=(0, 0)):
    """A solid of cut blocks, course over course, no two joints in line."""
    piles = ([], [], [])
    rows = max(1, round((z1 - z0) / course))
    step = (z1 - z0) / rows
    for r in range(rows):
        cut = rng.uniform(0.32, 0.68)
        flip = r % 2 == 0
        for s in (0, 1):
            long = (cut if s == 0 else 1 - cut) * (wide if flip else deep)
            mid = (-(wide if flip else deep) / 2) + (long / 2 if s == 0 else (cut + (1 - cut) / 2) * (wide if flip else deep))
            size = (long - 0.006, deep, step - 0.006) if flip else (wide, long - 0.006, step - 0.006)
            spot = (at[0] + (mid if flip else 0), at[1] + (0 if flip else mid), z0 + (r + 0.5) * step)
            rng.choice(piles).append((spot, size))
    for pile, tone in zip(piles, (0.0, 0.1, 0.2)):
        if pile:
            bricks(pile, paint(blend(color, 0x7A6A5E, tone), 0.86, kind="stone"), 0.012)


def kiosk(prop, island, rng):
    """A one-room stall: planked walls, a counter with its wares, and a sagging striped awning."""
    color = prop["color"]
    wall = paint(0xEDE0C4 if island == "mint" else 0xB88A58, 0.75, kind="post")
    oak = paint(0x8A5E3C, 0.7, kind="wood")
    high = 30 * U
    boards = [((-0.55 + (i + 0.5) * 1.1 / 11, side * 0.44, high / 2 if side > 0 or i in (0, 10) else 0.15), (0.093, 0.03, high if side > 0 or i in (0, 10) else 0.3)) for i in range(11) for side in (-1, 1)]
    boards += [((side * 0.54, -0.45 + (i + 0.5) * 0.1, high / 2), (0.03, 0.093, high)) for i in range(9) for side in (-1, 1)]
    bricks(boards, wall, 0.006)
    box((0, 0.02, 0.05), (1.02, 0.8, 0.04), paint(0x2C2020, 0.9), 0)
    box((0, 0.3, high * 0.62), (1.0, 0.03, 0.03), oak, 0.004)
    box((0, -0.5, 0.315), (1.12, 0.24, 0.04), oak, 0.008)
    for x in (-0.53, 0.53):
        limbs([((x, -0.68, 0), (x, -0.68, 0.76), 0.022, 0.018)], oak)
    stripes = 9
    for i in range(stripes):
        x0, x1 = -0.62 + i * 1.24 / stripes, -0.62 + (i + 1) * 1.24 / stripes
        cloth = paint(color if i % 2 == 0 else 0xF6EEDC, 0.85, kind="cloth")
        rows = []
        for v in np.linspace(0, 1, 16):
            y, z = 0.5 - 1.26 * v, 1.09 - 0.31 * v - 0.055 * math.sin(v * math.pi)
            rows.append([(x, y, z - 0.012 * math.sin(((x - x0) / (x1 - x0)) * math.pi)) for x in np.linspace(x0, x1, 7)])
        rows.append([(x, -0.765, 0.775 - 0.09 - 0.05 * math.sin(((x - x0) / (x1 - x0)) * math.pi)) for x in np.linspace(x0, x1, 7)])
        skin(rows, cloth, closed=False)
    if island == "mint":
        for x, n in ((-0.36, 7), (-0.24, 4), (-0.1, 9), (0.03, 5)):
            for k in range(n):
                drum((x + rng.uniform(-0.004, 0.004), -0.52, 0.342 + k * 0.014), 0.045, 0.012, paint(GOLD, 0.3, 0.9), sides=20)
        box((0.3, -0.5, 0.4), (0.24, 0.13, 0.13), paint(0x2E5E50, 0.5, kind="varnish"), 0.01)
        sign = coin((0, 0, 0), 0.17, (90, 0, 0), GOLD)
    else:
        for x in (-0.38, -0.2, -0.02):
            for k in range(rng.randrange(4, 9)):
                box((x + rng.uniform(-0.01, 0.01), -0.51 + rng.uniform(-0.01, 0.01), 0.341 + k * 0.009), (0.13, 0.16, 0.006), paint(0xF0E4C8, 0.9, kind="paper"), 0, (0, 0, rng.uniform(-9, 9)))
        for x in (0.18, 0.29, 0.4):
            turned([(0.036, 0.336), (0.042, 0.38), (0.016, 0.4), (0.022, 0.42)], paint((0x2A3A6A, 0x6A2030, 0x1E1E26)[round((x - 0.18) / 0.11)], 0.2, kind="varnish"), 18)
        sign = [slab([(0.17 * math.cos(a), 0.17 * math.sin(a)) for a in np.linspace(0, math.tau, 30, endpoint=False)], 0.03, paint(0xB03038, 0.4, kind="wax"), 0.008)]
    place(sign, (0.66, -0.2, 0.62), (0, 0, 90))
    rods([((0.55, -0.2, 0.83), (0.72, -0.2, 0.83)), ((0.66, -0.2, 0.83), (0.66, -0.2, 0.78))], 0.008, paint(IRON, 0.5, 0.7))


def fountain(prop, island, rng):
    marble = paint(0xD8D0CC, 0.7, kind="stone")
    lip = 9 * U
    turned([(0.86, 0), (0.86, 0.04), (0.8, 0.06), (0.79, lip - 0.05), (0.84, lip - 0.03), (0.84, lip), (0.7, lip), (0.69, lip - 0.1), (0.0, lip - 0.12)], marble, 64)
    water = paint(0x3E9AAE, 0.04, kind="varnish")
    ripples = [[(r * math.cos(a), r * math.sin(a), lip - 0.045 + 0.006 * math.sin(r * 60)) for a in np.linspace(0, math.tau, 64, endpoint=False)] for r in np.linspace(0.02, 0.695, 60)]
    skin(ripples, water)
    turned([(0.17, 0.1), (0.17, lip), (0.09, lip + 0.06), (0.06, lip + 0.22), (0.1, lip + 0.36), (0.07, lip + 0.44), (0.11, 0.84), (0.34, 0.92), (0.45, 1.0), (0.46, 1.02), (0.42, 1.02), (0.2, 0.97), (0.0, 0.96)], marble, 56)
    skin([[(r * math.cos(a), r * math.sin(a), 1.005 + 0.004 * math.sin(r * 70)) for a in np.linspace(0, math.tau, 48, endpoint=False)] for r in np.linspace(0.01, 0.42, 30)], water)
    turned([(0.05, 0.96), (0.045, 1.1), (0.08, 1.14), (0.03, 1.17)], marble, 24)
    coin((0, 0, 1.31), 0.15, (90, 0, 35), prop["color"])
    fall = paint(0xE8F6FA, 0.08, 0, 0.35)
    drops = []
    for i in range(16):
        a = i * math.tau / 16
        for k in range(26):
            t = k / 25
            r = 0.46 + 0.16 * t + rng.uniform(-0.008, 0.008)
            drops.append((Vector((r * math.cos(a), r * math.sin(a), 1.0 + 0.03 * t - 0.8 * t * t)), 0.012 + 0.006 * rng.random()))
    limbs([(p, p + Vector((0, 0, -0.05)), r * 0.6, r * 0.45) for p, r in drops], fall, 5)
    for _ in range(26):
        a, r = rng.uniform(0, math.tau), rng.uniform(0.2, 0.62)
        drum((r * math.cos(a), r * math.sin(a), lip - 0.036), 0.028, 0.008, paint(GOLD, 0.3, 0.9), sides=14)


def quill(prop, island, rng):
    """A bronze inkwell as big as a barrel, with a carved feather standing in it."""
    bronze = paint(0x5A4A40, 0.38, 0.9)
    masonry_blocks(1.04, 1.04, 0, 0.1, 0xCDBBA4, rng, 0.1)
    turned([(0.44, 0.1), (0.5, 0.14), (0.5, 0.42), (0.46, 0.52), (0.34, 0.58), (0.3, 0.6), (0.33, 0.66), (0.35, 0.68), (0.28, 0.68), (0.26, 0.6), (0.0, 0.59)], bronze, 56)
    for z in (0.2, 0.4):
        torus((0, 0, z), 0.502, 0.014, paint(GOLD, 0.32, 0.9), sides=56)
    side, up = RIGHT, Vector((0, 0, 1))
    points = [Vector((0, 0, 0.6)), Vector((0, 0, 0.6)) - side * 0.16 + up * 1.75, side * 0.93 + up * 4.2]

    def spine(t):
        return points[0] * (1 - t) ** 2 + points[1] * 2 * t * (1 - t) + points[2] * t * t

    tube([tuple(spine(t)) for t in np.linspace(0, 0.98, 24)], 0.022, paint(0xE8D8B0, 0.4, kind="wax"))
    back = side.cross(up)
    pale, tipped = [[], []], [[], []]
    count = 150
    for i in range(count):
        t = 0.2 + 0.8 * i / (count - 1)
        along = (spine(min(1, t + 0.01)) - spine(t - 0.01)).normalized()
        across = along.cross(back).normalized()
        wide = 0.4 * math.sin(math.pi * ((t - 0.17) / 0.86) ** 0.8) ** 0.8
        for s in (-1, 1):
            if rng.random() < 0.035:
                continue
            reach = wide * (1 if s < 0 else 0.72) * rng.uniform(0.94, 1.04)
            verts, faces = tipped if t > 0.72 + rng.uniform(-0.02, 0.02) else pale
            k = len(verts)
            for u in (0, 0.35, 0.7, 1):
                p = spine(t) + across * s * reach * u + along * reach * 0.62 * u ** 1.3 + back * (0.06 * u * u + 0.012 * math.sin(i * 1.7))
                half = along * 0.0145 * (1 - 0.55 * u)
                verts += [tuple(p - half), tuple(p + half)]
            faces += [(k + j, k + j + 1, k + j + 3, k + j + 2) for j in (0, 2, 4)]
    for (verts, faces), look in ((pale, paint(0xF6EEDC, 0.7, kind="paper")), (tipped, paint(prop["color"], 0.7, kind="paper"))):
        solid(verts, faces, look)


def statue(prop, island, rng):
    marble = paint(0xDCD3CC, 0.72, kind="stone")
    masonry_blocks(0.86, 0.86, 0, 0.08, 0xB8AEB0, rng, 0.08)
    box((0, 0, 0.25), (0.7, 0.7, 0.34), marble, 0.012)
    box((0, 0, 0.44), (0.8, 0.8, 0.05), marble, 0.012)
    old = set(bpy.data.objects)
    left = prop["x"] < 20
    guardian(0x8A7FC0 if left else 0x7FA0C0, (0, 0, 0.46), 32 if left else 58, 0.72, eye_glow=0.0, raised=left)
    for part in set(bpy.data.objects) - old:
        if part.data is not None and hasattr(part.data, "materials"):
            part.data.materials.clear()
            part.data.materials.append(marble)
    gold = paint(GOLD, 0.34, 0.9)
    if left:
        # One holds up the light, the other keeps the ledger.
        limbs([((0.33, -0.12, 0.47), (0.33, -0.12, 2.05), 0.02, 0.016)], paint(0x8A6A48, 0.4, 0.9))
        ball((0.33, -0.12, 2.12), 0.075, gold, 4)
        torus((0.33, -0.12, 2.12), 0.12, 0.01, gold, (90, 0, 45))
    else:
        for i, tone in enumerate((0xCFC4BC, 0xE0D8D0, 0xC4B8B4)):
            box((0.34, -0.3, 0.5 + i * 0.07), (0.24, 0.19, 0.062), paint(tone, 0.75, kind="stone"), 0.008, (0, 0, 15 + i * 17))
        coin((0.34, -0.3, 0.7), 0.07, (0, 0, 0), GOLD)


def bell(prop, island, rng):
    pale = paint(0xCFC0C8, 0.8, kind="stone")
    masonry_blocks(1.1, 1.1, 0, 0.13, 0xB4A6B0, rng, 0.13)
    masonry_blocks(0.98, 0.98, 0.13, 0.26, 0xC4B6BE, rng, 0.13)
    for x in (-0.4, 0.4):
        for y in (-0.4, 0.4):
            place([turned([(0.09, 0.26), (0.09, 0.32), (0.062, 0.35), (0.052, 1.8), (0.085, 1.87), (0.085, 1.93)], pale, 24)], (x, y, 0))
    oak = paint(0x6E4C34, 0.75, kind="wood")
    box((0, 0, 1.98), (1.08, 1.08, 0.1), oak, 0.012)
    box((0, 0, 1.86), (0.9, 0.09, 0.1), oak, 0.01)
    bronze = paint(0xB98A3E, 0.34, 0.95)
    turned([(0.29, 1.42), (0.285, 1.46), (0.22, 1.56), (0.18, 1.7), (0.13, 1.79), (0.03, 1.82), (0.03, 1.87)], bronze, 48)
    turned([(0.27, 1.42), (0.2, 1.58), (0.1, 1.76)], paint(0x4A3420, 0.7, 0.8), 40)
    torus((0, 0, 1.46), 0.283, 0.012, bronze, sides=48)
    limbs([((0, 0, 1.7), (0, 0, 1.42), 0.012, 0.012)], paint(IRON, 0.5, 0.7))
    ball((0, 0, 1.38), 0.05, paint(IRON, 0.5, 0.7), 3)
    tube([(0.0, 0, 1.36), (0.03, -0.02, 0.95), (0.0, -0.03, 0.6)], 0.012, paint(0xC8B080, 0.9, kind="cloth"))
    # A little pagoda roof of slates.
    rows = [[(s * x, s * y, z) for x, y in ((-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0))] for s, z in ((0.66, 2.03), (0.52, 2.14), (0.38, 2.28), (0.22, 2.5), (0.06, 2.8), (0.0, 2.84))]
    roof = skin(rows, paint(0x6A5488, 0.7, kind="tile"), smooth=False)
    roof.data.shade_flat()
    slats = []
    for i in range(15):
        t = i / 15
        half = np.interp(t, (0, 0.2, 0.4, 0.7, 1), (0.665, 0.525, 0.385, 0.225, 0.06))
        slats.append(((0, 0, np.interp(t, (0, 0.2, 0.4, 0.7, 1), (2.035, 2.145, 2.285, 2.505, 2.8))), (half * 2, half * 2, 0.018)))
    bricks(slats, paint(0x76609A, 0.7, kind="tile"), 0.004)
    turned([(0.03, 2.8), (0.05, 2.87), (0.02, 2.93), (0.0, 3.02)], paint(GOLD, 0.3, 0.9), 16)


def telescope(prop, island, rng):
    brass, dark = paint(0xC89A48, 0.28, 0.95), paint(0x4A3428, 0.6, kind="leather")
    wood = paint(0x7A5638, 0.6, kind="post")
    head = Vector((0, 0, 0.95))
    limbs([(head, (0.36 * math.cos(a), 0.36 * math.sin(a), 0), 0.026, 0.018) for a in (0.2, 2.3, 4.4)], wood)
    torus((0, 0, 0.45), 0.19, 0.01, brass)
    drum(tuple(head), 0.07, 0.09, brass, sides=24)
    way = (RIGHT + Vector((0, 0, 0.62))).normalized()
    at = head + Vector((0, 0, 0.1))
    spin = way.to_track_quat("Z", "Y").to_matrix().to_4x4()
    barrel_ = [turned([(0.04, -0.56), (0.055, -0.55), (0.055, -0.5), (0.035, -0.49), (0.035, -0.3)], brass, 28), turned([(0.05, -0.3), (0.056, -0.29), (0.056, 0.1), (0.05, 0.11)], dark, 28), turned([(0.064, 0.1), (0.07, 0.11), (0.07, 0.52), (0.09, 0.53), (0.09, 0.62), (0.078, 0.62), (0.076, 0.55)], brass, 32), drum((0, 0, 0.56), 0.076, 0.01, paint(0x2C4A62, 0.04, kind="varnish"), sides=28)]
    for part in barrel_:
        part.matrix_world = Matrix.Translation(at) @ spin @ part.matrix_world
    box((0.3, -0.42, 0.1), (0.3, 0.22, 0.2), paint(0x6A4A34, 0.7, kind="wood"), 0.015, (0, 0, 20))


def flag(at, wide, high, color, seed, emblem=None, tails=False, way=RIGHT):
    """A cloth hung from its left edge, blowing toward `way`."""
    side = way.cross(Vector((0, 0, 1)))
    rows = []
    for u in np.linspace(0, 1, 30):
        push = 0.09 * wide * 1.6 * math.sin(u * 7 + seed) * u
        cut = high * (0.18 * (1 - abs(2 * u - 1)) if tails else 0)
        rows.append([tuple(Vector(at) + way * wide * u * 0.97 + side * (push + 0.03 * math.sin(v * 6 + u * 4 + seed) * u) + Vector((0, 0, -(high - cut) * v - 0.05 * wide * u * u))) for v in np.linspace(0, 1, 24)])
    cloth = skin(rows, paint(color, 0.88, kind="cloth"), closed=False)
    return cloth, rows, side


def banner(prop, island, rng):
    wood, gold = paint(0x5E4238, 0.6, kind="post"), paint(GOLD, 0.32, 0.9)
    high = 105 * U
    limbs([((0, 0, 0), (0, 0, high), 0.034, 0.026)], wood, 12)
    turned([(0.1, 0), (0.1, 0.05), (0.05, 0.1), (0.045, 0.14)], paint(IRON, 0.5, 0.7), 20)
    turned([(0.03, high), (0.06, high + 0.04), (0.055, high + 0.09), (0.0, high + 0.17)], gold, 20)
    limbs([(Vector((0, 0, high - 0.1)) - RIGHT * 0.05, Vector((0, 0, high - 0.1)) + RIGHT * 0.66, 0.016, 0.016)], wood)
    at = Vector((0, 0, high - 0.12)) + RIGHT * 0.05
    _, rows, side = flag(at, 0.56, 1.3, prop["color"], rng.uniform(0, 6), tails=True)
    # A gold device on each: coin, open book or crossed keys.
    kind = {0x5FD3B0: 0, 0xFF8A9A: 1}.get(prop["color"], 2)
    middle = at + RIGHT * 0.27 - Vector((0, 0, 0.48)) + side * 0.05
    turn = Matrix.Translation(middle) @ Matrix.Rotation(math.pi / 4, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
    parts = [torus((0, 0, 0), 0.17, 0.012, gold, sides=40)]
    if kind == 0:
        parts += coin((0, 0, 0), 0.1, color=GOLD)
    elif kind == 1:
        parts += [box((s * 0.05, 0, 0), (0.09, 0.13, 0.012), gold, 0.003, (0, s * -12, 0)) for s in (-1, 1)]
    else:
        parts += [box((0, 0, 0), (0.22, 0.02, 0.012), gold, 0.003, (0, 0, s * 45)) for s in (-1, 1)] + [torus((s * 0.09, 0.09, 0), 0.028, 0.008, gold, sides=16) for s in (-1, 1)]
    for part in parts:
        part.matrix_world = turn @ part.matrix_world


def semaphore(prop, island, rng):
    white = paint(0xEDE4D2, 0.6, kind="post")
    high, yard = 104 * U, 86 * U
    limbs([((0, 0, 0), (0, 0, high), 0.04, 0.022), (-RIGHT * 0.56 + Vector((0, 0, yard)), RIGHT * 0.56 + Vector((0, 0, yard)), 0.02, 0.02)], white, 12)
    ropes = [((0, 0, high * 0.96), tuple(RIGHT * s * 0.54 + Vector((0, 0, yard)))) for s in (-1, 1)] + [(tuple(RIGHT * s * 0.5 + Vector((0, 0, yard))), (s * 0.1, -0.1, 0.4)) for s in (-1, 1)]
    rods(ropes, 0.006, paint(0xB8A884, 0.9))
    ball((0, 0, high + 0.03), 0.045, paint(GOLD, 0.3, 0.9), 3)
    red, yellow = 0xD0402E, 0xF0BE3A
    for s in (-1, 1):
        at = RIGHT * s * 0.53 + Vector((0, 0, yard - 0.03))
        for tone, corners in ((yellow, lambda u, v: u + v <= 1.0), (red, lambda u, v: u + v > 1.0)):
            verts, faces = [], []
            n = 18
            for i in range(n):
                for j in range(n):
                    u, v = i / n, j / n
                    if not corners(u + 0.5 / n, 1 - v - 0.5 / n):
                        continue
                    k = len(verts)
                    for a, b in ((u, v), (u + 1 / n, v), (u + 1 / n, v + 1 / n), (u, v + 1 / n)):
                        p = at + RIGHT * 0.33 * a * (1 if s > 0 else -1) + RIGHT.cross(Vector((0, 0, 1))) * 0.035 * math.sin(a * 6 + s) * a - Vector((0, 0, 0.33 * b))
                        verts.append(tuple(p))
                    faces.append((k, k + 1, k + 2, k + 3))
            solid(verts, faces, paint(tone, 0.88, kind="cloth"))
    flag((0, 0, high - 0.02), 0.5, 0.26, prop["color"], 2.0)
    masonry_blocks(0.36, 0.36, 0, 0.12, 0x8E9298, rng, 0.12)


def hut(prop, island, rng):
    """A thatched fishing hut on stilts, waterline at the origin."""
    base = 12 * U
    post, plank = paint(0x7A5C42, 0.85, kind="post"), paint(0xB08E64, 0.8, kind="wood")
    limbs([((x * 0.6, y * 0.6, -0.5), (x * 0.5, y * 0.5, base + 0.33), 0.042, 0.034) for x in (-1, 1) for y in (-1, 1)], post, 10)
    limbs([((-0.55, -0.55, 0.05), (0.52, -0.52, base + 0.2), 0.018, 0.018), ((0.55, -0.55, 0.05), (0.52, 0.52, base + 0.2), 0.018, 0.018)], post)
    floor = base + 10 * U
    bricks([((-0.68 + (i + 0.5) * 1.36 / 12, 0, floor + 0.03), (0.105, 1.36 + rng.uniform(-0.05, 0.05), 0.04)) for i in range(12)], plank, 0.005)
    wall = base + 14 * U
    canes = []
    for i in range(26):
        u = -0.45 + 0.9 * (i + 0.5) / 26
        canes += [((s * 0.45, u, wall), (s * 0.45, u, wall + 0.68)) for s in (-1, 1)] + [((u, 0.45, wall), (u, 0.45, wall + 0.68))]
        if not -0.13 < u < 0.15:
            canes.append(((u, -0.45, wall), (u, -0.45, wall + 0.68)))
    rods(canes, 0.018, paint(0xCDAA70, 0.75, kind="post"), 8)
    box((0.01, -0.42, wall + 0.26), (0.28, 0.02, 0.52), paint(0x2A1E1C, 0.9), 0)
    skin([[(-0.12 + 0.13 * u + 0.012 * math.sin(v * 9), -0.47 - 0.02 * math.sin(u * 9), wall + 0.55 - 0.5 * v) for u in np.linspace(0, 1, 14)] for v in np.linspace(0, 1, 10)], paint(0xE0785A, 0.9, kind="cloth"), closed=False)
    pick = np.random.default_rng(7)
    eave, ridge, half = base + 39 * U, base + 74 * U, 0.72
    verts, faces = [], []
    skin([[(s * x, s * y, z) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for s, z in ((half * 0.93, eave), (0.0, ridge - 0.04))], paint(0x7A5E34, 0.95), smooth=False)
    for _ in range(5200):
        face, t, u = pick.integers(4), pick.uniform(0, 1) ** 1.35, pick.uniform(-1, 1)
        long = 0.24
        spin = Matrix.Rotation(int(face) * math.pi / 2, 3, "Z")
        rows = []
        for f in (t, min(1.0, t + 0.0) - long):
            reach = half * (1 - f)
            rows.append((u * reach + pick.normal(0, 0.008), -reach, eave + (ridge - eave) * f + 0.012 + 0.02 * pick.uniform()))
        k, w = len(verts), 0.007
        for p in rows:
            verts += [tuple(spin @ Vector((p[0] - w, p[1], p[2]))), tuple(spin @ Vector((p[0] + w, p[1], p[2])))]
        faces.append((k, k + 1, k + 3, k + 2))
    third = len(faces) // 3
    for i, tone in enumerate((0xD4B468, 0xB8964E, 0xE0C684)):
        solid(verts, faces[i * third:(i + 1) * third], paint(tone, 0.85, kind="leaf"))
    limbs([((x, -0.68, floor + 0.05), (x, -1.0, -0.25), 0.02, 0.02) for x in (-0.13, 0.13)] + [((-0.13, -0.68 - 0.32 * t, floor + 0.05 - (floor + 0.3) * t), (0.13, -0.68 - 0.32 * t, floor + 0.05 - (floor + 0.3) * t), 0.014, 0.014) for t in (0.1, 0.3, 0.5, 0.7)], post)


def coins(prop, island, rng):
    """Great gold coins stacked to a height of their own, one or two slid off the top."""
    radius = prop["size"] / 2 / ACROSS * 1.12
    count = {64: 7, 52: 4, 42: 9, 36: 5}.get(prop["size"], 5)
    thick, z = radius * 0.24, 0
    for k in range(count):
        coin((rng.uniform(-0.05, 0.05) * radius, rng.uniform(-0.05, 0.05) * radius, z + thick / 2), radius, (0, 0, rng.uniform(0, 90)), prop["color"] if k % 3 else 0xE8A848, k == count - 1)
        z += thick
    a = rng.uniform(-1.9, 0.1)
    coin((math.cos(a) * radius * 1.45, math.sin(a) * radius * 1.45, radius * 0.5), radius * 0.92, (rng.uniform(48, 62), 0, math.degrees(a) + 90), prop["color"])
    coin((math.cos(a + 1.9) * radius * 1.5, math.sin(a + 1.9) * radius * 1.5, thick * 0.45), radius * 0.8, (4, 3, 30), 0xE8A848)


def table(prop, island, rng):
    """The long signing table, its middle a little east and north of where the prop is listed."""
    old = set(bpy.data.objects)
    oak, dark = paint(0x9A6644, 0.55, kind="wood"), paint(0x74482F, 0.6, kind="wood")
    masonry_blocks(5.6, 1.4, 0, 5 * U, 0xCDB490, rng, 0.13)
    high = 22 * U
    bricks([((0, -0.42 + i * 0.21, high - 0.03), (5.0, 0.2, 0.06)) for i in range(5)], oak, 0.006)
    box((0, 0, high - 0.1), (4.7, 0.86, 0.08), dark, 0.01)
    for x in (-2.2, -0.75, 0.75, 2.2):
        for y in (-0.33, 0.33):
            place([turned([(0.06, 0.13), (0.06, 0.18), (0.035, 0.2), (0.062, 0.3), (0.035, 0.38), (0.055, 0.42), (0.055, 0.47)], dark, 20)], (x, y, 0))
    runner = paint(0xA83840, 0.88, kind="cloth")
    skin([[(x, y, z + 0.004 * math.sin(x * 14 + y * 9)) for x in np.linspace(-1.85, 1.85, 90)] for y, z in ((-0.56, 0.24), (-0.54, 0.4), (-0.525, high - 0.02), (-0.5, high + 0.012), (-0.2, high + 0.008), (0.2, high + 0.008), (0.5, high + 0.012), (0.53, high - 0.02), (0.55, 0.3))], runner, closed=False)
    skin([[(x, y, z + 0.004 * math.sin(x * 14 + y * 9)) for x in np.linspace(-1.85, 1.85, 90)] for y, z in ((-0.567, 0.245), (-0.562, 0.29))], paint(GOLD, 0.5, 0.8), closed=False)
    paper = paint(0xF4EAD0, 0.9, kind="paper")
    ink = paint(0x3A3038, 0.8)
    for i, x in enumerate((-1.3, 0.05, 1.25)):
        a = rng.uniform(-7, 7)
        sheet = [skin([[(u, v, 0.03 * abs(v / 0.24) ** 5 + 0.002) for u in np.linspace(-0.27, 0.27, 12)] for v in np.linspace(-0.25, 0.25, 26)], paper, closed=False)]
        sheet += [box((-0.03 + rng.uniform(-0.03, 0.03), 0.17 - k * 0.045, 0.007), (rng.uniform(0.3, 0.42), 0.009, 0.002), ink, 0) for k in range(7)]
        sheet.append(drum((0.17, -0.18, 0.012), 0.036, 0.014, paint(0xB02A34, 0.35, kind="wax"), sides=20, bevel=0.003))
        place(sheet, (x, -0.1, high + 0.02), (0, 0, a))
        place([turned([(0.05, 0), (0.055, 0.05), (0.022, 0.075), (0.03, 0.1)], paint(0x26304E, 0.2, kind="varnish"), 20)], (x + 0.42, 0.1, high + 0.01))
        feather = [limbs([((0, 0, 0.04), (0.07, 0.05, 0.36), 0.005, 0.003)], paper), solid([(0.02, 0.01, 0.13), (0.0, 0.05, 0.25), (0.075, 0.055, 0.4), (0.1, 0.03, 0.27)], [(0, 1, 2, 3)], paint((0xF6EEDC, 0xD04848, 0x4A6A9A)[i], 0.8, kind="paper"))]
        place(feather, (x + 0.42, 0.1, high + 0.03))
    for x in (-2.15, 2.15):
        place([turned([(0.09, 0), (0.09, 0.015), (0.02, 0.03), (0.018, 0.16), (0.045, 0.18), (0.045, 0.2)], paint(GOLD, 0.35, 0.9), 20), drum((0, 0, 0.29), 0.022, 0.18, paint(0xF2E6C8, 0.5, kind="wax"), sides=14), ball((0, 0, 0.42), 0.022, paint(0xFFC060, 0.4, 0, 9), 2, (1, 1, 1.9))], (x, 0.05, high))
    place([p for p in set(bpy.data.objects) - old], (20 - prop["x"], prop["y"] - 19.3, 0))


def beacon(prop, island, rng):
    """A guardian's signature lamp: a brass standard with a glass flame of its own colour."""
    brass = paint(0xA87E48, 0.36, 0.92)
    high = 62 * U
    masonry_blocks(0.34, 0.34, 0, 0.1, 0xCDB490, rng, 0.1)
    turned([(0.13, 0.1), (0.13, 0.14), (0.07, 0.18), (0.05, 0.3), (0.075, 0.34), (0.035, 0.4), (0.03, high - 0.32), (0.065, high - 0.26), (0.035, high - 0.2), (0.12, high - 0.06), (0.15, high - 0.02), (0.13, high - 0.02), (0.04, high - 0.08)], brass, 28)
    ball((0, 0, high + 0.13), 0.155, paint(prop["color"], 0.3, 0, 2.4), 4, (1, 1, 1.1))
    for i in range(6):
        a = i * math.tau / 6
        tube([(0.13 * math.cos(a), 0.13 * math.sin(a), high - 0.02), (0.175 * math.cos(a), 0.175 * math.sin(a), high + 0.13), (0.09 * math.cos(a), 0.09 * math.sin(a), high + 0.28), (0, 0, high + 0.34)], 0.008, brass)
    place([slab([(0.07 * math.cos(a), 0.07 * math.sin(a)) for a in np.linspace(0, math.tau, 24, endpoint=False)], 0.02, paint(prop["color"], 0.4, kind="varnish"), 0.004)], (0, -0.075, 0.92))


def chair(prop, island, rng):
    """A carved seat of the council; its tall back is on the outer side and carries a crest of its own."""
    i = prop["nth"]
    wood = paint(blend(0x8A5A3E, (0x6A4030, 0xA87850, 0x5E3E34)[i % 3], 0.4), 0.5, kind="post")
    gold = paint(GOLD, 0.34, 0.9)
    seat = 15 * U
    parts = [box((0, 0, 0.03), (0.86, 0.86, 0.06), paint(0xB4A6B6, 0.85, kind="stone"), 0.012)]
    parts += [box((x * 0.34, y * 0.34, seat / 2 + 0.03), (0.09, 0.09, seat), wood, 0.012) for x in (-1, 1) for y in (-1, 1)]
    parts += [box((0, 0, seat - 0.02), (0.78, 0.78, 0.09), wood, 0.014), box((0, 0, 0.2), (0.66, 0.66, 0.05), wood, 0.01)]
    pad = ball((0, 0, 0), 1, paint(prop["color"], 0.9, kind="cloth"), 4)
    pad.scale = (0.34, 0.34, 0.075)
    pad.location = (0, 0.02, seat + 0.05)
    parts.append(pad)
    # The back stands at +y, then the whole chair is turned to face the middle.
    top = 46 * U
    crest = [(math.cos(a), math.sin(a)) for a in np.linspace(0, math.pi, 13)]
    rise = (0.16, 0.3, 0.1, 0.24)[i % 4]
    outline = [(-0.39, 0.42), (0.39, 0.42)] + [(0.39 * x, top - rise + rise * y ** (0.6 + 0.35 * (i % 3))) for x, y in crest]
    back = slab(outline, 0.09, wood, 0.012)
    back.location = (0, 0.37, 0)
    inner = slab([(x * 0.74, 0.5 + (z - 0.42) * 0.78) for x, z in outline], 0.03, paint(prop["color"], 0.9, kind="cloth"), 0.008)
    inner.location = (0, 0.318, 0)
    parts += [back, inner]
    for x in (-0.36, 0.36):
        parts += [box((x, -0.02, seat + 0.24), (0.08, 0.72, 0.06), wood, 0.014), box((x, -0.32, seat + 0.12), (0.06, 0.06, 0.22), wood, 0.01), ball((x, -0.38, seat + 0.25), 0.05, gold, 3)]
        parts.append(place([turned([(0.035, 0), (0.05, 0.04), (0.02, 0.08), (0.032, 0.12), (0.0, 0.17)], gold, 16)], (x, 0.37, top - rise))[0])
    sides = 3 + i
    star = [((0.1 if k % 2 == 0 else 0.055) * math.sin(k * math.pi / sides), (0.1 if k % 2 == 0 else 0.055) * math.cos(k * math.pi / sides)) for k in range(sides * 2)]
    badge = slab(star, 0.03, gold, 0.004)
    badge.location = (0, 0.3, top - 0.1 - rise * 0.35)
    parts.append(badge)
    bpy.context.view_layer.update()
    ox, oy = prop["x"] - prop["circle"]["x"], prop["circle"]["y"] - prop["y"]
    place(parts, turn=(0, 0, math.degrees(math.atan2(oy, ox)) - 90))


def relay(prop, island, rng):
    """A stone hut of radio gear: one carries a dish, the other a lattice mast with panels."""
    high, top = 32 * U, 70 * U
    masonry_blocks(1.0, 1.0, 0, high, 0x8E9CA6, rng, 0.136)
    box((0, 0, high + 0.03), (1.1, 1.1, 0.06), paint(0x59636C, 0.7, kind="stone"), 0.012)
    steel, dark = paint(0x9AA6AE, 0.4, 0.85), paint(0x2C343C, 0.5, 0.6)
    box((0, -0.505, 0.36), (0.36, 0.04, 0.62), paint(blend(prop["color"], 0x4A4A50, 0.35), 0.55, kind="varnish"), 0.008)
    box((0.12, -0.53, 0.36), (0.03, 0.03, 0.06), steel, 0.004)
    bricks([((0.505, 0.05, 0.3 + k * 0.06), (0.03, 0.44, 0.03)) for k in range(6)], dark, 0.003)
    glow = paint(prop["color"], 0.4, 0, 3.0)
    if prop["x"] < 20:
        limbs([((0, 0, high), (0, 0, top - 0.12), 0.05, 0.04)], steel, 14)
        way = (Vector((0.75, -0.2, 0)) + Vector((0, 0, 0.75))).normalized()
        spin = Matrix.Translation((0, 0, top)) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4()
        dish = [turned([(0.01 + 0.5 * t, 0.17 * t * t) for t in np.linspace(0, 1, 16)] + [(0.52, 0.18), (0.5, 0.155)] + [(0.49 * t, 0.16 * t * t - 0.02) for t in np.linspace(1, 0.02, 14)], paint(0xE4E8E8, 0.45, kind="plaster"), 56)]
        dish.append(limbs([((0.45 * math.cos(a), 0.45 * math.sin(a), 0.14), (0, 0, 0.42), 0.01, 0.01) for a in (0.3, 2.4, 4.5)], steel))
        dish.append(drum((0, 0, 0.42), 0.045, 0.09, glow, sides=20))
        for part in dish:
            part.matrix_world = spin @ part.matrix_world
    else:
        bars, half = [], 0.15
        tall = top + 0.35
        for a in range(3):
            c, s = math.cos(a * math.tau / 3), math.sin(a * math.tau / 3)
            d, e = math.cos((a + 1) * math.tau / 3), math.sin((a + 1) * math.tau / 3)
            bars.append(((c * half, s * half, high), (c * half * 0.5, s * half * 0.5, tall)))
            for k in range(6):
                z0, z1 = high + (tall - high) * k / 6, high + (tall - high) * (k + 1) / 6
                w0, w1 = half * (1 - k / 12), half * (1 - (k + 1) / 12)
                bars += [((c * w0, s * w0, z0), (d * w1, e * w1, z1)), ((c * w0, s * w0, z0), (d * w0, e * w0, z0))]
        rods(bars, 0.012, steel)
        for a in range(3):
            place([box((0, -0.24, 0), (0.17, 0.05, 0.46), paint(0xE8E6E0, 0.45, kind="plaster"), 0.01), box((0, -0.17, 0), (0.03, 0.12, 0.03), dark, 0.004)], (0, 0, top + 0.02), (0, 0, 45 + a * 120))
        ball((0, 0, tall + 0.05), 0.055, glow, 3)


def coral_fan(prop, island, rng):
    """Coral washed up and grown together, each with its own habit: antlers, a lattice fan or tubes."""
    kind = int(prop["x"] * 10 + prop["y"]) % 3
    color = blend(prop["color"], 0xE0B0A0, 0.12)
    rows = []
    if kind == 2:
        for _ in range(15):
            a, r, high = rng.uniform(0, math.tau), rng.uniform(0.02, 0.24), rng.uniform(0.35, 0.95)
            out = Vector((math.cos(a), math.sin(a), 0))
            foot, tip = out * r * 0.5, out * (r + 0.12) + Vector((0, 0, high))
            wide = rng.uniform(0.045, 0.075)
            parts = [turned([(0.6, 0), (0.75, 0.3), (0.9, 0.7), (1.08, 0.95), (1.1, 1.0), (0.85, 1.0), (0.7, 0.85)], paint(blend(color, 0xFFFFFF, rng.uniform(0, 0.2)), 0.75, kind="wax"), 18)]
            spin = (tip - foot).to_track_quat("Z", "Y").to_matrix().to_4x4()
            for part in parts:
                part.matrix_world = Matrix.Translation(foot) @ spin @ Matrix.Diagonal((wide, wide, (tip - foot).length, 1))
    else:
        def grow(at, way, long, thick, depth):
            to = at + way * long
            rows.append((tuple(at), tuple(to), thick, thick * 0.8))
            if depth == 0:
                return
            for turn in ((-0.5, 0.05, 0.52) if kind == 1 else (-0.55, 0.45)):
                swing = way + RIGHT * (turn + rng.uniform(-0.12, 0.12)) + Vector((0.71, -0.71, 0)) * rng.uniform(-0.5, 0.5) * (0.35 if kind == 1 else 1)
                grow(to, swing.normalized(), long * rng.uniform(0.7, 0.84), thick * 0.76, depth - 1)

        for lean in (-0.6, -0.1, 0.45) if kind == 1 else (-0.7, -0.3, 0.1, 0.5, 0.85):
            grow(Vector((lean * 0.12, 0, 0)), (Vector((0, 0, 1)) + RIGHT * lean + Vector((0.5, -0.5, 0)) * rng.uniform(-0.4, 0.4)).normalized(), 0.3 if kind == 1 else 0.26, 0.05 if kind == 1 else 0.06, 4)
        limbs(rows, paint(color, 0.75, kind="wax"))
        for a, b, _, thick in rows:
            if thick < 0.023:
                ball(b, thick * 1.05, paint(blend(color, 0xFFF4EC, 0.45), 0.7, kind="wax"), 1)
    stone((0, 0, 0.0), 0.22, 0xB8A890, rng.randrange(99), (1.2, 1.1, 0.5), 4)


def parasol(prop, island, rng):
    umbrella(prop["color"])
    if prop["x"] < 20:
        crate((-0.52, 0.28, 0.11), 0.2, 24)
    else:
        ball((0.55, -0.24, 0.11), 0.11, paint(0xF0E8D8, 0.4, kind="varnish"), 4)
        for a in (0, 60, 120):
            torus((0.55, -0.24, 0.11), 0.109, 0.006, paint(prop["color"], 0.4), (90, 0, a))
    return 0.88


GATES = {"mint": (0xEBD3AC, 0xD9A441), "signing": (0xD8B084, 0xB2503C), "council": (0xCDBFCB, 0x6E5890), "reef": (0x5F8FB5, 0xF0C840)}


def gate_pier(prop, island, rng):
    color, _ = GATES[island]
    high = prop.get("height", 70) * U
    foot = 8 * U
    masonry_blocks(0.54, 0.54, 0, foot * 0.6, blend(color, 0x7A6E68, 0.25), rng, 0.13)
    masonry_blocks(0.46, 0.46, foot * 0.6, foot, color, rng, 0.09)
    if island == "council":
        around = np.linspace(0, math.tau, 96, endpoint=False)
        cut = 0.93 + 0.07 * np.abs(np.sin(around * 8)) ** 0.6
        skin([[(0.17 * k * (1 - 0.1 * t) * math.cos(a), 0.17 * k * (1 - 0.1 * t) * math.sin(a), foot + (high - 0.5 - foot) * t) for a, k in zip(around, cut)] for t in np.linspace(0, 1, 20)], paint(color, 0.78, kind="stone"))
        turned([(0.2, foot), (0.215, foot + 0.04), (0.18, foot + 0.09)], paint(color, 0.8, kind="stone"), 40)
    else:
        masonry_blocks(0.35, 0.35, foot, high - 0.5, color, rng, 0.2 if island != "reef" else 0.3)
        if island == "reef":
            for z in np.arange(0.7, high - 0.7, 0.62):
                box((0, 0, z), (0.375, 0.375, 0.05), paint(GATES[island][1], 0.4, 0.9), 0.008)
        elif island == "signing":
            for z in np.arange(0.45, high - 0.6, 0.4):
                box((0, 0, z), (0.37, 0.37, 0.05), paint(0xA85A44, 0.85, kind="stone"), 0.008)
    turned([(0.19, high - 0.52), (0.2, high - 0.46), (0.25, high - 0.36), (0.25, high - 0.31), (0.0, high - 0.31)], paint(blend(color, 0xFFFFFF, 0.15), 0.8, kind="stone"), 4 if island != "council" else 40, math.pi / 4)


def gate_beam(prop, island, rng):
    """The lintel in cut stone with its keystone, and a coping of the island's own; the reef's carries the bolt."""
    color, accent = GATES[island]
    wide, high = prop.get("width", 3), prop.get("height", 70) * U
    low = high - 12 * U
    count = max(5, round(wide / 0.42) | 1)
    long = (wide + 0.2) / count
    piles = ([], [])
    for i in range(count):
        if i != count // 2:
            piles[rng.randrange(2)].append(((-(wide + 0.2) / 2 + (i + 0.5) * long, 0, (low + high) / 2), (long - 0.008, 0.46, high - low)))
    for pile, tone in zip(piles, (0, 0.12)):
        if pile:
            bricks(pile, paint(blend(color, 0x7A6A5E, tone), 0.85, kind="stone"), 0.014)
    slab([(-0.12, low - 0.06), (0.12, low - 0.06), (0.17, high + 0.01), (-0.17, high + 0.01)], 0.54, paint(blend(color, 0xFFFFFF, 0.2), 0.8, kind="stone"), 0.014)
    if island == "signing":
        spots = [((-(wide + 0.36) / 2 + (i + 0.5) * 0.16, 0), 0.08) for i in range(int((wide + 0.36) / 0.16))]
        for (x, _), r in spots:
            for s in (-1, 1):
                place([drum((0, 0, 0), r, 0.42, paint(blend(accent, 0xD08050, rng.random() * 0.4), 0.85, kind="tile"), sides=14, turn=(90 + s * 24, 0, 0))], (x, s * 0.17, high + 0.09))
        tube([(-(wide + 0.36) / 2, 0, high + 0.2), ((wide + 0.36) / 2, 0, high + 0.2)], 0.06, paint(accent, 0.85, kind="tile"))
    else:
        cope = paint(blend(color, 0xFFFFFF, 0.12), 0.8, kind="stone") if island != "council" else paint(accent, 0.7, kind="tile")
        box((0, 0, high + 0.035), (wide + 0.36, 0.6, 0.07), cope, 0.016)
        box((0, 0, high + 0.095), (wide + 0.2, 0.44, 0.05), cope, 0.012)
        box((0, -0.235, (low + high) / 2 + 0.03), (wide * 0.94, 0.02, 0.03), paint(accent, 0.36, 0.9), 0.004)
    if island == "mint":
        coin((0, -0.29, (low + high) / 2 + 0.03), 0.13, (90, 0, 0), GOLD)
        for s in (-1, 1):
            ball((s * (wide / 2), 0, high + 0.22), 0.11, paint(blend(color, 0xFFFFFF, 0.1), 0.8, kind="stone"), 4)
    if island == "council":
        for s in (-1, 0, 1):
            place([turned([(0.07, 0), (0.09, 0.06), (0.04, 0.1), (0.075, 0.18), (0.0, 0.34)], paint(GOLD, 0.34, 0.9), 20)], (s * wide / 2, 0, high + 0.11))
    if prop.get("bolt"):
        box((0, 0, high + 0.2), (0.68, 0.4, 0.2), paint(0x8A7A5A, 0.4, 0.9), 0.02)
        shape = [((u * 1.1), high + (13 + (v - 0.5) * 78 + 39) * U) for u, v in ((0.12, 1), (-0.5, 0.42), (-0.06, 0.42), (-0.24, 0), (0.52, 0.6), (0.08, 0.6), (0.42, 1))]
        slab([(x * 1.12, z) for x, z in shape], 0.12, paint(0xA8782C, 0.35, 0.95), 0.012)
        slab(shape, 0.17, paint(0xFFD23C, 0.35, 0.0, 0.9), 0.01)


BUILDERS = {
    "palm": palm, "tree": tree, "pine": cone_tree, "cypress": cypress, "lamp": lamp, "rock": rock, "boulder": rock, "crates": crates, "buoy": buoy,
    "rowboat": rowboat, "stack": stack, "coral": coral_head, "lighthouse": lighthouse, "kiosk": kiosk, "fountain": fountain, "quill": quill, "statue": statue,
    "bell": bell, "telescope": telescope, "semaphore": semaphore, "umbrella": parasol, "hut": hut, "coins": coins, "table": table, "beacon": beacon,
    "chair": chair, "banner": banner, "relay": relay, "coralFan": coral_fan,
}
# What lies flat on the ground and is painted into its picture instead.
FLAT = {"flowers", "starfish"}


def fresh(build):
    """Runs `build` and returns what it left in the scene, with what it returned."""
    old = set(bpy.data.objects)
    for part in old:
        part["old"] = True
    told = build()
    return [part for part in bpy.data.objects if part not in old], told


def raise_prop(prop, piece, island):
    """Builds one piece of a prop at the origin and returns its parts."""
    rng = random.Random(prop["i"] * 97 + sum(map(ord, island)))
    if prop["kind"] == "gate":
        parts, _ = fresh(lambda: (gate_pier if piece < 2 else gate_beam)(prop, island, random.Random(rng.random() + piece)))
        return parts
    parts, told = fresh(lambda: BUILDERS[prop["kind"]](prop, island, rng))
    size, tilt = told if isinstance(told, tuple) else (told or 1.0, (0, 0, 0))
    bpy.context.view_layer.update()
    return place(parts, (0, 0, 0), tilt, size)
