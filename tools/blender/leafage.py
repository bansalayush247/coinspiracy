"""Single leaves, petals and needles modelled to be seen from close by, and sheaves that gather hundreds of them.

A leaf lies in its own flat frame: x across it, y from its foot at 0 to its tip at 1. A sheaf folds, curls and twists each
one as it is put in place, and carries its colour, so that no two on a twig are alike.
"""
import math

import bpy
import numpy as np

from greens import limb
from kit import linear, paint

VEINS = 256
# The part of a leaf's frame its veins are painted over.
FRAME = ((-0.75, 0.75), (-0.25, 1.25))


def normal(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-9)


def square(v, to):
    """The part of `v` that lies square to `to`, one long."""
    v = np.asarray(v, float)
    return normal(v - to * float(v @ to) + np.array((1e-5, 2e-5, 0)))


def twig(points, thick, thin, color=0x6A5442):
    """A twig or a stem through points, tapering from `thick` to `thin`."""
    return limb([tuple(p) for p in points], thick, thin, paint(color, 0.85, kind="rock"))


def fits(at, tip, wide, high):
    """Whether something from one place to another stays inside a picture this large."""
    return abs(tip[0]) < wide * 0.485 and 0.0 < tip[2] < high * 0.985 and abs(at[0]) < wide * 0.485


class Kind:
    """A shape of leaf: its right-hand outline from foot to tip, where each place of it hangs on the midrib, and its veins."""

    def __init__(self, outline, ribs=None, veins=(), columns=3):
        outline = np.asarray(outline, float)
        n = len(outline)
        ribs = outline[:, 1] if ribs is None else np.asarray(ribs, float)
        ribs = np.maximum.accumulate(np.clip(ribs, 0, 1))
        verts, faces = [], []
        for side in (1, -1):
            first = len(verts)
            for i in range(n):
                for c in np.linspace(0, 1, columns):
                    verts.append((side * outline[i, 0] * c, ribs[i] + (outline[i, 1] - ribs[i]) * c))
            for i in range(n - 1):
                for c in range(columns - 1):
                    a = first + i * columns + c
                    faces.append((a, a + 1, a + columns + 1, a + columns) if side > 0 else (a + columns, a + columns + 1, a + 1, a))
        self.verts, self.faces, self.veins = np.array(verts), np.array(faces), veins


def oval(width, top, n=17, teeth=0, bite=0.05, power=0.8, tip=1.0):
    """An outline `width` across at its widest, `top` of the way up, with so many teeth to a side."""
    v = np.linspace(0, 1, n if not teeth else teeth * 4 + 1)
    peak = math.log(0.5) / math.log(top)
    x = width / 2 * np.sin(math.pi * np.clip(v, 1e-6, 1) ** peak) ** power
    if tip != 1.0:
        x *= np.where(v > top, np.clip((1 - v) / (1 - top), 0, 1) ** (tip - 1), 1)
    if teeth:
        x *= 1 + bite * (((v * teeth * 1.0) % 1) * 2 - 1)
    x[0] = x[-1] = 0
    return np.stack([x, v], -1)


def feathered(outline, count, rise, first=0.08):
    """Side veins from the midrib to the edge of an outline."""
    lines = [((0, -0.2), (0, 1.0), 1.0)]
    for i in range(count):
        v = first + (0.88 - first) * i / (count - 1)
        w = min(1.0, v + rise * (1 - 0.4 * v))
        x = float(np.interp(w, outline[:, 1], outline[:, 0]))
        lines += [((0, v), (s * x * 0.96, w), 0.5) for s in (1, -1)]
    return lines


def lobed(lobes, foot=0.16, base=0.2, sharp=0.2, teeth=0.0, n=64):
    """A leaf like a hand: lobes given as (angle from the tip in degrees, length), round the end of its stalk."""
    theta = np.linspace(math.radians(158), 0, n)
    r = np.full(n, base)
    for angle, long in lobes:
        away = np.abs(theta - math.radians(angle)) / (sharp * (0.75 + 0.25 * long))
        r = np.maximum(r, base * 0.9 + (long * (1 - foot) - base * 0.9) * np.clip(1 - away, 0, 1) ** 0.72 * (1 + teeth * np.sin(theta * 34)))
    outline = np.stack([r * np.sin(theta), foot + r * np.cos(theta)], -1)
    outline[0] = (0, foot - 0.02)
    outline[-1, 0] = 0
    ribs = foot + (1 - foot) * np.clip(np.cos(theta), 0, 1) ** 3
    veins = [((0, -0.2), (0, foot), 1.0)]
    for angle, long in lobes:
        for s in ((1, -1) if angle else (1,)):
            a = math.radians(angle) * s
            tip = (math.sin(a) * long * (1 - foot), foot + math.cos(a) * long * (1 - foot))
            veins.append(((0, foot), tip, 0.9))
            for k in (0.35, 0.55, 0.75):
                at = (tip[0] * k, foot + (tip[1] - foot) * k)
                veins += [(at, (at[0] + math.sin(a + t) * 0.16 * long, at[1] + math.cos(a + t) * 0.16 * long), 0.45) for t in (0.7, -0.7)]
    return Kind(outline, ribs, veins)


def oak_leaf():
    v = np.linspace(0, 1, 49)
    # Round lobes, blunt outside and narrow between.
    lobe = np.abs(np.sin(math.pi * (v * 4.4 + 0.1))) ** 0.55
    x = 0.33 * np.sin(math.pi * np.clip(v, 1e-6, 1) ** 1.3) ** 0.7 * (0.5 + 0.5 * lobe)
    x[0] = x[-1] = 0
    y = v + 0.035 * lobe * np.sin(math.pi * v)
    y[0], y[-1] = 0, 1
    outline = np.stack([x, y], -1)
    return Kind(outline, v, feathered(outline, 6, 0.17, 0.1))


def pinnate(outline, count, rise):
    return Kind(outline, None, feathered(outline, count, rise))


def lime_leaf():
    outline = np.array([(0, 0.07), (0.1, -0.02), (0.22, -0.045), (0.33, 0.01), (0.41, 0.12), (0.445, 0.26), (0.43, 0.42), (0.37, 0.58), (0.28, 0.72), (0.18, 0.84), (0.08, 0.92), (0, 1)])
    fine = np.stack([np.interp(np.linspace(0, 11, 56), range(12), outline[:, k]) for k in (0, 1)], -1)
    fine[1:-1, 0] *= 1 + 0.035 * np.where(np.arange(1, 55) % 2, 1, -1)
    return Kind(fine, np.clip(fine[:, 1], 0.07, 1), feathered(outline[3:], 7, 0.2, 0.1))


def poplar_leaf():
    outline = np.array([(0, 0.02), (0.16, 0.0), (0.33, 0.06), (0.42, 0.16), (0.42, 0.27), (0.34, 0.44), (0.22, 0.63), (0.1, 0.83), (0, 1)])
    fine = np.stack([np.interp(np.linspace(0, 8, 41), range(9), outline[:, k]) for k in (0, 1)], -1)
    fine[1:-1, 0] *= 1 + 0.03 * np.where(np.arange(1, 40) % 2, 1, -1)
    return Kind(fine, None, feathered(outline[3:], 6, 0.2, 0.06))


LEAF = {
    "oak": oak_leaf(),
    "alder": pinnate(oval(0.8, 0.56, teeth=11, bite=0.04, power=0.6), 7, 0.24),
    "lime": lime_leaf(),
    "plane": lobed(((0, 1.0), (48, 0.9), (98, 0.6)), 0.14, 0.4, 0.44, 0.05),
    "elm": pinnate(oval(0.56, 0.5, teeth=14, bite=0.06, power=0.75), 11, 0.17),
    "maple": lobed(((0, 1.0), (46, 0.92), (96, 0.66), (140, 0.34)), 0.16, 0.3, 0.36, 0.09),
    "birch": pinnate(oval(0.68, 0.36, teeth=10, bite=0.08, power=0.9, tip=1.25), 7, 0.2),
    "poplar": poplar_leaf(),
    "cherry": pinnate(oval(0.46, 0.5, teeth=12, bite=0.04, power=0.85), 8, 0.2),
    "citrus": pinnate(oval(0.46, 0.48, power=0.85), 9, 0.13),
    "box": pinnate(oval(0.56, 0.55, 9, power=0.7), 4, 0.2),
    "ivy": lobed(((0, 1.0), (58, 0.8), (118, 0.5)), 0.2, 0.42, 0.62),
    "lance": Kind(oval(1.0, 0.36, 9, power=0.6), None, [((0, -0.2), (0, 1), 1.2)], 2),
    "blade": Kind(oval(1.0, 0.22, 10, power=0.5), None, [((0, -0.2), (0, 1), 1.0)], 2),
    "needle": Kind(oval(1.0, 0.45, 4, power=0.5), None, (), 2),
    "scale": Kind(oval(0.55, 0.45, 4, power=0.6), None, (), 2),
}


def petal():
    outline = np.array([(0, 0.08), (0.1, 0.12), (0.25, 0.34), (0.38, 0.62), (0.36, 0.86), (0.22, 1.0), (0.08, 0.96), (0, 0.9)])
    return Kind(outline, np.linspace(0.08, 0.9, 8), (), 3)


FLOWER = petal()
PETALS = 5


def veins_of(kind):
    """How near every place of a leaf's frame is to a vein, 0 to 1, over a fine mottling."""
    x, y = np.meshgrid(np.linspace(*FRAME[0], VEINS), np.linspace(*FRAME[1], VEINS))
    near = np.zeros((VEINS, VEINS))
    for (ax, ay), (bx, by), strength in kind.veins:
        dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
        off = np.hypot(x - ax - t * dx, y - ay - t * dy)
        near = np.maximum(near, strength * np.exp(-((off / (0.013 * (1.25 - 0.6 * t) * (0.6 + 0.4 * strength))) ** 2)))
    rng = np.random.default_rng(len(kind.verts))
    fuzz = np.fft.fft2(rng.normal(0, 1, (VEINS, VEINS)))
    k = np.hypot(np.fft.fftfreq(VEINS)[:, None], np.fft.fftfreq(VEINS)[None, :]) * VEINS
    fuzz = np.fft.ifft2(fuzz * np.exp(-((k / 22) ** 2))).real
    return near, np.clip(0.5 + fuzz / (fuzz.std() * 5), 0, 1)


def leaf_paint(kind, dark, light, gloss, through, heart):
    """Leaf: two greens and a withered yellow mixed by each leaf's own tone, paler veins and back, and light passing through."""
    material = bpy.data.materials.new("leafage")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes["Principled BSDF"]

    def mix(a, b, factor, kind_="MIX"):
        node = nodes.new("ShaderNodeMix")
        node.data_type, node.blend_type = "RGBA", kind_
        for socket, value in ((node.inputs[0], factor), (node.inputs[6], a), (node.inputs[7], b)):
            if isinstance(value, (int, float, tuple)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[2]

    def times(a, b):
        node = nodes.new("ShaderNodeMath")
        node.operation, node.use_clamp = "MULTIPLY", False
        for socket, value in zip(node.inputs, (a, b)):
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[0]

    tone = nodes.new("ShaderNodeAttribute")
    tone.attribute_name = "tone"
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(tone.outputs["Color"], split.inputs[0])
    color = mix(linear(dark), linear(light), split.outputs[0])
    near, fuzz = veins_of(kind)
    image = bpy.data.images.new("veins", VEINS, VEINS, float_buffer=True, is_data=True)
    image.pixels.foreach_set(np.stack([near, fuzz, near, np.ones_like(near)], -1).astype(np.float32).ravel())
    image.pack()
    chart = nodes.new("ShaderNodeTexImage")
    chart.image = image
    chart.extension = "EXTEND"
    marks = nodes.new("ShaderNodeSeparateColor")
    links.new(chart.outputs[0], marks.inputs[0])
    withered = mix(linear(0xB99A44), linear(0x8A5F30), marks.outputs[1])
    color = mix(color, withered, split.outputs[2])
    # Mottled, then paler along the veins.
    color = mix(color, mix((0.62, 0.62, 0.62, 1), (1.3, 1.3, 1.3, 1), marks.outputs[1]), 0.55, "MULTIPLY")
    if heart is not None:
        place = nodes.new("ShaderNodeUVMap")
        axes = nodes.new("ShaderNodeSeparateXYZ")
        links.new(place.outputs[0], axes.inputs[0])
        ramp = nodes.new("ShaderNodeMapRange")
        for key, value in (("From Min", 0.22), ("From Max", 0.6), ("To Min", 0.75), ("To Max", 0.0)):
            ramp.inputs[key].default_value = value
        links.new(axes.outputs[1], ramp.inputs["Value"])
        color = mix(color, linear(heart), ramp.outputs[0])
    else:
        color = mix(color, linear(0xC4D08C), times(marks.outputs[0], 0.42))
        back = nodes.new("ShaderNodeNewGeometry")
        color = mix(color, mix(color, linear(0xA9B88C), 0.4), back.outputs["Backfacing"])
    bright = nodes.new("ShaderNodeCombineColor")
    for i in range(3):
        links.new(split.outputs[1], bright.inputs[i])
    color = mix(color, bright.outputs[0], 1.0, "MULTIPLY")
    links.new(color, shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = gloss
    shader.inputs["Specular IOR Level"].default_value = 0.35
    bump = nodes.new("ShaderNodeBump")
    bump.invert = True
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.002
    links.new(marks.outputs[2], bump.inputs["Height"])
    links.new(bump.outputs[0], shader.inputs["Normal"])
    thin = nodes.new("ShaderNodeBsdfTranslucent")
    links.new(mix(color, (1.1, 1.15, 0.55, 1) if heart is None else (1.05, 0.95, 0.95, 1), 1.0, "MULTIPLY"), thin.inputs["Color"])
    both = nodes.new("ShaderNodeMixShader")
    both.inputs[0].default_value = through
    links.new(shader.outputs[0], both.inputs[1])
    links.new(thin.outputs[0], both.inputs[2])
    links.new(both.outputs[0], nodes["Material Output"].inputs["Surface"])
    return material


class Sheaf:
    """Many leaves of one kind, each bent and coloured in its own way, that become one mesh."""

    def __init__(self, kind, color, gloss=0.42, through=0.32, heart=None):
        self.kind, self.color, self.gloss, self.through, self.heart = kind, color, gloss, through, heart
        self.verts, self.tones, self.stalks = [], [], []

    def put(self, at, along, face, size, tone, wide=1.0, fold=0.3, curl=0.0, twist=0.0, sweep=0.0):
        """A leaf from `at` the way `along` runs, its front toward `face`: `fold` along its midrib, `curl` over its length."""
        x, y = self.kind.verts[:, 0] * wide, self.kind.verts[:, 1]
        x = x + sweep * y * y
        lift = np.abs(self.kind.verts[:, 0]) * wide * fold - curl * y * y * 0.5 + self.kind.verts[:, 0] * wide * twist * y * 2
        long = y * (1 - 0.18 * abs(curl) * y)
        side = np.cross(along, face)
        self.verts.append(np.asarray(at) + size * (np.outer(x, side) + np.outer(long, along) + np.outer(lift, face)))
        self.tones.append(tone)

    def open(self, at, up, spin, radius, tone, cup=0.45, petals=PETALS, wide=1.12, curl=-0.35):
        """An open flower round `at`, facing `up`; the more `cup`, the more closed it is."""
        x = square(np.array((0.3, 0.2, 0.9)), up)
        y = np.cross(up, x)
        for i in range(petals):
            a = spin + i * math.tau / petals
            out = x * math.cos(a) + y * math.sin(a)
            aim = normal(out + up * cup * 0.5)
            self.put(at, aim, square(up, aim), radius, (tone[0], tone[1] * (0.96 + 0.08 * ((i * 7) % 5) / 4), tone[2]), wide=wide, fold=0.24, curl=curl * cup)

    def stalk(self, a, b, thick):
        self.stalks.append((np.asarray(a, float), np.asarray(b, float), thick))

    def made(self):
        """The objects it comes to: the leaves and their stalks."""
        parts = []
        if self.verts:
            n = len(self.kind.verts)
            faces = (self.kind.faces[None] + np.arange(len(self.verts))[:, None, None] * n).reshape(-1, 4)
            tones = np.repeat(np.concatenate([np.array(self.tones, float), np.ones((len(self.tones), 1))], -1), n, 0)
            uv = np.stack([(self.kind.verts[:, k] - FRAME[k][0]) / (FRAME[k][1] - FRAME[k][0]) for k in (0, 1)], -1)
            parts.append(self.mesh(np.concatenate(self.verts), faces, np.tile(uv, (len(self.verts), 1)), tones))
        if self.stalks and self.heart is None:
            verts, faces = [], []
            for a, b, thick in self.stalks:
                way = normal(b - a)
                x = square(np.array((0.2, 1, 0.1)), way)
                y = np.cross(way, x)
                k = len(verts)
                verts += [p + (x * math.cos(t) + y * math.sin(t)) * thick for p in (a, b) for t in (0, 2.1, 4.2)]
                faces += [(k + i, k + (i + 1) % 3, k + 3 + (i + 1) % 3, k + 3 + i) for i in range(3)]
            count = len(verts)
            tones = np.tile((0.7, 1.0, 0.25, 1.0), (count, 1))
            parts.append(self.mesh(np.array(verts), np.array(faces), np.full((count, 2), 0.95), tones))
        return parts

    def mesh(self, verts, faces, uv, tones):
        mesh = bpy.data.meshes.new("sheaf")
        mesh.from_pydata(verts.tolist(), [], faces.tolist())
        mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[faces.ravel()].astype(np.float32).ravel())
        mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT").data.foreach_set("color", tones.astype(np.float32).ravel())
        mesh.shade_smooth()
        mesh.materials.append(leaf_paint(self.kind, *self.color, self.gloss, self.through, self.heart))
        part = bpy.data.objects.new("sheaf", mesh)
        bpy.context.scene.collection.objects.link(part)
        return part
