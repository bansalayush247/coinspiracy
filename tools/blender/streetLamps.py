"""Bakes the street lamps of the 3D street, a design of its own for each part of the town.

Run: Blender -b --factory-startup --python-exit-code 1 -P tools/blender/streetLamps.py -- [names]

They stand on the origin with their light toward +x, over the road, in the game's tiles. Where each design's lights hang
has to agree with `LAMPS` in apps/client/src/drive/lamps.ts.
"""
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import kit
import sculpt
from worn import STUFF, stuff

TRIANGLES = (6400, 1500, 260)
# Those that stand on the posts of bridges and piers are small.
SMALL = (5600, 1100, 180)
CLEAR = {"glass"}


def turned(profile, material, sides=40, flutes=0, deep=0.0, steps=5):
    """A shape turned on a lathe: radii and heights from below, made round between them; `flutes` are cut along it."""
    profile = np.asarray(profile, float)
    t = np.arange(len(profile))
    fine = np.linspace(0, len(profile) - 1, (len(profile) - 1) * steps + 1) if steps > 1 else t
    r, z = np.interp(fine, t, profile[:, 0]), np.interp(fine, t, profile[:, 1])
    a = np.arange(sides) / sides * math.tau
    cut = 1 - deep * np.abs(np.sin(a * flutes / 2)) ** 0.7 if flutes else np.ones(sides)
    return kit.skin(np.stack([np.stack([k * cut * np.cos(a), k * cut * np.sin(a), np.full(sides, h)], -1) for k, h in zip(r, z)]), material)


def turned_sharp(profile, material, sides=40):
    """The same with an edge at every step, as cast iron has."""
    parts = []
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        parts.append(turned([(r0, z0), (r1, z1)], material, sides, steps=1))
    return parts


def moulding(steps, z, material, sides=40):
    """Rounded rings one on another: how far out each reaches and how high it is."""
    parts = []
    for reach, high in steps:
        a = np.linspace(-math.pi / 2, math.pi / 2, 7)
        parts.append(turned([(reach - high * 0.45 * (1 - math.cos(b)), z + high * (0.5 + 0.5 * math.sin(b))) for b in a], material, sides, steps=1))
        parts.append(kit.drum((0, 0, z + high / 2), reach * 0.9, high, material, sides=sides))
        z += high
    return parts, z


def curve(points, steps=8):
    """Points on a smooth line through others."""
    points = np.asarray(points, float)
    out = []
    for i in range(len(points) - 1):
        p0, p1, p2, p3 = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, len(points) - 1)]
        for t in np.linspace(0, 1, steps, endpoint=False):
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    return np.array([*out, points[-1]])


def scroll(at, start, turns, reach, side):
    """A flat spiral in x and z about a point, as smiths bend iron."""
    t = np.linspace(0, 1, 34)
    a = start + side * turns * math.tau * t
    r = reach * (1 - 0.86 * t)
    return np.stack([at[0] + r * np.cos(a), np.full_like(t, at[1]), at[2] + r * np.sin(a)], -1)


def lantern():
    """Old iron: a fluted column with a ladder bar and a four-sided glass lantern."""
    iron, brass, glass, flame = stuff("iron"), stuff("brass", metal=1.0), stuff("glass"), stuff("flame")
    parts = [kit.loft([kit.ring(r, z, 8, start=math.pi / 8) for r, z in ((0.118, -0.05), (0.118, 0.04), (0.1, 0.055), (0.1, 0.16), (0.108, 0.17), (0.108, 0.19), (0.078, 0.21))], iron, 0.004)]
    # A leafed bell stands on the plinth.
    parts.append(turned([(0.078, 0.2), (0.084, 0.24), (0.074, 0.3), (0.054, 0.38), (0.046, 0.45), (0.05, 0.47)], iron, 48, flutes=8, deep=0.12))
    rings, z = moulding(((0.056, 0.018), (0.048, 0.014), (0.053, 0.012)), 0.465, iron)
    parts += rings + [turned([(0.041, z), (0.036, 0.9), (0.03, 1.5)], iron, 60, flutes=12, deep=0.13, steps=2)]
    rings, _ = moulding(((0.044, 0.014), (0.036, 0.01)), 0.96, iron)
    parts += rings
    rings, z = moulding(((0.04, 0.014), (0.05, 0.02), (0.038, 0.012)), 1.5, iron)
    parts += rings + [turned([(0.034, z), (0.028, 1.58), (0.03, 1.6), (0.02, 1.64)], iron, 28)]
    # The bar a ladder was once leant on.
    parts.append(kit.tube([(0, y, 1.475) for y in (-0.15, -0.05, 0.05, 0.15)], 0.0085, iron))
    parts += [kit.ball((0, y, 1.475), 0.0165, iron, 3) for y in (-0.156, 0.156)]
    low, high, wide = 1.665, 1.935, (0.068, 0.118)
    corner = [(math.cos(a) * math.sqrt(2), math.sin(a) * math.sqrt(2)) for a in (math.pi / 4 + k * math.pi / 2 for k in range(4))]
    for x, y in corner:
        parts.append(kit.tube(curve([(0.01 * x, 0.01 * y, 1.6), (0.045 * x, 0.045 * y, 1.6), (0.062 * x, 0.062 * y, 1.632), (wide[0] * x, wide[0] * y, low)]), 0.0062, iron))
        parts.append(kit.tube([(wide[0] * x, wide[0] * y, low), (wide[1] * x, wide[1] * y, high)], 0.0072, iron, smooth=False))
        parts.append(kit.ball((wide[1] * x * 1.05, wide[1] * y * 1.05, high + 0.03), 0.0115, brass, 2))
    for k, z in ((wide[0], low), (wide[1], high)):
        parts.append(kit.tube([(k * x, k * y, z) for x, y in corner], 0.009, iron, closed=True, smooth=False))
    for i in range(4):
        (x0, y0), (x1, y1) = corner[i], corner[(i + 1) % 4]
        a, b, c, d = ((x0 * wide[0], y0 * wide[0], low), (x1 * wide[0], y1 * wide[0], low), (x1 * wide[1], y1 * wide[1], high), (x0 * wide[1], y0 * wide[1], high))
        inset = lambda p: (p[0] * 0.975, p[1] * 0.975, p[2])
        parts.append(kit.solid([inset(p) for p in (a, b, c, d)], [(0, 1, 2, 3)], glass))
        # One bar down the middle of every pane.
        middle = [tuple((np.array(p) + q) / 2) for p, q in ((a, b), (d, c))]
        parts.append(kit.tube(middle, 0.0036, iron, smooth=False))
    roof = [(0.128, high + 0.004), (0.134, high + 0.014), (0.116, high + 0.04), (0.084, high + 0.075), (0.056, high + 0.095), (0.05, high + 0.1), (0.05, high + 0.128), (0.066, high + 0.134), (0.04, high + 0.158), (0.012, high + 0.172)]
    square = [np.array(corner[i]) * (1 - t) + np.array(corner[(i + 1) % 4]) * t for i in range(4) for t in np.linspace(0, 1, 6, endpoint=False)]
    parts.append(kit.skin(np.array([[(x * r, y * r, z) for x, y in square] for r, z in roof]), iron, smooth=False))
    parts.append(kit.skin(np.array([[(x * r, y * r, high + 0.003) for x, y in square] for r in (0.128, 0.004)]), iron, smooth=False))
    parts += [turned([(0.007, high + 0.165), (0.016, high + 0.182), (0.012, high + 0.2), (0.003, high + 0.225)], brass, 18)]
    parts += [kit.drum((0, 0, 1.7), 0.014, 0.06, brass, sides=16), turned([(0.004, 1.725), (0.021, 1.75), (0.027, 1.79), (0.021, 1.835), (0.004, 1.86)], flame, 20)]
    return parts


def globes():
    """For squares and avenues: a column with three opal globes on scrolled arms."""
    iron, brass, opal = stuff("iron"), stuff("brass", metal=1.0), stuff("opal")
    rings, z = moulding(((0.13, 0.05), (0.112, 0.03), (0.095, 0.018)), 0.0, iron, 48)
    parts = [kit.drum((0, 0, -0.02), 0.14, 0.06, iron, sides=48, bevel=0.006), *rings]
    # A vase, gadrooned round its foot, and the column out of it.
    parts.append(turned([(0.07, z), (0.088, z + 0.05), (0.092, z + 0.1), (0.076, z + 0.17), (0.05, z + 0.23), (0.044, z + 0.26)], iron, 64, flutes=16, deep=0.1))
    rings, z = moulding(((0.055, 0.02), (0.046, 0.012)), z + 0.255, iron, 40)
    parts += rings + [turned([(0.037, z), (0.04, 0.6), (0.034, 1.05), (0.027, 1.58)], iron, 40, steps=3)]
    for high in (0.62, 1.12):
        rings, _ = moulding(((0.05, 0.012), (0.044, 0.01)), high, brass if high > 1 else iron, 36)
        parts += rings
    rings, z = moulding(((0.042, 0.014), (0.054, 0.022), (0.04, 0.012)), 1.57, iron, 36)
    parts += rings + [turned([(0.034, z), (0.026, 1.7), (0.022, 1.86), (0.03, 1.885)], iron, 28)]
    for side in (-1, 1):
        # Each arm leaves low, swings out and comes up under its globe.
        arm = curve([(0, side * 0.02, 1.625), (0, side * 0.13, 1.585), (0, side * 0.235, 1.62), (0, side * 0.27, 1.7), (0, side * 0.27, 1.755)])
        parts.append(kit.tube(arm, 0.0125, iron))
        for at, start, reach, turn in (((0.115, 0, 1.655), -1.9, 0.052, 1), ((0.19, 0, 1.672), 3.9, 0.036, -1)):
            curl = scroll(at, start, 1.35, reach, turn)
            parts.append(kit.tube([(0, side * x, h) for x, _, h in curl], 0.0068, iron))
        parts += kit.place([turned([(0.012, 0), (0.03, 0.014), (0.042, 0.034), (0.046, 0.05), (0.036, 0.056)], brass, 28), kit.ball((0, 0, 0.128), 0.0935, opal, 4), turned([(0.018, 0.216), (0.02, 0.224), (0.008, 0.236), (0.003, 0.252)], brass, 16)], (0, side * 0.27, 1.75))
    parts += kit.place([turned([(0.012, 0), (0.034, 0.014), (0.048, 0.036), (0.052, 0.054), (0.04, 0.06)], brass, 28), kit.ball((0, 0, 0.142), 0.106, opal, 4), turned([(0.02, 0.242), (0.023, 0.25), (0.009, 0.264), (0.003, 0.284)], brass, 16)], (0, 0, 1.88))
    return parts


def slim():
    """New and plain: a tapering steel mast, bent over into a flat head."""
    steel, dark, lens = stuff("iron"), stuff("dark"), stuff("lens")
    parts = [kit.box((0, 0, 0.006), (0.2, 0.2, 0.03), steel, 0.005), turned([(0.075, 0.02), (0.07, 0.06), (0.05, 0.075), (0.043, 0.08)], steel, 36, steps=2)]
    parts += [kit.drum((x, y, 0.03), 0.012, 0.02, dark, sides=6) for x in (-0.076, 0.076) for y in (-0.076, 0.076)]
    line = curve([(0, 0, 0.06), (0, 0, 0.7), (0, 0, 1.4), (0, 0, 1.82), (0.02, 0, 1.99), (0.1, 0, 2.09), (0.24, 0, 2.13), (0.38, 0, 2.145)], 9)
    way = np.gradient(line, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]) / 2.5
    a = np.arange(28) / 28 * math.tau
    rows = []
    for p, w, t in zip(line, way, run):
        up = np.array((-w[2], 0, w[0]))
        # Round below, and broader than high where it becomes the arm.
        flat = min(1, max(0, (t - 0.7) / 0.25))
        r = 0.04 - 0.02 * t
        rows.append(p + (r * (1 - 0.35 * flat) * np.cos(a))[:, None] * up + (r * (1 + 0.35 * flat) * np.sin(a))[:, None] * np.array((0, 1.0, 0)))
    parts.append(kit.skin(np.stack(rows), steel, caps=True))
    head = []
    for x, wide, thick in ((0.33, 0.02, 0.012), (0.345, 0.045, 0.019), (0.4, 0.068, 0.0235), (0.55, 0.074, 0.022), (0.68, 0.066, 0.016), (0.715, 0.05, 0.01)):
        head.append([(x, wide * math.copysign(abs(math.cos(b)) ** 0.5, math.cos(b)), 2.145 + 0.04 * (x - 0.33) + thick * math.copysign(abs(math.sin(b)) ** 0.7, math.sin(b))) for b in a])
    parts.append(kit.skin(np.array(head), steel, caps=True))
    # Fins to cool it on top, and the lit panel with its little lenses below.
    parts += [kit.box((0.5, y, 2.178), (0.2, 0.0035, 0.018), dark, 0.0) for y in np.linspace(-0.042, 0.042, 9)]
    lights = [kit.box((0.53, 0, 2.1275), (0.27, 0.112, 0.008), dark, 0.002), kit.box((0.53, 0, 2.1235), (0.25, 0.094, 0.005), lens, 0.001)]
    lights += [kit.ball((x, y, 2.1205), 0.0088, lens, 2, (1, 1, 0.6)) for x in np.linspace(0.425, 0.635, 8) for y in (-0.033, -0.011, 0.011, 0.033)]
    parts += lights
    # The door to its fuses, a band with its number, and a clamp for banners.
    door = [[(0.0405 * math.cos(b), 0.0405 * math.sin(b), z) for b in np.linspace(-0.55, 0.55, 8) + math.pi] for z in (0.42, 0.66)]
    parts += [kit.skin(np.array(door), dark, closed=False), kit.torus((0, 0, 0.95), 0.0365, 0.0045, dark, sides=28), kit.torus((0, 0, 1.0), 0.036, 0.0045, dark, sides=28), kit.box((0.041, 0, 1.12), (0.004, 0.04, 0.066), dark, 0.001)]
    return parts


def swan():
    """For yards and quays: a galvanised pipe bent over like a swan's neck, with an enamelled shade and a caged bulb."""
    pipe, enamel, inside, bulb, dark = stuff("iron"), stuff("enamel"), stuff("inside"), stuff("flame"), stuff("dark")
    parts = [kit.drum((0, 0, 0.0), 0.12, 0.12, dark, 0.105, 28, 0.012), kit.box((0, 0, 0.07), (0.17, 0.17, 0.018), pipe, 0.003)]
    parts += [kit.drum((x, y, 0.09), 0.0115, 0.024, pipe, sides=6) for x in (-0.062, 0.062) for y in (-0.062, 0.062)]
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        parts.append(kit.solid([(c * 0.03 - s * w, s * 0.03 + c * w, 0.078) for w in (-0.003, 0.003)] + [(c * 0.085 - s * w, s * 0.085 + c * w, 0.078) for w in (-0.003, 0.003)] + [(c * 0.03 - s * w, s * 0.03 + c * w, 0.18) for w in (-0.003, 0.003)], [(0, 2, 4), (1, 5, 3), (2, 3, 5, 4), (0, 1, 3, 2), (0, 4, 5, 1)], pipe))
    neck = curve([(0, 0, 0.07), (0, 0, 0.8), (0, 0, 1.5), (0, 0, 1.84), (0.045, 0, 2.03), (0.19, 0, 2.115), (0.35, 0, 2.06), (0.42, 0, 1.955)], 10)
    parts.append(kit.tube(neck, 0.0305, pipe))
    parts += [kit.drum((0, 0, z), 0.039, 0.05, pipe, sides=28, bevel=0.005) for z in (0.95, 1.7)]
    # Where the neck is stayed to the post.
    parts.append(kit.tube(curve([(0.02, 0, 1.6), (0.12, 0, 1.76), (0.2, 0, 1.95), (0.215, 0, 2.09)]), 0.0085, pipe))
    # A switch box with its cable up the pipe.
    parts += [kit.box((-0.052, 0, 1.12), (0.05, 0.1, 0.15), dark, 0.006), kit.box((-0.079, 0, 1.13), (0.006, 0.07, 0.09), enamel, 0.002), kit.tube([(-0.05, 0.02, 1.19), (-0.042, 0.018, 1.3), (-0.036, 0.012, 1.5), (-0.036, 0.0, 1.72)], 0.0065, dark)]
    shade = [(0.03, 0.02), (0.042, 0.0), (0.05, -0.035), (0.09, -0.065), (0.15, -0.092), (0.182, -0.118), (0.186, -0.126)]
    under = [(0.182, -0.126), (0.176, -0.117), (0.145, -0.087), (0.086, -0.058), (0.04, -0.034), (0.004, -0.03)]
    head = [turned([(r, z) for r, z in shade[::-1]], enamel, 48, steps=3), turned(under, inside, 48, steps=3), kit.torus((0, 0, -0.126), 0.184, 0.0042, inside, sides=48)]
    head += [kit.drum((0, 0, 0.022), 0.036, 0.03, pipe, sides=24, bevel=0.004), turned([(0.004, -0.148), (0.026, -0.138), (0.036, -0.112), (0.03, -0.08), (0.018, -0.055), (0.018, -0.03)], bulb, 24)]
    for i in range(6):
        a = i / 6 * math.tau
        head.append(kit.tube([(r * math.cos(a), r * math.sin(a), z) for r, z in ((0.046, -0.05), (0.052, -0.1), (0.046, -0.148), (0.016, -0.168), (0.0, -0.17))], 0.0028, dark))
    head += [kit.torus((0, 0, z), r, 0.0028, dark, sides=24) for r, z in ((0.0515, -0.09), (0.05, -0.125))]
    parts += kit.place(head, (0.435, 0, 1.93), (0, -9, 0))
    return parts


def bridge():
    """On the stone posts of a bridge: a short baluster with a six-sided lantern under a domed roof."""
    iron, brass, glass, flame = stuff("iron"), stuff("brass", metal=1.0), stuff("glass"), stuff("flame")
    parts = [kit.box((0, 0, 0.006), (0.176, 0.176, 0.024), iron, 0.004)]
    parts += [kit.drum((x, y, 0.021), 0.0095, 0.012, iron, sides=6) for x in (-0.068, 0.068) for y in (-0.068, 0.068)]
    parts.append(turned([(0.064, 0.016), (0.066, 0.03), (0.05, 0.045), (0.038, 0.06), (0.05, 0.09), (0.053, 0.115), (0.042, 0.155), (0.026, 0.19), (0.021, 0.225), (0.02, 0.26)], iron, 72, flutes=12, deep=0.07, steps=4))
    for steps, z in ((((0.032, 0.011), (0.027, 0.008)), 0.186), (((0.027, 0.009), (0.036, 0.013), (0.026, 0.008)), 0.256)):
        rings, _ = moulding(steps, z, iron, 28)
        parts += rings
    low, high, wide = 0.335, 0.482, (0.047, 0.082)
    corner = [(math.cos(k * math.pi / 3), math.sin(k * math.pi / 3)) for k in range(6)]
    parts.append(turned([(0.012, 0.28), (0.02, 0.292), (0.034, 0.312), (0.046, 0.328), (0.05, low)], iron, 24, steps=2))
    for x, y in corner:
        parts.append(kit.tube([(wide[0] * x, wide[0] * y, low), (wide[1] * x, wide[1] * y, high)], 0.0046, iron, smooth=False))
        parts.append(kit.tube(curve([(wide[1] * x, wide[1] * y, high), (0.096 * x, 0.096 * y, high + 0.012), (0.1 * x, 0.1 * y, high + 0.026), (0.093 * x, 0.093 * y, high + 0.032)], 5), 0.0036, brass))
    for k, z in ((wide[0], low), (wide[1], high)):
        parts.append(kit.tube([(k * x, k * y, z) for x, y in corner], 0.0062, iron, closed=True, smooth=False))
    for (x0, y0), (x1, y1) in zip(corner, corner[1:] + corner[:1]):
        parts.append(kit.solid([(x0 * wide[0] * 0.975, y0 * wide[0] * 0.975, low), (x1 * wide[0] * 0.975, y1 * wide[0] * 0.975, low), (x1 * wide[1] * 0.975, y1 * wide[1] * 0.975, high), (x0 * wide[1] * 0.975, y0 * wide[1] * 0.975, high)], [(0, 1, 2, 3)], glass))
    roof = [(0.092, high + 0.002), (0.095, high + 0.01), (0.086, high + 0.03), (0.07, high + 0.056), (0.048, high + 0.076), (0.03, high + 0.084), (0.03, high + 0.104), (0.041, high + 0.108), (0.026, high + 0.124), (0.008, high + 0.134)]
    parts.append(kit.skin(np.array([[(x * r, y * r, z) for x, y in corner] for r, z in roof]), iron, smooth=False))
    parts.append(kit.skin(np.array([[(x * r, y * r, high + 0.001) for x, y in corner] for r in (0.092, 0.003)]), iron, smooth=False))
    parts.append(turned([(0.005, high + 0.128), (0.012, high + 0.142), (0.009, high + 0.156), (0.002, high + 0.18)], brass, 16))
    parts += [kit.drum((0, 0, 0.355), 0.01, 0.04, brass, sides=14), turned([(0.003, 0.372), (0.015, 0.39), (0.019, 0.415), (0.014, 0.444), (0.003, 0.46)], flame, 16)]
    return parts


def pier():
    """On the timber posts of a pier: a ship's storm lantern, screwed down, its globe in a cage of wire."""
    iron, brass, glass, flame = stuff("iron"), stuff("brass", metal=1.0), stuff("glass"), stuff("flame")
    parts = [kit.drum((0, 0, 0.004), 0.05, 0.012, iron, sides=24, bevel=0.002)]
    parts += [kit.box((side * 0.047, 0, -0.018), (0.005, 0.026, 0.056), iron, 0.001) for side in (-1, 1)]
    # The tank with its filler cap and the wheel that turns up the wick.
    parts.append(turned([(0.041, 0.01), (0.046, 0.016), (0.047, 0.044), (0.04, 0.054), (0.026, 0.06), (0.024, 0.074), (0.031, 0.078), (0.031, 0.084)], brass, 32, steps=2))
    parts += [kit.drum((0.03, 0.016, 0.06), 0.0072, 0.014, brass, sides=12), kit.tube([(0, -0.022, 0.068), (0, -0.047, 0.068)], 0.0024, brass), kit.drum((0, -0.049, 0.068), 0.0088, 0.004, brass, sides=14, turn=(90, 0, 0))]
    parts.append(turned([(0.03, 0.084), (0.041, 0.106), (0.044, 0.128), (0.039, 0.154), (0.029, 0.174)], glass, 28, steps=3))
    parts.append(turned([(0.036, 0.17), (0.038, 0.178), (0.028, 0.188), (0.026, 0.206), (0.034, 0.21), (0.032, 0.218), (0.016, 0.23), (0.003, 0.234)], brass, 28, steps=2))
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        parts.append(kit.tube(curve([(r * math.cos(a), r * math.sin(a), z) for r, z in ((0.044, 0.05), (0.052, 0.092), (0.053, 0.13), (0.046, 0.164), (0.034, 0.18))], 5), 0.0024, iron))
    parts += [kit.torus((0, 0, z), r, 0.0024, iron, sides=28) for r, z in ((0.0535, 0.112), (0.051, 0.146))]
    # The side tubes that feed it air, and its handle, fallen to one side.
    for side in (-1, 1):
        parts.append(kit.tube(curve([(side * 0.044, 0, 0.034), (side * 0.064, 0, 0.056), (side * 0.067, 0, 0.12), (side * 0.06, 0, 0.18), (side * 0.03, 0, 0.198)], 6), 0.0052, brass))
    parts.append(kit.tube(curve([(-0.067, 0, 0.15), (-0.066, 0.03, 0.184), (-0.03, 0.058, 0.214), (0.03, 0.058, 0.214), (0.066, 0.03, 0.184), (0.067, 0, 0.15)], 6), 0.0024, iron))
    parts.append(turned([(0.003, 0.088), (0.011, 0.1), (0.014, 0.116), (0.009, 0.14), (0.002, 0.156)], flame, 14))
    return parts


MADE = {"lamp-lantern": lantern, "lamp-globes": globes, "lamp-slim": slim, "lamp-swan": swan, "lamp-bridge": bridge, "lamp-pier": pier}


def main():
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    kit._seat = True
    for name, make in MADE.items():
        if names and name not in names:
            continue
        kit.reset()
        STUFF.clear()
        parts = make()
        pieces = [piece for part in parts for piece in sculpt.grab(part, lambda one: STUFF[one])]
        for piece in pieces:
            piece.clear = piece.slot in CLEAR
        sculpt.bake(name, pieces, SMALL if make in (bridge, pier) else TRIANGLES)


if __name__ == "__main__":
    main()
