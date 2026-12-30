// Live surf on the beaches of the city and Beach Town: each wave runs up the sand as a thin sheet with a lacy foam edge, slides back
// leaving damp sand that dries, and breaker lines roll in offshore. Waves reach the shore at an angle, so they
// arrive along the beach one stretch after another instead of all at once.
import Phaser from 'phaser';
import { tileAt } from '@byzantine-council/shared';
import { CITY_MAP } from '@byzantine-council/shared/city';
import { P } from '../beach/beachArt.js';
import { ART_SCALE } from '../game/iso.js';
import { sampleShore, type ShoreSample } from '../game/shorePaint.js';
import { SHALLOWS_BEACHES } from './cityBeach.js';
import { seafrontShorePoints, seafrontSurfSkip } from './citySeafront.js';
import { SURF, rising, runUp } from './surfWave.js';

interface Shore {
  readonly samples: readonly ShoreSample[];
  // How far out to sea each sample can be followed before another stretch of the shore is nearer.
  readonly rooms: readonly number[];
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

// How many samples along the shore, each way, may lie close enough to get in the way.
const NEIGHBOURS = 40;

function roomAt(samples: readonly ShoreSample[], i: number): number {
  const p = samples[i];
  let room = Infinity;
  if (p === undefined) return room;
  for (const q of samples.slice(Math.max(0, i - NEIGHBOURS), i + NEIGHBOURS)) {
    const ahead = p.nx * (q.x - p.x) + p.ny * (q.y - p.y);
    if (ahead > 1e-3) room = Math.min(room, ((q.x - p.x) ** 2 + (q.y - p.y) ** 2) / (2 * ahead));
  }
  return room;
}

function shore(samples: readonly ShoreSample[]): Shore {
  return {
    samples,
    rooms: samples.map((_, i) => roomAt(samples, i)),
    minX: Math.min(...samples.map((p) => p.x)),
    maxX: Math.max(...samples.map((p) => p.x)),
    minY: Math.min(...samples.map((p) => p.y)),
    maxY: Math.max(...samples.map((p) => p.y)),
  };
}

const nearPlanks = (x: number, y: number): boolean => {
  for (const dy of [-0.55, 0.55]) for (const dx of [-0.55, 0.55]) if (tileAt(CITY_MAP, Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
  return false;
};

const cityShores = (): readonly (readonly ShoreSample[])[] => [
  sampleShore(seafrontShorePoints(), { closed: false, outwardSign: -1, skipAt: seafrontSurfSkip }),
  ...SHALLOWS_BEACHES.map((b) => sampleShore(b.shore, { closed: true, skipAt: nearPlanks })),
];

/** The animated surf layer for a beach, drawn just above the ground. */
export class Surf {
  readonly #g: Phaser.GameObjects.Graphics;
  readonly #shores: readonly Shore[];
  readonly #still: boolean;
  #last = -Infinity;

  /** `shores` are the shorelines it breaks on: the city's own beaches when none are given. */
  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, depth: number, still: boolean, shores: readonly (readonly ShoreSample[])[] = cityShores()) {
    this.#g = new Phaser.GameObjects.Graphics(scene).setDepth(depth);
    layer.add(this.#g);
    this.#still = still;
    this.#shores = shores.map(shore);
  }

  /** Redraws the surf in view about 30 times a second; with reduced motion, one still moment of the cycle. */
  update(timeMs: number, view: Phaser.Geom.Rectangle): void {
    if (timeMs - this.#last < SURF.frameMs) return;
    this.#last = timeMs;
    const t = this.#still ? 2.1 : timeMs / 1000;
    const g = this.#g.clear();
    for (const s of this.#shores) {
      const a = P(s.minX - 1.5, s.maxY + 1.5);
      const b = P(s.maxX + 1.5, s.minY - 1.5);
      const c = P(s.minX - 1.5, s.minY - 1.5);
      const d = P(s.maxX + 1.5, s.maxY + 1.5);
      if (b.x < view.x || a.x > view.right || c.y > view.bottom || d.y < view.y) continue;
      this.#drawShore(g, s, t, view);
    }
  }

  setVisible(on: boolean): void {
    this.#g.setVisible(on);
  }

  #drawShore(g: Phaser.GameObjects.Graphics, { samples, rooms }: Shore, t: number, view: Phaser.Geom.Rectangle): void {
    const margin = 120;
    const inView = (p: ShoreSample): boolean => {
      const q = P(p.x, p.y);
      return q.x > view.x - margin && q.x < view.right + margin && q.y > view.y - margin && q.y < view.bottom + margin;
    };
    const phase = (p: ShoreSample): number => t / SURF.period - p.s * SURF.sweep + 0.12 * Math.sin(p.s * 0.21);
    const reach = (p: ShoreSample): number => (SURF.reach + SURF.reachSwing * (0.5 + 0.5 * Math.sin(p.s * 0.37 + 1.3))) * p.exp;
    const at = (p: ShoreSample, d: number): { x: number; y: number } => P(p.x + p.nx * d, p.y + p.ny * d);
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (a === undefined || b === undefined || a.skip || b.skip || !inView(a)) continue;
      const ua = phase(a);
      const ub = phase(b);
      const ra = runUp(ua) * reach(a);
      const rb = runUp(ub) * reach(b);
      const k = ua - Math.floor(ua);
      // Damp sand the backwash has just uncovered, darkest right behind the retreating water.
      if (!rising(ua)) {
        const dry = (k - SURF.uprush) / (1 - SURF.uprush);
        const fa = -reach(a);
        const fb = -reach(b);
        quad(g, at(a, fa), at(b, fb), at(b, -rb), at(a, -ra), 0x8a6640, 0.2 * (1 - dry));
      }
      // The thin sheet of water over the sand, clearer at its edge.
      quad(g, at(a, 0.04), at(b, 0.04), at(b, -rb), at(a, -ra), 0xb9ece6, 0.32);
      quad(g, at(a, -ra * 0.55), at(b, -rb * 0.55), at(b, -rb), at(a, -ra), 0xe6fbf7, 0.18);
      // Foam: an uneven lip along the leading edge, and behind it a lace of flecks that thins toward the sea. It is
      // bright on the way up, then breaks apart as the water slides back.
      const strength = (rising(ua) ? 1 : Math.max(0, 1 - (k - SURF.uprush) / (1 - SURF.uprush)) ** 0.7) * a.exp;
      const [ea, eb] = [ra + ragged(a.s), rb + ragged(b.s)];
      const [wa, wb] = [lip(a.s, t) * (0.4 + 0.6 * strength), lip(b.s, t) * (0.4 + 0.6 * strength)];
      quad(g, at(a, -ea), at(b, -eb), at(b, -eb + wb * 2.6), at(a, -ea + wa * 2.6), 0xf4fbf9, 0.1 + 0.22 * strength);
      quad(g, at(a, -ea), at(b, -eb), at(b, -eb + wb), at(a, -ea + wa), 0xffffff, 0.22 + 0.5 * strength);
      for (let j = 0; j < SURF.flecks; j++) {
        const n = i * SURF.flecks + j;
        const back = scatter(n + 0.5) ** 1.7;
        const seen = (0.16 + 0.55 * strength) * (1 - 0.75 * back);
        if (scatter(n + 0.2) > 0.35 + 0.65 * strength) continue;
        const f = scatter(n + 0.8);
        const d = -(ea + (eb - ea) * f) + 0.02 + back * (0.1 + 0.8 * ra);
        const from = at(a, d);
        const to = at(b, d);
        fleck(g, from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f, (0.5 + 1.1 * scatter(n + 0.3) ** 2) * ART_SCALE, seen);
      }
      // Breakers rolling in offshore ahead of the next run-up: broken lengths of crest, each with froth trailing behind it.
      const v = ua + 0.38 - Math.floor(ua + 0.38);
      const roll = Math.sin(Math.PI * v);
      const d = 0.12 + SURF.breakerFrom * (1 - v);
      const seen = roll * crest(a.s, t) * a.exp * Math.min(1, Math.max(0, ((rooms[i] ?? 0) - d) / 0.35));
      if (seen > 0.05) {
        const [da, db] = [d + 1.6 * ragged(a.s), d + 1.6 * ragged(b.s)];
        const [wa, wb] = [(0.05 + 0.06 * roll) * crest(a.s, t), (0.05 + 0.06 * roll) * crest(b.s, t)];
        quad(g, at(a, da), at(b, db), at(b, db + wb * 2.6), at(a, da + wa * 2.6), 0xe8f8f6, 0.15 * seen);
        quad(g, at(a, da), at(b, db), at(b, db + wb), at(a, da + wa), 0xfafffe, 0.2 * seen);
      }
    }
  }
}

// How far the foam's edge strays from an even curve along the shore, in tiles.
const ragged = (s: number): number => 0.022 * Math.sin(s * 5.3) + 0.016 * Math.sin(s * 11.9 + 1.7) + 0.01 * Math.sin(s * 23.1 + 0.4);

// How wide the foam's lip is, in tiles: nearly nothing in places, a curl of froth in others.
const lip = (s: number, t: number): number => 0.008 + 0.034 * Math.max(0, 0.45 + 0.4 * Math.sin(s * 1.9 + t * 0.5) + 0.35 * Math.sin(s * 6.7 - t * 0.35)) ** 1.5;

// How well a breaker shows at a point along the shore: nothing between its lengths, which drift slowly sideways.
const crest = (s: number, t: number): number => Math.max(0, 0.42 + 0.5 * Math.sin(s * 0.9 + t * 0.3) + 0.3 * Math.sin(s * 2.3 - t * 0.17 + 1.1)) / 1.22;

// The same number between 0 and 1 for the same fleck every time.
function scatter(n: number): number {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
}

function fleck(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, alpha: number): void {
  g.fillStyle(0xffffff, alpha);
  g.fillTriangle(x - r, y, x, y - r * 0.6, x + r, y);
  g.fillTriangle(x - r, y, x, y + r * 0.6, x + r, y);
}

function quad(g: Phaser.GameObjects.Graphics, a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }, color: number, alpha: number): void {
  if (alpha <= 0.01) return;
  g.fillStyle(color, alpha);
  g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
}
