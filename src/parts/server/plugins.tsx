import { useEffect, useState, type ReactNode } from 'react';
import { MoreHorizontal, Plus, Puzzle, RefreshCw, TriangleAlert } from 'lucide-react';
import { LIVE } from '../../mode.ts';
import { plural } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Dialog, Empty, Field, Menu, Panel, Tag, Toggle, type Item } from '../../ui/kit.tsx';
import { Choice, failure, Loading, run, safeUrl, useLoaded } from './bits.tsx';
import { server } from './index.ts';
import { PermissionsDialog } from './permissions.tsx';
import { readInfo } from './state.ts';

export { usePluginTabs } from './device-tabs.tsx';

/** Set after a change, until the devices were told. They keep the old plugins as long as they run the old agent core. */
let devicesBehind = false;
/** The answers of the plugins' own pages about their newest version. `checked` says whether anybody asked yet. */
const newest = new Map<string, Msg>();
let checked = false;

const readList = async () => ((await server.call({ action: 'plugins' }, 'updatePluginList')).list ?? []) as Msg[];
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
/** The server answers before it has written everything down, so the list is read until it shows what was asked for. Gives the last one in any case. */
async function settle(done: (list: Msg[]) => boolean): Promise<Msg[]> {
  let list = await readList();
  for (let i = 0; i < 5 && !done(list); i++) {
    await wait(600);
    list = await readList();
  }
  return list;
}
const of = (list: Msg[], id: unknown) => list.find(p => p._id === id);
const number = (v: unknown) => String(v ?? '').replace(/^v/i, '');

/** Installs and then looks what the server has, because it also reports success when a plugin does not start. */
async function install(p: Msg, wanted?: string, older?: { name: string; url: string }): Promise<void> {
  await server.call({ action: 'installplugin', id: p._id, version_only: older ?? false }, 'updatePluginList', {
    ms: 120000,
  });
  const now = of(
    await settle(l => !!of(l, p._id)?.status && (!wanted || number(of(l, p._id)?.version) === number(wanted))),
    p._id,
  );
  if (!now?.status) throw new Error(`The server does not list ${p.name} as on`);
  const running = server.may().console ? (await readInfo().catch(() => undefined))?.plugins : undefined,
    version = number(now.version);
  if (running && !running.includes(p.shortName))
    throw new Error(`${p.name} ${version} is installed, but it did not start. The server's own log may say why.`);
  if (wanted && version !== number(wanted))
    throw new Error(
      `The server now has version ${version} of ${p.name}, not ${number(wanted)}. The makers may offer another file than they announce.`,
    );
  // Without a wish the server takes the newest one, and writes down which that was a little later.
  const what = wanted ? `${p.name} ${version}` : p.name;
  toast(running ? `${what} is running` : `The server lists ${what} as on`, 'ok');
}
async function turnOff(p: Msg): Promise<void> {
  await server.call({ action: 'disableplugin', id: p._id }, 'updatePluginList', { ms: 60000 });
  if (of(await settle(l => !of(l, p._id)?.status), p._id)?.status)
    throw new Error(`The server still lists ${p.name} as on`);
}

export function Plugins() {
  const [list, setList] = useState<Msg[]>(),
    [failed, setFailed] = useState(''),
    [behind, setBehind] = useState(devicesBehind),
    [checking, setChecking] = useState(false);
  const load = () =>
    readList().then(
      l => {
        setList(l);
        setFailed('');
      },
      (e: Error) => setFailed(e.message),
    );
  const check = async () => {
    setChecking(true);
    try {
      const r = await server.call({ action: 'pluginLatestCheck' }, 'pluginVersionsAvailable', { ms: 60000 });
      newest.clear();
      for (const v of (r.list ?? []) as Msg[]) newest.set(v.id, v);
      checked = true;
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    void load()
      .then(() => check())
      .catch(() => undefined);
    return server.listen(m => {
      const e = m.action === 'event' ? m.event : m;
      if (e?.action === 'updatePluginList' && e.list) setList(e.list);
      if (e?.action === 'pluginStateChange') void load();
    });
  }, []);

  const changed = () => {
    devicesBehind = true;
    setBehind(true);
    void load();
    run(check());
  };
  const send = () => {
    const { list: all, more } = server.devices(),
      online = all.filter(d => d.online);
    confirmFirst(
      'Send the plugins to the devices?',
      'Send request',
      <>
        This asks the server to give{' '}
        {online.length === 1 ? 'the one device that is' : `the ${online.length} devices that are`} online the current
        agent core with the plugins that are on.{' '}
        {more && 'Only the devices on the current page of the device list are asked. There are more. '}A device that is
        offline gets it when it connects. The server does not report what becomes of it.
      </>,
      () => {
        server.send({ action: 'distributeCore', nodes: online.map(d => ({ _id: d.id })) });
        devicesBehind = more;
        setBehind(more);
        toast(`Request sent for ${plural(online.length, 'device')}`);
      },
    );
  };
  const reloadAll = () =>
    run(
      server.call({ action: 'reloadplugin', plugin: 'ALL' }, 'pluginReloaded', { ms: 60000 }).then(r => {
        const bad = ((r.result?.reloaded ?? []) as Msg[]).filter(x => !x.success);
        if (r.result?.success === false || bad.length)
          throw new Error(String(bad[0]?.error ?? r.result?.error ?? 'Some plugins did not load'));
        toast('Plugins loaded again', 'ok');
      }),
    );
  const add = () => openDialog(<AddPlugin onDone={load} />),
    some = !!list?.length;

  return (
    <>
      {behind && (
        <div className="callout">
          <TriangleAlert size={18} aria-hidden />
          <div>
            <b>Devices may still have the old plugins</b>
            <p>A plugin that adds something to devices only works there once they have the new agent core.</p>
          </div>
          <Button onClick={send}>Send to devices</Button>
        </div>
      )}
      <Panel
        flush
        title="Plugins"
        action={
          <div className="row">
            {checking && <span className="spinner small" role="status" aria-label="Checking for new versions" />}
            <Button icon={Plus} onClick={add}>
              Add plugin
            </Button>
            <Menu
              className="btn plain icon"
              align="right"
              label="More"
              width={240}
              items={[
                {
                  label: 'Check for new versions',
                  icon: RefreshCw,
                  disabled: !some,
                  run: () => run(check().then(() => toast('Versions checked', 'ok'))),
                },
                { label: 'Load all plugins again', disabled: !some, run: reloadAll },
                { label: 'Send plugins to devices', disabled: !server.devices().list.some(d => d.online), run: send },
              ]}
            >
              <MoreHorizontal size={16} />
            </Menu>
          </div>
        }
      >
        {failed && list && (
          <p className="failed server-pad" role="alert">
            Could not read the list again: {failed}
          </p>
        )}
        {!list ? (
          <div className="server-pad">
            <Loading failed={failed} />
          </div>
        ) : !some ? (
          <Empty icon={Puzzle} title="No plugins yet">
            <p className="server-explain">
              A plugin adds something to this server that it cannot do by itself, such as a tab on every device or a
              report. Somebody else writes it and it runs as part of the server, so only add plugins you trust.
            </p>
            <Button icon={Plus} onClick={add}>
              Add plugin
            </Button>
          </Empty>
        ) : (
          <table className="server-plugins">
            <thead>
              <tr>
                <th>Plugin</th>
                <th>State</th>
                <th className="hide-s">Version</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map(p => (
                <PluginRow
                  key={p._id}
                  p={p}
                  latest={newest.get(p._id)}
                  unsure={checked && !checking && !newest.has(p._id)}
                  onChanged={changed}
                />
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

const trust =
  'It runs as part of the server and can read and change everything there, so only go on if you trust where it comes from.';
/** Said before every download: what the page could not find out, and an address without protection. */
const doubts = (p: Msg, unsure: boolean): ReactNode => (
  <>
    {unsure && (
      <>
        <br />
        <b>Not checked:</b> its makers' page did not answer, so it is not known whether it fits this version of the
        server.
      </>
    )}
    {/^http:/i.test(p.downloadUrl ?? '') && (
      <>
        <br />
        <b>Not protected:</b> it is downloaded from an address with http, so somebody on the way could change it.
      </>
    )}
  </>
);

function PluginRow({ p, latest, unsure, onChanged }: { p: Msg; latest?: Msg; unsure: boolean; onChanged: () => void }) {
  const on = !!p.status,
    update = !!latest?.hasUpdate,
    misfit = latest?.meshCentralCompat === false,
    home = safeUrl(p.homepage),
    changes = safeUrl(latest?.changelogUrl ?? p.changelogUrl),
    [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const start = () =>
    confirmFirst(
      `Turn on ${p.name}?`,
      'Turn on',
      <>
        The server downloads the newest version and runs it. {trust}
        {doubts(p, unsure)}
      </>,
      () => act(() => install(p)),
    );
  const upgrade = () =>
    confirmFirst(
      `Update ${p.name} to ${latest!.version}?`,
      'Update',
      <>
        The server downloads the file its makers offer now and starts using it right away. {trust}
        {doubts(p, false)}
      </>,
      () => act(() => install(p, latest!.version)),
    );
  const stop = () =>
    confirmFirst(
      `Turn off ${p.name}?`,
      'Turn off',
      'What it adds disappears until you turn it on again. Its data stays.',
      () =>
        act(async () => {
          await turnOff(p);
          toast(`${p.name} is off`, 'ok');
        }),
    );
  const remove = () =>
    confirmFirst(
      `Remove ${p.name}?`,
      'Remove',
      `${on ? 'It is turned off first. Then the' : 'The'} plugin and its files are deleted from the server.`,
      () =>
        act(async () => {
          if (on) await turnOff(p);
          await server.call({ action: 'removeplugin', id: p._id }, 'updatePluginList', { ms: 60000 });
          if (of(await settle(l => !of(l, p._id)), p._id)) throw new Error(`The server still lists ${p.name}`);
          toast(`${p.name} was removed`, 'ok');
        }),
    );
  const reload = () =>
    run(
      server.call({ action: 'reloadplugin', plugin: p.shortName }, 'pluginReloaded', { ms: 60000 }).then(r => {
        if (r.result?.success === false) throw new Error(String(r.result.error));
        toast(`${p.name} was loaded again`, 'ok');
      }),
    );
  const visit = (url: string) => () => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const items: Item[] = [
    ...(on && p.hasAdminPanel ? [{ label: 'Settings', run: () => openDialog(<PluginSettings plugin={p} />) }] : []),
    ...(on
      ? [
          { label: 'Permissions', run: () => openDialog(<PermissionsDialog plugin={p} />) },
          { label: 'Load again', run: reload },
        ]
      : []),
    ...(p.versionHistoryUrl
      ? [
          {
            label: 'Older versions',
            run: () => openDialog(<OlderVersions plugin={p} unsure={unsure} onDone={onChanged} />),
          },
        ]
      : []),
    ...(changes || home ? ['line' as const] : []),
    ...(changes ? [{ label: 'What changed', run: visit(changes) }] : []),
    ...(home ? [{ label: 'Home page', run: visit(home) }] : []),
    'line',
    ...(on ? [{ label: 'Turn off', run: stop }] : []),
    { label: 'Remove', danger: true, run: remove },
  ];
  const version = (
    <>
      {p.version}
      {update ? (
        <Tag tone={misfit ? 'warn' : undefined}>
          {latest!.version} {misfit ? 'needs a newer server' : 'available'}
        </Tag>
      ) : misfit ? (
        <Tag tone="warn">needs a newer server</Tag>
      ) : (
        unsure && <Tag>Could not check</Tag>
      )}
    </>
  );
  return (
    <tr>
      <td>
        <b>{p.name}</b>
        <small>{p.description}</small>
        <small className="server-only-s">Version {version}</small>
      </td>
      <td>
        <span className="status">
          <i className={`dot ${on ? 'ok' : 'off'}`} />
          {on ? 'On' : 'Off'}
        </span>
      </td>
      <td className="hide-s">
        <span className="row num">{version}</span>
      </td>
      <td className="acts">
        {busy ? (
          <span className="spinner small" />
        ) : !on ? (
          <Button disabled={misfit} onClick={start}>
            Turn on
          </Button>
        ) : (
          update && !misfit && <Button onClick={upgrade}>Update</Button>
        )}
        <Menu className="btn quiet icon" align="right" label={`More for ${p.name}`} items={items}>
          <MoreHorizontal size={16} />
        </Menu>
      </td>
    </tr>
  );
}

function AddPlugin({ onDone }: { onDone: () => Promise<unknown> }) {
  const [url, setUrl] = useState(''),
    [anyway, setAnyway] = useState(false),
    open = /^\s*http:/i.test(url);
  const add = async () => {
    if (!safeUrl(url)) throw new Error('Enter the full address, starting with https://');
    if (open && !anyway)
      throw new Error(
        'This address starts with http, so somebody on the way could change the plugin. Use one with https, or allow this one below.',
      );
    const before = new Set((await readList()).map(p => p._id)),
      fresh = (l: Msg[]) => l.filter(p => !before.has(p._id));
    // The list comes as an event to every administrator, so an answer only counts when it has something new.
    const added = fresh(
      (
        await server.call({ action: 'addplugin', url: url.trim() }, 'updatePluginList', {
          ms: 60000,
          event: true,
          match: m => fresh(m.list ?? []).length > 0,
        })
      ).list as Msg[],
    );
    toast(`${added.map(p => p.name).join(', ')} was added. It is off until you turn it on.`, 'ok');
    await onDone();
  };
  return (
    <Dialog title="Add plugin" ok="Add" onOk={add}>
      <Field label="Address of its config.json" hint="The makers of a plugin give this address on its page.">
        <input
          type="text"
          inputMode="url"
          placeholder="https://"
          autoComplete="off"
          spellCheck={false}
          value={url}
          onChange={e => setUrl(e.target.value)}
        />
      </Field>
      {open && (
        <Toggle
          label="Use this address although it is not protected"
          hint="Only for a machine in your own network"
          value={anyway}
          onChange={setAnyway}
        />
      )}
      <div className="callout warn">
        <TriangleAlert size={18} aria-hidden />
        <div>A plugin can read and change everything on this server. Only add one from people you trust.</div>
      </div>
    </Dialog>
  );
}

function OlderVersions({ plugin, unsure, onDone }: { plugin: Msg; unsure: boolean; onDone: () => void }) {
  const { value, failed } = useLoaded(
    async () =>
      ((
        await server.call({ action: 'getpluginversions', id: plugin._id }, 'downgradePluginVersions', {
          ms: 30000,
          match: m => m.info?.id === plugin._id,
        })
      ).info?.versionList ?? []) as Msg[],
    [plugin._id],
  );
  const [picked, setPicked] = useState(''),
    version = value?.find(v => v.zipball_url === picked) ?? value?.[0];
  return (
    <Dialog
      title={`Older versions of ${plugin.name}`}
      danger
      ok={version ? (plugin.status ? 'Install' : 'Install and turn on') : undefined}
      onOk={() => install(plugin, version!.name, { name: version!.name, url: version!.zipball_url }).finally(onDone)}
    >
      {!value ? (
        <Loading failed={failed} />
      ) : !version ? (
        <p>There is no version older than {plugin.version}.</p>
      ) : (
        <>
          <Field label="Version">
            <Choice
              label="Version"
              value={version.zipball_url}
              onChange={setPicked}
              options={value.map(v => ({ id: v.zipball_url as string, label: String(v.name) }))}
            />
          </Field>
          <p>
            Only go back when a newer version broke something. The older one may not understand the plugin's current
            data, so make a backup first.{doubts({ downloadUrl: version.zipball_url }, unsure)}
          </p>
          {!plugin.status && (
            <div className="callout warn">
              <TriangleAlert size={18} aria-hidden />
              <div>{plugin.name} is off now. The server cannot install a version without turning it on.</div>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}

function PluginSettings({ plugin }: { plugin: Msg }) {
  const url = server.pluginPage(plugin.shortName);
  return (
    <Dialog wide title={`${plugin.name} settings`}>
      {LIVE && url ? (
        <iframe
          className="server-frame"
          title={`${plugin.name} settings`}
          sandbox="allow-scripts allow-forms allow-same-origin allow-downloads allow-modals"
          src={url}
          onError={() => failure('The settings page did not load')}
        />
      ) : (
        <p className="muted">On a real server, the plugin shows its own settings page here.</p>
      )}
    </Dialog>
  );
}
