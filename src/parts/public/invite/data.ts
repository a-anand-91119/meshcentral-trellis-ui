import { base } from '../../../live/api.ts';
import { LIVE } from '../../../mode.ts';
import { serverTitle } from '../../brand/brand.ts';
import { hidden, learnName, query, serverPage } from '../source.ts';
import type { Invitation } from './links.ts';

/** Why an invitation does not open. */
export type Refused = 'expired' | 'signin' | 'unreachable';

async function live(): Promise<Invitation | Refused> {
  const page = await serverPage('agentinvite').catch(() => null);
  if (!page || page.status >= 500) return 'unreachable';
  if (!page.ok) await learnName();
  if (page.status === 401 || page.status === 403) return 'signin';
  const v = page.vars;
  if (!page.ok || !v.meshid) return 'expired';
  serverTitle(v.title);
  const https = v.serverHttps !== '0',
    at = (web: string, usual: string) =>
      `${web}://${location.hostname}${v.serverPort && v.serverPort !== usual ? ':' + v.serverPort : ''}${v.domainUrl || '/'}`;
  return {
    mesh: v.meshid,
    group: v.groupName ?? '',
    site: https ? at('https', '443') : at('http', '80'),
    https,
    secure: at('https', '443'),
    noProxy: !!v.serverNoProxy && v.serverNoProxy !== '0',
    flags: parseInt(v.installFlags) || 0,
    show: parseInt(v.showAgents) || 0,
    pairing: v.magenturl ?? '',
    // The stock page writes this one straight into a link.
    assistant: v.assistantType ?? /&ac=(\w*)'/.exec(page.html)?.[1] ?? '0',
    key: query().get('key') ?? undefined,
    hide: hidden(v),
  };
}
/** Invented. `&state=expired` shows a link that no longer works, `&show=` limits the systems like a real invitation can. */
async function sample(): Promise<Invitation | Refused> {
  const q = query(),
    state = q.get('state');
  if (state === 'expired' || state === 'signin' || state === 'unreachable') return state;
  return {
    mesh: 'SampleInvitation0000',
    group: 'Head office',
    site: 'https://mesh.example.com/',
    secure: 'https://mesh.example.com/',
    https: true,
    noProxy: false,
    flags: Number(q.get('flags')) || 0,
    show: Number(q.get('show')) || 0,
    pairing: SAMPLE_PAIRING,
    assistant: '0',
    hide: hidden({}),
  };
}
export const SAMPLE_PAIRING = 'mc://mesh.example.com,SampleServerCertificateHash,SampleGroup';
export const load = LIVE ? live : sample;
/** Relative addresses belong to the server, not to the folder this app sits in. The sample has nothing to download. */
export const at = (path: string) => (LIVE ? new URL(path, base).href : undefined);
/** The name the file will have, which the server decides. 'refused' when this server only hands the agent to signed-in people. */
export async function fileName(path: string): Promise<string | 'refused' | undefined> {
  if (!LIVE) return undefined;
  const r = await fetch(new URL(path, base), { method: 'HEAD', credentials: 'same-origin' }).catch(() => null);
  if (r?.status === 401) return 'refused';
  const name = /filename="?([^";]+)/i.exec(r?.ok ? (r.headers.get('content-disposition') ?? '') : '')?.[1];
  if (!name) return undefined;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
