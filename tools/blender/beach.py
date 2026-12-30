"""Renders what stands in Beach Town: its stalls, landmarks, the home hut, palms, rocks, umbrellas, torches and small finds.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/beach.py -- WORK [--draft] [--pack] [piece ...]

Each piece is photographed by itself into the folder WORK, all of them when none is named, so one can be done again without
the rest. `--pack` then sets everything in WORK on the sheets of apps/client/src/art/beach and writes `places.json`, which
says where on its sheet each picture is and how far from the piece's own corner (or foot) it goes, in sheet pixels.
"""
import argparse
import json
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
from afloat import eye, pack, save  # noqa: E402
from cars import shoot, soften  # noqa: E402
from driftwood import DRIFTWOOD  # noqa: E402
from greens import HIGH, SHADOW  # noqa: E402
from island_props import fresh  # noqa: E402
from seaside import PIECES  # noqa: E402
from solids import ACROSS, HALF_H, HALF_W, RISE, afternoon  # noqa: E402
from stalls import STALLS  # noqa: E402
from upholstery import look  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "beach"
SAMPLES, DRAFT_SAMPLES = 128, 20
# Sheet pixels to one of the game's world pixels.
SCALE = 1.5
QUALITY = 78
MARGIN = 3
# Which sheet a piece goes on: the ferry's view needs no small finds, and the hut and stalls are asked for first.
SHEETS = {"stalls": 4, "sights": 3, "strand": 6}
# Carried about, so it throws no shadow of its own on the sand.
CARRIED = ("parcel",)


def everything():
    """Every piece by name: the sheet it goes on, and what builds its back and front, or only its one part."""
    found = {name: ("stalls", halves) for name, halves in STALLS.items()}
    found.update(PIECES)
    found.update(DRIFTWOOD)
    return found


def framed(parts):
    """The picture that takes in the parts and the shadow they throw on the ground, as corner and size in world pixels."""
    deps = bpy.context.evaluated_depsgraph_get()
    found = []
    for part in parts:
        mesh = part.evaluated_get(deps).to_mesh()
        at = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", at)
        at = np.c_[at.reshape(-1, 3), np.ones(len(mesh.vertices))] @ np.array(part.matrix_world).T
        found.append(at[:, :3])
    at = np.concatenate(found)
    at = np.concatenate([at, at - np.outer(np.maximum(at[:, 2], 0) / HIGH.z, np.array(HIGH))])
    x, y = (at[:, 0] + at[:, 1]) * HALF_W, (at[:, 0] - at[:, 1]) * HALF_H - at[:, 2] * RISE
    left, top = int(np.floor(x.min())) - MARGIN, int(np.floor(y.min())) - MARGIN
    return left, top, int(np.ceil(x.max())) + MARGIN - left, int(np.ceil(y.max())) + MARGIN - top


def above_ground(parts):
    """Cuts off whatever is buried: no light reaches it, so it would show as a black rim along the sand."""
    deps = bpy.context.evaluated_depsgraph_get()
    for part in parts:
        if part.type != "MESH":
            continue
        turn = part.matrix_world.to_3x3()
        mesh = bpy.data.meshes.new_from_object(part.evaluated_get(deps))
        if min(((part.matrix_world @ v.co).z for v in mesh.vertices), default=0) >= 0:
            bpy.data.meshes.remove(mesh)
            continue
        work = bmesh.new()
        work.from_mesh(mesh)
        level, up = part.matrix_world.inverted() @ Vector((0, 0, 0)), turn.transposed() @ Vector((0, 0, 1))
        bmesh.ops.bisect_plane(work, geom=[*work.verts, *work.edges, *work.faces], plane_co=level, plane_no=up.normalized(), clear_inner=True)
        work.to_mesh(mesh)
        work.free()
        part.modifiers.clear()
        part.data = mesh


def show(parts, on):
    for part in parts:
        part.visible_camera = on


def photograph(halves, samples, folder, shaded=True):
    """The pictures of one piece, one for each half; the shadow on the sand, if it is `shaded`, goes with the first."""
    kit.reset()
    # Cloth is kept from piece to piece, and goes with the scene it was made in.
    look.kept.clear()
    built = [fresh(build)[0] for build in halves]
    every = [part for half in built for part in half]
    bpy.context.view_layer.update()
    above_ground(every)
    bpy.context.view_layer.update()
    box = framed(every)
    size = round(box[2] * SCALE), round(box[3] * SCALE)
    floor = afternoon(np.zeros((1, 3)), HIGH)
    eye(box, 1)
    pictures = []
    for half in built:
        show(every, False)
        show(half, True)
        pictures.append(shoot(folder / "half.webp", *size, samples))
    if not shaded:
        return pictures, box
    show(every, False)
    floor.visible_camera = floor.is_shadow_catcher = True
    floor.location.z += 0.01
    shade = soften(shoot(folder / "shade.webp", *size, max(16, samples // 3))[..., 3:], 1) * SHADOW
    shade[shade < 0.03] = 0
    under = np.concatenate([np.zeros_like(pictures[0][..., :3]), np.clip(shade, 0, 1)], -1)
    pictures[0] = pictures[0] + under * (1 - pictures[0][..., 3:])
    return pictures, box


def halves_of(name, count):
    return [name] if count == 1 else [f"{name}-back", f"{name}-front"]


def bare_rim(picture):
    """Clears the margin round a picture, where softening the shadow leaves a faint line and nothing else belongs."""
    rim = int(MARGIN * SCALE) - 1
    inside = np.zeros_like(picture)
    inside[rim:-rim, rim:-rim] = picture[rim:-rim, rim:-rim]
    return inside


def sheets(work):
    """Packs all that was photographed into the game's sheets."""
    OUT.mkdir(parents=True, exist_ok=True)
    known, listing = everything(), {"scale": SCALE, "sheets": {}}
    for title, columns in SHEETS.items():
        shots = {}
        for name, (sheet, halves) in known.items():
            if sheet != title:
                continue
            kept = np.load(work / f"{name}.npz")
            for i, half in enumerate(halves_of(name, len(halves))):
                shots[half] = bare_rim(kept[f"p{i}"].astype(np.float32)), tuple(kept["box"])
        sheet, places = pack(shots, SCALE, columns)
        save(sheet, OUT / f"{title}.webp", QUALITY)
        listing["sheets"][title] = {name: [int(v) for v in place[:4]] + [float(v) for v in place[4:]] for name, place in sorted(places.items())}
    (OUT / "places.json").write_text(json.dumps(listing, indent=1) + "\n")


def main():
    parser = argparse.ArgumentParser(prog="beach.py")
    parser.add_argument("work", type=Path)
    parser.add_argument("names", nargs="*", help="pieces to photograph; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, and a picture of each piece to look at")
    parser.add_argument("--pack", action="store_true", help="only make the sheets from what is in WORK")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    work, known = args.work.resolve(), everything()
    unknown = [n for n in args.names if n not in known]
    if unknown:
        parser.error(f"no piece called {', '.join(unknown)}")
    work.mkdir(parents=True, exist_ok=True)
    if args.pack:
        sheets(work)
        return
    with tempfile.TemporaryDirectory() as folder:
        for name in args.names or known:
            pictures, box = photograph(known[name][1], DRAFT_SAMPLES if args.draft else SAMPLES, Path(folder), name not in CARRIED)
            np.savez_compressed(work / f"{name}.npz", box=np.array(box), **{f"p{i}": p.astype(np.float16) for i, p in enumerate(pictures)})
            if args.draft:
                whole = pictures[0]
                for p in pictures[1:]:
                    whole = p + whole * (1 - p[..., 3:])
                save(whole, work / f"{name}.webp", 90)
            print("done", name, box, flush=True)


if __name__ == "__main__":
    main()
