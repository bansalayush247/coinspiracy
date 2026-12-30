"""Bark that repeats without a seam: heights worked out on a square whose edges meet, then coloured and lit from a grey sky."""
import math

import numpy as np


def cloudiness(rng, n, fall=1.6, busy=(1.0, 1.0), least=0.0, most=1e9):
    """Seamless noise about 0, as `busy` across and up as asked, from waves within a range of cycles."""
    fy, fx = np.fft.fftfreq(n)[:, None] * n, np.fft.fftfreq(n)[None, :] * n
    k = np.hypot(fx / busy[0], fy / busy[1])
    weight = np.where((k > max(least, 0.5)) & (k < most), np.maximum(k, 1) ** -fall, 0)
    out = np.fft.ifft2(np.fft.fft2(rng.normal(0, 1, (n, n))) * weight).real
    return out / (out.std() + 1e-9)


def soft(field, radius):
    """A field blurred without a seam."""
    n = len(field)
    k = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None, :])
    return np.fft.ifft2(np.fft.fft2(field) * np.exp(-2 * (math.pi * k * radius) ** 2)).real


def scattered(rng, count, tall):
    """Points spread evenly over the square, the room round each `tall` times as high as it is wide."""
    points = [rng.uniform(0, 1, 2)]
    while len(points) < count:
        tries = rng.uniform(0, 1, (14, 2))
        off = np.abs(tries[:, None] - np.array(points)[None])
        off = np.minimum(off, 1 - off)
        points.append(tries[np.hypot(off[..., 0], off[..., 1] / tall).min(1).argmax()])
    return np.array(points)


def plates(rng, n, count, tall, warp):
    """Cells round scattered points: how far each place is from the crack round its plate, and a number for the plate."""
    points = scattered(rng, count, tall)
    tiled = np.concatenate([points + (i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    names = np.tile(np.arange(count), 9)
    y, x = np.mgrid[0:n, 0:n] / n
    x, y = x + warp[0], y + warp[1]
    edge, own = np.empty(n * n), np.empty(n * n, int)
    spots = np.stack([x.ravel(), y.ravel()], -1)
    for start in range(0, n * n, 8192):
        off = spots[start:start + 8192, None] - tiled[None]
        far = np.hypot(off[..., 0] * math.sqrt(count * tall), off[..., 1] * math.sqrt(count / tall))
        two = np.argpartition(far, 1, axis=1)[:, :2]
        a, b = np.take_along_axis(far, two, 1).T
        swap = a > b
        edge[start:start + 8192] = np.abs(b - a)
        own[start:start + 8192] = names[np.where(swap, two[:, 1], two[:, 0])]
    return edge.reshape(n, n), rng.uniform(0, 1, count)[own].reshape(n, n)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def between(colors, t):
    """Colours along a row of 0xRRGGBB ones, 0 to 1."""
    row = np.array([[(c >> s) & 255 for s in (16, 8, 0)] for c in colors], float) / 255
    at = np.clip(t, 0, 1) * (len(colors) - 1)
    k = np.clip(at.astype(int), 0, len(colors) - 2)
    f = (at - k)[..., None]
    return row[k] * (1 - f) + row[k + 1] * f


def lit(color, height, depth, least=0.3):
    """Colours under an even sky: dark in the cracks, a little lighter where the bark looks up."""
    hollow = np.clip(1 + (height - soft(height, 7)) * 0.55 + (height - soft(height, 24)) * 0.35, least, 1.28)
    up = np.gradient(height, axis=0) * depth
    out = color * (hollow * np.clip(1 + up, 0.72, 1.3))[..., None]
    return np.concatenate([np.clip(out, 0, 1), np.ones((*height.shape, 1))], -1).astype(np.float32)


def broad(n):
    """Oak-like bark: long ridges that split and join, deep cracks between them, cross cracks and grey lichen."""
    rng = np.random.default_rng(5)
    rough = cloudiness(rng, n, 1.3, (1, 0.5), 8)
    warp = (cloudiness(rng, n, 2.2, (1, 0.7)) * 0.013 + rough * 0.0032, cloudiness(rng, n, 2.0) * 0.03)
    edge, own = plates(rng, n, 46, 6.0, warp)
    small, piece = plates(rng, n, 300, 1.5, (warp[0] * 0.6, warp[1] * 0.3 + rough * 0.004))
    fibre = cloudiness(rng, n, 1.0, (1, 0.14), 8)
    grit = cloudiness(rng, n, 0.6, (1, 0.6), 30)
    wide = 0.2 + 0.1 * cloudiness(rng, n, 1.8)
    ridge = step(0.02, 0.5, edge - 0.45 * np.clip(wide - 0.2, -0.1, 0.25) + 0.02 * fibre)
    crossing = (1 - step(0.02, 0.2, small)) * step(0.3, 0.9, ridge)
    height = ridge * (0.85 + 0.3 * own + 0.25 * (piece - 0.5)) - 0.36 * crossing + 0.09 * fibre + 0.06 * grit
    tone = 0.02 + 0.62 * ridge + 0.18 * (own - 0.5) + 0.16 * (piece - 0.5) * ridge - 0.22 * crossing + 0.06 * fibre + 0.05 * grit
    color = between((0x3F352B, 0x6A5D4F, 0x8B7E6E, 0xA79A88), tone + 0.05)
    moss = np.clip(step(0.9, 2.1, cloudiness(rng, n, 1.6, (1, 0.6), 2) + 0.3 * grit) * step(0.5, 0.9, ridge) * 0.6, 0, 1)[..., None]
    return lit(color * (1 - moss) + between((0x84896E, 0xAAAC97), piece) * moss, height, 1.2, 0.5)


def birch(n):
    """White papery bark, faintly banded grey and rose, with dark dashes across it and a few black scars."""
    rng = np.random.default_rng(6)
    bands = cloudiness(rng, n, 1.5, (0.2, 1), 6)
    fine = cloudiness(rng, n, 1.0, (0.12, 1), 60)
    cloud = cloudiness(rng, n, 2.0)
    color = between((0xBFAF9F, 0xDAD3C8, 0xE9E5DC, 0xF1EEE7), 0.66 + 0.1 * bands + 0.03 * fine + 0.08 * cloud)
    height = 0.1 * bands + 0.05 * fine
    y, x = np.mgrid[0:n, 0:n].astype(float)
    dark, ragged = np.zeros((n, n)), cloudiness(rng, n, 1.0, (1, 0.5), 14)
    for i in range(170):
        cx, cy = rng.uniform(0, n, 2)
        scar = i < 4
        w, h = (rng.uniform(34, 62), rng.uniform(13, 24)) if scar else (rng.uniform(4, 34) * rng.uniform(0.4, 1), rng.uniform(0.9, 2.3))
        dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
        dy = dy + (-np.abs(dx) * 0.42 if scar else 0.004 * dx * dx / w)
        off = np.hypot(dx / w, dy / h) + (0.13 if scar else 0.2) * ragged
        dark = np.maximum(dark, (1 - step(0.6, 1.1, off)) * (0.95 if scar else rng.uniform(0.4, 0.85)))
        if scar:
            height += 0.14 * np.exp(-((off - 1.3) ** 2) * 9)
    color = color * (1 - dark[..., None]) + between((0x26211F, 0x5A4A40), 0.35 + 0.2 * ragged) * dark[..., None]
    peel = step(1.5, 2.2, cloudiness(rng, n, 1.3, (0.2, 1), 12))[..., None] * 0.45
    return lit(color * (1 - peel) + np.array((0.76, 0.6, 0.48)) * peel, height - 0.4 * dark, 0.8)


def pine(n):
    """Scaly plates, thick and red-brown, flaking in layers like a jigsaw, with dark furrows round them."""
    rng = np.random.default_rng(8)
    rough = cloudiness(rng, n, 1.3, least=9)
    warp = (cloudiness(rng, n, 2.0) * 0.016 + rough * 0.004, cloudiness(rng, n, 2.0) * 0.02 + rough * 0.004)
    edge, own = plates(rng, n, 30, 2.7, warp)
    ridge = step(0.03, 0.22, edge + 0.03 * rough)
    leaf = 3.4 * step(0.05, 0.95, edge) + 0.85 * cloudiness(rng, n, 1.7, (1, 0.6), 4) + 2.0 * own
    level, part = np.floor(leaf), leaf % 1
    lip = step(0.0, 0.1, part)
    grit = cloudiness(rng, n, 0.7, (1, 0.5), 24)
    height = ridge * (0.55 + 0.42 * (level + lip)) + 0.05 * grit
    shade = np.sin(level * 12.9 + own * 40) * 0.5
    tone = 0.05 + ridge * (0.44 + 0.2 * shade + 0.1 * lip) + 0.05 * grit
    color = between((0x231A15, 0x574034, 0x846657, 0xAB9382), tone)
    grey = np.clip(step(-0.4, 1.4, cloudiness(rng, n, 1.8, least=2)) * ridge * 0.6, 0, 1)[..., None]
    return lit(color * (1 - grey) + between((0x5F5249, 0x8D8075, 0xA99C90), tone) * grey, height, 1.3)


def palm(n):
    """A palm's trunk: a scar right round it for every leaf it dropped, over fine upright fibres."""
    rng = np.random.default_rng(9)
    y, x = np.mgrid[0:n, 0:n] / n
    rings = 6
    wave = 0.012 * cloudiness(rng, n, 2.4, (1, 0.2), 1, 14) + 0.012 * np.sin(math.tau * (2 * x + 0.1)) + 0.004 * cloudiness(rng, n, 1.2, (1, 0.4), 12)
    at = (y + wave) * rings
    which, part = np.floor(at).astype(int) % rings, at % 1
    own = rng.uniform(0, 1, rings)[which]
    fibre = cloudiness(rng, n, 0.9, (1, 0.07), 14)
    splits = step(1.3, 2.4, cloudiness(rng, n, 1.0, (1, 0.12), 10))
    scar = 1 - step(0.0, 0.13, part)
    lip = np.exp(-(((part - 0.2) / 0.1) ** 2))
    height = 0.5 * lip - 0.7 * scar + 0.1 * fibre - 0.4 * splits + 0.25 * (1 - part)
    tone = 0.5 + 0.2 * lip - 0.42 * scar + 0.08 * fibre - 0.22 * splits + 0.14 * (own - 0.5) + 0.07 * cloudiness(rng, n, 1.8)
    return lit(between((0x3A2E26, 0x75644F, 0x9C8B74, 0xBFB19B), tone), height, 1.5)


BARKS = {"bark-broad": broad, "bark-birch": birch, "bark-pine": pine, "bark-palm": palm}
