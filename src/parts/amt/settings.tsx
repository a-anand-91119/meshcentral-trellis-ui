import { StorageFile } from './storage.tsx';
import { useState } from 'react';
import type { Msg } from '../../live/api.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, Dialog, Field, Select, Toggle } from '../../ui/kit.tsx';
import type { Row, Session, Update } from './api.ts';

type Save = (action: Update, args: Msg) => Promise<void>;
function Edit({ action, rows, save }: { action: Update; rows: Row[]; save: Save }) {
  const find = (source: string) => rows.find(r => r.source === source)?.data;
  const gs = find('AMT_GeneralSettings'),
    redir = find('AMT_RedirectionService'),
    kvm = find('CIM_KVMRedirectionSAP'),
    opt = find('IPS_OptInService');
  const env = find('AMT_EnvironmentDetectionSettingData')?.DetectionStrings;
  const [name, setName] = useState<string>(gs?.HostName || ''),
    [domain, setDomain] = useState<string>(gs?.DomainName || ''),
    [ping, setPing] = useState(!!gs?.PingResponseEnabled),
    [rmcp, setRmcp] = useState(!!gs?.RmcpPingResponseEnabled);
  const [domains, setDomains] = useState<string>(Array.isArray(env) ? env.join(', ') : env || '');
  const [listener, setListener] = useState(!!redir?.ListenerEnabled),
    [ide, setIde] = useState(!!(redir?.EnabledState & 1)),
    [sol, setSol] = useState(!!(redir?.EnabledState & 2)),
    [desktop, setDesktop] = useState(kvm?.EnabledState === 2 || kvm?.EnabledState === 6);
  const policies = ['None', 'KVM only', 'All operations'],
    codes = [0, 1, 4294967295];
  const [policy, setPolicy] = useState(policies[codes.indexOf(opt?.OptInRequired)] || policies[0]);
  const [time, setTime] = useState(''),
    [interval, setIntervalMinutes] = useState(0),
    [remove, setRemove] = useState(true);
  const titles: Partial<Record<Update, string>> = {
    general: 'Network settings',
    features: 'Redirection and consent',
    environment: 'Environment detection',
    add: 'Add wake alarm',
  };
  return (
    <Dialog
      title={titles[action]!}
      ok={action === 'add' ? 'Add alarm' : 'Apply changes'}
      onOk={async () => {
        if (action === 'general')
          await save(action, {
            HostName: name.trim(),
            DomainName: domain.trim(),
            PingResponseEnabled: ping,
            RmcpPingResponseEnabled: rmcp,
          });
        if (action === 'environment')
          await save(action, {
            DetectionStrings: domains
              .split(',')
              .map(x => x.trim())
              .filter(Boolean),
          });
        if (action === 'features')
          await save(action, {
            EnabledState: redir ? 32768 + Number(ide) + 2 * Number(sol) : undefined,
            ListenerEnabled: listener,
            KVM: kvm ? desktop : undefined,
            OptInRequired:
              opt && opt.CanModifyOptInPolicy !== false && opt.CanModifyOptInPolicy !== 0
                ? codes[policies.indexOf(policy)]
                : undefined,
          });
        if (action === 'add') {
          if (new Date(time).getTime() <= Date.now() || !name.trim()) throw Error('Choose a name and a future time.');
          await save(action, {
            InstanceID: name.trim(),
            StartTime: new Date(time).toISOString().replace('.000', ''),
            Interval: `P${Math.floor(interval / 1440)}DT${Math.floor(interval / 60) % 24}H${interval % 60}M`,
            DeleteOnCompletion: remove,
          });
        }
      }}
    >
      {action === 'general' && (
        <>
          <Field label="Host name">
            <input required maxLength={63} value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <Field label="DNS domain">
            <input maxLength={255} value={domain} onChange={e => setDomain(e.target.value)} />
          </Field>
          <Toggle label="Respond to ICMP ping" value={ping} onChange={setPing} />
          <Toggle label="Respond to RMCP ping" value={rmcp} onChange={setRmcp} />
        </>
      )}
      {action === 'environment' && (
        <Field label="Trusted DNS suffixes" hint="Separate suffixes with commas. Changes may affect remote access.">
          <input value={domains} onChange={e => setDomains(e.target.value)} />
        </Field>
      )}
      {action === 'features' && (
        <>
          <p>Changes can end remote sessions or change when the device asks for consent.</p>
          {redir && (
            <>
              <Toggle label="Redirection listener" value={listener} onChange={setListener} />
              <Toggle label="IDE redirection" value={ide} onChange={setIde} />
              <Toggle label="Serial over LAN" value={sol} onChange={setSol} />
            </>
          )}
          {kvm && <Toggle label="Hardware desktop" value={desktop} onChange={setDesktop} />}
          {opt && opt.CanModifyOptInPolicy !== false && opt.CanModifyOptInPolicy !== 0 && (
            <Field label="Require user consent">
              <Select options={policies} value={policy} onChange={setPolicy} />
            </Field>
          )}
        </>
      )}
      {action === 'add' && (
        <>
          <Field label="Alarm name">
            <input required maxLength={32} value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <Field label="Wake time (local)">
            <input
              required
              className="amt-time"
              type="datetime-local"
              value={time}
              onChange={e => setTime(e.target.value)}
            />
          </Field>
          <Field label="Repeat every (minutes)" hint="Enter zero for a single alarm.">
            <input
              type="number"
              min={0}
              max={525600}
              value={interval}
              onChange={e => setIntervalMinutes(+e.target.value)}
            />
          </Field>
          <Toggle label="Delete when complete" value={remove} onChange={setRemove} />
        </>
      )}
    </Dialog>
  );
}
export function controls(rows: Row[], session: Session, refresh: () => void) {
  const save: Save = async (action, v) => {
    await session.change(action, v);
    toast('Change accepted', 'ok');
    refresh();
  };
  const confirm = (title: string, action: Update, v: Msg) =>
    openDialog(
      <Dialog title={title + '?'} danger ok={title} onOk={() => save(action, v)}>
        <p>This changes the firmware settings and may interrupt remote access.</p>
      </Dialog>,
    );
  const edit = (action: Update) => openDialog(<Edit action={action} rows={rows} save={save} />);
  function actions({ source, data }: Row) {
    switch (source) {
      case 'System clock':
        return (
          <Button
            onClick={() =>
              openDialog(
                <Dialog title="Sync firmware clock?" ok="Sync clock" onOk={() => save('clock', {})}>
                  <p>Use this computer’s current date and time for the device clock.</p>
                </Dialog>,
              )
            }
          >
            Sync clock
          </Button>
        );
      case 'Storage':
        return data.name && <StorageFile data={data} session={session} refresh={refresh} />;
      case 'AMT_EthernetPortSettings':
        return (
          data.InstanceID &&
          !data.WirelessLinkPolicy && (
            <Button onClick={() => openDialog(<Wired data={data} save={save} />)}>Edit IPv4</Button>
          )
        );
      case 'AMT_GeneralSettings':
        return <Button onClick={() => edit('general')}>Edit network</Button>;
      case 'AMT_EnvironmentDetectionSettingData':
        return <Button onClick={() => edit('environment')}>Edit suffixes</Button>;
      case 'CIM_WiFiPort':
        return <Button onClick={() => openDialog(<Radio state={data.EnabledState} save={save} />)}>Change mode</Button>;
      case 'AMT_WiFiPortConfigurationService':
        return (
          data.localProfileSynchronizationEnabled != null && (
            <Button
              onClick={() =>
                confirm('Change profile sync', 'sync', {
                  localProfileSynchronizationEnabled: Number(data.localProfileSynchronizationEnabled) === 1 ? 0 : 1,
                })
              }
            >
              {Number(data.localProfileSynchronizationEnabled) === 1 ? 'Disable sync' : 'Enable sync'}
            </Button>
          )
        );
      case 'Account':
        return (
          data.Handle != null && (
            <Button
              onClick={() =>
                confirm(data.Enabled ? 'Disable account' : 'Enable account', 'account', {
                  Handle: data.Handle,
                  Enabled: !data.Enabled,
                })
              }
            >
              {data.Enabled ? 'Disable' : 'Enable'}
            </Button>
          )
        );
      case 'AMT_SystemPowerScheme':
        return <Button onClick={() => confirm('Apply power policy', 'scheme', data)}>Apply</Button>;
      case 'IPS_AlarmClockOccurrence':
        return <Button onClick={() => confirm('Delete alarm', 'remove', data)}>Delete</Button>;
    }
  }
  return { actions, edit };
}

function Radio({ state, save }: { state: number; save: Save }) {
  const modes = ['Disabled', 'While powered on', 'On or connected to AC power'],
    values = [3, 32768, 32769];
  const [mode, setMode] = useState(modes[values.indexOf(state)] || modes[1]);
  return (
    <Dialog
      title="Wireless radio"
      ok="Apply"
      onOk={() => save('wireless', { EnabledState: values[modes.indexOf(mode)] })}
    >
      <p>Changing this setting may disconnect the device.</p>
      <Field label="Enable Wi-Fi">
        <Select options={modes} value={mode} onChange={setMode} />
      </Field>
    </Dialog>
  );
}

function Wired({ data, save }: { data: Msg; save: Save }) {
  const [dhcp, setDhcp] = useState(!!data.DHCPEnabled),
    [sync, setSync] = useState(!!data.IpSyncEnabled);
  const fields = {
    IPAddress: 'IPv4 address',
    SubnetMask: 'Subnet mask',
    DefaultGateway: 'Gateway',
    PrimaryDNS: 'Primary DNS',
    SecondaryDNS: 'Secondary DNS',
  };
  const [values, setValues] = useState<Msg>(data);
  return (
    <Dialog
      title="IPv4 settings"
      ok="Apply changes"
      danger
      onOk={async () => {
        const v: Msg = { InstanceID: data.InstanceID, DHCPEnabled: dhcp };
        if (data.IpSyncEnabled != null) v.IpSyncEnabled = sync;
        if (!sync && !dhcp)
          for (const k of Object.keys(fields)) {
            if (!values[k] && k.endsWith('DNS')) continue;
            if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(values[k]) || values[k].split('.').some((p: string) => +p > 255))
              throw Error('Enter a valid IPv4 address for each field.');
            v[k] = values[k];
          }
        await save('wired', v);
      }}
    >
      <p>Changing the address can disconnect this device.</p>
      {data.IpSyncEnabled != null && (
        <Toggle label="Use the operating system address" value={sync} onChange={setSync} />
      )}
      {!sync && <Toggle label="Use DHCP" value={dhcp} onChange={setDhcp} />}
      {!sync &&
        !dhcp &&
        Object.entries(fields).map(([k, label]) => (
          <Field key={k} label={label}>
            <input value={values[k] || ''} onChange={e => setValues({ ...values, [k]: e.target.value })} />
          </Field>
        ))}
    </Dialog>
  );
}
