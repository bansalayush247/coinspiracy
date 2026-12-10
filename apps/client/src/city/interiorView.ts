// The room a guardian is inside: its floor and back walls under everyone, its furniture sorted in among the people,
// and the low front walls over them. Drawn once at the rooms' place far off the city map; it keeps no game state.
import Phaser from 'phaser';
import { HOMES_TUNING, INTERIOR_ORIGIN, friendOf, toWorld, type RoomKind, type RoomLayout, type RoomSpot } from '@byzantine-council/shared/city';
import { GUARDIAN_HEIGHT, drawGuardian } from '../game/guardianArt.js';
import { ART_SCALE, TILE_H, TILE_W, worldToScreen } from '../game/iso.js';
import { seatColors } from '../game/palette.js';
import { drawPiece, drawRoomShell, pieceFront } from './interiorArt.js';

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

const NAME_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// The friend who lives here, standing on their spot facing the room, with their name over their head.
function drawFriend(scene: Phaser.Scene, entities: Phaser.GameObjects.Layer, layout: RoomLayout, seed: number, depthOf: (x: number, y: number) => number): Phaser.GameObjects.Container | null {
  const friend = friendOf(seed);
  const host = layout.furniture.find((f) => f.piece === 'host');
  if (friend === null || host === undefined) return null;
  const look = HOMES_TUNING.friends[friend];
  const at = toWorld({ x: host.c + 0.5, y: host.r + 0.5 });
  const s = worldToScreen(at.x, at.y);
  const shadow = new Phaser.GameObjects.Image(scene, 6 * ART_SCALE, 2 * ART_SCALE, 'fx-shadow').setScale(0.2, 0.2).setTint(0x3b2752).setAlpha(0.45);
  const body = new Phaser.GameObjects.Graphics(scene);
  drawGuardian(body, seatColors(look.seat), 1, { hat: look.hat, shades: look.shades, outfit: '' });
  const name = new Phaser.GameObjects.Text(scene, 0, -GUARDIAN_HEIGHT - 8 * ART_SCALE, look.name, {
    fontFamily: NAME_FONT, fontSize: '14px', fontStyle: '700', color: '#bff0d8', stroke: '#2a1a33', strokeThickness: 4,
  }).setOrigin(0.5, 1);
  const root = new Phaser.GameObjects.Container(scene, s.x, s.y, [shadow, body, name]).setDepth(depthOf(at.x, at.y));
  entities.add(root);
  return root;
}

export class InteriorView {
  readonly #parts: Phaser.GameObjects.Graphics[] = [];
  readonly #friend: Phaser.GameObjects.Container | null;
  readonly #spots: { readonly spot: RoomSpot; readonly g: Phaser.GameObjects.Graphics }[] = [];
  #marked: RoomSpot | null = null;

  constructor(scene: Phaser.Scene, ground: Phaser.GameObjects.Layer, entities: Phaser.GameObjects.Layer, layout: RoomLayout, room: RoomKind, seed: number, depthOf: (x: number, y: number) => number) {
    const at = worldToScreen(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y);
    const make = (): Phaser.GameObjects.Graphics => {
      const g = new Phaser.GameObjects.Graphics(scene).setPosition(at.x, at.y);
      this.#parts.push(g);
      return g;
    };
    const floor = make();
    const back = make();
    const front = make();
    drawRoomShell(floor, back, front, layout, room, seed);
    ground.add([floor, back]);
    for (const spot of layout.spots) {
      const g = make();
      drawSpot(g, spot, false);
      this.#spots.push({ spot, g });
    }
    const corner = toWorld({ x: layout.w, y: layout.d });
    entities.add(front.setDepth(depthOf(corner.x, corner.y) + 1));
    for (const f of layout.furniture) {
      const g = make();
      drawPiece(g, f, layout, room, seed);
      if (f.piece === 'rug' || f.piece === 'rangoli') {
        ground.add(g);
        continue;
      }
      const p = toWorld(pieceFront(f, layout));
      entities.add(g.setDepth(depthOf(p.x, p.y)));
    }
    ground.add(this.#spots.map((s) => s.g));
    this.#friend = drawFriend(scene, entities, layout, seed, depthOf);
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

  destroy(): void {
    this.#friend?.destroy();
    for (const g of this.#parts) g.destroy();
    this.#parts.length = 0;
    this.#spots.length = 0;
  }
}
