import { useState } from 'react';
import {
  Copy,
  CopyPlus,
  Download,
  FileCode,
  FileUp,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  ScrollText,
  Search,
  Server,
  TextCursorInput,
  Trash2,
  Users,
} from 'lucide-react';
import { ago, bytes, dateOnly, dateTime, plural } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, confirmFirst, Empty, Menu, Panel, saveText, Select, Tag } from '../../ui/kit.tsx';
import { device } from '../device/index.ts';
import { CopyDialog, duplicate, EditDialog, RenameDialog, UploadDialog } from './edit.tsx';
import { runFile, runSaved, useMayRun } from './run.tsx';
import { open, remove, useShelf, type Script } from './store.ts';
import { KINDS, LIMIT, type Ext } from './text.ts';

const ALL = 'Every place',
  ANY = 'Every kind',
  SERVER = 'Server configuration';
const changed = (s: Script) => (s.at ? ago((Date.now() - s.at) / 60000) : dateOnly(s.day && `${s.day}T12:00:00`));

export function ScriptList() {
  const { may, shelf, failed, again } = useShelf(),
    saved = useRaw(() => device.place().scripts),
    [q, setQ] = useState(''),
    [place, setPlace] = useState(ALL),
    [kind, setKind] = useState(ANY),
    [busy, setBusy] = useState('');
  const places = shelf?.places ?? [],
    first = places.find(p => p.name === place),
    word = q.trim().toLowerCase(),
    ext = KINDS.find(k => k.short === kind);
  const fits = (name: string, about = '') => !word || `${name} ${about}`.toLowerCase().includes(word);
  const rows = (shelf?.scripts ?? [])
      .filter(s => (place === ALL || s.place.name === place) && (!ext || s.ext === ext.ext) && fits(s.name, s.about))
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true }) || a.place.name.localeCompare(b.place.name),
      ),
    own = saved.filter(s => (place === ALL || place === SERVER) && (!ext || s.shell === ext.shell) && fits(s.name));
  /** Reads the file first. Everything done with a script needs what is in it now. */
  const withText = (s: Script, go: (text: string) => unknown) => async () => {
    setBusy(s.key);
    try {
      await go(await open(s));
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy('');
    }
  };
  const run = (s: Script) => withText(s, t => runFile(s.name, new File([t], s.file), s.shell)),
    edit = (s: Script) => withText(s, t => openDialog(<EditDialog s={s} text={t} places={places} done={again} />));
  const make = () => openDialog(<EditDialog text="" places={places} first={first} done={again} />),
    upload = () => openDialog(<UploadDialog places={places} first={first} done={again} />),
    none = !rows.length && !own.length,
    plain = !word && place === ALL && !ext;
  const right = useMayRun(),
    runs = (n: number) => (n === 4 ? right.console : right.commands);
  const shell = (e?: Ext, n?: number) => KINDS.find(k => k.ext === e || k.shell === n)?.short;

  return (
    <>
      {!may && (
        <p className="muted">
          Your account has no place for files on this server, so it cannot keep scripts of its own.
          {saved.length > 0 && right.commands && ' It can run the ones of the server.'}
        </p>
      )}
      {!right.commands && (may || saved.length > 0) && (
        <p className="muted">
          Your account may not run commands on any device, so you can only look at the scripts{may && ' and keep them'}.
        </p>
      )}
      {(may || saved.length > 0) && (
        <div className="toolbar">
          <span className="search">
            <Search size={15} aria-hidden />
            <input
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Find a script"
              aria-label="Find a script"
            />
          </span>
          <Select
            label="Kept in"
            value={place}
            onChange={setPlace}
            options={[ALL, ...places.map(p => p.name), ...(saved.length ? [SERVER] : [])]}
          />
          <Select label="Runs in" value={kind} onChange={setKind} options={[ANY, ...KINDS.map(k => k.short)]} />
          <span className="grow" />
          {may && (
            <>
              <Button icon={FileUp} disabled={!places.length} onClick={upload}>
                Upload
              </Button>
              <Button kind="primary" icon={Plus} disabled={!places.length} onClick={make}>
                New script
              </Button>
            </>
          )}
        </div>
      )}
      {failed && (
        <div className="scripts-trouble" role="alert">
          <p className="failed">{failed}</p>
          <Button onClick={again}>Try again</Button>
        </div>
      )}
      {may && !shelf && !failed ? (
        <Panel>
          <p className="muted" role="status">
            Loading…
          </p>
        </Panel>
      ) : none ? (
        (!failed || shelf) && (
          <Panel>
            <Empty icon={plain ? ScrollText : Search} title={plain ? 'No scripts yet' : 'No scripts match'}>
              {plain ? (
                <>
                  {may && (
                    <p>
                      Write one or upload it, then run it on as many devices as you like. A script kept with a device
                      group is there for everybody who may use the files of that group.
                    </p>
                  )}
                  {may && (
                    <Button kind="primary" icon={Plus} onClick={make}>
                      New script
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  onClick={() => {
                    setQ('');
                    setPlace(ALL);
                    setKind(ANY);
                  }}
                >
                  Show all
                </Button>
              )}
            </Empty>
          </Panel>
        )
      ) : (
        <Panel flush>
          <table className="scripts-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="hide-s">Runs in</th>
                <th className="hide-s">Kept in</th>
                <th className="hide-m end">Size</th>
                <th className="hide-m">Changed</th>
                <th>
                  <span className="scripts-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(s => (
                <tr key={s.key} aria-busy={busy === s.key}>
                  <td>
                    <button type="button" className="scripts-name" disabled={!!busy} onClick={edit(s)}>
                      <FileCode size={16} aria-hidden />
                      <span>
                        <b>{s.name}</b>
                        {s.about && <small>{s.about}</small>}
                        <small className="scripts-under">
                          {shell(s.ext)}, {s.place.name}
                        </small>
                      </span>
                    </button>
                  </td>
                  <td className="hide-s">{shell(s.ext)}</td>
                  <td className="hide-s">
                    <span className="scripts-place">
                      {!s.place.mine && <Users size={14} aria-label="Shared" role="img" />}
                      {s.place.name}
                    </span>
                  </td>
                  <td className="hide-m end num muted">{bytes(s.size)}</td>
                  <td className="hide-m muted" title={dateTime(s.at)}>
                    {changed(s)}
                  </td>
                  <td className="acts">
                    {s.size > 0 && s.size <= LIMIT ? (
                      runs(s.shell) && (
                        <Button
                          className="scripts-run"
                          icon={Play}
                          disabled={!!busy}
                          aria-label={`Run ${s.name}`}
                          onClick={run(s)}
                        >
                          Run
                        </Button>
                      )
                    ) : (
                      <Tag tone="warn">{s.size ? 'Too long to run' : 'Empty'}</Tag>
                    )}
                    <Menu
                      className="btn quiet icon"
                      label={`More for ${s.name}`}
                      align="right"
                      items={[
                        { label: 'Edit', icon: Pencil, run: edit(s) },
                        {
                          label: 'Rename',
                          icon: TextCursorInput,
                          run: () => openDialog(<RenameDialog s={s} done={again} />),
                        },
                        { label: 'Duplicate', icon: CopyPlus, run: withText(s, t => duplicate(s, t).then(again)) },
                        ...(places.length > 1
                          ? [
                              {
                                label: 'Copy to another place',
                                icon: Copy,
                                run: withText(s, t =>
                                  openDialog(<CopyDialog s={s} text={t} places={places} done={again} />),
                                ),
                              },
                            ]
                          : []),
                        { label: 'Download', icon: Download, run: withText(s, t => saveText(s.file, t)) },
                        'line',
                        {
                          label: 'Delete',
                          icon: Trash2,
                          danger: true,
                          run: () =>
                            confirmFirst(
                              `Delete ${s.name}?`,
                              'Delete',
                              s.place.mine
                                ? 'It is removed from the server. This cannot be undone.'
                                : `It is removed for everybody who uses the files of ${s.place.name}. This cannot be undone.`,
                              () =>
                                remove(s).then(() => {
                                  toast(`${s.name} deleted`, 'ok');
                                  again();
                                }),
                            ),
                        },
                      ]}
                    >
                      <MoreHorizontal size={16} />
                    </Menu>
                  </td>
                </tr>
              ))}
              {own.map(s => (
                <tr key={`own ${s.index}`}>
                  <td>
                    <div className="scripts-name">
                      <Server size={16} aria-hidden />
                      <span>
                        <b>{s.name}</b>
                        <small>From the server’s configuration</small>
                        <small className="scripts-under">{shell(undefined, s.shell)}</small>
                      </span>
                    </div>
                  </td>
                  <td className="hide-s">{shell(undefined, s.shell)}</td>
                  <td className="hide-s">Server</td>
                  <td className="hide-m" />
                  <td className="hide-m" />
                  <td className="acts">
                    {runs(s.shell) && (
                      <Button
                        className="scripts-run"
                        icon={Play}
                        aria-label={`Run ${s.name}`}
                        onClick={() => runSaved(s.index, s.name, s.shell)}
                      >
                        Run
                      </Button>
                    )}
                    <span className="scripts-gap" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      {shelf && shelf.others > 0 && (
        <p className="muted scripts-foot">
          {plural(shelf.others, 'other file')} in the Scripts folders {shelf.others === 1 ? 'is' : 'are'} not shown. You
          find {shelf.others === 1 ? 'it' : 'them'} on the <a href="#files">Files</a> page.
        </p>
      )}
    </>
  );
}
