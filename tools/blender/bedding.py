"""The plants of the city's flower beds as they are seen from the path: a few of one kind, every leaf and petal modelled.

Each maker takes a seed and the size of its picture in tiles; the plants stand on the ground and stay inside the picture.
"""
import math

import numpy as np

from kit import ball, paint
from leafage import FLOWER, LEAF, Sheaf, fits, normal, square, twig

# How deep a planting is, as a share of its width: it is seen from the front, so little of it goes back.
DEEP = 0.5
# What brings a flower's face round to whoever looks at it.
TOWARD = np.array((0, -0.75, 0.55))


def scattered(rng, count, wide, apart=0.14):
    """Where plants stand, the ones at the back first, none closer to another than a share of the width."""
    out = []
    for _ in range(count * 30):
        x = rng.uniform(-0.36, 0.36) * wide
        y = rng.uniform(-0.5, 0.5) * wide * DEEP * 0.6
        if len(out) < count and all(math.hypot(x - a, (y - b) * 1.4) > apart * wide for a, b in out):
            out.append((x, y))
    return sorted(out, key=lambda p: -p[1])


def mound(rng, sheaf, wide, high, count, size, spread=0.4, thin=1.0, room=None, yellow=0.04):
    """Leaves in a low dome this high that hides the earth, lighter toward the top."""
    for _ in range(count):
        a, r = rng.uniform(0, math.tau), math.sqrt(rng.uniform(0, 1))
        up = math.sqrt(1 - 0.9 * r * r) * rng.uniform(0.15, 1)
        at = np.array((math.cos(a) * r * wide * spread, math.sin(a) * r * wide * spread * DEEP, high * up))
        aim = normal(np.array((math.cos(a) * r, math.sin(a) * r - 0.3, 0.5)) + rng.normal(0, 0.42, 3))
        big = size * rng.uniform(0.65, 1.2)
        foot = at - aim * big * 0.4
        if foot[2] < 0 or not fits(foot, foot + aim * big, wide, room or high * 1.4):
            continue
        old = rng.uniform(0.3, 0.8) if rng.random() < yellow else 0
        sheaf.put(foot, aim, square(np.array((0, -0.6, 0.8)) + rng.normal(0, 0.4, 3), aim), big, (0.55 * rng.random() + 0.45 * up, rng.uniform(0.75, 1.12), old), wide=thin, fold=rng.uniform(0.2, 0.5), curl=rng.uniform(0, 0.5))
        sheaf.stalk((at[0] * 0.6, at[1] * 0.6, 0), foot, 0.0009)


def stem(foot, top, thick, color, bow=0.012):
    foot, top = np.asarray(foot, float), np.asarray(top, float)
    side = bow if top[0] > foot[0] else -bow
    return twig([foot + (top - foot) * t + (side * math.sin(t * math.pi), 0, 0) for t in np.linspace(0, 1, 7)], thick, thick * 0.75, color)


def lavender(seed, wide, high):
    rng = np.random.default_rng(seed)
    grey, bloom, bud = Sheaf(LEAF["blade"], (0x76886C, 0xB0BCA0), gloss=0.62), Sheaf(FLOWER, (0x6A50B4, 0xB09AE4), heart=0x4C3890, gloss=0.6), Sheaf(LEAF["scale"], (0x4C3F78, 0x7A68A8), gloss=0.7, through=0.1)
    parts = []
    for x, y in scattered(rng, 4, wide, 0.2):
        for _ in range(90):
            lean = rng.normal(0, 0.45, 2)
            aim = normal(np.array((lean[0], lean[1] - 0.1, 1)))
            long = high * rng.uniform(0.18, 0.46)
            at = np.array((x + lean[0] * 0.02, y, 0))
            if fits(at, at + aim * long, wide, high):
                grey.put(at, aim, square(rng.normal(0, 1, 3) + TOWARD, aim), long, (rng.random(), rng.uniform(0.8, 1.1), 0), wide=0.0055 / long, fold=0.4, curl=rng.uniform(0, 0.4))
        for _ in range(17):
            lean = np.clip(rng.normal(0, 0.26, 2), -0.6, 0.6)
            top = np.array((x, y, 0)) + normal(np.array((lean[0], lean[1], 1))) * high * rng.uniform(0.5, 0.74)
            if abs(top[0]) > wide * 0.42:
                continue
            parts.append(stem((x + lean[0] * 0.02, y, 0), top, 0.0011, 0x8C9A78, 0.004))
            way = normal(top - (x, y, -0.02))
            tone = rng.uniform(0, 0.6)
            for k in range(9):
                at = top + way * (0.0075 * k + (0 if k else -0.012))
                girth = 0.0062 * math.sin(math.pi * (0.25 + 0.7 * k / 9))
                for j in range(6):
                    a = j * math.tau / 6 + k * 0.5
                    out = normal(np.array((math.cos(a), math.sin(a), 0.35)))
                    bud.put(at + out * girth * 0.3, normal(out + way * 0.8), square(way, normal(out + way * 0.8)), 0.0098, (rng.random(), rng.uniform(0.8, 1.1), 0))
                    if rng.random() < 0.55 and at[2] < high * 0.95 and abs(at[0]) < wide * 0.46:
                        bloom.open(at + out * girth, normal(out + (0, -0.2, 0.2)), rng.uniform(0, 6), 0.0052, (min(1, tone + 0.4 * rng.random()), rng.uniform(0.9, 1.1), 0), cup=0.3)
    return parts + grey.made() + bud.made() + bloom.made()


def tulips(seed, wide, high):
    rng = np.random.default_rng(seed)
    green = Sheaf(LEAF["lance"], (0x4F7A48, 0x93B07C), gloss=0.5)
    cups = [Sheaf(FLOWER, pair, heart=heart, gloss=0.4, through=0.4) for pair, heart in (((0xB4202A, 0xE2483C), 0x8E1820), ((0xD8503E, 0xF0826A), 0xE8B048), ((0xE4A428, 0xF8D458), 0xD8902C))]
    parts = []
    for i, (x, y) in enumerate(scattered(rng, 11, wide, 0.15)):
        top = np.array((x + rng.normal(0, 0.008), y, high * rng.uniform(0.54, 0.72)))
        parts.append(stem((x, y, 0), top, 0.0026, 0x7E9A5C, 0.006))
        cup, up, spin, big = cups[(0, 1, 0, 2, 1)[i % 5]], normal(np.array((rng.normal(0, 0.12), rng.normal(-0.05, 0.1), 1))), rng.uniform(0, 6), rng.uniform(0.056, 0.068)
        tone = rng.random()
        for ring in range(2):
            for k in range(3):
                a = spin + (k + ring * 0.5) * math.tau / 3
                out = np.array((math.cos(a), math.sin(a), 0))
                aim = normal(out * (0.5 if ring else 0.42) + up)
                cup.put(top + out * 0.003, aim, square(-out, aim), big * rng.uniform(0.94, 1.04), (min(1, 0.7 * tone + 0.3 * rng.random()), rng.uniform(0.92, 1.05), 0), wide=1.15, fold=0.3, curl=-0.85)
        for k in range(3):
            a = rng.uniform(0, math.tau)
            aim = normal(np.array((math.cos(a) * 0.4, math.sin(a) * 0.3 - 0.1, 1)))
            long = high * rng.uniform(0.36, 0.58)
            if fits((x, y, 0), np.array((x, y, 0)) + aim * long, wide, high):
                green.put(np.array((x, y, 0)), aim, square(np.array((-aim[0], -0.6, 0.4)), aim), long, (rng.random(), rng.uniform(0.85, 1.1), 0), wide=0.026 / long, fold=0.6, curl=rng.uniform(0.2, 0.9), twist=rng.normal(0, 0.2))
    return parts + green.made() + [o for cup in cups for o in cup.made()]


def daisies(seed, wide, high):
    rng = np.random.default_rng(seed)
    green, rays = Sheaf(LEAF["cherry"], (0x4C7434, 0x8FAE54)), Sheaf(LEAF["lance"], (0xE6E4DC, 0xFFFFFF), heart=0xE4E2C4, gloss=0.6, through=0.35)
    parts = []
    mound(rng, green, wide, high * 0.34, 420, 0.032, thin=0.75, room=high)
    for x, y in scattered(rng, 17, wide, 0.115):
        top = np.array((x, y, high * rng.uniform(0.36, 0.62) - y * 0.2))
        up = normal(TOWARD + rng.normal(0, 0.3, 3))
        parts.append(stem((x * 0.8, y, 0.02), top, 0.0012, 0x7C9A54, 0.004))
        spin, big = rng.uniform(0, 6), rng.uniform(0.021, 0.027)
        rays.open(top, up, spin, big, (rng.random(), rng.uniform(0.94, 1.04), 0), cup=rng.uniform(0.05, 0.4), petals=19, wide=0.27, curl=0.3)
        rays.open(top + up * 0.001, up, spin + 0.17, big * 0.92, (rng.random(), rng.uniform(0.9, 1), 0), cup=0.35, petals=17, wide=0.27, curl=0.3)
        parts.append(ball(tuple(top + up * 0.002), 0.0072, paint(0xE8AE2A, 0.85, kind="ground"), 3, (1, 0.8, 0.8)))
    return parts + green.made() + rays.made()


def roses(seed, wide, high):
    rng = np.random.default_rng(seed)
    green = Sheaf(LEAF["elm"], (0x2F5A2C, 0x74994C), gloss=0.32)
    kinds = [Sheaf(FLOWER, pair, heart=heart, gloss=0.55, through=0.4) for pair, heart in (((0xD8527A, 0xF29AB0), 0xB03058), ((0xE77E98, 0xFBC4CE), 0xD85C80))]
    parts = []
    mound(rng, green, wide, high * 0.66, 640, 0.036, thin=1.05, room=high * 0.95)
    for i, (x, y) in enumerate(scattered(rng, 10, wide, 0.15)):
        up = normal(TOWARD + (x / wide, 0, 0.1) + rng.normal(0, 0.25, 3))
        dome = math.sqrt(max(0.1, 1 - (x / wide / 0.42) ** 2))
        at = np.array((x, y - 0.03, high * 0.66 * dome * rng.uniform(0.7, 1.1)))
        bloom, big, spin, tone = kinds[i % 2], rng.uniform(0.031, 0.039), rng.uniform(0, 6), 0.6 * rng.random()
        for ring, (share, cup, petals) in enumerate(((1, 0.35, 5), (0.86, 1.1, 5), (0.66, 2.2, 5), (0.44, 4, 4))):
            bloom.open(at + up * 0.003 * ring, up, spin + ring * 0.63, big * share, (min(1, tone + 0.4 * rng.random()), 1.06 - 0.06 * ring, 0), cup=cup, petals=petals, wide=1.3, curl=0.4 if ring < 2 else -0.2)
    return parts + green.made() + [o for kind in kinds for o in kind.made()]


def marigolds(seed, wide, high):
    rng = np.random.default_rng(seed)
    green = Sheaf(LEAF["lance"], (0x3A6430, 0x82A44C))
    kinds = [Sheaf(FLOWER, pair, heart=heart, gloss=0.6, through=0.3) for pair, heart in (((0xE07A14, 0xF8A62E), 0xC85A10), ((0xEFB024, 0xFFDC5A), 0xDC8C18))]
    mound(rng, green, wide, high * 0.44, 1100, 0.03, thin=0.26, room=high)
    for i, (x, y) in enumerate(scattered(rng, 15, wide, 0.13)):
        up = normal(TOWARD + (0, 0, 0.3) + rng.normal(0, 0.25, 3))
        dome = math.sqrt(max(0.15, 1 - (x / wide / 0.45) ** 2))
        at = np.array((x, y - 0.015, high * 0.46 * dome * rng.uniform(0.85, 1.15)))
        bloom, big, spin = kinds[int(rng.random() < 0.4)], rng.uniform(0.021, 0.027), rng.uniform(0, 6)
        for ring in range(5):
            bloom.open(at + up * 0.0022 * ring, up, spin + ring * 0.37, big * (1 - 0.15 * ring), (rng.random(), rng.uniform(0.92, 1.08), 0), cup=0.2 + 0.5 * ring, petals=12 - ring, wide=0.8, curl=0.2)
    return green.made() + [o for kind in kinds for o in kind.made()]


def hydrangeas(seed, wide, high):
    rng = np.random.default_rng(seed)
    green = Sheaf(LEAF["cherry"], (0x3C6A34, 0x86A852), gloss=0.4)
    kinds = [Sheaf(FLOWER, pair, heart=heart, gloss=0.65, through=0.4) for pair, heart in (((0x6C8CD0, 0xAEC6F0), 0xE4ECD8), ((0x9A7CC8, 0xD0B8E8), 0xE8E0EC), ((0xD488B0, 0xF2C4D8), 0xF0E4DC))]
    mound(rng, green, wide, high * 0.62, 240, 0.068, thin=1.35, room=high * 0.95)
    for i, (x, y) in enumerate(scattered(rng, 7, wide, 0.24)):
        dome = math.sqrt(max(0.1, 1 - (x / wide / 0.45) ** 2))
        middle = np.array((np.clip(x, -0.33 * wide, 0.33 * wide), y - 0.03, high * 0.62 * dome * rng.uniform(0.72, 1.02) + 0.01))
        r, kind, tone = rng.uniform(0.038, 0.05), kinds[(seed + i) % 3], rng.uniform(0, 0.5)
        for k in range(150):
            z = 1 - 1.5 * (k + 0.5) / 150
            a = k * 2.39996
            flat = math.sqrt(max(0, 1 - z * z))
            out = np.array((flat * math.cos(a), flat * math.sin(a), z))
            if out[1] > 0.5:
                continue
            kind.open(middle + out * r * rng.uniform(0.9, 1.04) * (1, 1, 0.82), normal(out + rng.normal(0, 0.2, 3)), rng.uniform(0, 6), rng.uniform(0.0085, 0.0115), (min(1, tone + 0.5 * rng.random()), rng.uniform(0.88, 1.08), 0), cup=0.25, petals=4, wide=1.35)
    return green.made() + [o for kind in kinds for o in kind.made()]


def poppies(seed, wide, high):
    rng = np.random.default_rng(seed)
    green, bloom, threads = Sheaf(LEAF["lance"], (0x567C44, 0x9AB470), gloss=0.55), Sheaf(FLOWER, (0xB81C16, 0xEA4A2A), heart=0x2A1016, gloss=0.5, through=0.5), Sheaf(LEAF["needle"], (0x1E161C, 0x3A2C34), gloss=0.7, through=0.05)
    parts = []
    mound(rng, green, wide, high * 0.36, 700, 0.052, thin=0.16, room=high * 0.8)
    for i, (x, y) in enumerate(scattered(rng, 12, wide, 0.14)):
        top = np.array((x * 0.92 + rng.normal(0, 0.008), y, high * rng.uniform(0.5, 0.82)))
        parts.append(stem((x * 0.85, y, 0.01), top, 0.0012, 0x7F9A5E, 0.012))
        if i % 5 == 4:
            parts.append(ball(tuple(top + (0.004, 0, -0.012)), 0.0085, paint(0x8AA060, 0.7, kind="leaf"), 3, (0.8, 0.8, 1.4)))
            continue
        up = normal(TOWARD + (0, 0.1, 0.45) + rng.normal(0, 0.3, 3))
        spin, big, tone = rng.uniform(0, 6), rng.uniform(0.032, 0.041), rng.random()
        for ring in range(2):
            bloom.open(top + up * 0.002 * ring, up, spin + ring * math.pi / 3, big * (1 - 0.08 * ring), (min(1, 0.6 * tone + 0.4 * rng.random()), rng.uniform(0.9, 1.08), 0), cup=rng.uniform(0.5, 1.1), petals=3, wide=1.75, curl=-0.4)
        for _ in range(26):
            aim = normal(up + rng.normal(0, 0.5, 3))
            threads.put(top + up * 0.003, aim, square(TOWARD, aim), 0.0105, (rng.random(), 1, 0), wide=0.12)
        parts.append(ball(tuple(top + up * 0.0055), 0.0048, paint(0x93A46A, 0.7, kind="leaf"), 3))
    return parts + green.made() + bloom.made() + threads.made()


def pansies(seed, wide, high):
    rng = np.random.default_rng(seed)
    green = Sheaf(LEAF["box"], (0x3F6B32, 0x86AA4E))
    kinds = [Sheaf(FLOWER, pair, heart=heart, gloss=0.65, through=0.35) for pair, heart in (((0xE8B420, 0xFFE058), 0x4A2430), ((0x5A3C9C, 0x9A7CD0), 0x24163C), ((0xE8E2EA, 0xFFFFFF), 0x5A3678), ((0xA83458, 0xD8688A), 0x380E20))]
    parts = []
    mound(rng, green, wide, high * 0.32, 560, 0.027, thin=1.1, room=high)
    for i, (x, y) in enumerate(scattered(rng, 19, wide, 0.115)):
        up = normal(TOWARD + (0, -0.2, 0) + rng.normal(0, 0.22, 3))
        dome = math.sqrt(max(0.2, 1 - (x / wide / 0.45) ** 2))
        at = np.array((x, y - 0.02, high * 0.34 * dome * rng.uniform(0.75, 1.2)))
        bloom, big, tone = kinds[int(rng.integers(0, 4))], rng.uniform(0.0175, 0.022), rng.random()
        bloom.open(at, up, math.pi / 2 + rng.normal(0, 0.15), big, (tone, rng.uniform(0.94, 1.05), 0), cup=0.12, wide=1.5, curl=0.2)
        parts.append(ball(tuple(at + up * 0.0025), 0.0022, paint(0xF2C83A, 0.6, kind="leaf"), 2))
    return parts + green.made() + [o for kind in kinds for o in kind.made()]


BEDDING = {"lavender": lavender, "tulips": tulips, "daisies": daisies, "marigolds": marigolds, "roses": roses, "hydrangeas": hydrangeas, "poppies": poppies, "pansies": pansies}
