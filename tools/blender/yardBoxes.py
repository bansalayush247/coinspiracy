"""Bakes the shipping containers stacked in the open yards of the Reef Docks for the 3D street view.

    blender -b --factory-startup --python-exit-code 1 -P tools/blender/yardBoxes.py -- [names]

Every line has a box of its own in both lengths: plain ones, cold ones with their cooling machine in one end, and open ones
under a tarpaulin. Where each stands is in apps/client/src/drive/openYards.ts, which takes it from containerArt.ts.
"""
import math
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

from dockyard import bake, look, main
from terminal import BOX_HIGH, BOX_WIDE, CASTING, HEADER, POST, SILL, Heap, container

# How long a box on two and on three tiles is, as `drawContainerStack` draws them.
LONG = {2: 1.92, 3: 2.92}
HALF = BOX_WIDE / 2
DARK, STEEL, TARP, ROPE = 0x1B1D21, 0xB4B7BA, 0x8A5140, 0xC2AE86


def cooler(long, seed):
    """The closed end of a cold box: a machine of its own, with its fan, its compressor and the cable it is plugged in by."""
    x = -long / 2

    def end(h, skin, trim):
        rand = random.Random(seed)
        case, dark, steel, iron = look("plate", 0xD5D6D1), look("matt", DARK), look("metal", STEEL), look("iron", CASTING)
        near, fine = h.level < 2, h.level == 0
        wide, low, high = HALF - POST, SILL, BOX_HIGH - HEADER
        h.box((x + 0.07, 0, (low + high) / 2), (0.02, wide * 2, high - low), dark)
        # The upper half: two hatches beside the fan that blows over the condenser.
        for s in (-1, 1):
            h.box((x + 0.026, s * (wide - 0.062), 0.62), (0.03, 0.112, 0.32), case, 0.006)
            if near:
                for z in (0.52, 0.72):
                    h.box((x + 0.008, s * (wide - 0.022), z), (0.012, 0.018, 0.034), iron, 0.003)
        h.box((x + 0.026, 0, 0.795), (0.03, 0.46, 0.03), case, 0.004)
        h.box((x + 0.026, 0, 0.445), (0.03, 0.46, 0.03), case, 0.004)
        with h.at((x + 0.03, 0, 0.62), (0, -90, 0)):
            h.lathe([(0.158, -0.02), (0.158, 0.014), (0.17, 0.02), (0.178, 0.014), (0.178, -0.02)], case, 28)
            h.lathe([(0.0, 0.0), (0.038, 0.0), (0.034, 0.012), (0.0, 0.014)], steel, 12)
            if near:
                for k in range(5):
                    a, reach = k / 5 * math.tau + rand.random(), 0.148
                    c, s = math.cos(a), math.sin(a)
                    h.plate([(0.03, -0.018), (reach, -0.044), (reach, 0.044), (0.03, 0.018)], 0, steel, (0, 0, -0.004), (c, s, 0.0), (-s * 0.86, c * 0.86, 0.5))
                rings = (0.06, 0.09, 0.12, 0.148) if fine else (0.09, 0.148)
                for r in rings:
                    turn = np.linspace(0, math.tau, 25 if fine else 13)[:-1]
                    h.pipe([(r * math.cos(a), r * math.sin(a), 0.024) for a in turn], 0.0022, steel, 4, closed=True)
                for k in range(8 if fine else 4):
                    a = k / (8 if fine else 4) * math.tau
                    h.rod((0.03 * math.cos(a), 0.03 * math.sin(a), 0.025), (0.166 * math.cos(a), 0.166 * math.sin(a), 0.022), 0.0024, steel, 4)
        for s in (-1, 1):
            for t in (0.47, 0.77):
                h.plate([(-0.055, -0.03), (0.055, -0.03), (0.055, 0.03), (-0.055, 0.03)], 0, dark, (x + 0.036, s * 0.18, t), (0, -1, 0))
        # Slats between the halves.
        for k in range(4 if near else 1):
            h.box((x + 0.03, 0, 0.36 + k * 0.018), (0.034, wide * 2 - 0.03, 0.009 if near else 0.06), case, 0, (0, 28, 0))
        # Below: the box it is set by, with its screen, and the open bay with the compressor and its pipes.
        h.box((x + 0.03, wide * 0.52, 0.215), (0.05, 0.24, 0.22), case, 0.008)
        h.box((x + 0.003, wide * 0.52, 0.245), (0.008, 0.17, 0.1), look("plate", 0x39424B), 0.003)
        h.plate([(-0.032, -0.014), (0.032, -0.014), (0.032, 0.014), (-0.032, 0.014)], 0, look("lamp", 0x6FB58A), (x - 0.0018, wide * 0.52 + 0.03, 0.262), (0, -1, 0))
        if near:
            for k in range(4):
                h.box((x - 0.002, wide * 0.52 - 0.024 - k * 0.016, 0.262), (0.004, 0.009, 0.012), steel)
            for k in range(3):
                h.box((x + 0.002, wide * 0.52 - 0.05 + k * 0.05, 0.15), (0.006, 0.034, 0.022), look("plate", (0xE3AB35, 0xC9CDD0, 0xB5452F)[k]))
        body = look("plate", 0x4B5560)
        h.rod((x + 0.05, -0.31, 0.17), (x + 0.05, -0.08, 0.17), 0.062, body, 16)
        h.rod((x + 0.05, -0.27, 0.23), (x + 0.05, -0.2, 0.23), 0.03, body, 10)
        h.box((x + 0.05, -0.19, 0.095), (0.05, 0.26, 0.02), iron)
        if near:
            copper = look("metal", 0xB4703F)
            for y, z in ((-0.12, 0.215), (-0.29, 0.225)):
                h.pipe([(x + 0.045, y, z), (x + 0.03, y, z + 0.05), (x + 0.026, y + 0.03, z + 0.08), (x + 0.03, y + 0.06, z + 0.1)], 0.0075, copper, 6)
            # The cable, coiled and hung over its hook, its plug hanging down.
            cable, cy, cz = look("rubber", 0xC25A2A), 0.02, 0.2
            for k in range(3 if fine else 1):
                r = 0.062 + k * 0.006
                turn = np.linspace(0, math.tau, 19 if fine else 11)[:-1]
                h.pipe([(x + 0.004 - k * 0.008, cy + r * 0.62 * math.cos(a), cz + r * 1.25 * math.sin(a)) for a in turn], 0.0072, cable, 5, closed=True)
            h.pipe([(x - 0.012, cy + 0.03, cz - 0.07), (x - 0.014, cy + 0.05, cz - 0.1), (x - 0.008, cy + 0.048, cz - 0.13)], 0.0072, cable, 5)
            h.rod((x - 0.008, cy + 0.048, cz - 0.125), (x - 0.006, cy + 0.047, cz - 0.165), 0.012, look("plate", 0xB5452F), 8)
            h.box((x + 0.01, cy, cz + 0.083), (0.05, 0.03, 0.012), iron)
    return end


def tarpaulin(long, seed):
    """The top of an open box: a tarpaulin over bows, sagging between them, laced down along the sides."""
    def roof(h, skin, trim):
        rand = random.Random(seed)
        near, fine = h.level < 2, h.level == 0
        cloth, rope, iron = look("cloth", TARP), look("net", ROPE), look("iron", CASTING)
        bows, half = 5 if long < 2.5 else 7, long / 2 - 0.05
        steps = (6, 3, 1)[h.level]
        xs = np.linspace(-half, half, (bows + 1) * steps + 1)
        hangs = [rand.uniform(0.01, 0.018) for _ in range(bows + 1)]
        # From one hem over the top to the other: across, and up or down.
        hem = BOX_HIGH - 0.115
        across = np.linspace(-1, 1, (11, 7, 5)[h.level])
        rows = []
        for i, x in enumerate(xs):
            k = min(i // steps, bows)
            t = (i - k * steps) / steps
            sag = hangs[k] * 4 * t * (1 - t)
            flap = 0.008 * math.sin(i * 2.1 + seed)
            top = [(x, u * (HALF - 0.012), BOX_HIGH - 0.006 - 0.012 * u * u - sag * (1 - u**4)) for u in across]
            left = [(x, -HALF - 0.006 - abs(flap), hem + flap), (x, -HALF - 0.005, BOX_HIGH - 0.05)]
            right = [(x, HALF + 0.005, BOX_HIGH - 0.05), (x, HALF + 0.006 + abs(flap), hem + flap)]
            rows.append([*left, *top, *right])
        h.sheet(rows, cloth, (0, 0, 1))
        if not near:
            return
        # The lacing: down to a row of eyes and up again, through the hem.
        count = int(long / (0.115 if fine else 0.23))
        for s in (-1, 1):
            path = []
            for k in range(count + 1):
                x = -half + 0.04 + (2 * half - 0.08) * k / count
                path.append((x, s * (HALF + (0.014 if k % 2 else 0.01)), hem + 0.014 if k % 2 else hem - 0.05))
                if k % 2 == 0:
                    h.box((x, s * (HALF + 0.002), hem - 0.05), (0.016, 0.018, 0.012), iron)
            h.pipe(path, 0.0052, rope, 5)
    return roof


# What sets each line's boxes apart, by its number in LIVERIES: how the two-tile and the three-tile one are made.
MAKE = {
    0: ("vance", dict(ribs=14, vents=2), dict(ribs=22, vents=4)),
    1: ("gannet", dict(ribs=17), dict(ribs=26, vents=3, fold=(0.36, 0.17, 0.028))),
    2: ("halyard", dict(ribs=13, vents=3, fold=(0.5, 0.1, 0.022)), dict(ribs=20, side_doors=True)),
    3: ("tern", dict(cold=True), dict(cold=True)),
    4: ("solan", dict(ribs=15, side_doors=True), dict(ribs=24, vents=2)),
    5: ("heron", dict(ribs=18, vents=2, new=True), dict(ribs=27, new=True, fold=(0.46, 0.1, 0.024))),
    6: ("kelpie", dict(ribs=16, vents=3), dict(ribs=23, side_doors=True)),
    7: ("rust", dict(ribs=14, open=True), dict(ribs=21, open=True)),
    8: ("brine", dict(ribs=19, new=True), dict(ribs=25, vents=5)),
    9: ("ochre", dict(ribs=12, vents=4, fold=(0.55, 0.08, 0.02)), dict(ribs=19, vents=2)),
}
BUDGET = {2: (6500, 2600, 900), 3: (8500, 3300, 1200)}


def yard_box(which, tiles, more):
    more, seed, long = dict(more), 900 + which * 31 + tiles, LONG[tiles]
    if more.pop("cold", False):
        # A cold box has thick, almost smooth walls; its name stands over a stripe.
        more |= dict(ribs=round(long * 8), fold=(0.72, 0.06, 0.006), end=cooler(long, seed), name_at=(0.0, 0.38), band=(0.265, 0.31), new=True)
    if more.pop("open", False):
        more["roof"] = tarpaulin(long, seed)

    def build(level):
        h = Heap(level)
        container(h, which, seed, long=long, among=True, under=True, **more)
        return h.parts()
    return build


MADE = {}
for number, (line, *kinds) in MAKE.items():
    for tiles, kind in zip((2, 3), kinds):
        name = f"dock-yard-{line}-{tiles}"
        MADE[name] = lambda name=name, number=number, tiles=tiles, kind=kind: bake(name, yard_box(number, tiles, kind), BUDGET[tiles])

if __name__ == "__main__":
    main(MADE)
