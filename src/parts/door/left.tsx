import { useState } from 'react';
import { connectAgain, signOut } from '../../live/backend.ts';
import { canSignOut } from '../../live/door.ts';
import { set } from '../../store.ts';
import { Button } from '../../ui/kit.tsx';
import { Mark } from '../brand/logo.tsx';

/** Shown when the server did not answer a sign-out: on a shared computer the next person could still get in. */
export function NotSure() {
  const [busy, setBusy] = useState(false);
  return (
    <main className="login door">
      <section>
        <Mark size={34} />
        <form
          onSubmit={e => {
            e.preventDefault();
            setBusy(true);
            void signOut();
          }}
        >
          <h1>You may still be signed in</h1>
          <p className="muted">
            The server did not answer. Everything is cleared from this window, but your session may still be open on the
            server. Try again when you are connected.
          </p>
          <Button type="submit" kind="primary" disabled={busy}>
            Sign out again
          </Button>
          <button
            type="button"
            className="textlink"
            onClick={() => {
              set({ unsure: false });
              location.reload();
            }}
          >
            Go back in
          </button>
        </form>
      </section>
    </main>
  );
}

/** Shown when the server ended the connection on purpose. */
export function Halted({ title, text }: { title: string; text: string }) {
  return (
    <main className="login door">
      <section>
        <Mark size={34} />
        <form
          onSubmit={e => {
            e.preventDefault();
            connectAgain();
          }}
        >
          <h1>{title}</h1>
          <p className="muted">{text}</p>
          <Button type="submit" kind="primary">
            Connect again
          </Button>
          {canSignOut() && (
            <button type="button" className="textlink" onClick={() => void signOut()}>
              Sign out
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
