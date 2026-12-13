// The city's landmarks as small pictures, so the map and the compass need no words.
import { CITY_BUILDINGS, type BuildingKind } from '@byzantine-council/shared/city';
import { css, TRIM, type Ctx } from './cockpitPaint.js';

/** A landmark worth steering by: its middle in tiles, its colour and its picture on a 24 by 24 grid. */
export interface Landmark {
  readonly kind: BuildingKind;
  readonly x: number;
  readonly y: number;
  readonly accent: number;
  readonly icon: string;
}

const PICTURES: Partial<Record<BuildingKind, { readonly accent: number; readonly icon: string }>> = {
  mintHall: { accent: 0xffd27a, icon: 'M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19ZM12 6.4L17.4 12L12 17.6L6.6 12Z' },
  cityHall: { accent: 0xf6dfae, icon: 'M2.6 9.6L12 3.6l9.4 6v2H2.6ZM4.8 13h2.9v5H4.8ZM10.5 13h3v5h-3ZM16.3 13h2.9v5h-2.9ZM2.6 19.2h18.8v2H2.6Z' },
  hospital: { accent: 0xff8d84, icon: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z' },
  fishMarket: { accent: 0x8ddaf6, icon: 'M2.4 12c3.2-6 9.6-6.7 13.4-2.3l5.8-3.6v11.8l-5.8-3.6C12 18.700 5.600 18 2.400 12ZM7.600 9.700a1.500 1.500 0 1 0 0 3a1.500 1.500 0 0 0 0-3Z' },
  lighthouse: { accent: 0xfff0a0, icon: 'M9.700 9h4.600l1.700 12H8ZM9.200 4h5.600v3.600H9.200ZM1.600 3.200l5.800 1.700v1.800l-5.800 1.700ZM22.400 3.200l-5.800 1.700v1.800l5.800 1.700Z' },
  gateTower: { accent: 0xe2c09a, icon: 'M5 3h3.200v2.600h2.200V3h3.200v2.600h2.200V3H19v6.600l-1.700 1.800V21h-3.200v-4.400a2.100 2.100 0 0 0-4.200 0V21H6.700v-9.600L5 9.600Z' },
  radioMast: { accent: 0xffab8c, icon: 'M12 3.600a2.600 2.600 0 1 1 0 5.200a2.600 2.600 0 0 1 0-5.200ZM10.800 10h2.400L16.400 21.400h-2.700l-.6-2.800h-2.200l-.6 2.800H7.600ZM6.400 1.600l1.700 1.400a5.200 5.200 0 0 0 0 6.400l-1.700 1.400a7.400 7.400 0 0 1 0-9.200ZM17.600 1.600l-1.700 1.400a5.200 5.200 0 0 1 0 6.400l1.700 1.400a7.400 7.400 0 0 0 0-9.200Z' },
};

/** The landmarks of Port Concord. */
export const LANDMARKS: readonly Landmark[] = CITY_BUILDINGS.flatMap((b) => {
  const picture = PICTURES[b.kind];
  return picture === undefined ? [] : [{ kind: b.kind, x: (b.box.c0 + b.box.c1 + 1) / 2, y: (b.box.r0 + b.box.r1 + 1) / 2, ...picture }];
});

const shapes = new Map<BuildingKind, Path2D>();

/** Draws a landmark's round badge. */
export function drawBadge(ctx: Ctx, mark: Landmark, x: number, y: number, r: number): void {
  let icon = shapes.get(mark.kind);
  if (icon === undefined) {
    icon = new Path2D(mark.icon);
    shapes.set(mark.kind, icon);
  }
  ctx.fillStyle = css(TRIM.ink, 0.9);
  ctx.beginPath();
  ctx.arc(x, y, r + Math.max(1, r * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = css(mark.accent);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  const s = (r * 1.28) / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.fillStyle = css(0x2a1a33);
  ctx.fill(icon, 'evenodd');
  ctx.restore();
}
