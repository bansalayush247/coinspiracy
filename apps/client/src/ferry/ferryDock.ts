// The ferry stop on each island: the ferry moored at the dock, a sign post and a ring on the boards where it boards,
// the "Ferry to" button in the HUD, and the stop's mark on the city minimap.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { CITY_HEIGHT, FERRY_TUNING, atFerryStop, ferryDestination, type FerryIsland } from '@byzantine-council/shared/city';
import { P, fan } from '../beach/beachArt.js';
import { FERRY_LANDING } from '../city/citySeafront.js';
import { drawShip } from '../city/shipArt.js';
import { ART_SCALE, TILE_H, TILE_W, isoDepth, worldToScreen } from '../game/iso.js';
import { t } from '../i18n/index.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const RING = 0x8fd3ff;

/** Draws the moored ferry, its sign and its boarding ring; `depthOf` sorts them among the island's other things. */
export function drawFerryDock(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, island: FerryIsland, depthOf: (x: number, y: number) => number, reduced: boolean): void {
  const stop = FERRY_TUNING.stops[island];
  const at = worldToScreen(stop.ship.x, stop.ship.y);
  const along = stop.ship.heading === 'e' || stop.ship.heading === 'w';
  const back = { x: stop.ship.x - (along ? FERRY_TUNING.hull.length : FERRY_TUNING.hull.beam) / 2, y: stop.ship.y - (along ? FERRY_TUNING.hull.beam : FERRY_TUNING.hull.length) / 2 };
  const ship = scene.add.graphics().setPosition(at.x, at.y).setDepth(depthOf(back.x, back.y));
  drawShip(ship, 'ferry', stop.ship.heading, stop.ship.seed, false);
  layer.add(ship);
  if (!reduced) scene.tweens.add({ targets: ship, y: at.y + 1.6 * ART_SCALE, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  if (island === 'city') drawLanding(scene, layer, depthOf);
  const spot = worldToScreen(stop.at.x, stop.at.y);
  const ring = scene.add.graphics().setPosition(spot.x, spot.y).setDepth(isoDepth(stop.at.x, stop.at.y) - TILE_H);
  drawBoardingSpot(ring, Math.atan2(stop.ship.y - stop.at.y, stop.ship.x - stop.at.x));
  layer.add(ring);
  if (!reduced) scene.tweens.add({ targets: ring, alpha: { from: 1, to: 0.6 }, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  const post = worldToScreen(stop.sign.x, stop.sign.y);
  const sign = scene.add.graphics().setPosition(post.x, post.y).setDepth(depthOf(stop.sign.x, stop.sign.y));
  drawSign(sign);
  layer.add(sign);
  const label = scene.add
    .text(post.x, post.y - 108 * ART_SCALE, t('ferry.sign').toUpperCase(), { fontFamily: FONT, fontSize: '20px', fontStyle: '900', color: '#2a1a33', resolution: 2 })
    .setOrigin(0.5)
    .setDepth(depthOf(stop.sign.x, stop.sign.y) + 1);
  if (label.width > 66 * ART_SCALE) label.setScale((66 * ART_SCALE) / label.width);
  layer.add(label);
}

// The boarding spot painted on the boards: a dashed ring with a soft fill and three chevrons pointing at the ferry.
function drawBoardingSpot(g: Phaser.GameObjects.Graphics, toShip: number): void {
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

// The city's ferry pier: a timber deck flush with the promenade, its edge beam and pilings standing in the water,
// and mooring bollards and a lifebuoy along the berth where the ferry ties up.
function drawLanding(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, depthOf: (x: number, y: number) => number): void {
  const s = ART_SCALE;
  const { left: x0, top: y0, width, height } = FERRY_LANDING;
  const x1 = x0 + width;
  const y1 = y0 + height;
  const deck = scene.add.graphics().setDepth(-2);
  layer.add(deck);
  // Pilings first, so the deck's edge passes in front of their tops.
  const piling = (x: number, y: number): void => {
    const w = 0.065;
    fan(deck, 0x5a3e2a, [P(x - w, y + w, 2), P(x + w, y + w, 2), P(x + w, y + w, -16), P(x - w, y + w, -16)]);
    fan(deck, 0x45301f, [P(x + w, y + w, 2), P(x + w, y - w, 2), P(x + w, y - w, -16), P(x + w, y + w, -16)]);
    const foot = P(x, y + w, -16);
    deck.fillStyle(0xe8f6f6, 0.5);
    deck.fillEllipse(foot.x, foot.y, 20 * s, 7 * s);
  };
  for (let x = x0 + 0.18; x < x1; x += 0.6) piling(x, y1 + 0.05);
  for (let y = y0 + 0.4; y < y1; y += 0.6) piling(x1 + 0.05, y);
  // Edge beams down to the water on the two sides that face the camera.
  fan(deck, 0x6e4e34, [P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, -7), P(x0, y1, -7)]);
  fan(deck, 0x553b27, [P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, -7), P(x1, y0, -7)]);
  fan(deck, 0x3f2c1d, [P(x0, y1, -7), P(x1, y1, -7), P(x1, y1, -8.5), P(x0, y1, -8.5)], 0.6);
  // The deck: boards running out to the berth, every other one a shade lighter, with dark seams.
  fan(deck, 0xa9805a, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]);
  const board = 0.2;
  for (let x = x0, i = 0; x < x1 - 0.01; x += board, i++) {
    const xr = Math.min(x1, x + board);
    if (i % 2 === 0) fan(deck, 0xb88f66, [P(x, y0), P(xr, y0), P(xr, y1), P(x, y1)]);
    deck.lineStyle(1 * s, 0x6e5038, 0.6);
    const a = P(xr, y0);
    const b = P(xr, y1);
    deck.lineBetween(a.x, a.y, b.x, b.y);
  }
  deck.lineStyle(1.6 * s, 0xd6b48a, 0.8);
  const e0 = P(x0, y1);
  const e1 = P(x1, y1);
  deck.lineBetween(e0.x, e0.y, e1.x, e1.y);
  // Bollards and a lifebuoy along the berth stand up among the people, so they sort with them.
  const kit = scene.add.graphics().setDepth(depthOf((x0 + x1) / 2, y1 - 0.1));
  layer.add(kit);
  for (const bx of [x0 + 0.35, x1 - 0.45]) {
    const base = P(bx, y1 - 0.14, 0);
    kit.fillStyle(0x24202a, 1);
    kit.fillRect(base.x - 4 * s, base.y - 9 * s, 8 * s, 9 * s);
    kit.fillEllipse(base.x, base.y, 8 * s, 3.4 * s);
    kit.fillStyle(0x3a3540, 1);
    kit.fillEllipse(base.x, base.y - 9 * s, 10 * s, 4.2 * s);
    kit.fillStyle(0x5a5562, 1);
    kit.fillEllipse(base.x - 1 * s, base.y - 9.6 * s, 5 * s, 2 * s);
  }
  const post = P(x1 - 0.12, y0 + 0.28, 0);
  kit.fillStyle(0xe9e1d2, 1);
  kit.fillRect(post.x - 1.6 * s, post.y - 30 * s, 3.2 * s, 30 * s);
  kit.lineStyle(4 * s, 0xf08a3a, 1);
  kit.strokeCircle(post.x, post.y - 22 * s, 6 * s);
  kit.lineStyle(4 * s, 0xf6f2ea, 1);
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    kit.beginPath();
    kit.arc(post.x, post.y - 22 * s, 6 * s, a, a + 0.42);
    kit.strokePath();
  }
}

// A post with a blue board: the word on top, a little white ferry under it.
function drawSign(g: Phaser.GameObjects.Graphics): void {
  const s = ART_SCALE;
  g.fillStyle(0x2a1a33, 0.25);
  g.fillEllipse(4 * s, 2 * s, 22 * s, 8 * s);
  g.fillStyle(0x5a4636, 1);
  g.fillRect(-2.5 * s, -74 * s, 5 * s, 74 * s);
  g.fillStyle(0x2a1a33, 1);
  g.fillRoundedRect(-38 * s, -122 * s, 76 * s, 50 * s, 6 * s);
  g.fillStyle(RING, 1);
  g.fillRoundedRect(-35 * s, -119 * s, 70 * s, 44 * s, 5 * s);
  g.fillStyle(0x2c5a8a, 1);
  g.fillRect(-30 * s, -80 * s, 60 * s, 2.5 * s);
  g.fillStyle(0xfff6e6, 1);
  g.fillTriangle(-20 * s, -88 * s, 22 * s, -88 * s, 15 * s, -81 * s);
  g.fillTriangle(-20 * s, -88 * s, 15 * s, -81 * s, -16 * s, -81 * s);
  g.fillRect(-13 * s, -94 * s, 23 * s, 6 * s);
  g.fillStyle(0x2c5a8a, 1);
  for (let i = 0; i < 4; i++) g.fillRect((-10 + i * 5.5) * s, -92.5 * s, 2.5 * s, 2.5 * s);
  g.fillStyle(0xe0574b, 1);
  g.fillRect(-7 * s, -99 * s, 4.5 * s, 5 * s);
}

/** The "Ferry to …" HUD button for one island: shown while a guardian on foot stands at the stop. */
export class FerryButton {
  readonly #to: FerryIsland;

  constructor(
    private readonly button: HTMLButtonElement,
    private readonly island: FerryIsland,
    onBoard: () => void,
  ) {
    this.#to = ferryDestination(island);
    button.addEventListener('click', () => {
      if (!button.hidden) onBoard();
    });
  }

  /** Whether the button is showing, so E boards the ferry. */
  get shown(): boolean {
    return !this.button.hidden;
  }

  /** Shows the button at the stop when the guardian can board; `open` says whether the other island is open to them. */
  update(pos: Vec2 | null, canBoard: boolean, open: boolean): void {
    const here = canBoard && pos !== null && atFerryStop(this.island, pos);
    this.button.hidden = !here;
    if (!here) return;
    const label = t(this.#to === 'beach' ? 'ferry.toBeach' : 'ferry.toCity');
    if (this.button.firstChild?.textContent !== label) this.button.firstChild?.replaceWith(document.createTextNode(label));
    const small = this.button.querySelector('small');
    const hint = open ? t('ferry.board') : t('ferry.lockedKey');
    if (small !== null && small.textContent !== hint) small.textContent = hint;
    this.button.classList.toggle('locked', !open);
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
