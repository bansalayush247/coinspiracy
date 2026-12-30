// The program that draws rain falling round the eye, without a mesh: every drop works out its own place from its number.
import { HEAD, VIEW } from './shaders.js';
import { HEIGHT_PLAN } from './sunShader.js';

/** How many drops are in the air at once round the eye, and the corners each is drawn with. */
export const DROPS = { high: 7000, low: 1500, corners: 6 } as const;

/** Drops falling through the air round the eye, each a thin streak; none falls where a roof or a tree keeps it off. */
export const RAIN_VERTEX = `${HEAD}${VIEW}
uniform sampler2D uHeights;
out float vShare;
out vec2 vSpot;

// The air they fall through, in tiles, and how much of it lies below the eye and ahead of it.
const vec3 AIR = vec3(30.0, 30.0, 10.0);
const float BELOW = 0.3;
const float AHEAD = 0.34;
// Tiles a second along the wind and down, how long a streak is and how thin, and the fewest pixels it is wide.
const vec3 FALLS = vec3(0.8, 0.3, -8.0);
const float LONG = 0.4;
const float THIN = 0.0022;
const float LEAST = 0.6;

float chance(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

void main() {
  float own = float(gl_VertexID / ${DROPS.corners});
  int corner = gl_VertexID % ${DROPS.corners};
  float side = corner == 1 || corner == 2 || corner == 4 ? 1.0 : -1.0;
  float tail = corner == 2 || corner == 4 || corner == 5 ? 1.0 : 0.0;
  vec3 falls = FALLS * vec3(1.0, 1.0, 0.85 + 0.3 * chance(own + 911.0));
  vec3 from = uEye.xyz + vec3(uAhead.xy * AIR.xy * AHEAD, 0.0) - AIR * vec3(0.5, 0.5, BELOW);
  vec3 at = from + mod(AIR * vec3(chance(own + 0.1), chance(own + 71.7), chance(own + 313.3)) + falls * uEye.w - from, AIR);
  bool kept = uSunless.a > 0.0 && at.z < textureLod(uHeights, at.xy / uMap.xy, 0.0).r * ${HEIGHT_PLAN.high.toFixed(1)};
  vec3 off = at - uEye.xyz;
  float far = length(off);
  vShare = uTop.a * smoothstep(1.2, 3.4, far) * (1.0 - smoothstep(12.0, 17.0, far));
  vSpot = vec2(side, tail);
  vec3 across = normalize(cross(falls, off));
  at += across * side * max(THIN, LEAST * far / uPage.x) - normalize(falls) * tail * LONG;
  gl_Position = kept || vShare <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : project(at, 0.0);
}
`;

/** A drop's streak: the sky seen through it, brightest at its head. */
export const RAIN_FRAGMENT = `${HEAD}
in float vShare;
in vec2 vSpot;
out vec4 oColor;

const float SHOWS = 0.42;

void main() {
  float a = vShare * SHOWS * (1.0 - vSpot.y * 0.85) * (1.0 - 0.6 * abs(vSpot.x));
  oColor = vec4(mix(uHaze.rgb, vec3(1.0), 0.45) * a, a);
}
`;
