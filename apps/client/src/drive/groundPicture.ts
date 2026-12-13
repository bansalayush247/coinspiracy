// The ground straight from above, as the pictures the car view lays over its streets: the city's own ground painting, the
// flat things drawn on top of it, its kerbs, then every shadow. All measured in tiles, whatever the context's scale.
import { CHUNK, CITY_WIDTH, ROAD_ROWS, districtAt, tipPartAt } from '@byzantine-council/shared/city';
import { drawStreetMarkings, paintCityGround, paintOverview, paintShadows, parkGround } from '../city/cityArt.js';
import { CITY_SAND } from '../city/cityBeach.js';
import { coastCorner, coastTileOutline } from '../city/cityCoast.js';
import { inlandSandOpacity, seafrontColumn, seafrontRoadCurbRow } from '../city/citySeafront.js';
import type { G } from '../city/scrapShapes.js';
import { hex, rng, type Ctx } from '../game/groundPaint.js';
import { paintBeachSandDetails } from '../game/shorePaint.js';
import { isDeck, isWet, levelAt, onRoadLine, slopesAt, tileAt } from './groundLevels.js';
import { PlanPen } from './planPen.js';

// What the city view draws flat on one chunk's ground, in the order it lies on each other.
const FLAT_LAYERS: readonly ((g: G, cx: number, cy: number) => unknown)[] = [drawStreetMarkings];
// The flat layers of this many chunks are kept, enough for a car at the meeting of four.
const CHUNKS_KEPT = 12;

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const KERB = { width: 0.13, stone: 0xd2cabd, joint: 'rgba(72,64,62,0.5)', edge: 'rgba(255,250,238,0.5)' } as const;
// Strips along a tile's edge, from and to so many tiles in, laid one over the other: the gutter on the road below a kerb,
// which the road's paint goes over, and the kerb's stones.
const GUTTER = [[-0.14, 0, 'rgba(40,36,44,0.2)'], [-0.075, 0, 'rgba(40,36,44,0.52)']] as const;
const KERBSTONES = [[0, KERB.width, hex(KERB.stone)], [0, 0.025, KERB.edge], [KERB.width - 0.004, KERB.width + 0.008, KERB.joint]] as const;
const COPE = { width: 0.17, stone: 0xb9b1ac } as const;
const BRIDGE = { deck: 0x55505d, dash: 0xffcf6a, kerb: 0xcfc4b1, gutter: 0xb3a896 } as const;

// A strip along one side of a tile, from `from` to `to` tiles in from its edge; below nought it lies on the neighbour.
function strip(ctx: Ctx, c: number, r: number, dc: number, dr: number, from: number, to: number): void {
  if (dc !== 0) ctx.fillRect(dc > 0 ? c + 1 - to : c + from, r, to - from, 1);
  else ctx.fillRect(c, dr > 0 ? r + 1 - to : r + from, 1, to - from);
}

// Paints strips along every kerb. The city view sees kerbs from one side only, but from a car all of them show.
function kerbs(ctx: Ctx, c0: number, r0: number, size: number, strips: readonly (readonly [from: number, to: number, color: string])[]): void {
  for (let r = r0; r < r0 + size; r++) {
    for (let c = c0; c < c0 + size; c++) {
      if ((levelAt(c, r) ?? 0) === 0 || inlandSandOpacity(c + 0.5, r + 0.5) > 0.2) continue;
      for (const [dc, dr] of SIDES) {
        if (levelAt(c + dc, r + dr) !== 0) continue;
        for (const [from, to, color] of strips) {
          ctx.fillStyle = color;
          strip(ctx, c, r, dc, dr, from, to);
        }
      }
    }
  }
}

// Whether a tile ends at the water in a dressed quay, rather than in sand, turf or the moor's bank.
function hasCoping(c: number, r: number): boolean {
  if ((levelAt(c, r) ?? 0) === 0 || slopesAt(c, r) || parkGround(tileAt(c, r), c, r)) return false;
  const part = tipPartAt(c, r);
  return part === null || part === 'gate';
}

// The quay's coping stones, seen from the land: light slabs all along the edge, round its corners too.
function copings(ctx: Ctx, c0: number, r0: number, size: number): void {
  for (let r = r0; r < r0 + size; r++) {
    for (let c = c0; c < c0 + size; c++) {
      const edges = SIDES.filter(([dc, dr]) => isWet(c + dc, r + dr));
      if (edges.length === 0 || !hasCoping(c, r)) continue;
      ctx.save();
      const land = new Path2D();
      coastTileOutline(c, r).forEach(({ x, y }, i) => {
        if (i === 0) land.moveTo(x, y);
        else land.lineTo(x, y);
      });
      ctx.clip(land);
      ctx.beginPath();
      for (const [dc, dr] of edges) {
        const [x, y] = [c + Math.max(0, dc), r + Math.max(0, dr)];
        ctx.moveTo(x, y);
        ctx.lineTo(x + (dc === 0 ? 1 : 0), y + (dr === 0 ? 1 : 0));
      }
      for (const [x, y] of [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]] as const) {
        const corner = coastCorner(x, y);
        if (corner === undefined || corner.water || corner.c !== c || corner.r !== r) continue;
        ctx.moveTo(corner.from.x, corner.from.y);
        ctx.quadraticCurveTo(x, y, corner.to.x, corner.to.y);
      }
      for (const [width, color] of [[COPE.width * 2 + 0.024, KERB.joint], [COPE.width * 2, hex(COPE.stone)], [0.06, KERB.edge]] as const) {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

// Where a road ends at the beach its asphalt is painted on a little past the last kerb. From a car that shows, so sand
// covers it as far as the beach's own.
function roadEnds(ctx: Ctx, c0: number, r0: number, size: number): void {
  for (let c = c0; c < c0 + size; c++) {
    const [end, inner] = [seafrontRoadCurbRow(c), seafrontColumn(c)?.inner];
    if (end === undefined || inner === undefined || end < r0 - 2 || end > r0 + size) continue;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c - 0.015, end + 0.02);
    ctx.lineTo(c + 1.015, end + 0.02);
    for (const { x, y } of [...inner].reverse()) ctx.lineTo(x + (x - c - 0.5) * 0.03, Math.max(end + 0.02, y + 0.1));
    ctx.clip();
    ctx.fillStyle = hex(CITY_SAND);
    ctx.fillRect(c - 0.1, end, 1.2, 3);
    for (let r = end; r < end + 2; r++) paintBeachSandDetails(ctx, c, r, rng(c * 811 + r * 977));
    ctx.restore();
  }
}

// The line down the middle of a road goes on over the river. The deck's own painting lays one of its dashes across the
// traffic and up onto the kerb, so that is covered first.
function bridgeLines(ctx: Ctx, c0: number, r0: number, size: number): void {
  const fill = (color: number, x: number, y: number, w: number, h: number, alpha = 1): void => {
    ctx.fillStyle = hex(color, alpha);
    ctx.fillRect(x, y, w, h);
  };
  for (let r = r0; r < r0 + size; r++) {
    for (let c = c0; c < c0 + size; c++) {
      if (!isDeck(c, r) || !onRoadLine(c, r) || !ROAD_ROWS.includes(r) || districtAt({ x: c, y: r })?.id === 'docks') continue;
      const [west, east] = [c + (isDeck(c - 1, r) ? 0 : 0.17), c + (isDeck(c + 1, r) ? 1 : 0.83)];
      fill(BRIDGE.deck, west, r + 0.9, east - west, 0.2);
      if (c % 2 === 0) fill(BRIDGE.dash, c + 0.1, r + 0.95, 0.6, 0.1, 0.92);
      else if (isDeck(c + 1, r)) {
        fill(BRIDGE.deck, c + 0.93, r + 0.297, 0.13, 0.44);
        fill(BRIDGE.gutter, c + 0.93, r + 0.158, 0.13, 0.139);
        fill(BRIDGE.kerb, c + 0.93, r + 0.11, 0.13, 0.034);
      }
    }
  }
}

/** Paints the city's ground from above, keeping the flat drawings of the chunks around the car. */
export class GroundPainter {
  readonly #flat = new Map<number, PlanPen>();

  /** Paints `size` by `size` tiles from `c0`, `r0` and nothing beyond them, with the water left clear. */
  paint(ctx: Ctx, c0: number, r0: number, size: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(c0, r0, size, size);
    ctx.clip();
    ctx.clearRect(c0, r0, size, size);
    paintCityGround(ctx, c0, r0, size, true);
    this.#details(ctx, c0, r0, size);
    ctx.restore();
  }

  /** Paints the whole city plainly, for the distance: flat colours, kerbs, road paint and shadows. */
  whole(ctx: Ctx): void {
    ctx.save();
    paintOverview(ctx);
    this.#details(ctx, 0, 0, CITY_WIDTH);
    ctx.restore();
  }

  // Everything that lies on the bare ground, and nowhere on the clear water.
  #details(ctx: Ctx, c0: number, r0: number, size: number): void {
    ctx.globalCompositeOperation = 'source-atop';
    kerbs(ctx, c0 - 1, r0 - 1, size + 2, GUTTER);
    // A drawing may reach over the edge of its chunk by a tile.
    const chunk = (tile: number): number => Math.max(0, Math.min(CITY_WIDTH / CHUNK - 1, Math.floor(tile / CHUNK)));
    for (let cy = chunk(r0 - 1); cy <= chunk(r0 + size); cy++) for (let cx = chunk(c0 - 1); cx <= chunk(c0 + size); cx++) this.#layers(cx, cy).paint(ctx, c0, r0, size);
    kerbs(ctx, c0 - 1, r0 - 1, size + 2, KERBSTONES);
    roadEnds(ctx, c0, r0, size);
    copings(ctx, c0, r0, size);
    bridgeLines(ctx, c0 - 1, r0 - 1, size + 2);
    paintShadows(ctx, c0, r0, size);
  }

  #layers(cx: number, cy: number): PlanPen {
    const key = cy * CITY_WIDTH + cx;
    const held = this.#flat.get(key) ?? new PlanPen((g) => {
      for (const draw of FLAT_LAYERS) draw(g, cx, cy);
    });
    // Put back last, so the one gone unused the longest comes first.
    this.#flat.delete(key);
    this.#flat.set(key, held);
    const [oldest] = this.#flat.keys();
    if (this.#flat.size > CHUNKS_KEPT && oldest !== undefined) this.#flat.delete(oldest);
    return held;
  }
}
