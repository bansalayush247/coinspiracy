"""Renders the city's trees, palms, beach things and street lamp as the game sees them from above.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/greens.py -- OUT [--draft] [name ...]

Each stands with its foot at the origin and throws its shadow on the ground; `places.json` says where its picture goes.
"""
import argparse
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
from kit import ball, blend, box, drum, paint, place, skin, stone, tube  # noqa: E402
from nature import broadleaf, grass, leaves, palm_tree  # noqa: E402
from solids import SUN, afternoon, frame  # noqa: E402

SAMPLES = 128
DRAFT_SAMPLES = 24
# The city's three greens, a touch deeper than drawn, since sunlight brings its own yellow.
GREENS = (0x7FAE5E, 0x93B44C, 0x6FA06A)
# The same sun as on the buildings, but higher, so that a tree's shadow stays by its foot; and how dark that shadow is.
HIGH = Vector((SUN.x, SUN.y, 1.15)).normalized()
SHADOW = 0.5


ORANGE = 0xF0943A


def pit():
    """The square of soil in a stone kerb that a tree in the paving stands in."""
    kerb = paint(0xB3AA9C, 0.9, kind="stone")
    parts = [box(at, size, kerb, 0.01) for at, size in (((0, -0.28, 0.01), (0.62, 0.07, 0.05)), ((0, 0.28, 0.01), (0.62, 0.07, 0.05)), ((-0.28, 0, 0.01), (0.07, 0.5, 0.05)), ((0.28, 0, 0.01), (0.07, 0.5, 0.05)))]
    parts.append(box((0, 0, 0.0), (0.5, 0.5, 0.03), paint(0x4A3628, 0.95, kind="ground"), 0))
    rng = np.random.default_rng(4)
    return parts + [grass([(x, y, 0.015) for x, y in rng.uniform(-0.22, 0.22, (26, 2))], 0.05, 0x71803E, 4, 6)]


def broad(seed, green, bloom=None):
    parts = broadleaf(seed, GREENS[green], high=1.32 + seed % 3 * 0.07, wide=0.92, count=12000)
    if bloom == ORANGE:
        rng = np.random.default_rng(seed)
        crown = parts[-1].data.vertices
        parts += [ball(tuple(crown[int(i)].co), 0.03, paint(bloom, 0.5), 3) for i in rng.choice(len(crown), 90, replace=False)]
    elif bloom is not None:
        # In blossom hardly a green leaf shows.
        for part in parts[-2:]:
            part.data.materials[0] = paint(bloom, 0.7, kind="leaf")
        rng = np.random.default_rng(seed)
        crown = parts[-1].data.vertices
        parts.append(leaves([(tuple(crown[int(i)].co), tuple(rng.normal(0, 1, 3))) for i in rng.choice(len(crown), 1600, replace=False)], 0.03, GREENS[green], seed))
    return parts


def poplar(seed, green):
    """A tall narrow tree, its branches held close and leaves all the way down."""
    rng = np.random.default_rng(seed)
    high = 2.3
    spots = []
    for _ in range(9000):
        t = rng.uniform(0, 1) ** 0.8
        clump = 0.82 + 0.3 * math.sin(t * 23 + seed) * math.cos(t * 9)
        r = 0.33 * math.sin(min(1, 0.1 + t * 0.93) * math.pi) ** 0.6 * clump * rng.uniform(0.25, 1) ** 0.35
        a = rng.uniform(0, math.tau)
        spots.append(((r * math.cos(a), r * math.sin(a), high * (0.13 + 0.87 * t)), (math.cos(a) * 0.7, math.sin(a) * 0.7, 0.8)))
    trunk = skin([[(r * math.cos(a), r * math.sin(a), z) for a in np.linspace(0, math.tau, 14, endpoint=False)] for r, z in ((0.075, 0), (0.05, 0.12), (0.042, 0.8), (0.012, 2.0))], paint(0x7A6A58, 0.9, kind="rock"))
    return [trunk, leaves(spots[:4500], 0.034, GREENS[green], seed), leaves(spots[4500:], 0.034, blend(GREENS[green], 0xBFB04A, 0.2), seed + 1)]


def pine(seed, green):
    """A conifer: whorls of drooping boughs thick with needles."""
    rng = np.random.default_rng(seed)
    high, needles, parts = 2.25, [], []
    wood = paint(0x5E4334, 0.9, kind="rock")
    parts.append(skin([[(r * math.cos(a), r * math.sin(a), z) for a in np.linspace(0, math.tau, 14, endpoint=False)] for r, z in ((0.085, 0), (0.06, 0.15), (0.045, 1.0), (0.006, high))], wood))
    for i in range(17):
        t = i / 16
        z = 0.32 + (high - 0.42) * t
        reach = 0.62 * (1 - t) ** 0.85 + 0.05
        for k in range(9 if t < 0.8 else 6):
            a = k * math.tau / 9 + i * 0.7 + rng.uniform(-0.2, 0.2)
            long = reach * rng.uniform(0.78, 1.1)
            way = np.array((math.cos(a), math.sin(a), 0))
            line = [np.array((0, 0, z)) + way * long * s + np.array((0, 0, -0.32 * long * s * s + 0.1 * long * s)) for s in np.linspace(0, 1, 6)]
            parts.append(tube([tuple(p) for p in line], 0.009 * (1.2 - t), wood))
            for _ in range(int(150 * long / 0.6) + 24):
                s = rng.uniform(0.12, 1)
                spread = 0.16 * long * (1.15 - s)
                side = np.array((-way[1], way[0], 0)) * rng.uniform(-1, 1) * spread * 2
                at = line[0] + way * long * s + side + np.array((0, 0, -0.32 * long * s * s + 0.1 * long * s + rng.normal(0, 0.012)))
                needles.append((tuple(at), tuple(way * 0.8 + side * 3 + np.array((0, 0, -0.1)))))
    parts.append(leaves(needles, 0.019, blend(GREENS[green], 0x1E3A2E, 0.45), seed, 3.6))
    return parts


def beach_rock(seed):
    parts = [stone((0, 0, 0.08), 0.33, 0x8E8078, seed, (1.15, 0.85, 0.72)), stone((0.3, -0.18, 0.03), 0.15, 0x7E726C, seed + 1, (1, 1, 0.7)), stone((-0.31, -0.2, 0.02), 0.09, 0x988A80, seed + 2)]
    return parts


def umbrella(color):
    """A beach umbrella over a striped towel."""
    parts = [drum((0, 0, 0.88), 0.016, 1.8, paint(0xC09468, 0.5, kind="post"), sides=16)]
    gores = 12
    for g in range(gores):
        a = np.linspace(g, g + 1, 9) / gores * math.tau
        rows = []
        for s in np.linspace(0.01, 1, 14):
            sag = 1 - 0.045 * np.sin(np.linspace(0, math.pi, 9)) * s
            rows.append(np.stack([0.78 * s * sag * np.cos(a), 0.78 * s * sag * np.sin(a), np.full(9, 1.82 - 0.34 * s ** 1.9)], -1))
        fall = rows[-1] + np.array((0, 0, -0.05))
        rows.append(fall)
        parts.append(skin(np.stack(rows), paint(color if g % 2 else 0xF3EBDC, 0.8, kind="cloth"), closed=False))
    parts.append(ball((0, 0, 1.84), 0.028, paint(0xE8DCC4, 0.4), 3))
    towel = [[(x, y, 0.012 + 0.006 * math.sin(x * 21 + y * 13)) for x in np.linspace(-0.34, 0.42, 30)] for y in np.linspace(-0.28, 0.1, 18)]
    parts.append(skin(towel, paint(blend(color, 0xFFF8EC, 0.6), 0.95, kind="cloth"), closed=False))
    for x in (-0.24, 0.3):
        parts.append(skin([[(x + dx, y, 0.018 + 0.006 * math.sin((x + dx) * 21 + y * 13)) for dx in np.linspace(-0.035, 0.035, 5)] for y in np.linspace(-0.28, 0.1, 18)], paint(color, 0.95, kind="cloth"), closed=False))
    return parts


def lamp():
    """The street light: a slim pole, an arm out over the road and a flat lit head."""
    steel, dark = paint(0x4A4C54, 0.45, 0.8), paint(0x2B2C32, 0.5, 0.6)
    high = 104 / 39.19
    # The arm leaves toward the right of the screen, 22 art pixels out, as the drawing's does.
    out = np.array((1, 1, 0)) / math.sqrt(2) * (44 / 90.51)
    top = np.array((0, 0, high))
    parts = [drum((0, 0, 0.025), 0.1, 0.05, dark, sides=24), drum((0, 0, 0.16), 0.04, 0.3, steel, 0.026, 20), drum((0, 0, high / 2 + 0.1), 0.024, high - 0.2, steel, 0.017, 20)]
    parts.append(tube([tuple(top - (0, 0, 0.12)), tuple(top + out * 0.12 + (0, 0, 0.02)), tuple(top + out * 0.6 + (0, 0, 0.06)), tuple(top + out + (0, 0, 0.075))], 0.014, steel))
    head = [box((0, 0, 0), (0.36, 0.1, 0.035), dark, 0.012), box((0.0, 0, -0.022), (0.3, 0.075, 0.012), paint(0xFFE9BE, 0.4, 0, 3.0), 0.002)]
    return parts + place(head, tuple(top + out + (0, 0, 0.075)), (0, 0, 45))


PICTURES = {
    "pit": pit,
    **{f"broad-{g}-{n}": (lambda g=g, n=n: broad(11 + g * 3 + n, g)) for g in range(3) for n in range(2)},
    **{f"pink-{n}": (lambda n=n: broad(31 + n, 2, 0xFFC2D2)) for n in range(2)},
    "white-0": lambda: broad(41, 2, 0xFFFFFF),
    "citrus-0": lambda: broad(47, 1, ORANGE),
    **{f"poplar-{g}": (lambda g=g: poplar(5 + g, g)) for g in range(3)},
    **{f"pine-{g}": (lambda g=g: pine(8 + g, g)) for g in range(3)},
    **{f"palm-{n}": (lambda n=n: palm_tree(3 + n * 5, 2.7 + n * 0.12, (-0.25, 0.3, 0.1, 0.4)[n])) for n in range(4)},
    "rock-0": lambda: beach_rock(3),
    "rock-1": lambda: beach_rock(9),
    "umbrella-coral": lambda: umbrella(0xE8705C),
    "umbrella-teal": lambda: umbrella(0x3F9DAB),
    "lamp": lamp,
}


def corners_of(parts):
    """Every corner of what was built, and where the farthest of its shadow falls."""
    bpy.context.view_layer.update()
    found = []
    for part in parts:
        reach = np.array([tuple(part.matrix_world @ v.co) for v in part.to_mesh().vertices])
        found.append(reach)
    every = np.concatenate(found)
    fall = every - np.outer(np.maximum(every[:, 2], 0) / HIGH.z, np.array(HIGH))
    return np.concatenate([every, fall])


def lighten(picture):
    """Thins the cast shadow, which is all that is black and see-through, to match the painted ones in the city."""
    image = bpy.data.images.load(str(picture))
    wide, high = image.size
    pixels = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(-1, 4)
    shade = 1 - np.clip(pixels[:, :3].max(axis=1) / 0.06, 0, 1)
    pixels[pixels[:, 3] < 0.05, 3] = 0
    pixels[:, 3] *= 1 - shade * (pixels[:, 3] < 0.99) * (1 - SHADOW)
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = "WEBP"
    image.save(filepath=str(picture), quality=84)


def main():
    parser = argparse.ArgumentParser(prog="greens.py")
    parser.add_argument("out", type=Path)
    parser.add_argument("names", nargs="*", help="pictures to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    unknown = [n for n in args.names if n not in PICTURES]
    if unknown:
        parser.error(f"no picture called {', '.join(unknown)}")
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "places.json"
    places = json.loads(listing.read_text()) if listing.exists() else {}
    for name in args.names or PICTURES:
        kit.reset()
        corners = corners_of(PICTURES[name]())
        ground = afternoon(corners, HIGH)
        ground.visible_camera = True
        ground.is_shadow_catcher = True
        ground.location.z += 0.01
        places[name] = frame(corners)
        bpy.context.scene.render.film_transparent = True
        picture = args.out.resolve() / f"{name}.webp"
        kit.render(picture, places[name]["w"], places[name]["h"], DRAFT_SAMPLES if args.draft else SAMPLES, quality=100, clear=True)
        lighten(picture)
        listing.write_text(json.dumps(places, indent=1, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
