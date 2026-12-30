"""Eyewear: spectacles, a monocle on its chain, sunglasses of several makes, goggles and a mask.

Slots: `frame`, `lens`, `other` for a second lens of another colour, `metal` for hinges, pads and chains, and `strap`.
Everything is in millimetres on the head, as the faces are; a lens and its rim are drawn for the left eye and mirrored.
"""
import math

import numpy as np

from heads_clay import Block, curve, egg, mix, molded, onto, smax, step, unit
from heads_faces import head, scalp, sided
from heads_sheets import capped, cord, plate, regular, sheet

# The middle of a pupil, across and up.
PUPIL = np.array((32.5, 0.0))
# Lines along and round a rim, across a lens, and along an arm, at each level of detail.
RIM = ((40, 12), (18, 6), (9, 4))
LENS = ((5, 22), (3, 12), (2, 8))
ARM = ((14, 10), (7, 6), (4, 4))
WIRE = ((14, 6), (7, 4), None)
TINY = ((4, 8), (3, 5), None)
# The section of a frame cut from a slab, its edges rounded, as (across, ahead).
SLAB = np.array(((1, -0.5), (1, 0.5), (0.86, 0.86), (0.5, 1), (-0.5, 1), (-0.86, 0.86), (-1, 0.5), (-1, -0.5), (-0.86, -0.86), (-0.5, -1), (0.5, -1), (0.86, -0.86)))


def bare(points):
    """What is made on the head is where it belongs."""
    return np.asarray(points)


def made(slot, grid, counts, **more):
    return sheet(slot, grid, counts, place=bare, **more)


def front(across, up, ahead=101.0, bend=150.0, lean=0.1):
    """Where the front of a pair of glasses is: it bends round the face, and its foot leans in."""
    across, up = np.broadcast_arrays(np.asarray(across, float), np.asarray(up, float))
    return np.stack([ahead - across**2 / (2 * bend) + lean * up, across, up], -1)


def ringed(points, count):
    """A smooth closed line through a few points; one given twice is a corner."""
    points = np.asarray(points, float)
    many = len(points)
    t = np.linspace(0, many, count, endpoint=False)
    k = t.astype(int)
    f = (t - k)[:, None]
    p0, p1, p2, p3 = (points[(k + d) % many] for d in (-1, 0, 1, 2))
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f**2 + (3 * p1 - p0 - 3 * p2 + p3) * f**3)


def sides_of(path, closed):
    """For every place along a line on the front of the glasses, the way across it in the front and the way ahead."""
    along = unit(np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0))
    ahead = np.array((1.0, 0.0, 0.0)) - along * along[:, :1]
    ahead = unit(ahead)
    return np.cross(along, ahead), ahead


def away_from_lens(rim):
    """The way straight out from a rim, in the front of the glasses."""
    across, _ = sides_of(rim, True)
    return across * np.sign((across * (rim - rim.mean(0))).sum(1, keepdims=True))


def slab(path, wide, deep, closed=True, section=SLAB):
    """A bar of a frame along a line, `wide` and `deep` from its middle; `wide` may change on the way."""
    path = np.asarray(path, float)
    across, ahead = sides_of(path, closed)
    wide, deep = (np.broadcast_to(np.asarray(v, float), len(path))[:, None, None] for v in (wide, deep))
    grid = path[:, None] + across[:, None] * section[None, :, :1] * wide + ahead[:, None] * section[None, :, 1:] * deep
    return np.concatenate([grid, grid[:1]]) if closed else capped(grid)


def flipped(grid):
    """The same on the other side of the face."""
    return grid * np.array((1.0, -1.0, 1.0))


def pair(slot, grid, counts, **more):
    """A part for the left and its twin for the right."""
    out = more.pop("out", None)
    twin = None if out is None else np.asarray(out, float) * (1, -1, 1)
    return [made(slot, grid, counts, out=out, **more), made(slot, flipped(grid), counts, out=twin, **more)]


def glazed(path, dome=1.6, back=0.0):
    """A lens within a line round it, bulging a little."""
    middle = path.mean(0)
    return np.stack([mix(middle, path, r) + np.array((dome * (1 - r * r) - back, 0, 0)) for r in (1.0, 0.85, 0.6, 0.3, 0.0)])


def lens(path, slot="lens", side=1, dome=1.6, back=0.0, counts=LENS):
    grid = glazed(path, dome, back)
    grid = grid if side > 0 else flipped(grid)
    return made(slot, grid, counts, clear=True, out=grid.mean((0, 1)) - (30, 0, 0))


def arm_path(at, high=9.0, drop=20.0, count=22):
    """The line of an arm from its hinge, along the temple, over the ear and down behind it."""
    points = [np.asarray(at, float), (mix(at[0], 0, 0.45), 0, mix(at[2], high, 0.5)), (8, 0, high + 1.5), (-12, 0, high + 1.5), (-24, 0, high - drop * 0.45), (-29, 0, high - drop)]
    line = curve(np.array(points), count)
    far = np.interp(line[:, 0], (-29, -12, 8, at[0]), (73.5, 77.5, 76.5, at[1]))
    # Where the head is wider, the arm lies on it.
    skin = np.array([np.interp(1.8, scalp(np.stack([np.full(60, x), np.linspace(20, 90, 60), np.full(60, z)], -1)), np.linspace(20, 90, 60)) for x, _, z in line])
    line[:, 1] = np.where(line[:, 0] > -20, np.maximum(far, skin), far)
    return line


def arms(at, tall, thick, slot="frame", high=9.0, drop=20.0, counts=ARM):
    """Both arms: `tall` and `thick` are measured from their middle, and may change along them."""
    path = arm_path(at, high, drop)
    t = np.linspace(0, 1, len(path))
    tall, thick = (np.interp(t, np.linspace(0, 1, len(v)), v) if np.ndim(v) else np.full(len(path), float(v)) for v in (tall, thick))
    along = unit(np.gradient(path, axis=0))
    out = unit(np.array((0, 1.0, 0)) - along * along[:, 1:2])
    up = np.cross(out, along)
    up *= np.sign(up[:, 2:3])
    grid = path[:, None] + up[:, None] * SLAB[None, :, :1] * tall[:, None, None] + out[:, None] * SLAB[None, :, 1:] * thick[:, None, None]
    return pair(slot, capped(grid), counts)


def pads(at=(97.0, 9.8, -9.0), size=(3.0, 5.0), wire=None):
    """The soft pads that rest on the nose, on little wires from the rim at `wire`."""
    at = np.asarray(at, float)
    parts = pair("strap", plate(regular(10, 1.0) * size, 1.6, (at, (0.35, -1.0, 0.25), (0, 0, 1)), 1.2), TINY)
    if wire is not None:
        parts += pair("metal", capped(cord(curve([np.asarray(wire, float), mix(np.asarray(wire, float), at, 0.5) + (-3.4, 0.6, 1.0), at + (0, 1.0, 0)], 7), 0.7, 5)), ((5, 5), None, None))
    return parts


def dots(places, facing, size=1.5, slot="metal"):
    """Rivets, the same on either side."""
    return [one for at in places for one in pair(slot, plate(regular(8, size), 0.9, (at, facing, (0, 0, 1)), 1.2), ((3, 8), None, None))]


def cornered(points, count):
    """The outline of a shape with straight sides, a corner always among its points."""
    points = np.asarray(points, float) + PUPIL
    steps = np.linspace(0, 1, count, endpoint=False)[:, None]
    # Its corners are a little blunt.
    return np.concatenate([mix(p, q, 0.04 + 0.96 * steps) for p, q in zip(points, np.roll(points, -1, 0))])


def eye(points, count=56, **more):
    """The line of a rim, from points measured out from the pupil (away from the nose, up)."""
    flat = ringed(points, count) + PUPIL
    return front(flat[:, 0], flat[:, 1], **more)


def round_eye(wide, high, at=(0.0, 0.0), count=48, power=2.0, **more):
    a = np.linspace(0, math.tau, count, endpoint=False)
    bend = lambda v: np.sign(v) * np.abs(v) ** (2 / power)
    return front(PUPIL[0] + at[0] + wide * bend(np.cos(a)), PUPIL[1] + at[1] + high * bend(np.sin(a)), **more)


# ---- Spectacles ----

def glasses(_):
    """Wire spectacles: thin round rims, a saddle over the nose, pads, and arms that curl behind the ears."""
    rim = round_eye(22.5, 21.0, (0.6, -1.5), power=2.15)
    parts = pair("frame", cord(rim, 1.55, 8, closed=True, up=(1, 0, 0)), ((36, 7), (18, 4), (9, 3)))
    parts += [lens(rim, side=s, dome=1.2) for s in (1, -1)]
    saddle = front(np.array((10.6, 7.5, 3.5, 0, -3.5, -7.5, -10.6)), np.array((2.5, 5.6, 7.4, 7.9, 7.4, 5.6, 2.5))) + np.array((0, 1.4, 2.2, 2.6, 2.2, 1.4, 0))[:, None] * (1, 0, 0)
    parts.append(made("frame", capped(cord(curve(saddle, 14), 1.5, 8, up=(1, 0, 0))), WIRE))
    hinge = front(58.5, 6.5) + (-0.5, 0, 0)
    end = np.stack([front(54.6, 5.0), hinge + (0.4, 0.4, 0), hinge + (-6, 2.6, 0.2)])
    parts += pair("metal", slab(curve(end, 8), 2.4, 1.3, closed=False), ((6, 8), (3, 4), None))
    parts += arms(hinge + (-5, 2.4, 0.2), 1.45, 1.25, drop=30)
    return parts + pads(wire=front(11.2, -5.0))


def monocle(_):
    """A monocle held in the left eye, its rim milled at the edge, and a fine chain falling to the collar."""
    a = np.linspace(0, math.tau, 64, endpoint=False)
    at = np.array((95.5, 33.5, -1.0))
    face = unit(np.array((1.0, 0.20, 0.06)))
    side = unit(np.cross((0, 0, 1), face))
    up = np.cross(face, side)
    ring = lambda r, out: at + face * out + (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up) * np.broadcast_to(r, 64)[:, None]
    milled = 21.6 + 0.45 * np.cos(a * 32)
    rows = [ring(19.3, -1.6), ring(milled, -1.6), ring(milled, 1.2), ring(20.9, 2.4), ring(19.4, 2.1), ring(18.9, 0.6), ring(19.3, -1.6)]
    parts = [made("frame", np.stack(rows), ((7, 64), (5, 22), (4, 10)))]
    glass = np.stack([at + face * (0.4 + 2.2 * (1 - r * r)) + (ring(19.2, 0) - at) * r for r in (1.0, 0.8, 0.5, 0.25, 0.0)])
    parts.append(made("lens", glass, LENS, clear=True, out=at - face * 30))
    # The small ledge that the brow holds, and the loop for the chain.
    ledge = np.stack([at + face * -3.4 + (math.cos(b) * side + math.sin(b) * up) * 20.6 for b in np.linspace(math.pi * 0.3, math.pi * 0.7, 9)])
    parts.append(made("frame", capped(cord(ledge, 1.7, 7)), ((7, 6), (4, 4), None)))
    corner = at + (math.cos(-0.5) * side + math.sin(-0.5) * up) * 22.4
    loop = np.stack([corner + side * 2.6 * math.cos(b) + up * 2.6 * math.sin(b) for b in np.linspace(0, math.tau, 12, endpoint=False)])
    parts.append(made("metal", cord(loop, 0.9, 6, closed=True, up=face), ((10, 5), (6, 3), None)))
    path = curve([corner + (0, 1.5, -2.4), (88, 59, -44), (78, 65, -78), (66, 66, -104), (60, 60, -134), (58, 52, -164)], 90)
    links = 0.95 + 0.75 * np.abs(np.sin(np.arange(90) * math.pi / 2.0 + 0.4))
    parts.append(made("metal", capped(cord(path, links, 5)), ((62, 4), (24, 3), None)))
    return parts


# ---- Sunglasses ----

def classic(_):
    """Sunglasses of thick black acetate: wide at the brow, narrow at the cheek, their upper corners swept out."""
    shape = [(-19.5, 13.0), (-4, 16.6), (14, 17.2), (25.5, 16.8), (26.5, 11.0), (22.5, -7.5), (13, -16.6), (-3, -18.0), (-15.5, -12.5), (-20.6, 1.5)]
    rim = eye(shape, 60)
    up = (rim[:, 2] + 18) / 35
    out = (rim[:, 1] - 12) / 48
    wide = 2.1 + 2.1 * step(0.35, 0.95, up) + 1.0 * step(0.6, 1.0, out) * step(0.4, 1, up)
    outward = away_from_lens(rim)
    parts = pair("frame", slab(rim + outward * (wide[:, None] - 0.8), wide, 2.7), RIM)
    parts += [lens(rim, side=s, dome=1.4, back=0.4) for s in (1, -1)]
    # The bridge has a keyhole under it.
    line = np.array(((14.6, 8.4), (8.5, 10.6), (0, 11.6), (-8.5, 10.6), (-14.6, 8.4)))
    parts.append(made("frame", slab(curve(front(line[:, 0], line[:, 1], ahead=101.6), 15), np.interp(np.linspace(-1, 1, 15), (-1, -0.4, 0, 0.4, 1), (5.4, 3.2, 2.7, 3.2, 5.4)), 2.7, closed=False), ((9, 12), (5, 6), (3, 4))))
    parts += pair("frame", plate(regular(8, 1.0) * (3.6, 6.8), 3.0, (front(11.6, -6.5) + (-4.5, -0.4, 0), (0.45, -1, 0.1), (0, 0, 1)), 1.6), TINY)
    corner = front(63.0, 13.4)
    parts += arms(corner + (-1.5, 1.8, -0.4), (5.0, 4.4, 3.3, 2.9, 3.6, 3.2), (1.9, 1.7, 1.5, 1.5, 1.6, 1.3), high=8.0)
    return parts + dots([front(59.0, 14.6) + (2.2, 0, 0), front(59.0, 11.2) + (2.2, 0, 0)], (1, 0.36, 0))


def shades(_):
    """Aviators: large drops of dark glass in a thin rim, two bars between them."""
    shape = [(-18, 14.0), (-4, 17.4), (12, 17.6), (24.5, 14.4), (27.6, 4.0), (24.0, -12.5), (12.5, -23.6), (-1, -23.2), (-12, -13.0), (-19.4, 1.5)]
    rim = eye(shape, 56, bend=125.0)
    parts = pair("frame", cord(rim, 1.6, 8, closed=True, up=(1, 0, 0)), ((38, 7), (19, 4), (9, 3)))
    parts += [lens(rim, side=s, dome=3.4) for s in (1, -1)]
    brow = np.array(((23, 15.6), (13, 17.4), (0, 17.9), (-13, 17.4), (-23, 15.6)))
    low = np.array(((14.2, 6.6), (6, 8.6), (0, 9.1), (-6, 8.6), (-14.2, 6.6)))
    parts.append(made("frame", capped(cord(curve(front(brow[:, 0], brow[:, 1], ahead=102.0, bend=125.0), 14), 1.7, 8, up=(1, 0, 0))), ((11, 7), (6, 4), (3, 3))))
    parts.append(made("frame", capped(cord(curve(front(low[:, 0], low[:, 1], ahead=102.5, bend=125.0), 12), 1.4, 8, up=(1, 0, 0))), WIRE))
    hinge = front(61.0, 11.0, bend=125.0)
    parts += pair("metal", slab(curve(np.stack([front(56.5, 12.4, bend=125.0), hinge + (0, 0.6, 0), hinge + (-6, 2.6, -0.2)]), 8), 2.9, 1.3, closed=False), ((6, 8), (3, 4), None))
    parts += arms(hinge + (-5, 2.4, -0.2), (1.5, 1.4, 1.4, 2.3, 2.5, 2.2), (1.2, 1.1, 1.2, 1.6, 1.7, 1.4), drop=24)
    return parts + pads(wire=front(13.6, -3.0, bend=125.0))


def partition(_):
    """The network split in two: a six-sided lens and a square one of another colour, and a bridge broken in the middle."""
    six = [(-22, 1), (-12, 17), (14, 18), (27, 5), (16, -17), (-9, -18)]
    square = [(-20, 16), (25, 18.5), (25.5, -13), (-13, -18), (-20.5, -8)]
    parts = []
    for side, shape, slot in ((1, six, "lens"), (-1, square, "other")):
        flat = cornered(shape, 6)
        rim = front(flat[:, 0], flat[:, 1], ahead=101.5)
        outward = away_from_lens(rim)
        grid = slab(rim + outward * 1.7, 2.6, 2.4)
        parts.append(made("frame", grid if side > 0 else flipped(grid), ((37, 12), (19, 6), (8, 4))))
        parts.append(lens(rim, slot, side, dome=1.2, counts=((5, 30), (3, 14), (2, 8))))
    # The halves of the bridge end in teeth that do not meet; a pin holds them.
    for side, line in ((1, ((13.5, 7), (7.5, 10.5), (3.2, 7.2), (1.4, 11.4))), (-1, ((-14.5, 9), (-7, 5.2), (-3.4, 9.0), (-1.0, 4.6)))):
        line = np.array(line)
        parts.append(made("frame", slab(front(line[:, 0], line[:, 1], ahead=102.2), (3.0, 2.4, 2.1, 1.0), 2.3, closed=False), ((6, 12), (5, 6), (3, 4))))
    pin = front(np.array((7.0, 0.0, -7.0)), np.array((8.6, 8.0, 7.0)), ahead=100.6)
    parts.append(made("metal", capped(cord(pin, 1.1, 7)), ((3, 6), (2, 4), None)))
    corner = front(62.0, 9.0, ahead=101.5)
    return [*parts, *arms(corner + (-1.0, 1.4, 0), (5.6, 4.6, 2.6, 2.3, 2.6, 2.2), (1.7, 1.6, 1.5, 1.4, 1.4, 1.2)), *dots([front(58.4, 9.4, ahead=101.5) + (2.0, 0, 0)], (1, 0.36, 0), 1.9)]


def keyholder(_):
    """Gold frames for one who holds a key: a keyhole for a bridge, and arms that are keys with their bows at the hinge."""
    rim = round_eye(24.0, 21.5, (1.4, -1.5), power=2.5)
    outward = away_from_lens(rim)
    parts = pair("frame", slab(rim + outward * 1.2, 2.2, 2.1), RIM)
    # A fine line chased round the front of each rim.
    parts += pair("metal", cord(rim + outward * 1.4 + (2.0, 0, 0), 0.8, 5, closed=True), ((34, 4), None, None))
    parts += [lens(rim, side=s, dome=1.8) for s in (1, -1)]
    hole = ringed([(4.2, 3.0), (6.6, 8.8), (3.6, 13.8), (-3.6, 13.8), (-6.6, 8.8), (-4.2, 3.0), (-7.4, -5.0), (-7.4, -5.0), (7.4, -5.0), (7.4, -5.0)], 50)
    parts.append(made("frame", slab(front(hole[:, 0], hole[:, 1], ahead=102.6), 1.7, 1.9), ((30, 8), (14, 5), None)))
    hinge = front(61.5, 3.0) + (-2.0, 1.5, 0)
    parts += arms(hinge + (-10, 3.4, 0.6), 1.8, 1.7, high=9.0)
    bow = hinge + (-9.5, 3.0, 0.4)
    for lift, size in ((7.2, 5.6), (-7.2, 5.6), (0, 5.6)):
        middle = bow + ((0, 0, lift) if lift else (9.0, -2.4, 0))
        loop = np.stack([middle + np.array((math.cos(b), -0.3 * math.cos(b), math.sin(b))) * size for b in np.linspace(0, math.tau, 20, endpoint=False)])
        parts += pair("frame", cord(loop, 1.6, 7, closed=True, up=(0, 1, 0)), ((16, 6), (8, 4), None))
    path = arm_path(hinge + (-10, 3.4, 0.6))
    for back, tall in ((0.40, 7.5), (0.46, 5.0), (0.52, 8.5)):
        spot = path[int(back * len(path))]
        parts += pair("frame", slab(np.stack([spot, spot - (0, -0.6, tall * 0.6), spot - (0, -0.6, tall)]), 1.7, 1.5, closed=False), ((3, 8), (2, 4), None))
    return parts


def verdict(_):
    """A judge's shades: heavy brow bars like the beam of a scale, thin gold rims hung under them."""
    shape = [(-20, 11.0), (-20, 11.0), (2, 13.4), (26, 12.5), (26, 12.5), (25.5, -3), (17, -16.4), (0, -19.4), (-14.5, -13.4), (-20.6, -0.5)]
    rim = eye(shape, 60)
    parts = pair("metal", cord(rim, 1.35, 8, closed=True, up=(1, 0, 0)), ((38, 6), (18, 4), None))
    parts += [lens(rim, side=s, dome=1.6) for s in (1, -1)]
    beam = np.array(((11.0, 9.4), (13.5, 13.4), (24, 16.2), (40, 17.6), (54, 17.4), (62.5, 18.6), (66, 20.4)))
    line = curve(front(beam[:, 0], beam[:, 1], ahead=101.8), 26)
    parts += pair("frame", slab(line, np.interp(np.linspace(0, 1, 26), (0, 0.15, 0.6, 0.85, 1), (2.6, 4.6, 5.0, 5.4, 2.4)), np.interp(np.linspace(0, 1, 26), (0, 0.15, 0.9, 1), (2.0, 3.2, 3.2, 1.8)), closed=False), ((18, 12), (9, 6), (5, 4)))
    saddle = np.array(((13, 11.6), (6, 13.6), (0, 14.4), (-6, 13.6), (-13, 11.6)))
    parts.append(made("metal", slab(curve(front(saddle[:, 0], saddle[:, 1], ahead=102.8), 13), 2.4, 1.5, closed=False), ((9, 8), (5, 4), (3, 3))))
    # A small pan of the scale hangs at each end of the beam.
    end = front(63.5, 17.0) + (2.0, 1.6, 0)
    parts += pair("metal", plate([(-4.2, 3.2), (4.2, 3.2), (3.4, -0.6), (0, -2.8), (-3.4, -0.6)], 1.6, (end, (1, 0.42, 0), (0, 0, 1)), 1.2), ((4, 5), (3, 5), None))
    corner = front(64.0, 17.0)
    parts += arms(corner + (-1.6, 1.6, -0.2), (5.2, 4.2, 3.0, 2.6, 3.4, 3.0), (1.8, 1.6, 1.4, 1.4, 1.5, 1.2), high=9.5)
    return parts + pads(wire=front(12.6, -4.0))


# ---- Goggles and a mask ----

def strap_path(start, high, off, count=40):
    """A line round the back of the head from one side of the face to the other, `off` from the scalp."""
    a = np.linspace(start, math.tau - start, count)
    spots = np.stack([110 * np.cos(a), 90 * np.sin(a), high(np.abs(a - math.pi) / (math.pi - start))], -1)
    level = spots[:, 2].copy()
    for _ in range(4):
        spots = onto(scalp, spots, off, 6)
        spots[:, 2] = level
    return spots


def ribbon(slot, path, tall, thick, counts):
    """A flat band lying on the head."""
    path = np.asarray(path, float)
    along = unit(np.gradient(path, axis=0))
    out = unit(path * (1, 1, 0))
    out = unit(out - along * (out * along).sum(1, keepdims=True))
    up = np.cross(along, out)
    tall = np.broadcast_to(np.asarray(tall, float), len(path))[:, None, None]
    return made(slot, capped(path[:, None] + up[:, None] * SLAB[None, :, :1] * tall + out[:, None] * SLAB[None, :, 1:] * thick), counts)


def pearl(_):
    """A pearl diver's goggles: two deep cups in soft skirts, pearls set round their rims, and a strap round the head."""
    parts = []
    a = np.linspace(0, math.tau, 60, endpoint=False)
    middle = np.array((33.5, -1.0))
    flat = lambda r: np.stack([middle[0] + 26.5 * r * np.cos(a), middle[1] + 23.5 * r * np.sin(a)], -1)

    def skin(points):
        """How far ahead the face is behind a place on the front."""
        ahead = np.linspace(40, 112, 80)
        out = []
        for y, z in points:
            far = head(np.stack([ahead, np.full(80, abs(y)), np.full(80, z)], -1))
            inside = ahead[far < 0]
            out.append(inside.max() if len(inside) else 40.0)
        return np.array(out)

    foot = skin(flat(1.02))
    foot = np.maximum(foot, 60)
    near = lambda r, ahead: np.concatenate([np.broadcast_to(ahead, 60)[:, None], flat(r)], 1)
    ahead = 104.5 - (flat(1.0)[:, 0] ** 2) / 230
    skirt = np.stack([near(0.98, foot - 1), near(1.08, foot + 0.5), near(1.05, foot + 4), near(0.96, mix(foot, ahead, 0.62)), near(0.97, ahead - 3)])
    parts += pair("strap", skirt, ((5, 30), (4, 16), (3, 9)))
    cup = np.stack([near(0.97, ahead - 6), near(1.05, ahead - 5), near(1.07, ahead - 1), near(1.02, ahead + 1.6), near(0.9, ahead + 1.8), near(0.87, ahead - 0.6)])
    parts += pair("frame", cup, ((6, 36), (4, 18), (3, 9)))
    parts += [lens(near(0.89, ahead), side=s, dome=2.4) for s in (1, -1)]
    for k in range(12):
        b = (k + 0.5) * math.tau / 12
        spot = np.array((104.5 - (middle[0] + 25.6 * math.cos(b)) ** 2 / 230 + 1.6, middle[0] + 25.6 * math.cos(b), middle[1] + 22.8 * math.sin(b)))
        parts += pair("frame", bead(spot, 2.5), ((4, 7), (3, 4) if k % 2 else None, None))
    parts.append(made("frame", slab(curve(front(np.array((9, 4, 0, -4, -9)), np.array((3, 5.5, 6.2, 5.5, 3)), ahead=103.0), 11), 3.0, 2.2, closed=False), ((8, 10), (4, 5), (3, 4))))
    parts.append(made("metal", bead(np.array((106.0, 0, 6.4)), 2.6), ((5, 8), (3, 5), None)))
    path = strap_path(0.72, lambda t: 14 - 13 * t**2, 5.0)
    path = np.concatenate([[(80, 60.5, 0)], path, [(80, -60.5, 0)]])
    parts.append(ribbon("strap", path, 6.2, 1.2, ((30, 10), (14, 5), (7, 4))))
    return parts + pair("metal", plate([(-4.4, -8), (4.4, -8), (4.4, 8), (-4.4, 8)], 2.0, ((62, 68.5, 4), (0.45, 1, 0), (0, 0, 1)), 1.0), ((4, 4), (3, 4), None))


def bead(at, radius):
    a, up = np.linspace(0, math.tau, 12, endpoint=False), np.linspace(-math.pi / 2, math.pi / 2, 9)
    return np.stack([np.stack([at[0] + radius * math.cos(u) * np.cos(a), at[1] + radius * math.cos(u) * np.sin(a), np.full(12, at[2] + radius * math.sin(u))], -1) for u in up])


def mask(_):
    """A mask of dark cloth over the eyes, shaped to the face and tied behind the head."""

    def cloth(p):
        q = sided(p)
        y, z = q[..., 1], q[..., 2]
        # It dips over the cheeks and comes to a point at the temples.
        top = np.interp(y, (0, 14, 34, 54, 72, 90), (17, 23, 29, 27, 21, 16))
        low = np.interp(y, (0, 8, 14, 30, 48, 60, 72, 90), (-15, -22, -25, -24, -16, -6, 3, 5))
        plain = np.minimum(head(p), egg(p, (70, 0, -4), (34, 24, 20)))
        shell = np.abs(plain - 3.0) - 1.5
        gap = egg(q, (84, 33.5, 0.5), (40, 17.5, 10.5))
        edge = np.maximum(np.maximum(z - top, low - z) * 0.9, 4 - q[..., 0])
        # A seam along its edge, and round the holes.
        welt = 0.9 * np.exp(-(((edge + 2.5) / 1.4) ** 2)) + 0.8 * np.exp(-(((gap - 2.2) / 1.3) ** 2))
        return smax(smax(shell - welt, edge, 2.0), -gap, 2.0)

    block = Block((0, -92, -34), (126, 92, 38), 1.15).add(cloth)
    parts = [molded("frame", block, worth=1.0)]
    path = strap_path(1.42, lambda t: 12 + 0 * t, 4.0, 30)
    parts.append(ribbon("strap", path, np.interp(np.linspace(0, 1, 30), (0, 0.15, 0.85, 1), (7, 4.6, 4.6, 7)), 0.9, ((20, 10), (10, 5), (5, 4))))
    knot = np.array((-107.0, 0.0, 12.0))
    parts.append(made("strap", capped(cord(np.stack([knot + (0, y, 0) for y in (-8, -4, 0, 4, 8)]), np.array((3, 5.2, 5.8, 5.2, 3)), 8)), ((5, 8), (4, 5), None)))
    for s, long, out in ((1, 62, 14), (-1, 50, 17)):
        tail = curve([knot + (0, s * 3, 0), knot + (-8, s * out * 0.6, -14), knot + (-9, s * out, -long * 0.6), knot + (-13, s * (out + 5), -long)], 12)
        parts.append(made("strap", capped(cord(tail, np.linspace(4.5, 6.5, 12), 8, flat=0.16, up=(-1, 0, 0.1))), ((9, 6), (5, 4), (3, 3))))
    return parts


# Every piece, and the triangles that its thinned parts may have close by; the rest tell their own.
EYEWEAR = {
    "eyes-classic": 0, "eyes-partition": 0, "eyes-keyholder": 0, "eyes-pearl": 0, "eyes-verdict": 0,
    "eyes-glasses": 0, "eyes-monocle": 0, "eyes-shades": 0, "eyes-mask": 1500,
}
MAKERS = {
    "eyes-classic": classic, "eyes-partition": partition, "eyes-keyholder": keyholder, "eyes-pearl": pearl, "eyes-verdict": verdict,
    "eyes-glasses": glasses, "eyes-monocle": monocle, "eyes-shades": shades, "eyes-mask": mask,
}


def build(name):
    """The pieces of one of them."""
    return MAKERS[name](name)
