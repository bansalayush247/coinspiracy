"""The till on every shop's counter: each shop has one of its own, of an age and a look that suit what it sells.

A till is built in tiles about the middle of its foot, facing the shopper at `-y`, on z = 0; none is wider than 0.56.
"""
import math

import kit
from furniture import Frame, corners_of, heights
from goods import BLACK, PALE, box, brass, hoop, knob, lit, of, panel, plastic, steel
from machines import chrome
from prints import Picture, letters
from upholstery import TALL, look

# The height of a counter's top in interiorArt.ts, in its art pixels, and where on it the drawn till stands, in tiles.
COUNTER_TOP = 36
TILL_AT, DRAWN = (0.46, 0.45), ((0.23, 0.7), (0.2, 0.7))
FLAT = (0, 0, 0)


def wood(color):
    return look.material(("wood", False), color)


def burnished(color):
    return of("burnished", color)


def spin(profile, made, sides=40):
    """A thing turned on a lathe, from its radii and heights."""
    return kit.skin([[(r * math.cos(math.tau * j / sides), r * math.sin(math.tau * j / sides), z) for j in range(sides)] for r, z in profile], made)


def dome(radius, high, made, z=0.0):
    return spin([(radius * math.cos(t), z + high * math.sin(t)) for t in (math.pi / 2 * i / 10 for i in range(11))], made)


def bank(rows, columns, pitch, size, tones, round_=False, high=0.014, missing=()):
    """Rows of keys lying flat about the origin; `tones` gives a key's colour from its row and column."""
    parts = []
    for r in range(rows):
        for c in range(columns):
            if (r, c) in missing:
                continue
            at = ((c - (columns - 1) / 2) * pitch[0], (r - (rows - 1) / 2) * pitch[1], high / 2)
            made = plastic(tones(r, c))
            parts.append(knob(at, size[0] / 2, high, made, 20, FLAT) if round_ else box(at, (size[0], size[1], high), made, 0.005))
    return parts


def figures(words, wide, high, ink, ground, finish="screen"):
    """A little window with figures in it, standing up about the origin."""
    pic = Picture(wide, high, finish)
    pic.rect(0, 0, 1, 1, ground)
    pic.text(words, 0.5, 0.5, 0.62, ink, 0.86)
    return pic.parts


def crank(at, made, grip, side=1, reach=0.11):
    """A handle turned at the machine's side."""
    x, y, z = at
    return [knob((x + side * 0.012, y, z), 0.026, 0.03, made, turn=(0, 90, 0)), kit.tube([(x + side * 0.035, y, z), (x + side * 0.035, y - reach * 0.6, z + reach * 0.75)], 0.009, made, smooth=False), knob((x + side * 0.062, y - reach * 0.6, z + reach * 0.75), 0.017, 0.06, grip, turn=(0, 90, 0))]


def slip(x, y, z, wide=0.075, long=0.16, curl=0.05):
    """A paper slip curling up out of a slot."""
    rows = [[(x + s * wide / 2, y - curl * math.sin(t * 2.4), z + long * t * (1 - 0.15 * t)) for s in (-1, 1)] for t in (i / 10 for i in range(11))]
    return kit.skin(rows, plastic(0xFAF8F2), closed=False)


# ---------- Tailors ----------


def brass_register():
    """A fine old register: scrolled brass on a walnut drawer, keys on stems, and a crowned glass window."""
    metal, dark, cap = burnished(0xD8A03A), wood(0x5A2E1E), 0xF8F2E4
    body = [(0.2, 0.1), (-0.18, 0.1), (-0.19, 0.16), (-0.1, 0.24), (-0.03, 0.31), (0.0, 0.42), (0.06, 0.46), (0.2, 0.46)]
    parts = [box((0, 0, 0.05), (0.46, 0.44, 0.1), dark, 0.008), box((0, -0.222, 0.052), (0.4, 0.008, 0.066), wood(0x7A4428), 0.003), kit.ball((0, -0.236, 0.052), 0.016, metal, 3), box((0, 0, 0.105), (0.48, 0.46, 0.012), metal, 0.005)]
    parts += [panel(body, 0, 0.4, metal, 0.01)] + [panel([(y * 1.03, z + 0.006) for y, z in body], side * 0.2, 0.022, metal, 0.006) for side in (-1, 1)]
    for row, (y, z) in enumerate(((-0.17, 0.2), (-0.125, 0.25), (-0.085, 0.3))):
        for i in range(6):
            x = -0.145 + 0.058 * i
            parts += [kit.tube([(x, y + 0.05, z - 0.02), (x, y - 0.012, z)], 0.006, metal, smooth=False), knob((x, y - 0.018, z + 0.006), 0.022, 0.012, plastic(cap if i < 5 else 0x8A2A2A), 24, (55, 0, 0)), hoop((x, y - 0.018, z + 0.006), 0.022, 0.0035, metal, (55, 0, 0))]
    # Scrolls embossed on the breast, and a crest over the window.
    for side in (-1, 1):
        parts.append(kit.tube([(side * (0.05 + 0.055 * (1 - t) * math.cos(t * 9)), -0.03, 0.375 + 0.03 * (1 - t) * math.sin(t * 9)) for t in (i / 16 for i in range(17))], 0.0055, metal))
    parts += [box((0, 0.1, 0.51), (0.36, 0.11, 0.11), metal, 0.012)] + kit.place(figures("2.40", 0.3, 0.075, 0x2A1A14, 0xF8F2E4, "plastic"), (0, 0.043, 0.51))
    crest = [(0.19, 0), (0.19, 0.025), (0.13, 0.045), (0.08, 0.05), (0.055, 0.09), (0, 0.115), (-0.055, 0.09), (-0.08, 0.05), (-0.13, 0.045), (-0.19, 0.025), (-0.19, 0)]
    parts += [kit.place([kit.slab(crest, 0.04, metal, 0.006)], (0, 0.1, 0.565))[0], kit.ball((0, 0.075, 0.61), 0.022, plastic(0x8A2A2A), 3, (1, 0.6, 1))]
    return parts + crank((0.205, 0.05, 0.3), brass(), plastic(0xF8F2E4))


def walnut_drawer():
    """The wooden kind: a drawer with a sloping lid, where the sum is written on a roll of paper under a brass window."""
    walnut, pale, metal = wood(0x6A3A22), wood(0x9A6238), brass()
    lid = [(0.2, 0.13), (-0.21, 0.13), (-0.21, 0.17), (0.08, 0.29), (0.2, 0.29)]
    parts = [box((0, 0, 0.065), (0.44, 0.44, 0.13), walnut, 0.01), box((0, -0.222, 0.066), (0.37, 0.01, 0.086), pale, 0.004), panel(lid, 0, 0.42, walnut, 0.008)]
    parts += [kit.tube([(-0.05, -0.225, 0.07), (-0.05, -0.25, 0.062), (0.05, -0.25, 0.062), (0.05, -0.225, 0.07)], 0.007, metal, smooth=False), knob((0.13, -0.229, 0.08), 0.012, 0.006, metal, 20)]
    parts += [box((x, y, 0.0), (0.03, 0.03, 0.02), metal, 0.004) for x in (-0.205, 0.205) for y in (-0.205, 0.205)]
    slope = math.degrees(math.atan2(0.12, 0.29))
    desk = [box((-0.05, 0, 0.004), (0.25, 0.22, 0.012), metal, 0.006), box((-0.05, 0, 0.011), (0.2, 0.17, 0.006), plastic(0xFBF6E8), 0.002)]
    desk += [box((-0.07 + 0.01 * (i % 2), 0.055 - 0.036 * i, 0.0146), (0.11 - 0.02 * (i % 3), 0.007, 0.0012), plastic(0x2F3A6A), 0.0004) for i in range(4)] + [box((0.022, 0.055 - 0.036 * i, 0.0146), (0.03, 0.007, 0.0012), plastic(0x2F3A6A), 0.0004) for i in range(4)]
    desk += [kit.tube([(0.13, -0.07, 0.014), (0.15, 0.08, 0.014)], 0.007, plastic(0x1C1A22), smooth=False), kit.tube([(0.128, -0.09, 0.012), (0.13, -0.07, 0.014)], 0.004, metal, smooth=False)]
    parts += kit.place(desk, (0, -0.065, 0.231), (slope, 0, 0))
    parts += [kit.drum((-0.05, 0.14, 0.325), 0.05, 0.22, plastic(0xFBF6E8), sides=32, turn=(0, 90, 0))] + [knob((-0.05 + s * 0.12, 0.14, 0.325), 0.06, 0.014, metal, turn=(0, 90, 0)) for s in (-1, 1)]
    bell = [dome(0.042, 0.036, metal), kit.ball((0, 0, 0.04), 0.009, metal, 2)]
    return parts + kit.place(bell, (0.15, 0.14, 0.29)) + crank((-0.215, 0.1, 0.22), metal, wood(0x2E1A14), -1)


def tablet_stand():
    """A slim painted drawer with a tablet on a bent steel arm, and a card reader on its own cradle."""
    painted, metal, white = plastic(0x4A6A66), chrome(), plastic(0xF4F2EE)
    parts = [box((0, 0.02, 0.04), (0.42, 0.4, 0.08), painted, 0.012), box((0, -0.182, 0.04), (0.36, 0.006, 0.05), plastic(0x5E807A), 0.003), box((0, -0.186, 0.058), (0.1, 0.006, 0.01), plastic(BLACK), 0.002)]
    parts += [knob((-0.04, 0.1, 0.085), 0.085, 0.012, metal, 40, FLAT), kit.tube([(-0.04, 0.1, 0.09), (-0.04, 0.12, 0.22), (-0.04, 0.05, 0.3)], 0.014, metal)]
    face = Picture(0.34, 0.235, "display")
    face.rect(0, 0, 1, 1, 0xF4F0EA)
    face.rect(0, 0, 0.3, 1, 0x2F4A5A)
    face.text("48.00", 0.15, 0.82, 0.12, 0xFFFFFF, 0.24)
    for i in range(3):
        face.rect(0.04, 0.58 - 0.12 * i, 0.2 - 0.04 * (i % 2), 0.045, 0x8AA8B8)
    face.rect(0.04, 0.08, 0.22, 0.13, 0x4AB870)
    for i, color in enumerate((0xC8503A, 0x3F6AA8, 0xE0A83A, 0x6A9A7A, 0x8A5A9A, 0xD8788A)):
        u, v = 0.36 + 0.21 * (i % 3), 0.54 - 0.44 * (i // 3)
        face.rect(u, v, 0.18, 0.36, 0xFFFFFF)
        # A shirt, a tie or a jumper to pick from.
        face.poly([(u + 0.04, v + 0.08), (u + 0.14, v + 0.08), (u + 0.14, v + 0.22), (u + 0.17, v + 0.2), (u + 0.15, v + 0.32), (u + 0.11, v + 0.32), (u + 0.09, v + 0.28), (u + 0.07, v + 0.32), (u + 0.03, v + 0.32), (u + 0.01, v + 0.2), (u + 0.04, v + 0.22)], color)
    parts += kit.place([box((0, 0.012, 0), (0.38, 0.018, 0.275), white, 0.008), *kit.place(face.parts, (0, 0.002, 0))], (-0.04, 0.0, 0.32), (-34, 0, 0))
    reader = [box((0, 0, 0), (0.085, 0.155, 0.026), plastic(0x24262E), 0.01), box((0, 0.042, 0.014), (0.066, 0.045, 0.003), of("display", 0x9AE0F0), 0.001)] + kit.place(bank(3, 3, (0.022, 0.02), (0.017, 0.014), lambda r, c: 0x4AB870 if (r, c) == (0, 2) else 0xD8443A if (r, c) == (0, 0) else PALE, high=0.006), (0, -0.03, 0.013))
    parts += [box((0.2, -0.13, 0.1), (0.07, 0.1, 0.05), metal, 0.008)] + kit.place(reader, (0.2, -0.15, 0.15), (28, 0, 0))
    return parts + kit.place([box((0, 0, 0), (0.05, 0.085, 0.003), plastic(0xE0A83A), 0.001)], (0.2, -0.235, 0.112), (28, 0, 0))


def adding_machine():
    """What a salvage man keeps: a dented steel cash box under a lever adding machine, one key gone and tape running out."""
    green, rust, bare = plastic(0x5A6A50), plastic(0x8A4A28), steel()
    parts = [box((0, 0.0, 0.055), (0.46, 0.42, 0.11), plastic(0x4A525A), 0.012), box((0, -0.212, 0.055), (0.41, 0.008, 0.08), plastic(0x5C666E), 0.004), kit.tube([(-0.06, -0.215, 0.07), (-0.06, -0.245, 0.06), (0.06, -0.245, 0.06), (0.06, -0.215, 0.07)], 0.007, bare, smooth=False)]
    # Rust at the corners, a strip of masking tape, and a hasp.
    parts += [box((x, y, z), size, rust, 0.004) for x, y, z, size in ((-0.2, -0.205, 0.02, (0.07, 0.012, 0.045)), (0.215, -0.17, 0.095, (0.034, 0.09, 0.034)), (0.19, -0.212, 0.03, (0.05, 0.012, 0.025)))]
    parts += [kit.place([box((0, 0, 0), (0.12, 0.003, 0.04), plastic(0xE8DCB0), 0.001), kit.place([letters("CASH", 0.022, plastic(0x2A2A30))], (0, -0.003, 0))[0]], (0.11, -0.218, 0.064), (0, 5, 0))[i] for i in (0, 1)]
    body = [(0.17, 0.11), (-0.17, 0.11), (-0.175, 0.15), (0.0, 0.27), (0.06, 0.31), (0.17, 0.31)]
    parts += [panel(body, -0.01, 0.34, green, 0.018)]
    slope = math.degrees(math.atan2(0.12, 0.175))
    tones = lambda r, c: 0xC8443A if c == 5 else 0x2E2E34 if c in (1, 4) else 0xEDE6D0
    parts += kit.place(bank(6, 6, (0.047, 0.032), (0.029, 0.029), tones, True, 0.02, ((4, 2),)), (-0.01, -0.09, 0.217), (slope, 0, 0))
    parts += kit.place(figures("0 1 7.5 0", 0.24, 0.04, 0xF4F0E0, 0x1A1A1E, "plastic"), (-0.01, 0.028, 0.298), (-40, 0, 0))
    parts += [kit.drum((-0.01, 0.13, 0.365), 0.046, 0.12, plastic(0xF4EEDC), sides=28, turn=(0, 90, 0)), kit.tube([(-0.09, 0.13, 0.31), (-0.09, 0.13, 0.365), (0.07, 0.13, 0.365), (0.07, 0.13, 0.31)], 0.006, bare, smooth=False)]
    tape = [[(x, 0.09 - 0.08 * t - 0.03 * math.sin(t * 3), 0.375 + 0.05 * math.sin(t * 3.1) - 0.03 * t) for x in (-0.055, 0.035)] for t in (i / 10 for i in range(11))]
    parts.append(kit.skin(tape, plastic(0xF4EEDC), closed=False))
    lever = [knob((0.172, 0.03, 0.2), 0.034, 0.03, bare, turn=(0, 90, 0)), kit.tube([(0.2, 0.03, 0.2), (0.215, -0.02, 0.33), (0.22, -0.035, 0.4)], 0.01, bare), kit.ball((0.221, -0.038, 0.415), 0.03, plastic(0xB82A24), 3)]
    return parts + lever


# ---------- Barber ----------


def fifties_register():
    """Red enamel and chrome, rounded like the cars of its day, with a bubble window for the price."""
    red, metal, cream = plastic(0xC01A22), chrome(), plastic(0xF4EEDC)
    outline = [(0.2, 0.09)] + [(-0.2 + 0.03 * math.cos(t) - 0.0, 0.13 + 0.04 * math.sin(t)) for t in (math.pi * (1.5 - 0.5 * i / 6) for i in range(7))] + [(-0.2, 0.17), (-0.06, 0.25), (-0.02, 0.36)] + [(0.06 + 0.08 * math.cos(t), 0.36 + 0.08 * math.sin(t)) for t in (math.pi * (1 - 0.5 * i / 6) for i in range(7))] + [(0.2, 0.42)]
    parts = [box((0, 0, 0.045), (0.46, 0.44, 0.09), cream, 0.02), panel(outline, 0, 0.42, red, 0.02)]
    parts += [box((0, -0.223, 0.03 + 0.018 * i), (0.4, 0.008, 0.008), metal, 0.003) for i in range(3)] + [box((0, -0.226, 0.075), (0.09, 0.02, 0.014), metal, 0.005)]
    parts += [kit.tube([(side * 0.212, y, z + 0.004) for y, z in outline[1:-1]], 0.009, metal) for side in (-1, 1)]
    keys = [box((0, 0, -0.004), (0.36, 0.16, 0.014), metal, 0.006)]
    keys += kit.place(bank(4, 6, (0.055, 0.036), (0.04, 0.026), lambda r, c: (0xF4EEDC, 0xF4EEDC, 0x4AA8A0, 0x4AA8A0, 0xF0C24A, 0x24262E)[c], high=0.022), (0, 0, 0.002))
    parts += kit.place(keys, (0, -0.128, 0.218), (30, 0, 0))
    # The window: figures under a clear half-round hood with chrome fins behind.
    parts += kit.place(figures("1.50", 0.27, 0.075, 0x1A1A1E, 0xFFF4D0, "display"), (0, -0.032, 0.36), (-10, 0, 0))
    parts += [box((0, -0.036, 0.36 + s * 0.048), (0.3, 0.014, 0.01), metal, 0.004, (-10, 0, 0)) for s in (-1, 1)] + [box((s * 0.148, -0.036, 0.36), (0.01, 0.014, 0.1), metal, 0.004, (-10, 0, 0)) for s in (-1, 1)]
    for i, (long, up) in enumerate(((0.3, 0.448), (0.22, 0.464), (0.14, 0.48))):
        parts.append(box((0, 0.1, up), (long, 0.16 - 0.03 * i, 0.016), metal, 0.007))
    return parts + [kit.ball((0, 0.1, 0.5), 0.02, red, 3)]


# ---------- Hatters ----------


def deco_register():
    """Black lacquer stepped like a tower and lined with gold."""
    black, gold, ivory = plastic(0x1A181E), brass(), 0xF4E8C8
    parts = [box((0, 0, 0.045), (0.46, 0.44, 0.09), black, 0.006), box((0, -0.002, 0.092), (0.465, 0.445, 0.008), gold, 0.002), box((0, -0.223, 0.045), (0.12, 0.012, 0.02), gold, 0.004)]
    parts += [panel([(0.2, 0.095), (-0.2, 0.095), (-0.2, 0.13), (-0.02, 0.24), (0.2, 0.24)], 0, 0.4, black, 0.005)]
    slope = math.degrees(math.atan2(0.11, 0.18))
    keys = bank(3, 5, (0.066, 0.056), (0.044, 0.044), lambda r, c: ivory if c < 4 else 0xB82A34, True, 0.02)
    keys += [hoop((k.matrix_world.translation.x, k.matrix_world.translation.y, 0.018), 0.0235, 0.0035, gold, FLAT) for k in keys]
    parts += kit.place(keys, (0, -0.112, 0.188), (slope, 0, 0))
    for wide, deep, low, high in ((0.38, 0.17, 0.24, 0.35), (0.27, 0.14, 0.35, 0.43), (0.16, 0.11, 0.43, 0.5), (0.07, 0.08, 0.5, 0.55)):
        parts += [box((0, 0.1, (low + high) / 2), (wide, deep, high - low), black, 0.004), box((0, 0.1, high), (wide + 0.008, deep + 0.008, 0.008), gold, 0.002)]
    parts += kit.place(figures("7.20", 0.24, 0.07, 0x1A181E, ivory, "display"), (0, 0.013, 0.292)) + [box((0, 0.016, 0.292), (0.256, 0.006, 0.086), gold, 0.002)]
    # A fan of gold rays climbing the steps.
    for i in range(-3, 4):
        t = math.radians(i * 13)
        parts.append(kit.tube([(0.0 + math.sin(t) * 0.03, 0.026, 0.36), (math.sin(t) * (0.11 if abs(i) > 1 else 0.07), 0.026, 0.36 + math.cos(t) * 0.066)], 0.0042, gold, smooth=False))
    parts += [box((x, 0.041, 0.465), (0.008, 0.006, 0.055), gold, 0.002) for x in (-0.05, -0.025, 0, 0.025, 0.05)]
    return parts + [box((s * 0.2, 0.0, 0.168), (0.008, 0.36, 0.008), gold, 0.002) for s in (-1, 1)]


def rose_register():
    """Rose enamel, plump as a hatbox, with gold keys in rings and a bow of ribbon on its lid."""
    rose, gold, cream = plastic(0xD87A8A), brass(), plastic(0xFBF2E4)
    foot = [(x, y) for x, y in ((0.225 * math.copysign(abs(math.cos(t)) ** 0.5, math.cos(t)), 0.21 * math.copysign(abs(math.sin(t)) ** 0.5, math.sin(t))) for t in (math.tau * i / 48 for i in range(48)))]
    parts = [kit.loft([[(x * k, y * k, z) for x, y in foot] for k, z in ((0.96, 0.0), (1.0, 0.015), (1.0, 0.075), (0.97, 0.09))], cream, 0.0, True), box((0, -0.212, 0.045), (0.08, 0.016, 0.018), gold, 0.006)]
    rings = []
    for k, z, back in ((0.94, 0.088, 0.0), (0.95, 0.13, 0.0), (0.93, 0.19, 0.02), (0.88, 0.27, 0.05), (0.8, 0.34, 0.075), (0.66, 0.39, 0.09), (0.42, 0.415, 0.1), (0.1, 0.42, 0.1)):
        squeeze = 1 - back * 2.6
        rings.append([(x * k, y * k * squeeze + back, z) for x, y in foot])
    parts += [kit.loft(rings, rose, 0.0, True), kit.tube([(x * 0.965, y * 0.965, 0.096) for x, y in foot], 0.008, gold, closed=True)]
    # Keys in two arcs round the front, and an oval window above them.
    for ring_, (count, away, up) in enumerate(((6, 0.035, 0.165), (5, 0.0, 0.23))):
        for i in range(count):
            t = math.radians((i - (count - 1) / 2) * 15)
            x, y = 0.24 * math.sin(t) * (1 - 0.1 * ring_), -0.185 - away + 0.07 * (1 - math.cos(t)) * 2 + ring_ * 0.018
            parts += [knob((x, y + 0.012, up), 0.0185, 0.03, plastic(0xFBF2E4), 24, (66, 0, 0)), hoop((x, y - 0.002, up + 0.006), 0.0185, 0.0042, gold, (66, 0, 0))]
    window = Picture(0.2, 0.092, "display")
    window.disc(0.5, 0.5, 0.5, 0xFFF4DC, sides=48)
    window.text("12.80", 0.5, 0.5, 0.5, 0x7A2A3A, 0.66)
    frame = kit.tube([(0.103 * math.cos(t), 0, 0.103 * math.sin(t) * 0.92 * 0.5) for t in (math.tau * i / 48 for i in range(48))], 0.009, gold, closed=True)
    parts += kit.place([box((0, 0.012, 0), (0.17, 0.02, 0.06), gold, 0.008), *window.parts, frame], (0, -0.142, 0.315), (-27, 0, 0))
    # A ribbon tied over the lid, both its loops standing up.
    silk = plastic(0xFBF2E4)
    parts += [kit.place([kit.torus((0, 0, 0), 0.034, 0.011, silk, (90, 0, 0))], (side * 0.043, 0.1, 0.445), (0, side * 24, 0), (1.25, 1.6, 0.72))[0] for side in (-1, 1)]
    return parts + [kit.ball((0, 0.1, 0.432), 0.019, silk, 3, (1, 1.2, 0.9)), box((0, 0.1, 0.421), (0.13, 0.05, 0.008), silk, 0.003)]


# ---------- Cafés ----------


def copper_register():
    """Copper with riveted bands, like the boiler of the coffee machine beside it, and a dial for the price."""
    copper, dark, metal = burnished(0xD0703A), wood(0x3A241C), brass()
    parts = [box((0, 0, 0.05), (0.44, 0.42, 0.1), dark, 0.008), box((0, -0.212, 0.05), (0.38, 0.008, 0.066), wood(0x5A3826), 0.003), knob((0, -0.226, 0.05), 0.016, 0.02, metal, 24)]
    # A barrel lying across the box, its ends bound in brass.
    parts += [kit.drum((0, 0.06, 0.25), 0.15, 0.38, copper, sides=56, turn=(0, 90, 0))]
    parts += [hoop((x, 0.06, 0.25), 0.151, 0.011, metal, (0, 90, 0)) for x in (-0.185, -0.07, 0.07, 0.185)]
    parts += [kit.ball((x, 0.06 - 0.16 * math.cos(t), 0.25 + 0.16 * math.sin(t)), 0.008, metal, 2) for x in (-0.185, 0.185) for t in (math.radians(d) for d in range(-20, 120, 28))]
    parts += [panel([(-0.03, 0.1), (-0.19, 0.1), (-0.19, 0.125), (-0.075, 0.19), (-0.03, 0.19)], 0, 0.36, copper, 0.005)]
    slope = math.degrees(math.atan2(0.065, 0.115))
    parts += kit.place(bank(2, 6, (0.053, 0.052), (0.036, 0.036), lambda r, c: 0xF8F2E4 if c < 5 else 0x3A6A5A, True, 0.018), (0, -0.132, 0.16), (slope, 0, 0))
    dial = Picture(0.17, 0.17, "plastic")
    dial.disc(0.5, 0.5, 0.49, 0xFBF4E2)
    for i in range(9):
        t = math.radians(220 - 32.5 * i)
        dial.poly([(0.5 + r * math.cos(t + w), 0.5 + r * math.sin(t + w)) for r, w in ((0.36, -0.05), (0.45, -0.05), (0.45, 0.05), (0.36, 0.05))], 0x3A241C)
    dial.poly([(0.47, 0.5), (0.53, 0.48), (0.73, 0.78)], 0xC02A24)
    parts += kit.place([*dial.parts, hoop((0, 0, 0), 0.084, 0.011, metal), knob((0, -0.008, 0), 0.012, 0.01, metal, 20)], (0, -0.082, 0.31), (-24, 0, 0))
    # A safety valve and a little whistle on top.
    parts += [kit.drum((0.0, 0.06, 0.42), 0.02, 0.06, metal, sides=24), knob((0.0, 0.06, 0.452), 0.034, 0.012, metal, 32, FLAT), kit.ball((0.0, 0.06, 0.468), 0.016, copper, 3)]
    return parts + crank((0.195, 0.06, 0.25), metal, dark, 1, 0.12)


def touch_till():
    """The new kind: a white wedge with a touch screen of cakes and cups, a price pole and a slip printer."""
    white, dark, metal = plastic(0xF0EFEC), plastic(0x24262E), chrome()
    parts = [box((0, 0.01, 0.035), (0.44, 0.42, 0.07), dark, 0.01), box((0, -0.203, 0.035), (0.38, 0.006, 0.046), plastic(0x363944), 0.003), box((-0.06, 0.05, 0.12), (0.16, 0.14, 0.11), white, 0.02)]
    menu = Picture(0.32, 0.23, "display")
    menu.rect(0, 0, 1, 1, 0x2A3A4A)
    for i, color in enumerate((0xE8A04A, 0x8A5A3A, 0xE0708A, 0x5AB89A, 0xF0D060, 0xB08AD0, 0xD86A3A, 0x6AA8E0)):
        u, v = 0.03 + 0.175 * (i % 4), 0.56 - 0.36 * (i // 4)
        menu.rect(u, v, 0.155, 0.3, color)
        if i % 2:
            menu.poly([(u + 0.035, v + 0.18), (u + 0.12, v + 0.18), (u + 0.105, v + 0.06), (u + 0.05, v + 0.06)], 0xFFFFFF)
            menu.poly([(u + 0.12, v + 0.16), (u + 0.14, v + 0.16), (u + 0.13, v + 0.1), (u + 0.112, v + 0.1)], 0xFFFFFF)
        else:
            menu.poly([(u + 0.03, v + 0.07), (u + 0.13, v + 0.07), (u + 0.13, v + 0.2), (u + 0.03, v + 0.13)], 0xFFF4DC)
            menu.disc(u + 0.12, v + 0.22, 0.014, 0xD02A34, sides=12)
    menu.rect(0.75, 0.0, 0.25, 1, 0xF4F4F2)
    for i in range(4):
        menu.rect(0.78, 0.84 - 0.11 * i, 0.12 + 0.03 * (i % 2), 0.04, 0x8A929C)
    menu.rect(0.78, 0.06, 0.19, 0.16, 0x3AB06A)
    menu.rect(0.03, 0.9, 0.5, 0.05, 0x5A7086)
    parts += kit.place([box((0, 0.013, 0), (0.36, 0.022, 0.27), white, 0.01), *menu.parts], (-0.05, -0.07, 0.235), (-38, 0, 0))
    parts += [kit.drum((-0.17, 0.17, 0.27), 0.011, 0.4, metal, sides=20)] + kit.place([box((0, 0.014, 0), (0.2, 0.026, 0.07), dark, 0.01), *figures("4.60", 0.17, 0.05, 0x7AFFD0, 0x0E2A2A, "display")], (-0.12, 0.16, 0.49))
    parts += [box((0.165, 0.09, 0.12), (0.12, 0.17, 0.12), dark, 0.018), box((0.165, 0.06, 0.182), (0.09, 0.012, 0.006), plastic(0x0E0D12), 0.002), slip(0.165, 0.062, 0.18, long=0.14)]
    return parts + [kit.ball((0.205, 0.008, 0.15), 0.007, of("display", 0x5AFF9A), 2)]


def mint_register():
    """A register of the seventies: mint plastic between wooden cheeks, square keys and green figures."""
    mint, cheek, dark = plastic(0x6AC0A0), wood(0x8A5A34), plastic(0x24262A)
    body = [(0.2, 0.0), (-0.21, 0.0), (-0.21, 0.13), (-0.02, 0.2), (0.02, 0.33), (0.2, 0.33)]
    parts = [panel(body, 0, 0.4, mint, 0.01)] + [panel([(y + (0.012 if y > 0 else -0.012), z + (0.012 if z > 0 else 0)) for y, z in body], side * 0.212, 0.028, cheek, 0.006) for side in (-1, 1)]
    parts += [box((0, -0.212, 0.055), (0.36, 0.008, 0.075), plastic(0x8AD4B8), 0.004), box((0, -0.217, 0.08), (0.36, 0.008, 0.01), dark, 0.002), knob((0.14, -0.218, 0.045), 0.012, 0.006, chrome(), 20)]
    slope = math.degrees(math.atan2(0.07, 0.19))
    keys = [box((0, 0, 0.0), (0.37, 0.17, 0.008), dark, 0.004)]
    keys += kit.place(bank(4, 4, (0.05, 0.039), (0.042, 0.031), lambda r, c: 0xF8F2E0 if c < 3 else 0xF0903A, high=0.018), (-0.075, 0, 0.004))
    keys += kit.place(bank(4, 2, (0.05, 0.039), (0.042, 0.031), lambda r, c: (0xE85A4A, 0xF0C24A)[c], high=0.018), (0.09, 0, 0.004))[:6] + [box((0.09, 0.0585, 0.013), (0.092, 0.031, 0.018), plastic(0x2F7A5A), 0.005)]
    parts += kit.place(keys, (0, -0.113, 0.17), (slope, 0, 0))
    parts += kit.place([box((0, 0.004, 0), (0.36, 0.006, 0.09), dark, 0.003), *figures("3.25", 0.32, 0.066, 0x7AFFA0, 0x06180E, "display")], (0, -0.008, 0.268), (-17, 0, 0))
    parts += [box((0.09, 0.1, 0.332), (0.13, 0.1, 0.008), dark, 0.003), slip(0.09, 0.11, 0.33, 0.09, 0.13)]
    return parts + [box((-0.1, 0.1, 0.333), (0.14, 0.12, 0.005), plastic(0x8AD4B8), 0.002)]


# ---------- Surf shops ----------


def beach_tin():
    """A lunch tin of coins with its lid up, painted with a wave, and a yellow rubber card machine that may get wet."""
    tin, yellow, dark = plastic(0x1F8AA8), plastic(0xF0B01A), plastic(0x24262E)
    parts = [box((-0.06, 0.02, 0.012), (0.32, 0.3, 0.02), tin, 0.004)]
    parts += [box((-0.06, 0.02 + s * 0.145, 0.065), (0.32, 0.012, 0.13), tin, 0.004) for s in (-1, 1)] + [box((-0.06 + s * 0.155, 0.02, 0.065), (0.012, 0.3, 0.13), tin, 0.004) for s in (-1, 1)]
    parts += [box((-0.06, 0.02, 0.05), (0.3, 0.28, 0.03), plastic(0x0E3A4A), 0.003)] + [box((-0.06 + 0.075 * i, -0.045, 0.085), (0.006, 0.14, 0.05), tin, 0.002) for i in (-1, 0, 1)] + [box((-0.06, 0.025, 0.085), (0.3, 0.006, 0.05), tin, 0.002)]
    for i, color in enumerate((0xD8A440, 0xC4C8D0, 0xC8703A, 0xD8A440)):
        for k in range(5):
            parts.append(knob((-0.172 + 0.075 * i + 0.012 * math.sin(k * 2.3 + i), -0.045 + 0.028 * math.cos(k * 1.9 + i), 0.074 + 0.007 * k), 0.022, 0.006, of("polished", color), 20, (8 * math.sin(k), 7 * math.cos(k), 0)))
    parts += [box((-0.13 + 0.012 * i, 0.09, 0.083 + 0.006 * i), (0.1, 0.09, 0.004), plastic((0x6AA87A, 0xE0A0A8, 0x7AA0C8)[i]), 0.001, (0, 0, 4 * i - 4)) for i in range(3)]
    wave = Picture(0.32, 0.3, "plastic")
    wave.rect(0, 0, 1, 1, 0xF8E8C0)
    wave.disc(0.72, 0.7, 0.13, 0xF0703A)
    for v, color in ((0.52, 0x5AC8D0), (0.36, 0x1F8AA8), (0.18, 0x14506A)):
        wave.poly([(0, 0)] + [(i / 30, v + 0.06 * math.sin(i / 30 * 14 + v * 20)) for i in range(31)] + [(1, 0)], color)
    parts += kit.place([box((0, 0.008, 0), (0.33, 0.014, 0.31), tin, 0.006), *wave.parts], (-0.06, 0.2, 0.275), (-16, 0, 0))
    parts += [box((-0.06, -0.13, 0.1), (0.05, 0.012, 0.03), chrome(), 0.004)]
    machine = [box((0, 0, 0), (0.12, 0.24, 0.045), yellow, 0.02), box((0, 0, -0.004), (0.13, 0.25, 0.02), dark, 0.01), box((0, 0.065, 0.024), (0.086, 0.066, 0.004), of("display", 0xBFF4E0), 0.001), kit.place([letters("22.00", 0.024, of("display", 0x12403A), 0, 0.07)], (0, 0.057, 0.0275), (-90, 0, 0))[0]]
    machine += kit.place(bank(4, 3, (0.031, 0.026), (0.023, 0.018), lambda r, c: (0xD8443A, 0xF0C24A, 0x4AB870)[c] if r == 0 else PALE, high=0.01), (0, -0.045, 0.022))
    return parts + [box((0.19, 0.02, 0.04), (0.1, 0.12, 0.08), dark, 0.015)] + kit.place(machine, (0.19, -0.03, 0.115), (30, 0, 0))


def sunset_register():
    """An eighties register in sunset colours, red figures lit and stickers all over it."""
    coral, plum, dark = plastic(0xF07A4A), plastic(0x5A3A7A), plastic(0x201A26)
    parts = [box((0, 0, 0.045), (0.46, 0.43, 0.09), plum, 0.012), box((0, -0.217, 0.045), (0.4, 0.008, 0.062), plastic(0x6E4C90), 0.004), box((0, -0.223, 0.062), (0.4, 0.01, 0.01), plastic(0x40D0C0), 0.003)]
    body = [(0.19, 0.09), (-0.2, 0.09), (-0.2, 0.12), (0.03, 0.2), (0.07, 0.24), (0.19, 0.24)]
    parts += [panel(body, 0, 0.43, coral, 0.014)]
    slope = math.degrees(math.atan2(0.08, 0.23))
    keys = kit.place(bank(4, 3, (0.044, 0.04), (0.036, 0.031), lambda r, c: 0xF8F2E8, high=0.014), (-0.12, 0, 0)) + kit.place(bank(4, 3, (0.044, 0.04), (0.036, 0.031), lambda r, c: (0x40D0C0, 0xF0D04A, 0xF05A8A)[c], high=0.014), (0.03, 0, 0)) + [box((0.155, s * 0.042, 0.008), (0.06, 0.07, 0.016), plastic(c), 0.006) for s, c in ((-1, 0x3AA85A), (1, 0xF8F2E8))]
    parts += kit.place(keys, (0, -0.09, 0.162), (slope, 0, 0))
    # A slim head on two posts, tilted like a surfboard on a roof.
    parts += [kit.drum((x, 0.12, 0.29), 0.012, 0.12, dark, sides=20) for x in (-0.08, 0.08)]
    head = [box((0, 0.02, 0), (0.42, 0.045, 0.115), coral, 0.02), box((0, -0.0025, 0), (0.37, 0.004, 0.08), dark, 0.002), *kit.place(figures("65.90", 0.35, 0.068, 0xFF4A3A, 0x1A0A0E, "display"), (0, -0.005, 0))]
    parts += kit.place(head, (0, 0.1, 0.39), (-14, 0, 0))
    sun = Picture(0.075, 0.075, "plastic")
    sun.disc(0.5, 0.5, 0.5, 0xF8F2E8)
    sun.disc(0.5, 0.56, 0.3, 0xF0C24A)
    sun.poly([(0.08, 0.36), (0.3, 0.46), (0.5, 0.36), (0.7, 0.46), (0.92, 0.36), (0.75, 0.13), (0.25, 0.13)], 0x1F8AA8)
    parts += kit.place(sun.parts, (-0.216, -0.09, 0.115), (0, 0, -90)) + kit.place([box((0, 0, 0), (0.09, 0.002, 0.035), plastic(0xF8F2E8), 0.0008), kit.place([letters("SURF", 0.017, plastic(0x5A3A7A), 0.2)], (0, -0.002, 0))[0]], (0.13, -0.2225, 0.03), (0, -8, 0))
    return parts + [box((0.0, 0.13, 0.243), (0.13, 0.08, 0.008), dark, 0.003), slip(0.0, 0.14, 0.24, 0.085, 0.1, 0.03)]


# ---------- Electronics ----------


def bell():
    """The brass bell that calls the shopkeeper: a dome over a dark foot, with a button on top."""
    metal = brass()
    profile = [(0.079, 0.026), (0.082, 0.03), (0.08, 0.037)] + [(0.076 * math.cos(t), 0.037 + 0.056 * math.sin(t)) for t in (math.pi / 2 * i / 12 for i in range(1, 12))] + [(0.004, 0.0932)]
    dome = kit.skin([[(r * math.cos(math.tau * j / 56), r * math.sin(math.tau * j / 56), up) for j in range(56)] for r, up in profile], metal)
    return [knob((0, 0, 0.011), 0.09, 0.022, of("polished", 0x3A2A24), 48, (0, 0, 0)), dome, kit.drum((0, 0, 0.1), 0.007, 0.022, metal, sides=16), kit.ball((0, 0, 0.115), 0.016, metal, 3, (1, 1, 0.62))]


def grey_till():
    """The electronics shop's own: a cash drawer, sloping keys, a lit screen for the total and a slip of paper."""
    dark, body, metal = plastic(BLACK), plastic(0x4A4E5A), steel()
    parts = [box((0, 0, 0.045), (0.42, 0.44, 0.09), body, 0.01), box((0, -0.222, 0.045), (0.38, 0.008, 0.066), plastic(0x5C616E), 0.003), box((0, -0.23, 0.058), (0.12, 0.012, 0.012), metal, 0.003), knob((0.15, -0.228, 0.045), 0.012, 0.008, brass(), 20)]
    keys = [box((0, 0, 0.0), (0.38, 0.2, 0.05), body, 0.01)]
    for row in range(4):
        for i in range(6):
            tone = 0x4AB870 if (row, i) == (0, 5) else 0xE05A4A if (row, i) == (3, 5) else 0xF0C24A if i == 4 else PALE
            keys.append(box((-0.145 + 0.058 * i, -0.066 + 0.044 * row, 0.03), (0.044, 0.031, 0.016), plastic(tone), 0.004))
    parts += kit.place(keys, (0, -0.095, 0.118), (12, 0, 0))
    face = [box((0, 0, 0.0), (0.36, 0.035, 0.16), dark, 0.01), box((0, -0.0185, 0.004), (0.32, 0.003, 0.125), lit(0x1F5A78), 0.001)]
    face += [box((x, -0.0205, z), (w, 0.002, h), lit(c), 0.0006) for x, z, w, h, c in ((-0.06, 0.044, 0.17, 0.012, 0xE8F4F8), (-0.085, 0.02, 0.12, 0.012, 0xA8D8E8), (-0.07, -0.004, 0.15, 0.012, 0xA8D8E8), (0.085, -0.035, 0.11, 0.028, 0xFFD890), (0.11, 0.044, 0.06, 0.012, 0xE8F4F8))]
    parts += [box((0, 0.1, 0.13), (0.09, 0.05, 0.12), dark, 0.008)] + kit.place(face, (0, 0.075, 0.245), (-20, 0, 0))
    slip = [[(x, 0.16 - 0.03 * math.sin(t * 2.2), 0.09 + 0.16 * t) for x in (0.1, 0.17)] for t in (i / 8 for i in range(9))]
    return parts + [box((0.135, 0.165, 0.1), (0.1, 0.07, 0.05), body, 0.008), kit.skin(slip, plastic(0xFAF8F2), closed=False)]


# ---------- On the counters ----------

TILLS = {
    "20": brass_register, "27": grey_till, "28": beach_tin, "30": walnut_drawer, "31": fifties_register, "32": deco_register, "39": copper_register,
    "40": tablet_stand, "42": rose_register, "43": sunset_register, "44": touch_till, "100": adding_machine, "104": mint_register,
}


def along_out(frame, point):
    """A drawn point as how far along the counter and how far out from its back it lies, in tiles."""
    x, y = point[:2]
    a, b = {"n": (x, y), "w": (y, x), "e": (y, -x)}[frame.side]
    return a - frame.a0, b - frame.b0


def points(shape):
    return shape["pts"] if shape["kind"] == "face" else (shape["a"], shape["b"]) if shape["kind"] == "rod" else (shape["at"],)


def stock(piece, room):
    """A counter with its shop's own till on it: the parts, their corners, and the shapes still to be raised; None for the rest."""
    seed = str(room["seed"])
    if piece["piece"] != "counter" or seed not in TILLS:
        return None
    f, top = Frame(piece, room), COUNTER_TOP / TALL
    parts = kit.place(TILLS[seed](), f.at(f.a0 + TILL_AT[0], f.b0 + TILL_AT[1], top))
    if room["trade"] == "electronics":
        parts += kit.place(bell(), f.at(f.a1 - 0.3, (f.b0 + f.b1) / 2 + 0.05, top), scale=1.25)

    def of_till(shape):
        (a0, a1), (b0, b1) = DRAWN
        spots = [along_out(f, p) for p in points(shape)]
        return heights(shape)[0] > COUNTER_TOP - 0.2 and (room["trade"] == "electronics" and max(a for a, _ in spots) - min(a for a, _ in spots) < 1 or all(a0 < a < a1 and b0 < b < b1 for a, b in spots))
    return parts, corners_of(parts), [s for s in piece["shapes"] if not of_till(s)]
