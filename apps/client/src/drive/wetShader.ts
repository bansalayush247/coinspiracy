// What rain makes of a street, for the ground's shader: a dark wet film that shines at a distance, puddles that mirror the
// sky and whatever stands across the road, and rings where the drops fall.
import { HEIGHT_PLAN } from './sunShader.js';

const glsl = (n: number): string => (Number.isInteger(n) ? `${String(n)}.0` : String(n));

/**
 * `wetted` lays the rain over a colour that is already lit; `soaked` is what it leaves of one that is not. `water` is how
 * much of a puddle stands on the spot and how well its kind of ground keeps a film. Both need the shared numbers, the
 * light's functions and `noiseOf`.
 */
export const WET = `
// How much darker a film and a puddle make the ground.
const vec2 SOAKS = vec2(0.32, 0.2);
// How much a film mirrors beside still water, whose roughness scatters the rest.
const float FILM = 0.6;
// The first look for a wall in the mirror, in tiles, and how many times farther each next one is.
const float FIRST = 0.45;
const float NEXT = 1.7;
// What the walls across the road are mirrored as: this much of the haze's colour, and the lamps behind their windows.
const float WALLS_DARK = 0.55;
const vec3 WINDOWS = vec3(1.0, 0.7, 0.4);
// Tiles from the eye within which rings show.
const float RINGS_TO = 13.0;

float soaked(vec2 water) {
  return 1.0 - uTop.a * (SOAKS.x * water.y + SOAKS.y * water.x);
}

// Rings running out from where drops have just fallen: which way they tilt the water.
vec2 rings(vec2 at) {
  vec2 tilt = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float layer = float(i);
    vec2 p = at * (2.9 + 1.4 * layer) + layer * 7.3;
    vec2 cell = floor(p);
    float own = noiseOf(cell + layer * 31.0);
    float beat = uEye.w * (1.1 + 0.6 * own) + own * 9.0;
    float age = fract(beat);
    float drop = mod(floor(beat), 64.0);
    vec2 off = fract(p) - 0.32 - 0.36 * vec2(noiseOf(cell + drop), noiseOf(cell + drop + 53.0));
    float d = length(off);
    float ring = d - age * 0.3;
    tilt += off / max(d, 1e-3) * sin(ring * 60.0) * smoothstep(0.07, 0.0, abs(ring)) * (1.0 - age);
  }
  return tilt;
}

// How much of what is seen this way from a spot is a wall, not the sky; where no plan of heights is kept it is all sky.
float wallToward(vec3 at, vec3 way) {
  if (uSunless.a <= 0.0) return 0.0;
  float hidden = 0.0;
  float far = FIRST;
  for (int i = 0; i < 7; i++) {
    vec3 p = at + way * far;
    float high = textureLod(uHeights, p.xy / uMap.xy, 0.8 + 0.35 * float(i)).r * ${glsl(HEIGHT_PLAN.high)};
    hidden = max(hidden, smoothstep(0.0, 0.25 + 0.06 * far, high - p.z));
    far *= NEXT;
  }
  return hidden;
}

vec3 wetted(vec3 c, vec3 at, vec3 way, float far, vec3 bumpy, vec2 water) {
  float share = uTop.a * mix(FILM * water.y, 1.0, water.x);
  if (share <= 0.0) return c;
  vec3 up = bumpy;
  if (far < RINGS_TO) up.xy += rings(at.xy) * (0.05 + 0.3 * water.x) * uTop.a * (1.0 - far / RINGS_TO);
  up = normalize(up);
  float edge = 1.0 - clamp(-dot(way, up), 0.0, 1.0);
  // Real water mirrors a little less than this from above, but here it has only the sky and the walls to show.
  float mirrors = share * mix(0.04, 1.0, edge * edge * edge * mix(edge, 1.0, water.x)) + 0.07 * water.x * uTop.a;
  vec3 back = reflect(way, up);
  back.z = abs(back.z);
  vec3 walls = uHaze.rgb * WALLS_DARK + WINDOWS * uTint.a * 0.16;
  return mix(c, mix(skyToward(back), walls, wallToward(at, back)), mirrors);
}
`;
