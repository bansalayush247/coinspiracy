// A guardian's arms while they use them: a sleeve out of the robe, the hand at its end and the near lip of the cuff,
// shared by emotes and by everything they do with their hands indoors.
import Phaser from 'phaser';
import { ART_SCALE } from './iso.js';
import { COLORS, mix, type GuardianColors } from './palette.js';

const S = ART_SCALE;

type Pt = readonly [number, number];
/** A point in art units from a guardian's feet: right and down are positive. */
export interface ArtPoint {
  readonly x: number;
  readonly y: number;
}

// A guardian's hands are made of the same dark, faceted stuff as the face under the hood, rimmed with the same warm light.
const HAND = COLORS.face;
const HAND_LIT = mix(COLORS.face, 0xffffff, 0.2);
const HAND_DARK = mix(COLORS.face, 0x000000, 0.35);

// A finger: wide at the knuckle with a blunt, chamfered tip, and its lit half towards the light.
function digit(bx: number, by: number, tx: number, ty: number, w: number): { readonly all: readonly Pt[]; readonly lit: readonly Pt[] } {
  const len = Math.hypot(tx - bx, ty - by) || 1;
  const ux = (tx - bx) / len;
  const uy = (ty - by) / len;
  const nx = -uy * w;
  const ny = ux * w;
  const cx = tx - ux * w * 0.75;
  const cy = ty - uy * w * 0.75;
  const all: Pt[] = [[bx - nx, by - ny], [cx - nx, cy - ny], [tx - nx * 0.5, ty - ny * 0.5], [tx + nx * 0.5, ty + ny * 0.5], [cx + nx, cy + ny], [bx + nx, by + ny]];
  return { all, lit: [[bx - nx, by - ny], [cx - nx, cy - ny], [tx - nx * 0.5, ty - ny * 0.5], [tx, ty], [bx, by]] };
}

const PALM: readonly Pt[] = [[-3.4, 0], [3.4, 0], [4, -2.6], [3.6, -6.4], [2.6, -7.4], [-2.6, -7.4], [-3.6, -6.4], [-4, -2.6]];
const PALM_LIT: readonly Pt[] = [[-3.4, 0], [0.2, 0], [0.4, -7.4], [-2.6, -7.4], [-3.6, -6.4], [-4, -2.6]];

const OPEN_FINGERS = [digit(-2.35, -6.2, -3.3, -10.6, 0.98), digit(-0.75, -6.6, -0.95, -11.6, 1.02), digit(0.85, -6.6, 1.35, -11.2, 1), digit(2.4, -6, 3.6, -9.7, 0.92), digit(-3.3, -2.6, -6.4, -6, 1.1)];
const SHAKA_FINGERS = [digit(2.5, -5.8, 6.2, -11, 1.02), digit(-3.3, -2.6, -8, -4.6, 1.15)];
// Closed round something: only the thumb stands out, across the folded fingers.
const HOLD_FINGERS = [digit(-3.3, -3, 0.6, -6.2, 1.15)];
// The three fingers folded into the palm, seen as rounded knuckles along its top edge.
const KNUCKLES: readonly (readonly Pt[])[] = [
  [[-2.8, -6.6], [-1.1, -6.6], [-1.0, -8.2], [-1.5, -8.8], [-2.4, -8.8], [-2.9, -8.2]],
  [[-1.1, -6.6], [0.6, -6.6], [0.7, -8.4], [0.2, -9], [-0.7, -9], [-1.2, -8.4]],
  [[0.6, -6.6], [2.3, -6.6], [2.3, -8.1], [1.8, -8.6], [1.0, -8.6], [0.6, -8.1]],
];

/** What a hand does: held open, making a shaka, or closed round something. */
export type HandSign = 'open' | 'shaka' | 'hold';
const FINGERS: Readonly<Record<HandSign, readonly ReturnType<typeof digit>[]>> = { open: OPEN_FINGERS, shaka: SHAKA_FINGERS, hold: HOLD_FINGERS };

function trace(g: Phaser.GameObjects.Graphics, pts: readonly Pt[]): void {
  g.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x * S, y * S);
    else g.lineTo(x * S, y * S);
  });
  g.closePath();
}

function fillPoly(g: Phaser.GameObjects.Graphics, pts: readonly Pt[], color: number): void {
  g.fillStyle(color, 1);
  trace(g, pts);
  g.fillPath();
}

/** Draws a guardian's hand, wrist at the origin and fingers up. */
export function drawHand(g: Phaser.GameObjects.Graphics, sign: HandSign): void {
  g.clear();
  const digits = FINGERS[sign].map((f) => ({ all: f.all, lit: f.lit }));
  const folded = sign === 'open' ? [] : KNUCKLES.map((k) => ({ all: k, lit: [k[1] ?? [0, 0], k[2] ?? [0, 0], k[3] ?? [0, 0], k[0] ?? [0, 0]] as readonly Pt[] }));
  const parts = sign === 'hold' ? [...folded, ...digits] : [...digits, ...folded];
  g.lineStyle(1.8 * S, COLORS.rim, 0.9);
  for (const pts of [PALM, ...parts.map((p) => p.all)]) {
    trace(g, pts);
    g.strokePath();
  }
  for (const pts of [PALM, ...parts.map((p) => p.all)]) fillPoly(g, pts, HAND);
  fillPoly(g, PALM_LIT, HAND_LIT);
  for (const p of parts) fillPoly(g, p.lit, HAND_LIT);
  if (sign !== 'hold') fillPoly(g, [[0.9, -4.6], [1.8, -3.6], [0.9, -2.6], [0, -3.6]], COLORS.eye);
}

/** Where an arm leaves the robe, either side of the body. */
export const SHOULDER = Object.freeze({ x: 10.5, y: -29 });
/** How much of the way to where it is aimed an arm reaches, keeping arms in proportion with the robe. */
export const ARM_REACH = 0.8;
// How big a hand is drawn, and the sleeve's half-width at shoulder, elbow and bell cuff in art units.
const HAND_SCALE = 0.8;
const WIDTH = { shoulder: 3.2, elbow: 2.6, cuff: 3.9 };
// How far the elbow sits out of line between shoulder and wrist, as a share of the arm's length.
const BEND = 0.28;

// A tapered stretch of sleeve from a to b: its upper half in the light, its lower half in shade.
function sleeveSegment(g: Phaser.GameObjects.Graphics, a: ArtPoint, b: ArtPoint, wa: number, wb: number, light: number, dark: number): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  let nx = -(b.y - a.y) / len;
  let ny = (b.x - a.x) / len;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const up: Pt[] = [[a.x + nx * wa, a.y + ny * wa], [b.x + nx * wb, b.y + ny * wb], [b.x, b.y], [a.x, a.y]];
  const down: Pt[] = [[a.x, a.y], [b.x, b.y], [b.x - nx * wb, b.y - ny * wb], [a.x - nx * wa, a.y - ny * wa]];
  fillPoly(g, up, light);
  fillPoly(g, down, dark);
}

function outline(g: Phaser.GameObjects.Graphics, a: ArtPoint, b: ArtPoint, wa: number, wb: number): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  trace(g, [[a.x + nx * wa, a.y + ny * wa], [b.x + nx * wb, b.y + ny * wb], [b.x - nx * wb, b.y - ny * wb], [a.x - nx * wa, a.y - ny * wa]]);
  g.strokePath();
}

// An ellipse across the sleeve's end at c, along direction d: the dark inside of the bell cuff, or its near lip.
function cuffRing(c: ArtPoint, d: ArtPoint, across: number, along: number, from: number, to: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = from + ((to - from) * i) / 12;
    const u = Math.cos(t) * across;
    const v = Math.sin(t) * along;
    pts.push([c.x - d.y * u + d.x * v, c.y + d.x * u + d.y * v]);
  }
  return pts;
}

// Elbows hang below the line from shoulder to wrist and out away from the body.
function elbowOf(shoulder: ArtPoint, wrist: ArtPoint, side: number): ArtPoint {
  const dx = wrist.x - shoulder.x;
  const dy = wrist.y - shoulder.y;
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  if (ny < 0 || (ny === 0 && nx * side < 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { x: shoulder.x + dx / 2 + nx * len * BEND + side * len * 0.08, y: shoulder.y + dy / 2 + ny * len * BEND };
}

/** How an arm lies over its guardian: the sleeve out from `under` the robe, the whole arm `over` it, or `behind` it. */
export type ArmLayer = 'under' | 'over' | 'behind';

/** One raised arm, in the same container as the body it belongs to. */
export class Arm {
  readonly #root: Phaser.GameObjects.Container;
  readonly #body: Phaser.GameObjects.GameObject;
  readonly #sleeve: Phaser.GameObjects.Graphics;
  readonly #hand: Phaser.GameObjects.Graphics;
  readonly #lip: Phaser.GameObjects.Graphics;
  #sign: HandSign;
  #layer: ArmLayer | null = null;

  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container, body: Phaser.GameObjects.GameObject, sign: HandSign, layer: ArmLayer = 'under') {
    this.#root = root;
    this.#body = body;
    this.#sleeve = new Phaser.GameObjects.Graphics(scene);
    this.#hand = new Phaser.GameObjects.Graphics(scene);
    this.#lip = new Phaser.GameObjects.Graphics(scene);
    this.#sign = sign;
    drawHand(this.#hand, sign);
    this.lay(layer);
  }

  /** Changes what the hand does. */
  set sign(sign: HandSign) {
    if (sign === this.#sign) return;
    this.#sign = sign;
    drawHand(this.#hand, sign);
  }

  /** Moves the arm in front of the robe, behind it, or out from under it. */
  lay(layer: ArmLayer): void {
    if (layer === this.#layer) return;
    const parts = [this.#sleeve, this.#hand, this.#lip];
    if (this.#layer !== null) this.#root.remove(parts);
    this.#layer = layer;
    const under = Math.max(0, this.#root.getIndex(this.#body));
    if (layer === 'behind') this.#root.addAt(parts, under);
    else if (layer === 'over') this.#root.add(parts);
    else {
      this.#root.addAt(this.#sleeve, under);
      this.#root.add([this.#hand, this.#lip]);
    }
  }

  /** Stretches the arm from shoulder to wrist, both in art units; `side` is 1 for the arm on screen right and -1 for the left. */
  stretch(shoulder: ArtPoint, wrist: ArtPoint, side: 1 | -1, robe: GuardianColors, wobble = 0): void {
    const elbow = elbowOf(shoulder, wrist, side);
    this.#drawSleeve(shoulder, elbow, wrist, side, robe);
    const fx = wrist.x - elbow.x;
    const fy = wrist.y - elbow.y;
    const fl = Math.hypot(fx, fy) || 1;
    this.#hand
      .setPosition((wrist.x + (fx / fl) * 0.4) * S, (wrist.y + (fy / fl) * 0.4) * S)
      .setRotation(Math.atan2(fy, fx) + Math.PI / 2 + wobble)
      .setScale(side * HAND_SCALE, HAND_SCALE);
  }

  destroy(): void {
    this.#sleeve.destroy();
    this.#hand.destroy();
    this.#lip.destroy();
  }

  #drawSleeve(shoulder: ArtPoint, elbow: ArtPoint, wrist: ArtPoint, side: number, robe: GuardianColors): void {
    const sleeve = this.#sleeve;
    const lip = this.#lip;
    const light = side < 0 ? robe.lit : mix(robe.lit, robe.shadow, 0.3);
    const fl = Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y) || 1;
    const d = { x: (wrist.x - elbow.x) / fl, y: (wrist.y - elbow.y) / fl };
    sleeve.clear();
    lip.clear();
    sleeve.lineStyle(1.2 * S, COLORS.rim, 0.85);
    outline(sleeve, shoulder, elbow, WIDTH.shoulder, WIDTH.elbow);
    outline(sleeve, elbow, wrist, WIDTH.elbow, WIDTH.cuff);
    sleeve.fillStyle(COLORS.rim, 0.85);
    sleeve.fillCircle(elbow.x * S, elbow.y * S, (WIDTH.elbow + 0.6) * S);
    sleeve.fillStyle(robe.shadow, 1);
    sleeve.fillCircle(elbow.x * S, elbow.y * S, WIDTH.elbow * S);
    sleeveSegment(sleeve, shoulder, elbow, WIDTH.shoulder, WIDTH.elbow, light, robe.shadow);
    sleeveSegment(sleeve, elbow, wrist, WIDTH.elbow, WIDTH.cuff, light, robe.shadow);
    // A crease of light where the sleeve folds at the elbow, and a trim band near the cuff.
    sleeve.lineStyle(1 * S, robe.highlight, 0.7);
    sleeve.lineBetween((elbow.x - d.y * 0.8) * S, (elbow.y + d.x * 0.8) * S, (elbow.x + d.x * 2 - d.y * 1.6) * S, (elbow.y + d.y * 2 + d.x * 1.6) * S);
    const band = { x: wrist.x - d.x * 1.1, y: wrist.y - d.y * 1.1 };
    fillPoly(sleeve, cuffRing(band, d, WIDTH.cuff * 0.86, 0.6, 0, Math.PI * 2), robe.highlight);
    fillPoly(sleeve, cuffRing(wrist, d, WIDTH.cuff, 1.2, 0, Math.PI * 2), HAND_DARK);
    lip.lineStyle(1 * S, robe.highlight, 0.95);
    trace(lip, cuffRing(wrist, d, WIDTH.cuff, 1.2, 0, Math.PI));
    lip.strokePath();
  }
}
