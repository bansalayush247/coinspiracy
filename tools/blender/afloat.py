"""Photographs of things that stand in the sea: seen as the game's camera sees them, with their shadow and their broken
reflection on the water, and nothing of the water itself, so the game's own sea shows through.

The waterline is z = 0. A scene may be built at any size; `unit` says how many of its units make a tile.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

import kit
from cars import shoot, soften
from solids import ACROSS, HALF_H, HALF_W, RISE, TOWARD, afternoon

QUALITY = 84
GAP = 4
SEA = 0x2B7A92
# How strongly the sea shows a thing upside down and its shadow, and how far from it either is seen, in tiles.
MIRRORED, MIRROR_REACH = 0.36, 0.62
SHADOW, SHADOW_REACH = 0.5, 0.42


def cloud(shape, reach, seed):
    """Soft noise from 0 to 1, its lumps about `reach` pixels wide."""
    picture = np.random.default_rng(seed).normal(0, 1, shape)
    for _ in range(3):
        picture = soften(picture, reach)
    low, high = np.percentile(picture, (1, 99))
    return np.clip((picture - low) / (high - low), 0, 1)


def ramp(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def daylight(unit):
    """The afternoon the whole game is lit by, over open water; returns the water."""
    floor = kit.box((0, 0, -0.05), (60 * unit, 60 * unit, 0.1), kit.paint(SEA, 0.35), 0)
    pavement = afternoon(np.zeros((1, 3)))
    bpy.data.objects.remove(pavement)
    return floor


def framed(parts, unit, wet=True):
    """The picture that takes in all the parts, as its corner and size in world pixels from the origin, with room for what the water shows."""
    deps = bpy.context.evaluated_depsgraph_get()
    at = np.array([tuple(part.matrix_world @ Vector(c)) for part in parts for c in part.evaluated_get(deps).bound_box]) / unit
    x, y = (at[:, 0] + at[:, 1]) * HALF_W, (at[:, 0] - at[:, 1]) * HALF_H
    left, top = math.floor(x.min()) - 2, math.floor((y - at[:, 2] * RISE).min()) - 2
    right, bottom = math.ceil(x.max() + SHADOW_REACH * ACROSS), math.ceil(y.max() + (MIRROR_REACH if wet else 0.1) * ACROSS)
    return left, top, right - left, bottom - top


def eye(box, unit, below=False):
    """Points a flat camera at the picture, from above, or from the same place mirrored in the water."""
    left, top, wide, high = box
    mx, my = left + wide / 2, top + high / 2
    middle = Vector(((mx / HALF_W + my / HALF_H) / 2, (mx / HALF_W - my / HALF_H) / 2, 0)) * unit
    way = Vector((TOWARD.x, TOWARD.y, -TOWARD.z if below else TOWARD.z))
    view = bpy.data.cameras.new("eye")
    view.type, view.clip_end, view.ortho_scale = "ORTHO", 400 * unit, max(wide, high) / ACROSS * unit
    part = bpy.data.objects.new("eye", view)
    part.location = middle + way * 100 * unit
    part.rotation_euler = (-way).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(part)
    bpy.context.scene.camera = part


def rippled(mirror, seed):
    """A reflection as moving water shows it: swaying, broken into bands."""
    high, wide = mirror.shape[:2]
    sway = (cloud((high, wide), 4, seed) - 0.5) * 9 + (cloud((high, wide), 14, seed + 1) - 0.5) * 12
    rows, columns = np.mgrid[0:high, 0:wide]
    moved = mirror[np.clip(rows + (sway * 0.4).astype(int), 0, high - 1), np.clip(columns + sway.astype(int), 0, wide - 1)]
    moved = soften(soften(moved, 2), 2)
    bands = 0.55 + 0.9 * np.repeat(cloud((high, 1), 2, seed + 2), wide, 1) * cloud((high, wide), 9, seed + 3)
    return moved * np.clip(bands, 0, 1)[..., None] * MIRRORED


def waterline(loop, box, scale):
    """For every column of the picture, the lowest row where a plan on the water, corner by corner in tiles, lies."""
    at = np.asarray(loop)
    x, y = ((at[:, 0] + at[:, 1]) * HALF_W - box[0]) * scale, ((at[:, 0] - at[:, 1]) * HALF_H - box[1]) * scale
    columns = np.arange(round(box[2] * scale))
    lowest = np.full(len(columns), -np.inf)
    for xa, ya, xb, yb in zip(x, y, np.roll(x, -1), np.roll(y, -1)):
        if abs(xb - xa) > 1e-6:
            t = (columns - xa) / (xb - xa)
            lowest = np.where((t >= 0) & (t <= 1), np.maximum(lowest, ya + (yb - ya) * t), lowest)
    known = np.isfinite(lowest)
    return np.interp(columns, columns[known], lowest[known])


def photograph(parts, wash, plug, floor, loop, box, scale, samples, folder, seed, unit, land=None):
    """One premultiplied picture of the parts in the water. `wash` is their foam, `plug` hides what a hull has inside, and
    `loop` is their plan at the waterline in tiles; the first two may be None. Nothing is mirrored past `land`, so many world
    pixels across."""
    size = round(box[2] * scale), round(box[3] * scale)

    def show(sea, catcher, things, inside, water):
        floor.visible_camera, floor.is_shadow_catcher = sea, catcher
        for part, seen in ((plug, inside), (wash, water)):
            if part is not None:
                part.hide_render = not seen
        for part in parts:
            part.visible_camera = things

    eye(box, unit)
    show(sea=False, catcher=False, things=True, inside=False, water=True)
    front = shoot(folder / "front.webp", *size, samples)
    show(sea=True, catcher=True, things=False, inside=False, water=False)
    shade = soften(shoot(folder / "shade.webp", *size, max(16, samples // 4))[..., 3:], round(scale * 1.5))
    near = round(SHADOW_REACH * ACROSS * scale / 2)
    shade = shade * SHADOW * np.clip(soften(soften(front[..., 3:], near), near) * 2.4, 0, 1)
    show(sea=False, catcher=False, things=True, inside=True, water=False)
    eye(box, unit, below=True)
    mirror = rippled(shoot(folder / "mirror.webp", *size, max(16, samples // 4))[::-1], seed)
    rows = np.arange(size[1])[:, None] - waterline(loop, box, scale)[None, :]
    mirror = mirror * (1 - ramp(0, MIRROR_REACH * ACROSS * scale, rows))[..., None]
    if land is not None:
        mirror = mirror * ramp(land + 6, land - 6, np.arange(size[0]) / scale + box[0])[None, :, None]
    under = np.concatenate([np.zeros_like(front[..., :3]), shade], -1)
    under = mirror + under * (1 - mirror[..., 3:])
    return front + under * (1 - front[..., 3:])


def bleed(picture):
    """Whole colours from premultiplied ones, run on a little way into what cannot be seen, so edges stay clean when resized."""
    alpha = picture[..., 3:]
    color = np.where(alpha > 0.02, picture[..., :3] / np.maximum(alpha, 1e-3), 0)
    known = (alpha > 0.02).astype(np.float32)
    for reach in (1, 3, 8):
        near = soften(known, reach)
        fresh = (known == 0) & (near > 0.001)
        color = np.where(fresh, soften(color * known, reach) / np.maximum(near, 1e-4), color)
        known = np.where(fresh, 1.0, known)
    return np.concatenate([np.clip(color, 0, 1), alpha], -1)


def smaller(shots, times):
    """The same pictures at a whole number of times less."""
    small = {}
    for name, (picture, box) in shots.items():
        high, wide = (n // times * times for n in picture.shape[:2])
        small[name] = picture[:high, :wide].reshape(high // times, times, wide // times, times, 4).mean((1, 3)), box
    return small


def pack(shots, scale, columns=2):
    """The pictures trimmed and set on shelves of one sheet; returns it, and for each its corner and size there and how far
    from the origin it goes, all in sheet pixels."""
    trimmed = {}
    for name, (picture, box) in shots.items():
        seen = np.argwhere(picture[..., 3] > 0.02)
        (r0, c0), (r1, c1) = seen.min(0), seen.max(0) + 1
        trimmed[name] = picture[r0:r1, c0:c1], box[0] * scale + c0, box[1] * scale + r0
    places, x, y, shelf, wide = {}, 0, 0, 0, 0
    for n, name in enumerate(sorted(trimmed, key=lambda k: -trimmed[k][0].shape[0])):
        piece, dx, dy = trimmed[name]
        if n and n % columns == 0:
            x, y, shelf = 0, y + shelf + GAP, 0
        places[name] = [x, y, piece.shape[1], piece.shape[0], round(dx, 1), round(dy, 1)]
        x, shelf = x + piece.shape[1] + GAP, max(shelf, piece.shape[0])
        wide = max(wide, x - GAP)
    sheet = np.zeros((y + shelf, wide, 4), dtype=np.float32)
    for name, (px, py, w, h, _, _) in places.items():
        sheet[py:py + h, px:px + w] = trimmed[name][0]
    return sheet, places


def save(sheet, path, quality=QUALITY):
    """Writes premultiplied RGBA as a WebP."""
    high, wide = sheet.shape[:2]
    image = bpy.data.images.new("sheet", wide, high, alpha=True)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(bleed(sheet)[::-1].astype(np.float32).ravel())
    image.file_format = "WEBP"
    image.filepath_raw = str(path)
    image.save(quality=quality)
    bpy.data.images.remove(image)
