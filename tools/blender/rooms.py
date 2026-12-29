"""Renders the walk-in rooms as the game sees them, from the shapes tools/blender/rooms.ts wrote.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/rooms.py -- SHAPES OUT [--draft] [--sheet] [seed ...]

A room becomes a folder: its shell, its cut-off front, and one picture for every piece of furniture, all lit together, so
the shell holds the shadows of what stands in it. `places.json` says where each goes, in world pixels from the room's
own corner. `--sheet` also renders the whole room in one picture, to look at.
"""
import argparse
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
import furniture  # noqa: E402
from solids import ACROSS, HALF_H, HALF_W, RIGHT, RISE, TOWARD, Batch, facing, wall_uv, world  # noqa: E402
from upholstery import FADE_TOP, look, sky  # noqa: E402

SAMPLES = 72
DRAFT_SAMPLES = 20
# Pictures hold this many pixels to a world pixel: rooms are looked at closer than streets are.
SCALE = 2
MARGIN = 4
# Finishes that give light, in the full colour they were drawn in.
SHINING = {"glow", "screen"}
# Faces that meet at less than this many degrees belong to one round surface.
ROUND_ANGLE = 28
# How much of its colour the building's outside keeps, out of the room's light.
OUTSIDE = 0.45
QUALITY = 74
# The shell is by far the largest, and mostly plain wall.
SHELL_QUALITY = 60
# How far the building's own front runs on past the room before it is lost in the dark, in tiles.
OUT_SIDE, OUT_DOWN = 2.6, 2.4


def faded(shape):
    """Shapes past the point where the walls are lost in the dark."""
    pts = shape.get("pts")
    if shape["kind"] != "face":
        return False
    return min(p[2] for p in pts) > FADE_TOP or max(p[2] for p in pts) < -OUT_DOWN or max(p[0] for p in pts) < 0.8 - OUT_SIDE or max(p[1] for p in pts) < 0.8 - OUT_SIDE


def is_round(pts):
    if len(pts) < 6:
        return None
    middle = np.mean(pts, axis=0)
    away = np.linalg.norm(np.asarray(pts) - middle, axis=1)
    return (middle, float(away.mean())) if away.std() < 0.12 * away.mean() else None


class Smooth(Batch):
    """A batch whose faces are joined where they meet, so round things shade round and boxes keep their edges."""

    def build(self, made):
        part = super().build(made)
        mesh = part.data
        order = np.empty(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", order)
        paint = np.asarray(self.paints, dtype=np.float32)[order]
        mesh.color_attributes.remove(mesh.color_attributes["paint"])
        mesh.color_attributes.new("paint", "FLOAT_COLOR", "CORNER").data.foreach_set("color", paint.ravel())
        work = bmesh.new()
        work.from_mesh(mesh)
        bmesh.ops.remove_doubles(work, verts=work.verts, dist=2e-5)
        work.to_mesh(mesh)
        work.free()
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(ROUND_ANGLE))
        return part


def raise_layer(shapes, name, room, seed):
    """Stands one layer up as objects, and returns them with every corner, for framing."""
    rng = np.random.default_rng(seed)
    batches, parts, corners, balls = {}, [], [], []

    def batch(key):
        return batches.setdefault(key, Smooth())

    for shape in shapes:
        color, alpha = shape["color"], shape["alpha"]
        if faded(shape):
            continue
        if shape["kind"] == "face":
            pts = [world(p) for p in shape["pts"]]
            n = facing(pts)
            uv = np.asarray(wall_uv(pts, n))
            size = np.ptp(uv, axis=0)
            # Grain runs along the longer way of a board.
            if size[1] > size[0]:
                uv = uv[:, ::-1]
            uv = uv + rng.uniform(0, 40, 2)
            key = look.key(name, room, color, alpha, n, float(size.max()), shape["body"], min(p[2] for p in pts))
            paint = (kit.linear if key[0] in SHINING else kit.natural)(color)
            if name == "walls" and (max(p[2] for p in pts) < 0.01 and n.z < 0.5 or min(p[0] for p in pts) < 0.7 or max(p[1] for p in pts) > -0.7):
                paint = (*(c * OUTSIDE for c in paint[:3]), 1.0)
            batch(key).add(pts, paint, [tuple(p) for p in uv])
            corners += pts
        elif shape["kind"] == "rod":
            a, b = Vector(world(shape["a"])), Vector(world(shape["b"]))
            along = (b - a).normalized()
            side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
            up = along.cross(side)
            ring = [side * math.cos(i * math.tau / 8) * shape["width"] / 2 + up * math.sin(i * math.tau / 8) * shape["width"] / 2 for i in range(8)]
            key = look.key(name, room, color, alpha, Vector((0, 0, 0)), 0.1, False, 1)
            for i in range(8):
                p, q = ring[i], ring[(i + 1) % 8]
                batch(key).add([tuple(a + p), tuple(a + q), tuple(b + q), tuple(b + p)], kit.natural(color))
            corners += [tuple(a), tuple(b)]
        else:
            disc = is_round(shape["pts"])
            at = Vector(world(shape["at"]))
            if disc is not None and alpha > 0.45:
                (u, v), r = disc
                middle = at + RIGHT * u + Vector((0, 0, v))
                # A glint or a shade painted on a ball already standing there.
                if any((middle - m).length < k and r < k * 0.75 for m, k in balls):
                    continue
                balls.append((middle, r))
                key = look.key(name, room, color, 1, Vector((0, 0, 0)), r, False, 1)
                # Round and brown is a flower, a fruit or a bead, never a board.
                parts.append(kit.ball(tuple(middle), r, look.material(("pile", False) if key[0] == "wood" else key, color), 3))
                corners += [tuple(middle + Vector(d) * r) for d in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 1, 0), (0, -1, 0), (0, 0, -1))]
                continue
            if alpha < 0.5:
                continue
            middle = at + TOWARD * 0.02
            pts = [tuple(middle + RIGHT * u + Vector((0, 0, v))) for u, v in shape["pts"]]
            batch(look.key(name, room, color, alpha, TOWARD, 0.1, False, 1)).add(pts, kit.natural(color))
            corners += pts
    parts += [group.build(look.material(key)) for key, group in batches.items()]
    return parts, corners


def bounds(corners):
    c = np.asarray(corners)
    x = (c[:, 0] + c[:, 1]) * HALF_W
    y = (c[:, 0] - c[:, 1]) * HALF_H - c[:, 2] * RISE
    left, top = math.floor(x.min()) - MARGIN, math.floor(y.min()) - MARGIN
    return {"x": left, "y": top, "w": math.ceil((x.max() + MARGIN - left) / 2) * 2, "h": math.ceil((y.max() + MARGIN - top) / 2) * 2}


def aim(place):
    """Points a flat camera at a rectangle of the game's world pixels."""
    mx, my = place["x"] + place["w"] / 2, place["y"] + place["h"] / 2
    middle = Vector(((mx / HALF_W + my / HALF_H) / 2, (mx / HALF_W - my / HALF_H) / 2, 0))
    part = bpy.data.objects.get("above")
    if part is None:
        part = bpy.data.objects.new("above", bpy.data.cameras.new("above"))
        part.data.type, part.data.clip_end = "ORTHO", 400
        bpy.context.scene.collection.objects.link(part)
        bpy.context.scene.camera = part
    part.data.ortho_scale = max(place["w"], place["h"]) / ACROSS
    part.location = middle + TOWARD * 150
    part.rotation_euler = (-TOWARD).to_track_quat("-Z", "Y").to_euler()


def lamp(kind, at, target, power, color, size=1.0, tall=None):
    data = bpy.data.lights.new("lamp", kind)
    data.energy, data.color = power, color
    if kind == "AREA":
        data.shape, data.size, data.size_y = "RECTANGLE", size, tall or size
    else:
        data.shadow_soft_size = size
    part = bpy.data.objects.new("lamp", data)
    part.location = at
    if target is not None:
        part.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    part.visible_camera = part.visible_glossy = False


def light_room(data):
    """A big soft light over the open side, daylight through each window, and every lamp in the room lit."""
    w, d, dim = data["w"], data["d"], data["room"] == "arcade"
    sky.dome((0.16, 0.14, 0.24) if dim else (0.62, 0.60, 0.62), 0.55 if dim else 0.5)
    middle = (w / 2, -d / 2, 0)
    lamp("AREA", (w * 0.12, -(d + 2.5), 7.5), middle, (2600 if dim else 1150 if data["floor"] == "marble" else 1500) * (w * d / 80) ** 0.5, (0.72, 0.66, 1.0) if dim else (1.0, 0.87, 0.72), 2.6)
    if dim:
        # The neon tubes round the walls.
        for z, color in ((2.85, (1.0, 0.25, 0.6)), (1.9, (0.2, 0.95, 0.9))):
            lamp("AREA", (w / 2, -1.2, z), (w / 2, -4, z - 1.6), 420, color, w - 3.6, 0.1)
            lamp("AREA", (1.2, -d / 2, z), (4, -d / 2, z - 1.6), 420, color, d - 3.6, 0.1)
    for at, wide, high, way in sky.windows(data["shell"]["walls"]):
        out = Vector((0, -1, 0)) if way == "n" else Vector((1, 0, 0))
        lamp("AREA", Vector(at) + out * 0.08, Vector(at) + out * 2 + Vector((0, 0, -1.5)), 30, (1.0, 0.9, 0.76), wide, high)
    for f in data["pieces"]:
        x, y = f["c"] + f["w"] / 2, f["r"] + f["d"] / 2
        if f["piece"] == "lamp":
            lamp("POINT", (x, -y, 1.42), None, 16, (1.0, 0.66, 0.34), 0.12)
        if f["piece"] == "tv" or f["piece"] == "cabinet":
            lamp("POINT", (x + 0.5, -y - 0.5, 1.0), None, 5, (0.5, 0.72, 1.0), 0.2)
        if f["piece"] in ("candles", "sanctum", "sideShrine"):
            lamp("POINT", (x, -y - 0.45 * f["d"], 1.25), None, 10, (1.0, 0.6, 0.28), 0.15)


def show(layers, names, states):
    """Lets the camera see only these layers; the others still throw shadows and light, but for a piece's other states."""
    away = {name for name in states if name not in names} | {states[name] for name in names if name in states}
    if names == {"front"}:
        # Its ends reach into the back walls, where no light comes.
        away.add("shell")
    for name, parts in layers.items():
        for part in parts:
            part.hide_render = name in away
        for part in parts:
            part.visible_camera = name in names


def flatten(path, backdrop):
    """Lays a picture over the colour the game shows behind the room: its soft edges need no transparency then, which would take most of the file."""
    image = bpy.data.images.load(str(path))
    wide, high = image.size
    px = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    bpy.data.images.remove(image)
    px = px.reshape(high, wide, 4)
    back = np.array([(backdrop >> s & 255) / 255 for s in (16, 8, 0)], dtype=np.float32)
    px[..., :3] = px[..., :3] * px[..., 3:] + back * (1 - px[..., 3:])
    px[..., 3] = 1
    flat = bpy.data.images.new("flat", wide, high, alpha=False)
    flat.pixels.foreach_set(px.ravel())
    flat.filepath_raw, flat.file_format = str(path), "WEBP"
    flat.save(quality=SHELL_QUALITY)
    bpy.data.images.remove(flat)


def main():
    parser = argparse.ArgumentParser(prog="rooms.py")
    parser.add_argument("shapes", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("seeds", nargs="*", help="rooms to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--sheet", action="store_true", help="only the whole room in one picture")
    parser.add_argument("--turn", type=float, default=math.inf, help="stop after this many seconds and exit with 3; run again to go on, as pictures already there are kept")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    listing = out / "places.json"
    places = json.loads(listing.read_text()) if listing.exists() else {}
    start = None
    samples = DRAFT_SAMPLES if args.draft else SAMPLES
    for file in sorted(args.shapes.glob("*.json"), key=lambda f: int(f.stem)):
        if args.seeds and file.stem not in args.seeds:
            continue
        data = json.loads(file.read_text())
        names = ["shell", *(n for f in data["pieces"] for n in (f["i"], *(s["name"] for s in f["states"]))), "front"]
        wanted = [n for n in names if not (out / file.stem / f"{n}.webp").exists()]
        if not wanted and not args.sheet:
            continue
        kit.reset()
        start = start or time.monotonic()
        look.start(data)
        # The states a piece can be left in, each with the piece it stands in for.
        layers, frames, states = {}, {}, {}
        for name, shapes in (("shell", data["shell"]["floor"] + data["shell"]["walls"]), ("front", data["shell"]["front"])):
            layers[name], corners = raise_layer(shapes, "walls" if name == "shell" else name, data["room"], data["seed"])
            c = np.asarray(corners)
            low = (0.8 - OUT_SIDE, -9e9, -OUT_DOWN)
            frames[name] = bounds(np.clip(c, (low[0], -9e9, low[2]), (9e9, OUT_SIDE - 0.8, FADE_TOP)))
        for f in data["pieces"]:
            made, soft, left = furniture.build(f, data)
            parts, corners = raise_layer(left, f["piece"], data["room"], data["seed"] * 100 + f["i"])
            layers[f["i"]], corners = parts + made, corners + soft
            frames[f["i"]] = bounds(corners)
            for state in f["states"]:
                states[state["name"]] = f["i"]
                layers[state["name"]], corners = raise_layer(state["shapes"], f["piece"], data["room"], data["seed"] * 100 + f["i"])
                frames[state["name"]] = bounds(corners)
        light_room(data)
        scene = bpy.context.scene
        scene.render.film_transparent = True
        scene.render.use_persistent_data = True

        def shoot(names, place, path):
            show(layers, names, states)
            aim(place)
            path.parent.mkdir(parents=True, exist_ok=True)
            kit.render(path, round(place["w"] * SCALE), round(place["h"] * SCALE), samples, QUALITY, clear=True)

        if args.sheet:
            shoot(set(layers) - set(states), frames["shell"], out / f"sheet-{file.stem}.webp")
            continue
        places[file.stem] = {str(name): p for name, p in frames.items()}
        listing.write_text(json.dumps(places, sort_keys=True) + "\n")
        for name in wanted:
            if time.monotonic() - start > args.turn:
                sys.exit(3)
            shoot({name}, frames[name], out / file.stem / f"{name}.webp")
            if name == "shell":
                flatten(out / file.stem / "shell.webp", data["backdrop"])


main()
