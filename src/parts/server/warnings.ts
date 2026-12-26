import type { Msg } from '../../live/api.ts';

/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
const warnings: Record<number, string> = {
  2: 'WebDAV backups are missing some settings.',
  3: 'The configuration has an option this server does not know: "{0}".',
  4: 'WebSocket compression is off because it does not work with this Node.js version.',
  5: 'The Intel AMT root certificate of the main domain could not be loaded.',
  6: 'The Intel AMT root certificate of domain {0} could not be loaded.',
  7: 'Local names for Intel AMT are ignored when the server only works in the local network or only on the internet.',
  8: 'Intel AMT accepts at most four local names. The others are ignored.',
  9: 'Agents are not checked for changes. This is not safe.',
  10: "Let's Encrypt needs an email address.",
  11: "The names for Let's Encrypt are not valid.",
  12: "The names for Let's Encrypt cannot contain a *.",
  13: "Let's Encrypt could not be started.",
  14: "These names for Let's Encrypt could not be found: {0}",
  15: "The domain of the Let's Encrypt email address could not be found: {0}",
  16: 'The list of Cloudflare addresses could not be loaded.',
  17: 'SendGrid is of little use when the server only works in the local network.',
  18: 'Email is of little use when the server only works in the local network.',
  19: 'Text messages are of little use when the server only works in the local network.',
  20: 'LoginCookieEncryptionKey in the configuration is not valid.',
  21: 'The backup folder cannot be inside the data folder. The backup settings are ignored.',
  22: 'The agent {0} could not be signed: {1}',
  23: 'The agent icon could not be loaded: {0}',
  24: 'The agent logo could not be loaded: {0}',
  25: 'This Node.js version does not support sign-in with OpenID.',
  26: 'This Node.js version does not support Discord messages.',
  27: 'Firebase needs a service account file and is switched off.',
};
export function warningText(w: Msg | string): string {
  if (typeof w === 'string') return w;
  const text = warnings[w.id] ?? (typeof w.msg === 'string' ? w.msg : JSON.stringify(w));
  return text.replace(/\{(\d+)\}/g, (_, i: string) => String(w.args?.[Number(i)] ?? ''));
}
