/* Finds what looks like a password or a key, by the name it has and by how it reads. When in doubt it counts as one. */
export const DOTS = '••••••';

const byName =
  /pass|secret|token|credential|pwd|key|(^|[-_])auth$|authorization|cookies?$|header|hash$|^session$|^sid$|args$|connectionstring/i;
/** Names that hold one of the words above but only an address or the way something is done. */
const harmless = /(ur[il]|endpoint|method|supported|_alg|_enc|check|days|ban)$/i;
export const secretName = (name: string) => byName.test(name) && !harmless.test(name);
/** Everything inside these is covered, whatever its own name is. Texts to type on devices are often passwords. */
const secretBox = /header|credential|secret|remoteinput|^auth$/i;

const query = /pass|secret|token|key|auth|login|code|sso|pwd|sig|otp|^c$/i;
/** Covers the parts of a text that look like secrets: names and passwords in addresses, sign-in headers, certificates and long random words. */
export function cover(text: string): string {
  return (
    text
      .replace(/-----BEGIN [\s\S]*?(-----END [^-]*-----|$)/g, DOTS)
      .replace(/(\/\/[^/:@\s]*:)[^@\s/]+@/g, `$1${DOTS}@`)
      .replace(/([?&])([\w.-]+)=([^&\s"'#\\]+)/g, (all, start, name, value) =>
        query.test(name) || (value.length > 24 && !/^(node|mesh)id$/i.test(name)) ? `${start}${name}=${DOTS}` : all,
      )
      // Only a name that sounds secret starts a match, or JSON inside JSON would be skipped. A text that was cut off counts to its end.
      .replace(
        /(\\{0,15}")([\w-]{0,60}(?:pass|secret|token|credential|pwd|key|auth|cookie|header|hash|session|sid|args|connectionstring)[\w-]{0,60})\1\s*:\s*\1(?:(?!(?<!\\)\1)[\s\S])+((?<!\\)\1|$)/gi,
        (all, quote, name, end) => (secretName(name) ? `${quote}${name}${quote}:${quote}${DOTS}${end}` : all),
      )
      .replace(/\b(set-cookie|cookie|authorization)(\s*[:=]\s*)(?!["\\{])[^\r\n"]+/gi, `$1$2${DOTS}`)
      .replace(/\b(Bearer|Basic|Digest)\s+[\w.+/=-]{12,}/g, `$1 ${DOTS}`)
      // Ids of devices, groups and accounts are long too, but always stand after a slash.
      .replace(/(?<![\w/$@+.-])[\w$@+=-]{40,}(?![\w])/g, DOTS)
  );
}
/** The same for a whole value, so that nothing covered is ever stored or exported. */
export function coverAll(v: unknown, name = ''): unknown {
  if (Array.isArray(v)) return v.map(x => coverAll(x, name));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, coverAll(x, k)]));
  if (v == null || typeof v === 'boolean') return v;
  if (secretName(name)) return DOTS;
  return typeof v === 'string' ? cover(v) : v;
}

const random = /^(?=.*\d)(?=.*[a-z])(?![./])[\w+/=$@-]{20,}$/i,
  assigned = /(pass\w*|pwd|secret|token|key|auth)\s*[=:]\s*\S/i;
const looksSecret = (v: unknown, name: string) =>
  typeof v === 'string'
    ? v !== '' && (secretName(name) || random.test(v) || assigned.test(v) || cover(v) !== v)
    : typeof v === 'number' && /(pass(word)?|key|secret|token|pin)$/i.test(name);

export interface Piece {
  text: string;
  /** Set for a covered value: which one it is. */ secret?: number;
}
/** A configuration as text, cut at every value that looks like a secret. Fails when it is not JSON. */
export function pieces(json: string): Piece[] {
  const found: unknown[] = [],
    mark = '\uE000';
  const walk = (v: unknown, name: string, boxed: boolean): unknown => {
    if (Array.isArray(v)) return v.map(x => walk(x, name, boxed));
    if (v && typeof v === 'object')
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, walk(x, k, boxed || (k !== 'name' && secretBox.test(k)))]),
      );
    if (v == null || typeof v === 'boolean' || !(looksSecret(v, name) || (boxed && v !== '' && name !== 'name')))
      return v;
    return mark + (found.push(v) - 1) + mark;
  };
  return JSON.stringify(walk(JSON.parse(json), '', false), null, 2)
    .split(new RegExp(`"${mark}(\\d+)${mark}"`))
    .map((text, i) => (i % 2 ? { text: JSON.stringify(found[Number(text)]), secret: Number(text) } : { text }));
}
