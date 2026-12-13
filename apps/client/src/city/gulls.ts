// Gullmoor's gulls, without any drawing: they stand about on heaps and roofs, peck and look round, and go up when
// somebody walks close, to come down again somewhere quieter. Each perch holds one gull.
import type { Vec2 } from '@byzantine-council/shared';

/** Somewhere a gull can stand: in tiles, with how high it is in art pixels and the depth of whatever is under it. */
export interface Perch extends Vec2 {
  readonly z: number;
  /** The depth of the thing it stands on; left out on open ground. */
  readonly on?: number;
}

/** What a gull is doing. */
export type GullMood = 'stand' | 'peck' | 'fly';

/** One gull: where it is, which way it faces, how far its wings are raised (-1 to 1) and the perch it has claimed. */
export interface Gull {
  perch: number;
  mood: GullMood;
  x: number;
  y: number;
  z: number;
  facing: 1 | -1;
  wings: number;
  /** Seconds until it does something else. */
  wait: number;
  flight: Flight | null;
}

interface Flight {
  readonly from: { readonly x: number; readonly y: number; readonly z: number };
  readonly seconds: number;
  readonly climb: number;
  readonly bend: number;
  age: number;
}

/** How near someone may come before a gull goes up, how far off it settles again, and how fast it flies (tiles a second). */
export const GULL_TUNING = { scare: 2.2, calm: 4.5, speed: 5.4, climb: 46, wander: 0.05 } as const;

const nearest = (p: Vec2, people: readonly Vec2[]): number => people.reduce((best, q) => Math.min(best, Math.hypot(q.x - p.x, q.y - p.y)), Infinity);

/** The gulls on a set of perches. `rand` gives numbers from 0 up to 1, so a test can replay them. */
export class Flock {
  readonly gulls: readonly Gull[];

  constructor(private readonly perches: readonly Perch[], count: number, private readonly rand: () => number) {
    const free = perches.map((_, i) => i);
    this.gulls = Array.from({ length: Math.min(count, perches.length) }, () => {
      const [i = 0] = free.splice(Math.floor(rand() * free.length), 1);
      const { x, y, z } = perches[i] ?? { x: 0, y: 0, z: 0 };
      return { perch: i, mood: 'stand', x, y, z, facing: rand() < 0.5 ? 1 : -1, wings: 0, wait: rand() * 4, flight: null };
    });
  }

  /** The perch a gull stands on, or is flying to. */
  perchOf(gull: Gull): Perch {
    return this.perches[gull.perch] ?? gull;
  }

  /** Moves every gull on by `dt` seconds with `people` walking about; returns how many they scared up. */
  update(dt: number, people: readonly Vec2[]): number {
    let scared = 0;
    for (const gull of this.gulls) {
      if (gull.flight !== null) {
        this.#fly(gull, gull.flight, dt);
        continue;
      }
      if (nearest(gull, people) < GULL_TUNING.scare) {
        scared++;
        this.#takeOff(gull, people);
        continue;
      }
      gull.wait -= dt;
      if (gull.wait > 0) continue;
      if (this.rand() < GULL_TUNING.wander) {
        this.#takeOff(gull, people);
        continue;
      }
      gull.mood = gull.mood === 'stand' && this.rand() < 0.45 ? 'peck' : 'stand';
      if (gull.mood === 'stand' && this.rand() < 0.5) gull.facing = gull.facing === 1 ? -1 : 1;
      gull.wait = gull.mood === 'peck' ? 0.5 + this.rand() * 0.8 : 1.2 + this.rand() * 4;
    }
    return scared;
  }

  // Heads for a free perch well away from everyone, one of the nearest few; with nowhere quiet, the quietest there is.
  #takeOff(gull: Gull, people: readonly Vec2[]): void {
    const taken = new Set(this.gulls.map((other) => other.perch));
    const free = this.perches.flatMap((p, i) => (taken.has(i) ? [] : [{ i, p, quiet: nearest(p, people), far: Math.hypot(p.x - gull.x, p.y - gull.y) }]));
    const calm = free.filter(({ quiet, far }) => quiet >= GULL_TUNING.calm && far >= 2).sort((a, b) => a.far - b.far).slice(0, 6);
    const goal = calm[Math.floor(this.rand() * calm.length)] ?? [...free].sort((a, b) => b.quiet - a.quiet)[0];
    if (goal === undefined) {
      gull.wait = 1;
      return;
    }
    gull.perch = goal.i;
    gull.mood = 'fly';
    const across = goal.p.x - goal.p.y - gull.x + gull.y;
    if (Math.abs(across) > 0.2) gull.facing = across > 0 ? 1 : -1;
    gull.flight = { from: { x: gull.x, y: gull.y, z: gull.z }, seconds: 0.7 + goal.far / GULL_TUNING.speed, climb: GULL_TUNING.climb * (0.8 + this.rand() * 0.8), bend: (this.rand() - 0.5) * 2.4, age: 0 };
  }

  #fly(gull: Gull, flight: Flight, dt: number): void {
    flight.age += dt;
    const to = this.perches[gull.perch] ?? flight.from;
    const k = Math.min(1, flight.age / flight.seconds);
    if (k >= 1) {
      Object.assign(gull, { x: to.x, y: to.y, z: to.z, mood: 'stand', wings: 0, wait: 1 + this.rand() * 3, flight: null });
      return;
    }
    const { from } = flight;
    const ease = k * k * (3 - 2 * k);
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const length = Math.hypot(dx, dy) || 1;
    const sway = flight.bend * Math.sin(k * Math.PI);
    gull.x = from.x + dx * ease - (dy / length) * sway;
    gull.y = from.y + dy * ease + (dx / length) * sway;
    gull.z = from.z + (to.z - from.z) * ease + flight.climb * 4 * k * (1 - k);
    const working = k < 0.4 || k > 0.84;
    gull.wings = working ? Math.sin(flight.age * 17) : 0.22 + 0.1 * Math.sin(flight.age * 3);
  }
}

/** How many gulls ride the warm air high over the tip. */
export const WHEELING = 6;

/** A gull on the warm air: where it is in tiles, its height in art pixels, its wings (-1 down to 1 up) and the way it flies on screen. */
export interface WheelingGull extends Vec2 {
  readonly z: number;
  readonly beat: number;
  readonly facing: 1 | -1;
  /** Half its span, in art pixels. */
  readonly size: number;
}

/** Where the `i`th wheeling gull is, on a slow ring over the tip that drifts a little with the wind. */
export function wheelingAt(i: number, seconds: number): WheelingGull {
  const spin = i % 2 === 0 ? 1 : -1;
  const a = spin * seconds * (0.16 + i * 0.013) + i * 1.9;
  const [rx, ry] = [4.6 + i * 1.1, 3.4 + i * 0.7];
  return {
    x: 18 + Math.sin(seconds * 0.05 + i) * 3 + Math.cos(a) * rx,
    y: 16.5 + Math.cos(seconds * 0.04) * 4 + Math.sin(a) * ry,
    z: 178 + i * 17 + Math.sin(seconds * 0.6 + i) * 8,
    beat: Math.sin(seconds * 0.5 + i * 2.1) > 0.55 ? Math.sin(seconds * 10 + i) * 0.8 : 0.24 + Math.sin(seconds * 1.6 + i) * 0.08,
    facing: -spin * (Math.sin(a) * rx + Math.cos(a) * ry) >= 0 ? 1 : -1,
    size: 13.5 - i * 0.5,
  };
}
