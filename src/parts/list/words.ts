/* Small things the live and the sample side share. */

/** The login key some servers want in every address. */
export const key = () => new URLSearchParams(location.search).get('key') ?? '';
/** Guests are written as "user/domain/name/guest:" and their name in base64. */
export function guestOf(k: string): string {
  const part = k.split('/')[3];
  if (!part?.startsWith('guest:')) return '';
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(part.slice(6)), c => c.charCodeAt(0)));
  } catch {
    return 'guest';
  }
}
export const SESSIONS: [kind: string, label: string][] = [
  ['kvm', 'Desktop'],
  ['multidesk', 'Desktop'],
  ['terminal', 'Terminal'],
  ['files', 'Files'],
  ['registry', 'Registry'],
  ['tcp', 'TCP routing'],
  ['udp', 'UDP routing'],
];
export const inSession = (s: Record<string, unknown> | undefined) =>
  !!s && ['kvm', 'terminal', 'files', 'registry', 'tcp', 'udp'].some(k => s[k] != null);
export const POWER = [
  'Unknown',
  'On',
  'Asleep',
  'Asleep',
  'Deep sleep',
  'Hibernating',
  'Off',
  'Present, power unknown',
  'Off',
];
