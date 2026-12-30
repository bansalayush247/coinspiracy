// The programs that run on the graphics card. They all start from one block of numbers about the view and the light, so
// that walls, road, sea and sky agree on where the horizon is and which colour the distance fades to.
import { GLIMPSES } from '../game/solid.js';
import { MATERIALS, MATERIAL_STEP } from './mesh.js';
import { STREETS } from './streetShader.js';
import { SUN } from './sunShader.js';
import { SEA_LEVEL } from './types.js';
import { WALLS } from './wallShader.js';
import { WET } from './wetShader.js';

/** The shared numbers, four to a name, in the order they lie in memory. */
export const SCENE_FIELDS = [
  // The eye, and the seconds gone by.
  'uEye',
  // The way ahead over the ground, then the cosine and sine of how far the car leans.
  'uAhead',
  // How far a tangent of 1 reaches across and up, how far the horizon lies over the middle, and the nearest depth.
  'uLens',
  // What the daylight leaves of every colour, and how far the lamps are lit.
  'uTint',
  // The colour of the distance, and how much of a tile's worth of haze there is.
  'uHaze',
  // Its colour toward the evening sun, and how strongly that shows.
  'uWarm',
  // The sky halfway up, and how overcast it is.
  'uMid',
  // The sky overhead, and how wet the ground is.
  'uTop',
  // The way to the sun or the moon, and how much it glitters on the water.
  'uSun',
  // The colour of the sun or the moon, and its radius in radians.
  'uDisc',
  // Clouds where they are lit, and how solid they are.
  'uPuff',
  // Clouds in their own shadow, and how many stars are out.
  'uShade',
  // The middle between the headlamps, and the way they point.
  'uLamp',
  // The colour of the light they throw, and how strong it is.
  'uBeam',
  // The size of the map, and one over the size of the sea's sheet of colours.
  'uMap',
  // Pixels to a tangent of 1, and how strongly a low sun lights the walls that face it.
  'uPage',
  // The light's axes across and up the pictures of its shadows, and toward the sun; first how much of the shadows shows.
  'uSunAcross',
  'uSunRise',
  'uSunToward',
  // The middle of the picture round the eye, and of the whole city's, along those axes.
  'uSunNearby',
  'uSunWhole',
  // What the sun makes of a colour, and how strongly it brings out grain.
  'uSunlit',
  // What is left of a colour in the shade, and how much darker it is where little sky is seen.
  'uSunless',
] as const;

/** One of the shared numbers' names. */
export type SceneField = (typeof SCENE_FIELDS)[number];

/** The name of the block they are in. */
export const SCENE_BLOCK = 'Scene';

/** The texture units every program reads its pictures from. */
export const UNITS = { uPicture: 0, uKinds: 2, uSea: 3, uShore: 4, uSwell: 5, uClouds: 6, uRooms: 7, uSurface: 8, uFoliage: 9, uSunMap: 10, uHeights: 11 } as const;

// Coats of paint lie on each other in tiny pushes that add up to no more than this; anything pushed further means it in tiles.
const LAYERS_DEEP = 0.1;
const SHARE_PER_TILE = 1 / 12;
/** How far the ground and the sea are pushed back, so that whatever lies on them wins. */
export const SINK = { ground: -0.004, sea: -0.012 } as const;

const float = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

/** How every program starts, with the shared numbers. */
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
layout(std140) uniform ${SCENE_BLOCK} {
${SCENE_FIELDS.map((name) => `  vec4 ${name};`).join('\n')}
};
const float SEA_LEVEL = ${float(SEA_LEVEL)};
vec2 rightOf(vec2 way) { return vec2(-way.y, way.x); }
`;

/** For vertex programs: from a place in the world to one on the page. */
export const VIEW = `
// Puts something that lies this way from the eye on the page.
vec4 onPage(vec3 d) {
  float ahead = dot(d.xy, uAhead.xy);
  float right = dot(d.xy, rightOf(uAhead.xy));
  vec2 v = vec2(right * uAhead.z + d.z * uAhead.w, d.z * uAhead.z - right * uAhead.w);
  return vec4(v.x * uLens.x, v.y * uLens.y + ahead * uLens.z, ahead, ahead);
}

// A small push is a share of the distance, so flat layers keep their order all over a wall however long its pieces are.
vec4 project(vec3 at, float toward) {
  vec3 d = at - uEye.xyz;
  vec4 p = onPage(d);
  float layers = clamp(toward, -${float(LAYERS_DEEP)}, ${float(LAYERS_DEEP)});
  float tiles = toward - layers;
  float share = layers * ${float(SHARE_PER_TILE)} + tiles / max(length(d) - tiles, 0.3);
  p.z = p.w - 2.0 * uLens.w * (1.0 + share);
  return p;
}
`;

/** For fragment programs: the light of the hour, the haze and the sky. */
export const LIGHT = `
const vec2 SUNWARD = vec2(-0.939, 0.343);

// The colour low over the horizon, before the sun's own glow.
vec3 lowToward(vec2 way) {
  float near = max(dot(way, SUNWARD), 0.0);
  return mix(uHaze.rgb, uWarm.rgb, near * near * near * uWarm.a);
}

// How far it is round to the sun or the moon: 0 at its middle, 2 on the other side of the sky.
float offSun(vec3 way) {
  float off = length(cross(way, uSun.xyz));
  return dot(way, uSun.xyz) < 0.0 ? 2.0 - off : off;
}

// Its glow is laid over the sky, not added to it, which would turn blue to cyan.
vec3 glowOver(vec3 c, float off) {
  return mix(c, mix(uDisc.rgb, vec3(1.0), 0.35), (1.0 - uMid.a) * (exp(-off * 11.0) * 0.62 + exp(-off * 3.0) * 0.2));
}

// The colour everything fades to this way over the ground, which is also the sky's at the horizon.
vec3 hazeToward(vec2 way) {
  return glowOver(lowToward(way), offSun(vec3(way, 0.0)));
}

float hazeOver(float far) {
  float k = far * uHaze.a;
  return 1.0 - exp(-k * sqrt(k));
}

vec3 skyToward(vec3 way) {
  float up = max(way.z, 0.0);
  vec3 c = mix(lowToward(way.xy / max(length(way.xy), 1e-4)), uMid.rgb, smoothstep(0.0, 0.2, up));
  return glowOver(mix(c, uTop.rgb, smoothstep(0.1, 0.62, up)), offSun(way));
}

${SUN}
// What the light of the hour, the headlamps and its own lamp leave of a colour on a surface that faces this way; its
// grain and joints face \`bumpy\`. \`sunny\` is how much it is turned to the sun, whose light is not in its own colour then,
// and \`seen\` how much of the sun it sees.
vec3 litUnder(vec3 color, vec3 at, vec3 facing, vec3 bumpy, float glow, float sunny, float seen) {
  float sun = sunny * seen;
  vec3 light = uTint.rgb * mix(mix(vec3(1.0), uSunless.rgb, 0.25), mix(uSunless.rgb, uSunlit.rgb, seen), sunny);
  light *= 1.0 + uSunlit.a * sun * dot(bumpy - facing, uSunToward.xyz);
  light *= 1.0 - closedIn(at, facing) * (1.0 - 0.6 * sun);
  light += uDisc.rgb * uPage.y * sun * max(dot(bumpy, uSun.xyz), 0.0);
  if (uBeam.a > 0.0) {
    vec2 d = at.xy - uLamp.xy;
    float ahead = dot(d, uLamp.zw);
    float spread = max(ahead, 0.0) + 0.45;
    vec2 off = (dot(d, rightOf(uLamp.zw)) + vec2(-0.28, 0.28)) / (spread * 0.3);
    vec2 pair = exp(-off * off);
    float rise = (at.z - 0.24) / spread;
    float beam = (pair.x + pair.y) * (1.0 - smoothstep(0.02, 0.3, rise)) * smoothstep(0.0, 1.2, ahead) / (1.0 + ahead * ahead * 0.03);
    // It only ever brings back the colours of the day, so nothing pale burns out.
    light = mix(light, max(light, uBeam.rgb), 1.0 - exp(-beam * uBeam.a));
  }
  return color * mix(light, vec3(1.08), glow * uTint.a);
}

// How much something that faces this way is turned to the sun.
float turnedToSun(vec3 facing) {
  return smoothstep(0.0, 0.2, dot(facing, uSunToward.xyz));
}

// The sun on something painted without any light or shade of its own, which is \`sunny\` whichever way it faces.
float sunFrom(vec3 at, vec3 facing) {
  float turned = turnedToSun(facing);
  return turned > 0.0 ? turned * sunOn(at, facing) : 0.0;
}

vec3 litBy(vec3 color, vec3 at, vec3 facing, vec3 bumpy, float glow) {
  float sunny = turnedToSun(facing);
  return litUnder(color, at, facing, bumpy, glow, sunny, sunny > 0.0 ? sunOn(at, facing) : 0.0);
}

// The way the surface drawn here faces, toward the viewer.
vec3 facingAt(vec3 at, vec3 way) {
  vec3 n = cross(dFdx(at), dFdy(at));
  return n * -sign(dot(n, way)) / max(length(n), 1e-12);
}

// Breaks up the bands a slow change of colour would show.
vec3 dithered(vec3 c) {
  return c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;

/** Shapes: the city, cars, people, ships, and the ground. */
export const SHAPE_VERTEX = `${HEAD}${VIEW}
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aOffset;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aTraits;
// Where it stands and how large it is; the cosine and sine of its heading; how far it is pushed back.
uniform vec4 uPlace;
uniform vec3 uTurn;
// How a flat figure is held: how its picture is turned and stretched, and how far it is moved across and up.
uniform vec4 uPose;
uniform vec2 uShift;
out vec3 vAt;
out vec4 vColor;
out vec4 vTraits;
out vec2 vRoom;

void main() {
  vec3 at = aAt * uPlace.w;
  at = vec3(at.x * uTurn.x - at.y * uTurn.y, at.x * uTurn.y + at.y * uTurn.x, at.z) + uPlace.xyz;
  // Walls made of something keep their place in the room behind them, and glass which room it is, in place of offset and sway.
  bool made = aTraits.y > 0.01 && aTraits.y < 0.95;
  float wind = sin(uEye.w * 1.7 + at.x * 0.8 + at.y * 0.5) * 0.65 + sin(uEye.w * 3.3 + at.x * 0.4 - at.y * 0.9) * 0.35;
  at.xy += (made ? 0.0 : aTraits.z) * wind * vec2(0.03, 0.012);
  vec2 way = at.xy - uEye.xy;
  way /= max(length(way), 1e-4);
  // Flat figures say that they are, since the way they face is only ever toward the eye.
  vRoom = made ? aOffset.xy : vec2(0.0, aOffset.xy == vec2(0.0) ? 0.0 : 1.0);
  if (!made) {
    // Figures grow from their feet; the shadow under them lies a little higher and stays where it is.
    vec2 held = mat2(uPose.xy, uPose.zw) * aOffset.xy + (aAt == vec3(0.0) ? uShift : vec2(0.0));
    at.xy += rightOf(way) * held.x * uPlace.w;
    at.z += held.y * uPlace.w;
  }
  gl_Position = project(at, aOffset.z + uTurn.z);
  vAt = at;
  vColor = aColor;
  vTraits = aTraits;
}
`;

/** Shapes in their own baked colours, with the walls' materials drawn in up close. */
export const SHAPE_FRAGMENT = `${HEAD}${LIGHT}
in vec3 vAt;
in vec4 vColor;
in vec4 vTraits;
in vec2 vRoom;
uniform sampler2DArray uRooms;
${WALLS}
// As in the vertex shader: where it stands and how it is turned.
uniform vec4 uPlace;
uniform vec3 uTurn;
// How solid the whole thing is, and how far off its small details have melted away (0 for shapes that never do).
uniform vec2 uShow;
out vec4 oColor;

void main() {
  vec3 d = vAt - uEye.xyz;
  float far = length(d);
  vec3 way = d / far;
  vec3 facing = facingAt(vAt, way);
  float upright = 1.0 - abs(facing.z);
  int made = vTraits.y > 0.95 ? 0 : int(vTraits.y * ${float(255 / MATERIAL_STEP)} + 0.5);
  vec3 paint = vColor.rgb;
  float glow = vTraits.x;
  if (made >= ${MATERIALS.room}) {
    if (glow > 0.4 && glow < 0.6) glow = step(0.6, noiseOf(vec2(floor(vRoom.x), 53.0)));
    int kind = clamp(int(vTraits.z * 255.0 + 0.5), 0, ${GLIMPSES.length - 1});
    paint = roomBehind(way, facing, made == ${MATERIALS.shop}, kind, glow);
  }
  vec3 bumpy = facing;
  // Bare paint only shows its grain on what never moves: people and cars have a finish of their own.
  if (made < ${MATERIALS.room} && (made > 0 || uPlace == vec4(0.0, 0.0, 0.0, 1.0))) {
    mat2 turned = mat2(uTurn.xy, -uTurn.y, uTurn.x);
    gAt = vec3((vAt.xy - uPlace.xy) * turned, vAt.z - uPlace.z);
    float shiny = made > 0 ? 0.0 : vTraits.w;
    paint = mix(madeOf(made, vTraits.z, paint, vec3(facing.xy * turned, facing.z), vRoom, bumpy), paint, shiny);
    bumpy = mix(vec3(turned * bumpy.xy, bumpy.z), facing, shiny);
  }
  // A wall is a little darker where it meets the ground.
  vec3 c = paint * (1.0 - 0.15 * upright * exp(-max(vAt.z, 0.0) * 2.6));
  bool figure = made == 0 && vRoom.y > 0.5;
  float sunny = figure ? 1.0 : turnedToSun(facing);
  float seen = sunny <= 0.0 ? 0.0 : figure ? sunOn(vAt + vec3(uSunToward.xy * 0.35, 0.0), uSunToward.xyz) : sunOn(vAt, facing);
  // Rooms get no more of the sun than any other shade.
  c = litUnder(c, vAt, facing, bumpy, glow, made >= ${MATERIALS.room} ? 0.0 : sunny, seen);
  if (vTraits.w > 0.0) {
    vec3 back = reflect(way, bumpy);
    float graze = 1.0 - abs(dot(way, facing));
    c = mix(c, skyToward(vec3(back.xy, abs(back.z))), vTraits.w * (0.1 + 0.6 * graze * graze * graze));
    c += uDisc.rgb * vTraits.w * uSunlit.a * sunny * seen * pow(max(dot(back, uSunToward.xyz), 0.0), 260.0);
  }
  float haze = hazeOver(far);
  float halo = made > 0 ? 0.0 : vTraits.y;
  c = mix(c, hazeToward(way.xy / max(length(way.xy), 1e-4)), haze * (1.0 - halo)) * (1.0 - haze * halo);
  if (uShow.y > 0.0) {
    oColor = vec4(c, 1.0 - smoothstep(uShow.y * 0.7, uShow.y, far));
    return;
  }
  float a = vColor.a * gCover * uShow.x * mix(1.0, uTint.a, halo);
  oColor = vec4(c * a, a * (1.0 - halo));
}
`;

/** The ground: the painted plan laid over it, with real slabs, asphalt, boards and turf, and rain added up close. */
export const GROUND_FRAGMENT = `${HEAD}${LIGHT}
in vec3 vAt;
in vec4 vColor;
in vec4 vTraits;
in vec2 vRoom;
uniform sampler2D uPicture;
uniform sampler2D uKinds;
uniform sampler2D uSwell;
// The patch's north-west corner and one over its size; which opacities this pass draws, from and up to.
uniform vec3 uPatch;
uniform vec2 uKeep;
out vec4 oColor;

${STREETS}${WET}
// The painted plan; where it is seen larger than it was painted, its edges are drawn in to keep them crisp.
vec4 planAt(vec2 spot) {
  vec2 size = vec2(textureSize(uPicture, 0));
  vec2 along = dFdx(spot);
  vec2 down = dFdy(spot);
  vec2 dots = max(abs(along), abs(down)) * size;
  float sharpen = mix(2.2, 1.0, smoothstep(0.25, 0.8, max(dots.x, dots.y)));
  vec2 p = spot * size - 0.5;
  vec2 cell = floor(p);
  vec2 f = clamp((p - cell - 0.5) * sharpen + 0.5, 0.0, 1.0);
  return textureGrad(uPicture, (cell + f + 0.5) / size, along, down);
}

void main() {
  vec3 d = vAt - uEye.xyz;
  float far = length(d);
  vec3 way = d / far;
  vec3 facing = facingAt(vAt, way);
  float level = smoothstep(0.5, 0.85, abs(facing.z));
  vec4 plan = planAt((vAt.xy - uPatch.xy) * uPatch.z);
  float a = mix(1.0, plan.a, vColor.a);
  vec3 c = vColor.rgb * mix(vec3(1.0), plan.rgb / max(plan.a, 1e-3), vColor.a);
  vec3 bumpy = facing;
  gAt = vAt;
  vec2 water = vec2(0.0);
  if (level > 0.0) {
    c = mix(c, groundOf(kindAt(vAt.xy), c, facing, bumpy, water), level);
    bumpy = normalize(mix(facing, bumpy, level));
  } else c = madeOf(int(vTraits.y * ${float(255 / MATERIAL_STEP)} + 0.5), vTraits.z, c, facing, vRoom, bumpy);
  if (a < uKeep.x || a >= uKeep.y) discard;
  water *= level;
  c = litBy(c * soaked(water), vAt, facing, bumpy, vTraits.x);
  c = wetted(c, vAt, way, far, bumpy, water);
  c = mix(c, hazeToward(way.xy / max(length(way.xy), 1e-4)), hazeOver(far));
  oColor = vec4(c * a, a);
}
`;

/** The sea, an endless sheet around the eye. */
export const SEA_VERTEX = `${HEAD}${VIEW}
layout(location = 0) in vec2 aAt;
out vec2 vOff;

void main() {
  vOff = aAt;
  gl_Position = project(vec3(uEye.xy + aAt, SEA_LEVEL), ${float(SINK.sea)});
}
`;

/** Moving swell in the sea's own painted colours, with the sky on it, glints, and foam along the shore. */
export const SEA_FRAGMENT = `${HEAD}${LIGHT}
in vec2 vOff;
uniform sampler2D uSea;
uniform sampler2D uShore;
uniform sampler2D uSwell;
out vec4 oColor;

// The painted colours, one per tile, rounded off so that no tile shows.
vec3 seaAt(vec2 at) {
  vec2 p = at + 0.5;
  vec2 cell = floor(p);
  vec2 f = p - cell;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 low = w0 + w1;
  vec2 a = (cell - 0.5 + w1 / low) * uMap.zw;
  vec2 b = (cell + 1.5 + w3 / (1.0 - low)) * uMap.zw;
  vec3 top = mix(texture(uSea, b).rgb, texture(uSea, vec2(a.x, b.y)).rgb, low.x);
  vec3 foot = mix(texture(uSea, vec2(b.x, a.y)).rgb, texture(uSea, a).rgb, low.x);
  return mix(top, foot, low.y);
}

void main() {
  vec2 at = uEye.xy + vOff;
  vec3 d = vec3(vOff, SEA_LEVEL - uEye.z);
  float far = length(d);
  vec3 way = d / far;
  float t = uEye.w;
  vec4 big = texture(uSwell, at * 0.12 + t * vec2(0.013, 0.006));
  vec4 small = texture(uSwell, mat2(0.8, 0.6, -0.6, 0.8) * at * 0.33 + t * vec2(-0.021, 0.017));
  vec2 slope = (big.xy - 0.5) + (small.xy - 0.5) * 0.75;
  float rise = (big.z - 0.5) * 0.6 + (small.z - 0.5) * 0.4;
  vec2 shore = texture(uShore, at / uMap.xy).rg;
  vec3 n = normalize(vec3(-slope * 1.1, 1.0));

  vec3 c = seaAt(at) * (1.0 + rise * 0.34 + dot(slope, SUNWARD) * 0.22);
  // Short light strokes along the crests, as the city's own sea has them.
  float stroke = smoothstep(0.17, 0.2, rise) * (1.0 - smoothstep(0.215, 0.26, rise)) * smoothstep(0.5, 0.62, texture(uSwell, at * 0.27).a);
  c = mix(c, vec3(0.86, 0.96, 0.99), stroke * 0.34 * (1.0 - smoothstep(5.0, 26.0, far)));

  vec2 map = clamp(at, vec2(0.0), uMap.xy) - at;
  float off = shore.r * 3.0 + length(map);
  float lap = off + (small.z - 0.5) * 0.14 + sin(t * 0.9 + at.x * 1.3 + at.y * 1.7) * 0.035;
  float foam = (1.0 - smoothstep(0.1, 0.2, lap)) * 0.6;
  // Off a sandy shore, long low rollers come in and break.
  float roll = fract(off * 0.75 + t * 0.11 + (big.z - 0.5) * 0.35);
  foam += shore.g * smoothstep(0.8, 0.93, roll) * (1.0 - smoothstep(0.94, 1.0, roll)) * (1.0 - smoothstep(0.4, 2.2, off)) * 0.75;
  foam *= smoothstep(0.25, 0.55, small.a + 0.16);
  c = mix(c, vec3(0.95, 0.99, 1.0), clamp(foam, 0.0, 0.85));
  c = litUnder(c, vec3(at, SEA_LEVEL), vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, 1.0), 0.0, 0.0, 0.0);

  vec3 back = reflect(way, n);
  back.z = abs(back.z);
  float graze = 1.0 - max(dot(-way, n), 0.0);
  c = mix(c, skyToward(back), 0.04 + 0.5 * graze * graze * graze * graze);
  c += uDisc.rgb * uSun.a * pow(max(dot(back, uSun.xyz), 0.0), 220.0);
  c = mix(c, hazeToward(way.xy / max(length(way.xy), 1e-4)), hazeOver(far));
  oColor = vec4(dithered(c), 1.0);
}
`;

/** The whole page, as far off as anything can be. */
export const SKY_VERTEX = `${HEAD}
out vec2 vPage;

void main() {
  vPage = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(vPage, 1.0, 1.0);
}
`;

/** The sky by the hour, with the sun or the moon, high veils of cloud, stars, and hills across the water. */
export const SKY_FRAGMENT = `${HEAD}${LIGHT}
in vec2 vPage;
uniform sampler2D uSwell;
out vec4 oColor;

void main() {
  vec2 v = vec2(vPage.x / uLens.x, (vPage.y - uLens.z) / uLens.y);
  float right = v.x * uAhead.z - v.y * uAhead.w;
  float rise = v.x * uAhead.w + v.y * uAhead.z;
  vec3 way = normalize(vec3(uAhead.xy + rightOf(uAhead.xy) * right, rise));
  vec2 over = way.xy / max(length(way.xy), 1e-4);
  float t = uEye.w;
  vec3 c = skyToward(way);
  float clear = 1.0 - uMid.a;
  if (uShade.a > 0.0) {
    vec2 grid = vec2(atan(way.y, way.x) * 46.0, way.z * 60.0);
    vec2 cell = floor(grid);
    vec2 r = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
    float star = (1.0 - smoothstep(0.02, 0.06, length(fract(grid) - 0.2 - r * 0.6))) * step(0.72, fract(r.x * 7.3 + r.y * 3.1));
    c += star * uShade.a * clear * smoothstep(0.06, 0.3, way.z) * (0.7 + 0.3 * sin(t * 2.0 + r.x * 40.0));
  }
  float rim = 1.5 / uPage.x;
  c = mix(c, mix(uDisc.rgb, vec3(1.0), 0.6), (1.0 - smoothstep(uDisc.a - rim, uDisc.a + rim, offSun(way))) * clear);

  // Veils lie flat overhead, so they draw together toward the horizon.
  vec2 high = way.xy / (way.z + 0.16);
  float veil = texture(uSwell, high * vec2(0.05, 0.085) + t * vec2(0.0011, 0.0004)).a * 0.62 + texture(uSwell, high * vec2(0.16, 0.23) + t * vec2(0.0023, 0.0006)).a * 0.38;
  float cover = smoothstep(0.52 - uMid.a * 0.3, 0.86 - uMid.a * 0.2, veil) * smoothstep(0.01, 0.16, way.z);
  c = mix(c, mix(uPuff.rgb, uShade.rgb, uMid.a * (0.35 + 0.65 * veil)), cover * mix(0.42, 0.85, uMid.a));

  // Hills lie inland, north and east; the sun sets over open sea.
  float round = atan(over.y, over.x) / 6.2831853;
  float inland = smoothstep(-0.25, 0.65, dot(over, vec2(0.64, -0.77)));
  float slant = rise / length(vec2(1.0, right));
  float soft = 1.2 / uPage.x;
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    float ridge = (textureLod(uSwell, vec2(round * (4.0 + 3.0 * k), 0.17 + 0.4 * k), 0.0).a * 0.075 - 0.008 - 0.014 * k) * inland;
    c = mix(c, mix(hazeToward(over), uMid.rgb * vec3(0.62, 0.72, 0.8), 0.2 + 0.16 * k), (1.0 - smoothstep(ridge - soft, ridge + soft, slant)) * step(0.001, ridge));
  }
  oColor = vec4(dithered(c), 1.0);
}
`;

/** Heaps of cloud, standing upright at the edge of the sky. */
export const CLOUD_VERTEX = `${HEAD}${VIEW}
// The way round to its middle, how high its middle stands, how fast it drifts and how deep in the haze it is.
layout(location = 0) in vec4 aCloud;
// This corner from the middle, and where it is on the sheet.
layout(location = 1) in vec4 aCorner;
out vec2 vSheet;
out vec3 vWay;
out float vDeep;

void main() {
  float round = aCloud.x + uEye.w * aCloud.z;
  vec2 way = vec2(cos(round), sin(round));
  vWay = vec3(way + rightOf(way) * aCorner.x, aCloud.y + aCorner.y);
  gl_Position = onPage(vWay);
  vSheet = aCorner.zw;
  vDeep = aCloud.w;
}
`;

/** The clouds, lit from wherever the sun is: from either side in front of them, or through their thin parts from behind. */
export const CLOUD_FRAGMENT = `${HEAD}${LIGHT}
in vec2 vSheet;
in vec3 vWay;
in float vDeep;
uniform sampler2DArray uClouds;
out vec4 oColor;

void main() {
  vec4 p = texture(uClouds, vec3(vSheet, 0.0));
  vec2 over = normalize(vWay.xy);
  float side = clamp(dot(rightOf(over), uSun.xy) * 1.4, -1.0, 1.0);
  float behind = max(dot(over, uSun.xy), 0.0);
  float light = mix(mix(p.x, p.y, 0.5 + 0.5 * side), p.z, 0.45 * behind * behind);
  vec3 c = mix(uShade.rgb, uPuff.rgb, smoothstep(0.32, 0.9, light));
  c += uDisc.rgb * p.z * 0.55 * exp(-length(normalize(vWay) - uSun.xyz) * 4.0) * (1.0 - uMid.a);
  c = mix(c, hazeToward(over), vDeep);
  // In the rain they are lost in the grey behind them.
  float a = p.a * uPuff.a * (1.0 - 0.35 * uMid.a);
  oColor = vec4(c * a, a);
}
`;

/** Painted boards. */
export const BOARD_VERTEX = `${HEAD}${VIEW}
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec2 aSpot;
out vec3 vAt;
out vec2 vSpot;

void main() {
  vAt = aAt;
  vSpot = aSpot;
  gl_Position = project(aAt, 0.05);
}
`;

/** Closes off part of the page: whatever it covers is nearer than anything drawn after it. */
export const MASK_VERTEX = `#version 300 es
layout(location = 0) in vec2 aAt;

void main() {
  gl_Position = vec4(aAt, -1.0, 1.0);
}
`;

/** Closing off leaves the colours alone. */
export const MASK_FRAGMENT = `#version 300 es
precision lowp float;
out vec4 oColor;

void main() {
  oColor = vec4(0.0);
}
`;

/** A board's picture, half lit by its own lamp after dark. */
export const BOARD_FRAGMENT = `${HEAD}${LIGHT}
in vec3 vAt;
in vec2 vSpot;
uniform sampler2D uPicture;
out vec4 oColor;

void main() {
  vec4 p = texture(uPicture, vSpot);
  vec3 d = vAt - uEye.xyz;
  float far = length(d);
  vec3 facing = facingAt(vAt, d / far);
  // Bright paint and tubes of light never go as dull in the shade as a wall does.
  vec3 c = litUnder(p.rgb, vAt, facing, facing, 0.55, 1.0, max(sunFrom(vAt, facing), 0.45));
  oColor = vec4(mix(c, hazeToward(d.xy / max(length(d.xy), 1e-4)) * p.a, hazeOver(far)), p.a);
}
`;
