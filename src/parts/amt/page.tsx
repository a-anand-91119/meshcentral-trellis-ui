import { UploadFile } from './storage.tsx';
import { useEffect, useRef, useState } from 'react';
import { Cpu, Download, Monitor, Power, RefreshCw, SquareTerminal, ArrowLeft, Inbox } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { openDevice, openDialog, useStore } from '../../store.ts';
import { Button, Empty, Facts, Menu, Panel, Select, Tabs, Tag, saveText } from '../../ui/kit.tsx';
import { amt, canAmt } from './service.ts';
import { AmtCredentialsDialog, Consent, PowerDialog, amtPowerItems } from './actions.tsx';
import { type Row, type Section, type Session } from './api.ts';
import { Images } from './media.tsx';
import { AmtDesktop, AmtTerminal } from './viewers.tsx';
import { controls } from './settings.tsx';
import { describe, groups } from './presentation.ts';

export function AmtFacts({ d }: { d: Device }) {
  const { info: i, path, host, policy, manager } = amt.access(d);
  const warning = [
    i.warn & 1 ? 'Invalid credentials' : '',
    i.warn & 2 ? 'Realm mismatch' : '',
    i.warn & 4 ? 'TLS certificate mismatch' : '',
    manager && i.warn & 8 ? 'Checking credentials' : '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <div className="amt-facts">
      <Facts
        rows={[
          [
            'Activation',
            [
              ['Not activated', 'Activating', 'Activated'][i.state] || 'Unknown',
              i.flags & 2 ? 'Client control' : i.flags & 4 ? 'Admin control' : '',
            ]
              .filter(Boolean)
              .join(' · '),
          ],
          ['Connection', <Tag tone={path ? 'ok' : undefined}>{path || 'Offline'}</Tag>],
          ['Security', i.tls === 1 ? 'TLS' : i.tls === 0 ? 'No TLS' : 'Not specified'],
          ['Credentials', warning ? <Tag tone="warn">{warning}</Tag> : i.user || 'Not set'],
          ['Host', host],
          ['Group policy', policy],
          [
            'Hardware',
            i.sku == null
              ? undefined
              : i.sku & 8
                ? 'Intel AMT'
                : i.sku & 16
                  ? 'Standard Manageability'
                  : 'Management Engine',
          ],
          ['Asset tag', i.tag && String(i.tag)],
          ['UUID', i.uuid && String(i.uuid)],
          ['Realm', i.realm && String(i.realm)],
        ]}
      />
    </div>
  );
}

function FullConsole({ d }: { d: Device }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(
    () =>
      amt.console?.(d, ref.current!, resume => openDialog(<AmtCredentialsDialog deviceId={d.id} resume={resume} />)),
    [d.id],
  );
  return <iframe title="Full Intel AMT console" className="amt-console" ref={ref} />;
}
function Dashboard({ d }: { d: Device }) {
  const [tab, setTab] = useState<Section>('System status'),
    [rows, setRows] = useState<Row[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [rev, setRev] = useState(0);
  const [viewer, setViewer] = useState(''),
    [full, setFull] = useState(false);
  const session = useRef<Session>(undefined),
    refresh = () => setRev(i => i + 1);
  useEffect(() => {
    let stopped = false;
    setBusy(true);
    setError('');
    setRows([]);
    amt
      .session(d)
      .then(async s => {
        if (stopped) {
          s.close();
          return;
        }
        session.current = s;
        const result = await s.read(tab);
        if (!stopped)
          setRows(
            result.map(r => ({
              ...r,
              data: Object.fromEntries(
                Object.entries(r.data).filter(
                  ([k]) => !/(password|passphrase|secret|privatekey|^content$|^Ex$|^ReturnValue|^__)/i.test(k),
                ),
              ),
            })),
          );
      })
      .catch(e => {
        if (!stopped) setError(e.message);
      })
      .finally(() => {
        if (!stopped) setBusy(false);
      });
    return () => {
      stopped = true;
      session.current?.close();
      session.current = undefined;
    };
  }, [d.id, tab, rev]);
  const a = amt.access(d),
    s = session.current,
    editor = s && controls(rows, s, refresh);
  const props = { d, embedded: true, onEnd: () => setViewer('') };
  const items = amtPowerItems(d);
  const category = Object.keys(groups).find(k => groups[k].includes(tab))!;
  const cards = rows.map(row => ({ ...describe(row), row })).filter(c => c.facts.length);
  const shown = cards.filter(
    (c, i) => c.title !== 'System' || cards.findIndex(other => other.title === 'System') === i,
  );
  const pick = (value: string) => {
    setTab(value as Section);
    setFull(false);
  };
  const openConsole = !!(amt.console && a.input && a.fullConsole);
  const logs = category === 'Logs';
  return (
    <>
      <Panel>
        <div className="amt-row">
          {a.desktop && (
            <Button
              icon={Monitor}
              on={viewer === 'desktop'}
              onClick={() => setViewer(viewer === 'desktop' ? '' : 'desktop')}
            >
              Hardware desktop
            </Button>
          )}
          {a.terminal && (
            <Button
              icon={SquareTerminal}
              on={viewer === 'terminal'}
              onClick={() => setViewer(viewer === 'terminal' ? '' : 'terminal')}
            >
              Serial terminal
            </Button>
          )}
          {(a.wake || a.reset) && (
            <Button
              icon={Power}
              disabled={!s || busy}
              onClick={() => s && openDialog(<PowerDialog d={d} session={s} refresh={refresh} />)}
            >
              Power and boot
            </Button>
          )}
          {!!items.length && (
            <Menu items={items} width={300}>
              Power actions
            </Menu>
          )}
        </div>
        {a.input && <Images d={d} />}
      </Panel>
      {viewer === 'desktop' && <AmtDesktop {...props} />}
      {viewer === 'terminal' && <AmtTerminal {...props} />}
      <Panel flush>
        <Tabs
          label="Management"
          value={full ? 'Console' : category}
          tabs={Object.keys(groups).map(id => ({ id, label: id }))}
          onChange={id => pick(groups[id][0])}
        />
        <div className="amt-body">
          <div className="amt-row">
            {full ? (
              <Button icon={ArrowLeft} onClick={() => setFull(false)}>
                Close full console
              </Button>
            ) : (
              <>
                <Select label="Intel AMT section" options={groups[category]} value={tab} onChange={pick} />
                <Button icon={RefreshCw} disabled={busy} onClick={refresh}>
                  Refresh
                </Button>
                {!!rows.length && (
                  <Button icon={Download} onClick={() => saveText(tab + '.json', JSON.stringify(rows, null, 2))}>
                    Export
                  </Button>
                )}
                {!busy && !error && tab === 'Features' && !!rows.length && a.input && (
                  <Button onClick={() => editor?.edit('features')}>Edit features</Button>
                )}
                {!busy && !error && tab === 'Storage' && a.input && s && (
                  <Button onClick={() => openDialog(<UploadFile session={s} refresh={refresh} />)}>Upload</Button>
                )}
                {!busy && !error && tab === 'Wake alarms' && a.wake && (
                  <Button onClick={() => editor?.edit('add')}>Add alarm</Button>
                )}
                {openConsole && (
                  <Button className="amt-more" kind="quiet" onClick={() => setFull(true)}>
                    Open the full Intel AMT console
                  </Button>
                )}
              </>
            )}
          </div>
          {full ? (
            <FullConsole d={d} />
          ) : busy ? (
            <p role="status" className="amt-note">
              <span className="spinner small" /> Reading {tab.toLowerCase()}…
            </p>
          ) : error ? (
            <Empty title="Could not read the firmware" icon={Inbox}>
              <p role="alert">{error}</p>
              <Button onClick={refresh}>Try again</Button>
            </Empty>
          ) : (
            <>
              {tab === 'Features' && s && a.input && <Consent session={s} done={refresh} />}
              {!shown.length && (
                <Empty icon={Inbox} title={'No ' + tab.toLowerCase() + ' entries'}>
                  <p>
                    The device returned no details for this section. Availability depends on firmware and permissions.
                  </p>
                  <Button onClick={refresh}>Check again</Button>
                </Empty>
              )}
              {logs && !!shown.length ? (
                <div className="amt-events">
                  {shown.map(({ facts }, i) => {
                    const info = Object.fromEntries(facts);
                    return (
                      <details key={i}>
                        <summary>
                          <span className="muted num">{info.Time}</span>
                          <b>{info.Event || info.Description || info.Component || 'Firmware event'}</b>
                          <span className="muted">{info.Initiator || info.Severity}</span>
                        </summary>
                        <Facts rows={facts} />
                      </details>
                    );
                  })}
                </div>
              ) : (
                <div className="amt-grid">
                  {shown.map(({ title, facts, row }, i) => (
                    <section key={i} className="amt-card">
                      <div className="amt-row">
                        <h3>{title}</h3>
                        {a.input && editor?.actions(row)}
                      </div>
                      <Facts rows={facts} />
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </Panel>
    </>
  );
}
export function Amt({ d }: { d: Device }) {
  useStore(s => s.rev);
  const a = amt.access(d);
  if (!d.amt && !a.info.ver && a.info.state == null)
    return (
      <Panel>
        <Empty icon={Cpu} title="No Intel AMT reported">
          <p>Check whether the device supports remote management in its firmware.</p>
          <Button onClick={() => openDevice(d.id, 'overview')}>Device overview</Button>
        </Empty>
      </Panel>
    );
  if (!a.remote)
    return (
      <Panel>
        <Empty icon={Cpu} title="Intel AMT access unavailable">
          <p>This account needs remote control and Intel AMT access for this device.</p>
          <Button onClick={() => openDevice(d.id, 'overview')}>Device overview</Button>
        </Empty>
      </Panel>
    );
  return (
    <div className="stack amt">
      <Panel
        title={'Intel AMT ' + (a.info.ver || '')}
        action={
          a.edit && <Button onClick={() => openDialog(<AmtCredentialsDialog deviceId={d.id} />)}>Credentials</Button>
        }
      >
        <AmtFacts d={d} />
        {!canAmt(d) ? (
          <p className="amt-note muted">
            {a.info.state === 2
              ? 'Waiting for a direct or CIRA connection.'
              : 'Activation is controlled by the device group policy.'}
          </p>
        ) : (
          !a.info.user && <p className="amt-note">Set firmware credentials to connect.</p>
        )}
      </Panel>
      {canAmt(d) && a.info.user && <Dashboard key={d.id} d={d} />}
    </div>
  );
}
