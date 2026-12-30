// The program that draws trees, hedges and flower beds: cards and limbs cut out of the foliage sheet, moved by the wind,
// lit by how much of the sky their place in the plant sees, with the low sun shining through the leaves.
import { HEAD, LIGHT, VIEW } from './shaders.js';

/**
 * Where the wind has carried a piece of greenery: `vec3 leafAt(vec3 at, float sway)`, from its place in the world and
 * the third of its traits. Whatever else draws greenery has to use it too, or the two will not lie on each other. It
 * needs the shared numbers.
 */
export const LEAF_WIND = `
vec3 leafAt(vec3 at, float sway) {
  float t = uEye.w;
  float gust = 0.6 + 0.4 * sin(t * 0.43 - at.x * 0.21 - at.y * 0.13);
  vec2 swing = vec2(sin(t * 1.3 + at.x * 0.9 + at.y * 0.6), sin(t * 1.7 - at.x * 0.5 + at.y * 0.8 + at.z));
  float flutter = sin(t * 5.1 + dot(at, vec3(7.1, 5.3, 9.7)));
  return at + vec3(vec2(0.05, -0.018) * (0.5 + swing.x) + vec2(0.014, 0.022) * swing.y, 0.009 * flutter) * (gust * sway);
}
`;

/**
 * What the foliage sheet shows at a place: `vec4 leafOn(vec2 spot, float layer)`, its own colour and how much of it is
 * there. `spot` is the first two of a vertex's offset and `layer` the whole part of the third.
 */
export const LEAF_COVER = `
uniform sampler2DArray uFoliage;

// Seen large, its edges are drawn in; seen small, it is kept from thinning out.
vec4 leafOn(vec2 spot, float layer) {
  vec4 p = texture(uFoliage, vec3(spot, layer));
  vec2 size = vec2(textureSize(uFoliage, 0).xy);
  vec2 across = dFdx(spot) * size;
  vec2 down = dFdy(spot) * size;
  float dots = sqrt(max(max(dot(across, across), dot(down, down)), 1e-6));
  float a = dots < 1.0 ? (p.a - 0.5) * min(1.0 / dots, 4.0) + 0.5 : p.a * (1.0 + 0.3 * log2(dots));
  return vec4(p.rgb / max(p.a, 1e-3), clamp(a, 0.0, 1.0));
}
`;

/** Greenery, standing in the world or on something that moves. */
export const LEAF_VERTEX = `${HEAD}${VIEW}${LEAF_WIND}
layout(location = 0) in vec3 aAt;
// Its place on the sheet; then its layer, and as the fraction how soon it is left out in the distance.
layout(location = 1) in vec3 aOffset;
// What it does to the sheet's colours, halved, and how much of the open sky reaches it.
layout(location = 2) in vec4 aColor;
// The way it faces, folded into two; how far the wind moves it; how much light it lets through.
layout(location = 3) in vec4 aTraits;
uniform vec4 uPlace;
uniform vec3 uTurn;
out vec3 vAt;
out vec3 vFacing;
out vec2 vSpot;
out vec4 vTint;
out float vThrough;
out float vShow;
flat out float vLayer;

vec3 turned(vec3 v) {
  return vec3(v.x * uTurn.x - v.y * uTurn.y, v.x * uTurn.y + v.y * uTurn.x, v.z);
}

void main() {
  vec3 at = leafAt(turned(aAt * uPlace.w) + uPlace.xyz, aTraits.z);
  vec2 folded = aTraits.xy * 2.0 - 1.0;
  vec3 facing = vec3(folded, 1.0 - abs(folded.x) - abs(folded.y));
  if (facing.z < 0.0) facing.xy = (1.0 - abs(folded.yx)) * vec2(folded.x < 0.0 ? -1.0 : 1.0, folded.y < 0.0 ? -1.0 : 1.0);
  // The smaller it is on the page, the fewer of its cards are drawn; each melts away before it goes.
  float keep = mix(0.4, 1.1, smoothstep(9.0, 46.0, uPage.x / max(length(at - uEye.xyz), 0.1)));
  float rank = fract(aOffset.z);
  vShow = clamp((keep - rank) * 10.0, 0.0, 1.0);
  gl_Position = rank > keep + 0.15 ? vec4(2.0, 2.0, 2.0, 1.0) : project(at, 0.0);
  vAt = at;
  vFacing = turned(facing);
  vSpot = aOffset.xy;
  vTint = vec4(aColor.rgb * 2.0, aColor.a);
  vThrough = aTraits.w;
  vLayer = floor(aOffset.z);
}
`;

/** Leaves, needles, petals and bark. */
export const LEAF_FRAGMENT = `${HEAD}${LIGHT}${LEAF_COVER}
in vec3 vAt;
in vec3 vFacing;
in vec2 vSpot;
in vec4 vTint;
in float vThrough;
in float vShow;
flat in float vLayer;
out vec4 oColor;

// What the inside of a crown leaves of a colour.
const vec3 HOLLOW = vec3(0.32, 0.38, 0.32);

void main() {
  vec3 d = vAt - uEye.xyz;
  float far = length(d);
  vec3 way = d / far;
  vec4 leaf = leafOn(vSpot, vLayer);
  // What brushes the eye melts away, and so does a card seen almost edge on.
  vec3 flatly = cross(dFdx(vAt), dFdy(vAt));
  float edge = vThrough > 0.0 ? smoothstep(0.12, 0.42, abs(dot(flatly, way)) / max(length(flatly), 1e-12)) : 1.0;
  // A few leaves at a time, not all at once.
  float stay = vShow * edge * smoothstep(0.38, 0.8, far);
  float turn = 0.5 + 0.25 * (sin(vSpot.x * 173.0 + vSpot.y * 61.0) + sin(vSpot.y * 151.0 - vSpot.x * 47.0));
  float a = leaf.a * clamp((stay * 1.2 - turn) * 5.0, 0.0, 1.0);
  if (a < 0.08) discard;
  vec3 facing = normalize(vFacing);
  vec3 c = leaf.rgb * vTint.rgb * mix(HOLLOW, vec3(1.0), vTint.a) * (0.92 + 0.1 * facing.z);
  // Leaves have no light painted in. Those on the far side of the crown dim softly, and stray a little from their shadow.
  float toward = max(dot(way, uSunToward.xyz), 0.0);
  float glowing = uSunlit.a * (0.25 + 2.0 * uPage.y) * vThrough * vTint.a * toward * toward * toward;
  float seen = sunOn(vAt + uSunToward.xyz * 0.1, uSunToward.xyz);
  vec3 through = c * vec3(1.15, 1.0, 0.3) * uDisc.rgb * (glowing * seen);
  c = litUnder(c, vAt, facing, facing, 0.0, 1.0, seen * smoothstep(-0.4, 0.5, dot(facing, uSunToward.xyz))) + through;
  c *= 1.0 - 0.12 * uTop.a;
  c = mix(c, hazeToward(way.xy / max(length(way.xy), 1e-4)), hazeOver(far));
  oColor = vec4(c, a);
}
`;
