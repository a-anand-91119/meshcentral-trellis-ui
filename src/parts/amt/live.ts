/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { ask, base, send, type Msg } from '../../live/api.ts';
import { can, deviceRights, feature, FULL, meshOf, nodeOf, request } from '../../live/core.ts';
import { nodeId } from '../../live/map.ts';
import { connect, images, mount, runtime, storageRequest } from './transport.ts';
import { sections, type AmtApi, type Row, type Session } from './api.ts';

export const live: AmtApi = {
  access(d) {
    const id = d.id,
      n = nodeOf(id),
      info = n.intelamt ?? {},
      manager = feature(1, 2);
    const allowed = !can(id, 'noAmt'),
      admin = deviceRights(id) === FULL;
    const path = n.conn & 2 ? 'CIRA' : n.conn & 4 ? 'Direct' : '';
    const remote = allowed && !!n.intelamt && can(id, 'remote');
    return {
      info,
      host: info.host || n.host,
      path,
      remote,
      manager,
      policy: ['No policy', 'Deactivate', 'Client control', 'Admin control', 'Automatic'][meshOf(d.group).amt?.type],
      fullConsole: remote && !can(id, 'noDesktop') && !can(id, 'noTerminal'),
      desktop: remote && !can(id, 'noDesktop') && (info.sku == null || !!(info.sku & 8)),
      terminal: remote && !can(id, 'noTerminal'),
      input: !can(id, 'viewOnly') && !can(id, 'limitedInput'),
      edit: allowed && can(id, 'manageDevices') && (!manager || !info.user || !!(info.warn & 9)),
      wake: allowed && can(id, 'wake'),
      reset: allowed && can(id, 'resetOff'),
      recovery: admin && !feature(1024) && parseFloat(info.ver) >= 15,
    };
  },
  async credentials(d, user, pass, tls) {
    if (!live.access(d).edit) throw Error('You cannot edit these credentials.');
    const nodeid = nodeId(d.id);
    // An unchanged password gets a direct acknowledgement but no changenode event.
    await request({ action: 'changedevice', nodeid, intelamt: { user, pass, tls } });
  },
  power(d, actiontype) {
    send({ action: 'poweraction', actiontype, nodeids: [nodeId(d.id)] });
  },
  async recoveryFiles() {
    const paths: string[] = [];
    function visit(dir: Msg, path: string[]) {
      for (const [key, entry] of Object.entries<Msg>(dir.f || {})) {
        if (entry.t !== 3) visit(entry, [...path, key]);
        else if (/\.efi$/i.test(key)) paths.push([...path, key].join('/'));
      }
    }
    visit((await ask({ action: 'files' })).filetree, []);
    return paths;
  },
  async recover(d, image) {
    const node = nodeId(d.id);
    if (typeof image === 'string')
      return send({ action: 'oneclickrecovery', type: 'diskimage', path: image, nodeids: [node] });
    const body = new FormData();
    body.append('attrib', node);
    body.append('files', image);
    const r = await fetch(base + 'oneclickrecovery.ashx', { method: 'POST', body });
    if (!r.ok) throw Error('Image upload failed (' + r.status + ').');
  },
  console(d, container, auth) {
    // Commander calls parent.getCurrentNode. Keep the callback local to this device.
    const scope = container.contentWindow as Msg;
    scope.getCurrentNode = () => ({ _id: nodeId(d.id), name: d.name });
    const frame = container.contentDocument!.createElement('iframe');
    frame.title = 'Intel AMT management';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:none';
    frame.onload = () => {
      const w = frame.contentWindow as Msg;
      if (!w.setAuthCallback) return;
      const Socket: typeof WebSocket = w.WebSocket;
      w.WebSocket = class extends Socket {
        send(data: ArrayBuffer) {
          super.send(this.url.includes('webrelay.ashx?p=1') ? storageRequest(data) : data);
        }
      };
      const resume = () => {
        if (frame.isConnected) w.connectButtonfunctionEx();
      };
      w.setAuthCallback((force: boolean) => (force || !live.access(d).info.user ? auth(resume) : resume()));
      w.setConnectionState(true);
      resume();
    };
    frame.src = base + 'commander.ashx';
    container.contentDocument!.body.append(frame);
    return () => {
      frame.onload = null;
      (frame.contentWindow as Msg | null)?.disconnect?.();
      frame.remove();
    };
  },
  async session(d) {
    const rt = await runtime('wsman');
    const ws = rt.w.WsmanStackCreateService(encodeURIComponent(nodeId(d.id)), 16992, '*', '*', 0);
    const stack = rt.w.AmtStackCreateService(ws);
    return firmware(stack, () => {
      ws.comm.FailAllError = 999;
      ws.CancelAllQueries(999);
      rt.close();
    });
  },
  connect,
  mount,
  images,
};

const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const list = (v: unknown) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const clean = (data: Msg) => JSON.parse(JSON.stringify(data, (_, v) => (typeof v === 'string' ? escapeXml(v) : v)));
function timed<T>(run: (done: (value: T) => void, fail: (e: Error) => void, renew: () => void) => void) {
  let timer: number;
  return new Promise<T>((done, fail) => {
    const renew = () => {
      clearTimeout(timer);
      timer = window.setTimeout(
        () => fail(Error('Intel AMT did not respond. Check connectivity and credentials.')),
        20000,
      );
    };
    renew();
    run(done, fail, renew);
  }).finally(() => clearTimeout(timer));
}
function firmware(stack: Msg, close: () => void): Session {
  function call(method: string, ...args: unknown[]): Promise<Msg> {
    return timed((done, fail) => {
      function reply(_: unknown, _name: string, result: Msg, status: number) {
        const body = result?.Body,
          error = result?.Header?.WsmanError || body?.ReturnValueStr;
        if (status !== 200 || (body?.ReturnValue != null && Number(body.ReturnValue) !== 0)) {
          fail(
            Error(
              status === 401
                ? 'Intel AMT rejected the credentials.'
                : 'The firmware rejected the request (' + (error || body?.ReturnValue || status) + ').',
            ),
          );
        } else done(body ?? result);
      }
      if (method === 'wired') stack.Put('AMT_EthernetPortSettings', args[0], reply, 0, 1, args[1]);
      else if (method === 'alarm')
        stack.wsman.ExecMethodXml(stack.CompleteName('AMT_AlarmClockService'), 'AddAlarm', args[0], reply);
      else if (method === 'scheme') stack.AMT_SystemPowerScheme_SetPowerScheme(reply, ...args);
      else stack[method](...args, reply);
    });
  }
  const get = (name: string) => call('Get', name);
  const put = (name: string, data: Msg) => call('Put', name, clean(data));
  const acl = (name: string, ...args: unknown[]) => call('AMT_AuthorizationService_' + name, ...args);
  const storage: Session['storage'] = async (method, path, body = '') => {
    if (path.some(x => !x || x === '.' || x === '..' || /[/\\]/.test(x))) throw Error('Invalid storage path.');
    const url = '/amt-storage/' + path.map(encodeURIComponent).join('/');
    let offset = 0,
      result = '';
    do {
      const chunk = body.slice(offset, offset + 7000);
      result = await timed<string>((done, fail) =>
        stack.wsman.comm.PerformAjax(
          chunk,
          (text: string, status: number) => {
            if (status === 200) done(text);
            else
              fail(Error('Firmware storage request failed (' + status + '). Check that the computer is powered on.'));
          },
          null,
          0,
          url + (offset ? '?append=' : ''),
          method,
        ),
      );
      offset += chunk.length;
    } while (offset < body.length);
    return result;
  };
  async function read(tab: keyof typeof sections) {
    const rows: Row[] = [];
    if (tab === 'Storage') {
      const directory = await storage('GET', []);
      let data: Msg;
      try {
        data = JSON.parse(directory.replace(/[\x00-\x1F]/g, ''));
      } catch {
        throw Error('The firmware returned an invalid directory.');
      }
      if (Array.isArray(data.content)) return data.content.map((data: Msg) => ({ source: 'Storage', data }));
      for (const [vendor, apps] of Object.entries<Msg>(data.content || {})) {
        if (vendor === 'index.htm' || vendor === 'logon.htm')
          rows.push({ source: 'Storage', data: { ...apps, name: vendor } });
        else
          for (const [app, files] of Object.entries<Msg>(apps))
            for (const [name, file] of Object.entries<Msg>(files))
              rows.push({ source: 'Storage', data: { ...file, vendor, app, name } });
      }
      return rows;
    }
    if (tab === 'Accounts') {
      rows.push({ source: 'Administrator', data: { Username: (await acl('GetAdminAclEntry')).Username } });
      const handles = (await acl('EnumerateUserAclEntries', 1)).Handles;
      for (const handle of list(handles)) {
        if (!Number.isInteger(+handle)) continue;
        const entry = await acl('GetUserAclEntryEx', +handle);
        const enabled = await acl('GetAclEnabledState', +handle);
        rows.push({ source: 'Account', data: { ...entry, Handle: +handle, Enabled: enabled.Enabled } });
      }
      return rows;
    }
    if (tab === 'Event log' || tab === 'Audit log') {
      // The stock log readers fetch pages internally. Each reply updates the pending request count.
      const entries = await timed<Msg[]>((done, fail, renew) => {
        stack.onProcessChanged = renew;
        stack[tab === 'Event log' ? 'GetMessageLog' : 'GetAuditLog']((_: unknown, entries: Msg[], status: number) => {
          if (!entries || (typeof status === 'number' && status !== 200))
            fail(Error('Could not read the log' + (typeof status === 'number' ? ' (' + status + ')' : '') + '.'));
          else
            done(
              entries.map(entry => ({
                ...entry,
                Initiator: entry.Initiator?.replace(/^<i>(Local|KVM Default Port)<\/i>$/, '$1'),
              })),
            );
        });
      }).finally(() => {
        stack.onProcessChanged = null;
      });
      return entries.map(data => ({ source: tab, data: { ...data, Time: data.Time?.getTime() } }));
    }
    const failures: string[] = [];
    for (const spec of sections[tab].split(' ')) {
      const single = spec.startsWith('*'),
        source = single ? spec.slice(1) : spec;
      try {
        const result = await call(single ? 'Get' : 'Enum', source);
        for (const data of list(result))
          if (data && typeof data === 'object') {
            for (const k of ['EnabledState', 'OptInRequired', 'OptInState', 'ProvisioningState'])
              if (typeof data[k] === 'string' && /^\d+$/.test(data[k])) data[k] = Number(data[k]);
            rows.push({ source, data });
          }
      } catch (e) {
        const reason = (e as Error).message;
        if (!/\((400|404|500)\)/.test(reason)) throw e;
        failures.push(reason);
      }
    }
    if (!rows.length && failures.length) throw Error(failures[0]);
    if (tab === 'Power policy') {
      const current = rows.find(
        r =>
          r.source === 'CIM_ElementSettingData' &&
          Number(r.data.IsCurrent) === 1 &&
          r.data.SettingData?.ReferenceParameters?.ResourceURI?.endsWith('/AMT_SystemPowerScheme'),
      );
      const selectors = list(current?.data.SettingData.ReferenceParameters.SelectorSet?.Selector);
      const guid = selectors.find(s => s['@Name'] === 'SchemeGUID')?.Value || selectors[1]?.Value;
      if (guid)
        for (const row of rows)
          if (row.source === 'AMT_SystemPowerScheme') row.data.IsCurrent = row.data.SchemeGUID === guid;
    }
    if (tab === 'System status') {
      const clock = await call('AMT_TimeSynchronizationService_GetLowAccuracyTimeSynch').catch(() => null);
      if (clock?.Ta0) rows.unshift({ source: 'System clock', data: { Time: clock.Ta0 * 1000 } });
    }
    return rows;
  }
  return {
    read,
    close,
    storage,
    async change(action, v) {
      switch (action) {
        case 'clock': {
          const { Ta0 } = await call('AMT_TimeSynchronizationService_GetLowAccuracyTimeSynch');
          if (!Ta0) throw Error('Could not read the firmware clock.');
          const now = Math.round(Date.now() / 1000);
          await call('AMT_TimeSynchronizationService_SetHighAccuracyTimeSynch', Ta0, now, now);
          break;
        }
        case 'general':
          await put('AMT_GeneralSettings', { ...(await get('AMT_GeneralSettings')), ...v });
          break;
        case 'environment':
          await put('AMT_EnvironmentDetectionSettingData', {
            ...(await get('AMT_EnvironmentDetectionSettingData')),
            ...v,
          });
          break;
        case 'wired': {
          const ports = await call('Enum', 'AMT_EthernetPortSettings');
          const port = ports.find((p: Msg) => p.InstanceID === v.InstanceID);
          if (!port) throw Error('The network adapter changed. Refresh the page and try again.');
          for (const key of ['IPAddress', 'SubnetMask', 'DefaultGateway', 'PrimaryDNS', 'SecondaryDNS'])
            delete port[key];
          await call('wired', clean({ ...port, ...v }), { InstanceID: escapeXml(v.InstanceID) });
          break;
        }
        case 'sync':
          await put('AMT_WiFiPortConfigurationService', { ...(await get('AMT_WiFiPortConfigurationService')), ...v });
          break;
        case 'wireless':
          await call('CIM_WiFiPort_RequestStateChange', v.EnabledState, null);
          break;
        case 'account':
          await acl('SetAclEnabledState', v.Handle, v.Enabled);
          break;
        case 'scheme':
          await call('scheme', escapeXml(v.InstanceID));
          break;
        case 'features': {
          if (v.EnabledState != null) {
            await call('AMT_RedirectionService_RequestStateChange', v.EnabledState);
            await put('AMT_RedirectionService', {
              ...(await get('AMT_RedirectionService')),
              ListenerEnabled: v.ListenerEnabled,
            });
          }
          if (v.KVM != null) await call('CIM_KVMRedirectionSAP_RequestStateChange', v.KVM ? 2 : 3, null);
          if (v.OptInRequired != null)
            await put('IPS_OptInService', { ...(await get('IPS_OptInService')), OptInRequired: v.OptInRequired });
          break;
        }
        case 'start':
          await call('IPS_OptInService_StartOptIn');
          break;
        case 'cancel':
          await call('IPS_OptInService_CancelOptIn');
          break;
        case 'code':
          await call('IPS_OptInService_SendOptInCode', v.code);
          break;
        case 'remove':
          await call('Delete', 'IPS_AlarmClockOccurrence', { InstanceID: escapeXml(v.InstanceID) });
          break;
        case 'add':
          await call(
            'alarm',
            `<d:AlarmTemplate xmlns:d="http://intel.com/wbem/wscim/1/amt-schema/1/AMT_AlarmClockService" xmlns:s="http://intel.com/wbem/wscim/1/ips-schema/1/IPS_AlarmClockOccurrence" xmlns:p="http://schemas.dmtf.org/wbem/wscim/1/common"><s:InstanceID>${escapeXml(v.InstanceID)}</s:InstanceID><s:StartTime><p:Datetime>${v.StartTime}</p:Datetime></s:StartTime><s:Interval><p:Interval>${v.Interval}</p:Interval></s:Interval><s:DeleteOnCompletion>${v.DeleteOnCompletion}</s:DeleteOnCompletion></d:AlarmTemplate>`,
          );
          break;
        case 'power': {
          if (v.command === 500 || v.command === 501) {
            await call('Exec', 'IPS_PowerManagementService', 'RequestOSPowerSavingStateChange', {
              OSPowerSavingState: v.command - 498,
              ManagedElement:
                '<Address xmlns="http://schemas.xmlsoap.org/ws/2004/08/addressing">http://schemas.xmlsoap.org/ws/2004/08/addressing</Address><ReferenceParameters xmlns="http://schemas.xmlsoap.org/ws/2004/08/addressing"><ResourceURI xmlns="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd">http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_ComputerSystem</ResourceURI><SelectorSet xmlns="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd"><Selector Name="CreationClassName">CIM_ComputerSystem</Selector><Selector Name="Name">ManagedSystem</Selector></SelectorSet></ReferenceParameters>',
            });
            break;
          }
          // Default power actions must also clear a previous one-time boot override.
          const boot = await get('AMT_BootSettingData');
          for (const key of [
            'WinREBootEnabled',
            'UEFILocalPBABootEnabled',
            'UEFIHTTPSBootEnabled',
            'SecureBootControlEnabled',
            'BootguardStatus',
            'OptionsCleared',
            'BIOSLastStatus',
            'UefiBootParametersArray',
            'RPEEnabled',
            'RSEPassword',
            'UefiBootNumberOfParams',
          ])
            delete boot[key];
          for (const key of [
            'ConfigurationDataReset',
            'BIOSPause',
            'EnforceSecureBoot',
            'ForcedProgressEvents',
            'LockKeyboard',
            'LockPowerButton',
            'LockResetButton',
            'LockSleepButton',
            'ReflashBIOS',
            'UseSafeMode',
            'UserPasswordBypass',
            'SecureErase',
            'PlatformErase',
          ])
            if (key in boot) boot[key] = false;
          Object.assign(boot, {
            BIOSSetup: v.target === 'BIOS',
            UseIDER: v.target.startsWith('IDE-R'),
            IDERBootDevice: v.target === 'IDE-R CD/DVD' ? 1 : 0,
            UseSOL: v.sol,
            BootMediaIndex: 0,
            FirmwareVerbosity: 0,
          });
          if (v.target === 'UEFI HTTPS') {
            const tlv = (type: number, data: string) =>
              String.fromCharCode(134, 128, type, 0, data.length & 255, data.length >> 8, 0, 0) + data;
            boot.UefiBootParametersArray = btoa(tlv(1, v.url) + tlv(20, '\x01') + tlv(30, '\0\0'));
            boot.UefiBootNumberOfParams = 3;
          }
          const source = ['PXE', 'CD/DVD', 'Hard-drive', 'Diagnostic', 'UEFI HTTPS'].includes(v.target)
            ? 'Force ' + (v.target === 'UEFI HTTPS' ? 'OCR UEFI HTTPS' : v.target) + ' Boot'
            : null;
          const order = 'CIM_BootConfigSetting_ChangeBootOrder';
          await call(order, null);
          await put('AMT_BootSettingData', boot);
          await call('SetBootConfigRole', 1);
          await call(
            order,
            source &&
              `<Address xmlns="http://schemas.xmlsoap.org/ws/2004/08/addressing">http://schemas.xmlsoap.org/ws/2004/08/addressing</Address><ReferenceParameters xmlns="http://schemas.xmlsoap.org/ws/2004/08/addressing"><ResourceURI xmlns="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd">http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_BootSourceSetting</ResourceURI><SelectorSet xmlns="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd"><Selector Name="InstanceID">Intel(r) AMT: ${source}</Selector></SelectorSet></ReferenceParameters>`,
          );
          if (v.command !== 999) await call('RequestPowerStateChange', v.command);
        }
      }
    },
  };
}
