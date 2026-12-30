"""Renders the ferry stops as the game's camera sees them: the city's pier, the islands' jetty and the departures board.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/docks.py -- [--draft] [--out FOLDER]

Everything goes on one sheet, docks.webp. `docks.json` says where on it each piece is and how far its corner goes from the
piece's origin, in sheet pixels, `scale` to a world pixel: a pier's north-west corner at deck height, or the board's foot.
Piers follow the client's ferryDock.ts, whose heights are in art units. The board's header is left bare for the game's own
words.
"""
import argparse
import json
import math
import random
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import kit  # noqa: E402
from afloat import cloud, daylight, eye, framed, pack, photograph, ramp, save  # noqa: E402
from cars import shoot, soften  # noqa: E402
from harbour import bricks, rods  # noqa: E402
from island_props import turned  # noqa: E402
from kit import blend, box, drum, paint, place, skin, slab, torus, tube  # noqa: E402
from solids import ACROSS, HALF_W, Made  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "docks"
SAMPLES, DRAFT_SAMPLES = 160, 24
SCALE = 1.5
GROUND_SHADOW = 0.62
# Metres to a tile, and to one of the game's art units of height.
M = 2.0
ART = M / 39.19
# Metres to an art unit across the screen, for the board, which faces the camera.
WIDE = 2 / ACROSS * M
# Each pier's size in tiles, the side the ferry ties up along, how far down the water is, and how many tiles of it stand over the beach.
PIERS = {
    "city": dict(width=3.68, height=1.92, berth="south", water=16, beach=0.75),
    "island": dict(width=1.3, height=4.9, berth="east", water=12, beach=1.5),
}
OAK, WET, IRON = 0xB48450, 0x4A3626, 0x2A272E
# Deeper than the drawing's blue, as daylight and the lamps wash it out.
HEADER, NIGHT = 0x5CC4FF, 0x1D3352
# The board's three lines: the port's colour, how long its name looks, and the lamp.
LINES = ((0x5FD3B0, 30, 0x5FD3B0), (0xFF9A6A, 22, 0x5FD3B0), (0xA983FF, 26, 0xFFB35C))


def plank(long, wide, thick, color, rng):
    """One sawn board along x, its ends not quite square and its top a little cupped."""
    look = paint(blend(color, 0x8C8578, rng.uniform(0.0, 0.36)), 0.82, kind="wood")
    return box((0, 0, 0), (long * rng.uniform(0.992, 1.0), wide, thick), look, 0.008, (rng.uniform(-0.5, 0.5), 0, rng.uniform(-0.12, 0.12)))


def pile(x, y, top, rng):
    """A round timber driven into the sea bed: tarred and weedy where the tide reaches, banded with iron at the top."""
    radius, lean = 0.125 * rng.uniform(0.92, 1.1), rng.uniform(-0.02, 0.02)
    rings = [(radius * (1 + 0.05 * math.sin(k * 5 + x)), z) for k, z in enumerate(np.linspace(-0.15, top, 9))]
    around = np.linspace(0, math.tau, 22, endpoint=False)
    skin([[(x + lean * z + r * math.cos(a), y + r * math.sin(a), z) for a in around] for r, z in rings], paint(blend(OAK, WET, rng.uniform(0.35, 0.6)), 0.85, kind="post"), caps=True)
    # The tide's mark: dark timber, then barnacles, then weed hanging in the water.
    for low, high, grow, color in ((-0.15, 0.26, 1.03, 0x2C2A1E), (0.0, 0.15, 1.06, 0x3C4A2A)):
        skin([[(x + lean * z + radius * grow * math.cos(a), y + radius * grow * math.sin(a), z + (0.05 * math.sin(a * 3 + x * 7) if z > low else 0)) for a in around] for z in (low, high)], paint(color, 0.7, kind="stone"))
    place([turned([(radius * 1.05, top - 0.14), (radius * 1.09, top - 0.13), (radius * 1.09, top - 0.08), (radius * 1.05, top - 0.07)], paint(IRON, 0.6, 0.6, kind="metal"), 22)], (x, y, 0))


def pier(look, seed):
    """A pier's timbers with its north-west corner over the origin and the sea at z = 0; returns where its piles stand."""
    rng = random.Random(seed)
    wide, deep, top = look["width"] * M, look["height"] * M, look["water"] * ART
    along_y = look["height"] > look["width"]
    long, span = (deep, wide) if along_y else (wide, deep)
    count = round(long / 0.25)
    pitch = long / count
    nails = []
    for i in range(count):
        at = (i + 0.5) * pitch
        board = plank(span, pitch - 0.018, 0.075, OAK, rng)
        jut = rng.uniform(-0.012, 0.012)
        lift = top - 0.0375 + rng.uniform(-0.006, 0.004)
        if along_y:
            place([board], (span / 2 + jut, -at, lift))
        else:
            place([board], (at, -span / 2 + jut, lift), (0, 0, 90))
        for edge in (0.16, span / 2, span - 0.16):
            for side in (-0.06, 0.06):
                x, y = (edge, -(at + side)) if along_y else (at + side, -edge)
                nails.append(((x, y, top + 0.002), (0.02, 0.02, 0.008)))
    bricks(nails, paint(0x3A2A22, 0.7, 0.5, kind="metal"), 0)
    # Beams under the two edges the camera sees, bolted to the piles, and the joists behind them.
    beam = paint(blend(OAK, WET, 0.45), 0.85, kind="wood")
    low = top - 0.075 - 0.14
    box((wide / 2, -deep + 0.06, low), (wide + 0.04, 0.13, 0.27), beam, 0.014)
    east = box((0, 0, 0), (deep + 0.02, 0.13, 0.27), beam, 0.014)
    place([east], (wide - 0.06, -deep / 2, low), (0, 0, 90))
    for f in (0.3, 0.62):
        joist = box((0, 0, 0), ((deep if along_y else wide) - 0.2, 0.12, 0.2), paint(WET, 0.9, kind="wood"), 0.01)
        place([joist], (wide * f, -deep / 2, low + 0.02) if along_y else (wide / 2, -deep * f, low + 0.02), (0, 0, 90 if along_y else 0))
    feet = [(x * M, -deep - 0.09) for x in np.arange(0.18, look["width"], 0.6)] + [(wide + 0.09, -y * M) for y in np.arange(0.4, look["height"], 0.6)]
    bolts = []
    for x, y in feet:
        pile(x, y, top + 0.05, rng)
        bolts.append(((x, y - 0.14, low) if y < -deep else (x + 0.14, y, low), (0.05, 0.05, 0.05)))
    bricks(bolts, paint(IRON, 0.6, 0.6, kind="metal"), 0.008)
    # Piles further in, dark under the deck, and braces between the ones in front.
    for x in np.arange(0.5, look["width"], 1.0):
        for y in np.arange(0.4, look["height"] - 0.4, 0.95):
            drum((x * M, -y * M, top / 2 - 0.1), 0.11, top, paint(WET, 0.95, kind="post"), sides=16)
    south = [p for p in feet if p[1] < -deep]
    east_side = [p for p in feet if p[1] >= -deep]
    braces = []
    for row in (south, east_side):
        for (ax, ay), (bx, by) in list(zip(row, row[1:]))[::2]:
            braces.append(((ax, ay, 0.02), (bx, by, low - 0.1)))
    rods(braces, 0.045, paint(blend(OAK, WET, 0.7), 0.9, kind="wood"), 8)
    # Old tyres on chains along the berth.
    rubber, chain = paint(0x1C1A1E, 0.85, kind="leather"), paint(0x5A4A40, 0.7, 0.6, kind="metal")
    if look["berth"] == "south":
        spots = [(x * M, -deep - 0.27, 0) for x in (0.78, 1.98, 3.18)]
    else:
        spots = [(wide + 0.27, -y * M, 90) for y in (1.9, 3.1, 4.3)]
    for x, y, turn in spots:
        place([torus((0, 0, 0), 0.19, 0.085, rubber, sides=30)], (x, y, top - 0.44), (90, 0, turn))
        back = Vector((0, 0.16, 0)) if turn == 0 else Vector((-0.16, 0, 0))
        at = Vector((x, y, top - 0.2))
        rods([(at + Vector((s * 0.07 if turn == 0 else 0, s * 0.07 if turn else 0, -0.05)), at + back + Vector((0, 0, 0.2))) for s in (-1, 1)], 0.014, chain, 6)
    return feet


def wash(feet, look):
    """Foam where the swell breaks round the piles."""
    wide, deep, over = look["width"] * M, look["height"] * M, 0.9
    fine = 40
    xs, ys = np.arange(-over, wide + over, 1 / fine), np.arange(-deep - over, over, 1 / fine)
    x, y = np.meshgrid(xs, ys)
    away = np.full(x.shape, 9.0)
    for fx, fy in feet:
        away = np.minimum(away, np.hypot(x - fx, y - fy) - 0.13)
    lace = 0.6 * cloud(x.shape, 7, 3) + 0.4 * cloud(x.shape, 2, 4)
    near = ramp(0.34, 0.02, away) * ramp(0.3, 0.58, lace + 0.34 * ramp(0.12, 0.0, away))
    rows, columns = x.shape
    image = bpy.data.images.new("wash", columns, rows, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    data = np.repeat(near[..., None], 4, -1).astype(np.float32)
    data[..., 3] = 1
    image.pixels.foreach_set(data.ravel())
    image.pack()
    part = kit.solid([(xs[0], ys[0], 0.01), (xs[-1], ys[0], 0.01), (xs[-1], ys[-1], 0.01), (xs[0], ys[-1], 0.01)], [(0, 1, 2, 3)], 0xFFFFFF)
    uv = part.data.uv_layers.new(name="wall").data
    for loop in part.data.loops:
        uv[loop.index].uv = ((0, 0), (1, 0), (1, 1), (0, 1))[loop.vertex_index]
    m = Made("wash")
    read = m.nodes.new("ShaderNodeTexImage")
    read.image = image
    m.links.new(m.uv, read.inputs["Vector"])
    m.finish((0.88, 0.94, 0.94, 1), 0.5)
    clear, both = m.nodes.new("ShaderNodeBsdfTransparent"), m.nodes.new("ShaderNodeMixShader")
    m.links.new(read.outputs["Color"], both.inputs[0])
    m.links.new(clear.outputs[0], both.inputs[1])
    m.links.new(m.shader.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    part.data.materials.clear()
    part.data.materials.append(m.material)
    part.visible_shadow = part.visible_glossy = False
    return part


def bollard(x, y, turns):
    """A cast-iron mooring post with a mushroom head, a worn white band, and a line made fast round it."""
    iron = paint(IRON, 0.42, 0.6, kind="metal")
    high = 9 * ART
    drum((0, 0, 0.018), 0.19, 0.036, iron, sides=32, bevel=0.008)
    turned([(0.125, 0.03), (0.1, 0.07), (0.088, 0.16), (0.09, high * 0.72), (0.13, high * 0.84), (0.158, high * 0.94), (0.15, high * 1.02), (0.09, high * 1.09), (0.0, high * 1.11)], iron, 36)
    turned([(0.0925, 0.23), (0.0945, 0.235), (0.0945, 0.29), (0.0925, 0.295)], paint(0xE4DDCB, 0.6, kind="plaster"), 36)
    for a in np.linspace(0, math.tau, 6, endpoint=False):
        drum((0.155 * math.cos(a), 0.155 * math.sin(a), 0.045), 0.018, 0.024, paint(0x5A5450, 0.5, 0.7), sides=6)
    rope = paint(0xC8AE7C, 0.92, kind="cloth")
    round_ = np.linspace(0, math.tau * turns, 26 * turns)
    tube([(0.118 * math.cos(a), 0.118 * math.sin(a), 0.09 + 0.045 * a / math.tau) for a in round_], 0.022, rope)
    made = [part for part in bpy.data.objects if not part.get("set")]
    place(made, (x, y, 0))
    for part in made:
        part["set"] = True


def coil(x, y, size, seed):
    """A spare line flaked down in a coil, its end trailing off."""
    rng = random.Random(seed)
    turns = np.linspace(0, math.tau * 6, 150)
    path = [(x + size * (0.4 + 0.6 * a / turns[-1]) * math.cos(a), y + size * (0.4 + 0.6 * a / turns[-1]) * math.sin(a), 0.025 + 0.02 * (1 + math.sin(a * 0.8 + seed))) for a in turns]
    lx, ly, _ = path[-1]
    path += [(lx + 0.06 * k, ly + 0.05 * k + rng.uniform(-0.03, 0.03), 0.022) for k in range(1, 5)]
    tube(path, 0.022, paint(0xBFA472, 0.92, kind="cloth"))
    for part in bpy.data.objects:
        part["set"] = True


def life_ring(x, y):
    """A life ring on its white post, facing the viewer, under a little roof."""
    white, iron = paint(0xEFE8D8, 0.55, kind="post"), paint(0x8A8E92, 0.4, 0.8)
    high, middle = 30 * ART, 22 * ART
    parts = [box((0, 0, high / 2), (0.085, 0.085, high), white, 0.012), box((0, 0, 0.03), (0.2, 0.2, 0.06), paint(0x6A6660, 0.8, kind="stone"), 0.015)]
    parts.append(box((0, -0.03, middle), (0.36, 0.035, 0.4), paint(0xD9D2C0, 0.6, kind="wood"), 0.01))
    for s in (-1, 1):
        parts.append(box((s * 0.115, -0.05, high + 0.045), (0.27, 0.24, 0.026), paint(0xD8602A, 0.55, kind="wood"), 0.006, (0, s * 26, 0)))
    ring = [torus((0, 0, 0), 0.155, 0.048, paint(0xF06A24, 0.6, kind="cloth"), sides=48)]
    for k in range(4):
        a0 = math.pi / 4 + k * math.pi / 2
        ring.append(tube([(0.155 * math.cos(a), 0.155 * math.sin(a), 0) for a in np.linspace(a0 - 0.24, a0 + 0.24, 7)], 0.051, paint(0xF4F0E4, 0.7, kind="cloth")))
        ring.append(tube([(0.213 * math.cos(a) * (1 + 0.1 * math.sin((a - a0) / (math.pi / 2) * math.pi)), 0.213 * math.sin(a) * (1 + 0.1 * math.sin((a - a0) / (math.pi / 2) * math.pi)), 0) for a in np.linspace(a0, a0 + math.pi / 2, 9)], 0.009, paint(0xE8E0CC, 0.9, kind="cloth")))
    parts += place(ring, (0, -0.095, middle), (90, 0, 0))
    parts.append(drum((0, -0.07, middle + 0.12), 0.016, 0.12, iron, sides=12, turn=(90, 0, 0)))
    # A heaving line looped on its hook below.
    parts += [tube([(0.05 * math.cos(a) * k, -0.07, middle - 0.36 + 0.1 * math.sin(a)) for a in np.linspace(0, math.tau, 24)], 0.009, paint(0xE8B23A, 0.9, kind="cloth"), closed=True) for k in (0.8, 1.1, 1.4)]
    place(parts, (x, y, 0), (0, 0, 45))
    for part in parts:
        part["set"] = True


def furnish(look):
    """What stands on a pier, its deck at z = 0."""
    wide, deep = look["width"] * M, look["height"] * M
    if look["berth"] == "south":
        bollard(0.35 * M, -deep + 0.14 * M, 3)
        bollard(wide - 0.45 * M, -deep + 0.14 * M, 2)
        life_ring(wide - 0.12 * M, -0.28 * M)
        coil(wide - 0.92 * M, -deep + 0.2 * M, 0.2, 2)
    else:
        bollard(wide - 0.14 * M, -1.7 * M, 2)
        bollard(wide - 0.14 * M, -deep + 0.45 * M, 3)
        life_ring(0.12 * M, -deep + 0.4 * M)
        coil(wide - 0.2 * M, -1.32 * M, 0.17, 5)


def board():
    """The departures board on its two posts: a blue enamel header for the game's words, and three lines of flaps and lamps."""
    def across(a):
        return a * WIDE

    timber, frame = paint(0x6A4E38, 0.7, kind="post"), paint(0x2A2230, 0.45, kind="varnish")
    parts = []
    for s in (-1, 1):
        parts.append(box((s * across(27), 0.02, 38 * ART), (across(5), 0.13, 80 * ART), timber, 0.014))
        parts.append(box((s * across(27), 0.02, 0.06), (0.24, 0.26, 0.12), paint(0x8E8A84, 0.85, kind="stone"), 0.02))
        parts.append(box((s * across(27), -0.005, 0.2), (across(5) + 0.02, 0.17, 0.05), paint(IRON, 0.5, 0.7, kind="metal"), 0.006))
    parts.append(box((0, 0, 103 * ART), (across(80), 0.2, 62 * ART), frame, 0.035))
    # A shallow roof of standing-seam copper gone green, and two lamps leaning out over the header.
    copper = paint(0x6FA08E, 0.6, kind="metal")
    parts.append(box((0, -0.04, 135.2 * ART), (across(85), 0.4, 0.04), copper, 0.01, (6, 0, 0)))
    parts += [box((across(x), -0.04, 135.9 * ART), (0.016, 0.4, 0.03), copper, 0.004, (6, 0, 0)) for x in np.linspace(-40, 40, 9)]
    header = box((0, -0.105, 121.5 * ART), (across(73), 0.03, 18.4 * ART), paint(HEADER, 0.38, kind="varnish"), 0.012)
    parts.append(header)
    rivets = [((across(x), -0.124, z * ART), (0.014, 0.01, 0.014)) for x in (-35, 35) for z in (114.5, 128.5)]
    parts.append(bricks(rivets, paint(0xD8D8D0, 0.3, 0.9), 0.003))
    # The enamel ferry at the header's left.
    white = paint(0xFFFAF0, 0.35, kind="varnish")
    outline = [(-34, 118), (-22, 118), (-24, 115), (-32, 115)]
    ferry = slab([(across(x), z * ART) for x, z in outline], 0.014, white, 0.003)
    cabin = slab([(across(x), z * ART) for x, z in ((-31, 118.4), (-25, 118.4), (-25.6, 121), (-31, 121))], 0.014, white, 0.003)
    stack = slab([(across(x), z * ART) for x, z in ((-29.6, 121.2), (-27.8, 121.2), (-27.8, 123.6), (-29.6, 123.6))], 0.014, white, 0.002)
    parts += place([ferry, cabin, stack], (0, -0.128, 0))
    # The case: a dark well behind the flaps, a rail between the lines.
    parts.append(box((0, -0.092, 93.4 * ART), (across(73), 0.03, 35.5 * ART), paint(blend(NIGHT, 0x000000, 0.3), 0.6, kind="metal"), 0.006))
    rails = [((0, -0.112, z * ART), (across(73), 0.022, 0.022)) for z in (111, 98.6, 87.6, 76)] + [((across(x), -0.112, 93.4 * ART), (0.022, 0.022, 35.5 * ART)) for x in (-36.4, 36.4)]
    parts.append(bricks(rails, paint(0x4A5A74, 0.4, 0.7, kind="metal"), 0.004))
    flap, ink = paint(0x24262E, 0.5, kind="plaster"), paint(0xF0E8D2, 0.7)
    cells, halves, marks = [], [], []
    for i, (port, long, lamp) in enumerate(LINES):
        z = (104 - i * 11) * ART - 0.01
        parts.append(place([drum((0, 0, 0), across(3.3), 0.03, paint(port, 0.35, kind="varnish"), sides=32, bevel=0.006)], (across(-29), -0.115, z), (90, 0, 0))[0])
        parts.append(place([torus((0, 0, 0), across(3.4), 0.008, paint(0xD8D8D0, 0.3, 0.9), sides=32)], (across(-29), -0.122, z), (90, 0, 0))[0])
        for k in range(11):
            x = -22 + k * 3.15
            for half in (-1, 1):
                cells.append(((across(x + 1.4), -0.116 - 0.004 * (half < 0), z + half * 2.0 * ART), (across(2.85), 0.012, 3.7 * ART)))
            halves.append(((across(x + 1.4), -0.123, z), (across(2.85), 0.006, 0.006)))
            if k * 3.15 < long - 2:
                marks.append(((across(x + 1.4), -0.1235, z), (across(1.9), 0.006, 2.3 * ART)))
        glow = paint(lamp, 0.3, 0, 1.35)
        case = box((across(23.5), -0.113, z), (across(20), 0.024, 7.4 * ART), paint(0x15161C, 0.4, kind="plaster"), 0.012)
        parts += [case, box((across(23.5), -0.128, z), (across(17), 0.02, 4.6 * ART), glow, 0.01)]
    parts += [bricks(cells, flap, 0.004), bricks(halves, paint(0x0C0D12, 0.8), 0), bricks(marks, ink, 0)]
    arm = paint(IRON, 0.45, 0.6, kind="metal")
    for x in (-24, 24):
        parts.append(tube([(across(x), 0.0, 136 * ART), (across(x), -0.04, 142 * ART), (across(x), -0.24, 143.5 * ART), (across(x), -0.34, 139.5 * ART)], 0.014, arm))
        parts.append(drum((across(x), -0.345, 138.2 * ART), 0.085, 0.07, paint(0x2F5F62, 0.4, kind="varnish"), 0.035, sides=24))
        parts.append(drum((across(x), -0.345, 137.4 * ART), 0.045, 0.02, paint(0xFFE9B8, 0.4, 0, 2.2), sides=20))
        # The lamps light the header by day too, or its words would sit in the shade.
        toward, along = Vector((1, -1, 0)).normalized(), Vector((1, 1, 0)).normalized()
        kit.lamp(tuple(along * across(x) + toward * 0.75 + Vector((0, 0, 124 * ART))), 0xFFF0D8, 9, 0.25)
    return place(parts, (0, 0, 0), (0, 0, 45))


def on_ground(floor, samples, folder, reach=None):
    """A picture of what the scene holds, standing on `floor`, with its shadow there, or only the part of it within `reach` tiles."""
    parts = [part for part in bpy.data.objects if part.type in ("MESH", "CURVE") and part is not floor]
    bpy.context.view_layer.update()
    box_ = framed(parts, M, wet=False)
    size = round(box_[2] * SCALE), round(box_[3] * SCALE)
    eye(box_, M)
    floor.visible_camera = floor.is_shadow_catcher = False
    front = shoot(folder / "front.webp", *size, samples)
    floor.visible_camera = floor.is_shadow_catcher = True
    for part in parts:
        part.visible_camera = False
    shade = soften(shoot(folder / "shade.webp", *size, max(16, samples // 4))[..., 3:], 1) * GROUND_SHADOW
    if reach is not None:
        near = round(reach * ACROSS * SCALE)
        shade = shade * np.clip(soften(soften(front[..., 3:], near), near) * 6, 0, 1)
    under = np.concatenate([np.zeros_like(front[..., :3]), np.clip(shade, 0, 1)], -1)
    return front + under * (1 - front[..., 3:]), box_


def main():
    parser = argparse.ArgumentParser(prog="docks.py")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    out, samples, shots = args.out.resolve(), DRAFT_SAMPLES if args.draft else SAMPLES, {}
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        for seed, (title, look) in enumerate(PIERS.items()):
            kit.reset()
            feet = pier(look, 11 + seed)
            timbers = list(bpy.data.objects)
            foam, floor = wash([(x, y) for x, y in feet if y < -look["beach"] * M], look), daylight(M)
            bpy.context.view_layer.update()
            box_ = framed(timbers, M)
            loop = [(0, 0), (look["width"] + 0.1, 0), (look["width"] + 0.1, -look["height"] - 0.1), (0, -look["height"] - 0.1)]
            picture = photograph(timbers, foam, None, floor, loop, box_, SCALE, samples, folder, 70 + seed * 5, M, (look["width"] - look["beach"]) * HALF_W)
            # Measured from the deck's corner, not from the sea below it.
            left, top, wide, high = box_
            shots[f"{title}-deck"] = picture, (left, top + look["water"] * 2, wide, high)
            kit.reset()
            furnish(look)
            bpy.data.objects.remove(daylight(M))
            wide, deep = look["width"] * M, look["height"] * M
            floor = box((wide / 2, -deep / 2, -0.05), (wide, deep, 0.1), paint(OAK, 0.8), 0)
            shots[f"{title}-kit"] = on_ground(floor, samples, folder)
        kit.reset()
        board()
        floor = daylight(M)
        floor.data.materials.clear()
        floor.data.materials.append(paint(0xC9B48E, 0.9))
        shots["board"] = on_ground(floor, samples, folder, 0.16)
    sheet, places = pack(shots, SCALE)
    save(sheet, out / "docks.webp")
    rows = ",\n".join(f'  "{k}": {json.dumps(v, separators=(",", ":"))}' for k, v in sorted(places.items()))
    (out / "docks.json").write_text(f'{{\n"scale": {SCALE},\n"pieces": {{\n{rows}\n}}\n}}\n')
    print(f"docks: {sheet.shape[1]}x{sheet.shape[0]}")


if __name__ == "__main__":
    main()
