import type { Shell } from '../device/api.ts';

/* A script is a plain file that runs as it is. The end of its name says what runs it, and its first comment says what it is for. */
export type Ext = 'ps1' | 'bat' | 'sh' | 'agentconsole';
export const KINDS: { ext: Ext; shell: Shell; label: string; short: string }[] = [
  { ext: 'ps1', shell: 2, label: 'Windows PowerShell', short: 'PowerShell' },
  { ext: 'bat', shell: 1, label: 'Windows command prompt', short: 'Command prompt' },
  { ext: 'sh', shell: 3, label: 'Linux, BSD or macOS shell', short: 'Unix shell' },
  { ext: 'agentconsole', shell: 4, label: 'Agent console', short: 'Agent console' },
];
export const kindOf = (file: string) => KINDS.find(k => file.toLowerCase().endsWith('.' + k.ext));
export const baseOf = (file: string) => file.replace(/\.[^.]*$/, '');
/** The server runs files of 1 to 65,535 bytes and says nothing about any other. */
export const LIMIT = 65535;
export const sizeOf = (text: string) => new TextEncoder().encode(text).length;
/** The server's own rules for file names, in words. Nothing when the name is fine. */
export const badName = (name: string) =>
  !name
    ? 'Give it a name first'
    : /[\\/:*?"<>|]/.test(name)
      ? 'A name cannot hold any of \\ / : * ? " < > |'
      : name[0] === '.'
        ? 'A name cannot start with a dot'
        : /^(nul|prn|con|lpt\d|com\d)(\.|$)/i.test(name)
          ? 'Windows does not allow this name'
          : '';

const remark: Record<Ext, RegExp | undefined> = {
  bat: /^(\s*(?:::|@?rem\b)[ \t]?)(.*)$/i,
  ps1: /^(\s*#[ \t]?)(.*)$/,
  sh: /^(\s*#[ \t]?)(.*)$/,
  agentconsole: undefined,
};
/** Lines that have to stay in front of the comment. */
const lead: Record<Ext, RegExp> = {
  bat: /^\s*(@?echo off\s*)?$/i,
  ps1: /^\s*(#!.*|#requires\b.*)?$/i,
  sh: /^\s*(#!.*)?$/,
  agentconsole: /^$/,
};
interface Found {
  /** Where the description is, or where it would go. */ at: number;
  before?: string;
  text: string;
  after?: string;
}
function look(lines: string[], ext: Ext): Found {
  const c = remark[ext];
  let i = 0,
    at = -1;
  for (; i < lines.length; i++) {
    if (lead[ext].test(lines[i])) continue;
    if (ext === 'ps1' && /^\s*<#/.test(lines[i])) {
      for (let j = i; j < lines.length; j++) {
        const m = /^(\s*(?:<#)?\s*)(.*?)(\s*(?:#>.*)?)$/.exec(lines[j])!;
        if (m[2] && m[2][0] !== '.') return { at: j, before: m[1], text: m[2], after: m[3] };
        if (lines[j].includes('#>')) {
          i = j;
          break;
        }
      }
      continue;
    }
    const m = c?.exec(lines[i]);
    if (at < 0) at = i;
    if (!m) break;
    if (/[\p{L}\p{N}]/u.test(m[2])) return { at: i, before: m[1], text: m[2] }; // a line of #### is decoration
  }
  if (at < 0) at = lines.length;
  while (at > 0 && !lines[at - 1].trim()) at--; // behind the last line that has something in it
  return { at, text: '' };
}
export const describe = (text: string, ext: Ext) => (remark[ext] ? look(text.split('\n'), ext).text : '');
/** Changes only the line with the description. An empty one takes that line away. */
export function withDescription(text: string, ext: Ext, about: string): string {
  if (!remark[ext]) return text;
  const lines = text.split('\n'),
    f = look(lines, ext);
  // The command prompt reads these even in a comment, and a line that ends with ^ swallows the next one.
  const say = about.replace(/[\r\n]+/g, ' ').replace(ext === 'bat' ? /[%^&|<>]/g : /#>/g, ' ');
  if (f.before === undefined) {
    if (say.trim()) lines.splice(f.at, 0, (ext === 'bat' ? 'REM ' : '# ') + say);
  } else if (f.after !== undefined) lines[f.at] = f.before + say + f.after;
  else if (say) lines[f.at] = f.before + say;
  else lines.splice(f.at, 1);
  return lines.join('\n');
}
