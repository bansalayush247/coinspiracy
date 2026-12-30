"""Driftwood washed up on Beach Town's shore: five finds, each a different piece of a tree.

A limb is one bent, twisted skin with cracks running along its grain, coloured corner by corner: bleached where the sun
reaches, brown and dark in the hollows. Its ends are snapped into splinters or worn round. Sand lies banked against each
piece and thins away to nothing, so it runs into the game's own sand. Units are tiles, with the foot at the origin.
"""
import math

import numpy as np
from mathutils import Vector, noise

import kit
from kit import linear, skin
from solids import Made

SILVER, BLEACHED, BROWN, HOLLOW, HEART, DAMP = 0xBBA88F, 0xE4D8C4, 0x86684A, 0x2E2118, 0x74523A, 0x5E4836
SAND = 0xF0CA6E
AROUND = 84
# Tiles between one ring of corners and the next, and how far below the sand it still shows as damp.
STEP, WET = 0.0085, 0.035


# ---------- Wood and sand ----------

def kept(name, make):
    """A material made once for each scene."""
    if name not in kit._paints:
        kit._paints[name] = make()
    return kit._paints[name]


def field(m, name):
    node = m.nodes.new("ShaderNodeAttribute")
    node.attribute_name = name
    return node


def weathered():
    """Old bare wood: the colours laid on its corners, broken up by fibres that run with the grain."""
    m = Made("driftwood")
    paint, grain = field(m, "paint"), field(m, "grain")
    shader = m.nodes["Principled BSDF"]

    def fibres(scale, detail):
        node = m.nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = 0.6
        m.links.new(grain.outputs["Vector"], node.inputs["Vector"])
        return node.outputs[0]

    ramp = m.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.36, 0.62
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.42, 0.36, 0.31, 1), (1.12, 1.1, 1.06, 1)
    m.links.new(fibres(1.0, 5), ramp.inputs[0])
    tone = m.nodes.new("ShaderNodeMix")
    tone.data_type, tone.blend_type = "RGBA", "MULTIPLY"
    tone.inputs[0].default_value = 0.85
    m.links.new(paint.outputs["Color"], tone.inputs[6])
    m.links.new(ramp.outputs[0], tone.inputs[7])
    m.links.new(tone.outputs[2], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.94
    bump = m.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.8, 0.008
    m.links.new(fibres(1.7, 4), bump.inputs["Height"])
    m.links.new(bump.outputs[0], shader.inputs["Normal"])
    return m.material


def blown_sand():
    """Dry sand that thins to nothing where its `paint` has no alpha."""
    m = Made("blown sand")
    paint, shader = field(m, "paint"), m.nodes["Principled BSDF"]
    m.links.new(paint.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 1.0
    shader.inputs["Specular IOR Level"].default_value = 0.1
    m.links.new(paint.outputs["Alpha"], shader.inputs["Alpha"])
    return m.material


def lay(part, **fields):
    """Writes a value for every corner of a part's mesh."""
    for name, values in fields.items():
        values = np.asarray(values, np.float32)
        if values.shape[-1] == 4:
            part.data.color_attributes.new(name, "FLOAT_COLOR", "POINT").data.foreach_set("color", values.ravel())
        else:
            part.data.attributes.new(name, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", values.ravel())
    return part


# ---------- One limb ----------

def smooth_line(points, step):
    """A bent line through points, evenly stepped."""
    line = np.array(points, float)
    for _ in range(4):
        cut = np.empty((2 * len(line) - 2, line.shape[1]))
        cut[0::2], cut[1::2] = line[:-1] * 0.75 + line[1:] * 0.25, line[:-1] * 0.25 + line[1:] * 0.75
        line = np.vstack([line[:1], cut, line[-1:]])
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line[:, :3], axis=0), axis=1))]
    at = np.linspace(0, far[-1], max(10, round(far[-1] / step)))
    return np.stack([np.interp(at, far, line[:, k]) for k in range(line.shape[1])], 1), at


def field_of(spots, seed, octaves=3):
    """Even noise from about -1 to 1 at many places."""
    return np.array([noise.fractal(Vector(p) + Vector((seed * 3.7, seed * 1.9, seed * 5.3)), 0.9, 2.1, octaves) for p in spots.reshape(-1, 3)]).reshape(spots.shape[:-1])


def mixed(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[..., None]


def limb(points, seed, start="snapped", end="snapped", twist=2.4, gnarl=0.2, cracks=5, deep=0.42, around=AROUND):
    """A limb of driftwood through (x, y, z, radius) points; each end is `snapped`, `worn` or `hollow`."""
    rng = np.random.default_rng(seed)
    line, along = smooth_line(points, STEP)
    middle, radius = line[:, :3], line[:, 3]
    middle = middle + np.stack([field_of(np.c_[along * 5, along * 0 + k, along * 0], seed + k, 2) for k in range(3)], 1) * radius[:, None] * gnarl * 1.6
    way = np.gradient(middle, axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    across = np.empty_like(way)
    across[0] = np.array(Vector(way[0]).orthogonal().normalized())
    for i in range(1, len(way)):
        side = across[i - 1] - way[i] * (across[i - 1] @ way[i])
        across[i] = side / np.linalg.norm(side)
    up = np.cross(way, across)

    turn = np.linspace(0, math.tau, around, endpoint=False)
    s, a = np.meshgrid(along, turn, indexing="ij")
    wound = a + twist * s
    knots = field_of(np.stack([np.cos(wound) * 0.9, np.sin(wound) * 0.9, s * 5], -1), seed + 11, 3)
    fibre = field_of(np.stack([np.cos(wound) * 5.5, np.sin(wound) * 5.5, s * 6], -1), seed + 23, 3)
    lobes = sum(k_size * np.cos(k * wound + rng.uniform(0, math.tau) + 1.4 * np.sin(s * rng.uniform(4, 9) + k)) for k, k_size in ((1, 0.35), (2, 0.55), (3, 0.42), (5, 0.2)))
    split = np.zeros_like(s)
    for _ in range(cracks):
        centre = rng.uniform(0, math.tau) + 0.35 * np.sin(s * rng.uniform(6, 14) + rng.uniform(0, 6))
        long, mid = along[-1] * rng.uniform(0.18, 0.5), rng.uniform(0, along[-1])
        off = np.abs((wound - centre + math.pi) % math.tau - math.pi)
        split = np.maximum(split, np.exp(-(off / rng.uniform(0.09, 0.17)) ** 2) * np.clip(1.25 - np.abs(s - mid) / long, 0, 1))
    grow = 1 + gnarl * lobes + 0.26 * knots + 0.13 * fibre - deep * split
    spots = middle[:, None] + (across[:, None] * np.cos(a)[..., None] + up[:, None] * np.sin(a)[..., None]) * (radius[:, None] * grow)[..., None]

    silver, bleached, brown, hollow, heart, damp = (np.array(linear(c)[:3]) for c in (SILVER, BLEACHED, BROWN, HOLLOW, HEART, DAMP))
    out = spots - middle[:, None]
    lit = out[..., 2] / np.maximum(np.linalg.norm(out, axis=-1), 1e-6)
    color = mixed(np.broadcast_to(brown, spots.shape), silver, 0.6 + 0.9 * knots + 0.8 * fibre + 0.35 * lit)
    color = mixed(color, bleached, (fibre * 1.6 + lit - 0.35) * 0.75)
    color = mixed(color, hollow, np.maximum(split * 1.15, np.clip(-fibre * 1.5 - 0.35, 0, 1) * 0.7))

    rings, tones, grains = [spots], [color], [np.stack([np.cos(wound) * 7, np.sin(wound) * 7, s * 9], -1)]
    for at, kind, outward in ((0, start, -1), (len(way) - 1, end, 1)):
        more = finish(kind, middle[at], way[at] * outward, spots[at], radius[at], rng, color[at], (heart, hollow))
        grain = np.broadcast_to(grains[1 if at == 0 and len(grains) > 1 else 0][0 if at == 0 else -1], more[0].shape)
        if at == 0:
            rings, tones, grains = [more[0][::-1], *rings], [more[1][::-1], *tones], [grain, *grains]
        else:
            rings, tones, grains = [*rings, more[0]], [*tones, more[1]], [*grains, np.broadcast_to(grains[-1][-1], more[0].shape)]
    spots, color, grain = np.concatenate(rings), np.concatenate(tones), np.concatenate(grains)
    color = mixed(color, damp, 0.75 * (1 - np.clip(spots[..., 2] / WET, 0, 1)))
    part = skin(spots, kept("driftwood", weathered), caps=True)
    return lay(part, paint=np.concatenate([color, np.ones((*color.shape[:2], 1))], -1).reshape(-1, 4), grain=grain.reshape(-1, 3))


def finish(kind, middle, out, rim, radius, rng, color, inner):
    """What closes the end of a limb: rings of corners outward from its last one, and their colours."""
    n, (heart, hollow) = len(rim), inner
    around = np.arange(n) / n
    from_middle = rim - middle
    if kind == "worn":
        shares = np.sin(np.linspace(0.15, 1, 7) * math.pi / 2)
        lump = 1 + 0.25 * np.interp(around, np.linspace(0, 1, 8), np.append(v := rng.uniform(-1, 1, 7), v[0]))
        rings = [middle + from_middle * math.sqrt(max(0.0, 1 - 0.985 * f * f)) + np.outer(lump, out) * radius * 0.75 * f for f in shares]
        return np.array(rings), np.array([mixed(color, heart, np.full(n, 0.25 * f)) for f in shares])
    teeth = np.sort(rng.uniform(0, 1, 11))
    high = rng.uniform(0.0, 1.0, 11) ** 1.6 * (1.9 if kind == "snapped" else 0.5)
    jag = np.interp(around, teeth, high, period=1) + 0.3 * np.abs((around * 23) % 1 - 0.5)
    reach = np.outer(jag * radius, out)
    rings, tones = [], []
    for f in (0.35, 0.7, 1.0):
        rings.append(middle + from_middle * (1 - 0.2 * f * f) + reach * f)
        tones.append(mixed(color, heart, np.full(n, 0.35 * f)))
    # Back down inside the break, into the dark.
    thin = 0.2 if kind == "hollow" else 0.42
    for f, share, dark in ((0.93, 0.98, 0.1), (0.6, 0.9, 0.3), (0.15, 0.75, 0.62), (-0.4, 0.55, 0.9)) if kind == "snapped" else ((0.95, 1.0, 0.1), (0.5, 0.98, 0.45), (-0.6, 0.94, 0.85), (-2.2, 0.8, 1.0)):
        rings.append(middle + from_middle * (1 - thin) * share + reach * max(f, 0) + out * radius * min(f, 0))
        tones.append(mixed(np.broadcast_to(heart, (n, 3)), hollow, dark + 0.35 * ((around * 31) % 1 > 0.6)))
    return np.array(rings), np.array(tones)


def bank(heaps, seed, step=0.011):
    """Sand blown up against something, from (x, y, height, reach) heaps, thinning to nothing round its edge."""
    heaps = np.array(heaps)
    (x0, y0), (x1, y1) = (heaps[:, :2] - heaps[:, 3:] * 2.2).min(0), (heaps[:, :2] + heaps[:, 3:] * 2.2).max(0)
    x, y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step), indexing="ij")
    rough = field_of(np.stack([x * 7, y * 7, x * 0], -1), seed, 4)
    z = np.max([high * np.exp(-((x - hx) ** 2 + (y - hy) ** 2) / reach ** 2 * (1 + 0.5 * rough)) for hx, hy, high, reach in heaps], 0)
    grit = np.random.default_rng(seed).uniform(0.9, 1.08, x.shape)
    cover = np.clip((z * (1 + 0.5 * rough) - 0.006) / 0.03, 0, 1)
    color = np.array(linear(SAND)[:3]) * grit[..., None]
    part = skin(np.stack([x, y, z * (1 + 0.12 * rough) + 0.001], -1), kept("blown sand", blown_sand), closed=False)
    part.visible_shadow = False
    return lay(part, paint=np.concatenate([color, (cover * cover * (3 - 2 * cover))[..., None]], -1).reshape(-1, 4))


# ---------- The finds ----------

def bent_trunk():
    """A long bent trunk with four broken boughs, its thick end sunk in the sand and its thin one raised."""
    limb([(-0.56, -0.3, -0.045, 0.088), (-0.36, -0.2, 0.02, 0.092), (-0.12, 0.02, 0.055, 0.08), (0.1, 0.06, 0.05, 0.074), (0.3, 0.12, 0.08, 0.055), (0.46, 0.3, 0.15, 0.038), (0.58, 0.36, 0.2, 0.026)], 3)
    limb([(-0.12, 0.0, 0.07, 0.05), (-0.17, -0.02, 0.17, 0.036), (-0.13, -0.07, 0.27, 0.028), (-0.2, -0.1, 0.36, 0.017)], 5, "worn", around=44, cracks=3)
    limb([(0.1, 0.05, 0.07, 0.046), (0.16, 0.0, 0.14, 0.034), (0.17, -0.02, 0.18, 0.03)], 7, "worn", around=44, cracks=2)
    limb([(0.02, 0.05, 0.05, 0.045), (0.1, -0.1, 0.05, 0.034), (0.12, -0.22, 0.02, 0.024), (0.18, -0.31, -0.01, 0.015)], 8, "worn", around=44, cracks=2)
    limb([(0.34, 0.16, 0.1, 0.034), (0.44, 0.13, 0.13, 0.022), (0.53, 0.15, 0.12, 0.012)], 9, "worn", around=36, cracks=1)
    bank([(-0.5, -0.33, 0.075, 0.12), (-0.36, -0.29, 0.05, 0.1), (-0.12, -0.08, 0.03, 0.09), (0.06, -0.02, 0.032, 0.09), (0.17, -0.3, 0.025, 0.05)], 2)


def root_stump():
    """The foot of a tree on its side: a short snapped trunk, and its plate of roots reaching every way."""
    foot, back = Vector((-0.13, -0.16, 0.15)), Vector((0.34, 0.8, -0.16)).normalized()
    limb([(*(foot + back * 0.04), 0.1), (*(foot + back * 0.1), 0.112), (*(foot + back * 0.22), 0.094), (*(foot + back * 0.42), 0.085), (*(foot + back * 0.6), 0.08)], 14, "worn", gnarl=0.15, cracks=8)
    side = back.cross(Vector((0, 0, 1))).normalized()
    over = side.cross(back).normalized()
    pick = np.random.default_rng(6)
    for k, (turn, long, forks) in enumerate(((-0.15, 0.36, 0), (0.42, 0.3, 1), (0.95, 0.4, 1), (1.42, 0.27, 0), (1.8, 0.42, 1), (2.35, 0.31, 0), (2.85, 0.4, 1), (3.4, 0.3, 0), (4.2, 0.2, 0), (5.2, 0.22, 0))):
        out = side * math.cos(turn) + over * math.sin(turn)
        bow = out.cross(back) * pick.choice((-1, 1)) * pick.uniform(0.05, 0.1)
        lean = pick.uniform(0.02, 0.16)
        lines = [foot - back * 0.01 - out * 0.05, foot - back * 0.05 + out * long * 0.3 + bow * 0.4, foot - back * (0.03 + lean * 0.6) + out * long * 0.68 + bow, foot - back * lean + out * long + bow * pick.uniform(-0.6, 0.8)]
        limb([(*p, r) for p, r in zip(lines, (0.07, 0.046, 0.026, 0.011))], 30 + k, "worn", "worn" if k % 3 else "snapped", around=40, cracks=3, twist=5)
        if forks:
            tip = lines[1] + out * long * 0.45 - bow * 1.3 - back * 0.07
            limb([(*lines[1], 0.027), (*((lines[1] + tip) / 2 - bow * 0.3), 0.019), (*tip, 0.008)], 50 + k, "worn", "worn", around=30, cracks=1, twist=5)
    for k, (x, y, long) in enumerate(((0.03, 0.05, 0.17), (-0.05, -0.01, 0.12), (0.02, -0.06, 0.14))):
        at = foot + side * x + over * y
        limb([(*at, 0.052), (*(at - back * long * 0.55 + side * x * 0.8), 0.036), (*(at - back * long + side * x * 2.2 - over * 0.03), 0.016)], 60 + k, "worn", "snapped", around=36, cracks=3, twist=5)
    bank([(-0.2, -0.3, 0.05, 0.12), (-0.02, -0.3, 0.045, 0.11), (0.12, -0.12, 0.035, 0.09), (0.16, 0.08, 0.026, 0.08)], 4)


def branch_tangle():
    """Crooked branches with their twigs still on, rolled into one low heap by the tide."""
    branches = (
        ([(-0.5, -0.24, 0.0, 0.044), (-0.26, -0.18, 0.045, 0.043), (-0.02, 0.02, 0.06, 0.037), (0.2, 0.08, 0.05, 0.03), (0.34, 0.26, 0.075, 0.02), (0.5, 0.3, 0.1, 0.01)], 41),
        ([(-0.02, 0.0, 0.07, 0.026), (0.12, -0.06, 0.12, 0.019), (0.22, -0.03, 0.2, 0.012), (0.3, -0.08, 0.24, 0.006)], 45),
        ([(0.24, 0.12, 0.06, 0.018), (0.36, 0.09, 0.11, 0.013), (0.44, 0.13, 0.17, 0.006)], 46),
        ([(-0.38, 0.12, 0.0, 0.036), (-0.22, -0.02, 0.09, 0.035), (-0.12, -0.2, 0.1, 0.03), (0.06, -0.3, 0.05, 0.022), (0.13, -0.42, 0.02, 0.012)], 42),
        ([(-0.14, -0.17, 0.11, 0.022), (-0.18, -0.27, 0.17, 0.016), (-0.13, -0.34, 0.24, 0.008)], 47),
        ([(-0.27, 0.02, 0.08, 0.02), (-0.38, 0.01, 0.16, 0.015), (-0.43, -0.05, 0.25, 0.007)], 48),
        ([(0.42, -0.14, 0.0, 0.034), (0.24, -0.09, 0.06, 0.031), (0.06, 0.06, 0.13, 0.026), (-0.08, 0.13, 0.13, 0.02), (-0.16, 0.28, 0.17, 0.01)], 43),
        ([(0.04, 0.08, 0.13, 0.019), (0.07, 0.2, 0.2, 0.014), (0.16, 0.27, 0.29, 0.006)], 49),
        ([(-0.3, -0.36, 0.01, 0.018), (-0.1, -0.31, 0.02, 0.016), (0.04, -0.17, 0.06, 0.013), (0.24, -0.2, 0.03, 0.007)], 44),
    )
    for points, seed in branches:
        limb(points, seed, "snapped" if points[0][3] > 0.03 else "worn", "worn" if seed % 2 else "snapped", twist=4, gnarl=0.24, cracks=3, around=40)
    bank([(-0.46, -0.28, 0.045, 0.09), (-0.26, -0.24, 0.035, 0.1), (0.0, -0.12, 0.035, 0.13), (0.38, -0.16, 0.035, 0.08), (0.1, -0.36, 0.024, 0.07), (-0.36, 0.06, 0.03, 0.08)], 5)


def forked_bough():
    """A heavy fork, its stem buried and both arms reared out of the sand."""
    limb([(-0.26, -0.32, -0.12, 0.1), (-0.2, -0.2, 0.0, 0.1), (-0.06, -0.06, 0.07, 0.096), (0.06, 0.0, 0.13, 0.082), (0.21, -0.02, 0.22, 0.062), (0.32, 0.04, 0.35, 0.047), (0.3, 0.1, 0.47, 0.034), (0.36, 0.14, 0.56, 0.022)], 61, "worn", cracks=7)
    limb([(-0.08, -0.08, 0.06, 0.075), (-0.06, 0.1, 0.12, 0.066), (-0.12, 0.27, 0.13, 0.05), (-0.08, 0.42, 0.2, 0.036), (-0.13, 0.52, 0.24, 0.026)], 62, "worn")
    limb([(0.2, -0.02, 0.2, 0.04), (0.29, -0.13, 0.25, 0.028), (0.31, -0.2, 0.33, 0.018)], 63, "worn", around=44, cracks=2)
    limb([(-0.12, 0.26, 0.14, 0.032), (-0.2, 0.29, 0.21, 0.023), (-0.24, 0.27, 0.26, 0.017)], 64, "worn", around=40, cracks=2)
    bank([(-0.22, -0.28, 0.09, 0.14), (-0.06, -0.18, 0.06, 0.12), (0.04, -0.09, 0.035, 0.08), (-0.18, -0.08, 0.05, 0.12)], 7)


def hollow_log():
    """A short fat log rotted hollow, its open end to the sun, with a loose stick beside it."""
    limb([(0.22, 0.42, 0.05, 0.12), (0.16, 0.24, 0.075, 0.132), (0.06, 0.04, 0.085, 0.138), (-0.02, -0.14, 0.09, 0.146), (-0.07, -0.25, 0.095, 0.156)], 71, "snapped", "hollow", twist=0.9, gnarl=0.075, cracks=8, deep=0.34, around=120)
    limb([(0.13, 0.2, 0.17, 0.05), (0.16, 0.17, 0.27, 0.04), (0.13, 0.13, 0.33, 0.036)], 72, "worn", around=48, cracks=3)
    limb([(0.1, 0.02, 0.13, 0.045), (0.24, -0.02, 0.17, 0.032), (0.3, -0.07, 0.24, 0.022), (0.37, -0.07, 0.27, 0.014)], 73, "worn", around=44, cracks=2)
    limb([(0.18, -0.4, -0.01, 0.022), (0.27, -0.24, 0.025, 0.024), (0.42, -0.16, 0.015, 0.017), (0.48, -0.04, 0.03, 0.009)], 74, around=36, cracks=2, twist=5)
    bank([(-0.2, -0.16, 0.06, 0.11), (-0.12, 0.02, 0.06, 0.12), (0.12, -0.18, 0.05, 0.1), (-0.06, -0.37, 0.028, 0.1), (0.3, -0.25, 0.022, 0.06)], 9)


DRIFTWOOD = {
    "driftwood-trunk": ("strand", (bent_trunk,)),
    "driftwood-root": ("strand", (root_stump,)),
    "driftwood-tangle": ("strand", (branch_tangle,)),
    "driftwood-fork": ("strand", (forked_bough,)),
    "driftwood-hollow": ("strand", (hollow_log,)),
}
