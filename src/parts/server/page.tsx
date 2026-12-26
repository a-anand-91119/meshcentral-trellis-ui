import { useEffect } from 'react';
import { ServerOff, TriangleAlert } from 'lucide-react';
import { LIVE, VERSION } from '../../mode.ts';
import { useRaw } from '../../live/core.ts';
import { go, toast, useStore } from '../../store.ts';
import { Button, Empty, PageHead, Panel, Tabs } from '../../ui/kit.tsx';
import { safeUrl, useBrand } from '../brand/brand.ts';
import { usePageWords } from '../brand/logo.tsx';
import { run } from './bits.tsx';
import { ServerConsole } from './console.tsx';
import { Features } from './features.tsx';
import { server } from './index.ts';
import { Outcome } from './outcome.tsx';
import { Overview } from './overview.tsx';
import { Plugins } from './plugins.tsx';
import { SignIns } from './signins.tsx';
import { useServer } from './state.ts';
import { Statistics } from './stats.tsx';
import { collectTrace, Trace } from './trace.tsx';

export function ServerPage({ tab }: { tab: string }) {
  const now = useServer(),
    { may, ready, failed } = now,
    about = useRaw(server.about),
    version = useStore(s => s.server.version),
    picture = safeUrl(useBrand().server?.picture, 'image');
  const words = usePageWords(
    'server',
    'Server',
    [LIVE ? about.name : 'Sample server', version && `MeshCentral ${version}`, `interface ${VERSION}`]
      .filter(Boolean)
      .join(', '),
  );
  useEffect(() => {
    if (ready && may.trace) collectTrace();
  }, [ready, may.trace]);
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'stats', label: 'Statistics' },
    ...(may.console ? [{ id: 'signins', label: 'Sign-ins' }] : []),
    { id: 'features', label: 'Features' },
    ...(may.console ? [{ id: 'console', label: 'Console' }] : []),
    ...(may.trace ? [{ id: 'trace', label: 'Trace' }] : []),
    ...(may.plugins ? [{ id: 'plugins', label: 'Plugins' }] : []),
  ];
  const known = ready && may.page && tabs.some(t => t.id === tab),
    tall = known && (tab === 'console' || tab === 'trace');

  return (
    <div className={`page server-page ${tall ? 'tight' : ''}`}>
      <div className="server-head">
        {picture && <img src={picture} alt="" />}
        <PageHead title={words.title} sub={words.sub} />
      </div>
      {ready && may.page && <Tabs label="Server sections" tabs={tabs} value={tab} onChange={t => go(`server-${t}`)} />}
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      <Outcome now={now} />
      {ready && now.maintenance && (
        <div className="callout warn server-closed" role="status">
          <TriangleAlert size={18} aria-hidden />
          <div>
            <b>Maintenance mode is on</b>
            <p>
              Only full administrators can sign in. Whoever was signed in already can go on. It ends when you switch it
              off or when the server restarts.
            </p>
          </div>
          <Button onClick={() => run(now.setMaintenance(false).then(() => toast('Maintenance mode is off', 'ok')))}>
            Switch off
          </Button>
        </div>
      )}
      {!ready ? (
        !failed && (
          <p className="muted" role="status">
            Loading…
          </p>
        )
      ) : !known ? (
        <Panel>
          <Empty icon={ServerOff} title="Not available">
            <p>Your account may not open this part, or it is switched off on this server.</p>
          </Empty>
        </Panel>
      ) : tab === 'stats' ? (
        <Statistics now={now} />
      ) : tab === 'console' ? (
        <ServerConsole />
      ) : tab === 'trace' ? (
        <Trace />
      ) : tab === 'plugins' ? (
        <Plugins />
      ) : tab === 'signins' ? (
        <SignIns now={now} />
      ) : tab === 'features' ? (
        <Features now={now} />
      ) : (
        <Overview now={now} />
      )}
    </div>
  );
}
