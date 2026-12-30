// How the sun's light falls on a spot, for every shader that lights one: whether something stands between it and the sun,
// and how much of the sky it sees. `sunShadow.ts` draws the pictures both are read from.

/** Pixels a side of each of the pictures shadows are read from. */
export const SUN_MAP = 2048;

/** The layers they lie in: what stands round the eye, the whole city, and the first again with whatever moves there. */
export const SUN_LAYERS = { nearby: 0, whole: 1, live: 2 } as const;

/** How much of the world a picture takes in, in tiles across, up the picture, and along the light. */
export const SUN_SPANS = { nearby: [38, 30, 96], whole: [184, 124, 260] } as const;

/** The plan of how high everything stands: pixels a tile, and the height its brightest stands for. */
export const HEIGHT_PLAN = { px: 4, high: 16 } as const;

const float = (n: number): string => (Number.isInteger(n) ? `${String(n)}.0` : String(n));
const vec3 = (v: readonly number[]): string => `vec3(${v.map(float).join(', ')})`;

/**
 * Functions a fragment shader lights a spot with: `sunOn` is how much of the sun reaches it, from 0 to 1, and `closedIn`
 * how much of the sky is hidden from it. They need the shared numbers.
 */
export const SUN = `
uniform highp sampler2DArrayShadow uSunMap;
uniform sampler2D uHeights;
const vec3 NEARBY = ${vec3(SUN_SPANS.nearby)};
const vec3 WHOLE = ${vec3(SUN_SPANS.whole)};
const float SUN_DOT = ${float(1 / SUN_MAP)};
// How far off a surface its light is looked up, in tiles, so that it never lies in its own shadow; more from the coarse picture.
const float CLEAR_OF = 0.04;
const float CLEAR_OF_COARSE = 0.11;
const float CLOSER = 0.012;

float sunAt(vec2 spot, float layer, float depth) {
  return texture(uSunMap, vec4(spot, layer, depth));
}

// A soft edge five dots wide without steps, from nine looks that are each blended between four dots and weighted by where
// between them the spot lies (Castano, "Shadow Mapping Summary", 2013).
float softly(vec2 spot, float depth) {
  vec2 dots = spot * ${float(SUN_MAP)};
  vec2 base = floor(dots + 0.5);
  vec2 k = dots + 0.5 - base;
  vec2 from = (base - 0.5) * SUN_DOT;
  vec2 w0 = 4.0 - 3.0 * k;
  vec2 w2 = 1.0 + 3.0 * k;
  vec2 a = from + ((3.0 - 2.0 * k) / w0 - 2.0) * SUN_DOT;
  vec2 b = from + ((3.0 + k) / 7.0) * SUN_DOT;
  vec2 c = from + (k / w2 + 2.0) * SUN_DOT;
  const float LIVE = ${float(SUN_LAYERS.live)};
  float sum = w0.y * (w0.x * sunAt(a, LIVE, depth) + 7.0 * sunAt(vec2(b.x, a.y), LIVE, depth) + w2.x * sunAt(vec2(c.x, a.y), LIVE, depth));
  sum += 7.0 * (w0.x * sunAt(vec2(a.x, b.y), LIVE, depth) + 7.0 * sunAt(b, LIVE, depth) + w2.x * sunAt(vec2(c.x, b.y), LIVE, depth));
  sum += w2.y * (w0.x * sunAt(vec2(a.x, c.y), LIVE, depth) + 7.0 * sunAt(vec2(b.x, c.y), LIVE, depth) + w2.x * sunAt(c, LIVE, depth));
  return sum / 144.0;
}

vec3 sunward(vec3 p) {
  return vec3(dot(p, uSunAcross.xyz), dot(p, uSunRise.xyz), dot(p, uSunToward.xyz));
}

float sunFar(vec3 at, vec3 facing) {
  vec3 q = (sunward(at + facing * CLEAR_OF_COARSE) - uSunWhole.xyz) / WHOLE;
  float depth = 0.5 - q.z - CLOSER * 4.0 / WHOLE.z;
  vec2 spot = q.xy + 0.5;
  return (sunAt(spot + vec2(-0.5, -0.4) * SUN_DOT, ${float(SUN_LAYERS.whole)}, depth) + sunAt(spot + vec2(0.5, 0.4) * SUN_DOT, ${float(SUN_LAYERS.whole)}, depth)) * 0.5;
}

float sunOn(vec3 at, vec3 facing) {
  if (uSunAcross.w <= 0.0) return 1.0;
  vec3 q = (sunward(at + facing * CLEAR_OF) - uSunNearby.xyz) / NEARBY;
  float edge = max(abs(q.x), abs(q.y));
  float coarse = smoothstep(0.42, 0.48, edge);
  float lit = coarse > 0.0 ? sunFar(at, facing) : 1.0;
  if (coarse < 1.0) {
    vec2 spot = q.xy + 0.5;
    float depth = 0.5 - q.z - CLOSER / NEARBY.z;
    lit = mix(softly(spot, depth), lit, coarse);
  }
  return mix(1.0, lit, uSunAcross.w);
}

// What stands round a spot hides the sky from it: looked up close by for corners and eaves, and further off for streets.
float closedIn(vec3 at, vec3 facing) {
  if (uSunless.a <= 0.0) return 0.0;
  vec2 beside = at.xy + facing.xy * 0.3;
  vec2 across = at.xy + facing.xy * 1.1;
  float close = textureLod(uHeights, beside / uMap.xy, 1.0).r * ${float(HEIGHT_PLAN.high)} - at.z;
  float wide = textureLod(uHeights, across / uMap.xy, 3.4).r * ${float(HEIGHT_PLAN.high)} - at.z;
  float hidden = clamp(close / 1.1, 0.0, 1.0) * 0.5 + clamp(wide / 3.2, 0.0, 1.0) * 0.5;
  return hidden * uSunless.a;
}
`;
