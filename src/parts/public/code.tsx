import { useEffect, useState } from 'react';
import { KeyRound, ServerOff } from 'lucide-react';
import { fetchPage } from '../../live/door.ts';
import { LIVE } from '../../mode.ts';
import { Button, Field } from '../../ui/kit.tsx';
import { serverTitle, useBrand } from '../brand/brand.ts';
import { dropIn, hidden, loginKey, query, serverPage } from './source.ts';
import { Loading, Note, Shell } from './shell.tsx';

/** Someone was told a code instead of being sent a link. The right one leads to the invitation. */
export function Code() {
  const [state, setState] = useState<'loading' | 'ready' | 'off' | 'down'>(LIVE ? 'loading' : 'ready'),
    [hide, setHide] = useState(0),
    [text, setText] = useState(query().get('c') ?? ''),
    [wrong, setWrong] = useState(''),
    [busy, setBusy] = useState(false),
    { invite } = useBrand();
  useEffect(() => {
    if (!LIVE) return;
    void serverPage('invite').then(
      p => {
        if (p.vars.title) serverTitle(p.vars.title);
        setHide(hidden(p.vars));
        setState(p.ok && /inviteCode/.test(p.html) ? 'ready' : p.status >= 500 ? 'down' : 'off');
        if (p.vars.messageid === '100') setWrong(WRONG);
      },
      () => setState('down'),
    );
  }, []);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = text.trim();
    if (!code || busy) return;
    setBusy(true);
    setWrong('');
    if (!LIVE) {
      if (/^demo$/i.test(code)) location.search = '?page=invite';
      else setWrong(WRONG + ' The sample takes the code demo.');
      setBusy(false);
      return;
    }
    const q = new URLSearchParams(),
      key = loginKey(),
      h = query().get('hide');
    if (key) q.set('key', key);
    if (h) q.set('hide', h);
    try {
      const r = await fetchPage('invite' + (String(q) ? '?' + q : ''), {
          method: 'POST',
          body: new URLSearchParams({ inviteCode: code }),
        }),
        to = new URL(r.url);
      if (r.ok && /\/agentinvite$/.test(to.pathname)) {
        if (dropIn) location.assign(to);
        else {
          to.searchParams.set('page', 'invite');
          location.search = '?' + to.searchParams;
        }
        return;
      }
      setWrong(r.ok ? WRONG : 'The server did not accept this. Try again later.');
    } catch {
      setWrong('The server could not be reached. Check your connection.');
    }
    setBusy(false);
  };
  if (state === 'loading') return <Loading />;
  if (state !== 'ready')
    return (
      <Shell title="Invitation code" centre>
        {state === 'down' ? (
          <Note icon={ServerOff} title="The server could not be reached" tone="warn">
            <p>Check your internet connection, then try again.</p>
            <Button kind="primary" onClick={() => location.reload()}>
              Try again
            </Button>
          </Note>
        ) : (
          <Note icon={KeyRound} title="Codes are not in use here">
            <p>Ask the person who invited you for a link instead.</p>
          </Note>
        )}
      </Shell>
    );
  return (
    <Shell title="Invitation code" hide={hide} centre>
      <Note icon={KeyRound} title="Enter your invitation code">
        <p>{invite?.help ?? 'You got it from the person who wants to help you.'}</p>
        <form onSubmit={e => void go(e)}>
          <Field label="Code">
            <input
              className="pub-code"
              type="text"
              maxLength={20}
              value={text}
              onChange={e => {
                setText(e.target.value);
                setWrong('');
              }}
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!wrong}
              aria-describedby="code-wrong"
            />
          </Field>
          <p className="failed" id="code-wrong" role="alert">
            {wrong}
          </p>
          <Button type="submit" kind="primary" disabled={!text.trim() || busy}>
            {busy && <span className="spinner small" />}Continue
          </Button>
        </form>
      </Note>
    </Shell>
  );
}
const WRONG = 'This code is not right. Check it, or ask for a new one.';
