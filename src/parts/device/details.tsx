import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Cpu, Download, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { listen } from '../../live/api.ts';
import { nodeId } from '../../live/map.ts';
import type { Device } from '../../data/types.ts';
import { dateTime } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { toast } from '../../store.ts';
import { Button, Empty, Facts, IconButton, Menu, Meter, Panel, saveText } from '../../ui/kit.tsx';
import type { Block, Load, Report, Row } from './api.ts';
import { copy, may } from './bits.tsx';
import { device } from './index.ts';
import { useShown } from './shown.ts';

const keep = 60;
/** The last two minutes as a line, from 0 at the bottom to 100 percent at the top. */
const Line = ({ values, label }: { values: number[]; label: string }) => (
  <svg
    className="spark"
    viewBox="0 0 390 64"
    preserveAspectRatio="none"
    role="img"
    aria-label={`${label}, now ${Math.round((values.at(-1) ?? 0) * 100)} percent`}
  >
    <path
      d={'M' + values.map((v, i) => `${390 - (values.length - 1 - i) * (390 / (keep - 1))} ${62 - v * 60}`).join('L')}
    />
  </svg>
);
const asText = (name: string, blocks: Block[]) =>
  [
    name,
    '',
    ...blocks.flatMap(b => [
      b.title,
      ...b.parts.flatMap(p => [
        ...(p.name ? [`  ${p.name}`] : []),
        ...p.rows.map(r => `  ${p.name ? '  ' : ''}${r.label}: ${r.value}`),
      ]),
      '',
    ]),
  ].join('\n');
function Value({ r }: { r: Row }) {
  const [open, setOpen] = useState(false);
  if (r.secret)
    return (
      <span className="device-secret">
        {open ? <code>{r.secret}</code> : r.value}
        <IconButton
          icon={open ? EyeOff : Eye}
          label={open ? 'Hide the password' : 'Show the password'}
          onClick={() => setOpen(!open)}
        />
        {open && <IconButton icon={Copy} label="Copy the password" onClick={() => void copy(r.secret!)} />}
      </span>
    );
  return <>{r.value}</>;
}
/** What the agent reported about itself, and processor and memory use while the page is open. */
export function Details({ d, hidden }: { d: Device; hidden: boolean }) {
  const shown = useShown(hidden);
  const [report, setReport] = useState<Report>(),
    [bad, setBad] = useState(''),
    [busy, setBusy] = useState(false),
    [use, setUse] = useState<Load[]>([]),
    latest = useRef(0);
  const read = useCallback(() => {
    const n = ++latest.current;
    return device.report(d.id).then(
      r => {
        if (n === latest.current) {
          setReport(r);
          setBad('');
        }
      },
      (e: Error) => {
        if (n === latest.current) setBad(e.message);
      },
    );
  }, [d.id]);
  useEffect(() => {
    setReport(undefined);
    void read();
    return () => {
      latest.current++;
    };
  }, [read, d.online]);
  // The server says when the hardware list or a network card has changed.
  useEffect(
    () =>
      LIVE
        ? listen(m => {
            const e = m.event;
            if (
              m.action === 'event' &&
              (e?.action === 'sysinfohash' || e?.action === 'ifchange') &&
              e.nodeid === nodeId(d.id)
            )
              void read();
          })
        : undefined,
    [d.id, read],
  );
  useEffect(() => {
    setUse([]);
    return d.online && shown ? device.load(d.id, l => setUse(u => [...u, l].slice(-keep))) : undefined;
  }, [d.id, d.online, shown]);
  const refresh = () => {
    setBusy(true);
    device
      .refreshReport(d.id)
      .then(
        () => {
          toast('The agent is looking again. New facts show up here by themselves.', 'ok');
          return read();
        },
        (e: Error) => toast(e.message, 'bad'),
      )
      .finally(() => setBusy(false));
  };
  if (bad)
    return (
      <Panel>
        <Empty icon={Cpu} title={bad}>
          <Button onClick={() => void read()}>Try again</Button>
        </Empty>
      </Panel>
    );
  if (!report)
    return (
      <Panel>
        <Empty icon={Cpu} title="Reading what the agent reported">
          <span className="spinner" />
        </Empty>
      </Panel>
    );
  const now = use.at(-1),
    cpu = use.flatMap(u => u.cpu ?? []),
    memory = use.flatMap(u => u.memory ?? []),
    text = () => asText(d.name, report.blocks);
  return (
    <>
      <div className="device-tools">
        <span className="muted">{report.at ? `Last changed ${dateTime(report.at)}` : ''}</span>
        <span className="grow" />
        {d.online && may(d.id, 'details') && (
          <Button icon={RefreshCw} disabled={busy} onClick={refresh}>
            Look again
          </Button>
        )}
        <IconButton icon={Copy} label="Copy the details" onClick={() => void copy(text(), 'Details copied')} />
        <Menu
          label="Download the details"
          align="right"
          className="btn quiet icon"
          items={[
            { label: 'As text', run: () => saveText(`${d.name}-details.txt`, text()) },
            { label: 'As JSON', run: () => saveText(`${d.name}-details.json`, JSON.stringify(report.raw, null, 2)) },
          ]}
        >
          <Download size={16} />
        </Menu>
      </div>
      {report.gaps.length > 0 && (
        <div className="callout warn device-gaps" role="alert">
          <div>
            <b>Some details could not be read</b>
            <p>{report.gaps.join('. ')}</p>
          </div>
          <Button onClick={() => void read()}>Try again</Button>
        </div>
      )}
      <div className="device-blocks">
        {now && (now.cpu !== undefined || now.memory !== undefined) && (
          <Panel title="Usage now">
            <div className="device-usage">
              {now.cpu !== undefined && (
                <>
                  <Meter label="Processor" value={now.cpu} />
                  {cpu.length > 2 && <Line values={cpu} label="Processor load" />}
                </>
              )}
              {now.memory !== undefined && (
                <>
                  <Meter
                    label="Memory"
                    value={now.memory}
                    text={d.ram ? `${(d.ram * now.memory).toFixed(1)} of ${d.ram} GB` : undefined}
                  />
                  {memory.length > 2 && <Line values={memory} label="Memory in use" />}
                </>
              )}
              {now.heat.length > 0 && <Facts rows={now.heat.map(h => [h.name, `${Math.round(h.degrees)} °C`])} />}
            </div>
          </Panel>
        )}
        {report.blocks.map(b => (
          <Panel key={b.title} title={b.title}>
            {b.parts.map((p, n) => (
              <div key={n} className="device-part">
                {p.name && <h3>{p.name}</h3>}
                <dl className="facts">
                  {p.rows.map((r, m) => (
                    <div key={m}>
                      <dt>{r.label}</dt>
                      <dd>
                        <Value r={r} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </Panel>
        ))}
        {!report.blocks.length && !report.gaps.length && (
          <Panel>
            <Empty icon={Cpu} title="Nothing reported yet">
              <p>The agent sends its hardware list a while after it first connects.</p>
            </Empty>
          </Panel>
        )}
      </div>
    </>
  );
}
