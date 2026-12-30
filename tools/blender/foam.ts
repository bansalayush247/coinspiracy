// Paints the game's sheet of foam, wave crests, sun glitter and smoke and writes its bare pixels for tools/blender/foam.py:
//   npx tsx --conditions=source tools/blender/foam.ts FILE
import { writeFileSync } from 'node:fs';
import { paintFoamSheet } from '../../apps/client/src/game/foamPaint.js';

const [file] = process.argv.slice(2);
if (file === undefined) throw new Error('usage: foam.ts FILE');
writeFileSync(file, paintFoamSheet());
