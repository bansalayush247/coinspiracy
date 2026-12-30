"""The arcade's machines, modelled: no two share a body or a game, and all the games are made up.

A machine is built in tiles about the middle of its square: `x` runs to the player's right, it faces `-y`, its back is at
y = 0.42, and it stands on z = 0. Its screen shows a different moment of its game for each level the room can light it to.
"""
import math

import kit
from furniture import Frame, corners_of
from goods import BLACK, PALE, box, hoop, knob, of, panel, plastic, steel
from prints import Picture
from upholstery import look

BACK = 0.42
CHROME = 0xC4C8D4
# The finish of a lit picture for each level of glow: as it always is, twice in play, and at a win.
GLOWS = ("display", "play", "play", "blaze")
FACING = {"n": 0, "w": 90, "e": -90}


def chrome():
    """Bright metal that still reads as bright in a dark room, where a mirror would show only the dark."""
    return look.material(("steel", False), CHROME)


def rounded(points, times=2, hard=()):
    """A closed outline with its corners cut round, but for the hard ones."""
    marked = [(p, i in hard) for i, p in enumerate(points)]
    for _ in range(times):
        cut = []
        for i, (p, sharp) in enumerate(marked):
            if sharp:
                cut.append((p, True))
                continue
            for q in (marked[i - 1][0], marked[(i + 1) % len(marked)][0]):
                cut.append((tuple(a + (b - a) * 0.22 for a, b in zip(p, q)), False))
        marked = cut
    return [p for p, _ in marked]


def across(outline, wide, made, bevel=0.0):
    """A strip bent along an outline in y and z, as wide as the machine."""
    return kit.skin([[(-wide, y, z), (wide, y, z)] for y, z in outline], made, closed=False, smooth=bevel > 0)


def on_side(pic, x, y, z, side):
    """Hangs a picture on a machine's side."""
    return kit.place(pic.parts, (x * side + side * 0.001, y, z), (0, 0, 90 * side))


def coin_door(y, z, lamp):
    """A steel coin door with two lit slots and a tray."""
    dark = plastic(0x24222C)
    parts = [box((0, y, z), (0.27, 0.02, 0.36), steel(), 0.006), box((0, y - 0.008, z), (0.245, 0.016, 0.335), dark, 0.004)]
    for x in (-0.06, 0.06):
        parts += [box((x, y - 0.018, z + 0.07), (0.06, 0.012, 0.1), steel(), 0.004), box((x, y - 0.026, z + 0.075), (0.042, 0.006, 0.075), of(lamp, 0xFF6A2A), 0.003), box((x, y - 0.031, z + 0.075), (0.006, 0.004, 0.05), plastic(0x1A1014), 0.001)]
    return parts + [box((0, y - 0.018, z - 0.085), (0.15, 0.012, 0.075), plastic(0x0E0D12), 0.004), box((0, y - 0.028, z - 0.118), (0.16, 0.024, 0.008), steel(), 0.003), knob((0.1, y - 0.018, z - 0.02), 0.01, 0.01, steel(), 20)]


def stick(at, color):
    x, y, z = at
    return [knob((x, y, z + 0.004), 0.045, 0.008, plastic(0x1C1A22), 32, (0, 0, 0)), kit.tube([(x, y, z), (x - 0.01, y + 0.008, z + 0.13)], 0.009, steel(), smooth=False), kit.ball((x - 0.01, y + 0.008, z + 0.145), 0.036, plastic(color), 3)]


def button(at, color, glow, radius=0.026):
    x, y, z = at
    return [knob((x, y, z + 0.004), radius * 1.25, 0.01, plastic(0x18161E), 24, (0, 0, 0)), knob((x, y, z + 0.013), radius, 0.016, of(glow, color), 24, (0, 0, 0))]


# ---------- Gullmoor Dash: a hooded driving machine, with a wheel, a gear stick and pedals ----------


def coast_road(level, finish):
    """A road along the cliffs at sundown, a red car on it and a yellow one to catch."""
    pic = Picture(0.56, 0.6, finish)
    for v, h, color in ((0.0, 1.0, 0x2A1A5A), (0.5, 0.36, 0x5A2A7A), (0.5, 0.26, 0xB03A7A), (0.5, 0.17, 0xF0683A), (0.5, 0.09, 0xFFB03A)):
        pic.rect(0, v, 1, h, color)
    pic.disc(0.36, 0.53, 0.15, 0xFFE27A, share=0.5)
    for v in (0.545, 0.585, 0.63):
        pic.rect(0.2, v, 0.32, 0.012, 0xF0683A)
    pic.rect(0, 0, 0.62, 0.5, 0x1F6A9A)
    for i, v in enumerate((0.47, 0.44, 0.4, 0.35)):
        pic.rect(0.3 - 0.05 * i, v, 0.14 + 0.05 * i, 0.012, 0xFFC87A)
    pic.poly([(0.56, 0.5), (0.7, 0.62), (0.78, 0.6), (0.9, 0.72), (1, 0.7), (1, 0.4), (0.56, 0.42)], 0x3A2450)
    pic.poly([(0.52, 0.5), (0.72, 0.53), (1, 0.6), (1, 0), (0.6, 0)], 0x2F7A4A)
    pic.rect(0.835, 0.7, 0.045, 0.15, 0xF4F0E4)
    pic.rect(0.835, 0.75, 0.045, 0.035, 0xE0473B)
    pic.rect(0.828, 0.85, 0.06, 0.03, 0xFFE27A)
    far, near, tip, shift = 0.5, 0.0, 0.55, level * 0.37

    def edge(v, side, extra=0.0):
        t = 1 - v / far
        return tip - 0.04 * math.sin(t * 3) + side * (0.02 + 0.46 * t ** 1.25 + extra * t)

    for i in range(9):
        a, b = (((i + k + shift % 1) / 9.0) ** 1.9 * far for k in (0, 0.5))
        low, high = far - min(b, far), far - a
        for side in (-1, 1):
            pic.poly([(edge(low, side), low), (edge(low, side, 0.08), low), (edge(high, side, 0.08), high), (edge(high, side), high)], 0xF4F0E4)
    steps = [far * i / 10 for i in range(11)]
    pic.poly([(edge(v, -1), v) for v in steps] + [(edge(v, 1), v) for v in reversed(steps)], 0x3A3A4A)
    for i in range(6):
        a, b = (((i + k + shift % 1) / 6.0) ** 2.0 * far for k in (0, 0.45))
        low, high = max(near, far - b), far - a
        pic.poly([(edge(v, s * 0.045), v) for v, s in ((low, -1), (low, 1), (high, 1), (high, -1))], 0xFFF0B0)
    rival, mine = ((0.6, 0.35), (0.5, 0.33), (0.62, 0.29), (0.7, 0.2))[level], (0.4, 0.5, 0.36, 0.42)[level]
    for u, v, size, color, dark in ((*rival, 0.055, 0xFFD83A, 0x8A5A1A), (mine, 0.06, 0.14, 0xE8303A, 0x7A1428)):
        pic.rect(u - size, v - size * 0.08, size * 0.42, size * 0.4, 0x14121C)
        pic.rect(u + size * 0.58, v - size * 0.08, size * 0.42, size * 0.4, 0x14121C)
        pic.poly([(u - size, v + size * 0.2), (u + size, v + size * 0.2), (u + size * 0.96, v + size * 0.85), (u - size * 0.96, v + size * 0.85)], color)
        pic.poly([(u - size * 0.7, v + size * 0.85), (u + size * 0.7, v + size * 0.85), (u + size * 0.5, v + size * 1.4), (u - size * 0.5, v + size * 1.4)], dark)
        pic.poly([(u - size * 0.52, v + size * 0.92), (u + size * 0.52, v + size * 0.92), (u + size * 0.4, v + size * 1.28), (u - size * 0.4, v + size * 1.28)], 0x9AD8F0)
        pic.rect(u - size * 0.9, v + size * 0.5, size * 0.36, size * 0.2, 0xFFE8A0)
        pic.rect(u + size * 0.54, v + size * 0.5, size * 0.36, size * 0.2, 0xFFE8A0)
    pic.text(("LAP 1", "LAP 2", "LAP 3", "WINNER")[level], 0.23, 0.79, 0.075, 0xFFE27A, 0.4)
    pic.text(("118", "204", "236", "250")[level], 0.66, 0.79, 0.075, 0x7AF8E8, 0.24)
    return pic


def driving(level):
    glow = GLOWS[level]
    body, trim, cream = plastic(0x1A3FA0), plastic(0xF0F0F4), plastic(0xD81824)
    # From the back of the foot round the front to the top of the hood.
    outline = rounded([(BACK, 0), (-0.02, 0), (-0.05, 0.42), (-0.31, 0.86), (-0.35, 1.06), (-0.1, 1.2), (0.06, 1.9), (-0.15, 1.97), (-0.22, 2.12), (-0.17, 2.44), (0.04, 2.5), (BACK, 2.44)], 3, (0, 1, 11))
    half = 0.36
    parts = [panel(outline, side * (half - 0.018), 0.036, body, 0.006) for side in (-1, 1)]
    parts += [kit.tube([(side * half, y, z) for y, z in outline], 0.012, chrome(), closed=True, smooth=False) for side in (-1, 1)]
    parts.append(kit.loft([[(x, y, z) for y, z in ((BACK - 0.01, 0.02), (0.0, 0.02), (-0.03, 0.42), (-0.28, 0.86), (-0.32, 1.05), (BACK - 0.01, 1.05))] for x in (-half + 0.03, half - 0.03)], body, 0.004))
    parts.append(across([(BACK, 2.43), (0.04, 2.49), (-0.1, 2.475), (-0.16, 2.43)], half - 0.02, body, 1))
    parts += [box((0, 0.24, 1.7), (half * 2 - 0.05, 0.3, 1.4), plastic(0x14121C), 0.004)]
    # The sloping dashboard.
    parts += kit.place([
        box((0, 0, 0), (half * 2 - 0.06, 0.27, 0.03), plastic(0x24262E), 0.006),
        *[box((x, 0.03, 0.018), (0.13, 0.13, 0.008), steel(), 0.003) for x in (-0.25, 0.25)],
        *button((-0.25, 0.06, 0.022), 0xFFD83A, glow, 0.024), *button((-0.25, 0.0, 0.022), 0x5AF0E0, glow, 0.024),
    ], (0, -0.2, 1.115), (-24, 0, 0))
    wheel = [hoop((0, 0, 0), 0.155, 0.021, plastic(0x1A1A20), (0, 0, 0)), knob((0, 0, 0.004), 0.045, 0.03, cream, 32, (0, 0, 0)), knob((0, 0, 0.02), 0.02, 0.008, steel(), 24, (0, 0, 0))]
    wheel += [box((math.cos(t) * 0.09, math.sin(t) * 0.09, 0), (0.13, 0.026, 0.01), steel(), 0.003, (0, 0, math.degrees(t))) for t in (math.radians(d + (0, 26, -20, 0)[level]) for d in (200, 340, 90))]
    parts += kit.place(wheel, (0, -0.4, 1.19), (62, 0, 0)) + [kit.tube([(0, -0.2, 1.1), (0, -0.39, 1.185)], 0.032, plastic(0x1A1A20), smooth=False)]
    parts += [kit.tube([(0.25, -0.22, 1.12), (0.255, -0.27, 1.27)], 0.011, steel(), smooth=False), kit.ball((0.256, -0.274, 1.285), 0.036, cream, 3)]
    # The screen leans back in a dark surround, under the hood.
    parts += kit.place([box((0, 0.02, 0), (0.66, 0.03, 0.72), plastic(0x101016), 0.006), *coast_road(level, glow).parts], (0, -0.012, 1.535), (-12, 0, 0))
    parts += [box((x, -0.05, 1.925), (0.2, 0.1, 0.006), plastic(0x0E0D12), 0.002, (-16, 0, 0)) for x in (-0.18, 0.18)]
    sign = Picture(half * 2 - 0.07, 0.3, glow)
    for v, h, color in ((0, 1, 0x2A1A5A), (0, 0.62, 0xB03A7A), (0, 0.36, 0xF0683A), (0, 0.16, 0xFFB03A)):
        sign.rect(0, v, 1, h, color)
    sign.text("GULLMOOR", 0.5, 0.7, 0.26, 0xFFF4D8, 0.86, 0.22)
    sign.text("DASH", 0.5, 0.29, 0.42, 0xFFF4D8, 0.8, 0.22)
    parts += kit.place([box((0, 0.012, 0), (half * 2 - 0.04, 0.02, 0.33), steel(), 0.004), *sign.parts], (0, -0.198, 2.225), (-6, 0, 0))
    # Racing stripes and a number down each side.
    for side in (-1, 1):
        art = Picture(1, 1, "plastic", False)
        for lift, wide, color in ((0.0, 0.12, 0xE8303A), (0.16, 0.05, 0xF4F0E8), (0.24, 0.025, 0xFFB03A)):
            line = [(0.3, 0.1), (0.36, 0.55), (0.22, 0.95), (0.36, 1.3), (0.3, 1.75), (0.36, 2.3)]
            art.poly([(0.5 + side * (y - lift), z) for y, z in line] + [(0.5 + side * (y - lift - wide), z) for y, z in reversed(line)], color)
        art.disc(0.5 + side * 0.12, 0.86, 0.15, 0xF4F0E8)
        art.disc(0.5 + side * 0.12, 0.86, 0.13, 0x1A1A24)
        art.text("7", 0.5 + side * 0.12, 0.86, 0.17, 0xF4F0E8)
        parts += on_side(art, half, 0, 0.5, side)
    parts += coin_door(-0.052, 0.36, glow)
    # Pedals on a steel plate at the foot.
    parts += [box((0, -0.16, 0.02), (0.56, 0.3, 0.04), chrome(), 0.006)]
    parts += [box((x, -0.17, 0.09), (wide, 0.02, 0.15), plastic(0x1C1C22), 0.006, (-34, 0, 0)) for x, wide in ((-0.12, 0.14), (0.12, 0.09))]
    return parts + [box((0, 0.2, 0.012), (half * 2, 0.44, 0.024), trim, 0.004)]


# ---------- Crab Clash: a broad machine for two, with a stick each and an arched sign ----------


def crab(pic, u, v, size, color, dark, left, up):
    """A crab, its claws `left` and `up` of where they hang."""
    grow = pic.wide / pic.high
    for side in (-1, 1):
        for i in range(3):
            foot = u + side * size * (1.05 + 0.22 * i)
            pic.poly([(u + side * size * 0.5, v + size * grow * 0.1), (u + side * size * (0.95 + 0.2 * i), v + size * grow * (0.35 - 0.2 * i)), (foot, v - size * grow * (0.55 + 0.05 * i)), (u + side * size * (0.85 + 0.2 * i), v + size * grow * (0.2 - 0.2 * i))], dark)
        cu, cv = u + side * size * 1.25 + left * size, v + size * grow * (0.85 + up * (1 if side * left >= 0 else 0.3))
        pic.poly([(u + side * size * 0.7, v + size * grow * 0.05), (u + side * size * 0.8, v + size * grow * 0.4), (cu + size * 0.1, cv), (cu - size * 0.12, cv - size * grow * 0.12)], dark)
        # An open claw: a disc with a bite out of it.
        pic.disc(cu, cv + size * grow * 0.25, size * 0.48, color, share=0.8, start=0.35)
    pic.disc(u, v, size, color, 0.68)
    pic.disc(u, v + size * grow * 0.2, size * 0.62, kit.blend(color, 0xFFFFFF, 0.35), 0.4)
    for side in (-1, 1):
        pic.rect(u + side * size * 0.32 - size * 0.05, v + size * grow * 0.5, size * 0.1, size * grow * 0.4, dark)
        pic.disc(u + side * size * 0.32, v + size * grow * 0.95, size * 0.2, 0xFFFFFF)
        pic.disc(u + side * size * 0.32 + left * size * 0.12, v + size * grow * 0.95, size * 0.1, 0x14121C)


def beach_fight(level, finish):
    """Two crabs squaring up on a beach, their strength in bars above them."""
    pic = Picture(0.68, 0.58, finish)
    for v, h, color in ((0, 1, 0x3FB8E0), (0, 0.72, 0x7AD8E8), (0, 0.56, 0xC8F0E8)):
        pic.rect(0, v, 1, h, color)
    pic.disc(0.5, 0.62, 0.11, 0xFFF0A0)
    pic.rect(0, 0.3, 1, 0.18, 0x1F7AB0)
    for u, v, w in ((0.06, 0.43, 0.16), (0.4, 0.4, 0.2), (0.74, 0.44, 0.18), (0.2, 0.35, 0.2), (0.62, 0.34, 0.16)):
        pic.rect(u, v, w, 0.014, 0xE8FBFF)
    pic.rect(0, 0, 1, 0.31, 0xF0C878)
    pic.rect(0, 0.28, 1, 0.03, 0xFFF4D8)
    for u, v in ((0.1, 0.08), (0.32, 0.04), (0.55, 0.1), (0.7, 0.05), (0.9, 0.12), (0.48, 0.2)):
        pic.disc(u, v, 0.02, 0xD8A450, 0.4)
    # Palms at both ends, leaning in.
    for u, side in ((0.03, 1), (0.97, -1)):
        pic.poly([(u - 0.015, 0.2), (u + 0.02, 0.2), (u + side * 0.06 + 0.012, 0.66), (u + side * 0.06 - 0.012, 0.66)], 0x8A5A34)
        for reach, drop in ((0.16, -0.12), (0.17, 0.02), (0.1, 0.12), (-0.08, 0.06), (-0.09, -0.1)):
            top = (u + side * 0.06, 0.66)
            pic.poly([top, (top[0] + side * reach * 0.5, top[1] + drop * 0.5 + 0.06), (top[0] + side * reach, top[1] + drop), (top[0] + side * reach * 0.5, top[1] + drop * 0.5 + 0.005)], 0x2F9A5A)
    red, blue = ((0.28, 0.72), (0.36, 0.7), (0.3, 0.6), (0.4, 0.74))[level]
    for u in (red, blue):
        pic.disc(u, 0.115, 0.13, 0xC89448, 0.22)
    crab(pic, red, 0.19, 0.092, 0xF0443A, 0xA0242A, (0.15, 0.7, 0.1, 0.5)[level], (0, 0.3, 0.1, 0.9)[level])
    crab(pic, blue, 0.19 - (0.05 if level == 3 else 0), 0.092, 0x3A6AE8, 0x1F3A9A, (-0.15, 0.1, -0.7, 0.2)[level], (0, 0.1, 0.35, -0.6)[level])
    if level:
        at, size = ((0.54, 0.4), (0.45, 0.4), (0.6, 0.42))[level - 1], 0.05 + 0.02 * level
        for color, k in ((0xFF8A2A, 1.0), (0xFFF4B0, 0.6)):
            pic.poly([(at[0] + size * k * (1 if i % 2 else 0.45) * math.cos(i * math.tau / 16), at[1] + size * k * 1.17 * (1 if i % 2 else 0.45) * math.sin(i * math.tau / 16)) for i in range(16)], color)
    pic.rect(0, 0.76, 1, 0.24, 0x14102A)
    for u, side, color, left in ((0.04, 1, 0xF0443A, (0.36, 0.36, 0.2, 0.2)[level]), (0.96, -1, 0x3A6AE8, (0.36, 0.22, 0.22, 0.03)[level])):
        pic.poly([(u, 0.79), (u + side * 0.36, 0.79), (u + side * 0.36, 0.85), (u, 0.85)], 0x4A4A5A)
        pic.poly([(u, 0.79), (u + side * left, 0.79), (u + side * left, 0.85), (u, 0.85)], color)
    pic.text(("60", "42", "27", "K.O.")[level], 0.5, 0.82, 0.075, 0xFFE27A, 0.16)
    return pic


def fighting(level):
    glow = GLOWS[level]
    body, cream, dark = plastic(0xE85208), plastic(0xF8E8C8), plastic(0x24202A)
    outline = [(BACK, 0), (-0.17, 0), (-0.17, 0.86), (-0.1, 1.0), (-0.02, 1.08), (0.08, 1.74), (-0.08, 1.88), (-0.08, 2.12), (BACK, 2.12)]
    half = 0.42
    parts = [panel(outline, side * (half - 0.016), 0.032, body, 0.005) for side in (-1, 1)]
    parts += [kit.tube([(side * half, y, z) for y, z in outline], 0.0125, of("neon", 0xFFD83A), closed=True, smooth=False) for side in (-1, 1)]
    parts += [box((0, 0.13, 0.45), (half * 2 - 0.05, 0.57, 0.86), cream, 0.004), box((0, 0.24, 1.5), (half * 2 - 0.05, 0.3, 1.24), dark, 0.004), box((0, 0.15, 2.1), (half * 2 - 0.03, 0.52, 0.04), body, 0.006)]
    # Wavy water painted along the foot.
    sea = Picture(half * 2 - 0.05, 0.86, "plastic")
    for v, color in ((0.3, 0x7AD8D8), (0.22, 0x2F9AB8), (0.13, 0x1F5A90)):
        sea.poly([(0, 0)] + [(i / 40, v + 0.03 * math.sin(i / 40 * 26 + v * 30)) for i in range(41)] + [(1, 0)], color)
    parts += kit.place(sea.parts, (0, -0.156, 0.45))
    parts += coin_door(-0.168, 0.5, glow)
    # One deck for both players, wider than the machine: red on the left, blue on the right.
    deck = [box((0, 0, 0), (half * 2 + 0.1, 0.34, 0.06), dark, 0.02)]
    for side, color, deep in ((-1, 0xE82A24, 0x8A141C), (1, 0x2A5AE8, 0x16308A)):
        x = side * 0.225
        deck += [box((x, 0, 0.032), (0.42, 0.3, 0.006), plastic(deep), 0.002)]
        deck += stick((x - 0.11, -0.01, 0.034), color)
        for i in range(3):
            for row in (0, 1):
                deck += button((x + 0.005 + 0.066 * i, -0.055 + 0.075 * row + 0.012 * (i == 1), 0.034), (color, 0xFFF4D8)[row], glow, 0.024)
        deck += button((side * 0.07 - 0.0, 0.12, 0.034), 0xFFE27A, glow, 0.016)
    parts += kit.place(deck, (0, -0.21, 0.85), (10, 0, 0))
    parts += kit.place([box((0, 0.02, 0), (0.79, 0.03, 0.72), plastic(0x101016), 0.006), *beach_fight(level, glow).parts], (0, 0.025, 1.42), (-9, 0, 0))
    parts += [box((x, -0.02, 1.795), (0.24, 0.1, 0.006), plastic(0x0E0D12), 0.002, (-30, 0, 0)) for x in (-0.2, 0.2)]
    # The sign is a rising sun over the whole front, higher than the machine behind it.
    arch = [(half - 0.005, 0.0), (half - 0.005, 0.2)] + [((half - 0.005) * math.cos(t), 0.2 + 0.4 * math.sin(t)) for t in (math.pi * i / 28 for i in range(1, 28))] + [(-half + 0.005, 0.2), (-half + 0.005, 0.0)]
    board = [kit.place([kit.slab(arch, 0.09, body, 0.008)], (0, 0.0, 0))[0], kit.tube([(x, -0.045, z) for x, z in arch], 0.0125, of("neon", 0xFFD83A), closed=True, smooth=False)]
    sign = Picture(half * 2, 0.6, glow)
    inner = [(0.5 + (x * 0.94) / (half * 2), z * 0.94 / 0.6 + 0.02) for x, z in arch]
    sign.poly(inner, 0x2AA8C8)
    for i in range(9):
        a, b = (math.pi * (i + k) / 9 for k in (0.0, 0.5))
        sign.poly([(0.5, 0.36)] + [(0.5 + 0.46 * math.cos(t), 0.36 + 0.55 * math.sin(t)) for t in (a, (a + b) / 2, b)], 0x7AE0E8)
    crab(sign, 0.5, 0.62, 0.1, 0xF0443A, 0xA0242A, 0, 0.1)
    sign.rect(0.03, 0.05, 0.94, 0.37, 0x1A2A5A)
    sign.text("CRAB CLASH", 0.5, 0.235, 0.25, 0xFFE27A, 0.86)
    parts += kit.place([*board, *kit.place(sign.parts, (0, -0.046, 0.3))], (0, -0.1, 1.9))
    # A big crab on each side.
    for side in (-1, 1):
        art = Picture(1, 1, "plastic", False)
        art.disc(0.5 - side * -0.12, 0.78, 0.24, 0xFFD070)
        crab(art, 0.5 + side * 0.12, 0.72, 0.125, 0xC82A34, 0x7A1A28, 0, 0.1)
        for v, color in ((0.36, 0xF8E8C8), (0.3, 0x7AD8D8), (0.2, 0x2F9AB8)):
            line = [(0.5 + side * (0.41 - 0.57 * i / 30), v + 0.02 * math.sin(i * 0.7 + v * 40)) for i in range(31)]
            art.poly([(line[0][0], 0.03), *line, (line[-1][0], 0.03)], color)
        parts += on_side(art, half, 0, 0.5, side)
    return parts


# ---------- Moon Mint: a pinball table under glass, with a lit board at its head ----------

TABLE_FRONT, TABLE_BACK, TILT = -0.44, 0.24, 13


def moon_board(level, finish):
    """The board at the table's head: a great moon struck like a coin, over a sleeping town."""
    pic = Picture(0.66, 0.72, finish)
    for v, h, color in ((0, 1, 0x141A4A), (0, 0.66, 0x24307A), (0, 0.4, 0x3A4FA8)):
        pic.rect(0, v, 1, h, color)
    for i in range(22):
        pic.disc((i * 0.37 + 0.07) % 1, 0.45 + (i * 0.223) % 0.5, 0.006 + 0.004 * (i % 3), 0xFFFFFF, sides=8)
    pic.disc(0.5, 0.56, 0.3, 0xE8A83A)
    pic.disc(0.5, 0.56, 0.27, 0xFFE8A0)
    pic.disc(0.5, 0.56, 0.24, 0xFFD060)
    for u, v, r in ((0.4, 0.66, 0.05), (0.62, 0.48, 0.065), (0.42, 0.45, 0.035), (0.58, 0.69, 0.03)):
        pic.disc(u, v, r, 0xE8A83A)
        pic.disc(u + 0.008, v - 0.008, r * 0.8, 0xF0B848)
    town = [(0, 0.16), (0, 0.3), (0.08, 0.3), (0.13, 0.37), (0.18, 0.3), (0.24, 0.3), (0.24, 0.24), (0.34, 0.24), (0.34, 0.34), (0.38, 0.4), (0.42, 0.34), (0.42, 0.26), (0.56, 0.26), (0.62, 0.33), (0.68, 0.26), (0.68, 0.36), (0.78, 0.36), (0.78, 0.25), (0.88, 0.25), (0.94, 0.32), (1, 0.27), (1, 0.16)]
    pic.poly(town, 0x101436)
    for u, v in ((0.06, 0.24), (0.13, 0.27), (0.29, 0.2), (0.38, 0.3), (0.5, 0.21), (0.62, 0.25), (0.72, 0.31), (0.75, 0.23), (0.92, 0.23)):
        pic.rect(u, v, 0.022, 0.03, 0xFFD060)
    pic.text("MOON", 0.5, 0.86, 0.15, 0xB8FFE0, 0.8)
    pic.text("MINT", 0.5, 0.56, 0.17, 0x8A4A1A, 0.4)
    pic.rect(0, 0, 1, 0.16, 0x0E0D16)
    for u in (0.04, 0.53):
        pic.rect(u, 0.03, 0.43, 0.1, 0x2A1410)
    pic.text(("040 210", "118 650", "236 900", "999 999")[level], 0.255, 0.08, 0.07, 0xFF8A3A, 0.38)
    pic.text(("BALL 1", "BALL 2", "BALL 3", "JACKPOT")[level], 0.745, 0.08, 0.07, 0xFF8A3A, 0.38)
    return pic


def playfield(level, glow):
    """The table's top, lying flat about the origin: x ±0.3, y ±0.33."""
    lamp, chrome = of(glow, 0xFFD060), steel()
    parts = [box((0, 0, -0.01), (0.62, 0.68, 0.02), plastic(0x16225A), 0.002)]
    floor = Picture(0.62, 0.68, "plastic")
    floor.disc(0.47, 0.48, 0.36, 0x24388A)
    floor.disc(0.47, 0.48, 0.3, 0xB07818)
    floor.disc(0.47, 0.48, 0.27, 0xD8A440)
    for u, v, r in ((0.36, 0.52, 0.05), (0.58, 0.42, 0.06), (0.44, 0.36, 0.035)):
        floor.disc(u, v, r, 0xB07818)
    floor.poly([(0.02, 0.02), (0.02, 0.34), (0.3, 0.12), (0.3, 0.02)], 0x147A60)
    floor.poly([(0.88, 0.02), (0.88, 0.34), (0.62, 0.12), (0.62, 0.02)], 0x147A60)
    parts += kit.place(floor.parts, turn=(-90, 0, 0))
    for i in range(7):
        t = math.pi * (0.12 + 0.76 * i / 6)
        parts.append(knob((-0.02 + 0.2 * math.cos(t), -0.02 - 0.17 * math.sin(t), 0.006), 0.014, 0.008, of(glow if (i + level) % 2 or level == 3 else "plastic", (0xFF5A4A, 0xFFD83A, 0x5AF0B0)[i % 3]), 16, (0, 0, 0)))
    # Three bumpers with lit caps; the one the ball has struck flares.
    for i, (x, y, color) in enumerate(((-0.14, 0.13, 0xFF4A5A), (0.08, 0.16, 0x3AD8F0), (-0.03, 0.02, 0xFFC83A))):
        hit = level == 3 or level == i + 1
        parts += [knob((x, y, 0.025), 0.048, 0.05, plastic(PALE), 32, (0, 0, 0)), hoop((x, y, 0.03), 0.056, 0.007, chrome, (0, 0, 0)), knob((x, y, 0.06), 0.066, 0.022, of("blaze" if hit else glow, color), 32, (0, 0, 0)), knob((x, y, 0.0735), 0.03, 0.006, plastic(0xFFFFFF), 24, (0, 0, 0))]
    # Slings, flippers, targets, and the lane the ball is shot up.
    for side in (-1, 1):
        x = -0.03 + side * 0.17
        parts.append(kit.loft([[(x + side * 0.045, 0.0, z), (x + side * 0.045, -0.12, z), (x - side * 0.035, -0.155, z)] for z in (0.004, 0.045)], of(glow, 0x3AE0A0), 0.004))
        up = 24 if level in (1, 3) and side < 0 or level in (2, 3) and side > 0 else -24
        flipper = [box((-side * 0.05, 0, 0), (0.11, 0.026, 0.03), plastic(0xF4F0E8), 0.01), knob((0, 0, 0), 0.02, 0.034, plastic(0xE8303A), 24, (0, 0, 0))]
        parts += kit.place(flipper, (-0.03 + side * 0.125, -0.2, 0.03), (0, 0, side * -up))
        parts += [kit.tube([(x + side * 0.085, 0.03, 0.03), (x + side * 0.085, -0.14, 0.03), (x, -0.2, 0.03)], 0.006, chrome, smooth=False)]
    parts += [box((-0.285, 0.04 + 0.045 * i, 0.03), (0.014, 0.034, 0.055), of(glow, (0xFF4A5A, 0xFFD83A, 0x3AD8F0)[i % 3]), 0.003) for i in range(5)]
    parts += [box((0.225, -0.06, 0.02), (0.012, 0.52, 0.04), plastic(0xE8D8B0), 0.003), knob((0.266, -0.24, 0.02), 0.012, 0.1, chrome, 16)]
    # A chrome ramp that climbs one side and swings over the back.
    way = [(0.17, -0.02, 0.03), (0.18, 0.1, 0.07), (0.15, 0.24, 0.12), (0.02, 0.295, 0.14), (-0.13, 0.285, 0.13), (-0.21, 0.2, 0.09), (-0.225, 0.06, 0.05)]
    parts += [kit.tube([(x * k, y * k + 0.0, z) for x, y, z in way], 0.0065, chrome) for k in (0.93, 1.07)]
    parts += [kit.ball(((0.266, -0.17), (-0.1, 0.075), (0.02, 0.09), (0.03, -0.06))[level] + (0.024,), 0.024, chrome, 3)]
    return parts + [box((-0.02 + 0.12 * i, 0.325, 0.05), (0.05, 0.012, 0.05), lamp, 0.004) for i in (-2, -1, 0, 1, 2)]


def pinball(level):
    glow = GLOWS[level]
    body, metal, dark = plastic(0x1FA47C), chrome(), plastic(BLACK)
    half = 0.355
    # The box is deeper at the head, so its top slopes to the player.
    long, middle = TABLE_BACK - TABLE_FRONT, (TABLE_BACK + TABLE_FRONT) / 2
    rise = math.tan(math.radians(TILT)) * long
    low, high = 0.98, 0.98 + rise
    outline = [(BACK, 0.66), (TABLE_FRONT, 0.62), (TABLE_FRONT, low), (TABLE_BACK, high), (BACK, high)]
    parts = [panel(outline, side * (half - 0.016), 0.032, body, 0.005) for side in (-1, 1)]
    parts += [box((0, TABLE_FRONT + 0.016, (0.62 + low) / 2), (half * 2, 0.032, low - 0.62), body, 0.005), box((0, middle + 0.05, 0.67), (half * 2 - 0.04, long + 0.1, 0.03), dark, 0.003), box((0, (BACK + TABLE_BACK) / 2, high - 0.1), (half * 2 - 0.03, BACK - TABLE_BACK, 0.2), body, 0.004)]
    slope = math.degrees(math.atan2(rise, long))
    parts += kit.place(playfield(level, glow), (0, middle, (low + high) / 2 - 0.072), (slope, 0, 0))
    glass = kit.solid([(-half + 0.03, TABLE_FRONT + 0.03, low + 0.003), (half - 0.03, TABLE_FRONT + 0.03, low + 0.003), (half - 0.03, TABLE_BACK, high + 0.003), (-half + 0.03, TABLE_BACK, high + 0.003)], [(0, 1, 2, 3)], look.material(("glass", 0.3), 0xDCEBFF))
    parts += [glass]
    parts += [kit.tube([(side * (half - 0.012), TABLE_FRONT, low + 0.008), (side * (half - 0.012), TABLE_BACK, high + 0.008)], 0.017, metal, smooth=False) for side in (-1, 1)]
    parts += [box((0, TABLE_FRONT + 0.012, low + 0.008), (half * 2 + 0.02, 0.06, 0.035), metal, 0.012)]
    # Four steel legs on round feet.
    for side in (-1, 1):
        for y, top in ((TABLE_FRONT + 0.03, 0.86), (BACK - 0.05, 0.86)):
            lean = -0.03 if y < 0 else 0.0
            parts += [kit.loft([[(side * (half + out) - side * k, y + lean * (1 - z / top) + d, z) for k, d in ((0, -0.028), (0, 0.028), (0.05, 0.028), (0.05, -0.028))] for out, z in ((0.01, 0.03), (0.008, top))], metal, 0.004), knob((side * (half - 0.012), y + lean, 0.016), 0.034, 0.03, dark, 24, (0, 0, 0))]
    # Its front: the coin door, the plunger, and a flipper button on each side.
    parts += kit.place(coin_door(0, 0, glow), (0, TABLE_FRONT - 0.002, 0.795), scale=(1.0, 1.0, 0.78))
    parts += [knob((0.27, TABLE_FRONT - 0.012, 0.86), 0.036, 0.014, metal), knob((0.27, TABLE_FRONT - 0.05, 0.86), 0.012, 0.07, metal), kit.ball((0.27, TABLE_FRONT - 0.09, 0.86), 0.028, dark, 3), knob((-0.26, TABLE_FRONT - 0.01, 0.86), 0.026, 0.02, of(glow, 0xFFD83A))]
    parts += [knob((side * (half + 0.006), TABLE_FRONT + 0.1, low - 0.06), 0.026, 0.02, plastic(0xE8303A), 24, (0, 90, 0)) for side in (-1, 1)]
    # The head: a box on a neck, its board lit, a chrome frame round it.
    parts += [box((0, 0.33, high + 0.04), (0.44, 0.15, 0.1), dark, 0.006), box((0, 0.31, high + 0.48), (0.78, 0.2, 0.82), body, 0.014)]
    parts += kit.place([box((0, 0.008, 0), (0.72, 0.02, 0.77), metal, 0.006), *moon_board(level, glow).parts], (0, 0.2, high + 0.48))
    parts += [knob((0, 0.31, high + 0.79), 0.06, 0.03, metal, 32, (0, 0, 0)), kit.ball((0, 0.31, high + 0.93), 0.052, of(glow if level < 3 else "blaze", 0xFF8A3A), 3)]
    # Moons and stars painted along the sides of the table and of the head.
    for side in (-1, 1):
        art = Picture(1, 1, "plastic", False)
        art.poly([(0.5 + side * y, z) for y, z in ((BACK - 0.02, 0.8), (TABLE_FRONT + 0.03, 0.71), (TABLE_FRONT + 0.03, 0.66), (BACK - 0.02, 0.69))], 0x1F3A7A)
        for y, z, r in ((-0.3, 0.86, 0.055), (0.0, 0.92, 0.075), (0.29, 1.02, 0.06)):
            art.disc(0.5 + side * y, z, r, 0xFFE08A)
            art.disc(0.5 + side * (y + r * 0.4), z + r * 0.25, r * 0.85, 0x1FA47C)
        for y, z in ((-0.17, 0.92), (-0.14, 0.82), (0.13, 0.88), (0.17, 1.02)):
            art.poly([(0.5 + side * y + 0.032 * (1 if i % 2 == 0 else 0.4) * math.sin(i * math.pi / 5), z + 0.032 * (1 if i % 2 == 0 else 0.4) * math.cos(i * math.pi / 5)) for i in range(10)], 0xF8F4E0)
        parts += on_side(art, half, 0, 0.5, side)
        head = Picture(0.2, 0.82, "plastic")
        head.disc(0.5, 0.6, 0.34, 0xFFE08A)
        head.disc(0.5 + side * 0.13, 0.63, 0.28, 0x1FA47C)
        head.poly([(0, 0), (1, 0), (1, 0.12), (0, 0.2)], 0x1F3A7A)
        parts += kit.place(head.parts, (side * 0.391, 0.31, high + 0.48), (0, 0, 90 * side))
    return parts


# In the order the room lists its machines.
MACHINES = (pinball, driving, fighting)


def cabinet(piece, room, level=0):
    """The machine in one of the arcade's places, at one of its levels of glow."""
    f = Frame(piece, room)
    mine = [p["i"] for p in room["pieces"] if p["piece"] == "cabinet"].index(piece["i"])
    parts = MACHINES[mine % len(MACHINES)](level)
    return kit.place(parts, f.at((f.a0 + f.a1) / 2, (f.b0 + f.b1) / 2, 0), (0, 0, FACING[f.side]))


def stock(piece, room, state=None):
    """A machine's parts, their corners and no shapes; None for a piece that is no machine."""
    if piece["piece"] != "cabinet":
        return None
    parts = cabinet(piece, room, int(state[-1]) if state else 0)
    return parts, corners_of(parts), []
