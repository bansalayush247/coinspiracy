// What the bar under an act says while it plays, beat by beat.
import type { Deed, Dish } from '@byzantine-council/shared/city';
import { getItem, priceOf } from '@byzantine-council/shared/economy';
import { formatNumber, t, type PlainKey } from '../i18n/index.js';

const COOKING: Readonly<Record<Dish, Readonly<Record<string, PlainKey>>>> = {
  tea: { boil: 'cook.teaPrompt1', swirl: 'cook.teaPrompt2', pour: 'cook.teaPrompt3', sip: 'cook.tea' },
  toast: { fry: 'cook.toastPrompt1', flip: 'cook.toastPrompt2', spread: 'cook.toastPrompt3', bite: 'cook.toast' },
  soup: { simmer: 'cook.soupPrompt1', stir: 'cook.soupPrompt2', ladle: 'cook.soupPrompt3', slurp: 'cook.soup' },
};

const SAID: Readonly<Partial<Record<Deed['deed'], Readonly<Record<string, PlainKey>>>>> = {
  nap: { climb: 'deed.nap', sleep: 'deed.nap', wake: 'deed.nap', rise: 'deed.nap' },
  patchUp: { pulse: 'activity.hospitalPrompt1', wrap: 'activity.hospitalPrompt2', show: 'activity.hospitalPrompt2' },
  candle: { strike: 'activity.chapelPrompt1', light: 'activity.chapelPrompt2', bow: 'activity.chapelPrompt2' },
  diya: { pour: 'activity.diyaPrompt1', light: 'activity.diyaPrompt2', bow: 'activity.diyaPrompt2' },
  breathe: { sit: 'activity.templePrompt1', in: 'activity.templePrompt1', hold: 'activity.templePrompt2', out: 'activity.templePrompt3', rise: 'activity.templePrompt3' },
};

/** What to say through a deed's beats; undefined for one over too soon to need words. */
export function captionOf(deed: Deed): ((beat: string) => string) | undefined {
  if (deed.deed === 'buy' || deed.deed === 'haircut') {
    const name = getItem(deed.item)?.name ?? '';
    const said = deed.deed === 'buy' ? `${name} · ${t('progress.sats', { sats: formatNumber(priceOf(deed.item) ?? 0) })}` : name;
    return () => said;
  }
  const said = deed.deed === 'cook' ? COOKING[deed.dish] : SAID[deed.deed];
  if (said === undefined) return undefined;
  return (beat) => {
    const key = said[beat];
    return key === undefined ? '' : t(key);
  };
}
