import { useRaw } from '../../live/core.ts';
import { getPref, savePrefs, setPref } from '../../live/prefs.ts';
import { LIVE } from '../../mode.ts';
import { phrases, type Phrase } from '../../viewers/keys.ts';
import { ownTexts } from './sample.ts';

/* Short texts to type on a remote desktop. This is the list behind "Saved text" in the desktop viewer and in the stock page: the server keeps it with the account, as "deskStrings". */
export type Text = Phrase;
/** What the stock page allows for a name and a text, and what the server takes for all of them. More than that it drops without a word. */
export const NAME = 32,
  LONG = 256,
  ROOM = 10000;
if (!LIVE && !phrases().length) setPref('deskStrings', JSON.stringify(ownTexts));
export const texts = (): Text[] => phrases();
export const useTexts = (): Text[] => useRaw(texts);
export const room = (list: Text[]) => JSON.stringify(list).length;
/** Fails, and leaves everything as it was, unless the server says it has them. */
export async function saveTexts(list: Text[]) {
  if (room(list) >= ROOM) throw new Error('There is no room for this. Shorten or delete another text first');
  const old = getPref('deskStrings') || null;
  await savePrefs({ deskStrings: JSON.stringify(list) }).catch((e: Error) => {
    setPref('deskStrings', old);
    throw e;
  });
}
