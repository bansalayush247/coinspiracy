"""Hair and beards: locks that grow out of the scalp, lie over each other and are melted into one surface with its partings.

Slots: `hair`, and on some a `tie` or a `bead`. A style whose name ends in `-under` is the same one pressed flat by a hat
and cut off where the hat hides it.
"""
import math

import numpy as np

from heads_clay import Block, curve, egg, mix, molded, onto, piece, smax, smin, step, unit, uphill
from heads_faces import head, scalp

# Where the hair turns round on the crown.
WHORL = np.array((-42.0, 10.0, 100.0))
MIDDLE = np.array((-3.0, 0.0, 25.0))
# How low hair grows, by how far round from the brow it is, in degrees: temples, sideburns, over the ears, the nape.
LINE = ((0, 60), (18, 59), (34, 50), (45, 40), (58, 28), (66, 8), (72, -12), (82, -12), (86, 10), (90, 21), (104, 22), (112, 6), (119, -22), (132, -52), (150, -66), (180, -70))
# The plane a hat's rim lies on: how high it is over the middle of the head, and how much it rises to the front.
SEAT, SEAT_RISE = 32.0, 0.09


def hairline(p):
    """How far above the hairline points are, about."""
    round_ = np.degrees(np.arctan2(np.abs(p[..., 1]), p[..., 0] + 3))
    return p[..., 2] - np.interp(round_, *zip(*LINE))


def below_seat(p):
    """How far below a hat's rim points are."""
    return SEAT + SEAT_RISE * p[..., 0] - p[..., 2]


def roots(count, seed, where=lambda p: hairline(p) > 3):
    """Places on the scalp, evenly spread but for a little chance."""
    k = np.arange(count) + 0.5
    high = 1 - 2 * k / count
    turn = math.pi * (1 + 5**0.5) * k
    ways = np.stack([np.sqrt(1 - high**2) * np.cos(turn), np.sqrt(1 - high**2) * np.sin(turn), high], -1)
    ways = unit(ways + np.random.default_rng(seed).normal(0, 0.28 / math.sqrt(count) * 1.8, ways.shape))
    spots = onto(scalp, MIDDLE + ways * 95, 0, 12)
    return spots[where(spots)]


def ground(p):
    """What hair lies on: the head, the neck and the hood pushed back round it, on the shoulders of a robe."""
    ring_ = smin(egg(p, (-38, 0, -156), (152, 152, 82)), egg(p, (-96, 0, -122), (98, 98, 70)), 25)
    return smin(scalp(p), smin(ring_, egg(p, (-30, 0, -260), (190, 205, 120)), 30), 10)


def grow(start, first, want, long, lift, steps=9, stiff=0.5, cling=0.0, hug=0.0):
    """Paths of locks from their roots, bending towards where `want` leads and kept `lift` off the head.

    `cling` draws them back down to that height, and `hug` keeps them from setting off away from the head above its widest.
    """
    count = len(start)
    long = np.broadcast_to(np.asarray(long, float), count)
    at, way, out = start.copy(), unit(np.broadcast_to(first, start.shape).astype(float)), [start.copy()]
    for k in range(steps):
        t = (k + 1) / steps
        way = unit(mix(way, want(at, t), stiff))
        if hug > 0:
            up = uphill(ground, at)
            off = np.maximum((way * up).sum(1), 0) * hug * step(-20, 25, at[:, 2])
            way = unit(way - up * off[:, None])
        at = at + way * (long / steps)[:, None]
        up = uphill(ground, at)
        gap = np.asarray(lift(at, t)) - ground(at)
        at = at + up * np.where(gap > 0, gap, gap * cling)[:, None]
        out.append(at.copy())
    return np.stack(out, 1)


def lock(block, path, wide, thick, k=1.2, comb=0.1, strands=2, phase=0.0, up=None):
    """Lays one lock of hair along a path, flat against the head, with the ridges its strands make."""
    path = np.asarray(path, np.float32)
    count = len(path)
    wide = np.broadcast_to(np.asarray(wide, np.float32), count)
    thick = np.broadcast_to(np.asarray(thick, np.float32), count)
    up = (uphill(ground, path) if up is None else up).astype(np.float32)
    reach = max(float(wide.max()), float(thick.max())) + 3

    def shape(p):
        flat = p.reshape(-1, 3)
        far = np.full(len(flat), 1e3, np.float32)
        for j in range(count - 1):
            along = path[j + 1] - path[j]
            size = float(np.linalg.norm(along))
            if size < 1e-3:
                continue
            tangent = along / size
            d = flat - path[j]
            run = d @ tangent
            near = np.flatnonzero((run > -reach) & (run < size + reach) & ((d * d).sum(1) - run * run < reach * reach))
            if not len(near):
                continue
            d, run = d[near], run[near]
            t = np.clip(run / size, 0, 1)
            normal = up[j] + (up[j + 1] - up[j]) * t[:, None]
            normal = unit(normal - tangent * (normal @ tangent)[:, None])
            off = d - (t * size)[:, None] * tangent
            h = (off * normal).sum(1)
            s = (off * np.cross(tangent, normal)).sum(1)
            e = off @ tangent
            w, a = wide[j] + (wide[j + 1] - wide[j]) * t, thick[j] + (thick[j + 1] - thick[j]) * t
            ridge = a * (1 + comb * np.cos(np.pi * strands * s / w + phase))
            q = np.sqrt((h / ridge) ** 2 + (s / w) ** 2 + (e / a) ** 2)
            far[near] = np.minimum(far[near], (q - 1) * np.minimum(w, a))
        return far.reshape(p.shape[:-1])

    block.add(shape, path.min(0) - reach, path.max(0) + reach, k)


def coat(block, thick, soft=12.0, where=None, rough=0.0, line=hairline):
    """An even coat of hair under the locks, thinning out to the hairline."""

    def shape(p):
        edge = line(p)
        deep = thick(p) if callable(thick) else thick
        bumps = rough * np.sin(p[..., 0] * 0.55) * np.sin(p[..., 1] * 0.6) * np.sin(p[..., 2] * 0.5) if rough else 0
        far = scalp(p) - (deep + bumps) * step(-1, soft, edge) + 1.2 * (1 - step(-3, 2, edge))
        far = smax(far, -edge * 0.7, 2.0)
        return far if where is None else np.maximum(far, where(p))

    return block.add(shape)


def pressed(paths, thick):
    """Paths as a hat leaves them: flat under it, and filling out again below its rim."""
    out = []
    for path in paths:
        room = 1.8 + 0.62 * np.maximum(below_seat(path) - 5, 0) - 0.55 * np.max(thick)
        gap = ground(path) - np.maximum(room, 0.2)
        out.append(path - uphill(ground, path) * np.maximum(gap, 0)[:, None])
    return np.stack(out)


def away(p, centre, up):
    """The way along the head that leads from a place on it."""
    d = p - centre
    return unit(d - up * (d * up).sum(-1, keepdims=True))


def taper(steps, tip=0.12, root=0.75, full=0.3):
    """How wide a lock is along its length."""
    t = np.linspace(0, 1, steps + 1)
    return np.minimum(mix(root, 1, step(0, full, t)), mix(1, tip, step(0.35, 1.0, t)))


def short(block, under):
    """A crop with some length on top, brushed forward and up into a loose fringe."""
    pick = np.random.default_rng(3)
    start = roots(230, 3)
    top = step(30, 85, start[:, 2])
    coat(block, lambda p: (2.4 if under else 3.4) + (0.5 if under else 7.5) * step(30, 90, p[..., 2]))

    def want(p, t):
        up = uphill(ground, p)
        fall = away(p, WHORL, up)
        side = np.sign(p[:, 1:2] - 6) * np.array((0.0, 0.5, 0.0))
        front = step(20, 80, p[:, 0])[:, None]
        return fall + np.array((0.5, 0.0, -0.1)) + side * (1 - front) + up * (0.55 * top * t)[:, None]

    paths = grow(start, away(start, WHORL, uphill(ground, start)), want, mix(20, 40, top) * pick.uniform(0.85, 1.2, len(start)), lambda p, t: 2.6 + 7.5 * step(30, 90, p[:, 2]) * (0.6 + 0.6 * t))
    if under:
        paths = pressed(paths, 3)
    for i, path in enumerate(paths):
        lock(block, path, mix(6.0, 8.6, top[i]) * taper(9), mix(2.0, 4.6, top[i]) * taper(9, 0.3) * (0.6 if under else 1), phase=pick.uniform(0, 6))


def side(block, under):
    """A gentleman's side parting: short sides, and the top swept over from it."""
    pick = np.random.default_rng(11)
    part = 40.0
    start = roots(240, 12)
    top = step(48, 70, start[:, 2]) * step(part - 90, part - 60, start[:, 1])
    coat(block, lambda p: 2.8 + (0 if under else 8.0) * step(55, 90, p[..., 2]) * (1 - np.exp(-(((p[..., 1] - part) / 5) ** 2))))

    def want(p, t):
        over = p[:, 1] < part
        across = np.where(over[:, None], (-0.25, -1.0, 0.0), (-0.75, 0.2, -0.9))
        low = step(70, 30, p[:, 2])[:, None]
        return mix(across, np.broadcast_to((-0.62, 0.0, -0.8), p.shape), low * over[:, None])

    quiff = step(10, 85, start[:, 0]) * top
    paths = grow(start, want(start, 0), want, mix(24, 58, top), lambda p, t: 2.4 + top * (6 + 7 * quiff * math.sin(math.pi * min(t * 1.2, 1))) * step(30, 70, p[:, 2]) * step(0.0, 0.25, np.full(len(p), t)), cling=0.35, hug=0.7)
    if under:
        paths = pressed(paths, 3)
    for i, path in enumerate(paths):
        lock(block, path, mix(6.5, 9.0, top[i]) * taper(9, 0.25), mix(1.9, 4.0, top[i]) * taper(9, 0.4) * (0.6 if under else 1), phase=pick.uniform(0, 6))


def stubble(thick, soft, keep=None):
    """Hair clipped so short that no lock can be told from another."""
    own = Block((-125, -100, -80), (115, 100, 130), 2.2)
    coat(own, thick, soft)
    own.add(lambda p: scalp(p) - SUNK * 1.6)
    return [molded("stubble", own, lambda at: (scalp(at) > SUNK) & (True if keep is None else keep(at)), worth=0.5)]


def buzz(block, under):
    """Clippers all over."""
    return stubble(2.6, 9.0)


def coil(root, out, down, radius, turns, long, phase, steps):
    """A curl: a path that winds round a line leaving the head and drooping."""
    t = np.linspace(0, 1, steps + 1)[:, None]
    line = root + out * long * t * (1 - 0.32 * t) + down * long * 0.55 * t**2
    a = unit(np.cross(out, (0.3, 0.5, 0.81)))
    b = np.cross(out, a)
    spin = phase + turns * math.tau * t
    size = radius * step(0, 0.3, t) * (1 - 0.25 * t)
    return line + size * (np.cos(spin) * a + np.sin(spin) * b)


def curls(block, under):
    """Loose springy curls standing off the head all round."""
    pick = np.random.default_rng(21)
    coat(block, lambda p: 3 if under else 7 + 4 * step(20, 90, p[..., 2]))
    start = roots(200, 22, lambda p: hairline(p) > 5)
    ups = uphill(ground, start)
    for root, up in zip(start, ups):
        out = unit(up + np.array((0.1, 0, 0.12)) + pick.normal(0, 0.2, 3))
        path = coil(root, out, np.array((0, 0, -1.0)), pick.uniform(6.2, 8.6), pick.uniform(1.2, 1.8), pick.uniform(27, 38), pick.uniform(0, 6.3), 13)
        if under:
            if below_seat(root) < -8:
                continue
            path = pressed(path[None], 4.4)[0]
        lock(block, path, 5.2 * taper(13, 0.5, 0.9), 4.8 * taper(13, 0.5, 0.9), k=1.0, comb=0, up=np.tile(up, (len(path), 1)))


def falling(start, part, long, lift, wave, pick, inward=0.0, steps=18):
    """Paths of hair that parts on the head and hangs, waving as it does."""
    sides = np.where(start[:, 1] > part, 1.0, -1.0)

    def want(p, t):
        hang = step(62, 18, p[:, 2])[:, None]
        over = np.stack([np.full(len(p), -0.38), sides, np.full(len(p), -0.1)], -1)
        # Hair from the front is swept back off the face.
        clear = -0.75 * step(-30, 40, p[:, 0]) * step(80, 20, p[:, 2]) + 0.1
        down = np.stack([clear, sides * 0.12, np.full(len(p), -1.0)], -1)
        curl = inward * step(0.8, 1, np.full(len(p), t))
        return mix(over, down, hang) + np.stack([np.zeros(len(p)), -sides * curl, np.zeros(len(p))], -1)

    paths = grow(start, want(start, 0), want, long, lift, steps, 0.6, 0.3, 1.0)
    t = np.linspace(0, 1, steps + 1)
    phase = pick.uniform(-0.45, 0.45, len(paths)) + start[:, 0] * 0.02
    for i, path in enumerate(paths):
        up = uphill(ground, path)
        across = unit(np.cross(np.gradient(path, axis=0), up))
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        sway = wave * step(0.12, 0.45, t) * np.sin(run * math.tau / 66 + phase[i])
        path += across * sway[:, None] + up * (0.6 * wave * step(0.2, 0.6, t) * (1 + np.sin(run * math.tau / 66 + phase[i] + 1.4)))[:, None]
    return paths


def lined(block, paths, steps, wide, thick):
    """Fills in behind locks that hang free, so that they are one body of hair and not a curtain of strings."""
    for path in paths[::2]:
        lock(block, path - uphill(ground, path) * 4.5, wide * taper(steps, 0.5, 0.9), thick * taper(steps, 0.4, 0.9), k=5, comb=0)


def gathered(paths, every, pull):
    """Locks whose ends draw together into points, as those of hanging hair do."""
    lead = paths[::every]
    near = np.linalg.norm(paths[:, None, -1] - lead[None, :, -1], axis=2).argmin(1)
    t = np.linspace(0, 1, paths.shape[1])[None, :, None]
    return paths + (lead[near] - paths) * pull * step(0.55, 1.0, t)


def long(block, under):
    """Long hair in heavy waves over the shoulders."""
    pick = np.random.default_rng(31)
    start = roots(190, 32, lambda p: hairline(p) > 4)
    coat(block, lambda p: 3 if under else 6 + 5 * step(30, 90, p[..., 2]))
    layer = pick.uniform(0, 1, len(start))
    # What starts lower down hangs less far, so that the ends lie in a soft line.
    size = 285 + (start[:, 2] + 70) * 0.93 + layer * 52 - 11 - 42 * step(0, 80, start[:, 0])
    paths = falling(start, 12.0, size, lambda p, t: 3 + layer * 6 + 3 * step(-30, -80, p[:, 2]) + 5 * step(20, 80, p[:, 2]) * step(0, 0.2, np.full(len(p), t)), 8.0, pick)
    paths = gathered(np.asarray(paths), 11, 0.62)
    if under:
        paths = pressed(paths, 5)
    lined(block, paths[:, :15], 14, 13, 5)
    for path in paths:
        lock(block, path, 11.0 * taper(18, 0.16, 0.6), (5.8 if not under else 4.6) * taper(18, 0.3, 0.6), k=1.6, comb=0.14, strands=2, phase=pick.uniform(0, 6))


def bob(block, under):
    """Straight hair cut level with the jaw, with a full fringe."""
    pick = np.random.default_rng(41)
    start = roots(230, 42, lambda p: hairline(p) > 4)
    fringe = (start[:, 0] > 38) & (np.abs(start[:, 1]) < 52) & (start[:, 2] > 50)
    coat(block, lambda p: 3 if under else 6 + 3 * step(30, 90, p[..., 2]))
    rest = start[~fringe]
    drop = np.maximum(rest[:, 2] + 70 - 16 * step(-20, -90, rest[:, 0]), 0) + np.abs(np.abs(rest[:, 1]) - 78) * 0.5
    paths = list(falling(rest, 0.0, drop, lambda p, t: 6 + 6 * step(0.1, 0.4, np.full(len(p), t)) + 3 * step(10, -60, p[:, 2]), 0.0, pick, 1.3, 12))
    front = start[fringe]
    ahead = np.stack([np.ones(len(front)), front[:, 1] * 0.012, np.full(len(front), -0.2)], -1)
    paths += list(grow(front, ahead, lambda p, t: np.stack([step(60, 40, p[:, 2]) * -0.1 + 0.5, p[:, 1] * 0.006, np.full(len(p), -1.0 - 1.5 * t)], -1), 20 + (front[:, 2] - 24) * 0.75, lambda p, t: 7 + 4 * t, 12, 0.5, 0.3, 1.0))
    paths = np.stack(paths)
    if under:
        paths = pressed(paths, 4)
    lined(block, paths, 12, 12, 4.5)
    for path in paths:
        lock(block, path, 9.5 * taper(12, 0.75, 0.7), 4.2 * taper(12, 0.6, 0.7), k=1.8, comb=0.1, phase=pick.uniform(0, 6))


def braid(block, line, size, up, twist=0.0, pitch=33.0):
    """Three strands plaited along a line."""
    line = curve(line, 60)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    ahead = unit(np.gradient(line, axis=0))
    out = np.broadcast_to(np.asarray(up, float), line.shape)
    out = unit(out - ahead * (out * ahead).sum(1, keepdims=True))
    across = np.cross(ahead, out)
    shrink = mix(1.0, 0.72, run / run[-1])
    for k in range(3):
        a = run / pitch * math.tau + twist + k * math.tau / 3
        path = line + across * (np.sin(a) * size * shrink)[:, None] + out * (np.sin(2 * a) * size * 0.45 * shrink)[:, None]
        lock(block, path, size * 0.82 * shrink, size * 0.62 * shrink, k=0.8, comb=0.12, strands=2, up=out)
    return line, ahead


def braids(block, under):
    """A centre parting and two plaits over the shoulders, each with a gold bead."""
    pick = np.random.default_rng(51)
    start = roots(210, 52, lambda p: (hairline(p) > 3) & (np.abs(p[..., 1]) > 3))
    coat(block, lambda p: (2.8 if under else 5.4) * (1 - 0.75 * np.exp(-((p[..., 1] / 3.5) ** 2))))
    gather = np.stack([np.full(len(start), -26.0), np.sign(start[:, 1]) * 74, np.full(len(start), -34.0)], -1)

    def want(p, t):
        d = gather - p
        far = np.linalg.norm(d, axis=1, keepdims=True)
        return d / np.maximum(far, 1)

    reach = np.linalg.norm(gather - start, axis=1)
    paths = grow(start, want(start, 0), want, np.minimum(reach * 0.96, 120), lambda p, t: np.full(len(p), 4.6), 10, 0.75, 0.6)
    if under:
        paths = pressed(paths, 3)
    for path in paths:
        lock(block, path, 7.5 * taper(10, 0.4, 0.8), (3.0 if not under else 2.2) * taper(10, 0.7, 0.8), k=0.9, comb=0.18, strands=2, phase=pick.uniform(0, 6))
    beads = []
    for s in (1, -1):
        line = [(-26, s * 77, -30), (-18, s * 92, -66), (12, s * 118, -104), (44, s * 130, -144), (62, s * 130, -186), (68, s * 126, -226)]
        path, ahead = braid(block, line, 10.5, (0.35, s, 0.25), s)
        end, way = path[-1], ahead[-1]
        for lean in (-0.5, 0, 0.5):
            tail = np.stack([end + way * r + np.array((0, lean, 0)) * r * 0.5 for r in (0, 9, 20, 32)])
            lock(block, tail, (6, 6.4, 5, 1.2), (5, 5.4, 4, 1), k=1.4, up=np.tile((1.0, 0.0, 0.0), (4, 1)))
        beads += ring(end + way * 1, way, 8.6, 7.4, "bead")
    return beads


def ring(at, way, radius, high, slot, sides=20):
    """A smooth band round a lock, `high` long."""
    way = unit(np.asarray(way, float))
    a = unit(np.cross(way, (0.31, 0.2, 0.93)))
    b = np.cross(way, a)
    turn = np.linspace(0, math.tau, sides, endpoint=False)
    rows = [(-0.5, 0.72), (-0.5, 0.94), (-0.3, 1.06), (0.3, 1.06), (0.5, 0.94), (0.5, 0.72)]
    points = np.concatenate([at + way * h * high + radius * r * (np.cos(turn)[:, None] * a + np.sin(turn)[:, None] * b) for h, r in rows])
    faces = []
    for k in range(len(rows) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces += [(k * sides + i, k * sides + j, (k + 1) * sides + j), (k * sides + i, (k + 1) * sides + j, (k + 1) * sides + i)]
    return [piece(slot, points, np.array(faces), worth=2)]


def mohawk(block, under):
    """A tall crest from the brow to the nape, the sides shaved close."""
    pick = np.random.default_rng(61)
    # Something for the crest to grow out of.
    coat(block, 3.0, 5.0, lambda p: np.abs(p[..., 1]) - 13)
    round_ = np.radians(np.linspace(-34, 196, 34))
    middle = np.array((-4.0, 0.0, 26.0))
    for a in round_:
        for s in (-1, 0, 1):
            way = np.array((math.cos(a), 0, math.sin(a)))
            root = onto(scalp, (middle + way * 95 + np.array((0, s * 7.5, 0)))[None])[0]
            if hairline(root) < 2:
                continue
            if under and below_seat(root) < 6:
                continue
            up = uphill(scalp, root[None])[0]
            high = (66 if s == 0 else 50) * np.interp(np.degrees(a), (-34, 25, 60, 120, 196), (0.7, 0.92, 1.0, 0.86, 0.42)) * pick.uniform(0.86, 1.14)
            if under:
                high *= 0.45
            lean = np.array((0.28 * math.sin(a) + 0.2, s * 0.1 + pick.normal(0, 0.05), 0.0)) + pick.normal(0, 0.05, 3)
            t = np.linspace(0, 1, 7)[:, None]
            path = root + (up * t + lean * t**2 * 0.5) * high
            lock(block, path, 8.2 * np.array((1.05, 1.1, 1, 0.86, 0.66, 0.4, 0.1)), 5.0 * np.array((1.4, 1.2, 1, 0.85, 0.62, 0.4, 0.14)), k=1.5, comb=0.16, phase=pick.uniform(0, 6), up=np.tile((0.0, 1.0, 0.0), (7, 1)))
    return stubble(1.9, 6.0, lambda at: np.abs(at[:, 1]) > 9)


def drawn(block, knot, under, seed, thick=3.2, line=4, most=230, close=1.0):
    """Hair combed tight from the hairline to a knot."""
    pick = np.random.default_rng(seed)
    start = roots(most, seed, lambda p: hairline(p) > line)

    def want(p, t):
        return knot - p

    reach = np.linalg.norm(knot - start, axis=1)
    paths = grow(start, want(start, 0), want, np.minimum(reach * 1.05, 130) * close, lambda p, t: np.full(len(p), 3.4 + 1.5 * t), 10, 0.8, 0.7)
    if under:
        paths = pressed(paths, 2)
    for path in paths:
        lock(block, path, 7.4 * taper(10, 0.45, 0.9), thick * taper(10, 0.8, 0.7), k=0.9, comb=0.2, strands=2, phase=pick.uniform(0, 6))


def knotted(block, at, up, radius, seed, squash=0.8, loops=6):
    """A bun: thick strands wound round and over each other."""
    pick = np.random.default_rng(seed)
    up = unit(np.asarray(up, float))
    a = unit(np.cross(up, (0.2, 1, 0.1)))
    b = np.cross(up, a)
    turn = np.array((a, b, up)).T
    block.add(lambda p: egg(p, at, (radius * 0.86, radius * 0.86, radius * squash * 0.86), turn), at - radius * 1.3, at + radius * 1.3, 1)
    for k in range(loops):
        # Each strand circles the bun on a tilted ring of its own.
        tilt, spin = math.radians(pick.uniform(8, 38)), k * math.tau / loops + pick.uniform(-0.2, 0.2)
        high = mix(-0.35, 0.62, (k + 0.5) / loops)
        s = np.linspace(0, 1, 15)
        w = spin + s * math.tau * 0.86
        flat = math.sqrt(max(1 - high * high, 0.1)) * 0.9
        ring_ = np.stack([np.cos(w) * flat, np.sin(w) * flat, high + math.tan(tilt) * 0.42 * np.sin(w - spin)], -1)
        path = at + (unit(ring_) * np.array((1, 1, squash)) * radius * 0.92) @ turn.T
        lock(block, path, radius * 0.36 * taper(14, 0.5, 0.55, 0.15), radius * 0.2 * taper(14, 0.6, 0.6, 0.15), k=0.9, comb=0.2, strands=3, phase=pick.uniform(0, 6), up=unit(path - at))


def bun(block, under):
    """Hair drawn up into a bun at the back of the crown; under a hat it is knotted at the nape."""
    knot, up = (np.array((-98.0, 0.0, -34.0)), (-1, 0, -0.35)) if under else (np.array((-66.0, 0.0, 118.0)), (-0.55, 0, 0.84))
    coat(block, 2.6)
    drawn(block, knot, under, 71)
    knotted(block, knot, up, 24.0 if under else 31.0, 72)
    if under:
        return []
    up = unit(np.array(up, float))
    return ring(knot - up * 21, up, 22.5, 8, "tie")


def topknot(block, under):
    """Shaved sides, the top tied into a small knot."""
    knot = np.array((-52.0, 0.0, 122.0))
    drawn(block, knot, under, 81, 3.8, 34, 260, 0.98)
    coat(block, 4.0, 6.0, lambda p: 36 - hairline(p))
    knotted(block, knot + (-1, 0, 7), (-0.35, 0, 0.94), 19.0, 82, 0.95, 5)
    up = unit(np.array((-0.35, 0, 0.94)))
    return ring(knot - up * 9, up, 13.5, 7, "tie") + stubble(1.9, 6.0, lambda at: hairline(at) < 46)


def afro(block, under):
    """A round, close-curled head of hair."""
    pick = np.random.default_rng(91)
    centre = np.array((-14.0, 0.0, 42.0))
    if not under:
        block.add(lambda p: smax(egg(p, centre, (112, 108, 104)), -hairline(p) * 0.8 - 6 + 0 * p[..., 0], 14))
    coat(block, lambda p: 3 if under else 14)
    start = roots(330, 92, lambda p: hairline(p) > 4)
    for root in start:
        way = unit(root - centre + pick.normal(0, 5, 3))
        out = centre + way * (np.array((112, 108, 104)) @ np.abs(way) ** 2 + pick.uniform(-1, 3)) if not under else root + uphill(scalp, root[None])[0] * 6
        if hairline(out) < 6 and not under:
            continue
        path = coil(out - way * 7, way, np.array((0, 0, 0.0)), 5.0, 1.0, 9, pick.uniform(0, 6.3), 7)
        if under:
            if below_seat(root) < -6:
                continue
            path = pressed(path[None], 5)[0]
        lock(block, path, 5.6, 5.4, k=2.0, comb=0, up=np.tile(way, (len(path), 1)))


def beard(block, under):
    """A trimmed beard along the jaw, with a moustache, combed down to a neat edge."""
    pick = np.random.default_rng(101)

    def grown(p):
        """Over 0 where the beard grows, in millimetres from its edge."""
        y, z, x = np.abs(p[..., 1]), p[..., 2], p[..., 0]
        # From the sideburn down along the cheek to the corner of the mouth, and under the jaw.
        cheek = np.interp(x, (4, 24, 48, 70, 82, 95), (4, -26, -48, -56, -56, -52)) - z
        under_ = z - np.interp(x, (0, 30, 60, 80, 95), (-66, -92, -112, -124, -126))
        back = x - 6 + 0.12 * z
        mouth = np.hypot(np.maximum(np.abs(z + 70.5) - 1.5, 0) * 1.0, np.maximum(y - 19, 0) * 0.8) - 9.5
        lip = np.hypot((z + 88) * 1.0, y * 0.45) - 5
        return np.minimum.reduce([cheek, under_, back, np.where(x > 60, np.minimum(mouth, lip + 3), 99)])

    def shape(p):
        edge = grown(p)
        chin = np.exp(-(((p[..., 0] - 84) / 22) ** 2 + ((p[..., 2] + 112) / 18) ** 2))
        deep = (4.4 + 6.5 * chin) * step(-1, 9, edge)
        return smax(head(p) - deep + 1.4 * (1 - step(-2, 3, edge)), -edge * 0.8, 2)

    block.add(shape)
    k = np.arange(1500) + 0.5
    way = np.stack([np.cos(k * 2.399963) * np.sqrt(1 - (2 * k / 1500 - 1) ** 2), np.sin(k * 2.399963) * np.sqrt(1 - (2 * k / 1500 - 1) ** 2), 2 * k / 1500 - 1], -1)
    spots = onto(head, np.array((30.0, 0, -62)) + way * 60, 0, 10)
    spots = spots[grown(spots) > 4]
    for root in spots[pick.permutation(len(spots))[:190]]:
        up = uphill(head, root[None])[0]
        down = np.array((0.15, np.sign(root[1]) * (0.7 if root[2] > -66 and root[0] > 70 else -0.12), -1.0))
        down = unit(down - up * (down @ up))
        t = np.linspace(0, 1, 5)[:, None]
        chin = math.exp(-(((root[0] - 84) / 22) ** 2 + ((root[2] + 112) / 18) ** 2))
        path = root + down * t * 15 + up * (3.2 + 6 * chin) * np.sin(t * 2.2)
        lock(block, path, 4.4 * taper(4, 0.3, 0.8), 2.4 * taper(4, 0.4, 0.8), k=1.0, comb=0.15, up=np.tile(up, (5, 1)))


# Each style with how low it hangs, for the size of the block it is cut from, and its triangles close by.
MAKERS = {
    "hair-short": (short, -80, 3400), "hair-side": (side, -80, 3400), "hair-buzz": (buzz, -80, 1100), "hair-curls": (curls, -90, 4600),
    "hair-long": (long, -255, 4600), "hair-bob": (bob, -105, 3400), "hair-braids": (braids, -262, 4600), "hair-mohawk": (mohawk, -90, 3000),
    "hair-bun": (bun, -80, 3200), "hair-topknot": (topknot, -80, 2800), "hair-afro": (afro, -90, 3600), "hair-beard": (beard, -145, 1700),
}
UNDER = "-under"
# Styles that a hat flattens, and how many triangles are left of them.
PRESSED = {"hair-short": 1500, "hair-side": 1500, "hair-curls": 2200, "hair-long": 2900, "hair-bob": 1900, "hair-braids": 3000, "hair-mohawk": 1000, "hair-bun": 1700, "hair-afro": 1800}
STYLES = {**{name: most for name, (_, _, most) in MAKERS.items()}, **{name + UNDER: most for name, most in PRESSED.items()}}
# How far above a hat's rim its hair is cut off, and how deep in the head its surface is left out.
HIDDEN, SUNK = 5.0, -0.8


def build(name):
    """The pieces of one style."""
    under = name.endswith(UNDER)
    make, low, _ = MAKERS[name.removesuffix(UNDER)]
    wide = 128 if low > -200 else 132
    block = Block((-150, -wide, low), (125, wide, 60 if under else 178), 1.5)
    more = make(block, under) or []
    if name == "hair-buzz":
        return more
    solid = head if name == "hair-beard" else scalp
    # The head fills the hair, or the space between them would be skinned as well.
    block.add(lambda p: solid(p) - SUNK * 1.6)

    def keep(at):
        seen = solid(at) > SUNK
        return seen & (below_seat(at) > -HIDDEN) if under else seen

    return [molded("curl" if "afro" in name or "curls" in name else "hair", block, keep, tangled=True), *more]
