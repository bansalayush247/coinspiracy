"""Bakes what the people of the 3D street wear over their robes and carry: scarves, chains, bags, a book, a phone, boards.

Run: Blender -b --factory-startup --python-exit-code 1 -P tools/blender/worn.py -- [names]

What is held is made where it is while it is carried, and then moved back with the arm to where the arm rests, since that
is how the bones of `rig.py` want it. How each arm carries has to agree with `carried` in apps/client/src/drive/figure.ts.
"""
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from mathutils import Matrix

import kit
import rig
import sculpt

BONES = (*rig.BONES, "kitA", "kitB", "kitC")
SMALL, LARGE = (5200, 1300, 300), (7000, 1700, 380)
# From the neck down over a cape: how far out it lies ahead, and how high.
AHEAD = np.array(((0.095, 1.56), (0.135, 1.51), (0.172, 1.44), (0.203, 1.35), (0.226, 1.25), (0.246, 1.14), (0.262, 1.03), (0.27, 0.95), (0.262, 0.86), (0.28, 0.7)))
# The names of colours that stand for slots while a thing is made.
STUFF = {}


def stuff(slot, **more):
    """A material whose faces go to a slot; each has a grey of its own to be told apart by."""
    made = kit.paint(0x101010 * (len(STUFF) + 1), **more)
    STUFF[made.name] = slot
    return made


def pieces(parts, bones):
    return [piece for part in parts for piece in sculpt.grab(part, lambda name: STUFF[name], bones)]


# ---- Arms ----


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def turn_from(a, b):
    """The shortest turn from one direction to another."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), float(a @ b)
    k = np.array(((0, -v[2], v[1]), (v[2], 0, -v[0]), (-v[1], v[0], 0)))
    return np.eye(3) + k + k @ k / (1 + c)


def frame(fingers, palm):
    f = unit(fingers)
    p = unit(np.asarray(palm, float) - f * (np.asarray(palm, float) @ f))
    return np.stack([f, p, np.cross(f, p)], 1)


class Arm:
    """One arm as it carries something, y being to the left as everywhere in Blender."""

    def __init__(self, side, wrist, elbow, palm, fingers):
        end = "L" if side > 0 else "R"
        shoulder, joint, hand = (np.array(rig.JOINTS[f"{name}{end}"]) for name in ("upper", "lower", "hand"))
        upper, lower = joint - shoulder, hand - joint
        ul, ll = np.linalg.norm(upper), np.linalg.norm(lower)
        way = np.asarray(wrist, float) - shoulder
        far = min(np.linalg.norm(way), (ul + ll) * 0.998)
        way = unit(way)
        along = (ul * ul - ll * ll + far * far) / (2 * far)
        beside = unit(np.asarray(elbow, float) - way * (np.asarray(elbow, float) @ way))
        bend = shoulder + way * along + beside * math.sqrt(max(0, ul * ul - along * along))
        self.bones = {"lower": f"lower{end}", "hand": f"hand{end}"}
        self.wrist, self.elbow = shoulder + way * far, bend
        self.turns = {"lower": (turn_from(lower, self.wrist - bend), joint, bend), "hand": (frame(fingers, palm) @ frame(lower, (0, -side, 0)).T, hand, self.wrist)}
        self.fingers, self.palm = unit(fingers), frame(fingers, palm)[:, 1]

    def back(self, made, bone):
        """Pieces made where the arm carries them, moved to where they are while it hangs."""
        turn, rest, now = self.turns[bone]
        for piece in made:
            piece.points = (piece.points - now) @ turn + rest
            piece.corners = piece.corners @ turn
            piece.bones = (self.bones[bone],)
        return made


BASKET_ARM = dict(side=1, wrist=(0.27, 0.3, 1.02), elbow=(-1, 0.6, -0.7), palm=(0, -1, 0.2), fingers=(1, -0.25, 0.1))
BOOK_ARM = dict(side=1, wrist=(0.22, 0.33, 0.93), elbow=(-1, 0.5, -0.5), palm=(-0.1, -1, 0.1), fingers=(0.75, -0.1, -0.6))
PHONE_ARM = dict(side=-1, wrist=(0.33, -0.13, 1.27), elbow=(-0.3, -0.7, -1), palm=(-0.9, 0.2, 0.3), fingers=(0.25, 0.35, 1))


# ---- Round the neck ----


def scarf():
    """A knitted scarf, twice round the neck, one end down the chest and one over the shoulder."""
    pick = np.random.default_rng(3)
    wool, tips = stuff("scarf"), stuff("fringe")
    parts = []
    around = np.linspace(0, math.tau, 110, endpoint=False)
    spin = np.linspace(0, math.tau, 40, endpoint=False)
    for high, wide, thick, lean in ((1.468, 0.162, 0.05, 0.03), (1.522, 0.148, 0.044, -0.018)):
        rows = []
        for a in around:
            middle = np.array(((wide - 0.004) * math.cos(a), (wide + 0.012) * math.sin(a), high - lean * math.cos(a) + 0.006 * math.sin(3 * a)))
            out = np.array((math.cos(a), math.sin(a), 0))
            fold = 1 + 0.13 * np.sin(3 * spin + 2 * math.sin(a * 2 + high * 40)) + 0.06 * np.sin(7 * spin + 3 * a)
            # Ribs of the knit run round with it.
            rib = 1 + 0.035 * np.abs(np.sin(spin * 11))
            rows.append(middle + (thick * 0.82 * fold * rib * np.cos(spin))[:, None] * out + (thick * fold * rib * np.sin(spin))[:, None] * (0, 0, 1))
        rows.append(rows[0])
        parts.append(kit.skin(np.stack(rows), wool))
    for side, down, wide in ((0.62, 1.03, 0.062), (-0.5, 1.16, 0.058)):
        heights = np.linspace(1.5, down, 46)
        k = np.linspace(-1, 1, 25)
        faces = []
        for sign in (1, -1):
            rows = []
            for i, z in enumerate(heights):
                x = np.interp(-z, -AHEAD[:, 1], AHEAD[:, 0]) * 0.985 + 0.02
                a = side * np.interp(z, (1.03, 1.5), (0.42, 0.95))
                y = 0.2 * a + k * wide * (0.72 + 0.28 * min(1, i / 12))
                curl = 0.012 * np.cos(k * 4 + i * 0.12) + 0.0035 * np.abs(np.sin(k * 14))
                reach = (x + 0.012 + curl) * np.sqrt(np.clip(1 - (y / 0.5) ** 2, 0.2, 1))
                rows.append(np.stack([reach + sign * 0.011 * np.sqrt(np.clip(1 - k**2 * 0.96, 0, 1)), y, np.full_like(k, z)], -1))
            faces.append(np.stack(rows))
        parts.append(kit.skin(np.concatenate([faces[0], faces[1][:, ::-1]], 1), wool, closed=True, caps=False))
        edge = (faces[0][-1] + faces[1][-1]) / 2
        for t in np.linspace(1, len(k) - 2, 13):
            top = edge[int(t)]
            drift = pick.uniform(-0.008, 0.008, 2)
            parts.append(kit.tube([top + (0, 0, 0.008), top + (0.004, drift[0] * 0.4, -0.02), top + (0.002 + drift[1] * 0.3, drift[0], -0.055)], 0.0048, tips))
    return pieces(parts, ("chest",))


def chain():
    """A gold chain with a coin, lying on the chest."""
    gold = stuff("chain", metal=1.0)
    side = np.linspace(-1, 1, 400)
    # Down from the neck to the middle of the chest and up again, as a chain hangs.
    z = 1.5 - 0.27 * (1 - np.abs(side) ** 2.4)
    y = 0.135 * np.sign(side) * np.abs(side) ** 0.8 * (1 + 0.14 * np.sin(np.abs(side) * math.pi))
    x = np.interp(-z, -AHEAD[:, 1], AHEAD[:, 0]) + 0.024
    line = np.stack([x * np.sqrt(np.clip(1 - (y / 0.3) ** 2, 0.1, 1)) + 0.004, y, z], -1)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    many = int(run[-1] / 0.0185)
    parts = []
    for i, at in enumerate(np.linspace(0, run[-1], many)):
        spot = np.array([np.interp(at, run, line[:, k]) for k in range(3)])
        way = unit([np.interp(min(at + 0.004, run[-1]), run, line[:, k]) - np.interp(max(at - 0.004, 0), run, line[:, k]) for k in range(3)])
        ring = kit.torus((0, 0, 0), 0.0092, 0.0033, gold, sides=10)
        # A link is longer than wide, and every other one stands on edge.
        out = unit(np.array((1.0, 0.0, 0.25)) - way * (np.array((1.0, 0.0, 0.25)) @ way))
        across = np.cross(way, out)
        normal = out if i % 2 else across
        ring.matrix_world = Matrix.Translation(spot.tolist()) @ Matrix(np.stack([way * 1.45, np.cross(normal, way), normal], 1).tolist()).to_4x4()
        parts.append(ring)
    low = line[200]
    coin = [kit.drum((0, 0, 0), 0.042, 0.009, gold, sides=40, bevel=0.002), kit.torus((0, 0, 0.004), 0.037, 0.004, gold, sides=32), kit.drum((0, 0, 0.005), 0.021, 0.006, gold, sides=6, bevel=0.0015), kit.torus((0.047, 0, 0), 0.009, 0.003, gold, (90, 0, 0), 12)]
    parts += kit.place(coin, low + (0.012, 0, -0.056), (0, 82, 0))
    return pieces(parts, ("chest",))


# ---- Bags ----


def satchel():
    """A leather satchel at the left hip; people.py makes the strap it hangs by."""
    hide, gold = stuff("leather", kind="leather"), stuff("metal", metal=1.0)
    bag = [kit.box((0, 0, 0), (0.29, 0.085, 0.22), hide, 0.028)]
    # The flap comes over the top and most of the way down the front, bulging a little.
    flap = []
    for u in np.linspace(-1, 1, 17):
        round_ = 1 - 0.16 * abs(u) ** 5
        path = [(0.05, 0.112), (0.03, 0.121), (-0.03, 0.121), (-0.051, 0.108), (-0.056, 0.06), (-0.058 - 0.004 * (1 - u * u), 0.0), (-0.054, -0.055 * round_), (-0.049, -0.062 * round_)]
        flap.append([(u * 0.149, y, z) for y, z in path])
    bag.append(kit.skin(np.array(flap), hide, closed=False))
    under = np.array(flap) + (0, 0.007, -0.004)
    bag.append(kit.skin(under[::-1], hide, closed=False))
    for x in (-0.08, 0.08):
        bag += [kit.box((x, -0.061, -0.03), (0.026, 0.007, 0.1), hide, 0.003), kit.box((x, -0.0665, -0.058), (0.034, 0.006, 0.024), gold, 0.002)]
    # Stitches along the flap's edge.
    for x in np.linspace(-0.128, 0.128, 24):
        bag.append(kit.box((x, -0.0585, -0.046), (0.0065, 0.004, 0.0028), hide, 0.0))
    for x in (-0.147, 0.147):
        bag += [kit.torus((x, 0, 0.09), 0.017, 0.004, gold, (0, 90, 0), 16), kit.box((x, 0, 0.04), (0.008, 0.032, 0.1), hide, 0.003)]
    kit.place(bag, (-0.055, 0.345, 0.665), (4, 0, 190))
    return pieces(bag, ("root",))


def basket():
    """A willow basket on the left forearm, with a cloth, apples, a loaf and greens."""
    pick = np.random.default_rng(8)
    cane, cloth, red, leaf, crust = stuff("cane"), stuff("cloth"), stuff("fruit"), stuff("leaf"), stuff("bread")
    arm = Arm(**BASKET_ARM)
    parts = []
    stakes, rows = 26, 13
    long, wide, deep = 0.2, 0.135, 0.17

    def wall(a, v):
        grow = 0.76 + 0.24 * v**0.8
        return np.array((long * grow * math.cos(a), wide * grow * math.sin(a), -deep + deep * v))

    for i in range(stakes):
        a = i / stakes * math.tau
        parts.append(kit.tube([wall(a, v) for v in np.linspace(0, 1, 6)], 0.0042, cane))
    for r in range(rows):
        v = (r + 0.5) / rows
        ring = []
        for j in range(stakes * 2):
            a = j / (stakes * 2) * math.tau
            weave = 0.0065 * (1 if (j // 2 + r) % 2 == 0 else -1) if j % 2 == 0 else 0.0
            spot = wall(a, v)
            ring.append(spot + weave * np.array((math.cos(a), math.sin(a), 0)))
        parts.append(kit.tube(ring, 0.0058, cane, closed=True))
    # A plaited rim, a foot, and the bottom.
    for phase in (0, math.pi):
        parts.append(kit.tube([wall(a, 1.0) + (0.006 * math.cos(a * 16 + phase) * math.cos(a), 0.006 * math.cos(a * 16 + phase) * math.sin(a), 0.006 * math.sin(a * 16 + phase)) for a in np.linspace(0, math.tau, 110, endpoint=False)], 0.0078, cane, closed=True))
    parts.append(kit.tube([wall(a, 0.0) for a in np.linspace(0, math.tau, 40, endpoint=False)], 0.009, cane, closed=True))
    floor = [[wall(a, 0.02) * (k, k, 1) for a in np.linspace(0, math.tau, 40, endpoint=False)] for k in (0.02, 0.5, 1.0)]
    parts.append(kit.skin(np.array(floor), cane))
    # The handle goes over the forearm, two canes wound together.
    for phase in (0, math.pi):
        bow = []
        for t in np.linspace(0, math.pi, 60):
            twist = t * 13 + phase
            bow.append((0.0075 * math.cos(twist), wide * 1.0 * math.cos(t), 0.275 * math.sin(t) ** 0.8 - 0.02 + 0.0075 * math.sin(twist)))
        parts.append(kit.tube(bow, 0.0072, cane))
    # A checked cloth lies in it and over the edge.
    spread = []
    for v in np.linspace(0, 1, 16):
        ring = []
        for a in np.linspace(0, math.tau, 72, endpoint=False):
            fold = 0.006 * math.sin(a * 11 + 2) + 0.004 * math.sin(a * 17)
            if v < 0.72:
                k = v / 0.72
                p = np.array((long * 0.93 * k * math.cos(a), wide * 0.93 * k * math.sin(a), -0.03 + 0.045 * k**3 + fold * k))
            else:
                k = (v - 0.72) / 0.28
                p = wall(a, 1.0) * (1.03 + 0.04 * math.sin(k * math.pi), 1.05 + 0.04 * math.sin(k * math.pi), 1) + (0, 0, 0.016 * math.cos(k * 2) - (0.052 + 0.02 * math.sin(a * 2 + 1)) * k * k)
                p[:2] += fold * k * np.array((math.cos(a), math.sin(a)))
            ring.append(p)
        spread.append(ring)
    parts.append(kit.skin(np.array(spread), cloth))
    for x, y, z, r in ((0.085, 0.045, 0.02, 0.043), (0.1, -0.04, 0.018, 0.041), (0.03, 0.005, 0.03, 0.044), (0.06, -0.005, 0.066, 0.041)):
        a = np.linspace(0, math.tau, 26, endpoint=False)
        # An apple dips at the stalk and at the bottom.
        rows_ = [[(r * math.sin(t) * (1 + 0.03 * math.sin(5 * b)) * math.cos(b), r * math.sin(t) * (1 + 0.03 * math.sin(5 * b)) * math.sin(b), r * (0.92 * math.cos(t) - 0.3 * math.exp(-((t / 0.42) ** 2)) + 0.16 * math.exp(-(((math.pi - t) / 0.4) ** 2)))) for b in a] for t in np.linspace(0.02, math.pi - 0.02, 15)]
        parts += kit.place([kit.skin(np.array(rows_)[::-1], red), kit.tube([(0, 0, r * 0.6), (0.003, 0, r * 0.95), (0.009, 0.002, r * 1.2)], 0.0024, cane)], (x, y, z), (pick.uniform(-25, 25), pick.uniform(-25, 25), 0))
    # A split loaf, end up.
    loaf = []
    for t in np.linspace(0, 1, 26):
        thick = 0.043 * math.sin(math.pi * min(1, 0.08 + t * 0.9)) ** 0.42
        loaf.append([(thick * math.cos(b) * (1 + 0.09 * math.sin(t * 34) * max(0, math.sin(b))), 0.86 * thick * math.sin(b) + 0.006 * math.sin(t * 34) * max(0, math.sin(b)), 0.27 * t) for b in np.linspace(0, math.tau, 26, endpoint=False)])
    parts += kit.place([kit.skin(np.array(loaf), crust, caps=True)], (-0.085, 0.03, -0.075), (-14, -30, 20))
    for _ in range(15):
        a, lean = pick.uniform(0, math.tau), pick.uniform(8, 42)
        tall, broad = pick.uniform(0.1, 0.16), pick.uniform(0.012, 0.022)
        blade = [[(u * broad * math.sin(math.pi * min(1, 0.12 + v * 0.88)) ** 0.6, 0.02 * v * v + 0.008 * abs(u) + 0.003 * math.sin(v * 19 + u * 3), v * tall) for u in (-1, -0.5, 0, 0.5, 1)] for v in np.linspace(0, 1, 9)]
        both = [kit.skin(np.array(blade), leaf, closed=False), kit.skin(np.array(blade)[:, ::-1] + (0, 0.0012, 0), leaf, closed=False)]
        parts += kit.place(both, (-0.02 + pick.uniform(-0.03, 0.03), -0.06 + pick.uniform(-0.02, 0.02), -0.02), (lean * math.sin(a), lean * math.cos(a), math.degrees(a)))
    # It hangs from the middle of the forearm, across it.
    middle = arm.elbow + (arm.wrist - arm.elbow) * 0.52
    heading = math.degrees(math.atan2(arm.fingers[1], arm.fingers[0]))
    kit.place(parts, middle + (0, 0, 0.055 - 0.262), (0, 0, heading))
    return arm.back(pieces(parts, ("lowerL",)), "lower")


# ---- In the hand ----


def in_palm(arm, off, along):
    """Where a thing lies in the palm, as a turn whose x goes along the fingers and z out of the palm."""
    across = np.cross(arm.palm, arm.fingers)
    spot = arm.wrist + arm.palm * off + arm.fingers * along
    return Matrix.Translation(spot.tolist()) @ Matrix(np.stack([arm.fingers, across, arm.palm], 1).tolist()).to_4x4()


def book():
    """A thick old book held against the side."""
    cover, paper, gold = stuff("cover", kind="leather"), stuff("paper"), stuff("metal", metal=1.0)
    arm = Arm(**BOOK_ARM)
    long, wide, thick = 0.27, 0.2, 0.06
    parts = [kit.box((0, 0, z), (long, wide, 0.009), cover, 0.003) for z in (-thick / 2, thick / 2)]
    a = np.linspace(-math.pi / 2, math.pi / 2, 12)
    spine = [[(x, -wide / 2 - 0.013 * math.cos(b) + 0.004, (thick / 2 + 0.0045) * math.sin(b)) for b in a] for x in np.linspace(-long / 2, long / 2, 12)]
    parts += [kit.skin(np.array(spine), cover, closed=False), kit.skin(np.array(spine)[::-1] + (0, 0.006, 0), cover, closed=False)]
    for x in (-0.095, -0.032, 0.032, 0.095):
        parts.append(kit.tube([(x, -wide / 2 - 0.0145 * math.cos(b) + 0.002, (thick / 2 + 0.006) * math.sin(b)) for b in a], 0.0042, cover))
    # The pages, a little hollow at the edge, each sheaf its own.
    leaves = []
    for i, z in enumerate(np.linspace(-thick / 2 + 0.005, thick / 2 - 0.005, 19)):
        jut = 0.0016 * (i % 2) - 0.005 * math.cos((i / 18 - 0.5) * math.pi)
        leaves.append([(-long / 2 + 0.009, -wide / 2 + 0.006, z), (long / 2 - 0.009, -wide / 2 + 0.006, z), (long / 2 - 0.009, wide / 2 - 0.004 + jut, z), (-long / 2 + 0.009, wide / 2 - 0.004 + jut, z)])
    parts.append(kit.loft(leaves, paper))
    for x in (-long / 2 + 0.02, long / 2 - 0.02):
        for y in (wide / 2 - 0.02, -wide / 2 + 0.02):
            for z in (-1, 1):
                parts.append(kit.box((x, y, z * (thick / 2 + 0.0055)), (0.036, 0.036, 0.004), gold, 0.0015))
    for x in (-0.07, 0.07):
        parts += [kit.box((x, wide / 2 + 0.002, 0), (0.02, 0.005, thick + 0.012), cover, 0.002), kit.box((x, wide / 2 + 0.004, 0.012), (0.024, 0.006, 0.018), gold, 0.0015)]
    parts.append(kit.torus((0, 0, -thick / 2 - 0.0055), 0.036, 0.003, gold, sides=30))
    parts.append(kit.drum((0, 0, -thick / 2 - 0.006), 0.02, 0.004, gold, sides=6))
    spot = in_palm(arm, 0.062, 0.1)
    for part in parts:
        part.matrix_world = spot @ part.matrix_world
    return arm.back(pieces(parts, ("handL",)), "hand")


def phone():
    """A phone lying in the right hand, its screen lit."""
    case, screen = stuff("case"), stuff("screen")
    arm = Arm(**PHONE_ARM)
    parts = [kit.box((0, 0, 0), (0.17, 0.082, 0.011), case, 0.0045), kit.box((0, 0, 0.0052), (0.158, 0.072, 0.0022), screen, 0.0008), kit.box((0.058, 0.022, -0.0065), (0.034, 0.026, 0.004), case, 0.0015)]
    parts += [kit.drum((0.066, 0.022, -0.009), 0.0062, 0.003, case, sides=14), kit.drum((0.05, 0.022, -0.009), 0.0062, 0.003, case, sides=14)]
    spot = in_palm(arm, 0.04, 0.115)
    for part in parts:
        part.matrix_world = spot @ part.matrix_world
    return arm.back(pieces(parts, ("handR",)), "hand")


# ---- Surfboards ----


def outline(kind, t):
    """Half the width of a board so far from its tail, 0, to its nose, 1, against its widest."""
    nose = {"round": 2.6, "point": 1.45, "egg": 2.2, "gun": 1.2, "blunt": 3.4}[kind[0]]
    tail = {"square": 5.0, "pin": 1.25, "round": 2.2, "fish": 4.0, "squash": 3.4}[kind[1]]
    wide = kind[2]
    ahead = np.clip((t - wide) / (1 - wide), 0, 1)
    behind = np.clip((wide - t) / wide, 0, 1)
    least = {"square": 0.55, "pin": 0.0, "round": 0.0, "fish": 0.62, "squash": 0.42}[kind[1]]
    return np.where(t > wide, (1 - ahead**nose) ** (1 / 1.35), least + (1 - least) * (1 - behind**tail) ** (1 / 1.35) if least == 0 else least + (1 - least) * (1 - behind**1.9))


# Each board's nose, tail and where it is widest; how long, wide and thick it is; its fins; and the marks on its deck.
BOARDS = {
    "lime": (("round", "square", 0.55), 1.72, 0.2, 0.034, "one", "stripes"),
    "sunset": (("point", "squash", 0.48), 1.42, 0.17, 0.028, "three", "sun"),
    "ocean": (("egg", "round", 0.52), 1.5, 0.195, 0.034, "three", "waves"),
    "lightning": (("gun", "pin", 0.55), 1.78, 0.155, 0.03, "one", "bolt"),
    "guardian": (("point", "pin", 0.5), 1.6, 0.17, 0.03, "four", "shield"),
    "genesis": (("blunt", "square", 0.5), 1.66, 0.205, 0.036, "two", "rings"),
    "reef": (("egg", "fish", 0.55), 1.36, 0.2, 0.034, "two", "fishes"),
}


def on_deck(shape, lines, material, high, half, thin=0.004):
    """Marks laid on the deck: lines of (along, across) in units of the board, each with its width."""
    parts = []
    for points, wide, closed in lines:
        points = np.asarray(points, float)
        way = np.roll(points, -1, 0) - np.roll(points, 1, 0) if closed else np.gradient(points, axis=0)
        across = np.stack([-way[:, 1], way[:, 0]], 1)
        across /= np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-9)
        both = [points + across * wide * k for k in (-1, -0.3, 0.3, 1)]
        rows = np.stack([np.stack([p[:, 0], p[:, 1], high(p[:, 0], p[:, 1]) + thin * 0.35], -1) for p in both], 1)
        if closed:
            rows = np.concatenate([rows, rows[:1]])
        parts.append(kit.skin(rows, material, closed=False))
    return parts


def board(name):
    """A surfboard on somebody's back, tilted, in the bands it is held by."""
    kind, long, half, thick, fins, marks = BOARDS[name]
    deck, rail, mark, fin = stuff("deck"), stuff("rail"), stuff("mark"), stuff("fin")
    strap = stuff("strap")
    t = 0.5 - 0.5 * np.cos(np.linspace(0.0, math.pi, 72))
    wide = half * outline(kind, t)
    x = (t - 0.5) * long
    rocker = 0.2 * np.clip(t - 0.62, 0, 1) ** 2 * long + 0.1 * np.clip(0.2 - t, 0, 1) ** 2 * long
    full = thick * (0.35 + 0.65 * np.clip(np.sin(math.pi * np.clip(t * 0.94 + 0.03, 0, 1)), 0, 1) ** 0.45)
    k = np.linspace(-1, 1, 25)
    split = 0.16 * long if kind[1] == "fish" else 0.0

    def height(px, py):
        at = np.clip(np.asarray(px) / long + 0.5, 0, 1)
        w = np.maximum(np.interp(at, t, wide), 1e-3)
        side = np.clip(np.abs(py) / w, 0, 1)
        return np.interp(at, t, rocker) + np.interp(at, t, full) * 0.5 * (1 - side**3.2) ** 0.5

    top, low = [], []
    for i in range(len(t)):
        y = k * wide[i]
        # A swallow's tail is cut in from behind.
        px = np.full_like(k, x[i]) + (split * np.clip(1 - np.abs(k) * 1.15, 0, 1) * np.clip(1 - t[i] / 0.22, 0, 1) if split else 0)
        dome = np.clip(1 - np.abs(k) ** 3.2, 0, 1) ** 0.5
        top.append(np.stack([px, y, rocker[i] + full[i] * 0.5 * dome], -1))
        low.append(np.stack([px, y, rocker[i] - full[i] * 0.42 * np.clip(1 - np.abs(k) ** 4.5, 0, 1) ** 0.5], -1))
    top, low = np.stack(top), np.stack(low)
    parts = [kit.skin(top[:, 2:-2][:, ::-1][::-1], deck, closed=False), kit.skin(low[:, 2:-2][:, ::-1], rail, closed=False)]
    for side in (slice(None, 3), slice(-3, None)):
        round_ = np.concatenate([top[:, side], low[:, side][:, ::-1]], 1)
        parts.append(kit.skin(round_, rail, closed=True))
    parts.append(kit.skin(np.concatenate([top[:1], low[:1]]), rail, closed=False))
    s = lambda u: (np.asarray(u) - 0.5) * long
    line = np.linspace(0, 1, 40)
    round_ = np.linspace(0, math.tau, 48, endpoint=False)
    lines = [([(s(u), 0) for u in np.linspace(0.05 + (0.14 if split else 0), 0.97, 40)], 0.0028, False)]
    if marks == "stripes":
        lines += [([(s(u), y * np.interp(u, t, wide) / half) for u in np.linspace(0.06, 0.95, 40)], w, False) for y, w in ((0.055, 0.011), (-0.055, 0.011), (0.085, 0.004), (-0.085, 0.004))]
    elif marks == "sun":
        lines = [([(s(0.66) + 0.07 * math.cos(a), 0.07 * math.sin(a)) for a in round_], 0.009, True)] + [([(s(0.66) + r * math.cos(a), r * math.sin(a)) for r in (0.095, 0.12)], 0.006, False) for a in np.linspace(0, math.tau, 14, endpoint=False)] + [([(s(u), y) for y in np.linspace(-0.8, 0.8, 12) * np.interp(u, t, wide)], 0.012 * (1 - i * 0.16), False) for i, u in enumerate((0.5, 0.45, 0.405, 0.365))]
    elif marks == "waves":
        lines = [([(s(u) + 0.022 * math.sin(v * 17 + u * 9), (v * 2 - 1) * 0.86 * np.interp(u, t, wide)) for v in line], 0.0085 - 0.003 * i % 0.004, False) for i, u in enumerate((0.72, 0.67, 0.62, 0.3, 0.25))]
    elif marks == "bolt":
        path = np.array(((0.84, 0.02), (0.64, 0.055), (0.66, 0.0), (0.42, 0.045), (0.46, -0.02), (0.2, -0.03)))
        full_ = np.concatenate([np.linspace(a, b, 8, endpoint=False) for a, b in zip(path, path[1:])] + [path[-1:]])
        lines = [([(s(u), y) for u, y in full_], 0.017, False)]
    elif marks == "shield":
        a = np.linspace(0, 1, 26)
        rim = np.concatenate([np.stack([0.1 - 0.23 * a**1.4, 0.085 * np.sqrt(np.clip(1 - a**2.6, 0, 1))], 1), np.stack([0.1 - 0.23 * a[::-1] ** 1.4, -0.085 * np.sqrt(np.clip(1 - a[::-1] ** 2.6, 0, 1))], 1)[1:]])
        lines += [([(s(0.6) + u, y) for u, y in rim], 0.009, True), ([(s(0.6) + u * 0.62, y * 0.62) for u, y in rim], 0.004, True), ([(s(u), 0) for u in (0.08, 0.3)], 0.013, False)]
    elif marks == "rings":
        lines += [([(s(u) + r * math.cos(a), r * math.sin(a)) for a in round_], w, True) for u, r, w in ((0.7, 0.11, 0.008), (0.7, 0.085, 0.003), (0.7, 0.05, 0.01), (0.3, 0.06, 0.006), (0.3, 0.036, 0.003))]
    else:
        for u, y, size in ((0.72, 0.03, 1.0), (0.58, -0.055, 0.8), (0.48, 0.06, 0.7), (0.38, -0.02, 0.9)):
            body = [(s(u) + size * 0.055 * math.cos(a), y + size * 0.026 * math.sin(a)) for a in round_]
            lines += [(body, 0.0055, True), ([(s(u) - size * 0.055, y), (s(u) - size * 0.085, y + size * 0.026)], 0.005, False), ([(s(u) - size * 0.055, y), (s(u) - size * 0.085, y - size * 0.026)], 0.005, False)]
    parts += on_deck(kind, lines, mark, height, half)
    # A pad to stand on, ribbed.
    for v in np.linspace(0.1 + (0.1 if split else 0), 0.24 + (0.06 if split else 0), 9):
        w = np.interp(v, t, wide) * 0.6
        parts.append(kit.tube([(s(v), y, float(height(s(v), y)) + 0.002) for y in np.linspace(-w, w, 9)], 0.0042, mark))
    places = {"one": ((0.14, 0.0, 1.5),), "two": ((0.12, 0.5, 1.15), (0.12, -0.5, 1.15)), "three": ((0.08, 0.0, 1.0), (0.17, 0.6, 0.85), (0.17, -0.6, 0.85)), "four": ((0.1, 0.42, 0.75), (0.1, -0.42, 0.75), (0.18, 0.62, 0.9), (0.18, -0.62, 0.9))}[fins]
    for u, y, size in places:
        shape = np.array([(0.05 - 0.085 * v**1.5 - (0.06 * (1 - v) ** 0.8 if back else 0), -0.085 * v) for back, vs in ((False, np.linspace(0, 1, 9)), (True, np.linspace(1, 0, 9))) for v in vs]) * size
        w = y * np.interp(u, t, wide)
        blade = kit.loft([[(px, side * 0.0035, pz) for px, pz in shape] for side in (-1, 1)], fin, 0.0012)
        kit.place([blade], (s(u), w, float(np.interp(u, t, rocker)) - np.interp(u, t, full) * 0.36), (math.copysign(7, y) if y else 0, 0, 0))
        parts.append(blade)
    # On the back with its bottom to the person, nose up and leaning to the left shoulder.
    stand = Matrix.Translation((-0.335, 0.03, 1.17)) @ Matrix.Rotation(math.radians(17), 4, "X") @ Matrix.Rotation(math.radians(-7), 4, "Y") @ Matrix(((0, 0, -1), (0, 1, 0), (1, 0, 0))).to_4x4()
    for part in parts:
        part.matrix_world = stand @ part.matrix_world
    # Two bands hold it, going round the board.
    for z in (0.86, 1.42):
        parts.append(band_round(z, half, thick, stand, strap, long, t, wide))
    return pieces(parts, ("chest",))


def band_round(z, half, thick, stand, material, long, t, wide):
    """A strap round the board at a height over the ground."""
    along = (z - 1.17) / math.cos(math.radians(17))
    w = float(np.interp(along / long + 0.5, t, wide)) + 0.006
    ring = [(along + dx, y, h) for dx in (0,) for y, h in [(w * math.copysign(abs(math.cos(a)) ** 0.35, math.cos(a)), (thick * 0.5 + 0.012) * math.copysign(abs(math.sin(a)) ** 0.8, math.sin(a))) for a in np.linspace(0, math.tau, 40, endpoint=False)]]
    rows = np.array([[(x + dx, y, h) for x, y, h in ring] for dx in (-0.017, 0.017)])
    part = kit.skin(rows, material)
    part.matrix_world = stand
    return part


MADE = {"neck-scarf": (scarf, SMALL), "neck-chain": (chain, SMALL), "prop-satchel": (satchel, SMALL), "prop-basket": (basket, LARGE), "prop-book": (book, (2600, 700, 180)), "prop-phone": (phone, (700, 220, 80)), **{f"board-{name}": (lambda name=name: board(name), SMALL) for name in BOARDS}}


def main():
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    kit._seat = True
    for name, (make, triangles) in MADE.items():
        if names and name not in names:
            continue
        kit.reset()
        STUFF.clear()
        sculpt.bake(name, make(), triangles, None, BONES, floor=None)


if __name__ == "__main__":
    main()
