// What lies on the ground, for its shader: flagstones, asphalt, boards, turf, sand and earth, laid over the painted plan
// from the same sheets of real materials the walls use.
import { layerOf, sheetOf, type Surface } from './surfaces.js';
import { GROUND_KINDS } from './types.js';
import { MADE } from './wallShader.js';

/** How one kind of ground is laid and what shows on it. */
interface Floor {
  readonly sheet: Surface;
  /** What its mask shows, as a colour, and how strongly: grit in joints, tar, oil, trodden or damp spots. */
  readonly under: number;
  readonly strong: number;
  /** Whether that mask is a pattern of its own, spread over a much larger square than the sheet. */
  readonly spread: boolean;
  /** How much broad stains mark it, and how much of it lies under puddles in the rain. */
  readonly stains: number;
  readonly pools: number;
}

const BARE: Floor = { sheet: 'plain', under: 0, strong: 0, spread: false, stains: 0, pools: 0 };
const BOARDS: Floor = { sheet: 'planks', under: 0x2a2019, strong: 0.7, spread: false, stains: 0.16, pools: 0.35 };
const FLOORS: Readonly<Record<keyof typeof GROUND_KINDS, Floor>> = {
  none: BARE,
  paving: { sheet: 'paving', under: 0x4d453d, strong: 0.5, spread: false, stains: 0.14, pools: 0.55 },
  asphalt: { sheet: 'asphalt', under: 0x26242a, strong: 0.7, spread: true, stains: 0.16, pools: 1 },
  planks: BOARDS,
  grass: { sheet: 'grass', under: 0x806b45, strong: 0.5, spread: true, stains: 0.24, pools: 0 },
  sand: { sheet: 'sand', under: 0xa8875c, strong: 0.35, spread: true, stains: 0.1, pools: 0.2 },
  dirt: { sheet: 'dirt', under: 0x40301f, strong: 0.5, spread: true, stains: 0.22, pools: 0.6 },
  water: BARE,
  concrete: { sheet: 'yard', under: 0x333035, strong: 0.6, spread: true, stains: 0.16, pools: 0.75 },
  crossPlanks: BOARDS,
};
const LISTED = Object.entries(GROUND_KINDS).sort((a, b) => a[1] - b[1]).map(([name]) => FLOORS[name as keyof typeof GROUND_KINDS]);

const glsl = (n: number): string => (Number.isInteger(n) ? `${String(n)}.0` : String(Math.round(n * 1e5) / 1e5));
const vec4 = (...of: readonly number[]): string => `vec4(${of.map(glsl).join(', ')})`;
const each = (type: string, pick: (f: Floor) => string): string => `${type}[${String(LISTED.length)}](${LISTED.map(pick).join(', ')})`;
const COUNT = String(LISTED.length);

/** Functions the ground's fragment shader calls: `groundOf` for what lies level, `madeOf` for a kerb's or a quay's face. */
export const STREETS = `${MADE}
const float FLOOR_SHEET[${COUNT}] = ${each('float', (f) => glsl(layerOf(f.sheet)))};
const vec4 FLOOR_LAID[${COUNT}] = ${each('vec4', ({ sheet }) => { const { tiles: [w = 1, h = 1], laid: [n = 0, m = 0] } = sheetOf(sheet); return vec4(1 / w, 1 / h, n, m); })};
const vec4 FLOOR_UNDER[${COUNT}] = ${each('vec4', ({ under, strong }) => vec4(((under >> 16) & 255) / 255, ((under >> 8) & 255) / 255, (under & 255) / 255, strong))};
// Stains, puddles, and how often the mask repeats in a tile where it is a pattern of its own, or nought.
const vec3 FLOOR_AGES[${COUNT}] = ${each('vec3', ({ stains, pools, spread }) => `vec3(${glsl(stains)}, ${glsl(pools)}, ${spread ? '0.154' : '0.0'})`)};
const float FLOOR_MEAN[${COUNT}] = ${each('float', ({ sheet }) => glsl(sheetOf(sheet).mean[2] ?? 0))};
// From where to where a mask spread over a large square shows, and how much the grain eats into its edges.
const vec3 MARK = vec3(0.2, 0.6, 1.2);
// From where to where a hollow fills, and how much the grain frays its edge; and how much sooner ground keeps a film.
const vec3 PUDDLE = vec3(0.5, 0.535, 0.12);
const float FILM_KEEPS = 1.6;
// How far, in tiles, turf, sand and earth stray into each other.
const vec2 STRAYS = vec2(0.9, 0.35);
// How much slabs differ in tone.
const float SLABS = 0.16;
// One flagstone in so many is the cracked one.
const float CRACKED = 0.05;
// The second laying of whatever has no pieces is turned by this much and this much larger.
const mat2 TURNED = mat2(0.8, -0.6, 0.6, 0.8);
const float LARGER = 0.79;

int kindOn(vec2 at) {
  return int(texelFetch(uKinds, clamp(ivec2(floor(at)), ivec2(0), ivec2(uMap.xy) - 1), 0).r * 255.0 + 0.5);
}

bool isLoose(int kind) {
  return kind == ${String(GROUND_KINDS.grass)} || kind == ${String(GROUND_KINDS.sand)} || kind == ${String(GROUND_KINDS.dirt)};
}

// The kind of ground at a place. Whatever is laid ends at a line; what lies loose runs into the next in ragged tongues.
int kindAt(vec2 at) {
  int kind = kindOn(at);
  if (!isLoose(kind)) return kind;
  vec2 stray = (textureLod(uSwell, at * 0.31, 0.0).ar - 0.5) * STRAYS.x + (vec2(noiseOf(floor(at * 34.0)), noiseOf(floor(at * 34.0) + 19.0)) - 0.5) * STRAYS.y;
  int next = kindOn(at + stray);
  return isLoose(next) ? next : kind;
}

// The ground's colour with its real grain; that turns \`bumpy\` away from the way it faces, but for where a puddle lies.
// \`water\` is how much of a puddle there would be in the rain, and how well a film of it keeps.
vec3 groundOf(int kind, vec3 c, vec3 facing, inout vec3 bumpy, out vec2 water) {
  const vec2 UP = vec2(1.0, -1.0);
  vec4 laid = FLOOR_LAID[kind];
  vec4 under = FLOOR_UNDER[kind];
  vec3 ages = FLOOR_AGES[kind];
  float sheet = FLOOR_SHEET[kind];
  vec2 ax = dFdx(vAt.xy);
  vec2 ay = dFdy(vAt.xy);
  float span = max(length(ax), length(ay));
  vec3 weather = weatherAt(vAt.xy, ax, ay, span);
  bool south = kind == ${String(GROUND_KINDS.crossPlanks)};
  vec2 spot = (south ? vAt.yx : vAt.xy) * laid.xy;
  vec2 dx = (south ? ax.yx : ax) * laid.xy * UP;
  vec2 dy = (south ? ay.yx : ay) * laid.xy * UP;
  vec4 s = vec4(0.50196, 0.50196, 0.5, FLOOR_MEAN[kind]);
  vec2 lean = vec2(0.0);
  if (span > NO_GRAIN) {
    // Too far off to look anything up.
  } else if (kind == ${String(GROUND_KINDS.paving)}) {
    // Every slab is one of the sheet's four, some of them turned over.
    vec2 slab = floor(spot * laid.zw);
    vec2 dice = vec2(noiseOf(slab), noiseOf(slab + 37.0));
    vec2 pick = dice.x < CRACKED ? vec2(1.0, 0.0) : dice.x < 0.37 ? vec2(0.0) : dice.x < 0.68 ? vec2(0.0, 1.0) : vec2(1.0);
    vec2 turn = vec2(dice.y < 0.5 ? 1.0 : -1.0, fract(dice.y * 8.0) < 0.5 ? 1.0 : -1.0);
    spot = (pick + 0.5 + (fract(spot * laid.zw) - 0.5) * turn) / laid.zw;
    s = textureGrad(uSurface, vec3(spot * UP, sheet), dx, dy);
    lean = leanOf(s) * turn;
    c *= 1.0 + own(slab + 71.0, span, 0.5) * SLABS;
  } else if (laid.w > 0.0) {
    float course = floor(spot.y * laid.w);
    spot += vec2(noiseOf(vec2(course, 3.0)), floor(noiseOf(vec2(course, 11.0)) * laid.w) / laid.w);
    s = textureGrad(uSurface, vec3(spot * UP, sheet), dx, dy);
    lean = south ? leanOf(s).yx : leanOf(s);
  } else {
    // What has no pieces is laid twice, and changes from one laying to the other in patches.
    float k = smoothstep(0.42, 0.58, weather.r);
    vec4 two = s;
    if (k < 1.0) s = textureGrad(uSurface, vec3(spot * UP, sheet), dx, dy);
    if (k > 0.0) two = textureGrad(uSurface, vec3(TURNED * spot * LARGER * UP, sheet), (TURNED * (dx * UP)) * UP * LARGER, (TURNED * (dy * UP)) * UP * LARGER);
    lean = mix(leanOf(s), leanOf(two) * TURNED, k);
    s = mix(s, two, k);
  }
  water = vec2(0.0, min(ages.y * FILM_KEEPS, 1.0));
  // Puddles stand in hollows, their edges frayed by the grain.
  if (uTop.a > 0.0) water.x = smoothstep(PUDDLE.x, PUDDLE.y, texture(uSwell, vAt.xy * 0.085).a + (s.b - 0.5) * PUDDLE.z) * ages.y;
  float mark = s.a;
  if (ages.z > 0.0 && span < NO_STAINS) mark = textureGrad(uSurface, vec3(vAt.xy * ages.z * UP, sheet), ax * ages.z * UP, ay * ages.z * UP).a;
  // A pattern that large is soft up close, so its edges are broken up by the grain it lies in.
  if (ages.z > 0.0) mark = smoothstep(MARK.x, MARK.y, mark + (s.b - 0.5) * MARK.z);
  c = mix(c, under.rgb, mark * under.a) * (2.0 * s.b) * (1.0 + (weather.r - 0.5) * 2.0 * ages.x);
  c *= mix(vec3(1.0), GRIME, weather.b * ages.x);
  bumpy = leaning(facing, vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), lean * (1.0 - min(water.x * 1.2, 1.0) * uTop.a));
  return c * skyOn(facing, bumpy);
}
`;
