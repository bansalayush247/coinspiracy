// The room a guardian is inside: its floor and back walls under everyone, its furniture sorted in among the people,
// the low front walls over them, and whoever is at their post there. Drawn once at the rooms' place far off the city
// map; only what a deed moves, such as a swinging bell, is drawn again.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { HOMES_TUNING, INTERIOR_ORIGIN, friendOf, keeperOf, shopIn, toWorld, type Furniture, type Piece, type RoomKind, type RoomLayout, type RoomSpot, type SpotKind } from '@byzantine-council/shared/city';
import { Npc, keeperLook, type Post } from '../deeds/npc.js';
import type { RoomSet } from '../deeds/roomActs.js';
import type { Counter } from '../deeds/shopActs.js';
import { drawClayLamp } from '../deeds/goods.js';
import { burning } from '../deeds/homeActs.js';
import type { Cutout, Spot3 } from '../deeds/stage.js';
import { NO_WEAR } from '../game/guardianArt.js';
import { ART_SCALE, TILE_H, TILE_W, worldToScreen } from '../game/iso.js';
import { TOPS, drawPiece, drawRoomShell, lookAtPiece, onPiece, pieceFront, pieceOutline, type PieceState } from './interiorArt.js';
import { Pictured, liftedPicture, liftedPictures, movedPictures, piecePicture, shellPicture, type Lifted } from './roomPictures.js';

const SPOT_GOLD = 0xffd36b;

// A spot's floor tile, a soft gold diamond, brighter with a rim while the guardian is close enough to use it.
function drawSpot(g: Phaser.GameObjects.Graphics, spot: RoomSpot, near: boolean): void {
  const x = (spot.c - spot.r) * (TILE_W / 2);
  const y = (spot.c + spot.r) * (TILE_H / 2);
  const inset = 0.14;
  const pts = [
    { x, y: y + TILE_H * inset },
    { x: x + (TILE_W / 2) * (1 - inset * 2), y: y + TILE_H / 2 },
    { x, y: y + TILE_H * (1 - inset) },
    { x: x - (TILE_W / 2) * (1 - inset * 2), y: y + TILE_H / 2 },
  ];
  const trace = (): void => {
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.closePath();
  };
  g.fillStyle(SPOT_GOLD, near ? 0.45 : 0.28);
  trace();
  g.fillPath();
  g.lineStyle(near ? 3 : 2, SPOT_GOLD, near ? 1 : 0.7);
  trace();
  g.strokePath();
}

// The furniture each kind of spot is for.
const SPOT_PIECES: Readonly<Record<SpotKind, readonly Piece[]>> = {
  counter: ['counter'],
  reception: ['desk'],
  bed: ['bed'],
  board: ['noticeBoard'],
  wardrobe: ['wardrobe'],
  tv: ['tv'],
  books: ['bookcase'],
  kitchen: ['kitchen'],
  arcade: ['cabinet'],
  candles: ['candles'],
  bell: ['bell'],
  cushion: ['cushion'],
  diya: ['sanctum'],
  friend: ['host'],
  keys: ['keyDesk'],
  trade: ['desk'],
};

// Furniture in front of the guardian fades to this, in about this long, when it covers any of these points of their body.
const SEE_THROUGH = Object.freeze({ alpha: 0.28, ms: 160, points: [-12, -28, -42], hand: 24 });

// How many lamps fit along a shrine's step.
const LAMPS_MAX = 6;

// Whether a point lies inside an outline whose corners go round it in order.
function inside(outline: readonly { readonly x: number; readonly y: number }[], x: number, y: number): boolean {
  let side = 0;
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length] ?? a;
    const turn = Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x));
    if (turn === 0) continue;
    if (side !== 0 && turn !== side) return false;
    side = turn;
  }
  return true;
}

function centre(points: readonly { readonly x: number; readonly y: number }[]): { readonly x: number; readonly y: number } {
  const n = Math.max(1, points.length);
  return { x: points.reduce((a, p) => a + p.x, 0) / n, y: points.reduce((a, p) => a + p.y, 0) / n };
}

const postOf = (room: RoomKind, seed: number): Post | null => {
  if (room === 'mintHall') return 'mint';
  if (room === 'hospital') return 'hospital';
  const shop = shopIn(room, seed);
  return shop === null || shop === 'pupusa-stand' || shop === 'coconut-stand' ? null : shop;
};

export class InteriorView implements RoomSet {
  readonly #parts: Phaser.GameObjects.Graphics[] = [];
  readonly #pictured: Pictured[] = [];
  readonly #pieces = new Map<Furniture, Pictured>();
  readonly #outlines: { readonly f: Furniture; readonly shown: Pictured; readonly outline: readonly { readonly x: number; readonly y: number }[] }[] = [];
  readonly #spots: { readonly spot: RoomSpot; readonly g: Phaser.GameObjects.Graphics }[] = [];
  readonly #depthOf: (x: number, y: number) => number;
  readonly #lamps: { readonly root: Phaser.GameObjects.Container; readonly flame: Phaser.GameObjects.Graphics; readonly seed: number }[] = [];
  readonly #entities: Phaser.GameObjects.Layer;
  readonly #scene: Phaser.Scene;
  readonly #reduced: boolean;
  readonly keeper: Npc | null;
  readonly friend: Npc | null;
  lit = 0;
  #marked: RoomSpot | null = null;
  // What the guardian is busy at: the points of it that nothing may hide, and the depth it is drawn at.
  #busyAt: { readonly f: Furniture; readonly points: readonly { readonly x: number; readonly y: number }[]; readonly depth: number } | null = null;

  constructor(scene: Phaser.Scene, ground: Phaser.GameObjects.Layer, entities: Phaser.GameObjects.Layer, readonly layout: RoomLayout, readonly kind: RoomKind, readonly seed: number, depthOf: (x: number, y: number) => number, reduced: boolean) {
    this.#depthOf = depthOf;
    this.#entities = entities;
    this.#scene = scene;
    this.#reduced = reduced;
    const at = worldToScreen(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y);
    const make = (): Phaser.GameObjects.Graphics => {
      const g = new Phaser.GameObjects.Graphics(scene).setPosition(at.x, at.y);
      this.#parts.push(g);
      return g;
    };
    const floor = make();
    const back = make();
    const front = make();
    drawRoomShell(floor, back, front, layout, kind, seed);
    ground.add([floor, back]);
    for (const spot of layout.spots) {
      const g = make();
      drawSpot(g, spot, false);
      this.#spots.push({ spot, g });
    }
    const corner = toWorld({ x: layout.w, y: layout.d });
    entities.add(front.setDepth(depthOf(corner.x, corner.y) + 1));
    const pictured = (g: Phaser.GameObjects.Graphics, layer: Phaser.GameObjects.Layer, under: Phaser.GameObjects.Graphics | null = null): Pictured => {
      const shown = new Pictured(g, layer, under);
      this.#pictured.push(shown);
      return shown;
    };
    // The walls' picture has the floor in it, and lies right over both drawings.
    pictured(back, ground, floor).show(shellPicture(seed, 'shell'));
    pictured(front, entities).show(shellPicture(seed, 'front'));
    for (const f of layout.furniture) {
      const g = make();
      drawPiece(g, f, layout, kind, seed);
      const flat = f.piece === 'rug' || f.piece === 'rangoli';
      const layer = flat ? ground : entities;
      layer.add(flat ? g : g.setDepth(this.depth(f)));
      const shown = pictured(g, layer);
      this.#pieces.set(f, shown);
      shown.show(piecePicture(seed, layout, f));
      shown.prepare([...movedPictures(seed, layout, f), ...liftedPictures(seed, layout, f)]);
      if (flat) continue;
      const outline = pieceOutline(f, kind);
      if (outline !== null) this.#outlines.push({ f, shown, outline: outline.map((p) => ({ x: p.x + at.x, y: p.y + at.y })) });
    }
    ground.add(this.#spots.map((s) => s.g));
    this.keeper = this.#keeper(scene, entities, reduced);
    this.friend = this.#friend(scene, entities, reduced);
  }

  // Whoever serves here stands behind their counter or desk, whatever the plain sorting of their tile would say.
  #keeper(scene: Phaser.Scene, entities: Phaser.GameObjects.Layer, reduced: boolean): Npc | null {
    const tile = keeperOf(this.layout);
    const post = postOf(this.kind, this.seed);
    const table = this.layout.furniture.find((f) => f.piece === (this.kind === 'hospital' ? 'desk' : 'counter'));
    if (tile === null || post === null || table === undefined) return null;
    const home = toWorld({ x: tile.c + 0.5, y: tile.r + 0.5 });
    return new Npc(scene, entities, keeperLook(post, this.seed), home, -1, Math.min(this.#depthOf(home.x, home.y), this.depth(table) - 1), this.#depthOf, reduced);
  }

  // The friend who lives here, standing on their spot facing the room, with their name over their head.
  #friend(scene: Phaser.Scene, entities: Phaser.GameObjects.Layer, reduced: boolean): Npc | null {
    const friend = friendOf(this.seed);
    const host = this.layout.furniture.find((f) => f.piece === 'host');
    if (friend === null || host === undefined) return null;
    const look = HOMES_TUNING.friends[friend];
    const home = toWorld({ x: host.c + 0.5, y: host.r + 0.5 });
    return new Npc(scene, entities, { seat: look.seat, wear: { ...NO_WEAR, hat: look.hat, shades: look.shades } }, home, 1, this.#depthOf(home.x, home.y), this.#depthOf, reduced, look.name);
  }

  /** Lights up the spot the guardian is close enough to use; null lights none. */
  mark(spot: RoomSpot | null): void {
    if (spot === this.#marked) return;
    this.#marked = spot;
    for (const s of this.#spots) {
      s.g.clear();
      drawSpot(s.g, s.spot, s.spot === spot);
    }
  }

  /** Keeps the furniture for this spot in plain sight while something is done at it; null once it is over. */
  watch(spot: RoomSpot | null): void {
    const f = spot === null ? null : this.pieceAt(spot);
    const piece = f === null ? undefined : this.#outlines.find((o) => o.f === f);
    if (f === null || piece === undefined) {
      this.#busyAt = null;
      return;
    }
    // The middle of the piece, and half way from there to the middle of its top.
    const middle = centre(piece.outline);
    const top = centre(piece.outline.slice(3));
    this.#busyAt = { f, points: [middle, { x: (middle.x + top.x) / 2, y: (middle.y + top.y) / 2 }], depth: this.depth(f) };
  }

  /** Where the furniture something is being done at is on the screen; null when nothing is. */
  get busyAt(): { readonly x: number; readonly y: number } | null {
    return this.#busyAt?.points[1] ?? null;
  }

  /** Fades whatever stands in front of someone drawn at (x, y) at this depth, of the `hand` they act with (1 to their right on the screen, -1 to their left), or of what they are busy at, so furniture never hides what is going on. */
  showThrough(x: number, y: number, depth: number, delta: number, hand: 1 | -1 | 0 = 0): void {
    const k = Math.min(1, delta / SEE_THROUGH.ms);
    const busy = this.#busyAt;
    // While someone acts, the hand they do it with must show as well as the middle of them.
    const across = hand === 0 ? [0] : [0, hand * SEE_THROUGH.hand * ART_SCALE];
    for (const { f, shown, outline } of this.#outlines) {
      const { g } = shown;
      const hides =
        f !== busy?.f &&
        ((g.depth > depth && across.some((dx) => SEE_THROUGH.points.some((up) => inside(outline, x + dx, y + up * ART_SCALE)))) ||
          (busy !== null && g.depth > busy.depth && busy.points.some((p) => inside(outline, p.x, p.y))));
      const want = hides ? SEE_THROUGH.alpha : 1;
      if (g.alpha !== want) shown.setAlpha(Math.abs(g.alpha - want) < 0.03 ? want : g.alpha + (want - g.alpha) * k);
    }
  }

  /** Moves whoever is at their post here on, looking toward the guardian at `eye`, and keeps the lamps left here burning. */
  update(now: number, eye: Vec2 | null): void {
    this.keeper?.update(now, eye);
    this.friend?.update(now, eye);
    if (!this.#reduced) for (const { flame, seed } of this.#lamps) burning(flame, now, seed, 0.85);
  }

  /** How many lamps have been left burning here. */
  get lamps(): number {
    return this.#lamps.length;
  }

  /** Leaves a clay lamp burning at a place in the room until this guardian leaves; the oldest makes way past a full row. */
  leaveLamp(at: Spot3, depth: number): void {
    const s = worldToScreen(at.x, at.y);
    const lamp = new Phaser.GameObjects.Graphics(this.#scene);
    drawClayLamp(lamp, 1);
    const flame = new Phaser.GameObjects.Graphics(this.#scene).setPosition(6.6 * ART_SCALE, -5 * ART_SCALE);
    const seed = this.#lamps.length * 1.7;
    burning(flame, 0, seed, 0.85);
    const root = new Phaser.GameObjects.Container(this.#scene, s.x, s.y - at.z * ART_SCALE, [lamp, flame]).setDepth(depth);
    this.#entities.add(root);
    this.#lamps.push({ root, flame, seed });
    if (this.#lamps.length > LAMPS_MAX) this.#lamps.shift()?.root.destroy();
  }

  /** The depth a piece of furniture is drawn at. */
  depth(f: Furniture): number {
    const p = toWorld(pieceFront(f, this.layout));
    return this.#depthOf(p.x, p.y);
  }

  /** The piece of furniture a spot is for: the nearest of its kind. */
  pieceAt(spot: RoomSpot): Furniture | null {
    const gap = (f: Furniture): number => Math.hypot(Math.max(f.c - spot.c, 0, spot.c - (f.c + f.w - 1)), Math.max(f.r - spot.r, 0, spot.r - (f.r + f.d - 1)));
    const fits = this.layout.furniture.filter((f) => SPOT_PIECES[spot.kind].includes(f.piece));
    return fits.reduce<Furniture | null>((best, f) => (best === null || gap(f) < gap(best) ? f : best), null);
  }

  /** Which way someone looks to face a piece. */
  facing(f: Furniture): { readonly facing: 1 | -1; readonly back: boolean } {
    return lookAtPiece(f, this.layout);
  }

  /** A point on a piece as a place in the world. */
  on(f: Furniture, along: number, out: number, z: number): Spot3 {
    const p = onPiece(f, this.layout, along, out, z);
    return { ...toWorld(p), z: p.z };
  }

  /** Draws a piece again as it is at this moment of a deed. */
  redraw(f: Furniture, state: PieceState): void {
    const shown = this.#pieces.get(f);
    if (shown === undefined) return;
    shown.g.clear();
    drawPiece(shown.g, f, this.layout, this.kind, this.seed, state);
    shown.show(piecePicture(this.seed, this.layout, f, state));
  }

  /** The picture of something taken up off a piece, and where it stands in the world's pixels; null until it has arrived. */
  lifted(f: Furniture, what: Lifted): Cutout | null {
    const shown = this.#pieces.get(f);
    const picture = liftedPicture(this.seed, this.layout, f, what);
    if (shown === undefined || picture === null || !shown.g.scene.textures.exists(picture.key)) return null;
    const { x, y, w, h } = picture.place;
    return { key: picture.key, x: shown.g.x + x, y: shown.g.y + y, w, h };
  }

  /** The counter people are served at here, with the places on it that things are put; null in a room without one. */
  get counter(): Counter | null {
    const f = this.layout.furniture.find((x) => x.piece === 'counter');
    const spot = this.layout.spots.find((s) => s.kind === 'counter');
    if (f === undefined || spot === undefined) return null;
    const z = this.kind === 'fishMarket' ? TOPS.fishCounter : TOPS.counter;
    const at = (x: number, y: number, up: number): Spot3 => ({ ...toWorld({ x: f.c + x, y: f.r + y }), z: z + up });
    const cafe = shopIn(this.kind, this.seed) === 'cafe';
    return {
      front: at(spot.c + 0.5 - f.c, 0.76, 0),
      till: this.kind === 'mintHall' ? at(f.w - 0.5, 0.5, 2) : this.kind === 'fishMarket' ? at(f.w - 0.35, 0.5, 8) : at(0.46, 0.44, 10),
      spout: cafe ? at(0.98, 0.54, 4) : null,
      depth: this.depth(f),
      keeper: this.keeper,
    };
  }

  destroy(): void {
    this.keeper?.destroy();
    this.friend?.destroy();
    for (const { root } of this.#lamps) root.destroy();
    this.#lamps.length = 0;
    for (const shown of this.#pictured) shown.destroy();
    this.#pictured.length = 0;
    for (const g of this.#parts) g.destroy();
    this.#parts.length = 0;
    this.#spots.length = 0;
    this.#outlines.length = 0;
    this.#pieces.clear();
  }
}
