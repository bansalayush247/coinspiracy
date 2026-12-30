"""Bakes what stands round the container terminal for the 3D street view: its fence with the boards on it, the gates, the gate
hut, the floodlight and the lines that hold the ship to the quay.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/terminalYard.py -- [names]

Sizes and lettering follow `terminalParts` and `mooringLine` in apps/client/src/city/terminalArt.ts. Everything looks south,
towards the quay, as built: along -y. Where each stands is in apps/client/src/drive/terminalWorks.ts.
"""
import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import kit
from dockyard import bake, curve, look, main, sides
from terminal import INK, WHITE, Heap, beacon, count_of, flood, letters, links, moved, width_of, worker

NAVY, STOP, CREAM = 0x2C4A66, 0xCF4A44, 0xF4EFE4
POST, RAIL, WIRE, BARBED = 0x7C868C, 0xA7B1B6, 0xB9C4CA, 0x6B757B
# How high the mesh reaches, how far apart the posts stand at most, and the strands of barbed wire over it.
HIGH, APART, STRANDS = 0.92, 0.72, (0.1, 0.16, 0.22)


def told(h):
    parts = h.parts()
    print("  level", h.level, count_of(parts), len({p.data.materials[0].name for p in parts}))
    return parts


# ---------- Fence ----------

def mesh(h, x0, x1, z0, z1, y, material):
    """Chain link: wires that cross each other on the slant, cut off at the edges of their bay."""
    pitch, radius = ((0.052, 0.0024), (0.104, 0.0036), (0.18, 0.005))[h.level]
    long, high = x1 - x0, z1 - z0
    for way in (-1, 1):
        for start in np.arange(-high + pitch / 2, long, pitch):
            a, b = max(start, 0.0), min(start + high, long)
            if b - a < 0.004:
                continue
            ends = [((x0 + x) if way > 0 else (x1 - x), y + way * radius, z0 + x - start) for x in (a, b)]
            if h.level == 0:
                h.rod(*ends, radius, material, 3, caps=False)
            else:
                h.bar(*ends, 0.0004, radius * 2, material, 0, (0, 1, 0))


def barbed(h, path, material, seed):
    """A strand of barbed wire, slack between the posts, with a knot of points every little way."""
    path = np.asarray(path, float)
    h.pipe(path, 0.0028 if h.level < 2 else 0.004, material, 3, caps=False)
    if h.level > 0:
        return
    rand = random.Random(seed)
    long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    for t in np.arange(0.03, long[-1], 0.075):
        spot = np.array([np.interp(t, long, path[:, k]) for k in range(3)])
        for k in range(2):
            a = rand.uniform(0, math.pi)
            away = np.array((rand.uniform(-0.004, 0.004), math.cos(a) * 0.014, math.sin(a) * 0.014))
            h.rod(spot - away + (k * 0.006, 0, 0), spot + away + (k * 0.006, 0, 0), 0.0017, material, 3, caps=False)


def run(h, x0, x1, seed=1, lean=1):
    """A length of fence from x0 to x1 on y = 0, its barbed wire leaning out to the north, or south for a `lean` of -1."""
    post, rail, wire, barb = look("rusty", POST), look("rusty", RAIL), look("metal", WIRE), look("iron", BARBED)
    foot, clip = look("matt", 0x9A9389), look("metal", 0x9AA3A8)
    bays = max(1, round((x1 - x0) / APART))
    spots = np.linspace(x0, x1, bays + 1)
    near = h.level < 2
    for k, x in enumerate(spots):
        end = k in (0, bays)
        r = 0.022 if end else 0.017
        h.rod((x, 0, 0), (x, 0, HIGH + 0.04), r, post, 12)
        h.rod((x, 0, 0), (x, 0, 0.018), 0.055, foot, 10)
        h.bar((x, 0, HIGH + 0.03), (x, lean * 0.105, HIGH + 0.235), 0.02, 0.012, post, 0, (0, 0, 1))
        if near:
            with h.at((x, 0, HIGH + 0.036)):
                h.lathe([(r + 0.004, -0.012), (r + 0.004, 0.004), (r * 0.6, 0.014), (0.001, 0.016)], rail, 10)
            for z in (0.12, 0.38, 0.64):
                h.rod((x, 0, z), (x, 0, z + 0.009), r + 0.003, clip, 10)
        if end and x1 - x0 > APART and near:
            # The posts at the ends are held by a strut.
            s = 1 if k == 0 else -1
            h.rod((x + s * 0.01, 0.0, 0.7), (x + s * 0.36, 0.0, 0.02), 0.011, post, 8)
    h.rod((x0, 0, HIGH), (x1, 0, HIGH), 0.0125, rail, 10)
    h.rod((x0, 0, 0.05), (x1, 0, 0.05), 0.0035, wire, 4)
    if near:
        h.rod((x0, 0, 0.48), (x1, 0, 0.48), 0.003, wire, 4)
    for a, b in zip(spots, spots[1:]):
        mesh(h, a + 0.012, b - 0.012, 0.045, HIGH, -0.012, wire)
        if h.level == 0:
            for x in np.linspace(a, b, 7)[1:-1]:
                h.pipe([(x, 0.014 * math.cos(t), HIGH + 0.0145 * math.sin(t)) for t in np.linspace(0, math.tau, 7)[:-1]], 0.0018, clip, 3, closed=True)
    for k, z in enumerate(STRANDS):
        path = []
        for a, b in zip(spots, spots[1:]):
            for t in np.linspace(0, 1, 7 if near else 3)[:-1]:
                path.append((a + (b - a) * t, lean * z * 0.45, HIGH + z - 0.05 * t * (1 - t)))
        barbed(h, [*path, (x1, lean * z * 0.45, HIGH + z)], barb, seed * 10 + k)


def board(h, x, z, wide, high, lines, field, ink, y=-0.028):
    """A sheet-steel sign on two straps, its lettering painted on, with rounded corners and rust at its bolts."""
    face, edge, words, iron = look("rusty", field), look("rusty", kit.blend(field, 0x15161A, 0.4)), look("rusty", ink), look("iron", 0x55595F)
    corners = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    flat = []
    for k, (cx, cy) in enumerate(corners):
        for t in range(4 if h.level == 0 else 2 if h.level == 1 else 1):
            a = (k + (t / 3 if h.level == 0 else t)) * math.pi / 2
            flat.append((x + cx * (wide / 2 - 0.02) + 0.02 * math.cos(a), z + high / 2 + cy * (high / 2 - 0.02) + 0.02 * math.sin(a)))
    h.plate(flat, 0.008, edge, (0, y, 0))
    inner = [(x + (u - x) * (1 - 0.016 / wide), z + high / 2 + (v - z - high / 2) * (1 - 0.016 / high)) for u, v in flat]
    h.plate(inner, 0, face, (0, y - 0.0046, 0))
    if h.level < 2:
        # A thin line round it, as such boards have.
        for a, b in (((-1, 1), (1, 1)), ((-1, -1), (1, -1)), ((-1, -1), (-1, 1)), ((1, -1), (1, 1))):
            m, n = wide / 2 - 0.028, high / 2 - 0.028
            h.bar((x + a[0] * m, y - 0.0054, z + high / 2 + a[1] * n), (x + b[0] * m, y - 0.0054, z + high / 2 + b[1] * n), 0.0006, 0.007, words, 0, (0, 1, 0))
    row = 1 / len(lines)
    for i, text in enumerate(lines):
        tall = row * 0.56 * high
        word = letters(text, tall, 0.035, fine=4 - h.level)
        grow = min(1.12, 0.84 * wide / width_of(word))
        foot = z + high * (1 - row * (i + 1) + row * 0.22)
        h.paint(moved([t * (grow, 1) for t in word], x, foot), lambda a, b: np.stack([a, np.full_like(a, y - 0.0062), b], -1), words, (0, -1, 0))
    if h.level < 2:
        for s in (-1, 1):
            h.bar((x + s * wide * 0.36, y + 0.01, z - 0.04), (x + s * wide * 0.36, y + 0.01, z + high + 0.04), 0.01, 0.03, iron, 0, (1, 0, 0))
            h.bolts([(x + s * wide * 0.36, y - 0.005, z + high * k) for k in (0.09, 0.91)], (0, -1, 0), 0.009, iron, 0.005)


def fence_north(level):
    """The fence along the road, with the board that keeps people out; its middle is half way from its west end to the gate."""
    h = Heap(level)
    run(h, -2.51, 2.51, 3)
    board(h, 0.41, 0.34, 1.2, 0.44, ("PORT AREA", "KEEP OUT"), NAVY, WHITE)
    # The same again for whoever comes along the road.
    with h.at((0.82, 0, 0), (0, 0, 180)):
        board(h, 0.41, 0.34, 1.2, 0.44, ("PORT AREA", "KEEP OUT"), NAVY, WHITE)
    return told(h)


def fence_stub(level):
    """What is left of the fence past the gates."""
    h = Heap(level)
    run(h, -0.05, 0.05, 4)
    return told(h)


def fence_east(level):
    """The short fence across the quay, its red board turned to whoever comes along it."""
    h = Heap(level)
    run(h, -0.47, 0.47, 6, -1)
    board(h, 0.01, 0.28, 0.8, 0.58, ("NO", "ENTRY"), STOP, WHITE)
    return told(h)


# ---------- Gates ----------

def gates(level):
    """Two leaves of welded tube, shut, with a chain and a padlock between them and a wheel under each."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    tube, bar, red, white = look("rusty", 0xD9DDE0), look("rusty", 0xC6CCD0), look("rusty", STOP), look("rusty", CREAM)
    iron, rubber, brass, post = look("iron", 0x4A4E55), look("rubber", 0x26262A), look("metal", 0xC9A24A), look("rusty", POST)
    for s in (-1, 1):
        # s is which leaf: it hangs at x = 0.9 s and shuts at the middle.
        a, b = s * 0.878, s * 0.022
        for z in (0.12, 0.96):
            h.rod((a, 0, z), (b, 0, z), 0.0165, tube, 12)
        for x in (a, b):
            h.rod((x, 0, 0.12), (x, 0, 0.96), 0.0165, tube, 12)
            if near:
                for z in (0.12, 0.96):
                    with h.at((x, 0, z)):
                        h.lathe([(0.001, -0.017), (0.012, -0.012), (0.017, 0), (0.012, 0.012), (0.001, 0.017)], tube, 10, 80)
        for i in range(1, 14 if near else 7):
            x = a + (b - a) * i / (14 if near else 7)
            h.rod((x, 0, 0.12), (x, 0, 0.96), 0.0066 if near else 0.01, bar, 6, caps=False)
        h.bar((a, 0.012, 0.14), (b, 0.012, 0.94), 0.006, 0.02, bar, 0, (0, 1, 0))
        # The striped board along each leaf, in six pieces as it is painted.
        for i in range(6):
            x0, x1 = a + (b - a) * i / 6, a + (b - a) * (i + 1) / 6
            h.box(((x0 + x1) / 2, -0.022, 0.49), (abs(x1 - x0), 0.012, 0.14), red if (i % 2 == 0) == (s < 0) or s > 0 and i % 2 == 1 else white)
        if near:
            for i in (0.7, 3, 5.3):
                h.bolts([(a + (b - a) * i / 6, -0.028, z) for z in (0.45, 0.53)], (0, -1, 0), 0.0085, iron, 0.004)
            # Hinges on the post, a drop bolt by the middle, and the wheel that carries the free end.
            for z in (0.24, 0.84):
                h.rod((s * 0.892, 0, z - 0.035), (s * 0.892, 0, z + 0.035), 0.0135, iron, 10)
                h.box((s * 0.86, -0.012, z), (0.08, 0.008, 0.035), iron, 0.003)
            h.rod((b + s * 0.045, -0.026, 0.02), (b + s * 0.045, -0.026, 0.4), 0.007, iron, 8)
            h.rod((b + s * 0.045, -0.026, 0.38), (b + s * 0.085, -0.032, 0.38), 0.006, iron, 6)
            for z in (0.16, 0.32):
                h.box((b + s * 0.045, -0.018, z), (0.03, 0.022, 0.02), iron)
            h.box((b + s * 0.16, 0, 0.085), (0.03, 0.05, 0.07), iron, 0.004)
            h.rod((b + s * 0.16, -0.012, 0.042), (b + s * 0.16, 0.012, 0.042), 0.042, rubber, 18)
            h.rod((b + s * 0.16, -0.014, 0.042), (b + s * 0.16, 0.014, 0.042), 0.018, iron, 12)
    if near:
        # The chain goes twice round where they meet.
        for z, dip in ((0.7, 0.03), (0.66, 0.045)):
            ring = [(0.046 * math.cos(a), 0.034 * math.sin(a), z - dip * max(0.0, -math.sin(a))) for a in np.linspace(0, math.tau, 13)]
            links(h, ring, 0.0062, iron)
        h.box((0.004, -0.046, 0.6), (0.042, 0.018, 0.036), brass, 0.005)
        h.pipe([(-0.01, -0.046, 0.615), (-0.01, -0.046, 0.638), (0.004, -0.046, 0.65), (0.018, -0.046, 0.638), (0.018, -0.046, 0.615)], 0.0035, look("metal", 0xC4C8CC), 6)
        h.box((0, 0, 0.004), (0.12, 0.06, 0.008), iron)
    return told(h)


# ---------- Gate hut ----------

HUT = {"long": 0.94, "wide": 0.8, "high": 0.92}


def opening(h, half, x0, x1, z0, z1, wall, frame, pane, bars=(), sash=0.018):
    """A window or the glass of a door in the wall at y = -half, looking along -y: its frame, its glass and its bars."""
    y = -half + 0.006
    for z in (z0, z1):
        h.box(((x0 + x1) / 2, y, z), (x1 - x0 + sash, 0.034, sash), frame, 0.003)
    for x in (x0, x1):
        h.box((x, y, (z0 + z1) / 2), (sash, 0.034, z1 - z0), frame, 0.003)
    for x in bars:
        h.box((x, y, (z0 + z1) / 2), (sash * 0.8, 0.026, z1 - z0), frame)
    h.plate([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], 0, pane, (0, y + 0.002, 0))


def wall(h, half, wide, skin, lining, holes, near):
    """A clad wall at y = -half with holes (x0, x1, z0, z1) left in it, its boards standing out a little from their joints."""
    lines = sorted({-wide / 2, wide / 2, *[x for hole in holes for x in hole[:2]]})
    for x0, x1 in zip(lines, lines[1:]):
        spans, low = [], 0.02
        for hole in sorted((hole for hole in holes if hole[0] <= x0 + 1e-6 and hole[1] >= x1 - 1e-6), key=lambda one: one[2]):
            spans.append((low, hole[2]))
            low = hole[3]
        for z0, z1 in (*spans, (low, HUT["high"])):
            if z1 - z0 < 0.004:
                continue
            h.box(((x0 + x1) / 2, -half + 0.011, (z0 + z1) / 2), (x1 - x0, 0.022, z1 - z0), skin)
            a, b = max(x0, 0.026 - wide / 2), min(x1, wide / 2 - 0.026)
            h.box(((a + b) / 2, -half + 0.0245, (z0 + z1) / 2), (b - a, 0.003, z1 - z0), lining)
            if near:
                count = max(1, round((x1 - x0) / 0.062))
                step = (x1 - x0) / count
                top, low_z = min(z1, HUT["high"]) - 0.002, max(z0, 0.15) + 0.002
                if top - low_z < 0.02:
                    continue
                if z1 - z0 < 0.1:
                    # Over a door there is one plain panel, right up to the boards beside it.
                    h.box(((x0 + x1) / 2, -half - 0.0015, (top + low_z) / 2), (x1 - x0 + 0.0096, 0.007, top - low_z), skin)
                    continue
                for k in range(count):
                    h.box((x0 + (k + 0.5) * step, -half - 0.0015, (top + low_z) / 2), (step - 0.009, 0.007, top - low_z), skin)
                # The bake leaves out a wall seen only through its joints, so each joint has a strip of its own to keep the light in.
                for k in range(count + 1):
                    h.box((x0 + k * step, -half + 0.0011, (top + low_z) / 2), (0.0095, 0.0038, top - low_z), skin)


def hut(level):
    """The gatekeeper's cabin: clad walls on a blue foot, glass all round, and somebody at the desk inside."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    white, navy, steel, dark = look("plate", WHITE), look("rusty", NAVY), look("rusty", 0xB8C0C4), look("matt", 0x1F2126)
    pane, night, amber, screen = look("pane", 0xA9CBD2), look("night", 0xFFE2A8), look("night", 0xFFA53A), look("lamp", 0x6FB4D8)
    wood, paper, cloth = look("wood", 0xA97C50), look("matt", 0xF0EBDD), look("cloth", 0x2E3A4E)
    metal, skin = look("metal", 0xB9BEC2), look("cloth", 0x8A5A3E)
    long, wide, high = HUT["long"], HUT["wide"], HUT["high"]
    sill, head = 0.386, 0.773
    for angle, half, across in ((0, wide / 2, long), (90, long / 2, wide), (180, wide / 2, long), (270, long / 2, wide)):
        w = across * 0.38
        with h.at((0, 0, 0), (0, 0, angle)):
            if angle == 90:
                # The side towards the gate has the door, with a window of its own beside it.
                door = (-0.3, 0.02, 0.05, 0.83)
                look_out = (0.1, w, sill, head)
                wall(h, half, across, white, night, (door, look_out), near)
                opening(h, half, *look_out, white, steel, pane)
                x0, x1, z0, z1 = door
                for x in (x0, x1):
                    h.box((x, -half - 0.001, (z0 + z1) / 2), (0.018, 0.04, z1 - z0 + 0.018), navy, 0.003)
                h.box(((x0 + x1) / 2, -half - 0.001, z1), (x1 - x0, 0.04, 0.018), navy, 0.003)
                h.box(((x0 + x1) / 2, -half + 0.008, 0.243), (x1 - x0 - 0.012, 0.022, 0.376), navy, 0.004)
                h.box(((x0 + x1) / 2, -half - 0.003, 0.21), (x1 - x0 - 0.09, 0.006, 0.22), navy, 0.003)
                opening(h, half, x0 + 0.025, x1 - 0.025, 0.44, 0.79, navy, navy, pane, (), 0.034)
                h.box(((x0 + x1) / 2, -half + 0.008, 0.815), (x1 - x0, 0.022, 0.034), navy)
                if near:
                    h.box((x1 - 0.028, -half - 0.012, 0.42), (0.02, 0.008, 0.065), metal, 0.002)
                    h.bar((x1 - 0.028, -half - 0.03, 0.43), (x1 - 0.085, -half - 0.03, 0.43), 0.009, 0.011, metal, 0.002)
                    for z in (0.16, 0.7):
                        h.rod((x0 - 0.002, -half - 0.02, z - 0.025), (x0 - 0.002, -half - 0.02, z + 0.025), 0.008, metal, 8)
                    # A lamp over the door and a step of open grating.
                    h.box(((x0 + x1) / 2, -half - 0.03, 0.872), (0.1, 0.05, 0.026), dark, 0.006)
                    h.box(((x0 + x1) / 2, -half - 0.032, 0.857), (0.08, 0.036, 0.006), night)
                h.box(((x0 + x1) / 2, -half - 0.075, 0.03), (0.32, 0.13, 0.012), steel)
                for x in (x0, x1):
                    h.box((x, -half - 0.075, 0.015), (0.012, 0.13, 0.03), steel)
            else:
                hole = (-w, w, sill, head)
                wall(h, half, across, white, night, (hole,), near)
                opening(h, half, *hole, white, steel, pane, (0.0,) if angle != 270 else ())
                h.box((0, -half - 0.018, sill - 0.012), (w * 2 + 0.05, 0.05, 0.012), steel, 0.003)
            h.box((0, -half - 0.002, 0.085), (across + 0.004, 0.014, 0.13), navy) if angle != 90 else [h.box((x, -half - 0.002, 0.085), (size, 0.014, 0.13), navy) for x, size in ((-0.355, 0.09), (0.215, 0.37))]
            if near and angle != 90:
                # Slots in the foot to let the damp out.
                for x in (-across * 0.3, across * 0.3):
                    for k in range(3):
                        h.box((x, -half - 0.0095, 0.06 + k * 0.016), (0.07, 0.003, 0.006), dark)
    for sx in (-1, 1):
        for sy in (-1, 1):
            h.box((sx * (long / 2 - 0.008), sy * (wide / 2 - 0.008), high / 2 + 0.005), (0.034, 0.034, high - 0.01), navy, 0.006)
            h.box((sx * (long / 2 - 0.05), sy * (wide / 2 - 0.05), 0.01), (0.1, 0.1, 0.02), dark)
    # The roof: a shallow tray with a gutter, its downpipe, and what is bolted onto it.
    h.box((0, 0, high + 0.028), (1.1, 0.96, 0.05), navy, 0.012)
    h.box((0, 0, high + 0.064), (1.0, 0.86, 0.026), navy, 0.01)
    h.box((0, 0, high - 0.004), (long + 0.04, wide + 0.04, 0.016), white)
    h.box((0, 0, high - 0.0135), (long - 0.05, wide - 0.05, 0.003), night)
    beacon(h, (0.3, 0.2, high + 0.076), amber, dark, 0.036)
    if near:
        for k in range(1, 8):
            h.box((-0.5 + k * 0.125, 0, high + 0.079), (0.01, 0.84, 0.007), navy)
        h.pipe(curve([(-0.52, 0.45, high + 0.01), (-0.5, 0.435, high - 0.05), (-0.49, 0.42, high - 0.09), (-0.49, 0.42, 0.06), (-0.52, 0.44, 0.025)], 3), 0.012, steel, 8)
        h.rod((-0.36, 0.28, high + 0.07), (-0.36, 0.28, high + 0.1), 0.014, dark, 8)
        h.rod((-0.36, 0.28, high + 0.1), (-0.352, 0.276, high + 0.36), 0.0035, dark, 5, 0.0015)
        # The box that keeps it cool, on brackets on the west wall, and its fan.
        h.box((-long / 2 - 0.055, -0.27, 0.26), (0.09, 0.19, 0.16), steel, 0.008)
        with h.at((-long / 2 - 0.101, -0.25, 0.26), (0, -90, 0)):
            h.lathe([(0.062, 0), (0.062, 0.004), (0.054, 0.004)], dark, 20)
            for r in (0.05, 0.036, 0.022) if fine else (0.044,):
                h.pipe([(r * math.cos(a), r * math.sin(a), 0.003) for a in np.linspace(0, math.tau, 17)[:-1]], 0.002, metal, 3, closed=True)
            h.rod((0, 0, 0), (0, 0, 0.005), 0.012, dark, 10)
        for y in (-0.34, -0.2):
            h.bar((-long / 2, y, 0.172), (-long / 2 - 0.1, y, 0.172), 0.012, 0.012, dark)
        h.pipe(curve([(-long / 2 - 0.02, -0.18, 0.3), (-long / 2 - 0.03, -0.14, 0.32), (-long / 2 - 0.012, -0.13, 0.5), (-long / 2 - 0.012, -0.13, 0.9)], 3), 0.006, dark, 5)
        # A camera on the corner that sees the gate.
        h.box((long / 2 + 0.02, wide / 2 - 0.01, 0.86), (0.03, 0.03, 0.03), steel)
        h.bar((long / 2 + 0.03, wide / 2 - 0.005, 0.855), (long / 2 + 0.1, wide / 2 + 0.05, 0.83), 0.032, 0.03, white, 0.004)
        h.bar((long / 2 + 0.1, wide / 2 + 0.05, 0.83), (long / 2 + 0.105, wide / 2 + 0.054, 0.828), 0.026, 0.024, dark)

    # Inside, its walls and ceiling light after dark: a floor, a desk with two screens, and shelves of keys behind.
    h.box((0, 0, 0.045), (long - 0.05, wide - 0.05, 0.01), wood)
    h.box((0.0, 0.02, high - 0.024), (0.3, 0.07, 0.016), steel)
    h.box((-0.04, -0.27, 0.345), (0.78, 0.2, 0.018), wood, 0.004)
    for x in (-0.4, 0.32):
        h.box((x, -0.27, 0.195), (0.016, 0.19, 0.29), wood)
    for x, turn in ((-0.27, -14), (-0.05, 6)):
        with h.at((x, -0.3, 0.354), (0, 0, turn)):
            h.box((0, 0, 0.005), (0.07, 0.05, 0.008), dark)
            h.box((0, -0.004, 0.03), (0.012, 0.01, 0.05), dark)
            h.box((0, -0.006, 0.105), (0.17, 0.014, 0.105), dark, 0.004)
            h.box((0, 0.002, 0.105), (0.156, 0.003, 0.091), screen)
            if near:
                for k in range(3):
                    h.box((-0.05 + 0.05 * k, 0.0045, 0.12 - 0.02 * (k % 2)), (0.034, 0.001, 0.03 - 0.01 * (k % 2)), dark)
    if near:
        h.box((-0.15, -0.215, 0.359), (0.13, 0.045, 0.009), dark, 0.003)
        for x, y, turn in ((0.12, -0.25, 12), (0.16, -0.23, -6)):
            h.box((x, y, 0.3565), (0.07, 0.095, 0.002), paper, 0, (0, 0, turn))
        with h.at((0.25, -0.3, 0.354)):
            h.lathe([(0.016, 0), (0.0175, 0.036), (0.015, 0.036), (0.014, 0.008)], white, 12)
        h.box((0.23, -0.22, 0.366), (0.05, 0.03, 0.022), dark, 0.006)
        h.rod((0.215, -0.22, 0.375), (0.21, -0.22, 0.46), 0.003, dark, 4)
        # The cabinet of keys on the back wall, a clock, a coat on its hook, a kettle.
        h.box((-0.16, wide / 2 - 0.05, 0.3), (0.34, 0.05, 0.13), steel, 0.004)
        for k in range(5):
            h.rod((-0.29 + 0.06 * k, wide / 2 - 0.08, 0.32), (-0.29 + 0.06 * k, wide / 2 - 0.08, 0.285), 0.006, metal, 5)
        with h.at((0.29, 0.29, 0.05)):
            h.box((0, 0, 0.15), (0.2, 0.16, 0.3), wood, 0.004)
            h.lathe([(0.035, 0.302), (0.04, 0.312), (0.036, 0.35), (0.022, 0.37), (0.006, 0.374), (0.006, 0.384), (0.001, 0.386)], metal, 14)
            h.pipe(curve([(0.02, 0, 0.365), (0.05, 0, 0.375), (0.052, 0, 0.33), (0.04, 0, 0.32)], 3), 0.0045, dark, 5)
        # The gatekeeper on a turning chair, elbows on the desk.
        with h.at((-0.13, -0.04, 0.23), (0, 0, -90)):
            h.box((0, 0, -0.02), (0.18, 0.17, 0.035), cloth, 0.012)
            h.box((-0.1, 0, 0.14), (0.03, 0.16, 0.19), cloth, 0.012, (0, -8, 0))
            h.rod((0, 0, -0.17), (0, 0, -0.03), 0.013, metal, 8)
            for k in range(5):
                a = k * math.tau / 5
                h.bar((0, 0, -0.16), (0.09 * math.cos(a), 0.09 * math.sin(a), -0.17), 0.016, 0.014, dark)
            wear = {"skin": skin, "vest": cloth, "band": metal, "sleeve": look("cloth", 0xC7CDD2), "legs": cloth, "boots": dark, "hat": cloth, "white": paper, "dark": dark}
            with h.at((0.02, 0, 0.032)):
                worker(h, ((0.17, 0.06, 0.112), (0.17, -0.055, 0.112)), ((0.16, 0.05, -0.19), (0.13, -0.055, -0.19)), wear, "head-bare-e", "cap", 9, 14)
    return told(h)


# ---------- Floodlight ----------

LAMPS = (-0.34, -0.11, 0.12, 0.35)


def floodlight(level):
    """A tapering mast on a bolted foot, steps up its back, and four lamps along a bar at its head."""
    h = Heap(level)
    fine, near = level == 0, level < 2
    pole, foot, case, iron = look("rusty", 0x7F898F), look("matt", 0x9A9389), look("rusty", 0x39434B), look("iron", 0x4A4E55)
    night, alarm, yellow, black = look("night", 0xFFF2C8), look("night", 0xD8392E), look("rusty", 0xE3AB35), look("rusty", INK)
    h.box((0, 0, 0.068), (0.3, 0.3, 0.136), foot, 0.014)
    h.box((0, 0, 0.145), (0.2, 0.2, 0.014), iron, 0.003)
    h.rod((0, 0, 0.15), (0, 0, 4.4), 0.05, pole, 12, 0.026)
    if near:
        for s in (-1, 1):
            for t in (-1, 1):
                h.rod((s * 0.078, t * 0.078, 0.15), (s * 0.078, t * 0.078, 0.18), 0.008, iron, 6)
                h.rod((s * 0.078, t * 0.078, 0.152), (s * 0.078, t * 0.078, 0.163), 0.0145, iron, 6)
            for wall_way in (0, 90):
                with h.at((0, 0, 0), (0, 0, wall_way)):
                    h.plate([(0, 0.152), (0.086, 0.152), (0, 0.27)] if s > 0 else [(0, 0.152), (0, 0.27), (-0.086, 0.152)], 0.008, iron)
        for z in (1.6, 3.0):
            with h.at((0, 0, z)):
                r = 0.05 - 0.024 * z / 4.4
                h.lathe([(r, -0.018), (r + 0.007, -0.014), (r + 0.007, 0.014), (r, 0.018)], pole, 12)
        # The hatch to its wires, and a cabinet strapped on.
        h.box((0, -0.046, 0.52), (0.045, 0.012, 0.15), iron, 0.003)
        h.box((0.0, 0.085, 0.72), (0.12, 0.07, 0.19), look("rusty", 0xB8C0C4), 0.006)
        h.box((0.035, 0.1215, 0.72), (0.01, 0.006, 0.035), iron)
        for z in (0.65, 0.79):
            h.rod((0, 0, z - 0.006), (0, 0, z + 0.006), 0.054, iron, 12)
        h.pipe([(0.03, 0.08, 0.63), (0.034, 0.075, 0.4), (0.034, 0.075, 0.14)], 0.008, iron, 6)
        for k, z in enumerate(np.arange(1.0, 4.15, 0.13 if fine else 0.26)):
            s = 1 if k % 2 == 0 else -1
            h.rod((0, 0.02, z), (s * 0.075, 0.055, z), 0.0055, iron, 5)
    for k in range(6):
        h.rod((0, 0, 0.92 + k * 0.03), (0, 0, 0.95 + k * 0.03), 0.0465, yellow if k % 2 == 0 else black, 12, caps=False)
    h.bar((-0.42, 0, 4.3), (0.42, 0, 4.3), 0.034, 0.034, pole, 0.004)
    for s in (-1, 1):
        h.bar((s * 0.24, 0, 4.29), (0, 0, 4.12), 0.018, 0.018, pole)
    for k, x in enumerate(LAMPS):
        with h.at((x, -0.055, 4.375), (62 + (4, -3, 3, -4)[k], 0, (5, 2, -2, -5)[k])):
            # A deep case that looks down to the south, a visor over its glass.
            h.box((0, 0, 0.028), (0.18, 0.15, 0.05), case, 0.012)
            h.box((0, 0, -0.001), (0.16, 0.13, 0.008), night)
            for s in (-1, 1):
                h.box((s * 0.087, 0, -0.006), (0.006, 0.15, 0.026), case)
            h.box((0, 0.074, -0.018), (0.18, 0.006, 0.05), case)
            if near:
                for j in range(6 if fine else 3):
                    h.box((-0.065 + 0.026 * j * (1 if fine else 2), 0, 0.062), (0.007, 0.11, 0.026), case)
        if near:
            for s in (-1, 1):
                h.bar((x + s * 0.097, 0, 4.31), (x + s * 0.097, -0.055, 4.39), 0.008, 0.022, iron)
            h.pipe(curve([(x, 0.0, 4.32), (x + 0.02, 0.035, 4.36), (x + 0.01, 0.0, 4.41)], 3), 0.005, iron, 5)
    h.rod((0, 0, 4.4), (0, 0, 4.42), 0.034, iron, 10)
    h.rod((0.02, 0, 4.4), (0.02, 0, 4.58), 0.004, iron, 5, 0.0015)
    with h.at((-0.012, 0, 4.42)):
        h.lathe([(0.014, 0), (0.014, 0.026), (0.008, 0.036), (0.001, 0.038)], alarm, 10, 60)
    return told(h)


# ---------- The ship's lines ----------

# From the ship's middle, as she is built: where each line leaves her, and where the bollard it holds to stands on the quay.
# terminalWorks.ts places the piece as it does the ship, so these repeat SHIP, BERTH and QUAY_BOLLARDS of the city.
SHIP_AT, QUAY_AT, BOLLARDS = (13.62, 42.3), 40.79, (11.6, 20.7)
LINES = ((0.9, 0.5, 0), (0.8, 0.9, 0), (-0.97, 0.8, 1), (-0.9, 1.0, 1))
# How high above the sea the necks of the bollards are, and how wide the eye spliced into a line is.
NECK, EYE = 0.29 + 0.077 + 0.115, 0.128


def lines(level):
    """Four hawsers from the ship's rail to the quay, slack in the middle, each with an eye over its bollard."""
    from dockyard import rope
    from terminal import LONG, rail_at

    cord, chafe = look("cloth", 0xB89A68), look("cloth", 0x3E5C74)
    parts = []
    for u, v, which in LINES:
        # Game y runs south; the ship lies heading west, so what is north of her is on her right.
        start = np.array((u * LONG, -v, float(rail_at(u)) + 0.02))
        post = np.array((SHIP_AT[0] - BOLLARDS[which], QUAY_AT - SHIP_AT[1], NECK + 0.02 * (LINES.index((u, v, which)) % 2)))
        flat = (start - post) * (1, 1, 0)
        away = flat / np.linalg.norm(flat)
        side = np.array((-away[1], away[0], 0))
        neck = post + away * EYE * 1.9
        long = np.linalg.norm(start - neck)
        steps = 22 if level == 0 else 9 if level == 1 else 5
        path = []
        for t in np.linspace(0, 1, steps):
            p = start + (neck - start) * t
            path.append(p - (0, 0, (0.16 + 0.04 * long) * 4 * t * (1 - t) * (0.72 if t > 0.5 else 0.8)))
        parts.append(rope(curve(path, 3), 0.0165, cord, bend=0.16))
        loop = [post + away * EYE * (0.25 + 1.0 * math.cos(a)) * (1.32 if math.cos(a) > 0 else 1.0) + side * EYE * 0.98 * math.sin(a) + (0, 0, 0.012 * math.cos(a)) for a in np.linspace(0, math.tau, sides(22, 8), endpoint=False)]
        parts.append(rope([*loop, loop[0]], 0.0165, cord, bend=0.05))
        # Where the end is tucked back into itself the line is thicker, and it is wrapped where it goes over the rail.
        parts.append(rope([neck - away * 0.02, neck + away * 0.07 + (0, 0, 0.004), neck + away * 0.16 + (0, 0, -0.004)], 0.0225, cord, bend=0.05))
        parts.append(rope([path[0], path[0] + (np.array(path[1]) - path[0]) * (0.9 if level == 0 else 0.4)], 0.022, chafe, bend=0.05))
    for part in parts:
        part["whole"] = 1
    print("  level", level, count_of(parts))
    return parts


MADE = {
    "dock-fence-north": lambda: bake("dock-fence-north", fence_north, (12000, 4200, 1300)),
    "dock-fence-stub": lambda: bake("dock-fence-stub", fence_stub, (1200, 500, 200)),
    "dock-fence-east": lambda: bake("dock-fence-east", fence_east, (4200, 1600, 500)),
    "dock-gates": lambda: bake("dock-gates", gates, (5200, 2200, 700)),
    "dock-gate-hut": lambda: bake("dock-gate-hut", hut, (16000, 6000, 1400)),
    "dock-floodlight": lambda: bake("dock-floodlight", floodlight, (4600, 1900, 500)),
    "dock-ship-lines": lambda: bake("dock-ship-lines", lines, (9000, 2000, 600), floor=None),
}

if __name__ == "__main__":
    main(MADE)
