// What buildings are made of, for the shapes' and the ground's shaders: brick, boards, stone, tiles and the rest, laid from
// where a pixel lies in the world so that they cost no triangles, and the rooms seen through window glass.
import { GLIMPSES, type Material } from '../game/solid.js';
import { HOUSE_STEP, LAP_TILES, MATERIALS, WALL_TURNS } from './mesh.js';
import { HOMES, PEOPLE, ROOM_HIGH, ROOM_LOOKS, SHEET, SHOP_HIGH, sheetLayer, type RoomLook } from './roomSheets.js';
import { layerOf, sheetOf, type SheetSize, type Surface } from './surfaces.js';
import { KERB_RISE } from './types.js';

const at = (name: keyof typeof MATERIALS): string => `made == ${String(MATERIALS[name])}`;

const glsl = (n: number): string => (Number.isInteger(n) ? `${String(n)}.0` : String(n));
const LOOKS = GLIMPSES.map((g) => ROOM_LOOKS[g]);
const KINDS = String(LOOKS.length);
const LAID: Readonly<Record<RoomLook['laid'], number>> = { planks: 0, tiles: 1, carpet: 2 };
const rgb = (c: number): string => `vec3(${[16, 8, 0].map((shift) => ((c >> shift) & 255) / 255).map((v) => v.toFixed(3)).join(', ')})`;
const colours = (pick: (l: RoomLook) => number): string => `vec3[${KINDS}](${LOOKS.map((l) => rgb(pick(l))).join(', ')})`;
const numbers = (pick: (l: RoomLook) => number): string => `float[${KINDS}](${LOOKS.map((l) => glsl(pick(l))).join(', ')})`;

/** How one of the materials is laid and how it ages. */
interface Covering {
  readonly sheet: Surface;
  /** What its mask shows, as a colour, and how strongly: mortar in joints, bare wood, rust, moss. */
  readonly under: number;
  readonly strong: number;
  /** How high the mask has to be for that to show where it is dry and where it is damp, and over how much it comes in. */
  readonly dry: number;
  readonly damp: number;
  readonly soft: number;
  /** How much broad stains and the runs rain leaves mark it, and how much its pieces differ in hue. */
  readonly stains: number;
  readonly runs: number;
  readonly hue: number;
  /** Laid in half bond, each course half a piece along from the last. */
  readonly bond?: boolean;
}

const PLAIN: Covering = { sheet: 'plain', under: 0x5a4c42, strong: 0.35, dry: 0.75, damp: 0.35, soft: 0.3, stains: 0.05, runs: 0.16, hue: 0 };
const COVERINGS: Readonly<Partial<Record<keyof typeof MATERIALS, Covering>>> = {
  brick: { sheet: 'brick', under: 0xb9ad9b, strong: 0.8, dry: 0.3, damp: 0.3, soft: 0.4, stains: 0.12, runs: 0.3, hue: 0.16, bond: true },
  boards: { sheet: 'boards', under: 0x8d7a66, strong: 0.85, dry: 0.96, damp: 0.66, soft: 0.035, stains: 0.07, runs: 0.3, hue: 0 },
  ashlar: { sheet: 'ashlar', under: 0xc8bea9, strong: 0.5, dry: 0.3, damp: 0.3, soft: 0.4, stains: 0.12, runs: 0.38, hue: 0 },
  concrete: { sheet: 'concrete', under: 0x4c4640, strong: 0.45, dry: 0.35, damp: 0.25, soft: 0.4, stains: 0.12, runs: 0.5, hue: 0 },
  stucco: { sheet: 'stucco', under: 0x5c5148, strong: 0.4, dry: 0.45, damp: 0.25, soft: 0.4, stains: 0.09, runs: 0.3, hue: 0 },
  planks: { sheet: 'planks', under: 0x2a2019, strong: 0.7, dry: 0.3, damp: 0.3, soft: 0.4, stains: 0.12, runs: 0.25, hue: 0.05 },
  tiles: { sheet: 'tiles', under: 0x6d6b45, strong: 0.6, dry: 0.95, damp: 0.35, soft: 0.3, stains: 0.12, runs: 0.12, hue: 0.16 },
  slates: { sheet: 'slates', under: 0x5b6349, strong: 0.5, dry: 0.9, damp: 0.4, soft: 0.3, stains: 0.12, runs: 0.12, hue: 0.12, bond: true },
  seams: { sheet: 'seams', under: 0x74503a, strong: 0.6, dry: 0.95, damp: 0.68, soft: 0.12, stains: 0.09, runs: 0.3, hue: 0 },
  ribbed: { sheet: 'ribbed', under: 0x6e3f28, strong: 0.92, dry: 0.86, damp: 0.6, soft: 0.06, stains: 0.09, runs: 0.35, hue: 0 },
  steel: { sheet: 'steel', under: 0x6e412a, strong: 0.9, dry: 0.92, damp: 0.66, soft: 0.07, stains: 0.09, runs: 0.35, hue: 0 },
  rust: { sheet: 'steel', under: 0x70432b, strong: 0.92, dry: 0.6, damp: 0.3, soft: 0.1, stains: 0.16, runs: 0.35, hue: 0 },
  stone: { sheet: 'stone', under: 0x9a9a78, strong: 0.45, dry: 0.75, damp: 0.25, soft: 0.4, stains: 0.12, runs: 0.4, hue: 0 },
  wood: { sheet: 'planks', under: 0x2a2019, strong: 0.7, dry: 0.3, damp: 0.3, soft: 0.4, stains: 0.12, runs: 0.2, hue: 0.05 },
  earth: { sheet: 'dirt', under: 0x40301f, strong: 0.5, dry: 0.45, damp: 0.2, soft: 0.4, stains: 0.2, runs: 0.1, hue: 0 },
};
/** The sheet a material is laid from; plain paint's for one without any of its own. */
export const sheetUnder = (made: Material): SheetSize => sheetOf(COVERINGS[made as keyof typeof MATERIALS]?.sheet ?? PLAIN.sheet);
// One for each number a surface may have, from plain paint, which has none, up to the glass.
const COATS = [PLAIN, ...Object.entries(MATERIALS).filter(([, number]) => number < MATERIALS.room).sort((a, b) => a[1] - b[1]).map(([name]) => COVERINGS[name as keyof typeof MATERIALS] ?? PLAIN)];
const COUNT = String(COATS.length);
const each = (type: string, pick: (c: Covering) => string): string => `${type}[${COUNT}](${COATS.map(pick).join(', ')})`;
const vec = (...of: readonly number[]): string => `vec${String(of.length)}(${of.map((v) => glsl(Math.round(v * 1e5) / 1e5)).join(', ')})`;
const WEATHER_TILES = sheetOf('weather').tiles[0] ?? 1;
const [MEAN_STAIN = 0.5, MEAN_RUN = 0, MEAN_DAMP = 0] = sheetOf('weather').mean;
// A sheet whose courses or pieces are this many has none that show, and may be moved along by any of its pixels.
const ENDLESS = 64;
// How much larger the second laying of what has no pieces is; whole sheets of either still make up a lap.
const AGAIN = 0.8;

/** `noiseOf`: a number from 0 to 1 for every whole place, with no pattern to it. */
export const NOISE = `
float noiseOf(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

/** Functions for whatever is made of something: `madeOf` lays a real material over a wall or a roof. */
export const MADE = `
uniform sampler2DArray uSurface;
${NOISE}
// One piece's own shade, fading out where pieces are too small to tell apart.
float own(vec2 piece, float w, float size) {
  return (noiseOf(piece) - 0.5) * (1.0 - smoothstep(0.3, 1.0, w / size));
}

const float SHEET[${COUNT}] = ${each('float', (c) => glsl(layerOf(c.sheet)))};
// How often a sheet repeats in a tile, across and up, then the pieces in a course and the courses it has; so many of
// either means that they run on and on.
const vec4 LAID[${COUNT}] = ${each('vec4', ({ sheet }) => { const { tiles: [w = 1, h = 1], laid: [n = 0, m = 0] } = sheetOf(sheet); return vec(1 / w, 1 / h, n, m); })};
const vec4 UNDER[${COUNT}] = ${each('vec4', ({ under, strong }) => vec(((under >> 16) & 255) / 255, ((under >> 8) & 255) / 255, (under & 255) / 255, strong))};
const vec3 GATE[${COUNT}] = ${each('vec3', ({ dry, damp, soft }) => vec(dry, damp, soft))};
// Stains, runs, how much hues differ, and half a piece for what is laid in bond.
const vec4 AGES[${COUNT}] = ${each('vec4', ({ stains, runs, hue, bond }) => vec(stains, runs, hue, bond === true ? 0.5 : 0))};
// What is left of each mask from afar, and of the weather.
const float MEAN[${COUNT}] = ${each('float', ({ sheet }) => glsl(sheetOf(sheet).mean[2] ?? 0))};
const vec3 MEAN_WEATHER = ${vec(MEAN_STAIN, MEAN_RUN, MEAN_DAMP)};
// Where a pixel covers this many tiles no grain is left to see, and farther off no stains either: nothing is looked up.
const float NO_GRAIN = 0.1;
const float NO_STAINS = 0.4;
const vec2 WEATHER = vec2(${glsl(1 / WEATHER_TILES)}, -${glsl(1 / WEATHER_TILES)});
const float WEATHER_LAYER = ${glsl(layerOf('weather'))};
const float TURN = ${glsl((Math.PI * 2) / WALL_TURNS)};
const float HOUSE_STEP = ${glsl(HOUSE_STEP)};
const vec3 GRIME = vec3(0.5, 0.44, 0.38);
// How much lighter what leans up to the sky is, in the shade too, and how low the splashes along a wall's foot reach.
const float SKYWARD = 0.3;
// The same for what leans towards the sun, where the sky is brightest.
const float SUNSIDE = 0.25;
const float SPLASH = 5.0;

// Which way a spot on a sheet leans, along it and up it.
vec2 leanOf(vec4 s) {
  return s.rg * 2.00787 - 1.00787;
}

// Stains, runs and damp at a place in tiles, given how it changes from one pixel to the next.
vec3 weatherAt(vec2 at, vec2 dx, vec2 dy, float span) {
  return span > NO_STAINS ? MEAN_WEATHER : textureGrad(uSurface, vec3(at * WEATHER, WEATHER_LAYER), dx * WEATHER, dy * WEATHER).rgb;
}

vec3 leaning(vec3 facing, vec3 along, vec3 up, vec2 lean) {
  return normalize(facing * sqrt(max(1.0 - dot(lean, lean), 0.05)) + along * lean.x + up * lean.y);
}

// How much more or less of the sky a spot sees for the way it leans.
float skyOn(vec3 facing, vec3 bumpy) {
  vec3 off = bumpy - facing;
  return 1.0 + SKYWARD * off.z + SUNSIDE * dot(off.xy, uSunToward.xy);
}

// Where this lies in tiles, for a thing that moves as if it stood still, so that its grain moves with it.
vec3 gAt;
// How much of what is drawn here covers what lies behind it.
float gCover = 1.0;

// A wall's or a roof's colour; its grain and joints turn \`bumpy\` away from the way it faces. \`turn\` is its own word for
// which way that is, since the last digits of \`facing\` would make its courses tremble.
vec3 madeOf(int made, float turn, vec3 c, vec3 facing, vec2 room, inout vec3 bumpy) {
  bool level = abs(facing.z) > 0.99;
  float angle = (floor(turn * 255.0 + 0.5) - 1.0) * TURN;
  vec2 out2 = angle >= 0.0 ? vec2(cos(angle), sin(angle)) : abs(facing.x) > abs(facing.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  // Along the wall or the eaves, and up it or up the slope of the roof.
  vec3 along = level ? vec3(1.0, 0.0, 0.0) : vec3(-out2.y, out2.x, 0.0);
  vec3 up = level ? vec3(0.0, 1.0, 0.0) : vec3(-out2 * facing.z * sign(dot(out2, facing.xy)), sqrt(1.0 - facing.z * facing.z));
  vec2 on = level ? gAt.xy : vec2(dot(gAt.xy, along.xy), gAt.z / max(up.z, 0.1));
  vec2 dx = dFdx(on);
  vec2 dy = dFdy(on);
  vec2 w = max(abs(dx) + abs(dy), vec2(1e-5));
  if (${at('curtain')}) {
    // A wall of glass: every pane hangs a little differently and so catches a little more or less of the sky.
    const vec2 size = vec2(0.36, 0.43);
    vec2 pane = floor(on / size);
    float tone = own(pane, max(w.x, w.y), size.x);
    c *= 1.0 + tone * 0.3;
    return mix(c, vec3(0.85, 0.93, 0.95), smoothstep(0.1, 0.45, tone) * 0.2);
  }
  if (${at('drips')}) {
    // From a sill the dirt runs down in threads, most of it from its two ends.
    vec4 threads = textureGrad(uSurface, vec3(on.x * 0.33, room.y * 0.05 + 0.31, WEATHER_LAYER), vec2(dx.x * 0.33, 0.0), vec2(dy.x * 0.33, 0.0));
    float ends = smoothstep(0.2, 0.46, abs(room.x - 0.5));
    float edge = 1.0 - smoothstep(0.44, 0.5, abs(room.x - 0.5));
    gCover = edge * smoothstep(0.05, 0.75, threads.g * 1.3 + ends * 0.3) * pow(1.0 - room.y, 1.4) * smoothstep(0.0, 0.04, room.y);
    return c;
  }
  float house = floor(room.x / HOUSE_STEP);
  if (made > 0 && !level) on.x += room.x - house * HOUSE_STEP - 1.0;
  float span = max(length(dx), length(dy));
  vec3 weather = weatherAt(on + vec2(house * 1.7, house * 0.9), dx, dy, span);
  // Planks stand on end.
  if (${at('planks')}) {
    on = on.yx;
    w = w.yx;
    dx = dx.yx;
    dy = dy.yx;
    vec3 turned = along;
    along = up;
    up = turned;
  }
  vec4 laid = LAID[made];
  vec4 ages = AGES[made];
  vec2 spot = on * laid.xy;
  dx *= laid.xy * vec2(1.0, -1.0);
  dy *= laid.xy * vec2(1.0, -1.0);
  vec4 s = vec4(0.50196, 0.50196, 0.5, MEAN[made]);
  if (span > NO_GRAIN) {
    // Too far off to look anything up.
  } else if (laid.w > 0.0) {
    // Every course is another of the sheet's, moved along by whole pieces, so that no wall repeats and the bond still
    // holds. Ribs and seams have no courses: there it is every pan between two of them that is another.
    bool pans = laid.w > ${glsl(ENDLESS)};
    // However far round a tower a piece is, it has one number.
    float lap = laid.x * laid.z * ${glsl(LAP_TILES)};
    float course = pans ? mod(floor(spot.x * laid.z), lap) : floor(spot.y * laid.w);
    float piece = laid.z > ${glsl(ENDLESS)} || pans ? 0.0 : mod(floor(spot.x * laid.z - mod(course, 2.0) * ages.w), lap);
    float fine = pans ? w.x * laid.x * laid.z : max(laid.z > ${glsl(ENDLESS)} ? 0.0 : w.x * laid.x * laid.z, w.y * laid.y * laid.w);
    c *= 1.0 + own(vec2(piece, course + house), fine, 1.0) * ages.z * vec3(1.0, 0.0, -0.9);
    vec2 dice = vec2(noiseOf(vec2(course, house)), noiseOf(vec2(house + 7.0, course)));
    spot += floor(dice * vec2(laid.z, laid.w * 0.5)) * vec2(1.0, 2.0) / laid.zw;
    s = textureGrad(uSurface, vec3(spot.x, -spot.y, SHEET[made]), dx, dy);
  } else {
    // What has no pieces is laid twice, turned and at another size, and changes from one to the other in patches.
    spot += vec2(house * 0.37, house * 0.73);
    float k = made > 0 ? smoothstep(0.4, 0.6, weather.r) : 0.0;
    if (k < 1.0) s = textureGrad(uSurface, vec3(spot.x, -spot.y, SHEET[made]), dx, dy);
    if (k > 0.0) {
      vec4 other = textureGrad(uSurface, vec3(-spot.x * ${glsl(AGAIN)} + 0.4, -spot.y * ${glsl(AGAIN)}, SHEET[made]), dx * vec2(-${glsl(AGAIN)}, ${glsl(AGAIN)}), dy * vec2(-${glsl(AGAIN)}, ${glsl(AGAIN)}));
      other.r = 1.00392 - other.r;
      s = mix(s, other, k);
    }
  }
  vec3 gate = GATE[made];
  float bite = smoothstep(0.0, gate.z, s.a - mix(gate.x, gate.y, weather.b)) * UNDER[made].a;
  vec2 lean = leanOf(s);
  bumpy = leaning(facing, along, up, lean);
  // The sheet's tone, broad stains, runs thinning out down from the top of the wall, and splashes along its foot.
  float upright = 1.0 - abs(facing.z);
  float drop = made > 0 ? max(room.y - gAt.z, 0.0) : 1.0;
  float runs = weather.g * upright * ages.y * (0.35 + 0.65 * exp(-drop * 1.3));
  float foot = made > 0 ? upright * exp(-max(gAt.z - ${glsl(KERB_RISE)}, 0.0) * SPLASH) * (0.16 + 0.5 * weather.b) : 0.0;
  c = mix(c, UNDER[made].rgb, bite) * (2.0 * s.b) * (1.0 + (weather.r - 0.5) * 2.0 * ages.x);
  c *= mix(vec3(1.0), GRIME, clamp(runs + foot, 0.0, 0.8));
  return c * skyOn(facing, bumpy);
}
`;

/** Functions the shapes' fragment shader calls: `madeOf` for a wall or a roof, `roomBehind` for a window. */
export const WALLS = `${MADE}
// How tall a home's room and a shop's are, and how many tiles along a room one of its sheets covers.
const float ROOM_HIGH = ${glsl(ROOM_HIGH)};
const float SHOP_HIGH = ${glsl(SHOP_HIGH)};
const float SHEET_TILES = ${glsl(SHEET.tiles)};
// Each kind of room's finish and light, where its middle sheet stands and how many people are in it (see ROOM_LOOKS).
const vec3 ROOM_WALLS[${KINDS}] = ${colours((l) => l.walls)};
const vec3 ROOM_CEILING[${KINDS}] = ${colours((l) => l.ceiling)};
const vec3 FLOOR_ONE[${KINDS}] = ${colours((l) => l.floor[0])};
const vec3 FLOOR_TWO[${KINDS}] = ${colours((l) => l.floor[1])};
const int FLOOR_LAID[${KINDS}] = int[${KINDS}](${LOOKS.map((l) => String(LAID[l.laid])).join(', ')});
const vec3 ROOM_LAMP[${KINDS}] = ${colours((l) => l.lamp)};
const float ROOM_MIDDLE[${KINDS}] = ${numbers((l) => l.middle)};
const float ROOM_PEOPLE[${KINDS}] = ${numbers((l) => l.people)};
// Where each kind of room's sheets begin, and how the people's lie: the tiles one takes, and the floor under their feet.
const int ROOM_LAYER[${KINDS}] = int[${KINDS}](${GLIMPSES.map((g) => String(sheetLayer(g))).join(', ')});
const int PEOPLE_LAYER = ${String(PEOPLE.layer)};
const int PEOPLE_SHEETS = ${String(PEOPLE.sheets)};
const int PEOPLE_ACROSS = ${String(PEOPLE.across)};
const vec2 PERSON = vec2(${glsl(PEOPLE.wide)}, ${glsl(PEOPLE.high)});
const float UNDERFOOT = ${glsl(PEOPLE.underfoot)};
// Side walls take their colour from this far along the back one.
const float INSIDE = 0.015;
// What gives light of its own shows this much brighter than it was painted.
const float OWN_LIGHT = 1.15;

vec3 floorOf(int kind, vec2 at) {
  int laid = FLOOR_LAID[kind];
  float two = laid == ${LAID.planks} ? step(0.5, fract(at.x * 6.0)) : laid == ${LAID.tiles} ? mod(floor(at.x * 5.0) + floor(at.y * 5.0), 2.0) : step(0.86, noiseOf(floor(at * 18.0)));
  return mix(FLOOR_ONE[kind], FLOOR_TWO[kind], two);
}

// The room behind a window, found by following the look through the glass.
vec3 roomBehind(vec3 way, vec3 facing, bool shop, int kind, float lit) {
  vec2 t = abs(facing.x) > abs(facing.y) ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
  float wide = shop ? 8.0 : 1.0;
  float deep = shop ? 1.5 : 0.85;
  float high = shop ? SHOP_HIGH : ROOM_HIGH;
  float cell = floor(vRoom.x / wide);
  vec2 from = vec2(vRoom.x - cell * wide, clamp(vRoom.y, 0.01, high - 0.01));
  vec3 ray = vec3(dot(way.xy, t), way.z, max(-dot(way, facing), 0.03));
  if (abs(ray.x) < 1e-4) ray.x = 1e-4;
  if (abs(ray.y) < 1e-4) ray.y = 1e-4;
  vec3 k = vec3((ray.x > 0.0 ? wide - from.x : -from.x) / ray.x, (ray.y > 0.0 ? high - from.y : -from.y) / ray.y, deep / ray.z);
  float s = min(k.x, min(k.y, k.z));
  vec3 p = vec3(from, 0.0) + ray * s;
  float r = noiseOf(vec2(cell, 7.0));
  float r2 = noiseOf(vec2(cell, 19.0));
  // Homes are of several designs, seen either way round where no words on the wall give that away. Shops of a kind each
  // begin at a place of their own along their sheets.
  int design = kind == 0 ? int(r * ${glsl(HOMES)}) : 0;
  float along = kind == 0 && design < ${String(HOMES - 1)} && r2 > 0.5 ? -1.0 : 1.0;
  float shift = shop ? floor(r2 * 8.0) * 0.25 * SHEET_TILES : step(0.5, fract(r2 * 2.0));
  float layer = float(ROOM_LAYER[kind] + design * 2);
  float middle = ROOM_MIDDLE[kind];
  float toMiddle = middle * deep / ray.z;
  vec2 m = from + ray.xy * toMiddle;
  vec4 back = texture(uRooms, vec3((clamp(p.x, INSIDE, wide - INSIDE) * along + shift) / SHEET_TILES, 1.0 - p.y / high, layer));
  vec4 thing = texture(uRooms, vec3((m.x * along + shift) / SHEET_TILES, 1.0 - m.y / high, layer + 1.0));
  // Somebody in the shop or at home, part of the way in.
  float stand = shop ? 0.6 : 0.34;
  float to = stand / ray.z;
  vec2 q = from + ray.xy * to;
  vec4 grads = vec4(dFdx(q), dFdy(q)) / vec4(PERSON, PERSON);
  float seat = shop ? floor(q.x / 1.3) : 0.0;
  float who = noiseOf(vec2(cell + seat, 31.0));
  float spot = shop ? (seat + 0.35 + 0.3 * r2) * 1.3 : 0.28 + 0.44 * r;
  bool here = who > 1.0 - ROOM_PEOPLE[kind];

  vec3 c = kind == 0 ? back.rgb : ROOM_WALLS[kind] * (0.92 + 0.16 * r);
  vec3 own = vec3(0.0);
  float shines = 0.0;
  if (s == k.z) {
    c = back.rgb;
    own = back.rgb;
    shines = back.a;
  } else if (s == k.y && ray.y > 0.0) {
    c = ROOM_CEILING[kind];
    // A round lamp under a home's ceiling.
    if (!shop) {
      float disc = 1.0 - smoothstep(0.075, 0.085, length(p.xz - vec2(0.5, deep * 0.45)));
      c = mix(c, vec3(0.95), disc);
      own = ROOM_LAMP[kind] * 1.2;
      shines = disc * lit;
    }
  } else if (s == k.y) {
    c = floorOf(kind, p.xz);
    // What stands on the floor keeps the light off it.
    c *= 1.0 - 0.4 * smoothstep(0.22, 0.0, abs(p.z - middle * deep)) - 0.35 * smoothstep(0.2, 0.0, deep - p.z);
    if (here) c *= 1.0 - 0.45 * smoothstep(0.24, 0.06, length(vec2(p.x - spot, p.z - stand)));
  }
  c *= mix(1.0, 0.62, p.z / deep) * (0.82 + 0.18 * smoothstep(0.0, 0.1, high - p.y));
  if (toMiddle < s) {
    float there = smoothstep(0.12, 0.42, thing.a);
    c = mix(c, thing.rgb * mix(1.0, 0.62, middle), there);
    own = mix(own, thing.rgb, there);
    shines = mix(shines, smoothstep(0.6, 0.95, thing.a), there);
  }
  if (here && to < s) {
    vec2 at = (q - vec2(spot - 0.5 * PERSON.x, -UNDERFOOT)) / PERSON;
    // They shift their weight a little.
    at.x += sin(uEye.w * 0.6 + who * 40.0) * 0.012 * q.y;
    if (at.x > 0.0 && at.x < 1.0 && at.y < 1.0) {
      int one = int(fract(who * 57.0) * float(PEOPLE_ACROSS * PEOPLE_SHEETS));
      vec2 lie = vec2(1.0 / float(PEOPLE_ACROSS), -1.0);
      vec4 seen = textureGrad(uRooms, vec3((float(one % PEOPLE_ACROSS) + at.x) * lie.x, 1.0 - at.y, float(PEOPLE_LAYER + one / PEOPLE_ACROSS)), grads.xy * lie, grads.zw * lie);
      float there = smoothstep(0.12, 0.42, seen.a);
      c = mix(c, seen.rgb * mix(1.0, 0.62, stand / deep), there);
      own = mix(own, seen.rgb, there);
      shines = mix(shines, smoothstep(0.6, 0.95, seen.a), there);
    }
  }
  // Indoors it is dimmer than the street by day; a lamp warms the rooms that have one on.
  float lamp = exp(-length(p - vec3(shop ? p.x : 0.5, high, deep * 0.5)) * 1.6);
  vec3 light = mix(vec3(0.68, 0.72, 0.78), ROOM_LAMP[kind] * (0.72 + 0.5 * lamp), lit) * (1.0 + 0.3 * lit * uTint.a);
  return mix(c * light, own * OWN_LIGHT, shines);
}
`;
