"""The game's larger ships, each a design of its own: the island ferry, the city's excursion steamer, a cruise liner and a
container ship.

Hulls follow the client's shipArt.ts, so every ship keeps the length, beam, waterline and deck height the game draws.
A ship lies along x with its bow to +x and its waterline at z = 0, in units of an eighth of a tile (`K` to a tile).
"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from harbour import bricks, rods
from kit import ball, blend, box, drum, loft, natural, paint, place, skin, solid, torus, tube
from solids import Made

K = 8.0
# Units to one of the game's art units of height.
ART = K / 39.19
STATIONS = 64
AFT_FULL = 0.22
WHITE, NAVY = 0xF4EFE6, 0x2C3E66
GLASS, SOOT, RUBBER = 0x1E2C36, 0x211F24, 0x1C1A1E
TEAK, VARNISHED = 0xB98A56, 0x8A4A24
ORANGE = 0xF0722A


# ---------- Surfaces ----------

class Look(Made):
    """A material that knows where along the ship and how high above the water it is."""

    def __init__(self, name):
        super().__init__(name)
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.links.new(self.where, split.inputs[0])
        self.x, self.y, self.z = split.outputs

    def flat(self, color):
        node = self.nodes.new("ShaderNodeRGB")
        node.outputs[0].default_value = color
        return node.outputs[0]


def plated(color, rust=0.35, plate=(2.3, 0.95), slime=0.55):
    """Painted steel plates: faint welds, rust weeping from the seams, and weed where the water reaches."""
    m = Look("plated")
    tone = m.vary(m.flat(natural(color)), m.noise(0.8, 8), 0.14)
    runs = m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(2.6, 7, (1, 1, 0.09)), 0.56), 5.0, True)
    patch = m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(0.5, 4), 0.42), 3.0, True)
    tone = m.mix(tone, (0.2, 0.075, 0.03, 1), m.sums("MULTIPLY", m.sums("MULTIPLY", runs, patch), rust))
    low = m.sums("MULTIPLY", m.sums("SUBTRACT", 0.62, m.sums("ADD", m.z, m.sums("MULTIPLY", m.noise(3, 6), 0.5))), 3.5, True)
    tone = m.mix(tone, (0.05, 0.06, 0.035, 1), m.sums("MULTIPLY", low, slime))
    seam = m.sums("MAXIMUM", m.sums("LESS_THAN", m.saw(m.x, plate[0]), 0.018), m.sums("LESS_THAN", m.saw(m.z, plate[1]), 0.04))
    dents = m.noise(1.1, 2)
    m.shader.inputs["Coat Weight"].default_value = 0.35
    m.shader.inputs["Coat Roughness"].default_value = 0.16
    return m.finish(m.mix(tone, (0.7, 0.7, 0.7, 1), m.sums("MULTIPLY", seam, 0.3), "MULTIPLY"), m.sums("ADD", 0.34, m.sums("MULTIPLY", runs, 0.3)), m.sums("SUBTRACT", dents, m.sums("MULTIPLY", seam, 0.5)), 0.03, 0.5)


def decking(color, board=0.16, worn=0.35):
    """Laid planks along the ship with dark caulking, bleached where people walk."""
    m = Look("decking")
    joint = m.sums("LESS_THAN", m.saw(m.y, board), 0.11)
    wood = m.noise(9, 6, (0.12, 1.6, 1))
    tone = m.vary(m.vary(m.flat(natural(color)), m.piece(m.y, board), 0.16), wood, 0.22)
    tone = m.mix(tone, (0.62, 0.55, 0.45, 1), m.sums("MULTIPLY", m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(0.7, 6), 0.45), 3.0, True), worn))
    return m.finish(m.mix(tone, (0.03, 0.025, 0.02, 1), m.sums("MULTIPLY", joint, 0.75)), 0.72, m.sums("SUBTRACT", wood, joint), 0.012)


def white_paint(streaks=0.3):
    """The white of cabins at sea: rain marks below every ledge, a warm grey in the corners."""
    m = Look("white")
    tone = m.weathered(m.flat(natural(0xFFFBF2)), 0.07, 0.55, streaks)
    m.shader.inputs["Coat Weight"].default_value = 0.25
    return m.finish(tone, 0.4, m.noise(14, 5), 0.004, 0.3)


def pane():
    return paint(GLASS, 0.05, kind="varnish")


def steel_deck(color):
    return paint(color, 0.7, kind="stone")


# ---------- Hulls ----------

class Hull:
    """A hull's lines: as wide at deck height as the game draws it, finer at the waterline, with a raked bow."""

    def __init__(self, length, beam, stern, bow, power, free, sheer, band, rake=0.03, flare=0.55):
        self.long, self.beam = length * K, beam * K
        self.stern, self.bow, self.power = stern, bow, power
        self.free, self.sheer, self.band = free * ART, sheer * ART, band * ART
        self.rake, self.flare = rake * self.long, flare
        self.t = 1 - (1 - np.linspace(0, 1, STATIONS + 1)) ** 1.5

    def half(self, t):
        t = np.asarray(t, dtype=float)
        wide = self.beam / 2
        fore = wide * (1 - (np.clip(t - self.bow, 0, None) / (1 - self.bow)) ** self.power)
        aft = wide * (self.stern + (1 - self.stern) * np.sin(np.clip(t / AFT_FULL, 0, 1) * math.pi / 2))
        return np.where(t >= self.bow, fore, aft)

    def deck(self, t):
        """How high the deck is at a share of the way from stern to bow."""
        return self.free + self.sheer * np.clip(2 * np.asarray(t, dtype=float) - 1, 0, None) ** 2

    def at(self, x):
        return x / self.long + 0.5

    def side(self, height, out=0.0):
        """One side from stern to bow at the heights `height(t)`, `out` proud of the plating."""
        t = self.t
        z = np.asarray(height(t), dtype=float) * np.ones_like(t)
        up = np.clip(z / self.deck(t), -0.2, 1.4)
        below = np.clip(1 - up, 0, None)
        fine = self.flare * np.clip((t - 0.55) / 0.45, 0, 1) ** 1.4 + 0.05
        wide = self.half(t) * (1 - fine * below ** 1.5 + fine * 0.12 * np.clip(up - 1, 0, None))
        x = (t - 0.5) * self.long - self.rake * below ** 1.2 * np.clip((t - 0.7) / 0.3, 0, 1) ** 2 + 0.05 * self.free * below * np.clip((0.06 - t) / 0.06, 0, 1)
        x = x + self.rake * 0.35 * np.clip(up - 1, 0, None) * np.clip((t - 0.7) / 0.3, 0, 1) ** 2
        if out:
            dx, dy = np.gradient(x), np.gradient(wide)
            size = np.hypot(dx, dy) + 1e-9
            x, wide = x - dy / size * out, wide + dx / size * out
        return np.stack([x, np.maximum(wide, 0.03), z], -1)

    def loop(self, height, out=0.0):
        side = self.side(height, out)
        return np.concatenate([side * (1, -1, 1), side[::-1]])

    def strip(self, rows, color):
        """A skin round the hull through (height, out) rows; heights are numbers or functions of t."""
        made = [self.loop(h if callable(h) else (lambda t, h=h: h + 0 * t), out) for h, out in rows]
        part = skin(made, color)
        part.data.set_sharp_from_angle(angle=math.radians(42))
        return part

    def rows(self, low, high, count, out=0.0):
        """Evenly spaced rows between two heights, for `strip`."""
        a = low if callable(low) else (lambda t: low + 0 * t)
        b = high if callable(high) else (lambda t: high + 0 * t)
        return [((lambda t, k=k: a(t) + (b(t) - a(t)) * k), out) for k in np.linspace(0, 1, count)]

    def plating(self, bottom, boot, topsides, trim, rust=0.35):
        """The hull in its painted bands, with a sheer strake along the top."""
        line = self.band + self.free * 0.1
        self.strip(self.rows(-0.01, self.band, 5), plated(bottom, rust, slime=0.8))
        self.strip(self.rows(self.band, line, 2), plated(boot, rust * 0.5, slime=0.3))
        self.strip(self.rows(line, lambda t: self.deck(t) - self.free * 0.14, 8), plated(topsides, rust))
        self.strip(self.rows(lambda t: self.deck(t) - self.free * 0.14, lambda t: self.deck(t), 2), plated(trim, rust * 0.6))

    def belt(self, low, high, out, color):
        """A rubbing strake standing proud of the plating, its heights measured from the deck."""
        self.strip([(lambda t: self.deck(t) + low, 0), (lambda t: self.deck(t) + low + 0.02, out), (lambda t: self.deck(t) + high - 0.02, out), (lambda t: self.deck(t) + high, 0)], color)

    def floor(self, color, inset=0.03, drop=0.0):
        """The deck, cambered so that rain runs off."""
        rows = []
        for x, wide, z in self.side(lambda t: self.deck(t)):
            w = max(wide - inset, 0.01)
            rows.append([(x - (0.06 if wide < 0.1 else 0), w * s, z - drop + 0.05 * (1 - s * s) * min(1, wide)) for s in np.linspace(-1, 1, 9)])
        skin(rows, color, closed=False)

    def bulwark(self, start, high, color, cap):
        """Solid plating above the deck from a share of the length forward, capped with a rail."""
        rise = lambda t: high * np.clip((t - start) / 0.05, 0, 1)
        for out in (0.0, -0.09):
            self.strip([(lambda t, k=k: self.deck(t) + rise(t) * k - 0.02, out) for k in (0, 0.5, 1)], color)
        self.strip([(lambda t: self.deck(t) + rise(t) - 0.02, -0.13), (lambda t: self.deck(t) + rise(t) + 0.05, -0.13), (lambda t: self.deck(t) + rise(t) + 0.05, 0.05), (lambda t: self.deck(t) + rise(t) - 0.02, 0.05)], cap)

    def rail(self, start, stop, high, color, inset=0.12, pitch=0.85, wires=2):
        """Open rails along both sides between two shares of the length."""
        for s in (-1, 1):
            side = self.side(lambda t: self.deck(t), -inset)
            path = [Vector((x, s * w, z)) for (x, w, z), t in zip(side, self.t) if start <= t <= stop]
            railing(path, high, color, pitch, wires)


def railing(path, high, color, pitch=0.85, wires=2, thick=0.022):
    """Posts and wires along a path of deck points, under a stouter top rail."""
    path = [Vector(p) for p in path]
    marks = np.cumsum([0] + [(b - a).length for a, b in zip(path, path[1:])])
    count = max(1, round(marks[-1] / pitch))
    spots = []
    for want in np.linspace(0, marks[-1], count + 1):
        i = min(int(np.searchsorted(marks, want, "right")) - 1, len(path) - 2)
        spots.append(path[i].lerp(path[i + 1], (want - marks[i]) / max(marks[i + 1] - marks[i], 1e-6)))
    up = Vector((0, 0, 1))
    lines = [(p, p + up * high) for p in spots]
    for k in range(1, wires + 1):
        lines += [(a + up * high * k / (wires + 1), b + up * high * k / (wires + 1)) for a, b in zip(path, path[1:])]
    rods(lines, thick * 0.75, color, 5)
    rods([(a + up * high, b + up * high) for a, b in zip(path, path[1:])], thick * 1.5, color, 6)


def around(x0, x1, half, z, front=0.0, steps=14):
    """The corners round a deck, from the stern's port side; `front` rounds its forward end by that much."""
    if front <= 0:
        return [(x0, half, z), (x1, half, z), (x1, -half, z), (x0, -half, z), (x0, half, z)]
    bend = [(x1 - front + front * math.cos(a), half * math.sin(a), z) for a in np.linspace(math.pi / 2, -math.pi / 2, steps)]
    return [(x0, half, z), *bend, (x0, -half, z), (x0, half, z)]


# ---------- What stands on deck ----------

def cabin(x0, x1, half, z0, z1, color, front=0.0, corner=0.12):
    """A deckhouse's walls; its forward end runs round in a curve `front` deep."""
    if front > 0:
        plan = around(x0, x1, half, 0, front, 26)[:-1]
        return loft([[(x, y, z) for x, y, _ in plan] for z in (z0, z1)], color, 0.03)
    return box(((x0 + x1) / 2, 0, (z0 + z1) / 2), (x1 - x0, half * 2, z1 - z0), color, corner)


def roof(x0, x1, half, z, color, thick=0.12, over=0.2, front=0.0):
    """A deck laid over a deckhouse, with a lip all round."""
    plan = around(x0 - over, x1 + over, half + over, 0, front + over if front > 0 else 0, 26)[:-1]
    return loft([[(x, y, w) for x, y, _ in plan] for w in (z, z + thick)], color, 0.03)


class Glazing:
    """Collects a ship's windows, so all of them become a few meshes."""

    def __init__(self, frame, glass=None, trim=0.07):
        self.frame, self.glass, self.trim = frame, glass or pane(), trim
        self.bars, self.panes, self.blinds = [], [], []

    def one(self, at, across, high, normal, blind=0.0):
        """A framed window about `at` on a wall facing along x or y."""
        x, y, z = at
        nx, ny = normal
        t = self.trim

        def slab(du, dz, wide, tall, out, deep):
            size = (deep, wide, tall) if nx else (wide, deep, tall)
            return ((x + nx * out + (0 if nx else du), y + ny * out + (du if nx else 0), z + dz), size)

        self.panes.append(slab(0, 0, across, high, 0.0, 0.05))
        if blind:
            self.blinds.append(slab(0, high * (1 - blind) / 2, across * 0.96, high * blind, 0.012, 0.05))
        for s in (-1, 1):
            self.bars += [slab(s * (across + t) / 2, 0, t, high + 2 * t, 0.012, 0.09), slab(0, s * (high + t) / 2, across, t, 0.012, 0.09)]

    def sides(self, x0, x1, half, z, high, pitch, share=0.8, rng=None, skip=()):
        """Rows along both long walls."""
        count = max(1, round((x1 - x0) / pitch))
        step = (x1 - x0) / count
        for i in range(count):
            if i in skip:
                continue
            for s in (-1, 1):
                self.one((x0 + (i + 0.5) * step, s * half, z), step * share, high, (0, s), rng.choice((0, 0, 0.3, 0.55)) if rng else 0)

    def end(self, x, half, z, high, pitch, way=1, share=0.8):
        """A row across a forward or an after wall."""
        count = max(1, round(half * 2 / pitch))
        step = half * 2 / count
        for i in range(count):
            self.one((x, -half + (i + 0.5) * step, z), step * share, high, (way, 0))

    def bend(self, x1, front, half, z, high, count, share=0.78):
        """A row round a curved forward end."""
        turns = np.linspace(math.pi / 2, -math.pi / 2, count * 8 + 1)
        for i in range(count):
            mine = turns[i * 8:(i + 1) * 8 + 1]
            mid, wide = (mine[0] + mine[-1]) / 2, (mine[0] - mine[-1]) * share / 2
            rows = [[(x1 - front + (front + out) * math.cos(a), (half + out) * math.sin(a), z + h) for a in np.linspace(mid + wide, mid - wide, 6)] for h in (-high / 2, high / 2) for out in (0.03,)]
            skin(rows, self.glass, closed=False)

    def done(self, bevel=0.0):
        if self.panes:
            bricks(self.panes, self.glass, 0)
        if self.bars:
            bricks(self.bars, self.frame, bevel)
        if self.blinds:
            bricks(self.blinds, paint(0xE8DCC2, 0.9, kind="cloth"), 0)


def funnel(x, z, high, rx, ry, rake, body, stripe, pipes=2):
    """A raked oval funnel with a painted band, a sooty top and its exhausts standing out of it."""
    turn = np.linspace(0, math.tau, 44, endpoint=False)

    def ring(k, grow=1.0):
        return [(x - rake * high * k + rx * grow * (1 - 0.08 * k) * math.cos(a), ry * grow * (1 - 0.08 * k) * math.sin(a), z + high * k + 0.06 * rx * math.cos(a) * -k) for a in turn]

    for low, top, color in ((0, 0.55, body), (0.55, 0.77, stripe), (0.77, 1.0, SOOT)):
        skin([ring(low), ring((low + top) / 2), ring(top)], plated(color, 0.25, (1.3, 0.8), 0) if color != SOOT else paint(SOOT, 0.75, kind="stone"))
    for k in (0.0, 0.55, 0.77, 0.985):
        skin([ring(k, 1.0), ring(k, 1.045), ring(k + 0.02, 1.045), ring(k + 0.02, 1.0)], paint(SOOT if k > 0.9 else blend(body, 0x000000, 0.12), 0.5))
    skin([ring(0.93, 0.95), ring(0.93, 0.02)], paint(0x0C0B0D, 0.95, kind="stone"))
    for i in range(pipes):
        px = x - rake * high + (i - (pipes - 1) / 2) * rx * 0.75
        tube([(px + 0.1 * high * rake, 0, z + high * 0.86), (px, 0, z + high * 1.02), (px - 0.14, 0, z + high * 1.1)], rx * 0.2, paint(0x5A534E, 0.55, 0.7, kind="metal"))


def mast(x, z, high, color, yard=1.0, radar=True, thick=0.07):
    """A signal mast with a yard, a turning radar, lamps and stays."""
    pole = paint(color, 0.45, kind="varnish")
    tube([(x, 0, z), (x - 0.05 * high, 0, z + high)], thick, pole, smooth=False)
    rods([((x + 0.55, s * 0.45, z), (x - 0.02 * high, 0, z + high * 0.55)) for s in (-1, 1)], thick * 0.5, pole, 8)
    top = Vector((x - 0.05 * high, 0, z + high))
    rods([((x - 0.04 * high, -yard, z + high * 0.78), (x - 0.04 * high, yard, z + high * 0.78)), ((x - 0.045 * high, -yard * 0.55, z + high * 0.9), (x - 0.045 * high, yard * 0.55, z + high * 0.9))], thick * 0.45, pole, 8)
    rods([((x - 0.04 * high, s * yard * 0.95, z + high * 0.78), (x - 0.3, s * yard * 1.1, z)) for s in (-1, 1)], 0.012, paint(0x55504C, 0.6), 4)
    if radar:
        box((x + 0.3, 0, z + high * 0.6), (0.5, 0.5, 0.06), pole, 0.01)
        drum((x + 0.34, 0, z + high * 0.6 + 0.12), 0.13, 0.2, paint(WHITE, 0.4, kind="varnish"))
        box((x + 0.34, 0, z + high * 0.6 + 0.28), (0.13, 1.35, 0.12), paint(WHITE, 0.4, kind="varnish"), 0.03, (0, 0, 28))
    for k, glow in ((0.42, 0xFFF4D0), (0.97, 0xFFF4D0)):
        drum((x - 0.05 * high * k + 0.1, 0, z + high * k), 0.07, 0.15, paint(glow, 0.3, 0, 0.8), sides=16)
    rods([(top, top + Vector((0, 0, 0.9))), (top + Vector((0, 0.14, 0)), top + Vector((0, 0.14, 0.6)))], 0.014, paint(0xD8D8D8, 0.5), 5)
    return top


def lifebuoy(at, turn=(90, 0, 0), size=0.3):
    """A ring of orange and white."""
    band = np.linspace(0, math.tau, 49)
    parts = [torus((0, 0, 0), size, size * 0.24, paint(0xE8602A, 0.6, kind="cloth"), sides=32)]
    for k in range(4):
        a = band[k * 12:k * 12 + 4]
        parts.append(tube([(size * math.cos(t), size * math.sin(t), 0) for t in a], size * 0.26, paint(0xF2EDE0, 0.7, kind="cloth")))
    return place(parts, at, turn)


def pod(at, long=1.1, radius=0.27):
    """An inflatable raft packed in its white drum, strapped to a cradle."""
    x, y, z = at
    drum((x, y, z + radius + 0.08), radius, long, paint(0xEFECE4, 0.45, kind="varnish"), sides=28, bevel=0.05, turn=(0, 90, 0))
    for k in (-0.3, 0, 0.3):
        drum((x + k * long, y, z + radius + 0.08), radius + 0.012, 0.045, paint(0x3A3A3E, 0.6), sides=28, turn=(0, 90, 0))
    bricks([((x + k * long, y, z + 0.09), (0.08, radius * 1.7, 0.18)) for k in (-0.3, 0.3)], paint(0x8A8E92, 0.5, 0.6))


def tender(at, long, wide, high, low_color, top_color, windows=True):
    """A closed lifeboat, hull below and canopy above."""
    x, y, z = at
    ends = np.linspace(-1, 1, 22)

    def shell(turns, lift, squash):
        rows = []
        for e in ends:
            r = (1 - abs(e) ** 3.2) ** 0.55
            rows.append([(x + e * long / 2, y + math.cos(a) * wide / 2 * r, z + high * 0.45 + lift + math.sin(a) * high * squash * (0.35 + 0.65 * r)) for a in turns])
        return rows

    skin(shell(np.linspace(-math.pi, 0, 15), 0, 0.45), paint(low_color, 0.4, kind="varnish"), closed=False)
    skin(shell(np.linspace(0, math.pi, 15), 0, 0.55), paint(top_color, 0.42, kind="varnish"), closed=False)
    skin([[(x + p[0], y + p[1], z + high * 0.45 + dz) for p in [(e * long / 2 * 1.01, s * wide / 2 * (1 - abs(e) ** 3.2) ** 0.55 * 1.05) for s in (1, -1) for e in (ends if s > 0 else ends[::-1])]] for dz in (-0.03, 0.03)], paint(0x2C2A2E, 0.7))
    if windows:
        bricks([((x + e * long, y + s * wide * 0.44, z + high * 0.66), (long * 0.1, wide * 0.1, high * 0.13)) for e in (-0.24, -0.08, 0.08, 0.24) for s in (-1, 1)], pane())


def davits(at, long, high, side, color):
    """The two arms a boat hangs from, reaching out over the side."""
    x, y, z = at
    for e in (-0.32, 0.32):
        tube([(x + e * long, y - side * 0.5, z), (x + e * long, y - side * 0.45, z + high * 0.8), (x + e * long, y - side * 0.15, z + high * 1.1), (x + e * long, y + side * 0.12, z + high)], 0.05, paint(color, 0.45))
        rods([((x + e * long, y + side * 0.1, z + high), (x + e * long, y + side * 0.05, z + high * 0.55))], 0.014, paint(0x3A3634, 0.7), 5)


def cowl(at, size=0.24, turn=0.0, color=WHITE, mouth=0xB8402E):
    """A ventilator with its mouth to the wind."""
    parts = [drum((0, 0, size * 1.1), size * 0.42, size * 2.2, paint(color, 0.42, kind="varnish"), sides=20)]
    parts.append(tube([(0, 0, size * 2.1), (0, 0, size * 2.7), (size * 0.5, 0, size * 3.0), (size * 0.75, 0, size * 3.0)], size * 0.44, paint(color, 0.42, kind="varnish")))
    parts.append(drum((size * 0.86, 0, size * 3.0), size * 0.5, size * 0.42, paint(color, 0.42, kind="varnish"), size * 0.72, sides=24, turn=(0, 90, 0)))
    parts.append(drum((size * 1.05, 0, size * 3.0), size * 0.64, size * 0.06, paint(mouth, 0.8), sides=24, turn=(0, 90, 0)))
    return place(parts, at, (0, 0, turn))


def windlass(x, z, size=1.0):
    """The anchor winch with its two chains, and the bitts beside it."""
    iron = paint(0x3E4248, 0.55, 0.6, kind="metal")
    box((x, 0, z + 0.12 * size), (0.5 * size, 1.1 * size, 0.24 * size), iron, 0.04)
    drum((x, 0, z + 0.36 * size), 0.17 * size, 1.5 * size, iron, sides=24, turn=(90, 0, 0))
    for s in (-1, 1):
        drum((x, s * 0.42 * size, z + 0.36 * size), 0.27 * size, 0.12 * size, iron, sides=24, turn=(90, 0, 0))
        tube([(x + 0.2 * size, s * 0.42 * size, z + 0.5 * size), (x + 0.75 * size, s * 0.38 * size, z + 0.14 * size), (x + 1.2 * size, s * 0.34 * size, z + 0.08 * size)], 0.05 * size, paint(0x4A3A30, 0.8, kind="stone"))


def bitts(x, y, z, size=0.2):
    iron = paint(0x2E3136, 0.55, 0.6, kind="metal")
    for e in (-1, 1):
        drum((x + e * size, y, z + size * 0.7), size * 0.42, size * 1.4, iron, sides=16)
        drum((x + e * size, y, z + size * 1.45), size * 0.55, size * 0.16, iron, sides=16)


def coil(x, y, z, size=0.3):
    """A mooring line coiled down on deck."""
    turns = np.linspace(0, math.tau * 5, 90)
    tube([(x + size * (0.45 + 0.55 * a / turns[-1]) * math.cos(a), y + size * (0.45 + 0.55 * a / turns[-1]) * math.sin(a), z + 0.05 + 0.03 * math.sin(a * 0.7)) for a in turns], size * 0.09, paint(0xC8AE7C, 0.9, kind="cloth"))


def anchor(hull, t, z, size=0.5):
    """An anchor drawn up into its pipe on each bow."""
    iron = paint(0x26282C, 0.6, 0.5, kind="metal")
    side = hull.side(lambda s: z + 0 * s, 0.05)
    i = int(np.argmin(np.abs(hull.t - t)))
    (x, w, _), (x1, w1, _) = side[i], side[i + 1]
    lean = math.degrees(math.atan2(w1 - w, x1 - x))
    for s in (-1, 1):
        parts = [drum((0, 0, 0), size * 0.36, 0.05, iron, sides=20, turn=(90, 0, 0)), box((0, 0, -size * 0.35), (size * 0.16, 0.12, size), iron, 0.02), box((0, -0.03, -size * 0.85), (size * 0.95, 0.14, size * 0.22), iron, 0.03)]
        parts += [box((e * size * 0.42, -0.05, -size * 0.62), (size * 0.16, 0.12, size * 0.5), iron, 0.03, (0, e * 18, 0)) for e in (-1, 1)]
        place(parts, (x, s * w, z), (0, 0, s * lean + (180 if s > 0 else 0)))


def pennant(at, wide, high, color, seed=0.0):
    """A flag streaming aft."""
    x, y, z = at
    rows = [[(x - wide * u, y + 0.12 * wide * math.sin(u * 7 + seed) * u, z - high * v - 0.16 * wide * u * u) for v in np.linspace(0, 1, 7)] for u in np.linspace(0, 1, 20)]
    skin(rows, paint(color, 0.85, kind="cloth"), closed=False)


def bench(x, y, z, long, turn=0.0, color=TEAK):
    """A slatted seat with a back."""
    wood, iron = paint(color, 0.5, kind="wood"), paint(0xE8E4DA, 0.5)
    parts = [bricks([((0, -0.16 + 0.11 * k, 0.42), (long, 0.08, 0.035)) for k in range(4)] + [((0, 0.24, 0.6 + 0.12 * k), (long, 0.03, 0.08)) for k in range(3)], wood)]
    parts.append(rods([((e * long * 0.42, dy, 0), (e * long * 0.42, dy + (0.04 if dy > 0 else 0), 0.86 if dy > 0 else 0.42)) for e in (-1, 1) for dy in (-0.16, 0.2)], 0.022, iron, 6))
    return place(parts, (x, y, z), (0, 0, turn))


# ---------- The island ferry ----------

FERRY = Hull(2.8, 0.95, 0.86, 0.64, 2.1, 10, 4, 3.5, rake=0.03)


def island_ferry():
    """A stout blue workhorse with an orange funnel, tyres along her sides and rafts on her boat deck."""
    rng = random.Random(4)
    hull, fd = FERRY, FERRY.free
    white, blue = white_paint(0.45), 0x2C4F7A
    trim, rubber = paint(blue, 0.45, kind="varnish"), paint(RUBBER, 0.85, kind="leather")
    hull.plating(0x8A2F2A, WHITE, blue, blue, 0.75)
    hull.belt(-0.34, -0.12, 0.13, rubber)
    hull.floor(steel_deck(0x4E7A68))
    hull.bulwark(0.74, 0.62, plated(blue, 0.3, slime=0), paint(WHITE, 0.45, kind="varnish"))
    hull.rail(0.0, 0.06, 0.85, paint(WHITE, 0.45), pitch=0.7)
    aft, fore, half = -1.15 * K, 0.6 * K, 0.375 * K
    top = fd + 12 * ART
    cabin(aft, fore, half, fd - 0.1, top, white)
    glazing = Glazing(paint(0xD8D6CC, 0.4, kind="varnish"))
    glazing.sides(aft + 2.3, fore - 0.35, half, fd + 1.36, 0.95, 1.32, 0.84, rng, skip=(4,))
    glazing.end(fore, half - 0.35, fd + 1.36, 0.95, 1.2, 1, 0.84)
    for s in (-1, 1):
        # A stripe below the windows, and sliding doors aft and amidships.
        box(((aft + fore) / 2, s * (half + 0.012), fd + 0.38), (fore - aft - 0.1, 0.03, 0.34), trim, 0.01)
        for x in (aft + 1.2, aft + 2.3 + 1.32 * 4.5):
            box((x, s * (half + 0.03), fd + 1.02), (1.0, 0.07, 2.02), paint(blend(blue, 0xFFFFFF, 0.12), 0.42, kind="varnish"), 0.02)
            box((x, s * (half + 0.05), fd + 1.42), (0.56, 0.07, 0.72), pane(), 0.02)
            rods([((x + 0.4, s * (half + 0.11), fd + 0.85), (x + 0.4, s * (half + 0.11), fd + 1.25))], 0.02, paint(0xD8D8D8, 0.3, 0.9), 6)
    box((fore + 0.012, 0, fd + 0.38), (0.03, half * 2 - 0.1, 0.34), trim, 0.01)
    # The after wall: a wide door onto the deck between two windows, and the ladder up to the boats.
    box((aft - 0.012, 0, fd + 0.38), (0.03, half * 2 - 0.1, 0.34), trim, 0.01)
    box((aft - 0.03, 0, fd + 1.02), (0.07, 1.5, 2.02), paint(blend(blue, 0xFFFFFF, 0.12), 0.42, kind="varnish"), 0.02)
    for s in (-1, 1):
        box((aft - 0.05, s * 0.36, fd + 1.42), (0.07, 0.48, 0.72), pane(), 0.02)
        glazing.one((aft, s * 1.75, fd + 1.4), 1.0, 0.85, (-1, 0))
    ladder = [((aft - 0.62, y, fd), (aft - 0.2, y, top + 0.95)) for y in (2.25, 2.7)]
    rods(ladder + [((aft - 0.62 + 0.42 * t, 2.25, fd + (top + 0.95 - fd) * t), (aft - 0.62 + 0.42 * t, 2.7, fd + (top + 0.95 - fd) * t)) for t in np.linspace(0.08, 0.92, 9)], 0.028, paint(0xE4E0D4, 0.5), 6)
    # Boat deck: rafts, vents and rails.
    roof(aft, fore, half, top, white, 0.13, 0.22)
    skin([[(x, y, top + 0.135) for y in (-half - 0.1, half + 0.1)] for x in (aft - 0.1, fore + 0.1)], steel_deck(0x4E7A68), closed=False)
    railing(around(aft - 0.08, fore + 0.08, half + 0.08, top + 0.13), 0.78, paint(WHITE, 0.45), 0.95)
    high = top + 9 * ART
    cabin(-2.6, 0.25 * K, 0.275 * K, top, high, white)
    glazing.sides(-2.4, 0.25 * K - 0.2, 0.275 * K, top + 1.05, 0.82, 1.1, 0.8, rng)
    glazing.end(0.25 * K, 0.275 * K - 0.2, top + 1.05, 0.82, 1.0, 1, 0.82)
    roof(-0.85 * K, 0.25 * K, 0.275 * K, high, white, 0.12, 0.18)
    skin([[(x, y, high + 0.125) for y in (-2.25, 2.25)] for x in (-0.85 * K - 0.1, 0.25 * K + 0.1)], steel_deck(0x9A9E9C), closed=False)
    rods([((x, s * 2.15, top + 0.1), (x, s * 2.15, high)) for x in (-6.75, -5.4, -4.05) for s in (-1, 1)], 0.05, paint(WHITE, 0.45), 10)
    for x in (-6.2, -5.1, -4.0):
        for y in (-1.15, 1.15):
            bench(x, y, top + 0.13, 1.5, -90, 0xD88A3A)
    for x, y in ((3.2, -2.55), (3.2, 2.55), (-7.6, -2.4), (-7.6, 2.4)):
        pod((x, y, top + 0.13))
    # A rescue boat on the starboard quarter, where the drawing hangs its orange boxes.
    tender((-8.55, -1.2, top + 0.2), 2.0, 0.8, 0.66, ORANGE, 0xE8E0D0, False)
    davits((-8.55, -1.6, top + 0.13), 1.6, 1.25, -1, WHITE)
    # Bridge with a raked front and open wings.
    bx0, bx1, bh = -0.15 * K, 0.17 * K, 0.315 * K
    wheel = high + 7 * ART + 0.2
    loft([[(bx0, -y, z), (x, -y, z), (x, y, z), (bx0, y, z)] for z, x, y in ((high + 0.1, bx1, 1.95), (high + 0.62, bx1, 1.95), (wheel, bx1 + 0.24, 1.95))], white, 0.04)
    for y in np.linspace(-1.6, 1.6, 5):
        skin([[(bx1 + 0.03 + 0.02, y - 0.33, high + 0.72), (bx1 + 0.05, y + 0.33, high + 0.72)], [(bx1 + 0.245, y - 0.33, wheel - 0.16), (bx1 + 0.245, y + 0.33, wheel - 0.16)]], pane(), closed=False)
    glazing.sides(bx0 + 0.25, bx1 - 0.05, 1.95, (high + 0.72 + wheel - 0.16) / 2, wheel - high - 0.9, 0.75, 0.84)
    roof(bx0, bx1 + 0.15, 2.0, wheel, trim, 0.12, 0.26)
    box((bx0 + 1.2, 0, wheel + 0.13), (2.3, 3.6, 0.03), white, 0)
    for s in (-1, 1):
        box((bx0 + 1.35, s * 2.32, high + 0.45), (1.5, 0.05, 0.75), white, 0.02)
        lifebuoy((bx0 + 1.3, s * 2.38, high + 0.5), (90, 0, 0), 0.24)
        drum((bx1 - 0.2, s * 2.2, wheel + 0.25), 0.09, 0.2, paint(0x3FB06A if s < 0 else 0xD8402E, 0.3, 0, 1.4), sides=16)
    drum((bx1 - 0.15, 0.9, wheel + 0.36), 0.2, 0.3, paint(0xD8D8D4, 0.3, 0.8), sides=24, turn=(0, 84, 0))
    glazing.done(0.012)
    peak = mast(0.35, wheel + 0.1, 3.3, 0xF0E4C8, 1.0)
    rods([(peak, (10.2, 0, fd + 1.4)), (peak, (-6.6, 0, high + 1.0))], 0.014, paint(0x4A4643, 0.7), 4)
    pennant(peak - Vector((0.05, 0, 0.35)), 1.0, 0.5, 0xE8B23A, 1.0)
    funnel(-0.73 * K, high + 0.12, 15 * ART, 1.02, 0.86, 0.12, 0xD9534F, WHITE)
    for s in (-1, 1):
        cowl((-3.7, s * 1.3, high + 0.12), 0.26, 0, WHITE)
    # Foredeck, clear where the guardian stands, and the after deck.
    z = float(hull.deck(hull.at(9.6)))
    windlass(9.3, z, 0.62)
    for s in (-1, 1):
        bitts(6.0, s * 2.6, float(hull.deck(hull.at(6.0))) + 0.02)
        bitts(-10.2, s * 2.7, fd + 0.02)
    coil(5.7, -1.4, float(hull.deck(hull.at(5.7))) + 0.04, 0.36)
    anchor(hull, 0.93, fd * 0.98, 0.42)
    # Old tyres hung over the side to take the knocks.
    side = hull.side(lambda t: fd - 0.75 + 0 * t, 0.12)
    for x in (-8.6, -5.6, -2.6, 0.4, 3.4, 6.0):
        i = int(np.argmin(np.abs(side[:, 0] - x)))
        lean = math.degrees(math.atan2(side[i + 1, 1] - side[i, 1], side[i + 1, 0] - side[i, 0]))
        for s in (-1, 1):
            place([torus((0, 0, 0), 0.33, 0.13, rubber, sides=30)], (x, s * (side[i, 1] + 0.08), side[i, 2] - 0.05), (90 + 4 * s, 0, s * lean))
            rods([((x, s * (side[i, 1] + 0.12), side[i, 2] + 0.25), (x, s * (side[i, 1] + 0.1), float(hull.deck(hull.at(x))) + 0.05))], 0.025, paint(0xB89A6A, 0.9), 5)
    rods([((-11.0, 0, fd), (-11.55, 0, fd + 2.0))], 0.035, paint(0xF0E4C8, 0.5), 8)
    pennant((-11.5, 0, fd + 1.95), 1.3, 0.75, 0x2C4F7A, 2.4)


# ---------- The city's excursion steamer ----------

STEAMER = Hull(2.8, 0.95, 0.86, 0.64, 2.1, 10, 4, 3.5, rake=0.045, flare=0.62)


def awning(x0, x1, half, z, rise, colors, bay):
    """Striped canvas stretched over hoops, scalloped along its edge."""
    count = round((x1 - x0) / bay)
    step = (x1 - x0) / count
    for i in range(count):
        rows = []
        for k in range(7):
            x = x0 + (i + k / 6) * step
            sag = 0.05 * math.sin(k / 6 * math.pi)
            rows.append([(x, half * math.sin(a), z + rise * math.cos(a) - sag) for a in np.linspace(-math.pi / 2, math.pi / 2, 17)])
        cloth = paint(colors[i % len(colors)], 0.88, kind="cloth")
        skin(rows, cloth, closed=False)
        for s in (-1, 1):
            skin([[(x0 + (i + k / 8) * step, s * half * 1.004, z - h * (0.1 + 0.16 * math.sin(k / 8 * math.pi))) for k in range(9)] for h in (0, 0.5, 1)], cloth, closed=False)


def steamer():
    """The white excursion boat of the old harbour: varnished wheelhouse, arched saloon windows, awnings and flags."""
    rng = random.Random(8)
    hull, fd = STEAMER, STEAMER.free
    white, blue = white_paint(0.22), 0x3D79B8
    varnish, brass = paint(VARNISHED, 0.3, kind="varnish"), paint(0xD8A440, 0.25, 0.9)
    hull.plating(NAVY, 0xD9534F, WHITE, blue, 0.18)
    hull.belt(-0.4, -0.26, 0.09, paint(0x9A6234, 0.45, kind="wood"))
    hull.floor(decking(0xC9A06A))
    hull.rail(0.0, 0.985, 0.72, paint(0xF6F2E8, 0.45), pitch=0.62, wires=3)
    side = hull.side(lambda t: fd * 0.62 + 0 * t, 0.02)
    for x in np.arange(-9.2, 7.6, 1.15):
        i = int(np.argmin(np.abs(side[:, 0] - x)))
        lean = math.degrees(math.atan2(side[i + 1, 1] - side[i, 1], side[i + 1, 0] - side[i, 0]))
        for s in (-1, 1):
            place([torus((0, 0, 0), 0.15, 0.035, brass, sides=24), drum((0, 0, 0), 0.14, 0.03, pane(), sides=24)], (x, s * side[i, 1], side[i, 2]), (90, 0, s * lean))
    # Saloon: varnished panels below, tall arched windows above, a round front.
    aft, fore, half = -1.12 * K, 0.6 * K, 0.36 * K
    top = fd + 12 * ART
    cabin(aft, fore, half, fd - 0.1, top, white, 1.5)
    plan = around(aft, fore, half, 0, 1.5, 26)[:-1]
    loft([[(x * 1.003, y * 1.008, z) for x, y, _ in plan] for z in (fd + 0.05, fd + 0.72)], varnish, 0.02)
    loft([[(x * 1.006, y * 1.016, z) for x, y, _ in plan] for z in (fd + 0.72, fd + 0.79)], paint(0xE9DDBE, 0.45), 0.01)
    spans = np.arange(aft + 0.7, fore - 1.5, 1.02)
    for i, x in enumerate(spans):
        for s in (-1, 1):
            if i in (2, 9):
                box((x, s * (half + 0.03), fd + 1.0), (0.82, 0.08, 1.95), varnish, 0.02)
                box((x, s * (half + 0.05), fd + 1.45), (0.5, 0.08, 0.72), pane(), 0.02)
                continue
            for grow, out, look in ((1.18, 0.02, varnish), (1.0, 0.035, pane())):
                w, h = 0.33 * grow, 0.72
                arch = [(x - w, fd + 0.9 - 0.04 * (grow > 1)), (x + w, fd + 0.9 - 0.04 * (grow > 1))] + [(x + w * math.cos(a), fd + 0.9 + h + w * 0.95 * math.sin(a)) for a in np.linspace(0, math.pi, 12)]
                face = [(px, s * (half + out), pz) for px, pz in arch]
                loft([[(px, s * (half - 0.05), pz) for px, _, pz in face], face], look)
            rods([((x, s * (half + 0.045), fd + 0.92), (x, s * (half + 0.045), fd + 1.9))], 0.014, varnish, 4)
    glazing = Glazing(varnish, trim=0.06)
    glazing.bend(fore, 1.5, half, fd + 1.4, 0.95, 7)
    glazing.end(aft, half - 0.4, fd + 1.35, 0.9, 1.1, -1, 0.7)
    # Promenade deck under its awnings, with benches back to back.
    roof(aft, fore, half, top, white, 0.13, 0.3, 1.5)
    loft([[(x * 1.0, y * 1.0, z) for x, y, _ in around(aft - 0.2, fore + 0.2, half + 0.2, 0, 1.7, 26)[:-1]] for z in (top + 0.13, top + 0.145)], decking(0xC9A06A))
    railing(around(aft - 0.18, fore + 0.18, half + 0.18, top + 0.14, 1.7), 0.74, paint(0xF6F2E8, 0.45), 0.7, 3)
    canvas = top + 1.72
    awning(-7.9, 0.4, 2.55, canvas, 0.42, (blue, 0xF6F0E2), 0.83)
    rods([((x, s * 2.5, top + 0.14), (x, s * 2.5, canvas + 0.03)) for x in np.arange(-7.8, 0.6, 1.63) for s in (-1, 1)] + [((-7.9, s * 2.5, canvas), (0.4, s * 2.5, canvas)) for s in (-1, 1)], 0.035, paint(0xF6F2E8, 0.45), 8)
    for x in np.arange(-7.2, 0.0, 1.3):
        for y in (-1.45, 1.45):
            bench(x, y, top + 0.14, 1.5, -90 if rng.random() < 0.5 else 90, 0xB8743A)
    # Wheelhouse of varnished wood on its own little deck.
    wx, wz = 2.45, top + 0.14
    cabin(wx - 1.35, wx + 1.15, 1.5, wz, wz + 1.9, varnish, 1.0)
    glazing.bend(wx + 1.15, 1.0, 1.5, wz + 1.28, 0.72, 7, 0.86)
    glazing.sides(wx - 1.2, wx + 0.1, 1.5, wz + 1.28, 0.72, 0.62, 0.78)
    roof(wx - 1.35, wx + 1.15, 1.5, wz + 1.9, white, 0.1, 0.24, 1.0)
    for s in (-1, 1):
        lifebuoy((wx - 0.55, s * 1.56, wz + 0.55), (90, 0, 0), 0.25)
        drum((wx - 0.3, s * 1.62, wz + 2.12), 0.08, 0.18, paint(0x3FB06A if s < 0 else 0xD8402E, 0.3, 0, 1.4), sides=16)
        # White boats under canvas in the davits.
        tender((-6.9, s * 3.15, top + 0.42), 2.3, 0.82, 0.62, 0xF6F2E8, 0xCFC2A0, False)
        davits((-6.9, s * 3.05, top + 0.1), 2.2, 1.35, s, 0xF6F2E8)
    drum((wx + 0.5, 0, wz + 2.12), 0.17, 0.28, brass, sides=24, turn=(0, 86, 0))
    glazing.done(0.01)
    funnel(-0.62, canvas + 0.32, 2.7, 0.62, 0.55, 0.16, WHITE, 0xE8A03A, 1)
    drum((-0.62, 0, canvas + 0.3), 0.85, 0.12, paint(0x8A8E92, 0.5, 0.6), 0.7)
    tube([(0.02, 0.0, canvas + 0.4), (-0.32, 0, canvas + 2.6)], 0.045, brass, smooth=False)
    # Two varnished masts dressed with flags.
    stem, tail = Vector((10.9, 0, float(hull.deck(1.0)) + 0.8)), Vector((-11.0, 0, fd + 0.8))
    peaks = []
    for x, z, high in ((4.3, top + 0.14, 5.2), (-8.6, top + 0.14, 4.4)):
        tube([(x, 0, z), (x - 0.18, 0, z + high)], 0.075, paint(0xA8662E, 0.35, kind="varnish"), smooth=False)
        ball((x - 0.18, 0, z + high + 0.06), 0.11, brass)
        rods([((x - 0.12, -0.9, z + high * 0.74), (x - 0.12, 0.9, z + high * 0.74))], 0.03, varnish, 8)
        peaks.append(Vector((x - 0.18, 0, z + high)))
    tones = (0xD9534F, 0xF0C05A, 0x3D79B8, 0xF6F2E8, 0x2F8F7A)
    n = 0
    for a, b, count in ((stem, peaks[0], 11), (peaks[0], peaks[1], 19), (peaks[1], tail, 6)):
        line = [a.lerp(b, t) - Vector((0, 0, 0.35 * math.sin(t * math.pi))) for t in np.linspace(0, 1, 13)]
        rods(list(zip(line, line[1:])), 0.012, paint(0x4A4643, 0.7), 4)
        for k in range(count):
            t = (k + 0.7) / (count + 0.4)
            p = a.lerp(b, t) - Vector((0, 0, 0.35 * math.sin(t * math.pi)))
            way = (b - a).normalized()
            wave = Vector((-0.05, 0.1 * math.sin(k * 2.1), 0))
            solid([tuple(p - way * 0.17), tuple(p + way * 0.17), tuple(p + wave + way * 0.13 - Vector((0, 0, 0.42))), tuple(p + wave - way * 0.13 - Vector((0, 0, 0.42)))], [(0, 1, 2, 3)], paint(tones[n % 5], 0.85, kind="cloth"))
            n += 1
    rods([((-11.0, 0, fd), (-11.5, 0, fd + 1.8))], 0.03, varnish, 8)
    pennant((-11.45, 0, fd + 1.75), 1.2, 0.7, 0x3D79B8, 0.6)
    windlass(8.7, float(hull.deck(hull.at(8.7))) + 0.03, 0.5)
    for x, s in ((6.3, -1), (6.3, 1), (-10.3, -1), (-10.3, 1)):
        bitts(x, s * 2.5, float(hull.deck(hull.at(x))) + 0.03, 0.16)
    coil(7.0, 0.9, float(hull.deck(hull.at(7.0))) + 0.05, 0.34)
    for s in (-1, 1):
        cowl((5.7, s * 1.3, float(hull.deck(hull.at(5.7))) + 0.03), 0.22, 0, 0xF6F2E8)
    anchor(hull, 0.93, fd * 1.0, 0.34)


# ---------- The cruise liner ----------

LINER = Hull(6.2, 1.5, 0.92, 0.7, 2.3, 16, 4, 5, rake=0.045, flare=0.66)


def balconies(x0, x1, half, z, high, pitch, rng, deep=0.42):
    """A deck of cabins: glass doors behind balconies, a fin between neighbours, tinted glass along the edge."""
    white, tint = paint(0xF6F3EA, 0.45, kind="varnish"), paint(0x5C8C98, 0.06, kind="varnish")
    count = round((x1 - x0) / pitch)
    step = (x1 - x0) / count
    doors, blinds, fins, glass, tops, seats = [], [], [], [], [], []
    for i in range(count + 1):
        x = x0 + i * step
        for s in (-1, 1):
            fins.append(((x, s * (half - deep / 2), z + high / 2), (0.05, deep, high)))
            if i == count:
                continue
            mid = x + step / 2
            doors.append(((mid, s * (half - deep + 0.01), z + high * 0.46), (step * 0.74, 0.05, high * 0.72)))
            if rng.random() < 0.5:
                side = rng.choice((-1, 1))
                blinds.append(((mid + side * step * 0.2, s * (half - deep + 0.022), z + high * 0.46), (step * 0.3, 0.05, high * 0.7)))
            glass.append(((mid, s * half, z + high * 0.21), (step * 0.92, 0.03, high * 0.34)))
            tops.append(((mid, s * half, z + high * 0.41), (step, 0.06, 0.04)))
            if rng.random() < 0.35:
                seats.append(((mid + rng.uniform(-0.1, 0.1), s * (half - deep * 0.45), z + 0.12), (0.2, 0.18, 0.16)))
    for rows, look in ((doors, pane()), (blinds, paint(0xE4D6BC, 0.9, kind="cloth")), (fins, white), (glass, tint), (tops, white), (seats, paint(0x9A6A3E, 0.6, kind="wood"))):
        if rows:
            bricks(rows, look, 0)


def liner():
    """A white cruise liner: decks of balconies stepping up to a pool, orange tenders, raked twin funnels."""
    rng = random.Random(12)
    hull, fd = LINER, LINER.free
    red, white = 0x9E3B32, white_paint(0.12)
    smooth = paint(0xF6F3EA, 0.42, kind="varnish")
    hull.plating(0x8A2F2A, 0xE8B84A, WHITE, red, 0.1)
    hull.belt(-1.3, -1.2, 0.03, paint(red, 0.42, kind="varnish"))
    hull.floor(decking(0xB9A074, 0.2))
    hull.bulwark(0.84, 0.5, smooth, smooth)
    hull.rail(0.0, 0.845, 0.42, paint(0xF6F3EA, 0.45), 0.08, 0.6, 2)
    # Two rows of portholes along the hull.
    for share, start, stop in ((0.42, -22.6, 17.5), (0.66, -23.2, 19.8)):
        side = hull.side(lambda t: fd * share + 0 * t, 0.012)
        for x in np.arange(start, stop, 0.92 if share < 0.5 else 0.7):
            i = int(np.argmin(np.abs(side[:, 0] - x)))
            lean = math.degrees(math.atan2(side[i + 1, 1] - side[i, 1], side[i + 1, 0] - side[i, 0]))
            wide = np.interp(x, side[:, 0], side[:, 1])
            for s in (-1, 1):
                place([drum((0, 0, 0), 0.15, 0.04, paint(0xD8D4C8, 0.4), sides=16), drum((0, 0, 0), 0.115, 0.07, pane(), sides=16)], (x, s * wide, side[i, 2]), (90, 0, s * lean))
    blocks = ((-22.4, 15.6, 5.2, 10), (-20.4, 13.2, 4.4, 9), (-18.0, 9.2, 3.6, 8))
    z = fd
    lip = 0.07
    for n, (x0, x1, half, art) in enumerate(blocks):
        deck = art * ART / 2
        for k in range(2):
            shift = 0.55 * k + 0.0
            front = 2.6 if n < 2 else 2.2
            inner = half - 0.42 if (n, k) != (0, 0) else half - 0.55
            cabin(x0 + 0.5 + shift, x1 - shift - 0.3, inner, z, z + deck, white, front)
            ends = Glazing(smooth, trim=0.03)
            ends.bend(x1 - shift - 0.3, front, inner, z + deck * 0.55, deck * 0.42, 13, 0.84)
            ends.end(x0 + 0.5 + shift, inner - 0.2, z + deck * 0.48, deck * 0.66, 0.75, -1, 0.82)
            if (n, k) == (0, 0):
                # The promenade: big windows behind a covered walk.
                ends.sides(x0 + 0.9, x1 - front - 0.2, inner, z + deck * 0.5, deck * 0.52, 0.95, 0.84)
                rods([((x, s * (half - 0.06), z), (x, s * (half - 0.06), z + deck)) for x in np.arange(x0 + 0.6, x1 - 2.2, 0.95) for s in (-1, 1)], 0.035, smooth, 6)
            else:
                balconies(x0 + 0.9 + shift, x1 - front - shift - 0.2, half, z, deck - lip, 0.72, rng)
            ends.done()
            z += deck
            roof(x0 + shift * 0.9, x1 - shift, half, z - lip, smooth, lip, 0.04, front)
        railing(around(x0 + 0.55, x1 - 0.6, half - 0.05, z, 2.4), 0.34, paint(0xF6F3EA, 0.45), 0.5, 2, 0.018)
        # Open terraces fore and aft of the next block, with loungers.
        if n < 2:
            skin([[(x, y, z + 0.012) for y in (-half + 0.3, half - 0.3)] for x in (x0 + 0.5, x0 + 2.8)], decking(0xC49A64, 0.2), closed=False)
            bricks([((x0 + 1.0 + 0.55 * i, y, z + 0.12), (0.42, 0.2, 0.1)) for i in range(2) for y in np.arange(-half + 0.8, half - 0.6, 0.45)], paint(0xF0E8D6, 0.8, kind="cloth"), 0.02)
    # Orange tenders slung along the promenade.
    for x in np.arange(-0.75 * K - 12.8, 1.4 * K, 0.62 * K):
        for s in (-1, 1):
            tender((x + 1.68, s * 5.42, fd + 5.0 * ART), 3.3, 0.98, 3.7 * ART + 0.2, 0xF4F0E6, ORANGE)
            davits((x + 1.68, s * 5.1, fd + 5.0 * ART), 3.3, 1.02, s, 0xF6F3EA)
    # The bridge, its wings out to the ship's sides.
    bx = (6.2 / 2 - 2.2) * K
    low, high = fd + 19 * ART, fd + 26 * ART
    plan = [(bx - 0.2, 5.5), (bx + 1.5, 5.5), (bx + 2.4, 3.2), (bx + 2.75, 0), (bx + 2.4, -3.2), (bx + 1.5, -5.5), (bx - 0.2, -5.5)]
    loft([[(x, y, h) for x, y in plan] for h in (low, high)], white, 0.04)
    for (ax, ay), (cx, cy) in zip(plan, plan[1:]):
        a, c = Vector((ax, ay, 0)), Vector((cx, cy, 0))
        out = Vector((cy - ay, ax - cx, 0)).normalized() * -0.03
        panes = max(1, round((c - a).length / 0.62))
        for i in range(panes):
            p, q = a.lerp(c, (i + 0.07) / panes) + out, a.lerp(c, (i + 0.93) / panes) + out
            solid([(p.x, p.y, low + 0.55), (q.x, q.y, low + 0.55), (q.x * 1.006, q.y * 1.006, high - 0.18), (p.x * 1.006, p.y * 1.006, high - 0.18)], [(0, 1, 2, 3)], pane())
    loft([[(x * 1.0 + (0.12 if x > bx else -0.05), y * 1.03, h) for x, y in plan] for h in (high, high + 0.1)], smooth, 0.02)
    peak = mast(bx + 0.6, high + 0.1, 13 * ART, 0xF6F3EA, 1.3, True, 0.09)
    for x, y, r in ((bx - 1.4, -1.6, 0.5), (bx - 1.4, 1.6, 0.5), (bx - 3.2, 0, 0.62)):
        drum((x, y, z + 0.2), r * 0.5, 0.4, smooth)
        ball((x, y, z + 0.4 + r * 0.7), r, paint(0xFBFAF4, 0.5, kind="plaster"), 4)
    # The lido: a pool in teak, hot tubs, loungers in rows and glass screens against the wind.
    px = -1.55 * K
    skin([[(x, y, z + 0.015) for y in (-3.3, 3.3)] for x in (-15.6, 4.6)], decking(0xC49A64, 0.2), closed=False)
    water = Look("pool")
    ripple = water.noise(2.2, 3)
    water.shader.inputs["Coat Weight"].default_value = 1.0
    water.finish(water.mix((0.05, 0.42, 0.55, 1), (0.22, 0.68, 0.75, 1), ripple), 0.08, ripple, 0.05)
    box((px, 0, z + 0.09), (7.0, 3.1, 0.16), paint(0xF0EADC, 0.6, kind="stone"), 0.05)
    box((px, 0, z + 0.16), (6.2, 2.4, 0.05), water.material, 0)
    for y in (-1.5, 1.5):
        drum((px + 5.2, y, z + 0.16), 0.72, 0.3, paint(0xF0EADC, 0.6, kind="stone"))
        drum((px + 5.2, y, z + 0.31), 0.58, 0.03, water.material)
    beds, towels = [], []
    for x in np.arange(px - 3.2, px + 13.5, 0.56):
        for y in (-3.0, -2.35, 2.35, 3.0):
            if rng.random() < 0.12:
                continue
            beds.append(((x, y, z + 0.13), (0.3, 0.52, 0.07)))
            if rng.random() < 0.4:
                towels.append(((x, y, z + 0.175), (0.24, 0.4, 0.03)))
    bricks(beds, paint(0xF6F2EA, 0.7, kind="cloth"), 0.015)
    for k, tone in enumerate((0x3F9AC0, 0xE8A03A, 0xD9534F)):
        bricks(towels[k::3], paint(tone, 0.9, kind="cloth"), 0.01)
    for x in np.arange(px + 6.6, px + 13.4, 1.3):
        for y in (-1.3, 1.3):
            drum((x, y, z + 0.42), 0.02, 0.8, paint(0xE8E4DA, 0.5), sides=8)
            drum((x, y, z + 0.84), 0.5, 0.16, paint(0xF2E6C8 if (x + y) % 2 > 1 else 0xD9534F, 0.85, kind="cloth"), 0.03, sides=16)
    for s in (-1, 1):
        bricks([((x, s * 3.42, z + 0.3), (0.86, 0.03, 0.5)) for x in np.arange(px - 3.2, 4.2, 0.92)], paint(0x5C8C98, 0.06, kind="varnish"), 0)
    # Twin funnels on a casing, finned like a pair of sails.
    cabin(-20.0, -14.8, 2.5, z - 0.8, z + 0.55, white, 1.2)
    grills = Glazing(paint(0xC8CCCC, 0.5), paint(0x3A4046, 0.8), 0.05)
    grills.sides(-19.7, -16.3, 2.5, z + 0.1, 0.42, 0.62, 0.8)
    grills.done()
    for x, high_, rx, ry in ((-2.35 * K, 17 * ART, 1.2, 1.45), (-2.05 * K, 15 * ART, 1.02, 1.3)):
        funnel(x, z + 0.5, high_, rx, ry, 0.3, WHITE, red, 3)
    # Lights strung from the bow over the mast to the stern.
    bow = Vector((24.3, 0, float(hull.deck(0.98)) + 0.6))
    line = [bow.lerp(peak, t) - Vector((0, 0, 0.9 * math.sin(t * math.pi))) for t in np.linspace(0, 1, 40)]
    rods(list(zip(line, line[1:])), 0.014, paint(0x4A4643, 0.7), 4)
    for p in line[1:-1]:
        ball(p, 0.045, paint(0xFFF0C0, 0.4, 0, 1.5), 1)
    # Bow deck: winches, a painted landing circle, and the anchors.
    deck = lambda x: float(hull.deck(hull.at(x))) + 0.06
    torus((18.2, 0, deck(18.2) - 0.02), 1.25, 0.05, paint(0xF2C24A, 0.7), sides=48)
    windlass(21.0, deck(21.0), 0.85)
    for x, s in ((20.0, -1), (20.0, 1), (-23.9, -1), (-23.9, 1)):
        bitts(x, s * (1.9 if x > 0 else 4.4), deck(x), 0.2)
    anchor(hull, 0.93, fd * 0.8, 0.62)
    rods([((-24.4, 0, fd), (-25.0, 0, fd + 2.2))], 0.04, paint(0xF0E4C8, 0.5), 8)
    pennant((-24.9, 0, fd + 2.15), 1.6, 0.95, red, 1.7)


# ---------- The container ship ----------

FREIGHTER = Hull(4.4, 1.2, 0.9, 0.74, 1.8, 14, 5, 5, rake=0.035, flare=0.5)
BOXES = (0xE2574C, 0x2F9AD0, 0xF2C94C, 0x5FBF7A, 0xB07AD0, 0xF08A4B)
# How many boxes stand in each stack and their colours, as the drawing of the city's ship has them.
STACKS = ((2, 2, 3), (2, 3, 1), (1, 2, 3), (2, 3, 2), (1, 1, 2), (1, 1, 3))
TINTS = (
    ((1, 0, 3), (0, 3, 0), (2, 5, 2)), ((4, 5, 3), (0, 0, 0), (3, 0, 3)), ((0, 1, 0), (5, 2, 0), (4, 2, 4)),
    ((1, 2, 5), (0, 1, 3), (5, 2, 2)), ((4, 0, 4), (3, 3, 2), (5, 2, 1)), ((0, 2, 3), (3, 0, 0), (4, 0, 4)),
)
LAYOUT = ("bay", "crane", "bay", "bay", "crane", "bay")


def container(at, long, wide, high, color, rng):
    """A steel box: corrugated sides and roof, corner posts, and doors with their locking bars at one end."""
    x, y, z = at
    look = plated(blend(color, 0x6A5A50, rng.uniform(0.05, 0.3)), rng.uniform(0.5, 1.3), (99, 99), 0)
    frame = paint(blend(color, 0x3A302C, 0.35), 0.55, kind="plaster")
    waves = 17

    def fold(n):
        """Along the side and in from it, over and over: out, slant, in, slant."""
        out = []
        for i in range(n):
            out += [((i + 0.06) / n, 0), ((i + 0.42) / n, 0), ((i + 0.56) / n, 1), ((i + 0.92) / n, 1)]
        return out

    deep = 0.07
    lx, ly = long - 0.18, wide - 0.18
    for s in (-1, 1):
        skin([[(x - lx / 2 + u * lx, y + s * (wide / 2 - 0.02 - deep * k), h) for u, k in fold(waves)] for h in (z + 0.1, z + high - 0.1)], look, closed=False, smooth=False)
        skin([[(x - long / 2 + 0.02 + deep * k, y - ly / 2 + u * ly, h) for u, k in fold(8)] for h in (z + 0.1, z + high - 0.1)], look, closed=False, smooth=False)
    skin([[(x - lx / 2 + u * lx, y + v * ly / 2, z + high - 0.02 - deep * 0.6 * k) for u, k in fold(waves)] for v in (-1, 1)], look, closed=False, smooth=False)
    bars = [((x + a * (long / 2 - 0.05), y + b * (wide / 2 - 0.05), z + high / 2), (0.1, 0.1, high)) for a in (-1, 1) for b in (-1, 1)]
    bars += [((x, y + b * (wide / 2 - 0.04), z + h), (long, 0.08, 0.1)) for b in (-1, 1) for h in (0.05, high - 0.05)]
    bars += [((x + a * (long / 2 - 0.04), y, z + h), (0.08, wide, 0.1)) for a in (-1, 1) for h in (0.05, high - 0.05)]
    bricks(bars, frame, 0.012)
    bricks([((x + a * (long / 2 - 0.06), y + b * (wide / 2 - 0.06), z + h), (0.15, 0.15, 0.13)) for a in (-1, 1) for b in (-1, 1) for h in (0.06, high - 0.06)], paint(0x4A4643, 0.6, 0.6), 0.01)
    end = x + long / 2
    bricks([((end - 0.05, y + s * ly / 4, z + high / 2), (0.05, ly / 2 - 0.03, high - 0.2)) for s in (-1, 1)], look, 0.01)
    rods([((end, y + v * wide, z + 0.12), (end, y + v * wide, z + high - 0.12)) for v in (-0.32, -0.12, 0.12, 0.32)], 0.024, paint(0xC8C8C4, 0.45, 0.7), 6)


def deck_crane(x, z, reach):
    """A yellow deck crane with its lattice jib laid forward."""
    yellow = plated(0xE8B23A, 0.6, (9, 9), 0)
    dark = paint(0x2A2A2E, 0.6)
    drum((x, 0, z + 10 * ART), 0.48, 20 * ART, yellow, 0.42)
    drum((x, 0, z + 20 * ART), 0.66, 0.2, dark)
    box((x - 0.1, 0, z + 23 * ART), (1.45, 1.35, 6 * ART), yellow, 0.06)
    box((x + 0.55, -0.36, z + 23.6 * ART), (0.3, 0.55, 0.7), pane(), 0.03)
    a, b = Vector((x + 0.4, 0, z + 24 * ART)), Vector((x + reach, 0, z + 34 * ART))
    lines = []
    corners = lambda t: [a.lerp(b, t) + Vector((0, dy * (1 - 0.5 * t), dz * (1 - 0.6 * t))) for dy in (-0.3, 0.3) for dz in (0, 0.5)]
    steps = [corners(t) for t in np.linspace(0, 1, 9)]
    for p, q in zip(steps, steps[1:]):
        lines += [(p[i], q[i]) for i in range(4)] + [(p[0], q[1]), (p[2], q[3]), (p[0], q[2]), (p[1], q[3])]
    rods(lines, 0.045, yellow, 6)
    head = Vector((x - 0.4, 0, z + 31 * ART))
    rods([((x - 0.4, s * 0.4, z + 26 * ART), head) for s in (-1, 1)], 0.06, yellow, 6)
    rods([(head, b + Vector((0, s * 0.1, 0.2))) for s in (-1, 1)] + [(b, b - Vector((0, 0, 7 * ART)))], 0.02, dark, 4)
    box(tuple(b - Vector((0, 0, 7.6 * ART))), (0.28, 0.2, 0.3), dark, 0.04)


def freighter():
    """A feeder ship deep in cargo, with rust on her blue plates and two yellow cranes."""
    rng = random.Random(21)
    hull, fd = FREIGHTER, FREIGHTER.free
    blue, white = 0x2B4A6E, white_paint(0.8)
    hull.plating(0xB04A3C, WHITE, blue, 0xE9E4DA, 1.25)
    hull.floor(steel_deck(0x7A4A3C))
    hull.bulwark(0.86, 0.75, plated(blue, 0.8, slime=0), paint(0xE9E4DA, 0.5, kind="plaster"))
    hull.rail(0.0, 0.87, 0.7, paint(0xE9E4DA, 0.5), 0.12, 0.9, 2)
    # Accommodation aft: three decks of cabins under a wide bridge.
    l = 2.2 * K
    x0, x1, half = -l + 0.12 * K, -l + 0.72 * K, 0.48 * K
    top = fd + 24 * ART
    cabin(x0, x1, half, fd - 0.1, top, white)
    glazing = Glazing(paint(0xD0CEC4, 0.5, kind="varnish"), trim=0.05)
    for k in range(3):
        z = fd + (k * 8 + 4.4) * ART
        glazing.end(x1, half - 0.3, z, 0.55, 0.95, 1, 0.52)
        glazing.end(x0, half - 0.3, z, 0.55, 0.95, -1, 0.52)
        glazing.sides(x0 + 0.3, x1 - 0.3, half, z, 0.55, 0.95, 0.52)
        if k:
            level = fd + k * 8 * ART
            roof(x0, x1, half, level - 0.05, white, 0.08, 0.32)
            for s in (-1, 1):
                railing([(x0 - 0.25, s * (half + 0.27), level + 0.03), (x1 + 0.25, s * (half + 0.27), level + 0.03)], 0.6, paint(0xE9E4DA, 0.5), 0.8)
            stair = [((x0 + 1.0 + 2.2 * t, half + 0.2, level - 8 * ART * (1 - t)), (0.24, 0.3, 0.05)) for t in np.linspace(0.08, 1, 9)]
            bricks(stair + [((a, -b, c), d) for (a, b, c), d in stair], paint(0xB8BCBC, 0.6), 0)
    roof(x0, x1, half, top, white, 0.12, 0.3)
    bx0, bx1, bh = -l + 0.48 * K, -l + 0.8 * K, 0.57 * K
    high = top + 7 * ART
    loft([[(bx0, -bh, z), (x, -bh, z), (x, bh, z), (bx0, bh, z)] for z, x in ((top + 0.1, bx1), (top + 0.55, bx1), (high, bx1 + 0.22))], white, 0.04)
    for y in np.linspace(-bh + 0.45, bh - 0.45, 11):
        skin([[(bx1 + 0.05, y - 0.3, top + 0.64), (bx1 + 0.05, y + 0.3, top + 0.64)], [(bx1 + 0.22, y - 0.3, high - 0.14), (bx1 + 0.22, y + 0.3, high - 0.14)]], pane(), closed=False)
    glazing.sides(bx0 + 0.15, bx1 - 0.05, bh, (top + 0.64 + high - 0.14) / 2, high - top - 0.85, 0.7, 0.82)
    glazing.done()
    roof(bx0, bx1 + 0.2, bh, high, paint(0xE9E4DA, 0.5, kind="plaster"), 0.1, 0.16)
    railing(around(bx0 + 0.1, bx1, bh - 0.1, high + 0.1), 0.55, paint(0xE9E4DA, 0.5), 0.85)
    mast(-l + 0.62 * K, high + 0.1, 11 * ART, 0xE9E4DA, 1.0, True, 0.075)
    ball((bx0 + 0.6, -2.6, high + 0.55), 0.36, paint(0xFBFAF4, 0.5, kind="plaster"), 3)
    funnel(-l + 0.28 * K, top + 0.1, 15 * ART, 0.95, 1.25, 0.06, 0xC0453A, WHITE, 3)
    # The boat that slides off the stern, on its ramp.
    old = set(bpy.data.objects)
    tender((0, 0, 0), 2.1, 0.95, 0.95, ORANGE, ORANGE)
    bricks([((0, s * 0.42, -0.08), (2.7, 0.08, 0.12)) for s in (-1, 1)], paint(0xE9E4DA, 0.5))
    place([p for p in bpy.data.objects if p not in old], (x0 - 0.05, 2.0, fd + 1.5), (0, -32, 0), 0.85)
    # Hatches and the boxes on them.
    u = -l + 0.95 * K
    rows = ((-0.46, -0.165), (-0.15, 0.15), (0.165, 0.46))
    bay = 0
    for slot in LAYOUT:
        if slot == "crane":
            deck_crane(u + 0.1 * K, fd, 0.85 * K)
            u += 0.2 * K
            box((u - 0.1 * K, 0, fd + 0.12), (0.9, 7.6, 0.24), steel_deck(0x7D8A80), 0.03)
            bay += 1
            continue
        long = 0.55 * K
        box((u + long / 2, 0, fd + 0.05), (long + 0.1, 7.7, 0.2), steel_deck(0x7D8A80), 0.03)
        for col, (v0, v1) in enumerate(rows):
            for k in range(STACKS[bay][col]):
                # The drawing counts its rows from port to starboard, which is -y here.
                container((u + long / 2 + rng.uniform(-0.03, 0.03), -(v0 + v1) / 2 * K, fd + 0.15 + k * 9 * ART), long, (v1 - v0) * K, 8.7 * ART, BOXES[TINTS[bay][col][k]], rng)
        # Lashing bars crossed over the outer stacks.
        lash = []
        for s in (-1, 1):
            lash += [((u - 0.06, s * 1.4, fd + 0.15), (u - 0.06, s * 3.6, fd + 1.9)), ((u - 0.06, s * 3.6, fd + 0.15), (u - 0.06, s * 1.4, fd + 1.9))]
        rods(lash, 0.022, paint(0xB8B4AA, 0.5, 0.7), 4)
        u += 0.58 * K
        bay += 1
    # Forecastle.
    deck = lambda x: float(hull.deck(hull.at(x))) + 0.05
    mast(l - 0.4 * K, deck(l - 0.4 * K), 22 * ART, 0xE9E4DA, 0.8, False, 0.08)
    windlass(l - 0.62 * K, deck(l - 0.62 * K), 0.9)
    for s in (-1, 1):
        bitts(l - 0.75 * K, s * 2.2, deck(l - 0.75 * K), 0.22)
        bitts(-l + 0.05 * K, s * 3.3, fd + 0.04, 0.2)
        cowl((l - 0.88 * K, s * 1.5, deck(l - 0.88 * K)), 0.28, 0, 0xE9E4DA)
    anchor(hull, 0.92, fd * 0.86, 0.6)


# Every ship by the name of its sheet: how it is built, and its hull.
SHIPS = {
    "island-ferry": (island_ferry, FERRY),
    "steamer": (steamer, STEAMER),
    "liner": (liner, LINER),
    "freighter": (freighter, FREIGHTER),
}


def launch(name):
    """Builds a ship in the scene; returns its parts and its hull."""
    old = set(bpy.data.objects)
    build, hull = SHIPS[name]
    build()
    bpy.context.view_layer.update()
    return [part for part in bpy.data.objects if part not in old], hull
