import { Fragment, useEffect, useRef, useState } from 'react';
import {
  Download,
  File as FileIcon,
  Maximize,
  Mic,
  MicOff,
  MonitorUp,
  Paperclip,
  Phone,
  PhoneOff,
  Play,
  SendHorizontal,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { Button, IconButton, saveText, type Item } from '../../../ui/kit.tsx';
import { setQuiet, isQuiet, askPermission, canAsk, quietDown } from './news.ts';
import { useLine, type FileItem, type Line } from './line.ts';
import { timeOnly } from '../../../format.ts';

const size = (n: number) =>
  n === 1
    ? '1 byte'
    : n < 1024
      ? `${n} bytes`
      : n < 1048576
        ? `${Math.round(n / 1024)} KB`
        : `${(n / 1048576).toFixed(1)} MB`;
/** Web addresses become links. Everything stays text. */
const Linked = ({ text }: { text: string }) => (
  <>
    {text.split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/gi).map((t, i) =>
      i % 2 ? (
        <a key={i} href={t} target="_blank" rel="noopener noreferrer">
          {t}
        </a>
      ) : (
        <Fragment key={i}>{t}</Fragment>
      ),
    )}
  </>
);

export const stateText = (l: Line) =>
  ({
    waiting: 'Waiting for an answer',
    open: l.typing ? 'Writing' : 'Connected',
    quiet: 'No answer',
    refused: 'Not available',
    closed: 'Closed',
  })[l.state];
export const StateDot = ({ line }: { line: Line }) => (
  <i className={`dot ${line.state === 'open' ? 'ok' : line.state === 'waiting' ? 'warn' : 'off'}`} />
);

function saveFile(f: FileItem) {
  if (!f.blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f.blob);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
function FileCard({ line, f }: { line: Line; f: FileItem }) {
  const part = f.size ? f.moved / f.size : 0,
    busy = f.state === 'queued' || f.state === 'moving';
  return (
    <div className="talk-file">
      <FileIcon size={18} aria-hidden />
      <div>
        <b title={f.name}>{f.name}</b>
        <small>
          {f.state === 'stopped'
            ? 'Cancelled'
            : f.state === 'queued'
              ? `${size(f.size)}, waiting`
              : f.state === 'moving'
                ? `${Math.floor(part * 100)}% of ${size(f.size)}`
                : f.state === 'unsure'
                  ? `${size(f.size)}, sent but not confirmed`
                  : f.out
                    ? `${size(f.size)}, sent`
                    : f.gone
                      ? `${size(f.size)}, no longer kept here`
                      : size(f.size)}
        </small>
        {f.state === 'moving' && (
          <div
            className="track"
            role="progressbar"
            aria-label={f.name}
            aria-valuenow={Math.floor(part * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <i style={{ width: `${part * 100}%` }} />
          </div>
        )}
      </div>
      {busy ? (
        <IconButton icon={X} label={`Cancel ${f.name}`} onClick={() => line.stopFile(f)} />
      ) : f.blob ? (
        <IconButton icon={Download} label={`Save ${f.name}`} onClick={() => saveFile(f)} />
      ) : null}
    </div>
  );
}

function Picture({ stream, mine, label }: { stream: MediaStream; mine?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null),
    [stuck, setStuck] = useState(false);
  const play = () => {
    const v = ref.current;
    if (v)
      v.play().then(
        () => setStuck(false),
        (e: Error) => {
          if (e.name === 'NotAllowedError') setStuck(true);
        },
      );
  };
  useEffect(() => {
    const v = ref.current!;
    v.srcObject = stream;
    play();
    return () => {
      v.srcObject = null;
    };
  }, [stream]);
  return (
    <>
      <video ref={ref} muted={mine} autoPlay playsInline aria-label={label} className={mine ? 'mine' : ''} />
      {stuck && (
        <Button kind="primary" icon={Play} className="talk-play" onClick={play}>
          Turn on sound and picture
        </Button>
      )}
    </>
  );
}
const shows = (s: MediaStream | null) => !!s?.getVideoTracks().some(t => t.readyState === 'live' && !t.muted);

function Call({ line }: { line: Line }) {
  const box = useRef<HTMLDivElement>(null),
    { mine, theirs } = line;
  if (!mine && !theirs) return null;
  const them = line.name || 'The other side',
    seen = shows(theirs),
    own = !!mine?.getVideoTracks().length,
    voice = !!mine?.getAudioTracks().length;
  return (
    <section className="talk-call" aria-label="Call">
      <div ref={box} className={`talk-stage ${seen ? 'seen' : ''} ${own ? 'own' : ''}`}>
        {theirs && <Picture stream={theirs} label={`Picture from ${them}`} />}
        {own && <Picture stream={mine!} mine label={line.sharing ? 'The screen you share' : 'Your camera'} />}
        {!seen && (
          <p>
            {!theirs
              ? `Waiting for ${them} to answer. They can already ${[voice && 'hear', own && 'see'].filter(Boolean).join(' and ')} you.`
              : mine
                ? `Talking with ${them}`
                : `${them} is calling. They cannot hear you yet.`}
          </p>
        )}
        {seen && (
          <IconButton
            icon={Maximize}
            label="Full screen"
            className="talk-full"
            onClick={() => {
              const v = box.current?.querySelector('video:not(.mine)') as
                (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
              if (v?.requestFullscreen) void v.requestFullscreen().catch(() => undefined);
              else v?.webkitEnterFullscreen?.();
            }}
          />
        )}
      </div>
      <div className="talk-callbar">
        {voice ? (
          <IconButton
            icon={line.muted ? MicOff : Mic}
            on={line.muted}
            label={line.muted ? 'Turn microphone on' : 'Turn microphone off'}
            onClick={() => line.mute()}
          />
        ) : (
          <Button icon={Mic} disabled={line.asking} onClick={() => void line.call('voice')}>
            {theirs && !mine ? 'Answer' : 'Talk'}
          </Button>
        )}
        <IconButton
          icon={own && !line.sharing ? VideoOff : Video}
          on={own && !line.sharing}
          label={own && !line.sharing ? 'Turn camera off' : 'Turn camera on'}
          disabled={line.asking}
          onClick={() => (own && !line.sharing ? line.stopVideo() : void line.call('video'))}
        />
        {canShare && (
          <IconButton
            icon={MonitorUp}
            on={line.sharing}
            label={line.sharing ? 'Stop sharing your screen' : 'Share your screen'}
            disabled={line.asking}
            onClick={() => (line.sharing ? line.stopVideo() : void line.call('screen'))}
          />
        )}
        <span className="grow" />
        <Button kind="danger" icon={PhoneOff} onClick={() => line.endCall()}>
          End call
        </Button>
      </div>
    </section>
  );
}
const canShare = typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** Buttons for the header of a conversation. */
export function CallButtons({ line }: { line: Line }) {
  useLine(line);
  const busy = !!line.mine || !!line.theirs,
    off = !line.canCall || line.asking,
    why = line.canCall ? '' : ', needs a direct connection';
  if (busy || line.state !== 'open') return null;
  return (
    <>
      <IconButton icon={Phone} label={`Voice call${why}`} disabled={off} onClick={() => void line.call('voice')} />
      <IconButton icon={Video} label={`Video call${why}`} disabled={off} onClick={() => void line.call('video')} />
      {canShare && (
        <IconButton
          icon={MonitorUp}
          label={`Share your screen${why}`}
          disabled={off}
          onClick={() => void line.call('screen')}
        />
      )}
    </>
  );
}
export const lineItems = (line: Line, again: () => void): Item[] => [
  {
    label: 'Save conversation',
    disabled: !line.entries.length,
    run: () =>
      saveText(
        `Chat${line.name ? ' with ' + line.name.replace(/[\\/:*?"<>|]/g, '_') : ''} ${new Date().toLocaleDateString('sv')}.txt`,
        line.transcript(),
      ),
  },
  { label: 'Clear conversation', disabled: !line.entries.length, run: () => line.clear() },
  'line',
  {
    label: 'Sound for new messages',
    checked: !isQuiet(),
    run: () => {
      setQuiet(!isQuiet());
      again();
    },
  },
  ...(canAsk() ? [{ label: 'Show notifications', run: () => void askPermission().then(again) }] : []),
];

/** Messages, call and writing field. `empty` is shown until something happens, `ask` sends the request again. */
export function Talk({
  line,
  empty,
  ask,
  focus,
}: {
  line: Line;
  empty?: React.ReactNode;
  ask?: () => void;
  focus?: boolean;
}) {
  useLine(line);
  const [text, setText] = useState(''),
    [over, setOver] = useState(false),
    list = useRef<HTMLDivElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    file = useRef<HTMLInputElement>(null),
    low = useRef(true);
  const count = line.entries.length,
    open = line.state === 'open',
    ended = line.state === 'refused' || line.state === 'closed';
  useEffect(() => {
    const l = list.current;
    if (l && (low.current || line.entries.at(-1)?.who === 'me')) l.scrollTop = l.scrollHeight;
  }, [count, line.typing, !!line.mine, !!line.theirs, line]);
  useEffect(() => {
    const f = field.current;
    if (f) {
      f.style.height = 'auto';
      f.style.height = `${Math.min(f.scrollHeight + 2, 120)}px`;
    }
  }, [text]);
  useEffect(() => {
    setText('');
    if (focus) field.current?.focus();
  }, [line, focus]);
  const type = (t: string) => {
      setText(t);
      line.draft(t);
    },
    send = () => {
      if (!text.trim()) return;
      line.say(text.trim());
      setText('');
      field.current?.focus();
    };
  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) line.sendFiles([...e.dataTransfer.files]);
  };
  return (
    <div
      className={`talk ${over ? 'over' : ''}`}
      onDragOver={e => {
        e.preventDefault();
        if (open) setOver(true);
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={drop}
      onPointerDown={quietDown}
      onKeyDown={quietDown}
    >
      {line.recording && (
        <p className="talk-rec">
          <i className="dot bad" />
          The server is recording this chat
        </p>
      )}
      <Call line={line} />
      <div
        ref={list}
        className="talk-list"
        role="log"
        aria-label="Messages"
        tabIndex={0}
        onScroll={e => {
          const l = e.currentTarget;
          low.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
        }}
      >
        {empty && !line.entries.some(e => e.who !== 'note') && <div className="talk-empty">{empty}</div>}
        {line.entries.map((e, i) => {
          const p = line.entries[i - 1],
            first = !p || p.who !== e.who || e.at - p.at > 300000;
          return e.who === 'note' ? (
            <p key={e.key} className="talk-note">
              {e.text}
            </p>
          ) : (
            <div key={e.key} className={`talk-msg ${e.who === 'me' ? 'sent' : 'got'} ${first ? 'first' : ''}`}>
              <span className="sr">{e.who === 'me' ? 'You' : line.name || 'Other side'}: </span>
              {e.file ? (
                <FileCard line={line} f={e.file} />
              ) : (
                <p>
                  <Linked text={e.text} />
                </p>
              )}
              {(first || e.held) && <small>{e.held ? 'Sent when they join' : timeOnly(e.at)}</small>}
            </div>
          );
        })}
        {line.typing && (
          <div className="talk-msg got typing" aria-label={`${line.name || 'The other side'} is writing`}>
            <p>
              <i />
              <i />
              <i />
            </p>
          </div>
        )}
      </div>
      {line.state === 'quiet' && (
        <div className="talk-ask">
          <span>{line.name ? `${line.name} did not answer.` : 'Nobody answered.'}</span>
          <Button
            onClick={() => {
              line.start();
              ask?.();
            }}
          >
            {ask ? 'Ask again' : 'Try again'}
          </Button>
        </div>
      )}
      {line.state === 'refused' && (
        <div className="talk-ask" role="alert">
          <span>This chat is not available. The link may be too old, or the chat is already open somewhere else.</span>
          <Button onClick={() => line.start()}>Try again</Button>
        </div>
      )}
      <form
        onSubmit={e => {
          e.preventDefault();
          send();
        }}
      >
        <IconButton icon={Paperclip} label="Send files" disabled={!open} onClick={() => file.current!.click()} />
        <textarea
          ref={field}
          rows={1}
          aria-label="Message"
          placeholder="Write a message"
          value={text}
          disabled={ended}
          onChange={e => type(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <Button
          type="submit"
          kind="primary"
          className="icon"
          aria-label="Send"
          title="Send"
          disabled={!text.trim() || ended}
        >
          <SendHorizontal size={16} aria-hidden />
        </Button>
        <input
          ref={file}
          type="file"
          multiple
          hidden
          onChange={e => {
            line.sendFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </form>
      {over && (
        <div className="talk-drop" aria-hidden>
          Drop files to send them
        </div>
      )}
    </div>
  );
}
