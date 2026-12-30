"""Flat pictures with words on them, for screens and signs, and the arcade's posters: three made-up games, three designs."""
import math

import bpy

import kit
from goods import of

# How far one layer of a picture lies in front of the one before it, in tiles.
LAYER = 0.00012


def trimmed(points):
    """A shape cut off where it runs past the edges of its picture."""
    for axis, sign, edge in ((0, 1, 0), (0, -1, -1), (1, 1, 0), (1, -1, -1)):
        kept = []
        for i, q in enumerate(points):
            p = points[i - 1]
            a, b = p[axis] * sign - edge, q[axis] * sign - edge
            if (a < 0) != (b < 0):
                kept.append(tuple(x + (y - x) * a / (a - b) for x, y in zip(p, q)))
            if b >= 0:
                kept.append(q)
        points = kept
    return points


class Picture:
    """A flat picture facing the player, built up in layers; `u` and `v` run from 0 to 1 across it and up it.

    What runs past its edges is cut off, unless it is art painted straight on to a machine.
    """

    def __init__(self, wide, high, finish="display", cut=True):
        self.wide, self.high, self.finish, self.cut, self.parts = wide, high, finish, cut, []

    def poly(self, points, color):
        points = trimmed(points) if self.cut else points
        if len(points) < 3:
            return
        deep = -LAYER * (len(self.parts) + 1)
        corners = [((u - 0.5) * self.wide, deep, (v - 0.5) * self.high) for u, v in points]
        self.parts.append(kit.solid(corners, [tuple(range(len(corners)))], of(self.finish, color)))

    def rect(self, u, v, w, h, color):
        self.poly([(u, v), (u + w, v), (u + w, v + h), (u, v + h)], color)

    def disc(self, u, v, r, color, squash=1.0, share=1.0, start=0.0, sides=28):
        """A disc `r` of the picture's width across from its middle, or only a share of one."""
        grow = self.wide / self.high * squash
        turns = [math.tau * (start + share * i / sides) for i in range(sides + (share < 1))]
        self.poly([(u + r * math.cos(t), v + r * math.sin(t) * grow) for t in turns], color)

    def ribbon(self, points, wide, color, end=0.0):
        """A band along a path, `wide` of the picture's width at its start and `end` where it stops."""
        grow = self.wide / self.high
        left, right = [], []
        for i, (u, v) in enumerate(points):
            (pu, pv), (qu, qv) = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]
            along, up = qu - pu, (qv - pv) / grow
            size = math.hypot(along, up) or 1.0
            half = (wide + (end - wide) * i / (len(points) - 1)) / 2
            left.append((u - up / size * half, v + along / size * half * grow))
            right.append((u + up / size * half, v - along / size * half * grow))
        for i in range(len(points) - 1):
            self.poly([left[i], left[i + 1], right[i + 1], right[i]], color)

    def text(self, words, u, v, high, color, wide=None, slant=0.0):
        """Words about a point, `high` of the picture tall, squeezed to `wide` of it when they would run over."""
        part = letters(words, high * self.high, of(self.finish, color), slant, None if wide is None else wide * self.wide)
        self.parts.append(kit.place([part], ((u - 0.5) * self.wide, -LAYER * (len(self.parts) + 1), (v - 0.5) * self.high))[0])


def letters(words, high, made, slant=0.0, wide=None):
    """Words standing up about the origin, facing the player."""
    curve = bpy.data.curves.new("words", "FONT")
    curve.body, curve.align_x, curve.align_y = words, "CENTER", "CENTER"
    curve.shear, curve.offset, curve.fill_mode = slant, 0.022, "FRONT"
    curve.materials.append(made)
    part = bpy.data.objects.new("words", curve)
    bpy.context.scene.collection.objects.link(part)
    bpy.context.view_layer.update()
    # A capital is about 0.7 of the font's size.
    tall = high / 0.7
    across = part.dimensions.x * tall
    kit.place([part], turn=(90, 0, 0), scale=(tall * min(1.0, (wide or across) / across), tall, tall))
    return part


# ---------- Posters ----------

PAPER = "plastic"


def star(pic, u, v, r, color, points=4, thin=0.3):
    grow = pic.wide / pic.high
    pic.poly([(u + r * (1 if i % 2 == 0 else thin) * math.sin(i * math.pi / points), v + r * grow * (1 if i % 2 == 0 else thin) * math.cos(i * math.pi / points)) for i in range(points * 2)], color)


def orbit_nine(wide, high):
    """A rocket climbing past a ringed planet; its name across the top."""
    pic = Picture(wide, high, PAPER)
    for v, color in ((0, 0x1A1046), (0.3, 0x2A1A66), (0.62, 0x3A2486)):
        pic.rect(0, v, 1, 1 - v, color)
    for i in range(26):
        pic.disc((i * 0.381 + 0.05) % 1, (i * 0.227 + 0.03) % 0.78, 0.008 + 0.005 * (i % 3), 0xFFFFFF, sides=8)
    for u, v, r in ((0.16, 0.66, 0.05), (0.84, 0.6, 0.04), (0.3, 0.2, 0.035)):
        star(pic, u, v, r, 0xFFF0B0)
    pic.disc(0.72, 0.22, 0.36, 0xE8603A)
    pic.disc(0.68, 0.24, 0.29, 0xFF8A4A)
    for v, w in ((0.29, 0.44), (0.17, 0.5)):
        pic.rect(0.48, v, w * 0.9, 0.018, 0xFFC07A)
    pic.ribbon([(0.72 + 0.54 * math.cos(t), 0.22 + 0.075 * math.sin(t) + 0.12 * math.cos(t) * 0.5) for t in (math.pi * (1 + i / 20) for i in range(21))], 0.05, 0xFFE8A8, 0.05)
    # Its trail bends up from the corner.
    pic.ribbon([(0.02, 0.0), (0.1, 0.13), (0.2, 0.27), (0.32, 0.4)], 0.3, 0xFF5A3A, 0.13)
    pic.ribbon([(0.03, 0.0), (0.11, 0.13), (0.21, 0.27), (0.32, 0.4)], 0.17, 0xFFC83A, 0.08)
    grow, turn = wide / high, math.radians(-32)

    def at(x, y):
        return (0.44 + x * math.cos(turn) - y * math.sin(turn), 0.53 + (x * math.sin(turn) + y * math.cos(turn)) * grow)
    pic.poly([at(-0.1, -0.24), at(-0.23, -0.34), at(-0.2, -0.12), at(-0.1, 0.02)], 0xD82A34)
    pic.poly([at(0.1, -0.24), at(0.23, -0.34), at(0.2, -0.12), at(0.1, 0.02)], 0xD82A34)
    pic.poly([at(x, y) for x, y in ((-0.1, -0.26), (0.1, -0.26), (0.125, 0.0), (0.1, 0.2), (0, 0.42), (-0.1, 0.2), (-0.125, 0.0))], 0xF4F0E8)
    pic.poly([at(x, y) for x, y in ((0.03, -0.26), (0.1, -0.26), (0.125, 0.0), (0.1, 0.2), (0, 0.42), (0.05, 0.2), (0.065, 0.0))], 0xC4BED0)
    pic.poly([at(x, y) for x, y in ((-0.092, 0.215), (0.092, 0.215), (0, 0.42))], 0xD82A34)
    pic.disc(*at(0, 0.07), 0.062, 0x2A2C44)
    pic.disc(*at(0, 0.07), 0.044, 0x6AD8F0)
    pic.rect(0, 0.8, 1, 0.2, 0x140C38)
    pic.text("ORBIT 9", 0.5, 0.905, 0.115, 0xFFD83A, 0.88)
    return pic


def ink_and_iron(wide, high):
    """A great octopus rising round a little yellow submarine; its name along the foot."""
    pic = Picture(wide, high, PAPER)
    for v, color in ((0, 0x04384A), (0.3, 0x0A5A6A), (0.55, 0x1A8A8E), (0.78, 0x4AC0B4)):
        pic.rect(0, v, 1, 1 - v, color)
    for u, lean, w in ((0.2, -0.12, 0.1), (0.5, 0.02, 0.14), (0.78, 0.14, 0.09)):
        pic.poly([(u - w / 2, 1), (u + w / 2, 1), (u + lean + w, 0.5), (u + lean - w, 0.5)], 0x7ADCCC)
    # Its arms coil up from under the body, the far ones darker.
    for side, reach, top, curl, color, w in ((-1, 0.4, 0.68, 0.075, 0x9A2A1E, 0.09), (1, 0.42, 0.62, 0.08, 0x9A2A1E, 0.09), (-1, 0.3, 0.42, 0.06, 0xE0522A, 0.12), (1, 0.31, 0.38, 0.065, 0xE0522A, 0.12)):
        end = (0.5 + side * reach, top)
        way = [(0.5 + side * 0.08, 0.2), (0.5 + side * reach * 0.7, 0.16), (0.5 + side * reach * 1.04, 0.28), (0.5 + side * reach * 1.1, (0.28 + top) / 2)]
        path = [tuple((1 - t) ** 3 * way[0][k] + 3 * t * (1 - t) ** 2 * way[1][k] + 3 * t * t * (1 - t) * way[2][k] + t ** 3 * way[3][k] for k in (0, 1)) for t in (i / 14 for i in range(15))]
        for i in range(1, 19):
            t = i / 18 * math.tau * 1.2
            r = curl * (1.5 - 1.15 * i / 18)
            path.append((end[0] + side * (curl * 0.6 + r * (math.cos(t) - 1) + 0.0), path[14][1] + (end[1] - path[14][1]) * min(1, i / 8) + r * math.sin(t) * 0.55))
        pic.ribbon(path, w, color, 0.02)
        for u, v in path[3:15:2]:
            pic.disc(u, v, w * 0.17, 0xFFC09A, sides=10)
    pic.disc(0.5, 0.33, 0.24, 0xE0522A, 1.15)
    pic.disc(0.5, 0.42, 0.21, 0xF06A3A, 1.2)
    for side in (-1, 1):
        pic.disc(0.5 + side * 0.105, 0.3, 0.07, 0xFFF4D0)
        pic.disc(0.5 + side * 0.09, 0.295, 0.036, 0x1A1420)
        pic.ribbon([(0.5 + side * 0.03, 0.335), (0.5 + side * 0.18, 0.365)], 0.03, 0x9A2A1E, 0.03)
    # The submarine, its lamp on the beast.
    pic.poly([(0.36, 0.73), (0.36, 0.7), (0.3, 0.5), (0.72, 0.52)], 0xFFF0A0)
    pic.disc(0.53, 0.745, 0.19, 0xF0B01A, 0.52)
    pic.disc(0.53, 0.752, 0.175, 0xFFD040, 0.4)
    pic.rect(0.49, 0.785, 0.1, 0.05, 0xF0B01A)
    pic.rect(0.555, 0.83, 0.02, 0.045, 0x3A3A44)
    pic.rect(0.555, 0.865, 0.06, 0.014, 0x3A3A44)
    pic.poly([(0.7, 0.745), (0.8, 0.79), (0.8, 0.7)], 0xC87A14)
    for u in (0.42, 0.52, 0.62):
        pic.disc(u, 0.745, 0.032, 0x3A3A44)
        pic.disc(u, 0.745, 0.021, 0xB8F0F8)
    for u, v, r in ((0.84, 0.82, 0.022), (0.88, 0.87, 0.016), (0.82, 0.91, 0.026), (0.12, 0.8, 0.018), (0.15, 0.86, 0.026)):
        pic.disc(u, v, r, 0xD8FFF4, sides=14)
    pic.rect(0, 0, 1, 0.14, 0x06202A)
    pic.text("INK & IRON", 0.5, 0.072, 0.082, 0xFFE8B0, 0.88)
    return pic


def last_keep(wide, high):
    """A dragon over a black castle before a huge low sun; printed on cream paper, its name in the band below."""
    pic = Picture(wide, high, PAPER)
    pic.rect(0, 0, 1, 1, 0xF4E4C0)
    for v, color in ((0.27, 0xF0A030), (0.45, 0xE8702A), (0.66, 0xC03A30), (0.82, 0x7A1E3A)):
        pic.rect(0.06, v, 0.88, 0.96 - v, color)
    pic.disc(0.5, 0.5, 0.31, 0xFFE08A)
    pic.disc(0.5, 0.5, 0.27, 0xFFF0B8)
    pic.poly([(0.06, 0.27), (0.06, 0.36), (0.18, 0.41), (0.3, 0.36), (0.42, 0.4), (0.62, 0.42), (0.78, 0.36), (0.94, 0.4), (0.94, 0.27)], 0x8A2A34)
    black = 0x1E1018
    pic.poly([(0.2, 0.27), (0.29, 0.36), (0.34, 0.43), (0.68, 0.43), (0.74, 0.35), (0.84, 0.27)], black)
    for u, w, top in ((0.35, 0.1, 0.56), (0.45, 0.13, 0.63), (0.58, 0.09, 0.53)):
        pic.rect(u, 0.42, w, top - 0.42, black)
        for i in range(3):
            pic.rect(u - 0.012 + (w + 0.0) * i / 2 * 0.86, top, 0.03, 0.02, black)
    pic.poly([(0.45, 0.65), (0.515, 0.73), (0.58, 0.65)], black)
    pic.ribbon([(0.515, 0.73), (0.515, 0.765)], 0.01, black, 0.01)
    pic.poly([(0.515, 0.765), (0.59, 0.755), (0.515, 0.742)], 0xE0302A)
    for u, v in ((0.385, 0.5), (0.5, 0.56), (0.535, 0.5), (0.61, 0.48)):
        pic.rect(u, v, 0.022, 0.028, 0xFFD040)
    # The dragon: two wide wings, a long neck and a tail ending in a barb.
    pic.poly([(0.55, 0.83), (0.36, 0.93), (0.13, 0.86), (0.23, 0.855), (0.22, 0.81), (0.33, 0.83), (0.36, 0.785), (0.45, 0.81)], black)
    pic.poly([(0.57, 0.83), (0.66, 0.94), (0.88, 0.9), (0.79, 0.88), (0.82, 0.84), (0.72, 0.85), (0.7, 0.8), (0.62, 0.81)], black)
    pic.ribbon([(0.6, 0.84), (0.52, 0.81), (0.42, 0.775), (0.34, 0.745), (0.27, 0.755), (0.22, 0.735)], 0.075, black, 0.008)
    pic.poly([(0.235, 0.755), (0.17, 0.725), (0.235, 0.715)], black)
    pic.ribbon([(0.57, 0.835), (0.65, 0.82), (0.71, 0.775), (0.74, 0.74)], 0.07, black, 0.04)
    pic.poly([(0.71, 0.755), (0.77, 0.755), (0.84, 0.715), (0.77, 0.715), (0.73, 0.72)], black)
    pic.poly([(0.83, 0.725), (0.93, 0.7), (0.92, 0.665), (0.86, 0.68), (0.85, 0.65), (0.8, 0.71)], 0xFFC83A)
    pic.disc(0.755, 0.74, 0.011, 0xFFD040, sides=8)
    # A rider on the road below, no bigger than a thumb.
    pic.poly([(0.06, 0.27), (0.94, 0.27), (0.94, 0.3), (0.7, 0.315), (0.4, 0.295), (0.06, 0.31)], 0x120A12)
    pic.text("THE", 0.5, 0.222, 0.036, 0x7A1E3A, 0.3)
    pic.text("LAST KEEP", 0.5, 0.13, 0.09, 0x7A1E3A, 0.86)
    pic.rect(0.2, 0.055, 0.6, 0.008, 0xC03A30)
    return pic


# In the order the walls take their posters.
POSTERS = (orbit_nine, ink_and_iron, last_keep)
