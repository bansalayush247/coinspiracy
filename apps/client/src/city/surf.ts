// Live surf on the city's beaches: each wave runs up the sand as a thin sheet with a lacy foam edge, slides back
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
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function shore(samples: ShoreSample[]): Shore {
  return {
    samples,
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

/** The animated surf layer for the open city, drawn just above the ground. */
export class Surf {
  readonly #g: Phaser.GameObjects.Graphics;
  readonly #shores: readonly Shore[];
  readonly #still: boolean;
  #last = -Infinity;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, depth: number, still: boolean) {
    this.#g = new Phaser.GameObjects.Graphics(scene).setDepth(depth);
    layer.add(this.#g);
    this.#still = still;
    this.#shores = [
      shore(sampleShore(seafrontShorePoints(), { closed: false, outwardSign: -1, skipAt: seafrontSurfSkip })),
      ...SHALLOWS_BEACHES.map((b) => shore(sampleShore(b.shore, { closed: true, skipAt: nearPlanks }))),
    ];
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
      this.#drawShore(g, s.samples, t, view);
    }
  }

  setVisible(on: boolean): void {
    this.#g.setVisible(on);
  }

  #drawShore(g: Phaser.GameObjects.Graphics, samples: readonly ShoreSample[], t: number, view: Phaser.Geom.Rectangle): void {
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
      // Lacy foam along the leading edge: a soft line under a string of bubbles, bright on the way up and thinning
      // as the water slides back.
      const strength = rising(ua) ? 1 : Math.max(0, 1 - (k - SURF.uprush) / (1 - SURF.uprush)) ** 0.7;
      const lace = 0.55 + 0.45 * Math.sin(a.s * 3.1 + t * 0.9) * Math.cos(a.s * 1.7 - t * 0.6);
      const p0 = at(a, -ra);
      const p1 = at(b, -rb);
      g.lineStyle(2 * ART_SCALE, 0xffffff, (0.2 + 0.4 * strength) * lace);
      g.lineBetween(p0.x, p0.y, p1.x, p1.y);
      for (let j = 0; j < 3; j++) {
        const f = j / 3;
        const bubble = Math.sin(a.s * 11.3 + j * 2.1 + t * 1.3);
        if (bubble < -0.25) continue;
        g.fillStyle(0xffffff, (0.3 + 0.5 * strength) * (0.6 + 0.4 * bubble));
        g.fillCircle(p0.x + (p1.x - p0.x) * f, p0.y + (p1.y - p0.y) * f + 0.6 * ART_SCALE, (1.2 + 1.3 * Math.max(0, bubble) * strength) * ART_SCALE);
      }
      // A breaker rolling in offshore ahead of the next run-up, fading in and out as a soft streak.
      const v = ua + 0.38 - Math.floor(ua + 0.38);
      const roll = Math.sin(Math.PI * v);
      if (roll > 0.1) {
        const d = 0.12 + SURF.breakerFrom * (1 - v);
        const q0 = at(a, d);
        const q1 = at(b, d);
        const streak = 0.55 + 0.45 * Math.sin(a.s * 0.9 + t * 0.4);
        g.lineStyle((1.4 + 1.2 * roll) * ART_SCALE, 0xf2fbfb, 0.24 * roll * streak * a.exp);
        g.lineBetween(q0.x, q0.y, q1.x, q1.y);
      }
    }
  }
}

function quad(g: Phaser.GameObjects.Graphics, a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }, color: number, alpha: number): void {
  if (alpha <= 0.01) return;
  g.fillStyle(color, alpha);
  g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
}
