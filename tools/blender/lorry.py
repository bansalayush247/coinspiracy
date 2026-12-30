"""The bin lorry on the weighbridge of Gullmoor's gatehouse, modelled for city.py in place of its drawing."""
import math

import bpy
import numpy as np
from mathutils import Vector

import cars
import kit

GREEN, CREAM = 0x4D8A68, 0xEDE3CB
FRONT_AXLE, REAR_AXLES = 1.28, (-0.5, -1.0)
RADIUS = 9.2
HALF = 0.5
# The body that holds the refuse: from behind the cab to the tailgate, and its floor and roof.
HOLD = (0.76, -1.2)
FLOOR, ROOF = 0.5, 1.42
# How square its cross-section is: sides that belly out a little between round edges.
SQUARE = 8


def green():
    return kit.paint(GREEN, 0.36, kind="varnish")


def cream():
    return kit.paint(CREAM, 0.36, kind="varnish")


def dark():
    return kit.paint(0x26272B, 0.6)


def steel(color=0xA9AEB5):
    return kit.paint(color, 0.35, 0.9)


def section(u, grow=0.0):
    """The outline of the hold across the lorry."""
    out = []
    for a in np.linspace(0, math.tau, 128, endpoint=False):
        c, s = math.cos(a), math.sin(a)
        v = math.copysign(abs(c) ** (2 / SQUARE), c) * (HALF + grow)
        z = (FLOOR + ROOF) / 2 + math.copysign(abs(s) ** (2 / SQUARE), s) * ((ROOF - FLOOR) / 2 + grow)
        out.append((u, v, z))
    return out


def hold():
    """The ribbed body, with a hatch and a walkway on its roof and the tip's gull on its sides."""
    front, rear = HOLD
    ends = [(front, -0.05), (front - 0.012, -0.022), (front - 0.045, 0), (rear + 0.02, 0), (rear, -0.02)]
    parts = [kit.skin([section(u, g) for u, g in ends], green(), caps=True)]
    ribs = np.linspace(front - 0.09, rear + 0.08, 8)
    for u in ribs:
        parts.append(kit.skin([section(u + a, g) for a, g in ((0.034, -0.004), (0.022, 0.022), (-0.022, 0.022), (-0.034, -0.004))], green()))
    parts.append(kit.box((0.42, 0, ROOF + 0.026), (0.36, 0.5, 0.03), green(), 0.01))
    parts += [kit.drum((0.27, v, ROOF + 0.045), 0.016, 0.07, steel(), sides=12, turn=(90, 0, 0)) for v in (-0.17, 0.17)]
    parts.append(kit.box((-0.5, 0, ROOF + 0.03), (1.16, 0.26, 0.012), steel(0x7F858C), 0.003))
    parts += [kit.box((-0.98 + k * 0.08, 0, ROOF + 0.04), (0.012, 0.24, 0.008), steel(0x9AA0A7), 0.002) for k in range(13)]
    for side in (-1, 1):
        # A rubbing rail, lit by small amber markers.
        parts.append(kit.box(((front + rear) / 2, side * 0.518, 0.57), (front - rear - 0.06, 0.035, 0.07), cream(), 0.01))
        parts += [kit.box((u, side * 0.538, 0.57), (0.05, 0.008, 0.024), cars.amber(), 0.003) for u in (0.62, 0.06, -0.5, -1.08)]
        parts.append(kit.box((-0.22, side * 0.523, 0.99), (1.02, 0.02, 0.5), green(), 0.008))
        parts += gull(-0.22, side * 0.536, 1.0)
    return parts


def gull(u, v, z):
    """A gull gliding, cut from cream vinyl."""
    x = np.linspace(0, 0.36, 26)
    over = cars.smooth(x, (0, 0.05, 0.16, 0.25, 0.36), (0.005, 0.03, 0.135, 0.135, 0.04))
    under = cars.smooth(x, (0, 0.05, 0.16, 0.25, 0.36), (-0.075, -0.035, 0.07, 0.095, 0.04))
    half = [*zip(x, under), *zip(x[-2:0:-1], over[-2:0:-1]), (0, over[0])]
    parts = [kit.slab([(s * a, b) for a, b in (half if s > 0 else half[::-1])], 0.006, cream()) for s in (-1, 1)]
    parts.append(kit.ball((0.0, 0, -0.02), 0.045, cream(), 3, (0.7, 0.2, 1.3)))
    return kit.place(parts, (u, v, z), (0, 9, 0), 1.1)


def tailgate():
    """The hopper at the back: a heavy shaped casting on rams, with its lamps, stripes and the comb that lifts bins."""
    outline = [(-1.215, 1.41), (-1.36, 1.425), (-1.5, 1.37), (-1.64, 1.16), (-1.73, 0.9), (-1.76, 0.6), (-1.71, 0.44), (-1.54, 0.33), (-1.215, 0.36)]
    parts = [kit.slab(outline, 1.03, green(), 0.035)]
    parts.append(kit.box((-1.79, 0, 0.62), (0.06, 0.94, 0.07), dark(), 0.012))
    parts += [kit.box((-1.83, v, 0.67), (0.02, 0.05, 0.09), steel(), 0.006) for v in np.linspace(-0.42, 0.42, 10)]
    red, white = kit.paint(0xC2362B, 0.4), kit.paint(0xF1EEE4, 0.4)
    for side in (-1, 1):
        # A pressed frame round the side of the casting.
        inner = [(-1.27, 1.33), (-1.38, 1.34), (-1.46, 1.29), (-1.57, 1.1), (-1.64, 0.88), (-1.66, 0.62), (-1.62, 0.51), (-1.5, 0.43), (-1.27, 0.45)]
        parts.append(kit.tube([(u, side * 0.516, z) for u, z in inner], 0.013, green(), closed=True, smooth=False))
        for k in range(9):
            t = (k + 0.5) / 9
            u, z = -1.5 - 0.19 * t ** 0.8, 1.3 - 0.72 * t
            parts.append(kit.box((u, side * 0.52, z), (0.055, 0.008, 0.082), red if k % 2 else white, 0.002, (0, -14 + 10 * t, 0)))
        # The ram that lifts it: a painted barrel and a bright rod.
        a, b = Vector((-1.02, side * 0.56, 1.3)), Vector((-1.5, side * 0.56, 0.74))
        parts.append(kit.tube([tuple(a), tuple(a.lerp(b, 0.6))], 0.032, dark(), smooth=False))
        parts.append(kit.tube([tuple(a.lerp(b, 0.55)), tuple(b)], 0.016, cars.chrome(), smooth=False))
        parts += [kit.drum((p.x, side * 0.545, p.z), 0.045, 0.06, steel(0x6D7178), sides=20, turn=(90, 0, 0)) for p in (a, b)]
        parts.append(kit.box((-1.42, side * 0.522, 0.47), (0.2, 0.016, 0.06), dark(), 0.006))
        parts += [kit.box((u, side * 0.532, 0.47), (0.05, 0.01, 0.036), look, 0.004) for u, look in ((-1.48, cars.tail()), (-1.42, cars.tail()), (-1.36, cars.amber()))]
        parts.append(kit.tube([(-1.68, side * 0.53, 1.02), (-1.745, side * 0.56, 0.98), (-1.79, side * 0.56, 0.78), (-1.77, side * 0.53, 0.72)], 0.011, kit.paint(0xE8B72F, 0.45)))
    return parts


def underneath():
    """Rails, tanks, mudguards, and the bars that keep cyclists from the wheels."""
    parts = [kit.box((-0.05, v, 0.38), (3.1, 0.07, 0.13), dark(), 0.008) for v in (-0.2, 0.2)]
    parts += [kit.box((u, 0, 0.38), (0.07, 0.8, 0.09), dark(), 0.01) for u in (0.6, 0.1, -0.24, -0.75, -1.25)]
    parts += [kit.drum((u, 0, RADIUS / cars.Z), 0.035, 0.86, dark(), sides=16, turn=(90, 0, 0)) for u in (FRONT_AXLE, *REAR_AXLES)]
    for side in (-1, 1):
        parts.append(kit.drum((0.5, side * 0.34, 0.3), 0.115, 0.42, steel(), sides=36, bevel=0.012, turn=(0, 90, 0)))
        parts += [kit.torus((u, side * 0.34, 0.3), 0.117, 0.009, dark(), (0, 90, 0)) for u in (0.38, 0.62)]
        parts.append(kit.box((0.08, side * 0.36, 0.3), (0.28, 0.2, 0.2), dark(), 0.02))
        for z in (0.2, 0.36):
            parts.append(kit.box((0.32, side * 0.475, z), (0.96, 0.018, 0.045), steel(0xC3C7CC), 0.006))
        parts += [kit.box((u, side * 0.462, 0.32), (0.03, 0.016, 0.3), steel(0x8D9299), 0.004) for u in (0.74, 0.32, -0.1)]
        for axle in REAR_AXLES:
            arc = np.linspace(math.radians(12), math.radians(168), 30)
            r = RADIUS / cars.Z + 0.03
            parts.append(kit.skin([[(axle + math.cos(a) * r, side * v, RADIUS / cars.Z + math.sin(a) * r) for a in arc] for v in (0.3, 0.3, 0.5, 0.508)], kit.paint(0x1C1C1F, 0.75), closed=False))
        parts.append(kit.box((-1.3, side * 0.4, 0.2), (0.012, 0.2, 0.24), kit.paint(0x17171A, 0.85), 0.003))
        rim = {"kind": "steel", "metal": 0xC9CCD1}
        parts += cars.wheel(FRONT_AXLE, side * (HALF - 0.012), RADIUS, rim)
        for axle in REAR_AXLES:
            parts += cars.wheel(axle, side * (HALF - 0.012), RADIUS, rim) + cars.wheel(axle, side * (HALF - 0.112), RADIUS, rim)
    return parts


def cab():
    """A flat-nosed cab: a deep windscreen, a seat each side, lamps in the bumper and beacons on the roof."""
    body = cars.Body((1.76, 0.9), HALF, 7.6, [(1.75, 28.2), (1.4, 28.6), (0.9, 28.6)], [(1.75, 28.4), (1.4, 28.9), (0.9, 28.9)], (0.13, 0.05), (0.06, 0.0), 0.006, 0.01, 0.014)
    house = cars.Cabin((1.752, 0.905), (1.66, 0.915), 28.8, 46.6, (0.492, 0.462), (0.12, 0.05), 0.055, solid_from=1.12, posts=(), crown=0.02, sill=0.05, head=0.8, back=False)
    shell = cars.cut(body.build(cream()), [cars.cavity(1.0, 1.63, 0.43, 14.0, 60), *cars.arches((FRONT_AXLE,), RADIUS, HALF)])
    parts = [shell, house.build(cream())]
    parts += [cars.cladding(body, 0.0, 0.2, cars.trim(), (FRONT_AXLE,), RADIUS), cars.cladding(body, 0.5, 0.6, green(), (FRONT_AXLE,), RADIUS * 0.7)]
    for right in (True, False):
        c0, c1 = body.across(0.25 if right else -0.25), body.column(1.63, right)
        if abs(c1 - c0) > body.COLUMNS / 2:
            c1 += body.COLUMNS if c1 < c0 else -body.COLUMNS
        parts.append(body.patch(c0, c1, 0.23, 0.42, cars.gloss(), 0.006, (26, 10)))
        m, w = (c0 + c1) / 2, (c1 - c0) * 0.42
        parts.append(body.patch(m - w, m + w * 0.4, 0.26, 0.39, cars.lamp(), 0.012, (26, 10)))
        parts.append(body.patch(m + w * 0.5, m + w, 0.26, 0.39, cars.amber(), 0.012, (12, 10)))
        parts.append(kit.ball(tuple(body.side(np.array(m - w * 0.3), np.array(0.325), 0.006)), 0.03, cars.led(), 3))
    # The grille's bars, with a panel above them.
    left, right = body.across(-0.3), body.across(0.3)
    parts.append(body.patch(left, right, 0.63, 0.86, cars.inside(0x0C0C0E), 0.004, (26, 10)))
    parts += [body.patch(left + (right - left) * 0.03, left + (right - left) * 0.97, f - 0.012, f + 0.012, steel(0xB9BDC3), 0.012, (24, 5)) for f in (0.67, 0.72, 0.77, 0.82)]
    parts += cars.doors(body, (1.58, 1.0), 0.46) + cars.plate(body, True, 0.12) + cars.wipers(house, 0)
    for side in (-1, 1):
        # Mirrors on long arms, a grab rail behind the door and steps up to it.
        parts.append(kit.tube([(1.7, side * 0.43, 1.16), (1.8, side * 0.54, 1.15), (1.81, side * 0.56, 1.08)], 0.011, cars.trim()))
        parts.append(kit.tube([(1.72, side * 0.47, 0.78), (1.8, side * 0.55, 0.79), (1.81, side * 0.56, 0.84)], 0.011, cars.trim()))
        parts.append(kit.box((1.81, side * 0.56, 0.96), (0.035, 0.085, 0.24), cars.trim(), 0.014))
        parts.append(kit.tube([(0.96, side * 0.505, 0.8), (0.96, side * 0.53, 0.84), (0.96, side * 0.52, 1.08), (0.96, side * 0.49, 1.12)], 0.01, steel(0xD6D9DD)))
        parts += [kit.box((1.61, side * 0.485, z), (0.12, 0.05, 0.014), steel(0x7F858C), 0.004) for z in (0.24, 0.34)]
        parts.append(kit.box((1.12, side * 0.3, 1.232), (0.13, 0.13, 0.03), cars.trim(), 0.01))
        parts.append(kit.drum((1.12, side * 0.3, 1.275), 0.045, 0.07, cars.amber(), top=0.041, sides=28))
        parts.append(kit.ball((1.12, side * 0.3, 1.31), 0.041, cars.amber(), 3, (1, 1, 0.5)))
    parts.append(kit.box((1.715, 0, 1.165), (0.09, 0.8, 0.035), cars.gloss(), 0.012, (0, 24, 0)))
    parts += cars.dash(1.6, 0.42, 29.0) + [p for v in (-0.22, 0.22) for p in cars.seat(1.2, v, 20.0, 0x4B4F58, 0.2, 0.3)]
    # The exhaust climbs behind the cab in a pierced guard.
    parts.append(kit.drum((0.825, 0.36, 0.95), 0.038, 0.8, steel(0x8D9299), sides=24))
    parts.append(kit.tube([(0.825, 0.36, 1.33), (0.825, 0.36, 1.42), (0.8, 0.37, 1.47)], 0.026, cars.chrome()))
    parts += [kit.torus((0.825, 0.36, z), 0.041, 0.006, dark()) for z in (0.62, 0.86, 1.1, 1.3)]
    parts.append(kit.box((0.83, -0.32, 0.86), (0.08, 0.24, 0.6), cars.trim(), 0.02))
    return parts


def stand(shapes):
    """Stands the lorry where its drawing is, nose toward the street, and returns the corners it fills."""
    drawn = np.array([p for s in shapes for p in s.get("pts" if s["kind"] == "face" else "none", [])])
    middle = (drawn.min(axis=0) + drawn.max(axis=0)) / 2
    parts = hold() + tailgate() + underneath() + cab()
    kit.place(parts, (middle[0], -middle[1], 0.05), (0, 0, -90))
    bpy.context.view_layer.update()
    return np.array([part.matrix_world @ Vector(corner) for part in parts for corner in part.bound_box])
