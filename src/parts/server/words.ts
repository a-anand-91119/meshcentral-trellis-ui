/* Plain names for what the server reports. */

/** The numbers on the overview. The first four are the ones people ask about. */
export const connected: [key: string, label: string][] = [
  ['AgentSessions', 'Devices online'],
  ['ConnectedUsers', 'People signed in'],
  ['UsersSessions', 'Open browser sessions'],
  ['RelaySessions', 'Remote sessions'],
  ['ConnectedIntelAMT', 'Reached through Intel AMT only'],
  ['ConnectedIntelAMTCira', 'Intel AMT connected over the internet'],
];
export const totals: [key: string, label: string][] = [
  ['UserAccounts', 'Accounts'],
  ['DeviceGroups', 'Device groups'],
];
const more: Record<string, string> = {
  RelayCount: 'Open relay connections',
  RelayErrors: 'Remote sessions that failed',
};

/** What went wrong with agents, from the server's own counters. */
const refused: Record<string, string> = {
  UnknownGroup: 'Belongs to a device group that does not exist here',
  UnknownDeviceGroup: 'Belongs to a device group that does not exist here',
  InvalidDeviceGroupType: 'The device group does not accept agents',
  InvalidPKCSsignature: 'Could not prove its identity (PKCS signature)',
  InvalidRSAsignature: 'Could not prove its identity (RSA signature)',
  BadSignature: 'Could not prove its identity',
  BadWebCertificate: 'Expects another web certificate than this server has',
  InvalidJSON: 'Sent something unreadable',
  UnknownAction: 'Asked for something this server does not know',
  MaxSessionsReached: 'The server allows no more connections',
  DuplicateAgent: 'Two devices use the same identity',
};
/** Turns a name from the source code into words: "coreIsStable" becomes "Core is stable". */
export const plain = (name: string) => {
  const s = name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const known: Record<string, string> = { ...Object.fromEntries([...connected, ...totals]), ...more, ...refused };
export const words = (name: string) => known[name] ?? plain(name);

export const sourceGroups: { title: string; sources: [id: string, label: string][] }[] = [
  {
    title: 'Server',
    sources: [
      ['main', 'Server messages'],
      ['dispatch', 'Events between parts'],
      ['db', 'Database'],
      ['cert', 'Certificates'],
      ['cookie', 'Sign-in tokens'],
      ['email', 'Email, text and push messages'],
      ['peer', 'Other servers in the cluster'],
    ],
  },
  {
    title: 'Web and devices',
    sources: [
      ['web', 'Web server'],
      ['webrequest', 'Web requests'],
      ['httpheaders', 'Web request headers'],
      ['authlog', 'Sign-ins'],
      ['relay', 'Remote sessions'],
      ['agent', 'Agent messages'],
      ['agentupdate', 'Agent updates'],
    ],
  },
  {
    title: 'Intel AMT',
    sources: [
      ['amt', 'Intel AMT manager'],
      ['webrelay', 'Intel AMT sessions'],
      ['mps', 'Intel AMT over the internet (CIRA)'],
      ['mpscmd', 'CIRA commands'],
    ],
  },
];
const sourceNames: Record<string, string> = Object.fromEntries(sourceGroups.flatMap(g => g.sources));
export const sourceName = (id: string) => sourceNames[id] ?? plain(id);

/** The issue list has its own names, sometimes with details after them: "BadWebCertHash: 12ab…". */
const issues: [start: string, text: string][] = [
  ['meshdoesnotexist', refused.UnknownGroup],
  ['invaliddomainmesh', refused.UnknownDeviceGroup],
  ['invalidmeshtype', refused.InvalidDeviceGroupType],
  ['invalidpkcssignature', refused.InvalidPKCSsignature],
  ['invalidrsasignature', refused.InvalidRSAsignature],
  ['badsignature', refused.BadSignature],
  ['badwebcerthash', refused.BadWebCertificate],
  ['invalidjson', refused.InvalidJSON],
  ['duplicateagent', refused.DuplicateAgent],
];
export const issueText = (issue: string) =>
  issues.find(([start]) => issue.toLowerCase().startsWith(start))?.[1] ?? plain(issue);

/** One thing from a message, as text. Never HTML. */
export const asText = (v: unknown): string => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
