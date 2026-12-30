// Which way each home, shop and office of the city is built, so that nothing looks like the house next door.
import { CITY_BUILDINGS, frontDoorBySeed, shopTradeOf, type CityBuilding, type DistrictId } from '@byzantine-council/shared/city';
import { dice, type G, type Rect } from './facadeKit.js';
import { HOME_STYLES as FIRST_HOMES } from './homeStyles.js';
import { LATER_HOMES, MORE_HOME_STYLES } from './moreHomeStyles.js';
import { LATER_OFFICES, MORE_OFFICE_STYLES } from './moreOfficeStyles.js';
import { OFFICE_STYLES as FIRST_OFFICES } from './officeStyles.js';
import { RARE_HOME_STYLES } from './rareHomeStyles.js';
import { SHOP_STYLES, type ShopStyle } from './shopStyles.js';
import { glimpseOf } from './windowGlimpses.js';

const HOME_STYLES = { ...FIRST_HOMES, ...MORE_HOME_STYLES, ...RARE_HOME_STYLES } as const;
type HomeStyle = keyof typeof HOME_STYLES;
const OFFICE_STYLES = { ...FIRST_OFFICES, ...MORE_OFFICE_STYLES } as const;
type OfficeStyle = keyof typeof OFFICE_STYLES;

/** The name of one way of building. */
export type BuildingStyle = HomeStyle | ShopStyle | OfficeStyle;

/** A building's style, and how many of the same there were before it, which decides its colours. */
export interface Styled {
  readonly style: BuildingStyle;
  readonly nth: number;
}

const HOMES: Readonly<Partial<Record<DistrictId, readonly HomeStyle[]>>> = {
  heights: ['georgian', 'villa', 'victorian', 'modern', 'manor', 'terrace'],
  lowtide: ['gallery', 'cottage', 'tenement', 'cubes', 'liner'],
  shallows: ['bungalow', 'boathouse', 'whitewash'],
};
const SHOPS: readonly ShopStyle[] = ['crest', 'gabled', 'atelier', 'palace', 'store'];
const OFFICES: Readonly<Partial<Record<DistrictId, readonly OfficeStyle[]>>> = {
  mint: ['bank', 'loft', 'palazzo', 'spire'],
  council: ['ministry', 'concrete', 'loft', 'glass'],
  signet: ['glass', 'flats', 'lattice', 'spire', 'stacked', 'fins'],
};
// How much a style counts against itself for every time it has been used, next to how near the same one stands.
const USED = 0.05;

function choicesFor({ kind, district }: CityBuilding): readonly BuildingStyle[] {
  if (kind === 'house' || kind === 'mansion') return HOMES[district] ?? HOMES.lowtide ?? [];
  if (kind === 'shop') return district === 'gullmoor' ? [] : SHOPS;
  if (kind === 'office' || kind === 'tower') return OFFICES[district] ?? OFFICES.mint ?? [];
  return [];
}

const apart = (a: CityBuilding, b: CityBuilding): number => Math.hypot(a.box.c0 + a.box.c1 - b.box.c0 - b.box.c1, a.box.r0 + a.box.r1 - b.box.r0 - b.box.r1) / 2;

const later: Readonly<Partial<Record<BuildingStyle, readonly BuildingStyle[]>>> = { ...LATER_HOMES, ...LATER_OFFICES };

let chosen: ReadonlyMap<number, Styled> | null = null;

// Goes round the city once, giving every building the style that is rarest and farthest from another like it.
function choose(): ReadonlyMap<number, Styled> {
  const styled = new Map<number, Styled>();
  const placed: { readonly b: CityBuilding; readonly style: BuildingStyle }[] = [];
  for (const b of CITY_BUILDINGS) {
    const choices = choicesFor(b);
    if (choices.length === 0) continue;
    let best = choices[0];
    let least = Infinity;
    for (const [i, style] of choices.entries()) {
      const same = placed.filter((p) => p.style === style);
      const score = same.reduce((sum, p) => sum + 1 / apart(p.b, b) ** 2, 0) + same.length * USED + dice(b.seed, i, 77) * 0.01;
      if (score < least) [best, least] = [style, score];
    }
    if (best === undefined) continue;
    const nth = placed.filter((p) => p.style === best).length;
    styled.set(b.seed, { style: later[best]?.[nth - 1] ?? best, nth });
    placed.push({ b, style: best });
  }
  return styled;
}

/** How a building is built; null for landmarks and the rest, which have drawings of their own. */
export function styleOf(b: CityBuilding): Styled | null {
  return (chosen ??= choose()).get(b.seed) ?? null;
}

// The name plates of homes: how far from the middle of the front they start, and how long they get.
const PLATE = { house: 0.36, mansion: 0.62, room: 0.95, most: 1.35, edge: 0.18 } as const;
// Homes stand a little in from the edge of their ground, as their doors and name plates do.
const HOME_INSET = 0.1;

/**
 * Draws a home, a shop or an office in its own style over the ground `lot`; `door` hangs its front door, of which half is
 * `doorHalf` tiles wide. False if the building has a drawing of its own instead.
 */
export function drawStyled(g: G, b: CityBuilding, lot: Rect, door: () => void, doorHalf: number): boolean {
  const styled = styleOf(b);
  if (styled === null) return false;
  const { style, nth } = styled;
  const front = frontDoorBySeed(b.seed);
  const mid = (lot.x0 + lot.x1) / 2;
  const common = { g, seed: b.seed, nth, high: b.height, door };
  if (style in HOME_STYLES) {
    const r: Rect = { x0: lot.x0 + HOME_INSET, y0: lot.y0 + HOME_INSET, x1: lot.x1 - HOME_INSET, y1: lot.y1 - HOME_INSET };
    const from = mid + (b.kind === 'mansion' ? PLATE.mansion : PLATE.house);
    const room = lot.x1 - PLATE.edge - from;
    HOME_STYLES[style as HomeStyle]({ ...common, r, doorHalf, doorAt: front?.at.x ?? mid, plate: room >= PLATE.room ? [from, from + Math.min(PLATE.most, room)] : null });
  } else if (style in SHOP_STYLES) SHOP_STYLES[style as ShopStyle]({ ...common, r: lot, trade: shopTradeOf(b.seed), glimpse: glimpseOf(b) ?? 'goods', doorAt: front?.at.x ?? mid, doorHalf });
  else OFFICE_STYLES[style as OfficeStyle]({ ...common, r: lot, doorAt: front === null ? null : front.at.x });
  return true;
}
