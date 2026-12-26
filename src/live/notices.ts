import { add, forget, type Notice } from '../ui/notices.ts';
import { listen, send, type Msg } from './api.ts';
import { deviceRights, feature, raw } from './core.ts';
import { tail } from './map.ts';
import { getPref } from './prefs.ts';
import { singleStep } from '../parts/account/steps.ts';

/* Turns the server's messages into notices. The numbers and their order are MeshCentral's own. */
const titles = [
  '',
  'New account',
  'Server limit',
  'Security warning',
  'Account settings',
  'Device group',
  'Invitation codes',
];
const texts = [
  '',
  'Permission denied',
  'Invalid username',
  'Invalid password',
  'Invalid email address',
  'Invalid domain',
  'Invalid server permissions',
  'This user already exists',
  'Users cannot be added in this mode',
  'Something in the request was not valid',
  'The limit for accounts is reached',
  'Someone wants to chat. Open this to accept.',
  '{0} failed sign-in attempts on this account since the last sign-in',
  'The email address was not changed. Another account already uses {0}.',
  'Email sent',
  'User {0} was not found',
  'Users {0} were not found',
  'That password was used before',
  'That password is too common',
  'The password was not changed',
  'Password changed',
  'The current password is not right',
  'The invitation code "{0}" is already in use',
  'Text messages are not set up on this server',
  'You may not manage users',
  'Invalid text message',
  'This user has no phone number',
  'Text message sent',
  'The text message was not sent',
  'The text message was not sent: {0}',
  'The email domain "{0}" is not allowed. Allowed: {1}',
  'Invalid message',
  'Message sent',
  'The message was not sent',
  'The message was not sent: {0}',
];
const fill = (t: string, args: unknown) =>
  t.replace(/\{(\d)\}/g, (_, i) => String(Array.isArray(args) ? (args[Number(i)] ?? '') : ''));
/** The server marks a few texts up as HTML. Only the words are kept. */
const words = (t: unknown) =>
  new DOMParser().parseFromString(String(t ?? '').replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent ?? '';

function put(m: Msg, more: Partial<Notice> = {}) {
  const text = typeof m.msgid === 'number' && texts[m.msgid] ? fill(texts[m.msgid], m.args) : words(m.value ?? m.text),
    title = typeof m.titleid === 'number' && titles[m.titleid] ? titles[m.titleid] : words(m.title);
  if (!text) return;
  const device = m.nodeid ? tail(m.nodeid) : undefined;
  add(
    {
      id: typeof m.id === 'number' && isFinite(m.id) ? m.id : Math.random(),
      time: Date.now(),
      title: title || undefined,
      text,
      device,
      name: m.nodeid ? raw.nodes.get(m.nodeid)?.name : undefined,
      tag: typeof m.tag === 'string' ? m.tag : undefined,
      url: typeof m.url === 'string' ? m.url : undefined,
      user: typeof m.username === 'string' ? m.username : undefined,
      ...more,
    },
    typeof m.maxtime === 'number' && m.maxtime > 0 ? m.maxtime : undefined,
  );
}

const links: [bit: number, name: string][] = [
  [1, 'Agent'],
  [2, 'Intel AMT through the internet'],
  [4, 'Intel AMT'],
  [16, 'MQTT'],
];
/** Which connections this person wants to hear about: their account, the group and the device can each ask for it. 2 = connects, 4 = disconnects. */
function wanted(meshid: string, nodeid: string): number {
  const me = raw.me;
  return (
    Number(getPref('notifications', '0')) |
    (me.links?.[meshid]?.notify ?? 0) |
    (me.notify?.[meshid] ?? 0) |
    (me.notify?.[nodeid] ?? 0)
  );
}
function onConnect(e: Msg) {
  const n = raw.nodes.get(e.nodeid);
  if (!n) return;
  const want = wanted(n.meshid, e.nodeid),
    before = n.conn ?? 0,
    now = e.conn ?? 0;
  for (const [bit, name] of links) {
    if (want & 2 && !(before & bit) && now & bit)
      put({
        nodeid: e.nodeid,
        id: e.id,
        value: `${name} connected${bit === 1 && n.agent?.root === false ? ' with limited rights' : ''}`,
      });
    if (want & 4 && before & bit && !(now & bit)) put({ nodeid: e.nodeid, id: e.id, value: `${name} disconnected` });
  }
}

let warned = '';
/** Start this before the listener that updates `raw`, so a change can be compared with what was there before. */
export function watchNotices() {
  listen(m => {
    if (m.action === 'msg' && m.type === 'notify') {
      if (m.amtMessage != null && !(Number(getPref('notifications', '0')) & 8)) return;
      put(m);
    } else if (m.action === 'intersession' && m.subaction === 'removeNotify') forget(m.id, true);
    else if (m.action === 'event') {
      const e = m.event as Msg;
      if (e.action === 'notify')
        put({
          ...e,
          titleid: m.titleid ?? e.titleid,
          msgid: m.msgid ?? e.msgid,
          args: m.args ?? e.args,
          id: m.id ?? e.id,
          maxtime: m.maxtime ?? e.maxtime,
        });
      else if (e.action === 'nodeconnect') onConnect(e);
      else if (e.action === 'agentlog' && e.msgid === 98 && deviceRights(tail(e.nodeid)) > 0)
        put({
          nodeid: e.nodeid,
          value: `Help requested from ${e.msgArgs?.[0] ?? 'the user'}: ${e.msgArgs?.[1] ?? ''}`,
        });
    } else if (m.action === 'serverinfo' && m.serverinfo.certExpire) {
      const days = Math.floor((m.serverinfo.certExpire - Date.now()) / 86400000);
      if (days >= 0 && days < 20 && warned !== 'cert') {
        warned = 'cert';
        put({ value: `The server's certificate expires in ${days === 1 ? '1 day' : `${days} days`}` });
      }
    }
  });
}
let codes = false;
/** Someone with a single second step and no backup codes can lock themselves out. Said once per visit. */
export function backupCodesHint() {
  if (
    codes ||
    !singleStep() ||
    raw.me.otpkeys > 0 ||
    feature(0x00040000, 2) ||
    feature(0x00080000, 2) ||
    !feature(0x1000)
  )
    return;
  codes = true;
  put({
    title: 'Two-step sign-in',
    value: 'Add backup codes. If you lose your only second step, nobody can recover this account.',
    tag: 'backupcodes',
  });
}
export const tellOthers = (id: number) => {
  try {
    send({ action: 'intersession', subaction: 'removeNotify', id });
  } catch {
    /* only matters while connected */
  }
};
