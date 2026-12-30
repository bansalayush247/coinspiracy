// Writes the people seen through windows, dressed and posed by the game itself, to a file that tools/blender/behindGlass.py
// renders:
//   npx tsx --conditions=source --import ./tools/blender/noPhaser.ts tools/blender/townsfolk.ts FILE
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { PersonSeen } from '../../apps/client/src/drive/around.js';
import { Figures } from '../../apps/client/src/drive/figure.js';
import { BONE_FLOATS, LOOK_BYTES, LOOK_FLOATS, MOVE_BYTES, STUFFS, bonesAtRest, looksOf, readSculpt, type Sculpt, type SlotLook } from '../../apps/client/src/drive/sculpt.js';
import type { GpuSculpt, Sculpted } from '../../apps/client/src/drive/sculptPass.js';
import type { SculptShelf } from '../../apps/client/src/drive/shelf.js';
import { EVERYDAY_COSTUMES } from '../../apps/client/src/game/costumes.js';
import { NO_WEAR } from '../../apps/client/src/game/guardianArt.js';
import { robeColors } from '../../apps/client/src/game/wear.js';

const [file] = process.argv.slice(2);
if (file === undefined) throw new Error('usage: townsfolk.ts FILE');

const SCULPTS = join(import.meta.dirname, '../../apps/client/src/art/sculpts');
// Who is seen: a costume, the seat whose robe they wear, and the way they look, in degrees off the window.
const CROWD = [[0, 0, 12], [3, 4, -24], [6, 2, 38], [9, 6, -8], [4, 1, 150], [7, 5, 20], [10, 3, -140], [2, 7, -34]] as const;
// How long they have stood there before the picture, and between two frames of it.
const [STOOD_S, FRAME_S] = [1.2, 1 / 30];

const models = new Map<string, Sculpt>();
const modelOf = (name: string): Sculpt => {
  const known = models.get(name) ?? readSculpt(new Uint8Array(gunzipSync(readFileSync(join(SCULPTS, `${name}.bin`)))).buffer);
  models.set(name, known);
  return known;
};
// A shelf that has every model at once, handing out the model itself where the game has its place on the graphics card.
const shelf = {
  get: (name: string) => {
    const model = modelOf(name);
    return { sculpt: model as unknown as GpuSculpt, slots: model.slots, bones: model.bones, frames: model.frames, since: 0 };
  },
  looks: (model: { readonly slots: readonly string[] }, _: string, make: () => Readonly<Record<string, SlotLook>>) => looksOf(model.slots, make()),
} as unknown as SculptShelf;

interface Part {
  readonly points: number[];
  readonly faces: number[];
  /** Each face's slot. */
  readonly slots: number[];
  readonly looks: readonly { readonly color: number; readonly stuff: string; readonly metal: number; readonly glow: number }[];
}

// A model's points where the street's shader would put them, about where the person stands and with the window towards -y.
function partOf({ sculpt, x, y, z, heading, scale, looks, frame = [0, 0, 0], bones = bonesAtRest() }: Sculpted): Part {
  const [level] = (sculpt as unknown as Sculpt).levels;
  const { step } = sculpt as unknown as Sculpt;
  if (level === undefined) throw new Error('a model without levels');
  const { vertices, moves, looks: marks, indices } = level;
  const places = new Int16Array(moves.buffer, moves.byteOffset, moves.byteLength / 2);
  const [a, b, share] = frame;
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const points: number[] = [];
  for (let i = 0; i < vertices; i++) {
    const p = [0, 1, 2].map((k) => {
      const [from = 0, to = 0] = [places[(a * vertices + i) * (MOVE_BYTES / 2) + k], places[(b * vertices + i) * (MOVE_BYTES / 2) + k]];
      return (from + (to - from) * share) * step;
    });
    const on = (bone: number): number[] => [0, 1, 2].map((k) => {
      const at = bone * BONE_FLOATS + k * 4;
      return (bones[at] ?? 0) * (p[0] ?? 0) + (bones[at + 1] ?? 0) * (p[1] ?? 0) + (bones[at + 2] ?? 0) * (p[2] ?? 0) + (bones[at + 3] ?? 0);
    });
    const [one, two, part] = [on(marks[i * LOOK_BYTES + 2] ?? 0), on(marks[i * LOOK_BYTES + 3] ?? 0), (marks[i * LOOK_BYTES + 4] ?? 0) / 255];
    const [u = 0, v = 0, w = 0] = one.map((n, k) => n + ((two[k] ?? 0) - n) * part);
    const [gx, gy] = [x + (u * c - v * s) * scale, y + (u * s + v * c) * scale];
    // The game's y runs to the viewer's right when they look back along x, towards somebody facing them.
    points.push(gy, -gx, z + w * scale);
  }
  const faces: number[] = [];
  const slots: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [f = 0, g = 0, h = 0] = indices.subarray(i, i + 3);
    faces.push(f, g, h);
    slots.push(marks[f * LOOK_BYTES] ?? 0);
  }
  const names = Object.keys(STUFFS);
  const colour = (i: number): number => [0, 1, 2].reduce((sum, k) => (sum << 8) | Math.round((looks[i * LOOK_FLOATS + k] ?? 0) * 255), 0);
  const count = (sculpt as unknown as Sculpt).slots.length;
  return { points, faces, slots, looks: Array.from({ length: count }, (_, i) => ({ color: colour(i), stuff: names[looks[i * LOOK_FLOATS + 3] ?? 0] ?? 'plain', metal: looks[i * LOOK_FLOATS + 5] ?? 0, glow: looks[i * LOOK_FLOATS + 6] ?? 0 })) };
}

const crowd = CROWD.map(([costume, seat, degrees], i) => {
  const figures = new Figures(shelf);
  const person: PersonSeen = { who: {}, self: `window ${String(i)}`, x: 0, y: 0, look: { robe: robeColors(seat, NO_WEAR), wear: NO_WEAR, costume: EVERYDAY_COSTUMES[costume] ?? null }, hop: 0, down: false, name: null, accent: '#fff' };
  let out: Sculpted[] = [];
  for (let t = 0; t <= STOOD_S; t += FRAME_S) {
    out = [];
    figures.add(out, person, { eye: { x: 3, y: 0, heading: Math.PI }, seconds: 1000 + t, floor: 0, solid: 1, calm: true });
  }
  const turn = (degrees * Math.PI) / 180;
  const facing = out[0]?.heading ?? 0;
  const [c, s] = [Math.cos(turn - facing), Math.sin(turn - facing)];
  return out.map((one) => partOf({ ...one, x: one.x * c - one.y * s, y: one.x * s + one.y * c, heading: one.heading + turn - facing }));
});
writeFileSync(file, JSON.stringify(crowd));
