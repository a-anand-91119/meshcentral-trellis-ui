import type { NewAccount } from './api.ts';

/* Reads accounts from a CSV or JSON file. Nothing is repaired or left out in silence: what cannot be used as it stands is shown on its own row. */
export interface Row {
  /** Where it stands in the file. */ at: string;
  account: NewAccount;
  /** Why it cannot be made. */ problem: string;
}
export interface ImportFile {
  rows: Row[];
  /** Names in the file that mean nothing here. */ unused: string[];
}

interface Cell {
  text: string;
  quoted: boolean;
  /** There is more after the closing quote. */ torn: boolean;
}
/** Splits CSV text into rows. Values with commas, line breaks or outer spaces stand in quotes and are kept exactly. */
export function readCsv(text: string): { line: number; cells: Cell[] }[] {
  const rows: { line: number; cells: Cell[] }[] = [];
  let cells: Cell[] = [],
    value = '',
    open = false,
    quoted = false,
    torn = false,
    line = 1,
    start = 1;
  const next = () => {
    cells.push({ text: value, quoted, torn });
    value = '';
    quoted = torn = false;
  };
  const end = () => {
    next();
    rows.push({ line: start, cells });
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i],
      brk = c === '\n' || (c === '\r' && text[i + 1] !== '\n');
    if (brk) line++;
    if (open) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') {
        value += '"';
        i++;
      } else open = false;
    } else if (c === '"' && !quoted && !value.trim()) {
      value = '';
      quoted = open = true;
    } else if (c === ',') next();
    else if (brk) {
      end();
      start = line;
    } else if (c !== '\r') {
      if (!quoted) value += c;
      else if (c.trim()) {
        value += c;
        torn = true;
      }
    }
  }
  if (open) throw new Error('A quote in this file is never closed.');
  if (value || quoted || cells.length) end();
  return rows.filter(r => r.cells.some(c => c.quoted || c.text.trim()));
}

const NAMES = ['user', 'pass', 'email', 'realname', 'resetNextLogin', 'emailVerified'] as const,
  ALIAS: Record<string, string> = { username: 'user', password: 'pass', name: 'realname' };
type Field = (typeof NAMES)[number];
/** The field a column or key stands for. */
const fieldOf = (name: string): Field | undefined => {
  const n = name.trim().toLowerCase(),
    k = ALIAS[n] ?? n;
  return NAMES.find(x => x.toLowerCase() === k);
};
/** Two names for the same thing would leave open which one counts. */
function twice(names: string[]): string | undefined {
  const seen = new Map<Field, string>();
  for (const n of names) {
    const f = fieldOf(n);
    if (!f) continue;
    if (seen.has(f)) return `"${seen.get(f)}" and "${n}" mean the same. Keep one of them.`;
    seen.set(f, n);
  }
}

function toRow(at: string, v: Partial<Record<Field, unknown>>, problem: string, emailIsName: boolean): Row {
  const wrong = [problem],
    text = (f: Field, label: string) => {
      const x = v[f];
      if (x == null) return '';
      if (typeof x === 'string') return x;
      wrong.push(`${label} has to be text in quotes`);
      return '';
    };
  const yes = (f: Field) => {
    const x = String(v[f] ?? '')
      .trim()
      .toLowerCase();
    if (/^(true|yes|1)$/.test(x)) return true;
    if (!/^(false|no|0|)$/.test(x)) wrong.push(`"${f}" is neither true nor false`);
    return false;
  };
  let username = text('user', 'The username'),
    email = text('email', 'The email address');
  const password = text('pass', 'The password'),
    realname = text('realname', 'The name'),
    resetNextLogin = yes('resetNextLogin'),
    emailVerified = yes('emailVerified');
  if (emailIsName) {
    if (username && email && username.toLowerCase() !== email.toLowerCase())
      wrong.push('People sign in with their email address here, so the username cannot be another one');
    username ||= email;
    email ||= username;
  }
  if (!wrong.some(Boolean)) wrong.push(!username ? 'No username' : !password ? 'No password' : '');
  return {
    at,
    account: { username, password, email, realname, resetNextLogin, emailVerified },
    problem: wrong.filter(Boolean)[0] ?? '',
  };
}

function fromJson(content: string, emailIsName: boolean): ImportFile {
  let list: unknown;
  try {
    list = JSON.parse(content);
  } catch {
    throw new Error('This is not a readable JSON file.');
  }
  if (!Array.isArray(list)) throw new Error('A JSON file has to contain a list of accounts.');
  const unused = new Set<string>();
  const rows = list.map((x: unknown, i) => {
    const at = `Entry ${i + 1}`;
    if (!x || typeof x !== 'object' || Array.isArray(x))
      return toRow(at, {}, 'This entry is not an account with a username and password', emailIsName);
    const all = Object.entries(x),
      v: Partial<Record<Field, unknown>> = {};
    for (const [k, y] of all) {
      const f = fieldOf(k);
      if (f) v[f] = y;
      else unused.add(k);
    }
    return toRow(at, v, twice(Object.keys(x)) ?? '', emailIsName);
  });
  return { rows, unused: [...unused] };
}
function fromCsv(content: string, emailIsName: boolean): ImportFile {
  const [head, ...rest] = readCsv(content),
    names = head?.cells.map(c => c.text.trim()) ?? [],
    fields = names.map(fieldOf),
    both = twice(names);
  if (both) throw new Error(both);
  if (!fields.includes('user') && !(emailIsName && fields.includes('email')))
    throw new Error('The first line has to name the columns, starting with "user".');
  const rows = rest.map(({ line, cells }) => {
    const v: Partial<Record<Field, string>> = {};
    let problem = '';
    cells.forEach((c, i) => {
      const f = fields[i];
      if (c.torn) problem ||= 'There is text after a closing quote';
      else if (i >= names.length && (c.quoted || c.text.trim())) problem ||= 'There are more values than columns';
      else if (f === 'pass' && !c.quoted && c.text.trim() !== c.text)
        problem ||= 'The password has spaces around it. Put it in quotes if they belong to it';
      if (f) v[f] = c.quoted ? c.text : c.text.trim();
    });
    return toRow(`Line ${line}`, v, problem, emailIsName);
  });
  return { rows, unused: names.filter((n, i) => n && !fields[i]) };
}
/** Other encodings would turn letters into something else without a word. */
function decode(data: ArrayBuffer): string {
  const b = new Uint8Array(data),
    wide = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : undefined;
  try {
    return new TextDecoder(wide ?? 'utf-8', { fatal: true }).decode(b);
  } catch {
    throw new Error('This file is not saved as UTF-8, so some letters would be wrong. Save it again as UTF-8.');
  }
}
export function readFile(name: string, data: ArrayBuffer, emailIsName = false): ImportFile {
  const content = decode(data),
    found =
      /\.json$/i.test(name) || content.trimStart().startsWith('[')
        ? fromJson(content, emailIsName)
        : fromCsv(content, emailIsName);
  if (!found.rows.length) throw new Error('There are no accounts in this file.');
  return found;
}
