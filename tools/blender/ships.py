"""Renders the game's ships and boats as its camera sees them, each lying in the water on every heading the game shows.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/ships.py -- [ship ...] [--draft] [--out FOLDER]

Each ship becomes one sheet, NAME.webp, with its shadow, its reflection and the foam at its waterline. `ships.json` says
where on the sheet each heading is and how far from the ship's middle it goes, in sheet pixels, `scale` to a world pixel.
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
from mathutils import Matrix  # noqa: E402

import kit  # noqa: E402
from afloat import cloud, daylight, framed, pack, photograph, ramp, save, smaller  # noqa: E402
from boats import BOATS  # noqa: E402
from cars import held_out, soften  # noqa: E402
from shipyard import K, SHIPS, launch  # noqa: E402
from solids import Made  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "ships"
SAMPLES, DRAFT_SAMPLES = 160, 24
# Turns from east, as Blender counts them; the map's south is Blender's -y.
TURNS = {"e": 0, "n": 90, "w": 180, "s": -90}
# The headings each ship is seen on, how many sheet pixels make a world pixel, and whether it is always under way.
SHOWN = {
    "island-ferry": dict(headings="esn", scale=3.0, moving=False),
    "steamer": dict(headings="eswn", scale=1.5, moving=True),
    "liner": dict(headings="ew", scale=1.5, moving=True),
    "freighter": dict(headings="eswn", scale=1.5, moving=True),
    "sloop": dict(headings="eswn", scale=1.5, moving=True),
    "cutter": dict(headings="ew", scale=1.5, moving=True),
    "junk": dict(headings="s", scale=1.5, moving=True),
    "ketch": dict(headings="ew", scale=1.5, moving=True),
    "dayboat": dict(headings="eswn", scale=1.5, moving=True),
    "trawler": dict(headings="ew", scale=1.5, moving=False),
    "lobster-boat": dict(headings="ew", scale=1.5, moving=False),
    "longliner": dict(headings="ew", scale=1.5, moving=False),
    "seiner": dict(headings="ew", scale=1.5, moving=False),
    "crabber": dict(headings="ew", scale=1.5, moving=False),
    "gillnetter": dict(headings="ew", scale=1.5, moving=False),
    "squid-boat": dict(headings="eswn", scale=1.5, moving=True),
    "scalloper": dict(headings="eswn", scale=1.5, moving=True),
}
SHIPS.update(BOATS)
# A sheet for the camera close by, and how many times smaller the ship's usual one is.
CLOSE = {"island-ferry": 2}
# The foam's detail, in pixels to a unit of length, and how far it reaches round the hull.
FOAM_FINE, FOAM_REACH = 26, 3.6


def foam(hull, moving):
    """The white water along the hull: a lacy lap at rest, and a wave folding off the bow under way."""
    long, wide = hull.long / 2 + FOAM_REACH, hull.beam / 2 + FOAM_REACH
    xs, ys = np.arange(-long, long, 1 / FOAM_FINE), np.arange(-wide, wide, 1 / FOAM_FINE)
    x, y = np.meshgrid(xs, ys)
    side = hull.side(lambda t: 0 * t)
    half = np.interp(xs, side[:, 0], side[:, 1], left=-1, right=-1)
    # Away from the hull across the ship, and past its ends.
    across = np.abs(y) - half
    past = np.maximum(xs - side[-1, 0], side[0, 0] - xs)
    away = np.where(past > 0, np.hypot(np.maximum(past, 0), np.maximum(np.abs(y) - np.where(xs < 0, side[0, 1], 0.05), 0)), across)
    big, small, fine = cloud(x.shape, 16, 3), cloud(x.shape, 5, 4), cloud(x.shape, 2, 5)
    lace = 0.45 * big + 0.35 * small + 0.2 * fine
    lap = ramp(0.55, 0.0, away) * ramp(0.34, 0.62, lace + 0.24 * ramp(0.25, 0, away))
    rise = np.zeros_like(x)
    if moving:
        behind = side[-1, 0] - xs
        reach = hull.long * 0.62
        run = np.clip(behind / reach, 0, 1)
        broad = hull.beam / 7.6
        crest = (0.12 + 2.1 * run ** 0.85) * broad
        breadth = (0.42 + 0.95 * run) * broad
        wave = np.exp(-((away - crest) / breadth) ** 2) * ramp(-0.1, 0.5, behind) * (1 - run) ** 0.9 * (away > -0.4)
        inside = ramp(crest + 0.1, 0.0, away) * (1 - run) ** 0.7 * (behind > 0)
        streaks = soften(cloud(x.shape, 3, 8), 1)
        lap = np.maximum(lap, np.maximum(wave * ramp(0.2, 0.52, lace + 0.42 * wave), inside * ramp(0.42, 0.72, 0.55 * lace + 0.45 * streaks) * 0.75))
        rise = 0.5 * wave * (0.65 + 0.7 * small) * broad
        wake = ramp(side[0, 0] + 0.2, side[0, 0] - 0.3, xs) * ramp(side[0, 1] * 1.05, side[0, 1] * 0.5, np.abs(y)) * ramp(-long, -long + 1.8, xs)
        lap = np.maximum(lap, wake * ramp(0.32, 0.6, lace) * 0.85)
    rows, columns = x.shape
    image = bpy.data.images.new("foam", columns, rows, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    data = np.ones((rows, columns, 4), dtype=np.float32)
    data[..., 0] = np.clip(lap, 0, 1)
    data[..., 1] = np.clip(rise * 2.2, 0, 1)
    image.pixels.foreach_set(data.ravel())
    image.pack()
    step = 3
    gx, gy, gz = x[::step, ::step], y[::step, ::step], rise[::step, ::step] + 0.012
    part = kit.skin(np.stack([gx, gy, gz], -1), 0xFFFFFF, closed=False)
    uv = part.data.uv_layers.new(name="wall").data
    corner = np.empty(len(part.data.loops), dtype=np.int32)
    part.data.loops.foreach_get("vertex_index", corner)
    flat = np.stack([(gx.ravel() + long) / (2 * long), (gy.ravel() + wide) / (2 * wide)], -1)
    uv.foreach_set("uv", flat[corner].astype(np.float32).ravel())
    m = Made("foam")
    read = m.nodes.new("ShaderNodeTexImage")
    read.image = image
    m.links.new(m.uv, read.inputs["Vector"])
    split = m.nodes.new("ShaderNodeSeparateColor")
    m.links.new(read.outputs["Color"], split.inputs[0])
    white, swell = split.outputs[0], split.outputs[1]
    m.shader.inputs["Subsurface Weight"].default_value = 0.2
    m.finish(m.mix((0.13, 0.4, 0.45, 1), (0.9, 0.95, 0.95, 1), m.sums("MULTIPLY", white, 1.4, True)), 0.45, white, 0.04)
    clear, both = m.nodes.new("ShaderNodeBsdfTransparent"), m.nodes.new("ShaderNodeMixShader")
    m.links.new(m.sums("MAXIMUM", white, m.sums("MULTIPLY", swell, 0.55, True)), both.inputs[0])
    m.links.new(clear.outputs[0], both.inputs[1])
    m.links.new(m.shader.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    part.data.materials.clear()
    part.data.materials.append(m.material)
    part.visible_shadow = part.visible_glossy = False
    return part


def floor_of(hull):
    """The hull's plan at the waterline, which nothing below the ship can be seen through."""
    side = hull.side(lambda t: 0 * t)
    loop = [(x, -w, 0.0) for x, w, _ in side] + [(x, w, 0.0) for x, w, _ in side[::-1]]
    return kit.solid(loop, [tuple(range(len(loop)))], held_out())


def photographs(name, samples, folder):
    """A ship's picture on each of its headings, with where each goes round the ship's middle."""
    look = SHOWN[name]
    kit.reset()
    parts, hull = launch(name)
    wash, shut, floor = foam(hull, look["moving"]), floor_of(hull), daylight(K)
    bpy.context.view_layer.update()
    group = [*parts, wash, shut]
    rest = {part.name: part.matrix_world.copy() for part in group}
    shots = {}
    for seed, heading in enumerate(look["headings"]):
        spin = Matrix.Rotation(math.radians(TURNS[heading]), 4, "Z")
        for part in group:
            part.matrix_world = spin @ rest[part.name]
        bpy.context.view_layer.update()
        box = framed([*parts, wash], K)
        loop = np.array([tuple(shut.matrix_world @ v.co) for v in shut.data.vertices]) / K
        shots[heading] = photograph(parts, wash, shut, floor, loop, box, look["scale"], samples, folder, 30 + seed * 5, K), box
    return shots


def main():
    parser = argparse.ArgumentParser(prog="ships.py")
    parser.add_argument("ships", nargs="*", help="ships to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    unknown = [name for name in args.ships if name not in SHIPS]
    if unknown:
        parser.error(f"no ship called {', '.join(unknown)}")
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    listing = out / "ships.json"
    for name in args.ships or SHIPS:
        with tempfile.TemporaryDirectory() as folder:
            shots = photographs(name, DRAFT_SAMPLES if args.draft else SAMPLES, Path(folder))
        scale = SHOWN[name]["scale"]
        sheets = {name: (shots, scale)}
        if name in CLOSE:
            sheets = {f"{name}-near": (shots, scale), name: (smaller(shots, CLOSE[name]), scale / CLOSE[name])}
        for title, (pictures, size) in sheets.items():
            sheet, places = pack(pictures, size)
            save(sheet, out / f"{title}.webp")
            # Read only now: another ship may have been rendered meanwhile.
            listed = json.loads(listing.read_text()) if listing.exists() else {}
            listed[title] = {"scale": size, "frames": places}
            listing.write_text("{\n" + ",\n".join(f'"{k}": {json.dumps(v, separators=(",", ":"))}' for k, v in sorted(listed.items())) + "\n}\n")
            print(f"{title}: {sheet.shape[1]}x{sheet.shape[0]}")


if __name__ == "__main__":
    main()
