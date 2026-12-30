// How models from Blender are drawn: people in their robes, what they wear, and cars. Each point is told where it is in two
// frames of the model's movement and is blended between them, then follows its bones. Wool, leather, hair, straw, bare
// metal and car paint each take the light their own way, in the same sunlight and shade as the street round them.
import { LOOK_FLOATS, MOST, STUFFS } from './sculpt.js';
import { NOISE } from './wallShader.js';
import { HEAD, LIGHT, VIEW } from './shaders.js';

// Puts a point of a model in the world, for the page and for the sun's pictures alike.
const STANDS = `
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec2 aFacing;
layout(location = 2) in vec3 aNext;
layout(location = 3) in vec2 aNextFacing;
layout(location = 4) in vec3 aRest;
// The slot, how open it lies, and its two bones; then its share of the second.
layout(location = 5) in vec4 aLook;
layout(location = 6) in float aShare;
// Where it stands and how large it is; the cosine and sine of its heading.
uniform vec4 uPlace;
uniform vec2 uTurn;
// Tiles to a step of a point's place, and how far it is on the way to the next frame.
uniform vec2 uStep;
uniform vec4 uBones[${String(MOST.bones * 3)}];

vec3 unfolded(vec2 f) {
  vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y));
  float under = max(-n.z, 0.0);
  n.xy += vec2(n.x >= 0.0 ? -under : under, n.y >= 0.0 ? -under : under);
  return normalize(n);
}

vec3 onBone(vec4 p, float bone) {
  int i = int(bone + 0.5) * 3;
  return vec3(dot(uBones[i], p), dot(uBones[i + 1], p), dot(uBones[i + 2], p));
}

vec3 onBones(vec4 p) {
  vec3 at = onBone(p, aLook.z);
  return aShare > 0.0 ? mix(at, onBone(p, aLook.w), aShare / 255.0) : at;
}

vec3 turned(vec3 p) {
  return vec3(p.x * uTurn.x - p.y * uTurn.y, p.x * uTurn.y + p.y * uTurn.x, p.z);
}

vec3 stands() {
  return turned(onBones(vec4(mix(aAt, aNext, uStep.y) * uStep.x, 1.0))) * uPlace.w + uPlace.xyz;
}
`;

/** Models in the world. */
export const SCULPT_VERTEX = `${HEAD}${VIEW}${STANDS}
uniform vec4 uLooks[${String((MOST.slots * LOOK_FLOATS) / 4)}];
out vec3 vAt;
out vec3 vFacing;
out vec3 vRest;
out float vOpen;
flat out vec4 vPaint;
flat out vec4 vFinish;

void main() {
  vAt = stands();
  vFacing = turned(onBones(vec4(mix(unfolded(aFacing), unfolded(aNextFacing), uStep.y), 0.0)));
  vRest = aRest * uStep.x;
  vOpen = aLook.y / 255.0;
  int slot = int(aLook.x + 0.5) * 2;
  vPaint = uLooks[slot];
  vFinish = uLooks[slot + 1];
  gl_Position = project(vAt, 0.0);
}
`;

/** Models in their slots' colours, each surface taking the light in its own way. */
export const SCULPT_FRAGMENT = `${HEAD}${LIGHT}${NOISE}
in vec3 vAt;
in vec3 vFacing;
in vec3 vRest;
in float vOpen;
// The colour and what it is made of; then shine, metal, glow, and how solid it is.
flat in vec4 vPaint;
flat in vec4 vFinish;
uniform float uShow;
// As in the vertex shader: the way a model is turned.
uniform vec2 uTurn;
out vec4 oColor;

float bumps(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = p - cell;
  f = f * f * (3.0 - 2.0 * f);
  vec4 low = vec4(noiseOf(cell.xy + cell.z * 17.0), noiseOf(cell.xy + vec2(1, 0) + cell.z * 17.0), noiseOf(cell.xy + vec2(0, 1) + cell.z * 17.0), noiseOf(cell.xy + 1.0 + cell.z * 17.0));
  vec4 high = vec4(noiseOf(cell.xy + cell.z * 17.0 + 17.0), noiseOf(cell.xy + vec2(1, 0) + cell.z * 17.0 + 17.0), noiseOf(cell.xy + vec2(0, 1) + cell.z * 17.0 + 17.0), noiseOf(cell.xy + 1.0 + cell.z * 17.0 + 17.0));
  vec4 q = mix(low, high, f.z);
  return mix(mix(q.x, q.y, f.x), mix(q.z, q.w, f.x), f.y) - 0.5;
}

// What a smooth surface mirrors this way: the sky, and under it the street.
vec3 mirrored(vec3 way) {
  vec3 low = uHaze.rgb * uTint.rgb * mix(0.34, 0.6, smoothstep(-0.5, 0.0, way.z));
  return mix(low, skyToward(vec3(way.xy, max(way.z, 0.02))), smoothstep(-0.02, 0.22, way.z));
}

// What car paint and window glass mirror: the houses along the street stand up against the sky, and slide by as it drives.
vec3 streetIn(vec3 way) {
  vec2 to = way.xy + vAt.xy * 0.14;
  float turn = atan(to.y, to.x) * 3.2;
  float house = floor(turn);
  float along = turn - house;
  float next = smoothstep(0.55, 1.0, along);
  float tall = mix(noiseOf(vec2(house, 5.0)), noiseOf(vec2(house + 1.0, 5.0)), next);
  float tone = mix(noiseOf(vec2(house, 9.0)), noiseOf(vec2(house + 1.0, 9.0)), next);
  float roof = 0.09 + 0.22 * tall;
  vec3 walls = mix(uHaze.rgb, uMid.rgb, 0.4) * uTint.rgb * (0.3 + 0.34 * tone) * mix(0.72, 1.0, smoothstep(-0.02, 0.1, way.z));
  vec3 road = uHaze.rgb * uTint.rgb * mix(0.3, 0.52, smoothstep(-0.6, -0.02, way.z));
  vec3 low = mix(road, walls, smoothstep(-0.05, 0.0, way.z));
  return mix(low, skyToward(vec3(way.xy, max(way.z, 0.02))), smoothstep(roof - 0.05, roof + 0.07, way.z));
}

void main() {
  vec3 d = vAt - uEye.xyz;
  float far = length(d);
  vec3 way = d / far;
  vec3 facing = normalize(vFacing);
  // The inside of a hood or a sleeve is seen from behind.
  if (dot(facing, way) > 0.15) facing = -facing;
  float span = max(length(dFdx(vRest)), length(dFdy(vRest)));
  int stuff = int(vPaint.a + 0.5);
  float shine = vFinish.x;
  float metal = vFinish.y;
  vec3 paint = vPaint.rgb;
  vec3 bumpy = facing;
  float open = vOpen;
  float wrap = 0.0;
  float fuzz = 0.0;

  if (stuff == ${String(STUFFS.cloth)}) {
    // Wool: threads that catch the light one by one up close, and a soft nap that is brightest seen edge on.
    // The threads are as fine as the page can show, down to real ones.
    float near = 1.0 - smoothstep(0.004, 0.013, span);
    float fine = clamp(log2(0.72 / max(span, 0.0001)), 5.0, 8.6);
    float whole = floor(fine);
    vec3 thread = vRest * vec3(1.0, 1.0, 0.55);
    float grain = near > 0.0 ? mix(bumps(thread * exp2(whole)), bumps(thread * exp2(whole + 1.0)), fine - whole) * near : 0.0;
    float blotch = bumps(vRest * 6.0) + 0.3 * bumps(vRest * 19.0);
    paint *= 1.0 + grain * 0.22 + blotch * 0.06;
    wrap = 0.22;
    fuzz = 0.42;
  } else if (stuff == ${String(STUFFS.leather)}) {
    float near = 1.0 - smoothstep(0.003, 0.01, span);
    paint *= 1.0 + bumps(vRest * 24.0) * 0.3 + (near > 0.0 ? bumps(vRest * 120.0) * 0.35 * near : 0.0);
  } else if (stuff == ${String(STUFFS.hair)}) {
    // Strands run from the crown outwards and down; each is a shade of its own, and light lies across them in bands.
    float near = 1.0 - smoothstep(0.003, 0.011, span);
    vec2 off = vRest.xy - vec2(-0.04, -0.01);
    vec2 round = off / max(length(off), 0.01);
    float clump = bumps(vec3(round * 13.0, vRest.z * 5.0));
    float strand = near > 0.0 ? bumps(vec3(round * 58.0, vRest.z * 9.0 + length(off) * 9.0)) * near : 0.0;
    paint *= 1.0 + strand * 0.75 + clump * 0.4;
    vec3 along = normalize(vec3(round.x * uTurn.x - round.y * uTurn.y, round.x * uTurn.y + round.y * uTurn.x, -0.9));
    along = normalize(along - facing * dot(along, facing) + facing * (strand * 0.5 + clump * 0.25));
    float a1 = dot(along, normalize(uSunToward.xyz - way));
    float a2 = dot(along, normalize(vec3(0.0, 0.0, 1.0) - way));
    float bandOfSun = pow(max(1.0 - a1 * a1, 0.0), 26.0);
    float bandOfSky = pow(max(1.0 - a2 * a2, 0.0), 9.0);
    paint += (sqrt(paint) * 0.4 + 0.06) * (bandOfSun * 0.42 * uDisc.rgb + bandOfSky * 0.16 * uMid.rgb) * mix(0.3, 1.0, open);
    wrap = 0.2;
  } else if (stuff == ${String(STUFFS.straw)}) {
    // Plaits sewn round and round from the crown to the rim, each of two rows of straws that lean against each other.
    float near = 1.0 - smoothstep(0.002, 0.007, span);
    float sewn = 1.0 - smoothstep(0.004, 0.014, span);
    float from = length(vRest.xy);
    float course = (from - vRest.z) * 76.0;
    float row = floor(course);
    float across = course - row - 0.5;
    float straws = sin(atan(vRest.y, vRest.x) * 150.0 + abs(across) * 11.0 + row * 2.4) * smoothstep(0.02, 0.07, from);
    paint *= 1.0 + bumps(vRest * 31.0) * 0.2 + (noiseOf(vec2(row, 3.0)) - 0.5) * 0.16 + straws * 0.17 * near - smoothstep(0.3, 0.5, abs(across)) * 0.42 * sewn;
    vec2 out2 = vRest.xy / max(from, 0.001);
    vec3 down = vec3(out2.x * uTurn.x - out2.y * uTurn.y, out2.x * uTurn.y + out2.y * uTurn.x, -1.0);
    bumpy = normalize(facing + (down - facing * dot(down, facing)) * across * 0.5 * sewn);
    wrap = 0.12;
  } else if (stuff == ${String(STUFFS.skin)}) {
    // Skin is darkest looked straight into; its forms show in the sky it takes on where it turns away.
    float turning = 1.0 - max(-dot(facing, way), 0.0);
    float above = smoothstep(-0.5, 0.9, reflect(way, facing).z);
    paint *= 1.0 + bumps(vRest * 26.0) * 0.12;
    paint += mix(uMid.rgb, uWarm.rgb, 0.5) * (0.05 + 0.3 * turning * turning * turning) * above * mix(0.4, 1.0, open);
    wrap = 0.3;
  }

  bool lacquer = stuff == ${String(STUFFS.paint)};
  if (lacquer) {
    // Dust off the road lies on whatever is low down, thickest just over the sills.
    float dust = (1.0 - smoothstep(0.07, 0.24, vRest.z)) * clamp(0.6 + bumps(vRest * vec3(9.0, 9.0, 21.0)) + 0.6 * bumps(vRest * 47.0), 0.0, 1.0);
    paint = mix(paint, vec3(0.47, 0.42, 0.35), dust * 0.26);
    shine *= 1.0 - dust * 0.45;
  }

  float towardSun = dot(bumpy, uSunToward.xyz);
  float turnedTo = clamp((towardSun + wrap) / (1.0 + wrap), 0.0, 1.0);
  float seen = turnedTo > 0.0 ? sunOn(vAt, facing) : 0.0;
  // Full light well before it stands square to the sun, as an eye used to daylight sees it.
  float sun = seen * (1.0 - (1.0 - turnedTo) * (1.0 - turnedTo));
  float sky = 0.68 + 0.32 * facing.z;
  float shaded = mix(sky * mix(0.32, 1.0, open), mix(0.75, 1.0, open), sun);
  float edge = 1.0 - abs(dot(facing, way));
  float glow = vFinish.z;
  vec3 c = litUnder(paint * mix(shaded, 1.0, glow), vAt, facing, bumpy, glow, 1.0, sun);
  c += c * fuzz * edge * edge * edge * mix(0.6, 1.0, open);

  if (shine > 0.0) {
    vec3 back = reflect(way, bumpy);
    float rim = edge * edge;
    float slant = lacquer ? 0.07 + 0.93 * rim * edge * sqrt(edge) : 0.05 + 0.95 * rim * rim * edge;
    float mirror = shine * mix(slant, 1.0, metal) * mix(0.35, 1.0, open);
    vec3 around = lacquer || vFinish.w < 1.0 ? streetIn(back) : mirrored(back);
    // Rough things mirror only the light in general, not what stands round them.
    around = mix(uMid.rgb * uTint.rgb * (0.55 + 0.45 * back.z), around, smoothstep(0.25, 0.8, shine));
    // Gold under a blue sky still looks like gold: bare metal takes on less of the sky's colour.
    around = mix(around, vec3(dot(around, vec3(0.3, 0.55, 0.15))), 0.65 * metal);
    c = mix(c, around * mix(vec3(1.0), paint * 1.25, metal), mirror);
    float spot = max(dot(back, uSunToward.xyz), 0.0);
    float tight = exp2(3.0 + shine * 7.0);
    c += uDisc.rgb * uSunlit.a * seen * shine * (pow(spot, tight) * (0.25 + 0.9 * shine) + pow(spot, tight * 0.12) * 0.08) * mix(vec3(1.0), paint * 1.3, metal);
  }
  c = mix(c, hazeToward(way.xy / max(length(way.xy), 1e-4)), hazeOver(far));
  float a = uShow * mix(vFinish.w, 1.0, vFinish.w < 1.0 ? edge * edge * 0.7 : 0.0);
  oColor = vec4(c * a, a);
}
`;

/** Models as the sun sees them; `uMiddle` and `uSpan` say what its picture takes in along the light's axes. */
export const SCULPT_CAST_VERTEX = `#version 300 es
precision highp float;
precision highp int;
${STANDS}
uniform mat3 uAxes;
uniform vec3 uMiddle;
uniform vec3 uSpan;

void main() {
  vec3 at = stands();
  vec3 q = (vec3(dot(at, uAxes[0]), dot(at, uAxes[1]), dot(at, uAxes[2])) - uMiddle) / uSpan;
  gl_Position = vec4(q.xy * 2.0, clamp(-q.z * 2.0, -1.0, 1.0), 1.0);
}
`;

/** Only how near to the sun they lie is kept. */
export const SCULPT_CAST_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}
`;
