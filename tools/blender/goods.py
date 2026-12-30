"""What the shops sell, modelled: gadgets for the electronics shop and clothes for the tailors.

Every thing is built on its own at the origin, in tiles: `x` runs to its right, it faces `-y`, and it stands on z = 0.
"""
import math
import random

import kit
from furniture import Frame, corners_of, heights, soft
from upholstery import TALL, look

# Heights from interiorArt.ts, in its art pixels: the floor and lid of a glass case.
CASE_FLOOR, CASE_LID = 18, 35
# How far a case's goods stand from its ends and long sides, and the least room each gets, in tiles.
END, EDGE, ROOM = 0.24, 0.2, 0.3
# The front row stops short of the corner post nearest the eye, and everything is made a little larger than life.
POST, LARGER = 0.44, 1.14
# How far things turn from the wall towards the eye, at least and at most, in degrees.
TURN = (14, 38)
# Which way each wall's furniture looks, as a turn from facing south.
FACING = {"n": 0, "w": 90, "e": 0}
# The lining of a tailor's case, as it is painted before any light.
VELVET = 0x4A7664


class Here:
    """The frame soft things are shaped in before they are put in their place."""

    @staticmethod
    def at(a, b, z):
        return (a, -b, z)


def of(finish, color):
    return look.material((finish, False), color)


def plastic(color):
    return of("plastic", color)


def lit(color):
    return of("screen", color)


STEEL, BLACK, PALE, GOLD = 0xD4D8DE, 0x2A2B30, 0xEDEBE4, 0xD8A440


def steel():
    return of("polished", STEEL)


def brass():
    return of("polished", GOLD)


def box(at, size, made, round_=0.006, turn=(0, 0, 0)):
    return kit.box(at, size, made, min(round_, min(size) * 0.45), turn)


def knob(at, radius, thick, made, sides=32, turn=(90, 0, 0)):
    """A round thing that looks at the shopper, or lies flat with no turn."""
    return kit.drum(at, radius, thick, made, sides=sides, bevel=min(radius, thick) * 0.2, turn=turn)


def hoop(at, radius, thick, made, turn=(90, 0, 0)):
    return kit.torus(at, radius, thick, made, turn)


def panel(outline, x, thick, made, bevel=0.004):
    """A board standing front to back, or a whole body, from its outline in y and z."""
    return kit.loft([[(x - thick / 2, y, z) for y, z in outline], [(x + thick / 2, y, z) for y, z in outline]], made, bevel)


def lean(parts, degrees, at=(0, 0, 0)):
    """Tips things back from the shopper."""
    return kit.place(parts, at, (-degrees, 0, 0))


# ---------- Gadgets ----------


def camera(rng, color):
    metal, dark = steel(), plastic(BLACK)
    strap = [(-0.12, 0, 0.12), (-0.16, -0.02, 0.05), (-0.17, -0.07, 0.008), (-0.1, -0.13, 0.006), (0.03, -0.145, 0.006), (0.14, -0.1, 0.006), (0.16, -0.03, 0.05), (0.12, 0, 0.12)]
    return [
        box((0, 0, 0.062), (0.23, 0.075, 0.1), of("hide", color), 0.014),
        box((0, 0, 0.125), (0.234, 0.079, 0.034), metal, 0.012),
        box((0, 0, 0.155), (0.075, 0.06, 0.034), metal, 0.012),
        knob((0, -0.058, 0.07), 0.056, 0.045, metal), knob((0, -0.092, 0.07), 0.048, 0.03, dark), hoop((0, -0.106, 0.07), 0.04, 0.005, metal),
        kit.ball((0, -0.098, 0.07), 0.034, of("lens", 0x2A3E78), 3, (1, 0.45, 1)),
        box((0.08, -0.041, 0.128), (0.044, 0.006, 0.02), plastic(0xF4F8FA), 0.002),
        knob((-0.085, 0, 0.15), 0.016, 0.018, metal, turn=(0, 0, 0)), knob((0.085, 0, 0.148), 0.021, 0.014, dark, turn=(0, 0, 0)),
        knob((-0.088, -0.041, 0.095), 0.01, 0.006, plastic(0xD8443A)),
        kit.tube(strap, 0.006, of("hide", 0x5A3A28)),
    ]


def radio(rng, color):
    metal, dark = steel(), plastic(BLACK)
    parts = [box((0, 0, 0.09), (0.27, 0.085, 0.165), plastic(color), 0.018), box((0, -0.043, 0.09), (0.245, 0.006, 0.14), plastic(PALE), 0.003)]
    parts += [knob((-0.062, -0.048, 0.08), 0.052, 0.006, dark)] + [hoop((-0.062, -0.052, 0.08), r, 0.0032, metal) for r in (0.05, 0.036, 0.022, 0.009)]
    parts += [box((0.06, -0.048, 0.125), (0.1, 0.004, 0.032), lit(0xFFD890), 0.002), box((0.075, -0.052, 0.125), (0.005, 0.003, 0.034), plastic(0xD8443A), 0.001)]
    parts += [box((0.02 + 0.016 * i, -0.0505, 0.121), (0.0025, 0.002, 0.014), dark, 0.0005) for i in range(6)]
    parts += [knob((x, -0.056, 0.06), 0.02, 0.02, metal) for x in (0.035, 0.09)]
    parts.append(kit.tube([(-0.1, 0, 0.165), (-0.1, 0, 0.215), (0.1, 0, 0.215), (0.1, 0, 0.165)], 0.0075, dark, smooth=False))
    parts += [kit.tube([(0.115, 0.02, 0.17), (0.175, 0.03, 0.36)], 0.0042, metal, smooth=False), kit.ball((0.175, 0.03, 0.362), 0.008, metal, 2)]
    return parts


def headphones(rng, color):
    metal, pad = steel(), of("hide", 0x2E2A2C)
    arch = [(0.088 * math.cos(t), 0, 0.205 + 0.09 * math.sin(t)) for t in (math.pi * i / 14 for i in range(15))]
    parts = [knob((0, 0, 0.01), 0.08, 0.02, of("polished", 0x8A6A4A), turn=(0, 0, 0)), kit.drum((0, 0, 0.14), 0.009, 0.26, metal, sides=16), box((0, 0, 0.278), (0.07, 0.045, 0.018), metal, 0.008)]
    parts += [kit.tube(arch, 0.011, plastic(color)), kit.tube([(x * 0.9, y, z - 0.006) for x, y, z in arch[3:-3]], 0.013, pad)]
    for side in (-1, 1):
        parts += [
            box((side * 0.09, 0, 0.195), (0.012, 0.02, 0.06), metal, 0.003),
            knob((side * 0.088, 0, 0.15), 0.05, 0.03, plastic(color), turn=(0, 90, 0)), hoop((side * 0.066, 0, 0.15), 0.034, 0.015, pad, (0, 90, 0)),
            knob((side * 0.105, 0, 0.15), 0.03, 0.006, metal, turn=(0, 90, 0)),
        ]
    return parts


def console(rng, color):
    dark, body = plastic(BLACK), plastic(color)
    parts = [box((0, 0, 0.075), (0.3, 0.026, 0.13), body, 0.024), box((0, -0.0145, 0.078), (0.158, 0.004, 0.104), dark, 0.004), box((0, -0.0175, 0.078), (0.142, 0.003, 0.086), lit(0x1C2458), 0.002)]
    # On its screen a small ship flies between stars, past a ringed planet.
    parts += [box((x, -0.02, z), (w, 0.002, h), lit(c), 0.0008) for x, z, w, h, c in (
        (-0.036, 0.064, 0.044, 0.011, 0xF4F6F8), (-0.014, 0.064, 0.012, 0.006, 0x5AE0F0), (-0.045, 0.073, 0.016, 0.009, 0x5AE0F0), (-0.063, 0.064, 0.012, 0.006, 0xFFB03A),
        (0.012, 0.045, 0.006, 0.006, 0xFFE88A), (-0.05, 0.104, 0.005, 0.005, 0xFFFFFF), (-0.012, 0.096, 0.005, 0.005, 0xFFFFFF), (0.06, 0.05, 0.005, 0.005, 0xFFFFFF), (0, 0.113, 0.13, 0.005, 0x6AE08A))]
    parts += [knob((0.04, -0.02, 0.086), 0.017, 0.002, lit(0xE88AC0), 28), box((0.04, -0.0215, 0.086), (0.056, 0.0015, 0.005), lit(0xFFE0A0), 0.0005, (0, -18, 0))]
    parts += [box((-0.112, -0.017, 0.088), size, dark, 0.002) for size in ((0.044, 0.012, 0.015), (0.015, 0.012, 0.044))]
    parts += [knob((0.112 + dx, -0.018, 0.09 + dz), 0.0105, 0.012, plastic(c), 20) for dx, dz, c in ((0.019, 0, 0xE8443A), (-0.019, 0, 0x3F9A5A), (0, 0.019, 0x3A78C8), (0, -0.019, 0xF0C03A))]
    parts += [knob((x, -0.02, 0.042), 0.015, 0.016, dark, 24) for x in (-0.112, 0.112)]
    return lean(parts, 22, (0, 0, 0.004)) + [box((0, 0.05, 0.03), (0.12, 0.07, 0.06), plastic(PALE), 0.006)]


def phone(rng, color):
    parts = [box((0, 0, 0.115), (0.112, 0.015, 0.21), plastic(color), 0.007), box((0, -0.0085, 0.115), (0.1, 0.003, 0.196), lit(rng.choice((0x3A4FA8, 0x6A3A9A, 0x1F6A7A))), 0.001)]
    for row in range(3):
        parts += [box((-0.033 + 0.022 * i, -0.011, 0.075 + 0.026 * row), (0.015, 0.002, 0.015), lit(rng.choice((0xFF8A5C, 0xFFD83A, 0x6AE08A, 0xF4F4F4, 0x5AC8F0, 0xFF6A9A))), 0.0008) for i in range(4)]
    parts += [box((0, -0.011, 0.178), (0.06, 0.002, 0.014), lit(0xFFFFFF), 0.0005), box((0, -0.011, 0.04), (0.08, 0.002, 0.018), lit(0xC8D4F0), 0.0005)]
    stand = [box((0, 0.012, 0.008), (0.11, 0.12, 0.016), steel(), 0.006), box((0, -0.03, 0.022), (0.075, 0.012, 0.02), steel(), 0.004), box((0, 0.052, 0.07), (0.05, 0.01, 0.13), steel(), 0.004, (20, 0, 0))]
    return lean(parts, 16, (0, -0.02, 0.014)) + stand


def laptop(rng, color):
    metal, dark = of("polished", color), plastic(0x34353A)
    parts = [box((0, 0, 0.009), (0.28, 0.19, 0.016), metal, 0.006), box((0, 0.028, 0.0178), (0.25, 0.095, 0.0016), dark, 0.0006), box((0, -0.058, 0.0178), (0.085, 0.052, 0.0014), of("polished", 0xA8ACB4), 0.0006)]
    parts += [box((-0.112 + 0.0204 * i, 0.062 - 0.0205 * row, 0.0192), (0.016, 0.0155, 0.002), plastic(0x5A5C64), 0.0006) for row in range(4) for i in range(12)]
    lid = [box((0, 0, 0.094), (0.28, 0.01, 0.185), metal, 0.004), box((0, -0.0056, 0.096), (0.262, 0.002, 0.166), dark, 0.0008), box((0, -0.007, 0.098), (0.25, 0.002, 0.15), lit(0x2F5A9A), 0.0008)]
    lid += [box((x, -0.0085, z), (w, 0.0016, h), lit(c), 0.0005) for x, z, w, h, c in ((-0.04, 0.105, 0.13, 0.1, 0xF4F6F8), (-0.04, 0.147, 0.13, 0.016, 0xFF9A5C), (0.075, 0.1, 0.07, 0.06, 0x8AE0C0))]
    lid += [box((-0.052, -0.0098, 0.125 - 0.015 * i), (0.09 - 0.022 * (i % 3), 0.0012, 0.005), lit(0x6A7488), 0.0003) for i in range(5)]
    return parts + kit.place(lid, (0, 0.092, 0.012), (-22, 0, 0))


def cable(rng, color):
    made, dark, metal = plastic(color), plastic(BLACK), steel()
    parts = [hoop((rng.uniform(-0.004, 0.004), rng.uniform(-0.004, 0.004), 0.012 + 0.017 * (i // 3)), 0.082 + 0.0165 * (i % 3), 0.0088, made, (rng.uniform(-2, 2), rng.uniform(-2, 2), 0)) for i in range(9)]
    parts += [box((side * 0.1, 0, 0.03), (0.07, 0.022, 0.066), dark, 0.008) for side in (-1, 1)]
    parts.append(kit.tube([(0.03, -0.095, 0.05), (0.075, -0.13, 0.03), (0.09, -0.155, 0.013)], 0.0088, made))
    parts += [box((0.095, -0.168, 0.014), (0.028, 0.045, 0.022), dark, 0.005, (0, 0, 20)), box((0.103, -0.196, 0.014), (0.017, 0.02, 0.011), metal, 0.002, (0, 0, 20))]
    return parts


def speaker(rng, color):
    metal, dark, cone = steel(), plastic(BLACK), plastic(0x4A4C54)
    parts = [box((0, 0, 0.125), (0.155, 0.13, 0.25), of("polished", color), 0.012), box((0, -0.066, 0.125), (0.135, 0.004, 0.23), dark, 0.002)]
    for z, r in ((0.085, 0.055), (0.19, 0.032)):
        parts += [hoop((0, -0.07, z), r, 0.006, metal), kit.drum((0, -0.066, z), r * 0.95, 0.008, cone, top=r * 0.5, sides=36, turn=(90, 0, 0)), kit.ball((0, -0.07, z), r * 0.4, of("polished", 0x9A9EA8), 3, (1, 0.5, 1))]
    return parts + [knob((0.05, -0.07, 0.232), 0.006, 0.006, lit(0x6AFF9A), 16)]


def wallet(rng, color):
    """A hardware wallet: a screen just big enough to check an address on, and two buttons to say yes."""
    dark = plastic(BLACK)
    parts = [box((0, 0, 0.092), (0.12, 0.026, 0.17), plastic(color), 0.018), box((0, -0.0135, 0.118), (0.094, 0.004, 0.076), dark, 0.004), box((0, -0.0162, 0.118), (0.082, 0.002, 0.062), lit(0x14323A), 0.0008)]
    parts += [box((x, -0.018, z), (w, 0.0016, 0.0085), lit(c), 0.0004) for x, z, w, c in ((0, 0.137, 0.064, 0x8AF0D8), (-0.008, 0.121, 0.048, 0xE8F8F4), (0.004, 0.105, 0.058, 0xE8F8F4))]
    parts += [knob((x, -0.016, 0.046), 0.0165, 0.012, plastic(c), 24) for x, c in ((-0.028, 0xE05A4A), (0.028, 0x4AB870))]
    return lean(parts, 18, (0, -0.01, 0.034)) + [soft(Here, (-0.1, 0.1), (-0.075, 0.075), (0.004, 0.05), 0x3A3048, "fabric", 0.35, 0.1, 0.002, 3, 18), hoop((0, 0.0, 0.205), 0.016, 0.003, steel(), (72, 0, 0))]


def watch(rng, color):
    metal, face, plush = brass() if rng.random() < 0.5 else steel(), plastic(0xF8F6F0), 0xE4D8C4
    strap = []
    for i in range(49):
        t = math.tau * i / 48
        strap.append([(x, -0.004 + (0.062 + d) * math.cos(t), 0.098 + (0.054 + d) * math.sin(t)) for x, d in ((-0.024, 0), (-0.024, 0.005), (0.024, 0.005), (0.024, 0))])
    parts = [box((0, 0, 0.014), (0.2, 0.17, 0.028), of("polished", 0x6A4A34), 0.006), soft(Here, (-0.082, 0.082), (-0.055, 0.063), (0.03, 0.146), plush, "fabric", 0.7, 0.06, 0.002, 7, 24)]
    parts.append(kit.skin(strap, of("hide", color)))
    dial = [knob((0, 0, 0), 0.047, 0.018, metal, 40), knob((0, -0.0095, 0), 0.04, 0.002, face, 40), box((0.0, -0.0115, 0.012), (0.004, 0.0016, 0.026), plastic(BLACK), 0.0004), box((0.012, -0.0115, 0.002), (0.024, 0.0016, 0.0035), plastic(BLACK), 0.0004, (0, 20, 0)), knob((0.052, 0, 0), 0.007, 0.012, metal, 16, (0, 90, 0))]
    dial += [box((0.033 * math.sin(t), -0.0112, 0.033 * math.cos(t)), (0.0035, 0.0012, 0.0075), plastic(BLACK), 0.0003, (0, math.degrees(t), 0)) for t in (math.tau * i / 12 for i in range(12))]
    return parts + lean(dial, 38, (0, -0.052, 0.147))


def torch(rng, color):
    metal, body, dark = steel(), plastic(color), plastic(BLACK)
    along = (0, 90, 0)
    parts = [knob((-0.03, 0, 0), 0.027, 0.19, body, 32, along), kit.drum((0.092, 0, 0), 0.028, 0.055, metal, top=0.047, sides=40, turn=along), knob((0.13, 0, 0), 0.049, 0.024, metal, 40, along), knob((0.1435, 0, 0), 0.041, 0.004, lit(0xFFF4C8), 40, along), knob((-0.13, 0, 0), 0.029, 0.018, dark, 32, along)]
    parts += [hoop((-0.105 + 0.014 * i, 0, 0), 0.0272, 0.0028, dark, along) for i in range(6)]
    parts += [box((0.03, 0, 0.028), (0.034, 0.016, 0.012), plastic(0xE05A4A), 0.004), hoop((-0.148, 0, 0), 0.013, 0.0028, metal, (0, 0, 0))]
    return kit.place(parts, (0, 0, 0.049), (0, 3, 205))


def boxed(rng, color):
    """A new thing still in its box, its lid printed with a picture of a planet and a stripe."""
    side, ink = plastic(kit.blend(color, 0xFFFFFF, 0.82)), rng.choice((0x2F3A5A, 0x6A2A4A, 0x1F5A5A))
    parts = [box((0, 0, 0.05), (0.235, 0.19, 0.1), side, 0.003), box((0, 0, 0.098), (0.243, 0.198, 0.042), plastic(color), 0.003)]
    parts += [knob((-0.045, 0.012, 0.1195), 0.052, 0.0016, plastic(0xF6E9C8), 40, (0, 0, 0)), knob((-0.028, 0.026, 0.1202), 0.034, 0.0018, plastic(ink), 40, (0, 0, 0)), kit.torus((-0.045, 0.012, 0.1212), 0.068, 0.0022, plastic(PALE), (0, 0, 0))]
    parts += [box((0.068, y, 0.12), (w, h, 0.0018), plastic(c), 0.0004) for y, w, h, c in ((0.05, 0.06, 0.018, 0xFFFFFF), (0.022, 0.06, 0.008, ink), (0.006, 0.048, 0.008, ink), (-0.05, 0.05, 0.03, 0xFFD24A))]
    return parts + [box((0, -0.0995, 0.05), (0.15, 0.0014, 0.034), plastic(ink), 0.0004), box((-0.03, -0.1005, 0.05), (0.06, 0.0014, 0.01), plastic(PALE), 0.0003)]


def microphone(rng, color):
    metal, dark = steel(), plastic(BLACK)
    mesh = of("mesh", 0xB8BCC4)
    head = [box((0, 0, 0), (0.07, 0.05, 0.034), plastic(color), 0.008), kit.ball((0, 0, 0.045), 0.045, mesh, 3, (1, 0.8, 1.15)), hoop((0, 0, 0.018), 0.038, 0.004, metal, (0, 0, 0)), kit.drum((0, 0, -0.045), 0.026, 0.06, plastic(color), top=0.034, sides=32), hoop((0, 0, 0.045), 0.046, 0.0035, metal, (0, 90, 0))]
    return [knob((0, 0, 0.011), 0.075, 0.022, dark, 40, (0, 0, 0)), kit.drum((0, 0.012, 0.085), 0.008, 0.14, metal, sides=16), knob((0, 0.012, 0.15), 0.014, 0.03, dark, 20, (0, 90, 0))] + kit.place(head, (0, -0.004, 0.215), (14, 0, 0))


def gamepad(rng, color):
    body, dark = plastic(color), plastic(BLACK)
    parts = [soft(Here, (-0.115, 0.115), (-0.055, 0.05), (0.02, 0.07), color, "plastic", 0.5, 0.05, 0.0, 1, 24)]
    parts += kit.place([kit.ball((0, 0, 0), 0.043, body, 3, (0.9, 1.9, 0.72))], (-0.105, -0.045, 0.042), (0, 0, -24)) + kit.place([kit.ball((0, 0, 0), 0.043, body, 3, (0.9, 1.9, 0.72))], (0.105, -0.045, 0.042), (0, 0, 24))
    flat = (0, 0, 0)
    parts += [box((-0.082, 0.01, 0.074), size, dark, 0.002) for size in ((0.04, 0.013, 0.012), (0.013, 0.04, 0.012))]
    parts += [knob((0.082 + dx, 0.01 + dy, 0.073), 0.0095, 0.012, plastic(c), 20, flat) for dx, dy, c in ((0.018, 0, 0xE8443A), (-0.018, 0, 0x3A78C8), (0, 0.018, 0xF0C03A), (0, -0.018, 0x3F9A5A))]
    for x in (-0.038, 0.038):
        parts += [knob((x, -0.028, 0.076), 0.009, 0.02, dark, 20, flat), knob((x, -0.028, 0.088), 0.0165, 0.008, dark, 28, flat)]
    return kit.place(parts, (0, 0, 0.0), (0, 0, 0)) + [knob((0, 0.012, 0.0735), 0.007, 0.004, lit(0x8AF0D8), 20, flat)]


def clock(rng, color):
    """A bedside clock with glowing figures."""
    parts = [box((0, 0, 0.075), (0.22, 0.1, 0.13), plastic(color), 0.026), box((0, -0.05, 0.078), (0.185, 0.006, 0.09), plastic(0x1A1418), 0.003), knob((0, 0, 0.143), 0.032, 0.012, plastic(PALE), 32, (0, 0, 0))]
    bars = {"1": "cf", "0": "abcdef", "2": "abged", "9": "abcdfg", "4": "fgbc", "3": "abgcd"}
    place = {"a": (0, 0.026, 1), "b": (0.0125, 0.013, 0), "c": (0.0125, -0.013, 0), "d": (0, -0.026, 1), "e": (-0.0125, -0.013, 0), "f": (-0.0125, 0.013, 0), "g": (0, 0, 1)}
    bars["1"] = "bc"
    for x, figure in zip((-0.064, -0.026, 0.026, 0.064), rng.choice(("1024", "0914", "2140"))):
        parts += [box((x + place[b][0], -0.0545, 0.078 + place[b][1]), (0.021, 0.002, 0.0055) if place[b][2] else (0.0055, 0.002, 0.022), lit(0xFF6A4A), 0.0006) for b in bars[figure]]
    return parts + [box((0, -0.0545, z), (0.006, 0.002, 0.006), lit(0xFF6A4A), 0.0006) for z in (0.066, 0.09)]


# ---------- Clothes ----------


def folded(color, finish, z=0.0, thick=0.05, wide=0.125, long=0.15, seed=0.0):
    return soft(Here, (-wide, wide), (-long, long), (z + 0.002, z + thick), color, finish, 0.16, 0.06, 0.004, seed, 26)


def collar(color, finish, z, back=0.085):
    """A shirt's collar, standing round the neck and turned down, open at the front."""
    rows = []
    for r, up in ((0.047, 0.0), (0.045, 0.03), (0.05, 0.036), (0.06, 0.012)):
        row = []
        for i in range(33):
            t = math.radians(-90 + 24 + (360 - 48) * i / 32)
            point = 1 + (0.32 * max(0.0, 1 - min(i, 32 - i) / 5) if up == 0.012 else 0)
            row.append((r * math.cos(t) * 1.05, back + r * math.sin(t) * 0.92 * point, z + up))
        rows.append(row)
    return kit.skin(rows, of(finish, color), closed=False)


def shirts(rng, color, finish="linen", under=(0xC8D4E4,)):
    z, parts = 0.0, []
    for i, other in enumerate(under):
        parts.append(folded(other, "linen", z, 0.042, seed=i * 3 + rng.random()))
        z += 0.04
    parts.append(folded(color, finish, z, 0.05, seed=9 + rng.random()))
    top = z + 0.05
    pale = kit.blend(color, 0xFFFFFF, 0.25)
    parts += [collar(color, finish, top - 0.004), box((0, -0.045, top + 0.0005), (0.03, 0.19, 0.004), of("linen", pale), 0.0015)]
    parts += [knob((0, y, top + 0.0035), 0.0055, 0.003, plastic(0xF8F4EA), 14, (0, 0, 0)) for y in (0.02, -0.025, -0.07, -0.115)]
    return parts + [box((0.062, -0.01, top - 0.002), (0.055, 0.055, 0.005), of(finish, color), 0.002)]


def jumper(rng, color):
    neck = kit.torus((0, 0.085, 0.072), 0.046, 0.013, of("knit", kit.blend(color, 0xFFFFFF, 0.12)))
    return [folded(color, "knit", 0, 0.072, 0.13, 0.15, rng.random() * 9), neck, soft(Here, (-0.128, 0.128), (0.115, 0.155), (0.004, 0.076), kit.blend(color, 0xFFFFFF, 0.12), "knit", 0.3, 0.05, 0.002, 4, 18)]


def cap(rng, color):
    """A flat cap, its low crown pulled forward over a stiff curved peak."""
    made, dark, rows = of("wool", color), of("wool", kit.blend(color, 0x000000, 0.35)), []

    def crown(up, t):
        r, s = max(0.0, math.cos(up)) ** 0.5, math.sin(up)
        front = max(0.0, -math.sin(t))
        return (0.118 * r * math.cos(t) * (1 + 0.06 * s), 0.13 * r * math.sin(t) - 0.024 * s, 0.022 + 0.064 * s * (1 + 0.32 * math.sin(t)) + 0.004 * front * (1 - s))
    for i in range(17):
        rows.append([crown(math.pi / 2 * i / 16, math.tau * j / 56) for j in range(56)])
    parts = [kit.skin([[(0.1 * math.cos(math.tau * j / 56), 0.112 * math.sin(math.tau * j / 56), 0.004) for j in range(56)]] + rows, made)]
    for under in (0.0, 0.007):
        peak = []
        for k in range(7):
            out = k / 6
            peak.append([((0.1 + 0.006 * out) * math.cos(t) * (1 - 0.1 * out), -0.03 + 0.095 * math.sin(t) - 0.085 * out * abs(math.sin(t)) ** 0.8, 0.036 - under - 0.026 * out ** 1.4 - 0.012 * abs(math.cos(t)) ** 2) for t in (math.radians(192 + 156 * j / 28) for j in range(29))])
        parts.append(kit.skin(peak, dark, closed=False))
    parts.append(kit.ball((0, -0.024, 0.088), 0.011, dark, 2, (1, 1, 0.55)))
    for j in range(8):
        t = math.tau * (j + 0.5) / 8
        parts.append(kit.tube([crown(math.pi / 2 * i / 10, t) for i in range(1, 11)], 0.0018, dark))
    return parts


def coil(color, finish, high, turns, start, step, thick, tail=0.0):
    """A strip rolled up on its edge, with its loose end running out to the front."""
    rows, count = [], int(turns * 36)
    for i in range(count + 1):
        t = math.tau * turns * i / count
        r = start + step * t / math.tau
        c, s = math.cos(t), math.sin(t)
        rows.append([((r + d) * c, (r + d) * s, z) for d, z in ((-thick / 2, 0.002), (thick / 2, 0.002), (thick / 2, high), (-thick / 2, high))])
    if tail:
        (x, y), way = (rows[-1][0][0], rows[-1][0][1]), math.tau * turns + math.pi / 2
        for i in range(1, 7):
            d = tail * i / 6
            rows.append([(x + math.cos(way) * d + math.cos(way - math.pi / 2) * o, y + math.sin(way) * d + math.sin(way - math.pi / 2) * o, z) for o, z in ((0, 0.002), (thick, 0.002), (thick, high), (0, high))])
    return kit.skin(rows, of(finish, color), smooth=False, caps=True)


def belt(rng, color):
    metal = brass() if rng.random() < 0.6 else steel()
    parts = [coil(color, "hide", 0.042, 2.75, 0.045, 0.02, 0.0075, 0.07)]
    end = math.tau * 2.75
    r = 0.045 + 0.02 * 2.75
    x, y = r * math.cos(end) + 0.095, r * math.sin(end)
    frame = [(-0.03, 0, -0.029), (0.03, 0, -0.029), (0.03, 0, 0.029), (-0.03, 0, 0.029)]
    parts += kit.place([kit.tube(frame, 0.006, metal, closed=True, smooth=False), kit.tube([(-0.03, 0, 0), (0.034, -0.007, 0)], 0.004, metal, smooth=False)], (x, y, 0.036))
    return parts


def necktie(rng, color):
    parts = [coil(color, "regimental", 0.058, 2.4, 0.024, 0.019, 0.011)]
    blade = [[(-0.02 - 0.012 * t, 0.0 - 0.17 * t, 0.006), (0.0, -0.17 * t, 0.011), (0.02 + 0.012 * t, -0.17 * t, 0.006)] for t in (i / 8 for i in range(9))]
    blade.append([(-0.001, -0.205, 0.006), (0, -0.206, 0.008), (0.001, -0.205, 0.006)])
    return kit.place(parts, (0, 0.06, 0)) + kit.place([kit.skin(blade, of("regimental", color), closed=False)], (0.02, 0.03, 0))


def bow(rng, color):
    """A bow tie on the little box it comes in."""
    made = of("regimental", color)
    parts = [box((0, 0, 0.028), (0.2, 0.13, 0.056), plastic(0xEDE6D8), 0.004), box((0, 0, 0.058), (0.18, 0.11, 0.006), of("fabric", 0x2F3448), 0.002)]
    for side in (-1, 1):
        wing = [[(side * x, y * h, 0.075 + 0.012 * math.sin(math.pi * (y + 1) / 2) + 0.004 * math.cos(y * 9) * (1 - x / 0.085)) for y in (j / 8 - 1 for j in range(17))] for x, h in ((0.006, 0.014), (0.03, 0.026), (0.06, 0.04), (0.085, 0.043))]
        parts.append(kit.skin(wing, made, closed=False))
    return parts + [soft(Here, (-0.014, 0.014), (-0.02, 0.02), (0.064, 0.1), color, "fabric", 0.4, 0.1, 0.0, 2, 16)]


def footwear(color, high, sole, laces):
    """One boot or shoe, lofted up from its sole; its toe looks at the shopper."""
    def outline(z, y, long, wide, square=0.75):
        ring = []
        for i in range(36):
            t = math.tau * i / 36
            c, s = math.cos(t), math.sin(t)
            narrow = 1 - 0.16 * max(0, s) - 0.05 * max(0, -s)
            ring.append((wide * narrow * math.copysign(abs(c) ** square, c), y + long * math.copysign(abs(s) ** 0.9, s), z))
        return ring
    leather, dark = of("hide", color), plastic(sole)
    parts = [kit.skin([outline(0.002, 0, 0.122, 0.047), outline(0.016, 0, 0.124, 0.048), outline(0.022, 0, 0.12, 0.046)], dark, smooth=False, caps=True), kit.skin([outline(0.002, 0.075, 0.046, 0.041), outline(0.024, 0.075, 0.047, 0.042)], dark, smooth=False, caps=True)]
    rise = [(0.02, 0, 0.116, 0.044), (0.045, 0.004, 0.113, 0.045), (0.066, 0.016, 0.1, 0.043), (0.082, 0.038, 0.076, 0.041), (0.1, 0.056, 0.056, 0.038)]
    if high > 0.12:
        rise += [(0.13, 0.064, 0.05, 0.037), (high - 0.02, 0.066, 0.052, 0.041), (high, 0.066, 0.054, 0.043), (high + 0.004, 0.066, 0.05, 0.039), (high - 0.05, 0.066, 0.042, 0.032)]
    else:
        rise += [(0.102, 0.057, 0.052, 0.034), (0.06, 0.05, 0.048, 0.03)]
    parts.append(kit.skin([outline(*r) for r in rise], leather))
    tall = high > 0.12
    # A tongue, then laces crossing over it between brass eyelets.
    steps = [(0.072, -0.034), (0.083, -0.018), (0.095, -0.004)] + ([(0.112, 0.008), (0.132, 0.012), (0.152, 0.011), (0.172, 0.01)] if tall else [])
    tongue = [[(x, y + 0.006 + 0.012 * abs(x) / 0.02, z + 0.004) for x in (-0.02, -0.01, 0, 0.01, 0.02)] for z, y in steps + [(high + 0.018 if tall else 0.122, 0.006 if tall else 0.014)]]
    parts.append(kit.skin(tongue, of("hide", kit.blend(color, 0x000000, 0.3)), closed=False))
    lace, eye = plastic(laces), brass()
    for (z, y), (up, back) in zip(steps, steps[1:] + [(steps[-1][0] + 0.012, steps[-1][1] + 0.003)]):
        for side in (-1, 1):
            parts += [kit.tube([(side * 0.023, y + 0.009, z), (0, y - 0.004, (z + up) / 2 + 0.002), (-side * 0.023, back + 0.009, up)], 0.0042, lace), kit.ball((side * 0.024, y + 0.008, z), 0.0055, eye, 2)]
    if tall:
        parts.append(kit.tube([(0.0445 * math.cos(t), 0.066 + 0.0545 * math.sin(t), high - 0.004) for t in (math.tau * i / 30 for i in range(30))], 0.006, of("hide", kit.blend(color, 0x000000, 0.45)), closed=True))
        parts.append(kit.tube([(0, 0.12, high - 0.03), (0, 0.132, high + 0.006), (0, 0.12, high + 0.02), (0, 0.108, high - 0.004)], 0.005, plastic(laces)))
    # The seam where the toe is sewn to the rest.
    parts.append(kit.tube([(0.0445 * math.cos(t), -0.028 + 0.012 * math.sin(t) , 0.026 + 0.043 * math.sin(t) ** 0.8) for t in (math.pi * i / 16 for i in range(17))], 0.0028, of("hide", kit.blend(color, 0x000000, 0.4))))
    return parts


def boots(rng, color, high=0.2, laces=0xE8D8A8, sole=0x2E2622):
    return kit.place(footwear(color, high, sole, laces), (-0.058, 0.01, 0), (0, 0, 5)) + kit.place(footwear(color, high, sole, laces), (0.058, -0.012, 0), (0, 0, -7))


def shoes(rng, color):
    return boots(rng, color, 0.1, 0x2A2226, 0x2A2226)


def gloves(rng, color):
    parts = []
    for side in (-1, 1):
        one = [soft(Here, (-0.043, 0.043), (-0.09, 0.03), (0.004, 0.034), color, "hide", 0.35, 0.15, 0.002, side, 20), soft(Here, (-0.046, 0.046), (-0.125, -0.07), (0.002, 0.038), kit.blend(color, 0xFFFFFF, 0.25), "knit", 0.3, 0.05, 0.002, side + 3, 16)]
        for i in range(4):
            x = -0.032 + 0.0213 * i
            one += [kit.tube([(x, -0.02, 0.018), (x * 1.12, -0.06, 0.019), (x * 1.2, -0.092 - (0.012 if i in (1, 2) else 0), 0.014)], 0.0118, of("hide", color)), kit.ball((x * 1.2, -0.092 - (0.012 if i in (1, 2) else 0), 0.014), 0.0118, of("hide", color), 2)]
        one += [kit.tube([(-side * 0.038, 0.03, 0.018), (-side * 0.062, 0.0, 0.017), (-side * 0.066, -0.03, 0.014)], 0.012, of("hide", color)), kit.ball((-side * 0.066, -0.03, 0.014), 0.012, of("hide", color), 2)]
        parts += kit.place(one, (side * 0.05, 0.02 * side, 0.022 if side > 0 else 0), (0, 0, side * -9))
    return parts


def scarf(rng, color):
    parts = [folded(color, "tweed", 0, 0.034, 0.1, 0.13, 2), folded(color, "tweed", 0.03, 0.036, 0.098, 0.126, 5)]
    return parts + [kit.tube([(x, -0.122, 0.05), (x + rng.uniform(-0.004, 0.004), -0.15, 0.03), (x + rng.uniform(-0.008, 0.008), -0.165, 0.005)], 0.0032, of("fabric", kit.blend(color, 0xFFFFFF, 0.35))) for x in (-0.088 + 0.0176 * i for i in range(11))]


# ---------- What each shop puts out: the row at the back, which may stand tall, then the row at the front ----------

GADGETS = (
    (((radio, 0xC8503A), (headphones, 0xE8E4DA), (laptop, 0xC4C8D0), (speaker, 0x8A5A3A), (microphone, 0x3F6A8A)), ((camera, 0x3A3236), (watch, 0x6A3E28), (console, 0xE0574B), (cable, 0xF08A2A), (wallet, 0x3A4250))),
    (((phone, 0x2A2C34), (boxed, 0x3FA7B5), (speaker, 0x3A4A5A), (clock, 0xF0C24A), (headphones, 0x2F5A9A)), ((torch, 0xF0B02A), (gamepad, 0xE8E6E0), (wallet, 0xE8783A), (camera, 0x7A4A30), (cable, 0x3A8AD0))),
    (((laptop, 0x5A6A78), (microphone, 0xA83A3A), (radio, 0x5FA08A), (phone, 0xE8C8C0), (boxed, 0xB05AA0)), ((console, 0x6A5AB8), (cable, 0x4AB870), (watch, 0x2F3A4A), (torch, 0xC83A3A), (gamepad, 0x34363E))),
)


def checked(rng, color):
    return shirts(rng, color, "tweed", (0x5A6A78, 0xB8A888))


def striped(rng, color):
    return shirts(rng, color, "striped", (0xF0ECE2,))


def plain(rng, color):
    return shirts(rng, color, "linen", (0xB8C8DC, 0xE8D8D0))


CLOTHES = {
    # Gullmoor sells stout things to work in.
    "100": (((boots, 0x9A5A2A), (checked, 0xA83A34), (jumper, 0x3A5A78), (boots, 0x4E322A), (checked, 0x3F6A4A)), ((cap, 0x7A6A54), (belt, 0x6A3E22), (gloves, 0xC89A54), (scarf, 0xB8503A), (cap, 0x4A5460))),
    "20": (((plain, 0xF4F0E8), (shoes, 0x5A2E1E), (striped, 0x5A7AB0), (jumper, 0x8A3A44), (plain, 0xE8C8C8)), ((necktie, 0x8A2F3A), (bow, 0x2F5A6A), (belt, 0x2E2622), (necktie, 0x2F4A7A), (cap, 0x8A7A64))),
    "30": (((jumper, 0xD8C8A8), (scarf, 0x3F6A78), (jumper, 0x4A6A4A), (striped, 0xB86A5A), (jumper, 0xA84A5A)), ((gloves, 0x6A3A28), (cap, 0x5A4A5A), (scarf, 0xC8923A), (gloves, 0x3A3A44), (bow, 0x8A3A3A))),
    "40": (((shoes, 0x2E2628), (striped, 0x6A9A7A), (plain, 0xD8E0EC), (shoes, 0x9A5A2E), (striped, 0xA86A9A)), ((bow, 0x6A2F4A), (necktie, 0x3F6A4A), (cap, 0x3E4654), (belt, 0x8A5228), (necktie, 0xC8862A))),
}


def fill(piece, room, rows):
    """Puts two rows of things into a glass case, and leaves the case itself as it was raised."""
    f = Frame(piece, room)
    rng = random.Random(room["seed"] * 17 + piece["i"])
    parts, floor = [], CASE_FLOOR / TALL + 0.004
    for row, b, last in zip(rows, (f.b0 + 0.12 + EDGE, f.b1 - 0.1 - EDGE), (END, POST)):
        long = f.a1 - f.a0 - END - last
        count = min(len(row), int(long / ROOM) + 1)
        for i, (make, color) in enumerate(row[:count]):
            a = f.a0 + END + long * i / (count - 1)
            # The end of an east wall's case that is nearer the eye comes last, as on the other walls.
            parts += kit.place(make(rng, color), f.at(a, b, floor), (0, 0, FACING[f.side] + rng.uniform(*TURN) * (-1 if f.side == "w" else 1)), LARGER)

    def sold(s):
        low, high = heights(s)
        if s["kind"] != "face":
            return CASE_FLOOR - 1 < low < CASE_LID - 5
        xs, ys = ([p[k] for p in s["pts"]] for k in (0, 1))
        return low > CASE_FLOOR - 0.5 and high < CASE_LID - 5 and max(max(xs) - min(xs), max(ys) - min(ys)) < 0.6
    left = [s for s in piece["shapes"] if not sold(s)]
    if room["trade"] == "tailor":
        left = [{**s, "color": VELVET} if s["kind"] == "face" and abs(heights(s)[0] - CASE_FLOOR) < 0.3 and heights(s)[1] - heights(s)[0] < 0.1 and s["alpha"] == 1 and max(p[0] for p in s["pts"]) - min(p[0] for p in s["pts"]) > 0.5 else s for s in left]
    return parts, left


# ---------- The tailor's shelves ----------

# From interiorArt.ts, in its art pixels: how high the shelves stand, the lowest board, how thick a board is, and how many.
SHELF_HIGH, LOWEST, BOARD, BOARDS = 82, 4, 3, 4
# Where along a board its goods begin and end, and the middle of its depth, in tiles.
SHELF_END, SHELF_DEEP = 0.17, 0.4
# The small lamps under each board: how far apart, and their watts.
LAMP_STEP, LAMP_WATTS = 0.46, 1.15
WOOLS = ((0xA8443A, "tweed"), (0x5A7A98, "wool"), (0xC89A4A, "tweed"), (0x6A8A62, "wool"), (0x9A6A8A, "fabric"), (0xD8C8A8, "tweed"), (0x4A6A8A, "fabric"), (0xB86A44, "wool"))
PALES = ((0xF4F0E6, "linen"), (0xC8D8E8, "striped"), (0xE8C8C4, "linen"), (0xD8E4D0, "linen"), (0xF0DCA8, "linen"), (0xA8C0D8, "striped"))


def length(color, finish, z, seed, wide=0.13):
    """A length of cloth folded in three, its folds towards the shopper."""
    return [soft(Here, (-wide, wide), (-0.19, 0.19), (z + 0.019 * i, z + 0.019 * i + 0.022), color, finish, 0.15, 0.05, 0.0035, seed + i * 1.7, 18) for i in range(3)]


def bolt(color, finish, seed):
    """Cloth rolled on a wooden core, the end of the roll towards the shopper."""
    turns, steps, radius = 5, 110, 0.074
    path = [((0.018 + (radius - 0.018) * i / steps) * math.cos(math.tau * turns * i / steps + seed), (0.018 + (radius - 0.018) * i / steps) * math.sin(math.tau * turns * i / steps + seed)) for i in range(steps + 1)]
    roll = kit.skin([[(x, y, z + radius) for x, z in path] for y in (-0.2, 0.2)], of(finish, color), closed=False)
    return [roll, kit.drum((0, 0, radius), 0.016, 0.44, of("hide", 0xC8A070), sides=18, turn=(90, 0, 0)), kit.drum((0, 0.01, radius), radius * 0.93, 0.37, of(finish, kit.blend(color, 0x000000, 0.12)), sides=36, turn=(90, 0, 0))]


def carton(color, seed):
    """A lidded box of buttons with a label on its end."""
    return [box((0, 0, 0.085), (0.23, 0.34, 0.17), of("linen", color), 0.006), box((0, 0, 0.175), (0.244, 0.354, 0.05), of("linen", kit.blend(color, 0xFFFFFF, 0.2)), 0.006), box((0, -0.172, 0.085), (0.12, 0.004, 0.06), plastic(0xF8F2E0), 0.001), knob((0, -0.176, 0.085), 0.014, 0.006, brass(), 20)]


def spools(colors):
    """Reels of thread standing two deep."""
    parts = []
    for i, color in enumerate(colors):
        x, y = -0.07 + 0.07 * (i % 3), -0.1 + 0.09 * (i // 3)
        parts += [knob((x, y, z), 0.03, 0.01, of("hide", 0xD8B080), 24, (0, 0, 0)) for z in (0.006, 0.1)] + [kit.drum((x, y, 0.053), 0.025, 0.084, of("knit", color), sides=24)]
    return parts


def shelves(piece, room):
    """Fills the tailor's shelves: rolls at the foot, wools and knits above, shirting and boxes on top, each board lit from over it."""
    f, rng = Frame(piece, room), random.Random(room["seed"] * 31 + piece["i"])
    step, long = (SHELF_HIGH - 8) / BOARDS, f.a1 - f.a0
    parts = []

    def put(made, along, board, turn=0.0):
        parts.extend(kit.place(made, f.at(f.a0 + along, f.b0 + SHELF_DEEP, (LOWEST + board * step + BOARD) / TALL + 0.002), (0, 0, FACING[f.side] + turn)))

    for board in range(BOARDS):
        under = (LOWEST + (board + 1) * step) / TALL - 0.03 if board < BOARDS - 1 else SHELF_HIGH / TALL - 0.03
        for k in range(int((long - 0.3) / LAMP_STEP) + 1):
            light = kit.lamp(f.at(f.a0 + 0.3 + LAMP_STEP * k, f.b0 + 0.61, under), 0xFFE0B0, LAMP_WATTS, 0.04)
            light.visible_camera = light.visible_glossy = False
    # Rolls lie in rows, the upper row in the hollows of the lower.
    count = int((long - 2 * SHELF_END) / 0.152)
    for i in range(count):
        color, finish = WOOLS[(i * 3 + 1) % len(WOOLS)]
        put(bolt(color, finish, i * 1.3), SHELF_END + 0.08 + 0.152 * i, 0)
    for i in range(count - 1):
        if i % 5 != 3:
            color, finish = WOOLS[(i * 5 + 4) % len(WOOLS)]
            put(kit.place(bolt(color, finish, i * 0.9 + 2), (0, 0, 0.13)), SHELF_END + 0.156 + 0.152 * i, 0)
    places = int((long - 2 * SHELF_END) / 0.292)
    for board, cloths in ((1, WOOLS), (2, WOOLS), (3, PALES)):
        for i in range(places):
            along = SHELF_END + 0.15 + 0.292 * i
            if board == 2 and i % 3 == 1:
                put(jumper(rng, cloths[(i * 2 + 3) % len(cloths)][0]) + kit.place(jumper(rng, cloths[(i + 5) % len(cloths)][0]), (0, 0, 0.09)), along, board, rng.uniform(-3, 3))
            elif board == 3 and i in (2, places - 2):
                put(carton((0x3F7A84, 0xB8604A)[i == 2], i), along, board)
            elif board == 3 and i == places // 2 + 1:
                put(spools((0xC8443A, 0xF0C24A, 0x3F6AA8, 0x4A9A6A, 0xF4F0E6, 0x8A4A8A)), along, board)
            else:
                stack = []
                for k in range(rng.choice((3, 4, 4, 5))):
                    color, finish = cloths[(i * 3 + k * 2 + board) % len(cloths)]
                    stack += kit.place(length(color, finish, 0.062 * k, i * 7 + k * 2.3 + board), turn=(0, 0, rng.uniform(-2.5, 2.5)))
                put(stack, along, board)

    def sold(s):
        pts = s["pts"] if s["kind"] == "face" else (s["a"], s["b"]) if s["kind"] == "rod" else (s["at"],)
        along = [p[0 if f.side == "n" else 1] for p in pts]
        low, high = heights(s)
        return max(along) - min(along) < 0.5 and any(LOWEST + k * step + BOARD - 0.3 < low and high < LOWEST + (k + 1) * step + 0.2 for k in range(BOARDS))
    return parts, [s for s in piece["shapes"] if not sold(s)]


def stock(piece, room):
    """The modelled goods of a shop's piece, their corners, and the shapes still to be raised; None when it has none."""
    kind, seed = piece["piece"], str(room["seed"])
    if kind == "displayCase" and room["trade"] == "electronics":
        cases = [f["i"] for f in room["pieces"] if f["piece"] == "displayCase"]
        parts, left = fill(piece, room, GADGETS[cases.index(piece["i"]) % len(GADGETS)])
    elif kind == "displayCase" and seed in CLOTHES:
        parts, left = fill(piece, room, CLOTHES[seed])
    elif kind == "shelf" and room["trade"] == "tailor":
        parts, left = shelves(piece, room)
    else:
        return None
    return parts, corners_of(parts), left
