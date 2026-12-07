import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_MAP } from '@byzantine-council/shared/city';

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

let groundCanvas: HTMLCanvasElement | null = null;
let groundImg: ImageData | null = null;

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

function sampleGroundRgb(t: string, wx: number, wy: number, dist: number): readonly [number, number, number] {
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
    if (kerb) return [156, 148, 140];

    // Smooth dashed center line on 2-tile-wide roads.
    const onVerticalSeam = (leftRoad && fx < 0.045 && Math.floor(wy * 2) % 2 === 0) || (rightRoad && fx > 0.955 && Math.floor(wy * 2) % 2 === 0);
    const onHorizSeam = (topRoad && fy < 0.045 && Math.floor(wx * 2) % 2 === 0) || (botRoad && fy > 0.955 && Math.floor(wx * 2) % 2 === 0);
    if ((onVerticalSeam || onHorizSeam) && dist < 18) return [224, 186, 86];

    const grain = Math.sin(wx * 13 + wy * 17) * 3;
    return [70 + grain, 66 + grain, 78 + grain];
  }
  if (t === '=') {
    const plank = Math.floor(wx * 4 + wy * 4) % 2 === 0 ? 0 : 12;
    return [168 - plank, 118 - plank, 74 - plank];
  }
  if (t === '~' || t === '#') {
    const wave = Math.sin(wx * 2.4 + wy * 1.9) * 8;
    return [36 + wave, 96 + wave, 132 + wave];
  }
  if (t === ',' || t === 'T') {
    const patch = Math.sin(wx * 1.8 + wy * 2.1) * 7;
    return [112 + patch, 156 + patch, 80 + patch];
  }
  if (t === 'd' || t === 'M') return [142, 118, 90];
  // Pavement with subtle tile grid.
  const grid = fx < 0.04 || fy < 0.04 ? -12 : 0;
  return [206 + grid, 194 + grid, 176 + grid];
}

function drawSkyAndHorizon(ctx: CanvasRenderingContext2D, w: number, horizonY: number, heading: number, daylight: string): void {
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 2);
  if (daylight === 'dusk') {
    sky.addColorStop(0, '#18243d');
    sky.addColorStop(0.6, '#39466a');
    sky.addColorStop(1, '#716789');
  } else if (daylight === 'sunset') {
    sky.addColorStop(0, '#44598c');
    sky.addColorStop(0.55, '#c27b78');
    sky.addColorStop(1, '#f0b88c');
  } else {
    sky.addColorStop(0, '#457fb3');
    sky.addColorStop(0.55, '#8abbd9');
    sky.addColorStop(1, '#ddeaf0');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY + 2);

  // Soft sun glow.
  const sunAngle = Math.atan2(Math.sin(0.65 - heading), Math.cos(0.65 - heading));
  const sunX = w * (0.5 + sunAngle / (FOV_HALF * 2.4));
  if (sunX > -160 && sunX < w + 160) {
    const glow = ctx.createRadialGradient(sunX, horizonY * 0.36, 4, sunX, horizonY * 0.36, 160);
    glow.addColorStop(0, 'rgba(255, 249, 224, 0.92)');
    glow.addColorStop(0.4, 'rgba(255, 240, 195, 0.35)');
    glow.addColorStop(1, 'rgba(255, 230, 170, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 160, 0, 320, horizonY);
  }

  // Soft distant skyline.
  ctx.fillStyle = 'rgba(78, 98, 122, 0.22)';
  const shift = ((heading / (Math.PI * 2)) * 480) % 480;
  for (let i = -1; i < Math.ceil(w / 52) + 2; i++) {
    const bx = i * 52 - (shift % 52);
    const bh = 10 + ((i * 43 + 13) & 29);
    ctx.fillRect(bx, horizonY - bh, 40, bh);
  }
}

function drawGround(ctx: CanvasRenderingContext2D, w: number, h: number, horizonY: number, state: DriverViewState): void {
  const gw = Math.min(480, Math.max(240, Math.floor(w * 0.65)));
  const gh = Math.min(180, Math.max(90, Math.floor((h - horizonY) * 0.65)));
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
  const horizonRgb: readonly [number, number, number] = [221, 234, 240];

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
      const base = sampleGroundRgb(t, wx, wy, rowDist);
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
    const cx = (b.box.c0 + b.box.c1 + 1) * 0.5;
    const cy = (b.box.r0 + b.box.r1 + 1) * 0.5;
    const dist = Math.hypot(cx - state.x, cy - state.y);
    if (dist > MAX_DIST + 4) continue;
    const proj = projectPoint({ x: cx, y: cy }, state.x, state.y, cosH, sinH, w);
    if (proj === null) continue;
    const span = Math.max(b.box.c1 - b.box.c0 + 1, b.box.r1 - b.box.r0 + 1);
    const boxW = Math.min(w * 1.4, (span * (w * 0.34)) / proj.dist);
    const boxH = Math.min(h * 1.1, ((b.height / 28) * (h * 0.45)) / proj.dist);
    if (proj.sx + boxW * 0.7 < 0 || proj.sx - boxW * 0.7 > w) continue;

    const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(1, proj.dist);
    const wallTone = b.kind === 'gatehouse' ? 0x9b8c7a : b.kind === 'warehouse' ? 0x8c7e70 : b.kind === 'shop' ? 0xe0d2bc : 0xd5c8b6;
    const sideW = boxW * 0.14;
    const fog = Math.min(0.55, Math.max(0, (proj.dist - 14) / 18));
    items.push({
      dist: proj.dist,
      draw: () => {
        const left = proj.sx - boxW * 0.5;
        const top = baseY - boxH;
        ctx.save();
        ctx.globalAlpha = 1 - fog * 0.45;
        // Ground contact shadow.
        ctx.fillStyle = 'rgba(20, 22, 30, 0.2)';
        ctx.fillRect(left - 3, baseY - 2, boxW + sideW + 6, 5);
        // Front wall + shaded side wall.
        ctx.fillStyle = hexColor(wallTone);
        ctx.fillRect(left, top, boxW, boxH);
        ctx.fillStyle = hexColor(wallTone, 0.78);
        ctx.fillRect(left + boxW, top + 3, sideW, boxH - 3);
        // Roof cornice.
        const roofH = Math.max(5, boxH * 0.08);
        ctx.fillStyle = '#535b68';
        ctx.fillRect(left - 2, top - roofH, boxW + sideW + 4, roofH);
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
        ctx.restore();
      },
    });
  }

  // Street trees ('T' tiles).
  const c0 = Math.max(0, Math.floor(state.x - 18));
  const c1 = Math.min(CITY_MAP.width - 1, Math.ceil(state.x + 18));
  const r0 = Math.max(0, Math.floor(state.y - 18));
  const r1 = Math.min(CITY_MAP.height - 1, Math.ceil(state.y + 18));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (tileAt(CITY_MAP, c, r) !== 'T') continue;
      const proj = projectPoint({ x: c + 0.5, y: r + 0.5 }, state.x, state.y, cosH, sinH, w);
      if (proj === null || proj.dist > 20 || proj.dist < 1) continue;
      const trunkH = (h * 0.25) / proj.dist;
      const canopyR = (w * 0.085) / proj.dist;
      if (proj.sx + canopyR * 2 < 0 || proj.sx - canopyR * 2 > w) continue;
      const baseY = horizonY + (EYE_HEIGHT * h) / Math.max(1, proj.dist);
      items.push({
        dist: proj.dist,
        draw: () => {
          ctx.fillStyle = 'rgba(20, 24, 18, 0.2)';
          ctx.beginPath();
          ctx.ellipse(proj.sx, baseY, canopyR * 1.1, canopyR * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#6c4d38';
          ctx.fillRect(proj.sx - canopyR * 0.15, baseY - trunkH, canopyR * 0.3, trunkH);
          ctx.fillStyle = '#3f763c';
          ctx.beginPath();
          ctx.arc(proj.sx, baseY - trunkH, canopyR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5c9c4e';
          ctx.beginPath();
          ctx.arc(proj.sx - canopyR * 0.24, baseY - trunkH - canopyR * 0.2, canopyR * 0.65, 0, Math.PI * 2);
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

  // Car hood visible through lower windshield.
  ctx.fillStyle = hexColor(state.carColor, 0.94);
  ctx.beginPath();
  ctx.moveTo(w * 0.22, dashTop);
  ctx.lineTo(w * 0.34, hoodTop);
  ctx.lineTo(w * 0.66, hoodTop);
  ctx.lineTo(w * 0.78, dashTop);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(w * 0.36, hoodTop + 3);
  ctx.lineTo(w * 0.64, hoodTop + 3);
  ctx.lineTo(w * 0.7, dashTop - 3);
  ctx.lineTo(w * 0.3, dashTop - 3);
  ctx.closePath();
  ctx.fill();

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
}

/** Renders a live first-person front-seat windshield view of Port Concord while driving. */
export function renderDriverView(ctx: CanvasRenderingContext2D, w: number, h: number, state: DriverViewState): void {
  const horizonY = h * HORIZON_RATIO;
  const daylight = document.documentElement.dataset['daylight'] ?? 'day';
  const raining = document.documentElement.dataset['weather'] === 'rain';
  drawSkyAndHorizon(ctx, w, horizonY, state.heading, daylight);
  drawGround(ctx, w, h, horizonY, state);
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
}
