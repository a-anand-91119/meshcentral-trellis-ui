import { useEffect, useState } from 'react';
import { ArrowLeft, ServerOff } from 'lucide-react';
import { base } from '../../live/api.ts';
import { LIVE } from '../../mode.ts';
import { Button } from '../../ui/kit.tsx';
import { serverTitle, useBrand } from '../brand/brand.ts';
import { loginKey, serverPage } from './source.ts';
import { Loading, Note, Shell } from './shell.tsx';
import { Words } from './words.tsx';

interface Text {
  terms: string;
  notices: string;
  name?: string;
  out?: string;
}
async function live(): Promise<Text | null> {
  const p = await serverPage('terms').catch(() => null);
  if (!p?.ok) return null;
  serverTitle(p.vars.title);
  let who: { name?: string; logoutUrl?: string } = {};
  try {
    who = JSON.parse(p.vars.logoutControls ?? '{}');
  } catch {
    /* nobody signed in */
  }
  // Without terms.txt the server's page lists the open source parts it uses. The drop-in view carries the same list.
  const page = new DOMParser().parseFromString(p.html, 'text/html'),
    list =
      (
        document.getElementById('mesh-notices') ??
        page.getElementById('mesh-notices') ??
        page.getElementById('column_l')
      )?.innerHTML ?? '';
  return {
    terms: p.vars.terms ?? '',
    notices: list.replace(/^[\s\S]*?(?=<[^>]*>[^<]*The following are the required)/, ''),
    name: who.name,
    out: who.logoutUrl && who.logoutUrl.startsWith('/') ? who.logoutUrl : undefined,
  };
}
const sample = async (): Promise<Text> => ({
  terms:
    '<h2>Using this service</h2><p>Our support team connects to your device only to help you. You can end a session at any time.</p><h2>What we keep</h2><p>We keep a log of when we connected and who did. Sessions are recorded only when the screen says so.</p>',
  notices: '',
});

export function Terms() {
  const [t, setT] = useState<Text | null>(),
    key = loginKey(),
    { support } = useBrand();
  useEffect(() => {
    void (LIVE ? live() : sample()).then(setT);
  }, []);
  if (t === undefined) return <Loading />;
  if (!t)
    return (
      <Shell title="Terms of use" centre>
        <Note icon={ServerOff} title="The terms could not be loaded" tone="warn">
          <Button kind="primary" onClick={() => location.reload()}>
            Try again
          </Button>
        </Note>
      </Shell>
    );
  return (
    <Shell title="Terms of use">
      <div className="terms-top">
        <h1>Terms of use</h1>
        {t.name && (
          <p className="muted">
            Signed in as {t.name}. {t.out && <a href={t.out}>Sign out</a>}
          </p>
        )}
      </div>
      {t.terms ? (
        <section className="pub-card">
          <Words html={t.terms} />
        </section>
      ) : (
        <>
          <p>
            Contact {support ? <a href={support.url}>{support.label}</a> : 'the administrator of this site'} for the
            terms of use.
          </p>
          {t.notices && (
            <details className="pub-card terms-more">
              <summary>Open source parts used by this service</summary>
              <Words html={t.notices} />
            </details>
          )}
        </>
      )}
      <p>
        <a className="btn plain" href={LIVE ? base + (key ? `?key=${key}` : '') : '.'}>
          <ArrowLeft size={15} aria-hidden />
          Back to sign-in
        </a>
      </p>
    </Shell>
  );
}
