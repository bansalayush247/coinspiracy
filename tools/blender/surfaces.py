"""Models what the street view's walls, roofs and streets are made of, and bakes each into one seamless square sheet.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/surfaces.py -- [--out FOLDER] [NAME ...]

Every brick, tile, stone and blade is a piece of its own, laid by hand and seen from straight above. A sheet holds three
greys side by side: how high each spot stands, how light it is against the colour it is laid over (middle grey changes
nothing), and a mask of joints, bare wood, rust, cracks or moss. `surfaces.json` says how many tiles each one covers, how
deep it is, how many courses and pieces to a course it has, and the mean of each grey, which is all that shows from afar.
Nothing here uses the graphics card.
"""
import argparse
import fcntl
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

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "surfaces"
# Pixels a side of a finished sheet, and how many times finer it is worked out.
SIZE, FINE = 512, 2
N = SIZE * FINE
# Between two greys as many pixels of either go on past its edge, since the picture's packing smears one into the other.
GUTTER = 8
MODEL_SAMPLES, SKY_SAMPLES = 9, 96
# How much of the sheet is repeated round its edges while the sky lights it, so that light crosses them too.
MARGIN = 48
# How far past its edges, as a share of the sheet, everything goes on, or the outermost pixels would see nothing.
BRIM = 1 / 64
# The light a flat surface gives back in the sky's bake.
FLAT = 0.55
GAMMA = 1 / 2.2
QUALITY = 70

# ---------- Patterns that repeat at the sheet's edges; rows run up ----------

ups, acrosses = (np.mgrid[0:N, 0:N] + 0.5) / N


def wave(seed, power=1.0, low=1, high=N, busy=(1, 1)):
    """Noise about 0 with a spread of 1; `power` steers it from grit to clouds, `busy` says how fast it changes across and up."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(N)[:, None] * N * max(busy) / busy[1]
    fx = np.fft.rfftfreq(N)[None, :] * N * max(busy) / busy[0]
    f = np.hypot(fx, fy)
    keep = (f >= low) & (f <= high)
    out = np.fft.irfft2(np.fft.rfft2(rng.normal(0, 1, (N, N))) * np.where(keep, np.maximum(f, 1e-6) ** -power, 0), (N, N))
    return ((out - out.mean()) / out.std()).astype(np.float32)


def look(field, u, v):
    """What a pattern holds at places given as shares of the sheet, across and up."""
    px, py = np.asarray(u) * N - 0.5, np.asarray(v) * N - 0.5
    i, j = np.floor(px).astype(int), np.floor(py).astype(int)
    a, b = px - i, py - j
    left = field[j % N, i % N] * (1 - b) + field[(j + 1) % N, i % N] * b
    right = field[j % N, (i + 1) % N] * (1 - b) + field[(j + 1) % N, (i + 1) % N] * b
    return left * (1 - a) + right * a


def rise(x, low, high):
    """0 below `low`, 1 above `high` and smooth between."""
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def soft(picture, times=1):
    for _ in range(times):
        picture = (picture * 2 + np.roll(picture, 1, 0) + np.roll(picture, -1, 0) + np.roll(picture, 1, 1) + np.roll(picture, -1, 1)) / 6
    return picture


def small(picture):
    return picture.reshape(SIZE, FINE, SIZE, FINE).mean(axis=(1, 3))


def cells(seed, count, bend=0.012):
    """How far each spot is from the line between its two nearest of `count` points, as a share of the sheet."""
    rng = np.random.default_rng(seed)
    x = acrosses + (wave(seed + 1, 1.4, 3, 60) * bend + wave(seed + 2, 1.0, 20, 200) * bend * 0.12)
    y = ups + (wave(seed + 3, 1.4, 3, 60) * bend + wave(seed + 4, 1.0, 20, 200) * bend * 0.12)
    first = np.full((N, N), 9.0, dtype=np.float32)
    second = first.copy()
    for px, py in rng.uniform(0, 1, (count, 2)):
        d = np.hypot((x - px + 0.5) % 1 - 0.5, (y - py + 0.5) % 1 - 0.5)
        second = np.minimum(second, np.maximum(first, d))
        first = np.minimum(first, d)
    return second - first


def cracks(seed, count, thick, some=0.3):
    """Thin broken lines that wander and fade in and out; `thick` is a share of the sheet."""
    thin = thick * (0.7 + 0.5 * rise(wave(seed + 9, 1.2, 4, 60), -1, 1.5))
    return (1 - rise(cells(seed, count), thin * 0.4, thin)) * rise(wave(seed + 5, 1.6, 1, 12), some - 0.25, some + 0.35)


def pits(seed, count, least, most, size=(1.0, 1.0)):
    """Round holes, many small and few large, from 0 to 1 deep; radii in tiles."""
    rng = np.random.default_rng(seed)
    out = np.zeros((N, N), dtype=np.float32)
    for _ in range(count):
        r = least + (most - least) * rng.random() ** 4
        stamp(out, rng.random(), rng.random(), r / size[0], r * rng.uniform(0.7, 1) / size[1], lambda d: np.sqrt(np.clip(1 - d * d, 0, 1)))
    return out


def stamp(out, u, v, ru, rv, shape):
    """Presses a round mark into a pattern, keeping whichever is deeper; `shape` tells its depth from middle to rim."""
    ci, cj = u * N, v * N
    i = np.arange(math.floor(ci - ru * N) - 1, math.ceil(ci + ru * N) + 2)
    j = np.arange(math.floor(cj - rv * N) - 1, math.ceil(cj + rv * N) + 2)
    d = np.hypot((i[None, :] + 0.5 - ci) / (ru * N), (j[:, None] + 0.5 - cj) / (rv * N))
    spot = np.ix_(j % N, i % N)
    out[spot] = np.maximum(out[spot], shape(d))


# ---------- The model ----------

class Model:
    """Everything a sheet shows, piece by piece, in tiles; what crosses one edge comes back in at the other."""

    def __init__(self, size):
        self.size = size
        self.step = 1.6 * max(size) / N
        self.points, self.facts, self.quads, self.count = [], [], [], 0

    def grid(self, x, y, z, tone, mask=0.0):
        """A piece of surface over a grid of places; tone and mask hold for all of it or for each place."""
        rows, cols = x.shape
        facts = np.stack([np.broadcast_to(np.asarray(f, dtype=np.float32), x.shape) for f in (z, tone, mask)], axis=-1).reshape(-1, 3)
        k = np.arange(rows * cols).reshape(rows, cols)
        quads = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], axis=-1).reshape(-1, 4)
        self.add(np.stack([x, y, np.broadcast_to(z, x.shape)], axis=-1).reshape(-1, 3), facts, quads)

    def add(self, points, facts, quads):
        wide, high = self.size
        brim = BRIM * max(self.size)
        low, top = points[:, :2].min(axis=0), points[:, :2].max(axis=0)
        for dx in (-wide, 0, wide):
            for dy in (-high, 0, high):
                if top[0] + dx <= -brim or low[0] + dx >= wide + brim or top[1] + dy <= -brim or low[1] + dy >= high + brim:
                    continue
                self.points.append((points + (dx, dy, 0)).astype(np.float32))
                self.facts.append(facts)
                self.quads.append(quads + self.count)
                self.count += len(points)

    def bed(self, z, tone=1.0, mask=0.0):
        """The bed everything else is laid in, from patterns over the whole sheet."""
        share = np.linspace(0, 1, SIZE + 1)
        u, v = np.meshgrid(share, share)

        def at(f):
            return look(f, u, v) if isinstance(f, np.ndarray) else f
        self.grid(u * self.size[0], v * self.size[1], np.broadcast_to(at(z), u.shape), at(tone), at(mask))

    def piece(self, at, wide, high, top, edge, tone, ragged=None, chips=None, face=None, tilt=(0.0, 0.0), turn=0.0, mask=0.0):
        """
        A flat piece from its lower left corner, its rim rounded over `edge` tiles. `ragged` and `chips` say how far each
        spot of the rim is eaten away, `face` how the top is worn, all as functions of the place on the sheet.
        """
        cols, rows = (max(6, math.ceil(side / self.step) + 1) for side in (wide, high))
        u, v = np.meshgrid(np.linspace(0, wide, cols), np.linspace(0, high, rows))
        mu, mv = u - wide / 2, v - high / 2
        x = at[0] + wide / 2 + mu * math.cos(turn) - mv * math.sin(turn)
        y = at[1] + high / 2 + mu * math.sin(turn) + mv * math.cos(turn)
        su, sv = x / self.size[0], y / self.size[1]
        dx, dy = np.minimum(u, wide - u), np.minimum(v, high - v)
        inside = np.where((dx < edge) & (dy < edge), edge - np.hypot(edge - dx, edge - dy), np.minimum(dx, dy))
        if ragged is not None:
            inside = inside - ragged(su, sv)
        if chips is not None:
            inside = inside - chips(su, sv) * (1 - rise(np.minimum(dx, dy), edge * 1.5, edge * 5))
        lip = np.clip(inside / edge, 0, 1)
        z = top - edge * 0.85 * (1 - np.sqrt(1 - (1 - lip) ** 2)) + tilt[0] * mu + tilt[1] * mv
        if face is not None:
            z = z + face(su, sv) * lip
        self.grid(x, y, np.where(inside <= 0, top - edge * 6, z), tone(su, sv) if callable(tone) else tone, mask)

    def bake(self):
        """Heights, tones and masks as the pieces lie, `N` pixels a side."""
        points, facts, quads = (np.concatenate(part) for part in (self.points, self.facts, self.quads))
        low = float(np.percentile(facts[:, 0], 0.5)) - 0.2
        shown = facts.copy()
        # Light is never less than none, so heights are told from well below the lowest.
        shown[:, 0] = np.maximum(shown[:, 0] - low, 0)
        kit.reset()
        part = mesh_of(points, quads, shown)
        material = bpy.data.materials.new("facts")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        told = nodes.new("ShaderNodeAttribute")
        told.attribute_name = "facts"
        shine = nodes.new("ShaderNodeEmission")
        links.new(told.outputs["Vector"], shine.inputs["Color"])
        links.new(shine.outputs[0], nodes["Material Output"].inputs["Surface"])
        part.data.materials.append(material)
        seen = shoot(self.size, N, MODEL_SAMPLES)
        return seen[..., 0] + low, seen[..., 1], seen[..., 2]


def mesh_of(points, quads, facts=None):
    mesh = bpy.data.meshes.new("sheet")
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.astype(np.float32).ravel())
    mesh.loops.add(quads.size)
    mesh.loops.foreach_set("vertex_index", quads.astype(np.int32).ravel())
    mesh.polygons.add(len(quads))
    mesh.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    if facts is not None:
        mesh.attributes.new("facts", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", facts.astype(np.float32).ravel())
    mesh.update(calc_edges=True)
    mesh.validate()
    part = bpy.data.objects.new("sheet", mesh)
    bpy.context.scene.collection.objects.link(part)
    return part


def shoot(size, pixels, samples, denoise=False):
    """The scene from straight above, covering `size` tiles from the origin, as plain numbers whose rows run up."""
    scene = bpy.context.scene
    view = bpy.data.cameras.new("above")
    view.type = "ORTHO"
    view.ortho_scale = max(size)
    view.clip_end = 50
    eye = bpy.data.objects.new("above", view)
    eye.location = (size[0] / 2, size[1] / 2, 20)
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = denoise
    scene.cycles.seed = 7
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 3
    scene.render.resolution_x = scene.render.resolution_y = pixels
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x, scene.render.pixel_aspect_y = (side / min(size) for side in size)
    scene.render.filter_size = 1.0
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    with tempfile.TemporaryDirectory() as folder, open(Path(tempfile.gettempdir()) / "council-render.lock", "w") as gate:
        fcntl.flock(gate, fcntl.LOCK_EX)
        scene.render.filepath = str(Path(folder) / "sheet.exr")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath)
        out = np.empty(pixels * pixels * 4, dtype=np.float32)
        image.pixels.foreach_get(out)
        bpy.data.images.remove(image)
    return out.reshape(pixels, pixels, 4)


def skylight(height, size):
    """How much of an even sky, and of the light its neighbours pass on, reaches each spot: 1 on open flat ground."""
    kit.reset()
    scene = bpy.context.scene
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
    scene.world = world
    k = np.arange(-MARGIN, SIZE + MARGIN)
    x, y = np.meshgrid((k + 0.5) / SIZE * size[0], (k + 0.5) / SIZE * size[1])
    z = height[np.ix_(k % SIZE, k % SIZE)]
    points = np.stack([x, y, z], axis=-1).reshape(-1, 3)
    n = len(k)
    at = np.arange(n * n).reshape(n, n)
    part = mesh_of(points, np.stack([at[:-1, :-1], at[:-1, 1:], at[1:, 1:], at[1:, :-1]], axis=-1).reshape(-1, 4))
    part.data.shade_smooth()
    material = bpy.data.materials.new("plaster")
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (FLAT, FLAT, FLAT, 1)
    shader.inputs["Roughness"].default_value = 1.0
    shader.inputs["Specular IOR Level"].default_value = 0.0
    part.data.materials.append(material)
    return np.clip(shoot(size, SIZE, SKY_SAMPLES, denoise=True)[..., 1] / FLAT, 0, 1.2)


class Sheet:
    """A finished material: heights in tiles, tones as shares of the plain colour's light, and its mask."""

    def __init__(self, size, height, tone, mask, laid=(0, 0), shade=1.0, quality=QUALITY):
        self.size, self.height, self.tone, self.mask = size, height, tone, mask
        self.laid, self.shade, self.quality = laid, shade, quality

    def panels(self):
        height = small(self.height)
        low, high = np.percentile(height, (0.05, 99.95))
        light = skylight(np.clip(height, low, high), self.size) ** self.shade
        tone = np.maximum(small(self.tone) * light, 1e-4) ** GAMMA
        self.deep = float(high - low)
        return [(height - low) / (high - low), tone / tone.mean() / 2, small(self.mask)]


# ---------- What things are made of ----------

def brick():
    """Hand-laid stretcher bond: every brick fired a little differently, its arrises knocked about, in raked lime mortar."""
    size, laid = (1.0, 1.0), (9, 26)
    rng = np.random.default_rng(101)
    m = Model(size)
    wide, high, joint = size[0] / laid[0], size[1] / laid[1], 0.0044
    m.bed(-0.0036 + wave(102, 0.5, 60) * 0.00035 + wave(103, 1.4, 4, 60) * 0.0004, 1 + wave(104, 1.0, 8, 200) * 0.07, 1.0)
    ragged, chips, creases, firing = wave(105, 0.9, 30, 400), wave(106, 1.1, 14, 160), wave(107, 0.8, 30, 500, (0.35, 1)), wave(108, 1.4, 6, 90)
    for row in range(laid[1]):
        for col in range(laid[0]):
            fired = math.exp(rng.normal(0, 0.15)) * (0.6 if rng.random() < 0.06 else 1.24 if rng.random() < 0.07 else 1)
            lean = rng.normal(0, 1)
            m.piece(
                ((col + 0.5 * (row % 2)) * wide + joint / 2 + rng.normal(0, 0.0007), row * high + joint / 2 + rng.normal(0, 0.0005)),
                wide - joint + rng.normal(0, 0.0007), high - joint + rng.normal(0, 0.0005), rng.normal(0, 0.0005), 0.0022,
                lambda u, v, fired=fired, lean=lean: fired * np.exp(0.09 * look(firing, u, v) + 0.035 * lean * look(creases, u, v)),
                lambda u, v: 0.0004 + look(ragged, u, v) * 0.00032,
                lambda u, v: np.clip(look(chips, u, v) - 1.15, 0, 1.4) * 0.0042,
                lambda u, v: look(creases, u, v) * 0.00022,
                (rng.normal(0, 0.012), rng.normal(0, 0.03)), rng.normal(0, 0.005),
            )
    height, tone, mask = m.bake()
    face = 1 - mask
    holes = pits(109, 900, 0.0006, 0.0034)
    height += wave(110, 0.35, 80) * 0.00012 - face * holes * 0.0011
    salts = np.clip(wave(111, 1.5, 2, 60) * 0.6 + wave(112, 0.6, 40, 300) * 0.5 - 1.1, 0, 1)
    smears = np.clip(wave(113, 1.2, 10, 200) - 1.7, 0, 1) * face
    tone *= (1 + wave(114, 0.2, 80) * 0.05) * (1 - face * holes * 0.25) * (1 + face * salts * 0.5)
    return Sheet(size, height, tone, np.clip(mask + smears * 0.7, 0, 1), laid, 1.1)


def boards():
    """Painted weatherboards, each lapping the one below, with raised grain; the mask says where paint lets go first."""
    size, laid = (2.0, 1.0), (512, 14)
    rng = np.random.default_rng(201)
    m = Model(size)
    high, proud = size[1] / laid[1], 0.0085
    grain, sway = wave(202, 0.75, 12, busy=(1, 22)), wave(203, 1.5, 1, 30, (1, 4))
    for row in range(laid[1]):
        share = np.linspace(0, 1, 34)
        x = np.linspace(0, size[0], 640)
        u, v = np.meshgrid(x, share)
        lap = row * high + look(sway, x / size[0], np.full_like(x, (row + 0.5) / laid[1])) * 0.0007
        y = lap + v * (high + 0.012)
        slip = rng.random()
        # Thick at its foot and rounded there, thin where the next board covers it.
        z = proud * (1 - v) - 0.0022 * (1 - np.sqrt(np.clip(1 - (1 - np.clip(v / 0.05, 0, 1)) ** 2, 0, 1)))
        z += look(grain, u / size[0] + slip, v * high * 0.98 + row * high) * 0.00028 + look(sway, u / size[0], np.full_like(u, row / laid[1])) * 0.0004
        tone = np.full_like(u, math.exp(rng.normal(0, 0.035)))
        joint = rng.random() * size[0]
        gap = 1 - rise(np.abs((u - joint + size[0] / 2) % size[0] - size[0] / 2), 0.0012, 0.0034)
        nails = np.zeros_like(u)
        for x0 in (joint - 0.02, joint + 0.02, joint + size[0] / 2):
            nails = np.maximum(nails, 1 - rise(np.hypot((u - x0 + size[0] / 2) % size[0] - size[0] / 2, (v - 0.2) * high), 0.0014, 0.0032))
        m.grid(u, y, z - gap * 0.004 - nails * 0.0007, tone * (1 - 0.5 * gap) * (1 - 0.22 * nails), gap * 0.4 + nails * 0.3)
    height, tone, mask = m.bake()
    down = (ups * laid[1]) % 1
    lines = soft(wave(204, 0.75, 12, busy=(1, 22)))
    brush = wave(205, 0.6, 30, 400, (0.2, 1))
    flakes = wave(206, 1.15, 5, 260, (0.7, 1)) * 0.6 + wave(207, 0.5, 40, 400) * 0.25 + (0.35 - down) * 0.9
    bubbles = np.clip(wave(208, 0.9, 30, 200) - 2.0, 0, 1)
    height += brush * 0.00005 + bubbles * 0.0005
    tone *= 1 + brush * 0.012 + np.clip(lines, -2.5, 2.5) * 0.018 + wave(209, 1.5, 1, 30) * 0.02 - rise(down, 0.75, 1.0) * 0.08
    return Sheet(size, height, tone, np.clip(np.maximum(mask, 0.5 + flakes * 0.2), 0, 1), laid)


def planks():
    """Bare boards laid side by side, along the sheet: knots, open grain, split ends and nail heads."""
    size, laid = (2.0, 1.0), (512, 10)
    rng = np.random.default_rng(301)
    m = Model(size)
    high, gap = size[1] / laid[1], 0.0048
    m.bed(-0.02, 0.18, 1.0)
    ragged, cup = wave(302, 1.2, 6, 200, (1, 2)), wave(303, 1.6, 1, 14, (1, 3))
    ends = []
    for row in range(laid[1]):
        start = rng.random() * size[0]
        lengths = [1.0] if rng.random() < 0.4 else [rng.uniform(0.36, 0.64)]
        lengths = lengths if lengths[0] == 1 else [lengths[0], 1 - lengths[0]]
        for share in lengths:
            tone = math.exp(rng.normal(0, 0.15))
            ends.append((row, start, tone))
            m.piece(
                (start, row * high + gap / 2 + rng.normal(0, 0.0006)), share * size[0] - 0.0035, high - gap, rng.normal(0, 0.0011), 0.0026, tone,
                lambda u, v: 0.0004 + look(ragged, u, v) * 0.0005, None,
                lambda u, v: look(cup, u, v) * 0.0007, (0.0, rng.normal(0, 0.016)),
            )
            start += share * size[0]
    height, tone, mask = m.bake()
    face = 1 - mask
    # Growth rings drawn out along the board, bent round the knots.
    bend = np.zeros((N, N), dtype=np.float32)
    knots = np.zeros((N, N), dtype=np.float32)
    for _ in range(9):
        u, v, r = rng.random(), (rng.integers(laid[1]) + rng.uniform(0.3, 0.7)) / laid[1], rng.uniform(0.006, 0.014)
        stamp(bend, u, v, r * 5 / size[0], r * 3.0, lambda d: np.exp(-d * d * 3.2) * (d < 1))
        stamp(knots, u, v, r / size[0], r * 0.8, lambda d: np.clip(1.15 - d * d, 0, 1))
    slip = (np.floor(ups * laid[1]).astype(int) * 389) % N
    along = (np.arange(N)[None, :] + slip) % N
    figure = np.take_along_axis(wave(304, 1.35, 2, 70, (1, 9)), along, axis=1)
    fibres = np.take_along_axis(wave(305, 0.55, 20, busy=(1, 26)), along, axis=1)
    rings = np.sin(figure * 6.5 + bend * 11 + ups * laid[1] * 9)
    splits = rise(np.take_along_axis(wave(306, 1.05, 10, 300, (1, 34)), along, axis=1), 1.9, 2.5)
    nails = np.zeros((N, N), dtype=np.float32)
    for row, start, _ in ends:
        for off in (0.022, -0.026):
            for v in (0.25, 0.75):
                stamp(nails, ((start + off) / size[0]) % 1, (row + v) / laid[1], 0.0034 / size[0], 0.0034, lambda d: rise(1.1 - d, 0, 0.3))
    height += face * (rings * 0.00028 + fibres * 0.0004 - splits * 0.0022 - knots * 0.0003 - nails * 0.0005)
    tone *= np.exp(face * (rings * 0.07 + fibres * 0.075 - splits * 0.7 - knots * 0.62 + wave(307, 1.5, 1, 40) * 0.07)) * (1 - 0.5 * nails)
    return Sheet(size, height, tone, np.clip(mask + splits * 0.6 + nails * 0.5, 0, 1), laid)


def ashlar():
    """Squared stone with worn arrises: chisel strokes that never run quite true, weather pits and tight lime joints."""
    size, laid = (1.2, 1.2), (3, 6)
    rng = np.random.default_rng(401)
    m = Model(size)
    wide, high, joint = size[0] / laid[0], size[1] / laid[1], 0.0058
    m.bed(-0.0062 + wave(402, 0.5, 60) * 0.0004, 1 + wave(403, 1.0, 8, 200) * 0.06, 1.0)
    ragged, chips, lumps, bands = wave(404, 1.1, 12, 300), wave(405, 1.2, 8, 90), wave(406, 1.5, 4, 60), wave(407, 1.3, 3, 90, (0.35, 1))
    cuts = [[(col + 0.5 * (row % 2)) * wide + rng.normal(0, 0.032) for col in range(laid[0])] for row in range(laid[1])]
    strokes = []
    for row in range(laid[1]):
        for col in range(laid[0]):
            left = cuts[row][col]
            right = cuts[row][(col + 1) % laid[0]] + (size[0] if col == laid[0] - 1 else 0)
            tone = math.exp(rng.normal(0, 0.1))
            strokes.append((left, right, row, rng.uniform(-0.9, 0.9), rng.uniform(0.4, 1.0)))
            m.piece(
                (left + joint / 2, row * high + joint / 2 + rng.normal(0, 0.0007)), right - left - joint, high - joint, rng.normal(0, 0.0014), 0.0068,
                lambda u, v, tone=tone: tone * np.exp(0.05 * look(bands, u, v) + 0.035 * look(lumps, u, v)),
                lambda u, v: 0.001 + look(ragged, u, v) * 0.0009,
                lambda u, v: np.clip(look(chips, u, v) - 1.25, 0, 1.3) * 0.013,
                lambda u, v: look(lumps, u, v) * 0.0011,
                (rng.normal(0, 0.006), rng.normal(0, 0.008)), rng.normal(0, 0.0025),
            )
    height, tone, mask = m.bake()
    face = 1 - mask
    tooled = np.zeros((N, N), dtype=np.float32)
    wander = wave(408, 1.4, 3, 40) * 1.1
    for left, right, row, slant, deep in strokes:
        x = (acrosses * size[0] - left) % size[0]
        here = (x < right - left) & (np.floor(ups * laid[1]) == row)
        lean = 0.9 + slant * 0.5
        tooled = np.where(here, np.sin((x * math.cos(lean) + ups * size[1] * math.sin(lean)) * 2 * math.pi / 0.0125 + wander) * deep, tooled)
    tooled *= rise(wave(409, 1.4, 3, 40), -0.9, 0.9)
    holes = pits(410, 1500, 0.0009, 0.0075, size)
    height += face * (tooled * 0.00042 - holes * 0.0021 + wave(411, 0.6, 40) * 0.00026)
    tone *= np.exp(face * (tooled * 0.022 - holes * 0.12 + wave(412, 0.3, 60) * 0.035 + wave(413, 1.5, 1, 50) * 0.05))
    return Sheet(size, height, tone, mask, laid, 1.1, 80)


def concrete():
    """Concrete as it left its shutters: boards printed into each panel, lips at the joints, blowholes and tie holes."""
    size, laid = (2.0, 2.0), (2, 4)
    rng = np.random.default_rng(501)
    wide, high, board = size[0] / laid[0], size[1] / laid[1], 0.1
    m = Model(size)
    m.bed(-0.009, 0.55, 1.0)
    ragged, grain, swell = wave(502, 0.9, 20, 400), wave(503, 0.9, 10, busy=(1, 18)), wave(504, 1.7, 1, 24)
    for row in range(laid[1]):
        for col in range(laid[0]):
            panel, cast = rng.normal(0, 0.0014), math.exp(rng.normal(0, 0.05))
            for k in range(round(high / board)):
                slip, tone = rng.random(), cast * math.exp(rng.normal(0, 0.035))
                m.piece(
                    (col * wide + 0.0016, row * high + k * board + (0.0016 if k == 0 else 0.0002)), wide - 0.0032, board - (0.0018 if k in (0, 4) else 0.0004),
                    panel + rng.normal(0, 0.0006), 0.0011, tone, lambda u, v: look(ragged, u, v) * 0.0003, None,
                    lambda u, v, slip=slip: look(grain, u + slip, v) * 0.0003 + look(swell, u, v) * 0.0005,
                )
    height, tone, mask = m.bake()
    face = 1 - np.clip(mask, 0, 1)
    ties = np.zeros((N, N), dtype=np.float32)
    for row in range(laid[1]):
        for col in range(laid[0]):
            for x in (0.25, 0.75):
                stamp(ties, (col + x) * wide / size[0], (row + 0.5) * high / size[1], 0.0105 / size[0], 0.0105 / size[1], lambda d: rise(1.08 - d, 0, 0.16))
    holes = pits(505, 2600, 0.0008, 0.0072, size)
    honeycomb = rise(wave(506, 1.3, 3, 30), 1.7, 2.4) * np.clip(wave(507, 0.7, 60, 260), 0, 2)
    lines = cracks(508, 5, 0.0011, 0.6)
    height += face * (wave(509, 0.5, 60) * 0.00014 - holes * 0.0022 - honeycomb * 0.0022 - ties * 0.0085 - lines * 0.0012)
    clouds = wave(510, 1.8, 1, 60) * 0.075 + wave(511, 1.4, 2, 60, (1, 0.3)) * 0.035
    tone *= np.exp(face * (clouds + wave(512, 0.2, 90) * 0.035 - holes * 0.18 - lines * 0.45 - ties * 0.25))
    return Sheet(size, height, tone, np.clip(mask + ties * 0.6 + lines * 0.6 + holes * 0.3 + honeycomb * 0.3, 0, 1), laid, 1.0, 80)


def stucco():
    """Render laid on with a trowel: overlapping sweeps, sand dragged through them, and hairline cracks."""
    size = (1.5, 1.5)
    rng = np.random.default_rng(601)
    height = wave(602, 1.8, 2, 40) * 0.0011
    ridges = np.zeros((N, N), dtype=np.float32)
    for _ in range(150):
        # One sweep: a bow-shaped pass with a ridge of render pushed up along its outer edge.
        u, v, r, way, wide = rng.random(), rng.random(), rng.uniform(0.09, 0.2), rng.uniform(0, math.tau), rng.uniform(0.025, 0.05)
        dx, dy = (acrosses - u + 0.5) % 1 - 0.5, (ups - v + 0.5) % 1 - 0.5
        d = np.hypot(dx, dy)
        turn = np.abs((np.arctan2(dy, dx) - way + math.pi) % math.tau - math.pi)
        here = rise(1.0 - turn, 0, 0.4) * (np.abs(d - r) < wide)
        across = np.clip((d - r) / wide, -1, 1)
        height = height * (1 - here * 0.65) + here * (0.0006 * across + rng.normal(0, 0.0003)) * 0.65
        ridges = np.maximum(ridges * (1 - here * 0.5), here * rise(across, 0.72, 0.95))
    sand = np.clip(wave(603, 0.25, 110) * 0.55 + wave(604, 0.7, 30, 260) * 0.6, -1.4, 3)
    lines = cracks(605, 9, 0.0013, 0.35)
    flakes = rise(wave(606, 1.3, 3, 90), 2.0, 2.25)
    height = soft(height, 3) * 0.7 + ridges * 0.00034 + sand * 0.00034 - lines * 0.0016 - flakes * 0.0016
    tone = np.exp(wave(607, 1.8, 1, 40) * 0.05 + sand * 0.012 + ridges * 0.03 - lines * 0.5 - flakes * 0.12 + wave(608, 1.2, 6, 120) * 0.02)
    return Sheet(size, height, tone, np.clip(lines + flakes * 0.55, 0, 1))


def tiles():
    """Clay pantiles: each a real curve hooked over the one below and lapped by its neighbour, no two quite in line."""
    size, laid = (1.0, 1.0), (8, 7)
    rng = np.random.default_rng(701)
    m = Model(size)
    wide, high = size[0] / laid[0], size[1] / laid[1]
    firing, ragged, flame, warp = wave(702, 1.4, 4, 90), wave(703, 1.0, 20, 300), wave(704, 1.2, 4, 120, (1, 0.4)), wave(705, 1.7, 1, 10)
    across, down = np.meshgrid(np.linspace(-0.09, 1.09, 46), np.linspace(0, 1.28, 44))
    # A shallow trough and a round roll that covers the next tile's edge.
    roll = np.where(across < 0.57, -0.0165 * np.sin(np.clip((across + 0.09) / 0.66, 0, 1) * math.pi), 0.0215 * np.sin(np.clip((across - 0.57) / 0.52, 0, 1) * math.pi * 0.93))
    for row in range(laid[1]):
        for col in range(laid[0]):
            fired = math.exp(rng.normal(0, 0.17)) * (0.66 if rng.random() < 0.08 else 1)
            slip, turn = rng.normal(0, 0.0032), rng.normal(0, 0.011)
            u = (col + across) * wide
            v = (row + down) * high + slip
            lip = look(ragged, u / size[0], np.full_like(u, row / laid[1])) * 0.0007
            x = u - (v - (row + 0.5) * high) * turn + rng.normal(0, 0.0009)
            y = v + (u - (col + 0.5) * wide) * turn + np.where(down < 0.08, lip, 0)
            # Its foot rests on the tile below, its head on the batten; the foot's edge is rounded.
            z = roll + 0.0155 * (1 - down) - 0.003 * (1 - np.sqrt(np.clip(1 - (1 - np.clip(down / 0.045, 0, 1)) ** 2, 0, 1)))
            z += rng.normal(0, 0.0009) + look(warp, u / size[0], v / size[1]) * 0.0008
            tone = fired * np.exp(0.1 * look(firing, u / size[0], v / size[1]) + 0.05 * look(flame, u / size[0] + slip * 40, v / size[1]))
            m.grid(x, y, z, tone, np.clip(1 - np.abs(across - 0.3) / 0.36, 0, 1) * 0.5)
    height, tone, damp = m.bake()
    steep = np.hypot(height - np.roll(height, 5, 0), height - np.roll(height, 5, 1))
    holes = pits(706, 900, 0.0006, 0.0034)
    lichen = rise(wave(707, 1.25, 4, 160) + wave(708, 0.6, 40, 300) * 0.35 + damp * 1.2, 0.9, 2.6)
    height += wave(709, 0.4, 70) * 0.00016 - holes * 0.0008 + lichen * np.clip(wave(710, 0.4, 60, 300), 0, 2) * 0.0005
    tone *= np.exp(wave(711, 0.25, 90) * 0.045 - holes * 0.1 + wave(712, 1.5, 1, 60) * 0.045)
    return Sheet(size, height, tone, np.clip(lichen + rise(steep, 0.006, 0.014) * 0.25, 0, 1), laid, 1.15, 84)


def slates():
    """Riven slates in half bond: split in layers, their edges nibbled, some lifting a little at the tail."""
    size, laid = (1.0, 1.0), (8, 12)
    rng = np.random.default_rng(801)
    m = Model(size)
    wide, high = size[0] / laid[0], size[1] / laid[1]
    ragged, chips, layers = wave(802, 1.0, 16, 400), wave(803, 1.2, 12, 160), wave(804, 1.5, 2, 90)
    for row in range(laid[1]):
        for col in range(laid[0]):
            tone, thick = math.exp(rng.normal(0, 0.16)), rng.uniform(0.0032, 0.0052)
            lift = rng.uniform(0.004, 0.0075) + (0.003 if rng.random() < 0.07 else 0)
            m.piece(
                ((col + 0.5 * (row % 2)) * wide + 0.0011 + rng.normal(0, 0.0007), row * high + rng.normal(0, 0.0011)),
                wide - 0.0024, high * 2.1, lift, 0.0011,
                lambda u, v, tone=tone, k=rng.random(): tone * np.exp(0.06 * look(layers, u + k, v)),
                lambda u, v: 0.0005 + np.abs(look(ragged, u, v)) * 0.0011,
                lambda u, v: np.clip(look(chips, u, v) - 1.35, 0, 1.3) * 0.007,
                # Splits leave steps, as between sheets of paper.
                lambda u, v, k=rng.random(): np.round(look(layers, u, v + k) * 1.7) * 0.00042,
                (rng.normal(0, 0.008), -(lift + thick) / high * 0.9), rng.normal(0, 0.006),
            )
    m.bed(-0.03, 0.3, 1.0)
    height, tone, mask = m.bake()
    damp = rise(wave(805, 1.3, 3, 160) + rise((ups * laid[1]) % 1, 0.55, 1.0) * 1.1, 0.9, 2.5)
    height += wave(806, 0.5, 60) * 0.00012
    tone *= np.exp(wave(807, 0.3, 90) * 0.04 + wave(808, 1.4, 2, 90, (1, 0.5)) * 0.05)
    return Sheet(size, height, tone, np.clip(mask + damp, 0, 1), laid, 1.1)


def seams():
    """Sheet-metal roofing: pans that never lie quite flat between folded standing seams, chalked and streaked by rain."""
    size, laid = (1.2, 1.2), (4, 512)
    across = (acrosses * laid[0]) % 1
    off = np.minimum(across, 1 - across) * size[0] / laid[0]
    wobble = wave(901, 1.6, 1, 12, (4, 1)) * 0.0006
    fold = 1 - rise(np.abs(off + wobble * 0.4), 0.0036, 0.0062)
    pan = 1 - rise(off, 0.0062, 0.03)
    canning = wave(902, 1.9, 1, 16, (1.4, 0.7)) * 0.0016 * (1 - pan * 0.8)
    dents = np.zeros((N, N), dtype=np.float32)
    rng = np.random.default_rng(903)
    for _ in range(16):
        r = rng.uniform(0.008, 0.024)
        stamp(dents, rng.random(), rng.random(), r / size[0], r / size[1], lambda d: np.exp(-d * d * 3) * (d < 1) * rng.uniform(0.3, 1))
    scratches = rise(wave(904, 0.9, 20, 400, (0.05, 1)), 2.6, 3.4)
    height = fold * 0.0125 + pan * 0.0011 + canning - dents * 0.0012 + wave(905, 0.4, 100) * 0.00003
    runs = wave(906, 1.0, 5, 300, (1, 0.05))
    chalk = wave(907, 1.6, 1, 60)
    rust = np.clip(0.42 + 0.2 * wave(908, 1.2, 4, 260) + 0.3 * rise(off, 0.02, 0.0) + dents * 0.25 + scratches * 0.3, 0, 1)
    tone = np.exp(runs * 0.045 + chalk * 0.05 + fold * 0.06 + scratches * 0.12 + wave(909, 0.5, 60) * 0.012)
    return Sheet(size, height, tone, rust, laid, 1.0, 74)


def ribbed():
    """The pressed sides of a shipping container: square ribs, dinged and scraped, rusting from the scars outward."""
    size, laid = (1.0, 1.0), (8, 512)
    across = (acrosses * laid[0] + wave(1001, 1.8, 1, 6, (3, 1)) * 0.012) % 1
    rib = rise(across, 0.08, 0.27) * (1 - rise(across, 0.56, 0.75))
    rng = np.random.default_rng(1002)
    dents = np.zeros((N, N), dtype=np.float32)
    for _ in range(9):
        r = rng.uniform(0.03, 0.09)
        stamp(dents, rng.random(), rng.random(), r, r * rng.uniform(0.6, 1.4), lambda d: np.exp(-d * d * 3.5) * (d < 1) * rng.uniform(0.3, 1))
    scrapes = rise(wave(1003, 1.0, 14, 300, (0.12, 1)) + rib * 0.5, 2.5, 3.0)
    peel = wave(1004, 1.15, 5, 300) * 0.6 + wave(1005, 0.6, 40, 400) * 0.25
    height = rib * 0.0135 * (1 - dents * 0.45) - dents * 0.006 + wave(1006, 0.5, 80) * 0.00006
    rust = np.clip(0.4 + peel * 0.2 + scrapes * 0.5 + dents * 0.1, 0, 1)
    tone = np.exp(wave(1007, 1.0, 5, 300, (1, 0.06)) * 0.05 + wave(1008, 1.6, 1, 60) * 0.05 + scrapes * 0.18 + wave(1009, 0.3, 90) * 0.015)
    return Sheet(size, height, tone, rust, laid, 1.0, 74)


def steel():
    """Painted plate, knocked about: dents, scrapes and blisters, with rust that starts at the scars and creeps."""
    size = (1.5, 1.5)
    rng = np.random.default_rng(1101)
    dents = np.zeros((N, N), dtype=np.float32)
    for _ in range(40):
        r = rng.uniform(0.012, 0.07)
        stamp(dents, rng.random(), rng.random(), r / size[0], r * rng.uniform(0.5, 1) / size[1], lambda d: np.exp(-d * d * 3) * (d < 1) * rng.uniform(0.2, 1))
    scrapes = np.maximum(rise(wave(1102, 1.0, 14, 400, (0.08, 1)), 2.5, 3.1), rise(wave(1103, 1.0, 14, 400, (1, 0.14)), 2.7, 3.3))
    creep = wave(1104, 1.2, 4, 300) * 0.62 + wave(1105, 0.6, 40, 420) * 0.28
    scale = rise(creep, 0.4, 1.4) * np.clip(wave(1106, 0.55, 40, 400), -1.5, 2.5)
    height = wave(1107, 1.9, 1, 12) * 0.0009 - dents * 0.0042 - scrapes * 0.0004 + scale * 0.0005 + wave(1108, 0.4, 100) * 0.00006
    rust = np.clip(0.36 + creep * 0.22 + scrapes * 0.42 + dents * 0.08, 0, 1)
    tone = np.exp(wave(1109, 1.6, 1, 60) * 0.06 + scale * 0.05 + scrapes * 0.15 + wave(1110, 1.0, 5, 260, (1, 0.1)) * 0.04)
    return Sheet(size, height, tone, rust, (0, 0), 1.0, 74)


def grit(m, seed, count, least, most, sink, tones, squash=0.75, high=0.75):
    """Presses rounded stones into the bed; `tones` picks each one's own lightness."""
    rng = np.random.default_rng(seed)
    sides = 8
    turn = np.arange(sides) * math.tau / sides
    ring = np.array([0.3, 0.6, 0.84, 1.0])
    crown = np.array([[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]])
    for _ in range(count):
        r = least + (most - least) * rng.random() ** 2.4
        rim = 1 + rng.normal(0, 0.13, sides)
        lean, flat = rng.uniform(0, math.tau), rng.uniform(squash, 1)
        a = r * ring[:, None] * rim * np.cos(turn)
        b = r * flat * ring[:, None] * rim * np.sin(turn)
        x = (a * math.cos(lean) - b * math.sin(lean)).ravel()
        y = (a * math.sin(lean) + b * math.cos(lean)).ravel()
        tip = rng.normal(0, 0.18, 2)
        dome = np.repeat(np.sqrt(np.clip(1 - ring ** 2 * 0.97, 0, 1)), sides)
        z = r * high * dome - r * sink + tip[0] * x + tip[1] * y
        points = np.stack([x + rng.random() * m.size[0], y + rng.random() * m.size[1], z], axis=-1)
        k = np.arange(sides)
        n = (k + 1) % sides
        quads = [crown] + [np.stack([i * sides + k, (i + 1) * sides + k, (i + 1) * sides + n, i * sides + n], axis=-1) for i in range(len(ring) - 1)]
        facts = np.stack([z, np.full(len(z), tones(rng)), np.zeros(len(z))], axis=-1).astype(np.float32)
        m.add(points, facts, np.concatenate(quads))


def asphalt():
    """Rolled asphalt: chippings polished by tyres in dark binder. The mask, for a much larger square, holds tarred cracks and patches."""
    size = (1.0, 1.0)
    m = Model(size)
    m.bed(wave(1201, 0.8, 20, 300) * 0.0006, 0.64 + wave(1202, 1.0, 6, 300) * 0.05)

    def tones(rng):
        return math.exp(rng.normal(0.04, 0.17)) * (1.5 if rng.random() < 0.03 else 1)
    grit(m, 1203, 15000, 0.0022, 0.0062, 0.42, tones)
    height, tone, _ = m.bake()
    height += wave(1204, 0.2, 100) * 0.00018 + wave(1205, 1.7, 2, 20) * 0.0006
    tone *= np.exp(wave(1206, 0.1, 120) * 0.08 + wave(1207, 1.7, 1, 30) * 0.06)
    tar = cracks(1208, 11, 0.0062, 0.15)
    spill = rise(wave(1209, 1.4, 3, 60), 2.0, 2.6) * 0.45
    patched = np.zeros((N, N), dtype=np.float32)
    rng = np.random.default_rng(1210)
    rough = wave(1211, 0.9, 20, 300) * 0.0011
    for _ in range(5):
        u, v, w, h = rng.random(), rng.random(), rng.uniform(0.05, 0.17), rng.uniform(0.05, 0.12)
        dx, dy = np.abs((acrosses - u + 0.5) % 1 - 0.5) - w / 2, np.abs((ups - v + 0.5) % 1 - 0.5) - h / 2
        d = np.maximum(dx, dy) + rough
        patched = np.maximum(patched, np.where(d < 0, 0.38, 0) + (1 - rise(np.abs(d), 0.0014, 0.0034)) * 0.6)
    return Sheet(size, height, tone, np.clip(np.maximum(np.maximum(tar * 0.95, patched), spill), 0, 1), (0, 0), 1.0, 66)


def paving():
    """Four flagstones half a tile a side, chamfered, worn by feet and a little out of level, with grit in their joints."""
    size, laid = (1.0, 1.0), (2, 2)
    rng = np.random.default_rng(1301)
    m = Model(size)
    side, joint = 0.5, 0.0068
    m.bed(-0.0068 + wave(1302, 0.5, 60) * 0.0009, 0.62 + wave(1303, 0.5, 40) * 0.12, 1.0)
    grit(m, 1304, 1500, 0.0012, 0.0034, 2.2, lambda r: math.exp(r.normal(-0.2, 0.35)))
    ragged, chips, worn = wave(1305, 1.0, 16, 400), wave(1306, 1.2, 8, 90), wave(1307, 1.7, 1, 30)
    for row in range(2):
        for col in range(2):
            tone = math.exp(rng.normal(0, 0.045))
            m.piece(
                (col * side + joint / 2, row * side + joint / 2), side - joint, side - joint, rng.normal(0, 0.0007), 0.0052,
                lambda u, v, tone=tone: tone * np.exp(0.03 * look(worn, u, v)),
                lambda u, v: 0.0006 + look(ragged, u, v) * 0.0005,
                lambda u, v: np.clip(look(chips, u, v) - 1.6, 0, 1.3) * 0.014,
                lambda u, v: look(worn, u, v) * 0.0007, (rng.normal(0, 0.0022), rng.normal(0, 0.0022)),
            )
    height, tone, mask = m.bake()
    face = 1 - np.clip(mask, 0, 1)
    holes = pits(1308, 2600, 0.0007, 0.0042)
    fleck = wave(1309, 0.12, 110)
    broken = cracks(1310, 3, 0.0021, 0.5) * face * (acrosses > 0.5) * (ups < 0.5)
    gum = np.zeros((N, N), dtype=np.float32)
    for _ in range(11):
        r = rng.uniform(0.005, 0.0095)
        stamp(gum, rng.random(), rng.random(), r, r * rng.uniform(0.75, 1), lambda d: rise(1.05 - d, 0, 0.25))
    height += face * (fleck * 0.00016 + wave(1311, 0.7, 30, 300) * 0.00024 - holes * 0.0013 - broken * 0.003)
    tone *= np.exp(face * (np.clip(fleck, -3, 3) * 0.05 - holes * 0.22 - broken * 0.8 - gum * 0.16 + wave(1312, 1.5, 1, 60) * 0.05))
    return Sheet(size, height, tone, np.clip(mask + broken * 0.5, 0, 1), laid, 1.0, 84)


def yard():
    """A working concrete floor: broomed, dusted off to its sand in the wheel tracks. The mask, for a larger square, holds cracks and oil."""
    size = (1.5, 1.5)
    broom = wave(1401, 0.7, 60, 500, (0.04, 1))
    bare = rise(wave(1402, 1.5, 2, 60), -0.2, 1.4)
    stones = np.clip(wave(1403, 0.5, 80, 260) - 1.5, 0, 1.2) * bare
    holes = pits(1404, 1700, 0.0009, 0.0062, size)
    height = wave(1405, 1.8, 1, 30) * 0.0009 + broom * 0.00028 * (1 - bare * 0.7) + stones * 0.0006 - holes * 0.0021 + wave(1406, 0.4, 90) * 0.00018
    speck = np.random.default_rng(1407)
    flecks = np.zeros((N, N), dtype=np.float32)
    for _ in range(420):
        r = speck.uniform(0.0014, 0.0046)
        stamp(flecks, speck.random(), speck.random(), r / size[0], r / size[1], lambda d: rise(1.1 - d, 0, 0.4) * speck.uniform(0.3, 1))
    tone = np.exp(broom * 0.02 + stones * 0.16 - holes * 0.28 + wave(1408, 1.6, 1, 60) * 0.08 + wave(1409, 0.15, 110) * 0.05 - flecks * bare * 0.25)
    oil = np.zeros((N, N), dtype=np.float32)
    for _ in range(12):
        r = speck.uniform(0.012, 0.05)
        stamp(oil, speck.random(), speck.random(), r, r * speck.uniform(0.6, 1), lambda d: rise(1.05 - d, 0, 0.7) * speck.uniform(0.25, 0.6))
    oil *= rise(wave(1410, 1.0, 10, 200), -1.6, 0.4)
    return Sheet(size, height, tone, np.clip(np.maximum(cracks(1411, 8, 0.0022, 0.25) * 0.95, oil), 0, 1), (0, 0), 1.0)


def grass():
    """A mown lawn from above: blade over blade, bent by feet and mower, dry stalks among them. The mask holds worn and clovered spots."""
    size = (1.0, 1.0)
    rng = np.random.default_rng(1501)
    m = Model(size)
    m.bed(wave(1502, 0.8, 20) * 0.0012 - 0.004, 0.34 + wave(1503, 0.6, 30) * 0.05)
    comb, clump, dry = wave(1504, 1.6, 1, 9), wave(1505, 1.4, 2, 40), wave(1506, 1.6, 1, 20)
    count, steps = 30000, 5
    u, v = rng.random((2, count))
    lush = look(clump, u, v)
    way = look(comb, u, v) * 1.1 + rng.normal(0, 0.85, count)
    long = rng.uniform(0.018, 0.05, count) * (1 + 0.16 * lush)
    wide = rng.uniform(0.0011, 0.0023, count)
    stand = rng.uniform(0.25, 1.05, count)
    curl = rng.normal(0, 0.9, count)
    tone = np.exp(rng.normal(0, 0.2, count) + lush * 0.09)
    brown = rng.random(count) < np.clip(0.05 + 0.07 * look(dry, u, v), 0, 0.3)
    tone = np.where(brown, tone * 1.5, tone)
    t = np.linspace(0, 1, steps)[None, :]
    turn = way[:, None] + curl[:, None] * t * 0.7
    step = long[:, None] / (steps - 1)
    x = u[:, None] + np.cumsum(np.cos(turn) * step, axis=1) * np.cos(stand[:, None] * 0.75)
    y = v[:, None] + np.cumsum(np.sin(turn) * step, axis=1) * np.cos(stand[:, None] * 0.75)
    z = long[:, None] * np.sin(stand[:, None]) * (t - 0.45 * t * t) * 0.55 + rng.uniform(-0.003, 0.002, count)[:, None]
    half = wide[:, None] * np.sqrt(np.clip(1 - t ** 2.2, 0.02, 1))
    sx, sy = -np.sin(turn) * half, np.cos(turn) * half
    points = np.stack([np.stack([x + sx, y + sy, z], axis=-1), np.stack([x - sx, y - sy, z + wide[:, None] * 0.7], axis=-1)], axis=2).reshape(count, -1, 3)
    shade = np.repeat(tone[:, None] * (0.62 + 0.5 * t), 2, axis=1)
    facts = np.stack([points[..., 2], shade, np.zeros_like(shade)], axis=-1).astype(np.float32)
    k = np.arange(steps - 1) * 2
    blade = np.stack([k, k + 1, k + 3, k + 2], axis=-1)
    # Whole lawns at a time: only blades by an edge have to come back in at the other.
    edge = 0.08
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            keep = (x[:, 0] + dx > -edge) & (x[:, 0] + dx < 1 + edge) & (y[:, 0] + dy > -edge) & (y[:, 0] + dy < 1 + edge)
            some = points[keep] + (dx, dy, 0)
            m.points.append(some.reshape(-1, 3).astype(np.float32))
            m.facts.append(facts[keep].reshape(-1, 3))
            m.quads.append((blade[None] + np.arange(len(some))[:, None, None] * steps * 2 + m.count).reshape(-1, 4))
            m.count += len(some) * steps * 2
    height, tone, _ = m.bake()
    worn = rise(wave(1507, 1.5, 2, 60) + wave(1508, 0.8, 20, 200) * 0.3, 0.7, 2.2)
    # Shown smaller than it was grown, and half as deep, or it reads as moss.
    return Sheet((0.75, 0.75), height * 0.5, tone, worn, (0, 0), 0.8, 62)


def sand():
    """Dry sand: wind ripples that fork and fade, old footmarks half filled in, broken shell. The mask holds darker, coarser drifts."""
    size = (1.2, 1.2)
    bend = wave(1601, 1.9, 1, 8) * 2.4 + wave(1602, 1.6, 4, 24) * 0.5
    crest = np.sin((ups * 17 + acrosses * 3) * math.tau + bend)
    ripples = np.sign(crest) * np.abs(crest) ** 0.8 * rise(wave(1603, 1.8, 1, 9), -1.2, 0.8)
    rng = np.random.default_rng(1604)
    height = ripples * 0.0021 + wave(1605, 1.8, 2, 24) * 0.0022
    prints = np.zeros((N, N), dtype=np.float32)
    for _ in range(7):
        r = rng.uniform(0.035, 0.05)
        stamp(prints, rng.random(), rng.random(), r * rng.uniform(0.7, 1.4) / size[0], r / size[1], lambda d: (np.exp(-d * d * 4) - 0.35 * np.exp(-((d - 0.75) ** 2) * 40)) * (d < 1) * 0.8)
    grains = wave(1606, 0.05, 130)
    height += -prints * 0.0045 + grains * 0.00017
    shells = rise(wave(1607, 0.25, 90, 240), 3.3, 3.8)
    height += shells * 0.0008
    tone = np.exp(np.clip(grains, -3, 3) * 0.05 + wave(1608, 1.7, 1, 40) * 0.03 + ripples * 0.03 + shells * 0.45 - rise(wave(1609, 0.2, 100, 260), 3.2, 3.6) * 0.6)
    return Sheet(size, height, tone, rise(wave(1610, 1.5, 2, 60), 0.2, 2.2), (0, 0), 1.0, 86)


def dirt():
    """Trodden earth: crumbs and clods, stones pressed in, a skin that cracked as it dried. The mask holds damp hollows."""
    size = (1.0, 1.0)
    m = Model(size)
    lumps = wave(1701, 1.35, 4, 200)
    m.bed(lumps * 0.0021 + wave(1702, 0.8, 30, 400) * 0.0008, np.exp(wave(1703, 1.4, 2, 120) * 0.12 + wave(1704, 0.4, 60) * 0.09))

    def tones(rng):
        return math.exp(rng.normal(0.18, 0.28))
    grit(m, 1705, 900, 0.003, 0.021, 0.35, tones, 0.6, 0.6)
    grit(m, 1706, 5200, 0.0012, 0.0045, 0.3, tones, 0.6, 0.7)
    height, tone, _ = m.bake()
    dried = cracks(1707, 60, 0.0034, 0.2)
    height += wave(1708, 0.3, 90) * 0.0003 - dried * 0.0024
    tone *= np.exp(wave(1709, 0.2, 90) * 0.05 - dried * 0.42)
    return Sheet(size, height, tone, rise(wave(1710, 1.6, 2, 60), 0.3, 2.0), (0, 0), 1.0, 64)


def stone():
    """Dressed granite: a hammered skin of crystals in three shades, a few soft hollows, chips and lichen. The mask holds the lichen."""
    size = (1.0, 1.0)
    crystals = cells(2001, 1500, 0.004)
    dice = look(wave(2002, 0.0, 1), np.round(acrosses * 90) / 90, np.round(ups * 90) / 90)
    dark = rise(wave(2003, 0.35, 60, 260), 0.9, 1.5)
    pale = rise(wave(2004, 0.3, 50, 220), 1.0, 1.6) * (1 - dark)
    hammered = wave(2005, 0.75, 30, 260)
    chips = rise(wave(2006, 1.2, 8, 120), 2.1, 2.7)
    holes = pits(2007, 900, 0.0009, 0.005)
    height = hammered * 0.0009 + wave(2008, 1.7, 2, 24) * 0.0014 + np.minimum(crystals, 0.012) * 0.03 - holes * 0.0016 - chips * 0.0024 + pale * 0.0002
    tone = np.exp(pale * 0.26 - dark * 0.5 + dice * 0.03 + hammered * 0.035 - holes * 0.15 + chips * 0.1 + wave(2009, 1.7, 1, 40) * 0.06)
    rings = rise(wave(2010, 1.3, 4, 90) + wave(2011, 0.7, 40, 300) * 0.35, 1.2, 2.2)
    return Sheet(size, height, tone, rings, (0, 0), 1.0, 64)


def plain():
    """Paint over something smooth: a roller's stipple, a few runs and nibs. The mask holds specks of dirt."""
    size = (1.0, 1.0)
    stipple = wave(1801, 1.1, 40, 240)
    nibs = np.clip(wave(1802, 0.5, 60, 300) - 2.7, 0, 1)
    height = stipple * 0.00008 + nibs * 0.0003 + wave(1803, 1.8, 2, 20) * 0.0004
    tone = np.exp(stipple * 0.012 + wave(1804, 1.7, 1, 40) * 0.02 - nibs * 0.1 + wave(1805, 0.6, 40) * 0.012)
    specks = rise(wave(1806, 0.8, 30, 300), 2.2, 3.0)
    return Sheet(size, height, tone, np.clip(specks, 0, 1), (0, 0), 1.0, 60)


def weather():
    """
    What years outdoors do to any surface, over a much larger square; not a material but three patterns of their own:
    broad stains, the runs rain leaves down a wall, and where damp and moss settle.
    """
    stains = wave(1901, 1.75, 1, 90) * 0.72 + np.abs(wave(1902, 1.5, 2, 60)) * 0.4 - 0.3
    # Runs start sharp under something and thin out downward, so each is drawn from its head.
    rng = np.random.default_rng(1903)
    runs = np.zeros((N, N), dtype=np.float32)
    sway = wave(1904, 1.8, 1, 8, (1, 0.4)) * 0.004
    for _ in range(520):
        u, v, wide, long = rng.random(), rng.random(), rng.uniform(0.0016, 0.0075), rng.uniform(0.05, 0.36)
        down = (v - ups) % 1
        here = down < long
        across = np.abs((acrosses + sway - u + 0.5) % 1 - 0.5) / (wide * (1 + down * 2.2))
        drop = np.where(here, np.exp(-across * across) * (1 - down / long) ** 0.8 * rise(down, 0, 0.012), 0) * rng.uniform(0.25, 0.9)
        runs = 1 - (1 - runs) * (1 - drop)
    runs *= 0.8 + 0.2 * rise(wave(1905, 0.9, 20, 300, (1, 0.3)), -1, 1)
    damp = rise(wave(1906, 1.45, 2, 160) + wave(1907, 0.8, 30, 300) * 0.22, 0.2, 2.1)
    return [np.clip(small(0.5 + stains * 0.2), 0, 1), np.clip(small(runs), 0, 1), np.clip(small(damp), 0, 1)], (5.0, 5.0)


MADE = {f.__name__: f for f in (brick, boards, ashlar, concrete, stucco, planks, tiles, slates, seams, ribbed, steel, asphalt, paving, yard, grass, sand, dirt, stone, plain)}


def save(panels, path, quality):
    """Writes the greys side by side; the first row of a picture is its top, so sheets stand upright."""
    parts = [panels[0]]
    for before, after in zip(panels, panels[1:]):
        parts += [before[:, :GUTTER], after[:, -GUTTER:], after]
    grey = np.clip(np.concatenate(parts, axis=1), 0, 1).astype(np.float32)
    high, wide = grey.shape
    image = bpy.data.images.new("sheet", wide, high)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.ones((high, wide, 4), dtype=np.float32)
    pixels[..., :3] = grey[..., None]
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = "WEBP"
    image.filepath_raw = str(path)
    image.save(quality=quality)
    bpy.data.images.remove(image)


def main():
    parser = argparse.ArgumentParser(prog="surfaces.py")
    parser.add_argument("names", nargs="*", help="sheets to make; all when empty")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    listing = out / "surfaces.json"
    known = json.loads(listing.read_text()) if listing.exists() else {}
    kit.take_seat()
    for name in args.names or [*MADE, "weather"]:
        if name == "weather":
            (panels, size), laid, deep, quality = weather(), (0, 0), 0.0, 62
        else:
            sheet = MADE[name]()
            panels = sheet.panels()
            size, laid, deep, quality = sheet.size, sheet.laid, sheet.deep, sheet.quality
        save(panels, out / f"{name}.webp", quality)
        known[name] = {"tiles": list(size), "laid": list(laid), "deep": round(deep, 5), "mean": [round(float(np.clip(p, 0, 1).mean()), 3) for p in panels]}
        listing.write_text(json.dumps(known, indent=1, sort_keys=True) + "\n")
        print(f"{name}: {(out / f'{name}.webp').stat().st_size // 1024} KB, {deep:.4f} tiles deep")


main()
