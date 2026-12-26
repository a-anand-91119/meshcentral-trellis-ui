import type { FileSource } from '../../backend.ts';
import type { Device } from '../../data/types.ts';

export interface View {
  d: Device;
  onEnd: (why?: string) => void;
}
export type Protocol = 'rdp' | 'vnc' | 'ssh' | 'sftp';
export type Ports = Record<Exclude<Protocol, 'sftp'>, number>;
export const defaults: Ports = { rdp: 3389, vnc: 5900, ssh: 22 };
export interface Access {
  ports: Ports;
  saved: { ssh: number; rdp: number };
  edit: boolean;
  remember: boolean;
  viewOnly: boolean;
  limited: boolean;
  available: Record<Protocol, boolean>;
}
export interface Login {
  method: 'Password' | 'Private key' | 'Saved key' | 'Saved credentials';
  username: string;
  password: string;
  domain: string;
  key?: string;
  keypass: string;
  keep: number;
}
export interface Display {
  size: string;
  layout: string;
  flags: number;
  swap: boolean;
  reverse: boolean;
  auto: boolean;
  alternateShell: string;
  workingDir: string;
  viewOnly: boolean;
}
export interface Options extends Login, Display {
  port: number;
}
export type Files = FileSource & { close(): void };
export const unavailable = { paste: false, zip: false, unzip: false, find: false, open: false };
export interface Size {
  cols: number;
  rows: number;
  width: number;
  height: number;
}
export interface Connection {
  close(): void;
  input(text: string): void;
  resize?(size: Size): void;
  clipboard?(text: string): void;
  keys?(name: string): void;
  scale?(fit: boolean): void;
  viewOnly?(on: boolean): void;
  /** What is on the screen now. */
  picture?(): HTMLCanvasElement | null;
}
export interface Hooks {
  ready(): void;
  end(why?: string): void;
  output(text: string): void;
  clipboard(text: string): void;
}
export interface DirectApi {
  access(d: Device): Access;
  change(d: Device, ports: Partial<Ports>, clear?: 'ssh' | 'rdp'): Promise<void>;
  desktop(
    d: Device,
    protocol: 'rdp' | 'vnc',
    host: HTMLElement,
    opts: Options,
    hooks: Hooks,
    signal: AbortSignal,
  ): Promise<Connection>;
  terminal(d: Device, opts: Options, size: Size, hooks: Hooks): Connection;
  files(d: Device, opts: Options, onEnd: View['onEnd']): Promise<Files>;
}
