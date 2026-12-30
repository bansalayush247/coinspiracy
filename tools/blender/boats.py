"""The game's small craft, each a design of its own: five sailboats and eight fishing boats.

They share the shipyard's units and frame: bow to +x, waterline at z = 0, an eighth of a tile to a unit. Their lengths,
beams and deck heights are the client's (shipArt.ts); rigs, houses, gear and paint are theirs alone. The co-op's boats
carry their names in the game, so the space on their bows is left bare.
"""
import math
import random

import numpy as np
from mathutils import Vector

from harbour import bricks, rods
from island_props import fresh, limbs, turned
from kit import ball, blend, box, drum, linear, loft, natural, paint, place, skin, slab, torus, tube
from shipyard import RUBBER, SOOT, WHITE, Glazing, Hull, Look, anchor, bitts, cabin, coil, decking, lifebuoy, mast, pane, pennant, plated, railing, roof, white_paint

NAVY, SPAR, STEEL = 0x26385E, 0x9A6A3C, 0xC4CACE


# ---------- Surfaces and parts ----------

def canvas(color, panel=0.95, through=0.32):
    """Sailcloth sewn from panels, letting some of the sun through."""
    m = Look("canvas")
    tone = m.vary(m.flat(natural(color)), m.piece(m.z, panel), 0.035)
    tone = m.vary(tone, m.noise(0.5, 5), 0.07)
    seam = m.sums("LESS_THAN", m.saw(m.z, panel), 0.045)
    tone = m.mix(tone, (0.62, 0.58, 0.52, 1), m.sums("MULTIPLY", seam, 0.5), "MULTIPLY")
    m.finish(tone, 0.8, m.noise(1.6, 3, (1, 1, 0.35)), 0.06, 0.35)
    thin, both = m.nodes.new("ShaderNodeBsdfTranslucent"), m.nodes.new("ShaderNodeMixShader")
    m.links.new(tone, thin.inputs["Color"])
    both.inputs[0].default_value = through
    m.links.new(m.shader.outputs[0], both.inputs[1])
    m.links.new(thin.outputs[0], both.inputs[2])
    m.links.new(both.outputs[0], m.nodes["Material Output"].inputs["Surface"])
    return m.material


def clinker(color, strake=0.34, varnish=0.6):
    """Overlapping planks along a wooden hull, each a little proud of the one below."""
    m = Look("clinker")
    step = m.saw(m.z, strake)
    tone = m.vary(m.vary(m.flat(natural(color)), m.piece(m.z, strake), 0.12), m.noise(5, 7, (0.08, 1, 1)), 0.2)
    tone = m.mix(tone, (0.12, 0.08, 0.05, 1), m.sums("MULTIPLY", m.sums("LESS_THAN", step, 0.1), 0.7))
    low = m.sums("MULTIPLY", m.sums("SUBTRACT", 0.4, m.sums("ADD", m.z, m.sums("MULTIPLY", m.noise(3, 6), 0.4))), 3.0, True)
    tone = m.mix(tone, (0.05, 0.06, 0.035, 1), m.sums("MULTIPLY", low, 0.6))
    m.shader.inputs["Coat Weight"].default_value = varnish
    m.shader.inputs["Coat Roughness"].default_value = 0.14
    return m.finish(tone, 0.45, step, 0.09, 0.9)


def sail(tack, throat, peak, clew, belly, made, twist=0.35, columns=22, rows=26):
    """A sail between four corners, luff first, filled by the wind to `belly` units and easing off towards its head."""
    a, b, c, d = (Vector(p) for p in (tack, throat, peak, clew))
    grid = []
    for v in np.linspace(0, 1, rows):
        fore, aft = a.lerp(b, v), d.lerp(c, v)
        chord = (aft - fore).length
        row = []
        for u in np.linspace(0, 1, columns):
            p = fore.lerp(aft, u)
            deep = belly * (chord / max((d - a).length, 0.01)) ** 0.8 * math.sin(math.pi * u ** 0.72) * (0.35 + 0.65 * math.sin(math.pi * min(1, v * 0.8 + 0.18)))
            # Leech and foot are cut hollow and round, and the head sags off to leeward.
            hollow = 0.055 * chord * math.sin(math.pi * v) * u ** 3
            p += (aft - fore).normalized() * hollow + Vector((0, deep + twist * v * u * belly + 0.012 * math.sin(v * 40 + u * 9) * u, -0.10 * (1 - v) ** 6 * math.sin(math.pi * u) * chord * 0.4))
            row.append(tuple(p))
        grid.append(row)
    skin(grid, made, closed=False)
    return grid


def seam(grid, v, made, thick=0.02, off=0.012):
    """A batten or a row of stitching across a sail at a share of its height, on both faces."""
    row = grid[round(v * (len(grid) - 1))]
    for s in (-1, 1):
        tube([(x, y + s * off, z) for x, y, z in row], thick, made)


def reefs(grid, v, made):
    """Short lines hanging along a sail to tie it down by."""
    row = grid[round(v * (len(grid) - 1))]
    rods([((x, y + s * 0.02, z), (x + 0.03, y + s * 0.05, z - 0.42)) for x, y, z in row[2:-1:2] for s in (-1, 1)], 0.012, made, 4)


def spar(a, b, thick, color=SPAR, tip=0.7):
    limbs([(a, b, thick, thick * tip)], paint(color, 0.35, kind="varnish"), 14)


def wire(lines, thick=0.016, color=0x4A4642):
    rods(lines, thick, paint(color, 0.55, 0.4), 4)


def float_ball(at, size, color):
    ball(at, size, paint(color, 0.35, kind="varnish"), 3)
    drum((at[0], at[1], at[2] + size), size * 0.2, size * 0.35, paint(blend(color, 0x20201E, 0.6), 0.5), sides=10)


def fish_box(at, turn, color, rng, full=True):
    """An open plastic box, of fish on ice when full."""
    made = paint(color, 0.55, kind="varnish")
    parts = [bricks([((0, 0, 0.03), (0.95, 0.6, 0.06)), ((0, 0.28, 0.18), (0.95, 0.05, 0.32)), ((0, -0.28, 0.18), (0.95, 0.05, 0.32)), ((0.45, 0, 0.18), (0.05, 0.56, 0.32)), ((-0.45, 0, 0.18), (0.05, 0.56, 0.32))], made, 0.012)]
    if full:
        parts.append(box((0, 0, 0.17), (0.85, 0.5, 0.2), paint(0xE6EEF2, 0.4, kind="rock"), 0.03))
        for _ in range(9):
            parts += place([ball((0, 0, 0), 0.055, paint(rng.choice((0x9AA8B4, 0xB8C2C8, 0x7A8A9A)), 0.25, 0.5), 2, (3.4, 0.7, 1.2)), slab([(-0.18, 0), (-0.29, 0.06), (-0.29, -0.06)], 0.012, paint(0x8A98A4, 0.4))], (rng.uniform(-0.2, 0.25), rng.uniform(-0.16, 0.16), 0.29 + rng.uniform(0, 0.05)), (90, 0, rng.uniform(-30, 30)))
    return place(parts, at, (0, 0, turn))


def net_heap(x, y, z, long, wide, high, color, floats, seed):
    """A heap of netting with its line of floats running over it."""
    rng = random.Random(seed)
    rows = []
    for r in np.linspace(0, 1, 16):
        row = []
        for a in np.linspace(0, math.tau, 46, endpoint=False):
            lump = 1 + 0.12 * math.sin(a * 5 + seed) + 0.09 * math.sin(a * 9 + r * 11)
            row.append((x + long / 2 * r * lump * math.cos(a), y + wide / 2 * r * lump * math.sin(a), z + high * (1 - r ** 2.4) * (1 + 0.16 * math.sin(a * 4 + r * 8 + seed))))
        rows.append(row)
    m = Look("net")
    mesh = m.sums("MAXIMUM", m.sums("LESS_THAN", m.saw(m.sums("ADD", m.x, m.y), 0.13), 0.35), m.sums("LESS_THAN", m.saw(m.sums("SUBTRACT", m.x, m.y), 0.13), 0.35))
    tone = m.mix(tuple(c * 0.28 for c in natural(color)[:3]) + (1.0,), natural(color), m.sums("MULTIPLY", mesh, 0.85))
    skin(rows, m.finish(m.vary(tone, m.noise(1.4, 6), 0.3), 0.95, m.sums("ADD", mesh, m.noise(3, 5)), 0.05, 0.9))
    line = [(x + long * 0.42 * math.sin(t * 5.1 + seed), y + wide * 0.4 * math.cos(t * 7.3), 0) for t in np.linspace(0, 1, 15)]
    line = [(px, py, z + high * (1 - min(1, math.hypot((px - x) / long * 2, (py - y) / wide * 2)) ** 2.4) + 0.07) for px, py, _ in line]
    tube(line, 0.022, paint(0x3E6E86, 0.8))
    for p in line:
        ball((p[0], p[1], p[2] + rng.uniform(0, 0.03)), 0.1, paint(floats, 0.5, kind="varnish"), 2, (1.4, 1, 1))


def tyres(hull, spots, fall=0.7):
    """Old tyres hung over the side, clear of the bow where a name goes."""
    side = hull.side(lambda t: hull.free - fall + 0 * t, 0.08)
    rubber = paint(RUBBER, 0.85, kind="leather")
    for x in spots:
        i = int(np.argmin(np.abs(side[:, 0] - x)))
        for s in (-1, 1):
            place([torus((0, 0, 0), 0.27, 0.105, rubber, sides=28)], (x, s * (side[i, 1] + 0.06), side[i, 2] - 0.05), (90, 0, 0))
            wire([((x, s * (side[i, 1] + 0.1), side[i, 2] + 0.2), (x, s * (side[i, 1] + 0.06), float(hull.deck(hull.at(x)))))], 0.022, 0xB89A6A)


def on_deck(hull, x):
    return float(hull.deck(hull.at(x)))


# ---------- Sailboats ----------

SLOOP = Hull(1.5, 0.52, 0.78, 0.5, 1.7, 7, 3, 1.6, rake=0.07, flare=0.7)


def sloop():
    """A white cruising sloop: a long low coachroof, a wheel, a blue sprayhood, main and genoa drawing."""
    hull, fd = SLOOP, SLOOP.free
    hull.plating(NAVY, 0xC8483E, WHITE, 0x2C5F8A, 0.0)
    hull.belt(-0.06, 0.03, 0.05, paint(0x9A6A3C, 0.4, kind="varnish"))
    hull.floor(decking(0xC49A64, 0.13, 0.2))
    gel, dark = white_paint(0.1), paint(0x1A2430, 0.06, kind="varnish")
    rows = []
    for x, half, high in ((-2.3, 1.12, 0.92), (-0.6, 1.14, 0.95), (1.0, 1.0, 0.9), (2.0, 0.78, 0.72), (2.7, 0.5, 0.3), (2.9, 0.4, 0.02)):
        base = on_deck(hull, x)
        rows.append([(x, half * math.cos(a) if abs(math.cos(a)) < 0.96 else half * math.copysign(1, math.cos(a)), base + high * max(0, math.sin(a)) ** 0.42) for a in np.linspace(0, math.pi, 25)])
    skin(rows, gel, closed=False)
    skin([rows[0], [(-2.3, 0, fd)] * 25], gel, closed=False)
    for s in (-1, 1):
        skin([[(x, s * (half + 0.012), on_deck(hull, x) + h + 0.02 * x) for x, half in ((-1.9, 1.125), (-0.6, 1.142), (0.6, 1.05), (1.35, 0.92))] for h in (0.42, 0.66)], dark, closed=False)
        rods([((-1.8, s * 0.72, fd + 1.02), (1.1, s * 0.62, fd + 1.05))], 0.035, paint(0xA8743E, 0.4, kind="varnish"), 8)
    for x, y in ((0.55, 0), (1.75, 0)):
        box((x, y, on_deck(hull, x) + (0.96 if x < 1 else 0.76)), (0.62, 0.62, 0.08), dark, 0.03, (0, 5 if x > 1 else 0, 0))
    # Cockpit: coamings, a sunk floor, two teak benches and the wheel.
    box((-3.95, 0, fd + 0.02), (2.9, 1.9, 0.02), paint(0x6E543A, 0.8, kind="wood"), 0)
    for s in (-1, 1):
        box((-3.95, s * 1.08, fd + 0.2), (3.1, 0.18, 0.4), gel, 0.06)
        box((-3.8, s * 0.72, fd + 0.13), (2.6, 0.5, 0.1), paint(0xB98A56, 0.6, kind="wood"), 0.02)
        box((-3.4, s * 0.72, fd + 0.21), (1.5, 0.46, 0.09), paint(0x2C5F8A, 0.8, kind="cloth"), 0.04)
    place([torus((0, 0, 0), 0.52, 0.035, paint(STEEL, 0.25, 0.9), sides=40)] + [rods([((0, 0, 0), (0.52 * math.cos(a), 0.52 * math.sin(a), 0)) for a in np.linspace(0, math.tau, 7)[:-1]], 0.018, paint(STEEL, 0.25, 0.9), 6)], (-4.55, 0, fd + 0.72), (0, 78, 0))
    box((-4.45, 0, fd + 0.34), (0.24, 0.26, 0.62), gel, 0.05)
    # The sprayhood over the companionway.
    hood = [[(-1.55 - 0.95 * k - (0.1 if k else 0), 1.02 * math.cos(a), fd + 0.86 + (0.55 + 0.42 * k) * math.sin(a) ** 0.6) for a in np.linspace(0, math.pi, 21)] for k in (0, 0.35, 0.7, 1.0)]
    skin(hood, paint(0x234E7A, 0.85, kind="cloth"), closed=False)
    top, foot = 13.2, fd + 1.65
    white, line = canvas(0xFBF6EA), paint(0xC8BCA8, 0.8)
    main = sail((1.02, 0, foot), (1.02, 0, top - 0.3), (0.72, 0.1, top - 0.35), (-4.55, 0.55, foot + 0.08), 0.62, white)
    for v in (0.28, 0.48, 0.68, 0.86):
        seam(main, v, line, 0.017)
    reefs(main, 0.16, line)
    genoa = sail((5.55, 0, on_deck(hull, 5.5) + 0.45), (1.55, 0, top - 1.2), (1.4, 0.08, top - 1.35), (-0.9, 1.35, fd + 1.35), 1.0, white)
    skin([[tuple(Vector(p) + Vector((0, 0.012 * s, 0))) for p in row[-3:]] for row in genoa for s in (1,)], canvas(0x2F6EA8), closed=False)
    alloy = paint(0xDADCDC, 0.32, 0.7)
    limbs([((1.15, 0, fd), (1.1, 0, top + 0.3), 0.1, 0.075), ((1.0, 0, foot - 0.12), (-4.75, 0.55, foot - 0.05), 0.085, 0.07)], alloy, 14)
    rods([((1.12, -0.85, 8.2), (1.12, 0.85, 8.2)), ((1.12, -0.6, 11.0), (1.12, 0.6, 11.0))], 0.035, alloy, 8)
    head = (1.1, 0, top + 0.25)
    wire([(head, (5.75, 0, on_deck(hull, 5.7) + 0.1)), (head, (-5.9, 0, fd + 0.3))] + [((1.1, s * w, z), (1.1, s * 1.75, fd + 0.1)) for s in (-1, 1) for w, z in ((0.85, 8.2), (0.05, 11.6))] + [(head, (1.12, s * 0.85, 8.2)) for s in (-1, 1)])
    hull.rail(0.06, 0.9, 0.72, paint(STEEL, 0.3, 0.9), 0.1, 1.5, 1)
    railing([(-5.75, y, fd) for y in (-1.45, -0.5, 0.5, 1.45)], 0.8, paint(STEEL, 0.3, 0.9), 0.9, 1)
    lifebuoy((-5.8, 0.95, fd + 0.45), (0, 90, 0), 0.26)
    pennant((1.1, 0, top + 0.75), 0.85, 0.34, 0xD9534F, 1.2)
    pennant((-5.95, -0.6, fd + 1.7), 1.0, 0.6, 0x2C5F8A, 2.0)
    coil(4.2, 0.35, on_deck(hull, 4.2) + 0.03, 0.26)


CUTTER = Hull(1.5, 0.52, 0.6, 0.56, 2.2, 7, 3, 1.6, rake=0.005, flare=0.25)


def cutter():
    """A dark green gaff cutter with a straight stem, a long bowsprit and tanned sails."""
    hull, fd = CUTTER, CUTTER.free
    hull.plating(0x8A3A30, 0xE8D8B0, 0x1F4A3A, 0xD8B45A, 0.0)
    varnished = paint(0x9A5A2C, 0.3, kind="varnish")
    hull.belt(-0.02, 0.1, 0.07, varnished)
    hull.floor(decking(0xC8A070, 0.12, 0.3))
    hull.bulwark(0.0, 0.26, plated(0x1F4A3A, 0, slime=0), varnished)
    cabin(-1.6, 2.1, 0.92, fd - 0.05, fd + 0.8, varnished, 0.5)
    roof(-1.6, 2.1, 0.92, fd + 0.8, paint(0xE8DCC0, 0.8, kind="cloth"), 0.09, 0.1, 0.5)
    for s in (-1, 1):
        for x in (-1.1, -0.3, 0.5, 1.2):
            place([drum((0, 0, 0), 0.15, 0.03, paint(0x1E2A30, 0.05, kind="varnish"), sides=24, turn=(90, 0, 0)), torus((0, 0, 0), 0.16, 0.03, paint(0xD8A440, 0.28, 0.9), (90, 0, 0), 24)], (x, s * 0.935, fd + 0.45))
    box((-0.9, 0, fd + 0.98), (0.9, 0.7, 0.18), varnished, 0.03)
    drum((1.55, 0.35, fd + 1.15), 0.06, 0.55, paint(SOOT, 0.6, 0.5), sides=14)
    box((-3.2, 0, fd + 0.03), (2.7, 1.7, 0.03), paint(0x5E4630, 0.85, kind="wood"), 0)
    for s in (-1, 1):
        box((-3.2, s * 0.92, fd + 0.24), (2.8, 0.1, 0.46), varnished, 0.02)
        box((-3.2, s * 0.66, fd + 0.2), (2.5, 0.42, 0.07), paint(0xB07A48, 0.5, kind="wood"), 0.015)
    limbs([((-5.6, 0, fd + 0.55), (-3.9, 0.12, fd + 0.8), 0.06, 0.045)], varnished, 10)
    tan = canvas(0xB8683E)
    line = paint(0xE8D8B8, 0.85)
    mx, foot, throat = 1.35, fd + 1.35, 8.0
    main = sail((mx - 0.12, 0, foot), (mx - 0.1, 0.0, throat), (-2.3, 0.75, 11.3), (-5.35, 0.75, foot + 0.2), 0.7, tan, 0.2)
    reefs(main, 0.18, line)
    reefs(main, 0.34, line)
    sail((mx - 0.1, 0.05, throat + 0.3), (mx - 0.05, 0.05, 12.6), (mx - 0.35, 0.12, 12.3), (-2.1, 0.75, 11.25), 0.22, canvas(0xC47A4C), 0.1, 14, 14)
    sail((4.6, 0, on_deck(hull, 4.6) + 0.5), (1.7, 0, 9.0), (1.62, 0.03, 8.8), (1.35, 0.95, fd + 1.3), 0.45, tan)
    sail((7.6, 0, on_deck(hull, 5.8) + 0.75), (1.75, 0, 11.4), (1.68, 0.04, 11.2), (2.55, 1.35, fd + 1.6), 0.75, canvas(0xC47A4C))
    spar((mx, 0, fd), (mx, 0, 9.4), 0.14, tip=0.85)
    spar((mx + 0.18, 0, 8.4), (mx + 0.16, 0, 13.0), 0.09, tip=0.6)
    spar((mx, 0, foot - 0.1), (-5.6, 0.78, foot + 0.08), 0.1)
    spar((mx, 0, throat + 0.02), (-2.55, 0.78, 11.42), 0.085)
    spar((4.2, 0, on_deck(hull, 4.8) + 0.3), (7.9, 0, on_deck(hull, 5.8) + 0.72), 0.1, tip=0.6)
    wire([((mx + 0.16, 0, 12.8), (7.8, 0, on_deck(hull, 5.8) + 0.7)), ((mx, 0, 9.3), (5.7, 0, on_deck(hull, 5.7) + 0.35)), ((7.8, 0, on_deck(hull, 5.8) + 0.65), (5.9, 0, 0.5)), ((mx, 0, 9.3), (-2.0, 0.6, 10.95))] + [((mx, 0, 9.2), (mx + dx, s * 1.9, fd + 0.3)) for s in (-1, 1) for dx in (-0.45, 0.1)], 0.02)
    for s in (-1, 1):
        for dx in (-0.45, 0.1):
            ball((mx + dx, s * 1.88, fd + 0.5), 0.07, paint(0x5A3A24, 0.5), 2)
            ball((mx + dx, s * 1.84, fd + 0.85), 0.07, paint(0x5A3A24, 0.5), 2)
    for k in range(9):
        torus((mx, 0, foot + 0.3 + k * 0.72), 0.17, 0.025, varnished, sides=18)
    pennant((mx + 0.16, 0, 13.35), 0.9, 0.3, 0xF0C05A, 0.4)
    lifebuoy((-1.75, 0.55, fd + 0.55), (0, 90, 0), 0.24)
    coil(3.6, -0.5, on_deck(hull, 3.6) + 0.03, 0.27)
    coil(-1.9, -1.35, fd + 0.03, 0.22)


JUNK = Hull(1.5, 0.52, 0.86, 0.6, 2.4, 7, 4, 1.6, rake=0.05, flare=0.2)


def junk():
    """A timber cruising junk: a high square stern, a cane-roofed deckhouse and two battened sails the red of brick."""
    hull, fd = JUNK, JUNK.free
    timber, dark = clinker(0x8A5A34, 0.4, 0.35), paint(0x4A2E20, 0.6, kind="wood")
    hull.strip(hull.rows(-0.01, hull.band, 5), plated(0xD8CDB4, 0, slime=0.9))
    hull.strip(hull.rows(hull.band, lambda t: hull.deck(t), 9), timber)
    hull.belt(-0.5, -0.32, 0.08, dark)
    hull.belt(-0.06, 0.08, 0.09, dark)
    hull.floor(decking(0xA8764A, 0.2, 0.5))
    # The raised poop with its carved rail, and a green-painted transom.
    side = [(x, w, z) for x, w, z in hull.side(lambda t: hull.deck(t)) if x < -3.4]
    for s in (-1, 1):
        skin([[(x, s * w * 1.01, z) for x, w, z in side], [(x - 0.12, s * w * 1.06, z + 0.85 - 0.2 * ((x + 6) / 2.6) ** 2) for x, w, z in side]], paint(0x7A4C2C, 0.6, kind="wood"), closed=False)
    skin([[(-6.02, y, fd), (-6.18, y * 1.04, fd + 0.86)] for y in np.linspace(-1.78, 1.78, 9)], paint(0x2E6A58, 0.5, kind="varnish"), closed=False)
    skin([[(x, w * s_, fd + 0.62) for s_ in np.linspace(-1, 1, 7)] for x, w, _ in side], decking(0xA8764A, 0.2, 0.5), closed=False)
    railing([(-3.5, -1.6, fd + 0.62), (-3.5, 1.6, fd + 0.62)], 0.6, paint(0x9A3A2C, 0.45, kind="varnish"), 0.5, 1, 0.04)
    cabin(-2.6, 0.9, 1.1, fd - 0.05, fd + 0.75, paint(0x9A6238, 0.55, kind="post"))
    for s in (-1, 1):
        for x in (-2.0, -1.2, -0.4, 0.4):
            box((x, s * 1.105, fd + 0.38), (0.5, 0.03, 0.4), paint(0x2A2420, 0.2, kind="varnish"), 0.01)
            rods([((x + dx, s * 1.13, fd + 0.18), (x + dx, s * 1.13, fd + 0.58)) for dx in (-0.12, 0.0, 0.12)], 0.014, paint(0xC89A5A, 0.5), 5)
    cane = [[(x, 1.28 * math.cos(a), fd + 0.72 + 0.5 * math.sin(a) + 0.012 * math.sin(x * 34)) for a in np.linspace(0, math.pi, 21)] for x in np.linspace(-2.8, 1.1, 70)]
    skin(cane, paint(0xC8A262, 0.85, kind="cloth"), closed=False)
    for x in (-2.75, -1.5, -0.2, 1.05):
        tube([(x, 1.3 * math.cos(a), fd + 0.73 + 0.52 * math.sin(a)) for a in np.linspace(0, math.pi, 15)], 0.035, paint(0x8A6232, 0.6))

    def lug(mx, lean, low, high, fore, aft, belly, made, battens, mast_high):
        """A lug sail on full battens that fan out towards its peak."""
        spar((mx, -0.06, fd - 0.1), (mx + lean * mast_high, -0.06, mast_high), 0.15, 0x8A5A34)
        grid = sail((mx + fore, 0.1, low), (mx + fore * 0.72, 0.1, high * 0.86), (mx - aft * 0.42, 0.45, high), (mx - aft, 0.5, low + 0.5), belly, made, 0.25, 20, 36)
        for v in np.linspace(0, 1, battens):
            seam(grid, v, paint(0xD8B070, 0.5, kind="wood"), 0.035 if 0 < v < 1 else 0.06, 0.03)
        ends = [grid[round(v * (len(grid) - 1))][-1] for v in np.linspace(0, 0.85, battens - 1)]
        wire([(e, (mx - aft - 0.9, 0.35, fd + 1.3)) for e in ends], 0.012, 0xC8B890)
    red = canvas(0xB04432, 0.7, 0.28)
    lug(0.9, 0.01, fd + 1.55, 12.4, 1.35, 4.2, 0.35, red, 8, 12.2)
    lug(4.1, 0.05, on_deck(hull, 4.1) + 1.0, 8.6, 1.0, 2.3, 0.25, canvas(0xC05A3C, 0.7, 0.28), 6, 8.6)
    pennant((1.05, 0, 12.75), 1.3, 0.3, 0xF0C05A, 0.8)
    for y in (-1.3, 1.3):
        turned_ = turned([(0.05, -0.2), (0.15, -0.1), (0.17, 0.02), (0.13, 0.14), (0.05, 0.2)], paint(0xE8603A, 0.6, 0, 0.9), 20)
        place([turned_], (-5.9, y, fd + 1.35))
        wire([((-5.9, y, fd + 0.8), (-5.9, y, fd + 1.2))], 0.03, 0x5A3A24)
    barrel_ = turned([(0.24, 0), (0.29, 0.25), (0.29, 0.4), (0.24, 0.62), (0.0, 0.62)], paint(0x9A6A3C, 0.7, kind="post"), 24)
    place([barrel_], (2.0, 0.8, on_deck(hull, 2.0)))
    coil(2.4, -0.8, on_deck(hull, 2.4) + 0.03, 0.3)
    anchor(hull, 0.9, fd * 0.85, 0.35)


KETCH = Hull(1.5, 0.52, 0.72, 0.48, 1.8, 7, 3, 1.6, rake=0.06, flare=0.6)


def ketch():
    """A navy two-master with a pilothouse, cream sails, washing on the rail and a dinghy across her stern."""
    hull, fd = KETCH, KETCH.free
    hull.plating(0x9A3A34, WHITE, NAVY, WHITE, 0.0)
    hull.belt(-0.03, 0.08, 0.06, paint(0xB07A44, 0.4, kind="varnish"))
    hull.floor(decking(0xBE955E, 0.14, 0.3))
    cream = paint(0xF0E4C8, 0.45, kind="varnish")
    cabin(-0.4, 2.7, 0.95, fd - 0.05, fd + 0.62, cream, 0.6)
    roof(-0.4, 2.7, 0.95, fd + 0.62, cream, 0.07, 0.05, 0.6)
    cabin(-2.1, -0.3, 1.05, fd - 0.05, fd + 1.55, cream, 0.35)
    roof(-2.1, -0.3, 1.05, fd + 1.55, paint(0xF6F0E0, 0.5, kind="varnish"), 0.09, 0.16, 0.35)
    glazing = Glazing(paint(0xB07A44, 0.4, kind="varnish"), trim=0.05)
    glazing.sides(-1.95, -0.6, 1.05, fd + 1.1, 0.5, 0.62, 0.82)
    glazing.bend(-0.3, 0.35, 1.05, fd + 1.1, 0.5, 3, 0.8)
    glazing.done(0.008)
    for s in (-1, 1):
        skin([[(x, s * 0.962, fd + h) for x in np.linspace(0.0, 1.9, 6)] for h in (0.22, 0.44)], pane(), closed=False)
    box((-3.55, 0, fd + 0.03), (2.4, 1.7, 0.03), paint(0x6A5038, 0.85, kind="wood"), 0)
    for s in (-1, 1):
        box((-3.55, s * 0.95, fd + 0.2), (2.5, 0.14, 0.4), cream, 0.04)
    cloth_ = canvas(0xF0E2BE)
    line = paint(0xB8A88A, 0.8)
    foot = fd + 2.0
    main = sail((1.32, 0, foot), (1.32, 0, 12.3), (1.02, 0.08, 12.2), (-2.3, 0.6, foot + 0.1), 0.5, cloth_)
    for v in (0.3, 0.52, 0.74):
        seam(main, v, line, 0.017)
    reefs(main, 0.14, line)
    mizzen = sail((-3.55, 0, fd + 1.9), (-3.55, 0, 8.6), (-3.75, 0.06, 8.5), (-6.2, 0.45, fd + 2.0), 0.32, cloth_)
    for v in (0.36, 0.66):
        seam(mizzen, v, line, 0.015)
    sail((5.6, 0, on_deck(hull, 5.6) + 0.5), (1.75, 0, 11.6), (1.62, 0.05, 11.4), (0.9, 1.3, fd + 1.35), 0.8, cloth_)
    white = paint(0xE8E2D2, 0.35, kind="varnish")
    limbs([((1.45, 0, fd), (1.42, 0, 12.7), 0.1, 0.07), ((-3.42, 0, fd), (-3.45, 0, 8.95), 0.08, 0.055), ((1.3, 0, foot - 0.1), (-2.5, 0.62, foot), 0.075, 0.06), ((-3.5, 0, fd + 1.8), (-6.4, 0.47, fd + 1.9), 0.06, 0.05)], white, 14)
    rods([((1.43, -0.8, 7.9), (1.43, 0.8, 7.9)), ((-3.44, -0.55, 5.9), (-3.44, 0.55, 5.9))], 0.035, white, 8)
    wire([((1.42, 0, 12.6), (5.8, 0, on_deck(hull, 5.8) + 0.15)), ((1.42, 0, 12.6), (-3.45, 0, 8.9)), ((-3.45, 0, 8.9), (-6.0, 0, fd + 0.3))] + [((1.42, s * 0.8, 7.9), (1.42, s * 1.8, fd + 0.1)) for s in (-1, 1)] + [((1.42, 0, 12.4), (1.43, s * 0.8, 7.9)) for s in (-1, 1)] + [((-3.45, s * 0.55, 5.9), (-3.45, s * 1.6, fd + 0.1)) for s in (-1, 1)])
    hull.rail(0.04, 0.92, 0.7, paint(STEEL, 0.3, 0.9), 0.1, 1.4, 1)
    for x, c in ((2.9, 0xE8705C), (3.45, 0xF6EFE0), (4.0, 0xF0C05A)):
        w = float(hull.half(hull.at(x))) - 0.1
        for s in (-1, 1):
            skin([[(x + u, s * w + 0.03 * math.sin(v * 7 + u * 9), on_deck(hull, x) + 0.72 - 0.56 * v) for u in np.linspace(-0.21, 0.21, 6)] for v in np.linspace(0, 1, 6)], paint(c, 0.9, kind="cloth"), closed=False)
    # The dinghy hung athwart on its davits.
    dinghy = Hull(0.36, 0.17, 0.8, 0.5, 1.8, 2.6, 1.2, 0.4)

    def tender():
        dinghy.strip(dinghy.rows(-0.01, dinghy.deck, 6), paint(0xE8E2D2, 0.4, kind="varnish"))
        dinghy.floor(paint(0xB07A48, 0.6, kind="wood"), 0.05, 0.12)
        dinghy.belt(-0.04, 0.06, 0.05, paint(0xE8705C, 0.5))

    place(fresh(tender)[0], (-6.35, 0, fd + 0.35), (0, 0, 90))
    rods([((-5.9, s * 0.9, fd), (-5.95, s * 0.9, fd + 1.15)) for s in (-1, 1)] + [((-5.95, s * 0.9, fd + 1.15), (-6.4, s * 0.9, fd + 1.2)) for s in (-1, 1)] + [((-6.4, s * 0.9, fd + 1.2), (-6.38, s * 0.9, fd + 0.8)) for s in (-1, 1)], 0.035, paint(STEEL, 0.3, 0.9), 8)
    pennant((1.42, 0, 13.0), 0.85, 0.34, 0x5FB87A, 2.2)


DAYBOAT = Hull(1.5, 0.52, 0.74, 0.46, 1.8, 7, 3, 1.6, rake=0.02, flare=0.45)


def dayboat():
    """Beach Town's own boat for hire: open and varnished, with a coral mainsail and a white jib."""
    hull, fd = DAYBOAT, DAYBOAT.free
    wood = clinker(0xB4743C)
    hull.strip(hull.rows(-0.01, hull.band * 0.7, 4), plated(0x2E7A78, 0, slime=0.7))
    hull.strip(hull.rows(hull.band * 0.7, lambda t: hull.deck(t) - 0.2, 9), wood)
    hull.strip(hull.rows(lambda t: hull.deck(t) - 0.2, lambda t: hull.deck(t), 2), paint(0xF6EFE0, 0.4, kind="varnish"))
    varnished, inside = paint(0xA8662E, 0.32, kind="varnish"), paint(0x9A683C, 0.65, kind="wood")
    hull.belt(-0.03, 0.1, 0.08, varnished)
    # Open amidships: the inner skin, the floorboards low down, ribs and thwarts.
    hull.strip([(lambda t: hull.deck(t) + 0.02, 0.02), (lambda t: hull.deck(t) + 0.02, -0.1), (lambda t: 0.55 + 0 * t, -0.18)], inside)
    hull.floor(decking(0xB98A56, 0.2, 0.4), 0.2, fd - 0.62)
    side = hull.side(lambda t: hull.deck(t), -0.12)
    for x in np.linspace(-5.2, 3.4, 13):
        i = int(np.argmin(np.abs(side[:, 0] - x)))
        for s in (-1, 1):
            tube([(x, s * side[i, 1], on_deck(hull, x) - 0.02), (x, s * (side[i, 1] - 0.05), 0.95), (x, s * (side[i, 1] - 0.45), 0.66)], 0.035, varnished)
    for x, wide in ((-3.9, 0.55), (-1.4, 0.5), (1.55, 0.42)):
        half = float(hull.half(hull.at(x))) - 0.12
        box((x, 0, fd - 0.28), (wide, half * 2, 0.08), varnished, 0.015)
    for s in (-1, 1):
        box((-3.0, s * 1.35, fd - 0.3), (3.2, 0.42, 0.07), varnished, 0.015)
        box((-2.8, s * 1.33, fd - 0.21), (1.5, 0.4, 0.1), paint(0xF6EFE0 if s > 0 else 0xE8705C, 0.85, kind="cloth"), 0.045)
    fore = [(x, w, z) for x, w, z in hull.side(lambda t: hull.deck(t), -0.05) if x > 2.9]
    skin([[(x, w * k, z + 0.03 + 0.06 * (1 - k * k)) for k in np.linspace(-1, 1, 9)] for x, w, z in fore], varnished, closed=False)
    tube([(2.92, 1.35 * k, on_deck(hull, 2.9) + 0.12 + 0.06 * (1 - k * k)) for k in np.linspace(-1, 1, 9)], 0.05, varnished)
    mx, foot = 1.6, fd + 1.35
    coral, white, line = canvas(0xF0705C, 0.8), canvas(0xFBF6EA, 0.8), paint(0xF6E6D0, 0.8)
    main = sail((mx - 0.12, 0, foot), (mx - 0.1, 0, 9.2), (-1.2, 0.5, 11.8), (-4.6, 0.7, foot + 0.15), 0.62, coral, 0.22)
    reefs(main, 0.17, line)
    skin([[tuple(Vector(p) + Vector((0, 0.014, 0))) for p in row] for row in main[12:14]], white, closed=False)
    skin([[tuple(Vector(p) - Vector((0, 0.014, 0))) for p in row] for row in main[12:14]], white, closed=False)
    sail((5.75, 0, on_deck(hull, 5.7) + 0.35), (1.95, 0, 9.6), (1.86, 0.03, 9.45), (1.35, 1.1, fd + 1.05), 0.55, white)
    spar((mx, 0, 0.6), (mx, 0, 10.2), 0.12)
    spar((mx, 0, foot - 0.09), (-4.8, 0.72, foot + 0.05), 0.075)
    spar((mx + 0.05, 0.05, 9.0), (-1.35, 0.52, 11.95), 0.07)
    wire([((mx, 0, 10.1), (5.8, 0, on_deck(hull, 5.8) + 0.12)), ((mx, 0, 10.1), (0.2, 0.2, 10.55))] + [((mx, 0, 9.8), (mx - 0.3, s * 1.98, fd + 0.1)) for s in (-1, 1)], 0.018)
    box((-6.12, 0, 0.75), (0.1, 0.42, 1.5), varnished, 0.03)
    limbs([((-6.0, 0, fd + 0.3), (-4.5, 0.25, fd + 0.5), 0.055, 0.04)], varnished, 10)
    # Oars along the thwarts, a cool box and a life ring.
    for s, a in ((1, 0.55), (-1, 0.35)):
        limbs([((-3.6, s * a, fd - 0.17), (1.7, s * (a + 0.25), fd - 0.14), 0.045, 0.045)], paint(0xD8B07A, 0.45, kind="varnish"), 10)
    box((0.35, 0.55, 0.92), (0.75, 0.5, 0.5), paint(0x3FA7B5, 0.4, kind="varnish"), 0.05)
    box((0.35, 0.55, 1.2), (0.79, 0.54, 0.1), paint(0xF6EFE0, 0.4, kind="varnish"), 0.03)
    lifebuoy((-4.85, -1.0, fd + 0.02), (70, 0, 30), 0.3)
    coil(-0.4, -0.7, 0.72, 0.28)
    pennant((mx, 0, 10.55), 0.85, 0.36, 0xF0C05A, 0.6)


# ---------- Fishing boats ----------

def wheelhouse(x0, x1, half, z, high, wall, top, glazing, front=0.0, row=1.5):
    """A small house with windows all round under an overhanging roof."""
    cabin(x0, x1, half, z - 0.1, z + high, wall, front, 0.08)
    glazing.sides(x0 + 0.2, x1 - 0.2 - front, half, z + high * 0.68, high * 0.34, 0.85, 0.78)
    if front > 0:
        glazing.bend(x1, front, half, z + high * 0.68, high * 0.34, 4, 0.8)
    else:
        glazing.end(x1, half - 0.12, z + high * 0.68, high * 0.34, 0.8, 1, 0.8)
    roof(x0, x1, half, z + high, top, 0.14, 0.24, front)


TRAWLER = Hull(1.7, 0.62, 0.88, 0.56, 2.0, 9, 5, 2.0, rake=0.045, flare=0.62)


def trawler():
    """A blue stern trawler, her outriggers swung up and a heap of net under the gantry."""
    rng = random.Random(1)
    hull, fd = TRAWLER, TRAWLER.free
    hull.plating(0x9A3A30, WHITE, 0x2F6F9A, WHITE, 0.55)
    hull.belt(-0.3, -0.12, 0.1, paint(0x2A2A30, 0.8, kind="leather"))
    hull.floor(decking(0x9A8A72, 0.24, 0.7))
    hull.bulwark(0.0, 0.5, plated(0x2F6F9A, 0.5, slime=0), paint(WHITE, 0.5, kind="varnish"))
    glazing = Glazing(paint(0xD0D4D4, 0.4))
    z = on_deck(hull, 1.2)
    wheelhouse(0.0, 3.1, 1.62, z, 2.3, white_paint(0.6), paint(0xC8483A, 0.5, kind="varnish"), glazing, 0.5)
    glazing.done(0.01)
    box((-0.03, 0.6, z + 0.98), (0.06, 0.8, 1.9), paint(0x2F6F9A, 0.5, kind="varnish"), 0.02)
    mast(1.4, z + 2.42, 2.6, 0xF0E4C8, 0.7, True, 0.055)
    steel = paint(0xE2A23A, 0.5, 0.5)
    mx = -0.75
    limbs([((mx, 0, fd), (mx, 0, fd + 8.0), 0.13, 0.09)], steel, 12)
    for s in (-1, 1):
        limbs([((mx, s * 0.25, fd + 0.8), (mx - 0.9, s * 5.2, fd + 7.4), 0.085, 0.05)], steel, 10)
        wire([((mx, 0, fd + 7.9), (mx - 0.9, s * 5.2, fd + 7.4)), ((mx - 0.9, s * 5.2, fd + 7.4), (-5.6, s * 1.9, fd + 0.6))], 0.018)
        place([slab([(-0.42, 0), (0.42, 0), (0.42, 0.62), (-0.2, 0.62), (-0.42, 0.4)], 0.09, plated(0x6E7276, 1.0, slime=0), 0.02)], (-5.3, s * 2.3, fd + 0.35))
    # The gantry over the stern with its blocks.
    limbs([((-5.6, s * 2.0, fd), (-5.6, s * 1.6, fd + 3.3), 0.11, 0.1) for s in (-1, 1)] + [((-5.6, -1.7, fd + 3.25), (-5.6, 1.7, fd + 3.25), 0.1, 0.1), ((mx, 0, fd + 4.6), (-5.6, 0, fd + 3.3), 0.06, 0.05)], steel, 12)
    for s in (-1, 1):
        drum((-5.6, s * 0.9, fd + 2.95), 0.17, 0.1, paint(0x3A3C40, 0.5, 0.7), sides=18, turn=(0, 90, 0))
        wire([((-5.6, s * 0.9, fd + 2.8), (-5.4, s * 2.25, fd + 0.9)), ((-5.6, s * 0.9, fd + 2.95), (-1.8, s * 0.4, fd + 0.7))], 0.022)
    drum((-1.75, 0, fd + 0.55), 0.42, 1.5, paint(0x55585C, 0.6, 0.7), sides=26, turn=(90, 0, 0))
    for y in (-0.75, 0, 0.75):
        drum((-1.75, y, fd + 0.55), 0.55, 0.07, paint(0x2F6F9A, 0.5, 0.4), sides=30, turn=(90, 0, 0))
    net_heap(-4.1, 0.1, fd, 2.3, 2.6, 0.95, 0x3E7A5A, 0xF08A3A, 3)
    for x, y, t in ((-2.7, -1.5, 5), (-2.7, 1.5, -8)):
        fish_box((x, y, fd + 0.02), t, 0xE8B23A, rng)
    lifebuoy((1.5, -1.68, z + 0.75), (90, 0, 0), 0.26)
    anchor(hull, 0.93, fd * 0.95, 0.34)
    tyres(hull, (-4.6, -2.8))
    coil(4.6, 0.3, on_deck(hull, 4.6) + 0.03, 0.3)


LOBSTER = Hull(1.7, 0.62, 0.9, 0.5, 1.9, 9, 5, 2.0, rake=0.06, flare=0.7)


def lobster_boat():
    """A red lobster boat, sheer and low aft, her pots stacked on the stern and painted buoys on the roof."""
    rng = random.Random(2)
    hull, fd = LOBSTER, LOBSTER.free
    hull.plating(0x2A2C34, WHITE, 0xC23A30, WHITE, 0.15)
    hull.belt(-0.12, 0.04, 0.08, paint(0x2A2A30, 0.8, kind="leather"))
    hull.floor(steel(0xB8B4A8))
    hull.bulwark(0.0, 0.42, plated(0xC23A30, 0.15, slime=0), paint(WHITE, 0.45, kind="varnish"))
    white, glazing = white_paint(0.25), Glazing(paint(0xE8E4DA, 0.4, kind="varnish"))
    z = on_deck(hull, 2.6)
    # The trunk forward, and a house open at the back under a long roof.
    cabin(2.4, 5.0, 1.05, z - 0.1, z + 0.95, white, 0.9)
    roof(2.4, 5.0, 1.05, z + 0.95, white, 0.07, 0.04, 0.9)
    for s in (-1, 1):
        for x in (2.9, 3.6):
            place([drum((0, 0, 0), 0.17, 0.03, pane(), sides=22, turn=(90, 0, 0)), torus((0, 0, 0), 0.18, 0.03, paint(STEEL, 0.3, 0.9), (90, 0, 0), 22)], (x, s * 1.06, z + 0.55))
    loft([[(0.6, -y, h), (2.5 - 0.3 * k, -y, h), (2.5 - 0.3 * k, y, h), (0.6, y, h)] for k, (h, y) in enumerate(((fd - 0.05, 1.55), (z + 2.15, 1.45)))], white, 0.05)
    for y in (-0.9, 0, 0.9):
        glazing.one((2.32, y, z + 1.45), 0.72, 0.75, (1, 0))
    glazing.sides(0.75, 2.1, 1.51, z + 1.45, 0.72, 0.68, 0.82)
    glazing.done(0.01)
    box((0.58, 0, fd + 1.15), (0.04, 2.6, 2.1), paint(0x241E1C, 0.8), 0)
    roof(-1.3, 2.4, 1.6, z + 2.15, white, 0.12, 0.16)
    rods([((-1.2, s * 1.5, fd + 0.4), (-1.2, s * 1.5, z + 2.15)) for s in (-1, 1)], 0.05, paint(STEEL, 0.3, 0.9), 10)
    mast(1.4, z + 2.28, 2.3, 0xE8E4DA, 0.5, True, 0.05)
    tints = ((0xF0C05A, 0xD8483A), (0x3E8CA8, 0xF6EFE0), (0xF08A3A, 0x2E3A5A), (0x5FAF6E, 0xF6EFE0))
    for k in range(8):
        a, b = tints[k % 4]
        x, y = -0.9 + (k % 4) * 0.62, -0.85 + (k // 4) * 1.5
        place([turned([(0.03, 0), (0.15, 0.1), (0.17, 0.42), (0.08, 0.6), (0.03, 0.66)], paint(a, 0.45, kind="varnish"), 20), turned([(0.172, 0.22), (0.175, 0.36)], paint(b, 0.45, kind="varnish"), 20), limbs([((0, 0, -0.35), (0, 0, 0.85), 0.03, 0.03)], paint(0xC8A070, 0.6), 8)], (x, y, z + 2.45), (90 + rng.uniform(-8, 8), 0, rng.uniform(-14, 14)))
    pots(hull, -5.9, -2.6, fd, rng)
    # The hauler, a bait tub and the drip of rope.
    drum((-0.3, -1.95, fd + 1.3), 0.24, 0.12, paint(0x8A8E92, 0.4, 0.8), sides=24, turn=(90, 0, 0))
    limbs([((-0.3, -1.75, fd), (-0.3, -1.85, fd + 1.35), 0.07, 0.06)], paint(0x8A8E92, 0.4, 0.8), 10)
    drum((-1.6, 0.9, fd + 0.36), 0.36, 0.7, paint(0x3E6EA8, 0.55, kind="varnish"), 0.4, 28)
    coil(-1.7, -0.6, fd + 0.03, 0.34)
    tyres(hull, (-4.4, -1.9))


def steel(color):
    return paint(color, 0.7, kind="stone")


def pots(hull, x0, x1, z, rng):
    """Wire lobster pots stacked three high, with their coloured mesh and warps."""
    wires, tones = [[], [], []], (0xD8B23A, 0x3E8A6A, 0xC8C4B8)
    for i, x in enumerate(np.arange(x0 + 0.5, x1, 0.98)):
        for j, y in enumerate((-1.25, 0.0, 1.25)):
            for k in range(rng.choice((2, 3, 3)) if x < x1 - 0.9 else 1):
                cx, cy, cz, tone = x + rng.uniform(-0.04, 0.04), y + rng.uniform(-0.05, 0.05), z + 0.02 + k * 0.53, wires[(i + j + k) % 3]
                lx, ly, lz = 0.45, 0.58, 0.5
                for u in np.linspace(-1, 1, 6):
                    tone += [((cx + u * lx, cy + s * ly, cz), (cx + u * lx, cy + s * ly, cz + lz)) for s in (-1, 1)]
                    tone += [((cx + u * lx, cy - ly, cz + lz), (cx + u * lx, cy + ly, cz + lz))]
                for u in np.linspace(-1, 1, 7):
                    tone += [((cx + s * lx, cy + u * ly, cz), (cx + s * lx, cy + u * ly, cz + lz)) for s in (-1, 1)]
                    tone += [((cx - lx, cy + u * ly, cz + lz), (cx + lx, cy + u * ly, cz + lz))]
                for h in np.linspace(0, lz, 4):
                    tone += [((cx - lx, cy + s * ly, cz + h), (cx + lx, cy + s * ly, cz + h)) for s in (-1, 1)] + [((cx + s * lx, cy - ly, cz + h), (cx + s * lx, cy + ly, cz + h)) for s in (-1, 1)]
                box((cx, cy, cz + 0.2), (0.7, 0.8, 0.36), paint(0x2A2622, 0.9), 0.02)
    for lines, tone in zip(wires, tones):
        if lines:
            rods(lines, 0.017, paint(tone, 0.5), 4)


LINER_BOAT = Hull(1.7, 0.62, 0.86, 0.58, 2.2, 9, 5, 2.0, rake=0.03, flare=0.5)


def longliner():
    """A green wooden long-liner with her wheelhouse aft, tubs of coiled line forward and a tan steadying sail."""
    rng = random.Random(3)
    hull, fd = LINER_BOAT, LINER_BOAT.free
    hull.strip(hull.rows(-0.01, hull.band, 5), plated(0x8A3428, 0, slime=0.9))
    hull.strip(hull.rows(hull.band, hull.band + 0.2, 2), plated(WHITE, 0.0, slime=0.2))
    hull.strip(hull.rows(hull.band + 0.2, lambda t: hull.deck(t), 9), clinker(0x2C6E54, 0.3, 0.3))
    cap = paint(0xD8A85C, 0.4, kind="varnish")
    hull.belt(-0.05, 0.1, 0.09, cap)
    hull.floor(decking(0xA88C64, 0.2, 0.7))
    hull.bulwark(0.0, 0.46, plated(0x2C6E54, 0, slime=0), cap)
    glazing = Glazing(paint(0xD8A85C, 0.4, kind="varnish"))
    wheelhouse(-4.9, -2.5, 1.35, fd, 2.55, paint(0xF2E8D0, 0.6, kind="post"), paint(0xE2A23A, 0.55, kind="varnish"), glazing, 0.35)
    glazing.done(0.01)
    box((-4.92, -0.4, fd + 1.0), (0.05, 0.75, 1.9), paint(0x2C6E54, 0.5, kind="post"), 0.02)
    drum((-4.2, 0.75, fd + 3.1), 0.12, 0.9, paint(SOOT, 0.6, 0.5), sides=18)
    lifebuoy((-3.6, -1.41, fd + 0.85), (90, 0, 0), 0.27)
    # Mast and boom amidships, with the hatch under them.
    mx = 0.9
    spar((mx, 0, fd), (mx, 0, fd + 8.2), 0.14)
    spar((mx, 0, fd + 2.2), (-2.6, 0.2, fd + 4.6), 0.08)
    wire([((mx, 0, fd + 8.0), (6.3, 0, on_deck(hull, 6.3) + 0.4)), ((mx, 0, fd + 8.0), (-2.6, 0.2, fd + 4.6)), ((-2.6, 0.2, fd + 4.6), (-1.3, 0, fd + 0.8))] + [((mx, 0, fd + 7.6), (mx - 0.2, s * 2.3, fd + 0.45)) for s in (-1, 1)], 0.02)
    sail((mx - 0.1, 0, fd + 2.7), (mx - 0.05, 0, fd + 7.6), (mx - 0.35, 0.05, fd + 7.4), (-2.3, 0.45, fd + 4.7), 0.25, canvas(0xB87A4A))
    box((-0.9, 0, fd + 0.3), (1.7, 1.7, 0.55), paint(0xA88C64, 0.7, kind="wood"), 0.03)
    box((-0.9, 0, fd + 0.61), (1.84, 1.84, 0.08), paint(0x2C6E54, 0.6, kind="wood"), 0.02)
    for x, y in ((2.2, -0.95), (2.2, 0.85), (3.15, -0.55), (3.2, 0.6), (-1.1, -1.75), (0.2, -1.75), (-0.5, 1.8)):
        deck_ = on_deck(hull, x)
        drum((x, y, deck_ + 0.2), 0.34, 0.4, paint(rng.choice((0x3E6EA8, 0xC8A070, 0xC8483A)), 0.6, kind="varnish"), 0.4, 26)
        for k in range(5):
            torus((x + rng.uniform(-0.02, 0.02), y, deck_ + 0.37 + k * 0.032), 0.3 - 0.045 * k, 0.03, paint(0xE8DCC0, 0.9, kind="cloth"), sides=22)
    for k in range(4):
        y = -0.6 + k * 0.4
        limbs([((4.0, y, on_deck(hull, 4) + 0.1), (4.4, y, on_deck(hull, 4) + 1.7), 0.03, 0.02)], paint(0xC8A070, 0.6), 7)
        pennant((4.42, y, on_deck(hull, 4) + 1.72), 0.5, 0.35, (0xE8503C, 0x2A2A30)[k % 2], k)
        float_ball((4.0, y, on_deck(hull, 4) + 0.3), 0.18, 0xF08A3A)
    anchor(hull, 0.94, fd * 0.98, 0.32)
    tyres(hull, (-4.6, -2.4))


SEINER = Hull(1.7, 0.62, 0.92, 0.6, 2.1, 9, 5, 2.0, rake=0.05, flare=0.7)


def seiner():
    """A black and ochre seiner: a power block on her boom, the net drum aft and a skiff riding on the net."""
    rng = random.Random(4)
    hull, fd = SEINER, SEINER.free
    hull.plating(0x8A3428, 0xE2A23A, 0x2A2C32, 0xE2A23A, 0.8)
    hull.belt(-0.35, -0.16, 0.1, paint(0x1E1E22, 0.8, kind="leather"))
    hull.floor(steel(0x6E7A70))
    hull.bulwark(0.0, 0.55, plated(0x2A2C32, 0.7, slime=0), paint(0xE2A23A, 0.5, kind="varnish"))
    glazing = Glazing(paint(0x3A3C40, 0.4))
    z = on_deck(hull, 2)
    wall = white_paint(0.8)
    cabin(0.2, 4.1, 1.75, fd - 0.1, z + 1.55, wall, 0.8)
    roof(0.2, 4.1, 1.75, z + 1.55, steel(0x8A9088), 0.1, 0.12, 0.8)
    for s in (-1, 1):
        for x in (0.9, 1.8, 2.7):
            place([drum((0, 0, 0), 0.2, 0.03, pane(), sides=22, turn=(90, 0, 0)), torus((0, 0, 0), 0.21, 0.035, paint(0x8A8E92, 0.4, 0.8), (90, 0, 0), 22)], (x, s * 1.76, z + 0.9))
    wheelhouse(1.1, 3.4, 1.35, z + 1.6, 1.75, wall, paint(0xE2A23A, 0.5, kind="varnish"), glazing, 0.45)
    glazing.done(0.01)
    railing([(0.3, 1.7, z + 1.64), (0.3, -1.7, z + 1.64), (1.0, -1.7, z + 1.64)], 0.7, paint(0xE8E4DA, 0.45), 0.7, 2)
    peak = mast(2.0, z + 3.5, 2.2, 0xE8E4DA, 0.75, True, 0.06)
    boom = paint(0xE2A23A, 0.5, 0.5)
    limbs([((-0.25, 0, fd), (-0.25, 0, fd + 6.4), 0.16, 0.12), ((-0.25, 0, fd + 2.3), (-4.6, 0.3, fd + 5.6), 0.12, 0.09)], boom, 12)
    wire([((-0.25, 0, fd + 6.3), (-4.6, 0.3, fd + 5.6)), ((-0.25, 0, fd + 6.3), tuple(peak)), ((-0.25, 0, fd + 6.3), (-6.4, -2.0, fd + 0.6)), ((-0.25, 0, fd + 6.3), (-6.4, 2.0, fd + 0.6))], 0.02)
    place([drum((0, 0, 0), 0.42, 0.34, paint(0x2A2A2E, 0.6, kind="leather"), sides=30, turn=(90, 0, 0)), torus((0, 0.2, 0), 0.44, 0.08, boom, (90, 0, 0), 30), torus((0, -0.2, 0), 0.44, 0.08, boom, (90, 0, 0), 30), box((0, 0, 0.55), (0.14, 0.5, 0.3), boom, 0.03)], (-4.6, 0.3, fd + 4.75), (0, 0, 14))
    for k in range(3):
        skin([[(-4.6 + 0.34 * math.cos(a) * (1 - v) - 0.2 * v + 0.05 * math.sin(v * 9 + k), 0.3 + 0.2 * (k - 1) + 0.25 * v * math.sin(a), fd + 4.75 - 0.36 - v * 3.4) for a in np.linspace(0, math.pi, 6)] for v in np.linspace(0, 1, 9)], paint(0x4A5A52, 0.95, kind="cloth"), closed=False)
    net_heap(-4.5, 0.1, fd, 2.9, 3.5, 1.1, 0x4E5E5A, 0xF0C05A, 6)
    drum((-1.9, 0, fd + 0.95), 0.55, 2.5, paint(0x5E6A62, 0.95, kind="cloth"), sides=34, turn=(90, 0, 0))
    for s in (-1, 1):
        drum((-1.9, s * 1.32, fd + 0.95), 0.85, 0.08, boom, sides=36, turn=(90, 0, 0))
        box((-1.9, s * 1.5, fd + 0.45), (0.3, 0.2, 0.95), steel(0x5A5E60), 0.03)
    fish_box((0.0, -1.75, fd + 0.02), 90, 0x3E6EA8, rng)
    lifebuoy((0.7, 1.82, z + 1.0), (90, 0, 0), 0.26)
    anchor(hull, 0.93, fd * 0.95, 0.36)
    tyres(hull, (-5.0, -3.1, -1.2))


CRABBER = Hull(1.7, 0.62, 0.92, 0.58, 2.3, 9, 5, 2.0, rake=0.07, flare=0.8)


def crabber():
    """A navy crab boat: a high whaleback bow, a deck crane, and big square pots lashed down under it."""
    rng = random.Random(5)
    hull, fd = CRABBER, CRABBER.free
    hull.plating(0x8A3428, WHITE, 0x2E4570, 0xC8CCD0, 0.6)
    hull.belt(-0.28, -0.1, 0.1, paint(0xC8CCD0, 0.5, 0.4))
    hull.floor(decking(0x8E7A60, 0.26, 0.8))
    hull.bulwark(0.0, 0.6, plated(0x2E4570, 0.6, slime=0), paint(0xC8CCD0, 0.5, kind="varnish"))
    # The whaleback: plating carried up over the foredeck.
    side = [(x, w, z) for x, w, z in hull.side(lambda t: hull.deck(t) + 0.55) if x > 2.9]
    skin([[(x, w * k, z + 0.36 * (1 - k * k) * min(1, w)) for k in np.linspace(-1, 1, 13)] for x, w, z in side], plated(0xE4E2DA, 0.6, slime=0), closed=False)
    skin([[(2.9, side[0][1] * k, on_deck(hull, 2.9) - 0.05), (2.9, side[0][1] * k, side[0][2] + 0.36 * (1 - k * k))] for k in np.linspace(-1, 1, 13)], white_paint(0.7), closed=False)
    glazing = Glazing(paint(0x3A4048, 0.4))
    z = on_deck(hull, 1.4)
    cabin(0.3, 3.2, 1.55, fd - 0.1, z + 1.3, white_paint(0.7), 0.0, 0.07)
    wheelhouse(0.7, 2.9, 1.45, z + 1.3, 1.6, white_paint(0.7), paint(0x2E4570, 0.5, kind="varnish"), glazing, 0.3)
    glazing.done(0.01)
    peak = mast(1.5, z + 3.05, 2.6, 0xF0F0EA, 0.9, True, 0.06)
    for y, h in ((-1.1, 1.6), (1.1, 1.3)):
        wire([((1.1, y, z + 3.0), (1.0, y, z + 3.0 + h))], 0.02, 0xE8E8E8)
    # The crane on its pedestal, half unfolded over the pots.
    crane = paint(0xF0A030, 0.45, 0.4)
    limbs([((-0.55, 1.55, fd), (-0.55, 1.55, fd + 2.6), 0.24, 0.2), ((-0.55, 1.55, fd + 2.5), (-2.4, 0.9, fd + 4.7), 0.17, 0.13), ((-2.4, 0.9, fd + 4.7), (-4.3, 0.1, fd + 3.5), 0.12, 0.09)], crane, 14)
    limbs([((-0.75, 1.48, fd + 1.7), (-1.75, 1.13, fd + 3.75), 0.08, 0.05)], paint(0xD0D4D8, 0.2, 0.95), 10)
    wire([((-4.3, 0.1, fd + 3.5), (-4.3, 0.1, fd + 2.35))], 0.03)
    drum((-4.3, 0.1, fd + 2.3), 0.12, 0.18, paint(0xC8302A, 0.5), sides=14)
    frames, meshes, warps = [], [], []
    for i, x in enumerate((-5.55, -4.15, -2.75)):
        for j, y in enumerate((-1.12, 0.98)):
            for k in range(2 if i != 2 else 1):
                lx, ly, lz, cz = 0.64, 0.95, 0.72, fd + 0.05 + k * 0.76
                cx, cy = x + rng.uniform(-0.05, 0.05), y + rng.uniform(-0.05, 0.05)
                corners = [(cx + a * lx, cy + b * ly) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                for a, b in zip(corners, corners[1:] + corners[:1]):
                    frames += [((*a, cz), (*b, cz)), ((*a, cz + lz), (*b, cz + lz)), ((*a, cz), (*a, cz + lz))]
                    for t in np.linspace(0, 1, 9)[1:-1]:
                        p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                        meshes.append(((*p, cz), (*p, cz + lz)))
                    meshes += [((*a, cz + h), (*b, cz + h)) for h in np.linspace(0, lz, 7)[1:-1]]
                meshes += [((cx + u * lx, cy - ly, cz + lz), (cx + u * lx, cy + ly, cz + lz)) for u in np.linspace(-0.8, 0.8, 7)] + [((cx - lx, cy + u * ly, cz + lz), (cx + lx, cy + u * ly, cz + lz)) for u in np.linspace(-0.85, 0.85, 9)]
                box((cx, cy, cz + 0.3), (0.9, 1.4, 0.5), paint(0x2E2A26, 0.95), 0.03)
                warps.append((cx, cy, cz + lz))
    rods(frames, 0.045, plated(0x8A5A3A, 1.0, slime=0), 6)
    rods(meshes, 0.014, paint(0x5E8A7A, 0.8), 4)
    for k, (x, y, z_) in enumerate(warps):
        if k % 2:
            float_ball((x, y, z_ + 0.2), 0.2, (0xF0C05A, 0xE8503C)[k % 4 // 2])
            coil(x + 0.05, y - 0.45, z_, 0.24)
    wire([(tuple(peak), (6.4, 0, on_deck(hull, 6.4) + 0.9)), (tuple(peak), (-0.55, 1.55, fd + 2.6))], 0.018)
    anchor(hull, 0.93, fd * 1.0, 0.38)
    tyres(hull, (-4.6, -2.2))


SKIFF = Hull(1.7, 0.62, 0.6, 0.5, 2.0, 9, 5, 2.0, rake=0.02, flare=0.35)


def gillnetter():
    """A white double-ender with an orange cuddy forward, her open deck full of boxes and pale net."""
    rng = random.Random(6)
    hull, fd = SKIFF, SKIFF.free
    hull.strip(hull.rows(-0.01, hull.band, 5), plated(0x2E6E8A, 0, slime=0.9))
    hull.strip(hull.rows(hull.band, lambda t: hull.deck(t) - 0.25, 9), clinker(0xF0EADC, 0.36, 0.25))
    hull.strip(hull.rows(lambda t: hull.deck(t) - 0.25, lambda t: hull.deck(t), 2), paint(0xE8703A, 0.5, kind="varnish"))
    cap = paint(0xE8703A, 0.5, kind="varnish")
    hull.floor(decking(0xB49A74, 0.22, 0.7))
    hull.bulwark(0.0, 0.4, paint(0xF0EADC, 0.6, kind="wood"), cap)
    z = on_deck(hull, 3)
    glazing = Glazing(paint(0xF0EADC, 0.5, kind="varnish"), trim=0.06)
    # A snug cuddy with a rounded roof, and the skipper's shelter behind it.
    rows = [[(x, (1.45 - 0.16 * max(0, x - 3.2)) * math.cos(a), (z - 0.1) + (1.35 - 0.14 * max(0, x - 2.6)) * max(0, math.sin(a)) ** 0.5) for a in np.linspace(0, math.pi, 25)] for x in np.linspace(1.5, 4.6, 8)]
    skin(rows, cap, closed=False)
    skin([rows[-1], [(4.75, 0, z + 0.3)] * 25], cap, closed=False)
    for s in (-1, 1):
        box((2.6, s * 1.42, z + 0.6), (0.9, 0.05, 0.4), pane(), 0.05)
    cabin(0.1, 1.6, 1.2, fd - 0.1, fd + 2.45, paint(0xF0EADC, 0.6, kind="post"), 0.0, 0.06)
    glazing.sides(0.25, 1.45, 1.2, fd + 1.85, 0.7, 0.62, 0.8)
    glazing.end(1.6, 1.1, fd + 2.0, 0.5, 0.7, 1, 0.8)
    glazing.done(0.01)
    roof(0.1, 1.6, 1.2, fd + 2.45, cap, 0.11, 0.2)
    limbs([((0.6, 0, fd + 2.5), (0.6, 0, fd + 4.7), 0.05, 0.035)], paint(0xC8A070, 0.5), 10)
    drum((0.6, 0, fd + 4.72), 0.08, 0.18, paint(0xFFF0C8, 0.3, 0, 1.0), sides=14)
    pennant((0.6, 0, fd + 4.5), 0.8, 0.4, 0x2E6E8A, 1.0)
    # The net roller over the stern, pale net, and boxes of the day's catch.
    drum((-5.7, 0, fd + 0.85), 0.2, 1.7, paint(0xC8CCD0, 0.35, 0.85), sides=22, turn=(90, 0, 0))
    limbs([((-5.7, s * 0.95, fd), (-5.7, s * 0.95, fd + 0.95), 0.05, 0.05) for s in (-1, 1)], paint(0x8A8E92, 0.4, 0.8), 8)
    net_heap(-4.0, 0.1, fd, 2.2, 2.4, 0.8, 0xB8C8C0, 0xF6EFE0, 9)
    for x, y, t, c in ((-2.1, -1.05, 4, 0x3E8CA8), (-2.1, 0.0, -6, 0xE8B23A), (-2.05, 1.05, 3, 0x3E8CA8), (-1.1, -1.05, 90, 0xE8B23A), (-1.0, 0.95, 86, 0x3E8CA8)):
        fish_box((x, y, fd + 0.02), t, c, rng)
    fish_box((-2.1, 0.02, fd + 0.38), 5, 0x3E8CA8, rng)
    for s in (-1, 1):
        limbs([((-3.4, s * 1.95, fd + 0.5), (1.2, s * 2.05, fd + 0.55), 0.05, 0.05)], paint(0xC8A070, 0.6, kind="varnish"), 9)
    lifebuoy((0.05, 0.55, fd + 1.3), (0, 90, 0), 0.25)
    coil(5.2, 0, on_deck(hull, 5.2) + 0.04, 0.26)
    tyres(hull, (-4.2, -2.2))


JIGGER = Hull(1.7, 0.62, 0.84, 0.6, 2.3, 9, 5, 2.0, rake=0.055, flare=0.72)


def squid_boat():
    """A white and turquoise squid boat: big glass lamps strung from mast to mast over her jigging reels."""
    rng = random.Random(7)
    hull, fd = JIGGER, JIGGER.free
    hull.plating(0x8A3428, WHITE, 0xEDEBE2, 0x1F9AA0, 0.7)
    hull.belt(-0.62, -0.46, 0.05, paint(0x1F9AA0, 0.5, kind="varnish"))
    hull.floor(decking(0x8FA39A, 0.3, 0.8))
    hull.bulwark(0.0, 0.5, plated(0xEDEBE2, 0.7, slime=0), paint(0x1F9AA0, 0.5, kind="varnish"))
    white, steel_ = white_paint(0.8), paint(0xB8BEC0, 0.35, 0.85)
    glazing = Glazing(paint(0x2E4A50, 0.4))
    cabin(-4.7, -0.6, 1.45, fd - 0.1, fd + 1.75, white, 0.0, 0.07)
    roof(-4.7, -0.6, 1.45, fd + 1.75, steel(0x9AA8A4), 0.08, 0.1)
    for s in (-1, 1):
        for x in (-4.0, -3.1, -2.2):
            place([drum((0, 0, 0), 0.19, 0.03, pane(), sides=22, turn=(90, 0, 0)), torus((0, 0, 0), 0.2, 0.035, steel_, (90, 0, 0), 22)], (x, s * 1.46, fd + 1.05))
    wheelhouse(-2.9, -0.8, 1.2, fd + 1.83, 1.6, white, paint(0x1F9AA0, 0.5, kind="varnish"), glazing, 0.3)
    glazing.done(0.01)
    funnel_ = paint(0xE8703A, 0.5, kind="varnish")
    drum((-3.9, 0, fd + 2.5), 0.34, 1.3, funnel_, 0.3, 28)
    drum((-3.9, 0, fd + 3.2), 0.31, 0.16, paint(SOOT, 0.7), sides=28)
    lifebuoy((-1.5, -1.47, fd + 1.1), (90, 0, 0), 0.26)
    # Two masts, the wires between them, and a lamp every so often along both.
    fore, aft, high = 4.3, -5.3, fd + 5.3
    limbs([((fore, 0, on_deck(hull, fore)), (fore, 0, high + 1.1), 0.11, 0.06), ((aft, 0, fd), (aft, 0, high + 0.7), 0.1, 0.06)] + [((x, -1.35, high - 0.3), (x, 1.35, high - 0.3), 0.05, 0.05) for x in (fore, aft)], steel_, 12)
    lines, caps, lamps = [((fore, 0, high + 1.0), (6.5, 0, on_deck(hull, 6.5) + 0.5)), ((fore, 0, high + 1.0), (aft, 0, high + 0.6))], [], []
    for s in (-1, 1):
        lines += [((fore, s * 1.3, high - 0.3), (fore - 0.2, s * 2.0, on_deck(hull, 4) + 0.45)), ((aft, s * 1.3, high - 0.3), (aft - 0.3, s * 1.95, fd + 0.45))]
        path = [(fore + (aft - fore) * k, s * 1.3, high - 0.3 - 0.45 * math.sin(math.pi * k)) for k in np.linspace(0, 1, 23)]
        lines += list(zip(path, path[1:]))
        for x, y, z in path[2:-1:2]:
            caps.append(((x, y, z), (x, y, z - 0.2), 0.07, 0.1))
            lamps.append((x, y, z - 0.42))
    wire(lines, 0.02)
    limbs(caps, paint(0xE8E6DE, 0.5), 12)
    bulb = paint(0xFFF6DC, 0.12, 0, 0.35, kind="varnish")
    for at in lamps:
        ball(at, 0.19, bulb, 3, (1, 1, 1.35))
    # The jigging machines along each rail, with their line trays reaching out over the side.
    reel, frame, mesh = paint(0x2E3A44, 0.5, kind="varnish"), [], []
    for s in (-1, 1):
        for x in (-0.1, 1.15, 2.4, 3.55):
            z = on_deck(hull, x)
            y = s * (float(hull.half(hull.at(x))) - 0.45)
            box((x, y, z + 0.4), (0.34, 0.3, 0.8), paint(0xDCE0DC, 0.5, kind="varnish"), 0.04)
            for d in (-0.3, 0.3):
                place([drum((0, 0, 0), 0.34, 0.1, reel, sides=6, turn=(90, 0, 90)), drum((0, 0, 0), 0.07, 0.16, steel_, sides=12, turn=(90, 0, 90))], (x + d, y, z + 0.92), (rng.uniform(-25, 25), 0, 0))
            out = [(x - 0.42, y + s * 0.3, z + 0.72), (x + 0.42, y + s * 0.3, z + 0.72), (x + 0.42, y + s * 1.7, z + 0.98), (x - 0.42, y + s * 1.7, z + 0.98)]
            frame += list(zip(out, out[1:] + out[:1]))
            for k in np.linspace(0, 1, 11)[1:-1]:
                mesh.append((tuple(np.array(out[0]) * (1 - k) + np.array(out[3]) * k), tuple(np.array(out[1]) * (1 - k) + np.array(out[2]) * k)))
            for k in (0.33, 0.66):
                mesh.append((tuple(np.array(out[0]) * (1 - k) + np.array(out[1]) * k), tuple(np.array(out[3]) * (1 - k) + np.array(out[2]) * k)))
            frame.append((((out[2][0] + out[3][0]) / 2, out[2][1], out[2][2]), (x, y, z + 1.3)))
    rods(frame, 0.028, steel_, 6)
    rods(mesh, 0.012, paint(0x9AB0AC, 0.6), 4)
    # Boxes of squid under the lamps and the sea anchor bundled on the foredeck.
    for x, y, t, c in ((0.6, -0.35, 4, 0xE8E4DA), (0.6, 0.4, -3, 0x3E8CA8), (1.75, 0.0, 88, 0xE8E4DA), (2.7, -0.2, 6, 0x3E8CA8)):
        fish_box((x, y, on_deck(hull, x) + 0.03), t, c, rng)
    net_heap(5.15, 0, on_deck(hull, 5.15), 1.0, 1.1, 0.5, 0xE8703A, 0xF6EFE0, 4)
    sail((aft - 0.1, 0, fd + 1.2), (aft - 0.1, 0, high + 0.2), (aft - 0.3, 0.02, high + 0.1), (aft - 1.35, 0.16, fd + 1.35), 0.08, canvas(0xEDE6D4))
    anchor(hull, 0.94, fd * 0.98, 0.34)
    tyres(hull, (-4.9, -3.2))


DREDGER = Hull(1.7, 0.62, 0.94, 0.56, 1.9, 9, 5, 2.0, rake=0.035, flare=0.55)


def scalloper():
    """An orange scallop dredger: steel dredges hung from the gallows on both sides and a pen of shells between them."""
    rng = random.Random(8)
    hull, fd = DREDGER, DREDGER.free
    hull.plating(0x3A3C42, 0x22252B, 0xC8480E, 0x22252B, 0.95)
    hull.belt(-0.5, -0.3, 0.12, paint(0x1E1E22, 0.8, kind="leather"))
    hull.floor(plated(0x6A5A50, 1.0, slime=0))
    hull.bulwark(0.0, 0.6, plated(0xC8480E, 0.9, slime=0), paint(0x22252B, 0.55, kind="varnish"))
    cream, dark = plated(0xE6DCC0, 0.55, (2.2, 0.9), 0), paint(0x2A2D33, 0.5, 0.5)
    glazing = Glazing(paint(0x2A2D33, 0.4))
    z = on_deck(hull, 2.4)
    cabin(1.0, 4.3, 1.6, fd - 0.1, z + 1.35, cream, 0.5)
    roof(1.0, 4.3, 1.6, z + 1.35, steel(0x7A7468), 0.09, 0.08, 0.5)
    wheelhouse(1.7, 3.7, 1.35, z + 1.42, 1.65, cream, paint(0xC8480E, 0.5, kind="varnish"), glazing, 0.0)
    glazing.end(1.68, 1.1, z + 2.55, 0.5, 0.75, -1, 0.75)
    glazing.done(0.01)
    box((0.98, -0.75, fd + 0.95), (0.06, 0.75, 1.8), dark, 0.02)
    box((0.98, 0.7, fd + 1.35), (0.05, 0.5, 0.45), pane(), 0.03)
    mast(2.5, z + 3.2, 2.5, 0xE6DCC0, 0.8, True, 0.06)
    for s in (-1, 1):
        drum((1.35, s * 1.05, z + 2.2), 0.17, 1.7, paint(SOOT, 0.7, 0.4), sides=20)
        place([slab([(-0.5, 0), (0.5, 0), (0.5, 0.75), (-0.5, 0.75)], 0.05, paint(0xF2C94C, 0.5), 0.02)], (2.9, s * 1.42, z + 0.35))
    # Gallows on each side, and a boom from the post between them.
    steel_ = plated(0xE8B23A, 0.8, slime=0)
    gx = -1.7
    limbs([((gx, 0, fd), (gx, 0, fd + 6.0), 0.17, 0.12), ((gx, 0, fd + 5.7), (-5.9, 0, fd + 4.0), 0.09, 0.07)] + [((gx + d, s * 2.0, fd), (gx, s * 2.15, fd + 3.1), 0.1, 0.09) for s in (-1, 1) for d in (-0.75, 0.75)] + [((gx, -2.2, fd + 3.1), (gx, 2.2, fd + 3.1), 0.11, 0.11)], steel_, 12)
    wire([((gx, 0, fd + 5.9), (2.5, 0, z + 5.4)), ((gx, 0, fd + 5.9), (-5.9, 0, fd + 4.0)), ((-5.9, 0, fd + 4.0), (-5.0, 0, fd + 0.9))] + [((gx, 0, fd + 5.9), (-6.2, s * 2.1, fd + 0.6)) for s in (-1, 1)], 0.022)
    rust, links = plated(0x7A4A34, 1.0, slime=0), paint(0x6E6258, 0.55, 0.75)
    for s in (-1, 1):
        drum((gx, s * 2.15, fd + 2.9), 0.2, 0.12, dark, sides=20, turn=(0, 90, 0))
        # A dredge: a toothed bar, the frame above it, and a bag of iron rings hanging down the side.
        y, top = s * 2.62, fd + 2.35
        limbs([((gx, y, top), (gx + d, y + s * 0.12, fd + 0.95), 0.05, 0.05) for d in (-0.85, 0, 0.85)] + [((gx - 0.95, y + s * 0.12, fd + 0.95), (gx + 0.95, y + s * 0.12, fd + 0.95), 0.08, 0.08)], rust, 10)
        wire([((gx, s * 2.15, fd + 2.8), (gx, y, top))], 0.035)
        for k in range(9):
            limbs([((gx - 0.88 + k * 0.22, y + s * 0.14, fd + 0.95), (gx - 0.88 + k * 0.22, y + s * 0.26, fd + 0.72), 0.022, 0.01)], rust, 6)
        for i in range(6):
            for k in range(11):
                torus((gx - 0.85 + k * 0.17 + 0.085 * (i % 2), y + s * (0.1 + 0.02 * math.sin(k)), fd + 0.8 - i * 0.15), 0.085, 0.02, links, (90 + rng.uniform(-18, 18), 0, rng.uniform(-20, 20)), 12)
        limbs([((gx - 0.95, y + s * 0.1, fd - 0.1), (gx + 0.95, y + s * 0.1, fd - 0.1), 0.05, 0.05)], paint(0xA88C64, 0.7, kind="wood"), 10)
    # The winch abaft the house, warps out to both sides.
    for s in (-1, 1):
        drum((0.2, s * 0.62, fd + 0.55), 0.36, 0.7, paint(0x6E6A62, 0.6, 0.7), sides=26, turn=(90, 0, 0))
        for d in (-0.4, 0.4):
            drum((0.2, s * 0.62 + d, fd + 0.55), 0.52, 0.06, steel_, sides=30, turn=(90, 0, 0))
        wire([((0.2, s * 0.62, fd + 0.88), (gx, s * 2.1, fd + 2.95))], 0.028)
    # Shells in their pen, sacks of them landed aft, and the shovel.
    wood = paint(0x9A7E58, 0.75, kind="wood")
    pen = (-4.1, 0.0, 1.9, 2.5)
    bricks([((pen[0] + a * pen[2] / 2, pen[1], fd + 0.28), (0.09, pen[3], 0.55)) for a in (-1, 1)] + [((pen[0], pen[1] + b * pen[3] / 2, fd + 0.28), (pen[2], 0.09, 0.55)) for b in (-1, 1)], wood, 0.015)
    tones = [paint(c, 0.6, kind="rock") for c in (0xE8D2BC, 0xD89A7A, 0xC87A62, 0xF0E6DA, 0xB88A74)]
    for _ in range(330):
        x, y = rng.uniform(-0.84, 0.84), rng.uniform(-1.12, 1.12)
        high = 0.62 * (1 - (x / 1.05) ** 2) * (1 - (y / 1.45) ** 2)
        ball((pen[0] + x, pen[1] + y, fd + 0.1 + high * rng.uniform(0.85, 1)), rng.uniform(0.075, 0.12), rng.choice(tones), 2, (1, 0.9, 0.36))
    for x, y in ((-5.75, -1.1), (-5.8, -0.35), (-5.7, 0.45), (-5.8, 1.2), (-5.75, 0.05)):
        sack = paint(rng.choice((0xB8743A, 0xC8B48A, 0x8E9A6A)), 0.95, kind="cloth")
        high, size = 0.0 if y != 0.05 else 0.42, rng.uniform(0.92, 1.08)
        profile = [(0.02, 0.0), (0.34, 0.02), (0.41, 0.2), (0.37, 0.42), (0.22, 0.58), (0.08, 0.64), (0.07, 0.7), (0.17, 0.82), (0.14, 0.84)]
        place([turned([(r * size, h) for r, h in profile], sack, 26), torus((0, 0, 0.67), 0.085, 0.022, paint(0x3E6E86, 0.8), sides=16)], (x, y, fd + 0.03 + high), (rng.uniform(-14, 14), rng.uniform(-14, 14), rng.uniform(0, 90)))
    lifebuoy((0.95, 1.25, fd + 1.2), (90, 0, 90), 0.27)
    anchor(hull, 0.93, fd * 0.95, 0.38)
    coil(5.2, 0.2, on_deck(hull, 5.2) + 0.03, 0.3)
    tyres(hull, (-5.2, -3.7, 0.6))


# Every boat by the name of its sheet: how it is built, and its hull.
BOATS = {
    "sloop": (sloop, SLOOP),
    "cutter": (cutter, CUTTER),
    "junk": (junk, JUNK),
    "ketch": (ketch, KETCH),
    "dayboat": (dayboat, DAYBOAT),
    "trawler": (trawler, TRAWLER),
    "lobster-boat": (lobster_boat, LOBSTER),
    "longliner": (longliner, LINER_BOAT),
    "seiner": (seiner, SEINER),
    "crabber": (crabber, CRABBER),
    "gillnetter": (gillnetter, SKIFF),
    "squid-boat": (squid_boat, JIGGER),
    "scalloper": (scalloper, DREDGER),
}
