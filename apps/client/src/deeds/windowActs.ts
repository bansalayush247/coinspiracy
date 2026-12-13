// Things with a window to them, acted out round it: a book off the shelf, a notice off its pin, the wardrobe's doors, the
// TV, a coin in an arcade cabinet, a trading terminal, and a friend to talk to. Each starts, waits while the window is
// open, and is put back afterwards.
import type { Furniture } from '@byzantine-council/shared/city';
import { ART_SCALE } from '../game/iso.js';
import { COLORS } from '../game/palette.js';
import type { Act } from './act.js';
import { easeBack, hump, lerp, part, smooth, track, type Clock } from './clock.js';
import { drawBook, drawNotice, drawRemote } from './goods.js';
import { stroke } from './ink.js';
import type { Npc } from './npc.js';
import { pageTurn, poseOf, type Place } from './poses.js';
import type { RoomSet } from './roomActs.js';
import { thrown, type Stage } from './stage.js';

const S = ART_SCALE;
const COVERS = [0x8a2f3a, 0x2f5a7a, 0x3f6a3a, 0x5a3a6a, 0xa8603a] as const;

/** A book: taken down, opened, read a page at a time, and put back. */
export function readAct(stage: Stage, c: Clock, place: Place, set: RoomSet, shelf: Furniture): Act {
  const cover = COVERS[(shelf.c * 3 + shelf.r) % COVERS.length] ?? COVERS[0];
  const book = stage.prop((g) => { drawBook(g, cover, 0); });
  const home = set.on(shelf, 0.5, 0.7, 50);
  const depth = set.depth(shelf);
  let drawn = '';
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const reach = c.t('reach');
      const close = c.t('close');
      const open = smooth(part(c.t('open'), 0.2, 1)) * (1 - smooth(part(close, 0, 0.3)));
      const turn = pageTurn(c.t('reading'));
      const key = `${String(Math.round(open * 12))}|${String(Math.round(turn * 20))}`;
      if (key !== drawn) {
        drawn = key;
        drawBook(book.node, cover, Math.round(open * 12) / 12, turn);
      }
      const near = stage.figure.hand('near');
      const far = stage.figure.hand('far');
      const back = stage.figure.pose.back;
      if (reach < 1 || close > 0.3) {
        const k = reach < 1 ? smooth(part(reach, 0.3, 0.95)) : 1 - smooth(part(close, 0.3, 0.8));
        const hand = stage.place({ x: near.x, y: near.y + 5 * S });
        // Slides out of the row first, then comes over to the hand.
        book.put(thrown({ ...home, z: home.z + 2 * hump(part(reach, 0.1, 0.3)) }, hand, k, 7), k > 0.5 && !back ? stage.depth + 1 : depth + 1.5).look(0.16 * hump(k), reach < 1 ? easeBack(part(reach, 0.08, 0.3)) : 1).show(reach > 0.08 && close < 0.82);
        return;
      }
      const mid = open > 0.5 && !back ? { x: (near.x + far.x) / 2, y: (near.y + far.y) / 2 } : near;
      const x = turn > 0 && turn < 1 ? far.x + stage.figure.pose.facing * 9 * S : mid.x;
      const y = turn > 0 && turn < 1 ? far.y : mid.y;
      book.pin(x, y + 6 * S, back ? stage.depth - 0.4 : stage.depth + 0.8).look(0, 1).show(true);
    },
    cues: [
      { at: c.at('reach', 0.12), run: () => { stage.sfx('cloth'); } },
      { at: c.at('open', 0.3), run: () => { stage.sfx('page'); } },
      { at: c.at('reading', 0.64), run: () => { stage.sfx('page'); } },
      { at: c.at('close', 0.1), run: () => { stage.sfx('clink'); } },
    ],
  };
}

/** A notice lifted off its pin to be read and let fall back. */
export function noticeAct(stage: Stage, c: Clock, place: Place, set: RoomSet, board: Furniture): Act {
  const note = stage.prop((g) => { drawNotice(g, 0xfff4c8, 0); });
  const pin = set.on(board, 0.5, 0.24, 50);
  const depth = set.depth(board);
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const up = easeBack(c.t('lean')) * (1 - smooth(c.t('back')));
      drawNotice(note.node, 0xfff4c8, Math.sin(c.ms / 210) * 0.9);
      note.put({ ...pin, z: pin.z + 4 * up }, depth + 2).look(Math.sin(c.ms / 330) * 0.06 - 0.04, lerp(0.6, 1.25, up), Math.min(1, up * 2)).show(up > 0.02);
    },
    cues: [{ at: c.at('lean', 0.2), run: () => { stage.sfx('paper'); } }, { at: c.at('back', 0.1), run: () => { stage.sfx('paper'); } }],
  };
}

/** The wardrobe's doors swinging open, and shut again behind a change of clothes. */
export function dressAct(stage: Stage, c: Clock, place: Place, set: RoomSet, wardrobe: Furniture): Act {
  const glow = stage.glow(0xffe0b0);
  const inside = set.on(wardrobe, 0.5, 0.5, 46);
  const before = JSON.stringify(stage.figure.wearing);
  let last = -1;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const open = Math.round(easeBack(part(c.t('open'), 0.25, 1)) * (1 - smooth(part(c.t('shut'), 0.1, 0.8))) * 40) / 40;
      if (open !== last) {
        last = open;
        set.redraw(wardrobe, { open });
      }
      glow.put(inside, set.depth(wardrobe) + 0.5).look(0, 7, 0.14 * open).show(open > 0.05);
    },
    cues: [
      { at: c.at('open', 0.2), run: () => { stage.sfx('creak'); } },
      { at: c.at('shut', 0.02), run: () => {
        if (JSON.stringify(stage.figure.wearing) === before) return;
        stage.sfx('shine');
        stage.sparkle({ ...stage.head, z: 34 }, COLORS.gold, 18);
        stage.ring(stage.home, COLORS.gold, 1.2, 520);
      } },
      { at: c.at('shut', 0.72), run: () => { stage.sfx('thud'); } },
    ],
    end: () => {
      set.redraw(wardrobe, {});
    },
  };
}

// The light of a screen that is showing something: never still, now and then a cut to another scene.
const flicker = (ms: number): number => 0.85 + 0.12 * Math.sin(ms / 170) + 0.14 * Math.sin(ms / 61) + (Math.floor(ms / 900) % 3) * 0.12;

/** The TV woken with the remote, flickering while it is watched and left on afterwards. */
export function watchAct(stage: Stage, c: Clock, place: Place, set: RoomSet, tv: Furniture): Act {
  const remote = stage.prop((g) => { drawRemote(g, false); });
  const signal = stage.prop();
  let last = -1;
  let pressed = false;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const point = c.t('point');
      const on = part(point, 0.55, 0.6);
      const flash = hump(part(point, 0.55, 0.95)) * 0.9;
      const glow = Math.round((on > 0 ? flicker(c.ms) + flash : 1 - part(point, 0.1, 0.4)) * 12) / 12;
      if (glow !== last) {
        last = glow;
        set.redraw(tv, { glow });
      }
      const press = point > 0.5 && point < 0.75;
      if (press !== pressed) {
        pressed = press;
        drawRemote(remote.node, press);
      }
      const h = stage.figure.hand('near');
      const held = point < 1;
      const { facing, back } = stage.figure.pose;
      remote.pin(h.x, h.y - 2 * S, back ? stage.depth - 0.3 : stage.depth + 1).look(facing > 0 ? Math.PI + 0.46 : 0.46, held ? 1 : 0.01).show(held && point > 0.12);
      const g = signal.node;
      g.clear();
      signal.pin(h.x, h.y - 4 * S, stage.depth - 0.2).show(press);
      for (let i = 0; i < 3; i++) {
        const t = ((c.ms / 340 + i / 3) % 1) * 22 + 6;
        const a = facing > 0 ? -0.46 : Math.PI + 0.46;
        const arc = Array.from({ length: 5 }, (_, k) => [Math.cos(a + (k / 4 - 0.5) * 0.9) * t, Math.sin(a + (k / 4 - 0.5) * 0.9) * t] as const);
        stroke(g, 0xff9a8a, 1.2, arc, 1 - t / 30);
      }
    },
    cues: [{ at: c.at('point', 0.55), run: () => { stage.sfx('tvOn'); } }],
    end: () => {
      set.redraw(tv, {});
    },
  };
}

/** A coin in the slot, and an arcade cabinet that flashes for as long as it is played. */
export function playAct(stage: Stage, c: Clock, place: Place, set: RoomSet, cabinet: Furniture): Act {
  const coin = stage.coin(8);
  const slot = set.on(cabinet, 0.42, 0.82, 23);
  const depth = set.depth(cabinet);
  let last = -1;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const t = c.t('coin');
      const k = part(t, 0.34, 0.66);
      coin.put(thrown(stage.hand(), slot, smooth(k), 9), k > 0.4 ? depth + 1 : stage.depth - 0.3);
      const unit = (8 * S) / coin.node.width;
      coin.node.setScale(unit * Math.max(0.2, Math.abs(Math.cos(k * 9))), unit).setAlpha(1).setVisible(t > 0.14 && k < 1);
      const flash = c.t('off') > 0 ? 0 : t < 1 ? hump(part(t, 0.66, 1)) : 0.35 + 0.35 * Math.abs(Math.sin(c.ms / 130)) + (Math.floor(c.ms / 260) % 4 === 0 ? 0.25 : 0);
      const step = Math.round(flash * 10) / 10;
      if (step !== last) {
        last = step;
        set.redraw(cabinet, { glow: step });
      }
    },
    cues: [
      { at: c.at('coin', 0.66), run: () => {
        stage.sfx('coin');
        stage.sparkle(slot, COLORS.gold, 8, 0.5);
      } },
      { at: c.at('coin', 0.86), run: () => { stage.sfx('arcade'); } },
    ],
    end: () => {
      set.redraw(cabinet, {});
    },
  };
}

/** Fingers on the keys of a trading terminal, its screen lighting them up. */
export function tradeAct(stage: Stage, c: Clock, place: Place, set: RoomSet, desk: Furniture): Act {
  const screen = stage.glow(0x7fd0ff);
  const at = set.on(desk, 0.62, 0.6, 52);
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const on = smooth(c.t('type')) * (1 - smooth(c.t('off')));
      screen.put(at, set.depth(desk) + 0.5).look(0, 5 + Math.sin(c.ms / 140) * 0.3, (0.24 + 0.08 * Math.sin(c.ms / 90)) * on).show(on > 0.02);
    },
    cues: [0.1, 0.35, 0.6, 0.85].map((t) => ({ at: c.at('type', t), run: () => { stage.sfx('key'); } })),
  };
}

/** A wave hello, a chat with both of them talking in turn, and a wave goodbye. */
export function chatAct(stage: Stage, c: Clock, place: Place, friend: Npc | null): Act {
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      if (friend === null) return;
      const bye = c.t('bye');
      const wave = Math.max(c.t('wave') < 1 ? track(c.t('wave'), [[0.1, 0], [0.35, 1], [0.85, 1], [1, 0]]) : 0, track(bye, [[0.1, 0], [0.35, 1], [0.8, 1], [1, 0]]));
      const t = c.t('chatting');
      const talk = bye > 0 ? 0 : hump(part(t, 0.04, 0.46));
      friend.act({
        rot: Math.sin(t * Math.PI * 4) * 0.025,
        near: wave > 0.05 ? { x: 13 + 9 * wave, y: -14 - 34 * wave, sign: 'open', wobble: Math.sin(c.ms / 75) * 0.5 * wave } : talk > 0.05 ? { x: 12 + 6 * talk, y: -14 - 14 * talk, sign: 'open', wobble: Math.sin(c.ms / 150) * 0.25 } : null,
        face: { face: 'happy', blink: c.ms % 2600 < 120, talk: talk > 0.15 && Math.sin(c.ms / 75) > 0 },
      });
    },
    cues: [],
  };
}
