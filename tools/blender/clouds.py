"""Renders the street view's clouds: heaps of real vapour that sunlight scatters through, for the sheet clouds.ts reads.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/clouds.py -- RAW [number ...]
    blender --background --factory-startup --python-exit-code 1 --python tools/blender/clouds.py -- RAW --pack OUT

The first renders the numbered clouds (all of them if none is given) to the folder RAW; the second lays them out on one
sheet. The game mixes a cloud's light for itself, so each is rendered once for every way light reaches it. On the sheet
red is how lit it is by a sun on the left and green by one on the right, blue is how much of a sun behind it comes
through, and alpha is how much sky it hides. The light of the open sky is in both red and green.
"""
import argparse
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
import openvdb  # noqa: E402

import kit  # noqa: E402
from behindGlass import bled, pixels_of, save  # noqa: E402

# These have to agree with clouds.ts: a cloud's place on the sheet in pixels, and how many lie across and down.
WIDE, HIGH, ACROSS, DOWN = 768, 336, 2, 4
SAMPLES = 64
# The size of the box a cloud floats in, and how many cells of vapour there are along each side of it.
BOX = (4.0, 1.75, 1.75)
CELLS = (384, 168, 168)
# Where in the box its flat foot is.
FOOT = 0.2
DENSITY = 40.0
# The billows, large to small: about how many cells across they are, and how far they stand out.
BILLOWS = ((70, 0.07), (38, 0.08), (21, 0.052), (12, 0.03), (7, 0.014))
# Light goes from drop to drop many times before it leaves a cloud: that is what makes it white.
BOUNCES = 40
# How bright each kind of light is in the pictures, where nothing may be too bright to tell apart; and how bright the
# brightest billows are made on the sheet.
SUN, SKY = 3.4, 0.2
WHITEST = 0.94
# How a sun high on one side and behind the viewer, and one behind the cloud, stand: tilt and turn in degrees.
LEFT, RIGHT, BEHIND = (48, 0, -52), (48, 0, 52), (98, 0, 180)

# Each cloud's heaps: how far along it stands, how wide it is and how high it towers, as shares of the box.
HEAPS = (
    ((0.24, 0.12, 0.34), (0.38, 0.17, 0.72), (0.54, 0.16, 0.92), (0.7, 0.13, 0.55), (0.83, 0.08, 0.28)),
    ((0.18, 0.09, 0.2), (0.34, 0.13, 0.4), (0.5, 0.13, 0.34), (0.66, 0.15, 0.52), (0.82, 0.09, 0.24)),
    ((0.3, 0.13, 0.42), (0.45, 0.16, 0.6), (0.6, 0.13, 0.94), (0.68, 0.12, 0.8), (0.8, 0.08, 0.3)),
    ((0.16, 0.07, 0.16), (0.3, 0.1, 0.26), (0.46, 0.11, 0.3), (0.62, 0.1, 0.22), (0.76, 0.1, 0.28), (0.88, 0.05, 0.14)),
    ((0.32, 0.12, 0.7), (0.42, 0.14, 0.88), (0.58, 0.16, 0.6), (0.74, 0.12, 0.4)),
    ((0.36, 0.1, 0.28), (0.5, 0.13, 0.46), (0.64, 0.1, 0.32)),
    ((0.14, 0.07, 0.24), (0.28, 0.12, 0.5), (0.44, 0.14, 0.76), (0.58, 0.13, 0.54), (0.74, 0.13, 0.66), (0.87, 0.07, 0.3)),
    ((0.4, 0.08, 0.2), (0.52, 0.1, 0.3), (0.63, 0.07, 0.18)),
)


def waves(rng, size):
    """Random noise whose lumps are about `size` cells across, from -1 to 1 or so."""
    shape = CELLS
    freq = [np.fft.fftfreq(n) for n in shape[:2]] + [np.fft.rfftfreq(shape[2])]
    r = np.sqrt(freq[0][:, None, None] ** 2 + freq[1][None, :, None] ** 2 + freq[2][None, None, :] ** 2) * size
    band = np.exp(-((r - 1.0) ** 2) / 0.18)
    phases = rng.standard_normal(r.shape) + 1j * rng.standard_normal(r.shape)
    out = np.fft.irfftn(phases * band, s=shape, axes=(0, 1, 2))
    return (out / out.std()).astype(np.float32)


def joined(there, seed):
    """Which of the cells that are `there` hang together with `seed`: no scrap of cloud floats by itself."""
    half = there[::2, ::2, ::2]
    known = seed[::2, ::2, ::2] & half
    count = 0
    while count != (count := int(known.sum())):
        for _ in range(4):
            for axis in range(3):
                known = known | np.roll(known, 1, axis) | np.roll(known, -1, axis)
            known &= half
    return known.repeat(2, 0).repeat(2, 1).repeat(2, 2)


def vapour(number):
    """How thick the cloud is in every cell: heaps on a flat foot, billowing like a cauliflower and frayed at the edges."""
    rng = np.random.default_rng(number * 97 + 11)
    x, y, z = np.meshgrid(*[(np.arange(n, dtype=np.float32) + 0.5) / n for n in CELLS], indexing="ij")
    x, y, z = x * BOX[0], (y - 0.5) * BOX[1], z * BOX[2]
    height = z
    # The air bends everything a little, so that no heap is a ball.
    x, y, z = (side + 0.045 * waves(rng, 110) + 0.02 * waves(rng, 50) for side in (x, y, z))
    deep = np.full(CELLS, -1.0, dtype=np.float32)
    top = BOX[2] - 0.22 - FOOT
    for middle, wide, tall in HEAPS[number]:
        count = 3 + round(tall * 7)
        for i in range(count):
            t = i / max(1, count - 1)
            r = BOX[0] * wide * (0.62 - 0.3 * t) * rng.uniform(0.85, 1.12)
            r = min(r, 0.62)
            cx = BOX[0] * middle + rng.normal(0, 0.32) * r * (0.6 + t)
            cy = rng.uniform(-0.3, 0.3) * r
            cz = FOOT + r * 0.35 + t * max(0.0, top * tall - r * 1.35)
            deep = np.maximum(deep, r - np.sqrt((x - cx) ** 2 + (y - cy) ** 2 + ((z - cz) * 1.06) ** 2))
    # Billows grow outward from sharp creases, small ones on large ones.
    heap = deep > 0.12
    deep += 0.035
    deep = deep + sum(share * (np.abs(waves(rng, size)) - 0.75) for size, share in BILLOWS)
    wisps = waves(rng, 20) * 0.7 + waves(rng, 9) * 0.5
    # Its foot is flat where the air is cold enough, with a little hanging down.
    under = height - FOOT - 0.02 * waves(rng, 90) - 0.016 * waves(rng, 26)
    deep = np.minimum(deep, under * 1.4)
    # Its tops are crisp where it grows, and it frays where dry air eats at it.
    frayed = 0.03 + 0.1 * np.clip(0.5 * waves(rng, 60) - 0.1 + 0.7 * np.clip(1 - (height - FOOT) / 0.45, 0, 1), 0, 1)
    thick = np.clip((deep + 0.3 * frayed * wisps) / frayed, 0, 1) ** 1.3
    thick *= joined(thick > 0.02, heap)
    # Nothing may touch the sides of its box, where it would be cut off.
    for axis, n in enumerate(CELLS):
        edge = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * 0.045)
        thick *= np.clip(edge, 0, 1).reshape([-1 if a == axis else 1 for a in range(3)])
    return thick.astype(np.float32)


def raise_cloud(number, raw):
    file = raw / f"cloud-{number}.vdb"
    grid = openvdb.FloatGrid()
    grid.copyFromArray(vapour(number), tolerance=0.004)
    grid.name = "density"
    grid.transform = openvdb.createLinearTransform(voxelSize=BOX[0] / CELLS[0])
    openvdb.write(str(file), grids=[grid])
    bpy.ops.object.volume_import(filepath=str(file))
    cloud = bpy.context.object
    cloud.location = (-BOX[0] / 2, -BOX[1] / 2, 0)
    material = bpy.data.materials.new("vapour")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    made = nodes.new("ShaderNodeVolumePrincipled")
    made.inputs["Color"].default_value = (0.995, 0.996, 1.0, 1)
    made.inputs["Density"].default_value = DENSITY
    made.inputs["Anisotropy"].default_value = 0.35
    links.new(made.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Volume"])
    cloud.data.materials.append(material)
    return file


def photograph(number, raw, samples):
    kit.reset()
    file = raise_cloud(number, raw)
    scene = bpy.context.scene
    view = bpy.data.cameras.new("eye")
    view.type, view.ortho_scale, view.clip_end = "ORTHO", BOX[0], 40
    eye = bpy.data.objects.new("eye", view)
    # Seen from a little below, as clouds are.
    lean = math.radians(5)
    eye.location = (0, -12 * math.cos(lean), BOX[2] / 2 - 12 * math.sin(lean))
    eye.rotation_euler = (math.pi / 2 + lean, 0, 0)
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.film_transparent = True
    scene.cycles.volume_step_rate = 1.0

    def shoot(name, sun, strength):
        for lamp in [o for o in scene.objects if o.type == "LIGHT"]:
            bpy.data.objects.remove(lamp)
        if sun is not None:
            kit.sun(sun, 0xFFFFFF, SUN, 3.0)
        # Bright overhead, and duller where it only comes back from the sea.
        kit.sky(((0, 0x6A7078), (0.5, 0xB8C4CC), (1, 0xFFFFFF)), strength)
        kit.render(raw / f"cloud-{number}-{name}.webp", WIDE, HIGH, samples, 100, True, plain=True, bounces=BOUNCES)
    shoot("left", LEFT, 0)
    shoot("right", RIGHT, 0)
    shoot("behind", BEHIND, 0)
    shoot("sky", None, SKY)
    file.unlink()


def linear(px):
    return np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)


def shown(px):
    return np.clip(np.where(px <= 0.0031308, px * 12.92, 1.055 * np.power(np.maximum(px, 0), 1 / 2.4) - 0.055), 0, 1)


def pack(raw, out):
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for row in range(DOWN):
        cells = []
        for number in range(row * ACROSS, (row + 1) * ACROSS):
            left, right, behind, sky = (pixels_of(raw / f"cloud-{number}-{name}.webp") for name in ("left", "right", "behind", "sky"))
            there = np.clip(sky[..., 3], 0, 1)
            open_sky = linear(sky[..., :3]).mean(axis=2)
            light = [linear(left[..., :3]).mean(axis=2) + open_sky, linear(right[..., :3]).mean(axis=2) + open_sky, linear(behind[..., :3]).mean(axis=2)]
            whitest = float(np.percentile(np.maximum(light[0], light[1])[there > 0.9], 97))
            light = [shown(band * linear(np.float64(WHITEST)) / whitest) for band in light]
            cell = np.stack([*light, np.maximum(there, 2 / 255)], axis=2)
            cell[..., :3] = bled(cell, 14, 0.2)
            cells.append(cell)
            print(number, "lit", [round(float(np.percentile(band[there > 0.9], q)), 2) for band in light for q in (5, 50, 98)], "hides", round(float((there > 0.5).mean()), 2))
        rows.append(np.concatenate(cells, axis=1))
    # Rows count from the bottom.
    save(np.concatenate(rows[::-1]), out / "clouds.webp")


def main():
    parser = argparse.ArgumentParser(prog="clouds.py")
    parser.add_argument("raw", type=Path)
    parser.add_argument("numbers", nargs="*", type=int)
    parser.add_argument("--pack", type=Path)
    parser.add_argument("--samples", type=int, default=SAMPLES)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    raw = args.raw.resolve()
    raw.mkdir(parents=True, exist_ok=True)
    if args.pack:
        pack(raw, args.pack.resolve())
        return
    for number in args.numbers or range(len(HEAPS)):
        photograph(number, raw, args.samples)


if __name__ == "__main__":
    main()
