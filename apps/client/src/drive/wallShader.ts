// What buildings are made of, for the shapes' shader: brick, boards, stone, tiles and the rest, worked out from where a
// pixel lies in the world so that they cost no pictures and no triangles, and the rooms seen through window glass.
import { MATERIALS } from './mesh.js';

const at = (name: keyof typeof MATERIALS): string => `made == ${String(MATERIALS[name])}`;

/** Functions the shapes' fragment shader calls: `madeOf` for a wall or a roof, `roomBehind` for a window. */
export const WALLS = `
float noiseOf(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// How much of a pixel w wide is covered by lines this far apart and half as wide as h; gone once they are too fine to see.
float lines(float at, float apart, float h, float w) {
  float away = abs(fract(at / apart + 0.5) - 0.5) * apart;
  return clamp((h + 0.5 * w - away) / w, 0.0, 1.0) * min(1.0, 2.0 * h / w) * (1.0 - smoothstep(0.3, 0.9, w / apart));
}

// One piece's own shade, fading out where pieces are too small to tell apart.
float own(vec2 piece, float w, float size) {
  return (noiseOf(piece) - 0.5) * (1.0 - smoothstep(0.3, 1.0, w / size));
}

vec3 madeOf(int made, vec3 c, vec3 facing, float far) {
  // Along the wall or the eaves, and up it or up the slope of the roof.
  vec2 t = length(facing.xy) < 0.01 ? vec2(1.0, 0.0) : normalize(vec2(-facing.y, facing.x));
  vec2 on = vec2(dot(vAt.xy, t), vAt.z / max(sqrt(1.0 - facing.z * facing.z), 0.1));
  if (abs(facing.z) > 0.99) on = vAt.xy;
  vec2 w = max(fwidth(on), vec2(1e-5));
  if (${at('brick')}) {
    const vec2 size = vec2(0.17, 0.058);
    float row = floor(on.y / size.y);
    float x = on.x + mod(row, 2.0) * size.x * 0.5;
    float mortar = max(lines(on.y, size.y, 0.0036, w.y), lines(x, size.x, 0.0036, w.x));
    float shade = own(vec2(floor(x / size.x), row), max(w.x * 0.4, w.y), size.y);
    c *= 1.0 + shade * 0.22;
    return mix(c, mix(c, vec3(0.86, 0.81, 0.74), 0.5), mortar);
  }
  if (${at('boards')}) {
    const float high = 0.082;
    float up = fract(on.y / high);
    float soft = 1.0 - smoothstep(0.3, 0.9, w.y / high);
    c *= 1.0 + ((up - 0.5) * 0.07 + own(vec2(floor(on.y / high), floor(on.x / 1.7)), w.y, high) * 0.06) * soft;
    return c * (1.0 - 0.34 * lines(on.y, high, 0.0062, w.y));
  }
  if (${at('planks')}) {
    const float wide = 0.105;
    c *= 1.0 + own(vec2(floor(on.x / wide), 3.0), w.x, wide) * 0.2;
    return c * (1.0 - 0.36 * lines(on.x, wide, 0.005, w.x));
  }
  if (${at('ashlar')}) {
    const vec2 size = vec2(0.46, 0.2);
    float row = floor(on.y / size.y);
    float x = on.x + mod(row, 2.0) * size.x * 0.5;
    c *= 1.0 + own(vec2(floor(x / size.x), row), max(w.x, w.y), size.y) * 0.08;
    c *= 1.0 - 0.17 * max(lines(on.y, size.y, 0.0058, w.y), lines(x, size.x, 0.0058, w.x));
    return c * (1.0 + 0.07 * lines(on.y - 0.011, size.y, 0.005, w.y));
  }
  if (${at('concrete')}) {
    const vec2 size = vec2(0.92, 0.43);
    float stain = texture(uGrain, vec3(on.x * 0.5, on.y * 0.09, 8.0)).r - 0.5;
    c *= 1.0 + own(floor(on / size), max(w.x, w.y), size.y) * 0.09 + stain * 0.22;
    c *= 1.0 - 0.16 * max(lines(on.y, size.y, 0.005, w.y), lines(on.x, size.x, 0.005, w.x));
    vec2 hole = abs(fract(on / size + vec2(0.25, 0.5)) - 0.5) * size;
    hole.x = abs(hole.x - size.x * 0.25);
    return c * (1.0 - 0.22 * (1.0 - smoothstep(0.009, 0.014 + w.y, length(hole))) * (1.0 - smoothstep(0.004, 0.012, w.y)));
  }
  if (${at('stucco')}) {
    float rough = texture(uGrain, vec3(on * 2.3, 8.0)).r - 0.5;
    float worn = texture(uGrain, vec3(on * 0.31, 4.0)).r - 0.5;
    return c * (1.0 + rough * 0.12 * (1.0 - smoothstep(6.0, 16.0, far)) + worn * 0.1);
  }
  if (${at('tiles')} || ${at('slates')}) {
    vec2 size = ${at('tiles')} ? vec2(0.13, 0.15) : vec2(0.19, 0.12);
    float row = floor(on.y / size.y);
    float x = on.x + (${at('slates')} ? mod(row, 2.0) * size.x * 0.5 : 0.0);
    float soft = 1.0 - smoothstep(0.3, 0.9, max(w.x, w.y) / size.y);
    c *= 1.0 + own(vec2(floor(x / size.x), row), max(w.x, w.y), size.y) * 0.24;
    if (${at('tiles')}) c *= 1.0 + (sin(x / size.x * 6.2832) * 0.17) * soft;
    else c *= 1.0 - 0.22 * lines(x, size.x, 0.004, w.x);
    return c * (1.0 - 0.34 * lines(on.y, size.y, 0.009, w.y));
  }
  if (${at('seams')}) {
    const float wide = 0.3;
    float seam = lines(on.x, wide, 0.011, w.x);
    return c * (1.0 + 0.22 * seam - 0.24 * lines(on.x - 0.02, wide, 0.009, w.x));
  }
  // A wall of glass: every pane hangs a little differently and so catches a little more or less of the sky.
  const vec2 size = vec2(0.36, 0.43);
  vec2 pane = floor(on / size);
  float tone = own(pane, max(w.x, w.y), size.x);
  c *= 1.0 + tone * 0.3;
  return mix(c, vec3(0.85, 0.93, 0.95), smoothstep(0.1, 0.45, tone) * 0.2);
}

const float ROOM_HIGH = 0.86;

// The room behind a window, found by following the look on through the glass to whatever it meets first.
vec3 roomBehind(vec3 tint, vec3 way, vec3 facing, bool shop, float lit) {
  vec2 t = abs(facing.x) > abs(facing.y) ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
  float wide = shop ? 8.0 : 1.0;
  float deep = shop ? 1.5 : 0.85;
  float cell = floor(vRoom.x / wide);
  vec2 from = vec2(vRoom.x - cell * wide, clamp(vRoom.y, 0.01, ROOM_HIGH - 0.01));
  vec3 ray = vec3(dot(way.xy, t), way.z, max(-dot(way, facing), 0.03));
  if (abs(ray.x) < 1e-4) ray.x = 1e-4;
  if (abs(ray.y) < 1e-4) ray.y = 1e-4;
  vec3 k = vec3((ray.x > 0.0 ? wide - from.x : -from.x) / ray.x, (ray.y > 0.0 ? ROOM_HIGH - from.y : -from.y) / ray.y, deep / ray.z);
  float s = min(k.x, min(k.y, k.z));
  vec3 p = vec3(from, 0.0) + ray * s;
  float r = noiseOf(vec2(cell, 7.0));
  float r2 = noiseOf(vec2(cell, 19.0));
  vec3 walls = mix(mix(vec3(0.86, 0.76, 0.62), vec3(0.62, 0.74, 0.72), step(0.4, r)), vec3(0.83, 0.62, 0.56), step(0.75, r));
  walls = mix(walls, tint, 0.3);
  vec3 c = walls;
  if (s == k.y) c = ray.y > 0.0 ? vec3(0.9, 0.87, 0.8) : vec3(0.5, 0.36, 0.26) * (0.9 + 0.2 * step(0.5, fract(p.x * 6.0)));
  else if (s == k.z) {
    if (shop) {
      // Shelves of goods along the back.
      float shelf = fract(p.y / 0.2);
      vec2 thing = vec2(floor(p.x / 0.11), floor(p.y / 0.2));
      float tall = 0.45 + 0.4 * noiseOf(thing);
      vec3 goods = 0.45 + 0.5 * vec3(noiseOf(thing + 3.0), noiseOf(thing + 11.0), noiseOf(thing + 23.0));
      bool there = p.y < 0.64 && noiseOf(thing + 41.0) > 0.22 && shelf > 0.1 && shelf < tall && abs(fract(p.x / 0.11) - 0.5) < 0.38;
      c = there ? mix(goods, tint, 0.35) : p.y < 0.64 && shelf < 0.1 ? vec3(0.42, 0.28, 0.19) : c * 0.82;
    } else {
      vec2 pic = abs(p.xy - vec2(0.3 + 0.4 * r2, 0.5));
      if (r2 > 0.35 && pic.x < 0.13 && pic.y < 0.09) c = pic.x > 0.11 || pic.y > 0.07 ? vec3(0.32, 0.22, 0.16) : mix(vec3(0.32, 0.55, 0.62), vec3(0.93, 0.72, 0.42), step(0.46, p.y + sin(p.x * 22.0) * 0.015));
      else if (r2 <= 0.35 && p.y < 0.56 && abs(p.x - 0.5) < 0.3) {
        float shelf = fract(p.y / 0.14);
        c = shelf < 0.13 ? vec3(0.4, 0.27, 0.18) : mix(vec3(0.34, 0.22, 0.16), 0.35 + 0.5 * vec3(noiseOf(vec2(floor(p.x / 0.035), 1.0)), noiseOf(vec2(floor(p.x / 0.035), 2.0)), noiseOf(vec2(floor(p.x / 0.035), 5.0))), step(shelf, 0.8));
      }
    }
  }
  c *= mix(1.0, 0.62, p.z / deep) * (0.82 + 0.18 * smoothstep(0.0, 0.1, ROOM_HIGH - p.y));
  // Someone at home, or a pot plant, part of the way in.
  float stand = shop ? 0.8 : 0.34;
  float to = stand / ray.z;
  if (to < s) {
    vec2 q = from + ray.xy * to;
    float seat = shop ? floor(q.x / 1.3) : 0.0;
    float who = noiseOf(vec2(cell + seat, 31.0));
    q.x = shop ? q.x - (seat + 0.35 + 0.3 * r2) * 1.3 : q.x - 0.28 - 0.44 * r;
    if (who > (shop ? 0.45 : 0.62)) {
      q.x -= sin(uEye.w * 0.6 + who * 40.0) * 0.008 * q.y;
      float robe = 0.085 + 0.1 * (0.62 - q.y);
      vec3 cloth = mix(vec3(0.3, 0.46, 0.66), mix(vec3(0.7, 0.36, 0.31), vec3(0.36, 0.56, 0.43), step(0.85, who)), step(0.74, who));
      vec2 face = q - vec2(0.0, 0.65);
      if (q.y < 0.62 && abs(q.x) < robe) c = cloth * (q.x < 0.0 ? 1.0 : 0.78);
      else if (length(face * vec2(1.0, 0.85)) < 0.094) c = length(face * vec2(1.0, 0.8)) < 0.062 ? vec3(0.13, 0.1, 0.17) : cloth * 1.12;
      if (length(vec2(abs(q.x) - 0.026, q.y - 0.652)) < 0.011) c = vec3(1.0, 0.86, 0.5);
    } else if (who < 0.2 && !shop) {
      vec2 leaf = q - vec2(0.0, 0.34);
      float round = length(leaf * vec2(1.0, 0.8)) + sin(atan(leaf.y, leaf.x) * 7.0) * 0.016;
      if (round < 0.1) c = vec3(0.27, 0.48, 0.3) * (leaf.x < 0.0 ? 1.15 : 0.9);
      else if (q.y < 0.24 && abs(q.x) < 0.05) c = vec3(0.72, 0.42, 0.3);
    }
  }
  // Indoors it is dimmer than the street by day; a lamp warms the rooms that have one on.
  float lamp = exp(-length(p - vec3(from.x * 0.0 + (shop ? p.x : 0.5), ROOM_HIGH, deep * 0.5)) * 1.6);
  return c * mix(vec3(0.56, 0.6, 0.66), vec3(0.98, 0.84, 0.6) * (0.72 + 0.5 * lamp), lit) * (1.0 + 0.3 * lit * uTint.a);
}
`;
