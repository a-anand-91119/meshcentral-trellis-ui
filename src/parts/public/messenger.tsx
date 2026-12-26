import { useEffect, useMemo, useState } from 'react';
import { Ellipsis, MessageCircleOff } from 'lucide-react';
import { base } from '../../live/api.ts';
import { loginKey } from '../../live/door.ts';
import { LIVE } from '../../mode.ts';
import { Menu } from '../../ui/kit.tsx';
import { useBrand } from '../brand/brand.ts';
import { Logo } from '../brand/logo.tsx';
import { iceFrom, relayUrl } from './chat/box.ts';
import { Line, useLine } from './chat/line.ts';
import { tell } from './chat/news.ts';
import { SampleLine } from './chat/sample.ts';
import { CallButtons, StateDot, Talk, lineItems, stateText } from './chat/talk.tsx';
import { Loading, Note, Overlays, Shell, useTitle } from './shell.tsx';
import { hidden, query, serverPage } from './source.ts';

/* Chat on a page of its own: what the person at the device sees, and the way in from a request in a web notification. */
const at = query(),
  id = at.get('id') ?? '',
  parts = id.split('/');
const good = parts.length === 7 && parts[0] === 'meshmessenger',
  people = parts[1] === 'user' && parts[4] === 'user';
const sid = [
  'meshmessenger',
  encodeURIComponent(parts.slice(1, 4).join('/')),
  encodeURIComponent(parts.slice(4, 7).join('/')),
].join('/');
/** Only what this server's own cookies can hold. */
const cookie = (k: 'auth' | 'rauth') => {
  const v = at.get(k);
  return v && /^[\w@$+/=-]+$/.test(v) ? `&${k}=${encodeURIComponent(v)}` : '';
};
const text = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function useSetup() {
  const [vars, setVars] = useState<Record<string, string> | null>(LIVE ? null : {}),
    [bad, setBad] = useState(LIVE && !good);
  useEffect(() => {
    if (!LIVE || !good) return;
    serverPage('messenger').then(
      p => {
        if ('meshMessengerTitle' in p.vars) setVars(p.vars);
        // Two accounts only meet here signed in. The server's sign-in page comes back to this chat.
        else if (people && p.ok)
          location.replace(
            `${base}?${loginKey ? `key=${encodeURIComponent(loginKey)}&` : ''}meshmessengerid=${encodeURIComponent(id)}`,
          );
        else setBad(true);
      },
      () => setVars({}),
    );
  }, []);
  return { vars, bad };
}
export function Messenger() {
  const { vars, bad } = useSetup();
  if (bad)
    return (
      <Shell centre>
        <Note icon={MessageCircleOff} title="This chat link does not work">
          <p>It may be incomplete or out of date. Ask the person who sent it for a new one.</p>
        </Note>
      </Shell>
    );
  return vars ? <Page vars={vars} /> : <Loading />;
}
function Page({ vars }: { vars: Record<string, string> }) {
  const brand = useBrand(),
    hide = hidden(vars),
    [, again] = useState(0);
  // {0} and {1} are the names of the account on the other side, when the server's title asks for them.
  const given =
      at.get('title') ||
      (vars.meshMessengerTitle && vars.meshMessengerTitle !== '!' ? text(vars.meshMessengerTitle) : ''),
    title = given
      .replaceAll('{0}', text(vars.username ?? ''))
      .replaceAll('{1}', text(vars.userid ?? ''))
      .trim();
  const line = useMemo(() => {
    const l = LIVE
      ? new Line(
          at.get('title') ?? '',
          {
            ice: () => Promise.resolve(iceFrom(vars)),
            url: () => Promise.resolve(relayUrl(sid, cookie('auth') + cookie('rauth'))),
          },
          at.get('pmt') === '1',
          600000,
        )
      : new SampleLine(at.get('title') ?? '');
    l.onNews = (what, t) => tell(l, what, t, true);
    return l;
  }, []);
  useEffect(() => {
    line.start();
    const bye = () => line.close();
    addEventListener('pagehide', bye);
    return () => removeEventListener('pagehide', bye);
  }, [line]);
  useLine(line);
  const picture = line.picture || brand.chat?.picture;
  useTitle(title || 'Chat');
  return (
    <div className="chat-page">
      {!(hide & 1) && (
        <header className="chat-head">
          <span className="chat-logo">
            <Logo height={26} />
          </span>
          <div className={`chat-who ${title ? '' : 'plain'}`}>
            {picture && <img src={picture} alt="" />}
            <div>
              <b className="clip">{title || 'Chat'}</b>
              <small>
                <StateDot line={line} />
                <span className="clip" role="status">
                  {stateText(line)}
                </span>
              </small>
            </div>
          </div>
          <CallButtons line={line} />
          <Menu label="More" align="right" className="btn quiet icon" items={lineItems(line, () => again(n => n + 1))}>
            <Ellipsis size={18} aria-hidden />
          </Menu>
        </header>
      )}
      <Talk
        line={line}
        focus
        empty={
          line.state === 'refused'
            ? undefined
            : (brand.guest?.text ??
              (line.state === 'open'
                ? 'You are connected. Write a message to start.'
                : `You can write already. Your message is delivered as soon as ${line.name || 'the other person'} answers.`))
        }
      />
      <Overlays />
    </div>
  );
}
