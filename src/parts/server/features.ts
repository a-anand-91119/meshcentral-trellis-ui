import { plural } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import type { GroupUse, Uses } from './api.ts';
import { listed } from './health.ts';
import { at, type Setup, type Shape } from './setup.ts';

/* Everything MeshCentral offers but does not insist on. What is on comes from the server itself where it says so, otherwise from config.json. */

export const groups = [
  'Remote control',
  'Alerts',
  'Sign-in',
  'Data and records',
  'Adding devices',
  'Integrations',
] as const;
export interface Known {
  /** What the server said about itself when the connection opened. */
  about: Msg;
  /** Undefined when this account may not read config.json. */
  setup?: Setup;
  uses: Uses;
  /** Names of the plugins that run. */
  plugins?: string[];
  pluginsOn: boolean;
  /** Days, hours and copies of the automatic backup, in words. Empty when it is not known. */
  backups: string;
  copies: string[];
}
type State = boolean | undefined;
export type Goal = { label: string; to: string } | { label: string; groups: GroupUse };
export interface Feature {
  id: string;
  group: (typeof groups)[number];
  name: string;
  /** What it is good for, in one sentence. */
  text: string;
  /** Undefined when it is not known. */
  on: On;
  /** What config.json says, where the server tells the state itself. If they differ, the server was not restarted yet or could not start it. */
  asked?: (s: Setup) => State;
  /** How it is set up or used, while it is on. */
  note?: (k: Known) => string | undefined;
  goals?: Goal[];
  /** The lines for config.json: in "settings", in the domain, or next to them. */
  how: { at: 'settings' | 'domain' | 'top'; json: Msg; needs?: string; beware?: string; then?: string };
  /** More words the search finds. */
  also?: string;
}

const bit =
  (n: number, set: 1 | 2 = 1) =>
  ({ about }: Known): State => {
    const all = about[set === 1 ? 'features' : 'features2'];
    return typeof all === 'number' ? ((all >>> 0) & n) >>> 0 !== 0 : undefined;
  };
const not =
  (f: (k: Known) => State) =>
  (k: Known): State => {
    const v = f(k);
    return v === undefined ? undefined : !v;
  };
type On = ((k: Known) => State) & { file?: true };
/** From config.json only. The server reads that file when it starts and does not say whether it was changed since. */
const file = (f: (s: Setup) => State): On =>
  Object.assign(({ setup }: Known): State => setup && f(setup), { file: true as const });
const yes = (v: Shape | undefined) => v === true;
/** The server takes anything that is there and not empty. */
const there = (v: Shape | undefined) =>
  v !== undefined && v !== null && v !== false && !(typeof v === 'object' && !Object.keys(v).length);
const of = (n: number | undefined, all: number | undefined, one: string) =>
  n === undefined ? undefined : `${all === undefined ? n : `${n} of ${all}`} ${(all ?? n) === 1 ? one : one + 's'}`;

const chosen = 'Everybody can then choose it under Alerts, with their own address for it.';
/** Messaging apps. The number is the server's own mark for each. */
const app = (
  id: string,
  name: string,
  mark: number,
  json: unknown,
  needs: string,
  text: string,
  more: Partial<Feature> = {},
): Feature => ({
  id,
  group: 'Alerts',
  name,
  text,
  on: ({ about }) => (about.features === undefined ? undefined : ((about.userMsgProviders ?? 0) & mark) !== 0),
  asked: s => there(at(s.top, 'messaging', id)),
  goals: [{ label: 'Alerts', to: 'alerts' }],
  how: { at: 'top', json: { messaging: { [id]: json } }, needs, then: chosen },
  also: 'messaging chat app notification',
  ...more,
});

const protocols: Record<number, string> = {
  1: 'terminal',
  2: 'desktop',
  5: 'files',
  100: 'Intel AMT',
  101: 'Intel AMT',
  200: 'chat',
};
/** What is recorded, how much of it is kept and for whom, from config.json. */
function recordingNote({ about, setup, uses }: Known): string {
  const r = setup && at(setup.domain, 'sessionrecording'),
    get = (name: string) => (r && typeof r === 'object' && !Array.isArray(r) ? r[name] : undefined);
  const kinds = [
      ...new Set(
        (Array.isArray(get('protocols')) ? (get('protocols') as number[]) : []).flatMap(p => protocols[p] ?? []),
      ),
    ],
    days = get('maxrecordingdays'),
    size = get('maxrecordingsizemegabytes'),
    files = get('maxrecordings');
  const limits = [
    typeof days === 'number' && `for ${plural(days, 'day')}`,
    typeof size === 'number' && `up to ${size >= 1000 ? `${+(size / 1000).toFixed(1)} GB` : `${size} MB`}`,
    typeof files === 'number' && `the last ${plural(files, 'file')}`,
  ].filter(Boolean) as string[];
  const chosen = [
    about.devGroupSessionRecording && of(uses.recorded, uses.groups, 'device group'),
    about.usersSessionRecording && of(uses.recordedPeople, uses.people, 'account'),
    about.userGroupsSessionRecording && uses.recordedTeams !== undefined && plural(uses.recordedTeams, 'user group'),
  ].filter(Boolean) as string[];
  const limited = about.devGroupSessionRecording || about.usersSessionRecording || about.userGroupsSessionRecording;
  return (
    [
      limited
        ? chosen.length
          ? `Switched on for ${listed(chosen)}`
          : 'Only where it is switched on'
        : 'Every session is recorded',
      kinds.length && `Records ${listed(kinds)}`,
      setup && (limits.length ? `Kept ${limits.join(', ')}` : 'Kept without a limit'),
    ]
      .filter(Boolean)
      .join('. ') + '.'
  );
}
const loginRules = (s: Setup) =>
  ['min', 'max', 'upper', 'lower', 'numeric', 'nonalpha', 'reset', 'oldpasswordban', 'bancommonpasswords'].some(name =>
    there(at(s.domain, 'passwordrequirements', name)),
  );
const limitText = (v: Shape | undefined) => {
  const n = (name: string, usual: number) => {
    const x = v && typeof v === 'object' && !Array.isArray(v) ? v[name] : undefined;
    return typeof x === 'number' ? x : usual;
  };
  return `${n('count', 10)} in ${plural(n('time', 10), 'minute')}`;
};

/** The server leaves its mark out for an address that needs no second step, so without it this window cannot always tell. */
const forced = (k: Known): State => {
  const on = bit(0x40000)(k),
    steps = bit(0x1000)(k);
  if (on === undefined || steps === undefined) return undefined;
  if (!steps) return false;
  return (
    on ||
    (k.setup && !there(at(k.setup.domain, 'passwordrequirements', 'skip2factor'))
      ? false
      : k.setup && !yes(at(k.setup.domain, 'passwordrequirements', 'force2factor'))
        ? false
        : undefined)
  );
};
/** Can be kept to some accounts. The mark is only there for those. */
const tokens = (k: Known): State =>
  bit(0x80, 2)(k) ||
  (k.setup && !Array.isArray(at(k.setup.domain, 'passwordrequirements', 'logintokens')) ? false : undefined);

export const features: Feature[] = [
  /* Remote control */
  {
    id: 'recording',
    group: 'Remote control',
    name: 'Session recording',
    text: 'Keeps remote sessions on the server, to look at them again later.',
    on: bit(0x08000000),
    asked: s => there(at(s.domain, 'sessionrecording')),
    note: recordingNote,
    also: 'video record audit player',
    goals: [
      { label: 'Device groups', groups: 'recording' },
      { label: 'Recordings', to: 'recordings' },
    ],
    how: {
      at: 'domain',
      json: {
        sessionRecording: {
          onlySelectedDeviceGroups: true,
          onlySelectedUsers: true,
          onlySelectedUserGroups: true,
          protocols: [1, 2, 5, 200],
          index: true,
          maxRecordingDays: 90,
          maxRecordingSizeMegabytes: 20000,
        },
      },
      beware:
        'Recordings show everything that was on the screen and take a lot of space. Find out first whether you may record, and tell the people it concerns.',
      then: 'With the "onlySelected" lines nothing is recorded until you switch it on for a device group, an account or a user group. The numbers stand for terminal (1), desktop (2), files (5) and chat (200). Old recordings are deleted after 90 days or when all together pass 20 GB.',
    },
  },
  {
    id: 'multiplex',
    group: 'Remote control',
    name: 'Shared remote desktop',
    text: 'Several people can watch and control the same screen without slowing the device down.',
    on: file(s => yes(at(s.settings, 'desktopmultiplex')) || yes(at(s.domain, 'desktopmultiplex'))),
    also: 'multiplex viewers together',
    how: {
      at: 'settings',
      json: { desktopMultiplex: true },
      beware: 'Every remote desktop session then takes more memory and processor time on the server.',
    },
  },
  {
    id: 'webrtc',
    group: 'Remote control',
    name: 'Direct connections',
    text: 'Remote sessions go straight from the device to the browser where the network allows it, not through the server.',
    on: bit(0x80),
    asked: s => yes(at(s.settings, 'webrtc')),
    also: 'webrtc peer to peer p2p speed',
    how: {
      at: 'settings',
      json: { webRTC: true },
      beware:
        'Browsers and devices ask public servers of Google and Cloudflare for their own address, unless "webrtcConfig" in the settings names another one.',
    },
  },
  {
    id: 'rdp',
    group: 'Remote control',
    name: 'Windows remote desktop (RDP)',
    text: 'Opens the remote desktop that is built into Windows, in the browser.',
    on: not(bit(0x40000000)),
    asked: s => at(s.domain, 'mstsc') !== false,
    also: 'mstsc',
    how: { at: 'domain', json: { mstsc: true } },
  },
  {
    id: 'vnc',
    group: 'Remote control',
    name: 'VNC',
    text: 'Opens a VNC screen in the browser, for devices that have a VNC server.',
    on: not(bit(0x20000000)),
    asked: s => at(s.domain, 'novnc') !== false,
    also: 'novnc',
    how: { at: 'domain', json: { novnc: true } },
  },
  {
    id: 'ssh',
    group: 'Remote control',
    name: 'SSH and SFTP',
    text: 'Terminal and files over SSH in the browser, with an account of the device.',
    on: bit(0x200, 2),
    asked: s => yes(at(s.domain, 'ssh')),
    also: 'terminal files linux',
    how: {
      at: 'domain',
      json: { ssh: true },
      then: 'The device needs an SSH server. The buttons are then on its Terminal and Files pages.',
    },
  },
  {
    id: 'webpages',
    group: 'Remote control',
    name: 'Web pages of devices',
    text: 'Opens the web page of a printer, router or other machine through a device next to it.',
    on: file(s => Number(at(s.settings, 'relayport')) > 0 || there(at(s.settings, 'relaydns'))),
    also: 'relay http https relayport relaydns',
    note: ({ setup }) => {
      const port = setup && !there(at(setup.settings, 'relaydns')) && at(setup.settings, 'relayport');
      return typeof port === 'number' ? `Uses port ${port}.` : undefined;
    },
    how: {
      at: 'settings',
      json: { relayPort: 4430 },
      needs:
        'A free port that browsers can reach, so it has to be open in the firewall. Instead of a port you can give a second web address of this server, with "relayDNS".',
    },
  },
  {
    id: 'guests',
    group: 'Remote control',
    name: 'Guest links',
    text: 'Lets somebody without an account use one device for a limited time.',
    on: ({ about }) => (about.features === undefined ? undefined : about.guestdevicesharing !== false),
    asked: s => at(s.domain, 'guestdevicesharing') !== false,
    also: 'share sharing link',
    note: ({ about }) =>
      about.guestdevicesharingmaxtime
        ? `One link lasts at most ${plural(about.guestdevicesharingmaxtime, 'minute')}.`
        : 'You make them on the page of a device, under Share.',
    how: {
      at: 'domain',
      json: { guestDeviceSharing: { maxSessionTime: 120 } },
      then: 'Without "maxSessionTime" a link may last as long as you like. The number is in minutes.',
    },
  },
  {
    id: 'words',
    group: 'Remote control',
    name: 'Own words on the device',
    text: 'Your own text when the person at the device is asked or told about a session.',
    on: file(s => there(at(s.domain, 'consentmessages')) || there(at(s.domain, 'notificationmessages'))),
    also: 'consent notification message prompt text',
    how: {
      at: 'domain',
      json: {
        consentMessages: {
          title: 'Example support',
          desktop: '{0} would like to see your screen. Is that all right?',
          terminal: '{0} would like to open a terminal. Is that all right?',
          files: '{0} would like to open your files. Is that all right?',
          consentTimeout: 30,
        },
        notificationMessages: {
          title: 'Example support',
          desktop: '{0} sees your screen.',
          terminal: '{0} opened a terminal.',
          files: '{0} opened your files.',
        },
      },
      then: '{0} becomes the name of the person who connects, {1} their username. Who is asked at all is set per device group and account.',
    },
  },
  {
    id: 'phrases',
    group: 'Remote control',
    name: 'Saved texts for everyone',
    text: 'Texts that can be typed into a remote desktop with one click.',
    on: ({ about }) => (about.features === undefined ? undefined : !!about.preConfiguredRemoteInput?.length),
    asked: s => there(at(s.domain, 'preconfiguredremoteinput')),
    also: 'preconfigured remote input phrases type',
    note: ({ about }) =>
      `${plural(about.preConfiguredRemoteInput?.length ?? 0, 'text')}, in the menu of the remote desktop.`,
    how: {
      at: 'domain',
      json: { preConfiguredRemoteInput: [{ name: 'Greeting', value: 'Hello, this is the support team.' }] },
      beware: 'Everybody who signs in can read these texts, so do not put passwords in them.',
      then: 'Your own texts, only for you, need no change here. Add them in the remote desktop.',
    },
  },
  {
    id: 'scripts',
    group: 'Remote control',
    name: 'Saved scripts for everyone',
    text: 'Commands that are ready to run on a device, kept in the configuration.',
    on: ({ about }) => (about.features === undefined ? undefined : !!about.preConfiguredScripts?.length),
    asked: s => there(at(s.domain, 'preconfiguredscripts')),
    also: 'preconfigured commands powershell',
    note: ({ about }) => `${plural(about.preConfiguredScripts?.length ?? 0, 'script')}, under Run on a device.`,
    how: {
      at: 'domain',
      json: {
        preConfiguredScripts: [
          { name: 'Network settings', type: 'bat', cmd: 'ipconfig /all' },
          { name: 'Disk space', type: 'sh', cmd: 'df -h' },
        ],
      },
      then: 'The type is bat, ps1, sh or agent. Instead of "cmd" you can give "file", the name of a file in meshcentral-data. The Scripts page needs no change here.',
    },
  },

  /* Alerts */
  {
    id: 'email',
    group: 'Alerts',
    name: 'Email',
    text: 'Sends notifications, invitations, sign-in codes and new passwords.',
    on: bit(0x4000, 2),
    asked: s => ['smtp', 'sendgrid', 'sendmail'].some(name => there(at(s.top, name)) || there(at(s.domain, name))),
    also: 'smtp mail sendgrid',
    goals: [{ label: 'Alerts', to: 'alerts' }],
    how: {
      at: 'top',
      json: {
        smtp: {
          host: 'smtp.example.com',
          port: 587,
          from: 'mesh@example.com',
          user: 'mesh@example.com',
          pass: 'the password',
          tls: false,
        },
      },
      needs:
        'An email account that may send over SMTP. Your email provider names the host. For port 465 set "tls" to true.',
    },
  },
  {
    id: 'sms',
    group: 'Alerts',
    name: 'Text messages',
    text: 'Sends notifications and sign-in codes to phones.',
    on: bit(0x02000000),
    asked: s => there(at(s.top, 'sms')),
    note: ({ uses }) =>
      uses.phones === undefined ? undefined : `${of(uses.phones, uses.people, 'account')} with a phone number.`,
    also: 'sms phone twilio plivo telnyx',
    goals: [{ label: 'Alerts', to: 'alerts' }],
    how: {
      at: 'top',
      json: { sms: { provider: 'twilio', sid: 'AC, the account SID', auth: 'the auth token', from: '+15550100' } },
      needs:
        'An account with Twilio, Plivo or Telnyx, or any service that takes messages through a web address. Every message costs money there.',
      beware: 'The account SID of Twilio starts with AC. With anything else in its place the server does not start.',
    },
  },
  {
    id: 'push',
    group: 'Alerts',
    name: 'Browser notifications',
    text: 'Notifications arrive on a computer or phone even when this page is closed.',
    on: bit(8, 2),
    asked: s => there(at(s.settings, 'webpush', 'email')),
    note: ({ uses }) =>
      uses.browsers === undefined ? undefined : `${of(uses.browsers, uses.people, 'account')} allowed it.`,
    also: 'web push',
    goals: [{ label: 'Alerts', to: 'alerts' }],
    how: {
      at: 'settings',
      json: { webPush: { email: 'you@example.com' } },
      needs:
        'Your email address. The makers of the browsers get it with every notification, to reach you if something is wrong.',
    },
  },
  app(
    'slack',
    'Slack',
    256,
    true,
    'Nothing for the server. Each account gives a webhook address of its own Slack.',
    'Sends notifications to a Slack channel.',
  ),
  app(
    'ntfy',
    'ntfy',
    64,
    true,
    'Nothing for the server. Each account names a topic. Without more settings the public server ntfy.sh is used, and everybody who knows a topic can read it there.',
    'Sends notifications to the ntfy app.',
  ),
  app(
    'telegram',
    'Telegram',
    1,
    { apiid: 1234567, apihash: 'the API hash', bottoken: 'the bot token' },
    'An API ID and hash from my.telegram.org and a bot from @BotFather.',
    'Sends notifications and sign-in codes with a Telegram bot.',
  ),
  app('discord', 'Discord', 4, {}, '', 'Sends notifications and sign-in codes with a Discord bot.', {
    how: {
      at: 'top',
      json: { messaging: { discord: { serverurl: 'https://discord.gg/example', token: 'the bot token' } } },
      needs: 'A Discord bot, and a Discord server that it and the people who want messages have joined.',
      beware: 'With a wrong token, or while Discord cannot be reached, the server does not start.',
      then: chosen,
    },
  }),
  app(
    'pushover',
    'Pushover',
    32,
    { token: 'the application token' },
    'An application made at pushover.net.',
    'Sends notifications to the Pushover app.',
  ),
  app(
    'zulip',
    'Zulip',
    128,
    { site: 'https://chat.example.com', email: 'mesh-bot@example.com', api_key: 'the key of the bot' },
    'A bot in your Zulip, with its email address and key.',
    'Sends notifications and sign-in codes with a Zulip bot.',
  ),
  app(
    'callmebot',
    'Signal, WhatsApp and others with CallMeBot',
    16,
    true,
    'Nothing for the server. Each account registers with the free service callmebot.com.',
    'Sends notifications to Signal, WhatsApp, Facebook or Telegram.',
    { also: 'messaging signal whatsapp facebook telegram callmebot' },
  ),
  app(
    'xmpp',
    'XMPP',
    8,
    { service: 'xmpp.example.com', credentials: { username: 'mesh', password: 'the password' } },
    'An account on an XMPP server, for the messages to come from.',
    'Sends notifications and sign-in codes with XMPP, also called Jabber.',
    { also: 'messaging jabber' },
  ),
  {
    id: 'android',
    group: 'Alerts',
    name: 'Messages to Android devices',
    text: 'Reaches phones and tablets with the Android agent while the app is closed.',
    on: bit(2, 2),
    asked: s =>
      yes(at(s.settings, 'publicpushnotifications')) ||
      there(at(s.top, 'firebase')) ||
      there(at(s.top, 'firebaserelay')),
    also: 'firebase push phone',
    how: {
      at: 'settings',
      json: { publicPushNotifications: true },
      beware: 'The messages go through alt.meshcentral.com, a server of the makers of MeshCentral.',
    },
  },

  /* Sign-in */
  {
    id: 'twostep',
    group: 'Sign-in',
    name: 'Two-step sign-in',
    text: 'Asks for a code or a key after the password.',
    on: bit(0x1000),
    asked: s => !yes(at(s.settings, 'no2factorauth')),
    note: ({ uses }) =>
      uses.twoStep === undefined ? undefined : `${of(uses.twoStep, uses.people, 'account')} with a second step.`,
    also: '2fa otp authenticator mfa',
    goals: [
      { label: 'Users', to: 'users' },
      { label: 'Your account', to: 'account' },
    ],
    how: {
      at: 'settings',
      json: { no2FactorAuth: false },
      needs: 'A full web address for the server, such as mesh.example.com.',
    },
  },
  {
    id: 'force',
    group: 'Sign-in',
    name: 'Second step for everybody',
    text: 'People have to add a second step before they can use the server.',
    on: forced,
    asked: s => yes(at(s.domain, 'passwordrequirements', 'force2factor')),
    note: ({ setup }) =>
      setup && there(at(setup.domain, 'passwordrequirements', 'skip2factor'))
        ? 'Not from the addresses under "skip2Factor" in config.json.'
        : undefined,
    also: '2fa required mandatory force',
    goals: [{ label: 'Users', to: 'users' }],
    how: {
      at: 'domain',
      json: { passwordRequirements: { force2factor: true } },
      beware:
        'Accounts without a second step have to add one the next time they sign in. Programs that sign in with a password need a login token instead.',
    },
  },
  {
    id: 'passkeys',
    group: 'Sign-in',
    name: 'Security keys and passkeys',
    text: 'A key, fingerprint or face as the second step.',
    on: k => {
      const a = bit(0x20000)(k),
        b = bit(0x1000)(k);
      return a === undefined ? undefined : a && b;
    },
    asked: s => !yes(at(s.settings, 'no2factorauth')),
    also: 'fido webauthn yubikey fingerprint',
    goals: [{ label: 'Your account', to: 'account' }],
    how: { at: 'settings', json: { no2FactorAuth: false }, then: 'It comes with two-step sign-in.' },
  },
  {
    id: 'yubikey',
    group: 'Sign-in',
    name: 'YubiKey codes',
    text: 'The code a YubiKey types, for programs and browsers that cannot use it as a security key.',
    on: bit(0x4000),
    asked: s => there(at(s.domain, 'yubikey')),
    also: 'otp yubico',
    goals: [{ label: 'Your account', to: 'account' }],
    how: {
      at: 'domain',
      json: { yubikey: { id: '12345', secret: 'the secret key' } },
      needs: 'An ID and a key from upgrade.yubico.com/getapikey, free of charge. Yubico checks every code.',
    },
  },
  {
    id: 'duo',
    group: 'Sign-in',
    name: 'Duo',
    text: 'The Duo app as the second step.',
    on: bit(0x20000000, 2),
    asked: s => there(at(s.domain, 'duo2factor')),
    also: '2fa cisco',
    goals: [{ label: 'Your account', to: 'account' }],
    how: {
      at: 'domain',
      json: {
        duo2factor: {
          integrationkey: 'the client ID',
          secretkey: 'the client secret',
          apihostname: 'api-example.duosecurity.com',
        },
      },
      needs: 'An account with Duo, and an application of the type "Web SDK" in it.',
    },
  },
  {
    id: 'tokens',
    group: 'Sign-in',
    name: 'Login tokens',
    text: 'A second username and password for programs, which can be taken back at any time.',
    on: tokens,
    asked: s => at(s.domain, 'passwordrequirements', 'logintokens') !== false,
    note: ({ setup }) =>
      setup && Array.isArray(at(setup.domain, 'passwordrequirements', 'logintokens'))
        ? 'Only for the accounts named in config.json.'
        : undefined,
    also: 'api meshctrl',
    goals: [{ label: 'Your account', to: 'account' }],
    how: { at: 'domain', json: { passwordRequirements: { loginTokens: true } } },
  },
  {
    id: 'sso',
    group: 'Sign-in',
    name: 'Single sign-on',
    text: 'People sign in with the account they already have, for example from Microsoft, Google or your own provider.',
    on: file(s => there(at(s.domain, 'authstrategies'))),
    also: 'sso oidc openid saml azure entra google github jumpcloud',
    how: {
      at: 'domain',
      json: {
        authStrategies: {
          oidc: {
            issuer: { issuer: 'https://login.example.com' },
            client: { client_id: 'the client ID', client_secret: 'the client secret' },
            newAccounts: true,
          },
        },
      },
      needs:
        'An application at your provider. Give it the address of this server followed by /auth-oidc-callback as the place to return to.',
      beware:
        'With "newAccounts" everybody your provider lets in gets an account here. It has no devices until you give it some.',
    },
  },
  {
    id: 'ldap',
    group: 'Sign-in',
    name: 'Company directory (LDAP)',
    text: 'People sign in with the password of the company directory, for example Active Directory.',
    on: bit(0x80000),
    asked: s => there(at(s.domain, 'auth')),
    also: 'active directory sspi domain',
    how: {
      at: 'domain',
      json: {
        auth: 'ldap',
        ldapUserName: 'sAMAccountName',
        ldapUserKey: 'sAMAccountName',
        ldapOptions: {
          url: 'ldaps://dc.example.com:636',
          bindDN: 'CN=mesh,CN=Users,DC=example,DC=com',
          bindCredentials: 'the password',
          searchBase: 'DC=example,DC=com',
          searchFilter: '(sAMAccountName={{username}})',
        },
      },
      needs: 'The address of the directory, and an account that may search in it.',
      beware:
        'It replaces the passwords kept here. Nobody can sign in with those any more, administrators included. Name a group of the directory in "ldapSiteAdminGroups", whose people become administrators here, and try it on a second server first.',
    },
  },
  {
    id: 'accounts',
    group: 'Sign-in',
    name: 'People make their own account',
    text: 'Puts "Create account" on the sign-in page.',
    on: file(s => there(at(s.domain, 'newaccounts'))),
    also: 'register registration new accounts',
    goals: [{ label: 'Users', to: 'users' }],
    how: {
      at: 'domain',
      json: { newAccounts: true, newAccountsPass: 'a word you tell them' },
      beware: 'Without "newAccountsPass" everybody who can open the page can make an account.',
    },
  },
  {
    id: 'rules',
    group: 'Sign-in',
    name: 'Rules for passwords',
    text: 'How long and how varied a password has to be, and when it has to be changed.',
    on: file(loginRules),
    also: 'length strength expire',
    note: ({ setup }) => {
      const n = setup && at(setup.domain, 'passwordrequirements', 'min'),
        reset = setup && at(setup.domain, 'passwordrequirements', 'reset');
      return (
        [
          typeof n === 'number' && `At least ${plural(n, 'character')}.`,
          typeof reset === 'number' && `To be changed after ${plural(reset, 'day')}.`,
        ]
          .filter(Boolean)
          .join(' ') || undefined
      );
    },
    how: {
      at: 'domain',
      json: { passwordRequirements: { min: 10, upper: 1, lower: 1, numeric: 1, banCommonPasswords: true } },
      then: 'They count for new passwords. Those people have now stay valid.',
    },
  },
  {
    id: 'tries',
    group: 'Sign-in',
    name: 'Limit on wrong passwords',
    text: 'Refuses an address for a while after too many wrong passwords or second steps.',
    on: file(s => at(s.settings, 'maxinvalidlogin') !== false),
    note: ({ setup }) => setup && `${limitText(at(setup.settings, 'maxinvalidlogin'))}.`,
    also: 'brute force rate limit block',
    goals: [{ label: 'Sign-ins', to: 'server-signins' }],
    how: {
      at: 'settings',
      json: {
        maxInvalidLogin: { count: 10, time: 10, coolofftime: 10 },
        maxInvalid2fa: { count: 10, time: 10, coolofftime: 10 },
      },
      then: 'Ten wrong tries within 10 minutes, and the address is refused for 10 more. Addresses that only differ in the last number count as one, unless you add "blocking": "ip".',
    },
  },
  {
    id: 'peopleip',
    group: 'Sign-in',
    name: 'People only from known addresses',
    text: 'Opens the sign-in page only for the networks you list.',
    on: file(s => there(at(s.domain, 'userallowedip')) || there(at(s.settings, 'userallowedip'))),
    also: 'ip restriction allow list firewall vpn',
    how: {
      at: 'domain',
      json: { userAllowedIP: '127.0.0.1,192.0.2.0/24,10.0.0.0/8' },
      beware:
        'If your own address is not on the list, you lock yourself out. Only changing the file on the server helps then.',
    },
  },
  {
    id: 'idle',
    group: 'Sign-in',
    name: 'Limit on idle time',
    text: 'Ends what is open in the browser after some time without a click or a key.',
    on: ({ about }) => (about.features === undefined ? undefined : !!about.timeout),
    asked: s => Number(at(s.domain, 'usersessionidletimeout')) > 0,
    note: ({ about }) =>
      `After ${plural(Math.round(about.timeout / 60000), 'minute')} ${about.logoutonidlesessiontimeout === false ? 'remote sessions are closed. People stay signed in' : 'people are signed out'}.`,
    also: 'timeout inactive sign out logout',
    how: {
      at: 'domain',
      json: { userSessionIdleTimeout: 60, logoutOnIdleSessionTimeout: true },
      then: 'The number is in minutes. With false in the second line only remote sessions are closed, and people stay signed in.',
    },
  },
  {
    id: 'key',
    group: 'Sign-in',
    name: 'Secret word in the address',
    text: 'The sign-in page only opens for people who know the full address.',
    on: file(s => there(at(s.domain, 'loginkey'))),
    also: 'login key hidden url',
    how: {
      at: 'domain',
      json: { loginKey: 'aLongWord' },
      beware:
        'The page then only opens with ?key=aLongWord at the end of the address, here as well. Tell everybody before you restart the server. Use only letters and digits, otherwise the server does not start.',
    },
  },

  /* Data and records */
  {
    id: 'backup',
    group: 'Data and records',
    name: 'Automatic backups',
    text: 'Makes a copy of all data and settings on the server.',
    on: file(s => {
      const b = at(s.settings, 'autobackup');
      return b !== false;
    }),
    note: ({ backups }) => backups || undefined,
    also: 'zip restore',
    goals: [{ label: 'Overview', to: 'server' }],
    how: {
      at: 'settings',
      json: { autoBackup: { backupHour: 3, keepLastDaysBackup: 14, zipPassword: 'a password' } },
      beware: 'Without the "zipPassword" a backup cannot be opened. Keep it somewhere else than on this server.',
    },
  },
  {
    id: 'copies',
    group: 'Data and records',
    name: 'Copies of backups elsewhere',
    text: 'Sends every automatic backup to WebDAV, S3 or Google Drive as well.',
    on: file(s => ['webdav', 's3', 'googledrive'].some(place => there(at(s.settings, 'autobackup', place)))),
    note: ({ copies }) => (copies.length ? `To ${listed(copies)}.` : undefined),
    also: 'webdav s3 google drive cloud',
    goals: [{ label: 'Overview', to: 'server' }],
    how: {
      at: 'settings',
      json: {
        autoBackup: {
          webDAV: { url: 'https://files.example.com/backup', username: 'mesh', password: 'the password', maxFiles: 14 },
        },
      },
      needs: 'Space on a WebDAV server, such as Nextcloud. S3 and Google Drive have settings of their own.',
      beware: 'A backup holds everything the server knows. Protect it with a "zipPassword" in the same place.',
    },
  },
  {
    id: 'removal',
    group: 'Data and records',
    name: 'Remove devices that never come back',
    text: 'Deletes devices that have not connected for a number of days.',
    on: ({ about, uses }) =>
      about.features === undefined ? undefined : !!about.autoremoveinactivedevices || uses.removing > 0,
    asked: s => Number(at(s.domain, 'autoremoveinactivedevices')) > 0,
    also: 'inactive expire delete clean',
    goals: [{ label: 'Device groups', groups: 'removal' }],
    note: ({ about, uses }) =>
      [
        about.autoremoveinactivedevices && `After ${plural(about.autoremoveinactivedevices, 'day')}`,
        uses.removing &&
          `${plural(uses.removing, 'device group')} with a time of ${uses.removing === 1 ? 'its' : 'their'} own`,
      ]
        .filter(Boolean)
        .join(', ') + '.',
    how: {
      at: 'domain',
      json: { autoRemoveInactiveDevices: 180 },
      beware: 'The server looks every hour and deletes such devices with their notes and history, without asking.',
      then: 'For a single device group this needs no change here. Set the days in its settings.',
    },
  },
  {
    id: 'map',
    group: 'Data and records',
    name: 'Places of devices',
    text: 'Lets you give devices a place and see them on the map.',
    on: bit(0x8000),
    asked: s => yes(at(s.domain, 'geolocation')),
    note: ({ uses }) => `${plural(uses.placed, 'device')} with a place.`,
    also: 'map location geolocation gps',
    goals: [{ label: 'Devices', to: 'devices' }],
    how: { at: 'domain', json: { geoLocation: true } },
  },
  {
    id: 'iplocation',
    group: 'Data and records',
    name: 'Place from the internet address',
    text: 'Finds out roughly where a device is, from its internet connection.',
    on: file(s => yes(at(s.domain, 'iplocation'))),
    also: 'map geo ipinfo',
    how: {
      at: 'domain',
      json: { geoLocation: true, ipLocation: true },
      beware:
        'Each device asks the outside service ipinfo.io, which so learns its address. The place is often only the next larger town.',
    },
  },
  {
    id: 'log',
    group: 'Data and records',
    name: 'Sign-in log file',
    text: 'Writes every sign-in and every wrong password to a file, for programs such as fail2ban.',
    on: file(s => there(at(s.settings, 'authlog'))),
    also: 'authlog fail2ban security',
    how: {
      at: 'settings',
      json: { authLog: '/var/log/meshcentral-auth.log' },
      needs: 'A folder the server may write to. The file only grows, so have it rotated.',
    },
  },
  {
    id: 'local',
    group: 'Data and records',
    name: 'Recording in your browser',
    text: 'Saves a remote desktop session as a file on your own computer.',
    on: not(bit(0x400, 2)),
    asked: s => at(s.domain, 'localsessionrecording') !== false,
    also: 'local session record',
    how: { at: 'domain', json: { localSessionRecording: true } },
  },

  /* Adding devices */
  {
    id: 'invites',
    group: 'Adding devices',
    name: 'Invitation codes',
    text: 'People type a short code on a web page to get the agent for the right device group.',
    on: bit(0x01000000),
    asked: s => yes(at(s.domain, 'agentinvitecodes')),
    note: ({ uses }) => `${of(uses.invited, uses.groups, 'device group')} with a code.`,
    also: 'invite install agent',
    goals: [{ label: 'Device groups', groups: 'invites' }],
    how: {
      at: 'domain',
      json: { agentInviteCodes: true },
      then: 'You set the codes in the settings of each device group.',
    },
  },
  {
    id: 'kvm',
    group: 'Adding devices',
    name: 'KVM switches over the network',
    text: 'Shows what is connected to a KVM or power switch as devices, for machines without an agent.',
    on: bit(0x10000, 2),
    asked: s => yes(at(s.domain, 'ipkvm')),
    note: ({ uses }) =>
      uses.kvm ? `${plural(uses.kvm, 'device group')} of this kind.` : 'No device group of this kind yet.',
    also: 'ip-kvm raritan webpowerswitch',
    how: {
      at: 'domain',
      json: { ipkvm: true },
      needs: 'A Raritan Dominion KX III or a WebPowerSwitch 7.',
      then: 'Make a new device group and choose "IP-KVM or power switch" as its kind.',
    },
  },
  {
    id: 'agentsip',
    group: 'Adding devices',
    name: 'Devices only from known addresses',
    text: 'Lets agents connect only from the networks you list.',
    on: file(s => there(at(s.domain, 'agentallowedip')) || there(at(s.settings, 'agentallowedip'))),
    also: 'ip restriction agent allow list',
    how: {
      at: 'domain',
      json: { agentAllowedIP: '192.0.2.0/24,10.0.0.0/8' },
      beware: 'Devices anywhere else are offline from then on, for example laptops at home.',
    },
  },
  {
    id: 'newip',
    group: 'Adding devices',
    name: 'New devices only from known addresses',
    text: 'Devices that are already here connect from everywhere, new ones only from the networks you list.',
    on: file(s => there(at(s.domain, 'agentallowedipnewagents')) || there(at(s.settings, 'agentallowedipnewagents'))),
    also: 'ip restriction enroll',
    how: { at: 'domain', json: { agentAllowedIPNewAgents: '192.0.2.0/24,10.0.0.0/8' } },
  },
  {
    id: 'newrate',
    group: 'Adding devices',
    name: 'Limit on new devices',
    text: 'Stops an address that adds many devices in a short time.',
    on: file(s => there(at(s.settings, 'agentenrollmentratelimitbyip'))),
    also: 'enrollment rate limit',
    note: ({ setup }) => {
      const r = (name: string) => setup && at(setup.settings, 'agentenrollmentratelimitbyip', name),
        n = r('agents'),
        m = r('minutes');
      return typeof n === 'number' && typeof m === 'number'
        ? `${plural(n, 'device')} in ${plural(m, 'minute')}.`
        : undefined;
    },
    how: {
      at: 'settings',
      json: { agentEnrollmentRateLimitByIP: { agents: 20, minutes: 10 } },
      beware:
        'All agents behind an address that reaches the limit are refused for a while. A whole office often shares one address, so choose the number with that in mind.',
    },
  },
  {
    id: 'download',
    group: 'Adding devices',
    name: 'Agent only for signed-in people',
    text: 'Nobody can download the agent without signing in first.',
    on: file(s => yes(at(s.domain, 'lockagentdownload')) || yes(at(s.settings, 'lockagentdownload'))),
    also: 'lock agent download',
    how: {
      at: 'domain',
      json: { lockAgentDownload: true },
      beware:
        'Invitation links and codes stop working for people without an account, and so do install commands that fetch the agent.',
    },
  },

  /* Integrations */
  {
    id: 'plugins',
    group: 'Integrations',
    name: 'Plugins',
    text: 'Adds functions other people have made for MeshCentral.',
    on: k => k.pluginsOn || (k.setup ? yes(at(k.setup.settings, 'plugins', 'enabled')) : undefined),
    note: ({ plugins }) => (plugins ? `${plugins.length ? plugins.length : 'None'} running.` : undefined),
    goals: [{ label: 'Plugins', to: 'server-plugins' }],
    how: {
      at: 'settings',
      json: { plugins: { enabled: true } },
      beware: 'A plugin can do everything the server can. Only add those you trust.',
    },
  },
  {
    id: 'router',
    group: 'Integrations',
    name: 'MeshCentral Router and MeshCmd',
    text: 'Programs for your own computer that reach a port of a device, or work from the command line.',
    on: () => true,
    note: () => 'Always there. In the menu of the device list.',
    also: 'port forwarding tunnel tools download',
    goals: [{ label: 'Devices', to: 'devices' }],
    how: { at: 'domain', json: {} },
  },
  {
    id: 'routerlinks',
    group: 'Integrations',
    name: 'Own links for MeshCentral Router',
    text: 'Puts links on devices that open one of your programs through MeshCentral Router.',
    on: ({ about }) => (about.features === undefined ? undefined : !!about.devicemeshrouterlinks),
    asked: s => there(at(s.domain, 'devicemeshrouterlinks')),
    also: 'device links port',
    how: {
      at: 'domain',
      json: {
        deviceMeshRouterLinks: {
          rdp: true,
          ssh: true,
          scp: true,
          extralinks: [{ name: 'Web page', protocol: 'https', port: 443 }],
        },
      },
      needs: 'MeshCentral Router on the computer of everybody who uses the links.',
    },
  },
  {
    id: 'amt',
    group: 'Integrations',
    name: 'Intel AMT',
    text: 'Switches computers with Intel AMT on and off, and reaches them without a running system.',
    on: bit(1, 2),
    asked: s => at(s.settings, 'amtmanager') !== false,
    note: ({ uses }) => `${plural(uses.amt, 'device')} with Intel AMT activated.`,
    also: 'vpro management power',
    how: { at: 'settings', json: { amtManager: true } },
  },
  {
    id: 'cira',
    group: 'Integrations',
    name: 'Intel AMT over the internet',
    text: 'Computers with Intel AMT stay reachable from outside your network, even while they are off.',
    on: not(bit(0x400)),
    asked: s => at(s.settings, 'mpsport') !== 0,
    note: ({ about }) => (about.mpsport ? `Uses port ${about.mpsport}.` : undefined),
    also: 'cira mps vpro',
    how: {
      at: 'settings',
      json: { mpsPort: 4433 },
      needs: 'Port 4433 open to the internet, and a server name that can be reached from there.',
    },
  },
  {
    id: 'acm',
    group: 'Integrations',
    name: 'Full control of Intel AMT',
    text: 'Activates Intel AMT so that nobody at the computer has to agree to a session.',
    on: ({ about }) => (about.features === undefined ? undefined : !!about.amtAcmFqdn?.length),
    asked: s => there(at(s.domain, 'amtacmactivation')),
    also: 'acm admin control mode certificate',
    how: {
      at: 'domain',
      json: {
        amtAcmActivation: {
          certs: {
            mycompany: {
              certfiles: ['amtacm-vprocert.crt', 'amtacm-intermediate.crt', 'amtacm-root.crt'],
              keyfile: 'amtacm-vprocert.key',
            },
          },
        },
      },
      needs:
        'A certificate for Intel vPro, bought for the domain name of your network. Its files go into meshcentral-data.',
      beware: 'Put the files there first. If the key is missing, the server does not start.',
    },
  },
  {
    id: 'mqtt',
    group: 'Integrations',
    name: 'MQTT',
    text: 'Small devices and programs exchange messages with the server over MQTT.',
    on: bit(0x00400000),
    asked: s => there(at(s.settings, 'mqtt')),
    also: 'iot broker messages',
    note: () => 'You get the sign-in for a device on its page.',
    how: {
      at: 'settings',
      json: { mqtt: { auth: { keyid: 'mesh', key: 'a long random text' } } },
      then: 'The server makes the passwords of all devices from this key, so choose it once and do not change it.',
    },
  },
  {
    id: 'meeting',
    group: 'Integrations',
    name: 'Another service for calls and chat',
    text: 'Offers a meeting page of yours next to the built-in chat.',
    on: ({ about }) => (about.features === undefined ? undefined : !!about.altmessenging?.length),
    asked: s => there(at(s.domain, 'altmessenging')),
    also: 'jitsi video call messenger',
    how: {
      at: 'domain',
      json: { altMessenging: [{ name: 'Video call', url: 'https://meet.example.com/support-{0}' }] },
      then: 'On a device {0} becomes the number of that device, so everybody who opens the link from there meets in the same room.',
    },
  },
  {
    id: 'framing',
    group: 'Integrations',
    name: 'Inside another web page',
    text: 'Lets a page of yours show this interface in a frame.',
    on: bit(0x20),
    asked: s =>
      there(at(s.settings, 'allowedframingorigins')) ||
      there(at(s.domain, 'allowedframingorigins')) ||
      there(at(s.settings, 'allowframing')),
    also: 'iframe embed portal',
    how: { at: 'domain', json: { allowedFramingOrigins: ['https://portal.example.com'] } },
  },
  {
    id: 'links',
    group: 'Integrations',
    name: 'Links that sign people in',
    text: 'Another program of yours can open this interface without a password.',
    on: file(s => yes(at(s.settings, 'allowlogintoken'))),
    also: 'login token url embed',
    how: {
      at: 'settings',
      json: { allowLoginToken: true },
      beware: 'Whoever has such a link is signed in as that person.',
      then: 'The links are made on the server with the key that "node node_modules/meshcentral --logintokenkey" prints.',
    },
  },
  {
    id: 'metrics',
    group: 'Integrations',
    name: 'Numbers for monitoring',
    text: 'Lets Prometheus read how many devices, people and sessions there are.',
    on: file(s => there(at(s.settings, 'prometheus'))),
    also: 'prometheus grafana metrics',
    how: {
      at: 'settings',
      json: { prometheus: 9464 },
      beware: 'The page on this port has no password. Close it to the outside in the firewall.',
    },
  },
];

/** The state of one feature. "waiting" means that config.json asks for it but the server does not have it. */
export type Status = 'on' | 'off' | 'waiting' | 'unknown';
export function statusOf(f: Feature, k: Known): Status {
  const on = f.on(k);
  return on === undefined ? 'unknown' : on ? 'on' : k.setup && f.asked?.(k.setup) ? 'waiting' : 'off';
}
/** The lines for config.json, without the outer brackets. */
export const snippet = (f: Feature) =>
  JSON.stringify(f.how.json, null, 2)
    .split('\n')
    .slice(1, -1)
    .map(l => l.slice(2))
    .join('\n')
    .replace(/\[\n\s+([\d,\s]+?)\n\s+\]/g, (_, list: string) => `[${list.replace(/\s+/g, ' ')}]`);
/** Names in the snippet that config.json already has in that place. Adding them a second time would throw away what is there. */
export const already = (f: Feature, setup?: Setup) =>
  setup ? Object.keys(f.how.json).filter(name => setup[f.how.at][name.toLowerCase()] !== undefined) : [];
