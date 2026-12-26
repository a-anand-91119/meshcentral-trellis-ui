import type { Msg } from '../../live/api.ts';
import type { Device } from '../../data/types.ts';
import type { Program } from '../device/api.ts';

/** `size` and `free` are in bytes, `used` is the part in use, 0 to 1. `lock` is missing when the device does not say whether the drive is encrypted. */
export interface Disk {
  name: string;
  label?: string;
  size: number;
  free: number;
  used: number;
  lock?: { ok: boolean; text: string };
}
export interface Disks {
  disks: Disk[];
  /** When the device reported this, in ms. */ at?: number;
  /** The device is online but did not look again, so this is from before. */ old?: boolean;
}
export interface HealthApi {
  /** The server's own record of a device, with what its agent reported last. */
  record(d: Device): Msg;
  /** Whether this account may read the hardware details of a device. */
  mayDisks(id: string): boolean;
  /** Asks an online device to look at its disks again, then reads what the server has. */
  disks(id: string): Promise<Disks>;
  programs(id: string, store: boolean): Promise<Program[]>;
}
