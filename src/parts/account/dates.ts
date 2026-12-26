import { getPref } from '../../live/prefs.ts';
import type { DateChoice } from '../../format.ts';

/** The tags the stock page offers. "loctag" is its name for the choice, so both interfaces agree. The clock and first day are ours and stay in this browser. */
export const tags =
  'af sq ar ar-dz ar-bh ar-eg ar-iq ar-jo ar-kw ar-lb ar-ly ar-ma ar-om ar-qa ar-sa ar-sy ar-tn ar-ae ar-ye an hy as ast az eu bg be bn bs br my ca ch ce zh zh-hk zh-cn zh-sg zh-tw cv co cr hr cs da nl nl-be en en-au en-bz en-ca en-ie en-jm en-nz en-ph en-za en-tt en-gb en-us en-zw eo et fo fa fj fi fr fr-be fr-ca fr-fr fr-lu fr-mc fr-ch fy fur gd gd-ie gl ka de de-at de-de de-li de-lu de-ch el gu ht he hi hu is id iu ga it it-ch ja kn ks kk km ky tlh ko ko-kp ko-kr la lv lt lb mk ms ml mt mi mr mo nv ng ne no nb nn oc or om fa-ir pl pt pt-br pa pa-in pa-pk qu rm ro ro-mo ru ru-mo sz sg sa sc sd si sr sk sl so sb es es-ar es-bo es-cl es-co es-cr es-do es-ec es-sv es-gt es-hn es-mx es-ni es-pa es-py es-pe es-pr es-es es-uy es-ve sx sw sv sv-fi sv-sv ta tt te th tig ts tn tr tk uk hsb ur ve vi vo wa cy xh ji zu'.split(
    ' ',
  );
/** "?locale=en-GB" in the address goes before the person's own choice, as on the stock page. */
const given = new URLSearchParams(location.search).get('locale');
export function chosen(): DateChoice {
  const t = given && /^[\w-]+$/.test(given) ? given : getPref('loctag'),
    c = getPref('_clock'),
    f = getPref('_firstDay');
  return {
    locale: t && t !== '*' ? t : undefined,
    clock: c === '12' || c === '24' ? c : undefined,
    firstDay: /^[0-6]$/.test(f) ? Number(f) : undefined,
  };
}
const special: Record<string, string> = { 'zh-chs': 'zh-Hans', 'zh-cht': 'zh-Hant' };
const names = new Intl.DisplayNames(['en'], { type: 'language', languageDisplay: 'standard' });
export function languageName(tag: string): string {
  try {
    const n = names.of(special[tag] ?? tag);
    return n && n.toLowerCase() !== tag ? n : tag;
  } catch {
    return tag;
  }
}
