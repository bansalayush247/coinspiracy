// The cabin's side walls, which come into view when the driver looks aside: the door under its wide open window, the post
// behind it with the belt, and what the car has after that. Each is painted once, seen square on, and the page turns it in
// space like a wall of a room.
import { mix } from '../game/palette.js';
import { WING_LIT, bodyPaint, wingBeside } from './cockpitBonnet.js';
import { doorMeets, doorPaint, paintLining, paintSill } from './cockpitCabin.js';
import type { CockpitLayout, Side } from './cockpitLayout.js';
import { css, fillShape, linear, metal, TRIM, type Cabin, type Ctx } from './cockpitPaint.js';
import { bolt, paintPanel } from './cockpitPanel.js';
import { roomFor } from './look.js';

/** How far a wall is painted past the line where it meets the front of the cabin, in CSS pixels, so that no gap shows between them. */
export const LAP = 8;

// The post behind the door stands this far behind the driver's eyes, as a share of the room's half width, and is this wide.
const POST = { behind: 0.2, width: 118 } as const;

/**
 * Paints a side wall. Across runs from where it meets the front of the cabin, at 0, back past the driver to the wall's
 * full length; down is the page's own.
 */
export function paintSideWall(ctx: Ctx, l: CockpitLayout, side: Side, carColor: number, cab: Cabin): void {
  const { u, wall, sheet } = l;
  const { look } = cab;
  const { sill, strip, depth } = doorMeets(l, side);
  const post = postAt(l);
  const after = post + POST.width * u;

  paintPane(ctx, l, cab, sill, 0, post);
  if (look.rear) paintPane(ctx, l, cab, sill, after, wall);
  if (side < 0) paintWing(ctx, l, carColor, cab, sill);

  // The door, then whatever the car has behind it, under one line of windows.
  ctx.fillStyle = doorPaint(ctx, l, cab);
  ctx.fillRect(-LAP, sill, wall + LAP, sheet.y1 - sill);
  paintSill(ctx, l, [[-LAP, sill], [wall, sill]], cab);
  paintPanel(ctx, l, cab, -LAP, post, () => strip, () => strip + depth);
  if (look.door === 'grab') paintGrab(ctx, cab, post * 0.5, sill + 33 * u, u);
  else if (look.door === 'crank') paintCrank(ctx, cab, post * 0.56, sill + 50 * u, u);
  else paintSwitches(ctx, cab, post * 0.5, sill + 25 * u, u);
  paintPin(ctx, cab, post - 46 * u, sill, u);

  paintShut(ctx, post, sill, sheet.y1, u);
  if (l.shape === 'tall') paintShut(ctx, 0, sill, sheet.y1, u);

  if (!look.rear) paintBlind(ctx, l, cab, sill, after);
  paintPost(ctx, l, cab, sill, post);
  paintLining(ctx, l, -LAP, wall, cab);
  // It is darker towards the back of the cabin.
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = linear(ctx, 0, 0, wall, 0, [[0, css(TRIM.ink, 0)], [0.6, css(TRIM.ink, 0.06)], [1, css(TRIM.ink, 0.34)]]);
  ctx.fillRect(-LAP, sheet.y0, wall + LAP, sheet.y1 - sheet.y0);
  ctx.restore();
}

/** Where the post behind the door begins along a side wall. */
export function postAt({ w, h, fov, horizon, sheet }: CockpitLayout): number {
  return roomFor(w, h, fov, horizon).far + (w / 2 - sheet.x0) * POST.behind;
}

// The dark line where a door shuts, with the shade beside it.
function paintShut(ctx: Ctx, x: number, y0: number, y1: number, u: number): void {
  ctx.fillStyle = linear(ctx, x - 3 * u, 0, x + 16 * u, 0, [[0, css(TRIM.ink, 0.85)], [0.3, css(TRIM.ink, 0.4)], [1, css(TRIM.ink, 0)]]);
  ctx.fillRect(x - 3 * u, y0 + 3 * u, 19 * u, y1 - y0);
}

// Window glass: two faint glints and nothing else, so the street shows through it.
function paintPane(ctx: Ctx, l: CockpitLayout, cab: Cabin, sill: number, x0: number, x1: number): void {
  const { roof } = l;
  const slant = (sill - roof) * 0.36;
  for (const [from, width, alpha] of [[0.3, 0.1, 0.05], [0.44, 0.03, 0.045]] as const) {
    const x = x0 + (x1 - x0) * from;
    const wide = (x1 - x0) * width;
    fillShape(ctx, css(cab.sky, alpha * cab.shine), [[x + slant, roof], [x + slant + wide, roof], [x + wide, sill], [x, sill]]);
  }
}

// The far wing of the bonnet, running on past the front of the cabin until the door hides it.
function paintWing(ctx: Ctx, l: CockpitLayout, carColor: number, cab: Cabin, sill: number): void {
  const { height, until } = wingBeside(l, sill);
  if (height >= sill) return;
  const drop = sill - height;
  const wing = [[-LAP, height], [0, height], [until * 0.4, height + drop * 0.28], [until * 0.75, height + drop * 0.66], [until, sill + 2], [-LAP, sill + 2]] as const;
  fillShape(ctx, bodyPaint(ctx, l, carColor, cab), wing);
  fillShape(ctx, linear(ctx, 0, 0, until, 0, [[0, css(0xffffff, WING_LIT * cab.shine)], [1, css(0xffffff, 0)]]), wing);
}

// The post the door shuts against, with the belt running over it.
function paintPost(ctx: Ctx, l: CockpitLayout, cab: Cabin, sill: number, x: number): void {
  const { u, roof, sheet } = l;
  const { trim, tone } = cab;
  const w = POST.width * u;
  fillShape(ctx, linear(ctx, x, 0, x + w, 0, [
    [0, css(tone(mix(trim.lining, TRIM.ink, 0.3)))], [0.16, css(tone(trim.liningLit))], [0.6, css(tone(trim.lining))], [1, css(tone(mix(trim.lining, TRIM.ink, 0.45)))],
  ]), [[x + 10 * u, roof - 4 * u], [x + w - 6 * u, roof - 4 * u], [x + w, sill + 6 * u], [x, sill + 6 * u]]);
  for (const [top, foot] of [[x + 10 * u, x], [x + w - 10 * u, x + w - 4 * u]] as const) {
    fillShape(ctx, css(TRIM.rubber, 0.9), [[top, roof - 4 * u], [top + 4 * u, roof - 4 * u], [foot + 4 * u, sill + 6 * u], [foot, sill + 6 * u]]);
  }
  // The belt comes down from its ring to the seat.
  const ring = { x: x + w * 0.52, y: roof + (sill - roof) * 0.2 };
  const strap = (from: number, to: number, fill: string): void => {
    fillShape(ctx, fill, [[ring.x + from * u, ring.y], [ring.x + to * u, ring.y], [ring.x + (to + 22) * u, sheet.y1], [ring.x + (from + 22) * u, sheet.y1]]);
  };
  strap(-15, 15, css(tone(0x24222a)));
  strap(-12, -9, css(tone(trim.thread), 0.55));
  strap(9, 12, css(tone(trim.thread), 0.55));
  ctx.fillStyle = metal(ctx, cab, 0, ring.y - 12 * u, 0, ring.y + 8 * u);
  ctx.beginPath();
  ctx.roundRect(ring.x - 21 * u, ring.y - 12 * u, 42 * u, 19 * u, 8 * u);
  ctx.fill();
  ctx.fillStyle = css(tone(0x24222a));
  ctx.fillRect(ring.x - 15 * u, ring.y - 5 * u, 30 * u, 7 * u);
}

// A closed side behind the door, as on a van or a pickup, in the lining's colour with a pressed rib.
function paintBlind(ctx: Ctx, l: CockpitLayout, cab: Cabin, sill: number, x: number): void {
  const { u, roof, wall } = l;
  const { trim, tone } = cab;
  ctx.fillStyle = linear(ctx, 0, roof, 0, sill, [[0, css(tone(trim.lining))], [0.5, css(tone(mix(trim.lining, trim.liningLit, 0.4)))], [1, css(tone(mix(trim.lining, TRIM.ink, 0.25)))]]);
  ctx.fillRect(x - 8 * u, roof - 4 * u, wall - x + 8 * u, sill - roof + 10 * u);
  const y = roof + (sill - roof) * 0.45;
  ctx.fillStyle = css(TRIM.ink, 0.22);
  ctx.fillRect(x, y, wall - x, 5 * u);
  ctx.fillStyle = css(cab.sky, 0.2 * cab.shine);
  ctx.fillRect(x, y + 5 * u, wall - x, 2 * u);
}

// The pin that locks the door, standing up out of the sill.
function paintPin(ctx: Ctx, cab: Cabin, x: number, sill: number, u: number): void {
  ctx.fillStyle = css(TRIM.rubber);
  ctx.beginPath();
  ctx.ellipse(x, sill + 1 * u, 7.5 * u, 2.6 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = metal(ctx, cab, x - 4 * u, 0, x + 4 * u, 0);
  ctx.beginPath();
  ctx.roundRect(x - 4 * u, sill - 17 * u, 8 * u, 18 * u, [4 * u, 4 * u, 1 * u, 1 * u]);
  ctx.fill();
}

// Two rocker switches for the windows on a plate let into the door.
function paintSwitches(ctx: Ctx, cab: Cabin, x: number, y: number, u: number): void {
  const { trim, tone } = cab;
  const plate = (grow: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x - (58 + grow) * u, y - grow * u, (116 + grow * 2) * u, (25 + grow * 2) * u, (9 + grow) * u);
    ctx.fill();
  };
  plate(2, metal(ctx, cab, 0, y, 0, y + 25 * u));
  plate(0, css(tone(mix(trim.coverDark, TRIM.ink, 0.6))));
  for (const at of [-27, 27]) {
    ctx.fillStyle = linear(ctx, 0, y + 5 * u, 0, y + 20 * u, [[0, css(tone(mix(trim.coverLit, 0x8a8a94, 0.4)))], [0.5, css(tone(mix(trim.cover, 0x3a3a42, 0.5)))], [1, css(tone(mix(trim.coverLit, 0x6a6a74, 0.5)))]]);
    ctx.beginPath();
    ctx.roundRect(x + (at - 20) * u, y + 5 * u, 40 * u, 15 * u, 4 * u);
    ctx.fill();
    ctx.fillStyle = css(cab.night > 0.6 ? cab.look.face.glow : tone(trim.thread), 0.9);
    ctx.fillRect(x + (at - 5) * u, y + 11.5 * u, 10 * u, 2 * u);
  }
}

// A handle to wind the window down by.
function paintCrank(ctx: Ctx, cab: Cabin, x: number, y: number, u: number): void {
  const { tone } = cab;
  const disc = (cx: number, cy: number, r: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, r * u, 0, Math.PI * 2);
    ctx.fill();
  };
  const [kx, ky] = [x - 62 * u, y - 18 * u];
  disc(x, y + 2 * u, 21, css(TRIM.ink, 0.4));
  disc(x, y, 18, metal(ctx, cab, x - 14 * u, y - 14 * u, x + 14 * u, y + 14 * u));
  ctx.lineCap = 'round';
  for (const [width, stroke] of [[14, css(TRIM.ink, 0.45)], [10.5, metal(ctx, cab, 0, y - 24 * u, 0, y + 8 * u)]] as const) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width * u;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(kx, ky);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  disc(x, y, 8, css(tone(cab.trim.metalDark)));
  disc(kx, ky + 2 * u, 15, css(TRIM.ink, 0.4));
  disc(kx, ky, 13.5, linear(ctx, kx - 12 * u, ky - 12 * u, kx + 12 * u, ky + 12 * u, [[0, css(tone(0xfffaf0))], [0.5, css(tone(0xe4d6b8))], [1, css(tone(0x8f7a58))]]));
}

// A bar bolted to the door, to hold on to over rough ground.
function paintGrab(ctx: Ctx, cab: Cabin, x: number, y: number, u: number): void {
  const { tone, trim } = cab;
  const bar = (dy: number, grow: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x - (92 + grow) * u, y + (dy - 10 - grow) * u, (184 + grow * 2) * u, (20 + grow * 2) * u, (10 + grow) * u);
    ctx.fill();
  };
  bar(4, 2, css(TRIM.ink, 0.45));
  bar(0, 0, linear(ctx, 0, y - 10 * u, 0, y + 10 * u, [[0, css(tone(0x6b716f))], [0.3, css(tone(0x3a3f3d))], [1, css(tone(0x171a19))]]));
  for (const at of [-1, 1]) {
    ctx.fillStyle = css(tone(trim.thread));
    ctx.fillRect(x + (at * 60 - 5) * u, y - 10 * u, 10 * u, 20 * u);
    bolt(ctx, cab, x + at * 80 * u, y, 5.5 * u);
  }
}
