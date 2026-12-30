"""A kitchen's hob and what stands on it, modelled: the kettle, the pan and the pot are layers of their own, so that the game
can take one up to cook with and set it down again looking just the same.

Every vessel is built in tiles about the middle of its ring, on z = 0; handles and spouts run across the screen.
"""
import math

import kit
from furniture import corners_of, heights
from goods import BLACK, box, hoop, knob, of, plastic
from machines import chrome
from upholstery import TALL, look

# From interiorArt.ts: the height of the hob in its art pixels, and the size of its glass in tiles.
HOB, GLASS = 33.4, (0.86, 0.48)
# Each vessel's ring, as shares of the glass along and out from the wall, and how wide the vessel is.
RINGS = {"kettle": (0.2, 0.62, 0.15), "pot": (0.52, 0.3, 0.155), "pan": (0.82, 0.68, 0.16)}
COLORS = {"kettle": 0xC8604A, "pot": 0x3F5A7A, "pan": 0x2A2A32}
# What is shown by itself, and what each state of the kitchen has lost off its hob.
ALONE = ("kettle", "pan", "pot", "lid")
TAKEN = {"no-kettle": ("kettle",), "no-pan": ("pan",), "no-pot": ("pot", "lid")}
# The pot's rim, in tiles.
RIM = 9.6 / TALL
ACROSS = 45


def turned(profile, made, sides=56):
    """A thing turned on a lathe, from its radii and heights."""
    return kit.skin([[(r * math.cos(math.tau * j / sides), r * math.sin(math.tau * j / sides), z) for j in range(sides)] for r, z in profile], made)


def enamel(color):
    return of("lens", color)


def kettle():
    """Red enamel, round in the belly, with a black hoop of a handle over its lid and the spout to the left."""
    r, red, black, metal = RINGS["kettle"][2], enamel(COLORS["kettle"]), plastic(0x1E1C20), chrome()
    body = turned([(0.001, 0.004), (r * 0.9, 0.004), (r * 0.97, 0.012), (r, 0.04), (r * 0.99, 0.075), (r * 0.92, 0.12), (r * 0.78, 0.165), (r * 0.6, 0.198), (r * 0.52, 0.206)], red)
    lid = [turned([(r * 0.5, 0.204), (r * 0.47, 0.216), (r * 0.3, 0.232), (0.001, 0.238)], red), kit.ball((0, 0, 0.25), 0.019, black, 3), hoop((0, 0, 0.206), r * 0.51, 0.005, metal, (0, 0, 0))]
    way = [(-0.1, 0.075), (-0.145, 0.095), (-0.185, 0.15), (-0.215, 0.205), (-0.24, 0.222)]
    spout = kit.loft([[(x + 0.55 * w * math.sin(t) * (1 if i > 2 else 0.6), w * math.cos(t), z + w * math.sin(t) * 0.8) for t in (math.tau * j / 20 for j in range(20))] for i, ((x, z), w) in enumerate(zip(way, (0.05, 0.043, 0.03, 0.022, 0.02)))], red, smooth=True)
    arch = [(0.098 * math.cos(t), 0, 0.2 + 0.17 * math.sin(t)) for t in (math.pi * i / 16 for i in range(17))]
    handle = [kit.tube(arch, 0.008, metal), kit.tube(arch[4:13], 0.0165, black)] + [knob((side * 0.098, 0, 0.196), 0.014, 0.024, metal) for side in (-1, 1)]
    return kit.place([body, *lid, spout, *handle, hoop((0, 0, 0.012), r * 0.97, 0.0045, metal, (0, 0, 0))], turn=(0, 0, ACROSS))


def pan():
    """Black iron, worn pale where the turner scrapes it, with a long handle to the right."""
    r, iron = RINGS["pan"][2], of("burnished", 0x565662)
    body = turned([(0.001, 0.003), (r * 0.8, 0.003), (r * 0.86, 0.008), (r * 0.98, 0.046), (r, 0.05), (r * 0.97, 0.05), (r * 0.84, 0.014), (r * 0.8, 0.011), (0.001, 0.011)], iron)
    worn = knob((0, 0, 0.0118), r * 0.7, 0.0008, of("burnished", 0x8A8A94), 40, (0, 0, 0))
    handle = [kit.tube([(r * 0.92, 0, 0.04), (r + 0.05, 0, 0.056), (r + 0.09, 0, 0.066)], 0.011, iron), kit.tube([(r + 0.08, 0, 0.064), (r + 0.15, 0, 0.082), (r + 0.22, 0, 0.094)], 0.0165, look.material(("wood", False), 0x7A4A2E)), kit.ball((r + 0.22, 0, 0.094), 0.0165, look.material(("wood", False), 0x7A4A2E), 2)]
    return kit.place([body, worn, *handle], turn=(0, 0, ACROSS))


def pot():
    """Blue enamel with a white lining and a black rim, full of broth with herbs in it."""
    r, blue, black = RINGS["pot"][2], enamel(COLORS["pot"]), plastic(0x1E1C20)
    body = turned([(0.001, 0.003), (r * 0.93, 0.003), (r * 0.985, 0.016), (r, 0.04), (r, RIM), (r * 0.97, RIM), (r * 0.96, RIM - 0.03), (r * 0.95, 0.05)], blue)
    parts = [body, turned([(r * 0.968, RIM - 0.001), (r * 0.962, RIM - 0.05), (r * 0.95, RIM - 0.09)], enamel(0xF0EEE6)), hoop((0, 0, RIM), r * 0.985, 0.007, black, (0, 0, 0)), knob((0, 0, RIM - 0.028), r * 0.96, 0.004, of("lens", 0xE8A04A), 56, (0, 0, 0))]
    for i in range(14):
        t, away = i * 2.4, r * 0.86 * math.sqrt((i + 0.5) / 14)
        parts.append(kit.place([knob((0, 0, 0), 0.0085 if i % 3 else 0.014, 0.004, of("lens", (0x5A8A3A, 0x7AAA4A, 0xF08A3A)[i % 3]), 12, (0, 0, 0))], (away * math.cos(t), away * math.sin(t), RIM - 0.025))[0])
    for side in (-1, 1):
        parts.append(kit.tube([(side * r * 0.97, -0.036, RIM - 0.055), (side * (r + 0.035), -0.034, RIM - 0.05), (side * (r + 0.035), 0.034, RIM - 0.05), (side * r * 0.97, 0.036, RIM - 0.055)], 0.0105, black))
    return kit.place(parts, turn=(0, 0, ACROSS))


def lid():
    """The pot's lid where it lies when the pot is closed."""
    r, blue, black = RINGS["pot"][2], enamel(COLORS["pot"]), plastic(0x1E1C20)
    dome = turned([(r * 1.02, RIM + 0.006), (r * 1.02, RIM + 0.014), (r * 0.93, RIM + 0.03), (r * 0.62, RIM + 0.052), (r * 0.25, RIM + 0.062), (0.001, RIM + 0.063)], blue)
    return [dome, hoop((0, 0, RIM + 0.009), r * 1.02, 0.0065, black, (0, 0, 0)), knob((0, 0, RIM + 0.07), 0.011, 0.018, chrome(), 20, (0, 0, 0)), kit.ball((0, 0, RIM + 0.088), 0.025, black, 3, (1, 1, 0.72))]


MADE = {"kettle": kettle, "pan": pan, "pot": pot, "lid": lid}


def glass_of(piece):
    """The hob's drawn glass: the one face of its size at its height."""
    for s in piece["shapes"]:
        if s["kind"] == "face" and abs(heights(s)[0] - HOB) < 0.5 and heights(s)[1] - heights(s)[0] < 0.1:
            xs, ys = ([p[k] for p in s["pts"]] for k in (0, 1))
            if sorted((round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2))) == sorted(GLASS):
                return min(xs), max(xs), min(ys), max(ys)
    raise ValueError("this kitchen has no hob")


def hob(at, wide, deep):
    """Black glass in a steel frame, a ring printed under each vessel, and the marks its owner touches to light it."""
    x, y, z = at
    parts = [box((x, y, z + 0.001), (wide, deep, 0.012), chrome(), 0.004), box((x, y, z + 0.005), (wide - 0.014, deep - 0.014, 0.01), of("lens", 0x0E0F13), 0.003)]
    for along, out, r in RINGS.values():
        middle = (x + (along - 0.5) * wide, y - (out - 0.5) * deep, z + 0.0104)
        parts += [hoop(middle, r * k, 0.0012, plastic(0x6A6C76), (0, 0, 0)) for k in (0.98, 0.6)]
    return parts + [knob((x - 0.09 + 0.06 * i, y - deep / 2 + 0.03, z + 0.0104), 0.009, 0.0012, plastic(0x9A9CA6 if i else 0xE0574B), 16, (0, 0, 0)) for i in range(4)]


def stock(piece):
    """A kitchen without its vessels: the hob's parts, their corners and the shapes still to be raised, with the vessels by name; None for the rest."""
    if piece["piece"] != "kitchen":
        return None
    x0, x1, y0, y1 = glass_of(piece)
    z, wide, deep = HOB / TALL, x1 - x0, y1 - y0
    vessels = {}
    for name in ALONE:
        along, out, _ = RINGS["pot" if name == "lid" else name]
        vessels[name] = kit.place(MADE[name](), (x0 + along * wide, -(y0 + out * deep), z + 0.011))

    def on_hob(s):
        pts = s["pts"] if s["kind"] == "face" else (s["a"], s["b"]) if s["kind"] == "rod" else (s["at"],)
        low, high = heights(s)
        return low > HOB - 0.2 and high < HOB + 20 and all(x0 - 0.05 < p[0] < x1 + 0.16 and y0 - 0.05 < p[1] < y1 + 0.05 for p in pts)
    made = hob(((x0 + x1) / 2, -(y0 + y1) / 2, z - 0.004), wide, deep)
    return made, corners_of(made + [p for parts in vessels.values() for p in parts]), [s for s in piece["shapes"] if not on_hob(s)], vessels


def names(piece):
    """The pictures a kitchen has of its vessels alone; none for the rest."""
    return [f"{piece['i']}-{name}" for name in ALONE] if piece["piece"] == "kitchen" else []


def shots(piece):
    """What each picture of a kitchen shows: the layers seen, those that only hide what is behind them, and those not there at all."""
    i = piece["i"]
    whole = {i, *names(piece)}
    seen = {i: (whole, set(), set())}
    for state, taken in TAKEN.items():
        # What was taken up leaves its shadow, so that putting it back changes nothing but itself.
        seen[f"{i}-{state}"] = (whole - {f"{i}-{name}" for name in taken}, set(), set())
    for name in ALONE:
        # The pot is seen without its lid, and only as far as the vessels before it let it be.
        seen[f"{i}-{name}"] = ({f"{i}-{name}"}, {f"{i}-pan", f"{i}-kettle"} if name == "pot" else set(), {f"{i}-lid"} if name == "pot" else set())
    return seen
