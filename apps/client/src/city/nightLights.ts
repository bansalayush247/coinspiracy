// A story night over Port Concord: the city sinks into deep blue, every street lamp, bridge lantern, jetty lamp,
// mole beacon and vault lantern throws a warm pool and glows at its head, and a faint light around your guardian keeps
// the way ahead readable.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { tileAt } from '@byzantine-council/shared';
import { CITY_HEIGHT, CITY_MAP, CITY_WIDTH } from '@byzantine-council/shared/city';
import { bridgeLanterns } from '../game/bridgeArt.js';
import { ART_SCALE, worldToScreen } from '../game/iso.js';
import { isCityBridgeRailExcluded, isSeafrontDeck, seafrontColumn } from './citySeafront.js';
import { dockOwns } from './docksArt.js';
import { tipOwns } from './gullmoorArt.js';
import { harbourLamps } from './quayArt.js';
import { vaultLanterns } from './vaultGateArt.js';

const NIGHT = 0x0b1530;
// The darkest night an act uses; lamps shine at full strength there and fade out towards dawn.
const DEEPEST = 0.55;
const LAMP_WARM = 0xffb45e;
const BULB = 0xffe7b8;
const AROUND_ME = 0xa9c2ff;
// One tile across, on screen, at ART_SCALE 1; the 'fx-pool' texture is 256 pixels wide.
const TILE_PX = 64;
const CULL_MARGIN = 320;
// How far out from its pole, on screen, a street lamp's head hangs over the road.
const HEAD_REACH = 22;
const HEAD_HEIGHT = 107;

export type NightLampKind = 'street' | 'bridge' | 'pier' | 'jetty' | 'mole' | 'vault';

/** A lamp lit on story nights, in screen world pixels (`foot` on the ground or deck, `head` at the flame). */
export interface NightLamp {
  readonly kind: NightLampKind;
  readonly foot: Vec2;
  readonly head: Vec2;
  readonly poolColor: number;
  readonly bulbColor: number;
  readonly poolTiles: number;
  readonly bulbScale: number;
  /** True when the surface beneath the lamp belongs to `#entities` (jetties, moles, vault plinth) rather than `#ground`. */
  readonly overEntity: boolean;
}

let lampsCache: readonly NightLamp[] | null = null;

const screenAt = (x: number, y: number, zPx = 0): Vec2 => {
  const s = worldToScreen(x, y);
  return { x: s.x, y: s.y - zPx * ART_SCALE };
};

/** Every outdoor lamp lit across Port Concord on story nights; built once, the map never changes. */
export function cityNightLamps(): readonly NightLamp[] {
  if (lampsCache !== null) return lampsCache;
  const out: NightLamp[] = [];
  for (let r = 0; r < CITY_HEIGHT; r++) {
    for (let c = 0; c < CITY_WIDTH; c++) {
      if (tipOwns(c, r) || dockOwns(c, r)) continue;
      const t = tileAt(CITY_MAP, c, r);
      if (t === 'L') {
        const base = worldToScreen(c + 0.5, r + 0.5);
        const x = base.x + HEAD_REACH * ART_SCALE;
        out.push({
          kind: 'street',
          foot: { x, y: base.y },
          head: { x, y: base.y - HEAD_HEIGHT * ART_SCALE },
          poolColor: LAMP_WARM,
          bulbColor: BULB,
          poolTiles: 3.4,
          bulbScale: 1.4,
          overEntity: false,
        });
      } else if (t === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true)) {
        for (const { x, y, z, road } of bridgeLanterns(CITY_MAP, c, r, isCityBridgeRailExcluded)) {
          out.push({
            kind: road ? 'bridge' : 'pier',
            foot: screenAt(x, y),
            head: screenAt(x, y, z),
            poolColor: LAMP_WARM,
            bulbColor: BULB,
            poolTiles: road ? 2.8 : 2.5,
            bulbScale: road ? 1.15 : 1.05,
            overEntity: false,
          });
        }
      }
    }
  }
  for (const lamp of harbourLamps()) {
    out.push({
      kind: lamp.kind,
      foot: screenAt(lamp.foot[0], lamp.foot[1]),
      head: screenAt(lamp.head[0], lamp.head[1], lamp.head[2]),
      poolColor: lamp.color,
      bulbColor: lamp.bulb,
      poolTiles: lamp.kind === 'jetty' ? 2.9 : 2.4,
      bulbScale: lamp.kind === 'jetty' ? 1.2 : 1.05,
      overEntity: true,
    });
  }
  for (const { x, y, z } of vaultLanterns()) {
    out.push({
      kind: 'vault',
      foot: screenAt(x, y),
      head: screenAt(x, y, z),
      poolColor: LAMP_WARM,
      bulbColor: BULB,
      poolTiles: 2.2,
      bulbScale: 1.0,
      overEntity: true,
    });
  }
  lampsCache = out;
  return out;
}

export class NightLights {
  readonly #night: Phaser.GameObjects.Rectangle;
  readonly #pools: Phaser.GameObjects.Image[] = [];
  readonly #bulbs: Phaser.GameObjects.Image[] = [];
  readonly #me: Phaser.GameObjects.Image;
  #dark = DEEPEST;

  // Ground-level pools sit at `groundDepth` under buildings and the night tint; pools over entity decks (`drawQuays`
  // jetties/moles and the vault plinth) sit just above the night tint in ADD blend so the planks are still lit, and
  // bulbs glow over the night at `skyDepth + 0.5`.
  constructor(private readonly scene: Phaser.Scene, private readonly groundDepth: number, private readonly skyDepth: number) {
    this.#night = scene.add.rectangle(0, 0, 10, 10, NIGHT, DEEPEST).setOrigin(0).setDepth(skyDepth);
    this.#me = this.#light('fx-pool', AROUND_ME, groundDepth).setScale((3.4 * TILE_PX * ART_SCALE) / 256);
  }

  /** How dark the night lies: deep at night, a thin blue haze for dawn and morning scenes. */
  setDark(alpha: number): void {
    this.#dark = alpha;
    this.#night.setFillStyle(NIGHT, alpha);
  }

  /** Lights the lamps in view and the ground around `me`, as strong as the night is dark. */
  update(me: Vec2 | null): void {
    const view = this.scene.cameras.main.worldView;
    this.#night.setPosition(view.x - 400, view.y - 400).setSize(view.width + 800, view.height + 800);
    const strength = Math.min(1, this.#dark / DEEPEST);
    let used = 0;
    if (strength > 0.05) {
      for (const lamp of cityNightLamps()) {
        const { foot, head } = lamp;
        if (foot.x < view.x - CULL_MARGIN || foot.x > view.right + CULL_MARGIN || foot.y < view.y - CULL_MARGIN || foot.y > view.bottom + CULL_MARGIN) continue;
        this.#pool(used)
          .setPosition(foot.x, foot.y)
          .setTint(lamp.poolColor)
          .setScale((lamp.poolTiles * TILE_PX * ART_SCALE) / 256)
          .setDepth(lamp.overEntity ? this.skyDepth + 0.2 : this.groundDepth)
          .setAlpha((lamp.overEntity ? 0.34 : 0.75) * strength)
          .setVisible(true);
        this.#bulb(used)
          .setPosition(head.x, head.y)
          .setTint(lamp.bulbColor)
          .setScale(lamp.bulbScale * ART_SCALE)
          .setAlpha(0.55 * strength)
          .setVisible(true);
        used++;
      }
    }
    for (let i = used; i < this.#pools.length; i++) {
      this.#pools[i]?.setVisible(false);
      this.#bulbs[i]?.setVisible(false);
    }
    if (me === null || strength <= 0.05) {
      this.#me.setVisible(false);
      return;
    }
    const s = worldToScreen(me.x, me.y);
    this.#me.setPosition(s.x, s.y).setAlpha(0.3 * strength).setVisible(true);
  }

  #light(texture: string, tint: number, depth: number): Phaser.GameObjects.Image {
    return this.scene.add.image(0, 0, texture).setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setVisible(false);
  }

  #pool(i: number): Phaser.GameObjects.Image {
    let p = this.#pools[i];
    if (p === undefined) {
      p = this.#light('fx-pool', LAMP_WARM, this.groundDepth);
      this.#pools.push(p);
    }
    return p;
  }

  #bulb(i: number): Phaser.GameObjects.Image {
    let b = this.#bulbs[i];
    if (b === undefined) {
      b = this.#light('fx-dot', BULB, this.skyDepth + 0.5);
      this.#bulbs.push(b);
    }
    return b;
  }

  destroy(): void {
    this.#night.destroy();
    this.#me.destroy();
    for (const p of this.#pools) p.destroy();
    for (const b of this.#bulbs) b.destroy();
  }
}
