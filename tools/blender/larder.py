"""What food and its dishes are made of: glaze, broth, bread, jam, fried crumbs and the rest, and the shapes they share.

Everything is modelled in the game's art units, x across the screen, y away from the viewer and z up, so a number here is
a number in apps/client/src/deeds. `U` is the size of one in tiles.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

import kit
from solids import ACROSS, Made

# The game's ART_SCALE: world pixels to an art unit.
ART = 2
U = ART / ACROSS
_made = {}


def forget():
    """Drops the materials of the scene before."""
    _made.clear()


class Stuff(Made):
    """A material measured in art units, in the colours asked for."""

    def rgb(self, color):
        node = self.nodes.new("ShaderNodeRGB")
        node.outputs[0].default_value = kit.linear(color)
        return node.outputs[0]

    def axes(self):
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.links.new(self.where, split.inputs[0])
        return split.outputs

    def ramp(self, value, stops):
        node = self.nodes.new("ShaderNodeValToRGB")
        self.put(value, node.inputs[0])
        line = node.color_ramp
        while len(line.elements) < len(stops):
            line.elements.new(0.5)
        for element, (at, color) in zip(line.elements, stops):
            element.position, element.color = at, kit.linear(color)
        return node.outputs[0]

    def step(self, value, low, high):
        node = self.nodes.new("ShaderNodeMapRange")
        node.interpolation_type = "SMOOTHSTEP"
        self.put(value, node.inputs[0])
        node.inputs[1].default_value, node.inputs[2].default_value = low, high
        return node.outputs[0]

    def cells(self, scale, feature="F1", out="Distance"):
        node = self.nodes.new("ShaderNodeTexVoronoi")
        node.feature = feature
        node.inputs["Scale"].default_value = scale
        self.links.new(self.where, node.inputs["Vector"])
        return node.outputs[out]

    def out(self):
        """How far out a place lies in what `cake` or `blob` made: 0 in the middle, 1 on its edge."""
        split = self.nodes.new("ShaderNodeSeparateColor")
        self.links.new(self.paint, split.inputs[0])
        return split.outputs[0]

    def wet(self, coat=1.0, rough=0.05):
        self.shader.inputs["Coat Weight"].default_value = coat
        self.shader.inputs["Coat Roughness"].default_value = rough
        return self

    def soft(self, share, reach=0.8, color=(1.0, 0.45, 0.25)):
        """Lets light into it, as it goes into fat, flesh and starch."""
        self.shader.inputs["Subsurface Weight"].default_value = share
        self.shader.inputs["Subsurface Scale"].default_value = reach * U
        self.shader.inputs["Subsurface Radius"].default_value = color
        return self

    def done(self, color, rough, height=None, depth=0.1, strength=0.7):
        return self.finish(color, rough, height, depth * U, strength)


def stuff(name):
    """Keeps one of every material a function makes, by what it was asked for."""
    def wrap(make):
        def kept(*args, **more):
            key = (name, *args, *sorted(more.items()))
            if key not in _made:
                _made[key] = make(Stuff(name), *args, **more)
            return _made[key]
        return kept
    return wrap


# ---------- What dishes and tools are made of ----------


@stuff("glaze")
def glaze(m, color, bare=None, rim=None, rim_at=0.0, speck=0.0, band=None, squash=1.0):
    """Glazed clay: pooled and thin by turns, specked with iron, `bare` clay at its foot, `rim` where the glaze ran off the
    lip, and any `band` painted round a plate: its colour, and how far out it begins and ends."""
    x, y, z = m.axes()
    tone = m.vary(m.vary(m.rgb(color), m.noise(0.35, 5), 0.13), m.noise(1.6, 3), 0.05)
    if speck > 0:
        dots = m.sums("LESS_THAN", m.sums("ADD", m.cells(1.5), m.sums("MULTIPLY", m.noise(0.7, 2), 0.35)), 0.17 + speck * 0.1)
        tone = m.mix(tone, m.rgb(0x5A4232), m.sums("MULTIPLY", dots, 0.75))
    if rim is not None:
        tone = m.mix(tone, m.rgb(rim), m.step(m.sums("ADD", z, m.sums("MULTIPLY", m.noise(1.3, 4), 0.9)), rim_at - 0.05, rim_at + 0.6))
    if band is not None:
        y = m.sums("DIVIDE", y, squash)
        far = m.sums("SQRT", m.sums("ADD", m.sums("MULTIPLY", x, x), m.sums("MULTIPLY", y, y)))
        far = m.sums("ADD", far, m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(0.8, 3), 0.5), 0.12))
        ink, begins, ends = band
        within = m.sums("MULTIPLY", m.step(far, begins - 0.06, begins + 0.06), m.sums("SUBTRACT", 1.0, m.step(far, ends - 0.06, ends + 0.06)))
        tone = m.mix(tone, m.rgb(ink), m.sums("MULTIPLY", within, m.sums("ADD", 0.72, m.sums("MULTIPLY", m.noise(2.2, 4), 0.4)), True))
    rough = 0.22
    if bare is not None:
        raw = m.sums("SUBTRACT", 1.0, m.step(m.sums("ADD", z, m.sums("MULTIPLY", m.noise(1.1, 3), 0.2)), 0.62, 0.72))
        tone, rough = m.mix(tone, m.rgb(bare), raw), m.sums("ADD", 0.22, m.sums("MULTIPLY", raw, 0.6))
    m.wet(0.7, 0.12)
    return m.done(tone, rough, m.noise(1.2, 3), 0.12, 0.25)


@stuff("steel")
def steel(m, color=0xD2D5DA):
    """Steel, polished by use."""
    m.shader.inputs["Metallic"].default_value = 1.0
    return m.done(m.vary(m.rgb(color), m.noise(0.9, 5), 0.08), m.sums("ADD", 0.14, m.sums("MULTIPLY", m.noise(1.4, 5), 0.16)), m.noise(9, 3, (0.15, 1, 1)), 0.01, 0.2)


@stuff("timber")
def timber(m, color, along=(0.08, 1, 1)):
    grain = m.noise(4.5, 7, along)
    m.wet(0.25, 0.25)
    return m.done(m.vary(m.rgb(color), grain, 0.42), 0.45, grain, 0.05, 0.4)


@stuff("paper")
def paper(m, color, stripe=None, wide=1.0, share=0.5):
    x, _, z = m.axes()
    tone = m.rgb(color)
    if stripe is not None:
        tone = m.mix(tone, m.rgb(stripe), m.sums("LESS_THAN", m.saw(z if share < 0 else x, wide), abs(share)))
    m.soft(0.15, 0.4, (1, 0.9, 0.8))
    return m.done(m.vary(tone, m.noise(0.8, 5), 0.06), 0.8, m.noise(1.4, 4), 0.1, 0.35)


@stuff("film")
def film(m, color=0xEAF4F0, thin=0.05, thick=0.4):
    """Glass, or a bubble's skin: seen through where it is looked at straight, and solid along its edges."""
    edge = m.nodes.new("ShaderNodeLayerWeight")
    edge.inputs["Blend"].default_value = 0.4
    m.put(m.sums("ADD", thin, m.sums("MULTIPLY", m.sums("POWER", edge.outputs["Facing"], 2.0), thick - thin)), m.shader.inputs["Alpha"])
    return m.wet(1.0, 0.03).done(m.rgb(color), 0.08)


# ---------- What is eaten ----------


@stuff("liquid")
def liquid(m, color, deep, across, cloudy=0.0, oil=0.0):
    """Tea, coffee or broth in a vessel `across` wide: pale at its thin edge, `deep` in the middle, with `oil` beading on it."""
    x, y, _ = m.axes()
    out = m.sums("DIVIDE", m.sums("SQRT", m.sums("ADD", m.sums("MULTIPLY", x, x), m.sums("MULTIPLY", y, y))), across)
    tone = m.ramp(m.sums("ADD", out, m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(0.5, 4), 0.5), 0.25)), [(0.25, deep), (0.8, color), (0.97, kit.blend(color, 0xFFF0C8, 0.45))])
    height = m.noise(0.5, 2)
    if oil > 0:
        bead = m.cells(1.0 / oil)
        tone = m.mix(tone, m.rgb(kit.blend(color, 0xFFD878, 0.5)), m.sums("MULTIPLY", m.sums("LESS_THAN", bead, 0.33), 0.55))
        tone = m.mix(tone, m.rgb(kit.blend(deep, 0x301400, 0.35)), m.sums("MULTIPLY", m.sums("COMPARE", bead, 0.345), 0.5))
        height = m.sums("SUBTRACT", 1.0, m.step(bead, 0.2, 0.36))
    m.wet(1.0, 0.02).soft(0.1 + cloudy * 0.6, 0.6, (1, 0.6, 0.3))
    return m.done(tone, 0.08 + 0.3 * cloudy, height, 0.05, 0.35)


@stuff("heat")
def heat(m, reach):
    """A heating coil seen through a hob's black glass: bright along its wire, a red glow between, gone past `reach`."""
    flat = m.nodes.new("ShaderNodeCombineXYZ")
    for axis in (0, 1):
        m.links.new(m.axes()[axis], flat.inputs[axis])
    length = m.nodes.new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    m.links.new(flat.outputs[0], length.inputs[0])
    away = m.sums("ADD", length.outputs["Value"], m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(0.5, 1), 0.5), 0.35))
    wire = m.sums("POWER", m.sums("ABSOLUTE", m.sums("SINE", m.sums("MULTIPLY", away, math.pi / 0.85)), 0), 2.2)
    edge = m.sums("MULTIPLY", m.step(away, reach, reach - 1.8), m.step(away, 1.4, 2.8))
    shader = m.shader.inputs
    shader["Base Color"].default_value = (0, 0, 0, 1)
    shader["Specular IOR Level"].default_value = 0
    m.links.new(m.ramp(wire, ((0.0, 0xB42406), (0.5, 0xEE420E), (1.0, 0xFF8C3A))), shader["Emission Color"])
    shader["Emission Strength"].default_value = 1.0
    m.links.new(m.sums("MULTIPLY", edge, m.sums("ADD", 0.62, m.sums("MULTIPLY", wire, 0.38))), shader["Alpha"])
    return m.material


@stuff("bread")
def bread(m, top, under):
    """A slice of a white loaf, its two faces fried to `top` and `under` from 0 to 1, in a dark crust."""
    _, _, z = m.axes()
    out = m.out()
    fried = m.sums("ADD", m.sums("MULTIPLY", m.step(z, -0.1, 0.1), top - under), under)
    patchy = m.sums("ADD", m.sums("MULTIPLY", m.noise(0.42, 6), 1.1), m.sums("MULTIPLY", m.noise(2.4, 5), 0.55))
    heat = m.sums("ADD", m.sums("MULTIPLY", fried, patchy), m.sums("MULTIPLY", m.sums("POWER", out, 6.0), 0.14))
    face = m.ramp(heat, [(0.06, 0xF3E3C0), (0.3, 0xEBCB8C), (0.5, 0xD69A48), (0.72, 0xA8622A), (0.98, 0x5A2E12)])
    crust = m.ramp(m.noise(0.9, 6), [(0.3, 0x7A4018), (0.7, 0xB87434)])
    # Holes of every size, few of them large.
    size = m.noise(1.3, 3)
    pores = m.sums("ADD", m.cells(3.3), m.sums("MULTIPLY", size, 0.5))
    open_ = m.sums("SUBTRACT", 1.0, m.step(pores, 0.26, 0.46))
    face = m.mix(face, m.rgb(0x8A5A30), m.sums("MULTIPLY", open_, 0.2), "MULTIPLY")
    m.soft(0.14, 0.7, (1, 0.6, 0.35))
    height = m.sums("ADD", m.step(pores, 0.22, 0.56), m.sums("MULTIPLY", m.noise(6, 5), 0.8))
    return m.done(m.mix(face, crust, m.step(out, 0.93, 1.0)), 0.8, height, 0.16, 0.55)


@stuff("crumb")
def crumb(m, color=0xF4E4C0):
    """The torn inside of bread or dough, all holes."""
    holes = m.cells(1.7)
    tone = m.mix(m.rgb(color), m.rgb(kit.blend(color, 0x8A5A2A, 0.55)), m.sums("SUBTRACT", 1.0, m.step(holes, 0.1, 0.42)))
    m.soft(0.25, 0.8, (1, 0.7, 0.4))
    return m.done(tone, 0.9, m.sums("ADD", holes, m.sums("MULTIPLY", m.noise(4, 4), 0.5)), 0.35, 1.0)


@stuff("jam")
def jam(m, color=0xB0142E, dark=0x6A0818):
    """Berry jam: a clear red jelly with darker fruit and pips in it."""
    pips = m.sums("SUBTRACT", 1.0, m.step(m.cells(2.3), 0.05, 0.1))
    tone = m.mix(m.ramp(m.noise(0.8, 4), [(0.3, dark), (0.6, color)]), m.rgb(0xD98A4A), m.sums("MULTIPLY", pips, 0.6))
    m.wet(0.45, 0.08).soft(0.5, 1.0, (1.0, 0.16, 0.12))
    return m.done(tone, 0.24, m.sums("ADD", m.noise(0.9, 2), m.sums("MULTIPLY", pips, 0.12)), 0.3, 0.5)


@stuff("butter")
def smooth_fat(m, color, reach=1.0, rough=0.35):
    """Egg, cheese, butter and noodles: smooth, wet and letting light in."""
    m.wet(0.7, 0.1).soft(0.5, reach, (1, 0.75, 0.45))
    return m.done(m.vary(m.rgb(color), m.noise(1.1, 4), 0.08), rough, m.noise(2.2, 3), 0.05, 0.3)


@stuff("greens")
def greens(m, color, vein=None):
    """A leaf or a stalk: wet, and thin enough for light to pass."""
    tone = m.vary(m.rgb(color), m.noise(0.8, 5), 0.32)
    if vein is not None:
        _, y, _ = m.axes()
        side = m.sums("ABSOLUTE", y)
        tone = m.mix(m.rgb(vein), tone, m.step(m.sums("ADD", side, m.sums("MULTIPLY", m.noise(1.5, 3), 0.1)), 0.1, 0.42))
    m.wet(0.6, 0.12).soft(0.3, 0.5, (0.5, 1, 0.2))
    return m.done(tone, 0.38, m.noise(1.8, 4), 0.14, 0.5)


@stuff("root")
def root(m, color, core):
    """A cut coin of carrot: a paler heart in it, and spokes running out."""
    x, y, _ = m.axes()
    out = m.sums("SQRT", m.sums("ADD", m.sums("MULTIPLY", x, x), m.sums("MULTIPLY", y, y)))
    spokes = m.sums("SINE", m.sums("MULTIPLY", m.sums("ARCTAN2", y, x), 13.0))
    tone = m.mix(m.rgb(core), m.rgb(color), m.step(m.sums("ADD", out, m.sums("MULTIPLY", spokes, 0.05)), 0.35, 0.62))
    m.wet(0.7, 0.08).soft(0.4, 0.8, (1, 0.45, 0.1))
    return m.done(m.vary(tone, m.noise(2, 4), 0.12), 0.3, m.noise(3, 3), 0.05, 0.4)


@stuff("fried")
def fried(m, color=0xCB8630):
    """Breadcrumbs fried crisp: every crumb a shade of its own, the high ones darkest."""
    each = m.cells(3.9, out="Color")
    grey = m.nodes.new("ShaderNodeRGBToBW")
    m.links.new(each, grey.inputs[0])
    heat = m.sums("ADD", m.sums("MULTIPLY", grey.outputs[0], 0.42), m.sums("MULTIPLY", m.noise(0.45, 5), 0.66))
    tone = m.ramp(heat, [(0.2, kit.blend(color, 0xF8DC98, 0.75)), (0.48, color), (0.76, kit.blend(color, 0x6A3410, 0.55)), (0.98, 0x4A240E)])
    m.wet(0.2, 0.35).soft(0.12, 0.5)
    return m.done(tone, 0.62, m.sums("ADD", m.sums("SUBTRACT", 1.0, m.cells(3.9)), m.sums("MULTIPLY", m.noise(8, 4), 0.5)), 0.22, 0.8)


@stuff("masa")
def masa(m, char=0.5):
    """Corn dough off the griddle: matt and yellow, blistered dark where it touched the iron."""
    broad, small = m.noise(0.34, 5), m.noise(1.5, 5)
    burn = m.step(m.sums("ADD", broad, m.sums("MULTIPLY", m.sums("SUBTRACT", small, 0.5), 0.55)), 0.53 - 0.1 * char, 0.7 - 0.08 * char)
    tone = m.vary(m.ramp(small, [(0.3, 0xCF9640), (0.7, 0xEBC474)]), broad, 0.12)
    tone = m.mix(tone, m.ramp(small, [(0.35, 0x34180C), (0.65, 0x70401E)]), burn)
    m.wet(0.12, 0.35).soft(0.15, 0.8, (1, 0.7, 0.3))
    return m.done(tone, 0.72, m.sums("ADD", small, m.sums("MULTIPLY", m.noise(4, 4), 0.4)), 0.22, 0.7)


@stuff("skin")
def fish_skin(m):
    """Grilled skin: silver at the belly and slate along the back, scaled, browned in patches and barred black by the grill."""
    x, y, _ = m.axes()
    drift = m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(0.7, 4), 0.5), 1.6)
    tone = m.mix(m.rgb(0xD9D6CC), m.rgb(0x8C8E88), m.step(m.sums("ADD", y, drift), -1.6, 0.9))
    tone = m.mix(tone, m.rgb(0x3C4144), m.step(m.sums("ADD", y, drift), 0.9, 2.4))
    tone = m.mix(tone, m.rgb(0xB06C28), m.sums("MULTIPLY", m.step(m.noise(0.55, 6), 0.42, 0.66), 0.72))
    slant = m.sums("ADD", x, m.sums("MULTIPLY", y, 0.55))
    bar = m.sums("ABSOLUTE", m.sums("SUBTRACT", m.saw(m.sums("ADD", slant, m.sums("MULTIPLY", m.noise(0.7, 4), 0.6)), 2.1), 0.5))
    char = m.sums("SUBTRACT", 1.0, m.step(m.sums("ADD", bar, m.sums("MULTIPLY", m.sums("SUBTRACT", m.noise(2.4, 4), 0.5), 0.3)), 0.06, 0.17))
    tone = m.mix(tone, m.rgb(0x1E110B), m.sums("MULTIPLY", char, 0.88))
    scale = m.cells(4.2)
    tone = m.vary(tone, scale, 0.24)
    m.shader.inputs["Metallic"].default_value = 0.25
    m.wet(0.8, 0.12)
    return m.done(tone, 0.38, m.sums("ADD", scale, m.sums("MULTIPLY", char, -0.8)), 0.16, 0.7)


@stuff("flesh")
def flesh(m, color=0xF4E8D6):
    """White fish in flakes."""
    flake = m.noise(1.6, 4, (0.6, 2.4, 1))
    m.wet(0.5, 0.15).soft(0.5, 0.9, (1, 0.75, 0.55))
    return m.done(m.vary(m.rgb(color), flake, 0.16), 0.4, flake, 0.25, 0.8)


@stuff("citrus")
def citrus(m, color=0xF4CE3A):
    m.shader.inputs["Transmission Weight"].default_value = 0.2
    m.wet(1.0, 0.03).soft(0.5, 1.0, (1, 0.8, 0.2))
    return m.done(m.vary(m.rgb(color), m.noise(3, 3, (1, 1, 0.4)), 0.16), 0.2, m.noise(2.6, 3), 0.1, 0.5)


@stuff("husk")
def husk(m):
    """A young coconut's green skin, scuffed, with a flush of yellow."""
    _, _, z = m.axes()
    tone = m.ramp(m.sums("ADD", m.sums("MULTIPLY", m.noise(0.22, 6), 0.9), m.sums("MULTIPLY", z, 0.02)), [(0.3, 0x3E6A24), (0.52, 0x6C9634), (0.76, 0xA8B84C)])
    scuff = m.step(m.noise(1.1, 7, (1, 1, 0.3)), 0.66, 0.76)
    m.wet(0.5, 0.16)
    return m.done(m.mix(tone, m.rgb(0x8A6A3C), m.sums("MULTIPLY", scuff, 0.6)), 0.36, m.noise(0.8, 5), 0.16, 0.4)


@stuff("fibre")
def fibre(m, color=0xE9D9B4):
    """Where the machete went through the husk: pale and stringy."""
    string = m.noise(3.2, 5, (1, 1, 0.12))
    m.soft(0.2, 0.6, (1, 0.8, 0.5))
    return m.done(m.vary(m.rgb(color), string, 0.3), 0.8, string, 0.22, 0.8)


# ---------- Shapes ----------


def turned(profile, made, sides=72, squash=1.0, solid=False):
    """A thing turned on a lathe, from its radii and heights; `solid` closes it so that it can be cut."""
    return kit.skin([[(r * math.cos(math.tau * j / sides), r * squash * math.sin(math.tau * j / sides), z) for j in range(sides)] for r, z in profile], made, caps=solid)


def smooth_line(points, steps=8, closed=False):
    """A curve through points."""
    pts = [Vector((*p, 0)) if len(p) == 2 else Vector(p) for p in points]
    n, out = len(pts), []
    for i in range(n if closed else n - 1):
        a, b, c, d = (pts[(i + k) % n] if closed else pts[max(0, min(n - 1, i + k))] for k in (-1, 0, 1, 2))
        for s in range(steps):
            t = s / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(pts[-1])
    return out


def strap(line, widths, thin, across, made):
    """A flat bar along a line, its broad side lying along `across`."""
    line, across, rows = [Vector(p) for p in line], Vector(across), []
    for k, (p, wide) in enumerate(zip(line, widths)):
        along = (line[min(k + 1, len(line) - 1)] - line[max(k - 1, 0)]).normalized()
        side = (across - along * across.dot(along)).normalized()
        up = along.cross(side)
        rows.append([tuple(p + side * wide * math.cos(a) + up * thin * math.sin(a)) for a in np.linspace(0, math.tau, 20, endpoint=False)])
    return kit.loft(rows, made, smooth=True)


def even(points, count):
    """As many points as asked for, evenly spread round a closed line."""
    pts = np.array([tuple(p)[:2] for p in points])
    ring = np.vstack([pts, pts[:1]])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    want = np.linspace(0, far[-1], count, endpoint=False)
    return np.stack([np.interp(want, far, ring[:, k]) for k in (0, 1)], axis=1)


def painted(part, tones):
    """Gives every corner of a thing a colour of its own, for its material to read as `paint`."""
    kept = part.data.color_attributes.new("paint", "FLOAT_COLOR", "POINT")
    kept.data.foreach_set("color", np.asarray(tones, dtype=np.float32).ravel())
    return part


def shares(part, rows, columns):
    """Paints how far out each ring of a thing lies, from 0 to 1."""
    return painted(part, [(s, s, s, 1) for s in rows for _ in range(columns)])


def cake(outline, half, made, rough=0.05, dome=0.0, seed=0.0, rings=16):
    """A flat thing with rounded edges, from its outline: closed, dense, and uneven by `rough`."""
    outline = np.asarray(outline)
    edge = half * 0.8 / np.linalg.norm(outline, axis=1).mean()
    inner = [max(k / rings, 0.0005) for k in range(rings)]
    rows = [(s * (1 - edge), half + dome * (1 - s * s)) for s in inner]
    rows += [(1 - edge + edge * math.sin(math.pi * k / 8), half * math.cos(math.pi * k / 8)) for k in range(9)]
    rows += [(s * (1 - edge), -half - 0.2 * dome * (1 - s * s)) for s in reversed(inner)]
    points = []
    for s, z in rows:
        for x, y in outline:
            p = Vector((x * s, y * s, z))
            lift = noise.fractal(p * 0.9 + Vector((seed, seed * 2.3, 0)), 1.0, 2.0, 4) * rough
            points.append((p.x + lift * 0.1 * x, p.y + lift * 0.1 * y, p.z + lift * (1 if z > 0 else 0.5)))
    part = kit.skin(np.array(points).reshape(len(rows), len(outline), 3), made, caps=True)
    return shares(part, [s for s, _ in rows], len(outline))


def blob(outline, high, made, seed=0.0, rough=0.3, rings=12, base=0.0):
    """Something spread on a flat place: thickest in the middle, with a rounded wet edge."""
    outline = np.asarray(outline)
    rows = []
    for k in range(rings + 1):
        s = max(k / rings, 0.0005)
        for x, y in outline:
            p = Vector((x * s, y * s, seed))
            z = high * (1 - s ** 6) ** 0.5 * (1 + rough * noise.fractal(p * 0.8, 1.0, 2.0, 4))
            rows.append((x * s, y * s, base + z))
    part = kit.skin(np.array(rows).reshape(rings + 1, len(outline), 3), made)
    return shares(part, [max(k / rings, 0.0005) for k in range(rings + 1)], len(outline))


def uneven(radius, count=72, by=0.12, scale=1.4, seed=0.0, squash=1.0):
    """A round outline that nobody measured."""
    out = []
    for j in range(count):
        a = math.tau * j / count
        r = radius * (1 + by * noise.fractal(Vector((math.cos(a) * scale, math.sin(a) * scale, seed)), 1.0, 2.0, 3))
        out.append((r * math.cos(a), r * squash * math.sin(a)))
    return np.array(out)


def leaf(long, wide, made, curl=0.5, frill=0.0, seed=0.0, rows=22, columns=13):
    """A leaf along x from its stalk, cupped by `curl` and with a wavy edge by `frill`."""
    grid = []
    for r in range(rows + 1):
        t = r / rows
        half = wide * math.sin(math.pi * min(1, t * 0.93 + 0.05)) ** 0.7
        for c in range(columns):
            v = c / (columns - 1) * 2 - 1
            wave = frill * abs(v) ** 2 * math.sin(t * 17 + seed * 3 + v * 2)
            grid.append((t * long, half * v * (1 + 0.12 * frill * math.sin(t * 23 + seed)), curl * (v * v * 0.7 + math.sin(t * math.pi) * 0.6) + wave))
    return kit.skin(np.array(grid).reshape(rows + 1, columns, 3), made, closed=False)


def bitten(parts, bites, inside, tall=6.0):
    """Takes bites out of things: each a place and a size, its edge scalloped by teeth and the cut in what they are made of `inside`."""
    if not bites:
        return parts
    cutters = []
    for n, (x, y, size) in enumerate(bites):
        ring = []
        for j in range(60):
            a = math.tau * j / 60
            r = size * (0.93 + 0.13 * abs(math.sin(a * 3.5 + n)) + 0.05 * noise.noise(Vector((math.cos(a) * 3, math.sin(a) * 3, n * 5.0))))
            ring.append((x + r * math.cos(a), y + r * math.sin(a)))
        rows = []
        for k in range(17):
            z = -tall + 2 * tall * k / 16
            rows.append([(px + 0.16 * noise.noise(Vector((px * 1.7, py * 1.7, z * 1.7 + n))), py + 0.16 * noise.noise(Vector((px * 1.7, z * 1.7, py + n))), z) for px, py in ring])
        cutters.append(kit.loft(rows, inside, smooth=True))
    return carve(parts, [("DIFFERENCE", cutter) for cutter in cutters])


def carve(parts, cuts):
    """Cuts solid things with others, which leave their own material on the cut and are used up."""
    bpy.context.view_layer.update()
    for part in parts:
        for kind, cutter in cuts:
            cut = part.modifiers.new("cut", "BOOLEAN")
            cut.operation, cut.object, cut.solver = kind, cutter, "MANIFOLD"
            cut.material_mode = "TRANSFER"
    seen = bpy.context.evaluated_depsgraph_get()
    seen.update()
    for part in parts:
        whole = bpy.data.meshes.new_from_object(part.evaluated_get(seen))
        part.modifiers.clear()
        part.data = whole
    for _, cutter in cuts:
        bpy.data.objects.remove(cutter)
    return parts


def crisp(part, by, scale, seed=0.0):
    """Roughens a dense shape like crumbs stuck all over it."""
    mesh = part.data
    mesh.update()
    moved = [v.co + v.normal * by * (0.9 - 2.0 * noise.voronoi(v.co * scale + Vector((seed, 0, seed)))[0][0] + 0.5 * noise.noise(v.co * scale * 2.3)) for v in mesh.vertices]
    for v, co in zip(mesh.vertices, moved):
        v.co = co
    mesh.update()
    return part


def ground_in(part):
    """Bakes where a part was put into its corners, so that it can be cut and roughened there."""
    bpy.context.view_layer.update()
    part.data.transform(part.matrix_world)
    part.matrix_world = Matrix()
    return part
