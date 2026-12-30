// A ferry stop: the ferry moored at the dock, a timber pier, the departures board and the ring on the boards where it
// boards; the "Ferry terminal" button in the HUD, and the stop's mark on the city minimap. Every port draws its stop
// from these, the towns from the ferry's tuning and the explorer islands from their jetty.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { CITY_HEIGHT, FERRY_TUNING, type FerryIsland } from '@byzantine-council/shared/city';
import { P, fan } from '../beach/beachArt.js';
import { FERRY_LANDING } from '../city/citySeafront.js';
import { makeShip } from '../city/shipPictures.js';
import { ART_SCALE, TILE_H, TILE_W, isoDepth, worldToScreen } from '../game/iso.js';
import { t } from '../i18n/index.js';
import { dockPiece } from './dockPictures.js';
import { PORT_COLORS } from './routes.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const RING = 0x8fd3ff;
const BOARD = 0x1d3352;
const FRAME = 0x2a1a33;

/** A timber pier: its boards in world tiles, the side the ferry ties up along, how far below the deck the water is, and whose pictures it wears. */
export interface PierSpec {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly berth: 'south' | 'east';
  readonly water: number;
  readonly picture: 'city' | 'island';
}

/** Where a stop's pieces stand: the boarding spot, the moored ferry, the departures board and, if built, its pier. */
export interface DockSite {
  readonly at: Vec2;
  readonly ship: { readonly x: number; readonly y: number; readonly heading: 'n' | 's' | 'e' | 'w' };
  readonly sign: Vec2;
  readonly pier?: PierSpec;
}

/** The city's ferry pier, flush with the promenade. */
export const CITY_PIER: PierSpec = { ...FERRY_LANDING, berth: 'south', water: 16, picture: 'city' };

/** Draws a town's ferry stop; `depthOf` sorts its pieces among the island's other things. */
export function drawFerryDock(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, island: FerryIsland, depthOf: (x: number, y: number) => number, reduced: boolean): void {
  const stop = FERRY_TUNING.stops[island];
  drawDock(scene, layer, island === 'city' ? { ...stop, pier: CITY_PIER } : stop, depthOf, reduced);
}

/** Draws a ferry stop: the moored ferry rocking at its berth, the pier under it, the boarding ring and the board. */
export function drawDock(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, site: DockSite, depthOf: (x: number, y: number) => number, reduced: boolean): void {
  const at = worldToScreen(site.ship.x, site.ship.y);
  const along = site.ship.heading === 'e' || site.ship.heading === 'w';
  const back = { x: site.ship.x - (along ? FERRY_TUNING.hull.length : FERRY_TUNING.hull.beam) / 2, y: site.ship.y - (along ? FERRY_TUNING.hull.beam : FERRY_TUNING.hull.length) / 2 };
  const ship = makeShip(scene, 'ferry', FERRY_TUNING.paint, site.ship.heading).g.setPosition(at.x, at.y).setDepth(depthOf(back.x, back.y));
  layer.add(ship);
  if (!reduced) scene.tweens.add({ targets: ship, y: at.y + 1.6 * ART_SCALE, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  if (site.pier !== undefined) {
    const { left, top, width, height, berth } = site.pier;
    const kit = depthOf(left + width / 2, top + height - 0.1);
    layer.add(pierDeck(scene, site.pier).setDepth(-2));
    // A ferry along the south side stands in front of the bollards there.
    layer.add(pierKit(scene, site.pier).setDepth(berth === 'south' ? Math.min(kit, ship.depth - 1) : kit));
  }
  const spot = worldToScreen(site.at.x, site.at.y);
  const ring = scene.add.graphics().setPosition(spot.x, spot.y).setDepth(isoDepth(site.at.x, site.at.y) - TILE_H);
  drawBoardingSpot(ring, Math.atan2(site.ship.y - site.at.y, site.ship.x - site.at.x));
  layer.add(ring);
  if (!reduced) scene.tweens.add({ targets: ring, alpha: { from: 1, to: 0.6 }, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  const post = worldToScreen(site.sign.x, site.sign.y);
  layer.add(departureBoard(scene).setPosition(post.x, post.y).setDepth(depthOf(site.sign.x, site.sign.y)));
  layer.add(boardLabel(scene, post.x, post.y).setDepth(depthOf(site.sign.x, site.sign.y) + 1));
}

/** A pier's deck standing in the world: its picture, or the drawing until that has arrived. */
export function pierDeck(scene: Phaser.Scene, pier: PierSpec): Phaser.GameObjects.Container {
  return dockPiece(scene, `${pier.picture}-deck`, P(pier.left, pier.top), (g) => { drawPierDeck(g, pier); });
}

/** A pier's bollards and life ring standing in the world: their picture, or the drawing until that has arrived. */
export function pierKit(scene: Phaser.Scene, pier: PierSpec): Phaser.GameObjects.Container {
  return dockPiece(scene, `${pier.picture}-kit`, P(pier.left, pier.top), (g) => { drawPierKit(g, pier); });
}

/** The departures board about its foot, without its words: its picture, or the drawing until that has arrived. */
export function departureBoard(scene: Phaser.Scene): Phaser.GameObjects.Container {
  return dockPiece(scene, 'board', { x: 0, y: 0 }, drawDepartureBoard);
}

/** The word on the departures board's header, placed over a board drawn at `x`, `y`. */
export function boardLabel(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Text {
  const label = scene.add
    .text(x, y - 121 * ART_SCALE, t('ferry.sign').toUpperCase(), { fontFamily: FONT, fontSize: '20px', fontStyle: '900', color: '#2a1a33', resolution: 2 })
    .setOrigin(0.5);
  if (label.width > 58 * ART_SCALE) label.setScale((58 * ART_SCALE) / label.width);
  return label;
}

/** The boarding spot painted on the boards, about its middle: a dashed ring with a soft fill and three chevrons pointing at the ferry. */
export function drawBoardingSpot(g: Phaser.GameObjects.Graphics, toShip: number): void {
  const s = ART_SCALE;
  const rx = (FERRY_TUNING.reach * TILE_W * Math.SQRT2) / 2;
  const ry = rx / 2;
  g.fillStyle(RING, 0.16);
  g.fillEllipse(0, 0, rx * 2, ry * 2, 48);
  g.lineStyle(2.6 * s, 0xf4fbff, 0.9);
  const dashes = 24;
  for (let i = 0; i < dashes; i += 1) {
    if (i % 2 === 1) continue;
    const a0 = (i / dashes) * Math.PI * 2;
    const a1 = ((i + 1) / dashes) * Math.PI * 2;
    g.beginPath();
    for (let k = 0; k <= 4; k++) {
      const a = a0 + ((a1 - a0) * k) / 4;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokePath();
  }
  // Chevrons in screen space, along the direction to the ship as it appears on screen.
  const dir = { x: Math.cos(toShip) - Math.sin(toShip), y: (Math.cos(toShip) + Math.sin(toShip)) / 2 };
  const len = Math.hypot(dir.x, dir.y) || 1;
  const ux = dir.x / len;
  const uy = dir.y / len;
  const nx = -uy;
  const ny = ux;
  for (let i = 0; i < 3; i++) {
    const d = (-0.35 + i * 0.32) * rx;
    const tip = { x: ux * (d + 0.16 * rx), y: uy * (d + 0.16 * rx) };
    const back = { x: ux * d, y: uy * d };
    g.lineStyle(3 * s, RING, 0.95 - i * 0.12);
    g.lineBetween(back.x + nx * 0.16 * rx, back.y + ny * 0.16 * ry * 2, tip.x, tip.y);
    g.lineBetween(back.x - nx * 0.16 * rx, back.y - ny * 0.16 * ry * 2, tip.x, tip.y);
  }
}

/** A pier's deck in world space: pilings standing in the water, edge beams, and boards with dark seams. */
export function drawPierDeck(g: Phaser.GameObjects.Graphics, pier: PierSpec): void {
  const s = ART_SCALE;
  const { left: x0, top: y0, width, height, water } = pier;
  const x1 = x0 + width;
  const y1 = y0 + height;
  // Pilings first, so the deck's edge passes in front of their tops.
  const piling = (x: number, y: number): void => {
    const w = 0.065;
    fan(g, 0x5a3e2a, [P(x - w, y + w, 2), P(x + w, y + w, 2), P(x + w, y + w, -water), P(x - w, y + w, -water)]);
    fan(g, 0x45301f, [P(x + w, y + w, 2), P(x + w, y - w, 2), P(x + w, y - w, -water), P(x + w, y + w, -water)]);
    const foot = P(x, y + w, -water);
    g.fillStyle(0xe8f6f6, 0.5);
    g.fillEllipse(foot.x, foot.y, 20 * s, 7 * s);
  };
  for (let x = x0 + 0.18; x < x1; x += 0.6) piling(x, y1 + 0.05);
  for (let y = y0 + 0.4; y < y1; y += 0.6) piling(x1 + 0.05, y);
  // Edge beams down toward the water on the two sides that face the camera.
  fan(g, 0x6e4e34, [P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, -7), P(x0, y1, -7)]);
  fan(g, 0x553b27, [P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, -7), P(x1, y0, -7)]);
  fan(g, 0x3f2c1d, [P(x0, y1, -7), P(x1, y1, -7), P(x1, y1, -8.5), P(x0, y1, -8.5)], 0.6);
  // Boards run out to the berth, every other one a shade lighter, with dark seams between them.
  fan(g, 0xa9805a, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]);
  const board = 0.2;
  const across = height > width;
  const from = across ? y0 : x0;
  const to = across ? y1 : x1;
  for (let v = from, i = 0; v < to - 0.01; v += board, i++) {
    const w = Math.min(to, v + board);
    const quad = across ? [P(x0, v), P(x1, v), P(x1, w), P(x0, w)] : [P(v, y0), P(w, y0), P(w, y1), P(v, y1)];
    if (i % 2 === 0) fan(g, 0xb88f66, quad);
    g.lineStyle(1 * s, 0x6e5038, 0.6);
    const a = across ? P(x0, w) : P(w, y0);
    const b = across ? P(x1, w) : P(w, y1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  g.lineStyle(1.6 * s, 0xd6b48a, 0.8);
  const e0 = P(x0, y1);
  const e1 = P(x1, y1);
  g.lineBetween(e0.x, e0.y, e1.x, e1.y);
  const f0 = P(x1, y0);
  g.lineBetween(f0.x, f0.y, e1.x, e1.y);
}

/** A pier's kit in world space: mooring bollards along the berth and a lifebuoy on its post. */
export function drawPierKit(g: Phaser.GameObjects.Graphics, pier: PierSpec): void {
  const s = ART_SCALE;
  const { left: x0, top: y0, width, height } = pier;
  const x1 = x0 + width;
  const y1 = y0 + height;
  const bollards = pier.berth === 'south' ? [P(x0 + 0.35, y1 - 0.14), P(x1 - 0.45, y1 - 0.14)] : [P(x1 - 0.14, y0 + 1.7), P(x1 - 0.14, y1 - 0.45)];
  for (const base of bollards) {
    g.fillStyle(0x24202a, 1);
    g.fillRect(base.x - 4 * s, base.y - 9 * s, 8 * s, 9 * s);
    g.fillEllipse(base.x, base.y, 8 * s, 3.4 * s);
    g.fillStyle(0x3a3540, 1);
    g.fillEllipse(base.x, base.y - 9 * s, 10 * s, 4.2 * s);
    g.fillStyle(0x5a5562, 1);
    g.fillEllipse(base.x - 1 * s, base.y - 9.6 * s, 5 * s, 2 * s);
  }
  const post = pier.berth === 'south' ? P(x1 - 0.12, y0 + 0.28) : P(x0 + 0.12, y1 - 0.4);
  g.fillStyle(0xe9e1d2, 1);
  g.fillRect(post.x - 1.6 * s, post.y - 30 * s, 3.2 * s, 30 * s);
  g.lineStyle(4 * s, 0xf08a3a, 1);
  g.strokeCircle(post.x, post.y - 22 * s, 6 * s);
  g.lineStyle(4 * s, 0xf6f2ea, 1);
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    g.beginPath();
    g.arc(post.x, post.y - 22 * s, 6 * s, a, a + 0.42);
    g.strokePath();
  }
}

/** The departures board on its two posts, drawn about its foot: a blue header and three lines of island departures. */
export function drawDepartureBoard(g: Phaser.GameObjects.Graphics): void {
  const s = ART_SCALE;
  g.fillStyle(FRAME, 0.25);
  g.fillEllipse(4 * s, 2 * s, 74 * s, 12 * s);
  for (const x of [-27, 27]) {
    g.fillStyle(0x5a4636, 1);
    g.fillRect((x - 2.5) * s, -76 * s, 5 * s, 76 * s);
    g.fillStyle(0x3f3026, 1);
    g.fillRect((x + 1) * s, -76 * s, 1.5 * s, 76 * s);
  }
  g.fillStyle(FRAME, 1);
  g.fillRoundedRect(-40 * s, -134 * s, 80 * s, 62 * s, 6 * s);
  g.fillStyle(BOARD, 1);
  g.fillRoundedRect(-37 * s, -131 * s, 74 * s, 56 * s, 4 * s);
  g.fillStyle(RING, 1);
  g.fillRoundedRect(-37 * s, -131 * s, 74 * s, 19 * s, { tl: 4 * s, tr: 4 * s, bl: 0, br: 0 });
  // A little white ferry at the header's left, under the word.
  g.fillStyle(0xfff6e6, 1);
  g.fillTriangle(-34 * s, -118 * s, -22 * s, -118 * s, -24 * s, -115 * s);
  g.fillTriangle(-34 * s, -118 * s, -24 * s, -115 * s, -32 * s, -115 * s);
  g.fillRect(-31 * s, -121 * s, 6 * s, 3 * s);
  const rows: readonly (readonly [number, number, number])[] = [
    [PORT_COLORS.mint, 30, 0x5fd3b0],
    [PORT_COLORS.beach, 22, 0x5fd3b0],
    [PORT_COLORS.council, 26, 0xffb35c],
  ];
  for (const [i, [dot, length, status]] of rows.entries()) {
    const y = -104 + i * 11;
    g.fillStyle(dot, 1);
    g.fillCircle(-29 * s, y * s, 3 * s);
    g.fillStyle(0xdfe9f7, 0.85);
    g.fillRoundedRect(-23 * s, (y - 1.6) * s, length * s, 3.2 * s, 1.6 * s);
    g.fillStyle(status, 1);
    g.fillRoundedRect(14 * s, (y - 3) * s, 19 * s, 6 * s, 3 * s);
    g.fillStyle(0xffffff, 0.12);
    g.fillRect(-35 * s, (y + 4.5) * s, 70 * s, 0.8 * s);
  }
}

/** The "Ferry terminal" HUD button: shown while a guardian on foot stands at a ferry stop. */
export class FerryButton {
  constructor(
    private readonly button: HTMLButtonElement,
    private readonly near: (pos: Vec2) => boolean,
    onBoard: () => void,
  ) {
    button.addEventListener('click', () => {
      if (!button.hidden) onBoard();
    });
  }

  /** Whether the button is showing, so E opens the departures. */
  get shown(): boolean {
    return !this.button.hidden;
  }

  /** Shows the button while the guardian at `pos` stands at the stop and may board. */
  update(pos: Vec2 | null, canBoard: boolean): void {
    const here = canBoard && pos !== null && this.near(pos);
    this.button.hidden = !here;
    if (!here) return;
    const label = t('ferry.terminal');
    if (this.button.firstChild?.textContent !== label) this.button.firstChild?.replaceWith(document.createTextNode(label));
    const small = this.button.querySelector('small');
    const hint = t('ferry.departuresKey');
    if (small !== null && small.textContent !== hint) small.textContent = hint;
  }

  /** Hides the button, as on leaving the island. */
  hide(): void {
    this.button.hidden = true;
  }
}

/** Marks the city's ferry stop on the minimap: a blue boat-shaped badge on the seafront. */
export function markFerryOnMinimap(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const p = FERRY_TUNING.stops.city.at;
  const x = p.x - p.y + CITY_HEIGHT;
  const y = (p.x + p.y) / 2;
  ctx.fillStyle = '#2a1a33';
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8fd3ff';
  ctx.beginPath();
  ctx.moveTo(x - 4.5, y - 0.5);
  ctx.lineTo(x + 4.5, y - 0.5);
  ctx.lineTo(x + 2.5, y + 3);
  ctx.lineTo(x - 2.5, y + 3);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(x - 1.5, y - 3.5, 3, 3);
}
