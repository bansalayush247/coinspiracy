// The ground's shape for the view out of a car: level tiles with rounded quays, sloping sand, and a face wherever one side
// of an edge stands higher than the other, such as a kerb, a quay wall, a bridge's side or the moor's rocky bank.
import type { Vec2 } from '@byzantine-council/shared';
import { CITY_MAP, dockDeckAt, tipPartAt } from '@byzantine-council/shared/city';
import { coastCorner, coastCurve, coastTileCorners, coastTileOutline } from '../city/cityCoast.js';
import { FERRY_LANDING } from '../city/citySeafront.js';
import { rng } from '../game/groundPaint.js';
import { lit, mix, shade } from '../game/palette.js';
import { SLOPE_CELLS, isDeck, isMole, isRoadBridge, isWet, levelAt, sandHeight, slopesAt } from './groundLevels.js';
import { MeshWriter, alongWay, packColor, packHouse, packMaterial, packWall, packWay, type Layer, type MATERIALS } from './mesh.js';
import { SEA_LEVEL, type MeshData } from './types.js';

/** The vertex colour of a face that shows the ground's picture as it is. */
export const PICTURED = packColor(0xffffff);
/** A vertex colour that shows alone, without the ground's picture: its opacity says how much of the picture shows. */
export const plain = (color: number): number => packColor(color, 0);

// Faces reach this far below what they stand in, so no gap shows along their foot.
const FOOT = 0.03;
const SEA_FLOOR = SEA_LEVEL - 0.05;
// How far the moor's and the tip's banks run out under the water.
const BANK = 0.55;
const STONE = { kerb: 0xcbc3b7, cope: 0xbdb5b0, wall: 0xa0989a, moss: 0x59624e, bridge: 0xb3a998, sand: 0xc9a674, earth: 0x8a6d4c, rock: 0x7d7b7c } as const;
const TIMBER = { light: 0xa9744c, dark: 0x6f4730 } as const;
const UNDER_DECK = 0x173447;
// Weed grows on a quay up to this far over the water.
const WEED = 0.13;

type Side = 'n' | 'e' | 's' | 'w';
const SIDES: readonly (readonly [side: Side, dc: number, dr: number])[] = [['n', 0, -1], ['e', 1, 0], ['s', 0, 1], ['w', -1, 0]];

// Dirt and damp dull a stone without tinting it.
const dull = (color: number, k: number): number => mix(color, 0x3c3840, k);

// The sun stands in the west: faces turned to it are light, those turned away lie in shade.
function facing(color: number, n: Vec2): number {
  const k = 0.14 * Math.max(0, -n.x) + 0.05 * Math.max(0, n.y) - 0.3 * Math.max(0, n.x) - 0.17 * Math.max(0, -n.y);
  return k >= 0 ? lit(color, k) : shade(color, -k);
}

/** Where along one edge of the tile grid the ground needs a vertex, from 0 to 1, so that both sides of it meet without a gap. */
export function edgeStops(x: number, y: number, vertical: boolean): readonly number[] {
  const stops = new Set([0, 1]);
  if (slopesAt(x, y) || slopesAt(vertical ? x - 1 : x, vertical ? y : y - 1)) for (let i = 1; i < SLOPE_CELLS; i++) stops.add(i / SLOPE_CELLS);
  for (const end of [0, 1]) {
    // Where the land fills in a corner of the water, its rounding starts partway along the edge.
    const corner = coastCorner(x + (vertical ? 0 : end), y + (vertical ? end : 0));
    if (corner?.water !== true) continue;
    const at = vertical ? corner.to.y - y : corner.from.x - x;
    if (at > 0 && at < 1) stops.add(at);
  }
  return [...stops].sort((a, b) => a - b);
}

/** Which way a stretch of a rounded wall faces, and how far its courses are moved along to take over from the one before. */
interface Lies {
  readonly way: number;
  readonly moved: number;
}

// How the courses run round a bent line, stretch by stretch, from where they lie on the straight wall it starts at; null for a straight one.
function coursesRound(line: readonly Vec2[]): readonly Lies[] | null {
  const steps = line.slice(1).map((b, i) => ({ x: b.x - (line[i]?.x ?? 0), y: b.y - (line[i]?.y ?? 0) }));
  const [first, last, start] = [steps[0], steps.at(-1), line[0]];
  if (first === undefined || last === undefined || start === undefined || Math.abs(first.x * last.y - first.y * last.x) < 1e-6) return null;
  let run = Math.abs(first.x) > Math.abs(first.y) ? -start.x : start.y;
  return steps.map(({ x, y }, i) => {
    const way = packWay(y, -x);
    const [ax, ay] = alongWay(way);
    const from = line[i] ?? start;
    const moved = run - (from.x * ax + from.y * ay);
    run += Math.hypot(x, y);
    return { way, moved };
  });
}

const heightAt = (c: number, r: number, x: number, y: number): number => (slopesAt(c, r) ? sandHeight(x, y) : levelAt(c, r) ?? SEA_LEVEL);

class Shaper {
  readonly out = new MeshWriter();

  #top(x: number, y: number, z: number): number {
    return this.out.vertex(x, y, z, 0, 0, 0, PICTURED, 0);
  }

  // A fan round its first point, which every outline here can be seen from whole.
  #fan(pts: readonly Vec2[], z: number): void {
    const ids = pts.map(({ x, y }) => this.#top(x, y, z));
    for (let i = 1; i < ids.length - 1; i++) this.out.triangle(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  }

  tile(c: number, r: number): void {
    const level = levelAt(c, r);
    if (slopesAt(c, r)) this.#slope(c, r);
    else if (level !== null) this.#flat(c, r, level);
    else this.#shallows(c, r);
    if (isDeck(c, r) && !isMole(c, r)) this.#underDeck(c, r, c + 1, r + 1);
    this.#edges(c, r);
  }

  #flat(c: number, r: number, level: number): void {
    const outline = coastTileOutline(c, r);
    const rounded = outline.length > 4;
    const corners = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]] as const;
    const stops = [edgeStops(c, r, false), edgeStops(c + 1, r, true), edgeStops(c, r + 1, false), edgeStops(c, r, true)];
    if (!rounded && stops.every((s) => s.length === 2)) {
      this.#fan(corners.map(([x, y]) => ({ x, y })), level);
      return;
    }
    // Round its middle, so the extra points along its edges all get a share.
    const ring: Vec2[] = [];
    corners.forEach(([x, y], i) => {
      const corner = coastCorner(x, y);
      if (corner !== undefined && !corner.water && corner.c === c && corner.r === r) {
        const curve = coastCurve(corner);
        ring.push(...(i % 2 === 0 ? curve.reverse() : curve));
      } else ring.push({ x, y });
      for (const s of (stops[i] ?? []).slice(1, -1)) ring.push(i === 0 ? { x: c + s, y: r } : i === 1 ? { x: c + 1, y: r + s } : i === 2 ? { x: c + 1 - s, y: r + 1 } : { x: c, y: r + 1 - s });
    });
    const first = ring[0];
    if (first !== undefined) this.#fan([{ x: c + 0.5, y: r + 0.5 }, ...ring, first], level);
  }

  #slope(c: number, r: number): void {
    const n = SLOPE_CELLS;
    const ids = Array.from({ length: (n + 1) * (n + 1) }, (_, i) => {
      const [x, y] = [c + (i % (n + 1)) / n, r + Math.floor(i / (n + 1)) / n];
      return this.#top(x, y, sandHeight(x, y));
    });
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [a, b, d, e] = [j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1].map((k) => ids[k] ?? 0) as [number, number, number, number];
        this.out.triangle(a, b, e);
        this.out.triangle(a, e, d);
      }
    }
  }

  // Water beside the land carries the painted foam and shade at its surface; further out there is only the sea itself.
  #shallows(c: number, r: number): void {
    let coast = false;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) coast ||= !isWet(c + dc, r + dr);
    if (!coast) return;
    this.#fan([{ x: c, y: r }, { x: c + 1, y: r }, { x: c + 1, y: r + 1 }, { x: c, y: r + 1 }], SEA_LEVEL);
    for (const corner of coastTileCorners(c, r)) {
      const level = levelAt(corner.dry.c, corner.dry.r);
      if (!corner.water || level === null) continue;
      const curve = coastCurve(corner);
      this.#fan([corner.vertex, ...curve], level);
      this.#coast(curve, corner.dry.c, corner.dry.r, () => level, (m) => ({ x: m.x - corner.vertex.x, y: m.y - corner.vertex.y }));
    }
  }

  // The dark water under boards and arches.
  #underDeck(x0: number, y0: number, x1: number, y1: number): void {
    this.#quad([[x0, y0, SEA_LEVEL], [x1, y0, SEA_LEVEL], [x1, y1, SEA_LEVEL], [x0, y1, SEA_LEVEL]], [UNDER_DECK, UNDER_DECK, UNDER_DECK, UNDER_DECK]);
  }

  #edges(c: number, r: number): void {
    const level = levelAt(c, r);
    for (const [side, dc, dr] of SIDES) {
      const [nc, nr] = [c + dc, r + dr];
      const vertical = dc !== 0;
      const [ex, ey] = [c + Math.max(0, dc), r + Math.max(0, dr)];
      if (isWet(nc, nr)) {
        if (level === null || slopesAt(nc, nr)) continue;
        // The straight stretch between this tile's own rounded corners.
        const cut = (end: number): number => {
          const corner = coastCorner(ex + (vertical ? 0 : end), ey + (vertical ? end : 0));
          if (corner === undefined || corner.water || corner.c !== c || corner.r !== r) return end;
          return vertical ? corner.to.y - ey : corner.from.x - ex;
        };
        const [from, to] = [cut(0), cut(1)];
        const line = [from, ...edgeStops(ex, ey, vertical).filter((s) => s > from && s < to), to].map((s) => (vertical ? { x: ex, y: ey + s } : { x: ex + s, y: ey }));
        if (to > from) this.#coast(line, c, r, (p) => heightAt(c, r, p.x, p.y), () => ({ x: dc, y: dr }));
      } else if ((side === 'e' || side === 's') && level !== null) this.#step(c, r, nc, nr, ex, ey, vertical);
    }
    for (const corner of coastTileCorners(c, r)) {
      if (corner.water || level === null) continue;
      this.#coast(coastCurve(corner), c, r, () => level, (m) => ({ x: corner.vertex.x - m.x, y: corner.vertex.y - m.y }));
    }
  }

  // The face between two dry tiles, wherever one stands higher than the other: a kerb, or a deck's edge over the sand.
  #step(c: number, r: number, nc: number, nr: number, ex: number, ey: number, vertical: boolean): void {
    const stops = edgeStops(ex, ey, vertical);
    for (let i = 1; i < stops.length; i++) {
      const [s0 = 0, s1 = 1] = [stops[i - 1], stops[i]];
      const [a, b] = [s0, s1].map((s) => (vertical ? { x: ex, y: ey + s } : { x: ex + s, y: ey })) as [Vec2, Vec2];
      const [ha, hb, na, nb] = [heightAt(c, r, a.x, a.y), heightAt(c, r, b.x, b.y), heightAt(nc, nr, a.x, a.y), heightAt(nc, nr, b.x, b.y)];
      const drop = (ha + hb - na - nb) / 2;
      if (Math.abs(drop) < 0.004) continue;
      const sign = drop > 0 ? 1 : -1;
      const n = vertical ? { x: sign, y: 0 } : { x: 0, y: sign };
      const [hc, hr] = drop > 0 ? [c, r] : [nc, nr];
      if (isDeck(hc, hr)) this.#deckSide(a, b, 0, n, isRoadBridge(hc, hr));
      else this.#kerb(a, b, Math.max(ha, na), Math.max(hb, nb), Math.min(ha, na, hb, nb), n, slopesAt(hc, hr) ? STONE.sand : STONE.kerb);
    }
  }

  // A kerbstone's face: a light worn lip over a face that darkens toward the gutter, with a joint every half tile.
  #kerb(a: Vec2, b: Vec2, za: number, zb: number, foot: number, n: Vec2, stone: number): void {
    const [face, low] = [facing(stone, n), dull(facing(stone, n), 0.36)];
    const lip = 0.014;
    this.#quad([[a.x, a.y, za - lip], [b.x, b.y, zb - lip], [b.x, b.y, foot - FOOT], [a.x, a.y, foot - FOOT]], [face, face, low, low], stone === STONE.kerb ? 'stone' : undefined, za);
    const worn = mix(stone, 0xffffff, 0.3);
    this.#quad([[a.x, a.y, za], [b.x, b.y, zb], [b.x, b.y, zb - lip], [a.x, a.y, za - lip]], [worn, worn, worn, worn]);
    if (stone !== STONE.kerb) return;
    for (const k of [0, 0.5]) this.#bar(a, b, k, 0.009, za, foot, dull(face, 0.5));
  }

  // A thin upright mark on a face, `k` of the way along it.
  #bar(a: Vec2, b: Vec2, k: number, width: number, top: number, foot: number, color: number): void {
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
    const [x, y] = [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
    this.#quad([[x, y, top], [x + ux * width, y + uy * width, top], [x + ux * width, y + uy * width, foot], [x, y, foot]], [color, color, color, color], undefined, top, 'fine', 0.003);
  }

  // The face of a tile along the water's edge, built the way that kind of shore is.
  #coast(line: readonly Vec2[], c: number, r: number, top: (p: Vec2) => number, toWater: (middle: Vec2) => Vec2): void {
    const part = tipPartAt(c, r);
    const deck = isDeck(c, r) && !isMole(c, r);
    const seed = rng(c * 977 + r * 331 + Math.round(((line[0]?.x ?? 0) + (line[0]?.y ?? 0)) * 8));
    const round = coursesRound(line);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (a === undefined || b === undefined) continue;
      const out = toWater({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const across = { x: -(b.y - a.y) / long, y: (b.x - a.x) / long };
      const sign = across.x * out.x + across.y * out.y >= 0 ? 1 : -1;
      const n = { x: across.x * sign, y: across.y * sign };
      const [za, zb] = [top(a), top(b)];
      if (deck) this.#deckSide(a, b, za, n, isRoadBridge(c, r));
      else if (slopesAt(c, r)) this.#sandBank(a, b, za, zb, n);
      else if (part !== null && part !== 'gate') this.#bank(a, b, za, n, seed);
      else this.#quay(a, b, za, n, dockDeckAt(c, r) === 'mole' ? 'concrete' : 'ashlar', round?.[i - 1]);
    }
  }

  // A quay: a light coping over a wall of stone or concrete, green where the tide leaves it wet.
  #quay(a: Vec2, b: Vec2, top: number, n: Vec2, made: 'ashlar' | 'concrete', lies?: Lies): void {
    const [cope, wall] = [facing(STONE.cope, n), facing(STONE.wall, n)];
    const weed = mix(wall, STONE.moss, 0.75);
    this.#quad([[a.x, a.y, top], [b.x, b.y, top], [b.x, b.y, top - 0.06], [a.x, a.y, top - 0.06]], [lit(cope, 0.24), lit(cope, 0.24), cope, cope], 'stone', top, 'solid', 0, lies);
    const bands = [[top - 0.06, wall], [SEA_LEVEL + WEED, wall], [SEA_LEVEL + 0.02, weed], [SEA_FLOOR, dull(weed, 0.55)]] as const;
    bands.slice(1).forEach(([low, under], i) => {
      const [high, over] = bands[i] ?? bands[0];
      this.#quad([[a.x, a.y, high], [b.x, b.y, high], [b.x, b.y, low], [a.x, a.y, low]], [over, over, under, under], made, top, 'solid', 0, lies);
    });
  }

  // The edge of a deck: a beam under the boards of a pier, or a stone bridge's shallow arch from pier to pier.
  #deckSide(a: Vec2, b: Vec2, top: number, n: Vec2, road: boolean): void {
    if (!road) {
      const [light, dark] = [facing(TIMBER.light, n), facing(TIMBER.dark, n)];
      this.#quad([[a.x, a.y, top], [b.x, b.y, top], [b.x, b.y, top - 0.03], [a.x, a.y, top - 0.03]], [lit(light, 0.12), lit(light, 0.12), light, light], 'planks', top);
      this.#quad([[a.x, a.y, top - 0.03], [b.x, b.y, top - 0.03], [b.x, b.y, top - 0.1], [a.x, a.y, top - 0.1]], [dark, dark, shade(dark, 0.35), shade(dark, 0.35)]);
      return;
    }
    const stone = facing(STONE.bridge, n);
    // Only a full tile's length is an arch; the short pieces round a corner are the solid foot it springs from.
    const arched = Math.hypot(b.x - a.x, b.y - a.y) > 0.9;
    const steps = arched ? 10 : 1;
    const low = (k: number): number => (arched ? -0.07 + (SEA_FLOOR + 0.07) * Math.abs(2 * k - 1) ** 2.4 : SEA_FLOOR);
    for (let i = 0; i < steps; i++) {
      const [k0, k1] = [i / steps, (i + 1) / steps];
      const at = (k: number, z: number): readonly [number, number, number] => [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, z];
      const [d0, d1] = [low(k0), low(k1)].map((z) => dull(stone, 0.1 + Math.min(0.4, -z * 1.2))) as [number, number];
      this.#quad([at(k0, top - 0.035), at(k1, top - 0.035), at(k1, low(k1)), at(k0, low(k0))], [stone, stone, d1, d0], 'ashlar', top);
    }
    const cope = lit(stone, 0.22);
    this.#quad([[a.x, a.y, top], [b.x, b.y, top], [b.x, b.y, top - 0.035], [a.x, a.y, top - 0.035]], [cope, cope, stone, stone], 'stone', top);
  }

  // Where the sand ends at the river instead of running into it: a low bank, wet at its foot.
  #sandBank(a: Vec2, b: Vec2, za: number, zb: number, n: Vec2): void {
    const [dry, wet] = [facing(STONE.sand, n), dull(facing(STONE.sand, n), 0.45)];
    this.#quad([[a.x, a.y, za], [b.x, b.y, zb], [b.x, b.y, SEA_FLOOR], [a.x, a.y, SEA_FLOOR]], [dry, dry, wet, wet]);
  }

  // The tip's and the moor's edge: earth sliding down among rocks, for the boulders to lie on.
  #bank(a: Vec2, b: Vec2, top: number, n: Vec2, rand: () => number): void {
    const [earth, rock] = [facing(STONE.earth, n), facing(STONE.rock, n)];
    const steps = [[0, top], [0.2, top - 0.13], [0.4, SEA_LEVEL + 0.04], [BANK, SEA_FLOOR]] as const;
    for (let i = 1; i < steps.length; i++) {
      const [[o0, z0], [o1, z1]] = [steps[i - 1] ?? steps[0], steps[i] ?? steps[0]];
      const [hi, lo] = [mix(earth, rock, (i - 1) * 0.4 + rand() * 0.2), mix(earth, shade(rock, 0.2), i * 0.3)];
      this.#quad([[a.x + n.x * o0, a.y + n.y * o0, z0], [b.x + n.x * o0, b.y + n.y * o0, z0], [b.x + n.x * o1, b.y + n.y * o1, z1], [a.x + n.x * o1, a.y + n.y * o1, z1]], [hi, hi, lo, lo]);
    }
    const dark = shade(earth, 0.4);
    this.#quad([[a.x, a.y, top], [b.x, b.y, top], [b.x, b.y, SEA_FLOOR], [a.x, a.y, SEA_FLOOR]], [earth, earth, dark, dark]);
  }

  /** The ferry's timber landing, which lies across the tiles rather than on them. */
  landing(): void {
    const { left, top, width, height } = FERRY_LANDING;
    const pts = [{ x: left, y: top }, { x: left + width, y: top }, { x: left + width, y: top + height }, { x: left, y: top + height }] as const;
    this.#fan(pts, 0);
    this.#underDeck(left, top, left + width, top + height);
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % 4] ?? a;
      this.#deckSide(a, b, 0, { x: Math.sign(b.y - a.y), y: -Math.sign(b.x - a.x) }, false);
    });
  }

  // A plain face, or one of some material whose wall reaches up to `top`.
  #quad(pts: readonly (readonly [number, number, number])[], colors: readonly number[], made?: keyof typeof MATERIALS, top = 0, layer: Layer = 'solid', toward = 0, lies?: Lies): void {
    const [[ax, ay], [bx, by]] = [pts[0] ?? [0, 0], pts[1] ?? [0, 0]];
    const { way, moved } = lies ?? { way: packWall(ay - by, bx - ax), moved: 0 };
    const traits = made === undefined ? 0 : packMaterial(made, 0, 0, way);
    const at = made === undefined ? 0 : packHouse(0, moved);
    const ids = pts.map(([x, y, z], i) => this.out.vertex(x, y, z, at, made === undefined ? 0 : top, toward, plain(colors[i] ?? 0), traits));
    this.out.triangle(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, layer);
    this.out.triangle(ids[0] ?? 0, ids[2] ?? 0, ids[3] ?? 0, layer);
  }
}

/** The ground of `size` by `size` tiles from `c0`, `r0`, ready for the graphics card; null where there is only open sea. */
export function groundMesh(c0: number, r0: number, size: number): MeshData | null {
  const shaper = new Shaper();
  for (let r = Math.max(0, r0); r < Math.min(CITY_MAP.height, r0 + size); r++) for (let c = Math.max(0, c0); c < Math.min(CITY_MAP.width, c0 + size); c++) shaper.tile(c, r);
  const { left, top } = FERRY_LANDING;
  if (left >= c0 && left < c0 + size && top >= r0 && top < r0 + size) shaper.landing();
  return shaper.out.finish();
}
