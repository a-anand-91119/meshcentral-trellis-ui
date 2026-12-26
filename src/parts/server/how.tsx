import { Copy } from 'lucide-react';
import { closeDialog } from '../../store.ts';
import { Button, Dialog } from '../../ui/kit.tsx';
import { copy } from './bits.tsx';
import { already, features, snippet, type Feature } from './features.ts';
import { listed } from './health.ts';
import { server } from './index.ts';
import type { Now } from './state.ts';

/** Where the lines go, in words. `domain` is empty for the main one. */
function place(f: Feature, domain: string): string {
  if (f.how.at === 'settings') return 'inside "settings"';
  if (f.how.at === 'top') return 'next to "settings" and "domains", not inside one of them';
  return `inside "domains", there inside "${domain}"${domain ? '' : ' (two quotation marks with nothing between them)'}`;
}

/** The exact lines for one feature. Nothing can write config.json from here: the server has no command for that. */
export function HowTo({ id, now, waiting }: { id: string; now: Now; waiting?: boolean }) {
  const f = features.find(x => x.id === id)!,
    domain = server.me().split('/')[1] ?? '',
    text = snippet(f),
    there = already(f, now.setup),
    { needs, beware, then } = f.how;
  const lines = (
    <div className="server-snippet">
      <pre className="output" tabIndex={0}>
        {text}
      </pre>
      <Button icon={Copy} onClick={() => copy(text)}>
        Copy
      </Button>
    </div>
  );
  return (
    <Dialog wide title={f.name}>
      {waiting ? (
        <p className="callout warn server-flat">
          The file asks for this already, but the server runs without it. It only reads the file when it starts. If a
          restart does not help, look at the warnings on the overview, and compare the file with what is below.
        </p>
      ) : (
        <p>
          {f.text} It is switched on in <b>config.json</b>, a file in the folder meshcentral-data on the server.
        </p>
      )}
      {needs && (
        <p>
          <b>You need:</b> {needs}
        </p>
      )}
      {beware && (
        <p className="callout warn server-flat">
          <span>
            <b>Good to know first.</b> {beware}
          </span>
        </p>
      )}
      {waiting ? (
        <>
          <p>It goes {place(f, domain)}:</p>
          {lines}
        </>
      ) : (
        <ol className="server-steps">
          <li>
            <p>Open the file on the server and put these lines {place(f, domain)}:</p>
            {lines}
            {there.length > 0 && (
              <p className="server-note-warn">
                The file has {listed(there.map(n => `"${n}"`))} there already. Change what is there instead of adding it
                a second time, otherwise the old part is lost.
              </p>
            )}
            <p className="muted">There has to be a comma between these lines and what comes before and after them.</p>
          </li>
          <li>
            <p>
              Save it and restart the server
              {now.may.console && (
                <>
                  , for example from the{' '}
                  <a href="#server-overview" onClick={closeDialog}>
                    overview
                  </a>
                </>
              )}
              . Everyone is disconnected for a moment.
            </p>
          </li>
        </ol>
      )}
      {then && <p>{then}</p>}
    </Dialog>
  );
}
