import { feature, raw } from '../../live/core.ts';

/* Which second steps the signed-in account has. The bits are MeshCentral's own. */
export type StepId = 'app' | 'keys' | 'email' | 'phone' | 'messaging' | 'push' | 'duo';
export function stepsOn(): StepId[] {
  const me = raw.me;
  return [
    ...(me.otpsecret === 1 ? ['app' as const] : []),
    ...(me.otphkeys > 0 ? ['keys' as const] : []),
    ...(feature(0x00800000) && me.otpekey === 1 ? ['email' as const] : []),
    ...(feature(0x02000000) && feature(0x04000000) && me.phone != null ? ['phone' as const] : []),
    ...(feature(0x02000000, 2) && feature(0x04000000, 2) && me.msghandle != null ? ['messaging' as const] : []),
    ...(me.otpdev === 1 ? ['push' as const] : []),
    ...(me.otpduo === 1 ? ['duo' as const] : []),
  ];
}
/** The ones that count when signing in: the server skips an email address that is not confirmed, and approving on a phone only comes on top of another step. */
export const stepsThatWork = () =>
  stepsOn().filter(s => s !== 'push' && (s !== 'email' || (raw.me.emailVerified === true && !!raw.me.email)));
/** One step, one key: losing it locks this person out. */
export const singleStep = () => {
  const s = stepsThatWork();
  return s.length === 1 && !(s[0] === 'keys' && raw.me.otphkeys > 1);
};
/** The server refuses everything but the account's own security settings until a second step is set up. It does not ask for one when second steps are switched off or cannot be set up there. */
export const mustAddStep = () =>
  feature(0x00040000) &&
  feature(0x00001000) &&
  !String(raw.me._id ?? '')
    .split('/')[2]
    ?.startsWith('~') &&
  stepsThatWork().length === 0;
