// How models from Blender are drawn: people in their robes, what they wear, and cars. Each point is told where it is in two
// frames of the model's movement and is blended between them, then follows its bones. Wool, leather, hair, straw, bare
// metal and car paint each take the light their own way, in the same sunlight and shade as the street round them.
import { LOOK_FLOATS, MOST, STUFFS } from './sculpt.js';
import { NOISE } from './wallShader.js';
import { HEAD, LIGHT, VIEW } from './shaders.js';

// Where tools/blender/heads_clay.py puts the middle of a head, and how much of a model's unit a millimetre is there.
const HEAD_AT = [0.012, 0, 1.73] as const;
const HEAD_MM = 0.00145;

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

// How near a place on a head is to another, 1 at it and fading out about as far off as it is wide.
float around(vec3 p, vec3 middle, float wide) {
  vec3 off = (p - middle) / wide;
  return exp(-dot(off, off));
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
    // Skin is mottled a little up close, and redder where the blood runs near it: on the cheeks, the nose and the ears.
    float near = 1.0 - smoothstep(0.0015, 0.006, span);
    paint *= 1.0 + bumps(vRest * 21.0) * 0.11 + (near > 0.0 ? bumps(vRest * 230.0) * 0.08 * near : 0.0);
    vec3 face = (vec3(vRest.x, abs(vRest.y), vRest.z) - vec3(${HEAD_AT.map((v) => v.toFixed(3)).join(', ')})) / ${String(HEAD_MM)};
    float blood = around(face, vec3(68.0, 42.0, -36.0), 24.0) * 0.8 + around(face, vec3(103.0, 0.0, -39.0), 15.0) + around(face, vec3(-8.0, 76.0, -8.0), 24.0) * 0.9;
    paint *= mix(vec3(1.0), vec3(1.03, 0.84, 0.82), min(blood, 1.0) * 0.7);
    // The lids and the hollow beside the nose are a little darker.
    paint *= 1.0 - 0.2 * around(face, vec3(78.0, 25.0, 2.0), 15.0);
    wrap = 0.16;
  } else if (stuff == ${String(STUFFS.steel)}) {
    // Paint on steel by the sea: faded in patches, chipped to primer and rust where it is knocked, and wept down from there.
    float near = 1.0 - smoothstep(0.003, 0.014, span);
    float broad = bumps(vRest * 5.0) + 0.5 * bumps(vRest * 13.0);
    float weeps = bumps(vec3(vRest.xy * 34.0, vRest.z * 3.2)) + 0.6 * bumps(vec3(vRest.xy * 71.0, vRest.z * 5.0));
    float chips = bumps(vRest * 23.0) + 0.55 * bumps(vRest * 57.0) + (near > 0.0 ? 0.35 * bumps(vRest * 150.0) * near : 0.0);
    // The foot of a thing stands in the wet, and where it lies closed in the damp stays.
    float damp = 0.1 * (1.0 - smoothstep(0.0, 0.16, vRest.z)) + 0.12 * (1.0 - open);
    // Rust eats on where it has begun, so it lies in patches with sound paint between them.
    float bare = smoothstep(0.3, 0.42, chips * 0.85 + broad * 0.8 + damp - 0.08);
    float stain = smoothstep(0.08, 0.6, weeps + broad * 0.5 + damp * 1.6) * 0.42;
    vec3 rust = mix(vec3(0.22, 0.1, 0.055), vec3(0.43, 0.2, 0.09), clamp(0.5 + bumps(vRest * 41.0) * 1.6, 0.0, 1.0));
    paint *= 1.0 + broad * 0.16;
    paint = mix(paint, paint * vec3(0.8, 0.62, 0.48), stain);
    paint = mix(paint, rust, bare * 0.85);
    shine *= 1.0 - 0.85 * bare - 0.4 * stain;
    metal *= 1.0 - bare;
  } else if (stuff == ${String(STUFFS.post)} || stuff == ${String(STUFFS.plank)} || stuff == ${String(STUFFS.beam)}) {
    // Timber gone grey in the weather: long grain with splits in it, dark where it stays wet.
    float near = 1.0 - smoothstep(0.002, 0.011, span);
    vec3 lie = stuff == ${String(STUFFS.post)} ? vRest.xyz : stuff == ${String(STUFFS.plank)} ? vRest.yzx : vRest.zxy;
    float grain = bumps(vec3(lie.xy * 62.0, lie.z * 3.4)) + 0.6 * bumps(vec3(lie.xy * 24.0, lie.z * 1.3));
    float fine = near > 0.0 ? bumps(vec3(lie.xy * 190.0, lie.z * 7.0)) * near : 0.0;
    float split = smoothstep(0.24, 0.36, bumps(vec3(lie.xy * 41.0, lie.z * 1.7)) + fine * 0.12) * near;
    float greyed = clamp(0.36 + 0.5 * facing.z + bumps(vRest * 4.0), 0.0, 1.0);
    paint = mix(paint, vec3(dot(paint, vec3(0.3, 0.59, 0.11))) * vec3(1.12, 1.07, 0.98) + 0.03, greyed * 0.45);
    paint *= 1.0 + grain * 0.42 + fine * 0.3;
    paint *= 1.0 - 0.62 * split;
    wrap = 0.08;
  } else if (stuff == ${String(STUFFS.stone)}) {
    // Broken rock: speckled and cracked, with lichen on what lies high and dry, and dark with weed where the tide comes.
    // Its nought is the water.
    float near = 1.0 - smoothstep(0.003, 0.016, span);
    float broad = bumps(vRest * 4.3) + 0.5 * bumps(vRest * 11.0);
    float grit = 0.7 * bumps(vRest * 33.0) + 0.6 * bumps(vRest * 87.0) + (near > 0.0 ? 0.9 * bumps(vRest * 241.0) * near : 0.0);
    float crack = (1.0 - smoothstep(0.0, 0.05, abs(bumps(vRest * vec3(8.0, 8.0, 13.0) + broad * 1.6 + grit * 0.25)))) * smoothstep(-0.02, 0.2, bumps(vRest * 10.0 + 7.0));
    paint *= 1.0 + broad * 0.4 + grit * 0.42 - crack * 0.3;
    float lichen = smoothstep(0.2, 0.36, bumps(vRest * 15.0) + 0.6 * bumps(vRest * 41.0) + 0.16 * facing.z) * smoothstep(0.1, 0.2, vRest.z);
    paint = mix(paint, mix(vec3(0.56, 0.55, 0.42), vec3(0.62, 0.47, 0.2), step(0.12, bumps(vRest * 6.0))), lichen * 0.55);
    float tide = vRest.z + 0.06 * bumps(vRest * 7.0) + 0.03 * bumps(vRest * 23.0);
    float barnacles = smoothstep(0.1, 0.3, bumps(vRest * 63.0) + 0.2) * smoothstep(0.075, 0.095, tide) * (1.0 - smoothstep(0.105, 0.14, tide));
    paint = mix(paint, vec3(0.6, 0.58, 0.53), barnacles * 0.5);
    float wet = 1.0 - smoothstep(0.045, 0.1, tide);
    paint = mix(paint, mix(paint * 0.4, vec3(0.08, 0.105, 0.055), 0.6), wet);
    shine = mix(shine, 0.42, wet);
    if (near > 0.0) {
      // Every grain stands out a little; they lie as the model does, so they are turned with it.
      vec3 p = vRest * 87.0;
      float h = bumps(p);
      vec3 rough = vec3(bumps(p + vec3(0.35, 0.0, 0.0)) - h, bumps(p + vec3(0.0, 0.35, 0.0)) - h, bumps(p + vec3(0.0, 0.0, 0.35)) - h);
      rough = vec3(rough.x * uTurn.x - rough.y * uTurn.y, rough.x * uTurn.y + rough.y * uTurn.x, rough.z);
      bumpy = normalize(facing - (rough - facing * dot(rough, facing)) * 1.1 * near);
    }
    wrap = 0.04;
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
  if (stuff == ${String(STUFFS.skin)}) {
    // Sunlight goes into skin and comes out again beside where it went in, red first: the edge of the shade glows.
    float beyond = clamp((towardSun + 0.42) / 1.42, 0.0, 1.0) - max(towardSun, 0.0);
    c += paint * vec3(0.55, 0.2, 0.12) * uSunlit.rgb * uTint.rgb * max(beyond, 0.0) * seen * mix(0.4, 1.0, open);
  }

  if (shine > 0.0) {
    vec3 back = reflect(way, bumpy);
    float rim = edge * edge;
    float slant = lacquer ? 0.07 + 0.93 * rim * edge * sqrt(edge) : 0.05 + 0.95 * rim * rim * edge;
    float mirror = shine * mix(slant, 1.0, metal) * mix(0.35, 1.0, open);
    vec3 seenIn = lacquer || vFinish.w < 1.0 ? streetIn(back) : mirrored(back);
    // Rough things mirror only the light in general, not what stands round them.
    seenIn = mix(uMid.rgb * uTint.rgb * (0.55 + 0.45 * back.z), seenIn, smoothstep(0.25, 0.8, shine));
    // Gold under a blue sky still looks like gold: bare metal takes on less of the sky's colour.
    seenIn = mix(seenIn, vec3(dot(seenIn, vec3(0.3, 0.55, 0.15))), 0.65 * metal);
    c = mix(c, seenIn * mix(vec3(1.0), paint * 1.25, metal), mirror);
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
