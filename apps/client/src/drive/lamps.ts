// The street lamps: which design stands in which part of the town, which way each looks, and what its lights are like by day
// and after dark. The models come from tools/blender/streetLamps.py.
import { CITY_MAP, districtAt, type DistrictId } from '@byzantine-council/shared/city';
import { dockOwns } from '../city/docksArt.js';
import { tipOwns } from '../city/gullmoorArt.js';
import { harbourLamps } from '../city/quayArt.js';
import { LANTERN_FOOT, bridgeLanterns } from '../game/bridgeArt.js';
import { TALL } from '../game/iso.js';
import { atLanding, isDeck } from './groundLevels.js';
import { packColor, packTraits, type MeshWriter } from './mesh.js';
import { addShade } from './roundShapes.js';
import type { SlotLook } from './sculpt.js';
import type { Daylight, V3 } from './types.js';

type Looks = Readonly<Record<string, SlotLook>>;

interface Design {
  readonly model: string;
  /** Where its lights hang, ahead over the road, to the right and up, in tiles from its foot. */
  readonly lights: readonly V3[];
  /** How wide the glow round each light is, and the pool of light they throw on the ground. */
  readonly halo: number;
  /** None for those over water. */
  readonly pool?: number;
  readonly light: number;
}

/** The designs there are; where their lights hang has to agree with their models. */
export const LAMPS = {
  lantern: { model: 'lamp-lantern', lights: [[0, 0, 1.79]], halo: 0.42, pool: 1.5, light: 0xffd99a },
  globes: { model: 'lamp-globes', lights: [[0, -0.27, 1.88], [0, 0.27, 1.88], [0, 0, 2.02]], halo: 0.36, pool: 1.7, light: 0xffe6b8 },
  slim: { model: 'lamp-slim', lights: [[0.53, 0, 2.11]], halo: 0.5, pool: 1.9, light: 0xeaf1ff },
  swan: { model: 'lamp-swan', lights: [[0.42, 0, 1.82]], halo: 0.45, pool: 1.6, light: 0xffdca0 },
  bridge: { model: 'lamp-bridge', lights: [[0, 0, 0.415]], halo: 0.36, light: 0xffd99a },
  pier: { model: 'lamp-pier', lights: [[0, 0, 0.12]], halo: 0.26, light: 0xffc97e },
} as const satisfies Record<string, Design>;
type DesignName = keyof typeof LAMPS;

const DESIGN_OF: Readonly<Record<DistrictId, DesignName>> = {
  mint: 'globes', council: 'globes', heights: 'slim', signet: 'slim', saltmarket: 'lantern', lowtide: 'lantern', shallows: 'lantern', docks: 'swan', gullmoor: 'swan',
};
// Gullmoor's shades were painted by whoever had paint left.
const ENAMEL: Partial<Record<DistrictId, number>> = { docks: 0x2f5a4c, gullmoor: 0x8a3f2c };

/** One lamp in the street. */
export interface StreetLamp {
  readonly x: number;
  readonly y: number;
  /** The way to the road it lights, as a heading. */
  readonly way: number;
  readonly design: DesignName;
  readonly district: DistrictId;
  /** How high the post it stands on is, in tiles above the ground. */
  readonly foot: number;
}

const at = (c: number, r: number): string => CITY_MAP.rows[r]?.[c] ?? '~';

// The way from a lamp to the road it lights: straight to the nearest street tile beside it, or over the corner to a crossing.
function roadWay(c: number, r: number): number {
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) if (at(c + dc, r + dr) === ':') return Math.atan2(dr, dc);
  return -Math.PI / 4;
}

/** The lamps on a tile of the map: a street lamp of its own, or the lanterns on the posts of its bridge or pier. */
export function lampsOn(c: number, r: number): readonly StreetLamp[] {
  if (dockOwns(c, r) || tipOwns(c, r)) return [];
  const [x, y] = [c + 0.5, r + 0.5];
  const district = districtAt({ x, y })?.id ?? 'saltmarket';
  if (at(c, r) === 'L') return [{ x, y, way: roadWay(c, r), design: DESIGN_OF[district], district, foot: 0 }];
  if (!isDeck(c, r)) return [];
  return bridgeLanterns(CITY_MAP, c, r, atLanding).map((post) => ({
    x: post.x, y: post.y, way: post.road ? 0 : ((c * 5 + r * 3) % 8) * (Math.PI / 4), design: post.road ? 'bridge' : 'pier', district, foot: (post.road ? LANTERN_FOOT.road : LANTERN_FOOT.timber) / TALL,
  }));
}

/** The lamps along the docks' jetties, their heads out over the boards. */
export const jettyLamps = (): readonly StreetLamp[] => harbourLamps().flatMap(({ kind, base: [x, y] }) => (kind === 'jetty' ? [{ x, y, way: 0, design: 'swan', district: 'docks', foot: 0 }] : []));

let all: readonly StreetLamp[] | undefined;

/** Every lamp of the town. */
export function streetLamps(): readonly StreetLamp[] {
  all ??= [...CITY_MAP.rows.flatMap((row, r) => Array.from({ length: row.length }, (_, c) => c).flatMap((c) => lampsOn(c, r))), ...jettyLamps()];
  return all;
}

// How far the glass is lit: a little even by day, when it only takes the light of the sky.
const LIT: Readonly<Record<Daylight, number>> = { day: 0.12, sunset: 0.7, dusk: 1 };

/** Tells a lamp's colours from others'. */
export const lampKey = ({ design, district }: StreetLamp, daylight: Daylight): string => `lamp ${design} ${String(ENAMEL[district] ?? 0)} ${daylight}`;

/** A lamp's colours at an hour of the day. */
export function lampLooks({ design, district }: StreetLamp, daylight: Daylight): Looks {
  const glow = LIT[daylight];
  const { light } = LAMPS[design];
  const brass: SlotLook = { color: 0xb98d45, metal: 1, shine: 0.55 };
  switch (design) {
    case 'lantern':
    case 'bridge':
    case 'pier':
      return { iron: { color: 0x23292a, shine: 0.3 }, brass, glass: { color: 0xf3ead2, glow: glow * 0.8, solid: 0.22 + 0.4 * glow, shine: 0.7 }, flame: { color: light, glow: Math.max(glow, 0.3) } };
    case 'globes':
      return { iron: { color: 0x26352f, shine: 0.32 }, brass, opal: { color: glow > 0.5 ? light : 0xf6f1e6, glow: Math.max(glow, 0.42), shine: 0.45 } };
    case 'slim':
      return { iron: { color: 0x9aa1a8, metal: 0.55, shine: 0.42 }, dark: { color: 0x3b4046, shine: 0.25 }, lens: { color: glow > 0.5 ? light : 0xdfe4ea, glow, shine: 0.6 } };
    case 'swan':
      return { iron: { color: 0x8c9499, metal: 0.6, shine: 0.34 }, dark: { color: 0x4a4d50, shine: 0.1 }, enamel: { color: ENAMEL[district] ?? 0x2f5a4c, shine: 0.55 }, inside: { color: 0xefeee6, shine: 0.4, glow: glow * 0.6 }, flame: { color: light, glow: Math.max(glow, 0.25), shine: 0.5 } };
  }
}

const RIM = 18;

/** Adds what a lamp does to the street round it: the shade at its foot, and after dark a glow round its lights and a pool of light. */
export function addLampLight(out: MeshWriter, { x, y, way, design, foot }: StreetLamp, z: number): void {
  const { lights, halo, pool, light }: Design = LAMPS[design];
  const dark = packTraits(1, 1);
  const [c, s] = [Math.cos(way), Math.sin(way)];
  if (foot === 0) addShade(out, x + 0.03, y, z + 0.006, 0.2, 0.18, 0.4);
  let ahead = 0;
  for (const [forth, side, up] of lights) {
    ahead += forth / lights.length;
    const [lx, ly, lz] = [x + c * forth - s * side, y + s * forth + c * side, z + foot + up];
    const first = out.vertex(lx, ly, lz, 0, 0, 0.1, packColor(light, 0.55), dark);
    for (let i = 0; i < RIM; i++) out.vertex(lx, ly, lz, Math.cos((i / RIM) * Math.PI * 2) * halo, Math.sin((i / RIM) * Math.PI * 2) * halo, 0.1, packColor(light, 0), dark);
    for (let i = 0; i < RIM; i++) out.triangle(first, first + 1 + i, first + 1 + ((i + 1) % RIM), 'clear');
  }
  if (pool !== undefined) addShade(out, x + c * ahead, y + s * ahead, z + 0.012, pool, pool, 0.34, light, dark);
}
