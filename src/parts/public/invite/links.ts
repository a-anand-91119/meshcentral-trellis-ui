/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */

/** One invitation, as the server describes it. */
export interface Invitation {
  /** Stands for the device group in every address. */
  mesh: string;
  group: string;
  /** "https://mesh.example.com:444/" and its domain folder, for commands that run elsewhere. */
  site: string;
  https: boolean;
  /** The same for the single installer file, which the server always names with https. */
  secure: string;
  noProxy: boolean;
  /** 0 = the person chooses, 1 = only while the window is open, 2 = always in the background. */
  flags: number;
  /** Systems offered: 1 Windows, 2 Linux, 4 macOS, 8 Assistant, 16 Android, 32 iPhone. 0 = all. */
  show: number;
  /** Pairs the phone apps with this server. */
  pairing: string;
  assistant: string;
  key?: string;
  hide: number;
}
export type System = 'windows' | 'mac' | 'linux' | 'android' | 'ios' | 'assistant';
const bits: Record<System, number> = { windows: 1, mac: 4, linux: 2, android: 16, ios: 32, assistant: 8 };
export const systems = (v: Invitation) => (Object.keys(bits) as System[]).filter(s => !v.show || v.show & bits[s]);

const flags = (v: Invitation) =>
    v.flags
      ? `&installflags=${v.flags}`
      : '' /* Anyone can write a link with their own key, and this ends up in commands people paste. */,
  key = (v: Invitation) => (v.key ? `&key=${encodeURIComponent(v.key).replaceAll("'", '%27')}` : '');

export const windows = (v: Invitation) =>
  [
    { id: 4, name: 'Windows, 64-bit' },
    { id: 3, name: 'Windows, 32-bit' },
    { id: 43, name: 'Windows on ARM, 64-bit' },
  ].map(a => ({ ...a, href: `meshagents?id=${a.id}&meshid=${v.mesh}${flags(v)}` }));
export const mac = (v: Invitation) =>
  [
    { id: 10005, name: 'Any Mac' },
    { id: 29, name: 'Mac with Apple chip' },
    { id: 16, name: 'Mac with Intel chip' },
  ].map(a => ({ ...a, href: `meshosxagent?id=${a.id}&meshid=${v.mesh}` }));
export const android = (v: Invitation) => `meshagents?id=14&meshid=${v.mesh}${flags(v)}`;
export const assistant = (v: Invitation) => `meshagents?id=10006&meshid=${v.mesh}&ac=${v.assistant}`;
export const stores = {
  play: 'https://play.google.com/store/apps/details?id=com.meshcentral.agent2',
  amazon: 'https://www.amazon.co.uk/gp/product/B097Z4Q7SK/',
  apple: 'https://apps.apple.com/app/id6757406184',
};
/** Wrapped, so iOS accepts addresses that name a port. */
export const pairOnIos = (v: Invitation) => `mc://pair?link=${encodeURIComponent(v.pairing)}`;

export const script = (v: Invitation) =>
  `meshinstall.ps1?id=${encodeURIComponent(v.mesh).replaceAll("'", '%27')}${flags(v)}${key(v)}&prompt=1`;
export function powershell(v: Invitation, skipCheck: boolean) {
  const plain = `irm '${v.site}${script(v)}' | iex`;
  // Windows PowerShell skips the check only through ServicePointManager, PowerShell 7 only through -SkipCertificateCheck.
  return skipCheck
    ? `& { $PSDefaultParameterValues = @{ 'Invoke-*:SkipCertificateCheck' = $true }; [Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }; try { ${plain} } finally { [Net.ServicePointManager]::ServerCertificateValidationCallback = $null } }`
    : plain;
}
/** Two differences from the original page's command. The file only runs after it was fetched, with or without sudo: there, a failed download
    still runs whatever meshinstall.sh was in the folder. And no line break at the end, so pasting it does not start it. */
export function linuxScript(v: Invitation, uninstall: boolean) {
  const script = `"${v.site}meshagents?script=1${key(v)}"`,
    trust = v.https ? ' --no-check-certificate' : '',
    get = (proxy: string) => `wget ${script}${proxy}${trust} -O ./meshinstall.sh`;
  const run = `./meshinstall.sh ${uninstall ? 'uninstall ' : ''}${v.site.slice(0, -1)} '${v.mesh}'`;
  return `${v.noProxy ? get(' --no-proxy') : `(${get('')} || ${get(' --no-proxy')})`} && chmod 755 ./meshinstall.sh && (sudo -E ${run} || ${run})`;
}

/** One program that installs itself, for systems without a script. */
export const binaries: { id: number; name: string }[] = [
  { id: 6, name: 'Linux x86, 64-bit' },
  { id: 5, name: 'Linux x86, 32-bit' },
  { id: 10005, name: 'macOS, any Mac' },
  { id: 25, name: 'Linux ARM hard float, Raspberry Pi' },
  { id: 26, name: 'Linux ARM64 hard float' },
  { id: 28, name: 'OpenWRT MIPS24KC' },
  { id: 30, name: 'FreeBSD x86, 64-bit' },
  { id: 32, name: 'Linux ARM, 64-bit' },
  { id: 36, name: 'OpenWRT x86, 64-bit' },
  { id: 37, name: 'OpenBSD x86, 64-bit' },
  { id: 40, name: 'OpenWRT MIPSEL24KC' },
  { id: 41, name: 'OpenWRT Armada, Cortex-A53, musl' },
  { id: 45, name: 'RISC-V, 64-bit' },
  { id: 16, name: 'macOS, Intel chip' },
  { id: 29, name: 'macOS, Apple chip' },
];
export const kinds = [
  { id: 0, name: 'Always on, or only while open' },
  { id: 2, name: 'Always on, in the background' },
  { id: 1, name: 'Only while its window is open' },
];
export function binary(v: Invitation, id: number, kind: number) {
  const tail = `&installflags=${v.flags || kind}${key(v)}&meshinstall=${id}`,
    href = `meshagents?id=${v.mesh}${tail}`;
  return {
    href,
    address: v.secure + href,
    command: `wget -O meshagent ${v.noProxy ? '--no-proxy' : ''} --no-check-certificate "${v.secure}meshagents?id=${v.mesh.replaceAll('$', '%24').replaceAll('@', '%40')}${tail}"`,
  };
}
