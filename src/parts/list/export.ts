/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. The same columns and files as the stock page. */
import { csv } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import type { Row } from './api.ts';
import { list } from './index.ts';

const HEAD =
  'id,name,rname,host,icon,ip,osdesc,state,groupname,conn,pwr,av,update,firewall,avdetails,tags,lastbootuptime';
export function toCsv(rows: Row[]): string {
  const line = ({ n }: Row): unknown[] => {
    const w: Msg = n.wsc ?? n.lsc ?? {},
      av = Object.values((n.av ?? {}) as Record<string, Msg | null>)
        .filter(a => typeof a?.product === 'string')
        .map(a => `${a!.product}/${a!.enabled ? 'enabled' : 'disabled'}/${a!.updated ? 'updated' : 'notupdated'}`);
    return [
      n._id,
      n.name,
      n.rname,
      n.host,
      n.icon ?? 1,
      n.ip,
      n.osdesc,
      n.state ?? 0,
      list.mesh(n.meshid)?.name,
      n.conn || '',
      n.pwr || '',
      w.antiVirus,
      w.autoUpdate,
      w.firewall,
      av.join('|'),
      (n.tags ?? []).join('|'),
      n.lastbootuptime,
    ];
  };
  return `${HEAD}\r\n${csv(rows.map(line))}\r\n`;
}
export const toJson = (rows: Row[]) =>
  JSON.stringify(
    rows.map(r => r.n),
    null,
    2,
  );
/** The file MeshCommander reads. */
export function toAmt(rows: Row[]): string {
  const computers = rows
    .filter(r => r.n.intelamt)
    .map(({ n }) => {
      const a = n.intelamt;
      return {
        name: n.name,
        host: n.host,
        user: a.user,
        pass: '',
        tls: a.tls === 1 ? 1 : 0,
        ver: a.ver,
        pstate: a.state,
        ...(a.state === 2 ? { pmode: 1 } : {}),
        ...(a.realm ? { digestrealm: a.realm } : {}),
        ...(a.hash ? { tlscerthash: a.hash } : {}),
      };
    });
  return JSON.stringify({ webappversion: '0.9.0', computers }, null, 2);
}
