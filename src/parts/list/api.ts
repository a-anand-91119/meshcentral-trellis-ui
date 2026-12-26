import type { Msg } from '../../live/api.ts';
import type { Device } from '../../data/types.ts';

/** One line of the list: what the pages show, and the server's own record behind it. */
export interface Row {
  d: Device;
  n: Msg;
}
export interface Paging {
  total: number;
  skip: number;
  limit: number;
  filter: string;
}
/** What the server's settings and this account allow. */
export interface Flags {
  /** Name search looks at both names, and at group names. */ bothNames: boolean;
  groupNames: boolean;
  longUsers: boolean;
  toTop: boolean;
  geo: boolean;
  /** "Connect all" and "Disconnect all" are switched off. */ noConnectAll: boolean;
  webRdp: boolean;
  webVnc: boolean;
  webSsh: boolean;
  newGroups: boolean;
  newDevices: boolean;
  /** The address is left alone while people move around. */ fixedAddress: boolean;
}
export type WebTool = 'mstsc' | 'novnc' | 'ssh';
/** 0 any, 1 HTTP, 2 HTTPS, 3 RDP, 4 SSH, 5 SCP, 6 desktop, 7 files. */
export interface RouterLink {
  label: string;
  app: number | string;
  port?: number;
  host?: string;
  local?: number;
}
/** Settings that come with the server's own page. */
/** Parts of the device page that can have the server's own buttons, by their name in the configuration. */
export type Place = 'devicebuttons' | 'desktopbuttons' | 'terminalbuttons' | 'filesbuttons';
export interface Extras {
  onDevice: Partial<
    Record<
      Place,
      Record<
        string,
        {
          name: string;
          action?: string;
          logmsg?: string;
          /** Only for one device or one group, by full id. */ showif?: string | null;
        }
      >
    >
  >;
  buttons: Record<
    string,
    { name: string; selection?: string; action?: string; logmsg?: string; deselectdevices?: boolean }
  >;
  dialogs: Record<
    string,
    {
      title: string;
      text?: string;
      buttons?: number;
      logmsg?: string;
      deselectdevices?: boolean;
      elements?: Record<string, { type: string; name?: string; options?: Record<string, string> }>;
    }
  >;
  folded: boolean;
  hide: number;
  relayPort: number;
  relayHost: string;
}
export interface ListApi {
  record(d: Device): Msg;
  /** By full id. */
  mesh(id: string): Msg | undefined;
  rights(id: string): number;
  /** Whether this person may use the mouse and keyboard there. */
  input(d: Device): boolean;
  flags(): Flags;
  myId(): string;
  /** The name behind a session, "user/…" with "/guest:…" for a guest. */
  person(key: string, n: Msg): string;
  extras(): Promise<Extras>;
  /** Why devices cannot be opened yet. */
  blocked(): string | undefined;
  endSession(d: Device, kind: string, key: string): Promise<unknown>;
  dismissHelp(d: Device, app: string): Promise<unknown>;
  details(ids: string[], type: 'csv' | 'json'): Promise<string>;
  /** Null takes away the place that was set by hand. */
  place(id: string, at: { lat: number; lon: number } | null): Promise<unknown>;
  /** Fills in when each device was last connected. */
  lastConnects(): Promise<unknown>;
  page(): Paging | null;
  /** True when the server may hand out the list in pages. */
  paged(): boolean;
  load(want: { skip?: number; filter?: string }): Promise<unknown>;
  /** Address of the server's own page for RDP, VNC or SSH. */
  webTool(d: Device, tool: WebTool): Promise<string>;
  webPage(d: Device, https: boolean): Promise<string>;
  router(d: Device, l: RouterLink): Promise<string>;
  /** The server administrator's own links for MeshCentral Router. */
  routerLinks(): Record<string, unknown> | undefined;
  customEvent(m: Msg): void;
  /** Where to get MeshCentral Router, and the address that starts it signed in. */
  routerApp(): Promise<{ windows: string; mac: string; start: string }>;
}
