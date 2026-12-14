// Sats on the move, acted out: coins streaming over the counter into the Mint's vault and back, and between a guardian's
// hand and the hardware wallet on their desk.
import { VAULT_GATE, type Furniture } from '@byzantine-council/shared/city';
import { VAULT_MOUTH, drawVaultDoor } from '../city/vaultGateArt.js';
import { ART_SCALE } from '../game/iso.js';
import { COLORS } from '../game/palette.js';
import type { Act, Cue } from './act.js';
import { clamp01, easeBack, easeIn, hump, lerp, part, smooth, track, type Clock } from './clock.js';
import { drawPadlock, drawWallet } from './goods.js';
import type { Npc } from './npc.js';
import { poseOf, type Place } from './poses.js';
import type { RoomSet } from './roomActs.js';
import { thrown, type Spot3, type Stage } from './stage.js';

const S = ART_SCALE;
const COINS = 14;
const FLIGHT_MS = 520;
const JADE = 0x5fd3b0;

/** How coins are drawn at either end of their flight: how big they are, and how far in front. */
interface End {
  readonly at: () => Spot3;
  readonly size: number;
  readonly depth: number;
}

// A stream of coins from one place to another for as long as a beat lasts, a few chinks to every handful.
function stream(stage: Stage, c: Clock, beat: string, from: End, to: End, arc: number): { readonly tick: () => void; readonly cues: readonly Cue[] } {
  const coins = Array.from({ length: COINS }, () => stage.coin(9));
  const spread = c.lasts(beat) - FLIGHT_MS * 0.8;
  const leaves = (i: number): number => c.from(beat) + (spread * i) / (COINS - 1);
  return {
    tick: () => {
      coins.forEach((coin, i) => {
        const k = clamp01((c.ms - leaves(i)) / FLIGHT_MS);
        coin.show(k > 0 && k < 1);
        if (k <= 0 || k >= 1) return;
        const a = from.at();
        const b = to.at();
        const off = ((i * 7) % 5) / 5 - 0.4;
        const at = thrown(a, { x: b.x + off * 0.14, y: b.y - off * 0.14, z: b.z + off * 5 }, smooth(k) * 0.6 + k * 0.4, arc + off * 12);
        // Seen edge on and face on by turns as it spins.
        const spin = Math.cos(k * Math.PI * 5 + i);
        const size = lerp(from.size, to.size, k);
        coin.put(at, lerp(from.depth, to.depth, easeIn(k)) + i * 0.001);
        const unit = (9 * S) / coin.node.width;
        coin.node.setScale(unit * size * Math.max(0.16, Math.abs(spin)), unit * size).setRotation(off * 0.5).setAlpha(1);
      });
    },
    cues: Array.from({ length: 5 }, (_, i) => ({ at: leaves(i * 3) + FLIGHT_MS * 0.86, run: () => {
      stage.sfx('coins');
      stage.sparkle(to.at(), COLORS.gold, 5, 0.5);
    } })),
  };
}

// How far a vault's wheel is turned and its door stands open, as the script spins it, swings it out and shuts it again.
function vaultSwing(c: Clock): { readonly turn: number; readonly open: number } {
  const [opening, shut] = [c.t('open'), c.t('shut')];
  return {
    turn: (smooth(part(opening, 0, 0.6)) - smooth(part(shut, 0.5, 1))) * Math.PI * 1.5,
    open: smooth(part(opening, 0.5, 1)) * (1 - smooth(part(shut, 0, 0.45))),
  };
}

/** Sats into the Mint's vault, out of it into a purse, or out of it straight onto a hardware wallet. */
export function vaultAct(stage: Stage, c: Clock, place: Place, set: RoomSet, door: Furniture, teller: Npc | null, done: () => void): Act {
  const into = c.script === 'vault';
  const device = c.script === 'withdraw' ? stage.prop((g) => { drawWallet(g, 0); }) : null;
  const light = stage.glow(COLORS.gold);
  const mouth = set.on(door, 0.56, 0.1, 50);
  const depth = set.depth(door);
  const inside: End = { at: () => mouth, size: 0.5, depth: depth + 0.5 };
  const purse: End = { at: () => ({ ...stage.hand(), z: stage.hand().z + 3 }), size: 1, depth: stage.depth + 2 };
  const coins = into ? stream(stage, c, 'stream', purse, inside, 44) : stream(stage, c, 'stream', inside, purse, 44);
  let last = '';
  let glow = -1;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const opening = c.t('open');
      const shut = c.t('shut');
      const { turn, open } = vaultSwing(c);
      const key = `${turn.toFixed(2)}|${open.toFixed(2)}`;
      if (key !== last) {
        last = key;
        set.redraw(door, { open, turn });
      }
      light.put({ ...mouth, z: mouth.z }, depth + 0.4).look(0, 8 + Math.sin(c.ms / 90) * 0.4, 0.16 * open).show(open > 0.02);
      coins.tick();
      if (device !== null) {
        const held = part(opening, 0.3, 0.6) * (1 - part(shut, 0.75, 1));
        const on = Math.round(part(c.t('stream'), 0.2, 1) * 8) / 8;
        if (on !== glow) {
          glow = on;
          drawWallet(device.node, on);
        }
        const h = stage.figure.hand('near');
        device.pin(h.x, h.y + 5 * S, stage.depth - 0.3).look(0, easeBack(held)).show(held > 0.02);
      }
      if (teller === null) return;
      const busy = c.t('stream');
      const point = track(c.ms, [[c.from('open'), 0], [c.at('open', 0.5), 1], [c.at('shut', 0.4), 1], [c.at('shut', 0.9), 0]]);
      if (point > 0.04) teller.act({ facing: 1, back: opening < 0.95 && busy <= 0, near: { x: 12 + 8 * point, y: -16 - 20 * point, sign: 'open', wobble: Math.sin(c.ms / 160) * 0.12 }, face: { face: 'happy', blink: false, talk: false } });
    },
    cues: [
      { at: c.at('open', 0.02), run: () => { stage.sfx('wheel'); } },
      { at: c.at('open', 0.56), run: () => { stage.sfx('creak'); } },
      ...coins.cues,
      { at: c.at('shut', 0.44), must: true, run: () => {
        stage.sfx('thud');
        done();
      } },
      { at: c.at('shut', 0.5), run: () => { stage.sfx('wheel'); } },
    ],
    end: () => {
      set.redraw(door, {});
    },
  };
}

/** Sats saved onto the hardware wallet on the desk at home, or brought back from it to spend. */
export function walletAct(stage: Stage, c: Clock, place: Place, set: RoomSet, desk: Furniture, done: () => void): Act {
  const saving = c.script === 'save';
  const top = set.on(desk, 0.3, 0.62, 33);
  const depth = set.depth(desk);
  const device = stage.prop((g) => { drawWallet(g, 0); });
  const halo = stage.glow(JADE);
  const lock = stage.prop((g) => { drawPadlock(g, 1); }, true);
  const slot: End = { at: () => ({ ...top, z: top.z + 13 }), size: 0.35, depth: depth + 1.4 };
  const purse: End = { at: () => ({ ...stage.hand(), z: stage.hand().z + 3 }), size: 0.9, depth: stage.depth + 2 };
  const coins = saving ? stream(stage, c, 'stream', purse, slot, 26) : stream(stage, c, 'stream', slot, purse, 26);
  let drawn = '';
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const reach = c.t('reach');
      const flow = c.t('stream');
      const shut = c.t('lock');
      const glow = Math.max(0.25 * part(reach, 0.5, 1), flow > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(c.ms / 90)) : 0) * (1 - part(shut, 0.8, 1));
      const closing = easeIn(part(shut, 0.26, 0.42));
      const key = `${String(Math.round(glow * 10))}|${String(Math.round(closing * 10))}`;
      if (key !== drawn) {
        drawn = key;
        drawWallet(device.node, Math.round(glow * 10) / 10);
        drawPadlock(lock.node, saving ? 1 - closing : closing);
      }
      const knock = flow > 0 && flow < 1 ? Math.abs(Math.sin(c.ms / 75)) * 0.06 : 0;
      device.put(top, depth + 1.5).look(0, easeBack(part(reach, 0, 0.5)) * (1 + knock) * (1 - part(shut, 0.86, 1))).show(shut < 0.99);
      halo.put({ ...top, z: top.z + 10 }, depth + 1.2).look(0, 3 + hump(shut) * 2, 0.45 * glow).show(glow > 0.02);
      const on = part(shut, 0, 0.2);
      lock.put({ ...top, z: top.z + 30 }, 1).look(0, easeBack(on), 1 - part(shut, 0.8, 1)).show(on > 0);
      coins.tick();
    },
    cues: [
      { at: c.at('reach', 0.3), run: () => { stage.sfx('beep'); } },
      ...coins.cues,
      { at: c.at('lock', 0.4), must: true, run: () => {
        stage.sfx('lock');
        stage.sparkle({ ...top, z: top.z + 28 }, saving ? JADE : COLORS.gold, 12, 0.6);
        done();
      } },
    ],
  };
}

/** Emptying a pocket at the vault's gate on the street: the wheel spins, the door swings out and the coins go in. `depth` is the gate's. */
export function streetVaultAct(stage: Stage, c: Clock, place: Place, depth: number, done: () => void): Act {
  const gate = stage.prop();
  const light = stage.glow(COLORS.gold);
  const purse: End = { at: () => ({ ...stage.hand(), z: stage.hand().z + 3 }), size: 1, depth: stage.depth + 2 };
  const coins = stream(stage, c, 'stream', purse, { at: () => VAULT_MOUTH, size: 0.5, depth: depth + 0.2 }, 40);
  let last = '';
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const { turn, open } = vaultSwing(c);
      const key = `${turn.toFixed(2)}|${open.toFixed(2)}`;
      if (key !== last) {
        last = key;
        gate.node.clear();
        drawVaultDoor(gate.node, open, turn);
      }
      gate.pin(0, 0, depth).show(true);
      light.put(VAULT_MOUTH, depth + 0.1).look(0, 10 + Math.sin(c.ms / 90) * 0.5, 0.26 * open).show(open > 0.02);
      coins.tick();
    },
    cues: [
      { at: c.at('open', 0.02), run: () => { stage.sfx('wheel'); } },
      { at: c.at('open', 0.56), run: () => { stage.sfx('creak'); } },
      ...coins.cues,
      { at: c.at('shut', 0.44), must: true, run: () => {
        stage.sfx('thud');
        stage.sparkle(VAULT_MOUTH, COLORS.gold, 18, 0.8);
        stage.ring(VAULT_GATE, COLORS.gold, 1.2, 700);
        done();
      } },
      { at: c.at('shut', 0.5), run: () => { stage.sfx('wheel'); } },
    ],
  };
}
