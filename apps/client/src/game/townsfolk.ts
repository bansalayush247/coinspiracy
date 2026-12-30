// Townsfolk: decorative guardians who stroll between spots so the world never feels empty.
// Purely visual and client-side: they never touch game state and nobody can interact with them.
import Phaser from 'phaser';
import type { CitadelMap, Vec2 } from '@byzantine-council/shared';
import { findPath } from '@byzantine-council/shared/pathfinding';
import type { PersonSeen } from '../drive/around.js';
import { EVERYDAY_COSTUMES, drawCostume, type Costume } from './costumes.js';
import { drawGuardian, type Wear } from './guardianArt.js';
import { ART_SCALE, isoDepth, worldToScreen } from './iso.js';
import { seatColors } from './palette.js';
import { poseOf } from './facing.js';

const SPEED = 1.4;
const HATS = ['', '', 'hat:straw', 'hat:cap', 'hat:bucket', ''];
// How much room walkers leave someone who is busy, in tiles, how faint one already that close turns, and how fast.
const ROOM = Object.freeze({ tiles: 1.6, alpha: 0.15, ms: 180 });

interface Walker {
  readonly root: Phaser.GameObjects.Container;
  readonly body: Phaser.GameObjects.Graphics;
  readonly seat: number;
  readonly wear: Wear;
  readonly costume: Costume;
  readonly pos: { x: number; y: number };
  path: Vec2[];
  waitUntil: number;
  facing: 1 | -1;
  back: boolean;
  phase: number;
}

export class Townsfolk {
  readonly #scene: Phaser.Scene;
  readonly #map: CitadelMap;
  readonly #spots: readonly Vec2[];
  readonly #walkers: Walker[] = [];
  #visible = true;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, map: CitadelMap, spots: readonly Vec2[], count: number, private readonly depthOf: (x: number, y: number) => number = isoDepth) {
    this.#scene = scene;
    this.#map = map;
    this.#spots = spots;
    for (let i = 0; i < count; i++) {
      const start = spots[(i * 3) % spots.length] ?? { x: 15, y: 15 };
      const seat = (i * 5 + 2) % 9;
      const costume = EVERYDAY_COSTUMES[(i * 7 + 3) % EVERYDAY_COSTUMES.length] ?? {};
      const wear: Wear = { hat: costume.head === undefined ? (HATS[i % HATS.length] ?? '') : '', shades: costume.eyes === undefined && i % 4 === 3 ? 'shades:classic' : '', outfit: '' };
      const shadow = new Phaser.GameObjects.Image(scene, 6 * ART_SCALE, 2 * ART_SCALE, 'fx-shadow').setScale(0.2, 0.2).setTint(0x3b2752).setAlpha(0.4);
      const body = new Phaser.GameObjects.Graphics(scene);
      drawGuardian(body, seatColors(seat), 1, wear);
      drawCostume(body, costume, 1);
      const root = new Phaser.GameObjects.Container(scene, 0, 0, [shadow, body]);
      layer.add(root);
      this.#walkers.push({ root, body, seat, wear, costume, pos: { ...start }, path: [], waitUntil: i * 900, facing: 1, back: false, phase: i * 1.7 });
    }
  }

  setVisible(visible: boolean): void {
    this.#visible = visible;
    for (const w of this.#walkers) w.root.setVisible(visible);
  }

  // Adds where the walkers are to `out`, so traffic can stop for them.
  collectPositions(out: Vec2[]): void {
    if (this.#visible) for (const w of this.#walkers) out.push(w.pos);
  }

  /** Adds every walker to the list for the view from the driver's seat. */
  seen(out: PersonSeen[]): void {
    if (!this.#visible) return;
    for (const [i, w] of this.#walkers.entries()) out.push({ who: w, self: `walker ${String(i)}`, x: w.pos.x, y: w.pos.y, look: { robe: seatColors(w.seat), wear: w.wear, costume: w.costume }, hop: 0, down: false, name: null, accent: '' });
  }

  // Hides the walkers a viewer cannot see, such as those behind a building.
  cull(sees: (pos: Vec2) => boolean): void {
    if (!this.#visible) return;
    for (const w of this.#walkers) {
      const shown = sees(w.pos);
      if (w.root.visible !== shown) w.root.setVisible(shown);
    }
  }

  /** Walks everyone on; with someone `busy` near them they wait outside the space that one needs, or fade if already in it. */
  update(time: number, delta: number, reducedMotion: boolean, busy: Vec2 | null = null): void {
    if (!this.#visible) return;
    const dt = Math.min(delta, 50) / 1000;
    for (const w of this.#walkers) {
      if (w.path.length === 0 && time >= w.waitUntil) this.#plan(w);
      const next = w.path[0];
      let moving = false;
      const apart = busy === null ? Infinity : Math.hypot(w.pos.x - busy.x, w.pos.y - busy.y);
      const faint = apart < ROOM.tiles ? ROOM.alpha : 1;
      if (w.root.alpha !== faint) w.root.setAlpha(Math.abs(w.root.alpha - faint) < 0.03 ? faint : w.root.alpha + (faint - w.root.alpha) * Math.min(1, delta / ROOM.ms));
      const waits = busy !== null && next !== undefined && apart < ROOM.tiles + 0.2 && apart >= ROOM.tiles && Math.hypot(next.x - busy.x, next.y - busy.y) < apart;
      if (next !== undefined && !reducedMotion && !waits) {
        const dx = next.x - w.pos.x;
        const dy = next.y - w.pos.y;
        const d = Math.hypot(dx, dy);
        const step = SPEED * dt;
        if (d <= step) {
          w.pos.x = next.x;
          w.pos.y = next.y;
          w.path.shift();
          // A pause to look around at the end of a walk.
          if (w.path.length === 0) w.waitUntil = time + 2500 + Math.random() * 6000;
        } else {
          w.pos.x += (dx / d) * step;
          w.pos.y += (dy / d) * step;
          moving = true;
          const pose = poseOf(Math.atan2(dy, dx));
          if (pose.facing !== w.facing || pose.back !== w.back) {
            w.facing = pose.facing;
            w.back = pose.back;
            drawGuardian(w.body, seatColors(w.seat), w.facing, w.wear, w.back);
            drawCostume(w.body, w.costume, w.facing, w.back);
          }
        }
      }
      const s = worldToScreen(w.pos.x, w.pos.y);
      w.root.setPosition(s.x, s.y).setDepth(this.depthOf(w.pos.x, w.pos.y));
      w.body.y = moving ? Math.sin(time / 90 + w.phase) * 1.6 * ART_SCALE : 0;
    }
  }

  #plan(w: Walker): void {
    const goal = this.#spots[Math.floor(Math.random() * this.#spots.length)];
    if (goal === undefined) return;
    const result = findPath(this.#map, w.pos, goal);
    if (result.ok) w.path = [...result.value];
    else w.waitUntil = this.#scene.time.now + 2000;
  }
}
