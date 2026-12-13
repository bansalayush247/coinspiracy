// The city's name signs for the car view: the same boards the buildings carry, painted big enough to read from the
// driver's seat, with their wood and iron as solid shapes. A building's far side, towards another street, has them too.
import { BUILDING_DOORS, FERRY_TUNING, LOCKED_DOORS, frontDoorBySeed } from '@byzantine-council/shared/city';
import { planFor, type Door, type Face } from '../city/signArt.js';
import { TALL } from '../game/iso.js';
import { t } from '../i18n/index.js';
import type { GroundHeight } from './cityMesh.js';
import type { Rod } from './solidPen.js';
import { SolidPen } from './solidPen.js';
import type { Board, V3 } from './types.js';

/** A board to be painted: where it hangs and how to paint it on a canvas `width` by `height` pixels. */
export interface StreetSign {
  /** The same for every copy of one board, which can then share a picture. */
  readonly key: string;
  readonly corners: Board['corners'];
  readonly width: number;
  readonly height: number;
  readonly paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

// Boards are drawn at 64 pixels a tile, and 2 to each art pixel of height.
const ACROSS = 64;
const UP = 2;
const IRON = 0x2a2530;
// Sacred places show one face to the street; every other building is finished on both.
const ONE_FRONT = new Set<Door['room']>(['temple', 'mandir']);

let doors: readonly Door[] | null = null;

/** Every building that carries a name sign, by its front door. */
export function signedDoors(): readonly Door[] {
  const seeds = (): Set<number> => new Set([...BUILDING_DOORS, ...LOCKED_DOORS].map((d) => d.building.seed));
  return (doors ??= [...seeds()].flatMap((seed) => frontDoorBySeed(seed) ?? []));
}

// The boards of a building's sign. A home's plate hangs over the ledge above its door, so it stands clear of it.
const LEDGE = 0.085;
function facesOf(door: Door): readonly Face[] {
  const { faces } = planFor(door);
  if (door.room !== 'flat' && door.room !== 'friendHome') return faces;
  return faces.map((face) => ({ ...face, t: face.t + LEDGE }));
}

// The far side's copy of a place on the front, for a building whose walls lie evenly about its middle.
const farSide = (door: Door): ((y: number) => number) | null => {
  if (ONE_FRONT.has(door.room)) return null;
  const { r0, r1 } = door.building.box;
  return (y) => r0 + r1 + 1 - y;
};

function boardsOf({ kind, at: { x, y, z }, w, h, t: thick, paint }: Face, key: string, base: number, far: ((y: number) => number) | null): StreetSign[] {
  const [top, low] = [base + z / TALL, base + (z - h) / TALL];
  const sign = (a: readonly [number, number], b: readonly [number, number]): StreetSign => ({
    key,
    corners: [[a[0], a[1], top], [b[0], b[1], top], [b[0], b[1], low], [a[0], a[1], low]],
    width: w * ACROSS,
    height: h * UP,
    paint,
  });
  if (kind === 'south') {
    const front = sign([x, y + thick], [x + w, y + thick]);
    return far === null ? [front] : [front, sign([x + w, far(y + thick)], [x, far(y + thick)])];
  }
  const both = (y0: number, y1: number): StreetSign[] => [sign([x + thick + 0.004, y1], [x + thick + 0.004, y0]), sign([x - 0.004, y0], [x - 0.004, y1])];
  return far === null ? both(y, y + w) : [...both(y, y + w), ...both(far(y + w), far(y))];
}

/** The boards of one building's sign. */
export function signBoards(door: Door, ground: GroundHeight): readonly StreetSign[] {
  const { box } = door.building;
  const base = ground((box.c0 + box.c1 + 1) / 2, box.r1 + 1.3);
  return facesOf(door).flatMap((face, i) => boardsOf(face, `${String(door.building.seed)}:${String(i)}`, base, farSide(door)));
}

/** The wood behind a building's boards and the iron its hanging sign swings from, as shapes to build into the block. */
export function signFrames(door: Door): SolidPen {
  const pen = new SolidPen();
  const far = farSide(door);
  for (const { kind, at: { x, y, z }, w, h, edgeH = h, t: thick, edge } of facesOf(door)) {
    const color = parseInt(edge.slice(1, 7), 16);
    const [long, deep] = kind === 'south' ? [w, thick - 0.006] : [thick, w];
    pen.box(x, y, x + long, y + deep, z - edgeH, edgeH, color, color);
    if (far !== null) pen.box(x, far(y + deep), x + long, far(y), z - edgeH, edgeH, color, color);
    if (kind === 'south') continue;
    // The bracket: an arm out from the wall, a brace under it and two hooks.
    const [bx, wall, arm] = [x + thick / 2, y - 0.14, z + 5];
    const bar = (y0: number, z0: number, y1: number, z1: number, width: number): void => {
      for (const at of far === null ? [(v: number) => v] : [(v: number) => v, far]) {
        const rod: Rod = { kind: 'rod', a: [bx, at(y0), z0 / TALL], b: [bx, at(y1), z1 / TALL], width, color: IRON, alpha: 1 };
        pen.shapes.push(rod);
      }
    };
    bar(wall, arm, wall + 0.86, arm, 0.034);
    bar(wall, arm - 13, wall + 0.5, arm, 0.022);
    bar(wall + 0.005, arm + 3, wall + 0.005, arm - 16, 0.04);
    for (const u of [y + 0.08, y + 0.54]) bar(u, arm, u, arm - 5, 0.014);
  }
  return pen;
}

// The departures board's header, in art pixels about its foot.
const HEADER = { half: 34, top: 130, low: 113 } as const;

/** The word on the ferry's departures board, read from either side. */
export function ferrySigns(ground: GroundHeight): readonly StreetSign[] {
  const { sign } = FERRY_TUNING.stops.city;
  const base = ground(sign.x, sign.y);
  const word = t('ferry.sign').toUpperCase();
  const half = HEADER.half / 45.25;
  const [top, low] = [base + HEADER.top / TALL, base + HEADER.low / TALL];
  const face = (side: 1 | -1): StreetSign => {
    const corner = (u: number, z: number): V3 => [sign.x + u * side, sign.y + 0.012 * side, z];
    return {
      key: 'ferry',
      corners: [corner(-half, top), corner(half, top), corner(half, low), corner(-half, low)],
      width: HEADER.half * 2 * UP,
      height: (HEADER.top - HEADER.low) * UP,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#2a1a33';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${String(h * 0.66)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        ctx.fillText(word, w / 2, h * 0.54, w * 0.94);
      },
    };
  };
  return [face(1), face(-1)];
}

/** Paints a board, `sharpness` canvas pixels to each of its own. */
export function paintSign({ width, height, paint }: StreetSign, sharpness: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * sharpness));
  canvas.height = Math.max(1, Math.round(height * sharpness));
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    paint(ctx, width, height);
  }
  return canvas;
}
