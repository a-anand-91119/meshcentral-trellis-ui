import { bytes, dateOnly, dateTime, dateTimeExact } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import type { Row, Section } from './api.ts';

export const groups: Record<string, Section[]> = {
  Overview: ['System status', 'Hardware inventory', 'Storage'],
  Network: ['Wired network', 'Wireless', 'Internet access'],
  Security: ['Security', 'Accounts', 'Features', 'Agent presence', 'System defense'],
  Power: ['Power policy', 'Wake alarms'],
  Logs: ['Event log', 'Audit log'],
};
const realms = [
  '',
  '',
  'Redirection',
  'Administrator',
  'Hardware inventory',
  'Remote control',
  'Storage',
  'Event management',
  'Storage administration',
  'Local agent presence',
  'Remote agent presence',
  'System defense',
  'Time',
  'General information',
  'Firmware update',
  'EIT',
  'Local user',
  'Endpoint access',
  'Endpoint administration',
  'Event log',
  'Audit log',
  'Access control',
  '',
  '',
  'Local system',
];
const yes = (v: unknown) => (v == null ? '' : v === true || Number(v) === 1 ? 'Yes' : 'No');
const words = (v: unknown): string =>
  Array.isArray(v)
    ? v.map(words).filter(Boolean).join(', ')
    : typeof v === 'string' || typeof v === 'number'
      ? String(v)
      : typeof v === 'boolean'
        ? yes(v)
        : '';
const list = (v: unknown) => (Array.isArray(v) ? v : [v]);
const state = (v: number) =>
  (
    ({
      2: 'Enabled',
      3: 'Disabled',
      6: 'Enabled, offline',
      32768: 'While powered on',
      32769: 'On or connected to AC power',
    }) as Record<number, string>
  )[v];
const duration = (v: string) => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(v);
  if (!m) return '';
  return (
    [m[1] && +m[1] ? m[1] + ' d' : '', m[2] && +m[2] ? m[2] + ' h' : '', m[3] && +m[3] ? m[3] + ' min' : '']
      .filter(Boolean)
      .join(' ') || 'Once'
  );
};
const field = (data: Msg) =>
  Object.entries(data)
    .map(([k, v]) => [k, words(v)] as [string, string])
    .filter(([, v]) => v);
export function describe({ source, data: x }: Row): { title: string; facts: [string, string][] } {
  const name = /^(CIM|IPS|AMT)_/.test(x.ElementName) ? undefined : x.ElementName;
  const card = (title: string, data: Msg) => ({ title, facts: field(data) });
  const enabled = state(x.EnabledState);
  const part = {
    Manufacturer: x.Manufacturer,
    Model: x.Model,
    'Serial number': x.SerialNumber,
    Version: x.Version,
    'Asset tag': x.Tag,
  };
  switch (source) {
    case 'System clock':
      return card('Firmware clock', { 'Local time': dateTimeExact(x.Time) });
    case 'CIM_ServiceAvailableToElement':
      return card('Power', {
        'System state': ['Unknown', 'Other', 'On', 'Sleep', 'Standby', 'Power cycle', 'Off', 'Hibernate', 'Off'][
          x.PowerState
        ],
        'Next boot': x.BootTarget,
      });
    case 'AMT_GeneralSettings':
      return card('Network identity', {
        'Host name': x.HostName,
        'DNS domain': x.DomainName,
        'Share name with OS': x.SharedFQDN,
        'Respond to ping': x.PingResponseEnabled,
        'Respond to RMCP': x.RmcpPingResponseEnabled,
        'Dynamic DNS': x.DDNSUpdateEnabled,
      });
    case 'AMT_SetupAndConfigurationService':
      return card('Provisioning', { Activation: ['Not activated', 'Activating', 'Activated'][x.ProvisioningState] });
    case 'CIM_SoftwareIdentity':
      return card('Firmware component', {
        Component:
          name ||
          String(x.InstanceID || '')
            .replace(/^(AMT|CIM|IPS)_/, '')
            .replace(/^Intel\(r\) AMT: /i, ''),
        Version: x.VersionString,
      });
    case 'AMT_BootCapabilities':
      return card('Boot options', {
        'BIOS setup': x.BIOSSetup,
        'UEFI HTTPS boot': x.ForceUEFIHTTPSBoot,
        'Disk redirection': x.IDER ?? x.UseIDER,
        'PXE boot': x.ForcePXEBoot,
        'Serial output': x.UseSOL,
        'Safe mode': x.UseSafeMode,
        'BIOS pause': x.BIOSPause,
      });
    case 'IPS_PowerManagementService':
      return card('Operating system', {
        'Power mode': x.OSPowerSavingState == 2 ? 'Awake' : x.OSPowerSavingState == 3 ? 'Standby' : undefined,
      });
    case 'CIM_ComputerSystemPackage':
    case 'CIM_SystemPackaging':
      return card('System', { 'System ID': x.PlatformGUID });
    case 'CIM_Chassis':
      return card('Chassis', part);
    case 'CIM_Card':
      return card('Mainboard', part);
    case 'CIM_Chip':
      return card('Chip', part);
    case 'CIM_BIOSElement':
      return card('BIOS', { ...part, 'Release date': dateOnly(x.ReleaseDate?.Datetime) });
    case 'CIM_Processor':
      return card('Processor', {
        Name: x.Name || name,
        Manufacturer: x.Manufacturer,
        Cores: x.Cores || x.NumberOfCores,
        'Clock speed': x.CurrentClockSpeed && x.CurrentClockSpeed + ' MHz',
        'Maximum speed': x.MaxClockSpeed && x.MaxClockSpeed + ' MHz',
      });
    case 'CIM_PhysicalMemory':
      return card('Memory', {
        Bank: x.BankLabel,
        Capacity: Number(x.Capacity) ? bytes(+x.Capacity) : x.Capacity,
        'Part number': x.PartNumber,
        ...part,
      });
    case 'CIM_MediaAccessDevice':
    case 'CIM_PhysicalPackage':
      return card('Storage device', {
        ...part,
        Capacity: Number(x.MaxMediaSize) ? bytes(x.MaxMediaSize * 1024) : x.Capacity,
      });
    case 'CIM_Battery':
      return card('Battery', {
        Name: name,
        Charge: x.EstimatedChargeRemaining != null ? x.EstimatedChargeRemaining + '%' : '',
        'Time remaining': x.EstimatedRunTime && x.EstimatedRunTime + ' min',
      });
    case 'Event log':
      return card('System event', {
        Time: dateTimeExact(x.Time),
        Description: x.Desc,
        Component: x.EntityStr,
        Severity: ['Unknown', 'Other', 'Information', 'Warning', 'Minor', 'Major', 'Critical', 'Fatal'][
          x.EventSeverity
        ],
      });
    case 'Audit log':
      return card('Audit entry', {
        Time: dateTimeExact(x.Time),
        Event: x.Event,
        Service: x.AuditApp,
        Initiator: x.Initiator,
        'Network address': x.NetAddress,
        Details: x.ExStr,
      });
    case 'Storage':
      return card('Firmware file', {
        Name: x.name || x.Name,
        Vendor: x.vendor,
        Application: x.app,
        Size: x.size != null ? bytes(+x.size) : x.Size,
        Link: x.link,
      });
    case 'AMT_EthernetPortSettings':
      return card('Network interface', {
        'MAC address': x.MACAddress,
        'Link up': x.LinkIsUp,
        DHCP: x.DHCPEnabled,
        'Match OS address': x.IpSyncEnabled,
        'IPv4 address': x.IPAddress,
        'Subnet mask': x.SubnetMask,
        Gateway: x.DefaultGateway,
        'Primary DNS': x.PrimaryDNS,
        'Secondary DNS': x.SecondaryDNS,
      });
    case 'IPS_IPv6PortSettings':
      return card('IPv6', {
        Enabled: x.Enabled ?? enabled,
        Address: x.IPv6Address ?? x.IPv6Addresses,
        Gateway: x.DefaultGateway,
        'Primary DNS': x.PrimaryDNS,
      });
    case 'AMT_8021XProfile':
    case 'CIM_IEEE8021xSettings':
      return card('802.1X authentication', {
        Enabled: x.Enabled,
        Domain: x.Domain,
        Identity: x.Username,
        'Server name': x.ServerName,
        'Roaming identity': x.RoamingIdentity,
      });
    case 'CIM_WiFiPort':
      return card('Wireless radio', {
        State: enabled,
        'Link speed': x.Speed && x.Speed / 1e6 + ' Mbit/s',
        'MAC address': x.PermanentAddress,
      });
    case 'CIM_WiFiEndpoint':
      return card('Wireless connection', {
        State: ({ 2: 'Connected', 3: 'Off', 6: 'Disconnected' } as Msg)[x.EnabledState],
        Name: name,
        SSID: x.SSID,
      });
    case 'CIM_WiFiEndpointSettings':
      return card('Wireless profile', {
        SSID: x.SSID,
        Name: name,
        Priority: x.Priority,
        Authentication:
          x.Authentication ||
          ['', 'Other', 'Open', 'Shared key', 'WPA PSK', 'WPA 802.1X', 'WPA2 PSK', 'WPA2 802.1X'][
            x.AuthenticationMethod
          ],
        Encryption: ({ 3: 'TKIP', 4: 'AES' } as Msg)[x.EncryptionMethod],
      });
    case 'AMT_WiFiPortConfigurationService':
      return card('Wireless settings', { 'Sync local profiles': yes(x.localProfileSynchronizationEnabled) });
    case 'CIM_WiFiPortCapabilities':
      return card('Wireless capabilities', { 'Maximum profiles': x.MaxProfiles });
    case 'AMT_EnvironmentDetectionSettingData':
      return card('Environment detection', { 'Trusted DNS suffixes': words(x.DetectionStrings) || 'None' });
    case 'AMT_ManagementPresenceRemoteSAP':
      return card('Remote access server', {
        Name: x.Name,
        Address: x.AccessInfo,
        Port: x.Port,
        'Certificate name': x.CN,
      });
    case 'AMT_RemoteAccessPolicyRule':
      return card('Remote access policy', {
        Name: name || x.PolicyRuleName,
        Trigger: ['User request', 'Alert', 'Periodic'][x.Trigger],
        'Tunnel lifetime': x.TunnelLifeTime && x.TunnelLifeTime + ' s',
      });
    case 'AMT_UserInitiatedConnectionService':
      return card('User-initiated connection', { State: enabled });
    case 'IPS_HTTPProxyService':
    case 'IPS_HTTPProxyAccessPoint':
      return card('HTTP proxy', { Server: x.AccessInfo || x.ServerName, Port: x.Port, State: enabled });
    case 'Administrator':
    case 'Account':
      return card(source, {
        Username: x.DigestUsername || x.Username,
        Enabled: x.Enabled,
        Access: ['Local only', 'Network only', 'Local and network'][x.AccessPermission],
        Permissions: list(x.Realms).map(v => realms[v] || (!Number.isFinite(+v) ? v : '')),
      });
    case 'AMT_AgentPresenceCapabilities':
      return card('Monitoring capacity', { Watchdogs: x.MaxWatchdogsSupported, Actions: x.MaxActionsSupported });
    case 'AMT_AgentPresenceWatchdog':
      return card('Watchdog', {
        Name: x.MonitoredEntityDescription || name,
        State: ({ 1: 'Not started', 2: 'Stopped', 4: 'Running', 8: 'Expired', 16: 'Suspended' } as Msg)[x.CurrentState],
        Timeout: x.TimeoutInterval && x.TimeoutInterval + ' s',
        'Startup delay': x.StartupInterval && x.StartupInterval + ' s',
      });
    case 'AMT_AgentPresenceWatchdogAction':
    case 'AMT_StateTransitionCondition':
      return card('Watchdog action', { Name: name, Description: x.Description, 'Send alert': x.SendAlert });
    case 'IPS_AlarmClockOccurrence':
      return card('Wake alarm', {
        Name: x.ElementName || x.InstanceID,
        'Wake time': dateTime(x.StartTime?.Datetime || x.StartTime) || x.StartTime,
        Repeat: duration(x.Interval?.Interval || x.Interval),
        'Delete when complete': x.DeleteOnCompletion,
      });
    case 'AMT_SystemPowerScheme':
      return card('Power policy', { Name: x.Description || name, Active: x.IsCurrent });
    case 'AMT_TLSSettingData':
      return card(/LMS|Settings 1$/.test(x.InstanceID) ? 'Local TLS security' : 'Remote TLS security', {
        Enabled: x.Enabled,
        'Allow unsecured connections': x.AcceptNonSecureConnections,
        'Mutual authentication': x.MutualAuthentication,
        'Trusted domains': x.TrustedCN,
      });
    case 'AMT_PublicKeyCertificate':
      return card('Certificate', {
        Subject: x.Subject,
        Issuer: x.Issuer,
        'Trusted root': x.TrustedRootCertificate,
        'Serial number': x.SerialNumber,
      });
    case 'AMT_PublicPrivateKeyPair':
      return card('Key pair', { 'Key name': name || 'Firmware key', Algorithm: x.AlgorithmName });
    case 'AMT_RedirectionService':
      return card('Redirection', {
        Listener: x.ListenerEnabled,
        'Serial over LAN': !!(x.EnabledState & 2),
        'IDE redirection': !!(x.EnabledState & 1),
      });
    case 'CIM_KVMRedirectionSAP':
      return card('Hardware desktop', { State: enabled });
    case 'IPS_OptInService':
      return card('User consent', {
        'Required for': ({ 0: 'No operations', 1: 'Hardware desktop', 4294967295: 'All operations' } as Msg)[
          x.OptInRequired
        ],
        Status: ['Idle', 'Starting', 'Waiting for code', 'Granted', 'In session'][x.OptInState],
      });
    case 'IPS_KVMRedirectionSettingData':
      return card('Desktop settings', {
        'Port 5900': x.Is5900PortEnabled,
        'Session timeout': x.SessionTimeout && x.SessionTimeout + ' min',
        'Consent timeout': x.OptInPolicyTimeout && x.OptInPolicyTimeout + ' s',
      });
    case 'AMT_SystemDefensePolicy':
      return card('Defense policy', {
        Name: name || x.PolicyName,
        Enabled: x.Enabled,
        Precedence: x.Precedence,
        Description: x.Description,
      });
    case 'AMT_NetworkFilter':
    case 'AMT_IPHeadersFilter':
    case 'AMT_Hdr8021Filter':
      return card('Network filter', {
        Name: name || x.FilterName,
        Description: x.Description,
        'Source address': x.HdrSrcAddress,
        'Destination address': x.HdrDestAddress,
      });
    default:
      return card('', {});
  }
}
