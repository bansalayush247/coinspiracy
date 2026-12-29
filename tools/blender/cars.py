"""Renders the city's cars as the game sees them from above, turned to every heading, onto one sheet for each body.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/cars.py -- [--draft] [--out FOLDER] [style ...]

A car is up to five pictures laid over each other: its shadow; its paint in white, which the game tints; the sky and the
sun on the paint, which the game adds as light; everything else; and, for cars people drive, whoever is at the wheel.
What is soft anyway, the shadow and the light, is kept smaller. `cars.json` says where on the sheet each one is and how
far from the car's middle it goes, in sheet pixels.
"""
import argparse
import json
import math
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import kit  # noqa: E402
from solids import ACROSS, HALF_H, HALF_W, TOWARD, afternoon  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "cars"
SAMPLES = 160
DRAFT_SAMPLES = 32
# Sheet pixels to one of the game's world pixels: the camera follows a driven car closely.
SCALE = 1.5
# Of that, how large the soft layers are kept: one in this many pixels each way.
COARSE = {"shadow": 4, "shine": 2}
QUALITY = 42
# How light the paint is that the added light is right for.
MIDDLING = 0.3
# Steps of see-through that are kept: enough for soft edges, few enough to pack small.
LEVELS = 8
# Heights are given as in the client's carArt.ts: art pixels, this many to a tile.
Z = 39.19
SHADOW = 0.62
GAP = 2

INTERIOR, TYRE, TRIM, STEEL = 0x1D1B20, 0x1B1A1D, 0x222126, 0xC4C8CE


# ---------- Surfaces ----------

def simple(name, color, rough, metal=0.0, coat=0.0, glow=0.0):
    material = bpy.data.materials.get(name)
    if material is None:
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = kit.linear(color)
        shader.inputs["Roughness"].default_value = rough
        shader.inputs["Metallic"].default_value = metal
        shader.inputs["Coat Weight"].default_value = coat
        shader.inputs["Coat Roughness"].default_value = 0.04
        shader.inputs["Emission Color"].default_value = kit.linear(color)
        shader.inputs["Emission Strength"].default_value = glow
    return material


def body_paint():
    return simple("paint", 0xFFFFFF, 0.42, coat=1.0)


def rubber():
    return simple("rubber", TYRE, 0.85)


def trim():
    return simple("trim", TRIM, 0.6)


def gloss():
    return simple("gloss", 0x0D0D10, 0.25, coat=1.0)


def chrome():
    return simple("chrome", 0xE6E8EC, 0.12, 1.0)


def alloy(color=STEEL):
    return simple(f"alloy-{color:06x}", color, 0.3, 0.9)


def inside(color=INTERIOR):
    return simple(f"inside-{color:06x}", color, 0.8)


def lamp():
    return simple("lamp", 0x93A2AF, 0.12, 0.65, 1.0)


def led():
    return simple("led", 0xF4F8FF, 0.2, 0.0, 1.0, 1.1)


def tail():
    return simple("tail", 0xC4121F, 0.15, 0.0, 1.0, 0.35)


def amber():
    return simple("amber", 0xF08A1E, 0.2, 0.0, 1.0, 0.2)


def pane():
    """Tinted safety glass: the sky on it at a slant, the seats behind it from above."""
    material = bpy.data.materials.get("pane")
    if material is None:
        material = bpy.data.materials.new("pane")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        clear = nodes.new("ShaderNodeBsdfTransparent")
        clear.inputs[0].default_value = (0.66, 0.72, 0.71, 1)
        shine = nodes.new("ShaderNodeBsdfGlossy")
        shine.inputs["Roughness"].default_value = 0.03
        fresnel = nodes.new("ShaderNodeFresnel")
        fresnel.inputs[0].default_value = 1.5
        both = nodes.new("ShaderNodeMixShader")
        links.new(fresnel.outputs[0], both.inputs[0])
        links.new(clear.outputs[0], both.inputs[1])
        links.new(shine.outputs[0], both.inputs[2])
        links.new(both.outputs[0], nodes["Material Output"].inputs["Surface"])
    return material


# ---------- Shapes ----------

def smooth(x, xs, ys):
    """A smooth curve through points, without overshooting them (monotone cubic)."""
    order = np.argsort(xs)
    xs, ys = np.asarray(xs, float)[order], np.asarray(ys, float)[order]
    step = np.diff(xs)
    slope = np.diff(ys) / step
    m = np.zeros(len(xs))
    for i in range(1, len(xs) - 1):
        if slope[i - 1] * slope[i] > 0:
            a, b = 2 * step[i] + step[i - 1], step[i] + 2 * step[i - 1]
            m[i] = (a + b) / (a / slope[i - 1] + b / slope[i])
    x = np.clip(x, xs[0], xs[-1])
    k = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
    t = (x - xs[k]) / step[k]
    return (2 * t**3 - 3 * t**2 + 1) * ys[k] + (t**3 - 2 * t**2 + t) * step[k] * m[k] + (3 * t**2 - 2 * t**3) * ys[k + 1] + (t**3 - t**2) * step[k] * m[k + 1]


def plan(front, rear, half, corner_f, corner_r, bow_f, bow_r, n):
    """A car's outline from above, once round from the middle of its nose, as points and the way out at each."""
    def quarter(end, corner, bow):
        # From the middle of the end to where the side starts.
        flat = np.linspace(0, 1, 14, endpoint=False)
        across = flat * (half - corner)
        out = [(end - bow * (a / half) ** 2, a) for a in across]
        base = bow * ((half - corner) / half) ** 2
        turn = np.linspace(0, math.pi / 2, 12)
        out += [(end - base - corner + corner * math.cos(a), half - corner + corner * math.sin(a)) for a in turn]
        return out

    nose = quarter(front, corner_f, bow_f)
    stern = [(-u, v) for u, v in quarter(-rear, corner_r, bow_r)]
    right = nose + stern[::-1]
    ring = np.array(right + [(u, -v) for u, v in right[::-1][1:-1]])
    # Evenly spaced round the outline.
    closed = np.vstack([ring, ring[:1]])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(closed, axis=0), axis=1))])
    at = np.linspace(0, far[-1], n, endpoint=False)
    pts = np.stack([np.interp(at, far, closed[:, k]) for k in (0, 1)], -1)
    along = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
    along /= np.linalg.norm(along, axis=1)[:, None]
    return pts, np.stack([along[:, 1], -along[:, 0]], -1)


def grid(rings, look, pick=None, looks=(), close=True, cap=False):
    """A smooth surface over rings of points; `pick(row, column)` may give a face another of the `looks`."""
    points = np.asarray(rings, float)
    part = kit.skin(points, look, closed=close, caps=cap)
    for other in looks:
        part.data.materials.append(other)
    if pick is not None:
        columns = points.shape[1] if close else points.shape[1] - 1
        for i, face in enumerate(part.data.polygons):
            if i < (points.shape[0] - 1) * columns:
                face.material_index = pick(i // columns, i % columns)
    return part


def cut(part, cutters):
    """Takes solids out of a part, leaving their own surface behind."""
    for tool in cutters:
        hole = part.modifiers.new("cut", "BOOLEAN")
        hole.object = tool
        hole.operation = "DIFFERENCE"
        hole.solver = "EXACT"
        hole.material_mode = "TRANSFER"
    flat = part.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(flat)
    part.modifiers.clear()
    part.data = mesh
    mesh.set_sharp_from_angle(angle=math.radians(42))
    for tool in cutters:
        bpy.data.objects.remove(tool)
    return part


class Body:
    """The lower body: sides that belly out over a sill, a rolled shoulder, and a crowned deck from nose to tail."""

    COLUMNS = 320

    def __init__(self, length, half, sill, shoulder, crown, corners=(0.13, 0.11), bows=(0.05, 0.03), belly=0.018, tuck=0.03, roll=0.03):
        self.front, self.rear, self.half = length[0], length[1], half
        self.sill, self.belly, self.tuck, self.roll = sill / Z, belly, tuck, roll
        self.shoulder, self.crown = shoulder, crown
        self.pts, self.out = plan(self.front, self.rear, half, *corners, *bows, self.COLUMNS)

    def high(self, u, keys):
        return smooth(np.asarray(u, float), [k[0] for k in keys], [k[1] for k in keys]) / Z

    def inset(self, f):
        """How far in from the outline the side is, a share `f` of the way up it."""
        return self.belly * (np.abs(f - 0.55) / 0.55) ** 2.2 + self.tuck * np.maximum(0, 0.22 - f) / 0.22 - 0.004 * np.exp(-(((f - 0.72) / 0.05) ** 2))

    def side(self, column, f, lift=0.0):
        """A place on the side: a column round the outline (whole or between) and a share of the height."""
        n = self.COLUMNS
        column = np.asarray(column, float) % n
        k = np.floor(column).astype(int) % n
        t = (column - np.floor(column))[..., None]
        p = self.pts[k] * (1 - t) + self.pts[(k + 1) % n] * t
        out = self.out[k] * (1 - t) + self.out[(k + 1) % n] * t
        p = p - out * (self.inset(np.asarray(f, float)) - lift)[..., None]
        top = self.high(p[..., 0], self.shoulder)
        return np.concatenate([p, (self.sill + (top - self.sill) * f)[..., None]], -1)

    def column(self, u, right=True):
        """The column of the outline on the right side (`v` > 0) or the left, `u` along the car."""
        half = self.COLUMNS // 2
        cols = np.arange(0, half + 1)
        us = self.pts[cols, 0]
        c = float(np.interp(-u, -us, cols))
        return c if right else (self.COLUMNS - c) % self.COLUMNS

    def across(self, v, front=True):
        """The column on the nose or tail that lies `v` to the right of the middle."""
        n = self.COLUMNS
        cols = np.arange(-n // 5, n // 5 + 1) + (0 if front else n // 2)
        vs = self.pts[cols % n, 1]
        order = np.argsort(vs)
        return float(np.interp(v, vs[order], cols[order]))

    def deck(self, u, v, lift=0.0):
        """A place on top of the bonnet or the boot, found by dropping onto the finished body."""
        out = []
        for a, b in np.broadcast(u, v):
            hit, at, _, _ = self.shell.ray_cast((float(a), float(b), 2.0), (0, 0, -1))
            out.append((a, b, (at.z if hit else self.sill) + lift))
        return np.array(out)

    def build(self, look):
        rings = []
        for f in np.linspace(0, 1, 22):
            rings.append(self.side(np.arange(self.COLUMNS), np.full(self.COLUMNS, f)))
        top = rings[-1]
        for a in np.linspace(0, math.pi / 2, 8)[1:]:
            in_ = self.roll * (1 - math.cos(a))
            rings.append(np.concatenate([top[:, :2] - self.out * in_, (top[:, 2] + self.roll * math.sin(a))[:, None]], -1))
        edge = rings[-1]
        spine = np.clip(edge[:, 0], self.rear + 0.16, self.front - 0.16)
        for t in np.linspace(0, 1, 16)[1:]:
            u, v = edge[:, 0] + (spine - edge[:, 0]) * t, edge[:, 1] * (1 - t)
            soft = t * t * (3 - 2 * t)
            z = edge[:, 2] + (self.high(u, self.crown) + self.roll - edge[:, 2]) * (1 - (1 - min(1, t * 1.0)) ** 2.4)
            rings.append(np.stack([u, v * (1 - 0.0 * soft), z], -1))
        # A flat floor closes it, so that holes can be cut.
        floor = rings[0].copy()
        floor[:, 0], floor[:, 1] = np.clip(floor[:, 0], self.rear + 0.16, self.front - 0.16), 0
        self.shell = grid([floor, *rings], look)
        bpy.context.view_layer.update()
        return self.shell

    def patch(self, c0, c1, f0, f1, look, lift=0.004, n=(18, 8)):
        """Something set into the side: columns `c0` to `c1`, and heights that may differ from one end to the other."""
        f0, f1 = np.broadcast_to(f0, 2), np.broadcast_to(f1, 2)
        t = np.linspace(0, 1, n[0])
        rows = []
        for s in np.linspace(0, 1, n[1]):
            # Rounded ends and a soft edge that sinks into the body.
            squeeze = 1 - 0.10 * (2 * s - 1) ** 4
            c = (c0 + c1) / 2 + (c1 - c0) * (t - 0.5) * squeeze
            low, high = f0[0] + (f0[1] - f0[0]) * t, f1[0] + (f1[1] - f1[0]) * t
            ends = 1 - 0.18 * (2 * t - 1) ** 6
            f = (low + high) / 2 + (high - low) * (s - 0.5) * ends
            rim = min(s, 1 - s) * 2
            dome = lift * np.minimum(1, 6 * np.minimum(rim, np.minimum(t, 1 - t) * 2)) ** 0.5 - 0.001
            rows.append(self.side(c, f, dome))
        return kit.skin(np.stack(rows), look, closed=False)

    def seam(self, points, look=None, width=0.0022):
        """A shut line drawn over the side through (column, share of the height) corners."""
        path = []
        for (c0, f0), (c1, f1) in zip(points, points[1:]):
            t = np.linspace(0, 1, 14)
            path.append(self.side(c0 + (c1 - c0) * t, f0 + (f1 - f0) * t, 0.0004))
        return kit.tube([tuple(p) for p in np.concatenate(path)], width, look or simple("seam", 0x08080A, 0.9))

    def deck_seam(self, points, look=None, width=0.0022):
        path = []
        for (u0, v0), (u1, v1) in zip(points, points[1:]):
            t = np.linspace(0, 1, 14)
            path.append(self.deck(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, 0.0004))
        return kit.tube([tuple(p) for p in np.concatenate(path)], width, look or simple("seam", 0x08080A, 0.9))


class Cabin:
    """The glasshouse: outlines that draw in from the belt to the roof, glazed between the pillars."""

    COLUMNS = 480
    GASKET = 0.007

    def __init__(self, belt, roof, low, top, half, corners=(0.07, 0.06), bow=0.03, roof_look=None, solid_from=None, posts=(), crown=0.018, sill=0.1, head=0.86, back=True, close=0.05):
        """`belt` and `roof` are its front and rear ends at the bottom and top, `half` its half width there."""
        self.belt, self.roof, self.low, self.top, self.half = belt, roof, low / Z, top / Z, half
        self.corners, self.bow, self.crown = corners, bow, crown
        self.roof_look, self.solid_from, self.posts = roof_look, solid_from, posts
        self.sill, self.head, self.back, self.close = sill, head, back, close

    def ring(self, h):
        """The outline a share `h` of the way up; the glass bends in a little more toward the roof."""
        front, rear = self.belt[0] + (self.roof[0] - self.belt[0]) * h ** 1.12, self.belt[1] + (self.roof[1] - self.belt[1]) * h ** 1.15
        half = self.half[0] + (self.half[1] - self.half[0]) * h ** 1.25
        return plan(front, rear, half, *self.corners, self.bow, self.bow * 0.7, self.COLUMNS)

    def panes(self, h):
        """Where the glass starts and ends round the right half, as shares of the outline, nose to tail."""
        pts = self.ring(h)[0][: self.COLUMNS // 2 + 1]
        cols = np.arange(len(pts)) / self.COLUMNS
        us, vs = pts[:, 0], pts[:, 1]
        turn = int(np.argmax(vs))
        half = vs.max()
        front, rear = us.max(), us.min()

        def along(u):
            return float(np.interp(-u, -us, cols))

        out = [(0.0, float(np.interp(half - self.corners[0] * 0.62, vs[: turn + 1], cols[: turn + 1])))]
        starts = [along(front - 0.075)]
        ends = []
        for post in self.posts:
            ends.append(along(post + 0.013))
            starts.append(along(post - 0.013))
        ends.append(along(self.solid_from if self.solid_from is not None else rear + self.close + 0.03))
        out += list(zip(starts, ends))
        if self.back:
            back = len(vs) - 1 - int(np.argmax(vs[::-1]))
            out.append((float(np.interp(-(half - self.corners[1] * 0.75), -vs[back:], cols[back:])), 0.5))
        return out

    def build(self, look):
        rim = 0.03
        rows = np.unique(np.concatenate([np.linspace(0, self.sill, 4), [self.sill + rim], np.linspace(self.sill + rim, self.head - rim, 16), [self.head], np.linspace(self.head, 1, 4)]))
        rings, looks = [], []
        for h in rows:
            pts, _ = self.ring(h)
            around = np.vstack([pts, pts[:1]])
            length = np.linalg.norm(np.diff(around, axis=0), axis=1).sum()
            seal = self.GASKET / length
            stops, kinds = [0.0], []
            for a, b in self.panes(h):
                if a > stops[-1] + 1e-6:
                    stops += [a, a + seal]
                    kinds += [(0, 6), (2, 1)]
                last = b > 0.4999
                stops.append(max(b if last else b - seal, stops[-1] + 1e-5))
                kinds.append((1, 14))
                if not last:
                    stops.append(max(b, stops[-1] + 1e-5))
                    kinds.append((2, 1))
            if stops[-1] < 0.4999:
                stops.append(0.5)
                kinds.append((0, 14))
            at, looks = [], []
            for (a, b), (kind, n) in zip(zip(stops, stops[1:]), kinds):
                at += list(np.linspace(a, b, n, endpoint=False))
                looks += [kind] * n
            at = np.array(at + [0.5])
            half = np.stack([np.interp(at, np.linspace(0, 1, self.COLUMNS + 1), around[:, k]) for k in (0, 1)], -1)
            both = np.vstack([half, half[1:-1][::-1] * (1, -1)])
            rings.append(np.concatenate([both, np.full((len(both), 1), self.low + (self.top - self.low) * h)], -1))
        looks += looks[::-1]
        roll = 0.028
        pts = rings[-1][:, :2]
        way = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
        way /= np.linalg.norm(way, axis=1)[:, None]
        out = np.stack([way[:, 1], -way[:, 0]], -1)
        for a in np.linspace(0, math.pi / 2, 7)[1:]:
            rings.append(np.concatenate([pts - out * roll * (1 - math.cos(a)), np.full((len(pts), 1), self.top + roll * 0.7 * math.sin(a))], -1))
        edge = rings[-1]
        spine = np.clip(edge[:, 0], self.roof[1] + self.half[1] * 0.8, self.roof[0] - self.half[1] * 0.8)
        for t in np.linspace(0, 1, 10)[1:]:
            rings.append(np.stack([edge[:, 0] + (spine - edge[:, 0]) * t, edge[:, 1] * (1 - t), edge[:, 2] + self.crown * (1 - (1 - t) ** 2)], -1))
        glazed = len(rows) - 1

        def kind(row, column):
            if row >= glazed:
                return 3 if row >= glazed + 3 and self.roof_look is not None else 0
            h = (rows[row] + rows[row + 1]) / 2
            if not self.sill < h < self.head:
                return 0
            here = looks[column]
            return 2 if here == 1 and not self.sill + rim < h < self.head - rim else here

        return grid(rings, look, kind, [pane(), gloss(), self.roof_look or gloss()])

    def on_roof(self, u0, u1, half, look, lift=0.002):
        """A panel lying on the roof and following its curve."""
        edge = self.half[1] - 0.028
        us, vs = np.linspace(u0, u1, 12), np.linspace(-half, half, 17)
        z = self.top + 0.028 * 0.7 + self.crown * (1 - (np.abs(vs) / edge) ** 2) + lift
        return kit.skin([[(u, v, h) for v, h in zip(vs, z)] for u in us], look, closed=False)

    def on_side(self, u, h, side, lift=0.001):
        """A place on the side wall, a share `h` of the way up."""
        half = self.half[0] + (self.half[1] - self.half[0]) * h ** 1.25
        return (u, side * (half + lift), self.low + (self.top - self.low) * h)


def cavity(u0, u1, half, z0, z1, color=INTERIOR):
    return kit.box(((u0 + u1) / 2, 0, (z0 + z1) / 2 / Z), (u1 - u0, half * 2, (z1 - z0) / Z), inside(color), 0.0)


def arches(axles, radius, half):
    """The hollows the wheels turn in."""
    holes = []
    for u in axles:
        for side in (-1, 1):
            holes.append(kit.drum((u, side * half, radius / Z), radius * 1.17 / Z, 0.3, inside(0x0B0A0C), sides=48, turn=(90, 0, 0)))
    return holes


def wheel(u, v, radius, rim):
    """A tyre with a shoulder, a lipped rim and its spokes, on the outside of `v`."""
    r, side = radius / Z, math.copysign(1, v)
    wide = 0.082
    parts = []
    profile = [(0.62, -0.5), (0.9, -0.5), (0.98, -0.40), (1.0, -0.25), (1.0, 0.25), (0.98, 0.4), (0.9, 0.5), (0.76, 0.52), (0.69, 0.47), (0.62, 0.40)]
    turn = np.linspace(0, math.tau, 56, endpoint=False)
    def lathe(points, look):
        return kit.skin([[(q * r * math.cos(a), w * wide * side, q * r * math.sin(a)) for a in turn] for q, w in points], look)
    parts.append(lathe(profile, rubber()))
    metal = alloy(rim["metal"])
    parts.append(lathe([(0.71, 0.49), (0.67, 0.53), (0.63, 0.49), (0.58, 0.30), (0.56, 0.05)], metal))
    parts.append(lathe([(0.6, 0.08), (0.02, 0.08)], inside(0x141316) if rim["kind"] != "steel" else metal))
    if rim["kind"] == "alloy":
        for k in range(rim["spokes"]):
            a = k * math.tau / rim["spokes"]
            for lean in ((-0.12, 0.12) if rim.get("split") else (0,)):
                spoke = kit.box((0.36 * r, 0, 0), (0.60 * r, 0.018, r * (0.11 if rim.get("split") else 0.19)), metal, 0.004)
                kit.place([spoke], (0, side * wide * 0.36, 0), (0, math.degrees(a + lean), 0))
                parts.append(spoke)
        parts.append(kit.drum((0, side * wide * 0.4, 0), r * 0.13, 0.02, metal, sides=20, turn=(90, 0, 0)))
    elif rim["kind"] == "steel":
        parts.append(kit.drum((0, side * wide * 0.2, 0), r * 0.42, 0.03, metal, top=r * 0.3, sides=28, turn=(90 * -side, 0, 0)))
        for k in range(8):
            a = k * math.tau / 8
            parts.append(kit.drum((math.cos(a) * r * 0.5, side * wide * 0.10, math.sin(a) * r * 0.5), r * 0.07, 0.006, inside(0x09090A), sides=12, turn=(90, 0, 0)))
    else:
        parts.append(kit.ball((0, side * wide * 0.12, 0), r * 0.56, chrome(), 4, (1, 0.34, 1)))
    return kit.place(parts, (u, v - side * wide * 0.5, r))


def seat(u, v, z, color, wide=0.125, back=0.2):
    look = inside(color)
    lean = kit.box((0, 0, back / 2), (0.05, wide, back), look, 0.018, (0, -12, 0))
    rest = kit.box((-0.036, 0, back + 0.022), (0.035, wide * 0.55, 0.05), look, 0.014, (0, -12, 0))
    base = kit.box((0.08, 0, 0), (0.16, wide, 0.05), look, 0.018)
    return kit.place([lean, rest, base], (u, v, z / Z))


def driver(u, v, z, scale=1.0):
    """A hooded guardian at the wheel, as much of one as shows through the glass."""
    cloth = simple("robe", 0xA9824E, 0.9)
    parts = [
        kit.ball((0, 0, 0.12), 0.085, cloth, 4, (0.8, 1.05, 1.25)),
        kit.ball((0.0, 0, 0.27), 0.066, cloth, 4, (1.0, 0.9, 1.12)),
        kit.ball((0.028, 0, 0.268), 0.05, simple("face", 0x0C0A10, 1.0), 4, (0.9, 0.8, 1.0)),
    ]
    for side in (-1, 1):
        parts.append(kit.tube([(0.02, side * 0.07, 0.19), (0.09, side * 0.085, 0.13), (0.165, side * 0.05, 0.15)], 0.022, cloth))
        parts.append(kit.ball((0.073, side * 0.018, 0.274), 0.009, simple("eye", 0xFFF1C9, 0.5, glow=4.0), 2))
    return kit.place(parts, (u, v, z / Z), scale=scale * 0.8)


def mirrors(cabin, u, h, half, look):
    parts = []
    for side in (-1, 1):
        parts.append(kit.ball((u, side * (half + 0.035), h / Z), 0.034, look, 3, (0.55, 1.0, 0.72)))
        parts.append(kit.box((u - 0.018, side * (half + 0.035), h / Z), (0.004, 0.05, 0.034), chrome(), 0.001))
        parts.append(kit.box((u + 0.004, side * (half + 0.004), h / Z - 0.012), (0.014, 0.04, 0.012), trim(), 0.003))
    return parts


def plate(body, front, f, color=0xF4F0E2):
    middle = body.side(np.array(body.across(0, front)), np.array(f), 0.004)
    parts = [kit.box(tuple(middle), (0.006, 0.15, 0.036), simple(f"plate-{color:06x}", color, 0.5), 0.002)]
    for k in range(5):
        parts.append(kit.box((middle[0] + (0.0035 if front else -0.0035), -0.045 + k * 0.0225, middle[2]), (0.001, 0.012, 0.02), simple("digits", 0x20222A, 0.7), 0))
    return parts


def doors(body, breaks, f0=0.1, handles=True, close=0.99):
    """Shut lines of the doors between places along the car, and a handle at the rear edge of each."""
    parts = []
    for right in (True, False):
        for a, b in zip(breaks, breaks[1:]):
            c0, c1 = body.column(a, right), body.column(b, right)
            parts.append(body.seam([(c0, close), (c0, f0), (c1, f0), (c1, close)]))
            if handles:
                h0, h1 = body.column(b + 0.035, right), body.column(b + 0.1, right)
                parts.append(body.patch(h0, h1, 0.80, 0.86, chrome(), 0.008, (10, 5)))
    return parts


def fronts(body, lamps, tails, grille=None, lower=None, look=None):
    """Lamps at the corners, as (inner v, how far along the side, low, high), with a grille and an intake between."""
    parts = []
    for front, spec, glass in ((True, lamps, lamp()), (False, tails, tail())):
        v, u, low, high = spec
        for right in (True, False):
            c0, c1 = body.across(v if right else -v, front), body.column(u, right)
            n = body.COLUMNS
            if abs(c1 - c0) > n / 2:
                c1 += n if c1 < c0 else -n
            parts.append(body.patch(c0, c1, low, high, gloss(), 0.003, (26, 10)))
            m, w = (c0 + c1) / 2, (c1 - c0) * 0.42
            l0, l1, h0, h1 = *np.broadcast_to(low, 2), *np.broadcast_to(high, 2)
            pad0, pad1 = (h0 - l0) * 0.16, (h1 - l1) * 0.16
            parts.append(body.patch(m - w, m + w, (l0 + pad0, l1 + pad1), (h0 - pad0, h1 - pad1), glass, 0.007, (26, 10)))
            if front:
                # A bright line along the top of each lamp, and its projector.
                parts.append(body.patch(m - w * 0.92, m + w * 0.92, (h0 - pad0 * 2.6, h1 - pad1 * 2.6), (h0 - pad0 * 1.5, h1 - pad1 * 1.5), led(), 0.0095, (24, 5)))
                middle = body.side(np.array(m - w * 0.25), np.array((l0 + l1 + h0 + h1) / 4 - pad0 * 0.4), 0.002)
                parts.append(kit.ball(tuple(middle), 0.014, led(), 3))
    if grille is not None:
        v, low, high, bars = grille
        a, b = body.across(-v), body.across(v)
        parts.append(body.patch(a, b, low, high, look or chrome(), 0.004, (26, 10)))
        parts.append(body.patch(a + (b - a) * 0.03, b - (b - a) * 0.03, low + 0.025, high - 0.025, inside(0x0A0A0C), 0.006, (26, 10)))
        for k in range(bars):
            f = low + 0.04 + (high - low - 0.08) * (k + 0.5) / bars
            parts.append(body.patch(a + (b - a) * 0.04, b - (b - a) * 0.04, f - 0.012, f + 0.012, look or chrome(), 0.009, (22, 4)))
    if lower is not None:
        v, low, high = lower
        parts.append(body.patch(body.across(-v), body.across(v), low, high, inside(0x0C0C0E), 0.003, (26, 8)))
    return parts


def cladding(body, low, high, look, axles=(), radius=0.0):
    """A band of bare plastic round the bottom, broken by the wheels."""
    n = body.COLUMNS
    rings = np.concatenate([body.side(np.arange(n), np.full(n, f), l) for f, l in zip((low, low + 0.01, high - 0.01, high), (0.0, 0.008, 0.008, 0.0))])
    faces = []
    for row in range(3):
        for c in range(n):
            u, v = rings[row * n + c][:2]
            if abs(v) > body.half * 0.8 and any(abs(u - axle) < radius * 1.2 / Z for axle in axles):
                continue
            faces.append((row * n + c, row * n + (c + 1) % n, (row + 1) * n + (c + 1) % n, (row + 1) * n + c))
    return kit.solid(rings.tolist(), faces, look, smooth=True)


def wipers(cabin, z):
    parts = []
    for v in (-0.12, 0.07):
        pts = []
        for t in np.linspace(0, 1, 8):
            h = 0.06 + 0.30 * t
            pts_, _ = cabin.ring(h)
            front = pts_[:, 0].max() - cabin.bow * ((v + 0.16 * t) / cabin.half[0]) ** 2
            pts.append((front + 0.006, v + 0.16 * t, cabin.low + (cabin.top - cabin.low) * h))
        parts.append(kit.tube(pts, 0.0028, trim()))
    return parts


def dash(u, half, z, left=True, color=INTERIOR):
    parts = [kit.box((u, 0, z / Z), (0.1, half * 1.7, 0.06), inside(color), 0.02)]
    wheel_ = kit.torus((0, 0, 0), 0.044, 0.007, inside(0x0B0A0C), sides=24)
    parts += kit.place([wheel_], (u - 0.075, 0.115, (z + 1.2) / Z), (0, 62, 0))
    return parts


# ---------- The seven bodies. The nose is +x; the left side, where the driver sits, is +y. ----------

def sedan():
    front, rear, half = 0.735, -0.735, 0.345
    body = Body((front, rear), half, 3.4, [(0.72, 8.7), (0.6, 10.0), (0.32, 11.0), (-0.1, 11.5), (-0.5, 11.7), (-0.72, 11.0)], [(0.72, 9.0), (0.6, 10.7), (0.32, 11.7), (-0.5, 12.2), (-0.72, 11.6)], (0.17, 0.14), (0.075, 0.04))
    cabin = Cabin((0.36, -0.55), (0.07, -0.29), 11.4, 18.1, (0.308, 0.232), (0.09, 0.09), 0.05, posts=(-0.1,), roof_look=None)
    shell = cut(body.build(body_paint()), [cavity(-0.42, 0.25, 0.27, 6.0, 30), *arches((0.46, -0.44), 4.0, half)])
    parts = [shell, cabin.build(body_paint())]
    parts += [cabin.on_roof(-0.25, -0.03, 0.15, gloss())]
    rim = {"kind": "alloy", "metal": 0xC9CCD4, "spokes": 5, "split": True}
    parts += fronts(body, (0.17, 0.50, (0.70, 0.76), (0.92, 0.95)), (0.13, -0.56, (0.70, 0.74), (0.90, 0.88)), (0.13, 0.42, 0.80, 3), (0.24, 0.10, 0.28))
    parts += [body.patch(body.across(-0.13, False), body.across(0.13, False), 0.80, 0.85, tail(), 0.005, (22, 5))]
    parts += doors(body, (0.25, -0.1, -0.4))
    parts += [body.deck_seam([(0.62, 0.24), (0.35, 0.27), (0.35, -0.27), (0.62, -0.24)]), body.deck_seam([(-0.57, 0.27), (-0.66, 0.24), (-0.66, -0.24), (-0.57, -0.27)])]
    parts += [kit.box((-0.69, 0, 12.75 / Z), (0.03, 0.44, 0.014), body_paint(), 0.005)]
    for u in (0.46, -0.44):
        for side in (-1, 1):
            parts += wheel(u, side * (half - 0.004), 4.0, rim)
    parts += plate(body, True, 0.32) + plate(body, False, 0.5) + mirrors(cabin, 0.24, 12.6, half - 0.03, body_paint()) + wipers(cabin, 0)
    cloth = 0x4A3B35
    parts += dash(0.24, 0.27, 11.2) + seat(-0.06, 0.12, 7.2, cloth) + seat(-0.06, -0.12, 7.2, cloth) + seat(-0.33, 0, 7.6, cloth, 0.46, 0.17)
    parts += [kit.drum((-0.705, s * 0.2, 5.0 / Z), 0.013, 0.04, chrome(), sides=16, turn=(0, 90, 0)) for s in (-1, 1)]
    return parts, driver(-0.02, 0.12, 7.0)


def hatch():
    front, rear, half = 0.66, -0.66, 0.335
    body = Body((front, rear), half, 3.3, [(0.67, 9.4), (0.54, 10.8), (0.3, 11.5), (-0.3, 12.4), (-0.67, 12.4)], [(0.67, 9.9), (0.54, 11.7), (0.3, 12.3), (-0.67, 12.8)], (0.16, 0.12), (0.06, 0.035), 0.022)
    roof = gloss()
    cabin = Cabin((0.36, -0.60), (0.05, -0.46), 12.0, 18.9, (0.302, 0.245), (0.09, 0.08), 0.045, posts=(-0.13,), roof_look=roof, close=0.09)
    shell = cut(body.build(body_paint()), [cavity(-0.5, 0.26, 0.262, 6.0, 30), *arches((0.42, -0.43), 3.95, half)])
    parts = [shell, cabin.build(body_paint())]
    # A glass roof between body-coloured rails, and a spoiler over the back window.
    parts += [kit.box((-0.485, 0, 19.0 / Z), (0.075, 0.40, 0.016), gloss(), 0.007, (0, -5, 0)), cabin.on_roof(-0.4, -0.02, 0.004, simple("seam", 0x08080A, 0.9))]
    rim = {"kind": "alloy", "metal": 0x8F949C, "spokes": 9}
    parts += fronts(body, (0.19, 0.46, (0.68, 0.70), (0.98, 0.98)), (0.20, -0.56, (0.62, 0.60), (0.98, 0.98)), (0.14, 0.62, 0.74, 1), (0.23, 0.14, 0.44), gloss())
    for right in (True, False):
        c = body.across(0.235 if right else -0.235)
        parts.append(body.patch(c - 3, c + 3, 0.2, 0.33, lamp(), 0.007, (10, 8)))
    parts += doors(body, (0.25, -0.13, -0.42))
    parts += [cladding(body, 0.0, 0.12, trim(), (0.42, -0.43), 3.95), body.deck_seam([(0.57, 0.22), (0.35, 0.26), (0.35, -0.26), (0.57, -0.22)])]
    parts += [body.seam([(body.across(-0.23, False), 0.98), (body.across(-0.2, False), 0.36), (body.across(0.2, False), 0.36), (body.across(0.23, False), 0.98)])]
    for u in (0.42, -0.43):
        for side in (-1, 1):
            parts += wheel(u, side * (half - 0.004), 3.95, rim)
    parts += plate(body, True, 0.5) + plate(body, False, 0.52) + mirrors(cabin, 0.235, 13.2, half - 0.03, gloss()) + wipers(cabin, 0)
    cloth = 0x6B2A2A
    parts += dash(0.23, 0.26, 11.8) + seat(-0.06, 0.115, 7.6, cloth) + seat(-0.06, -0.115, 7.6, cloth) + seat(-0.35, 0, 8.0, cloth, 0.44, 0.17)
    return parts, driver(-0.02, 0.115, 7.4)


def suv():
    front, rear, half = 0.735, -0.735, 0.372
    body = Body((front, rear), half, 4.4, [(0.72, 12.0), (0.62, 13.3), (0.33, 14.0), (-0.72, 14.8)], [(0.72, 12.4), (0.62, 14.1), (0.33, 14.7), (-0.72, 15.2)], (0.12, 0.10), (0.04, 0.02), 0.016, 0.02)
    cabin = Cabin((0.36, -0.70), (0.13, -0.65), 14.4, 22.0, (0.338, 0.278), (0.07, 0.06), 0.03, posts=(-0.07, -0.40), close=0.03)
    shell = cut(body.build(body_paint()), [cavity(-0.6, 0.26, 0.295, 7.5, 34), *arches((0.47, -0.47), 4.7, half)])
    parts = [shell, cabin.build(body_paint())]
    parts += [cabin.on_roof(-0.3, 0.05, 0.17, gloss())]
    # Roof rails with two bars across, and a spare wheel on the tailgate.
    for side in (-1, 1):
        parts.append(kit.tube([(0.1, side * 0.245, 22.6 / Z), (0.06, side * 0.245, 24.3 / Z), (-0.52, side * 0.245, 24.3 / Z), (-0.57, side * 0.245, 22.6 / Z)], 0.009, alloy(0x9A9EA6)))
    parts += [kit.box((u, 0, 24.5 / Z), (0.03, 0.52, 0.012), trim(), 0.004) for u in (-0.06, -0.42)]
    spare = wheel(0, 0.0, 4.2, {"kind": "alloy", "metal": 0x6E737B, "spokes": 6})
    parts += kit.place(spare, (-0.735, 0.0, 11.4 / Z), (0, 0, 90))
    rim = {"kind": "alloy", "metal": 0x7A7F88, "spokes": 6}
    parts += fronts(body, (0.24, 0.57, 0.66, 0.93), (0.27, -0.63, 0.50, 0.96), (0.21, 0.52, 0.93, 0), (0.26, 0.12, 0.32), gloss())
    for k in range(7):
        c = body.across(-0.165 + k * 0.055)
        parts.append(body.patch(c - 1.3, c + 1.3, 0.56, 0.89, chrome(), 0.011, (6, 12)))
    parts += [cladding(body, 0.0, 0.30, trim(), (0.47, -0.47), 4.7)]
    for u in (0.47, -0.47):
        for side in (-1, 1):
            arc = [(u + math.cos(a) * 5.75 / Z, side * (half - 0.003), 4.7 / Z + math.sin(a) * 5.75 / Z) for a in np.linspace(-0.15, math.pi + 0.15, 24)]
            parts.append(kit.tube(arc, 0.015, trim()))
            parts += wheel(u, side * half, 4.7, rim)
    parts += doors(body, (0.25, -0.07, -0.37), 0.32)
    parts += [body.deck_seam([(0.63, 0.29), (0.35, 0.31), (0.35, -0.31), (0.63, -0.29)])]
    parts += [body.deck_seam([(0.6, s * 0.15), (0.36, s * 0.19)], body_paint(), 0.006) for s in (-1, 1)]
    parts += plate(body, True, 0.38) + mirrors(cabin, 0.24, 15.8, half - 0.03, trim()) + wipers(cabin, 0)
    for side in (-1, 1):
        parts.append(kit.box((-0.02, side * (half + 0.012), 5.0 / Z), (0.52, 0.05, 0.014), alloy(0x5B5F66), 0.005))
    cloth = 0x8C6B4A
    parts += dash(0.23, 0.29, 14.0) + seat(-0.03, 0.13, 9.6, cloth) + seat(-0.03, -0.13, 9.6, cloth) + seat(-0.36, 0, 10.0, cloth, 0.5, 0.18)
    return parts, driver(0.0, 0.13, 9.4)


def van():
    front, rear, half = 0.735, -0.735, 0.372
    body = Body((front, rear), half, 3.6, [(0.72, 10.9), (0.62, 12.2), (0.5, 13.0), (-0.72, 13.6)], [(0.72, 11.4), (0.62, 12.9), (0.5, 13.5), (-0.72, 13.9)], (0.13, 0.05), (0.05, 0.0), 0.010, 0.012, 0.022)
    cabin = Cabin((0.59, -0.722), (0.29, -0.705), 13.4, 24.6, (0.346, 0.312), (0.08, 0.045), 0.035, solid_from=0.05, posts=(), crown=0.012, head=0.74, back=False)
    shell = cut(body.build(body_paint()), [cavity(0.02, 0.44, 0.3, 6.5, 40), *arches((0.5, -0.47), 4.15, half)])
    parts = [shell, cabin.build(body_paint())]
    # Pressed ribs along the load bay, on the roof and in the sides.
    for v in (-0.2, -0.1, 0, 0.1, 0.2):
        parts.append(kit.box((-0.25, v, 26.1 / Z), (0.76, 0.02, 0.012), body_paint(), 0.005))
    for side in (-1, 1):
        for z0 in (15.6, 18.2, 20.8):
            t = (z0 - 13.4) / 11.2
            parts.append(kit.box(cabin.on_side(-0.35, t, side), (0.58, 0.012, 0.02), body_paint(), 0.005))
        parts.append(kit.box(cabin.on_side(-0.35, 0.08, side), (0.62, 0.008, 0.008), trim(), 0.002))
        parts += [kit.tube([cabin.on_side(u, h, side) for h in np.linspace(0, 0.97, 12)], 0.0025, simple("seam", 0x08080A, 0.9)) for u in (0.035, -0.31)]
    # A ladder on the roof rack: a working van.
    for u in (0.08, -0.55):
        parts.append(kit.box((u, 0, 27.6 / Z), (0.024, 0.6, 0.014), alloy(0x8B9099), 0.004))
        parts += [kit.box((u, side * 0.28, 26.4 / Z), (0.022, 0.018, 0.07), alloy(0x8B9099), 0.004) for side in (-1, 1)]
    rail = alloy(0xC98F3E)
    parts += [kit.box((-0.22, v, 28.5 / Z), (0.92, 0.016, 0.026), rail, 0.004) for v in (0.05, 0.21)]
    parts += [kit.drum((-0.64 + k * 0.084, 0.13, 28.5 / Z), 0.007, 0.16, alloy(0xD9DCE0), sides=10, turn=(90, 0, 0)) for k in range(11)]
    rim = {"kind": "steel", "metal": 0xB4B8C0}
    parts += fronts(body, (0.24, 0.55, (0.60, 0.68), (0.93, 0.99)), (0.29, -0.67, 0.42, 0.97), (0.2, 0.62, 0.86, 2), (0.25, 0.12, 0.34), trim())
    parts += [cladding(body, 0.0, 0.26, trim(), (0.5, -0.47), 4.15), cladding(body, 0.44, 0.49, trim(), (0.5, -0.47), 4.15)]
    parts += doors(body, (0.44, 0.08), 0.28) + [body.seam([(body.across(0, False), 0.99), (body.across(0, False), 0.2)])]
    # Barn doors at the back.
    parts += [kit.box((-0.7165, 0, 19.0 / Z), (0.012, 0.006, 10.5 / Z), simple("seam", 0x08080A, 0.9), 0)]
    parts += [kit.box((-0.72, side * 0.15, 20.4 / Z), (0.012, 0.17, 0.1), gloss(), 0.004) for side in (-1, 1)]
    for u in (0.5, -0.47):
        for side in (-1, 1):
            parts += wheel(u, side * (half - 0.004), 4.15, rim)
    parts += plate(body, True, 0.4) + plate(body, False, 0.34) + mirrors(cabin, 0.42, 15.4, half - 0.02, trim()) + wipers(cabin, 0)
    cloth = 0x3E4550
    parts += [kit.box((0.02, 0, 16.0 / Z), (0.02, 0.6, 0.38), inside(0x2A2B30), 0.004)]
    parts += dash(0.45, 0.3, 13.0) + seat(0.12, 0.13, 9.4, cloth) + seat(0.12, -0.13, 9.4, cloth)
    return parts, driver(0.16, 0.13, 9.2)


def pickup():
    front, rear, half = 0.735, -0.735, 0.372
    body = Body((front, rear), half, 4.6, [(0.72, 12.6), (0.64, 13.7), (0.33, 14.3), (-0.72, 14.9)], [(0.72, 13.0), (0.64, 14.5), (0.33, 15.0), (-0.72, 15.2)], (0.10, 0.05), (0.03, 0.0), 0.012, 0.014, 0.024)
    cabin = Cabin((0.36, -0.215), (0.155, -0.185), 14.6, 21.4, (0.336, 0.275), (0.07, 0.05), 0.03, posts=(-0.02,), close=0.0)
    bed = kit.box((-0.455, 0, 14.0 / Z), (0.42, 0.6, 13.0 / Z), inside(0x2C2B30), 0.012)
    shell = cut(body.build(body_paint()), [cavity(-0.18, 0.25, 0.295, 7.5, 34), bed, *arches((0.47, -0.42), 4.75, half)])
    parts = [shell, cabin.build(body_paint())]
    # The load bed: ribbed liner, a crate, a coil of rope, and a roll bar behind the cab.
    parts += [kit.box((-0.455, v, 7.7 / Z), (0.41, 0.02, 0.012), trim(), 0.004) for v in np.linspace(-0.25, 0.25, 8)]
    crate = kit.paint(0xB07A44, 0.8, kind="wood")
    parts += kit.place([kit.box((0, 0, 0.06), (0.17, 0.2, 0.012), crate, 0.002)] + [kit.box((x, y, z), s, crate, 0.003) for z in (0.02, 0.06, 0.10) for x, y, s in ((0.09, 0, (0.012, 0.21, 0.03)), (-0.09, 0, (0.012, 0.21, 0.03)), (0, 0.105, (0.18, 0.012, 0.03)), (0, -0.105, (0.18, 0.012, 0.03)))], (-0.42, 0.14, 8.0 / Z), (0, 0, 8))
    rope = kit.paint(0xC9B07A, 0.95, kind="cloth")
    parts += [kit.torus((-0.52, -0.15, (8.6 + k * 0.9) / Z), 0.065, 0.013, rope, sides=30) for k in range(3)]
    for side in (-1, 1):
        parts.append(kit.box((-0.455, side * 0.327, 16.1 / Z), (0.45, 0.04, 0.012), trim(), 0.005))
        parts.append(kit.tube([(-0.27, side * 0.27, 14 / Z), (-0.27, side * 0.255, 21.6 / Z)], 0.014, chrome()))
        parts.append(kit.tube([(-0.27, side * 0.255, 21.0 / Z), (-0.42, side * 0.30, 15.8 / Z)], 0.011, chrome()))
        parts.append(kit.box((-0.02, side * (half + 0.012), 5.2 / Z), (0.42, 0.05, 0.014), alloy(0x9A9EA6), 0.005))
    parts.append(kit.tube([(-0.27, -0.255, 21.6 / Z), (-0.27, 0.255, 21.6 / Z)], 0.014, chrome()))
    parts += [kit.drum((-0.255, v, 23.0 / Z), 0.03, 0.026, chrome(), sides=22, turn=(0, 90, 0)) for v in (-0.17, -0.06, 0.06, 0.17)]
    parts += [kit.drum((-0.239, v, 23.0 / Z), 0.025, 0.008, lamp(), sides=22, turn=(0, 90, 0)) for v in (-0.17, -0.06, 0.06, 0.17)]
    rim = {"kind": "alloy", "metal": 0xB9BDC5, "spokes": 8}
    parts += fronts(body, (0.26, 0.60, 0.55, 0.93), (0.31, -0.66, 0.42, 0.96), (0.235, 0.50, 0.94, 2), None)
    # A chromed bumper with hooks.
    parts += [body.patch(body.across(-0.3), body.across(0.3), 0.10, 0.40, chrome(), 0.03, (30, 10)), body.patch(body.across(-0.28, False), body.across(0.28, False), 0.08, 0.30, chrome(), 0.03, (30, 10))]
    for u in (0.47, -0.42):
        for side in (-1, 1):
            arc = [(u + math.cos(a) * 5.8 / Z, side * (half - 0.002), 4.75 / Z + math.sin(a) * 5.8 / Z) for a in np.linspace(-0.1, math.pi + 0.1, 24)]
            parts.append(kit.tube(arc, 0.014, trim()))
            parts += wheel(u, side * (half + 0.004), 4.75, rim)
    parts += doors(body, (0.25, -0.02, -0.19), 0.12)
    parts += [body.deck_seam([(0.64, 0.29), (0.35, 0.31), (0.35, -0.31), (0.64, -0.29)]), kit.box((0.5, 0, 15.75 / Z), (0.2, 0.2, 0.02), body_paint(), 0.009)]
    parts += plate(body, True, 0.26) + mirrors(cabin, 0.25, 15.9, half - 0.02, chrome()) + wipers(cabin, 0)
    cloth = 0x4B4F58
    parts += dash(0.24, 0.29, 14.2) + seat(0.0, 0.13, 9.6, cloth) + seat(0.0, -0.13, 9.6, cloth)
    return parts, driver(0.04, 0.13, 9.4)


def taxi():
    front, rear, half = 0.735, -0.735, 0.35
    body = Body((front, rear), half, 3.6, [(0.72, 9.6), (0.58, 11.3), (0.3, 11.9), (-0.4, 12.2), (-0.62, 11.8), (-0.72, 10.2)], [(0.72, 10.2), (0.58, 12.8), (0.3, 13.0), (-0.4, 13.1), (-0.62, 12.7), (-0.72, 10.8)], (0.2, 0.2), (0.05, 0.05), 0.026, 0.03, 0.045)
    cabin = Cabin((0.33, -0.47), (0.13, -0.34), 12.0, 19.3, (0.306, 0.24), (0.1, 0.13), 0.035, posts=(-0.1,), crown=0.034, head=0.80, close=0.05)
    shell = cut(body.build(body_paint()), [cavity(-0.4, 0.24, 0.265, 6.4, 30), *arches((0.47, -0.44), 3.9, half)])
    parts = [shell, cabin.build(body_paint())]
    # The classic cab: a round grille of upright bars, pod lamps, chrome bumpers and a lit sign.
    parts += [body.patch(body.across(-0.12), body.across(0.12), 0.34, 0.95, chrome(), 0.012, (24, 14))]
    parts += [body.patch(body.across(-0.095 + k * 0.021) - 0.8, body.across(-0.095 + k * 0.021) + 0.8, 0.40, 0.90, inside(0x0A0A0C), 0.016, (5, 12)) for k in range(10)]
    for side in (-1, 1):
        parts.append(kit.ball((0.655, side * 0.235, 9.9 / Z), 0.05, body_paint(), 4, (1.25, 1, 1)))
        parts.append(kit.torus((0.706, side * 0.235, 9.9 / Z), 0.036, 0.006, chrome(), (0, 90, 0), 26))
        parts.append(kit.ball((0.694, side * 0.235, 9.9 / Z), 0.036, lamp(), 4, (0.6, 1, 1)))
        parts.append(kit.ball((-0.70, side * 0.25, 9.6 / Z), 0.034, tail(), 4, (0.6, 0.8, 1.4)))
        parts.append(kit.ball((0.715, side * 0.27, 6.9 / Z), 0.017, amber(), 3))
    for front_, reach in ((True, 0.33), (False, 0.33)):
        parts.append(body.patch(body.across(-0.3, front_), body.across(0.3, front_), 0.12, 0.32, chrome(), 0.036, (30, 10)))
    # Chequers along both sides, each square a patch of the body.
    black = simple("chequer", 0x141318, 0.4, coat=1.0)
    for right in (True, False):
        for i in range(26):
            for j in range(2):
                if (i + j) % 2:
                    continue
                u = 0.33 - i * 0.0255
                if min(abs(u - 0.47), abs(u + 0.44)) < 0.12:
                    continue
                a, b = body.column(u, right), body.column(u - 0.0255, right)
                pts = [[body.side(np.array(c), np.array(0.66 + (j + s) * 0.075), 0.006) for c in (a, (a + b) / 2, b)] for s in (0, 1)]
                parts.append(kit.skin(np.asarray(pts), black, closed=False))
    sign = simple("sign", 0xFFE9A8, 0.4, glow=0.9)
    parts += [kit.box((-0.08, 0, 22.6 / Z), (0.085, 0.24, 0.018), trim(), 0.005), kit.box((-0.08, 0, 24.2 / Z), (0.07, 0.215, 0.07), sign, 0.018)]
    for k, wide in enumerate((0.03, 0.028, 0.026, 0.01)):
        for face in (-1, 1):
            parts.append(kit.box((-0.08 + face * 0.0355, -0.066 + k * 0.044, 24.2 / Z), (0.002, wide, 0.036), black, 0))
    parts += doors(body, (0.24, -0.1, -0.38), 0.12)
    parts += [body.deck_seam([(0.6, 0.12), (0.34, 0.2)]), body.deck_seam([(0.6, -0.12), (0.34, -0.2)]), body.deck_seam([(0.62, 0), (0.33, 0)], chrome(), 0.004), body.deck_seam([(-0.47, 0.2), (-0.62, 0.17), (-0.62, -0.17), (-0.47, -0.2)])]
    for u in (0.47, -0.44):
        for side in (-1, 1):
            parts += wheel(u, side * (half - 0.004), 3.9, {"kind": "hubcap", "metal": 0xDADDE3})
    parts += plate(body, False, 0.52, 0xF6D23A) + mirrors(cabin, 0.24, 13.2, half - 0.03, chrome()) + wipers(cabin, 0)
    cloth = 0xA5835A
    parts += dash(0.22, 0.26, 11.7) + seat(-0.05, 0.12, 7.4, cloth) + seat(-0.05, -0.12, 7.4, cloth) + seat(-0.32, 0, 7.8, cloth, 0.46, 0.18)
    return parts, driver(-0.01, 0.12, 7.2)


def bus():
    front, rear, half = 1.45, -1.45, 0.42
    body = Body((front, rear), half, 3.2, [(1.46, 12.0), (1.3, 12.5), (-1.46, 12.5)], [(1.46, 12.2), (1.3, 12.7), (-1.46, 12.7)], (0.1, 0.09), (0.03, 0.01), 0.004, 0.008, 0.012)
    cabin = Cabin((1.445, -1.44), (1.40, -1.425), 12.6, 28.0, (0.414, 0.404), (0.09, 0.08), 0.03, posts=(1.02, 0.62, 0.22, -0.18, -0.58, -0.98), crown=0.012, sill=0.03, head=0.72, close=0.05)
    shell = cut(body.build(body_paint()), [cavity(-1.34, 1.36, 0.385, 6.0, 40, 0x3C3E44), *arches((0.87, -0.79), 5.0, half)])
    parts = [shell, cabin.build(body_paint())]
    white = simple("roofpaint", 0xE9E6DC, 0.45, coat=0.6)
    # On the roof: cooling units, hatches and the ribs between.
    parts += [kit.box((-0.05, 0, 28.75 / Z), (2.5, 0.68, 0.02), white, 0.009)]
    for u, long in ((0.72, 0.5), (-0.95, 0.56)):
        parts.append(kit.box((u, 0, 30.4 / Z), (long, 0.5, 0.085), white, 0.028))
        for k in range(2):
            parts.append(kit.drum((u + (k - 0.5) * long * 0.48, 0, 32.1 / Z), 0.09, 0.012, inside(0x2B2D33), sides=30))
            parts += [kit.box((u + (k - 0.5) * long * 0.48, 0, 32.5 / Z), (0.17, 0.012, 0.005), white, 0.001, (0, 0, a)) for a in (0, 60, 120)]
    parts += [kit.box((u, 0, 29.7 / Z), (0.26, 0.26, 0.026), alloy(0xAEB4BC), 0.008) for u in (0.18, -0.36)]
    band = simple("band", 0xE9E6DC, 0.4, coat=1.0)
    for right in (True, False):
        parts.append(body.patch(body.column(1.34, right), body.column(-1.36, right), 0.60, 0.74, band, 0.002, (60, 5)))
    parts += [cladding(body, 0.0, 0.16, trim(), (0.87, -0.79), 5.0)]
    # Two pairs of doors on the kerb side, with rubber down the middle.
    for u in (1.16, -0.02):
        for right in (False,):
            a, b, m = body.column(u + 0.13, right), body.column(u - 0.13, right), body.column(u, right)
            parts.append(body.patch(a, b, 0.05, 0.99, gloss(), 0.004, (14, 14)))
            parts.append(body.seam([(m, 0.05), (m, 0.99)], chrome(), 0.004))
            parts += [body.seam([(c, 0.99), (c, 0.05)], alloy(), 0.005) for c in (a, b)]
    parts += fronts(body, (0.27, 1.38, 0.28, 0.52), (0.30, -1.41, 0.30, 0.86), (0.2, 0.2, 0.36, 2), None)
    board = simple("board", 0x0B0B0E, 0.3, coat=1.0)
    text = simple("boardlight", 0xFFB02E, 0.5, glow=2.2)
    parts.append(kit.box((1.421, 0, 26.0 / Z), (0.012, 0.6, 0.088), board, 0.004))
    for k, wide in enumerate((0.02, 0.036, 0, 0.03, 0.036, 0.02, 0.036, 0.03, 0.036)):
        if wide:
            parts.append(kit.box((1.4285, 0.2 - k * 0.05, 26.0 / Z), (0.002, wide, 0.04), text, 0))
    for side in (-1, 1):
        parts.append(kit.tube([(1.41, side * 0.36, 26.5 / Z), (1.50, side * 0.43, 26.0 / Z), (1.51, side * 0.445, 22.5 / Z)], 0.009, trim()))
        parts.append(kit.box((1.51, side * 0.445, 21.0 / Z), (0.022, 0.05, 0.1), trim(), 0.01))
        for u in (0.87, -0.79):
            parts += wheel(u, side * (half - 0.004), 5.0, {"kind": "steel", "metal": 0xD2D5DA})
    parts += plate(body, True, 0.12) + plate(body, False, 0.4)
    cloth = 0x2F5E86
    for k in range(9):
        u = 0.6 - k * 0.21
        parts += [p for v in (-0.27, -0.13, 0.13, 0.27) for p in seat(u, v, 8.0, cloth, 0.115, 0.2)]
    parts += [kit.drum((u, v, 18 / Z), 0.007, 20 / Z, simple("pole", 0xF2B632, 0.4), sides=10) for u in (0.95, 0.35, -0.3, -0.95) for v in (-0.06, 0.06)]
    parts += dash(1.32, 0.38, 12.4) + driver(1.14, 0.2, 9.4, 1.05)
    return parts, []


STYLES = {"sedan": sedan, "hatch": hatch, "suv": suv, "van": van, "pickup": pickup, "taxi": taxi, "bus": bus}
# Buses only ever keep to their lanes; everything else is driven, and turns freely.
HEADINGS = {"bus": 4}
MOST_HEADINGS = 32


# ---------- The sheet ----------

def joined(parts):
    """One object from many, so a car can be stood in every heading cheaply."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    whole = []
    for part in parts:
        mesh = bpy.data.meshes.new_from_object(part.evaluated_get(depsgraph), depsgraph=depsgraph)
        mesh.transform(part.matrix_world)
        if part.matrix_world.determinant() < 0:
            mesh.flip_normals()
        whole.append(bpy.data.objects.new("piece", mesh))
        bpy.context.scene.collection.objects.link(whole[-1])
    for part in parts:
        bpy.data.objects.remove(part)
    with bpy.context.temp_override(active_object=whole[0], object=whole[0], selected_objects=whole, selected_editable_objects=whole):
        bpy.ops.object.join()
    return whole[0]


def ground_point(x, y):
    """The place on the ground seen at a place on the screen, in the game's world pixels."""
    return Vector(((x / HALF_W + y / HALF_H) / 2, (x / HALF_W - y / HALF_H) / 2, 0))


def stand(car, count, cell, columns):
    """The car in every heading, each in a cell of its own on the screen; returns the copies and their cells' middles."""
    copies, middles = [], []
    for k in range(count):
        x, y = (k % columns + 0.5) * cell[0], (k // columns + 0.5) * cell[1]
        copy = bpy.data.objects.new(f"{car.name}-{k}", car.data)
        # Headings turn from east toward south; Blender's south is -y.
        copy.matrix_world = Matrix.Translation(ground_point(x, y)) @ Matrix.Rotation(-k * math.tau / count, 4, "Z")
        # Mirrored neighbours would make the reflections jump from one heading to the next.
        copy.visible_glossy = False
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
        middles.append((x, y))
    return copies, middles


def shoot(path, wide, high, samples):
    """Renders and reads back as premultiplied RGBA, the top row first."""
    bpy.context.scene.render.film_transparent = True
    kit.render(path, wide, high, samples, quality=100, clear=True)
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    data = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    data = data.reshape(high, wide, 4)[::-1].copy()
    data[..., :3] *= data[..., 3:]
    return data


def shade_paint(white):
    """Sets the paint up as plain white, or as nothing but its clear coat."""
    shader = body_paint().node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (0.92, 0.92, 0.92, 1) if white else (0, 0, 0, 1)
    shader.inputs["Coat Weight"].default_value = 0.0 if white else 1.0
    shader.inputs["Specular IOR Level"].default_value = 0.0 if white else 0.5


def held_out():
    """A look that cuts whatever wears it out of the picture."""
    material = bpy.data.materials.new("held-out")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    links.new(nodes.new("ShaderNodeHoldout").outputs[0], nodes["Material Output"].inputs["Surface"])
    return material


def photograph(name, samples, folder):
    """The photographs of one style in all its headings, with the middles of their cells in sheet pixels."""
    kit.reset()
    parts, person = STYLES[name]()
    car = joined(parts)
    rider = joined(person) if person else None
    count = HEADINGS.get(name, MOST_HEADINGS)
    cell = (580, 420) if name == "bus" else (290, 220)
    columns = 2 if name == "bus" else 8
    copies, middles = stand(car, count, cell, columns)
    riders = stand(rider, count, cell, columns)[0] if rider else []
    for thing in (car, rider):
        if thing is not None:
            thing.hide_render = True
    wide, high = columns * cell[0], math.ceil(count / columns) * cell[1]
    middle = ground_point(wide / 2, high / 2)
    afternoon(np.array([middle]))
    view = bpy.data.cameras.new("above")
    view.type, view.clip_end, view.ortho_scale = "ORTHO", 400, max(wide, high) / ACROSS
    eye = bpy.data.objects.new("above", view)
    eye.location = middle + TOWARD * 150
    eye.rotation_euler = (-TOWARD).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(eye)
    bpy.context.scene.camera = eye
    size = (round(wide * SCALE), round(high * SCALE))

    def show(things, on):
        for thing in things:
            thing.hide_render = not on

    show(riders, False)
    shade_paint(False)
    rest = shoot(folder / "rest.webp", *size, samples)
    seated = None
    if riders:
        show(riders, True)
        seated = shoot(folder / "seated.webp", *size, samples)
        show(riders, False)
    # The shadow alone: the cars only cast it.
    catcher = kit.box((middle[0], middle[1], -0.002), (60, 60, 0.002), 0x8A8580, 0)
    catcher.is_shadow_catcher = True
    for copy in copies:
        copy.visible_camera = False
    shadow = shoot(folder / "shadow.webp", *size, samples)[..., 3] * SHADOW
    bpy.data.objects.remove(catcher)
    for copy in copies:
        copy.visible_camera = True
    shade_paint(True)
    out = held_out()
    for i, slot in enumerate(car.data.materials):
        if slot.name != "paint":
            car.data.materials[i] = out
    paint = shoot(folder / "paint.webp", *size, samples)

    return {"rest": rest, "seated": seated, "shadow": shadow, "paint": paint}, [(x * SCALE, y * SCALE) for x, y in middles], (cell[0] * SCALE, cell[1] * SCALE)


def soften(picture, reach):
    """A box blur, `reach` pixels each way."""
    for axis in (0, 1):
        total = np.cumsum(np.concatenate([np.zeros_like(picture.take([0], axis)), picture], axis), axis)
        n = picture.shape[axis]
        high, low = np.minimum(np.arange(n) + reach + 1, n), np.maximum(np.arange(n) - reach, 0)
        shape = [1] * picture.ndim
        shape[axis] = n
        picture = (total.take(high, axis) - total.take(low, axis)) / (high - low).reshape(shape)
    return picture


def run_on(picture, known):
    """The picture where it is known, spread a little way out to where it is not."""
    picture, known = np.where(known, picture, 0), known.astype(np.float32)
    for reach in (2, 6, 18):
        near = soften(known, reach)
        fresh = (known == 0) & (near > 0.004)
        picture = np.where(fresh, soften(picture * known, reach) / np.maximum(near, 1e-4), picture)
        known = np.where(fresh, 1.0, known)
    return picture


def light(value):
    """Screen values as amounts of light."""
    return np.where(value <= 0.04045, value / 12.92, ((np.maximum(value, 0) + 0.055) / 1.055) ** 2.4)


def screen(amount):
    """Amounts of light as screen values."""
    return np.where(amount <= 0.0031308, amount * 12.92, 1.055 * np.maximum(amount, 1e-9) ** (1 / 2.4) - 0.055)


def separate(shots):
    """The layers the game lays over each other, premultiplied, from the photographs."""
    rest, seated, shadow, paint = shots["rest"], shots["seated"], shots["shadow"], shots["paint"]
    cover = paint[..., 3:]
    other = np.clip(rest[..., 3:] - cover, 0, 1)
    other = np.where(other < 0.05, 0, np.where(other > 0.95, 1, other))
    # Where paint and trim share a pixel, the light on the paint is told from the trim by the paint close by.
    pure = np.where(cover > 0.97, 1.0, 0.0)
    near = soften(rest[..., :3] * pure, 3) / np.maximum(soften(pure, 3), 1e-3)
    top = np.clip(rest[..., :3] - near * cover, 0, other)
    top = np.where(cover < 0.02, np.minimum(rest[..., :3], other), top)
    # The paint and its light run on under the trim, so nothing shows between them.
    solid = rest[..., 3:] > 0.99
    alpha = np.where(solid, 1.0, np.clip(cover / np.maximum(1 - other, 1e-3), 0, 1) * (cover > 0.03))
    white = run_on(paint[..., :3] / np.maximum(cover, 1e-3), cover > 0.5)
    # The game adds in screen values, where light counts for more than it should: give it what it adds to a middling paint.
    lit = white * MIDDLING
    shine = run_on(screen(light(lit) + light(rest[..., :3])) - lit, cover > 0.97) * alpha
    out = {
        "shadow": np.concatenate([np.zeros_like(top), soften(shadow, 2)[..., None]], -1),
        "paint": np.concatenate([white * alpha, alpha], -1),
        "body": np.concatenate([top, other], -1),
        "shine": np.concatenate([shine, np.ones_like(cover)], -1),
    }
    if seated is not None:
        change = np.abs(seated[..., :3] - rest[..., :3]).max(-1)
        mask = np.clip((soften(change, 1) - 0.02) * 14, 0, 1)[..., None]
        out["driver"] = np.concatenate([seated[..., :3] * mask, seated[..., 3:] * mask], -1)
    return out


def pack(found, middles, cell):
    """Every frame trimmed and set on shelves of one sheet; returns the sheet and where each frame is."""
    frames = []
    for layer, picture in found.items():
        for k, (x, y) in enumerate(middles):
            x0, y0 = int(x - cell[0] / 2), int(y - cell[1] / 2)
            piece = picture[y0:y0 + int(cell[1]), x0:x0 + int(cell[0])]
            seen = np.argwhere((piece[..., :3].max(-1) if layer == "shine" else piece[..., 3]) > 0.03)
            if len(seen) == 0:
                frames.append((layer, k, piece[:1, :1], 0, 0))
                continue
            (r0, c0), (r1, c1) = seen.min(0), seen.max(0) + 1
            piece = piece[r0:r1, c0:c1]
            n = COARSE.get(layer, 1)
            if n > 1:
                piece = np.pad(piece, ((0, -len(piece) % n), (0, -piece.shape[1] % n), (0, 0)))
                piece = piece.reshape(len(piece) // n, n, piece.shape[1] // n, n, 4).mean((1, 3))
            if layer == "shine":
                piece[..., 3] = 1
            frames.append((layer, k, piece, x0 + c0 - x, y0 + r0 - y))
    wide = 2048 if len(frames) > 12 else 1024
    places = {layer: [None] * len(middles) for layer in found}
    x = y = shelf = 0
    spots = []
    for layer, k, piece, dx, dy in sorted(frames, key=lambda f: -f[2].shape[0]):
        h, w = piece.shape[:2]
        if x + w > wide:
            x, y, shelf = 0, y + shelf + GAP, 0
        spots.append((x, y, piece))
        places[layer][k] = [x, y, w, h, round(dx, 1), round(dy, 1)]
        x, shelf = x + w + GAP, max(shelf, h)
    sheet = np.zeros((y + shelf, wide, 4), dtype=np.float32)
    for x, y, piece in spots:
        sheet[y:y + piece.shape[0], x:x + piece.shape[1]] = piece
    return sheet, places


def save(sheet, path):
    """Writes premultiplied RGBA as a WebP with its colours whole again."""
    high, wide = sheet.shape[:2]
    out = sheet.copy()
    out[..., :3] = np.clip(out[..., :3] / np.maximum(out[..., 3:], 1e-3), 0, 1)
    out[..., 3] = np.round(out[..., 3] * LEVELS) / LEVELS
    image = bpy.data.images.new("sheet", wide, high, alpha=True)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(out[::-1].ravel())
    image.file_format = "WEBP"
    image.filepath_raw = str(path)
    image.save(quality=QUALITY)
    bpy.data.images.remove(image)


def main():
    parser = argparse.ArgumentParser(prog="cars.py")
    parser.add_argument("styles", nargs="*", help="bodies to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    unknown = [s for s in args.styles if s not in STYLES]
    if unknown:
        parser.error(f"no car called {', '.join(unknown)}")
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "cars.json"
    listed = json.loads(listing.read_text()) if listing.exists() else {}
    for name in args.styles or STYLES:
        with tempfile.TemporaryDirectory() as folder:
            shots, middles, cell = photograph(name, DRAFT_SAMPLES if args.draft else SAMPLES, Path(folder))
        sheet, places = pack(separate(shots), middles, cell)
        save(sheet, args.out.resolve() / f"{name}.webp")
        listed[name] = {"scale": SCALE, "coarse": COARSE, **places}
        listing.write_text("{\n" + ",\n".join(f'"{k}": {json.dumps(v, separators=(",", ":"))}' for k, v in sorted(listed.items())) + "\n}\n")
        print(f"{name}: {sheet.shape[1]}x{sheet.shape[0]}")


if __name__ == "__main__":
    main()
