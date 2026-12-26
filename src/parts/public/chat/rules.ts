import type { Device } from '../../../data/types.ts';
import type { Msg } from '../../../live/api.ts';
import { can, feature, nodeOf, raw, site } from '../../../live/core.ts';
import { LIVE } from '../../../mode.ts';

/* Kept apart from the window, so pages can ask without loading it. */
export const pushes = (n: Msg) => n.pmt === 1 && feature(2, 2);
/** Whether this account can start a chat with whoever sits at the device. */
export function canChat(d: Device): boolean {
  if (!LIVE) return d.online;
  const n = nodeOf(d.id);
  return n.mtype !== 4 && ((!!((n.conn ?? 0) & 1) && can(d.id, 'remote') && can(d.id, 'chatNotify')) || pushes(n));
}
/** The same for another account, by its raw record. */
export const canChatUser = (u: Msg) =>
  u._id !== raw.me._id && site('users') && (!!raw.online[u._id] || (feature(8, 2) && !!u.webpush));
