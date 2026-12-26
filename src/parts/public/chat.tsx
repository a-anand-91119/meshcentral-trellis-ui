import { useEffect, useState } from 'react';
import { Ellipsis, MessageSquare, Minus, X } from 'lucide-react';
import { useBrand } from '../brand/brand.ts';
import { set, toast, useStore } from '../../store.ts';
import { Button, IconButton, Menu } from '../../ui/kit.tsx';
import { accept, begin, decline, expecting, finish, popOut, useRequests, useTalking } from './chat/box.ts';
import { useLine } from './chat/line.ts';
import { CallButtons, StateDot, Talk, lineItems, stateText } from './chat/talk.tsx';
import type { Talking } from './chat/box.ts';

export { canChat, canChatUser } from './chat/rules.ts';
export { openChat } from './chat/box.ts';

/* Chat window in the app. Opened with set({ chat: id }), where id is a device or a person as in #user-… */
export function Chat() {
  const id = useStore(s => s.chat),
    all = useTalking(),
    asks = useRequests(),
    shown = all.find(t => t.key === id),
    unread = all.reduce((n, t) => n + t.unread, 0);
  useEffect(() => {
    if (!id) return;
    const why = begin(id);
    if (why) {
      toast(why, 'bad');
      set({ chat: null });
    }
  }, [id]);
  useEffect(() => {
    asks.forEach(r => {
      if (expecting(r.key)) accept(r.notice);
    });
  });
  const fresh = asks.filter(r => !expecting(r.key));
  return (
    <>
      {fresh.length > 0 && (
        <div className={`chat-asks ${shown ? 'up' : ''}`} role="alert">
          {fresh.slice(0, 3).map(r => (
            <div key={r.key}>
              <span>
                <b>{r.name}</b> wants to chat with you.
              </span>
              <div className="row">
                <Button kind="quiet" onClick={() => decline(r.notice)}>
                  Not now
                </Button>
                <Button kind="primary" icon={MessageSquare} onClick={() => accept(r.notice)}>
                  Open chat
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {shown ? (
        <Window key={shown.key} t={shown} all={all} />
      ) : (
        all.length > 0 && (
          <button
            type="button"
            className="chat-min"
            onClick={() => set({ chat: (all.find(t => t.unread) ?? all.at(-1)!).key })}
          >
            <MessageSquare size={16} aria-hidden />
            <span className="clip">{all.length === 1 ? `Chat with ${all[0].name}` : `${all.length} chats`}</span>
            {unread > 0 && (
              <span className="chat-new" aria-label={`${unread} new`}>
                {unread}
              </span>
            )}
          </button>
        )
      )}
    </>
  );
}
function Window({ t, all }: { t: Talking; all: Talking[] }) {
  const { line } = t,
    [, again] = useState(0),
    brand = useBrand();
  useLine(line);
  const picture = line.picture || brand.chat?.picture;
  const empty =
    line.state === 'open' ? (
      'Say hello.'
    ) : t.device ? (
      <>
        {`A chat window opens in the browser on ${t.name}.`}
        {!t.device.users.length &&
          ' Nobody seems to be signed in there right now, so it may take a while to get an answer.'}
      </>
    ) : (
      `${t.name} gets a request and can open the chat from it.`
    );
  return (
    <section
      className={`chatbox ${line.theirs?.getVideoTracks().length || line.mine?.getVideoTracks().length ? 'big' : ''}`}
      aria-label={`Chat with ${t.name}`}
      onKeyDown={e => {
        if (e.key === 'Escape' && !e.defaultPrevented) set({ chat: null });
      }}
    >
      <header className="chat-head">
        <div className="chat-who">
          {picture && <img src={picture} alt="" />}
          <div>
            <b className="clip">{t.name}</b>
            <small>
              <StateDot line={line} />
              <span className="clip" role="status">
                {stateText(line)}
                {t.sub && line.state === 'open' && !line.typing ? `, ${t.sub}` : ''}
              </span>
            </small>
          </div>
        </div>
        <CallButtons line={line} />
        <Menu
          label="More"
          align="right"
          className="btn quiet icon"
          items={[
            ...lineItems(line, () => again(n => n + 1)),
            'line',
            { label: 'Open in its own window', run: () => popOut(t) },
          ]}
        >
          <Ellipsis size={16} aria-hidden />
        </Menu>
        <IconButton icon={Minus} label="Minimise" onClick={() => set({ chat: null })} />
        <IconButton icon={X} label="End chat" onClick={() => finish(t.key)} />
      </header>
      {all.length > 1 && (
        <div className="chat-tabs" role="tablist" aria-label="Open chats">
          {all.map(o => (
            <button key={o.key} type="button" role="tab" aria-selected={o === t} onClick={() => set({ chat: o.key })}>
              <span className="clip">{o.name}</span>
              {o.unread > 0 && (
                <span className="chat-new" aria-label={`${o.unread} new`}>
                  {o.unread}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      <Talk line={line} empty={empty} ask={t.request} focus />
    </section>
  );
}
