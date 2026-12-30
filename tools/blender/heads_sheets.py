"""Surfaces over a grid of points, for hats and eyewear: turned crowns, brims with an edge, bands, cords, emblems.

Each keeps the lines of its grid that shape it most at every level of detail, so ribs, seams and thin bands stay whole.
Everything is in millimetres; a hat is made standing on z = 0 with its opening round the middle, and `seated` puts it on.
"""
import math

import numpy as np

import sculpt
from heads_clay import BONES, curve, mix, to_kit, turn, unit

# The opening of a hat: half its length and half its width, with some room for hair.
LONG, WIDE = 105.0, 84.5
# Where the middle of the opening is on the head, and how far its front is raised, in degrees.
SEAT_AT, SEAT_TILT = np.array((-5.5, 0.0, 31.8)), -5.1
# A row no wider than this is a single point.
POINT = 0.6


def seated(points):
    """A hat's own places as places on the head."""
    return np.asarray(points) @ turn(SEAT_TILT, "y").T + SEAT_AT


def telling(grid, count, closed):
    """Which `count` rows of a grid (rows, columns, 3) tell its shape best, the first and last among them."""
    many = len(grid)
    if count >= many:
        return np.arange(many)
    if closed:
        kept = list(range(0, many, max(many // max(count // 2, 3), 1)))[: max(count // 2, 3)]
        around = np.concatenate([grid, grid[:1]])
    else:
        kept, around = [0, many - 1], grid
    ends = kept + [many] if closed else kept
    while len(kept) < count:
        ends = sorted(ends)
        best = (-1.0, None)
        for a, b in zip(ends, ends[1:]):
            if b - a < 2:
                continue
            t = (np.arange(a + 1, b) - a)[:, None, None] / (b - a)
            off = np.linalg.norm(around[a + 1:b] - mix(around[a], around[b], t), axis=2)
            worst = off.max(1) + 1e-3 * (b - a)
            k = int(worst.argmax())
            if worst[k] > best[0]:
                best = (float(worst[k]), a + 1 + k)
        if best[1] is None:
            break
        ends.append(best[1])
        kept.append(best[1])
    return np.array(sorted(kept))


def ways(grid, closed):
    """The facing of every point of a grid."""
    if closed:
        across = np.roll(grid, -1, 1) - np.roll(grid, 1, 1)
    else:
        across = np.gradient(grid, axis=1)
    along = np.gradient(grid, axis=0)
    # Where a row has shrunk to one point its neighbours say which way it faces.
    for k, near in ((0, 1), (-1, -2)):
        if np.ptp(grid[k], axis=0).max() < POINT:
            across[k] = across[near]
            along[k] = along[near]
    way = np.cross(along, across)
    long = np.linalg.norm(way, axis=2, keepdims=True)
    way = np.where(long > 1e-9, way / np.maximum(long, 1e-9), 0)
    for k in (0, -1):
        if np.ptp(grid[k], axis=0).max() < POINT:
            way[k] = unit(way[k].mean(0))
    return way


def grid_faces(rows, columns, closed):
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(columns if closed else columns - 1), indexing="ij")
    a, b = (r * columns + c).ravel(), (r * columns + (c + 1) % columns).ravel()
    return np.concatenate([np.stack([a, a + columns, b + columns], -1), np.stack([a, b + columns, b], -1)])


def sheet(slot, grid, counts, closed=True, out=None, rows=None, columns=None, place=seated, **more):
    """A surface over a grid; `counts` is (rows, columns) for each level of detail, None where it is left out.

    It faces away from its own middle, or from the place `out`. `rows` and `columns` are lines that are always kept.
    """
    grid = np.array(grid, float)
    for k in (0, -1):
        if np.ptp(grid[k], axis=0).max() < POINT:
            grid[k] = grid[k].mean(0)
    way = ways(grid, closed)
    middle = grid.reshape(-1, 3).mean(0) if out is None else np.asarray(out, float)
    a, b, c = (grid.reshape(-1, 3)[f] - middle for f in grid_faces(*grid.shape[:2], closed).T)
    flip = np.einsum("nk,nk->", a, np.cross(b, c)) < 0
    probe = np.cross(b - a, c - a)
    agree = np.einsum("nk,nk->", probe, way.reshape(-1, 3)[grid_faces(*grid.shape[:2], closed)[:, 0]]) > 0
    way = way if agree != flip else -way
    placed = place(grid.reshape(-1, 3)).reshape(grid.shape)
    faced = unit(place(grid.reshape(-1, 3) + way.reshape(-1, 3)) - place(grid.reshape(-1, 3))).reshape(grid.shape)

    def cut(r, c):
        faces = grid_faces(len(r), len(c), closed)
        faces = faces[:, ::-1] if flip else faces
        points, facing = to_kit(placed[np.ix_(r, c)].reshape(-1, 3)), faced[np.ix_(r, c)].reshape(-1, 3)
        return sculpt.Piece(slot, points, faces, facing[faces], BONES, facings=[facing], **more)

    whole = cut(np.arange(grid.shape[0]), np.arange(grid.shape[1]))
    whole.facings = []
    across = grid.transpose(1, 0, 2)
    for count in counts:
        if count is None:
            whole.levels.append(None)
            continue
        r = telling(grid, count[0], False) if rows is None else np.asarray(rows)[telling(grid[rows], count[0], False)]
        c = telling(across, count[1], closed) if columns is None else np.asarray(columns)[telling(across[columns], count[1], closed)]
        whole.levels.append(cut(r, c))
    return whole


def oval(angles, factor=1.0, more=0.0):
    """Points round the opening, `factor` times as far out and `more` beyond that, as (n, 2)."""
    a = np.asarray(angles)
    # A head is squarer behind the ears than an egg.
    full = factor * (1 + 0.034 * np.where(np.cos(a) < 0, np.sin(2 * a) ** 2, 0))
    return np.stack([(LONG * full + more) * np.cos(a), (WIDE * full + more) * np.sin(a)], -1)


def round_(count=144):
    """Angles round a hat, from the front leftwards."""
    return np.linspace(0, math.tau, count, endpoint=False)


def profile(points, count=48):
    """A smooth outline through a few (factor, height) or (factor, more, height) points; a point given twice is a corner."""
    points = np.asarray(points, float)
    if points.shape[1] == 2:
        points = np.insert(points, 1, 0.0, axis=1)
    return curve(points, count)


def turned(outline, bend=None, sides=144):
    """A grid from an outline of (factor, more, height), turned round the opening; `bend` moves its points at the end."""
    a = round_(sides)
    grid = np.stack([np.concatenate([oval(a, f, m), np.full((sides, 1), z)], 1) for f, m, z in outline])
    if bend is not None:
        grid = bend(grid, np.broadcast_to(a, grid.shape[:2]), np.linspace(0, 1, len(grid))[:, None])
    for row in (grid[0], grid[-1]):
        across, high, _ = np.ptp(row[:, (0, 2, 1)], axis=0)
        assert across > POINT or high < POINT, "the top of a crown is torn open"
    return grid


def brim(inner, outer, thick, height, sides=144, rows=16, roll=0.0):
    """A brim with an upper and a lower side: `outer(angle)` is how far its edge is from the opening, in millimetres, and
    `height(angle, t)` how high it lies on its way out there. `roll` curls its edge up over that many millimetres."""
    a = round_(sides)
    far = np.broadcast_to(outer(a), a.shape)
    t = np.concatenate([np.linspace(0, 0.9, rows - 4), np.array((0.95, 0.985, 0.998, 1.0))])
    upper, lower = [], []
    for k in t:
        reach = inner + far * k
        lift = roll * max(0.0, (k - 0.72) / 0.28) ** 1.8 if roll else 0.0
        z = height(a, k) + lift
        # The edge is rounded.
        half = thick / 2 * math.sqrt(max(1 - max(0.0, (k - 0.94) / 0.06) ** 2, 0.02))
        flat = oval(a, 1.0, 0.0) + unit(oval(a)) * reach[:, None]
        upper.append(np.concatenate([flat, (z + half)[:, None]], 1))
        lower.append(np.concatenate([flat, (z - half)[:, None]], 1))
    return np.stack(upper + lower[::-1])


def cord(path, radius, sides=8, closed=False, flat=1.0, up=(0, 0, 1), twist=0.0, strands=0):
    """A round cord along a path, or a flat ribbon if `flat` is not 1; rows go along it. `strands` makes it a rope."""
    path = np.asarray(path, float)
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    ahead = unit(ahead)
    up = np.broadcast_to(np.asarray(up, float), path.shape)
    # A cord that runs straight up has no side that is up.
    up = np.where(np.abs((up * ahead).sum(1, keepdims=True)) > 0.97 * np.linalg.norm(up, axis=1, keepdims=True), (1.0, 0.02, 0.0), up)
    out = unit(up - ahead * (up * ahead).sum(1, keepdims=True))
    side = np.cross(ahead, out)
    size = np.broadcast_to(np.asarray(radius, float), len(path))[:, None, None]
    a = np.linspace(0, math.tau, sides, endpoint=False)[None, :, None]
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])[:, None, None]
    if strands:
        size = size * (1 + 0.2 * np.abs(np.sin(strands * (a + run * twist) / 2)))
    grid = path[:, None] + size * (np.cos(a) * side[:, None] + np.sin(a) * out[:, None] * flat)
    return np.concatenate([grid, grid[:1]]) if closed else grid


def capped(grid):
    """A cord with its ends closed."""
    first, last = grid[0].mean(0), grid[-1].mean(0)
    return np.concatenate([np.broadcast_to(first, (1, *grid.shape[1:])), grid, np.broadcast_to(last, (1, *grid.shape[1:]))])


def plate(outline, deep, frame, round_edge=0.8, bend=0.0):
    """An emblem cut to an outline of (across, up) points and `deep` thick. `frame` is its middle, the way it faces and the
    way up; `bend` curves it round a crown of that radius."""
    at, face, up = (np.asarray(v, float) for v in frame)
    face = unit(face)
    up = unit(up - face * (up @ face))
    side = np.cross(up, face)
    outline = np.asarray(outline, float)
    middle = outline.mean(0)
    rows = [(1.0, -2.0), (1.0, deep * 0.55), (1.0 - round_edge * 0.05, deep * 0.9), (1.0 - round_edge * 0.12, deep), (0.0, deep)]
    out = []
    for shrink, high in rows:
        flat = middle + (outline - middle) * shrink
        back = flat[:, :1] ** 2 / (2 * bend) if bend else 0.0
        out.append(at + side * flat[:, :1] + up * flat[:, 1:] + face * (high - back))
    return np.stack(out)


def regular(count, radius, start=0.0, inner=None):
    """The corners of a regular shape, or of a star if `inner` is given, with points between them."""
    corners = []
    for k in range(count):
        a = start + k * math.tau / count
        corners.append((radius * math.sin(a), radius * math.cos(a)))
        if inner is not None:
            a += math.pi / count
            corners.append((inner * math.sin(a), inner * math.cos(a)))
    corners = np.array(corners)
    return np.concatenate([mix(p, q, np.linspace(0, 1, 4, endpoint=False)[:, None]) for p, q in zip(corners, np.roll(corners, -1, 0))])


def bow(at, face, up, size, slot, counts=((9, 10), (5, 6), None), place=seated):
    """A flat ribbon bow with a knot."""
    at, face, up = (np.asarray(v, float) for v in (at, face, up))
    face = unit(face)
    up = unit(up - face * (up @ face))
    side = np.cross(up, face)
    parts = []
    for s in (1, -1):
        line = np.stack([at + side * s * size * x + up * size * y + face * size * z for x, y, z in ((0, 0, 0.12), (0.5, 0.16, 0.26), (1.05, 0.2, 0.18), (1.12, -0.02, 0.1), (0.6, -0.12, 0.05), (0, -0.05, 0.05))])
        parts.append(sheet(slot, capped(cord(curve(line, 18), size * 0.3 * np.interp(np.linspace(0, 1, 18), (0, 0.3, 0.7, 1), (0.6, 1.15, 1.15, 0.6)), 10, flat=0.16, up=face)), counts, place=place))
    knot = np.stack([at + up * size * y + face * size * 0.22 for y in (-0.34, -0.2, 0, 0.2, 0.34)])
    parts.append(sheet(slot, capped(cord(knot, size * np.array((0.12, 0.2, 0.22, 0.2, 0.12)), 10, up=face)), ((7, 8), (5, 5), None), place=place))
    return parts
