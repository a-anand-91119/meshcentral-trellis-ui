import { LIVE } from '../../mode.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';
import type { Device } from '../../data/types.ts';
import type { DirectApi } from './api.ts';

export const direct: DirectApi = LIVE ? live : sample;
export const ports = (d: Device) => direct.access(d).ports;
export const canEditPorts = (d: Device) => direct.access(d).edit;
export const savedCredentials = (d: Device) => direct.access(d).saved;
export const canRdp = (d: Device) => direct.access(d).available.rdp;
export const canVnc = (d: Device) => direct.access(d).available.vnc;
export const canSsh = (d: Device) => direct.access(d).available.ssh;
export const canSftp = (d: Device) => direct.access(d).available.sftp;
