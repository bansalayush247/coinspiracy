"""Renders the sides of bridges and piers, one tile long each, as the game's camera sees them.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/bridges.py -- [--draft] [--out FOLDER] [name ...]

All of them go on one sheet, bridges.webp; `bridges.json` says where on it each lies and how far its corner goes from its
tile's north-west corner, in sheet pixels, `scale` to a world pixel. Measures follow the client's bridgeArt.ts.
"""
import argparse
import json
import math
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import kit  # noqa: E402
from afloat import cloud, pack, ramp, save  # noqa: E402
from greens import HIGH, thinned  # noqa: E402
from kit import ball, blend, box, drum, paint, place, skin, solid, torus, tube  # noqa: E402
from solids import Made, afternoon, frame  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "bridges"
SAMPLES, DRAFT_SAMPLES = 160, 24
SCALE = 1.5
# One of the game's art units of height, in tiles, and how far below the deck the water lies.
ART = 1 / 39.19
WATER = -12 * ART
GRANITE = (0xD2C6B2, 0xC4B7A2, 0xB9AB95, 0xDACFBD, 0xAFA291)
OAK, ROPE, IRON = 0x9A7350, 0xC9AE82, 0x2E2C31


class Side:
    """One side of a tile: `u` runs along it, `v` inward from its edge, `z` up from the deck."""

    def __init__(self, side):
        self.side, self.level = side, side in "ns"

    def at(self, u, v, z=0.0):
        inward = 0.05 + v if self.side in "nw" else 0.95 - v
        return (u, -inward, z) if self.level else (inward, -u, z)

    def block(self, u, v, z, color, bevel=0.006):
        """A box between two places on each axis."""
        (u0, u1), (v0, v1), (z0, z1) = u, v, z
        size = (u1 - u0, v1 - v0) if self.level else (v1 - v0, u1 - u0)
        return box(self.at((u0 + u1) / 2, (v0 + v1) / 2, (z0 + z1) / 2), (*size, z1 - z0), color, bevel)

    def outward(self, u, z0, z1, wide, nose, color):
        """An upright pier with a pointed nose that parts the water."""
        plan = [(u - wide, 0.16), (u - wide, 0.0), (u - wide * 0.55, -nose * 0.7), (u, -nose), (u + wide * 0.55, -nose * 0.7), (u + wide, 0.0), (u + wide, 0.16)]
        n = len(plan)
        verts = [self.at(a, b, z) for z in (z0, z1) for a, b in plan]
        faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n)), tuple(range(n, 2 * n))]
        part = solid(verts, faces, color, 0.008)
        part.data.update()
        return part


def granite(rng, wet=0.0):
    return paint(blend(blend(GRANITE[int(rng.integers(0, len(GRANITE)))], 0x8E8474, rng.uniform(0, 0.35)), 0x3B4034, wet), 0.92, kind="stone")


def froth(feet, reach):
    """Foam on the water round whatever stands in it: circles of a place and a radius."""
    fine, over = 90, 0.55
    middle = np.mean([f[0] for f in feet], axis=0)
    xs, ys = np.arange(middle[0] - over, middle[0] + over, 1 / fine), np.arange(middle[1] - over, middle[1] + over, 1 / fine)
    x, y = np.meshgrid(xs, ys)
    away = np.min([np.hypot(x - f[0][0], y - f[0][1]) - f[1] for f in feet], axis=0)
    lace = 0.55 * cloud(x.shape, 6, 3) + 0.45 * cloud(x.shape, 2, 4)
    near = 0.8 * ramp(reach, 0.0, away) * ramp(0.34, 0.6, lace + 0.3 * ramp(reach * 0.4, 0.0, away))
    image = bpy.data.images.new("froth", x.shape[1], x.shape[0], float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    data = np.repeat(near[..., None], 4, -1).astype(np.float32)
    data[..., 3] = 1
    image.pixels.foreach_set(data.ravel())
    image.pack()
    z = WATER + 0.004
    part = solid([(xs[0], ys[0], z), (xs[-1], ys[0], z), (xs[-1], ys[-1], z), (xs[0], ys[-1], z)], [(0, 1, 2, 3)], 0xFFFFFF)
    uv = part.data.uv_layers.new(name="wall").data
    for loop in part.data.loops:
        uv[loop.index].uv = ((0, 0), (1, 0), (1, 1), (0, 1))[loop.vertex_index]
    m = Made("froth")
    read = m.nodes.new("ShaderNodeTexImage")
    read.image = image
    m.links.new(m.uv, read.inputs["Vector"])
    m.finish((0.9, 0.95, 0.95, 1), 0.5)
    clear, both = m.nodes.new("ShaderNodeBsdfTransparent"), m.nodes.new("ShaderNodeMixShader")
    m.links.new(read.outputs["Color"], both.inputs[0])
    m.links.new(clear.outputs[0], both.inputs[1])
    m.links.new(m.shader.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    part.data.materials.clear()
    part.data.materials.append(m.material)
    part.visible_shadow = False
    return part


def lantern(at, foot, size, glass=0xFFE2A6):
    """An iron lantern: four panes in a frame under a pointed hood, on a plate at height `foot`."""
    iron, lit = paint(IRON, 0.5, 0.7, kind="metal"), paint(glass, 0.25, 0, 1.1)
    x, y, _ = at
    half, high = size, size * 2.3
    parts = [box((x, y, foot + 0.008), (half * 2.5, half * 2.5, 0.016), iron, 0.003), box((x, y, foot + 0.016 + high / 2), (half * 1.7, half * 1.7, high), lit, 0)]
    for i in (-1, 1):
        parts += [box((x + i * half, y + k * half, foot + 0.016 + high / 2), (0.012, 0.012, high), iron, 0.002) for k in (-1, 1)]
    top = foot + 0.016 + high
    parts.append(box((x, y, top + 0.006), (half * 2.6, half * 2.6, 0.012), iron, 0.003))
    parts += place([drum((0, 0, 0), half * 1.75, half * 1.5, iron, half * 0.35, 4)], (x, y, top + 0.012 + half * 0.75), (0, 0, 45))
    return parts + [ball((x, y, top + 0.03 + half * 1.5), 0.016, iron, 3)]


def stone_side(side, ends):
    """A tile of stone bridge: two courses of dressed blocks under a coping, and toward the water an arch and its pier."""
    s, rng = Side(side), np.random.default_rng(len(ends) * 7 + ord(side))
    mortar, parts = paint(0x8C8272, 0.95, kind="stone"), []
    parts.append(s.block((0, 1), (0.012, 0.128), (-0.02, 15 * ART), mortar, 0))
    course = 15 * ART / 2
    for row, cuts in enumerate(((0, 0.27, 0.56, 0.8, 1), (0, 0.15, 0.41, 0.68, 0.9, 1))):
        for a, b in zip(cuts, cuts[1:]):
            deep = rng.uniform(-0.004, 0.004)
            parts.append(s.block((a + 0.003, b - 0.003), (deep, 0.14 + deep), (row * course + 0.002, (row + 1) * course - 0.002), granite(rng), 0.011))
    for a, b in ((0, 0.36), (0.36, 0.7), (0.7, 1)):
        parts.append(s.block((a + 0.002, b - 0.002), (-0.022, 0.162), (15 * ART, 18.9 * ART), granite(rng), 0.016))
    if side in "se":
        parts += arch(s, rng)
    for u in {"start": (0.16,), "end": (0.84,), "both": (0.16, 0.84)}.get(ends, ()):
        at = s.at(u, 0.07)
        parts += [s.block((u - w, u + w), (0.07 - w, 0.07 + w), (z0 * ART, z1 * ART), granite(rng), b) for w, z0, z1, b in ((0.112, -1, 3, 0.012), (0.098, 3, 12, 0.012), (0.098, 12.2, 22, 0.012), (0.12, 22, 25, 0.02), (0.075, 25, 26.5, 0.014))]
        iron = paint(IRON, 0.5, 0.7, kind="metal")
        rows = [(0.052, 26.5), (0.05, 27.4), (0.03, 28.2), (0.022, 29.5), (0.018, 33), (0.026, 33.4), (0.026, 34), (0.017, 34.4), (0.016, 38.4), (0.034, 39.2)]
        parts.append(skin([[(at[0] + r * math.cos(a), at[1] + r * math.sin(a), z * ART) for a in np.linspace(0, math.tau, 18, endpoint=False)] for r, z in rows], iron, caps=True))
        parts += lantern(at, 39.2 * ART, 0.046)
    return parts


def arch(s, rng):
    """The bridge's face below the deck, open under a ring of wedge stones, and the pier that carries it."""
    parts, half, spring, rise = [], 0.4, WATER + 0.02, 0.215
    top, middle = -0.005, 0.54
    for i in range(40):
        u0, u1 = i / 40, (i + 1) / 40
        off = min(1.0, abs((u0 + u1) / 2 - middle) / half)
        low = spring + rise * math.sqrt(1 - off * off) if off < 1 else WATER - 0.05
        if low < top - 0.004:
            parts.append(s.block((u0, u1), (0.006, 0.15), (low, top), granite(rng) if i % 5 == 0 else paint(0xB5A996, 0.92, kind="stone"), 0))
    stones = 13
    for i in range(stones):
        a0, a1 = math.pi * (i + 0.04) / stones, math.pi * (i + 0.96) / stones
        verts = []
        for v in (-0.014, 0.16):
            for a, grow in ((a0, 0.0), (a1, 0.0), (a1, 0.052), (a0, 0.052)):
                verts.append(s.at(middle + (half + grow) * math.cos(a), v, spring + (rise + grow) * math.sin(a)))
        parts.append(solid(verts, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], granite(rng), 0.004))
    # Under the arch it is dark, as far as can be seen through it from above.
    parts.append(s.block((-0.18, 0.64), (0.3, 0.32), (WATER - 0.05, -0.03), paint(0x17181A, 1.0), 0))
    parts.append(s.block((0, 1), (-0.02, 0.15), (-0.045, -0.002), granite(rng), 0.01))
    parts += [s.outward(0.06, WATER - 0.06, WATER + 0.05, 0.105, 0.13, granite(rng, 0.62)), s.outward(0.06, WATER + 0.05, -0.06, 0.1, 0.12, granite(rng)), s.outward(0.06, -0.06, -0.03, 0.112, 0.135, granite(rng))]
    return parts + [froth([(s.at(0.06, 0.0), 0.1), (s.at(0.06, -0.07), 0.055)], 0.1)]


def timber_post(s, u, high, rng, lean=0.0):
    """A round post with a weathered, chamfered cap and an iron band."""
    x, y, _ = s.at(u, 0.02)
    wood = paint(blend(OAK, 0x9B9284, rng.uniform(0.1, 0.45)), 0.85, kind="post")
    rows = [(0.046, -0.02), (0.045, 0.1), (0.043, high * 0.7), (0.042, high - 0.012), (0.034, high), (0.012, high + 0.012)]
    parts = [skin([[(x + lean * z + r * (1 + 0.03 * math.sin(3 * a + u * 9)) * math.cos(a), y + r * (1 + 0.03 * math.cos(4 * a + u * 5)) * math.sin(a), z) for a in np.linspace(0, math.tau, 20, endpoint=False)] for r, z in rows], wood, caps=True)]
    parts.append(drum((x + lean * high * 0.86, y, high * 0.88), 0.0455, 0.018, paint(IRON, 0.6, 0.6, kind="metal"), sides=20))
    return parts


def hemp(points, thick):
    """A laid rope: three strands turning round each other along a line."""
    points = np.asarray(points, float)
    along = np.linspace(0, len(points) - 1, len(points) * 6)
    line = np.stack([np.interp(along, range(len(points)), points[:, k]) for k in range(3)], -1)
    way = np.gradient(line, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    side = np.cross(way, (0.0, 0.0, 1.0))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(side, way)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    look = paint(ROPE, 0.95, kind="cloth")
    return [tube([tuple(p) for p in line + thick * 0.55 * (side * np.cos(length * 60 + k * math.tau / 3)[:, None] + up * np.sin(length * 60 + k * math.tau / 3)[:, None])], thick * 0.6, look) for k in range(3)]


def timber_side(side, lamp, stops, look):
    """A tile of footbridge or pier: posts, a sawn handrail and a slack rope, and toward the water its piles and braces."""
    s, rng = Side(side), np.random.default_rng(look * 101 + ord(side) + 3 * len(stops))
    high = (25 if lamp else 21) * ART
    ends = [u for u, name in ((0.06, "start"), (0.94, "end")) if stops in (name, "both")]
    parts = timber_post(s, 0.5, high, rng, rng.uniform(-0.03, 0.03))
    for u in ends:
        parts += timber_post(s, u, 21 * ART, rng)
    a, b = (0.03 if 0.06 in ends else 0.0), (0.97 if 0.94 in ends else 1.0)
    grey = [paint(blend(OAK, 0xA39A8B, rng.uniform(0.05, 0.5)), 0.85, kind="wood") for _ in range(3)]
    # Handrail: two boards that meet over the post; the second look has a newer board let in.
    joint = 0.5
    parts += [s.block((a, joint - 0.002), (-0.012, 0.052), (17.6 * ART, 19.4 * ART), grey[0], 0.007), s.block((joint + 0.002, b), (-0.012, 0.052), (17.6 * ART, 19.4 * ART), paint(0xC69A66, 0.8, kind="wood") if look == 1 else grey[1], 0.007)]
    nail = paint(IRON, 0.5, 0.8, kind="metal")
    parts += [ball(s.at(u, 0.02 + dv, 19.45 * ART), 0.006, nail, 2, (1, 1, 0.5)) for u in (joint - 0.02, joint + 0.02) for dv in (-0.014, 0.014)]
    hold = sorted([0.5, *ends])
    knots = ([(0.0, 8.6)] if 0.06 not in ends else []) + [(u, 12.0) for u in hold] + ([(1.0, 8.6)] if 0.94 not in ends else [])
    line = []
    for (u0, z0), (u1, z1) in zip(knots, knots[1:]):
        for t in np.linspace(0, 1, 9)[: 9 if u1 == knots[-1][0] else 8]:
            slack = -2.4 * math.sin(math.pi * t) if z0 == z1 else 0.0
            # Level where it runs on into the next tile, steep at the post.
            eased = t * t if z0 < z1 else 1 - (1 - t) ** 2
            line.append(s.at(u0 + (u1 - u0) * t, -0.03, (z0 + (z1 - z0) * eased + slack) * ART))
    parts += hemp(line, 0.0125)
    for u in hold:
        x, y, _ = s.at(u, 0.02)
        parts += [torus((x, y, z * ART), 0.05, 0.011, paint(ROPE, 0.95, kind="cloth")) for z in (11.4, 12.3)]
    if side in "se":
        parts += underside(s, rng, grey)
    else:
        parts.append(s.block((0, 1), (-0.03, 0.0), (-0.1, -0.004), grey[2], 0.006))
    if lamp:
        parts += lantern(s.at(0.5, 0.02), high + 0.008, 0.038)
    if look == 2 and side in "se":
        # A coil of spare line hung on the post.
        middle = s.at(0.5, -0.045, 0.27)
        turn = (90, 0, 0) if s.level else (0, 90, 0)
        parts += [torus(tuple(np.array(middle) + rng.normal(0, 0.004, 3)), 0.062 + 0.007 * k, 0.0085, paint(blend(ROPE, 0x7A6A50, 0.15 * k), 0.95, kind="cloth"), turn) for k in range(4)]
    return parts


def underside(s, rng, grey):
    """What carries the deck: a beam on a round pile, two braces, and weed where the tide reaches."""
    x, y, _ = s.at(0.5, 0.03)
    around = np.linspace(0, math.tau, 22, endpoint=False)

    def sleeve(grow, z0, z1, color, ragged=0.0):
        rows = [[(x + grow * math.cos(a), y + grow * math.sin(a), z + (ragged * math.sin(a * 5 + 1) if z == z1 else 0)) for a in around] for z in (z0, (z0 + z1) / 2, z1)]
        return skin(rows, paint(color, 0.8, kind="post"))

    parts = [sleeve(0.058, WATER - 0.06, -0.02, blend(OAK, 0x5A4C3C, 0.6)), sleeve(0.0605, WATER - 0.05, WATER + 0.1, 0x3A3528, 0.012), sleeve(0.063, WATER - 0.05, WATER + 0.035, 0x46552C, 0.012)]
    parts += [s.block((0, 0.498), (-0.022, 0.06), (-0.105, -0.012), grey[2], 0.008), s.block((0.502, 1), (-0.022, 0.06), (-0.105, -0.012), grey[0], 0.008)]
    for u, way in ((0.14, 1), (0.86, -1)):
        foot, top = np.array(s.at(0.5 - 0.03 * way, -0.028, WATER + 0.1)), np.array(s.at(u, -0.012, -0.07))
        parts.append(tube([tuple(foot), tuple((foot + top) / 2 + (0, 0, 0.003)), tuple(top)], 0.018, grey[1]))
    bolt = paint(IRON, 0.5, 0.7, kind="metal")
    parts += [ball(s.at(u, -0.026, -0.055), 0.0105, bolt, 2) for u in (0.12, 0.44, 0.56, 0.88)]
    return parts + [froth([((x, y), 0.06)], 0.085)]


def pieces():
    """Every piece by name, as the client asks for them (see bridgePictures.ts)."""
    found = {f"road-{side}-{ends}": (stone_side, side, ends) for side in "ns" for ends in ("none", "start", "end", "both")}
    for side in "nsew":
        for stops in ("none", "start", "end", "both"):
            found[f"timber-{side}-lamp-{stops}"] = (timber_side, side, True, stops, 0)
            for look in range(3 if stops == "none" else 1):
                found[f"timber-{side}-plain-{stops}" + (f"-{look}" if stops == "none" else "")] = (timber_side, side, False, stops, look)
    return found


def catch(verts):
    """Something level that shows only the shadows on it."""
    part = solid(verts, [(0, 1, 2, 3)], 0xCFC2AC)
    part.is_shadow_catcher = True
    return part


def shoot(name, samples, folder):
    """One piece as premultiplied pixels, rows from the top, and where its picture goes."""
    kit.reset()
    make, *how = pieces()[name]
    parts = make(*how)
    bpy.context.view_layer.update()
    every = np.concatenate([[tuple(part.matrix_world @ v.co) for v in part.to_mesh().vertices] for part in parts])
    seen = every[every[:, 2] > WATER - 0.02]
    corners = np.concatenate([seen, seen - np.outer((seen[:, 2] - WATER) / HIGH.z, np.array(HIGH))])
    s = Side(how[0])
    deck = [s.at(u, v) for u, v in ((-1.5, 0.0), (2.5, 0.0), (2.5, 1.0), (-1.5, 1.0))]
    afternoon(corners, HIGH).location.z += WATER - 0.02
    # The game paints the deck's own shadow on the water.
    catch(deck).visible_shadow = False
    catch([(-9, -9, WATER), (9, -9, WATER), (9, 9, WATER), (-9, 9, WATER)])
    place = frame(corners)
    bpy.context.scene.render.film_transparent = True
    path = folder / f"{name}.webp"
    kit.render(path, round(place["w"] * SCALE), round(place["h"] * SCALE), samples, quality=100, clear=True)
    image = bpy.data.images.load(str(path))
    wide, high = image.size
    pixels = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = thinned(pixels.reshape(-1, 4)).reshape(high, wide, 4)[::-1]
    pixels[..., :3] *= pixels[..., 3:]
    return pixels, (place["x"], place["y"], place["w"], place["h"])


def main():
    parser = argparse.ArgumentParser(prog="bridges.py")
    parser.add_argument("names", nargs="*", help="pieces to render; all when empty")
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    unknown = [n for n in args.names if n not in pieces()]
    if unknown:
        parser.error(f"no piece called {', '.join(unknown)}")
    args.out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        shots = {name: shoot(name, DRAFT_SAMPLES if args.draft else SAMPLES, Path(folder)) for name in args.names or pieces()}
    sheet, places = pack(shots, SCALE, 6)
    save(sheet, args.out / "bridges.webp")
    (args.out / "bridges.json").write_text(json.dumps({"scale": SCALE, "frames": places}, separators=(",", ":"), sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
