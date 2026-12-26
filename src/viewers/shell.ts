import type { Device } from '../data/types.ts';
import { hours } from '../format.ts';

/** A tiny fake shell, enough to try the terminal viewer. */
export function shell(d: Device, kind: string) {
  const win = d.os === 'windows',
    ps = kind.includes('PowerShell'),
    low = d.name.toLowerCase();
  const user = kind.startsWith('User') ? (d.users[0] ?? 'user') : win ? 'nt authority\\system' : 'root';
  const prompt = win
    ? ps
      ? '\x1b[33mPS\x1b[0m C:\\Windows\\System32> '
      : 'C:\\Windows\\System32>'
    : `\x1b[32m${kind.startsWith('User') ? 'ops' : 'root'}@${low}\x1b[0m:\x1b[34m~\x1b[0m# `;
  const hello = win
    ? ps
      ? 'Windows PowerShell\r\nCopyright (C) Microsoft Corporation. All rights reserved.\r\n'
      : 'Microsoft Windows [Version 10.0.26200]\r\n(c) Microsoft Corporation. All rights reserved.\r\n'
    : `Welcome to ${d.osName}\r\n\r\n  Up ${hours(d.uptime!)}, load ${(d.cpuLoad! / 25).toFixed(2)}\r\n`;
  const disk = d.disks
    .map(
      x =>
        `${x.name.padEnd(12)}${String(x.size + 'G').padStart(8)}${String(Math.round(x.size * x.used) + 'G').padStart(8)}${String(Math.round(x.used * 100) + '%').padStart(6)}`,
    )
    .join('\r\n');
  const net = win
    ? `\r\nEthernet adapter Ethernet:\r\n\r\n   IPv4 Address. . . . . . : ${d.ip}\r\n   Subnet Mask . . . . . . : 255.255.255.0\r\n   Default Gateway . . . . : ${d.ip.replace(/\d+$/, '1')}`
    : `2: eth0: <BROADCAST,MULTICAST,UP> mtu 1500\r\n    link/ether ${d.mac}\r\n    inet ${d.ip}/24 scope global eth0`;
  const list = win
    ? ' Directory of C:\\Windows\\System32\r\n\r\n24/12/2026  08:12    <DIR>          drivers\r\n24/12/2026  08:12    <DIR>          config\r\n11/11/2026  19:40           323,584 cmd.exe\r\n11/11/2026  19:40           454,656 powershell.exe'
    : '\x1b[34mbackups\x1b[0m  \x1b[34mscripts\x1b[0m  deploy.sh  notes.txt';
  const table: Record<string, string> = {
    hostname: win ? d.name : low,
    whoami: user,
    ls: list,
    dir: list,
    ipconfig: net,
    'ip a': net,
    ifconfig: net,
    'df -h': `${'Filesystem'.padEnd(12)}    Size    Used  Use%\r\n${disk}`,
    'get-psdrive': disk,
    uptime: ` 10:42:07 up ${hours(d.uptime!)},  1 user,  load average: ${(d.cpuLoad! / 25).toFixed(2)}`,
    ver: 'Microsoft Windows [Version 10.0.26200]',
    'uname -a': `Linux ${low} 6.8.0-90-generic x86_64 GNU/Linux`,
    tasklist: 'spoolsv.exe      5016  11.7%\r\nmsedge.exe       4120   6.3%\r\nMeshAgent.exe    3388   0.9%',
    top: `nginx        1201  ${d.cpuLoad!}%\r\nmeshagent     882   0.6%\r\nsshd          640   0.1%`,
    help: `Sample shell. Try: ${win ? 'dir, ipconfig, hostname, whoami, tasklist, ver, cls' : 'ls, ip a, df -h, uptime, top, uname -a, hostname, clear'}`,
  };
  return {
    hello,
    prompt,
    run(line: string): string {
      const c = line.trim();
      if (!c) return '';
      if (/^echo /i.test(c)) return c.slice(5);
      if (/^ping /i.test(c)) return [1, 2, 3].map(i => `Reply from ${c.slice(5)}: time=${8 + i}ms TTL=57`).join('\r\n');
      return (
        table[c.toLowerCase()] ??
        (win
          ? `'${c.split(' ')[0]}' is not recognized as an internal or external command,\r\noperable program or batch file.`
          : `${c.split(' ')[0]}: command not found`)
      );
    },
  };
}
