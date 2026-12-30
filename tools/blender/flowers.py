"""The flower beds of the city's parks, one planting to each, with its middle at the origin."""
import math

import numpy as np

from kit import ball, blend, paint, skin, solid
from nature import grass, leaves

SOIL, TURF = 0x75573F, 0x8FB85F


class Sheet:
    """Many small thin pieces of one colour, gathered into one mesh."""

    def __init__(self):
        self.verts, self.faces = [], []

    def add(self, corners, *faces):
        n = len(self.verts)
        self.verts += [tuple(c) for c in corners]
        self.faces += [tuple(n + i for i in f) for f in faces]

    def made(self, color, rough=0.5):
        return [solid(self.verts, self.faces, paint(color, rough, kind="leaf"), smooth=True)] if self.faces else []


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-9)


def blade(sheet, root, tip, wide, bow=0.0):
    """A long leaf or a stem from one place to another, widest in its middle and bowed upward."""
    root, tip = np.asarray(root, float), np.asarray(tip, float)
    across = unit(np.cross(tip - root, (0.2, 0.5, 1.0))) * wide
    middle = root + (tip - root) * 0.5 + (0, 0, bow)
    sheet.add([root - across * 0.5, root + across * 0.5, middle + across, middle - across, tip], (0, 1, 2, 3), (3, 2, 4))


def bloom(sheet, at, up, radius, petals, cup=0.2, plump=0.42, turn=0.0):
    """One open flower: a ring of petals round `at`, facing `up`, their tips raised by `cup`."""
    at, up = np.asarray(at, float), unit(up)
    x = unit(np.cross(up, (0.3, 0.9, 0.1)))
    y = np.cross(up, x)
    for i in range(petals):
        a = turn + i * math.tau / petals
        out = x * math.cos(a) + y * math.sin(a)
        side = y * math.cos(a) - x * math.sin(a)
        half = radius * plump
        sheet.add([at + out * radius * 0.1, at + out * radius * 0.62 - side * half + up * radius * cup * 0.4, at + out * radius + up * radius * cup, at + out * radius * 0.62 + side * half + up * radius * cup * 0.4], (0, 1, 2, 3))


def soil(seed, wide=0.44, deep=0.36):
    """A low mound of dug earth with an uneven edge."""
    rng = np.random.default_rng(seed)
    wave = rng.uniform(0, math.tau, 3)
    rows = []
    for t in np.linspace(0.02, 1, 16):
        row = []
        for a in np.linspace(0, math.tau, 56, endpoint=False):
            r = t * (1 + 0.07 * math.sin(3 * a + wave[0]) + 0.05 * math.sin(5 * a + wave[1]) + 0.03 * math.sin(11 * a + wave[2]))
            row.append((wide * r * math.cos(a), deep * r * math.sin(a), 0.05 * (1 - t ** 3) - 0.012 * t + rng.normal(0, 0.0035)))
        rows.append(row)
    # The lawn grows raggedly over the edge.
    edge = [(x * rng.uniform(0.9, 1.03), y * rng.uniform(0.9, 1.03), -0.012) for x, y, _ in rows[-1] for _ in range(4)]
    return [skin(rows, paint(SOIL, 0.95, kind="ground")), grass(edge, 0.042, TURF, seed, 7)]


def spots(rng, count, apart, wide=0.36, deep=0.28):
    """Places in the bed, none closer to another than `apart` unless there is no room left."""
    found = []
    for _ in range(count * 40):
        a, r = rng.uniform(0, math.tau), math.sqrt(rng.uniform(0, 1))
        p = np.array((wide * r * math.cos(a), deep * r * math.sin(a)))
        if all(np.linalg.norm(p - q) > apart for q in found):
            found.append(p)
        if len(found) == count:
            break
    return found


def shrub(rng, at, radius, high, color, count, size=0.026):
    """A leafy mound, darker inside and underneath."""
    light, dark = [], []
    for way in rng.normal(0, 1, (count, 3)):
        way = unit(way)
        way[2] = abs(way[2])
        far = rng.uniform(0.35, 1) ** 0.4
        place = (at[0] + way[0] * radius * far, at[1] + way[1] * radius * far, 0.03 + way[2] * high * far)
        (light if way[2] * far > 0.45 else dark).append((place, tuple(way + (0, 0, 0.4))))
    seed = int(rng.integers(1, 9999))
    return [leaves(light, size, blend(color, 0xC4DC7C, 0.34), seed), leaves(dark, size, blend(color, 0x9CC068, 0.14), seed + 1)]


def lavender(seed):
    rng = np.random.default_rng(seed)
    stems, spikes, tips = Sheet(), [], []
    for x, y in spots(rng, 11, 0.13):
        for _ in range(34):
            a, lean, high = rng.uniform(0, math.tau), rng.uniform(0.01, 0.13), rng.uniform(0.2, 0.31)
            foot, top = np.array((x + rng.normal(0, 0.015), y + rng.normal(0, 0.015), 0.03)), np.array((x + lean * math.cos(a), y + lean * math.sin(a), 0.03 + high * (1 - lean * 1.6)))
            blade(stems, foot, top, 0.0032, 0.012)
            way = unit(top - foot)
            for t in np.linspace(0, 0.075, 9):
                (tips if t > 0.055 else spikes).append((tuple(top + way * t + rng.normal(0, 0.004, 3)), tuple(way + rng.normal(0, 0.7, 3))))
        for _ in range(42):
            a, lean = rng.uniform(0, math.tau), rng.uniform(0.02, 0.1)
            blade(stems, (x, y, 0.03), (x + lean * math.cos(a), y + lean * math.sin(a), rng.uniform(0.07, 0.15)), 0.0055, 0.015)
    return soil(seed) + stems.made(0x8A9A72) + [leaves(spikes, 0.0125, 0x6E54AE, seed, 1.4), leaves(tips, 0.0125, 0x9A82D2, seed + 1, 1.4)]


def tulips(seed):
    rng = np.random.default_rng(seed)
    green, parts = Sheet(), soil(seed)
    colors = [paint(c, 0.42, kind="leaf") for c in (0xC8322E, 0xD9483A, 0xE9B53A)]
    for i, (x, y) in enumerate(spots(rng, 40, 0.072)):
        high = rng.uniform(0.19, 0.27)
        top = np.array((x + rng.normal(0, 0.014), y + rng.normal(0, 0.014), high))
        blade(green, (x, y, 0.03), top, 0.0055)
        for k in range(3):
            a = k * 2.1 + rng.uniform(0, 1)
            blade(green, (x, y, 0.03), (x + 0.075 * math.cos(a), y + 0.075 * math.sin(a), rng.uniform(0.1, 0.17)), 0.014, 0.03)
        # A cup of six petals, its rim dipping between them.
        rows = []
        for t in np.linspace(0, 1, 7):
            r = 0.027 * math.sin(0.35 + t * 1.75) ** 0.8
            rows.append([(top[0] + r * (1 + 0.1 * math.cos(3 * a)) * math.cos(a), top[1] + r * (1 + 0.1 * math.cos(3 * a)) * math.sin(a), top[2] + 0.058 * t + 0.009 * t * t * math.cos(6 * a)) for a in np.linspace(0, math.tau, 24, endpoint=False)])
        parts.append(skin(rows, colors[0 if i % 5 < 2 else 1 if i % 5 < 4 else 2]))
    return parts + green.made(0x5E8C46)


def daisies(seed):
    rng = np.random.default_rng(seed)
    white, green, parts = Sheet(), Sheet(), soil(seed)
    for x, y in spots(rng, 7, 0.17):
        parts += shrub(rng, (x, y), 0.12, 0.11, 0x5C8640, 420, 0.018)
    yolk = paint(0xE8AE2C, 0.7, kind="stone")
    for x, y in spots(rng, 62, 0.045, 0.39, 0.31):
        high, up = rng.uniform(0.14, 0.21), (rng.normal(0, 0.3), rng.normal(0, 0.3) - 0.15, 1)
        blade(green, (x, y, 0.04), (x, y, high), 0.003)
        bloom(white, (x, y, high), up, rng.uniform(0.028, 0.036), 15, 0.08, 0.17, rng.uniform(0, 1))
        parts.append(ball((x, y, high + 0.003), 0.0105, yolk, 2, (1, 1, 0.6)))
    return parts + white.made(0xF4F1E8) + green.made(0x6F9450)


def marigolds(seed):
    rng = np.random.default_rng(seed)
    parts, orange, gold = soil(seed), [], []
    for x, y in spots(rng, 9, 0.15):
        parts += shrub(rng, (x, y), 0.1, 0.13, 0x4C7A38, 420, 0.019)
    for i, (x, y) in enumerate(spots(rng, 46, 0.058, 0.38, 0.3)):
        high = rng.uniform(0.13, 0.19)
        for way in rng.normal(0, 1, (75, 3)):
            way = unit(way)
            way[2] = abs(way[2])
            (orange if i % 3 else gold).append(((x + way[0] * 0.025, y + way[1] * 0.025, high + way[2] * 0.017), tuple(way * 1.5 + (0, 0, 0.3))))
    return parts + [leaves(orange, 0.0105, 0xF58A1E, seed, 1.2), leaves(gold, 0.0105, 0xFFC63C, seed + 1, 1.2)]


def roses(seed):
    rng = np.random.default_rng(seed)
    parts, tones = soil(seed), (Sheet(), Sheet(), Sheet())
    for x, y in spots(rng, 4, 0.26, 0.27, 0.2):
        parts += shrub(rng, (x, y), 0.15, 0.27, 0x3E6A36, 1150, 0.023)
        for _ in range(27):
            way = unit(rng.normal(0, 1, 3) + (0, 0, 0.6))
            way[2] = abs(way[2])
            at = np.array((x, y, 0.04)) + way * (0.162, 0.162, 0.285)
            size = rng.uniform(0.03, 0.041)
            # Whorls of petals, the inner ones closing over the heart.
            for ring, (sheet, cup) in enumerate(zip(tones, (0.25, 0.8, 1.7))):
                bloom(sheet, at + way * 0.004 * ring, way, size * (1 - 0.24 * ring), 6, cup, 0.5, ring * 0.5)
    return parts + tones[0].made(0xF4A9B6) + tones[1].made(0xE67C94) + tones[2].made(0xC74E6C)


def hydrangeas(seed):
    rng = np.random.default_rng(seed)
    parts, heads = soil(seed), {0x6A86CC: Sheet(), 0x8A9ADA: Sheet(), 0xB08AC8: Sheet()}
    for x, y in spots(rng, 3, 0.33, 0.25, 0.16):
        parts += shrub(rng, (x, y), 0.19, 0.23, 0x4A7A3E, 900, 0.036)
        for _ in range(13):
            way = unit(rng.normal(0, 1, 3) + (0, 0, 0.7))
            way[2] = abs(way[2])
            middle = np.array((x, y, 0.05)) + way * (0.18, 0.18, 0.22)
            sheet = list(heads.values())[int(rng.integers(0, 3))]
            for out in rng.normal(0, 1, (95, 3)):
                out = unit(out + way * 0.8)
                bloom(sheet, middle + out * (0.052, 0.052, 0.042), out, 0.0115, 4, 0.05, 0.5, rng.uniform(0, 1.5))
    for color, sheet in heads.items():
        parts += sheet.made(color, 0.6)
    return parts


def poppies(seed):
    rng = np.random.default_rng(seed)
    red, deep, green, parts = Sheet(), Sheet(), Sheet(), soil(seed)
    parts.append(grass([(x, y, 0.02) for x, y in spots(rng, 70, 0.03, 0.4, 0.32)], 0.13, 0x84985A, seed, 9))
    heart = paint(0x1E1A20, 0.6)
    for i, (x, y) in enumerate(spots(rng, 38, 0.06, 0.38, 0.3)):
        high, up = rng.uniform(0.19, 0.31), (rng.normal(0, 0.45), rng.normal(0, 0.45) - 0.2, 1)
        at = np.array((x + rng.normal(0, 0.025), y + rng.normal(0, 0.025), high))
        blade(green, (x, y, 0.03), at, 0.003, 0.01)
        size = rng.uniform(0.032, 0.044)
        bloom(red, at, up, size, 4, 0.55, 0.72, i)
        bloom(deep, at + (0, 0, 0.002), up, size * 0.86, 4, 0.75, 0.7, i + 0.8)
        parts.append(ball(tuple(at + (0, 0, 0.008)), 0.0085, heart, 2))
    return parts + red.made(0xD8341E, 0.45) + deep.made(0xB8241A, 0.45) + green.made(0x7E9A58)


def pansies(seed):
    rng = np.random.default_rng(seed)
    tones = {0x5A3C9A: Sheet(), 0xE9BE3E: Sheet(), 0xF0EBDD: Sheet(), 0x8A2E4C: Sheet()}
    faces, parts = Sheet(), soil(seed)
    for x, y in spots(rng, 12, 0.13):
        parts += shrub(rng, (x, y), 0.085, 0.075, 0x47763A, 260, 0.02)
    for x, y in spots(rng, 84, 0.045, 0.39, 0.31):
        high, up = rng.uniform(0.08, 0.12), (rng.normal(0, 0.25) + 0.1, rng.normal(0, 0.25) - 0.45, 1)
        # Each colour keeps to its own drift across the bed.
        drift = int(((x + 0.4) * 3.1 + (y + 0.3) * 2.2 + rng.normal(0, 0.22)) % 4)
        turn = rng.uniform(0, math.tau)
        bloom(list(tones.values())[drift], (x, y, high), up, rng.uniform(0.027, 0.034), 5, 0.1, 0.52, turn)
        bloom(faces, np.array((x, y, high)) + unit(up) * 0.005, up, 0.015, 5, 0.12, 0.42, turn)
    for color, sheet in tones.items():
        parts += sheet.made(color)
    return parts + faces.made(0x241A2C)


BEDS = {"lavender": lavender, "tulips": tulips, "daisies": daisies, "marigolds": marigolds, "roses": roses, "hydrangeas": hydrangeas, "poppies": poppies, "pansies": pansies}
