"""What rooms are made of: wood, cloth, metal, tile, glass and screens, told from what the game painted."""
import colorsys
import math

import bpy

import kit
from solids import Made as Plain

# Art pixels to a tile of height, as the game's projection has it.
TALL = 64 * math.sqrt(2) * math.cos(math.pi / 6) / 2
WALL_HIGH = {"exchange": 136, "mintHall": 136, "cityHall": 140, "chapel": 148, "temple": 136, "mandir": 140, "shop": 120, "hospital": 120, "electronics": 120, "fishMarket": 116}
FADE_TOP = 232 / TALL
SOFT = {"bed", "sofa", "cushion", "hospitalBed", "rack", "rug", "rangoli"}
# Finishes for modelled things, whose edges are round already.
MODELLED = {"fabric", "linen", "quilt", "shade", "leaf", "plastic", "hide", "polished", "mesh", "lens", "striped", "regimental", "tweed", "wool", "knit", "drape", "burnished", "neon", "display", "play", "blaze"}
# Of those, the ones that give light, in the full colour they are asked for.
LAMPS = {"neon", "display", "play", "blaze"}
SCREENS = {"tv", "cabinet"}
SKY = {0x8FB4D6, 0xC8D4DE, 0xFFD3A0, 0x8A7A9A}
LIT = {0xFFD890, 0xFFC860, 0xFF4FA8, 0x3FF0E0, 0xFFD83A, 0x8A6AFF, 0x6AFF7A}


class Made(Plain):
    """A material that can also be laid by where its surface stands in the room."""

    def axes(self):
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.links.new(self.where, split.inputs[0])
        return split.outputs


def near(a, b, within=26):
    return all(abs(((a >> s) & 255) - ((b >> s) & 255)) <= within for s in (16, 8, 0))


class Look:
    """Picks and keeps the materials of one room."""

    def __init__(self):
        self.kept, self.data, self.fade_from = {}, None, 3.0

    def start(self, data):
        self.kept, self.data = {}, data
        self.fade_from = (WALL_HIGH.get(data["room"], 112) - 4) / TALL

    def key(self, piece, room, color, alpha, n, size, body, low):
        """The name of the material for something painted this colour on this kind of piece."""
        shell = piece in ("walls", "front")
        h, light, s = colorsys.rgb_to_hls((color >> 16) / 255, (color >> 8 & 255) / 255, (color & 255) / 255)
        h *= 360
        brown = 12 <= h <= 44 and 0.12 < light < 0.78 and s > 0.16
        if any(near(color, c, 6) for c in LIT) and not (piece == "rug"):
            return ("glow", shell)
        if piece == "lamp" and light > 0.8 and low > 0.6:
            return ("glow", False)
        if alpha < 0.93 and not shell:
            return ("glass", round(alpha, 1), shell)
        if shell:
            if n.z > 0.95 and -0.02 < low < 0.03:
                return ({"planks": "boards", "tile": "ceramic", "marble": "marble", "carpet": "pile"}[self.data["floor"]], True)
            if any(near(color, c, 34) for c in SKY) and piece == "walls" and size > 0.12 and low > 0.8:
                return ("daylit", True)
            if brown and size > 0.1 and s > 0.25 and light < 0.6 and self.data["wall"] == "panel":
                return ("wood", True)
            return ("brickface" if self.data["wall"] == "brick" and brown else "plaster", True)
        if piece in SCREENS and low > 0.55 and not body and s > 0.2:
            return ("screen", False)
        if piece in SOFT and not (brown and body and light < 0.5):
            return ("cloth", False)
        if s < 0.14 and 0.35 < light < 0.86 and size < 1.2:
            return ("steel", False)
        if 36 <= h <= 50 and s > 0.5 and 0.35 < light < 0.72:
            return ("brass", False)
        if brown:
            return ("wood", False)
        return ("satin", False)

    def material(self, key, color=None):
        full = (key, color)
        if full not in self.kept:
            self.kept[full] = self.make(key, color)
        return self.kept[full]

    def make(self, key, color):
        kind, shell = key[0], key[-1] is True
        m = Made("-".join(map(str, key)))
        if color is not None:
            # A single thing with no painted corners of its own.
            plain = m.nodes.new("ShaderNodeRGB")
            plain.outputs[0].default_value = (kit.linear if key[0] in LAMPS else kit.natural)(color)
            m.paint = plain.outputs[0]
        getattr(self, kind)(m, key)
        if kind not in MODELLED:
            soften(m, 0.012 if not shell else 0.008)
        if shell:
            self.fade(m)
        return m.material

    # ---------- Finishes ----------

    def wood(self, m, key, rough=0.42, coat=0.25):
        grain = m.noise(3.2, 9, (0.9, 15, 1), m.uv)
        pores = m.noise(9, 4, (1.2, 40, 1), m.uv)
        color = m.vary(m.paint, grain, 0.42)
        color = m.mix(color, (0.32, 0.22, 0.16, 1), m.sums("MULTIPLY", m.sums("SUBTRACT", pores, 0.55), 1.6, True), "MULTIPLY")
        m.shader.inputs["Coat Weight"].default_value = coat
        m.shader.inputs["Coat Roughness"].default_value = 0.25
        m.finish(m.weathered(color, 0.08, 0.6), rough, m.sums("ADD", grain, m.sums("MULTIPLY", pores, 0.5)), 0.004, 0.35)

    def boards(self, m, key):
        self.wood(m, key, 0.36, 0.4)

    def ceramic(self, m, key):
        cloud = m.noise(5, 5)
        m.shader.inputs["Coat Weight"].default_value = 0.6
        m.shader.inputs["Coat Roughness"].default_value = 0.08
        m.finish(m.weathered(m.vary(m.paint, cloud, 0.12), 0.1, 0.5), 0.3, m.noise(2.4, 2), 0.01, 0.12)

    def marble(self, m, key):
        bent = m.noise(1.3, 12, (1, 1.8, 1))
        vein = m.sums("POWER", m.sums("SUBTRACT", 1.0, m.sums("MULTIPLY", m.sums("ABSOLUTE", m.sums("SUBTRACT", bent, 0.5)), 9.0), True), 3.0)
        color = m.mix(m.vary(m.paint, m.noise(3, 6), 0.1), (0.42, 0.40, 0.42, 1), m.sums("MULTIPLY", vein, 0.55), "MULTIPLY")
        m.shader.inputs["Coat Weight"].default_value = 0.7
        m.shader.inputs["Coat Roughness"].default_value = 0.05
        m.finish(m.weathered(color, 0.06, 0.45), 0.2)

    def pile(self, m, key):
        tuft = m.noise(170, 3)
        m.shader.inputs["Sheen Weight"].default_value = 0.3
        m.finish(m.weathered(m.vary(m.paint, tuft, 0.3), 0.12, 0.5), 1.0, tuft, 0.02, 0.9)

    def cloth(self, m, key):
        weave = m.sums("MULTIPLY", m.sums("SINE", m.sums("MULTIPLY", m.u, 330)), m.sums("SINE", m.sums("MULTIPLY", m.v, 330)))
        rumple = m.noise(5, 4)
        m.shader.inputs["Sheen Weight"].default_value = 0.35
        m.shader.inputs["Sheen Roughness"].default_value = 0.5
        m.finish(m.weathered(m.vary(m.paint, rumple, 0.12), 0.08, 0.6), 0.95, m.sums("ADD", m.sums("MULTIPLY", weave, 0.12), rumple), 0.03, 0.5)

    def fabric(self, m, key):
        """Woven cloth on modelled cushions, which have no wall to lay it by."""
        x, y, z = m.axes()
        thread = m.sums("ADD", m.sums("SINE", m.sums("MULTIPLY", m.sums("ADD", x, z), 420)), m.sums("SINE", m.sums("MULTIPLY", m.sums("SUBTRACT", y, z), 420)))
        self.woven(m, m.vary(m.paint, m.noise(120, 3), 0.16), thread)

    def linen(self, m, key):
        self.woven(m, m.paint, m.noise(260, 2))

    def quilt(self, m, key):
        """A blanket with paler checks and a stitched seam between them."""
        x, y, _ = m.axes()
        check, seam = [], []
        for along in (x, y):
            cell = m.sums("DIVIDE", along, 0.2)
            check.append(m.sums("GREATER_THAN", m.sums("FRACT", m.sums("MULTIPLY", cell, 0.5)), 0.5))
            seam.append(m.sums("LESS_THAN", m.sums("ABSOLUTE", m.sums("SUBTRACT", m.sums("FRACT", cell), 0.5)), 0.46))
        odd = m.sums("ABSOLUTE", m.sums("SUBTRACT", *check))
        pale = m.mix(m.paint, (0.72, 0.68, 0.6, 1), 0.3)
        self.woven(m, m.mix(m.paint, pale, odd), m.sums("ADD", m.noise(220, 2), m.sums("MULTIPLY", m.sums("MULTIPLY", *seam), 3.0)))

    def woven(self, m, color, height):
        m.shader.inputs["Sheen Weight"].default_value = 0.3
        m.shader.inputs["Sheen Roughness"].default_value = 0.5
        m.finish(m.weathered(color, 0.07, 0.6), 0.95, height, 0.0025, 0.45)

    def shade(self, m, key):
        """A lampshade: cloth with the bulb shining through its middle."""
        _, _, z = m.axes()
        high = m.sums("SUBTRACT", 1.0, m.sums("MULTIPLY", m.sums("ABSOLUTE", m.sums("SUBTRACT", z, 1.76)), 1.9), True)
        warm = m.mix(m.paint, (1.0, 0.62, 0.3, 1), 0.5, "MULTIPLY")
        m.links.new(warm, m.shader.inputs["Emission Color"])
        m.links.new(m.sums("MULTIPLY", high, 1.5), m.shader.inputs["Emission Strength"])
        m.finish(m.paint, 0.9, m.noise(180, 2), 0.002, 0.3)

    def leaf(self, m, key):
        """A house plant's leaf: waxy, and thin enough for light to pass."""
        color = m.vary(m.paint, m.noise(7, 4), 0.3)
        m.shader.inputs["Coat Weight"].default_value = 0.3
        m.shader.inputs["Coat Roughness"].default_value = 0.3
        m.finish(color, 0.45)
        thin = m.nodes.new("ShaderNodeBsdfTranslucent")
        m.links.new(color, thin.inputs["Color"])
        both = m.nodes.new("ShaderNodeMixShader")
        both.inputs[0].default_value = 0.25
        m.links.new(m.shader.outputs[0], both.inputs[1])
        m.links.new(thin.outputs[0], both.inputs[2])
        m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])

    # ---------- Finishes for small modelled things, laid by the thing's own shape ----------

    def plastic(self, m, key):
        m.shader.inputs["Coat Weight"].default_value = 0.35
        m.shader.inputs["Coat Roughness"].default_value = 0.15
        m.finish(m.vary(m.paint, m.noise(9, 3), 0.05), 0.38, m.noise(240, 2), 0.0004, 0.2)

    def hide(self, m, key):
        """Leather: creased, and paler where hands have rubbed it."""
        crease = m.noise(55, 6)
        m.shader.inputs["Coat Weight"].default_value = 0.25
        m.shader.inputs["Coat Roughness"].default_value = 0.35
        m.finish(m.vary(m.paint, m.noise(14, 5), 0.24), 0.46, crease, 0.0025, 0.5)

    def polished(self, m, key):
        m.shader.inputs["Metallic"].default_value = 1.0
        m.finish(m.vary(m.paint, m.noise(18, 4), 0.08), 0.2, m.noise(120, 2), 0.0003, 0.2)

    def burnished(self, m, key):
        """Metal rubbed with a cloth for years: it takes the light of the whole room, where a mirror would show only its dark side."""
        m.shader.inputs["Metallic"].default_value = 0.72
        m.shader.inputs["Coat Weight"].default_value = 0.3
        m.shader.inputs["Coat Roughness"].default_value = 0.12
        m.finish(m.vary(m.paint, m.noise(11, 5), 0.14), 0.4, m.noise(90, 3), 0.0005, 0.25)

    def mesh(self, m, key):
        """A microphone's woven wire."""
        x, y, z = m.axes()
        weave = m.sums("MULTIPLY", m.sums("SINE", m.sums("MULTIPLY", m.sums("ADD", x, y), 620)), m.sums("SINE", m.sums("MULTIPLY", z, 620)))
        m.shader.inputs["Metallic"].default_value = 1.0
        m.finish(m.mix(m.paint, (0.08, 0.08, 0.1, 1), m.sums("LESS_THAN", weave, -0.15), "MIX"), 0.3, weave, 0.002, 0.6)

    def lens(self, m, key):
        m.shader.inputs["Coat Weight"].default_value = 1.0
        m.shader.inputs["Coat Roughness"].default_value = 0.01
        m.finish(m.paint, 0.04)

    def bands(self, m, along, size, share):
        """1 inside a stripe, `share` of every `size` wide."""
        return m.sums("LESS_THAN", m.saw(along, size), share)

    def striped(self, m, key):
        """Shirting, with a thin pale stripe down it."""
        x, _, _ = m.axes()
        pale = m.mix(m.paint, (0.86, 0.84, 0.8, 1), 0.85)
        self.woven(m, m.mix(m.paint, pale, self.bands(m, x, 0.026, 0.42)), m.noise(260, 2))

    def regimental(self, m, key):
        """Tie silk, with slanting stripes."""
        x, y, z = m.axes()
        slant = m.sums("ADD", x, m.sums("ADD", m.sums("MULTIPLY", y, 0.8), m.sums("MULTIPLY", z, 0.8)))
        color = m.mix(m.paint, (0.78, 0.66, 0.4, 1), self.bands(m, slant, 0.036, 0.22))
        m.shader.inputs["Sheen Weight"].default_value = 0.2
        m.finish(color, 0.42, m.sums("SINE", m.sums("MULTIPLY", slant, 900)), 0.0004, 0.3)

    def tweed(self, m, key):
        """Checked wool: dark bands crossing, with a thin pale line between them."""
        x, y, _ = m.axes()
        dark = m.sums("MULTIPLY", m.sums("ADD", self.bands(m, x, 0.062, 0.4), self.bands(m, y, 0.062, 0.4)), 0.42)
        color = m.mix(m.paint, (0.03, 0.03, 0.05, 1), dark)
        lines = m.sums("MAXIMUM", self.bands(m, m.sums("ADD", x, 0.021), 0.062, 0.09), self.bands(m, m.sums("ADD", y, 0.021), 0.062, 0.09))
        self.woven(m, m.mix(color, (0.8, 0.74, 0.6, 1), m.sums("MULTIPLY", lines, 0.7)), m.noise(200, 3))

    def wool(self, m, key):
        """Cap cloth: flecked, with a faint herringbone and hardly a check."""
        x, y, z = m.axes()
        bone = m.sums("SINE", m.sums("ADD", m.sums("MULTIPLY", m.sums("ADD", y, z), 420), m.sums("MULTIPLY", m.sums("SINE", m.sums("MULTIPLY", x, 160)), 2.0)))
        color = m.vary(m.vary(m.paint, bone, 0.1), m.noise(170, 2), 0.35)
        line = m.sums("MAXIMUM", self.bands(m, x, 0.07, 0.08), self.bands(m, y, 0.07, 0.08))
        self.woven(m, m.mix(color, (0.55, 0.25, 0.14, 1), m.sums("MULTIPLY", line, 0.35)), m.noise(200, 3))

    def knit(self, m, key):
        x, y, _ = m.axes()
        rib = m.sums("ABSOLUTE", m.sums("SINE", m.sums("MULTIPLY", x, 230)))
        stitch = m.sums("ABSOLUTE", m.sums("SINE", m.sums("ADD", m.sums("MULTIPLY", y, 190), m.sums("MULTIPLY", rib, 1.2))))
        height = m.sums("ADD", rib, m.sums("MULTIPLY", stitch, 0.6))
        m.shader.inputs["Sheen Weight"].default_value = 0.5
        m.finish(m.vary(m.paint, height, 0.2), 0.98, height, 0.006, 0.7)

    def drape(self, m, key):
        """Curtain cloth: a soft weave that lets a little of the window through."""
        color = m.vary(m.paint, m.noise(6, 4), 0.08)
        self.woven(m, color, m.noise(240, 2))
        thin = m.nodes.new("ShaderNodeBsdfTranslucent")
        m.links.new(color, thin.inputs["Color"])
        both = m.nodes.new("ShaderNodeMixShader")
        both.inputs[0].default_value = 0.22
        m.links.new(m.shader.outputs[0], both.inputs[1])
        m.links.new(thin.outputs[0], both.inputs[2])
        m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])

    def neon(self, m, key):
        """Lit gas in a glass tube: nearly white where the eye looks straight in, its own colour at the edges."""
        facing = m.nodes.new("ShaderNodeLayerWeight")
        facing.inputs["Blend"].default_value = 0.5
        middle = m.sums("POWER", m.sums("SUBTRACT", 1.0, facing.outputs["Facing"]), 3.0)
        deep = m.nodes.new("ShaderNodeHueSaturation")
        deep.inputs["Saturation"].default_value = 1.5
        m.links.new(m.paint, deep.inputs["Color"])
        m.links.new(m.mix(deep.outputs[0], (1.0, 0.94, 0.96, 1), m.sums("MULTIPLY", middle, 0.55)), m.shader.inputs["Emission Color"])
        m.links.new(m.sums("ADD", 1.3, m.sums("MULTIPLY", middle, 1.5)), m.shader.inputs["Emission Strength"])
        m.shader.inputs["Coat Weight"].default_value = 1.0
        m.finish(m.mix(m.paint, (0.1, 0.1, 0.1, 1), 1.0, "MULTIPLY"), 0.1)

    def steel(self, m, key):
        m.shader.inputs["Metallic"].default_value = 0.9
        m.finish(m.weathered(m.paint, 0.08, 0.5), 0.27, m.noise(60, 2, (1, 9, 1), m.uv), 0.001, 0.2)

    def brass(self, m, key):
        m.shader.inputs["Metallic"].default_value = 1.0
        m.finish(m.weathered(m.paint, 0.14, 0.6), 0.24, m.noise(30, 3), 0.001, 0.2)

    def satin(self, m, key):
        m.shader.inputs["Coat Weight"].default_value = 0.15
        m.finish(m.weathered(m.paint, 0.07, 0.6), 0.45, m.noise(45, 4), 0.002, 0.25)

    def plaster(self, m, key):
        m.finish(m.weathered(m.paint, 0.07, 0.6), 0.85, m.noise(14, 9), 0.01, 0.35)

    def brickface(self, m, key):
        rough = m.noise(30, 8)
        m.finish(m.weathered(m.vary(m.paint, rough, 0.3), 0.14, 0.6), 0.9, rough, 0.02, 0.7)

    def glass(self, m, key):
        m.shader.inputs["Alpha"].default_value = max(0.05, key[1] ** 3 * 0.55)
        m.shader.inputs["Coat Weight"].default_value = 1.0
        m.shader.inputs["Coat Roughness"].default_value = 0.02
        m.finish(m.paint, 0.05)

    def screen(self, m, key):
        self.shine(m, 1.1)

    def glow(self, m, key):
        self.shine(m, 1.6)

    def display(self, m, key):
        self.lit(m, 0.85)

    def play(self, m, key):
        self.lit(m, 1.3)

    def blaze(self, m, key):
        self.lit(m, 3.0)

    def lit(self, m, strength):
        """A picture lit from behind, too dull to mirror the letters that lie on it."""
        self.shine(m, strength)
        m.shader.inputs["Coat Weight"].default_value = 0.0
        m.finish(m.mix(m.paint, (0.2, 0.2, 0.2, 1), 1.0, "MULTIPLY"), 0.7)

    def daylit(self, m, key):
        self.shine(m, 0.95)

    def shine(self, m, strength):
        m.links.new(m.paint, m.shader.inputs["Emission Color"])
        m.shader.inputs["Emission Strength"].default_value = strength
        m.shader.inputs["Coat Weight"].default_value = 0.6
        m.finish(m.mix(m.paint, (0.2, 0.2, 0.2, 1), 1.0, "MULTIPLY"), 0.2)

    def fade(self, m):
        """Lets walls run out into the dark: upward, down below the floor, and along the building's front."""
        x, y, z = m.axes()

        def ramp(value, clear, solid):
            t = m.sums("DIVIDE", m.sums("SUBTRACT", value, clear), solid - clear, True)
            return m.sums("MULTIPLY", m.sums("MULTIPLY", t, t), m.sums("SUBTRACT", 3.0, m.sums("MULTIPLY", t, 2.0)))

        seen = m.sums("MULTIPLY", ramp(z, FADE_TOP, self.fade_from), ramp(z, -2.4, -0.7))
        seen = m.sums("MULTIPLY", seen, m.sums("MULTIPLY", ramp(x, -1.8, 0.7), ramp(y, 1.8, -0.7)))
        clear = m.nodes.new("ShaderNodeBsdfTransparent")
        both = m.nodes.new("ShaderNodeMixShader")
        m.links.new(seen, both.inputs[0])
        m.links.new(clear.outputs[0], both.inputs[1])
        m.links.new(m.shader.outputs[0], both.inputs[2])
        m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])


def soften(m, radius):
    """Rounds every edge a little to the light."""
    edge = m.nodes.new("ShaderNodeBevel")
    edge.samples = 6
    edge.inputs["Radius"].default_value = radius
    bumps = [n for n in m.nodes if n.type == "BUMP"]
    m.links.new(edge.outputs[0], bumps[-1].inputs["Normal"] if bumps else m.shader.inputs["Normal"])


class Sky:
    """The light from outside a room."""

    def dome(self, color, strength):
        dome = bpy.data.worlds.new("dome")
        bpy.context.scene.world = dome
        dome.use_nodes = True
        back = dome.node_tree.nodes["Background"]
        back.inputs[0].default_value, back.inputs[1].default_value = (*color, 1), strength

    def windows(self, shapes):
        """The panes in the walls: their middle, their size, and which wall."""
        found = []
        for s in shapes:
            if s["kind"] != "face" or not near(s["color"], 0x8FB4D6, 30):
                continue
            lo = [min(p[k] for p in s["pts"]) for k in range(3)]
            hi = [max(p[k] for p in s["pts"]) for k in range(3)]
            wide, high = max(hi[0] - lo[0], hi[1] - lo[1]), hi[2] - lo[2]
            if wide < 0.2 or high < 0.4:
                continue
            found.append((((lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), wide, high, "n" if hi[0] - lo[0] > hi[1] - lo[1] else "w"))
        return found


look = Look()
sky = Sky()
