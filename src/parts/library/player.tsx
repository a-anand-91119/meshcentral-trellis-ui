import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Download,
  Film,
  FastForward,
  FolderOpen,
  Maximize,
  Pause,
  Play,
  Rewind,
  RotateCcw,
} from 'lucide-react';
import { Terminal } from '@xterm/xterm';
import type { Recording } from '../../data/types.ts';
import { bytes, clock, dateTime, plural } from '../../format.ts';
import { RemoteScreen } from '../../viewers/screen.tsx';
import { go, toast, useStore } from '../../store.ts';
import { Button, Empty, Facts, IconButton, Select, Toggle } from '../../ui/kit.tsx';
import { LIVE } from '../../mode.ts';
import { base, type Msg } from '../../live/api.ts';
import { loadDecoder, readRecording, type Movie, type Block } from './mcrec.ts';
import { protocolName } from './recordings.tsx';
type Decoder = Msg;
const speeds = ['0.25×', '0.5×', '1×', '2×', '4×', '10×'];
function fileActivity(m: Msg): string {
  const path = String(m.path ?? m.file ?? m.name ?? ''),
    names = Array.isArray(m.delfiles) ? m.delfiles.join(', ') : '';
  if (Array.isArray(m.dir)) return `${path || 'Root'}: ${plural(m.dir.length, 'item')}`;
  const verbs: Record<string, string> = {
    ls: 'Open folder',
    mkdir: 'Create folder',
    rm: 'Delete',
    rename: 'Rename',
    upload: 'Upload',
    uploaddone: 'Upload complete',
    uploaderror: 'Upload failed',
    download: 'Download',
    copy: 'Copy',
    move: 'Move',
    uploadstart: 'Upload started',
  };
  return `${verbs[m.action] ?? 'File activity'}${path || names ? ': ' + (path || names) : ''}${m.newname ? ' to ' + String(m.newname) : ''}${typeof m.size === 'number' ? ' (' + bytes(m.size) + ')' : ''}`;
}
export function Player({ r }: { r: Recording }) {
  const sampleDevice = useStore(s => s.devices.find(d => d.id === r.device));
  const [movie, setMovie] = useState<Movie>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [on, setOn] = useState(false),
    [time, setTime] = useState(0),
    [speed, setSpeed] = useState('1×'),
    [idle, setIdle] = useState(true),
    [log, setLog] = useState<string[]>([]),
    [converting, setConverting] = useState(false);
  const recorder = useRef<MediaRecorder | undefined>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null),
    termBox = useRef<HTMLDivElement>(null),
    box = useRef<HTMLDivElement>(null),
    fileInput = useRef<HTMLInputElement>(null),
    decoder = useRef<Decoder | undefined>(undefined),
    term = useRef<Terminal | undefined>(undefined),
    position = useRef(0),
    played = useRef(0),
    epoch = useRef(0),
    readState = useRef(false);
  const load = async (file: Blob, name: string) => {
    setBusy(true);
    setOn(false);
    setError('');
    try {
      setMovie(await readRecording(file, name));
    } catch (e) {
      setMovie(undefined);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!LIVE || r.id === 'local') return;
    const abort = new AbortController();
    setBusy(true);
    fetch(base + 'recordings.ashx?file=' + encodeURIComponent(decodeURIComponent(r.id)), { signal: abort.signal })
      .then(async response => {
        if (!response.ok)
          throw new Error(
            response.status === 404
              ? 'This recording is no longer on the server.'
              : response.status === 401
                ? 'The server did not hand out this recording. It may have been removed, or your account may not open recordings.'
                : `The server could not send this recording (${response.status}).`,
          );
        await load(await response.blob(), decodeURIComponent(r.id));
      })
      .catch(e => {
        if (e.name !== 'AbortError') {
          setError(e.message);
          setBusy(false);
        }
      });
    return () => abort.abort();
  }, [r.id]);
  useEffect(() => {
    if (LIVE || r.id === 'local') return;
    const start = Date.now() - r.length * 1000,
      protocol = r.kind === 'desktop' ? 2 : r.kind === 'files' ? 5 : 1;
    const texts =
      protocol === 5
        ? [
            '{"action":"ls","path":"/home"}',
            '{"action":"upload","name":"settings.ini","size":128}',
            '{"action":"uploaddone"}',
          ]
        : [
            'Connected to demonstration terminal\r\n',
            '$ uname -a\r\nLinux lab-device 6.8.0\r\n',
            '$ uptime\r\nup 4 days, load average 0.02\r\n',
          ];
    setMovie({
      name: 'Example recording.mcrec',
      metadata: {
        protocol,
        username: 'Operator',
        time: new Date(start).toLocaleString(),
        devicename: sampleDevice?.name ?? 'Lab device',
      },
      blocks: texts.map((text, i) => ({
        type: 2,
        flags: protocol === 5 ? 2 : 1,
        time: start + (i * r.length * 1000) / 3,
        data: new TextEncoder().encode(text),
      })),
      start,
      duration: r.length,
    });
  }, [r.id]);
  const protocol = Number(movie?.metadata.protocol ?? 0),
    isAmt = [101, 102].includes(protocol) || (protocol === 200 && movie?.metadata.bpp != null),
    isDesktop = protocol === 2 || isAmt,
    isTerminal = [1, 6, 8, 9, 202].includes(protocol),
    supported = isDesktop || isTerminal || protocol === 5;
  const example = !LIVE && movie?.name === 'Example recording.mcrec';
  const setup = async () => {
    const mark = ++epoch.current;
    position.current = 0;
    played.current = 0;
    readState.current = protocol !== 101;
    setTime(0);
    setLog([]);
    if (decoder.current) decoder.current.KillDraw = 1;
    decoder.current = undefined;
    term.current?.dispose();
    term.current = undefined;
    const c = canvas.current!;
    c.width = movie?.metadata.screenSize?.[0] ?? 960;
    c.height = movie?.metadata.screenSize?.[1] ?? 600;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    if (isDesktop && !example) {
      await loadDecoder(isAmt);
      if (mark !== epoch.current) return;
      const globals = window as unknown as Msg;
      const d = isAmt ? globals.CreateAmtRemoteDesktop(c.id) : globals.CreateAgentRemoteDesktop(c);
      d.State = 3;
      if (isAmt) {
        d.Start();
        for (const k of ['bpp', 'graymode', 'lowcolor']) if (movie?.metadata[k] != null) d[k] = movie.metadata[k];
        d.width = c.width;
        d.height = c.height;
        if (protocol !== 101) d.state = 3;
      }
      d.parent = { send: () => {}, sendText: () => {} };
      decoder.current = d;
    } else if (isTerminal && termBox.current) {
      const t = new Terminal({
        disableStdin: true,
        convertEol: false,
        cols: 100,
        rows: 30,
        theme: { background: '#171717' },
      });
      term.current = t;
      t.open(termBox.current);
    }
  };
  useEffect(() => {
    if (!movie) return;
    setBusy(true);
    void setup()
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
    return () => {
      ++epoch.current;
      term.current?.dispose();
    };
  }, [movie]); // decoder lifetime follows the file
  const feed = (b: Block) => {
    if (b.type !== 2 && !(b.type === 3 && isAmt)) return;
    const binary = !!(b.flags & 1),
      user = !!(b.flags & 2);
    if (protocol === 5) {
      if (b.data[0] === 123) {
        try {
          const msg = JSON.parse(new TextDecoder().decode(b.data));
          setLog(l => [
            ...l.slice(-4999),
            `${clock((b.time - movie!.start) / 1000)} ${user ? '→' : '←'} ${fileActivity(msg)}`,
          ]);
        } catch {
          /* Transfer bytes are not commands. */
        }
      }
      return;
    }
    if (isTerminal) {
      if (binary && !user) term.current?.write(b.data);
      else if (!binary && user) {
        try {
          const opts = JSON.parse(new TextDecoder().decode(b.data));
          if (
            ['options', 'termsize'].includes(opts.type) &&
            opts.cols > 0 &&
            opts.rows > 0 &&
            opts.cols <= 1000 &&
            opts.rows <= 1000
          )
            term.current?.resize(opts.cols, opts.rows);
        } catch {
          /* Not an option block. */
        }
      }
      return;
    }
    const d = decoder.current;
    if (!d) return;
    if (b.type === 3 && isAmt) {
      const mark = epoch.current;
      const img = new Image();
      const url = URL.createObjectURL(new Blob([b.data], { type: 'image/png' }));
      img.onload = () => {
        if (mark === epoch.current) canvas.current?.getContext('2d')?.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
      return;
    }
    if (!binary || user) return;
    if (isAmt) {
      let bytes = b.data;
      if (!readState.current && bytes.slice(0, 8).every((x, i) => x === (i === 0 ? 65 : 0))) {
        readState.current = true;
        bytes = bytes.slice(8);
      }
      if (readState.current) d.ProcessBinaryData(bytes.slice().buffer);
    } else {
      let bytes = b.data;
      if (bytes.length < 4) return;
      let cmd = bytes[0] * 256 + bytes[1],
        size = bytes[2] * 256 + bytes[3];
      if (cmd === 27 && size === 8 && bytes.length >= 12) {
        size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4);
        bytes = bytes.subarray(8);
        cmd = bytes[0] * 256 + bytes[1];
      }
      if (size + 8 === bytes.length) bytes = bytes.subarray(8);
      if (size === bytes.length) d.ProcessBinaryCommand(cmd, size, bytes);
    }
  };
  const seek = async (seconds: number) => {
    if (!movie) return;
    setOn(false);
    setBusy(true);
    try {
      await setup();
      const end = movie.start + Math.max(0, Math.min(movie.duration, seconds)) * 1000,
        mark = epoch.current;
      while (position.current < movie.blocks.length && movie.blocks[position.current].time <= end) {
        feed(movie.blocks[position.current++]);
        if (position.current % 100 === 0) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (mark !== epoch.current) return;
        }
      }
      played.current = seconds;
      setTime(seconds);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!on || !movie) return;
    let last = performance.now(),
      frame = 0;
    const tick = (now: number) => {
      let next = played.current + ((now - last) / 1000) * parseFloat(speed);
      last = now;
      const nextBlock = movie.blocks[position.current];
      if (idle && nextBlock && (nextBlock.time - movie.start) / 1000 - next > 5)
        next = (nextBlock.time - movie.start) / 1000;
      try {
        let n = 0;
        while (
          position.current < movie.blocks.length &&
          movie.blocks[position.current].time <= movie.start + next * 1000 &&
          n++ < 200
        )
          feed(movie.blocks[position.current++]);
      } catch (e) {
        setError((e as Error).message);
        setOn(false);
        return;
      }
      played.current = Math.min(movie.duration, next);
      setTime(played.current);
      if (next >= movie.duration) {
        setOn(false);
        if (recorder.current?.state === 'recording') recorder.current.stop();
      } else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on, movie, speed, idle]);
  useEffect(
    () => () => {
      if (recorder.current?.state === 'recording') recorder.current.stop();
    },
    [],
  );
  const convert = async () => {
    if (recorder.current?.state === 'recording') {
      recorder.current.stop();
      return;
    }
    try {
      await seek(0);
      const stream = canvas.current!.captureStream(10),
        chunks: BlobPart[] = [];
      const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t =>
        MediaRecorder.isTypeSupported(t),
      );
      if (!mimeType) throw new Error('This browser cannot write WebM files');
      const capture = new MediaRecorder(stream, { mimeType });
      recorder.current = capture;
      capture.ondataavailable = e => {
        if (e.data.size) chunks.push(e.data);
      };
      capture.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const url = URL.createObjectURL(new Blob(chunks, { type: mimeType })),
          a = document.createElement('a');
        a.href = url;
        a.download = (movie?.name ?? 'recording').replace(/\.mcrec$/i, '') + '.webm';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setConverting(false);
      };
      capture.start(1000);
      setSpeed('1×');
      setIdle(false);
      setConverting(true);
      setOn(true);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div
      className="page tight"
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) void load(f, f.name);
      }}
      onKeyDown={e => {
        if (e.key === ' ' && !(e.target instanceof HTMLInputElement) && e.target === e.currentTarget) {
          e.preventDefault();
          setOn(x => !x);
        }
      }}
      tabIndex={0}
    >
      <header className="page-head">
        <div className="row">
          <IconButton icon={ArrowLeft} label="Back to recordings" onClick={() => go('recordings')} />
          <div>
            <h1>{movie?.metadata.devicename ?? 'Recording player'}</h1>
            <p>{movie ? `${protocolName(protocol)}, ${movie.name}` : 'Open or drop a .mcrec file'}</p>
          </div>
        </div>
        <div className="row">
          <input
            ref={fileInput}
            type="file"
            accept=".mcrec"
            hidden
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) void load(f, f.name);
              e.target.value = '';
            }}
          />
          <Button icon={FolderOpen} onClick={() => fileInput.current?.click()}>
            Open file
          </Button>
          {isDesktop && (
            <>
              <Button icon={Download} disabled={example || !isDesktop || busy} onClick={() => void convert()}>
                {converting ? 'Stop conversion' : 'Convert to WebM'}
              </Button>
              <Button
                icon={Camera}
                disabled={!isDesktop}
                onClick={() => {
                  const a = document.createElement('a');
                  a.download = 'recording.png';
                  a.href = canvas.current!.toDataURL();
                  a.click();
                }}
              >
                Screenshot
              </Button>
            </>
          )}
        </div>
      </header>
      {error && movie && (
        <p role="alert" className="failed">
          {error}
        </p>
      )}
      {busy && <p role="status">Preparing recording…</p>}
      <div className={`player ${movie ? '' : 'library-solo'}`} ref={box}>
        <div className="viewer">
          <div className="stage library-stage">
            {example && isDesktop && sampleDevice && (
              <RemoteScreen device={sampleDevice} play={time / Math.max(1, movie?.duration ?? 1)} cursor />
            )}
            <canvas
              id="library-recording-canvas"
              ref={canvas}
              hidden={!isDesktop || example}
              style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain' }}
            />
            <div ref={termBox} hidden={!isTerminal} className="library-terminal" />
            {protocol === 5 && <pre className="library-json">{log.join('\n')}</pre>}
            {!movie && !busy && (
              <Empty icon={Film} title={error ? 'This recording did not open' : 'Open a recording'}>
                {error && <p role="alert">{error}</p>}
                <p>Choose a .mcrec file or drop it anywhere on this page.</p>
                <Button icon={FolderOpen} onClick={() => fileInput.current?.click()}>
                  Choose a file
                </Button>
              </Empty>
            )}
            {movie && !supported && (
              <p>
                This protocol needs the server player.{' '}
                <a
                  href={
                    base +
                    'player.htm' +
                    (r.id === 'local' ? '' : '?stream=' + encodeURIComponent(decodeURIComponent(r.id)))
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Open compatible player
                </a>
              </p>
            )}
          </div>
          <div className="transport">
            <IconButton icon={RotateCcw} label="Restart" disabled={!movie || busy} onClick={() => void seek(0)} />
            <IconButton
              icon={Rewind}
              label="Back 10 seconds"
              disabled={!movie || busy}
              onClick={() => void seek(Math.max(0, time - 10))}
            />
            <IconButton
              icon={on ? Pause : Play}
              label={on ? 'Pause' : 'Play'}
              disabled={!movie || busy || !supported}
              onClick={() => {
                if (time >= (movie?.duration ?? 0)) void seek(0).then(() => setOn(true));
                else setOn(x => !x);
              }}
            />
            <IconButton
              icon={FastForward}
              label="Forward 10 seconds"
              disabled={!movie || busy}
              onClick={() => void seek(Math.min(movie!.duration, time + 10))}
            />
            <span className="num">{clock(time)}</span>
            <input
              className="grow"
              type="range"
              min={0}
              max={movie?.duration ?? 0}
              step={0.1}
              value={time}
              disabled={!movie || busy}
              aria-label="Recording position"
              onChange={e => void seek(+e.target.value)}
            />
            <span>{clock(movie?.duration ?? 0)}</span>
            <Select label="Playback speed" value={speed} onChange={setSpeed} options={speeds} />
            <IconButton
              icon={Maximize}
              label="Full screen"
              onClick={() =>
                void box.current?.requestFullscreen().catch(() => toast('Full screen is unavailable', 'bad'))
              }
            />
          </div>
          <div className="library-tools">
            <Toggle label="Skip idle time" value={idle} onChange={setIdle} />
          </div>
        </div>
        {movie && (
          <aside>
            <h2>Session details</h2>
            <Facts
              rows={[
                ['Device', movie.metadata.devicename],
                ['Person', movie.metadata.username],
                ['Started', dateTime(movie.metadata.time)],
                ['Session', protocolName(protocol)],
                ['Duration', clock(movie.duration)],
                [
                  'Seeking',
                  movie.metadata.indexInterval
                    ? `Indexed every ${movie.metadata.indexInterval} seconds`
                    : 'Full session',
                ],
                [
                  'Encoding',
                  movie.metadata.bpp
                    ? `${movie.metadata.bpp === 1 ? 'One' : 'Two'} bytes per pixel${movie.metadata.graymode ? ', grayscale' : ''}`
                    : undefined,
                ],
              ]}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
