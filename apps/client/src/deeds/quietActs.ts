// Being looked after and being still, acted out: the nurse's bandage, candles and diyas lit one by one, a breath on the
// temple cushion, and bells that swing when they are rung.
import type { Furniture } from '@byzantine-council/shared/city';
import { ART_SCALE, worldToScreen } from '../game/iso.js';
import type { Act } from './act.js';
import { clamp01, easeBack, easeIn, hump, lerp, part, smooth, track, type Clock } from './clock.js';
import { drawClayLamp, drawFlame, drawMatch, drawOilPot, drawPulse } from './goods.js';
import { hoop, oval, shape, stroke } from './ink.js';
import type { Npc } from './npc.js';
import { breath, lighting, poseOf, type Place } from './poses.js';
import type { RoomSet } from './roomActs.js';
import { thrown, type Spot3, type Stage } from './stage.js';

const S = ART_SCALE;
const GAUZE = 0xfaf6ec;
const WARM = 0xffc878;

/** The nurse takes a pulse and winds on a bandage, and the guardian is as good as new. */
export function patchUpAct(stage: Stage, c: Clock, place: Place, nurse: Npc | null, heal: () => void): Act {
  const panel = stage.prop((g) => { drawPulse(g, 0); }, true);
  const heart = stage.glow(0xff6a7a);
  const back = stage.prop();
  const front = stage.prop();
  const band = stage.prop((g) => {
    shape(g, 0xd8d0c4, [[-10.6, -42.6], [10.6, -42.6], [10, -47.6], [-10, -47.6]]);
    shape(g, GAUZE, [[-10.4, -43.4], [10.4, -43.4], [9.8, -48.2], [-9.8, -48.2]]);
    stroke(g, 0xc8beb0, 0.6, [[-9.8, -45.8], [9.8, -45.8]], 0.8);
    shape(g, 0xf2c8a0, [[2.4, -49.6], [8.6, -46.4], [7.4, -43], [1.2, -46.2]]);
    shape(g, 0xe0574b, [[4.4, -47.6], [5.4, -47.6], [5.4, -44.8], [4.4, -44.8]]);
    shape(g, 0xe0574b, [[3.4, -46.7], [6.4, -46.7], [6.4, -45.7], [3.4, -45.7]]);
  });
  // The trace crosses three beats on its way over the panel; the beeps and the glow at the chest keep time with them.
  const BEATS = [0.18, 0.55, 0.92] as const;
  const FROM = 0.26;
  const trace = (): number => part(c.t('pulse'), FROM, 1);
  let drawn = -1;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const { x, y } = stage.figure.root;
      const t = trace();
      const wrap = c.t('wrap');
      const show = c.t('show');
      const step = Math.round(t * 60);
      if (step !== drawn) {
        drawn = step;
        drawPulse(panel.node, t);
      }
      const open = easeBack(part(c.t('pulse'), 0.1, 0.28)) * (1 - easeIn(part(wrap, 0, 0.16)));
      panel.pin(x, y - 76 * S, 1).look(0, Math.max(0.01, open)).show(open > 0.02);
      const thump = Math.max(...BEATS.map((b) => 1 - Math.min(1, Math.abs(t - b) / 0.09)));
      heart.pin(x, y - 26 * S, stage.depth + 1).look(0, 2 + thump * 1.4, 0.65 * thump * (1 - part(wrap, 0, 0.1))).show(wrap < 0.1 && t > 0);
      for (const [prop, side, depth] of [[back, -1, -0.5], [front, 1, 1]] as const) {
        const on = wrap > 0 && show < 0.2;
        prop.show(on);
        if (!on) continue;
        prop.pin(x, y, stage.depth + depth).look(stage.figure.pose.rot, 1, 1 - part(show, 0, 0.2));
        const g = prop.node;
        g.clear();
        const n = 64;
        for (let i = 0; i < n; i++) {
          const u = i / n;
          if (u > part(wrap, 0.04, 0.86)) break;
          const a = u * Math.PI * 2 * 4.5 + 0.6;
          const b = ((i + 1) / n) * Math.PI * 2 * 4.5 + 0.6;
          if (Math.sign(Math.sin(a)) !== side) continue;
          const h = (v: number): number => -13 - v * 24;
          const r = 12.6 - u * 1.4;
          const [x0, y0, x1, y1] = [Math.cos(a) * r, h(u) + Math.sin(a) * 2.6, Math.cos(b) * r, h(u + 1 / n) + Math.sin(b) * 2.6];
          shape(g, side > 0 ? GAUZE : 0xcfc6ba, [[x0, y0], [x1, y1], [x1, y1 - 3.4], [x0, y0 - 3.4]]);
          if (side > 0) stroke(g, 0xc8beb0, 0.5, [[x0, y0 - 1.7], [x1, y1 - 1.7]], 0.7);
        }
      }
      const tied = part(wrap, 0.8, 0.94);
      const pose = stage.figure.pose;
      band.pin(x, y - pose.lift * S, stage.depth + 1.2).look(pose.rot, tied > 0 ? 1.3 - 0.3 * easeBack(tied) : 1, tied * (1 - part(show, 0.55, 0.7))).show(tied > 0 && show < 0.7 && !pose.back);
      if (nurse === null) return;
      if (c.t('pulse') < 1) {
        const out = track(c.t('pulse'), [[0, 0], [0.25, 1], [0.9, 1], [1, 0.4]]);
        nurse.act({ bow: 0.18 * out, near: { x: 12 + 8 * out, y: -15 - 12 * out, sign: 'hold' }, face: { face: 'curious', blink: false, talk: false } });
      } else if (wrap < 1) {
        const a = wrap * Math.PI * 9;
        nurse.act({ bow: 0.14, near: { x: 17 + Math.cos(a) * 3, y: -29 + Math.sin(a) * 3, sign: 'hold' }, far: { x: 2 - Math.cos(a) * 3, y: -26 - Math.sin(a) * 2, sign: 'hold', layer: 'over' }, face: { face: 'calm', blink: false, talk: false } });
      } else nurse.act({ near: { x: 19, y: -44, sign: 'open', wobble: Math.sin(c.ms / 80) * 0.3 }, face: { face: 'happy', blink: false, talk: show > 0.2 && show < 0.6 } });
    },
    cues: [
      ...BEATS.map((b) => ({ at: c.at('pulse', FROM + (1 - FROM) * b), run: () => { stage.sfx('beep'); } })),
      { at: c.at('wrap', 0.04), run: () => { stage.sfx('cloth'); } },
      { at: c.at('wrap', 0.46), run: () => { stage.sfx('cloth'); } },
      { at: c.at('wrap', 0.84), run: () => { stage.sfx('pop'); } },
      { at: c.at('show', 0.06), must: true, run: () => {
        heal();
        stage.sfx('shine');
        for (const [side, up] of [[-1, 0], [1, 6], [0, 12]] as const) stage.rise('cross', { ...stage.head, z: stage.head.z - 8 + up }, side, 24);
        stage.motes({ ...stage.home, z: 10 }, 0x7ff0b0, 12);
      } },
    ],
  };
}

/** Three candles on the chapel's altar, lit with one long match; they burn on for as long as the guardian stays. */
export function candleAct(stage: Stage, c: Clock, place: Place, set: RoomSet, altar: Furniture, calm: () => void): Act {
  const wicks: readonly Spot3[] = [0.287, 0.5, 0.713].map((along) => set.on(altar, along, 0.6, 38));
  const depth = set.depth(altar);
  const match = stage.prop((g) => { drawMatch(g, false); });
  const flame = stage.prop();
  const glow = stage.glow(WARM);
  const LIT_AT = [0.13, 0.45, 0.77] as const;
  const out = (): void => {
    wicks.forEach((w) => { stage.steam({ ...w, z: w.z + 2 }, 1); });
  };
  if (set.lit > 0) out();
  set.lit = 0;
  set.redraw(altar, { lit: 0 });
  let struck = false;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const strike = c.t('strike');
      const light = c.t('light');
      const bow = c.t('bow');
      const burns = strike > 0.62 && bow < 0.1;
      if (burns !== struck) {
        struck = burns;
        drawMatch(match.node, burns);
      }
      const hand = stage.hand();
      const { which, touch } = lighting(light);
      const a = wicks[Math.floor(which)] ?? hand;
      const b = wicks[Math.min(2, Math.floor(which) + 1)] ?? a;
      const at = { x: lerp(a.x, b.x, which % 1), y: lerp(a.y, b.y, which % 1), z: lerp(a.z, b.z, which % 1) + 1 };
      // Held in the hand until it is time to light; then its head goes from wick to wick.
      const reach = light > 0 ? smooth(touch) : 0;
      const head = thrown({ ...hand, z: hand.z + 9 }, at, reach, 4);
      const inFront = reach > 0.4 ? depth + 2 : stage.depth - 0.4;
      const tip = worldToScreen(head.x, head.y);
      const lean = -0.5 * place.toward.facing * reach;
      match.pin(tip.x - Math.sin(-lean) * 8 * S, tip.y - head.z * S + 8.6 * S, inFront).look(lean).show(strike > 0.12 && bow < 0.1);
      flame.pin(tip.x, tip.y - head.z * S, inFront + 0.2).show(burns);
      if (burns) drawFlame(flame.node, 0.7 + 0.5 * hump(part(strike, 0.62, 0.9)), Math.sin(c.ms / 70) * 0.8);
      const middle = wicks[1] ?? hand;
      glow.put({ ...middle, z: middle.z + 6 }, depth + 1.5).look(0, 5 + Math.sin(c.ms / 110) * 0.25, (0.045 * set.lit + 0.08 * hump(bow)) * (1 - part(bow, 0.8, 1))).show(set.lit > 0);
    },
    cues: [
      { at: c.at('strike', 0.5), run: () => {
        stage.sfx('strike');
        stage.sparkle({ ...stage.hand(), z: stage.hand().z + 9 }, WARM, 8, 0.5);
      } },
      ...LIT_AT.map((at, i) => ({ at: c.at('light', at), must: true, run: (hurried: boolean) => {
        set.lit = i + 1;
        set.redraw(altar, { lit: set.lit });
        const w = wicks[i];
        if (w === undefined || hurried) return;
        stage.sfx('glimmer');
        stage.sparkle(w, WARM, 7, 0.35);
      } })),
      { at: c.at('bow', 0.06), run: () => { stage.steam({ ...stage.hand(), z: stage.hand().z + 9 }, 2); } },
      { at: c.at('bow', 0.34), must: true, run: () => {
        calm();
        const middle = wicks[1];
        if (middle !== undefined) stage.motes({ ...middle, z: middle.z }, WARM, 14, 0.45);
      } },
    ],
  };
}

const MARIGOLDS = [0xf08a1e, 0xf8b828] as const;

/** A clay lamp filled, lit and left burning on the shrine's step, with a bow and a fall of petals. */
export function diyaAct(stage: Stage, c: Clock, place: Place, set: RoomSet, shrine: Furniture, calm: () => void): Act {
  // One lamp after another along the step, either side of the plate and the aarti flame in its middle.
  const along = [0.66, 0.34, 0.6, 0.4, 0.69, 0.31][set.lamps % 6] ?? 0.66;
  const at = set.on(shrine, along, 0.84, 4.5);
  const depth = set.depth(shrine);
  const lamp = stage.prop((g) => { drawClayLamp(g, 0); });
  const pot = stage.prop((g) => { drawOilPot(g); });
  const oil = stage.prop();
  const flame = stage.prop();
  const taper = stage.prop();
  const glow = stage.glow(WARM);
  const lip: Spot3 = { ...at, z: at.z + 5 };
  let level = 0;
  let alight = false;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const pour = c.t('pour');
      const light = c.t('light');
      const bow = c.t('bow');
      lamp.put(at, depth + 2).look(0, easeBack(part(pour, 0, 0.16)));
      lamp.show(true);
      const full = Math.round(part(pour, 0.36, 0.84) * 8) / 8;
      if (full !== level) {
        level = full;
        drawClayLamp(lamp.node, full);
      }
      const reach = smooth(part(pour, 0.06, 0.3)) * (1 - smooth(part(pour, 0.86, 1)));
      const tip = hump(part(pour, 0.28, 0.9));
      const hand = stage.hand();
      pot.put(thrown(hand, { ...at, x: at.x + 0.1, y: at.y - 0.02, z: at.z + 15 }, reach, 5), depth + 3).look(-0.9 * tip, 0.9).show(pour > 0.06 && pour < 1);
      const g = oil.node;
      g.clear();
      const flow = pour > 0.36 && pour < 0.84;
      oil.put(at, depth + 2.5).show(flow);
      if (flow) {
        stroke(g, 0xe8b848, 1.3, [[-0.6, -15], [-0.9, -9], [-0.6, -3.6]]);
        stroke(g, 0xfff0b0, 0.5, [[-0.6, -15], [-0.9, -9], [-0.6, -3.6]], 0.8);
      }
      const touch = track(light, [[0, 0], [0.4, 1], [0.6, 1], [0.92, 0]]);
      const held = thrown({ ...hand, z: hand.z + 4 }, { ...lip, z: lip.z + 1 }, smooth(touch), 6);
      taper.put(held, touch > 0.4 ? depth + 3 : stage.depth - 0.4).look(0).show(light > 0 && light < 0.96);
      if (light > 0 && light < 0.96) drawFlame(taper.node, 0.6, Math.sin(c.ms / 80) * 0.7);
      const on = alight ? easeBack(part(light, 0.44, 0.6)) : 0;
      const l = lamp.node;
      flame.pin(l.x + 6.6 * S, l.y - 5 * S, depth + 2.6).show(on > 0);
      if (on > 0) drawFlame(flame.node, 0.85 * on * (1 + Math.sin(c.ms / 90) * 0.06), Math.sin(c.ms / 130) * 0.6);
      glow.put({ ...lip, z: lip.z + 6 }, depth + 1.5).look(0, 3.6 + 1.6 * hump(bow) + Math.sin(c.ms / 110) * 0.16, on * (0.16 + 0.1 * hump(bow))).show(on > 0);
    },
    cues: [
      { at: c.at('pour', 0.04), run: () => { stage.sfx('clink'); } },
      { at: c.at('pour', 0.36), run: () => { stage.sfx('pour'); } },
      { at: c.at('light', 0.46), must: true, run: (hurried) => {
        alight = true;
        set.leaveLamp(at, depth + 2);
        if (hurried) return;
        stage.sfx('glimmer');
        stage.sparkle(lip, WARM, 9, 0.4);
      } },
      ...[0.1, 0.32, 0.54, 0.72].map((t, i) => ({ at: c.at('bow', t), run: () => {
        stage.bits({ x: stage.home.x + 0.1, y: stage.home.y - 0.35, z: 74 }, MARIGOLDS[i % 2] ?? MARIGOLDS[0], 5, 'fx-leaf', 0.5);
      } })),
      { at: c.at('bow', 0.34), must: true, run: calm },
    ],
  };
}

const LOTUS = 0xff9ab0;
const JADE = 0x7fe0c8;

/** Sitting on a temple cushion for one slow breath, with light that swells and settles along with it. */
export function breatheAct(stage: Stage, c: Clock, place: Place, seatDepth: number, calm: () => void): Act {
  const pool = stage.prop();
  const aura = stage.glow(JADE);
  const hush = stage.veil(0x14263a);
  const seat = { x: stage.home.x + place.seat.dx, y: stage.home.y + place.seat.dy };
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const here = smooth(part(c.ms, c.at('sit', 0.6), c.from('in') + 300)) * (1 - smooth(part(c.t('rise'), 0, 0.5)));
      const b = breath(c);
      const { x, y } = stage.figure.root;
      hush.setAlpha(0.24 * here);
      const g = pool.node;
      g.clear();
      pool.pin(x, y, seatDepth - 0.8).show(here > 0.02);
      for (let i = 0; i < 4; i++) {
        const r = 22 + b * 18 + i * 11;
        hoop(g, i % 2 === 0 ? JADE : 0xfff0c0, 1.4 - i * 0.25, 0, 0, r * 2, r, here * (0.55 - i * 0.12));
      }
      oval(g, JADE, 0, 0, 44 + b * 34, 22 + b * 17, 0.12 * here);
      aura.pin(x, y - 26 * S, seatDepth - 0.6).look(0, 6 + b * 3.4, here * (0.12 + 0.2 * b)).show(here > 0.02);
    },
    cues: [
      { at: c.at('sit', 0.6), run: () => { stage.sfx('cloth'); } },
      { at: c.at('in', 0), run: () => { stage.sfx('breathIn'); } },
      ...[0.2, 0.6].map((t) => ({ at: c.at('in', t), run: () => { stage.motes({ ...seat, z: 6 }, JADE, 8, 0.7); } })),
      { at: c.at('hold', 0.1), run: () => {
        stage.sfx('glimmer');
        stage.bits({ ...stage.head, z: 66 }, LOTUS, 9, 'fx-leaf', 0.6);
      } },
      { at: c.at('out', 0), run: () => {
        stage.sfx('breathOut');
        stage.ring(seat, JADE, 2.6, 1_500);
      } },
      { at: c.at('out', 0.55), must: true, run: calm },
    ],
  };
}

/** Ringing a bell: a pull on its rope, then it swings and hums while the sound spreads out from it. */
export function bellAct(stage: Stage, c: Clock, place: Place, set: RoomSet, piece: Furniture, rung: () => void): Act {
  const mandir = set.kind === 'mandir';
  const waves = stage.prop(undefined, true);
  const middle = mandir ? set.on(piece, 0.5, 0.64, 76) : set.on(piece, 0.5, 0.46, 76);
  let last = '';
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const pull = hump(part(c.t('pull'), 0.45, 1)) * 9 + hump(part(c.t('ring'), 0.02, 0.16)) * 4;
      const since = Math.max(0, c.ms - c.at('pull', 0.8));
      const fade = Math.exp(-since / 620) * (1 - part(c.t('ring'), 0.8, 1));
      const swing = since > 0 ? Math.sin(since / (mandir ? 92 : 150)) * (mandir ? 0.3 : 0.15) * fade : 0;
      const key = `${pull.toFixed(1)}|${swing.toFixed(3)}`;
      if (key !== last) {
        last = key;
        set.redraw(piece, { pull, swing });
      }
      const g = waves.node;
      g.clear();
      waves.put(middle, 1).show(since > 0);
      for (let i = 0; i < 4; i++) {
        const t = clamp01((since - i * 210) / 900);
        if (t <= 0 || t >= 1) continue;
        const r = 14 + t * 46;
        for (const side of [-1, 1]) {
          const arc = Array.from({ length: 9 }, (_, k) => {
            const a = (k / 8 - 0.5) * 1.5;
            return [side * Math.cos(a) * r, Math.sin(a) * r] as const;
          });
          stroke(g, mandir ? 0xffd27a : 0xd8f4e8, 2.2 * (1 - t) + 0.5, arc, 0.75 * (1 - t));
        }
      }
    },
    cues: [
      { at: c.at('pull', 0.2), run: () => { stage.sfx('cloth'); } },
      { at: c.at('pull', 0.86), must: true, run: () => {
        stage.sfx(mandir ? 'mandirBell' : 'templeBell');
        rung();
        if (mandir) for (const col of MARIGOLDS) stage.bits({ ...middle, z: 104 }, col, 5, 'fx-leaf', 0.5);
      } },
    ],
    end: () => {
      set.redraw(piece, {});
    },
  };
}
