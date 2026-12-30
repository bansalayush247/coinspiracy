"""Bare heads for people with their hood down: one skull, and faces that differ in every feature.

Slots: `skin`, `lips`, `brow`, `lash`, and the `eye` with its `iris` and `pupil`.
"""
from dataclasses import dataclass, replace

import numpy as np

from heads_clay import Block, curve, egg, limb, molded, onto, piece, rope, smax, smin, turn

EYE_R = 12.6


@dataclass(frozen=True)
class Face:
    """The measures that differ from one face to the next, in millimetres."""

    # The nose: how far it stands out, where its tip is, how wide its wings, how thick its bridge, how high a hump.
    nose: float = 0.0
    tip: float = -39.0
    wings: float = 14.5
    bridge: float = 7.0
    hump: float = 0.0
    # The mouth: how wide, how full above and below, and how far the corners are drawn up.
    mouth: float = 25.0
    upper: float = 4.1
    lower: float = 5.2
    smile: float = 1.0
    # The jaw and chin: half the width at the jaw's corner, how far the chin comes forward, how wide and how low it is.
    jaw: float = 51.0
    chin: float = 0.0
    chin_wide: float = 14.0
    long: float = 0.0
    # Cheekbones, the hollow under them, the brow, and how open and how slanted the eyes are.
    cheek: float = 0.0
    hollow: float = 0.0
    brow: float = 0.0
    open: float = 1.0
    slant: float = 1.8
    # How far the upper lid folds down over itself: 0 shows a deep crease, 1 none at all.
    fold: float = 0.0
    # The eyebrows: how thick, and how much they arch.
    hair: float = 3.1
    arch: float = 3.0
    neck: float = 0.0
    throat: float = 0.0


# A plain one, a slight one, a lean one, a round one, a broad one, a fine young one, a long old one and a flat one.
FACES = {
    "head-bare": Face(),
    "head-bare-b": Face(nose=-3.5, tip=-37.0, wings=12.8, bridge=5.6, mouth=23.5, upper=4.5, lower=5.9, smile=1.8, jaw=45.0, chin=-3.0, chin_wide=11.0, long=-5.0, cheek=2.0, brow=-3.5, open=1.14, slant=2.6, hair=2.2, arch=4.6, neck=-6.5),
    "head-bare-c": Face(nose=4.5, tip=-43.0, wings=13.6, bridge=6.4, hump=3.4, mouth=27.0, upper=3.3, lower=4.4, smile=0.4, jaw=54.0, chin=1.5, chin_wide=17.0, long=3.5, cheek=1.0, hollow=4.5, brow=3.0, open=0.9, slant=0.4, hair=4.0, arch=1.4, neck=3.0, throat=3.5),
    "head-bare-d": Face(nose=-1.0, tip=-37.5, wings=16.0, bridge=8.2, mouth=26.0, upper=4.6, lower=5.8, smile=2.4, jaw=60.0, chin=-1.5, chin_wide=21.0, long=-3.0, cheek=-4.0, brow=0.5, open=0.98, slant=1.0, fold=0.3, hair=3.3, arch=2.4, neck=5.0),
    "head-bare-e": Face(nose=-2.5, tip=-38.5, wings=18.2, bridge=9.0, mouth=28.5, upper=5.8, lower=6.9, smile=1.2, jaw=52.0, chin=0.5, chin_wide=15.0, cheek=1.5, brow=1.5, open=1.02, slant=1.4, hair=3.0, arch=2.8, neck=1.0, throat=2.0),
    "head-bare-f": Face(nose=-5.0, tip=-35.5, wings=12.0, bridge=5.0, mouth=24.0, upper=4.7, lower=5.8, smile=2.2, jaw=42.0, chin=-4.0, chin_wide=9.0, long=-7.0, cheek=0.5, brow=-4.5, open=1.2, slant=3.2, hair=1.9, arch=5.2, neck=-8.0),
    "head-bare-g": Face(nose=6.5, tip=-45.5, wings=15.5, bridge=6.8, hump=1.8, mouth=25.5, upper=2.6, lower=3.5, smile=-0.8, jaw=50.0, chin=3.0, chin_wide=13.0, long=8.0, cheek=2.0, hollow=6.5, brow=3.8, open=0.8, slant=-0.8, fold=0.4, hair=4.4, arch=1.0, neck=-1.0, throat=3.0),
    "head-bare-h": Face(nose=-4.0, tip=-37.0, wings=14.6, bridge=5.8, mouth=24.0, upper=4.4, lower=5.6, smile=1.0, jaw=53.0, chin=-1.0, chin_wide=13.0, long=-1.5, cheek=3.5, brow=-3.0, open=0.78, slant=3.4, fold=1.0, hair=2.7, arch=2.2, neck=-3.0),
}
# Hair and hats are made for this one; the others have the same skull.
PLAIN = FACES["head-bare"]


def sided(p):
    """Points with both halves of the head laid on the left one."""
    q = p.copy()
    q[..., 1] = np.abs(q[..., 1])
    return q


def skull(q):
    """The bare skull that every face shares, from the brow back."""
    d = egg(q, (-3, 0, 33), (97, 76.5, 80))
    d = smin(d, egg(q, (-34, 0, 22), (66, 73, 62)), 18)
    # The forehead is broader and steeper than an egg, and the temples are flat.
    d = smin(d, egg(q, (45, 0, 40), (49, 57, 48)), 16)
    return smax(d, -egg(q, (70, 78, 8), (34, 14, 30)), 16)


def lid(u, face):
    """How high the rim of the upper lid is, from the inner corner of the eye at -1 to the outer one at 1. At rest it lies
    over the top of the iris."""
    return 5.2 * face.open * np.maximum(1 - u * u, 0) ** 0.72 * (1 - 0.16 * u) + face.slant * u


def opening(p, face, grow=0.0):
    """The gap between the eyelids, seen from ahead: under 0 within it."""
    u = (p[..., 1] - 32.5) / (15.2 + grow)
    lean = face.slant * u
    out = np.maximum(1 - u * u, 0)
    # The upper lid is highest a little towards the nose, the lower one lowest a little away from it.
    top = lid(u, face) + grow
    low = -4.6 * out**0.85 * (1 + 0.2 * u) + lean * 0.8 - grow
    z = p[..., 2]
    return np.maximum(np.maximum(z - top, low - z) * 0.85, (np.abs(u) - 1) * 12)


def ear(q):
    """An ear: a rim rolled round a hollow, an inner fold, the little flap before it, and the lobe."""
    p = (q - np.array((-7.0, 71.5, -9.0), q.dtype)) @ turn(-17, "z").astype(q.dtype) @ turn(-5, "x").astype(q.dtype) @ turn(9, "y").astype(q.dtype)
    rim = curve([(3, 0, 5), (5, 2, 17), (-3, 4.5, 26), (-15, 6, 24.5), (-20.5, 6.5, 13), (-19, 5.5, -2), (-12, 4, -14), (-4, 2, -20)], 18)
    d = rope(p, rim, np.interp(np.linspace(0, 1, 18), (0, 0.2, 0.6, 1), (2.6, 3.4, 3.2, 3.6)))
    fold = curve([(-6, 3, 17), (-12, 5, 11), (-13, 5, 0), (-8, 4, -9), (0, 2, -13)], 12)
    d = smin(d, rope(p, fold, [2.6] * 12), 2.5)
    d = smin(d, egg(p, (-8, -1.5, 3), (14.5, 5, 23)), 3)
    d = smin(d, egg(p, (-3, 1.5, -21), (7, 4.2, 8)), 4)
    d = smin(d, egg(p, (3, 1.5, -4), (4, 3.6, 6)), 3)
    return smax(d, -egg(p, (-5, 5.5, -1), (6.5, 6, 8.5)), 2.5)


def head(p, face=PLAIN):
    """How far points are from the skin."""
    q = sided(p)
    x, z = q[..., 0], q[..., 2]
    low = face.long
    d = skull(q)
    # The middle of the face and the jaw, from the ear's lobe round to the chin.
    d = smin(d, egg(q, (30, 0, -32), (59, 58 + face.cheek * 0.4, 62)), 14)
    corner = (-2, face.jaw - 9, -66 - low * 0.5)
    chin = (76 + face.chin, face.chin_wide * 0.5, -103 - low)
    jaw = np.minimum(limb(q, (-8, 60, -22), corner, 9, 10), limb(q, corner, chin, 10.5, 12.5))
    d = smin(d, jaw, 16)
    d = smin(d, egg(q, (38, 0, -76 - low * 0.6), (46, 41 + (face.jaw - 51) * 0.5, 36)), 14)
    d = smin(d, egg(q, (81 + face.chin, 0, -103 - low), (14, face.chin_wide + 8, 14)), 17)
    # Cheekbones, running back to the ear, over a hollow.
    d = smin(d, egg(q, (54 + face.cheek * 0.8, 41 + face.cheek * 0.5, -27), (22, 18, 15), turn(-38, "z")), 22)
    d = smin(d, limb(q, (50, 53 + face.cheek * 0.5, -21), (4, 65, -12), 5, 4), 20)
    if face.hollow > 0:
        d = smax(d, -egg(q, (50, 62, -56), (26, 8 + face.hollow, 19)), 14)
    # The brow, and the sockets under it.
    d = smin(d, rope(q, np.array(((90, 0, 17), (88 + face.brow, 14, 19), (81 + face.brow, 34, 21), (66, 52, 15))), (6, 6.5, 6.5, 6)), 9)
    d = smax(d, -egg(q, (97, 31, 0), (22, 20, 14)), 12)
    # Lids over the eyeballs, parted; the upper one has its fold.
    ball = np.linalg.norm(q - np.array((69.5, 32.5, 0), q.dtype), axis=-1)
    lids = np.where(z > 0, ball - EYE_R - 2.7, ball - EYE_R - 2.0)
    d = smin(d, lids, 5)
    d = smin(d, egg(q, (79, 34, 13.5), (8, 19, 5.5), turn(8, "x")), 6)
    crease = rope(q, curve([(84, 20, 5), (84.6, 31, 9.4 + face.open), (81.5, 41, 8.4), (78.5, 46.5, 5)], 10), 0.9 * (1 - face.fold) * np.linspace(1, 0.35, 10))
    d = smax(d, -crease, 2.0 * (1 - face.fold) + 0.05)
    d = smax(d, -np.maximum(opening(q, face), 66 - x), 1.1)
    # The nose: bridge, ball, wings and nostrils, each into the next.
    out, tip = face.nose, face.tip
    bridge = np.array(((87, 0, 9), (89 + out * 0.2, 0, -3), (96 + out * 0.6 + face.hump, 0, -17), (105 + out, 0, tip + 2)))
    d = smin(d, rope(q, bridge, (6.5, face.bridge, face.bridge, 7.8)), 7)
    d = smin(d, egg(q, (107 + out, 0, tip), (9.2, 9.6, 8.6)), 5)
    d = smin(d, egg(q, (97 + out * 0.6, face.wings - 3.5, tip - 4.5), (11, 6.2, 7.2), turn(-16, "z")), 3.5)
    d = smin(d, limb(q, (106 + out, 0, tip - 5), (95, 0, tip - 11), 4.2, 4), 4)
    d = smax(d, -egg(q, (101 + out * 0.7, 6.6, tip - 11.6), (5.5, 2.8, 4), turn(-14, "z")), 2)
    # The fold from the nose to the mouth, and the groove under the nose.
    d = smax(d, -rope(q, curve([(90, face.wings + 5, tip - 3), (87, face.wings + 11, -56), (80, 32, -70)], 8), [1.2] * 8), 7)
    d = smin(d, egg(q, (79, 0, -66), (14, 26, 17)), 11)
    d = smax(d, -limb(q, (99, 0, -53), (100.5, 0, -61), 1.8, 2.6), 4)
    d = smax(d, -egg(q, (99, 0, -88 - low * 0.4), (8, 19, 4.6)), 7)
    d = smin(d, ear(q), 3.5)
    # The neck, with the cords that run from behind the ears to the collarbones.
    thick = 49 + face.neck
    d = smin(d, limb(q * np.array((1, 0.96, 1), q.dtype), (-22, 0, -40), (-30, 0, -200), thick - 1, thick + 4), 15)
    d = smin(d, limb(q, (-18, 56 + face.neck * 0.5, -48), (28 + face.neck * 0.5, 13, -186), 8, 7.5), 11)
    if face.throat > 0:
        d = smin(d, egg(q, (30 + face.neck, 0, -140), (5 + face.throat, 7, 11)), 9)
    return d


def scalp(p):
    """How far points are from the plain head without its ears, for hair to lie on."""
    q = sided(p)
    d = skull(q)
    d = smin(d, egg(q, (30, 0, -32), (59, 58, 62)), 14)
    d = smin(d, egg(q, (38, 0, -76), (46, 41, 36)), 14)
    return smin(d, limb(q * np.array((1, 0.96, 1), q.dtype), (-22, 0, -40), (-30, 0, -200), 52, 57), 15)


def lips(face):
    """Both lips, resting on each other along the line of the mouth."""
    w, up = face.mouth, face.smile
    block = Block((68, -36, -92), (112, 36, -50), 0.8)

    def shape(p):
        q = sided(p)
        top = curve([(96.4, 0, -64.8), (96.8, 5, -63.7), (93.2, 14, -65.8), (84.4, w, -70 + up)], 14)
        low = curve([(95.0, 0, -76.0), (94.5, 7, -75.8), (90.8, 16, -73.4), (84.2, w - 1, -70.4 + up)], 14)
        size = np.linspace(0, 1, 14)
        upper = rope(q, top - (4.2, 0, 0), face.upper * np.interp(size, (0, 0.3, 0.7, 1), (0.9, 1, 0.84, 0.42)))
        lower = rope(q, low - (4.4, 0, 0), face.lower * np.interp(size, (0, 0.35, 0.75, 1), (1, 0.98, 0.78, 0.36)))
        line = curve([(99, 0, -70.4), (98.3, 6, -69.8), (94.2, 15, -70.4), (85, w + 1.5, -70 + up)], 14)
        both = smin(upper, lower, 1.4)
        return smax(both, -rope(q, line, [0.9] * 14), 1.4)

    return block.add(shape)


def brows(face):
    """Eyebrows, thickest near the nose."""
    block = Block((58, 6, 6), (104, 60, 38), 1.0)
    line = curve([(94 + face.brow, 12, 20.5), (91.5 + face.brow, 23, 22.6 + face.arch * 0.5), (84.5 + face.brow, 37, 23 + face.arch), (71, 51, 16)], 16)
    line = onto(lambda p: head(p, face), line, 0.6)
    thick = face.hair * np.interp(np.linspace(0, 1, 16), (0, 0.12, 0.45, 1), (0.6, 1, 0.9, 0.25))

    def shape(p):
        combed = 0.45 * np.sin(p[..., 1] * 1.5 + p[..., 2] * 1.1)
        return smax(rope(p * np.array((1, 1, 0.9), p.dtype), line * (1, 1, 0.9), thick) + combed * 0.6, head(p, face) - 2.4, 1.2)

    return block.add(shape)


def lashes(face):
    """The dark line of lashes along the rim of the upper lid."""
    u = np.linspace(-0.93, 0.97, 13)
    y, z = 15.2 * u, lid(u, face) + 0.35
    out = np.sqrt(np.maximum((EYE_R + 2.75) ** 2 - y * y - z * z, 4))
    line = np.stack([69.5 + out, 32.5 + y, z], -1)
    thick = 0.95 * np.interp(np.linspace(0, 1, 13), (0, 0.3, 0.8, 1), (0.3, 0.85, 1.1, 0.4))
    spin = np.arange(5) / 5 * 2 * np.pi
    points = np.concatenate([p + r * (np.cos(spin)[:, None] * (0.7, 0, 0.7) + np.sin(spin)[:, None] * (0.6, 0, -0.6)) for p, r in zip(line, thick)])
    faces = [(a, b, c) for k in range(12) for i in range(5) for a, b, c in ((k * 5 + i, k * 5 + (i + 1) % 5, k * 5 + 5 + i), (k * 5 + (i + 1) % 5, k * 5 + 5 + (i + 1) % 5, k * 5 + 5 + i))]
    return piece("lash", points, np.array(faces), worth=9)


def mirrored(part):
    """A piece and its twin on the other side."""
    other = replace(part, points=part.points * (1, -1, 1), faces=part.faces[:, ::-1], corners=(part.corners * (1, -1, 1))[:, ::-1])
    return [part, other]


def ball_cap(slot, radius, high, sides, rows, push=0.0, **more):
    """A round cap on an eyeball that looks ahead: `radius` from the eyeball's middle, reaching `high` across."""
    around = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    points = [(radius, 0, 0)]
    for r in np.linspace(0, high, rows + 1)[1:]:
        points += [(np.sqrt(radius**2 - r * r), r * np.cos(a), r * np.sin(a)) for a in around]
    points = np.array(points) + (69.5 + push, 32.5, 0)
    faces = [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)]
    for k in range(rows - 1):
        a, b = 1 + k * sides, 1 + (k + 1) * sides
        for i in range(sides):
            j = (i + 1) % sides
            faces += [(a + i, b + i, b + j), (a + i, b + j, a + j)]
    return piece(slot, points, np.array(faces), **more)


def eyes():
    """Eyeballs as far as they show between the lids, with an iris and a pupil that give them a look."""
    white = ball_cap("eye", EYE_R, 12.2, 26, 6, worth=5)
    return [one for part in (white, ball_cap("iris", EYE_R + 0.25, 5.9, 18, 2, worth=12), ball_cap("pupil", EYE_R + 0.5, 2.4, 10, 1, worth=14)) for one in mirrored(part)]


def build(name):
    """The pieces of one head."""
    face = FACES[name]
    block = Block((-106, -92, -176), (124, 92, 120), 1.7)
    block.add(lambda p: head(p, face))
    pieces = [molded("skin", block, lambda at: at[:, 2] > -174, worth=1.0)]
    pieces.append(molded("lips", lips(face), worth=4))
    pieces += mirrored(molded("brow", brows(face), worth=3))
    pieces += mirrored(lashes(face))
    return pieces + eyes()


def blockers():
    """The plain head, to shade what is worn on it."""
    block = Block((-106, -92, -176), (124, 92, 120), 4)
    return [molded("skin", block.add(head))]
