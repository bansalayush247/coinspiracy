// The light of the street by the hour and the weather, as the numbers the shaders take: the sky's colours, the sun or the
// moon, and what they make of every colour. Whatever is drawn by it looks as it does out in the street.
import { SCENE_FIELDS, type SceneField } from './shaders.js';
import { sunAxes, type SunAxes } from './sunShadow.js';
import type { Daylight } from './types.js';

const FIELD_FLOATS = 4;
/** How many numbers every program shares. */
export const SCENE_FLOATS = SCENE_FIELDS.length * FIELD_FLOATS;
const placeOf = new Map<SceneField, number>(SCENE_FIELDS.map((name, i) => [name, i * FIELD_FLOATS]));
/** Where the four of one name begin among them. */
export const at = (name: SceneField): number => placeOf.get(name) ?? 0;

/** The light of an hour: colours as 0xRRGGBB, the sun or the moon as the way round to it and its height in radians. */
interface Hour {
  readonly tint: number;
  readonly lamps: number;
  readonly haze: number;
  readonly clearFor: number;
  readonly warm: number;
  readonly warmth: number;
  readonly mid: number;
  readonly top: number;
  readonly round: number;
  readonly height: number;
  readonly glitter: number;
  readonly disc: number;
  readonly radius: number;
  /** How strongly it lights the walls that face it, over what their own colours already show. */
  readonly reach: number;
  /** What its light and the shade make of a colour, and how much its shadows show; it throws them from `cast` radians up. */
  readonly sunlit: readonly [number, number, number];
  readonly sunless: readonly [number, number, number];
  readonly casts: number;
  readonly cast: number;
  readonly puff: number;
  readonly shade: number;
  readonly stars: number;
  /** What rain leaves of the colours, and the colours of its clouds from the horizon up. */
  readonly rain: { readonly tint: number; readonly lamps: number; readonly sky: readonly [number, number, number]; readonly puff: number; readonly shade: number };
}

const WEST = Math.PI - 0.35;
// Where the sun stands by day in every picture of the city: in the south-west, over a third of the way up.
const NOON = { round: Math.atan2(0.6, -0.62), height: 0.62 } as const;
// How strongly the sun brings out the grain of what it falls on, and how dark it is where little of the sky is seen.
const GRAIN = 0.9;
const CLOSED_IN = 0.42;
const HOURS: Readonly<Record<Daylight, Hour>> = {
  day: {
    tint: 0xffffff, lamps: 0, haze: 0xe3ecea, clearFor: 115, warm: 0xfff0cf, warmth: 0.75, mid: 0x9fcde6, top: 0x4a92ca,
    ...NOON, glitter: 0.8, disc: 0xfff2cc, radius: 0.021, reach: 0.05, puff: 0xffffff, shade: 0xb4cbdd, stars: 0,
    sunlit: [1.06, 1.025, 0.96], sunless: [0.61, 0.635, 0.69], casts: 1, cast: NOON.height,
    rain: { tint: 0xd0d4e0, lamps: 0.3, sky: [0xb9c3c9, 0x97a5b0, 0x7d8c99], puff: 0xa6b2bb, shade: 0x788794 },
  },
  sunset: {
    tint: 0xffd5c6, lamps: 0.5, haze: 0xf0bfa2, clearFor: 100, warm: 0xffb465, warmth: 0.95, mid: 0xcf8f98, top: 0x51629b,
    round: WEST, height: 0.085, glitter: 1, disc: 0xffd9a0, radius: 0.03, reach: 0.25, puff: 0xffd9b8, shade: 0xa87a93, stars: 0,
    sunlit: [1.1, 0.98, 0.84], sunless: [0.6, 0.6, 0.74], casts: 0.9, cast: 0.27,
    rain: { tint: 0xe6bfb6, lamps: 0.65, sky: [0xb59a98, 0x8f7f8c, 0x67657f], puff: 0xad9395, shade: 0x766b80 },
  },
  dusk: {
    tint: 0xa5a0d7, lamps: 1, haze: 0x7d749c, clearFor: 95, warm: 0xe58f78, warmth: 0.85, mid: 0x47518a, top: 0x1b2650,
    round: 0.62, height: 0.2, glitter: 0.5, disc: 0xe9edff, radius: 0.019, reach: 0.12, puff: 0x8d86b4, shade: 0x444a78, stars: 0.85,
    sunlit: [1, 1, 1], sunless: [0.86, 0.88, 0.94], casts: 0, cast: 0.2,
    rain: { tint: 0x8d8dbd, lamps: 1, sky: [0x555876, 0x40455f, 0x2c314a], puff: 0x5d6080, shade: 0x383d57 },
  },
};

/** The light's own share of the shared numbers, for an hour and its weather. */
function lightOf(hour: Hour, raining: boolean): Float32Array {
  const out = new Float32Array(SCENE_FLOATS);
  const set = (name: SceneField, color: number, last: number): void => {
    out.set([((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, last], at(name));
  };
  const { rain } = hour;
  set('uTint', raining ? rain.tint : hour.tint, raining ? rain.lamps : hour.lamps);
  set('uHaze', raining ? rain.sky[0] : hour.haze, raining ? 1.7 / hour.clearFor : 1 / hour.clearFor);
  set('uWarm', hour.warm, raining ? hour.warmth * 0.12 : hour.warmth);
  set('uMid', raining ? rain.sky[1] : hour.mid, raining ? 1 : 0);
  set('uTop', raining ? rain.sky[2] : hour.top, raining ? 1 : 0);
  const flat = Math.cos(hour.height);
  out.set([Math.cos(hour.round) * flat, Math.sin(hour.round) * flat, Math.sin(hour.height), raining ? 0 : hour.glitter], at('uSun'));
  set('uDisc', hour.disc, hour.radius);
  set('uPuff', raining ? rain.puff : hour.puff, 1);
  set('uShade', raining ? rain.shade : hour.shade, raining ? 0 : hour.stars);
  out[at('uPage') + 1] = raining ? 0 : hour.reach;
  out[at('uSunAcross') + 3] = raining ? 0 : hour.casts;
  out.set(raining ? [1, 1, 1, 0] : [...hour.sunlit, GRAIN], at('uSunlit'));
  out.set([...(raining ? [1, 1, 1] : hour.sunless), CLOSED_IN], at('uSunless'));
  return out;
}

const LIGHTS = new Map<string, Float32Array>();
/** The shared numbers as an hour and its weather set them, with nothing yet of who is looking. */
export function lightFor(daylight: Daylight, raining: boolean): Float32Array {
  const key = `${daylight}${raining ? ' rain' : ''}`;
  const light = LIGHTS.get(key) ?? lightOf(HOURS[daylight], raining);
  LIGHTS.set(key, light);
  return light;
}

/** The way each hour's sun throws its shadows. */
export const AXES: Readonly<Record<Daylight, SunAxes>> = {
  day: sunAxes(HOURS.day.round, HOURS.day.cast),
  sunset: sunAxes(HOURS.sunset.round, HOURS.sunset.cast),
  dusk: sunAxes(HOURS.dusk.round, HOURS.dusk.cast),
};
