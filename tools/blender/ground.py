"""Makes the seamless ground sheets that give the city's painted ground its texture.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/ground.py -- [OUT]

A sheet covers 8 by 8 tiles seen from straight above. Middle grey leaves the colour under it as it is; lighter and darker
places are how the afternoon sun falls on slabs, grit, blades and grain, so every district keeps its own colours.
"""
import sys
from pathlib import Path

import bpy
import numpy as np

TILES, SIZE = 8, 640
TILE = SIZE // TILES
# Toward the sun over the map (east, south, up), as on the buildings.
SUN = np.array((-0.62, 0.60, 0.62)) / np.linalg.norm((-0.62, 0.60, 0.62))
OUT = Path(__file__).resolve().parents[2] / "apps" / "client" / "src" / "art" / "ground"

ys, xs = np.mgrid[0:SIZE, 0:SIZE]


def noise(seed, power=1.0, low=1, high=SIZE, stretch=(1, 1)):
    """Noise that repeats at the sheet's edges, about 0 with a spread of 1; `power` steers it from grit to clouds."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(SIZE)[:, None] * SIZE * stretch[1]
    fx = np.fft.rfftfreq(SIZE)[None, :] * SIZE * stretch[0]
    f = np.hypot(fx, fy)
    keep = (f >= low) & (f <= high)
    wave = np.fft.rfft2(rng.normal(0, 1, (SIZE, SIZE))) * np.where(keep, np.maximum(f, 1e-6) ** -power, 0)
    out = np.fft.irfft2(wave, (SIZE, SIZE))
    return (out - out.mean()) / out.std()


def lit(height):
    """How the sun falls on a surface this high, in pixels: 0 for flat ground."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    return (-dx * SUN[0] - dy * SUN[1] + SUN[2]) / np.sqrt(dx * dx + dy * dy + 1) - SUN[2]


def soft(picture, times=1):
    for _ in range(times):
        picture = (picture * 2 + np.roll(picture, 1, 0) + np.roll(picture, -1, 0) + np.roll(picture, 1, 1) + np.roll(picture, -1, 1)) / 6
    return picture


def cracks(seed, cells, thick):
    """Thin broken lines where the cells of a repeating pattern meet, fading in and out."""
    rng = np.random.default_rng(seed)
    points = rng.uniform(0, SIZE, (cells, 2))
    wx, wy = xs + noise(seed + 1, 1.4, 3, 60) * 7, ys + noise(seed + 2, 1.4, 3, 60) * 7
    first = np.full((SIZE, SIZE), 1e9)
    second = first.copy()
    for px, py in points:
        dx = np.abs((wx - px + SIZE / 2) % SIZE - SIZE / 2)
        dy = np.abs((wy - py + SIZE / 2) % SIZE - SIZE / 2)
        d = np.hypot(dx, dy)
        second = np.minimum(second, np.maximum(first, d))
        first = np.minimum(first, d)
    return np.clip(1 - (second - first) / thick, 0, 1) * np.clip(noise(seed + 3, 1.6, 1, 12) * 1.2 - 0.3, 0, 1)


def paving():
    rng = np.random.default_rng(1)
    slab = TILE // 2
    n = SIZE // slab
    ix, iy = xs // slab, ys // slab
    tone = rng.normal(0, 1, (n, n))[iy, ix]
    tilt = rng.normal(0, 0.012, (2, n, n))
    u, v = (xs % slab) - slab / 2 + 0.5, (ys % slab) - slab / 2 + 0.5
    edge = slab / 2 - np.maximum(np.abs(u), np.abs(v)) + noise(3, 0.7, 20, 200) * 0.25
    height = np.clip(edge / 4, 0, 1) * 0.9 + tilt[0][iy, ix] * u + tilt[1][iy, ix] * v + noise(4, 0.6, 40) * 0.09
    joint = np.clip((3 - edge) / 2.4, 0, 1)
    stain = np.clip(noise(5, 1.7, 1, 90), -2.2, 2.2)
    chips = np.clip(noise(6, 0.9, 30, 160) - 2.5, 0, 1)
    grey = lit(height) * 0.5 + tone * 0.022 + stain * 0.024 - joint * 0.09 - chips * 0.12 + noise(7, 0.1, 60) * 0.018 - cracks(8, 26, 1.6) * 0.2
    moss = joint * np.clip(noise(9, 1.3, 2, 40) - 0.7, 0, 1)
    # Softened, or thin joints break into dots when the sheet is laid slantwise.
    grey = soft(grey, 2)
    return tinted(grey, (moss, (-0.03, 0.01, -0.05)), (np.clip(stain - 0.8, 0, 1), (0.012, 0, -0.014)))


def asphalt():
    grit = noise(11, 0.0, 90)
    height = soft(grit) * 0.34 + noise(12, 0.8, 20) * 0.18
    pale = np.clip(noise(13, 0.0, 120) - 2.1, 0, 1)
    wear = np.clip(noise(14, 1.8, 1, 40), -2, 2)
    oil = np.clip(noise(15, 1.5, 3, 30) - 1.9, 0, 1)
    seal = cracks(16, 13, 2.6)
    grey = lit(height) * 0.36 + pale * 0.2 + wear * 0.034 - oil * 0.13 - seal * 0.24
    return tinted(grey, (np.clip(wear, 0, 2), (0.008, 0.003, -0.006)))


def turf():
    """Grass: tens of thousands of blades laid down one over the next, bright at their tips and dark between them."""
    rng = np.random.default_rng(21)
    clump = noise(22, 1.5, 2, 60)
    depth = np.full((SIZE, SIZE), -0.24)
    sheet = np.zeros((SIZE, SIZE, 3))
    count = 95000
    x, y = rng.uniform(0, SIZE, (2, count))
    way = noise(23, 1.6, 1, 10)[y.astype(int), x.astype(int)] * 0.9 + rng.normal(0, 0.8, count) - 1.2
    long = rng.uniform(4, 11, count) * (1 + 0.22 * clump[y.astype(int), x.astype(int)])
    tone = rng.normal(0, 0.05, count) + clump[y.astype(int), x.astype(int)] * 0.045
    dry = np.clip(rng.normal(-0.4, 0.8, count) + 0.35 * noise(24, 1.7, 1, 14)[y.astype(int), x.astype(int)], 0, 1.4)
    for t in np.linspace(0, 1, 12):
        px = np.round(x + np.cos(way) * long * t).astype(int) % SIZE
        py = np.round(y + np.sin(way) * long * t).astype(int) % SIZE
        light = -0.13 + 0.27 * t + tone
        depth[py, px] = light
        sheet[py, px, 0], sheet[py, px, 2] = dry * 0.05 * (0.4 + t), -dry * 0.06
    grey = soft(depth) * 0.75 + depth * 0.25 + noise(25, 1.8, 1, 9) * 0.03
    return np.clip((grey[..., None] + sheet) * 0.62 + 0.52, 0, 1)


def sand():
    swell = noise(31, 1.5, 2, 26)
    bend = noise(32, 1.8, 1, 8) * 2.6
    ripples = np.sin((ys * 13 + xs * 3) * 2 * np.pi / SIZE * 3 + bend) * np.clip(noise(33, 1.8, 1, 9) * 0.5 + 0.55, 0, 1)
    height = ripples * 0.55 + swell * 0.9 + noise(34, 0.2, 60) * 0.13
    shells = np.clip(noise(35, 0.0, 110) - 3.1, 0, 1)
    grey = lit(height) * 0.62 + noise(36, 0.0, 100) * 0.022 + swell * 0.012 + shells * 0.22 - np.clip(noise(37, 0.0, 110) - 3.0, 0, 1) * 0.2
    return tinted(grey)


def planks():
    """Boards run south, four to a tile, as the painted ones do."""
    rng = np.random.default_rng(41)
    board = TILE // 4
    i = xs // board
    n = SIZE // board
    slip = rng.integers(0, SIZE, n)[i]
    grain = noise(42, 0.7, 12, stretch=(1, 14))[(ys + slip) % SIZE, xs]
    figure = noise(43, 1.2, 3, 90, stretch=(1, 7))[(ys + slip) % SIZE, xs]
    u = (xs % board) - board / 2 + 0.5
    edge = np.clip((board / 2 - np.abs(u)) / 1.8, 0, 1)
    grey = lit(edge * 1.0 + grain * 0.12) * 0.45 + grain * 0.03 + np.sin(figure * 5) * 0.03 + rng.normal(0, 0.05, n)[i] - (1 - edge) * 0.13 + noise(44, 1.7, 1, 30) * 0.03
    return tinted(grey, (np.clip(noise(45, 1.7, 1, 20), 0, 2), (-0.01, 0.0, 0.012)))


def concrete():
    height = noise(51, 0.7, 20) * 0.2
    pits = np.clip(noise(52, 0.2, 70, 200) - 2.7, 0, 1)
    stain = np.clip(noise(53, 1.7, 1, 80), -2.4, 2.4)
    grey = lit(height) * 0.5 + stain * 0.034 - pits * 0.2 - cracks(54, 9, 1.9) * 0.26 + noise(55, 0.0, 90) * 0.02
    return tinted(grey, (np.clip(noise(56, 1.6, 2, 40) - 1.2, 0, 1), (0.05, 0.005, -0.045)))


def water():
    """Wind ripples crossing a slow swell: each one's sunny side holds the sky, and a few crests catch the sun itself."""
    bend = noise(61, 1.8, 1, 7) * 1.5
    swell = np.sin((xs * 5 + ys * 9) * 2 * np.pi / SIZE + bend) * 0.5
    ripples = noise(62, 1.7, 9, 80, stretch=(1, 2.4)) + 0.6 * noise(63, 1.6, 12, 90, stretch=(2.2, 1))
    # Sharp crests and round troughs, as wind leaves them.
    ridge = 1 - np.abs(soft(ripples)) / 1.4
    gusts = np.clip(noise(64, 1.8, 1, 9) * 0.35 + 0.8, 0.25, 1.4)
    height = swell * 1.2 + ridge * 1.5 * gusts
    slope = lit(soft(height))
    glint = np.clip(slope - 0.36, 0, 1) ** 1.3 * np.clip(noise(65, 0.6, 20, 120), 0, 2)
    grey = soft(slope * 0.24 + ridge * 0.02 * gusts + noise(66, 1.8, 1, 9) * 0.014) + glint * 0.4
    grey -= grey.mean()
    return tinted(grey, (np.clip(-slope, 0, 1), (-0.03, 0.0, 0.015)), (np.clip(slope, 0, 1), (-0.01, 0.02, 0.03)))


def tinted(grey, *tints):
    sheet = np.repeat(grey[..., None], 3, axis=2)
    for where, color in tints:
        sheet = sheet + where[..., None] * np.array(color)
    return np.clip(sheet + 0.5, 0, 1)


def save(name, sheet, out):
    image = bpy.data.images.new(name, SIZE, SIZE)
    image.colorspace_settings.name = "sRGB"
    pixels = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    # Blender counts rows from the bottom.
    pixels[..., :3] = sheet[::-1]
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = "WEBP"
    image.save(filepath=str(out / f"{name}.webp"), quality=80)


def main():
    rest = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = Path(rest[0]).resolve() if rest else OUT
    out.mkdir(parents=True, exist_ok=True)
    for make in (paving, asphalt, turf, sand, planks, concrete, water):
        save(make.__name__, make(), out)


main()
