// Turns what the client's drawings record in 3D into plain shapes for tools/blender/solids.py.
import { layPaint } from '../../apps/client/src/drive/solidBuild.js';
import { SolidPen, normalOf, type Patch, type Shape } from '../../apps/client/src/drive/solidPen.js';
import type { V3 } from '../../apps/client/src/drive/types.js';
import { TALL } from '../../apps/client/src/game/iso.js';
import { COLORS } from '../../apps/client/src/game/palette.js';

// How many sides a round thing gets, so that its rim looks round up close.
const ROUND_SIDES = 40;

/** A pen that gives drums and cones enough sides to be rendered as round. */
export class RoundPen extends SolidPen {
  override drum(x: number, y: number, z0: number, height: number, foot: number, head: number, color: number, top: number | null): void {
    const before = this.shapes.length;
    super.drum(x, y, z0, height, foot, head, color, top);
    const made = this.shapes.splice(before) as Patch[];
    const lid = top !== null && head > 1e-4 ? made.pop() : undefined;
    const at = (i: number, r: number, z: number): V3 => {
      const a = (i / ROUND_SIDES) * Math.PI * 2;
      return [x + Math.cos(a) * r, y + Math.sin(a) * r, z / TALL];
    };
    for (let i = 0; i < ROUND_SIDES; i++) {
      const like = made[Math.floor((i / ROUND_SIDES) * made.length)];
      if (like === undefined) continue;
      const feet = [at(i, foot, z0), at(i + 1, foot, z0)];
      this.shapes.push({ ...like, pts: head < 1e-4 ? [...feet, at(0, 0, z0 + height)] : [...feet, at(i + 1, head, z0 + height), at(i, head, z0 + height)] });
    }
    if (lid !== undefined) this.shapes.push({ ...lid, pts: Array.from({ length: ROUND_SIDES }, (_, i) => at(i, head, z0 + height)) });
  }
}

const channels = (c: number): readonly number[] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

// The colour before `t` of another was mixed into it.
function unmixed(c: number, from: number, t: number): number {
  const other = channels(from);
  return channels(c).reduce((sum, v, i) => sum * 256 + Math.max(0, Math.min(255, Math.round((v - (other[i] ?? 0) * t) / (1 - t)))), 0);
}

// The drawings carry their own light and shade; Blender brings real light, so it is taken off again (see `faceTone`).
function bare(color: number, n: V3): number {
  const k = (n[2] > 0 ? 0.3 : 0.5) * n[2] + (n[1] > 0 ? 0.05 : 0.22) * n[1] - (n[0] > 0 ? 0.38 : 0.1) * n[0];
  return k >= 0 ? unmixed(color, COLORS.sun, k) : unmixed(color, COLORS.shadow, -k);
}

const bright = (c: number): number => channels(c).reduce((sum, v, i) => sum + v * ([0.3, 0.59, 0.11][i] ?? 0), 0) / 255;

// Painted shadows and glints, which real light makes by itself.
const painted = ({ alpha, color }: Patch): boolean => alpha < 0.5 && (bright(color) < 0.4 || bright(color) > 0.8);

const round = (v: number): number => Math.round(v * 1e4) / 1e4;
const spot = (p: V3): number[] => p.map(round);

/** Recorded shapes as solids.py reads them: laid in their order, in their own colours, without painted light. */
export function solidsOf(shapes: readonly Shape[]): object[] {
  const out: object[] = [];
  const laying = layPaint(shapes.filter((s): s is Patch => s.kind === 'patch' && !painted(s)));
  let step = laying.next();
  while (step.done !== true) step = laying.next();
  for (const { patch, lift, color, alpha } of step.value) {
    const n = normalOf(patch.pts);
    // Windings differ, so every face is turned to look the way its wall does.
    const seen = n[0] + n[1] + n[2] * 1.2 >= 0 || patch.body ? 1 : -1;
    const made = patch.finish?.made ?? 'paint';
    out.push({
      kind: 'face',
      pts: patch.pts.map((p) => spot([p[0] + n[0] * lift * seen, p[1] + n[1] * lift * seen, p[2] + n[2] * lift * seen])),
      color: made === 'glow' ? color : bare(color, [n[0] * seen, n[1] * seen, n[2] * seen]),
      alpha: round(alpha),
      made,
      lit: patch.finish?.lit ?? false,
      glimpse: patch.finish?.glimpse ?? null,
      body: patch.body,
    });
  }
  for (const s of shapes) {
    if (s.kind === 'rod') out.push({ kind: 'rod', a: spot(s.a), b: spot(s.b), width: round(s.width), color: s.color, alpha: s.alpha });
    if (s.kind === 'sticker' && !s.halo) out.push({ kind: 'sticker', at: spot(s.at), pts: s.pts.map(([u, v]) => [round(u), round(v)]), color: s.color, alpha: s.alpha, made: s.finish?.made ?? null });
  }
  return out;
}
