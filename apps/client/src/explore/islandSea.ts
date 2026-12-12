// The sea around an explorer island, alive: drifting wave crests, foam surging up the beach on the camera's side, a
// sailboat far out, gulls overhead, now and then a fish jumping, and a lighthouse beam turning where there is one.
import Phaser from 'phaser';
import { ART_SCALE } from '../game/iso.js';
import { quality } from '../game/quality.js';
import { BANK, ISLAND_THEMES, LIGHTHOUSE_LAMP, coastScale, facesCamera, islandProps, islandSpot, lighten, p, shorePoint, type Point } from './islandArt.js';
import type { PreviewIslandId } from './islandObjectives.js';

type G = Phaser.GameObjects.Graphics;

const S = ART_SCALE;
const FRAME_MS = 33;
const FOAM_SEGMENTS = 128;
const BOX = { x0: -18, x1: 58, y0: -16, y1: 56 };
const DRIFT = { x: 0.16, y: 0.08 };
const BOAT_LAP_MS = 240_000;
const JUMP_MS = 900;

interface Crest {
  x: number;
  y: number;
  phase: number;
  size: number;
}

interface Jump {
  readonly x: number;
  readonly y: number;
  readonly dir: number;
  readonly start: number;
}

const inside = (x: number, y: number, k: number): boolean => {
  const a = Math.atan2((y - 20) / 13, (x - 20) / 16.4);
  const edge = islandSpot(a, coastScale(a) * k);
  return Math.hypot(x - 20, y - 20) < Math.hypot(edge.x - 20, edge.y - 20);
};

/** The moving sea around one explorer island; call `update` every frame. */
export class IslandSea {
  readonly #waves: G;
  readonly #boat: G;
  readonly #foam: G;
  readonly #sky: G;
  readonly #beam: G | null;
  readonly #lamp: Point | null;
  readonly #crests: Crest[] = [];
  readonly #light: number;
  readonly #still: boolean;
  #jump: Jump | null = null;
  #nextJump = 2_500;
  #drawnAt = Number.NEGATIVE_INFINITY;

  constructor(scene: Phaser.Scene, island: PreviewIslandId, reduced: boolean) {
    this.#still = reduced;
    this.#light = lighten(ISLAND_THEMES[island].sea, 40);
    this.#waves = scene.add.graphics().setDepth(-10);
    this.#boat = scene.add.graphics().setDepth(-8);
    this.#foam = scene.add.graphics().setDepth(1);
    this.#sky = scene.add.graphics().setDepth(150);
    const tower = islandProps(island).find((prop) => prop.kind === 'lighthouse');
    this.#lamp = tower === undefined ? null : p(tower.x, tower.y, LIGHTHOUSE_LAMP);
    this.#beam = tower === undefined ? null : scene.add.graphics().setDepth(30);
    const count = quality.current === 'low' ? 90 : 180;
    for (let i = 0; i < count * 3 && this.#crests.length < count; i++) {
      const x = BOX.x0 + Math.random() * (BOX.x1 - BOX.x0);
      const y = BOX.y0 + Math.random() * (BOX.y1 - BOX.y0);
      if (inside(x, y, 1.05)) continue;
      this.#crests.push({ x, y, phase: Math.random() * Math.PI * 2, size: 0.6 + Math.random() * 0.7 });
    }
    this.#draw(0, 0);
  }

  /** Moves and redraws the sea at most every frame budget; does nothing under reduced motion. */
  update(time: number): void {
    if (this.#still || time - this.#drawnAt < FRAME_MS) return;
    const dt = Number.isFinite(this.#drawnAt) ? Math.min(0.1, (time - this.#drawnAt) / 1000) : 0;
    this.#drawnAt = time;
    this.#draw(time, dt);
  }

  #draw(time: number, dt: number): void {
    const t = time / 1000;
    this.#drawWaves(t, dt);
    this.#drawFoam(t);
    this.#boat.clear();
    this.#drawBoat(time);
    this.#drawJump(time);
    this.#drawGulls(t);
    this.#drawBeam(t);
  }

  // Short curling crests drifting with the wind, a dark trough under each and a fleck of white at the top.
  #drawWaves(t: number, dt: number): void {
    const g = this.#waves;
    g.clear();
    for (const c of this.#crests) {
      c.x += DRIFT.x * dt;
      c.y += DRIFT.y * dt;
      if (c.x > BOX.x1) c.x -= BOX.x1 - BOX.x0;
      if (c.y > BOX.y1) c.y -= BOX.y1 - BOX.y0;
      const at = p(c.x, c.y, -BANK);
      const lift = this.#still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 1.5 + c.phase);
      const len = 26 * S * c.size;
      g.lineStyle(1.6 * S * c.size, this.#light, 0.08 + 0.16 * lift);
      g.beginPath();
      g.moveTo(at.x - len / 2, at.y + 1.5 * S);
      g.lineTo(at.x - len * 0.18, at.y - 1.2 * S * lift);
      g.lineTo(at.x + len * 0.2, at.y - 0.6 * S * lift);
      g.lineTo(at.x + len / 2, at.y + 1.8 * S);
      g.strokePath();
      if (lift > 0.82) {
        g.lineStyle(1.2 * S, 0xf6fcfc, (lift - 0.82) * 2.5);
        g.lineBetween(at.x - len * 0.18, at.y - 1.2 * S * lift, at.x + len * 0.08, at.y - 0.8 * S);
      }
    }
  }

  // Foam running up and back down the camera-facing beach, in phases that travel along the shore.
  #drawFoam(t: number): void {
    const g = this.#foam;
    g.clear();
    for (let i = 0; i < FOAM_SEGMENTS; i++) {
      const a0 = (i / FOAM_SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / FOAM_SEGMENTS) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      if (!facesCamera(mid)) continue;
      const surge = this.#still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.1 - mid * 9);
      const k = 1.004 + 0.018 * surge;
      const w0 = shorePoint(a0, k + 0.02);
      const w1 = shorePoint(a1, k + 0.02);
      g.lineStyle(6 * S, 0xdff5f5, 0.14 + 0.12 * surge);
      g.lineBetween(w0.x, w0.y, w1.x, w1.y);
      const f0 = shorePoint(a0, k);
      const f1 = shorePoint(a1, k);
      g.lineStyle(2.6 * S, 0xf6fcfc, 0.45 + 0.4 * surge);
      g.lineBetween(f0.x, f0.y, f1.x, f1.y);
      if (surge > 0.86 && i % 3 === 0) {
        g.fillStyle(0xffffff, 0.8);
        g.fillCircle(f0.x, f0.y - 2 * S, 1.6 * S);
      }
    }
  }

  // A small sailboat on a slow lap far offshore, hidden by the island as it passes behind.
  #drawBoat(time: number): void {
    const g = this.#boat;
    const angle = this.#still ? 0.9 : 0.9 + (time / BOAT_LAP_MS) * Math.PI * 2;
    const here = islandSpot(angle, 1.8);
    const ahead = islandSpot(angle + 0.01, 1.8);
    const at = p(here.x, here.y, -BANK);
    const next = p(ahead.x, ahead.y, -BANK);
    const len = Math.hypot(next.x - at.x, next.y - at.y) || 1;
    const dx = (next.x - at.x) / len;
    const dy = (next.y - at.y) / len;
    g.lineStyle(1.6 * S, 0xf4fbfb, 0.35);
    g.lineBetween(at.x - dx * 14 * S, at.y - dy * 14 * S, at.x - dx * 44 * S - dy * 10 * S, at.y - dy * 44 * S + dx * 6 * S);
    g.lineBetween(at.x - dx * 14 * S, at.y - dy * 14 * S, at.x - dx * 44 * S + dy * 10 * S, at.y - dy * 44 * S - dx * 6 * S);
    g.fillStyle(0xf6f2ea, 1);
    g.fillTriangle(at.x + dx * 17 * S, at.y + dy * 17 * S, at.x - dx * 14 * S - dy * 5 * S, at.y - dy * 14 * S + dx * 3 * S, at.x - dx * 14 * S + dy * 5 * S, at.y - dy * 14 * S - dx * 3 * S);
    g.fillStyle(0x7a4a3a, 1);
    g.fillTriangle(at.x - dx * 14 * S - dy * 5 * S, at.y - dy * 14 * S + dx * 3 * S, at.x - dx * 14 * S + dy * 5 * S, at.y - dy * 14 * S - dx * 3 * S, at.x + dx * 10 * S, at.y + dy * 10 * S + 2 * S);
    g.lineStyle(1.2 * S, 0x4a3a30, 1);
    g.lineBetween(at.x, at.y, at.x, at.y - 36 * S);
    g.fillStyle(0xfffaf0, 1);
    g.fillTriangle(at.x + 1 * S, at.y - 3 * S, at.x + 1 * S, at.y - 36 * S, at.x - dx * 16 * S, at.y - dy * 16 * S - 4 * S);
    g.fillStyle(0xe0574b, 1);
    g.fillTriangle(at.x + 2 * S, at.y - 6 * S, at.x + 2 * S, at.y - 30 * S, at.x + dx * 14 * S, at.y + dy * 14 * S - 5 * S);
  }

  // Now and then a fish leaps out of the sea in front of the island, with a splash where it leaves and lands.
  #drawJump(time: number): void {
    if (this.#still || quality.current === 'low') return;
    if (this.#jump === null && time >= this.#nextJump) {
      let a = Math.random() * Math.PI * 2;
      for (let tries = 0; tries < 8 && !facesCamera(a); tries++) a = Math.random() * Math.PI * 2;
      const spot = islandSpot(a, coastScale(a) * (1.12 + Math.random() * 0.4));
      this.#jump = { x: spot.x, y: spot.y, dir: Math.random() < 0.5 ? -1 : 1, start: time };
    }
    const jump = this.#jump;
    if (jump === null) return;
    const u = (time - jump.start) / JUMP_MS;
    if (u >= 1.4) {
      this.#jump = null;
      this.#nextJump = time + 2_500 + Math.random() * 4_000;
      return;
    }
    const g = this.#boat;
    const at = p(jump.x, jump.y, -BANK);
    const splash = (x: number, age: number): void => {
      if (age < 0 || age > 0.5) return;
      g.lineStyle(1.6 * S, 0xf4fbfb, 0.8 * (1 - age / 0.5));
      g.strokeEllipse(x, at.y, (8 + age * 40) * S, (3 + age * 14) * S);
    };
    splash(at.x - jump.dir * 25 * S, u);
    splash(at.x + jump.dir * 25 * S, u - 0.9);
    if (u > 1) return;
    const fx = at.x + jump.dir * (u - 0.5) * 50 * S;
    const fy = at.y - Math.sin(u * Math.PI) * 34 * S;
    const tilt = Math.cos(u * Math.PI) * 4 * S;
    g.fillStyle(0xcfe3ee, 1);
    g.fillEllipse(fx, fy, 11 * S, 4.4 * S);
    g.fillTriangle(fx - jump.dir * 5 * S, fy, fx - jump.dir * 10 * S, fy - 3 * S + tilt, fx - jump.dir * 10 * S, fy + 3 * S + tilt);
    g.fillStyle(0x6d8fa6, 1);
    g.fillEllipse(fx, fy - 1.2 * S, 8 * S, 1.6 * S);
  }

  // A few gulls wheeling high over the island on slow, wide circles.
  #drawGulls(t: number): void {
    const g = this.#sky;
    g.clear();
    for (let i = 0; i < 3; i++) {
      const speed = 0.05 + i * 0.018;
      const a = (this.#still ? 0 : t * speed) + i * 2.1;
      const spot = islandSpot(a, 0.7 + i * 0.25);
      const at = p(spot.x, spot.y, 170 + i * 22);
      const flap = this.#still ? 0.3 : Math.sin(t * (6 + i) + i) * 0.5 + 0.2;
      const span = (14 - i * 2) * S;
      g.lineStyle(2.2 * S, 0xfaf6ee, 0.95);
      g.beginPath();
      g.moveTo(at.x - span, at.y - span * flap);
      g.lineTo(at.x - span * 0.35, at.y - span * 0.12);
      g.lineTo(at.x, at.y);
      g.lineTo(at.x + span * 0.35, at.y - span * 0.12);
      g.lineTo(at.x + span, at.y - span * flap);
      g.strokePath();
    }
  }

  // The lighthouse's lamp glowing, and its beam sweeping round, brightest as it swings toward the camera.
  #drawBeam(t: number): void {
    const g = this.#beam;
    const lamp = this.#lamp;
    if (g === null || lamp === null) return;
    g.clear();
    const a = this.#still ? 0.6 : t * 0.9;
    const reach = 340 * S;
    const spread = 0.13;
    const toward = Math.max(0, Math.sin(a));
    g.fillStyle(0xfff4c2, 0.08 + 0.12 * toward);
    g.fillTriangle(lamp.x, lamp.y, lamp.x + Math.cos(a - spread) * reach, lamp.y + Math.sin(a - spread) * reach * 0.5, lamp.x + Math.cos(a + spread) * reach, lamp.y + Math.sin(a + spread) * reach * 0.5);
    g.fillStyle(0xfff4c2, 0.05 + 0.08 * toward);
    g.fillTriangle(lamp.x, lamp.y, lamp.x + Math.cos(a - spread * 2) * reach * 0.8, lamp.y + Math.sin(a - spread * 2) * reach * 0.4, lamp.x + Math.cos(a + spread * 2) * reach * 0.8, lamp.y + Math.sin(a + spread * 2) * reach * 0.4);
    const pulse = this.#still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 3);
    g.fillStyle(0xfff4c2, 0.25 + 0.15 * pulse);
    g.fillCircle(lamp.x, lamp.y, (16 + 5 * pulse) * S);
  }
}
