import type { Kind, Target } from '../groups/api.ts';

export type WayId = 'web' | 'mail' | 'msg';
export type EventId = 'on' | 'off' | 'help' | 'amt';
/** The numbers are MeshCentral's own. In the browser, help requests are always shown and have no number. */
export const BIT: Record<WayId, Partial<Record<EventId, number>>> = {
  web: { on: 2, off: 4, amt: 8 },
  mail: { on: 16, off: 32, help: 64 },
  msg: { on: 128, off: 256, help: 512 },
};
export const eventWords: Record<EventId, string> = {
  on: 'Connects',
  off: 'Disconnects',
  help: 'Asks for help',
  amt: 'Intel AMT',
};
/** Which alerts the server can send at all: help requests come from the agent, and messages only follow the agent's connection. */
export const sends = (kind: Kind | undefined, way: WayId, event: EventId) =>
  !!BIT[way][event] && (event !== 'help' || kind === undefined || kind === 2) && (way !== 'msg' || kind !== 1);

export interface Place {
  key: string;
  on: Target;
  name: string;
  href?: string;
  kind?: Kind;
  bits: number;
  device?: boolean;
  /** The group of a device: what is on there counts for the device too. */
  group?: string;
  groupName?: string;
  missing?: boolean;
}
export interface AlertsApi {
  /** What this server can send at all. */
  server(): { mail: boolean; msg: boolean };
  /** The device groups of this account, then the single devices it has settings for. */
  places(): Place[];
  /** Devices to choose from. */
  devices(): { id: string; name: string; group: string }[];
  save(on: Target, bits: number): Promise<unknown>;
  /** Only people who manage accounts can send a message, also to themselves. */
  mayTest(): boolean;
  test(way: 'mail' | 'msg'): Promise<unknown>;
}
