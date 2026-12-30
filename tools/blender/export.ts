// Writes the city's buildings, as the street view stands them up, to files that tools/blender/city.py renders:
//   npx tsx --conditions=source --import ./tools/blender/noPhaser.ts tools/blender/export.ts FOLDER [seed ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CITY_BUILDINGS, type CityBuilding } from '@byzantine-council/shared/city';
import { gatehouseParts } from '../../apps/client/src/city/gatehouseArt.js';
import { lotPartName } from '../../apps/client/src/city/gullmoorArt.js';
import { drawVaultGate } from '../../apps/client/src/city/vaultGateArt.js';
import { buildingShapes } from '../../apps/client/src/drive/cityMesh.js';
import { SolidPen, type Shape } from '../../apps/client/src/drive/solidPen.js';
import { RoundPen, solidsOf } from './solids.js';

const [folder, ...seeds] = process.argv.slice(2);
if (folder === undefined) throw new Error('usage: export.ts FOLDER [seed ...]');
mkdirSync(folder, { recursive: true });
const wanted = (b: CityBuilding): boolean => b.kind !== 'gatehouse' && (seeds.length === 0 || seeds.includes(String(b.seed)));
// The street view keeps the vault's gate apart, because it opens; the city's picture shows it shut.
const extras = (b: CityBuilding): readonly Shape[] => (b.kind === 'mintHall' ? new SolidPen().draw(drawVaultGate).shapes : []);
for (const b of CITY_BUILDINGS.filter(wanted)) {
  writeFileSync(join(folder, `${String(b.seed)}.json`), JSON.stringify({ seed: b.seed, kind: b.kind, box: b.box, shapes: solidsOf([...buildingShapes(b), ...extras(b)]) }));
}
// People walk between the parts of the gatehouse lot, so each is a picture of its own, with the shadow it throws.
for (const b of CITY_BUILDINGS.filter((x) => x.kind === 'gatehouse')) {
  for (const [i, { draw }] of gatehouseParts(b.box).entries()) {
    const name = lotPartName(i);
    if (seeds.length > 0 && !seeds.includes(name)) continue;
    writeFileSync(join(folder, `${name}.json`), JSON.stringify({ seed: b.seed * 10 + i, kind: b.kind, box: b.box, shaded: true, shapes: solidsOf(new RoundPen().draw(draw).shapes) }));
  }
}
