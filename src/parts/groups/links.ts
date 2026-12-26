/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */

/* Addresses and commands that put an agent on a device. They must match what MeshCentral's own page hands out,
   so this file only builds text and knows nothing about the interface. `group` is always the last part of the id. */
export interface Place {
  /** The server's own name, port and folder, from its "serverinfo" message. */
  name: string;
  port: number;
  folder: string;
  /** Host name of the page, used when the server has no real name. */
  host: string;
  /** Login key some servers want in every address (?key=). */
  key?: string;
  lanOnly: boolean;
  noProxy: boolean;
  untrusted: boolean;
  /** "mc://…" address for phones, and the hashes agents and tools check the server with. */
  phone: string;
  agentHash: string;
  tlsHash: string;
}
/** `path` starts at the server's folder and is what this page downloads. `url` is the full address to pass on. */
export interface Link {
  path: string;
  url: string;
}

const key = (p: Place) => (p.key ? `&key=${encodeURIComponent(p.key)}` : '');
export const hostOf = (p: Place) =>
  (!p.name.includes('.') || p.lanOnly ? p.host : p.name) + (p.port === 443 ? '' : `:${p.port}`);
export const rootOf = (p: Place) => `https://${hostOf(p)}${p.folder}`;
const link = (p: Place, path: string): Link => ({ path, url: rootOf(p) + path });
const quoted = (group: string) => group.replaceAll('$', '%24').replaceAll('@', '%40');
const noCheck = (p: Place) => (p.untrusted ? ' --no-check-certificate' : '');

export const windowsAgents: [id: number, label: string][] = [
  [4, 'Windows x86-64'],
  [43, 'Windows ARM-64'],
  [3, 'Windows x86-32'],
];
export const macAgents: [id: number, label: string][] = [
  [10005, 'macOS universal'],
  [29, 'macOS Apple silicon (ARM-64)'],
  [16, 'macOS Intel (x86-64)'],
];
/** Systems the single-file installer exists for, in the order MeshCentral lists them. */
export const singleFile: [id: number, label: string][] = [
  [6, 'Linux x86-64'],
  [5, 'Linux x86-32'],
  [10005, 'macOS universal'],
  [25, 'Linux ARM-HF, Raspberry Pi'],
  [26, 'Linux ARM64-HF'],
  [28, 'Linux MIPS24KC (OpenWRT)'],
  [30, 'FreeBSD x86-64'],
  [32, 'Linux ARM 64 bit'],
  [36, 'OpenWRT x86-64'],
  [37, 'OpenBSD x86-64'],
  [40, 'Linux MIPSEL24KC (OpenWRT)'],
  [41, 'ARMADA, Cortex-A53, MUSL (OpenWRT)'],
  [45, 'RISC-V 64 bit'],
  [16, 'macOS Intel (x86-64)'],
  [29, 'macOS Apple silicon (ARM-64)'],
];
export const toolSystems: [id: number, label: string][] = [
  [4, 'Windows x86-64'],
  [3, 'Windows x86-32'],
  [43, 'Windows ARM-64'],
  [6, 'Linux x86-64'],
  [5, 'Linux x86-32'],
  [16, 'macOS Intel (x86-64)'],
  [29, 'macOS Apple silicon (ARM-64)'],
  [25, 'Linux ARM, Raspberry Pi, 32 bit'],
  [26, 'Linux ARM, Raspberry Pi, 64 bit'],
];

/** `flags`: 0 background and interactive, 1 interactive only, 2 background only. */
export const windowsAgent = (p: Place, group: string, id: number, flags = 0) =>
  link(p, `meshagents?id=${id}&meshid=${group}&installflags=${flags}${key(p)}`);
export const settingsFile = (p: Place, group: string, flags = 0) =>
  link(p, `meshsettings?id=${group}&installflags=${flags}${key(p)}`);
export const macAgent = (p: Place, group: string, id: number) =>
  link(p, `meshosxagent?id=${id}&meshid=${group}${key(p)}`);
export const androidAgent = (p: Place, group: string): Link => ({
  path: `meshagents?id=14${key(p)}`,
  url: `${rootOf(p)}meshagents?id=14&meshid=${group}${key(p)}`,
});
/** `connect`: 0 tray, on request. 1 tray, always. 2 window, on request. 3 window, always. 4 tray, only shows what the agent does. */
export const assistant = (p: Place, group: string, connect: number) =>
  link(p, `meshagents?id=10006&meshid=${group}${key(p)}&ac=${connect}`);
export const installer = (p: Place, group: string, system: number, flags = 0) =>
  link(p, `meshagents?id=${group}&installflags=${flags}${key(p)}&meshinstall=${system}`);
export const installerCommand = (p: Place, group: string, system: number, flags = 0) =>
  `wget -O meshagent${noCheck(p)} "${rootOf(p)}meshagents?id=${quoted(group)}&installflags=${flags}${key(p)}&meshinstall=${system}"`;

export function powershell(p: Place, group: string, flags: number, ask: boolean, skipCheck: boolean): string {
  const run = `irm '${rootOf(p)}meshinstall.ps1?id=${quoted(group)}${flags ? `&installflags=${flags}` : ''}${key(p)}${ask ? '&prompt=1' : ''}' | iex`;
  // Windows PowerShell skips the check only through ServicePointManager, PowerShell 7 only through -SkipCertificateCheck.
  return skipCheck
    ? `& { $PSDefaultParameterValues = @{ 'Invoke-*:SkipCertificateCheck' = $true }; [Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }; try { ${run} } finally { [Net.ServicePointManager]::ServerCertificateValidationCallback = $null } }`
    : run;
}
export function shell(p: Place, group: string, uninstall = false): string {
  const get = (more: string) =>
    `wget "${rootOf(p)}meshagents?script=1${key(p)}"${more}${noCheck(p)} -O ./meshinstall.sh`;
  const run = `./meshinstall.sh ${uninstall ? 'uninstall ' : ''}${rootOf(p).slice(0, -1)} '${group}'`;
  return `${p.noProxy ? get(' --no-proxy') : `(${get('')} || ${get(' --no-proxy')})`} && chmod 755 ./meshinstall.sh && (sudo -E ${run} || ${run})`;
}
/** What the QR code for phones holds. The phone apps also open it as a link. */
export const phoneCode = (p: Place, group: string) => `${p.phone},${p.agentHash},${group}`;

export const inviteLink = (p: Place, cookie: string) => `${rootOf(p)}agentinvite?c=${cookie}${key(p)}`;
export const codesPage = (p: Place) => `${rootOf(p)}invite${p.key ? `?key=${encodeURIComponent(p.key)}` : ''}`;

export const meshCmd = (p: Place, system: number) => link(p, `meshagents?meshcmd=${system}${key(p)}`);
/** Settings for MeshCmd: for one device when `node`, its full id, is given. */
export const meshAction = (p: Place) => link(p, `meshagents?meshaction=generic${key(p)}`);
export const amtSetup = (p: Place, group: string) =>
  `meshcmd amtconfig --url ${rootOf(p).replace(/^http/, 'ws')}apf.ashx --id '${group}' --serverhttpshash ${p.tlsHash}`;
