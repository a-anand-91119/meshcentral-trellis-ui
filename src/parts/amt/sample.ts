import type { Device } from '../../data/types.ts';
import type { Msg } from '../../live/api.ts';
import { touched } from '../../live/core.ts';
import { sections, type AmtApi } from './api.ts';

const machines = new Map<string, Record<string, Msg[]>>();
function machine(d: Device) {
  let m = machines.get(d.id);
  if (!m) {
    m = {
      info: [
        { state: d.amt?.state === 'Activated' ? 2 : 0, ver: d.amt?.version, user: 'admin', flags: 4, tls: 1, sku: 8 },
      ],
      CIM_ServiceAvailableToElement: [{ PowerState: 2 }],
      AMT_GeneralSettings: [
        { HostName: d.name, DomainName: 'office.test', PingResponseEnabled: true, RmcpPingResponseEnabled: false },
      ],
      CIM_SoftwareIdentity: [{ InstanceID: 'AMT', VersionString: d.amt?.version }],
      AMT_BootCapabilities: [{ ForceUEFIHTTPSBoot: true, BIOSSetup: true }],
      CIM_Processor: [{ Name: d.cpu || 'Core i7', Cores: 8 }],
      CIM_Chassis: [{ Model: d.model, SerialNumber: d.serial }],
      CIM_BIOSElement: [{ Version: '1.24.0' }],
      CIM_PhysicalMemory: [{ Capacity: '16 GB' }],
      CIM_MediaAccessDevice: [{ Model: 'NVMe SSD', Capacity: '512 GB' }],
      'Event log': [
        { Time: Date.now() - 3600000, Desc: 'System firmware started' },
        { Time: Date.now() - 3720000, Desc: 'Operating system shut down' },
      ],
      'Audit log': [{ Time: Date.now() - 2700000, Initiator: 'admin', Event: 'Remote control session opened' }],
      Storage: [{ name: 'readme.txt', size: 14, content: 'Recovery image' }],
      AMT_EthernetPortSettings: [
        { InstanceID: 'LAN', IPAddress: d.ip, MACAddress: d.mac, DHCPEnabled: true, LinkIsUp: true },
      ],
      AMT_8021XProfile: [{ Enabled: false }],
      AMT_WiFiPortConfigurationService: [{ localProfileSynchronizationEnabled: 1 }],
      CIM_WiFiPort: [{ EnabledState: 32768 }],
      CIM_WiFiEndpointSettings: [{ SSID: 'Office', Priority: 1, Authentication: 'WPA2' }],
      AMT_EnvironmentDetectionSettingData: [{ DetectionStrings: ['office.test'] }],
      AMT_ManagementPresenceRemoteSAP: [{ Name: 'Remote access', Port: 4433 }],
      Accounts: [
        { Username: 'admin' },
        { DigestUsername: 'support', Enabled: true, Handle: 1, Realms: 'Remote control, inventory' },
      ],
      AMT_AgentPresenceWatchdog: [{ ElementName: 'Health check', TimeoutInterval: 120 }],
      IPS_AlarmClockOccurrence: [
        { InstanceID: 'Morning', StartTime: new Date(Date.now() + 86400000).toISOString(), Interval: 'P1D' },
      ],
      AMT_SystemPowerScheme: [
        { InstanceID: 'AC', Description: 'Always on', IsCurrent: true },
        { InstanceID: 'Battery', Description: 'Wake on LAN', IsCurrent: false },
      ],
      AMT_TLSSettingData: [{ Enabled: true, AcceptNonSecureConnections: false }],
      AMT_PublicKeyCertificate: [{ Subject: 'Management root', TrustedRootCertificate: true }],
      AMT_RedirectionService: [{ EnabledState: 32771, ListenerEnabled: true }],
      CIM_KVMRedirectionSAP: [{ EnabledState: 2 }],
      IPS_OptInService: [{ OptInRequired: 0, OptInState: 0 }],
      AMT_SystemDefensePolicy: [{ ElementName: 'Default', Enabled: true }],
      AMT_NetworkFilter: [{ ElementName: 'Allow management traffic' }],
    };
    machines.set(d.id, m);
  }
  return m;
}
export const sample: AmtApi = {
  access(d) {
    return {
      info: machine(d).info[0],
      host: d.name,
      path: machine(d).info[0].state === 2 ? 'CIRA' : '',
      remote: !!d.amt,
      desktop: true,
      terminal: true,
      fullConsole: false,
      input: true,
      edit: true,
      manager: false,
      wake: true,
      reset: true,
      recovery: parseFloat(d.amt?.version || '') >= 15,
    };
  },
  async credentials(d, user, _pass, tls) {
    Object.assign(machine(d).info[0], { user, tls });
    touched();
  },
  power(d, code) {
    machine(d).CIM_ServiceAvailableToElement[0].PowerState = code === 308 ? 8 : 2;
    touched();
  },
  async recoveryFiles() {
    return ['Recovery/repair.efi'];
  },
  async recover(d) {
    sample.power(d, 310);
    machine(d)['Event log'].unshift({ Time: Date.now(), Desc: 'Recovery started' });
  },
  async session(d) {
    const m = machine(d);
    m['System clock'] = [{ Time: Date.now() }];
    return {
      close() {},
      async storage(method, path, body = '') {
        const matches = (x: Msg) => [x.vendor, x.app, x.name].filter(Boolean).join('/') === path.join('/');
        if (method === 'GET') return m.Storage.find(matches)?.content || '';
        m.Storage = m.Storage.filter(x => !matches(x));
        if (method === 'PUT') {
          const content = body.slice(body.indexOf('</metadata>') + 11);
          m.Storage.push({
            vendor: path.length === 3 ? path[0] : '',
            app: path.length === 3 ? path[1] : '',
            name: path.at(-1),
            size: content.length,
            content,
          });
        }
        return '';
      },
      async read(tab) {
        const sources = m[tab] ? [tab] : sections[tab].replaceAll('*', '').split(' ');
        if (tab === 'System status') sources.unshift('System clock');
        return sources.flatMap(source =>
          (m[source] ?? []).map(data => ({ source: source === 'Accounts' ? 'Account' : source, data: { ...data } })),
        );
      },
      async change(action, v) {
        const opt = m.IPS_OptInService[0];
        switch (action) {
          case 'clock':
            m['System clock'][0].Time = Date.now();
            break;
          case 'start':
            opt.OptInState = 2;
            break;
          case 'cancel':
            opt.OptInState = 0;
            break;
          case 'code':
            opt.OptInState = 3;
            break;
          case 'features':
            Object.assign(m.AMT_RedirectionService[0], {
              EnabledState: v.EnabledState,
              ListenerEnabled: v.ListenerEnabled,
            });
            m.CIM_KVMRedirectionSAP[0].EnabledState = v.KVM ? 2 : 3;
            opt.OptInRequired = v.OptInRequired;
            break;
          case 'wired':
            Object.assign(m.AMT_EthernetPortSettings[0], v);
            break;
          case 'general':
            Object.assign(m.AMT_GeneralSettings[0], v);
            break;
          case 'environment':
            Object.assign(m.AMT_EnvironmentDetectionSettingData[0], v);
            break;
          case 'sync':
            Object.assign(m.AMT_WiFiPortConfigurationService[0], v);
            break;
          case 'wireless':
            Object.assign(m.CIM_WiFiPort[0], v);
            break;
          case 'scheme':
            m.AMT_SystemPowerScheme.forEach(x => (x.IsCurrent = x.InstanceID === v.InstanceID));
            break;
          case 'account':
            Object.assign(
              m.Accounts.find(x => x.Handle === v.Handle)!,
              v,
            );
            break;
          case 'add':
            m.IPS_AlarmClockOccurrence.push(v);
            break;
          case 'remove':
            m.IPS_AlarmClockOccurrence = m.IPS_AlarmClockOccurrence.filter(x => x.InstanceID !== v.InstanceID);
            break;
          case 'power':
            if (v.command !== 999) sample.power(d, 300 + v.command);
            m.CIM_ServiceAvailableToElement[0].BootTarget = v.target;
            break;
        }
      },
    };
  },
  async images() {
    return ['Rescue.iso', 'Boot.img'];
  },
  async mount(_d, _media, status) {
    status('Connected');
    return () => {};
  },
  async connect(d, target, kind, _options, state) {
    const screen = document.createElement(kind === 'desktop' ? 'canvas' : 'pre');
    target.append(screen);
    screen.tabIndex = 0;
    const m: Msg = {
      screen,
      rotation: 0,
      setRotation(n: number) {
        m.rotation = n;
        screen.style.transform = 'rotate(' + n * 90 + 'deg)';
      },
      TermSendKeys(text: string) {
        screen.textContent += text;
        if (m.capture != null) m.capture += text;
      },
      TermHandleKeyDown(e: KeyboardEvent) {
        m.TermSendKeys('[F' + (e.which - 111) + ']');
      },
    };
    if (screen instanceof HTMLCanvasElement) {
      screen.width = 960;
      screen.height = 480;
      const c = screen.getContext('2d')!;
      const draw = (msg: string) => {
        c.fillStyle = '#101112';
        c.fillRect(0, 0, 960, 480);
        c.fillStyle = 'white';
        c.font = '20px monospace';
        c.fillText(d.name + '   |   Firmware setup', 36, 64);
        c.fillText('F2  Setup     F12  Boot menu', 36, 146);
        c.fillText(msg, 36, 220);
      };
      m.StartRecording = () => {
        if (!screen.captureStream || !window.MediaRecorder) return false;
        const stream = screen.captureStream(10),
          recorder = new MediaRecorder(stream);
        const parts: Blob[] = [];
        recorder.ondataavailable = e => parts.push(e.data);
        recorder.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob(parts, { type: recorder.mimeType }));
          link.download = 'sample-desktop.webm';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        };
        recorder.start();
        m.stopCapture = () => {
          recorder.stop();
          delete m.stopCapture;
        };
        return true;
      };
      draw('Press a key to continue');
      m.sendkey = () => draw('Keyboard input received');
      screen.onkeydown = e => draw(e.key);
    } else {
      screen.textContent = 'Serial over LAN\n' + d.name + ' > ';
      screen.onkeydown = e => m.TermSendKeys(e.key === 'Enter' ? '\n' : e.key);
    }
    state('Connected', true);
    return { module: m, stop: () => screen.remove() };
  },
};
