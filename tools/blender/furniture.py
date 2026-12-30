"""Furniture too soft or too leafy for the game's flat shapes, modelled at the same size, place and colour.

Heights come from interiorArt.ts, in its art pixels; everything else is in tiles, in the piece's own frame: `a` runs along
it and `b` from the wall it backs onto to its front.
"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector, noise

import kit
from nature import leaves
from upholstery import TALL, look

BED, SOFA_SEAT, SOFA_BACK, POT, LAMP = 12, 10, 38, 18, 62
TULSI_SOIL = 43
# The drawings give a bushy plant more free-hand shapes than this, and an upright one fewer than that.
BUSHY, UPRIGHT = 24, 15
WHITE = 0xF4F0E8


class Frame:
    """Where a piece stands: which wall it backs onto, and its span along and out from that wall."""

    def __init__(self, piece, room, bed=False):
        c, r, w, d = (piece[k] for k in ("c", "r", "w", "d"))
        east = c != 1 and c + w == room["w"] - 1
        if bed:
            self.side = "n" if d >= w else "w"
        elif w != d:
            self.side = "n" if w > d else "e" if east else "w"
        else:
            self.side = "n" if r == 1 else "w" if c == 1 else "e" if east else "n"
        if self.side == "n":
            self.a0, self.a1, self.b0, self.b1 = c, c + w, r, r + d
        else:
            self.a0, self.a1 = r, r + d
            self.b0, self.b1 = (c, c + w) if self.side == "w" else (-(c + w), -c)

    def at(self, a, b, z):
        """A point of the piece in Blender's axes."""
        x, y = {"n": (a, b), "w": (b, a), "e": (-b, a)}[self.side]
        return (x, -y, z)


def power(v, e):
    return math.copysign(abs(v) ** e, v)


def soft(frame, a, b, z, color, finish="fabric", square=0.3, crown=0.0, rumple=0.008, seed=0.0, fine=30):
    """A stuffed block: rounded at the edges, fuller in the middle by `crown`, and a little uneven."""
    (a0, a1), (b0, b1), (z0, z1) = a, b, z
    middle, half = ((a0 + a1) / 2, (b0 + b1) / 2, (z0 + z1) / 2), ((a1 - a0) / 2, (b1 - b0) / 2, (z1 - z0) / 2)
    rows = []
    for i in range(fine + 1):
        up = -math.pi / 2 + math.pi * i / fine
        row = []
        for j in range(fine * 2):
            turn = math.tau * j / (fine * 2)
            u = power(math.cos(up), square) * power(math.cos(turn), square)
            v = power(math.cos(up), square) * power(math.sin(turn), square)
            w = power(math.sin(up), 0.55)
            full = 1 + crown * (1 - u * u) * (1 - v * v)
            p = [middle[0] + half[0] * u, middle[1] + half[1] * v, middle[2] + half[2] * w * full]
            n = noise.noise(Vector((p[0] * 4 + seed, p[1] * 4, p[2] * 5))) + 0.5 * noise.noise(Vector((p[0] * 11 + seed, p[1] * 11, p[2] * 9)))
            row.append(frame.at(p[0] + n * rumple * u, p[1] + n * rumple * v, max(0.004, p[2] + n * rumple * w)))
        rows.append(row)
    return kit.skin(rows, look.material((finish, False), color))


def draped(frame, a, b, top, drop, color, seed):
    """A blanket lying on a mattress and hanging over its sides and foot, in folds."""
    (a0, a1), (b0, b1) = a, b
    long, deep = b1 - b0, a1 - a0

    def over(s, reach):
        """How far out and down cloth is, `s` past the middle of a span that ends at `reach`."""
        past = abs(s) - (reach - 0.03)
        if past <= 0:
            return s, 0.0
        bend = min(past / 0.05, math.pi / 2)
        out = reach - 0.03 + 0.032 * math.sin(bend)
        return math.copysign(out, s), 0.032 * (1 - math.cos(bend)) + max(0.0, past - 0.05 * math.pi / 2)

    rows = []
    across, along = 64, 72
    for i in range(along + 1):
        t = i / along * (long + drop)
        row = []
        for j in range(across + 1):
            s = (j / across - 0.5) * (deep + 2 * drop)
            u, down = over(s, deep / 2)
            v, low = over(t, long)
            fall = max(down, low)
            hang = min(1.0, fall / drop)
            fold = 0.018 * hang * math.sin((t if down >= low else s) * 26 + 2 * noise.noise(Vector((t * 3, s * 3, seed))))
            lump = 0.014 * noise.noise(Vector((t * 3.5, s * 3.5, seed))) + 0.007 * noise.noise(Vector((t * 9, s * 8, seed + 4)))
            z = top - fall + lump * (1 - hang)
            row.append(frame.at((a0 + a1) / 2 + u + (math.copysign(fold, s) if down >= low else 0), b0 + v + (fold if low > down else 0), max(0.02, z)))
        rows.append(row)
    return kit.skin(rows, look.material(("quilt", False), color), closed=False)


def area(pts):
    total = Vector((0, 0, 0))
    for i in range(1, len(pts) - 1):
        total += (Vector(pts[i]) - Vector(pts[0])).cross(Vector(pts[i + 1]) - Vector(pts[0]))
    return total.length / 2


def colours(shapes, low, high):
    """The colours of upright faces between two heights, by how much of the piece they cover."""
    seen = {}
    for s in shapes:
        if s["kind"] != "face" or s["alpha"] < 0.95:
            continue
        zs = [p[2] * TALL for p in s["pts"]]
        if min(zs) >= low - 0.5 and max(zs) <= high + 0.5 and max(zs) - min(zs) > 1:
            seen[s["color"]] = seen.get(s["color"], 0) + area(s["pts"])
    return sorted(seen, key=seen.get, reverse=True) or [0x8A7A70]


def corners_of(parts):
    # Blender works out where a new object stands only when asked.
    bpy.context.view_layer.update()
    return [tuple(p.matrix_world @ Vector(c)) for p in parts for c in p.bound_box]


def heights(shape):
    pts = shape.get("pts") if shape["kind"] == "face" else (shape["a"], shape["b"]) if shape["kind"] == "rod" else (shape["at"],)
    return min(p[2] for p in pts) * TALL, max(p[2] for p in pts) * TALL


def bed(piece, room):
    f = Frame(piece, room, bed=True)
    a0, a1, b0, b1 = f.a0 + 0.08, f.a1 - 0.08, f.b0 + 0.04, f.b1 - 0.08
    seed = room["seed"] + piece["i"] * 0.7
    fold = b0 + (b1 - b0) * 0.42
    blanket = colours([s for s in piece["shapes"] if heights(s)[0] > BED - 3 and heights(s)[1] < BED + 10.5], BED - 2, BED + 10)
    blanket = next((c for c in blanket if max(c >> 16, c >> 8 & 255, c & 255) - min(c >> 16, c >> 8 & 255, c & 255) > 40), blanket[0])
    top = (BED + 8) / TALL
    parts = [soft(f, (a0 + 0.03, a1 - 0.03), (b0 + 0.11, b1 - 0.02), (BED / TALL - 0.02, top), WHITE, "linen", 0.16, rumple=0.004, seed=seed)]
    count = 2 if a1 - a0 > 1.2 else 1
    wide = (a1 - a0 - 0.14) / count
    for i in range(count):
        a = a0 + 0.07 + i * wide
        parts.append(soft(f, (a + 0.02, a + wide - 0.02), (b0 + 0.14, b0 + 0.47), (top - 0.03, top + 0.15), 0xFBF8F2, "linen", 0.5, 0.35, 0.02, seed + i * 5))
    parts.append(draped(f, (a0 - 0.005, a1 + 0.005), (fold, b1 + 0.005), top + 0.035, 0.2, blanket, seed))
    parts.append(soft(f, (a0 + 0.0, a1 - 0.0), (fold - 0.03, fold + 0.15), (top + 0.0, top + 0.075), 0xFAF6EE, "linen", 0.3, 0.1, 0.012, seed + 9))
    return parts, [s for s in piece["shapes"] if heights(s)[1] <= BED + 0.2 or heights(s)[1] > BED + 15]


def sofa(piece, room):
    f = Frame(piece, room)
    a0, a1, b0, b1 = f.a0 + 0.06, f.a1 - 0.06, f.b0 + 0.06, f.b1 - 0.1
    shades = colours(piece["shapes"], 0, SOFA_BACK)
    color = shades[0]
    accent = colours([s for s in piece["shapes"] if s["kind"] == "face" and heights(s)[0] >= SOFA_SEAT + 7.5], SOFA_SEAT + 7.5, SOFA_SEAT + 21.5)[-1]
    seed = room["seed"] + piece["i"] * 1.3
    seat, back = SOFA_SEAT / TALL, SOFA_BACK / TALL
    parts = [
        soft(f, (a0, a1), (b0, b0 + 0.25), (0.05, back), color, square=0.18, seed=seed),
        soft(f, (a0 + 0.1, a1 - 0.1), (b0 + 0.15, b1 - 0.01), (0.05, seat), color, square=0.12, rumple=0.003, seed=seed + 2),
    ]
    for a in (a0, a1 - 0.17):
        parts.append(soft(f, (a, a + 0.17), (b0 + 0.04, b1 + 0.01), (0.05, 0.68), color, square=0.28, crown=0.06, seed=seed + a))
    count = max(1, round(a1 - a0))
    wide = (a1 - a0 - 0.32) / count
    for i in range(count):
        a = a0 + 0.16 + i * wide
        parts.append(soft(f, (a + 0.004, a + wide - 0.004), (b0 + 0.22, b1 + 0.01), (seat - 0.02, seat + 0.21), color, square=0.24, crown=0.22, rumple=0.014, seed=seed + i * 3))
        parts.append(soft(f, (a + 0.008, a + wide - 0.008), (b0 + 0.17, b0 + 0.37), (seat + 0.17, back + 0.06), color, square=0.32, crown=0.1, rumple=0.018, seed=seed + 20 + i * 3))
    throw = soft(f, (a0 + 0.2, a0 + 0.52), (b0 + 0.35, b0 + 0.49), (seat + 0.18, seat + 0.5), accent, square=0.45, crown=0.3, rumple=0.012, seed=seed + 40)
    parts.append(throw)
    dark = look.material(("wood", False), 0x4A3226)
    for a in (a0 + 0.08, a1 - 0.08):
        for b in (b0 + 0.08, b1 - 0.07):
            parts.append(kit.drum(f.at(a, b, 0.035), 0.018, 0.07, dark, top=0.028, sides=16))
    return parts, []


def hospital_bed(piece, room):
    f = Frame(piece, room, bed=True)
    a0, a1, b0, b1 = f.a0 + 0.14, f.a1 - 0.14, f.b0 + 0.06, f.b1 - 0.1
    seed = room["seed"] + piece["i"]
    fold = b0 + (b1 - b0) * 0.4
    top = 24 / TALL
    parts = [
        soft(f, (a0 + 0.02, a1 - 0.02), (b0 + 0.08, b1 - 0.03), (17.5 / TALL, top), WHITE, "linen", 0.16, rumple=0.003, seed=seed),
        soft(f, (a0 + 0.05, a1 - 0.05), (b0 + 0.1, b0 + 0.44), (top - 0.02, top + 0.14), 0xFBF8F2, "linen", 0.5, 0.3, 0.016, seed),
        draped(f, (a0 + 0.012, a1 - 0.012), (fold, b1 - 0.09), top + 0.03, 0.1, 0x9CC4E4, seed),
        soft(f, (a0 + 0.01, a1 - 0.01), (fold - 0.02, fold + 0.12), (top, top + 0.06), 0xFAF6EE, "linen", 0.3, 0.1, 0.01, seed + 9),
    ]

    def bedding(s):
        low, high = heights(s)
        return s["kind"] == "face" and 15.5 <= low and high <= 29.5 and s["color"] != 0xC8CCD4 and area(s["pts"]) > 0.03
    return parts, [s for s in piece["shapes"] if not bedding(s)]


def zafu(piece, room):
    """A round sitting cushion, pleated, on a square one."""
    f = Frame(piece, room)
    am, bm = (f.a0 + f.a1) / 2, f.b0 + 0.54
    flat = colours(piece["shapes"], 0.4, 5.5)[0]
    round_ = colours(piece["shapes"], 4.5, 10.5)[0]
    seed = room["seed"] + piece["i"]
    parts = [soft(f, (am - 0.37, am + 0.37), (bm - 0.37, bm + 0.37), (0.012, 0.13), flat, square=0.28, crown=0.15, rumple=0.008, seed=seed)]
    rows, turns = [], 120
    for i in range(25):
        up = -math.pi / 2 + math.pi * i / 24
        out, z = 0.3 * math.cos(up) ** 0.55 if abs(up) < math.pi / 2 - 1e-6 else 0.0, 0.24 + 0.115 * math.sin(up)
        z -= 0.035 * math.exp(-(out / 0.07) ** 2) * (1 if up > 0 else 0)
        rows.append([f.at(am + out * math.cos(j * math.tau / turns) * (1 + 0.018 * math.cos(j * math.tau / 5)), bm + out * math.sin(j * math.tau / turns) * (1 + 0.018 * math.cos(j * math.tau / 5)), z) for j in range(turns)])
    parts.append(kit.skin(rows, look.material(("fabric", False), round_)))
    parts.append(kit.ball(f.at(am, bm, 0.325), 0.022, look.material(("fabric", False), flat), 3, (1, 1, 0.6)))
    return parts, [s for s in piece["shapes"] if heights(s)[1] <= 0.8]


def blade(root, turn, long, wide, lean, droop, made, rows=12, fold=0.25, twist=0.0):
    """One long leaf, leaving its root at `lean` from upright and bending over by `droop`, both in degrees."""
    grid, at, tilt = [], Vector(root), math.radians(lean)
    out, side = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    for i in range(rows + 1):
        t = i / rows
        way = out * math.sin(tilt) + Vector((0, 0, 1)) * math.cos(tilt)
        up = way.cross(side)
        half = wide / 2 * (math.sin(math.pi * min(1, 0.08 + t * 0.92)) ** 0.7)
        across = side * math.cos(twist * t) + up * math.sin(twist * t)
        grid.append([tuple(at - across * half - up * half * -fold), tuple(at), tuple(at + across * half - up * half * -fold)])
        at = at + way * (long / rows)
        tilt += math.radians(droop) / rows
    return kit.skin(grid, made, closed=False)


def plant(piece, room):
    """A house plant in the pot the game drew: arching, upright or bushy like the drawing, each with leaves of its own."""
    rng = random.Random(room["seed"] * 131 + piece["i"])
    x, y, z = piece["c"] + piece["w"] / 2, -(piece["r"] + piece["d"] / 2), POT / TALL
    sprigs = sum(s["kind"] == "sticker" for s in piece["shapes"])
    parts = [kit.drum((x, y, z - 0.02), 0.19, 0.03, look.material(("pile", False), 0x4A3426))]

    def leaf(color):
        return look.material(("leaf", False), color)
    if sprigs > BUSHY:
        bark = look.material(("wood", False), 0x7A5F48)
        spots = []
        for _ in range(rng.choice((1, 3))):
            foot = Vector((x + rng.uniform(-0.04, 0.04), y + rng.uniform(-0.04, 0.04), z - 0.02))
            head = foot + Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), rng.uniform(0.35, 0.5)))
            parts.append(kit.tube([foot, (foot + head) / 2 + Vector((rng.uniform(-0.03, 0.03), 0, 0)), head], 0.014, bark))
            for _ in range(9):
                way = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.5, 0.8))).normalized()
                tip = head + way * rng.uniform(0.14, 0.3)
                parts.append(kit.tube([head - Vector((0, 0, rng.uniform(0, 0.15))), (head + tip) / 2, tip], 0.005, bark))
                spots += [(tuple(head.lerp(tip, rng.uniform(0.45, 1.15)) + Vector([rng.gauss(0, 0.035) for _ in range(3)])), tuple(way)) for _ in range(34)]
        parts.append(leaves(spots, rng.choice((0.045, 0.06)), rng.choice((0x3F6F35, 0x54803C, 0x2F6038)), rng.randrange(999)))
    elif sprigs < UPRIGHT:
        body, edge = rng.choice(((0x4A6E48, 0xC8BC6A), (0x55806A, 0x9DB88A)))
        for _ in range(17):
            a, r = rng.uniform(0, math.tau), rng.uniform(0.01, 0.1)
            root = (x + math.cos(a) * r, y + math.sin(a) * r, z - 0.02)
            long, wide, lean, spin = rng.uniform(0.5, 1.0), rng.uniform(0.06, 0.085), rng.uniform(1, 13), rng.uniform(-0.6, 0.6)
            parts.append(blade(root, a, long, wide * 1.2, lean, 3, leaf(edge), 14, 0.3, spin))
            parts.append(blade((root[0] + 0.004, root[1] - 0.004, root[2] + 0.003), a, long * 0.98, wide * 0.86, lean, 3, leaf(body), 14, 0.36, spin))
    else:
        lily = rng.random() < 0.5
        for i in range(30 if lily else 44):
            a, r = i * 2.399 + rng.uniform(-0.2, 0.2), rng.uniform(0, 0.07)
            root = (x + math.cos(a) * r, y + math.sin(a) * r, z - 0.02)
            color = rng.choice((0x3A6E3C, 0x4A8246, 0x2F6236) if lily else (0x6A9444, 0x557F3A, 0x7FA552))
            parts.append(blade(root, a, rng.uniform(0.42, 0.78), rng.uniform(0.11, 0.16) if lily else rng.uniform(0.035, 0.055), rng.uniform(4, 34), rng.uniform(55, 105), leaf(color), 14, 0.22, rng.uniform(-0.3, 0.3)))
        for _ in range(3 if lily else 0):
            a = rng.uniform(0, math.tau)
            top = Vector((x + math.cos(a) * 0.12, y + math.sin(a) * 0.12, z + rng.uniform(0.62, 0.78)))
            parts.append(kit.tube([(x, y, z), (x + math.cos(a) * 0.05, y + math.sin(a) * 0.05, z + 0.35), top], 0.006, leaf(0x6A9444)))
            parts.append(blade(tuple(top), a, 0.17, 0.1, 10, 40, leaf(0xF4F4EA), 10, 0.5))
            parts.append(kit.ball(tuple(top + Vector((0.012, -0.012, 0.06))), 0.014, leaf(0xE8DFA0), 2, (1, 1, 3)))
    return parts, [s for s in piece["shapes"] if s["kind"] == "face" and heights(s)[1] <= POT + 0.5]


def tulsi(piece, room):
    """Holy basil in its shrine, with small leaves and purple flower spikes."""
    rng = random.Random(room["seed"])
    x, y, z = piece["c"] + piece["w"] / 2, -(piece["r"] + piece["d"] / 2), TULSI_SOIL / TALL
    stem = look.material(("wood", False), 0x6A4A48)
    bloom = look.material(("leaf", False), 0x8A5A8E)
    parts, spots = [], []
    for i in range(9):
        a = i * 2.399
        tip = Vector((x + math.cos(a) * rng.uniform(0.08, 0.24), y + math.sin(a) * rng.uniform(0.08, 0.24), z + rng.uniform(0.42, 0.68)))
        foot = Vector((x + math.cos(a) * 0.03, y + math.sin(a) * 0.03, z))
        parts.append(kit.tube([foot, foot.lerp(tip, 0.5) + Vector((0, 0, 0.06)), tip], 0.008, stem))
        for _ in range(80):
            t = rng.uniform(0.3, 1)
            spots.append((tuple(foot.lerp(tip, t) + Vector([rng.gauss(0, 0.05) for _ in range(3)])), (math.cos(a), math.sin(a), 0.4)))
        parts.append(kit.tube([tip, tip + Vector((0, 0, 0.16))], 0.004, stem, smooth=False))
        parts += [kit.ball(tuple(tip + Vector((0, 0, 0.03 + 0.018 * k))), 0.012 - k * 0.001, bloom, 1, (1, 1, 0.6)) for k in range(8)]
    parts.append(leaves(spots, 0.034, 0x4F7A3C, room["seed"]))

    def leafy(s):
        # The drawing's own sprigs: free-hand discs and stems over the soil.
        return s["kind"] != "face" and heights(s)[0] > TULSI_SOIL - 1 and s["color"] != 0xB8483A
    return parts, [s for s in piece["shapes"] if not leafy(s)]


def lamp(piece, room):
    """The floor lamp's cloth shade, lit from inside; its foot and pole stay as drawn."""
    x, y = piece["c"] + piece["w"] / 2, -(piece["r"] + piece["d"] / 2)
    color = colours(piece["shapes"], LAMP, LAMP + 18)[0]
    rows = [[(x + r * math.cos(j * math.tau / 64), y + r * math.sin(j * math.tau / 64), z / TALL) for j in range(64)] for r, z in ((0.222, LAMP), (0.13, LAMP + 18), (0.126, LAMP + 18), (0.218, LAMP))]
    trim = look.material(("fabric", False), 0x8A6A48)
    parts = [kit.skin(rows, look.material(("shade", False), color)), kit.torus((x, y, LAMP / TALL), 0.221, 0.006, trim), kit.torus((x, y, (LAMP + 18) / TALL), 0.129, 0.005, trim)]
    return parts, [s for s in piece["shapes"] if heights(s)[0] < LAMP - 1]


def lantern(piece, room):
    """The temple's paper lantern: thin paper stretched over bamboo hoops, lit from inside."""
    paper = next(s for s in piece["shapes"] if s["kind"] == "sticker")
    x, y, middle = paper["at"][0], -paper["at"][1], paper["at"][2]
    wide, high = (max(p[i] for p in paper["pts"]) for i in (0, 1))
    hoops, steps = 11, 8
    rows = []
    for i in range(hoops * steps + 1):
        at = -0.94 + 1.88 * i / (hoops * steps)
        # The paper sinks a little between two hoops.
        r = wide * math.sqrt(1 - at * at) * (1 - 0.035 * math.sin(math.pi * (i % steps) / steps))
        rows.append([(x + r * math.cos(j * math.tau / 64), y + r * math.sin(j * math.tau / 64), middle + high * at) for j in range(64)])
    hoop = look.material(("fabric", False), 0x9A7A4E)
    parts = [kit.skin(rows, look.material(("shade", False), paper["color"]))]
    for i in range(1, hoops):
        at = -0.94 + 1.88 * i / hoops
        parts.append(kit.torus((x, y, middle + high * at), wide * math.sqrt(1 - at * at), 0.0028, hoop))
    return parts, [s for s in piece["shapes"] if s["kind"] != "sticker"]


def build(piece, room):
    """The modelled parts of a piece, their corners, and those of its drawn shapes that still stand."""
    kind, where = piece["piece"], room["room"]
    maker = {"bed": bed, "sofa": sofa, "hospitalBed": hospital_bed, "cushion": zafu, "plant": tulsi if where == "mandir" else plant}.get(kind)
    if kind == "lamp" and where not in ("temple", "mandir"):
        maker = lamp
    if kind == "lamp" and where == "temple":
        maker = lantern
    if maker is None:
        return [], [], piece["shapes"]
    parts, left = maker(piece, room)
    return parts, corners_of(parts), left
