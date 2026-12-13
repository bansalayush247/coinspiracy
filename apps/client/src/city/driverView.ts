import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_HEIGHT, CITY_MAP, CITY_WIDTH, districtAt, type BuildingKind } from '@byzantine-council/shared/city';
import { quality } from '../game/quality.js';
import { cabinBox } from './gatehouseArt.js';
import { tipStanding } from './gullmoorDrive.js';
import { tipGroundColor, tipGroundRgb } from './gullmoorGround.js';

export interface DriverOtherCar {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly color: number;
}

export interface DriverViewState {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly speed: number;
  readonly steer: number;
  readonly carColor: number;
  readonly cars: readonly DriverOtherCar[];
  readonly people?: readonly Vec2[];
  readonly headlights?: boolean;
  readonly time?: number;
}

const FOV_HALF = 0.64;
const MAX_DIST = 28;
const HORIZON_RATIO = 0.42;
const EYE_HEIGHT = 0.62;

interface LandmarkInfo {
  readonly kind: BuildingKind;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly short: string;
  readonly accent: string;
}

const LANDMARK_META: Partial<Record<BuildingKind, { readonly label: string; readonly short: string; readonly accent: string }>> = {
  mintHall: { label: 'Mint Hall', short: 'Mint', accent: '#ffd27a' },
  cityHall: { label: 'City Hall', short: 'Hall', accent: '#f2c97d' },
  hospital: { label: 'Hospital', short: 'Hosp', accent: '#ff7a70' },
  fishMarket: { label: 'Fish Market', short: 'Mkt', accent: '#7cd4f5' },
  lighthouse: { label: 'Lighthouse', short: 'Light', accent: '#fff2a6' },
  gateTower: { label: 'Gate Tower', short: 'Gate', accent: '#d8b48a' },
  radioMast: { label: 'Radio Mast', short: 'Mast', accent: '#ff9b7a' },
};

const LANDMARKS: readonly LandmarkInfo[] = CITY_BUILDINGS.flatMap((b) => {
  const meta = LANDMARK_META[b.kind];
  if (meta === undefined) return [];
  return [{
    kind: b.kind,
    x: (b.box.c0 + b.box.c1 + 1) * 0.5,
    y: (b.box.r0 + b.box.r1 + 1) * 0.5,
    label: meta.label,
    short: meta.short,
    accent: meta.accent,
  }];
});


let groundCanvas: HTMLCanvasElement | null = null;
let groundImg: ImageData | null = null;
let navMapCanvas: HTMLCanvasElement | null = null;

function getNavMapCanvas(): HTMLCanvasElement {
  if (navMapCanvas !== null) return navMapCanvas;
  const c = document.createElement('canvas');
  c.width = CITY_WIDTH;
  c.height = CITY_HEIGHT;
  const nctx = c.getContext('2d');
  if (nctx !== null) {
    for (let r = 0; r < CITY_HEIGHT; r++) {
      const row = CITY_MAP.rows[r] ?? '';
      for (let col = 0; col < CITY_WIDTH; col++) {
        const ch = row[col] ?? '#';
        const tip = ch === '~' || ch === 'B' ? null : tipGroundColor(col, r);
        nctx.fillStyle =
          tip !== null ? hexColor(tip, 0.62) : ch === ':' ? '#4a5264'
            : ch === '=' ? '#a37b52'
              : ch === '~' || ch === '#' ? '#1d4463'
                : ch === ',' || ch === 'T' ? '#365838'
                  : ch === 'B' ? '#7a7268'
                    : '#68625b';
        nctx.fillRect(col, r, 1, 1);
      }
    }
  }
  navMapCanvas = c;
  return c;
}

function hexColor(n: number, shade = 1): string {
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * shade)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * shade)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * shade)));
  return `rgb(${String(r)},${String(g)},${String(b)})`;
}

function mixRgb(a: readonly [number, number, number], b: readonly [number, number, number], t: number): readonly [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function sampleGroundRgb(t: string, wx: number, wy: number, dist: number, timeSec: number, raining: boolean): readonly [number, number, number] {
  const fx = wx - Math.floor(wx);
  const fy = wy - Math.floor(wy);
  if (t === ':') {
    // Check if adjacent tiles are road so multi-tile avenues don't draw kerbs down the middle.
    const c = Math.floor(wx);
    const r = Math.floor(wy);
    const leftRoad = tileAt(CITY_MAP, c - 1, r) === ':';
    const rightRoad = tileAt(CITY_MAP, c + 1, r) === ':';
    const topRoad = tileAt(CITY_MAP, c, r - 1) === ':';
    const botRoad = tileAt(CITY_MAP, c, r + 1) === ':';
    const kerb =
      (!leftRoad && fx < 0.08) ||
      (!rightRoad && fx > 0.92) ||
      (!topRoad && fy < 0.08) ||
      (!botRoad && fy > 0.92);
    if (kerb) return [164, 154, 144];

    // Crosswalk bars at 4-way intersections.
    const isIntersection = leftRoad && rightRoad && (topRoad || botRoad);
    if (isIntersection && dist < 16 && ((fx > 0.14 && fx < 0.86 && (fy < 0.12 || fy > 0.88) && Math.floor(wx * 5) % 2 === 0))) {
      return [222, 220, 214];
    }

    // Smooth dashed center line on 2-tile-wide roads.
    const onVerticalSeam = (leftRoad && fx < 0.045 && Math.floor(wy * 2) % 2 === 0) || (rightRoad && fx > 0.955 && Math.floor(wy * 2) % 2 === 0);
    const onHorizSeam = (topRoad && fy < 0.045 && Math.floor(wx * 2) % 2 === 0) || (botRoad && fy > 0.955 && Math.floor(wx * 2) % 2 === 0);
    if ((onVerticalSeam || onHorizSeam) && dist < 19) return [228, 190, 88];

    const grain = Math.sin(wx * 13 + wy * 17) * 3;
    const wet = raining ? Math.sin(wx * 3.1 + wy * 2.7 + timeSec * 1.4) * 7 + 8 : 0;
    return [68 + grain + wet, 66 + grain + wet, 78 + grain + wet * 1.2];
  }
  if (t === '=') {
    const plank = Math.floor(wx * 4 + wy * 4) % 2 === 0 ? 0 : 12;
    return [168 - plank, 118 - plank, 74 - plank];
  }
  if (t === '~' || t === '#') {
    const wave = Math.sin(wx * 2.4 + wy * 1.9 + timeSec * 1.8) * 9;
    const glint = Math.sin(wx * 6.5 - wy * 5.2 + timeSec * 2.6) > 0.86 ? 26 : 0;
    return [34 + wave + glint, 96 + wave + glint, 134 + wave + glint];
  }
  if (t === ',' || t === 'T') {
    const patch = Math.sin(wx * 1.8 + wy * 2.1) * 8;
    return [108 + patch, 154 + patch, 78 + patch];
  }
  const tip = tipGroundRgb(wx, wy);
  if (tip !== null) return tip;
  // Pavement with subtle tile grid.
  const grid = fx < 0.04 || fy < 0.04 ? -12 : 0;
  return [206 + grid, 194 + grid, 176 + grid];
}

function drawSkyAndHorizon(ctx: CanvasRenderingContext2D, w: number, horizonY: number, heading: number, daylight: string, timeSec: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 2);
  if (daylight === 'dusk') {
    sky.addColorStop(0, '#131d34');
    sky.addColorStop(0.55, '#334164');
    sky.addColorStop(1, '#75698c');
  } else if (daylight === 'sunset') {
    sky.addColorStop(0, '#3c4f82');
    sky.addColorStop(0.5, '#c47574');
    sky.addColorStop(1, '#f4bc8e');
  } else {
    sky.addColorStop(0, '#3b76ad');
    sky.addColorStop(0.55, '#86bad8');
    sky.addColorStop(1, '#dfecf2');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY + 2);

  // Soft sun / moon glow + crisp disc.
  const sunAngle = Math.atan2(Math.sin(0.65 - heading), Math.cos(0.65 - heading));
  const sunX = w * (0.5 + sunAngle / (FOV_HALF * 2.4));
  const sunY = daylight === 'sunset' ? horizonY * 0.68 : horizonY * 0.34;
  if (sunX > -180 && sunX < w + 180) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 175);
    glow.addColorStop(0, daylight === 'dusk' ? 'rgba(220, 232, 255, 0.72)' : 'rgba(255, 249, 224, 0.95)');
    glow.addColorStop(0.38, daylight === 'sunset' ? 'rgba(255, 175, 120, 0.42)' : 'rgba(255, 240, 195, 0.3)');
    glow.addColorStop(1, 'rgba(255, 230, 170, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 180, 0, 360, horizonY);
    ctx.fillStyle = daylight === 'dusk' ? 'rgba(235, 242, 255, 0.85)' : 'rgba(255, 252, 234, 0.92)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, daylight === 'dusk' ? 10 : 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting layered clouds with heading parallax.
  const cloudColor =
    daylight === 'dusk' ? 'rgba(130, 145, 185, 0.14)'
      : daylight === 'sunset' ? 'rgba(255, 214, 186, 0.34)'
        : 'rgba(255, 255, 255, 0.46)';
  ctx.fillStyle = cloudColor;
  const cloudShift = ((heading / (Math.PI * 2)) * 720 + timeSec * 4) % 720;
  for (let i = -1; i < Math.ceil(w / 140) + 2; i++) {
    const cx = i * 140 - (cloudShift % 140) + ((i * 37) % 35);
    const cy = horizonY * (0.2 + ((i * 19) % 5) * 0.08);
    const cw = 54 + ((i * 29) % 36);
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.35, cy + 3, cw * 0.55, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.38, cy + 4, cw * 0.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant coastal ridge + city skyline.
  ctx.fillStyle = daylight === 'dusk' ? 'rgba(30, 38, 62, 0.42)' : 'rgba(72, 95, 122, 0.2)';
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  const hillShift = (heading / (Math.PI * 2)) * 600;
  for (let x = 0; x <= w; x += 24) {
    const hy = horizonY - 12 - Math.sin((x + hillShift) * 0.015) * 8 - Math.cos((x + hillShift) * 0.032) * 5;
    ctx.lineTo(x, hy);
  }
  ctx.lineTo(w, horizonY);
  ctx.closePath();
  ctx.fill();

  const shift = ((heading / (Math.PI * 2)) * 480) % 480;
  for (let i = -1; i < Math.ceil(w / 52) + 2; i++) {
    const bx = i * 52 - (shift % 52);
    const bh = 10 + ((i * 43 + 13) & 29);
    ctx.fillStyle = daylight === 'dusk' ? 'rgba(26, 32, 52, 0.55)' : 'rgba(66, 86, 110, 0.25)';
    ctx.fillRect(bx, horizonY - bh, 40, bh);
    if (daylight === 'dusk' || daylight === 'sunset') {
      ctx.fillStyle = 'rgba(255, 214, 130, 0.45)';
      for (let wy = 4; wy < bh - 3; wy += 6) {
        if ((i + wy) % 3 !== 0) ctx.fillRect(bx + 6 + ((wy * 7) % 24), horizonY - bh + wy, 3, 2);
      }
    }
  }
}

function drawGround(ctx: CanvasRenderingContext2D, w: number, h: number, horizonY: number, state: DriverViewState, daylight: string, raining: boolean, timeSec: number): void {
  // The road is ray-cast pixel by pixel; High quality affords a finer grid, so markings stay crisp.
  const fine = quality.current === 'high';
  const gw = Math.min(fine ? 720 : 480, Math.max(240, Math.floor(w * (fine ? 0.8 : 0.65))));
  const gh = Math.min(fine ? 270 : 180, Math.max(90, Math.floor((h - horizonY) * (fine ? 0.8 : 0.65))));
  if (groundCanvas === null || groundCanvas.width !== gw || groundCanvas.height !== gh) {
    groundCanvas = document.createElement('canvas');
    groundCanvas.width = gw;
    groundCanvas.height = gh;
    groundImg = null;
  }
  const gctx = groundCanvas.getContext('2d');
  if (gctx === null) return;
  groundImg ??= gctx.createImageData(gw, gh);
  const data = groundImg.data;
  const cosH = Math.cos(state.heading);
  const sinH = Math.sin(state.heading);
  const tanFov = Math.tan(FOV_HALF);
  const horizonRgb: readonly [number, number, number] =
    daylight === 'dusk' ? [117, 105, 140] : daylight === 'sunset' ? [244, 188, 142] : [223, 236, 242];

  for (let j = 0; j < gh; j++) {
    const sy = horizonY + ((j + 0.5) / gh) * (h - horizonY);
    const rowDist = (EYE_HEIGHT * h) / Math.max(3, sy - horizonY + 1.5);
    const fog = Math.min(0.85, Math.max(0, (rowDist - 12) / 18));
    for (let i = 0; i < gw; i++) {
      const idx = (j * gw + i) * 4;
      if (rowDist > MAX_DIST) {
        data[idx] = horizonRgb[0];
        data[idx + 1] = horizonRgb[1];
        data[idx + 2] = horizonRgb[2];
        data[idx + 3] = 255;
        continue;
      }
      const ndc = ((i + 0.5) / gw) * 2 - 1;
      const lateral = ndc * tanFov * rowDist;
      const wx = state.x + cosH * rowDist - sinH * lateral;
      const wy = state.y + sinH * rowDist + cosH * lateral;
      const t = tileAt(CITY_MAP, Math.floor(wx), Math.floor(wy));
      const base = sampleGroundRgb(t, wx, wy, rowDist, timeSec, raining);
      const col = fog > 0 ? mixRgb(base, horizonRgb, fog) : base;
      data[idx] = col[0];
      data[idx + 1] = col[1];
      data[idx + 2] = col[2];
      data[idx + 3] = 255;
    }
  }
  gctx.putImageData(groundImg, 0, 0);
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(groundCanvas, 0, horizonY, w, h - horizonY);
  ctx.imageSmoothingEnabled = prevSmooth;
}

interface ProjectedItem {
  readonly dist: number;
  readonly draw: () => void;
}

function projectPoint(
  p: Vec2,
  camX: number,
  camY: number,
  cosH: number,
  sinH: number,
  w: number,
): { readonly sx: number; readonly dist: number } | null {
  const dx = p.x - camX;
  const dy = p.y - camY;
  const forward = dx * cosH + dy * sinH;
  if (forward <= 0.4) return null;
  const right = -dx * sinH + dy * cosH;
  const sx = w * 0.5 + (right / (forward * Math.tan(FOV_HALF))) * (w * 0.5);
  return { sx, dist: forward };
}

function drawWorldObjects(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  horizonY: number,
  state: DriverViewState,
): void {
  const cosH = Math.cos(state.heading);
  const sinH = Math.sin(state.heading);
  const items: ProjectedItem[] = [];

  for (const b of CITY_BUILDINGS) {
    // The gatehouse fills a whole fenced lot, but only its cabin blocks the view.
    const box = b.kind === 'gatehouse' ? cabinBox(b.box) : b.box;
    const cx = (box.c0 + box.c1 + 1) * 0.5;
    const cy = (box.r0 + box.r1 + 1) * 0.5;
    const dist = Math.hypot(cx - state.x, cy - state.y);
    if (dist > MAX_DIST + 4) continue;
    const proj = projectPoint({ x: cx, y: cy }, state.x, state.y, cosH, sinH, w);
    if (proj === null) continue;
    const span = Math.max(box.c1 - box.c0 + 1, box.r1 - box.r0 + 1);
    const boxW = Math.min(w * 1.4, (span * (w * 0.34)) / proj.dist);
    const boxH = Math.min(h * 1.1, ((b.height / 28) * (h * 0.45)) / proj.dist);
    if (proj.sx + boxW * 0.7 < 0 || proj.sx - boxW * 0.7 > w) continue;

    const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(1, proj.dist);
    const meta = LANDMARK_META[b.kind];
    const wallTone =
      b.kind === 'mintHall' ? 0xe7d9bd
        : b.kind === 'cityHall' ? 0xd8cfc0
          : b.kind === 'hospital' ? 0xe8ecee
            : b.kind === 'lighthouse' ? 0xf2ece0
              : b.kind === 'gatehouse' || b.kind === 'gateTower' ? 0x9b8c7a
                : b.kind === 'warehouse' || b.kind === 'fishMarket' ? 0x8c7e70
                  : b.kind === 'shop' ? 0xe0d2bc
                    : 0xd5c8b6;
    const sideW = boxW * 0.14;
    const fog = Math.min(0.55, Math.max(0, (proj.dist - 14) / 18));
    items.push({
      dist: proj.dist,
      draw: () => {
        const left = proj.sx - boxW * 0.5;
        const top = baseY - boxH;
        const sideOnRight = proj.sx < w * 0.5;
        const sideLeft = sideOnRight ? left + boxW : left - sideW;
        ctx.save();
        ctx.globalAlpha = 1 - fog * 0.45;
        // Ground contact shadow.
        ctx.fillStyle = 'rgba(20, 22, 30, 0.24)';
        ctx.fillRect((sideOnRight ? left : sideLeft) - 3, baseY - 2, boxW + sideW + 6, 6);
        // Front wall + perspective side wall.
        const wallGrad = ctx.createLinearGradient(left, top, left, baseY);
        wallGrad.addColorStop(0, hexColor(wallTone, 1.04));
        wallGrad.addColorStop(1, hexColor(wallTone, 0.88));
        ctx.fillStyle = wallGrad;
        ctx.fillRect(left, top, boxW, boxH);
        ctx.fillStyle = hexColor(wallTone, 0.72);
        ctx.beginPath();
        if (sideOnRight) {
          ctx.moveTo(left + boxW, top);
          ctx.lineTo(left + boxW + sideW, top + 6);
          ctx.lineTo(left + boxW + sideW, baseY);
          ctx.lineTo(left + boxW, baseY);
        } else {
          ctx.moveTo(left, top);
          ctx.lineTo(left - sideW, top + 6);
          ctx.lineTo(left - sideW, baseY);
          ctx.lineTo(left, baseY);
        }
        ctx.closePath();
        ctx.fill();
        // Roof cornice + landmark silhouette.
        const roofH = Math.max(5, boxH * 0.08);
        ctx.fillStyle = b.kind === 'mintHall' ? '#b8862f' : b.kind === 'hospital' ? '#b83c3c' : '#535b68';
        ctx.fillRect(left - 2, top - roofH, boxW + 4, roofH);
        if (b.kind === 'shop' || b.kind === 'arcade') {
          const awnH = Math.max(4, boxH * 0.11);
          ctx.fillStyle = b.seed % 2 === 0 ? '#b64b3e' : '#356a7a';
          ctx.fillRect(left + 2, baseY - boxH * 0.28, boxW - 4, awnH);
        }
        if (b.kind === 'mintHall' || b.kind === 'cityHall') {
          ctx.fillStyle = b.kind === 'mintHall' ? '#e6b85c' : '#7b8a9e';
          ctx.beginPath();
          ctx.arc(proj.sx, top - roofH, Math.max(6, boxW * 0.22), Math.PI, 0);
          ctx.fill();
        } else if (b.kind === 'lighthouse') {
          ctx.fillStyle = '#fff2a6';
          ctx.beginPath();
          ctx.arc(proj.sx, top - roofH - 4, Math.max(4, boxW * 0.16), 0, Math.PI * 2);
          ctx.fill();
        } else if (b.kind === 'hospital') {
          const cs = Math.max(4, Math.min(12, boxW * 0.12));
          ctx.fillStyle = '#d94545';
          ctx.fillRect(proj.sx - cs * 0.28, top + boxH * 0.14 - cs * 0.7, cs * 0.56, cs * 1.4);
          ctx.fillRect(proj.sx - cs * 0.7, top + boxH * 0.14 - cs * 0.28, cs * 1.4, cs * 0.56);
        }
        // Framed windows.
        const cols = Math.max(1, Math.min(5, Math.floor(boxW / 26)));
        const rows = Math.max(1, Math.min(4, Math.floor(boxH / 30)));
        const ww = Math.max(3, boxW / (cols * 2.3));
        const wh = Math.max(4, boxH / (rows * 2.5));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const wx = left + (c + 0.5) * (boxW / cols) - ww * 0.5;
            const wy = top + (r + 0.45) * (boxH / rows) - wh * 0.5;
            ctx.fillStyle = '#334254';
            ctx.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);
            ctx.fillStyle = (r + c + b.seed) % 3 === 0 ? '#ffd88a' : '#80a8c8';
            ctx.fillRect(wx, wy, ww, wh);
          }
        }
        if (meta !== undefined && proj.dist < MAX_DIST) {
          const tagY = Math.max(h * 0.13, top - roofH - 14);
          const text = `${meta.label} · ${Math.round(proj.dist)}m`;
          ctx.font = '600 10px system-ui, sans-serif';
          const tw = ctx.measureText(text).width + 12;
          ctx.globalAlpha = Math.max(0.45, 1 - fog);
          ctx.fillStyle = 'rgba(18, 22, 34, 0.78)';
          ctx.beginPath();
          ctx.roundRect(proj.sx - tw * 0.5, tagY - 9, tw, 18, 9);
          ctx.fill();
          ctx.strokeStyle = meta.accent;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#f8f3ea';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, proj.sx, tagY);
        }
        ctx.restore();
      },
    });
  }

  const seconds = (state.time ?? performance.now()) / 1000;
  for (const s of tipStanding()) {
    if (Math.hypot(s.x - state.x, s.y - state.y) > MAX_DIST) continue;
    const proj = projectPoint(s, state.x, state.y, cosH, sinH, w);
    if (proj === null || proj.dist < 0.9) continue;
    const u = (w * 0.32) / proj.dist;
    if (proj.sx + u * 3 < 0 || proj.sx - u * 3 > w) continue;
    const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(1, proj.dist);
    const fog = Math.min(0.6, Math.max(0, (proj.dist - 14) / 18));
    items.push({
      dist: proj.dist,
      draw: () => {
        ctx.save();
        ctx.globalAlpha = 1 - fog;
        s.draw(ctx, proj.sx, baseY, u, (h * 0.5) / proj.dist, seconds);
        ctx.restore();
      },
    });
  }

  // Street trees ('T' tiles) & street lamps ('L' tiles).
  const daylight = document.documentElement.dataset['daylight'] ?? 'day';
  const lampsLit = daylight === 'dusk' || daylight === 'sunset';
  const c0 = Math.max(0, Math.floor(state.x - 18));
  const c1 = Math.min(CITY_MAP.width - 1, Math.ceil(state.x + 18));
  const r0 = Math.max(0, Math.floor(state.y - 18));
  const r1 = Math.min(CITY_MAP.height - 1, Math.ceil(state.y + 18));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const tile = tileAt(CITY_MAP, c, r);
      if (tile === 'L') {
        const proj = projectPoint({ x: c + 0.5, y: r + 0.5 }, state.x, state.y, cosH, sinH, w);
        if (proj === null || proj.dist > 22 || proj.dist < 1) continue;
        const poleH = (h * 0.3) / proj.dist;
        const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(1, proj.dist);
        items.push({
          dist: proj.dist,
          draw: () => {
            ctx.fillStyle = '#2d3340';
            ctx.fillRect(proj.sx - 1.5, baseY - poleH, 3, poleH);
            if (lampsLit) {
              const glowR = Math.max(8, (w * 0.045) / proj.dist);
              const halo = ctx.createRadialGradient(proj.sx, baseY - poleH, 1, proj.sx, baseY - poleH, glowR);
              halo.addColorStop(0, 'rgba(255, 232, 165, 0.95)');
              halo.addColorStop(1, 'rgba(255, 210, 120, 0)');
              ctx.fillStyle = halo;
              ctx.beginPath();
              ctx.arc(proj.sx, baseY - poleH, glowR, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = lampsLit ? '#fff1b8' : '#9aa6b8';
            ctx.beginPath();
            ctx.arc(proj.sx, baseY - poleH, Math.max(2, 4 / proj.dist), 0, Math.PI * 2);
            ctx.fill();
          },
        });
        continue;
      }
      if (tile !== 'T') continue;
      const proj = projectPoint({ x: c + 0.5, y: r + 0.5 }, state.x, state.y, cosH, sinH, w);
      if (proj === null || proj.dist > 20 || proj.dist < 1) continue;
      const trunkH = (h * 0.25) / proj.dist;
      const canopyR = (w * 0.085) / proj.dist;
      if (proj.sx + canopyR * 2 < 0 || proj.sx - canopyR * 2 > w) continue;
      const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(1, proj.dist);
      items.push({
        dist: proj.dist,
        draw: () => {
          ctx.fillStyle = 'rgba(20, 24, 18, 0.22)';
          ctx.beginPath();
          ctx.ellipse(proj.sx, baseY, canopyR * 1.1, canopyR * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#6c4d38';
          ctx.fillRect(proj.sx - canopyR * 0.15, baseY - trunkH, canopyR * 0.3, trunkH);
          ctx.fillStyle = '#2d5b2d';
          ctx.beginPath();
          ctx.arc(proj.sx + canopyR * 0.14, baseY - trunkH + canopyR * 0.1, canopyR * 0.92, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3f763c';
          ctx.beginPath();
          ctx.arc(proj.sx, baseY - trunkH, canopyR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#63a652';
          ctx.beginPath();
          ctx.arc(proj.sx - canopyR * 0.24, baseY - trunkH - canopyR * 0.22, canopyR * 0.62, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }
  }

  for (const car of state.cars) {
    const proj = projectPoint({ x: car.x, y: car.y }, state.x, state.y, cosH, sinH, w);
    if (proj === null || proj.dist > MAX_DIST || proj.dist < 0.7) continue;
    const rel = Math.atan2(Math.sin(car.heading - state.heading), Math.cos(car.heading - state.heading));
    const isSide = Math.abs(rel) >= 0.65 && Math.abs(rel) <= Math.PI - 0.65;
    const isFront = Math.abs(rel) > Math.PI - 0.65;
    const baseW = Math.min(w * 0.44, (w * 0.25) / proj.dist);
    const cw = isSide ? baseW * 1.45 : baseW;
    const ch = baseW * 0.54;
    if (proj.sx + cw < 0 || proj.sx - cw > w) continue;
    const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(0.8, proj.dist);
    items.push({
      dist: proj.dist,
      draw: () => {
        const left = proj.sx - cw * 0.5;
        const top = baseY - ch;
        // Shadow + tires.
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(proj.sx, baseY + 1, cw * 0.54, Math.max(2, ch * 0.12), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d2028';
        if (isSide) {
          ctx.beginPath();
          ctx.arc(left + cw * 0.22, baseY - ch * 0.1, ch * 0.16, 0, Math.PI * 2);
          ctx.arc(left + cw * 0.78, baseY - ch * 0.1, ch * 0.16, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(left + cw * 0.06, baseY - ch * 0.22, cw * 0.16, ch * 0.22);
          ctx.fillRect(left + cw * 0.78, baseY - ch * 0.22, cw * 0.16, ch * 0.22);
        }
        // Rounded car body & cabin.
        ctx.fillStyle = hexColor(car.color);
        ctx.beginPath();
        ctx.roundRect(left, top + ch * 0.34, cw, ch * 0.56, Math.max(3, ch * 0.14));
        ctx.fill();
        ctx.fillStyle = hexColor(car.color, 0.86);
        ctx.beginPath();
        ctx.roundRect(left + cw * (isSide ? 0.2 : 0.15), top, cw * (isSide ? 0.56 : 0.7), ch * 0.44, Math.max(3, ch * 0.16));
        ctx.fill();
        // Windows + headlights/taillights + bumper.
        ctx.fillStyle = '#293a4c';
        ctx.beginPath();
        ctx.roundRect(left + cw * (isSide ? 0.24 : 0.2), top + ch * 0.08, cw * (isSide ? 0.48 : 0.6), ch * 0.24, 2);
        ctx.fill();
        if (!isSide) {
          ctx.fillStyle = isFront ? '#fff2b8' : '#ff4d3d';
          ctx.fillRect(left + cw * 0.08, top + ch * 0.48, cw * 0.14, ch * 0.14);
          ctx.fillRect(left + cw * 0.78, top + ch * 0.48, cw * 0.14, ch * 0.14);
          if (isFront) {
            ctx.fillStyle = '#2b303a';
            ctx.fillRect(left + cw * 0.32, top + ch * 0.5, cw * 0.36, ch * 0.12);
          }
        }
        ctx.fillStyle = '#282c36';
        ctx.fillRect(left + cw * 0.04, top + ch * 0.74, cw * 0.92, ch * 0.12);
      },
    });
  }

  // Pedestrians and guardians walking along sidewalks and crossings.
  for (const person of state.people ?? []) {
    const proj = projectPoint(person, state.x, state.y, cosH, sinH, w);
    if (proj === null || proj.dist > 18 || proj.dist < 0.9) continue;
    const ph = Math.min(h * 0.32, (h * 0.22) / proj.dist);
    const pw = ph * 0.45;
    if (proj.sx + pw < 0 || proj.sx - pw > w) continue;
    const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(0.9, proj.dist);
    items.push({
      dist: proj.dist,
      draw: () => {
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(proj.sx, baseY, pw * 0.55, Math.max(2, ph * 0.08), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4876a8';
        ctx.beginPath();
        ctx.moveTo(proj.sx - pw * 0.46, baseY);
        ctx.lineTo(proj.sx - pw * 0.24, baseY - ph * 0.72);
        ctx.lineTo(proj.sx + pw * 0.24, baseY - ph * 0.72);
        ctx.lineTo(proj.sx + pw * 0.46, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#252936';
        ctx.beginPath();
        ctx.arc(proj.sx, baseY - ph * 0.82, pw * 0.28, 0, Math.PI * 2);
        ctx.fill();
      },
    });
  }

  items.sort((a, b) => b.dist - a.dist);
  for (const item of items) item.draw();
}

function drawCockpit(ctx: CanvasRenderingContext2D, w: number, h: number, state: DriverViewState): void {
  const hoodTop = h * 0.73;
  const dashTop = h * 0.8;

  // Subtle windshield glass reflection.
  const glass = ctx.createLinearGradient(0, 0, w * 0.6, dashTop);
  glass.addColorStop(0, 'rgba(210, 235, 255, 0.08)');
  glass.addColorStop(0.5, 'rgba(255, 255, 255, 0.01)');
  glass.addColorStop(1, 'rgba(210, 235, 255, 0)');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, w, dashTop);

  // Car hood visible through lower windshield (metallic gradient + center crease).
  const hoodGrad = ctx.createLinearGradient(w * 0.5, hoodTop, w * 0.5, dashTop);
  hoodGrad.addColorStop(0, hexColor(state.carColor, 1.06));
  hoodGrad.addColorStop(1, hexColor(state.carColor, 0.78));
  ctx.fillStyle = hoodGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.22, dashTop);
  ctx.lineTo(w * 0.34, hoodTop);
  ctx.lineTo(w * 0.66, hoodTop);
  ctx.lineTo(w * 0.78, dashTop);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(w * 0.36, hoodTop + 3);
  ctx.lineTo(w * 0.64, hoodTop + 3);
  ctx.lineTo(w * 0.7, dashTop - 3);
  ctx.lineTo(w * 0.3, dashTop - 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, hoodTop + 2);
  ctx.lineTo(w * 0.5, dashTop - 4);
  ctx.stroke();

  // Windshield wipers (sweeping when raining).
  const raining = document.documentElement.dataset['weather'] === 'rain';
  const sweep = raining ? 0.5 - 0.5 * Math.cos((state.time ?? performance.now()) * 0.0055) : 0;
  ctx.strokeStyle = '#181b22';
  ctx.lineWidth = 3;
  for (const px of [w * 0.26, w * 0.56]) {
    const angle = -0.15 - sweep * 1.15;
    const len = w * 0.2;
    ctx.beginPath();
    ctx.moveTo(px, dashTop - 2);
    ctx.lineTo(px + Math.cos(angle) * len, dashTop - 2 + Math.sin(angle) * len);
    ctx.stroke();
  }

  // Slim A-pillars + side mirrors + roof header.
  ctx.fillStyle = '#151821';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.055, 0);
  ctx.lineTo(w * 0.025, dashTop);
  ctx.lineTo(0, dashTop);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w * 0.945, 0);
  ctx.lineTo(w * 0.975, dashTop);
  ctx.lineTo(w, dashTop);
  ctx.closePath();
  ctx.fill();

  ctx.fillRect(0, 0, w, h * 0.032);

  // Side mirrors.
  ctx.fillStyle = '#1c202c';
  ctx.fillRect(0, dashTop - 38, w * 0.052, 24);
  ctx.fillRect(w * 0.948, dashTop - 38, w * 0.052, 24);
  ctx.fillStyle = '#62809c';
  ctx.fillRect(3, dashTop - 35, w * 0.044, 18);
  ctx.fillRect(w * 0.953, dashTop - 35, w * 0.044, 18);

  // Dashboard cowl.
  const dashGrad = ctx.createLinearGradient(0, dashTop, 0, h);
  dashGrad.addColorStop(0, '#222633');
  dashGrad.addColorStop(0.28, '#171a24');
  dashGrad.addColorStop(1, '#0e1017');
  ctx.fillStyle = dashGrad;
  ctx.beginPath();
  ctx.moveTo(0, dashTop + 12);
  ctx.quadraticCurveTo(w * 0.5, dashTop - 18, w, dashTop + 12);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Instrument cluster + rotating steering wheel.
  const wx = w * 0.32;
  const wy = h * 0.93;
  const wr = Math.min(w, h) * 0.155;
  ctx.fillStyle = '#10131c';
  ctx.beginPath();
  ctx.arc(wx, dashTop + 36, wr * 0.46, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(wx, dashTop + 36, wr * 0.34, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
  // Live speedometer needle.
  const speedNorm = Math.min(1, Math.abs(state.speed) / 4);
  const needleAngle = Math.PI * 1.1 + speedNorm * Math.PI * 0.8;
  ctx.strokeStyle = '#ff6b4a';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(wx, dashTop + 36);
  ctx.lineTo(wx + Math.cos(needleAngle) * (wr * 0.32), dashTop + 36 + Math.sin(needleAngle) * (wr * 0.32));
  ctx.stroke();

  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(state.steer * 0.68);
  ctx.strokeStyle = '#2d3240';
  ctx.lineWidth = Math.max(9, wr * 0.17);
  ctx.beginPath();
  ctx.arc(0, 0, wr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#474e62';
  ctx.lineWidth = Math.max(4, wr * 0.07);
  ctx.beginPath();
  ctx.moveTo(-wr * 0.92, 0);
  ctx.lineTo(wr * 0.92, 0);
  ctx.moveTo(0, 0);
  ctx.lineTo(0, wr * 0.92);
  ctx.stroke();
  ctx.fillStyle = '#1b1f2a';
  ctx.beginPath();
  ctx.arc(0, 0, wr * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawDashboardGps(ctx, w, h, dashTop, state);
}

function drawCompassTape(ctx: CanvasRenderingContext2D, w: number, h: number, state: DriverViewState): void {
  const tapeW = Math.min(340, w * 0.46);
  const tapeH = 26;
  const left = w * 0.5 - tapeW * 0.5;
  const top = Math.max(h * 0.045, 22);

  ctx.save();
  ctx.fillStyle = 'rgba(14, 18, 28, 0.72)';
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, tapeW, tapeH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(left, top, tapeW, tapeH, 8);
  ctx.clip();

  const cardinals: readonly { readonly angle: number; readonly label: string }[] = [
    { angle: 0, label: 'E' },
    { angle: Math.PI * 0.25, label: 'SE' },
    { angle: Math.PI * 0.5, label: 'S' },
    { angle: Math.PI * 0.75, label: 'SW' },
    { angle: Math.PI, label: 'W' },
    { angle: -Math.PI * 0.75, label: 'NW' },
    { angle: -Math.PI * 0.5, label: 'N' },
    { angle: -Math.PI * 0.25, label: 'NE' },
  ];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of cardinals) {
    const diff = Math.atan2(Math.sin(c.angle - state.heading), Math.cos(c.angle - state.heading));
    if (Math.abs(diff) > FOV_HALF * 1.15) continue;
    const x = w * 0.5 + (diff / (FOV_HALF * 1.15)) * (tapeW * 0.46);
    const major = c.label.length === 1;
    ctx.font = major ? '700 11px system-ui, sans-serif' : '600 9px system-ui, sans-serif';
    ctx.fillStyle = major ? '#fff1de' : 'rgba(255, 241, 222, 0.55)';
    ctx.fillText(c.label, x, top + 9);
  }

  // Landmark names nearest the heading are placed first; any that would overlap one already placed are left out.
  ctx.font = '700 9px system-ui, sans-serif';
  const placed: [number, number][] = [];
  const ahead = LANDMARKS.map((lm) => {
    const angle = Math.atan2(lm.y - state.y, lm.x - state.x);
    return { lm, diff: Math.atan2(Math.sin(angle - state.heading), Math.cos(angle - state.heading)) };
  })
    .filter(({ diff }) => Math.abs(diff) <= FOV_HALF * 1.1)
    .sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff));
  for (const { lm, diff } of ahead) {
    const x = w * 0.5 + (diff / (FOV_HALF * 1.1)) * (tapeW * 0.46);
    const half = ctx.measureText(lm.short).width / 2 + 4;
    if (placed.some(([a, b]) => x + half > a && x - half < b)) continue;
    placed.push([x - half, x + half]);
    ctx.fillStyle = lm.accent;
    ctx.fillText(lm.short, x, top + 20);
  }

  // Center heading tick.
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(w * 0.5 - 1, top, 2, 5);
  ctx.restore();
}

function drawDashboardGps(ctx: CanvasRenderingContext2D, w: number, h: number, dashTop: number, state: DriverViewState): void {
  const gpsW = Math.min(168, Math.max(118, w * 0.2));
  const gpsH = Math.min(126, Math.max(92, h * 0.22));
  // A narrow (phone) screen has its controls over the dashboard, so the GPS rides high on the right instead.
  const narrow = w < 420;
  const gx = narrow ? w - gpsW - 8 : Math.min(w - gpsW - 14, w * 0.68 - gpsW * 0.5);
  const gy = narrow ? Math.max(h * 0.045, 22) + 34 : Math.max(h * 0.52, dashTop - gpsH * 0.72);
  const cx = gx + gpsW * 0.5;
  const cy = gy + gpsH * 0.52;

  ctx.save();
  // Bezel.
  ctx.fillStyle = '#141824';
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(gx - 3, gy - 3, gpsW + 6, gpsH + 6, 10);
  ctx.fill();
  ctx.stroke();

  // Screen clip.
  ctx.beginPath();
  ctx.roundRect(gx, gy, gpsW, gpsH, 8);
  ctx.clip();

  ctx.fillStyle = '#192230';
  ctx.fillRect(gx, gy, gpsW, gpsH);

  // Heading-up rotated map: straight UP = state.heading.
  const zoom = 3.2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-state.heading - Math.PI * 0.5);
  ctx.scale(zoom, zoom);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(getNavMapCanvas(), -state.x, -state.y);

  // Other cars on GPS.
  for (const car of state.cars) {
    ctx.fillStyle = '#ff7b59';
    ctx.fillRect(car.x - state.x - 0.8, car.y - state.y - 0.8, 1.6, 1.6);
  }

  // Landmarks on GPS.
  for (const lm of LANDMARKS) {
    ctx.fillStyle = lm.accent;
    ctx.beginPath();
    ctx.arc(lm.x - state.x, lm.y - state.y, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Forward sight cone + player chevron pointing straight UP.
  const coneGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, gpsH * 0.42);
  coneGrad.addColorStop(0, 'rgba(255, 210, 122, 0.34)');
  coneGrad.addColorStop(1, 'rgba(255, 210, 122, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, gpsH * 0.42, -Math.PI * 0.5 - FOV_HALF, -Math.PI * 0.5 + FOV_HALF);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffd27a';
  ctx.strokeStyle = '#141824';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7);
  ctx.lineTo(cx + 5, cy + 5);
  ctx.lineTo(cx, cy + 2);
  ctx.lineTo(cx - 5, cy + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top & bottom GPS banners: where you are and what district is ahead.
  const here = districtAt({ x: state.x, y: state.y })?.name ?? 'Open Water';
  const ahead = districtAt({
    x: state.x + Math.cos(state.heading) * 16,
    y: state.y + Math.sin(state.heading) * 16,
  })?.name;
  const topLabel = ahead !== undefined && ahead !== here ? `-> ${ahead}` : here;

  ctx.fillStyle = 'rgba(14, 18, 28, 0.84)';
  ctx.fillRect(gx, gy, gpsW, 18);
  ctx.fillStyle = '#ffd27a';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(topLabel, cx, gy + 9);

  ctx.fillStyle = 'rgba(14, 18, 28, 0.78)';
  ctx.fillRect(gx, gy + gpsH - 16, gpsW, 16);
  ctx.fillStyle = 'rgba(255, 241, 222, 0.85)';
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.fillText(`GPS · ${here}`, cx, gy + gpsH - 8);
  ctx.restore();
}

/** Renders a live first-person front-seat windshield view of Port Concord while driving. */
export function renderDriverView(ctx: CanvasRenderingContext2D, w: number, h: number, state: DriverViewState): void {
  const horizonY = h * HORIZON_RATIO;
  const daylight = document.documentElement.dataset['daylight'] ?? 'day';
  const raining = document.documentElement.dataset['weather'] === 'rain';
  const timeSec = (state.time ?? performance.now()) * 0.001;
  drawSkyAndHorizon(ctx, w, horizonY, state.heading, daylight, timeSec);
  drawGround(ctx, w, h, horizonY, state, daylight, raining, timeSec);
  if (state.headlights === true || daylight === 'dusk') {
    const beam = ctx.createLinearGradient(0, h * 0.76, 0, horizonY + 10);
    beam.addColorStop(0, 'rgba(255, 240, 180, 0.28)');
    beam.addColorStop(1, 'rgba(255, 240, 180, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(w * 0.26, h * 0.78);
    ctx.lineTo(w * 0.12, horizonY + 10);
    ctx.lineTo(w * 0.88, horizonY + 10);
    ctx.lineTo(w * 0.74, h * 0.78);
    ctx.closePath();
    ctx.fill();
  }
  drawWorldObjects(ctx, w, h, horizonY, state);
  if (raining) {
    const t = (state.time ?? performance.now()) * 0.004;
    ctx.strokeStyle = 'rgba(210, 235, 255, 0.38)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 36; i++) {
      const rx = ((i * 97 + t * 18) % w);
      const ry = ((i * 53 + t * 110) % (h * 0.78));
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 16);
      ctx.stroke();
    }
  }
  drawCockpit(ctx, w, h, state);
  drawCompassTape(ctx, w, h, state);
}
