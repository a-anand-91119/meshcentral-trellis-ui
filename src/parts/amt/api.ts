import type { Device } from '../../data/types.ts';
import type { Msg } from '../../live/api.ts';

export const sections = {
  'System status':
    'CIM_ServiceAvailableToElement *AMT_GeneralSettings *AMT_SetupAndConfigurationService CIM_SoftwareIdentity *AMT_BootCapabilities *IPS_PowerManagementService',
  'Hardware inventory':
    '*CIM_ComputerSystemPackage CIM_SystemPackaging *CIM_Chassis CIM_Chip *CIM_Card *CIM_BIOSElement CIM_Processor CIM_PhysicalMemory CIM_MediaAccessDevice CIM_PhysicalPackage *CIM_Battery',
  'Event log': 'AMT_MessageLog',
  'Audit log': 'AMT_AuditLog',
  Storage: '',
  'Wired network': '*AMT_GeneralSettings AMT_EthernetPortSettings IPS_IPv6PortSettings *AMT_8021XProfile',
  Wireless:
    '*CIM_WiFiPort *CIM_WiFiEndpoint CIM_WiFiEndpointSettings *AMT_WiFiPortConfigurationService CIM_IEEE8021xSettings *CIM_WiFiPortCapabilities',
  'Internet access':
    '*AMT_EnvironmentDetectionSettingData AMT_ManagementPresenceRemoteSAP AMT_RemoteAccessPolicyAppliesToMPS AMT_RemoteAccessPolicyRule *AMT_UserInitiatedConnectionService *IPS_HTTPProxyService IPS_HTTPProxyAccessPoint',
  Accounts: '',
  'Agent presence':
    '*AMT_AgentPresenceCapabilities AMT_AgentPresenceWatchdog AMT_AgentPresenceWatchdogAction AMT_StateTransitionCondition',
  'Wake alarms': 'IPS_AlarmClockOccurrence',
  'Power policy': 'AMT_SystemPowerScheme CIM_ElementSettingData',
  Security: 'AMT_TLSSettingData AMT_PublicKeyCertificate AMT_TLSCredentialContext AMT_PublicPrivateKeyPair',
  Features:
    '*AMT_RedirectionService *CIM_KVMRedirectionSAP *IPS_OptInService *IPS_KVMRedirectionSettingData *CIM_BootService',
  'System defense':
    'AMT_SystemDefensePolicy AMT_NetworkPortSystemDefensePolicy AMT_Hdr8021Filter AMT_IPHeadersFilter AMT_NetworkFilter',
};
export type Section = keyof typeof sections;
export type Row = { source: string; data: Msg };
export type Update =
  | 'clock'
  | 'general'
  | 'environment'
  | 'wired'
  | 'wireless'
  | 'sync'
  | 'account'
  | 'scheme'
  | 'features'
  | 'add'
  | 'remove'
  | 'start'
  | 'cancel'
  | 'code'
  | 'power';
export interface Session {
  read: (tab: Section) => Promise<Row[]>;
  change: (action: Update, args: Msg) => Promise<void>;
  storage: (method: 'GET' | 'PUT' | 'DELETE', path: string[], body?: string) => Promise<string>;
  close: () => void;
}
export type Access = {
  info: Msg;
  path: string;
  host?: string;
  policy?: string;
  remote: boolean;
  desktop: boolean;
  terminal: boolean;
  edit: boolean;
  manager: boolean;
  fullConsole: boolean;
  input: boolean;
  wake: boolean;
  reset: boolean;
  recovery: boolean;
};
export type View = { embedded?: boolean; d: Device; onEnd: (why?: string) => void };
export type Connection = { stop: () => void; module: Msg };
export type Options = {
  encoding: string;
  local: boolean;
  reverse: boolean;
  cursor: boolean;
  focus: boolean;
  size: string;
  input: boolean;
};
export type Media = { cd?: File | string; disk?: File | string; start: number; server: boolean };
export interface AmtApi {
  access: (d: Device) => Access;
  credentials: (d: Device, user: string, pass: string, tls?: number) => Promise<void>;
  power: (d: Device, code: number) => void;
  recoveryFiles: () => Promise<string[]>;
  recover: (d: Device, image: File | string) => Promise<void>;
  session: (d: Device) => Promise<Session>;
  connect: (
    d: Device,
    target: HTMLElement,
    kind: 'desktop' | 'terminal',
    options: Options,
    state: (message: string, ready?: boolean) => void,
  ) => Promise<Connection>;
  mount: (d: Device, media: Media, status: (text: string) => void) => Promise<() => void>;
  images: (d: Device) => Promise<string[]>;
  console?: (d: Device, frame: HTMLIFrameElement, auth: (resume: () => void) => void) => () => void;
}
export const commands = {
  'Power on': 2,
  Reset: 10,
  'Power cycle': 5,
  'Power off': 8,
  'Wake from standby': 500,
  'OS power saving': 501,
  'Set next boot only': 999,
};
export const targets = [
  'Default',
  'BIOS',
  'PXE',
  'CD/DVD',
  'Hard-drive',
  'Diagnostic',
  'IDE-R CD/DVD',
  'IDE-R floppy',
  'UEFI HTTPS',
];
