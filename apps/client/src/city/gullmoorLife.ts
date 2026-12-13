// Gullmoor on the move: gulls on every heap and roof that go up when you walk near, more wheeling high over the tip, the
// turbines turning, the breaker's crane at work, the brazier, the chimneys' smoke and the old aerial's lamp. Drawn on
// each screen alone; nothing here touches the game state.
import Phaser from 'phaser';
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_MAP, SALVAGE_SHOP, SCRAP, TIP_GROUND, type Scrap } from '@byzantine-council/shared/city';
import { audio } from '../audio/engine.js';
import { P } from '../beach/beachArt.js';
import { rng } from '../game/groundPaint.js';
import { drawFlyingGull, drawStandingGull } from '../game/gullArt.js';
import { ART_SCALE, TILE_H } from '../game/iso.js';
import { quality } from '../game/quality.js';
import { CRANE_SPOTS, craneAt } from './craneCycle.js';
import { cabinChimney, gatehouseLookouts } from './gatehouseArt.js';
import { lotPartDepth } from './gullmoorArt.js';
import { onTrack, shoreRocks } from './gullmoorGround.js';
import { Flock, type Gull, type Perch } from './gulls.js';
import { AERIAL_LAMP, BALES_TOP, TURBINE, craneHook, drawCraneBoom, drawCraneCar, drawCraneHouse, drawCraneMagnet, drawTurbineRotor, wrecksTop } from './scrapyardArt.js';
import { TALL, at, type G, type V3 } from './scrapShapes.js';
import { heapLookout, hummockKindAt } from './tipHeaps.js';

type DepthOf = (x: number, y: number) => number;

const S = ART_SCALE;
const GULLS = { high: 24, low: 10, night: 8 } as const;
const WHEELING = 6;
// Over everything that stands on the ground.
const SKY_DEPTH = 900_000;
// Smoke and fire are redrawn this often, in milliseconds.
const HAZE_MS = 40;
// The fewest milliseconds between two bursts of calling.
const CALL_GAP_MS = 6_000;
// Everything of Gullmoor's that can be on screen, in world pixels, its turbines included.
const BOUNDS = new Phaser.Geom.Rectangle(P(8, 30).x - 100, P(8, 2).y - 900, P(46, 2).x - P(8, 30).x + 200, P(46, 30).y - P(8, 2).y + 1000);

const scrapOf = (kind: Scrap['kind']): readonly Scrap[] => SCRAP.filter((s) => s.kind === kind);
const frontDepth = ({ box }: Pick<Scrap, 'box'>): number => (box.c1 + box.r1 + 2) * (TILE_H / 2);

// Everywhere a gull may settle: heaps, the standing stone, rocks on the shore, roofs, stacks and quiet bits of open ground.
function perches(depthOf: DepthOf): Perch[] {
  const out: Perch[] = [];
  const add = ([x, y, z]: V3, on?: number): void => {
    out.push({ x, y, z: z * TALL, ...(on === undefined ? {} : { on }) });
  };
  for (const part of ['tip', 'moor'] as const) {
    const { c0, r0, c1, r1 } = TIP_GROUND[part];
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const t = tileAt(CITY_MAP, c, r);
        const [x, y] = [c + 0.5, r + 0.5];
        if (t === 'M' && part === 'tip') add(heapLookout(c, r), depthOf(x, y));
        else if (t === 'M' && hummockKindAt(c, r) === 'menhir') add([x + 0.03, y + 0.06, 1.62], depthOf(x, y));
        else if (t === 'd' && (c * 7 + r * 13) % 17 === 0 && !onTrack(part, x, y)) add([x, y, 0]);
      }
    }
  }
  for (const [cx, cy] of [[0, 0], [1, 0], [2, 0], [0, 1]] as const) for (const [i, { x, y, size }] of shoreRocks(cx, cy).entries()) if (i % 9 === 4 && size > 0.17) add([x, y, size * 0.72], -1.3);
  const lot = CITY_BUILDINGS.find((b) => b.kind === 'gatehouse')?.box;
  if (lot !== undefined) for (const [spot, part] of gatehouseLookouts(lot)) add(spot, lotPartDepth(lot, part));
  for (const s of scrapOf('wrecks')) if (s.box.r0 > 8) add([s.box.c0 + 1, s.box.r0 + 0.5, wrecksTop(s.box.c0, s.box.r0)], frontDepth(s));
  for (const { box: { c0, r0 } } of scrapOf('bales')) add([c0 + 0.5, r0 + 0.5, BALES_TOP], depthOf(c0 + 0.5, r0 + 0.5));
  for (const s of scrapOf('boat')) for (const spot of [[s.box.c0 + 0.9, s.box.r0 + 1, 1.8], [s.box.c0 + 3.6, s.box.r0 + 1, 1.46]] as const) add(spot, frontDepth(s));
  for (const s of scrapOf('bus')) for (const dx of [1.8, 3.1]) add([s.box.c0 + dx, s.box.r0 + 0.5, 0.9], frontDepth(s));
  const { c0, r0, r1 } = SALVAGE_SHOP.box;
  for (const dx of [1.4, 2.9]) add([c0 + dx, (r0 + r1 + 1) / 2, (SALVAGE_SHOP.height + 24) / TALL], frontDepth(SALVAGE_SHOP));
  return out;
}

interface Bird {
  readonly g: G;
  // What it was last drawn as, so a gull standing still is not redrawn.
  look: string;
}

/** Everything that moves in Gullmoor; `night` keeps it quiet for a story. Call `update` every frame on the street. */
export class TipLife {
  readonly #flock: Flock;
  readonly #birds: readonly Bird[];
  readonly #wheeling: G;
  readonly #shadows: G;
  readonly #haze: G;
  readonly #fire: G;
  readonly #lamp: G;
  readonly #rotors: readonly { readonly g: G; readonly c: number; readonly r: number; readonly phase: number }[];
  readonly #crane: { readonly house: G; readonly boom: G; readonly magnet: G; readonly car: G } | null;
  readonly #all: readonly G[];
  readonly #chimneys: readonly V3[];
  #shown = true;
  #hazeAt = -Infinity;
  #callAt = 0;
  #craneLook = '';

  constructor(
    scene: Phaser.Scene,
    layer: Phaser.GameObjects.Layer,
    private readonly depthOf: DepthOf,
    private readonly reduced: boolean,
    private readonly night: boolean,
  ) {
    const all: G[] = [];
    const add = (depth: number): G => {
      const g = new Phaser.GameObjects.Graphics(scene).setDepth(depth);
      layer.add(g);
      all.push(g);
      return g;
    };
    const rand = rng(1913);
    const spots = perches(depthOf);
    // With less motion asked for, gulls keep to the high perches, where nobody's walking has to move them.
    const usable = reduced ? spots.filter((p) => p.on !== undefined && p.z > 40) : spots;
    this.#flock = new Flock(usable, night ? GULLS.night : quality.current === 'low' ? GULLS.low : GULLS.high, rand);
    this.#birds = this.#flock.gulls.map(() => ({ g: add(0), look: '' }));
    this.#shadows = add(-1.1);
    this.#wheeling = add(SKY_DEPTH + 1);
    this.#haze = add(SKY_DEPTH);
    const [brazier] = scrapOf('brazier');
    const [aerial] = scrapOf('aerial');
    this.#fire = add(brazier === undefined ? 0 : depthOf(brazier.box.c0 + 0.5, brazier.box.r0 + 0.5) + 0.1);
    this.#lamp = add(aerial === undefined ? 0 : depthOf(aerial.box.c0 + 0.5, aerial.box.r0 + 0.5) + 0.1);
    this.#rotors = scrapOf('turbine').map(({ box: { c0: c, r0: r } }, i) => ({ g: add(depthOf(c + 0.5, r + 0.5) + 0.1), c, r, phase: i * 1.1 }));
    const [crane] = scrapOf('crane');
    this.#crane = crane === undefined ? null : { house: add(frontDepth(crane) + 0.1), boom: add(0), magnet: add(0), car: add(0) };
    const lot = CITY_BUILDINGS.find((b) => b.kind === 'gatehouse')?.box;
    const [bus] = scrapOf('bus');
    this.#chimneys = [...(lot === undefined ? [] : [cabinChimney(lot)]), ...(bus === undefined ? [] : [[bus.box.c0 + 1.1, bus.box.r0 + 0.44, 1.26] as const])];
    this.#all = all;
  }

  /** One frame with `people` walking about and `view` on screen, in world pixels. */
  update(time: number, delta: number, people: readonly Vec2[], view: Phaser.Geom.Rectangle): void {
    const near = Phaser.Geom.Intersects.RectangleToRectangle(view, BOUNDS);
    if (near !== this.#shown) {
      this.#shown = near;
      for (const g of this.#all) g.setVisible(near);
    }
    if (!near) return;
    const seconds = this.reduced ? 8 : time / 1000;
    const scared = this.reduced ? 0 : this.#flock.update(Math.min(delta, 50) / 1000, people);
    if (scared > 0 && time > this.#callAt) {
      this.#callAt = time + CALL_GAP_MS;
      audio.play('gull');
    }
    for (const [i, gull] of this.#flock.gulls.entries()) this.#drawBird(this.#birds[i], gull, seconds + i, view);
    for (const { g, c, r, phase } of this.#rotors) {
      const hub = at(c + 0.5, r + 0.5, TURBINE.height);
      const reach = (TURBINE.blade + 0.6) * TALL * S * 1.2;
      const shown = hub.x > view.x - reach && hub.x < view.right + reach && hub.y > view.y - reach && hub.y < view.bottom + reach;
      g.setVisible(shown);
      if (!shown) continue;
      g.clear();
      drawTurbineRotor(g, c, r, phase + seconds * TURBINE.speed * Math.PI * 2);
    }
    this.#workCrane(seconds);
    if (time - this.#hazeAt < HAZE_MS) return;
    this.#hazeAt = time;
    this.#drawWheeling(seconds);
    this.#drawHaze(seconds);
  }

  destroy(): void {
    for (const g of this.#all) g.destroy();
  }

  #drawBird(bird: Bird | undefined, gull: Gull, seconds: number, view: Phaser.Geom.Rectangle): void {
    if (bird === undefined) return;
    const { g } = bird;
    const p = P(gull.x, gull.y, gull.z);
    const shown = p.x > view.x - 80 && p.x < view.right + 80 && p.y > view.y - 80 && p.y < view.bottom + 80;
    g.setVisible(shown);
    if (!shown) return;
    const flying = gull.mood === 'fly';
    const on = flying ? undefined : this.#flock.perchOf(gull).on;
    g.setPosition(p.x, p.y).setDepth(on === undefined ? this.depthOf(gull.x, gull.y) + (flying ? 20 : 0) : on + 0.3);
    const bow = gull.mood === 'peck' ? Math.round((0.5 + 0.5 * Math.sin(seconds * 9)) * 6) / 6 : 0;
    const look = flying ? '' : `${String(gull.facing)}:${String(bow)}`;
    if (!flying && look === bird.look) return;
    bird.look = look;
    g.clear();
    if (flying) {
      drawFlyingGull(g, 0, -8 * S, 15 * S, gull.wings, gull.facing);
      return;
    }
    if (gull.z === 0) {
      g.fillStyle(0x24183c, 0.18);
      g.fillEllipse(3 * S, 0.6 * S, 20 * S, 6 * S);
    }
    drawStandingGull(g, gull.facing, bow);
  }

  // A few gulls riding the warm air high over the tip on slow rings, their shadows sliding over the ground below.
  #drawWheeling(seconds: number): void {
    this.#wheeling.clear();
    this.#shadows.clear();
    if (this.night) return;
    for (let i = 0; i < WHEELING; i++) {
      const spin = i % 2 === 0 ? 1 : -1;
      const a = spin * seconds * (0.16 + i * 0.013) + i * 1.9;
      const [rx, ry] = [4.6 + i * 1.1, 3.4 + i * 0.7];
      const [x, y] = [18 + Math.sin(seconds * 0.05 + i) * 3 + Math.cos(a) * rx, 16.5 + Math.cos(seconds * 0.04) * 4 + Math.sin(a) * ry];
      const p = P(x, y, 178 + i * 17 + Math.sin(seconds * 0.6 + i) * 8);
      const across = -spin * (Math.sin(a) * rx + Math.cos(a) * ry);
      const beat = Math.sin(seconds * 0.5 + i * 2.1) > 0.55 ? Math.sin(seconds * 10 + i) * 0.8 : 0.24 + Math.sin(seconds * 1.6 + i) * 0.08;
      drawFlyingGull(this.#wheeling, p.x, p.y, (13.5 - i * 0.5) * S, beat, across >= 0 ? 1 : -1);
      const below = P(x + 1.2, y);
      this.#shadows.fillStyle(0x24183c, 0.12);
      this.#shadows.fillEllipse(below.x, below.y, 26 * S, 7 * S);
    }
  }

  #drawHaze(seconds: number): void {
    const smoke = this.#haze.clear();
    const puffs = 8;
    for (const [n, top] of this.#chimneys.entries()) {
      const from = at(...top);
      for (let i = puffs - 1; i >= 0; i--) {
        const age = (seconds * 0.13 + i / puffs + n * 0.31) % 1;
        const drift = age * age * 34 + Math.sin(seconds * 0.9 + i * 2 + n) * 3 * age;
        smoke.fillStyle(0xe8e3df, 0.26 * (1 - age) ** 1.3 * Math.min(1, age * 9));
        smoke.fillCircle(from.x + drift * S, from.y - age * 58 * S, (2.6 + age * 10) * S);
      }
    }
    const [brazier] = scrapOf('brazier');
    if (brazier !== undefined) {
      const fire = this.#fire.clear();
      const foot = at(brazier.box.c0 + 0.5, brazier.box.r0 + 0.5, 0.46);
      const flicker = (i: number): number => 0.75 + 0.25 * Math.sin(seconds * 13 + i * 2.2) * Math.sin(seconds * 7.3 + i);
      fire.fillStyle(0xff9a3c, 0.13 + 0.03 * flicker(1));
      fire.fillCircle(foot.x, foot.y - 6 * S, 25 * S);
      fire.fillStyle(0xffb45a, 0.16);
      fire.fillCircle(foot.x, foot.y - 5 * S, 15 * S);
      for (const [color, high, wide] of [[0xe8542c, 22, 7], [0xffa033, 16, 5], [0xffe08a, 9, 3]] as const) {
        fire.fillStyle(color, 0.95);
        for (let i = -1; i <= 1; i++) {
          const tall = high * flicker(i + high) * (i === 0 ? 1 : 0.66) * S;
          const x = foot.x + i * wide * 0.8 * S;
          fire.fillTriangle(x - wide * 0.7 * S, foot.y, x + wide * 0.7 * S, foot.y, x + Math.sin(seconds * 6 + i) * 2 * S, foot.y - tall);
        }
      }
      for (let i = 0; i < 4; i++) {
        const age = (seconds * 0.7 + i * 0.26) % 1;
        fire.fillStyle(0xffd27a, 1 - age);
        fire.fillCircle(foot.x + Math.sin(i * 2.4 + age * 5) * 6 * S, foot.y - (10 + age * 30) * S, 0.9 * S);
      }
    }
    const [aerial] = scrapOf('aerial');
    if (aerial === undefined) return;
    const lamp = this.#lamp.clear();
    const p = at(aerial.box.c0 + 0.5, aerial.box.r0 + 0.5, AERIAL_LAMP);
    const on = this.reduced || seconds % 2.4 < 0.7;
    if (on) for (const [k, alpha] of [[11, 0.12], [6.5, 0.22]] as const) {
      lamp.fillStyle(0xff5a48, alpha);
      lamp.fillCircle(p.x, p.y, k * S);
    }
    lamp.fillStyle(on ? 0xff7a64 : 0x8a342c, 1);
    lamp.fillCircle(p.x, p.y, 2.6 * S);
  }

  // The crane's working day; it stays parked over the pile on a story night or when less motion is asked for.
  #workCrane(seconds: number): void {
    const [crane] = scrapOf('crane');
    if (this.#crane === null || crane === undefined) return;
    const { yaw, drop, resting } = craneAt(this.night || this.reduced ? 0 : seconds);
    const look = `${yaw.toFixed(3)}:${drop.toFixed(3)}:${resting ?? ''}`;
    if (look === this.#craneLook) return;
    this.#craneLook = look;
    const [x, y] = [crane.box.c0 + 1, crane.box.r0 + 1];
    const { house, boom, magnet, car } = this.#crane;
    const pose = { yaw, drop };
    const hook = craneHook(x, y, pose);
    const { pile, hopper } = CRANE_SPOTS;
    // The car turns a little as it crosses, from square on the pile to askew in the hopper.
    const carYaw = (heading: number): number => 0.05 + (0.7 * (heading - pile.yaw)) / (hopper.yaw - pile.yaw);
    const set = resting === null ? pose : CRANE_SPOTS[resting];
    const lies = craneHook(x, y, set);
    drawCraneHouse(house.clear(), x, y, pose);
    drawCraneBoom(boom.clear(), x, y, pose);
    drawCraneMagnet(magnet.clear(), hook);
    drawCraneCar(car.clear(), lies, carYaw(set.yaw));
    const under = resting === 'pile' ? scrapOf('wrecks')[0] : resting === 'hopper' ? scrapOf('baler')[0] : undefined;
    const tip = this.depthOf(hook[0], hook[1]);
    boom.setDepth(Math.max(frontDepth(crane) + 0.2, tip));
    car.setDepth(under === undefined ? tip + 0.3 : frontDepth(under) + 0.2);
    magnet.setDepth(Math.max(tip, car.depth) + 0.4);
  }
}
