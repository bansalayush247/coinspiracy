"""One still life per story chapter, each set where its story turns and lit for that hour. Drawn to read at thumbnail size."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector, noise

from kit import CREAM, GOLD, INK, ball, blend, box, camera, daylight, drum, glass, lamp, linear, paint, place, rough_up, skin, sky, slab, spot, stone, sun, torus, tube
from nature import broadleaf, grass, palm_tree, sea

BRASS = 0xD9A440
STEEL = 0xC8CCD4
PAPER = 0xF6EBD2
IRON = 0x4A464C


def crisp(part, degrees=36):
    """Smooth curves, sharp corners."""
    part.data.shade_smooth()
    part.data.set_sharp_from_angle(angle=math.radians(degrees))
    return part


def lathe(profile, color, sides=96, turn=(0, 0, 0), at=(0, 0, 0)):
    """A turned part from (radius, height) steps."""
    around = [i * math.tau / sides for i in range(sides)]
    part = crisp(skin([[(max(r, 0.0005) * math.cos(a), max(r, 0.0005) * math.sin(a), z) for a in around] for r, z in profile], color))
    return place([part], at, turn)[0]


def panel(at, target, color, watts, size=2.0):
    """A soft window or lamp of light."""
    light = bpy.data.lights.new("panel", "AREA")
    light.color = linear(color)[:3]
    light.energy = watts
    light.size = size
    part = bpy.data.objects.new("panel", light)
    part.location = at
    part.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    return part


def dim(color, strength=0.25):
    """Indoor air: a faint even light."""
    sky(((0.0, color), (0.5, color), (1.0, color)), strength, (color, strength))


def planks(color, count=9, deep=1.0, wide=16, y0=-4.0, thick=0.2, rough=0.5):
    """A floor or table of boards, top at z = 0."""
    rng = random.Random(color)
    for i in range(count):
        tone = blend(color, 0x2A1810, rng.uniform(0, 0.28))
        box((rng.uniform(-0.4, 0.4), y0 + (i + 0.5) * deep, -thick / 2 + rng.uniform(-0.008, 0.004)), (wide, deep - 0.018, thick), paint(tone, rough, kind="wood"), 0.014)


def lights(spots, size=0.12):
    """Far lamps, which the lens turns into soft discs."""
    for x, y, z, color, glow in spots:
        ball((x, y, z), size, paint(color, 0.5, 0, glow), 2)


def text(words, size, color, at=(0, 0, 0), turn=(0, 0, 0), align="LEFT", deep=0.002):
    """Printed or stamped letters, reading along x and facing up."""
    curve = bpy.data.curves.new("text", "FONT")
    curve.body = words
    curve.size = size
    curve.extrude = deep
    curve.align_x = align
    curve.materials.append(color if isinstance(color, bpy.types.Material) else paint(color))
    part = bpy.data.objects.new("text", curve)
    bpy.context.scene.collection.objects.link(part)
    return place([part], at, turn)[0]


def scribble(rng, x0, x1, y, high, color, z=0.0, thick=0.008):
    """A line of joined-up handwriting: loops of uneven height, broken into words."""
    parts, x = [], x0
    while x < x1 - high * 0.5:
        points = [(x, y, z)]
        for _ in range(rng.randint(2, 7)):
            tall = high * (rng.uniform(1.1, 1.45) if rng.random() < 0.25 else rng.uniform(0.42, 0.6))
            drop = -high * 0.5 if rng.random() < 0.12 else 0
            step, loop = high * rng.uniform(0.34, 0.5), high * rng.uniform(0.08, 0.2)
            for k in range(1, 9):
                a = k / 8 * math.tau
                up = (1 - math.cos(a)) / 2
                points.append((x + step * k / 8 + loop * math.sin(a) + 0.25 * tall * up, y + tall * up + drop * max(0, math.sin(a - 1.2)) * 0.6, z))
            x += step
            if x > x1:
                break
        parts.append(tube(points, thick, color))
        x += high * 0.55
    return parts


def leaf_of(wide, high, color=PAPER, curl=0.1, seed=0, wrinkle=0.012, thick=0.008):
    """A sheet of paper that has been handled: corners lift and the face is not quite flat."""
    rows = []
    for v in np.linspace(-0.5, 0.5, 44):
        row = []
        for u in np.linspace(-0.5, 0.5, 44):
            lift = curl * ((abs(u) * 2) ** 3 * (abs(v) * 2) ** 2 + 0.35 * max(0, v) ** 2) + wrinkle * noise.fractal(Vector((u * 3 + seed, v * 3, seed)), 0.8, 2.0, 3)
            row.append((u * wide, v * high, lift + 0.01))
        rows.append(row)
    part = skin(rows, paint(color, 0.9, kind="paper") if isinstance(color, int) else color, closed=False)
    body = part.modifiers.new("body", "SOLIDIFY")
    body.thickness = thick
    return part


def crumpled(wide, high, color, depth, seed, waves=2.2):
    """Torn, bent sheet metal."""
    rows = [[(u * wide + 0.05 * wide * noise.noise(Vector((v * 6, seed, 1))), v * high + 0.05 * high * noise.noise(Vector((u * 6, seed, 4))), depth * noise.fractal(Vector((u * waves + seed * 3, v * waves, seed)), 0.7, 2.2, 3)) for u in np.linspace(-0.5, 0.5, 40)] for v in np.linspace(-0.5, 0.5, 40)]
    part = skin(rows, color, closed=False)
    body = part.modifiers.new("body", "SOLIDIFY")
    body.thickness = 0.018
    return part


def screw(at, turn=(0, 0, 0), radius=0.035, color=STEEL):
    """A slotted screw head, facing up."""
    metal = paint(color, 0.35, 0.9)
    parts = [lathe([(radius, 0), (radius, radius * 0.25), (radius * 0.8, radius * 0.5), (0, radius * 0.58)], metal, 24), box((0, 0, radius * 0.55), (radius * 1.7, radius * 0.24, radius * 0.16), paint(INK, 0.9), 0)]
    return place(parts, at, turn)


def pressed_coin(radius, color, rough=0.3, thick=0.16, seed=0):
    """A struck coin lying flat: reeded edge, raised rim, beading, and the federation's diamond among rays."""
    metal = paint(color, rough, 0.9)
    pale = paint(blend(color, 0xFFF4D8, 0.12), rough * 0.8, 0.9)
    around = np.linspace(0, math.tau, 480, endpoint=False)
    half = radius * thick / 2
    rows = []
    for r, z, reed in ((0.001, -half * 0.7, 0), (0.86, -half * 0.7, 0), (0.88, -half, 0), (0.97, -half, 0), (1.0, -half * 0.8, 1), (1.0, half * 0.8, 1), (0.97, half, 0), (0.88, half, 0), (0.86, half * 0.7, 0), (0.001, half * 0.7, 0)):
        reach = radius * r * (1 + reed * 0.006 * np.sign(np.sin(around * 110)))
        rows.append(np.stack([reach * np.cos(around), reach * np.sin(around), np.full(480, z)], -1))
    parts = [crisp(skin(np.stack(rows), metal))]
    for side in (1, -1):
        z = side * half * 0.7
        for i in range(56):
            a = i * math.tau / 56
            parts.append(ball((radius * 0.8 * math.cos(a), radius * 0.8 * math.sin(a), z), radius * 0.022, metal, 1))
        for i in range(24):
            a = i * math.tau / 24
            long = 0.13 if i % 2 else 0.2
            parts.append(box(((0.52 + long / 2) * radius * math.cos(a), (0.52 + long / 2) * radius * math.sin(a), z), (long * radius, radius * 0.028, half * 0.35), metal, radius * 0.006, (0, 0, math.degrees(a))))
        gem = [[(radius * r * math.cos(k * math.pi / 2), radius * r * math.sin(k * math.pi / 2) * 1.15, z + side * h * half) for k in range(4)] for r, h in ((0.42, 0), (0.4, 0.35), (0.2, 0.6), (0.18, 0.5), (0.001, 0.5))]
        parts.append(skin(gem, pale, smooth=False))
    return parts


def nail_heads(spots, turn, radius, metal):
    """Hammered rivets, all facing one way."""
    parts = []
    for at in spots:
        head = lathe([(radius, 0), (radius * 0.92, radius * 0.35), (radius * 0.55, radius * 0.7), (0, radius * 0.82)], metal, 16)
        parts += place([head], at, turn)
    return parts


def bank_note(rng, hue):
    """A mint note, curled from the hand: printed border, seal and number."""
    curl, twist = rng.uniform(-0.22, 0.22), rng.uniform(-0.12, 0.12)
    ink = blend(hue, INK, 0.55)

    def at(u, v, lift=0.0):
        return (u * 0.95, v * 0.48, curl * (u * 2) ** 2 * 0.5 + twist * u * v * 4 + 0.03 * math.sin(u * 5 + v * 3) + lift)

    def patch(u0, u1, v0, v1, color, lift):
        rows = [[at(u, v, lift) for u in np.linspace(u0, u1, 14)] for v in np.linspace(v0, v1, 6)]
        return skin(rows, color, closed=False)

    parts = [patch(-0.5, 0.5, -0.5, 0.5, paint(blend(hue, CREAM, 0.45), 0.9, kind="paper"), 0)]
    parts[0].modifiers.new("body", "SOLIDIFY").thickness = 0.006
    for lift in (0.01, -0.01):
        parts += [patch(-0.46, 0.46, v, v + 0.05, paint(ink, 0.9), lift) for v in (-0.44, 0.39)]
        parts += [patch(u, u + 0.025, -0.44, 0.44, paint(ink, 0.9), lift) for u in (-0.46, 0.435)]
        parts.append(skin([[at(0.16 * r * math.cos(a), 0.31 * r * math.sin(a), lift) for a in (i * math.tau / 24 for i in range(24))] for r in (0.2, 0.6, 1.0)], paint(hue, 0.85)))
        parts += [patch(u, u + 0.15, v, v + 0.05, paint(ink, 0.9), lift) for u in (-0.38, 0.23) for v in (-0.12, 0.08)]
    return parts


def dump():
    """The Dump: a crushed wallet on the scrap at dusk, and the spade that found it."""
    daylight(9, 300, 0.2, haze=2.5, clouds=0.35, cloud_color=0xFFC9A0, seed=4, fill=1.2)
    sun((62, 0, -48), 0xFFB478, 5.0, 1.5)
    rng = random.Random(5)
    earth = [[(x, y, 0.85 * math.exp(-(x * x + (y - 0.4) ** 2) / 3.2) + 0.16 * noise.fractal(Vector((x, y, 3)), 0.8, 2, 5) - 0.12) for x in np.linspace(-9, 9, 150)] for y in np.linspace(-4, 14, 150)]
    skin(earth, paint(0x5A4A40, 0.95, kind="ground"), closed=False)

    def top(x, y):
        return 0.85 * math.exp(-(x * x + (y - 0.4) ** 2) / 3.2) + 0.16 * noise.fractal(Vector((x, y, 3)), 0.8, 2, 5) - 0.12

    rusty = [paint(c, 0.75, 0.3, kind="rock") for c in (0x8A4A2C, 0x6E3E2A, 0x9A5E38)]
    painted = [paint(c, 0.55, 0.3) for c in (0x3E6E7A, 0xB9A24A, 0x8E9A98, 0xA84A34)]
    for i in range(46):
        x, y = rng.uniform(-3.4, 3.4), rng.uniform(-1.6, 4.0)
        if abs(x) < 1.0 and y < -0.2:
            continue
        kind, tone = i % 4, rng.choice(rusty + painted)
        lift = top(x, y) + 0.06
        tilt = (rng.uniform(-40, 40), rng.uniform(-40, 40), rng.uniform(0, 180))
        if kind == 0:
            place([crumpled(rng.uniform(0.7, 1.4), rng.uniform(0.4, 0.8), tone, 0.35, i)], (x, y, lift), tilt)
        elif kind == 1:
            r = rng.uniform(0.05, 0.1)
            place([lathe([(r * 0.7, -0.6), (r, -0.6), (r, 0.5), (r * 1.5, 0.5), (r * 1.5, 0.6), (r * 0.7, 0.6)], tone, 24)], (x, y, lift), (rng.uniform(65, 110), 0, rng.uniform(0, 180)))
        elif kind == 2:
            can = lathe([(0, 0), (0.15, 0), (0.17, 0.02), (0.165, 0.05)] + [(0.165 + 0.006 * (k % 2), 0.08 + k * 0.03) for k in range(9)] + [(0.17, 0.37), (0.155, 0.36), (0.15, 0.05)], tone, 40)
            rough_up(can, 0.025, 6, i)
            place([can], (x, y, lift), (rng.uniform(50, 120), 0, rng.uniform(0, 360)))
        else:
            box((x, y, lift), (0.42, 0.2, 0.14), paint(rng.choice((0x9A5038, 0x8A7A6A)), 0.9, kind="stone"), 0.02, tilt)
    tread = []
    for i in range(220):
        a = i * math.tau / 220
        block = 0.03 * (i % 5 < 3)
        tread.append([((r + (block if abs(z) < 0.16 and r > 0.6 else 0)) * math.cos(a), (r + (block if abs(z) < 0.16 and r > 0.6 else 0)) * math.sin(a), z) for r, z in ((0.36, -0.14), (0.5, -0.19), (0.62, -0.17), (0.66, -0.1), (0.66, 0.1), (0.62, 0.17), (0.5, 0.19), (0.36, 0.14), (0.38, 0))])
    tyre = skin(tread + tread[:1], paint(0x26242A, 0.85, kind="leather"))
    place([crisp(tyre, 50)], (-1.75, 0.35, 0.72), (62, 8, -28))
    for i in range(2):
        tube([(1.0 + 0.22 * math.cos(k * 0.55) + k * 0.012, -0.9 + 0.1 * math.sin(k * 0.55) + i * 0.4, 0.42 + 0.05 * math.sin(k)) for k in range(34)], 0.018, paint((0xB9402E, 0x2E2A30)[i], 0.5))
    # The wallet: a dented case, its screen cracked but still lit.
    case = box((0, 0, 0), (1.55, 0.86, 0.2), paint(0x30343E, 0.42, kind="varnish"), 0.09)
    device = [case, box((0, 0, 0.02), (1.6, 0.9, 0.05), paint(STEEL, 0.32, 0.9), 0.02), box((-0.2, 0, 0.1), (0.94, 0.58, 0.03), paint(INK, 0.3), 0.02), box((-0.2, 0, 0.113), (0.86, 0.5, 0.012), paint(0x1FA88C, 0.3, 0, 0.9), 0.01)]
    device += [text("0.7 BTC", 0.19, paint(0xD8FFF0, 0.4, 0, 6), (-0.2, 0.0, 0.122), align="CENTER"), box((-0.2, -0.14, 0.122), (0.6, 0.03, 0.004), paint(0xD8FFF0, 0.4, 0, 3), 0)]
    crack = [(-0.62, 0.24), (-0.4, 0.1), (-0.32, 0.15), (-0.12, -0.02), (0.02, 0.05), (0.21, -0.22)]
    for a, b in zip(crack, crack[1:]):
        device.append(tube([(*a, 0.122), (*b, 0.122)], 0.006, INK, smooth=False))
    device += [tube([(-0.12, -0.02, 0.122), (-0.2, -0.25, 0.122)], 0.005, INK, smooth=False), tube([(-0.4, 0.1, 0.122), (-0.6, -0.06, 0.122)], 0.005, INK, smooth=False)]
    for y in (0.19, -0.19):
        device.append(lathe([(0.105, 0.09), (0.105, 0.125), (0.085, 0.14), (0, 0.135)], paint(GOLD, 0.3, 0.9), 40, at=(0.52, y, 0)))
    for x in (-0.7, 0.7):
        for y in (-0.36, 0.36):
            device += screw((x, y, 0.095), radius=0.028)
    place(device, (0.1, -0.88, 0.8), (50, 7, 9), 1.22)
    place([stone((0, 0, 0), 0.42, 0x5A4A40, 7)], (0.15, -0.55, 0.42))
    blade = []
    for v in np.linspace(0, 1, 30):
        half = 0.36 * (1 - max(0, v - 0.55) ** 2 * 4.4) ** 0.5
        blade.append([(u * half, 0.13 * (u * u) - 0.1 * math.exp(-(u * 7) ** 2) * (1 - v), -v * 1.0) for u in np.linspace(-1, 1, 24)])
    metal = skin(blade, paint(0x9A9288, 0.42, 0.8), closed=False)
    metal.modifiers.new("body", "SOLIDIFY").thickness = 0.03
    wood = paint(0xA8794C, 0.6, kind="post")
    spade = [metal, lathe([(0.07, -0.25), (0.075, 0.3), (0.06, 0.32), (0.055, 1.6), (0.065, 1.72)], wood, 28), lathe([(0.08, -0.12), (0.082, 0.28), (0.07, 0.3)], paint(0x6E6862, 0.45, 0.8), 28)]
    spade += [lathe([(0.05, -0.27), (0.062, -0.25), (0.055, 0), (0.062, 0.25), (0.05, 0.27)], wood, 24, (0, 90, 0), (0, 0, 2.05)), tube([(0, 0, 1.68), (-0.2, 0, 1.82), (-0.24, 0, 2.05)], 0.035, wood), tube([(0, 0, 1.68), (0.2, 0, 1.82), (0.24, 0, 2.05)], 0.035, wood)]
    place(spade, (-0.55, 0.45, 1.3), (-10, 24, 14), 0.86)
    iron = paint(0x2A2630, 0.8)
    for x, y, high in ((5.0, 13, 5.5),):
        box((x, y, high / 2), (0.35, 0.35, high), iron)
        box((x - 1.6, y, high), (5.0, 0.3, 0.3), iron, turn=(0, 14, 0))
        tube([(x - 3.8, y, high + 0.9), (x - 3.8, y, high - 1.2)], 0.05, iron, smooth=False)
    for i in range(7):
        place([crumpled(2.6, 2.0, rusty[i % 3], 1.1, 40 + i)], (-7 + i * 2.3, 9 + (i % 3), 0.3), (rng.uniform(-30, 30), 0, i * 30))
    lamp((0.2, -2.0, 1.9), 0x6FF0D0, 14, 0.3)
    camera((2.2, -7.6, 3.3), (0.12, -0.4, 1.5), 50, 0.14)


def ransom():
    """The Ransom Call: a red telephone off its hook on a hall table at night, and twelve words on a card."""
    dim(0x5A3A44, 0.16)
    planks(0x6E4028, 5, 1.1, 14, -2.8, 0.25, 0.32)
    box((0, 3.3, 3), (18, 0.2, 9), paint(0x4F6E62, 0.9, kind="plaster"), 0)
    for i in range(24):
        box((-7 + i * 0.62, 3.18, 3), (0.2, 0.02, 9), paint(0x7E9A84, 0.9, kind="plaster"), 0)
    frame = paint(0xB98A3A, 0.4, 0.8)
    parts = [box((0, 0, 0), (1.5, 0.06, 1.9), paint(0x2E3A4A, 0.7), 0)] + [box(a, b, frame, 0.03) for a, b in (((0, 0, 1.0), (1.8, 0.16, 0.18)), ((0, 0, -1.0), (1.8, 0.16, 0.18)), ((-0.82, 0, 0), (0.18, 0.16, 2.1)), ((0.82, 0, 0), (0.18, 0.16, 2.1)))]
    place(parts, (-2.0, 3.05, 3.3))
    shade = skin([[(r * math.cos(a), r * math.sin(a), z) for a in (i * math.tau / 60 for i in range(60))] for r, z in ((0.85, 0), (0.5, 1.0))], paint(0xFFC98A, 0.8, 0, 3.2))
    place([shade, lathe([(0.35, -1.7), (0.33, -1.6), (0.08, -1.5), (0.14, -1.0), (0.06, -0.5), (0.05, 0.2)], paint(BRASS, 0.3, 0.9))], (2.7, 2.0, 1.7))
    lamp((2.5, 1.4, 2.3), 0xFFB468, 170, 0.5)
    panel((-3.6, -3.4, 5.2), (0, 0, 0.6), 0xFFE0C0, 420, 1.6)
    red = paint(0xC41E1E, 0.16, kind="varnish")

    def body(z, half_x, half_y, power=5):
        a = np.linspace(0, math.tau, 160, endpoint=False)
        c, s = np.cos(a), np.sin(a)
        reach = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power)
        slope = np.where(s < 0, 1 + (z - 0.1) * 0.0, 1.0)
        return np.stack([half_x * reach * c, half_y * reach * s * slope + 0.16 * z, np.full(160, z)], -1)

    phone = [skin(np.stack([body(z, x, y, p) for z, x, y, p in ((0.02, 1.0, 0.86, 6), (0.06, 1.08, 0.94, 6), (0.18, 1.08, 0.94, 6), (0.24, 1.03, 0.89, 6), (0.45, 0.9, 0.72, 5), (0.7, 0.72, 0.52, 4.5), (0.92, 0.6, 0.38, 4), (1.02, 0.55, 0.33, 4), (1.06, 0.48, 0.27, 4), (1.06, 0.01, 0.01, 4))]), red)]
    for side in (-1, 1):
        phone += [tube([(side * 0.4, 0.42, 1.0), (side * 0.62, 0.42, 1.05), (side * 0.72, 0.42, 1.2)], 0.075, red), tube([(side * 0.4, 0.0, 1.0), (side * 0.62, -0.0, 1.05), (side * 0.72, 0.0, 1.2)], 0.075, red)]
        phone.append(lathe([(0.07, 1.0), (0.07, 1.17), (0.05, 1.2), (0, 1.2)], paint(0xEFE6DA, 0.3), 28, at=(side * 0.42, 0.2, 0)))
    chrome = paint(0xE0DCE0, 0.16, 0.95)
    dial = [lathe([(0.55, -0.05), (0.57, 0.0), (0.55, 0.05), (0.5, 0.06), (0.49, 0.03), (0, 0.03)], paint(0xF3EADC, 0.4)), lathe([(0.19, 0.05), (0.19, 0.115), (0.17, 0.13), (0, 0.13)], paint(0xF7E9C8, 0.6, kind="paper"))]
    dial.append(crisp(skin([[(r * math.cos(a), r * math.sin(a), z) for a in (i * math.tau / 96 for i in range(96))] for r, z in ((0.2, 0.07), (0.2, 0.1), (0.25, 0.1), (0.25, 0.07))], chrome)))
    ring_ = crisp(skin([[(r * math.cos(a), r * math.sin(a), z) for a in (i * math.tau / 96 for i in range(96))] for r, z in ((0.45, 0.07), (0.45, 0.1), (0.48, 0.1), (0.48, 0.06))], chrome))
    dial.append(ring_)
    for i in range(10):
        a = math.radians(60 + i * 29)
        dial += [torus((0.35 * math.cos(a), 0.35 * math.sin(a), 0.09), 0.076, 0.016, chrome, sides=28), text(str((i + 1) % 10), 0.1, 0x3A2A2A, (0.35 * math.cos(a), 0.35 * math.sin(a) - 0.035, 0.035), align="CENTER")]
    dial.append(tube([(0.44, -0.3, 0.09), (0.36, -0.28, 0.14), (0.29, -0.25, 0.1)], 0.022, chrome))
    place(dial, (0, -0.57, 0.6), (52, 0, 0), 1.0)
    phone += dial
    place(phone, (-0.35, 0.55, 0), (0, 0, 14), 1.12)
    grip = [tube([(-0.72, 0, 0.1), (-0.55, 0, 0.26), (-0.2, 0, 0.34), (0.2, 0, 0.34), (0.55, 0, 0.26), (0.72, 0, 0.1)], 0.115, red)]
    for side in (-1, 1):
        cup = lathe([(0.0, -0.14), (0.2, -0.14), (0.24, -0.1), (0.25, -0.02), (0.2, 0.1), (0.12, 0.2), (0, 0.24)], red, 56)
        holes = [drum((r * math.cos(a), r * math.sin(a), -0.143), 0.015, 0.01, INK, sides=12) for r, n in ((0, 1), (0.06, 6), (0.12, 11)) for a in (k * math.tau / n for k in range(n))]
        grip += place([cup, *holes], (side * 0.76, 0, 0.04), (0, side * 16, 0))
    place(grip, (0.3, -1.25, 0.2), (78, 0, -10), 1.12)
    cord = []
    guide = [Vector(p) for p in ((-0.62, -1.15, 0.1), (-1.15, -1.2, 0.08), (-1.6, -0.75, 0.08), (-1.7, -0.1, 0.08), (-1.45, 0.3, 0.12))]
    for i in range(520):
        t = i / 519 * (len(guide) - 1)
        k = min(int(t), len(guide) - 2)
        p, way = guide[k].lerp(guide[k + 1], t - k), (guide[k + 1] - guide[k]).normalized()
        across = way.cross(Vector((0, 0, 1)))
        cord.append(tuple(p + across * 0.065 * math.cos(i * 0.75) + Vector((0, 0, 0.065 * math.sin(i * 0.75)))))
    tube(cord, 0.021, paint(0x8A1518, 0.4))
    rng = random.Random(3)
    card = [leaf_of(0.95, 1.15, curl=0.1, seed=3)]
    for i in range(12):
        column, row = divmod(i, 6)
        x, y = -0.4 + column * 0.43, 0.36 - row * 0.155
        card += [text(str(i + 1), 0.055, 0xA8332E, (x, y, 0.024))] + scribble(rng, x + 0.09, x + 0.33, y, 0.065, paint(0x25304A, 0.7), 0.026, 0.0055)
    place(card, (1.42, -0.55, 0.0), (0, 0, -14), 1.05)
    camera((1.0, -7.6, 4.7), (0.12, -0.22, 0.6), 53, 0.16)


def insider():
    """The Insider: a terminal still logged in after hours, and a watchman's torch."""
    dim(0x2A4058, 0.14)
    box((0, 1.4, -0.12), (14, 6.5, 0.24), paint(0x4E5A60, 0.5, kind="leather"), 0.04)
    for i in range(24):
        box((0, 5.0, 0.5 + i * 0.26), (9, 0.03, 0.15), paint(0x3A4650, 0.6), 0, (28, 0, 0))
    rng = random.Random(12)
    lights([(rng.uniform(-6, 6), 11, rng.uniform(0.2, 6), rng.choice((0xFFC070, 0xFFE0A8, 0x7FC8FF, 0xFF7A60)), rng.uniform(5, 14)) for _ in range(70)], 0.13)
    panel((-4, 3.6, 5), (0, 0, 1), 0x7FB0FF, 380, 2.5)
    panel((3.6, -4.5, 4.4), (0, 0, 1), 0xBCD4E8, 120, 2.5)
    case = paint(0xCFC3A4, 0.55, kind="plain")

    def shell(y, half_x, half_z, z=1.4, power=9):
        a = np.linspace(0, math.tau, 120, endpoint=False)
        c, s = np.cos(a), np.sin(a)
        reach = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power)
        return np.stack([half_x * reach * c, np.full(120, y), z + half_z * reach * s], -1)

    parts = [crisp(skin(np.stack([shell(*r) for r in ((-0.55, 0.84, 0.64), (-0.62, 0.86, 0.66), (-0.66, 0.98, 0.78), (-0.63, 1.04, 0.84), (-0.55, 1.06, 0.86), (0.1, 1.05, 0.85), (0.2, 0.98, 0.78), (0.95, 0.7, 0.55, 1.42), (1.0, 0.65, 0.5, 1.42), (1.0, 0.01, 0.01, 1.42))]), case), 30)]
    bulge = []
    for v in np.linspace(-1, 1, 30):
        bulge.append([(0.85 * u, -0.6 - 0.05 * (1 - u * u) * (1 - v * v) + 0.03, 1.4 + 0.65 * v) for u in np.linspace(-1, 1, 30)])
    parts.append(skin(bulge, paint(0x052E26, 0.12, 0, 0.35), closed=False))
    green, red = paint(0x5CFFB8, 0.5, 0, 5), paint(0xFF5040, 0.5, 0, 9)
    lines = ("MINT VAULT 3", "> login ok 02:14", "> user: night-ops", "KEY EXPORTED", "> logs cleared", "> _")
    for i, line in enumerate(lines):
        hot = i == 3
        parts.append(text(line, 0.2 if hot else 0.135, red if hot else green, (-0.7, -0.655 if hot else -0.645, 1.8 - i * 0.18 - (0.03 if hot else 0)), (90, 0, 0)))
    parts += [box((0, 0.1, 0.42), (1.3, 1.1, 0.16), case, 0.05), lathe([(0.75, 0.2), (0.76, 0.26), (0.5, 0.34), (0.48, 0.4)], case)]
    parts += [ball((0.86, -0.67, 0.64), 0.022, paint(0x7FFF9A, 0.4, 0, 14), 2), box((0.68, -0.665, 0.64), (0.13, 0.03, 0.06), 0x8E8470, 0.01), text("CONCORD", 0.06, 0x5A5242, (-0.9, -0.67, 0.615), (90, 0, 0))]
    for i in range(9):
        parts.append(box((1.05, 0.25 + i * 0.06, 1.75), (0.03, 0.025, 0.5), INK, 0))
    parts.append(box((0, 0.2, 0.1), (2.3, 1.6, 0.2), case, 0.05))
    place(parts, (-0.1, 0.7, 0), (0, 0, 9), 1.08)
    board = [box((0, 0, 0.07), (2.1, 0.78, 0.12), case, 0.035)]
    for r in range(4):
        for c in range(13):
            if r == 0 and 2 < c < 10:
                continue
            tone = 0xC9603A if (c, r) in ((12, 2), (0, 3)) else 0x8E8674 if c in (0, 12) else 0xE4DAC0
            board.append(skin([[((c - 6) * 0.153 + sx * w, (r - 1.5) * 0.165 + sy * w, z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for w, z in ((0.07, 0.12), (0.066, 0.17), (0.05, 0.2), (0.001, 0.193))], paint(tone, 0.5), smooth=False))
    board.append(box((0, -0.25, 0.16), (1.0, 0.13, 0.07), 0xE4DAC0, 0.02))
    place(board, (-0.25, -0.98, 0.02), (4, 0, 9), 1.05)
    black = paint(0x22222A, 0.38, kind="leather")
    torch = [lathe([(0, -0.62), (0.13, -0.62), (0.15, -0.58), (0.15, -0.5)] + [(0.135 + 0.012 * (k % 2), -0.48 + k * 0.03) for k in range(24)] + [(0.15, 0.26), (0.15, 0.32), (0.24, 0.48), (0.26, 0.5), (0.26, 0.64), (0.235, 0.65), (0.225, 0.6), (0.06, 0.45)], black, 64), drum((0, 0, 0.58), 0.222, 0.01, paint(0xFFF3CC, 0.2, 0, 16), sides=48), box((0, 0.155, 0.1), (0.07, 0.03, 0.14), paint(0xD0402E, 0.4), 0.01)]
    place(torch, (1.45, -1.1, 0.27), (0, -90, 52), 1.05)
    spot((1.0, -1.75, 0.3), (-0.6, -3.6, 0.02), 0xFFE9B8, 60, 46)
    mug = lathe([(0, 0.02), (0.2, 0.02), (0.22, 0.05), (0.22, 0.5), (0.205, 0.52), (0.19, 0.5), (0.19, 0.42), (0, 0.42)], paint(0xB03A30, 0.25, kind="varnish"), 64)
    place([mug, tube([(0.21, 0, 0.42), (0.36, 0, 0.4), (0.37, 0, 0.2), (0.21, 0, 0.14)], 0.032, paint(0xB03A30, 0.25, kind="varnish"))], (1.72, 0.35, 0), (0, 0, -30), 1.1)
    lamp((0, -1.4, 1.6), 0x5CFFB8, 20, 0.4)
    camera((1.7, -7.8, 3.4), (0.24, -0.1, 1.02), 49, 0.17)


def founder():
    """The Founder's Coins: a live studio microphone, and the little stick that holds the signature."""
    dim(0x3E2A66, 0.16)
    box((0, 1.6, -0.1), (14, 7.4, 0.2), paint(0x2A2630, 0.35, kind="varnish"), 0.03)
    foam = paint(0x4A3480, 0.95, kind="cloth")
    for i in range(15):
        for k in range(9):
            wedge = skin([[(x, y, z) for x, y in ((-0.45, -0.45), (0.45, -0.45), (0.45, 0.45), (-0.45, 0.45))] for z in (0,)] + [[(-0.45, -0.02, 0.5), (0.45, -0.02, 0.5), (0.45, 0.02, 0.5), (-0.45, 0.02, 0.5)]], foam, smooth=False)
            place([wedge], (-6.3 + i * 0.9, 5.2, k * 0.9), (90, (i + k) % 2 * 90, 0))
    lights([(-2.6 + i * 0.4, 3.4, 0.35 + 0.1 * (i % 3), (0x5CFF9A, 0x5CFF9A, 0xFFC04A, 0xFF4A3A)[(i * 7) % 4], 14) for i in range(14)], 0.05)
    sign = [box((0, 0, 0), (2.0, 0.2, 0.7), paint(INK, 0.4), 0.05), box((0, -0.1, 0), (1.8, 0.04, 0.52), paint(0xE01810, 0.4, 0, 1.6), 0.02), text("ON AIR", 0.42, paint(0xFFE8D8, 0.4, 0, 12), (0, -0.13, -0.15), (90, 0, 0), "CENTER")]
    place(sign, (-2.75, 4.2, 2.75), scale=0.85)
    panel((-3.6, -3.2, 5.0), (0, 0, 1.4), 0xFFE2C4, 520, 1.2)
    panel((4.2, 2.2, 3.6), (0, 0, 1.6), 0xB060FF, 520, 1.4)
    panel((0.6, -6.0, 3.4), (0, 0, 1.8), 0xFFE8DC, 150, 2.2)
    chrome = paint(0xE6E0E8, 0.18, 0.95)
    dark = paint(0x3A3642, 0.4, 0.85)
    around = np.linspace(0, math.tau, 180, endpoint=False)

    def pill(grow=0.0):
        rows = []
        for t in np.linspace(0, math.pi, 60):
            r = (0.56 + grow) * math.sin(t) ** 0.62
            rows.append(np.stack([np.maximum(r, 0.002) * np.cos(around), np.maximum(r, 0.002) * 0.72 * np.sin(around), np.full(180, -(0.88 + grow) * math.copysign(abs(math.cos(t)) ** 0.8, math.cos(t)))], -1))
        return np.stack(rows)

    head = [skin(pill(-0.05), paint(0x1A161E, 0.9)), skin(pill()[:23], chrome)]
    cage = skin(pill()[22:], chrome)
    wires = cage.modifiers.new("wires", "WIREFRAME")
    wires.thickness = 0.016
    head.append(cage)
    grow = pill(0.012)
    head += [skin(np.stack([grow[k] * (1.03, 1.03, 1) + (0, 0, dz) for k, dz in ((22, -0.03), (22, 0.07))]), paint(BRASS, 0.25, 0.95))]
    for a in (0, math.pi / 2, math.pi, -math.pi / 2):
        rib = [(0.585 * math.sin(t) ** 0.62 * math.cos(a), 0.585 * 0.72 * math.sin(t) ** 0.62 * math.sin(a), -0.9 * math.copysign(abs(math.cos(t)) ** 0.8, math.cos(t))) for t in np.linspace(1.35, math.pi - 0.02, 26)]
        head.append(tube(rib, 0.026, chrome))
    head += [box((0, -0.39, -0.36), (0.34, 0.03, 0.16), paint(BRASS, 0.25, 0.95), 0.01), text("SN-1", 0.11, INK, (0, -0.407, -0.4), (90, 0, 0), "CENTER")]
    yoke = [tube([(0.66 * math.sin(a), 0, -0.1 - 0.95 * math.cos(a)) for a in np.linspace(-1.5, 1.5, 30)], 0.045, dark)]
    for side in (-1, 1):
        yoke.append(lathe([(0.0, -0.1), (0.1, -0.1), (0.11, -0.06), (0.11, 0.06), (0.1, 0.1), (0, 0.1)], dark, 40, (0, 90, 0), (side * 0.67, 0, -0.14)))
    place(head, (0, 0, 0), (-8, 0, 0))
    place(head + yoke, (-0.15, 0.25, 2.0), (0, 0, -14), 1.08)
    lathe([(0, 0), (0.78, 0), (0.8, 0.04), (0.78, 0.1), (0.2, 0.17), (0.1, 0.22), (0.065, 0.3), (0.06, 0.95), (0.075, 1.0)], dark, at=(-0.15, 0.25, 0))
    # The signing stick, its cap off beside it.
    shell = paint(0xE0702C, 0.3, kind="varnish")
    stick = [box((0, 0, 0), (0.98, 0.4, 0.17), shell, 0.06), box((0, 0, 0), (0.99, 0.41, 0.012), paint(INK, 0.7), 0.004), box((0.64, 0, 0), (0.36, 0.28, 0.1), paint(STEEL, 0.22, 0.95), 0.008)]
    stick += [box((0.7, y, 0.051), (0.08, 0.07, 0.004), INK, 0) for y in (-0.07, 0.07)]
    stick += [lathe([(0.12, 0.084), (0.12, 0.095), (0.1, 0.1), (0, 0.1)], paint(BRASS, 0.25, 0.95), 4, at=(-0.18, 0, 0)), torus((-0.44, 0, 0.09), 0.035, 0.012, chrome, sides=20), ball((0.24, 0, 0.085), 0.026, paint(0x7FE0FF, 0.4, 0, 16), 2)]
    place(stick, (0.72, -1.25, 0.13), (0, -4, 27), 1.3)
    tube([(0.18, -1.52, 0.2), (-0.1, -1.75, 0.03), (-0.6, -1.6, 0.03), (-0.75, -1.25, 0.03), (-0.45, -1.1, 0.03)], 0.02, paint(0xE8DCC8, 0.9, kind="cloth"))
    tube([(-0.15, 0.6, 0.35), (-0.6, 1.0, 0.05), (-1.6, 0.6, 0.05), (-2.6, 1.2, 0.05), (-4, 0.8, 0.05)], 0.05, paint(0x17151C, 0.6))
    camera((1.5, -7.7, 3.0), (0.0, -0.15, 1.42), 46, 0.17)


def overflow():
    """The Overflow: a strongroom chest that cannot hold what was minted."""
    dim(0x2A5A58, 0.2)
    rng = random.Random(9)
    for i in range(9):
        for k in range(6):
            box((-6 + i * 1.5 + (k % 2) * 0.75, -2.4 + k * 1.5, -0.1), (1.47, 1.47, 0.2), paint(blend(0x5A6E6C, 0x2A3A3C, rng.random() * 0.5), 0.55, kind="stone"), 0.02)
    box((0, 5.2, 3), (16, 0.3, 8), paint(0x3E5E5C, 0.8, kind="plaster"), 0)
    steel, brass = paint(0x8E9AA0, 0.35, 0.9), paint(BRASS, 0.3, 0.9)
    door = [lathe([(0, 0.25), (1.5, 0.25), (1.6, 0.2), (1.62, 0.1), (2.0, 0.08), (2.05, 0.0), (2.05, -0.2)], steel, 128), torus((0, 0, 0.45), 0.75, 0.06, brass)]
    door += [tube([(0.75 * math.cos(a), 0.75 * math.sin(a), 0.45), (0, 0, 0.45)], 0.045, brass, smooth=False) for a in (k * math.tau / 5 for k in range(5))]
    door += [ball((1.82 * math.cos(a), 1.82 * math.sin(a), 0.1), 0.09, steel, 2) for a in (k * math.tau / 16 for k in range(16))]
    place(door, (1.9, 4.9, 2.5), (90, 0, 0), 1.05)
    panel((-3.6, -3.6, 5.6), (0, 0, 0.8), 0xFFE6BC, 900, 1.3)
    panel((4.6, 1.5, 4), (0, 0, 1), 0x5FE0D0, 260, 1.8)
    wood, iron = 0x7A4426, paint(0x4E4A50, 0.42, 0.85)
    chest = []
    for i in range(4):
        for y in (-0.68, 0.68):
            chest.append(box((0, y, 0.2 + i * 0.27), (2.3, 0.1, 0.262), paint(blend(wood, INK, rng.random() * 0.25), 0.5, kind="wood"), 0.012))
        for x in (-1.12, 1.12):
            chest.append(place([box((0, 0, 0), (1.3, 0.08, 0.262), paint(blend(wood, INK, rng.random() * 0.25), 0.5, kind="wood"), 0.012)], (x, 0, 0.2 + i * 0.27), (0, 0, 90))[0])
    chest.append(box((0, 0, 0.1), (2.2, 1.3, 0.08), paint(wood, 0.6, kind="wood"), 0))
    lid = []
    for k in range(7):
        a = math.radians(-78 + k * 26)
        lid += place([box((0, 0, 0), (2.36, 0.33, 0.07), paint(blend(wood, INK, rng.random() * 0.25), 0.5, kind="wood"), 0.012)], (0, 0.7 * math.sin(a), 0.5 * math.cos(a)), (-math.degrees(a), 0, 0))
    for x in (-0.8, 0.8):
        band = [[(x + dx, 0.765 * math.sin(a), 0.56 * math.cos(a)) for a in np.linspace(-1.5, 1.5, 40)] for dx in (-0.1, 0.1)]
        strip = skin(band, iron, closed=False)
        strip.modifiers.new("body", "SOLIDIFY").thickness = 0.03
        lid.append(strip)
        for a in (-1.1, -0.5, 0.1, 0.7, 1.3):
            lid += nail_heads([(x + dx, 0.775 * math.sin(a), 0.57 * math.cos(a)) for dx in (-0.055, 0.055)], (-math.degrees(a), 0, 0), 0.028, iron)
        chest.append(box((x, -0.745, 0.62), (0.2, 0.035, 1.12), iron, 0.008))
        chest += nail_heads([(x + dx, -0.765, z) for dx in (-0.055, 0.055) for z in (0.15, 0.4, 0.65, 0.9, 1.12)], (90, 0, 0), 0.028, iron)
    for x in (-1.13, 1.13):
        chest += [box((x, -0.73, 0.62), (0.16, 0.07, 1.14), iron, 0.01), box((x, -0.73, 0.1), (0.24, 0.16, 0.2), iron, 0.02)]
    chest += [box((0, -0.76, 0.9), (0.42, 0.05, 0.46), brass, 0.02), lathe([(0.06, 0), (0.06, 0.02), (0.045, 0.02), (0.045, -0.01)], iron, 28, (90, 0, 0), (0, -0.785, 0.93)), box((0, -0.788, 0.85), (0.035, 0.01, 0.13), INK, 0)]
    chest += place(lid, (0, 0.98, 1.62), (-72, 0, 0))
    hues = (0x5FA878, 0xE0B040, 0xD8744A, 0x5A94C8)
    for i in range(110):
        a, r = rng.uniform(0, math.tau), math.sqrt(rng.random())
        chest += place(bank_note(rng, hues[i % 4]), (r * 0.98 * math.cos(a), r * 0.52 * math.sin(a), 1.1 + 0.62 * (1 - r * r) * rng.uniform(0.5, 1)), (rng.uniform(-38, 38), rng.uniform(-38, 38), rng.uniform(0, 180)))
    for i in range(5):
        x = (-0.95, -0.62, 0.62, 0.85, 1.05)[i]
        chest += place(bank_note(rng, hues[(i * 3) % 4]), (x, -0.86, 1.14 - 0.12 * (i % 3)), (rng.uniform(50, 80), rng.uniform(-14, 14), rng.uniform(-25, 25)))
    place(chest, (0, 0.35, 0), (0, 0, -13), 1.08)
    for i in range(20):
        place(bank_note(rng, hues[(i + 1) % 4]), (rng.uniform(-2.0, 1.8), rng.uniform(-1.9, -1.2), 0.07 + (i % 5) * 0.03), (rng.uniform(-7, 7), rng.uniform(-7, 7), rng.uniform(0, 180)))
    for i, (x, y, z, turn) in enumerate(((0.9, 1.6, 3.0, 40), (-1.5, 0.4, 2.7, 100), (-0.9, 1.0, 3.4, 10))):
        place(bank_note(rng, hues[i]), (x, y, z), (35 + i * 20, 20 - i * 25, turn))
    camera((1.5, -7.8, 3.7), (0, 0.05, 1.25), 48, 0.16)


def split():
    """The Split: one coin in a museum case, two halves that no longer agree."""
    dim(0x24365E, 0.12)
    box((0, 0.4, -0.3), (5.2, 3.6, 0.6), paint(0x24304E, 0.18, kind="varnish"), 0.03)
    marble = paint(0xD8DCE8, 0.25, kind="stone")
    lathe([(0, 0), (1.75, 0), (1.78, 0.03), (1.75, 0.09), (1.62, 0.12), (1.6, 0.2), (1.56, 0.23), (0, 0.23)], marble, 160, at=(0, 0.1, 0))
    for x in (-3.6, 0, 3.6):
        box((x - 0.4, 7, 2.2), (1.3, 0.2, 2.0), paint((0x4F73C8, 0x3E5AA0, 0x5A86D8)[int(x > 0) + int(x >= 0)], 0.6, 0, 0.5), 0.02)
        lamp((x - 0.4, 6, 4.0), 0x9AB8FF, 60, 0.3)
    lights([(-3.5, 7, 4.6, 0xDCE8FF, 20), (0.8, 7, 4.8, 0xDCE8FF, 20), (4, 7, 4.6, 0xDCE8FF, 20)], 0.12)
    panel((-3.2, -3.0, 5.4), (-0.4, 0, 1.3), 0xFFDCA8, 520, 0.9)
    panel((-1.6, -6.0, 2.2), (-0.4, 0, 1.4), 0xFFD9A0, 95, 2.6)
    panel((3.8, -2.6, 4.4), (0.5, 0, 1.3), 0xA8FFF0, 330, 1.0)
    panel((0, 3.6, 3.8), (0, 0, 1.6), 0xC4D8FF, 380, 1.2)
    rng = random.Random(4)
    tear = [(0.0, 1.0)] + [(0.13 * (1 if i % 2 else -1) * rng.uniform(0.5, 1.15), 1 - i * 2 / 13) for i in range(1, 13)] + [(0.0, -1.0)]
    zs = np.linspace(-1, 1, 160)
    edge = np.interp(zs, [z for _, z in tear][::-1], [x for x, _ in tear][::-1]) + np.array([0.012 * noise.noise(Vector((z * 30, 1, 2))) for z in zs])
    for side, color, rough in ((-1, 0xE8AE3A, 0.26), (1, 0x3E9E8C, 0.5)):
        metal = paint(color, rough, 0.9 if side < 0 else 0.6)
        high = paint(blend(color, CREAM, 0.3), rough * 0.85, 0.9 if side < 0 else 0.6)

        def cut(scale, y0, y1, material):
            """The half inside a circle, between two depths, following the tear."""
            rows = []
            for y in (y0, y1):
                row = []
                for z, x in zip(zs, edge):
                    row.append((x, y, z * scale))
                for z in zs[::-1]:
                    row.append((side * scale * math.sqrt(max(0, 1 - z * z)), y, z * scale))
                rows.append(row)
            return crisp(skin(rows, material, caps=True, smooth=False), 30)

        half = [cut(1.0, -0.13, 0.13, metal)]
        arc = [a for a in np.linspace(-math.pi / 2 + 0.05, math.pi / 2 - 0.05, 90)]
        for y in (-0.135, 0.135):
            half.append(tube([(side * 0.94 * math.cos(a), y, 0.94 * math.sin(a)) for a in arc], 0.05, metal))
        half += [ball((side * 0.8 * math.cos(a), -0.13, 0.8 * math.sin(a)), 0.026, high, 2) for a in arc[4:-3:4]]
        for i, a in enumerate(arc[3::3]):
            half.append(box((side * 1.0 * math.cos(a), 0, 1.0 * math.sin(a)), (0.025, 0.25, 0.02), metal, 0.004, (0, -math.degrees(a) * side, 0)))
        for i in range(9):
            a = math.radians(-76 + i * 19)
            half.append(box((side * 0.61 * math.cos(a), -0.135, 0.61 * math.sin(a)), (0.17 if i % 2 else 0.24, 0.035, 0.035), high, 0.008, (0, -math.degrees(a) * side, 0)))
        gem = [(np.interp(z, zs, edge) + side * 0.02, z) for z in np.linspace(0.42, -0.42, 24)] + [(side * 0.38, 0)]
        half += place([slab(gem, 0.08, high, 0.012)], (0, -0.15, 0))
        half += place([slab([(x * 0.55 + side * 0.055, z * 0.55) for x, z in gem], 0.05, metal, 0.01)], (0, -0.2, 0))
        place(half, (side * 0.3, 0, 1.42), (0, side * 11, 0), 1.18)
        for x in (0.22, 0.72):
            foot = (side * (x + 0.28), -0.02, 0.23)
            reach = 1.42 - 1.18 * math.sqrt(max(0.05, 1 - (x / 1.05) ** 2)) + 0.08
            tube([foot, (foot[0], -0.24, reach * 0.65 + 0.06), (foot[0], -0.22, reach + 0.12)], 0.022, paint(0x2A2A34, 0.3, 0.9))
            tube([foot, (foot[0], 0.24, reach * 0.65 + 0.06), (foot[0], 0.22, reach + 0.12)], 0.022, paint(0x2A2A34, 0.3, 0.9))
    for i in range(16):
        chip = stone((rng.uniform(-0.5, 0.5), rng.uniform(-0.8, -0.15), 0.25), rng.uniform(0.02, 0.06), 0, i, detail=2)
        chip.data.materials[0] = paint((0xE8AE3A, 0x3E9E8C)[i % 2], 0.3, 0.9)
    camera((0.9, -8.2, 2.4), (0, 0, 1.28), 58, 0.2)


def hull(long, wide, high, planking, trim, inside):
    """A clinker-built boat along x, bow to +x, waterline at z = 0: lapped strakes, ribs, thwarts and a rubbing rail."""
    stations = np.linspace(0, 1, 70)

    def beam(t):
        return wide / 2 * (1 - np.maximum(0, (t - 0.42) / 0.58) ** 2.3) * (0.82 + 0.18 * np.minimum(1, t / 0.4))

    def sheer(t):
        return high * (0.72 + 0.5 * np.maximum(0, t - 0.45) ** 2 * 2.2 + 0.25 * np.maximum(0, 0.3 - t) ** 2)

    parts, strakes = [], 6
    for side in (-1, 1):
        for k in range(strakes):
            rows = []
            for f, lap in ((k / strakes, 0.022), ((k + 1.12) / strakes, 0.0)):
                f = min(f, 1.0)
                spread = math.sin(min(1, 0.2 + f * 0.85) * math.pi / 2) ** 0.8
                rows.append(np.stack([(stations - 0.5) * long * (1 + 0.05 * f * (stations > 0.5) * (stations - 0.5) * 2), side * (beam(stations) * spread + lap), -0.3 * high + (sheer(stations) + 0.3 * high) * f], -1))
            strake = skin(np.stack(rows), paint(blend(planking, INK, 0.1 * (k % 2)), 0.5, kind="wood"), closed=False)
            strake.modifiers.new("body", "SOLIDIFY").thickness = 0.022
            parts.append(strake)
        rail = [((t - 0.5) * long * (1 + 0.05 * (t > 0.5) * (t - 0.5) * 2), side * (float(beam(t)) + 0.03), float(sheer(t)) + 0.01) for t in np.linspace(0, 1, 26)]
        parts.append(tube(rail, 0.035, paint(trim, 0.45, kind="wood")))
        for t in np.linspace(0.08, 0.85, 11):
            parts.append(tube([((t - 0.5) * long, side * float(beam(t)) * s * 0.94, -0.2 * high + (float(sheer(t)) + 0.2 * high) * z) for s, z in ((0.1, 0.05), (0.72, 0.3), (0.93, 0.65), (0.98, 0.96))], 0.018, paint(inside, 0.7, kind="wood")))
    stern = [(y * float(beam(0.0)), -0.3 * high + (float(sheer(0.0)) + 0.3 * high) * z) for y, z in ((-0.35, 0), (0.35, 0), (0.8, 0.35), (0.97, 0.7), (1.0, 1.05), (-1.0, 1.05), (-0.97, 0.7), (-0.8, 0.35))]
    parts += place([slab(stern, 0.05, paint(planking, 0.5, kind="wood"), 0.008)], (-long / 2, 0, 0), (0, 0, 90))
    for t in (0.22, 0.5, 0.74):
        parts.append(box(((t - 0.5) * long, 0, high * 0.52), (0.24, float(beam(t)) * 1.86, 0.045), paint(inside, 0.65, kind="wood"), 0.008))
    floor = [[((t - 0.5) * long, float(beam(t)) * 0.8 * s, 0.09 * high) for s in (-1, 1)] for t in np.linspace(0.02, 0.86, 12)]
    parts.append(skin(floor, paint(inside, 0.75, kind="wood"), closed=False))
    parts.append(tube([(long * 0.5, 0, -0.25 * high), (long * 0.525, 0, high * 0.5), (long * 0.535, 0, high * 1.18)], 0.04, paint(trim, 0.45, kind="wood")))
    return parts


def receipt():
    """The Old Receipt: a co-op boat with the running tab for a sail."""
    daylight(34, 205, 0.09, haze=1.0, clouds=0.55, seed=9)
    sun((48, 0, -34), 0xFFF0D2, 4.2, 0.8)
    sea(0x0A7E86, 0.3, 0.55)
    hill = [[(x, 30 + y, max(-0.4, 3.0 * math.exp(-((x - 5) ** 2) / 26 - y * y / 20) + 0.25 * noise.fractal(Vector((x * 0.5, y * 0.5, 7)), 0.8, 2, 4) - 0.55)) for x in np.linspace(-6, 16, 90)] for y in np.linspace(-9, 9, 60)]
    skin(hill, paint(0x5E8A4A, 0.95, kind="ground"), closed=False)
    box((5, 23.5, -0.2), (14, 5, 0.6), paint(0xE8D0A0, 0.95, kind="ground"), 0.2)
    for i, x in enumerate((1.2, 3.6, 8.4)):
        place(palm_tree(i + 3, 3.4), (x, 23.5, 0), scale=1.0)
    boat = hull(3.3, 1.35, 0.66, 0xD8502E, 0xF2E4C8, 0xB98654)
    spar = paint(0xB88650, 0.5, kind="post")
    boat += [lathe([(0.05, 0), (0.048, 1.5), (0.034, 3.15), (0, 3.18)], spar, 28, at=(0.12, 0, 0.05)), lathe([(0.02, -0.92), (0.034, 0), (0.02, 0.92)], spar, 24, (90, 0, 0), (0.06, 0, 3.0)), lathe([(0.02, -0.86), (0.032, 0), (0.02, 0.86)], spar, 24, (90, 0, 0), (0.06, 0, 0.98))]

    def cloth(u, v, lift=0.0):
        """The paper sail: u across (-1..1), v down from the yard (0..1); it bellies forward."""
        belly = 0.42 * math.sin(v * math.pi) ** 0.8 * (1 - 0.35 * u * u) + 0.012 * math.sin(v * 46)
        return (0.0 + belly * 1.0 + lift, u * 0.8 * (1 - 0.03 * v), 2.97 - v * 1.97)

    columns = np.linspace(-1, 1, 61)
    rows = [[cloth(u, v) for u in columns] for v in np.linspace(0, 1, 60)]
    rows.append([(x, y, z - 0.05 * (i % 4 > 1)) for i, (x, y, z) in enumerate(rows[-1])])
    sail = skin(rows, paint(0xFFFAEC, 0.9, kind="paper"), closed=False)
    boat.append(sail)
    blue, red = paint(0x2A3A6E, 0.8), paint(0xD0342A, 0.8)

    def bar(u0, u1, v, high, ink):
        for lift in (0.014, -0.014):
            boat.append(skin([[cloth(u, v + dv, lift) for u in np.linspace(u0, u1, 10)] for dv in np.linspace(0, high, 4)], ink, closed=False))

    rng = random.Random(6)
    bar(-0.5, 0.5, 0.07, 0.05, blue)
    for i in range(8):
        v = 0.19 + i * 0.066
        bar(-0.84, -0.84 + rng.uniform(0.55, 0.95), v, 0.022, blue)
        bar(0.5, 0.84, v, 0.022, blue)
    for v in (0.15, 0.73):
        for k in range(14):
            bar(-0.84 + k * 0.122, -0.78 + k * 0.122, v, 0.007, blue)
    bar(-0.84, -0.2, 0.79, 0.07, red)
    bar(0.3, 0.84, 0.79, 0.07, red)
    rope = paint(0xE0C898, 0.9, kind="cloth")
    boat += [tube([(0.06, s * 0.9, 3.0), (-1.55, s * 0.5, 0.56)], 0.011, rope, smooth=False) for s in (-1, 1)]
    boat += [tube([(0.06, s * 0.84, 0.98), (-1.2, s * 0.5, 0.6)], 0.011, rope, smooth=False) for s in (-1, 1)]
    boat += [tube([(0.12, 0, 3.15), (1.72, 0, 0.78)], 0.011, rope, smooth=False)]
    for x, y in ((-0.6, -0.72), (0.45, -0.72)):
        boat += [torus((x, y, 0.3), 0.14, 0.05, paint(0x2A2A30, 0.8, kind="leather"), (90, 0, 0)), tube([(x, y, 0.42), (x, y + 0.03, 0.62)], 0.012, rope, smooth=False)]
    boat += [box((-1.05, 0, 0.3), (0.4, 0.5, 0.3), paint(0xC08A50, 0.7, kind="wood"), 0.02)] + [ball((-1.05 + dx, dy, 0.48), 0.09, paint(c, 0.4), 3) for dx, dy, c in ((-0.1, -0.12, 0xE8902A), (0.08, -0.05, 0xE8B02A), (0.0, 0.12, 0xD8542A))]
    place(boat, (0, 0, 0.1), (3, -2, -52), 1.0)
    foam = paint(0xF4FCFA, 0.7)
    for i in range(260):
        t = rng.random()
        side = rng.choice((-1, 1))
        x, y = 1.5 - t * 3.6, side * (0.12 + 0.75 * min(1, t * 1.6)) + rng.gauss(0, 0.05)
        a = math.radians(-52)
        ball((x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), 0.01), rng.uniform(0.008, 0.026), foam, 1, (1.7, 1.2, 0.35))
    camera((1.0, -9.2, 2.6), (0.05, 0, 1.45), 52, 0.35)


def alert():
    """The Last Alert: the Mint's first radio on the watch-room bench, its key still in it."""
    dim(0x5A3A24, 0.16)
    planks(0x9A6E44, 5, 0.95, 14, -2.6, 0.22, 0.55)
    box((0, 3.6, 3), (16, 0.2, 8), paint(0x2E6A70, 0.9, kind="plaster"), 0)
    chart = [leaf_of(4.4, 3.0, 0xE8CFA0, 0.1, 5)]
    chart += [tube([(-1.9 + k * 0.4, 0.5 * math.sin(k * 0.9 + s) + s * 0.6 - 0.4, 0.05) for k in range(10)], 0.025, paint(0x4A7A8A, 0.8)) for s in range(3)] + [torus((0.8, 0.5, 0.05), 0.25, 0.025, paint(0xC03A2A, 0.8))]
    place(chart, (-1.2, 3.4, 2.7), (90, 0, 0))
    lights([(2.6, 3.2, 3.1, 0xFFB050, 22), (3.4, 3.2, 1.0, 0xFF4030, 14), (3.0, 3.2, 1.0, 0x60E080, 10)], 0.13)
    panel((-3.8, -2.6, 4.6), (0, 0, 1), 0xFFD8A0, 460, 1.0)
    panel((3.8, 2.6, 4.0), (0, 0, 1.6), 0xFF7A40, 360, 1.2)
    walnut, brass = 0x6A2E16, paint(BRASS, 0.28, 0.9)

    def arch(half, high, count=60):
        """A cathedral cabinet's outline: straight sides into a round top."""
        points = [(-half, 0)]
        for a in np.linspace(math.pi, 0, count):
            points.append((half * math.cos(a), high - half + half * math.sin(a) ** 0.8))
        return points + [(half, 0)]

    parts = [slab(arch(1.08, 2.35), 0.95, paint(walnut, 0.25, kind="varnish"), 0.05), slab(arch(1.16, 2.43), 0.1, paint(blend(walnut, INK, 0.35), 0.25, kind="varnish"), 0.03), slab(arch(0.96, 2.2), 0.06, paint(blend(walnut, 0xE09050, 0.45), 0.25, kind="varnish"), 0.02)]
    place(parts[1:2], (0, -0.44, 0))
    place(parts[2:3], (0, -0.485, 0.06))
    parts += [box((0, 0, 0.02), (2.5, 1.15, 0.16), paint(blend(walnut, INK, 0.35), 0.25, kind="varnish"), 0.04)]
    grille = [lathe([(0, 0), (0.6, 0), (0.62, 0.02)], paint(0xD8B070, 0.95, kind="cloth"), 80, (90, 0, 0), (0, -0.53, 1.42)), torus((0, -0.53, 1.42), 0.62, 0.045, brass, (90, 0, 0), 80)]
    for i in range(-3, 4):
        x = i * 0.17
        reach = math.sqrt(max(0, 0.6 ** 2 - x * x))
        grille.append(box((x, -0.55, 1.42), (0.045, 0.04, reach * 2), paint(walnut, 0.25, kind="varnish"), 0.012))
    parts += grille
    parts += [box((0, -0.51, 0.6), (1.16, 0.05, 0.38), brass, 0.03), box((0, -0.535, 0.6), (1.04, 0.03, 0.27), paint(0xFFC060, 0.4, 0, 2.6), 0.01), box((0.24, -0.555, 0.6), (0.022, 0.012, 0.25), paint(0xC01E14, 0.4), 0)]
    parts += [box((-0.46 + k * 0.077, -0.553, 0.67), (0.01, 0.005, 0.1 if k % 3 == 0 else 0.05), INK, 0) for k in range(13)]
    parts += [text(str(n), 0.09, INK, (-0.44 + k * 0.22, -0.553, 0.5), (90, 0, 0), "CENTER") for k, n in enumerate((55, 70, 90, 120, 160))]
    knob = [(0.0, 0.2), (0.1, 0.2), (0.12, 0.18), (0.13, 0.05), (0.15, 0.02), (0.15, 0)]
    parts += [lathe(knob, paint(0x2A1612, 0.2, kind="varnish"), 48, (90, 0, 0), (-0.7, -0.5, 0.27)), lathe([(0.17, 0), (0.17, 0.03), (0.14, 0.045), (0, 0.045)], brass, 48, (90, 0, 0), (0.7, -0.5, 0.27))]
    key = [box((0, 0, 0.08), (0.05, 0.04, 0.3), brass, 0.008), torus((0, 0, 0.36), 0.15, 0.036, brass, (0, 90, 0), 40), lathe([(0.05, 0.16), (0.065, 0.18), (0.05, 0.2)], brass, 28)]
    parts += place(key, (0.7, -0.52, 0.27), (62, 0, 38), 1.6)
    tag = [box((0, 0, 0), (0.3, 0.42, 0.012), paint(0xF2E4C4, 0.9), 0.004), torus((0, 0.15, 0.008), 0.028, 0.009, brass, sides=20), text("1", 0.26, 0xA8231C, (0, -0.14, 0.01), align="CENTER")]
    parts += place(tag, (1.02, -1.05, 0.08), (75, 0, 12)) + [tube([(0.98, -0.92, 0.5), (1.0, -1.0, 0.38), (1.02, -1.06, 0.27)], 0.008, 0xC8B080)]
    parts += [lathe([(0.12, 2.32), (0.13, 2.4), (0.09, 2.44), (0.08, 2.48)], brass, 48), ball((0, 0, 2.62), 0.17, paint(0xFF1A0C, 0.2, 0, 2.6), 4, (1, 1, 1.15))]
    parts += [torus((0, 0, 2.5 + k * 0.12), 0.18, 0.014, brass, sides=32) for k in range(2)] + [tube([(0.19 * math.cos(a), 0.19 * math.sin(a), 2.46), (0.2 * math.cos(a), 0.2 * math.sin(a), 2.68), (0, 0, 2.86)], 0.013, brass) for a in (k * math.pi / 2 for k in range(4))]
    place(parts, (-0.05, 0.45, 0.06), (0, 0, 13), 1.0)
    lamp((0, -0.7, 3.4), 0xFF3A24, 45, 0.25)
    lamp((-0.05, -0.75, 0.75), 0xFFB860, 12, 0.2)
    camera((1.6, -7.8, 3.4), (0.05, 0, 1.42), 49, 0.17)


def dust():
    """The Dust: one free coin on somebody's doorstep at first light, trailing glitter."""
    daylight(24, 230, 0.09, haze=1.2, clouds=0.3)
    sun((56, 0, -48), 0xFFE2B8, 3.6, 1.0)
    step = paint(0xB4AAA4, 0.85, kind="stone")
    box((0, 0.1, 0.12), (3.8, 2.2, 0.26), step, 0.05)
    box((0, 0.75, 0.38), (2.9, 1.3, 0.26), step, 0.05)
    rng = random.Random(8)
    for i in range(12):
        for k in range(4):
            stone((-3.4 + i * 0.6 + (k % 2) * 0.3, -2.9 + k * 0.52, -0.14), 0.33, blend(0x8A8890, 0x5A5660, rng.random()), i * 9 + k, (0.95, 0.8, 0.5), 3)
    box((0, -1, -0.12), (14, 6, 0.1), paint(0x5A5048, 0.95, kind="ground"), 0)
    for row in range(26):
        for k in range(15):
            x = -4.2 + k * 0.6 + (row % 2) * 0.3
            z = 0.08 + row * 0.2
            if abs(x) < 1.12 and z < 4.0:
                continue
            box((x, 1.62, z), (0.575, 0.3, 0.175), paint(rng.choice((0xA85A42, 0x9A4E3A, 0xB86A4E, 0x8A4636)), 0.9, kind="stone"), 0.012)
    box((0, 1.7, 2.5), (9, 0.3, 5.2), paint(0xB8A898, 0.95, kind="plaster"), 0)
    frame, door = paint(0xEFE6D6, 0.5, kind="plaster"), paint(0x1F6A86, 0.32, kind="varnish")
    for x in (-0.98, 0.98):
        box((x, 1.42, 2.2), (0.22, 0.34, 3.5), frame, 0.02)
    box((0, 1.42, 4.0), (2.3, 0.38, 0.26), frame, 0.02)
    box((0, 1.5, 2.2), (1.76, 0.1, 3.4), door, 0.01)
    for x in (-0.42, 0.42):
        for z, high in ((1.05, 0.9), (2.7, 1.7)):
            box((x, 1.44, z), (0.66, 0.05, high), door, 0.02)
            box((x, 1.41, z), (0.5, 0.04, high - 0.18), door, 0.03)
    brass = paint(BRASS, 0.25, 0.95)
    lathe([(0.1, 0), (0.1, 0.03), (0.04, 0.05), (0.04, 0.12), (0.1, 0.17), (0.11, 0.23), (0.07, 0.29), (0, 0.3)], brass, 48, (90, 0, 0), (0.7, 1.43, 1.78))
    box((0, 1.4, 1.72), (0.5, 0.03, 0.16), brass, 0.01)
    pot = [lathe([(0, 0), (0.28, 0), (0.38, 0.55), (0.44, 0.56), (0.44, 0.7), (0.38, 0.71), (0.36, 0.6), (0, 0.6)], paint(0xB8603C, 0.85, kind="tile"), 64)]
    pot += place(broadleaf(3, 0x4E7E3A, 1.5, 0.75, 2600), (0, 0, 0.5))
    place(pot, (-1.42, 0.6, 0.5), scale=0.95)
    grass([(rng.uniform(-3, 3), rng.choice((-1.05, 1.42 - 0.02)) + rng.uniform(-0.05, 0.05), 0.0) for _ in range(60)], 0.12, 0x6E8A3E, 3)
    place(pressed_coin(0.86, 0xFFB41E, 0.34), (0.2, -0.2, 1.1), (72, 0, 18))
    place([stone((0, 0, 0), 0.2, 0x8A8480, 3)], (0.12, 0.05, 0.32))
    for i in range(320):
        t = rng.random() ** 0.8
        ball((0.75 + t * 1.15 + rng.gauss(0, 0.1 + 0.2 * t), -0.75 - t * 0.75 + rng.gauss(0, 0.12 + 0.14 * t), 0.36 + t * 1.6 + rng.gauss(0, 0.16)), rng.uniform(0.004, 0.014), paint(0xFFD060, 0.3, 0, rng.choice((6, 12, 20))), 1)
    panel((-2.6, -5.5, 2.6), (0.2, 0, 1.1), 0xFFC868, 480, 2.4)
    camera((1.7, -7.6, 2.9), (0.08, 0, 1.2), 54, 0.25)


def envelope():
    """The Envelope: sealed, and signed on the outside only."""
    dim(0x4A2A4E, 0.16)
    planks(0x4A2820, 5, 1.1, 14, -2.8, 0.22, 0.25)
    box((0.1, -0.4, 0.02), (4.4, 3.0, 0.05), paint(0x6A2A5E, 0.5, kind="leather"), 0.02)
    gold = paint(GOLD, 0.3, 0.9)
    for y in (-1.76, 0.96):
        box((0.1, y, 0.047), (4.1, 0.025, 0.004), gold, 0)
    rng = random.Random(15)
    x = -5.0
    while x < 5:
        wide, high = rng.uniform(0.28, 0.6), rng.uniform(1.9, 2.9)
        tone = rng.choice((0x7A2A34, 0x2A4A5E, 0x6A5A2E, 0x3E2A5A, 0x9A6A3A, 0x2E4A34))
        box((x + wide / 2, 3.6, high / 2), (wide - 0.02, 1.2, high), paint(tone, 0.5, kind="leather"), 0.04)
        for z in (0.25, 0.8):
            box((x + wide / 2, 2.99, high * z), (wide - 0.03, 0.02, 0.05), gold, 0)
        x += wide
    for x, high in ((2.35, 1.5), (-2.6, 0.95)):
        lathe([(0, 0), (0.42, 0), (0.44, 0.05), (0.16, 0.12), (0.12, 0.22), (0.24, 0.3), (0.24, 0.36), (0.17, 0.34)], paint(BRASS, 0.3, 0.9), at=(x, 1.9, 0))
        wax = lathe([(0, 0.3), (0.155, 0.3), (0.15, 0.3 + high * 0.9), (0.165, 0.3 + high), (0.11, 0.28 + high), (0, 0.25 + high)], paint(0xF2E6CC, 0.5, kind="wax"), at=(x, 1.9, 0))
        rough_up(wax, 0.012, 8, high)
        lathe([(0.0, 0), (0.05, 0.05), (0.07, 0.13), (0.045, 0.27), (0.0, 0.44)], paint(0xFFB850, 0.5, 0, 16), 32, at=(x, 1.9, 0.32 + high))
        lamp((x, 1.6, 0.6 + high), 0xFFA850, 110, 0.15)
    panel((-1.9, -5.0, 4.8), (0, 0, 0.8), 0xFFE4C6, 560, 1.8)
    cream = paint(0xF4E4C4, 0.88, kind="paper")
    parts = []
    for y, bulge in ((0.05, 0.03), (-0.05, -0.05)):
        rows = [[(u * 1.35, y + bulge * (1 - u * u) * (1 - (v * 2 - 1) ** 2) + 0.006 * noise.fractal(Vector((u * 2, v * 3, y)), 0.8, 2, 3), (v - 0.5) * 1.84) for u in np.linspace(-1, 1, 50)] for v in np.linspace(0, 1, 40)]
        parts.append(skin(rows, cream, closed=False))
    for part, depth in ((parts[0], 0.012), (parts[1], 0.012)):
        part.modifiers.new("body", "SOLIDIFY").thickness = depth
    parts += [box((0, 0, z), (2.7, 0.09, 0.02), cream, 0.004) for z in (-0.915, 0.915)] + [box((x, 0, 0), (0.02, 0.09, 1.84), cream, 0.004) for x in (-1.345, 1.345)]

    def flap(corners, lift, tone):
        """A folded triangle, tucked and slightly sprung."""
        a, b, tip = corners
        rows = []
        for t in np.linspace(0, 1, 30):
            left, right = np.array(a) * (1 - t) + np.array(tip) * t, np.array(b) * (1 - t) + np.array(tip) * t
            rows.append([(p[0], -0.105 - lift * (0.12 + 0.88 * t) - 0.05 * (1 - (p[0] / 1.35) ** 2) * (1 - (p[1] / 0.92) ** 2), p[1]) for p in (left * (1 - s) + right * s for s in np.linspace(0, 1, 30))])
        part = skin(rows, paint(tone, 0.88, kind="paper"), closed=False)
        part.modifiers.new("body", "SOLIDIFY").thickness = 0.016
        return part

    parts += [flap(((-1.34, 0.91), (-1.34, -0.91), (-0.05, -0.02)), 0.0, 0xEBD8B4), flap(((1.34, -0.91), (1.34, 0.91), (0.05, -0.02)), 0.0, 0xEBD8B4), flap(((-1.33, -0.915), (1.33, -0.915), (0, 0.12)), 0.025, 0xF0DFBC), flap(((1.34, 0.915), (-1.34, 0.915), (0, -0.2)), 0.034, 0xF8EACB)]
    crimson = paint(0xB01420, 0.22, kind="wax")
    edge = [1 + 0.1 * noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, 5))) + 0.05 * noise.noise(Vector((math.cos(a) * 5, math.sin(a) * 5, 1))) for a in (i * math.tau / 120 for i in range(120))]
    blob = skin([[(r * (e if r > 0.3 else 1) * math.cos(i * math.tau / 120), r * (e if r > 0.3 else 1) * math.sin(i * math.tau / 120), z) for i, e in enumerate(edge)] for r, z in ((0.43, 0), (0.46, 0.035), (0.44, 0.085), (0.38, 0.105), (0.325, 0.09), (0.31, 0.05), (0.16, 0.05), (0.001, 0.05))], crimson)
    stamp = [skin([[(r * math.cos(k * math.pi / 2), r * 1.2 * math.sin(k * math.pi / 2), z) for k in range(4)] for r, z in ((0.17, 0.05), (0.15, 0.085), (0.075, 0.085), (0.06, 0.065), (0.001, 0.065))], crimson, smooth=False)]
    stamp += [ball((0.25 * math.cos(a), 0.25 * math.sin(a), 0.055), 0.017, crimson, 2) for a in (k * math.tau / 20 for k in range(20))]
    parts += place([blob, *stamp], (0, -0.2, -0.13), (90, 0, 0), 1.08)
    ink = paint(0x23305E, 0.6)
    sign = scribble(rng, -1.08, -0.4, -0.7, 0.17, ink, 0, 0.008) + [tube([(-1.08, -0.79, 0), (-0.7, -0.82, 0), (-0.35, -0.77, 0)], 0.007, ink)]
    parts += place(sign, (0, -0.19, 0), (90, 0, 0))
    place(parts, (-0.05, 0.05, 1.0), (-17, 0, 9), 1.06)
    box((-0.1, 0.62, 0.4), (1.7, 0.7, 0.72), paint(0x2A4A5E, 0.5, kind="leather"), 0.05, (0, 0, 9))
    barrel = paint(0x1E2A52, 0.15, kind="varnish")
    pen = [lathe([(0, 0.95), (0.07, 0.93), (0.1, 0.8), (0.112, 0.2), (0.112, -0.1), (0.092, -0.34), (0.075, -0.4)], barrel, 56), lathe([(0.115, 0.18), (0.122, 0.2), (0.122, 0.26), (0.115, 0.28)], gold, 56)]
    nib = skin([[(u * w, -0.03 * (1 - u * u) + 0.0, z) for u in np.linspace(-1, 1, 12)] for w, z in ((0.05, -0.38), (0.062, -0.5), (0.04, -0.62), (0.004, -0.74))], gold, closed=False)
    nib.modifiers.new("body", "SOLIDIFY").thickness = 0.008
    pen += [nib, tube([(0, -0.115, 0.85), (0, -0.15, 0.6), (0, -0.125, 0.3)], 0.016, gold)]
    place(pen, (0.3, -1.42, 0.165), (0, 90, 22), 1.05)
    camera((1.1, -7.8, 3.4), (0.02, -0.12, 0.96), 60, 0.18)


def clock():
    """The Clock: a stopwatch left running outside the Mint, on whoever walks out alone."""
    dim(0x2A4470, 0.3)
    rng = random.Random(21)
    for i in range(18):
        for k in range(16):
            stone((-5 + i * 0.6 + (k % 2) * 0.3, -3.2 + k * 0.52, -0.21), 0.345, blend(0x5A6678, 0x343E50, rng.random()), i * 5 + k, (0.98, 0.84, 0.6), 3)
    box((0, 1, -0.2), (16, 12, 0.22), paint(0x1E2836, 0.12), 0)
    pale = paint(0x8E9AB8, 0.8, kind="stone")
    for i in range(6):
        lathe([(0.62, 0), (0.62, 0.3), (0.45, 0.4), (0.42, 5.5)], pale, 40, at=(-5.2 + i * 2.1, 9, 0.6))
    box((0, 10.4, 3), (16, 0.4, 7), paint(0x3A4666, 0.9, kind="stone"), 0)
    for i in range(3):
        box((0, 8.4 + i * 0.4, 0.15 + i * 0.2), (15, 1.2, 0.25), pale, 0.03)
    box((0.05, 10.1, 2.4), (1.3, 0.1, 3.6), paint(0xFFB050, 0.4, 0, 3.0), 0)
    walker = paint(0x10141E, 0.9)
    figure = [lathe([(0, 0), (0.3, 0), (0.24, 0.6), (0.2, 1.1), (0.24, 1.35), (0.1, 1.5), (0.16, 1.66), (0.12, 1.9), (0, 1.98)], walker, 28)]
    place(figure, (2.1, 7.2, 0), scale=1.15)
    for x, y in ((-2.7, 6.0), (4.0, 7.0)):
        lathe([(0.12, 0), (0.05, 0.4), (0.04, 3.2)], walker, 20, at=(x, y, 0))
        ball((x, y, 3.4), 0.24, paint(0xFFC46A, 0.4, 0, 18), 3)
        lamp((x, y - 0.4, 3.3), 0xFFB050, 260, 0.3)
    panel((-3.4, -3.0, 5.2), (0, 0, 1.4), 0xFFD2A0, 480, 1.0)
    panel((4.0, 1.8, 3.6), (0, 0, 1.4), 0x70A8FF, 520, 1.2)
    panel((-0.5, -6.5, 4.6), (0, 0, 1.4), 0xFFE2B8, 260, 3.0)
    brass, bright = paint(0xDCA23C, 0.24, 0.95), paint(0xF0C870, 0.2, 0.95)
    parts = [lathe([(0, -0.24), (0.7, -0.23), (0.98, -0.16), (1.1, -0.04), (1.12, 0.02), (1.1, 0.1), (1.12, 0.12), (1.12, 0.17), (1.08, 0.21), (0.99, 0.21), (0.96, 0.15), (0.96, 0.1)], brass, 180, (90, 0, 0))]
    parts.append(lathe([(0, 0.1), (0.965, 0.1)], paint(0xF8F0DC, 0.5, kind="paper"), 120, (90, 0, 0)))
    ink, red = paint(0x1E1A28, 0.6), paint(0xC8281E, 0.4)
    for i in range(60):
        a = i * math.tau / 60
        major = i % 5 == 0
        long = 0.12 if major else 0.055
        parts.append(box(((0.92 - long / 2) * math.sin(a), -0.103, (0.92 - long / 2) * math.cos(a)), (0.028 if major else 0.01, 0.006, long), ink, 0, (0, math.degrees(a), 0)))
    for i in range(12):
        a = i * math.tau / 12
        parts.append(text(str(i * 5 or 60), 0.17, ink, (0.68 * math.sin(a), -0.106, 0.68 * math.cos(a) - 0.06), (90, 0, 0), "CENTER"))
    sweep = [(0, 0)] + [(0.55 * math.sin(a), 0.55 * math.cos(a)) for a in np.linspace(0, math.radians(130), 30)]
    parts += place([slab(sweep, 0.004, paint(0xE8674E, 0.7))], (0, -0.104, 0))
    parts += [torus((0, -0.106, -0.36), 0.2, 0.006, ink, (90, 0, 0), 48), box((0.03, -0.11, -0.31), (0.012, 0.006, 0.15), ink, 0, (0, 30, 0))]
    hand = [slab([(-0.035, -0.22), (0.035, -0.22), (0.018, 0.0), (0.012, 0.84), (0, 0.88), (-0.012, 0.84), (-0.018, 0)], 0.014, red, 0.002)]
    parts += place(hand, (0, -0.135, 0), (0, 130, 0)) + [lathe([(0.07, 0.1), (0.07, 0.15), (0.05, 0.165), (0, 0.17)], bright, 40, (90, 0, 0))]
    crown = [(0.09, 1.08), (0.09, 1.2), (0.13, 1.22), (0.13, 1.26), (0.09, 1.27), (0.09, 1.32)]
    parts += [lathe(crown, brass, 48), crisp(skin([[((r + 0.012 * (i % 2)) * math.cos(i * math.tau / 72), (r + 0.012 * (i % 2)) * math.sin(i * math.tau / 72), z) for i in range(72)] for r, z in ((0.17, 1.32), (0.19, 1.34), (0.19, 1.5), (0.16, 1.54), (0.001, 1.56))], bright))]
    parts += [torus((0, 0, 1.34), 0.34, 0.036, brass, (90, 0, 0), 60)]
    pusher = [lathe([(0.055, 1.08), (0.055, 1.24), (0.1, 1.25), (0.1, 1.33), (0.07, 1.36), (0, 1.36)], red, 40), lathe([(0.08, 1.08), (0.08, 1.14), (0.06, 1.15)], brass, 40)]
    parts += place(pusher, turn=(0, 40, 0))
    place(parts, (0, 0.1, 1.2), (-13, 0, 13), 1.12)
    stone((0.15, 0.95, 0.32), 0.72, 0x6A7488, 9)
    link = [Vector(p) for p in ((1.0, 0.9, 0.07), (1.5, 0.3, 0.07), (1.6, -0.5, 0.07), (1.35, -1.05, 0.07), (0.8, -1.4, 0.06), (0.0, -1.45, 0.06), (-0.7, -1.2, 0.06), (-1.3, -1.5, 0.06))]
    run = []
    for a, b in zip(link, link[1:]):
        n = max(2, round((b - a).length / 0.11))
        run += [(a.lerp(b, k / n), (b - a).normalized()) for k in range(n)]
    for i, (p, way) in enumerate(run):
        loop = tube([(0.075 * math.cos(t), 0.042 * math.sin(t), 0) for t in (k * math.tau / 14 for k in range(14))], 0.014, bright, closed=True)
        frame = way.to_track_quat("X", "Z").to_matrix().to_4x4()
        loop.matrix_world = frame @ loop.matrix_world
        place([loop], tuple(p))
    camera((1.0, -8.0, 2.7), (0.08, 0, 1.3), 52, 0.19)


def book():
    """The Little Book: every letter read out from a small red book, in the reading room's window light."""
    dim(0x6A4A2A, 0.2)
    planks(0x8A5A32, 5, 1.0, 14, -2.6, 0.22, 0.4)
    box((0, 5.0, 3), (16, 0.2, 9), paint(0xB88A4E, 0.9, kind="plaster"), 0)
    for x in (-2.0, -0.7, 0.6):
        for z in (1.6, 2.9, 4.2):
            box((x, 4.85, z), (1.12, 0.04, 1.14), paint(0xFFE4A8, 0.4, 0, 2.6), 0)
    rng = random.Random(18)
    x = 1.7
    while x < 6:
        wide = rng.uniform(0.25, 0.45)
        box((x, 4.2, 1.5), (wide - 0.02, 0.9, rng.uniform(2.2, 3.0)), paint(rng.choice((0x4A6A4A, 0x7A4A2A, 0x3A4A6A, 0x9A7A3A)), 0.6, kind="leather"), 0.04)
        x += wide
    panel((-4.2, 0.4, 4.8), (0, 0, 0.6), 0xFFD898, 760, 0.8)
    panel((3.2, -4.4, 4.2), (0, 0, 0.6), 0xFFE8D0, 130, 2.5)
    cover = paint(0xA81A22, 0.38, kind="leather")
    gold, page = paint(GOLD, 0.3, 0.9), paint(0xF8ECD0, 0.92, kind="paper")
    parts = []

    def rise(t, k=0.0):
        """How the open pages arch away from the spine; t runs 0 at the gutter to 1 at the edge."""
        return 0.07 + (0.3 - k) * math.sin(min(1.0, t * 1.55 + 0.05) * math.pi * 0.52) * (1 - 0.42 * t)

    for side in (-1, 1):
        parts += place([box((side * 0.79, 0, 0), (1.5, 2.12, 0.07), cover, 0.025)], turn=(0, -side * 5, 0))
        for s in (-1, 1):
            corner = [(side * 1.53, s * 1.05), (side * 1.24, s * 1.05), (side * 1.53, s * 0.76)]
            plate = skin([[(x_, y_, z) for x_, y_ in corner] for z in (-0.045, 0.045)], gold, caps=True, smooth=False)
            parts += place([plate], turn=(0, -side * 5, 0))
        for k in range(9):
            sink = k * 0.028
            rows = [[(side * (0.01 + t * (1.38 + 0.012 * k)), y * 0.97 + 0.004 * math.sin(k * 3 + t * 5), rise(t, sink) - sink * 0.3) for t in np.linspace(0, 1, 40)] for y in np.linspace(-1, 1, 6)]
            leaf = skin(rows, page, closed=False)
            leaf.modifiers.new("body", "SOLIDIFY").thickness = 0.02
            parts.append(leaf)
        ink = paint(0x2E2230, 0.7)
        for i in range(9):
            y = 0.62 - i * 0.175
            for line in scribble(rng, 0.0, 1.0 if i % 4 != 3 else 0.6, y, 0.085, ink, 0, 0.005):
                for point in line.data.splines[0].points:
                    t = 0.13 + point.co.x * 0.75 if side > 0 else 0.9 - point.co.x * 0.75
                    point.co.x = side * (0.01 + t * 1.38)
                    point.co.z = rise(t) + 0.0115
                parts.append(line)
        t = 0.5
        parts += place(pressed_mark(gold if side < 0 else cover), (side * 0.7, 0.8, rise(t) + 0.012), (0, side * 3, 0))
    ribbon = [[(0.02 + 0.05 * u + 0.02 * math.sin(v * 5), 0.95 - v * 2.5, 0.12 + 0.03 * math.sin(v * 9) if v < 0.8 else 0.12 - (v - 0.8) * 1.6) for u in (-1, 0, 1)] for v in np.linspace(0, 1, 50)]
    parts.append(skin(ribbon, paint(0xE0A030, 0.5, kind="cloth"), closed=False))
    place(parts, (-0.15, 0.1, 0.62), (27, 0, 13), 1.1)
    rest = paint(0x5A331C, 0.4, kind="wood")
    place([box((0, 0, 0), (2.6, 0.12, 1.0), rest, 0.03), box((0, 0.35, -0.3), (2.2, 0.7, 0.12), rest, 0.03)], (-0.3, 0.75, 0.5), (0, 0, 13))
    place([box((0, 0, 0), (2.7, 0.2, 0.16), rest, 0.03)], (0.09, -0.98, 0.09), (0, 0, 13))
    pot = [lathe([(0, 0), (0.3, 0), (0.33, 0.04), (0.33, 0.3), (0.27, 0.4), (0.17, 0.44), (0.17, 0.52), (0.2, 0.54), (0.2, 0.58), (0.14, 0.58), (0.14, 0.4), (0, 0.38)], glass(0x6A90A0, 0.05), 80), lathe([(0, 0.03), (0.28, 0.03), (0.28, 0.27), (0, 0.27)], paint(0x141A3A, 0.1), 64)]
    vane = []
    for v in np.linspace(0, 1, 60):
        lean = 0.42 * v ** 1.8
        width = 0.2 * math.sin(min(1, 0.06 + v * 1.0) * math.pi) ** 0.55 if v > 0.16 else 0.006
        vane.append([(lean + width * u * (0.75 if u > 0 else 1.0) + 0.01 * math.sin(v * 70) * abs(u), 0.05 * abs(u) + 0.03 * v, v * 1.75 - 0.14 * abs(u) * (v > 0.16)) for u in np.linspace(-1, 1, 15)])
    feather = skin(vane, paint(0xF4EFE4, 0.8, kind="leaf"), closed=False)
    quill = [feather, tube([(0.42 * v ** 1.8, -0.006 + 0.03 * v, v * 1.75) for v in np.linspace(0, 0.97, 14)], 0.014, paint(0xE8D8B8, 0.5))]
    place(quill, (0.03, 0, 0.12), (4, 8, 12), 1.0)
    place(pot + quill, (1.62, 0.55, 0), scale=1.08)
    camera((0.9, -7.2, 4.8), (0.22, 0.02, 1.0), 43, 0.2)


def pressed_mark(color):
    """The small diamond at the head of a page."""
    return [skin([[(r * math.cos(k * math.pi / 2), r * math.sin(k * math.pi / 2), z) for k in range(4)] for r, z in ((0.075, 0), (0.06, 0.008), (0.001, 0.008))], color, smooth=False)]


# In story order, named after the acts in packages/shared/src/city.
CHAPTERS = {
    "dump": dump,
    "ransom": ransom,
    "insider": insider,
    "founder": founder,
    "overflow": overflow,
    "split": split,
    "receipt": receipt,
    "alert": alert,
    "dust": dust,
    "envelope": envelope,
    "clock": clock,
    "book": book,
}
