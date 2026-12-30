// The wake a moving ship leaves on the water, laid along the path it actually sailed: a churned wash behind the stern that
// spreads, breaks up into threads and fades, over water still pale with air, and the soft waves of the V to either side.
import type { Vec2 } from '@byzantine-council/shared';
import { FOAM_STAGES } from '../game/foamPaint.js';
import type { FoamPieces } from '../game/seaFoam.js';
import { WAKE, wakeLength, wakeMarks } from './wakePath.js';

// Tiles between patches and waves, sizes as shares of the ship's beam, and how strong each part is at its freshest.
const WASH = { gap: 0.24, across: 1.05, spread: 0.9, wander: 0.2, alpha: 0.78, stage: 0.8 } as const;
const HAZE = { gap: 0.34, across: 1.5, spread: 1.2, alpha: 0.7, tint: 0xa4dfe4 } as const;
const ARMS = { gap: 0.36, long: 1.15, longer: 0.9, thick: 26, thicker: 16, alpha: 0.85, foamy: 0.45 } as const;
// How far under the hull the wake begins, so no new patch is ever seen to appear.
const UNDER = 0.4;
// Small boats, and sailboats most of all, beat less air into the water: how strong the foam is for each tile of beam.
const BY_BEAM = { least: 0.45, each: 0.95 } as const;

const hash = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};
const pickOf = (id: number, salt: number): number => Math.floor(hash(id + salt) * 64);

/** Lays one ship's wake; `path` starts at the ship's middle and runs back through where it has been. */
export function layWake(pieces: FoamPieces, path: readonly Vec2[], beam: number, length: number): void {
  const total = wakeLength(length);
  const power = Math.min(1, Math.max(BY_BEAM.least, beam * BY_BEAM.each));
  for (const m of wakeMarks(path, length, HAZE.gap, UNDER)) {
    const k = Math.max(0, m.behind / total);
    pieces.patch('smoke', pickOf(m.id, 0.31), m, beam * (HAZE.across + HAZE.spread * k), HAZE.alpha * power * (1 - k) ** 1.3, 0, HAZE.tint);
  }
  for (const m of wakeMarks(path, length, ARMS.gap, 0)) {
    const k = m.behind / total;
    const out = beam * 0.45 + m.behind * WAKE.spread;
    // The waves rise out of the hull's side and sink again at the far end.
    const alpha = ARMS.alpha * Math.min(1, k * 6) * (1 - k) ** 0.8;
    for (const side of [-1, 1]) {
      const at = { x: m.x - m.dy * side * out, y: m.y + m.dx * side * out };
      const slant = side * WAKE.spread * (1 + 0.5 * hash(m.id * 1.7 + side));
      const lie = { x: m.dx - m.dy * slant, y: m.dy + m.dx * slant };
      const size = beam ** 0.5;
      pieces.wave(k < ARMS.foamy ? 'crest' : 'ripple', pickOf(m.id, side), at, lie, (ARMS.long + ARMS.longer * k) * size, (ARMS.thick + ARMS.thicker * k) * size, alpha);
    }
  }
  for (const m of wakeMarks(path, length, WASH.gap, UNDER)) {
    const k = Math.max(0, m.behind / total);
    const aside = (hash(m.id * 3.1) - 0.5) * 2 * WASH.wander * beam * (0.6 + k);
    const at = { x: m.x - m.dy * aside, y: m.y + m.dx * aside };
    const size = beam * (WASH.across + WASH.spread * k) * (0.85 + 0.3 * hash(m.id * 5.3));
    pieces.patch('wash', pickOf(m.id, 0.77), at, size, WASH.alpha * power * (1 - k) ** 1.3, WASH.stage + k * (FOAM_STAGES - WASH.stage));
  }
}
