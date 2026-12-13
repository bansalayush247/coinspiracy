// Smooth random fields for painting ground: the same value for the same place on every screen.

/** Keeps a value between 0 and 1. */
export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** 0 at `from`, 1 at `to`, smooth between; either may be the larger. */
export const ramp = (from: number, to: number, v: number): number => {
  const k = clamp01((v - from) / (to - from));
  return k * k * (3 - 2 * k);
};

function lattice(i: number, j: number, seed: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise between 0 and 1, about one blob to a unit. */
export function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ramp(0, 1, x - i), ramp(0, 1, y - j)];
  const top = lattice(i, j, seed) + (lattice(i + 1, j, seed) - lattice(i, j, seed)) * u;
  const low = lattice(i, j + 1, seed) + (lattice(i + 1, j + 1, seed) - lattice(i, j + 1, seed)) * u;
  return top + (low - top) * v;
}

/** Three octaves of noise, for broad drifts with ragged edges. */
export const clouds = (x: number, y: number, seed: number): number => (noise(x, y, seed) * 4 + noise(x * 2.1, y * 2.1, seed + 1) * 2 + noise(x * 4.3, y * 4.3, seed + 2)) / 7;
